'use strict';

/**
 * Secure, strictly whitelisted server configuration & text file editor.
 *
 * Security model:
 *  - No arbitrary file uploads or creation of executable files.
 *  - Canonical realpath containment inside serverDir (blocks ../ and symlink escapes).
 *  - Explicitly blocks .panel, .env, .git, and binary/world directories.
 *  - Strictly whitelists editable text extensions (.json, .yaml, .yml, .toml,
 *    .properties, .cfg, .conf, .ini, .txt, .mcmeta, .snbt, .lang) + read-only .log.
 *  - Validates JSON syntax before atomic write and enforces a 2 MB size cap.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { httpError, ensureDir, atomicWrite } = require('./util');

const MAX_FILE_BYTES = 2 * 1024 * 1024;

const EDITABLE_EXTS = {
  '.json': 'json',
  '.json5': 'json',
  '.mcmeta': 'json',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.toml': 'toml',
  '.properties': 'properties',
  '.cfg': 'ini',
  '.conf': 'ini',
  '.ini': 'ini',
  '.txt': 'text',
  '.snbt': 'snbt',
  '.lang': 'properties',
};

const READONLY_EXTS = {
  '.log': 'log',
};

const BLOCKED_TOP_DIRS = new Set(['.panel', '.git', '.fabric', '.cache', 'libraries', 'versions', 'cache', 'crash-reports']);
const BLOCKED_NAMES = new Set(['.env', '.env.local', 'id_rsa', 'playit.json', 'auth.json', 'panel.json']);

function normalizeRelPath(raw) {
  const s = String(raw || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!s) return '';
  if (s.includes('\0')) throw httpError(400, 'Invalid path');
  const parts = s.split('/');
  for (const p of parts) {
    if (!p || p === '.' || p === '..') throw httpError(400, 'Invalid path segment');
    if (BLOCKED_NAMES.has(p.toLowerCase())) throw httpError(403, 'Access to this file is restricted');
  }
  if (BLOCKED_TOP_DIRS.has(parts[0].toLowerCase())) {
    throw httpError(403, 'This directory is managed internally and cannot be edited');
  }
  return parts.join('/');
}

function classifyFile(filename) {
  const lower = String(filename || '').toLowerCase();
  if (BLOCKED_NAMES.has(lower)) return null;
  const ext = path.extname(lower);
  if (EDITABLE_EXTS[ext]) return { lang: EDITABLE_EXTS[ext], editable: true, ext };
  if (READONLY_EXTS[ext]) return { lang: READONLY_EXTS[ext], editable: false, ext };
  return null;
}

async function resolveSafePath(serverDir, relRaw) {
  const rel = normalizeRelPath(relRaw);
  const rootReal = await fsp.realpath(serverDir);
  const target = rel ? path.join(rootReal, ...rel.split('/')) : rootReal;
  const resolved = path.resolve(target);
  if (resolved !== rootReal && !resolved.startsWith(rootReal + path.sep)) {
    throw httpError(403, 'Path escapes server directory');
  }
  // Check existing realpath to block symlinks pointing outside serverDir
  try {
    const targetReal = await fsp.realpath(resolved);
    if (targetReal !== rootReal && !targetReal.startsWith(rootReal + path.sep)) {
      throw httpError(403, 'Symlink target escapes server directory');
    }
    return { rel, full: targetReal, exists: true };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { rel, full: resolved, exists: false };
    }
    throw err;
  }
}

async function listDir(serverDir, relRaw = '') {
  const { rel, full, exists } = await resolveSafePath(serverDir, relRaw);
  if (!exists) throw httpError(404, 'Directory not found');
  const st = await fsp.stat(full);
  if (!st.isDirectory()) throw httpError(400, 'Path is not a directory');

  const rawEntries = await fsp.readdir(full, { withFileTypes: true });
  const dirs = [];
  const files = [];

  for (const ent of rawEntries) {
    const name = ent.name;
    if (name.startsWith('.') && name !== '.mcmeta') continue;
    if (!rel && BLOCKED_TOP_DIRS.has(name.toLowerCase())) continue;
    if (BLOCKED_NAMES.has(name.toLowerCase())) continue;
    // Skip raw binary world folders so users don't get lost in .mca/.dat internals
    if (rel === 'world' && ['region', 'entities', 'poi', 'DIM-1', 'DIM1', 'players', 'playerdata', 'stats', 'advancements', 'dimensions'].includes(name)) {
      continue;
    }
    const childRel = rel ? `${rel}/${name}` : name;
    const childFull = path.join(full, name);
    if (ent.isDirectory()) {
      dirs.push({ name, path: childRel, type: 'dir' });
    } else if (ent.isFile()) {
      const info = classifyFile(name);
      if (!info) continue;
      const fst = await fsp.stat(childFull).catch(() => null);
      if (!fst) continue;
      files.push({
        name,
        path: childRel,
        type: 'file',
        lang: info.lang,
        editable: info.editable,
        size: fst.size,
        mtimeMs: Math.floor(fst.mtimeMs),
        tooLarge: fst.size > MAX_FILE_BYTES,
      });
    }
  }

  dirs.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return { path: rel, entries: [...dirs, ...files] };
}

async function readFile(serverDir, relRaw) {
  if (!relRaw) throw httpError(400, 'File path is required');
  const { rel, full, exists } = await resolveSafePath(serverDir, relRaw);
  if (!exists) throw httpError(404, 'File not found');
  const info = classifyFile(path.basename(full));
  if (!info) throw httpError(403, 'This file type cannot be opened in the editor');
  const st = await fsp.stat(full);
  if (!st.isFile()) throw httpError(400, 'Path is not a file');
  if (st.size > MAX_FILE_BYTES) {
    throw httpError(413, `File is too large to edit (${Math.round(st.size / 1024)} KB, limit 2 MB)`);
  }
  const content = await fsp.readFile(full, 'utf8');
  return {
    path: rel,
    name: path.basename(full),
    lang: info.lang,
    editable: info.editable,
    size: st.size,
    mtimeMs: Math.floor(st.mtimeMs),
    content,
  };
}

async function writeFile(serverDir, relRaw, content) {
  if (!relRaw) throw httpError(400, 'File path is required');
  if (typeof content !== 'string') throw httpError(400, 'File content must be text');
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > MAX_FILE_BYTES) {
    throw httpError(413, `File content exceeds 2 MB limit`);
  }
  const { rel, full, exists } = await resolveSafePath(serverDir, relRaw);
  if (!exists) throw httpError(404, 'Only existing whitelisted config files can be edited');
  const info = classifyFile(path.basename(full));
  if (!info || !info.editable) {
    throw httpError(403, 'This file type is read-only or not permitted for editing');
  }

  // Strict JSON validation before touching disk!
  if (info.ext === '.json' || info.ext === '.mcmeta') {
    try {
      JSON.parse(content);
    } catch (err) {
      throw httpError(400, `Invalid JSON: ${err.message}`);
    }
  }

  // Save a lightweight safety backup inside .panel/file-backups/ before overwriting
  try {
    const bakDir = path.join(serverDir, '.panel', 'file-backups');
    await ensureDir(bakDir);
    const hash = crypto.createHash('sha1').update(rel).digest('hex').slice(0, 12);
    const bakFile = path.join(bakDir, `${hash}-${path.basename(full)}.bak`);
    await fsp.copyFile(full, bakFile).catch(() => {});
  } catch { /* non-fatal */ }

  await atomicWrite(full, content, 0o644);
  const st = await fsp.stat(full);
  return {
    ok: true,
    path: rel,
    name: path.basename(full),
    size: st.size,
    mtimeMs: Math.floor(st.mtimeMs),
  };
}

module.exports = {
  listDir,
  readFile,
  writeFile,
  classifyFile,
  MAX_FILE_BYTES,
};
