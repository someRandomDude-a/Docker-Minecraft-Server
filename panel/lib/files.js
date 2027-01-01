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
const BLOCKED_NAMES = new Set(['.env', '.env.local', 'id_rsa', 'playit.json', 'auth.json', 'panel.json', 'restic.key', 'session.secret', 'initial-password.txt']);

function normalizeRelPath(raw) {
  const s = String(raw || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!s) return '';
  if (s.includes('\0')) throw httpError(400, 'Invalid path');
  const parts = s.split('/');
  for (const p of parts) {
    if (!p || p === '.' || p === '..') throw httpError(400, 'Invalid path segment');
    const low = p.toLowerCase();
    if (BLOCKED_NAMES.has(low) || low.startsWith('.env.')) throw httpError(403, 'Access to this file is restricted');
  }
  if (BLOCKED_TOP_DIRS.has(parts[0].toLowerCase())) {
    throw httpError(403, 'This directory is managed internally and cannot be edited');
  }
  return parts.join('/');
}

function classifyFile(filename) {
  const lower = String(filename || '').toLowerCase();
  if (BLOCKED_NAMES.has(lower) || lower.startsWith('.env.')) return null;
  const ext = path.extname(lower);
  if (EDITABLE_EXTS[ext]) return { lang: EDITABLE_EXTS[ext], editable: true, ext };
  if (READONLY_EXTS[ext]) return { lang: READONLY_EXTS[ext], editable: false, ext };
  return null;
}

function assertAllowedResolvedRel(rootReal, targetReal) {
  const realRel = path.relative(rootReal, targetReal);
  if (realRel === '..' || realRel.startsWith('..' + path.sep) || path.isAbsolute(realRel)) {
    throw httpError(403, 'Symlink target escapes server directory');
  }
  const segs = realRel ? realRel.split(path.sep).filter(Boolean) : [];
  if (segs.length && BLOCKED_TOP_DIRS.has(segs[0].toLowerCase())) {
    throw httpError(403, 'Symlink target points into a protected directory');
  }
  for (const seg of segs) {
    const low = seg.toLowerCase();
    if (BLOCKED_NAMES.has(low) || low.startsWith('.env.')) {
      throw httpError(403, 'Symlink target points to a protected file');
    }
  }
  return realRel;
}

async function resolveSafePath(serverDir, relRaw) {
  const rel = normalizeRelPath(relRaw);
  const rootReal = await fsp.realpath(serverDir);
  const target = rel ? path.join(rootReal, ...rel.split('/')) : rootReal;
  const resolved = path.resolve(target);
  if (resolved !== rootReal && !resolved.startsWith(rootReal + path.sep)) {
    throw httpError(403, 'Path escapes server directory');
  }
  // Check existing realpath to block symlinks pointing outside serverDir or into .panel/secrets
  try {
    const targetReal = await fsp.realpath(resolved);
    if (targetReal !== rootReal && !targetReal.startsWith(rootReal + path.sep)) {
      throw httpError(403, 'Symlink target escapes server directory');
    }
    assertAllowedResolvedRel(rootReal, targetReal);
    return { rel, full: targetReal, exists: true };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      // Walk upward to verify the deepest existing ancestor is safely inside rootReal and not blocked
      let ancestor = path.dirname(resolved);
      while (ancestor && ancestor !== rootReal && ancestor.startsWith(rootReal + path.sep)) {
        try {
          const ancReal = await fsp.realpath(ancestor);
          if (ancReal !== rootReal && !ancReal.startsWith(rootReal + path.sep)) {
            throw httpError(403, 'Symlink ancestor escapes server directory');
          }
          assertAllowedResolvedRel(rootReal, ancReal);
          const tail = path.relative(ancestor, resolved);
          const safeFull = path.resolve(ancReal, tail);
          if (!safeFull.startsWith(rootReal + path.sep)) {
            throw httpError(403, 'Resolved path escapes server directory');
          }
          return { rel, full: safeFull, exists: false };
        } catch (aErr) {
          if (aErr && aErr.code === 'ENOENT') {
            ancestor = path.dirname(ancestor);
            continue;
          }
          throw aErr;
        }
      }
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

async function undoLastFileEdit(serverDir, relRaw) {
  if (!relRaw) throw httpError(400, 'File path is required');
  const { rel, full, exists } = await resolveSafePath(serverDir, relRaw);
  const info = classifyFile(path.basename(full));
  if (!info || !info.editable) {
    throw httpError(403, 'This file type is read-only or not permitted for restore');
  }
  if (exists) {
    const lst = await fsp.lstat(full).catch(() => null);
    if (lst && (lst.isSymbolicLink() || lst.isDirectory())) {
      throw httpError(400, 'Cannot overwrite a directory or symbolic link');
    }
  } else {
    const lst = await fsp.lstat(full).catch(() => null);
    if (lst && lst.isSymbolicLink()) throw httpError(403, 'Refusing to follow dangling symbolic link');
  }
  const bakDir = path.join(serverDir, '.panel', 'file-backups');
  const hash = crypto.createHash('sha1').update(rel).digest('hex').slice(0, 12);
  const bakFile = path.join(bakDir, `${hash}-${path.basename(full)}.bak`);
  try {
    await fsp.access(bakFile);
  } catch {
    throw httpError(404, 'No undo backup exists for this file');
  }
  const bakBuf = await fsp.readFile(bakFile);
  await atomicWrite(full, bakBuf, 0o644);
  await fsp.rm(bakFile, { force: true }).catch(() => {});
  const st = await fsp.stat(full);
  return { ok: true, path: rel, name: path.basename(full), size: st.size, mtimeMs: Math.floor(st.mtimeMs) };
}

module.exports = {
  listDir,
  readFile,
  writeFile,
  undoLastFileEdit,
  classifyFile,
  resolveSafePath,
  normalizeRelPath,
  MAX_FILE_BYTES,
};
