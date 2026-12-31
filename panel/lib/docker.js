'use strict';

/**
 * Tiny zero-dependency Docker Engine API client.
 *
 * The panel uses this to manage the paired playit agent container that shares
 * this server container's network namespace. Everything talks to the local
 * Docker daemon over its Unix socket (or a named pipe on Windows for tests).
 */

const http = require('http');
const os = require('os');
const { httpError } = require('./util');

const DOCKER_SOCKET = process.env.DOCKER_SOCKET || '/var/run/docker.sock';
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;

function dockerRequest(method, apiPath, { body, timeoutMs = 20000, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload =
      body === undefined || body === null
        ? null
        : Buffer.isBuffer(body)
          ? body
          : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const reqHeaders = { Host: 'docker', ...headers };
    if (payload) {
      reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
      reqHeaders['Content-Length'] = payload.length;
    }
    const req = http.request(
      {
        socketPath: DOCKER_SOCKET,
        path: apiPath,
        method,
        headers: reqHeaders,
      },
      (res) => {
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
      }
    );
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
  const res = await dockerRequest('POST', `/images/create?${params.toString()}`, { timeoutMs: 300000 });
  if (res.status !== 200) fail('pull image', res);
  // The pull endpoint streams JSON progress lines. Report the first error found.
  const text = res.body.toString('utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && (obj.error || obj.errorDetail)) {
        throw httpError(502, `Docker pull failed: ${obj.error || JSON.stringify(obj.errorDetail)}`);
      }
    } catch (err) {
      if (err && err.status) throw err;
      /* ignore non-JSON progress noise */
    }
  }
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
  if (Number.isFinite(memoryBytes) && memoryBytes > 0) body.Memory = Math.floor(memoryBytes);
  if (Number.isFinite(nanoCpus) && nanoCpus > 0) body.NanoCpus = Math.floor(nanoCpus);
  if (!Object.keys(body).length) return true;
  const res = await dockerRequest('POST', `/containers/${encodeURIComponent(ref)}/update`, { body, timeoutMs: 15000 });
  if (res.status !== 200) fail('update container', res);
  return true;
}

module.exports = {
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
  demuxDockerLogs,
};
