'use strict';

const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { httpError } = require('./util');

const USER_AGENT = process.env.PANEL_USER_AGENT || 'MinecraftServerPanel/1.0 (self-hosted panel)';
const MAX_JSON_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 5;

/** Validator receives a URL object and must return true for allowed upstream hosts. */
function checkUrl(raw, validator) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw httpError(400, 'Invalid upstream URL');
  }
  if (u.protocol !== 'https:') throw httpError(400, 'Only HTTPS upstream URLs are allowed');
  if (u.username || u.password) throw httpError(400, 'Credentials in URLs are not allowed');
  if (!validator(u)) throw httpError(400, 'Upstream host is not allowed');
  return u;
}

async function fetchWithRedirects(rawUrl, validator, options = {}) {
  let current = checkUrl(rawUrl, validator).toString();
  let curHeaders = { ...(options.headers || {}) };
  let curMethod = options.method || 'GET';
  let curBody = options.body;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const res = await fetch(current, {
      method: curMethod,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: options.accept || '*/*',
        ...curHeaders,
      },
      body: curBody,
      redirect: 'manual',
      signal: AbortSignal.timeout(options.timeoutMs || 20000),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw httpError(502, 'Upstream returned an invalid redirect');
      if (res.body) await res.body.cancel().catch(() => {});
      const prevOrigin = new URL(current).origin;
      current = new URL(loc, current).toString();
      checkUrl(current, validator);
      // Strip sensitive headers on cross-origin redirect
      if (new URL(current).origin !== prevOrigin) {
        for (const k of Object.keys(curHeaders)) {
          if (/^(authorization|cookie|proxy-authorization)$/i.test(k)) delete curHeaders[k];
        }
      }
      if ((res.status === 301 || res.status === 302 || res.status === 303) && curMethod !== 'GET' && curMethod !== 'HEAD') {
        curMethod = 'GET';
        curBody = undefined;
      }
      continue;
    }
    return { res, finalUrl: current };
  }
  throw httpError(502, 'Too many upstream redirects');
}

async function readBodyLimited(res, maxBytes) {
  if (!res.body) return Buffer.alloc(0);
  const len = Number(res.headers.get('content-length') || 0);
  if (len && len > maxBytes) throw httpError(502, 'Upstream response is too large');
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.length;
    if (total > maxBytes) throw httpError(502, 'Upstream response is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

async function fetchJson(rawUrl, validator, options = {}) {
  const { res, finalUrl } = await fetchWithRedirects(rawUrl, validator, {
    ...options,
    accept: 'application/json',
  });
  if (!res.ok) {
    if (res.body) await res.body.cancel().catch(() => {});
    throw httpError(res.status === 404 ? 404 : 502, `Upstream request failed (${res.status})`);
  }
  const buf = await readBodyLimited(res, options.maxBytes || MAX_JSON_BYTES);
  try {
    return { data: JSON.parse(buf.toString('utf8')), url: finalUrl };
  } catch {
    throw httpError(502, 'Upstream returned invalid JSON');
  }
}

async function fetchText(rawUrl, validator, options = {}) {
  const { res, finalUrl } = await fetchWithRedirects(rawUrl, validator, options);
  if (!res.ok) {
    if (res.body) await res.body.cancel().catch(() => {});
    throw httpError(res.status === 404 ? 404 : 502, `Upstream request failed (${res.status})`);
  }
  const buf = await readBodyLimited(res, options.maxBytes || 4 * 1024 * 1024);
  return { text: buf.toString('utf8'), url: finalUrl };
}

async function fetchBuffer(rawUrl, validator, options = {}) {
  const { res, finalUrl } = await fetchWithRedirects(rawUrl, validator, {
    timeoutMs: options.timeoutMs || 15000,
    accept: options.accept || '*/*',
  });
  if (!res.ok) {
    if (res.body) await res.body.cancel().catch(() => {});
    throw httpError(res.status === 404 ? 404 : 502, `Upstream request failed (${res.status})`);
  }
  const buffer = await readBodyLimited(res, options.maxBytes || 2 * 1024 * 1024);
  return { buffer, contentType: res.headers.get('content-type') || '', finalUrl };
}

/**
 * Download to a file with streaming size limit + hash verification.
 * `hashes` may contain sha1 / sha256 / sha512 hex digests.
 */
async function downloadToFile(rawUrl, destPath, validator, options = {}) {
  const maxBytes = options.maxBytes || 256 * 1024 * 1024;
  const { res, finalUrl } = await fetchWithRedirects(rawUrl, validator, {
    timeoutMs: options.timeoutMs || 120000,
    accept: 'application/octet-stream,*/*',
  });
  if (!res.ok || !res.body) {
    if (res.body) await res.body.cancel().catch(() => {});
    throw httpError(502, `Download failed (${res.status})`);
  }
  const len = Number(res.headers.get('content-length') || 0);
  if (len && len > maxBytes) {
    await res.body.cancel().catch(() => {});
    throw httpError(502, 'File is larger than the allowed limit');
  }

  const ALLOWED_HASHES = new Set(['sha1', 'sha256', 'sha512']);
  const wanted = Object.entries(options.hashes || {}).filter(([, v]) => typeof v === 'string' && v);
  const hashers = {};
  for (const [algo] of wanted) {
    if (!ALLOWED_HASHES.has(algo)) throw httpError(400, `Unsupported hash algorithm: ${algo}`);
    hashers[algo] = crypto.createHash(algo);
  }

  let size = 0;
  const counter = new (require('stream').Transform)({
    transform(chunk, _enc, cb) {
      size += chunk.length;
      if (size > maxBytes) return cb(httpError(502, 'File is larger than the allowed limit'));
      for (const h of Object.values(hashers)) h.update(chunk);
      cb(null, chunk);
    },
  });

  const tmp = `${destPath}.part-${crypto.randomBytes(6).toString('hex')}`;
  try {
    await fsp.mkdir(require('path').dirname(destPath), { recursive: true });
    await pipeline(Readable.fromWeb(res.body), counter, fs.createWriteStream(tmp, { mode: 0o644 }));
    for (const [algo, expected] of wanted) {
      const actualBuf = Buffer.from(hashers[algo].digest('hex').toLowerCase());
      const expBuf = Buffer.from(expected.toLowerCase());
      if (actualBuf.length !== expBuf.length || !crypto.timingSafeEqual(actualBuf, expBuf)) {
        throw httpError(502, `Checksum verification failed (${algo})`);
      }
    }
    // Validate basic JAR magic when requested so HTML error pages can't masquerade as jars.
    if (options.expectJar) {
      const fh = await fsp.open(tmp, 'r');
      try {
        const buf = Buffer.alloc(4);
        await fh.read(buf, 0, 4, 0);
        if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw httpError(502, 'Downloaded file is not a valid JAR');
      } finally {
        await fh.close();
      }
    }
    await fsp.rename(tmp, destPath);
    return { size, finalUrl };
  } catch (err) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

const hostIs = (...hosts) => (u) => hosts.includes(u.hostname);
const hostSuffix = (suffix) => (u) => u.hostname === suffix || u.hostname.endsWith('.' + suffix);

module.exports = {
  USER_AGENT,
  fetchJson,
  fetchText,
  fetchBuffer,
  downloadToFile,
  checkUrl,
  hostIs,
  hostSuffix,
};
