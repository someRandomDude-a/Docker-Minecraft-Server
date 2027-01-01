'use strict';

const fsp = require('fs').promises;
const path = require('path');
const { atomicWrite, httpError } = require('./util');
const { validateSettingValue } = require('./settings-schema');

const KEY_RE = /^[A-Za-z0-9._-]{1,128}$/;
const UNSAFE_PROP_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
const PROP_LINE_RE = /^\s*((?:\\.|[^=:\s\\])+)\s*[=:]\s*(.*)$/;

function unescapeValue(v) {
  return String(v).replace(/\\(u[0-9a-fA-F]{4}|[\\ntr:=#! ])/g, (_m, seq) => {
    if (seq.length === 5 && seq[0] === 'u') {
      return String.fromCharCode(parseInt(seq.slice(1), 16));
    }
    if (seq === 'n') return '\n';
    if (seq === 't') return '\t';
    if (seq === 'r') return '\r';
    return seq;
  });
}

function escapeValue(v) {
  return String(v)
    .replace(/\\/g, '\\\\')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/([:=])/g, '\\$1');
}

function parseProperties(text) {
  const entries = [];
  const map = Object.create(null);
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    const m = line.match(PROP_LINE_RE);
    if (!m) continue;
    const key = unescapeValue(m[1]);
    if (UNSAFE_PROP_KEYS.has(key)) continue;
    const value = unescapeValue(m[2]);
    if (!Object.prototype.hasOwnProperty.call(map, key)) entries.push(key);
    map[key] = value;
  }
  return { entries, map };
}

function updatePropertiesText(text, updates) {
  const remaining = new Map(Object.entries(updates));
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      out.push(line);
      continue;
    }
    const m = line.match(PROP_LINE_RE);
    if (!m) {
      out.push(line);
      continue;
    }
    const key = unescapeValue(m[1]);
    if (remaining.has(key)) {
      out.push(`${key}=${escapeValue(remaining.get(key))}`);
      remaining.delete(key);
    } else {
      out.push(line);
    }
  }
  for (const [key, value] of remaining) out.push(`${key}=${escapeValue(value)}`);
  return out.join('\n');
}

function validatePropertyValue(key, value) {
  if (typeof key !== 'string' || !KEY_RE.test(key) || UNSAFE_PROP_KEYS.has(key)) throw httpError(400, 'Invalid property key');
  return validateSettingValue(key, value);
}

async function readSettings(serverDir) {
  let text = '';
  try {
    text = await fsp.readFile(path.join(serverDir, 'server.properties'), 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const { entries, map } = parseProperties(text);
  let eula = false;
  try {
    const eulaText = await fsp.readFile(path.join(serverDir, 'eula.txt'), 'utf8');
    eula = /^\s*eula\s*=\s*true\s*$/im.test(eulaText);
  } catch {
    /* no eula file */
  }
  return { entries, properties: map, eula, raw: text };
}

/**
 * Automatically accept the Minecraft EULA (eula=true). The panel always keeps
 * this accepted so starting, installing and importing never stall on the prompt.
 */
async function ensureEula(serverDir) {
  const eulaFile = path.join(serverDir, 'eula.txt');
  let text = '';
  try {
    text = await fsp.readFile(eulaFile, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (/^\s*eula\s*=\s*true\s*$/im.test(text)) return { accepted: true, changed: false };
  let next;
  if (/^\s*eula\s*=/im.test(text)) {
    next = text.replace(/^\s*eula\s*=.*$/im, 'eula=true');
  } else {
    next = (text && !text.endsWith('\n') ? text + '\n' : text) + 'eula=true\n';
  }
  await atomicWrite(eulaFile, next, 0o644);
  return { accepted: true, changed: true };
}

async function writeSettings(serverDir, updates, eula) {
  if (updates !== undefined && (updates === null || typeof updates !== 'object' || Array.isArray(updates))) {
    throw httpError(400, 'properties must be an object');
  }
  const validated = {};
  for (const [key, value] of Object.entries(updates || {})) {
    validated[key] = validatePropertyValue(key, value);
  }
  const file = path.join(serverDir, 'server.properties');
  let text = '';
  try {
    text = await fsp.readFile(file, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (Object.keys(validated).length) {
    const next = updatePropertiesText(text, validated);
    await atomicWrite(file, next.endsWith('\n') ? next : next + '\n', 0o644);
  }
  if (typeof eula === 'boolean') {
    const eulaFile = path.join(serverDir, 'eula.txt');
    let eulaText = 'eula=false\n';
    try {
      eulaText = await fsp.readFile(eulaFile, 'utf8');
    } catch {
      /* create */
    }
    if (/^\s*eula\s*=/im.test(eulaText)) {
      eulaText = eulaText.replace(/^\s*eula\s*=.*$/im, `eula=${eula ? 'true' : 'false'}`);
    } else {
      eulaText = (eulaText.endsWith('\n') || !eulaText ? eulaText : eulaText + '\n') + `eula=${eula ? 'true' : 'false'}\n`;
    }
    await atomicWrite(eulaFile, eulaText, 0o644);
  }
  return readSettings(serverDir);
}

async function writeRawSettings(serverDir, raw) {
  if (typeof raw !== 'string') throw httpError(400, 'raw properties text must be a string');
  if (raw.length > 512 * 1024) throw httpError(400, 'server.properties is too large');
  if (raw.includes('\0')) throw httpError(400, 'Invalid characters in server.properties');
  const text = raw.replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 4096) throw httpError(400, `Line ${i + 1} is too long`);
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    const m = line.match(PROP_LINE_RE);
    if (!m) throw httpError(400, `Line ${i + 1} is not a valid key=value entry`);
    const key = unescapeValue(m[1]);
    if (!KEY_RE.test(key) || UNSAFE_PROP_KEYS.has(key)) throw httpError(400, `Line ${i + 1} has an invalid property key`);
    validatePropertyValue(key, unescapeValue(m[2]));
  }
  const file = path.join(serverDir, 'server.properties');
  const out = text && !text.endsWith('\n') ? text + '\n' : text;
  await atomicWrite(file, out, 0o644);
  // EULA is always kept accepted automatically.
  await ensureEula(serverDir);
  return readSettings(serverDir);
}

module.exports = {
  parseProperties,
  updatePropertiesText,
  readSettings,
  writeSettings,
  writeRawSettings,
  ensureEula,
  validatePropertyValue,
  KEY_RE,
};
