'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function httpError(status, message, details) {
  return new HttpError(status, message, details);
}

/** Serialize async mutations so two operations never touch the server at once. */
class AsyncLock {
  constructor() {
    this.tail = Promise.resolve();
  }

  run(fn) {
    const result = this.tail.then(fn, fn);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }
}

async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
}

async function readJson(file, fallback = null) {
  try {
    const raw = await fsp.readFile(file, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

async function atomicWrite(file, data, mode = 0o600) {
  await ensureDir(path.dirname(file));
  const tmp = `${file}.tmp-${crypto.randomBytes(6).toString('hex')}`;
  await fsp.writeFile(tmp, data, { mode });
  try {
    await fsp.rename(tmp, file);
  } catch (err) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

async function writeJson(file, value, mode = 0o600) {
  await atomicWrite(file, JSON.stringify(value, null, 2) + '\n', mode);
}

function safeEqual(a, b) {
  // Hash both sides with SHA-256 to eliminate length timing leaks on variable-length secrets.
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Returns a safe basename or throws. Never allows path separators / traversal. */
function safeFilename(name, allowed = /^[A-Za-z0-9._+()\[\] ~,@#&'!-]+$/) {
  if (typeof name !== 'string' || !name || name.length > 160) {
    throw httpError(400, 'Invalid filename');
  }
  if (name !== path.basename(name) || name.includes('/') || name.includes('\\') || name.includes('\0')) {
    throw httpError(400, 'Invalid filename');
  }
  if (name === '.' || name === '..' || !allowed.test(name)) {
    throw httpError(400, 'Invalid filename');
  }
  return name;
}

function safeId(value, label = 'id', max = 80) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._+~-]{1,160}$/.test(value) || value.length > max) {
    throw httpError(400, `Invalid ${label}`);
  }
  if (value === '.' || value === '..' || value.includes('..') || value.startsWith('-')) {
    throw httpError(400, `Invalid ${label}`);
  }
  return value;
}

function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

function sanitizeModFilename(name) {
  const base = path.basename(String(name || 'mod.jar')).replace(/[^A-Za-z0-9._+()\[\] -]/g, '_');
  let out = base.replace(/^\.+/, '').slice(0, 120);
  if (!out) out = 'mod';
  if (!/\.jar$/i.test(out)) out += '.jar';
  return out;
}

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

module.exports = {
  HttpError,
  httpError,
  AsyncLock,
  ensureDir,
  readJson,
  atomicWrite,
  writeJson,
  safeEqual,
  safeFilename,
  safeId,
  naturalCompare,
  sanitizeModFilename,
  plainObject,
};
