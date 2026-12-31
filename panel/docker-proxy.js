'use strict';

/**
 * Least-privilege Docker Engine API proxy bundled with Obsidian Panel.
 *
 * It mounts the real Docker socket inside this small container, while the main
 * panel container talks to this proxy over an internal network. Instead of
 * exposing the full Docker API with a broad allowlist, this proxy only permits
 * the handful of calls the panel needs and scopes container/image access to:
 *   - this pair's Minecraft server container (read-only inspect)
 *   - this pair's managed playit agent container (inspect, create, start,
 *     stop, remove, logs)
 *   - the configured playit agent image (inspect and pull)
 *
 * Environment:
 *   DOCKER_SOCKET       Upstream socket (default /var/run/docker.sock)
 *   PROXY_BIND          Listen address (default 0.0.0.0, keep on internal network)
 *   PROXY_PORT          Listen port (default 2375)
 *   PANEL_PAIR_ID       Pair id matching the compose labels (default minecraft-server)
 *   PLAYIT_IMAGE        Allowed playit image (default ghcr.io/playit-cloud/playit-agent:latest)
 *   DOCKER_PROXY_TOKEN  Optional shared secret required in X-Docker-Proxy-Token
 */

const crypto = require('crypto');
const http = require('http');

const UPSTREAM_SOCKET = process.env.DOCKER_SOCKET || '/var/run/docker.sock';
const LISTEN_BIND = process.env.PROXY_BIND || '0.0.0.0';
const parsedPort = parseInt(process.env.PROXY_PORT || '2375', 10);
const LISTEN_PORT = Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535 ? parsedPort : 2375;
const PAIR_ID = String(process.env.PANEL_PAIR_ID || 'minecraft-server').replace(/[^A-Za-z0-9_.-]/g, '-');
const PLAYIT_IMAGE = process.env.PLAYIT_IMAGE || 'ghcr.io/playit-cloud/playit-agent:latest';
const PLAYIT_CONTAINER = `mcpanel-playit-${PAIR_ID}`;
const PLAYIT_VOLUME = `mcpanel-playit-${PAIR_ID}-data`;
const PROXY_TOKEN = process.env.DOCKER_PROXY_TOKEN || '';
const MAX_REQUEST_BYTES = 1024 * 1024;
const MAX_INSPECT_BYTES = 4 * 1024 * 1024;
const CONTAINER_REF_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const SECRET_KEY_RE = /^[A-Za-z0-9_-]{20,256}$/;

function sendJson(res, status, message) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  const body = Buffer.from(JSON.stringify({ message }));
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function tokenAllowed(req) {
  if (!PROXY_TOKEN) return true;
  const given = req.headers['x-docker-proxy-token'];
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given, 'utf8');
  const b = Buffer.from(PROXY_TOKEN, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function plainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function splitImage(image) {
  const at = image.lastIndexOf('@');
  if (at > 0) return { repo: image, tag: '' };
  const lastSlash = image.lastIndexOf('/');
  const lastColon = image.lastIndexOf(':');
  if (lastColon > lastSlash) return { repo: image.slice(0, lastColon), tag: image.slice(lastColon + 1) };
  return { repo: image, tag: 'latest' };
}

function rawUpstream(method, apiPath, { timeoutMs = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { socketPath: UPSTREAM_SOCKET, path: apiPath, method, headers: { Host: 'docker' } },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_INSPECT_BYTES) {
            req.destroy(new Error('Docker upstream response is too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks, total) }));
        res.on('error', reject);
      }
    );
    req.setTimeout(timeoutMs, () => req.destroy(new Error('Docker upstream request timed out')));
    req.on('error', reject);
    req.end();
  });
}

async function inspectTarget(ref) {
  if (!CONTAINER_REF_RE.test(ref)) return { status: 400, data: null };
  try {
    const res = await rawUpstream('GET', `/containers/${encodeURIComponent(ref)}/json`);
    if (res.status !== 200) return { status: res.status, data: null };
    const data = JSON.parse(res.body.toString('utf8'));
    return { status: 200, data };
  } catch {
    return { status: 502, data: null };
  }
}

function classifyContainer(container) {
  if (!container || typeof container !== 'object') return null;
  const labels = (container.Config && container.Config.Labels) || {};
  if (labels['mcpanel.pair'] !== PAIR_ID) return null;
  const name = String(container.Name || '').replace(/^\//, '');
  if (labels['mcpanel.role'] === 'playit') {
    if (labels['mcpanel.managed'] !== 'true' || name !== PLAYIT_CONTAINER) return null;
    return 'playit';
  }
  // A container with this pair label that is not the playit agent is this
  // pair's Minecraft server container (read-only inspect is allowed later).
  return 'server';
}

async function authorizeInspect(ref) {
  const target = await inspectTarget(ref);
  if (target.status === 404) return { allow: true, notFound: true, forwardPath: `/containers/${encodeURIComponent(ref)}/json` };
  if (target.status !== 200) return { allow: false, status: 502, message: 'Could not verify container with Docker' };
  const kind = classifyContainer(target.data);
  if (!kind) return { allow: false, status: 403, message: 'Container is outside this panel proxy scope' };
  return {
    allow: true,
    kind,
    id: target.data.Id,
    container: target.data,
    forwardPath: `/containers/${encodeURIComponent(target.data.Id)}/json`,
  };
}

async function authorizePlayit(ref) {
  const target = await inspectTarget(ref);
  if (target.status === 404) return { allow: false, status: 404, message: 'No such container' };
  if (target.status !== 200) return { allow: false, status: 502, message: 'Could not verify container with Docker' };
  if (classifyContainer(target.data) !== 'playit') {
    return { allow: false, status: 403, message: 'Only this panel pair\'s playit container can be managed' };
  }
  return { allow: true, id: target.data.Id, container: target.data };
}

async function validateCreateSpec(spec) {
  if (!plainObject(spec)) return { ok: false, message: 'Container spec must be a JSON object' };
  const allowedTop = new Set(['Image', 'Env', 'Labels', 'HostConfig', 'AttachStdout', 'AttachStderr', 'Tty']);
  for (const key of Object.keys(spec)) {
    if (!allowedTop.has(key)) return { ok: false, message: `Container field not allowed: ${key}` };
  }
  if (spec.Image !== PLAYIT_IMAGE) return { ok: false, message: 'Only the configured playit image may be run' };
  if (!plainObject(spec.Labels)) return { ok: false, message: 'Container labels are required' };
  const allowedLabels = new Set(['mcpanel.managed', 'mcpanel.role', 'mcpanel.pair', 'mcpanel.server.container']);
  for (const key of Object.keys(spec.Labels)) {
    if (!allowedLabels.has(key)) return { ok: false, message: `Label not allowed: ${key}` };
  }
  const labels = spec.Labels;
  if (labels['mcpanel.managed'] !== 'true' || labels['mcpanel.role'] !== 'playit' || labels['mcpanel.pair'] !== PAIR_ID) {
    return { ok: false, message: 'Container labels do not match this panel pair' };
  }
  if (!Array.isArray(spec.Env)) return { ok: false, message: 'Container environment is required' };
  let hasSecret = false;
  for (const entry of spec.Env) {
    if (typeof entry !== 'string') return { ok: false, message: 'Invalid environment entry' };
    if (entry.startsWith('SECRET_KEY=')) {
      if (!SECRET_KEY_RE.test(entry.slice('SECRET_KEY='.length))) return { ok: false, message: 'Invalid playit agent key' };
      hasSecret = true;
    } else if (entry.startsWith('PLAYIT_LOG=')) {
      if (!/^[a-z]{1,16}$/.test(entry.slice('PLAYIT_LOG='.length))) return { ok: false, message: 'Invalid playit log level' };
    } else {
      return { ok: false, message: 'Environment variable not allowed' };
    }
  }
  if (!hasSecret) return { ok: false, message: 'A playit agent key is required' };
  for (const key of ['AttachStdout', 'AttachStderr', 'Tty']) {
    if (spec[key] !== undefined && typeof spec[key] !== 'boolean') return { ok: false, message: `Invalid ${key}` };
  }

  const host = spec.HostConfig;
  if (!plainObject(host)) return { ok: false, message: 'HostConfig is required' };
  const allowedHost = new Set(['NetworkMode', 'RestartPolicy', 'Mounts', 'LogConfig']);
  for (const key of Object.keys(host)) {
    if (!allowedHost.has(key)) return { ok: false, message: `HostConfig field not allowed: ${key}` };
  }
  const netMatch = /^container:([A-Za-z0-9][A-Za-z0-9_.-]{0,127})$/.exec(String(host.NetworkMode || ''));
  if (!netMatch) return { ok: false, message: 'NetworkMode must be container:<server container>' };
  const netTargetRef = netMatch[1];
  const self = await inspectTarget(netTargetRef);
  if (self.status !== 200 || classifyContainer(self.data) !== 'server') {
    return { ok: false, message: 'NetworkMode must target this pair\'s Minecraft server container' };
  }
  if (netTargetRef !== self.data.Id || labels['mcpanel.server.container'] !== self.data.Id) {
    return { ok: false, message: 'Container must pair with the full id of this pair\'s server container' };
  }

  if (!plainObject(host.RestartPolicy) || host.RestartPolicy.Name !== 'unless-stopped') {
    return { ok: false, message: 'RestartPolicy must be unless-stopped' };
  }
  for (const key of Object.keys(host.RestartPolicy)) {
    if (key !== 'Name') return { ok: false, message: 'Unsupported RestartPolicy field' };
  }

  if (!Array.isArray(host.Mounts) || host.Mounts.length !== 1) {
    return { ok: false, message: 'Exactly one playit state volume mount is required' };
  }
  const mount = host.Mounts[0];
  if (!plainObject(mount)) return { ok: false, message: 'Invalid mount' };
  for (const key of Object.keys(mount)) {
    if (!['Type', 'Source', 'Target'].includes(key)) return { ok: false, message: 'Unsupported mount field' };
  }
  if (mount.Type !== 'volume' || mount.Source !== PLAYIT_VOLUME || mount.Target !== '/var/lib/playit') {
    return { ok: false, message: 'Only the paired playit state volume at /var/lib/playit may be mounted' };
  }

  const log = host.LogConfig;
  if (!plainObject(log) || log.Type !== 'json-file' || !plainObject(log.Config)) {
    return { ok: false, message: 'LogConfig must be json-file' };
  }
  for (const key of Object.keys(log.Config)) {
    if (!['max-size', 'max-file'].includes(key) || !/^[0-9]{1,6}[kmg]?$/.test(String(log.Config[key]))) {
      return { ok: false, message: 'Unsupported log rotation setting' };
    }
  }
  return { ok: true };
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) {
      reject(Object.assign(new Error('Request body is too large'), { status: 413 }));
      return;
    }
    const chunks = [];
    let total = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      total += chunk.length;
      if (total > MAX_REQUEST_BYTES) {
        failed = true;
        reject(Object.assign(new Error('Request body is too large'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!failed) resolve(Buffer.concat(chunks, total));
    });
    req.on('error', (err) => {
      if (!failed) reject(err);
    });
  });
}

function forward(req, res, { method, path, body, maxTimeMs = 300000 }) {
  return new Promise((resolve) => {
    const headers = { Host: 'docker' };
    if (body && body.length) {
      headers['Content-Type'] = req.headers['content-type'] || 'application/json';
      headers['Content-Length'] = body.length;
    }
    const up = http.request({ socketPath: UPSTREAM_SOCKET, path, method, headers }, (upRes) => {
      const outHeaders = { ...upRes.headers };
      delete outHeaders.connection;
      delete outHeaders['keep-alive'];
      res.writeHead(upRes.statusCode || 502, outHeaders);
      upRes.pipe(res);
      upRes.on('end', resolve);
      upRes.on('error', () => {
        res.destroy();
        resolve();
      });
    });
    up.setTimeout(maxTimeMs, () => up.destroy(new Error('Docker upstream request timed out')));
    up.on('error', (err) => {
      if (!res.headersSent) sendJson(res, 502, `Docker upstream error: ${err.message}`);
      else res.destroy();
      resolve();
    });
    if (body && body.length) up.write(body);
    up.end();
  });
}

function deny(res, status, message) {
  sendJson(res, status, message);
}

async function handle(req, res) {
  if (!tokenAllowed(req)) {
    deny(res, 401, 'Missing or invalid Docker proxy token');
    return;
  }
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    deny(res, 405, 'Method not allowed');
    return;
  }

  let url;
  try {
    url = new URL(req.url, 'http://docker');
  } catch {
    deny(res, 400, 'Invalid request URL');
    return;
  }
  if (!url.pathname.startsWith('/') || url.hash) {
    deny(res, 400, 'Invalid request path');
    return;
  }
  const rawParts = url.pathname.slice(1).split('/');
  if (!rawParts.length || rawParts.some((part) => part === '')) {
    deny(res, 400, 'Invalid request path');
    return;
  }
  const parts = [];
  for (const raw of rawParts) {
    let decoded;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      deny(res, 400, 'Invalid URL encoding');
      return;
    }
    if (decoded === '.' || decoded === '..' || decoded.includes('\0') || decoded.includes('\\')) {
      deny(res, 400, 'Invalid request path segment');
      return;
    }
    parts.push(decoded);
  }

  let body;
  try {
    body = await readRequestBody(req);
  } catch (err) {
    deny(res, err.status || 400, err.message || 'Invalid request body');
    return;
  }

  const method = req.method;

  // Health/version probes used by the panel.
  if (method === 'GET' && parts.length === 1 && (parts[0] === '_ping' || parts[0] === 'version')) {
    await forward(req, res, { method, path: url.pathname, body });
    return;
  }

  // Image inspect/pull, restricted to the configured playit agent image.
  if (method === 'GET' && parts.length === 3 && parts[0] === 'images' && parts[2] === 'json') {
    if (parts[1] !== PLAYIT_IMAGE) {
      deny(res, 403, 'Only the configured playit image can be inspected');
      return;
    }
    await forward(req, res, { method, path: url.pathname, body });
    return;
  }
  if (method === 'POST' && parts.length === 2 && parts[0] === 'images' && parts[1] === 'create') {
    const expected = splitImage(PLAYIT_IMAGE);
    for (const key of url.searchParams.keys()) {
      if (key !== 'fromImage' && key !== 'tag') {
        deny(res, 403, 'Unsupported image pull parameter');
        return;
      }
    }
    const fromImage = url.searchParams.get('fromImage') || '';
    const tag = url.searchParams.get('tag') || '';
    if (fromImage !== expected.repo || (expected.tag ? tag !== expected.tag : tag !== '')) {
      deny(res, 403, 'Only the configured playit image can be pulled');
      return;
    }
    await forward(req, res, { method, path: url.pathname + url.search, body, maxTimeMs: 600000 });
    return;
  }

  // Container create: strict validation of name, labels, image, network mode, mounts and env.
  if (method === 'POST' && parts.length === 2 && parts[0] === 'containers' && parts[1] === 'create') {
    for (const key of url.searchParams.keys()) {
      if (key !== 'name') {
        deny(res, 403, 'Unsupported container create parameter');
        return;
      }
    }
    if ((url.searchParams.get('name') || '') !== PLAYIT_CONTAINER) {
      deny(res, 403, `Only the paired playit container name is allowed (${PLAYIT_CONTAINER})`);
      return;
    }
    let spec;
    try {
      spec = JSON.parse(body.toString('utf8') || 'null');
    } catch {
      deny(res, 400, 'Container spec is not valid JSON');
      return;
    }
    const verdict = await validateCreateSpec(spec);
    if (!verdict.ok) {
      deny(res, 403, verdict.message);
      return;
    }
    await forward(req, res, { method, path: `/containers/create?name=${encodeURIComponent(PLAYIT_CONTAINER)}`, body });
    return;
  }

  // Container inspect: allow this pair's server (read-only) and paired playit container.
  if (method === 'GET' && parts.length === 3 && parts[0] === 'containers' && parts[2] === 'json') {
    if (!CONTAINER_REF_RE.test(parts[1])) {
      deny(res, 400, 'Invalid container reference');
      return;
    }
    const auth = await authorizeInspect(parts[1]);
    if (!auth.allow) {
      deny(res, auth.status, auth.message);
      return;
    }
    await forward(req, res, { method, path: auth.forwardPath, body });
    return;
  }

  // Container remove.
  if (method === 'DELETE' && parts.length === 2 && parts[0] === 'containers') {
    if (!CONTAINER_REF_RE.test(parts[1])) {
      deny(res, 400, 'Invalid container reference');
      return;
    }
    for (const key of url.searchParams.keys()) {
      if (key !== 'force' || !['0', '1'].includes(url.searchParams.get(key) || '')) {
        deny(res, 403, 'Unsupported container remove parameter');
        return;
      }
    }
    const auth = await authorizePlayit(parts[1]);
    if (!auth.allow) {
      deny(res, auth.status, auth.message);
      return;
    }
    await forward(req, res, {
      method,
      path: `/containers/${encodeURIComponent(auth.id)}${url.search}`,
      body,
    });
    return;
  }

  // Container lifecycle and logs, only for this pair's playit container.
  if (parts.length === 3 && parts[0] === 'containers' && ['start', 'stop', 'logs'].includes(parts[2])) {
    const action = parts[2];
    if (action === 'logs' && method !== 'GET') {
      deny(res, 405, 'Logs require GET');
      return;
    }
    if (action !== 'logs' && method !== 'POST') {
      deny(res, 405, 'Container action requires POST');
      return;
    }
    if (!CONTAINER_REF_RE.test(parts[1])) {
      deny(res, 400, 'Invalid container reference');
      return;
    }
    if (action === 'start' && url.search) {
      deny(res, 403, 'Unsupported start parameter');
      return;
    }
    if (action === 'stop') {
      for (const key of url.searchParams.keys()) {
        if (key !== 't' || !/^[0-9]{1,3}$/.test(url.searchParams.get(key) || '') || Number(url.searchParams.get(key)) > 120) {
          deny(res, 403, 'Unsupported stop parameter');
          return;
        }
      }
    }
    if (action === 'logs') {
      for (const key of url.searchParams.keys()) {
        const value = url.searchParams.get(key) || '';
        if (['stdout', 'stderr', 'timestamps'].includes(key)) {
          if (!['0', '1'].includes(value)) {
            deny(res, 403, 'Unsupported logs parameter');
            return;
          }
        } else if (key === 'tail') {
          if (!/^[0-9]{1,4}$/.test(value) || Number(value) < 1 || Number(value) > 2000) {
            deny(res, 403, 'Unsupported logs parameter');
            return;
          }
        } else {
          deny(res, 403, 'Unsupported logs parameter');
          return;
        }
      }
    }
    const auth = await authorizePlayit(parts[1]);
    if (!auth.allow) {
      deny(res, auth.status, auth.message);
      return;
    }
    await forward(req, res, {
      method,
      path: `/containers/${encodeURIComponent(auth.id)}/${action}${url.search}`,
      body,
    });
    return;
  }

  deny(res, 403, 'Docker API endpoint is not allowed by this proxy');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error(`[docker-proxy] request error: ${err && err.message ? err.message : err}`);
    if (!res.headersSent) sendJson(res, 500, 'Docker proxy error');
    else res.destroy();
  });
});

server.on('error', (err) => {
  console.error(`[docker-proxy] server error: ${err.message}`);
  process.exitCode = 1;
});

server.listen(LISTEN_PORT, LISTEN_BIND, () => {
  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : LISTEN_PORT;
  console.log(`[docker-proxy] listening on http://${LISTEN_BIND}:${port}`);
  console.log(`[docker-proxy] upstream: ${UPSTREAM_SOCKET} (pair: ${PAIR_ID}, image: ${PLAYIT_IMAGE}${PROXY_TOKEN ? ', token auth: on' : ''})`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
