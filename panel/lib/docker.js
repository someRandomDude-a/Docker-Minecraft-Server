'use strict';

/**
 * Tiny zero-dependency Docker Engine API client.
 *
 * The panel uses this to manage the paired playit agent container that shares
 * this server container's network namespace. It can talk to Docker over:
 *   - a Unix socket (default, or DOCKER_SOCKET / DOCKER_HOST=unix:///path)
 *   - any Docker Engine API socket proxy over TCP/HTTP(S)
 *     (DOCKER_HOST=tcp://host:2375, http://..., https://...)
 *
 * Credentials in DOCKER_HOST are sent as HTTP Basic auth. HTTPS can use the
 * optional DOCKER_TLS_CA / DOCKER_TLS_CERT / DOCKER_TLS_KEY files.
 */

const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const { httpError } = require('./util');

const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;

function parseDockerEndpoint() {
  const configured = String(process.env.DOCKER_HOST || '').trim();
  const socketPath = process.env.DOCKER_SOCKET || '/var/run/docker.sock';
  if (!configured) {
    return { type: 'socket', socketPath, label: socketPath };
  }
  if (configured.startsWith('unix://')) {
    const unixPath = configured.slice('unix://'.length);
    if (!unixPath || unixPath.includes('\0')) {
      return { type: 'invalid', label: configured, error: 'Invalid unix socket path in DOCKER_HOST' };
    }
    return { type: 'socket', socketPath: unixPath, label: configured };
  }
  let parsed;
  try {
    parsed = new URL(configured);
  } catch {
    return { type: 'invalid', label: configured, error: 'DOCKER_HOST is not a valid URL' };
  }
  const rawProtocol = parsed.protocol;
  const protocol = rawProtocol === 'tcp:' ? 'http:' : rawProtocol;
  if ((protocol !== 'http:' && protocol !== 'https:') || !parsed.hostname) {
    return { type: 'invalid', label: configured, error: 'DOCKER_HOST must use unix://, tcp://, http:// or https://' };
  }
  if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
    return { type: 'invalid', label: configured, error: 'DOCKER_HOST must not include a path, query or fragment' };
  }
  let basicAuth = null;
  if (parsed.username || parsed.password) {
    try {
      const user = decodeURIComponent(parsed.username || '');
      const pass = decodeURIComponent(parsed.password || '');
      basicAuth = Buffer.from(`${user}:${pass}`, 'utf8').toString('base64');
    } catch {
      return { type: 'invalid', label: configured, error: 'DOCKER_HOST has invalid credential encoding' };
    }
  }
  const defaultPort = rawProtocol === 'tcp:' ? 2375 : protocol === 'https:' ? 443 : 80;
  const port = parsed.port ? Number(parsed.port) : defaultPort;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { type: 'invalid', label: configured, error: 'DOCKER_HOST has an invalid port' };
  }
  const tls = {};
  if (protocol === 'https:') {
    try {
      if (process.env.DOCKER_TLS_CA) tls.ca = fs.readFileSync(process.env.DOCKER_TLS_CA);
      const cert = process.env.DOCKER_TLS_CERT;
      const key = process.env.DOCKER_TLS_KEY;
      if (cert || key) {
        if (!cert || !key) {
          return { type: 'invalid', label: configured, error: 'Set both DOCKER_TLS_CERT and DOCKER_TLS_KEY, or neither' };
        }
        tls.cert = fs.readFileSync(cert);
        tls.key = fs.readFileSync(key);
      }
    } catch (err) {
      return { type: 'invalid', label: configured, error: `Could not read Docker TLS files: ${err.message}` };
    }
  }
  const label = `${protocol}//${parsed.hostname}:${port}`;
  return { type: 'http', protocol, hostname: parsed.hostname, port, tls, basicAuth, label };
}

const ENDPOINT = parseDockerEndpoint();
const DOCKER_ENDPOINT = ENDPOINT.label;
const DOCKER_SOCKET = DOCKER_ENDPOINT; // backwards-compatible export for messages

function dockerRequest(method, apiPath, { body, timeoutMs = 20000, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    if (ENDPOINT.type === 'invalid') {
      reject(httpError(503, `Docker endpoint configuration is invalid: ${ENDPOINT.error}`));
      return;
    }
    const payload =
      body === undefined || body === null
        ? null
        : Buffer.isBuffer(body)
          ? body
          : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const reqHeaders = { ...headers };
    if (ENDPOINT.type === 'socket') reqHeaders.Host = 'docker';
    if (ENDPOINT.type === 'http' && ENDPOINT.basicAuth && !Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'authorization')) {
      reqHeaders.Authorization = `Basic ${ENDPOINT.basicAuth}`;
    }
    if (payload) {
      reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
      reqHeaders['Content-Length'] = payload.length;
    }
    const options =
      ENDPOINT.type === 'socket'
        ? { socketPath: ENDPOINT.socketPath, path: apiPath, method, headers: reqHeaders }
        : {
            protocol: ENDPOINT.protocol,
            hostname: ENDPOINT.hostname,
            port: ENDPOINT.port,
            path: apiPath,
            method,
            headers: reqHeaders,
            ...ENDPOINT.tls,
          };
    const transport = ENDPOINT.type === 'http' && ENDPOINT.protocol === 'https:' ? https : http;
    const req = transport.request(options, (res) => {
      const chunks = [];
      let total = 0;
      let tooLarge = false;
      res.on('data', (chunk) => {
        if (tooLarge) return;
        total += chunk.length;
        if (total > MAX_RESPONSE_BYTES) {
          tooLarge = true;
          req.destroy();
          reject(httpError(502, 'Docker API response is too large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        if (tooLarge) return;
        resolve({ status: res.statusCode || 0, headers: res.headers, body: Buffer.concat(chunks, total) });
      });
      res.on('error', reject);
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(Object.assign(new Error('Docker API request timed out'), { code: 'ETIMEDOUT' }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function parseBody(res) {
  if (!res.body || !res.body.length) return null;
  const text = res.body.toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function dockerErrorMessage(res) {
  const parsed = parseBody(res);
  if (parsed && typeof parsed === 'object' && parsed.message) return String(parsed.message);
  if (typeof parsed === 'string' && parsed.trim()) return parsed.trim().slice(0, 400);
  return `Docker API returned HTTP ${res.status}`;
}

function fail(op, res) {
  const message = dockerErrorMessage(res);
  if (res.status === 404) throw httpError(404, `Docker: ${message}`);
  if (res.status === 409) throw httpError(409, `Docker: ${message}`);
  throw httpError(502, `Docker ${op} failed: ${message}`);
}

function checkRef(ref, label = 'container') {
  if (typeof ref !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(ref)) {
    throw httpError(400, `Invalid Docker ${label} reference`);
  }
  return ref;
}

async function available() {
  try {
    const res = await dockerRequest('GET', '/_ping', { timeoutMs: 3000 });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function version() {
  try {
    const res = await dockerRequest('GET', '/version', { timeoutMs: 4000 });
    if (res.status !== 200) return null;
    const data = parseBody(res);
    return data && typeof data === 'object' ? { version: data.Version || null, apiVersion: data.ApiVersion || null } : null;
  } catch {
    return null;
  }
}

async function inspectContainer(refRaw) {
  const ref = checkRef(refRaw);
  const res = await dockerRequest('GET', `/containers/${encodeURIComponent(ref)}/json`, { timeoutMs: 10000 });
  if (res.status === 404) return { found: false, data: null };
  if (res.status !== 200) fail('inspect', res);
  return { found: true, data: parseBody(res) };
}

async function getSelfContainer() {
  const candidates = [];
  if (process.env.PANEL_CONTAINER_NAME) candidates.push(process.env.PANEL_CONTAINER_NAME);
  if (os.hostname()) candidates.push(os.hostname());
  candidates.push(os.hostname().slice(0, 12));
  for (const ref of new Set(candidates.filter(Boolean))) {
    try {
      const res = await inspectContainer(ref);
      if (res.found) return res.data;
    } catch {
      /* try next */
    }
  }
  return null;
}

async function listContainers(filters = {}) {
  const params = new URLSearchParams({ all: '1' });
  if (filters && Object.keys(filters).length) params.set('filters', JSON.stringify(filters));
  const res = await dockerRequest('GET', `/containers/json?${params.toString()}`, { timeoutMs: 10000 });
  if (res.status !== 200) fail('list', res);
  const data = parseBody(res);
  return Array.isArray(data) ? data : [];
}

async function inspectImage(image) {
  if (typeof image !== 'string' || !image) throw httpError(400, 'Invalid image name');
  const res = await dockerRequest('GET', `/images/${encodeURIComponent(image)}/json`, { timeoutMs: 10000 });
  if (res.status === 404) return { found: false, data: null };
  if (res.status !== 200) fail('inspect image', res);
  return { found: true, data: parseBody(res) };
}

async function pullImage(image) {
  if (typeof image !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/:@-]{0,200}$/.test(image)) {
    throw httpError(400, 'Invalid image name');
  }
  let repo = image;
  let tag = 'latest';
  const at = image.lastIndexOf('@');
  if (at > 0) {
    repo = image;
    tag = '';
  } else {
    const lastSlash = image.lastIndexOf('/');
    const lastColon = image.lastIndexOf(':');
    if (lastColon > lastSlash) {
      repo = image.slice(0, lastColon);
      tag = image.slice(lastColon + 1);
    }
  }
  const params = new URLSearchParams({ fromImage: repo });
  if (tag) params.set('tag', tag);
  const res = await new Promise((resolve, reject) => {
    const reqHeaders = {};
    if (ENDPOINT.type === 'socket') reqHeaders.Host = 'docker';
    if (ENDPOINT.type === 'http' && ENDPOINT.basicAuth) reqHeaders.Authorization = `Basic ${ENDPOINT.basicAuth}`;
    const apiPath = `/images/create?${params.toString()}`;
    const options = ENDPOINT.type === 'socket'
      ? { socketPath: ENDPOINT.socketPath, path: apiPath, method: 'POST', headers: reqHeaders }
      : { protocol: ENDPOINT.protocol, hostname: ENDPOINT.hostname, port: ENDPOINT.port, path: apiPath, method: 'POST', headers: reqHeaders, ...ENDPOINT.tls };
    const transport = ENDPOINT.type === 'http' && ENDPOINT.protocol === 'https:' ? https : http;
    const req = transport.request(options, (resp) => {
      let leftover = '';
      let pullErr = null;
      let errBuf = '';
      resp.on('data', (chunk) => {
        const str = chunk.toString('utf8');
        if (resp.statusCode !== 200) {
          if (errBuf.length < 4096) errBuf += str;
          return;
        }
        leftover += str;
        let idx;
        while ((idx = leftover.indexOf('\n')) !== -1) {
          const line = leftover.slice(0, idx).trim();
          leftover = leftover.slice(idx + 1);
          if (!line) continue;
          try {
            const obj = JSON.parse(line);
            if (!pullErr && obj && (obj.error || obj.errorDetail)) {
              pullErr = obj.error || JSON.stringify(obj.errorDetail);
            }
          } catch { /* progress noise */ }
        }
        if (leftover.length > 65536) leftover = leftover.slice(-4096);
      });
      resp.on('end', () => {
        if (resp.statusCode !== 200) return resolve({ status: resp.statusCode || 0, body: Buffer.from(errBuf) });
        if (leftover.trim()) {
          try {
            const obj = JSON.parse(leftover.trim());
            if (!pullErr && obj && (obj.error || obj.errorDetail)) pullErr = obj.error || JSON.stringify(obj.errorDetail);
          } catch { /* ignore */ }
        }
        resolve({ status: 200, pullErr });
      });
      resp.on('error', reject);
    });
    req.setTimeout(300000, () => req.destroy(Object.assign(new Error('Docker pull timed out'), { code: 'ETIMEDOUT' })));
    req.on('error', reject);
    req.end();
  });
  if (res.status !== 200) fail('pull image', res);
  if (res.pullErr) throw httpError(502, `Docker pull failed: ${res.pullErr}`);
  return true;
}

async function createContainer(name, spec) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(name)) {
    throw httpError(400, 'Invalid container name');
  }
  const res = await dockerRequest('POST', `/containers/create?name=${encodeURIComponent(name)}`, {
    body: spec,
    timeoutMs: 30000,
  });
  if (res.status !== 201) fail('create container', res);
  const data = parseBody(res);
  return data && data.Id ? data.Id : null;
}

async function startContainer(id) {
  const ref = checkRef(id);
  const res = await dockerRequest('POST', `/containers/${encodeURIComponent(ref)}/start`, { timeoutMs: 30000 });
  if (res.status === 304) return true; // already started
  if (res.status !== 204) fail('start container', res);
  return true;
}

async function stopContainer(id, timeoutSec = 10) {
  const ref = checkRef(id);
  const t = Math.max(0, Math.min(120, Math.floor(Number(timeoutSec) || 0)));
  const res = await dockerRequest('POST', `/containers/${encodeURIComponent(ref)}/stop?t=${t}`, { timeoutMs: (t + 15) * 1000 });
  if (res.status === 304) return true; // already stopped
  if (res.status !== 204) fail('stop container', res);
  return true;
}

async function restartContainer(id, timeoutSec = 10) {
  const ref = checkRef(id);
  const t = Math.max(0, Math.min(120, Math.floor(Number(timeoutSec) || 0)));
  const res = await dockerRequest('POST', `/containers/${encodeURIComponent(ref)}/restart?t=${t}`, { timeoutMs: (t + 20) * 1000 });
  if (res.status !== 204) fail('restart container', res);
  return true;
}

async function removeContainer(id, force = true) {
  const ref = checkRef(id);
  const res = await dockerRequest('DELETE', `/containers/${encodeURIComponent(ref)}?force=${force ? '1' : '0'}`, { timeoutMs: 30000 });
  if (res.status === 404) return false;
  if (res.status !== 204) fail('remove container', res);
  return true;
}

function demuxDockerLogs(buf) {
  if (!buf || !buf.length) return '';
  const framed = buf.length >= 8 && buf[0] >= 0 && buf[0] <= 2 && buf[1] === 0 && buf[2] === 0 && buf[3] === 0;
  if (!framed) return buf.toString('utf8');
  const parts = [];
  let off = 0;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off + 4);
    const start = off + 8;
    if (len > buf.length - start + 65536) break; // not a valid frame after all
    const end = Math.min(start + len, buf.length);
    parts.push(buf.subarray(start, end).toString('utf8'));
    off = start + len;
    if (off > buf.length) break;
  }
  return parts.join('');
}

async function getContainerLogs(id, { tail = 200 } = {}) {
  const ref = checkRef(id);
  const t = Math.max(1, Math.min(2000, parseInt(tail, 10) || 200));
  const res = await dockerRequest(
    'GET',
    `/containers/${encodeURIComponent(ref)}/logs?stdout=1&stderr=1&timestamps=0&tail=${t}`,
    { timeoutMs: 15000 }
  );
  if (res.status !== 200) fail('read logs', res);
  const text = demuxDockerLogs(res.body).replace(/\x1b\[[0-9;]*m/g, '');
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.length > 0);
}

async function updateContainer(id, { memoryBytes, nanoCpus } = {}) {
  const ref = checkRef(id);
  const body = {};
  if (memoryBytes === 0) {
    body.Memory = 0;
    body.MemorySwap = 0;
  } else if (Number.isFinite(memoryBytes) && memoryBytes > 0) {
    body.Memory = Math.floor(memoryBytes);
    // Keep MemorySwap aligned (equal = no swap / avoids Docker error when raising Memory past old MemorySwap)
    body.MemorySwap = Math.floor(memoryBytes) * 2;
  }
  if (nanoCpus === 0) {
    body.NanoCpus = 0;
  } else if (Number.isFinite(nanoCpus) && nanoCpus > 0) {
    body.NanoCpus = Math.floor(nanoCpus);
  }
  if (!Object.keys(body).length) return true;
  const res = await dockerRequest('POST', `/containers/${encodeURIComponent(ref)}/update`, { body, timeoutMs: 15000 });
  if (res.status !== 200) fail('update container', res);
  return true;
}

// ---------- Docker Network Helpers (shared Playit internal network) ----------

// ---------- Dynamic CIDR / Subnet Helpers (zero hardcoded conflicts) ----------

function ipToInt(ip) {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    out = ((out << 8) | n) >>> 0;
  }
  return out;
}

function intToIp(num) {
  const n = num >>> 0;
  return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
}

function parseCidr(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
  if (!m) return null;
  const ip = ipToInt(m[1]);
  const bits = Number(m[2]);
  if (ip === null || bits < 8 || bits > 30) return null;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  const start = (ip & mask) >>> 0;
  const size = Math.pow(2, 32 - bits);
  const end = (start + size - 1) >>> 0;
  return { cidr: `${intToIp(start)}/${bits}`, bits, mask, start, end, size };
}

function cidrOverlaps(a, b) {
  return a.start <= b.end && b.start <= a.end;
}

function collectUsedCidrs(networks) {
  const used = [];
  for (const net of Array.isArray(networks) ? networks : []) {
    const configs = net && net.IPAM && Array.isArray(net.IPAM.Config) ? net.IPAM.Config : [];
    for (const cfg of configs) {
      if (!cfg || !cfg.Subnet) continue;
      const parsed = parseCidr(cfg.Subnet);
      if (parsed) used.push(parsed);
    }
  }
  return used;
}

function pickFreeSubnet(existingNetworks = []) {
  const used = collectUsedCidrs(existingNetworks);
  const isFree = (cand) => !used.some((u) => cidrOverlaps(u, cand));
  // Candidate RFC1918 /24 ranges least likely to clash with home LANs / VPNs.
  const ranges = [];
  for (let b = 200; b <= 254; b++) ranges.push(`10.${b}.42.0/24`);
  for (let b = 24; b <= 31; b++) {
    for (let c = 42; c <= 200; c += 17) ranges.push(`172.${b}.${c}.0/24`);
  }
  for (let c = 180; c <= 250; c += 5) ranges.push(`192.168.${c}.0/24`);
  for (const raw of ranges) {
    const parsed = parseCidr(raw);
    if (parsed && isFree(parsed)) {
      return { subnet: parsed.cidr, gateway: intToIp((parsed.start + 1) >>> 0) };
    }
  }
  // Fall back to null so Docker's own IPAM pool assigns an unused subnet.
  return null;
}

function ipInSubnet(ipRaw, cidrRaw) {
  const ip = ipToInt(ipRaw);
  const net = parseCidr(cidrRaw);
  if (ip === null || !net) return false;
  return ip > net.start && ip < net.end;
}

function pickFreeIpInSubnet(cidrRaw, gatewayRaw, containersMap = {}) {
  const net = parseCidr(cidrRaw);
  if (!net) return null;
  const used = new Set();
  if (gatewayRaw) used.add(String(gatewayRaw).split('/')[0]);
  for (const c of Object.values(containersMap || {})) {
    if (c && c.IPv4Address) used.add(String(c.IPv4Address).split('/')[0]);
  }
  const first = (net.start + 10) >>> 0;
  const last = Math.min((net.end - 5) >>> 0, (net.start + 245) >>> 0);
  for (let n = first; n <= last; n++) {
    const candidate = intToIp(n);
    if (!used.has(candidate)) return candidate;
  }
  for (let n = (net.start + 2) >>> 0; n < net.end; n++) {
    const candidate = intToIp(n);
    if (!used.has(candidate)) return candidate;
  }
  return null;
}

async function listNetworks() {
  const res = await dockerRequest('GET', '/networks', { timeoutMs: 10000 });
  if (res.status === 403 || res.status === 404) return null;
  if (res.status !== 200) fail('list networks', res);
  const data = parseBody(res);
  return Array.isArray(data) ? data : [];
}

async function inspectNetwork(nameOrId) {
  const ref = checkRef(nameOrId, 'network');
  const res = await dockerRequest('GET', `/networks/${encodeURIComponent(ref)}`, { timeoutMs: 10000 });
  if (res.status === 404) return { found: false, data: null };
  if (res.status === 403) return { found: false, forbidden: true, data: null };
  if (res.status !== 200) fail('inspect network', res);
  return { found: true, data: parseBody(res) };
}

async function createNetwork(name, { internal = true, subnet = null, gateway = null, labels = {} } = {}) {
  const ref = checkRef(name, 'network');
  const body = {
    Name: ref,
    Driver: 'bridge',
    Internal: Boolean(internal),
    CheckDuplicate: true,
    Labels: labels,
  };
  if (subnet) {
    const cfg = { Subnet: subnet };
    if (gateway) cfg.Gateway = gateway;
    body.IPAM = { Driver: 'default', Config: [cfg] };
  }
  const res = await dockerRequest('POST', '/networks/create', { body, timeoutMs: 15000 });
  if (res.status === 403) {
    throw httpError(403, 'Docker socket proxy does not allow network management (set NETWORKS=1).');
  }
  if (res.status !== 201 && res.status !== 200) fail('create network', res);
  const data = parseBody(res);
  return data && data.Id ? data.Id : null;
}

async function ensureNetwork(name, opts = {}) {
  const existing = await inspectNetwork(name);
  if (existing.forbidden) return { available: false, id: null, data: null, subnet: null, gateway: null };
  if (existing.found) {
    const cfg = (existing.data && existing.data.IPAM && Array.isArray(existing.data.IPAM.Config) && existing.data.IPAM.Config[0]) || {};
    return { available: true, id: existing.data.Id, data: existing.data, subnet: cfg.Subnet || null, gateway: cfg.Gateway || null };
  }
  // Dynamically pick an unused subnet by inspecting ALL existing Docker networks.
  const allNets = (await listNetworks().catch(() => [])) || [];
  let chosen = opts.subnet ? { subnet: opts.subnet, gateway: opts.gateway || null } : pickFreeSubnet(allNets);
  let id = null;
  try {
    id = await createNetwork(name, {
      internal: opts.internal !== false,
      subnet: chosen ? chosen.subnet : null,
      gateway: chosen ? chosen.gateway : null,
      labels: opts.labels || {},
    });
  } catch (err) {
    // Pool overlap / race fallback: let Docker auto-allocate a free subnet.
    if (/overlap|pool|subnet|already exists/i.test(String(err.message || ''))) {
      const retryExisting = await inspectNetwork(name).catch(() => ({ found: false }));
      if (retryExisting.found) {
        const cfg = (retryExisting.data && retryExisting.data.IPAM && Array.isArray(retryExisting.data.IPAM.Config) && retryExisting.data.IPAM.Config[0]) || {};
        return { available: true, id: retryExisting.data.Id, data: retryExisting.data, subnet: cfg.Subnet || null, gateway: cfg.Gateway || null };
      }
      id = await createNetwork(name, { internal: opts.internal !== false, labels: opts.labels || {} });
    } else {
      throw err;
    }
  }
  const created = await inspectNetwork(name);
  const cfg = (created.data && created.data.IPAM && Array.isArray(created.data.IPAM.Config) && created.data.IPAM.Config[0]) || {};
  return { available: true, id, data: created.data, subnet: cfg.Subnet || null, gateway: cfg.Gateway || null };
}

async function connectContainerToNetwork(networkRef, containerRef, { ipv4Address, aliases } = {}) {
  const nRef = checkRef(networkRef, 'network');
  const cRef = checkRef(containerRef, 'container');
  const EndpointConfig = {};
  if (ipv4Address) EndpointConfig.IPAMConfig = { IPv4Address: ipv4Address };
  if (Array.isArray(aliases) && aliases.length) EndpointConfig.Aliases = aliases;
  const res = await dockerRequest('POST', `/networks/${encodeURIComponent(nRef)}/connect`, {
    body: { Container: cRef, EndpointConfig },
    timeoutMs: 15000,
  });
  if (res.status === 403) {
    throw httpError(403, 'Docker socket proxy does not allow network management (set NETWORKS=1).');
  }
  if (res.status !== 200 && res.status !== 204) fail('connect network', res);
  return true;
}

async function disconnectContainerFromNetwork(networkRef, containerRef, force = false) {
  const nRef = checkRef(networkRef, 'network');
  const cRef = checkRef(containerRef, 'container');
  const res = await dockerRequest('POST', `/networks/${encodeURIComponent(nRef)}/disconnect`, {
    body: { Container: cRef, Force: Boolean(force) },
    timeoutMs: 15000,
  });
  if (res.status === 404) return false;
  if (res.status !== 200 && res.status !== 204) fail('disconnect network', res);
  return true;
}

async function removeNetwork(nameOrId) {
  const ref = checkRef(nameOrId, 'network');
  const res = await dockerRequest('DELETE', `/networks/${encodeURIComponent(ref)}`, { timeoutMs: 15000 });
  if (res.status === 404 || res.status === 403) return false;
  if (res.status !== 204 && res.status !== 200) fail('remove network', res);
  return true;
}

async function cleanupUnusedManagedNetworks() {
  const nets = await listNetworks().catch(() => null);
  if (!Array.isArray(nets)) return [];
  const removed = [];
  for (const n of nets) {
    const labels = n && n.Labels;
    if (!labels || labels['mcpanel.role'] !== 'playit-network') continue;
    const insp = await inspectNetwork(n.Id).catch(() => ({ found: false }));
    if (!insp.found || !insp.data) continue;
    const members = (insp.data.Containers && typeof insp.data.Containers === 'object') ? Object.keys(insp.data.Containers) : [];
    if (members.length === 0) {
      const ok = await removeNetwork(n.Id).catch(() => false);
      if (ok) removed.push(n.Name || n.Id.slice(0, 12));
    }
  }
  return removed;
}

async function networksAvailable() {
  try {
    const res = await dockerRequest('GET', '/networks', { timeoutMs: 4000 });
    return res.status === 200;
  } catch {
    return false;
  }
}

/**
 * Recreate an existing container with updated published host port bindings
 * (Docker cannot change PortBindings on an existing container). Preserves
 * image, env, mounts, labels, restart policy, networks, and static IPs.
 */
async function recreateContainerWithPorts(containerRef, portBindings, { exposedPorts } = {}) {
  const ref = checkRef(containerRef);
  const insp = await inspectContainer(ref);
  if (!insp.found || !insp.data) throw httpError(404, 'Container not found');
  const info = insp.data;
  const name = String(info.Name || '').replace(/^\//, '');
  const wasRunning = Boolean(info.State && info.State.Running);
  const cfg = info.Config || {};
  const hostCfg = { ...(info.HostConfig || {}) };
  hostCfg.PortBindings = portBindings;
  const newConfig = {
    Image: cfg.Image,
    Hostname: cfg.Hostname,
    Domainname: cfg.Domainname,
    Env: cfg.Env,
    Cmd: cfg.Cmd,
    Entrypoint: cfg.Entrypoint,
    WorkingDir: cfg.WorkingDir,
    User: cfg.User,
    Labels: cfg.Labels,
    Healthcheck: cfg.Healthcheck,
    Volumes: cfg.Volumes,
    ExposedPorts: exposedPorts || cfg.ExposedPorts || {},
    Tty: cfg.Tty,
    OpenStdin: cfg.OpenStdin,
    StopSignal: cfg.StopSignal,
    StopTimeout: cfg.StopTimeout,
    HostConfig: hostCfg,
  };
  const networks = (info.NetworkSettings && info.NetworkSettings.Networks) || {};
  const primaryNet = hostCfg.NetworkMode && networks[hostCfg.NetworkMode];
  if (primaryNet && hostCfg.NetworkMode !== 'bridge' && hostCfg.NetworkMode !== 'host' && hostCfg.NetworkMode !== 'none') {
    const ep = {};
    if (primaryNet.IPAMConfig && primaryNet.IPAMConfig.IPv4Address) ep.IPAMConfig = { IPv4Address: primaryNet.IPAMConfig.IPv4Address };
    const aliases = Array.isArray(primaryNet.Aliases) ? primaryNet.Aliases.filter((a) => a && a !== info.Id.slice(0, 12)) : [];
    if (aliases.length) ep.Aliases = aliases;
    if (Object.keys(ep).length) newConfig.NetworkingConfig = { EndpointsConfig: { [hostCfg.NetworkMode]: ep } };
  }
  const backupName = `${name}-recreate-${Date.now()}`;

  if (!wasRunning) { /* no-op */ }
  else await stopContainer(info.Id, 60);
  // Rename old container as safety net before creating the replacement
  const renRes = await dockerRequest('POST', `/containers/${encodeURIComponent(info.Id)}/rename?name=${encodeURIComponent(backupName)}`, { timeoutMs: 15000 });
  if (renRes.status !== 204) {
    if (wasRunning) await startContainer(info.Id).catch(() => {});
    fail('rename container', renRes);
  }

  let newId = null;
  try {
    newId = await createContainer(name, newConfig);
    for (const [netName, netCfg] of Object.entries(networks)) {
      if (netName === 'bridge' || netName === 'host' || netName === 'none') continue;
      if (hostCfg.NetworkMode === netName) continue;
      const ipv4 = netCfg && netCfg.IPAMConfig && netCfg.IPAMConfig.IPv4Address ? netCfg.IPAMConfig.IPv4Address : undefined;
      const aliases = netCfg && Array.isArray(netCfg.Aliases) ? netCfg.Aliases.filter((a) => a && a !== info.Id.slice(0, 12)) : undefined;
      await connectContainerToNetwork(netName, newId, { ipv4Address: ipv4, aliases });
    }
    if (wasRunning) await startContainer(newId);
    await removeContainer(info.Id, true).catch(() => {});
    return { id: newId, name, wasRunning };
  } catch (err) {
    // Roll back: remove partial new container and restore original name + running state
    if (newId) await removeContainer(newId, true).catch(() => {});
    await dockerRequest('POST', `/containers/${encodeURIComponent(info.Id)}/rename?name=${encodeURIComponent(name)}`, { timeoutMs: 15000 }).catch(() => {});
    if (wasRunning) await startContainer(info.Id).catch(() => {});
    throw err;
  }
}

module.exports = {
  DOCKER_ENDPOINT,
  DOCKER_SOCKET,
  dockerRequest,
  available,
  version,
  inspectContainer,
  getSelfContainer,
  listContainers,
  inspectImage,
  pullImage,
  createContainer,
  startContainer,
  stopContainer,
  restartContainer,
  removeContainer,
  getContainerLogs,
  updateContainer,
  listNetworks,
  inspectNetwork,
  createNetwork,
  ensureNetwork,
  connectContainerToNetwork,
  disconnectContainerFromNetwork,
  removeNetwork,
  cleanupUnusedManagedNetworks,
  networksAvailable,
  recreateContainerWithPorts,
  pickFreeSubnet,
  pickFreeIpInSubnet,
  ipInSubnet,
  parseCidr,
  demuxDockerLogs,
};
