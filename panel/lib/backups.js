'use strict';

/**
 * Zero-dependency tar.gz backups with streaming creation and safe extraction.
 * Supports "world" (level-name and companion dimension folders) and "full"
 * server snapshots (everything except .panel, logs and crash-reports).
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { once } = require('events');
const { httpError, ensureDir, readJson, writeJson } = require('./util');

const BLOCK = 512;
const MAX_FILE_BYTES = 8 * 1024 * 1024 * 1024 - 1;
const FULL_EXCLUDES = new Set(['.panel', 'logs', 'crash-reports']);
const EXCLUDED_NAMES = new Set(['.DS_Store', 'session.lock']);

function backupDir(dataDir) {
  return path.join(dataDir, 'backups');
}

function backupPaths(dataDir, id) {
  const dir = backupDir(dataDir);
  return {
    archive: path.join(dir, `${id}.tar.gz`),
    meta: path.join(dir, `${id}.json`),
  };
}

function validateBackupId(id) {
  if (typeof id !== 'string' || !/^backup-[A-Za-z0-9_-]{6,80}$/.test(id)) {
    throw httpError(400, 'Invalid backup id');
  }
  return id;
}

function formatBackupId(date = new Date()) {
  const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-');
  return `backup-${stamp}-${crypto.randomBytes(3).toString('hex')}`;
}

async function readLevelName(serverDir) {
  try {
    const props = await fsp.readFile(path.join(serverDir, 'server.properties'), 'utf8');
    const m = props.match(/^\s*level-name\s*[=:]\s*(.+?)\s*$/m);
    if (m && /^[A-Za-z0-9._-]{1,80}$/.test(m[1].trim())) return m[1].trim();
  } catch {
    /* ignore */
  }
  return 'world';
}

async function collectWorldDirs(serverDir, levelName) {
  let entries;
  try {
    entries = await fsp.readdir(serverDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const names = new Set([levelName, `${levelName}_nether`, `${levelName}_the_end`, 'world', 'world_nether', 'world_the_end']);
  const out = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const name = entry.name;
    if (names.has(name)) {
      out.push(name);
      continue;
    }
    if (/^world(?:[_-].*)?$/i.test(name)) {
      out.push(name);
      continue;
    }
    try {
      await fsp.access(path.join(serverDir, name, 'level.dat'));
      out.push(name);
    } catch {
      /* not a world */
    }
  }
  return [...new Set(out)].sort();
}

async function walkEntries(serverDir, kind, levelName, log = () => {}) {
  const roots = [];
  if (kind === 'world') {
    roots.push(...(await collectWorldDirs(serverDir, levelName)));
    if (!roots.length) throw httpError(400, `No world folders found (expected "${levelName}")`);
  } else {
    let entries;
    try {
      entries = await fsp.readdir(serverDir, { withFileTypes: true });
    } catch {
      throw httpError(400, 'Server folder is missing');
    }
    for (const entry of entries) {
      if (FULL_EXCLUDES.has(entry.name) || entry.name.startsWith('.panel')) continue;
      if (EXCLUDED_NAMES.has(entry.name)) continue;
      roots.push(entry.name);
    }
    roots.sort();
  }

  const items = [];
  const visit = async (rel) => {
    const full = path.join(serverDir, rel);
    let stat;
    try {
      stat = await fsp.lstat(full);
    } catch {
      return;
    }
    if (stat.isSymbolicLink()) {
      log(`Skipping symlink ${rel}`, 'debug');
      return;
    }
    if (stat.isDirectory()) {
      if (EXCLUDED_NAMES.has(path.basename(rel))) return;
      items.push({ rel, type: 'dir', mtime: stat.mtimeMs });
      let entries;
      try {
        entries = await fsp.readdir(full, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (EXCLUDED_NAMES.has(entry.name)) continue;
        if (entry.name.endsWith('.tmp') || entry.name.includes('.tmp-')) continue;
        await visit(rel ? `${rel}/${entry.name}` : entry.name);
      }
    } else if (stat.isFile()) {
      if (stat.size > MAX_FILE_BYTES) throw httpError(400, `File is too large for tar: ${rel}`);
      items.push({ rel, type: 'file', size: stat.size, mtime: stat.mtimeMs });
    }
  };

  for (const root of roots) await visit(root);
  return items;
}

function splitUstarName(rel) {
  const full = Buffer.from(rel, 'utf8');
  if (full.length <= 100) return { name: full, prefix: Buffer.alloc(0) };
  const parts = rel.split('/');
  let nameParts = [];
  let nameLen = 0;
  let i = parts.length - 1;
  while (i > 0) {
    const next = Buffer.byteLength(parts[i], 'utf8') + (nameParts.length ? 1 : 0);
    if (nameLen + next > 100) break;
    nameParts.unshift(parts[i]);
    nameLen += next;
    i--;
  }
  if (!nameParts.length) throw httpError(400, `Path is too long for backup archive: ${rel}`);
  const prefixStr = parts.slice(0, i + 1).join('/');
  const nameStr = nameParts.join('/');
  const prefix = Buffer.from(prefixStr, 'utf8');
  const name = Buffer.from(nameStr, 'utf8');
  if (prefix.length > 155 || name.length > 100) throw httpError(400, `Path is too long for backup archive: ${rel}`);
  return { name, prefix };
}

function octal(value, width) {
  // width includes trailing NUL. Keep one fewer digit for safety.
  const digits = Math.max(0, width - 1);
  const s = Math.max(0, Math.floor(value)).toString(8);
  if (s.length > digits) throw httpError(400, 'Value is too large for tar header');
  return Buffer.from(s.padStart(digits, '0') + '\0', 'ascii');
}

function buildHeader(rel, type, size, mtimeMs) {
  const header = Buffer.alloc(BLOCK, 0);
  const { name, prefix } = splitUstarName(rel);
  name.copy(header, 0);
  octal(type === 'dir' ? 0o755 : 0o644, 8).copy(header, 100);
  octal(0, 8).copy(header, 108);
  octal(0, 8).copy(header, 116);
  octal(type === 'dir' ? 0 : size, 12).copy(header, 124);
  octal(Math.floor((mtimeMs || Date.now()) / 1000), 12).copy(header, 136);
  header.fill(0x20, 148, 156); // checksum placeholder
  header.write(type === 'dir' ? '5' : '0', 156, 'ascii');
  header.write('ustar\0', 257, 'ascii');
  header.write('00', 263, 'ascii');
  prefix.copy(header, 345);
  let sum = 0;
  for (const b of header) sum += b;
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
  return header;
}

async function createBackup(serverDir, dataDir, options = {}) {
  const kind = options.kind === 'full' ? 'full' : 'world';
  const log = options.log || (() => {});
  const id = formatBackupId();
  const dir = backupDir(dataDir);
  await ensureDir(dir);
  const paths = backupPaths(dataDir, id);
  const part = `${paths.archive}.part`;
  const levelName = await readLevelName(serverDir);
  log(`Collecting files for ${kind} backup…`);
  const items = await walkEntries(serverDir, kind, levelName, log);
  if (!items.length) throw httpError(400, 'Nothing to back up yet');

  const maxArchiveBytes = Number(options.maxArchiveBytes) > 0 ? Number(options.maxArchiveBytes) : 0;
  let outputBytes = 0;
  let aborted = false;
  const out = fs.createWriteStream(part, { mode: 0o600 });
  const counter = new (require('stream').Transform)({
    transform(chunk, _enc, cb) {
      outputBytes += chunk.length;
      if (maxArchiveBytes && outputBytes > maxArchiveBytes) {
        aborted = true;
        return cb(httpError(400, 'Backup exceeds the configured storage quota'));
      }
      cb(null, chunk);
    },
  });
  // Level 4 is noticeably lighter on CPU than level 6 while staying close in
  // archive size, which reduces contention with a running Minecraft server.
  const gzip = zlib.createGzip({ level: 4 });
  counter.pipe(gzip).pipe(out);

  const write = async (buf) => {
    if (aborted) throw httpError(400, 'Backup exceeds the configured storage quota');
    if (!gzip.write(buf)) await once(gzip, 'drain');
  };

  let fileCount = 0;
  let totalSourceBytes = 0;
  try {
    for (const item of items) {
      if (item.type === 'dir') {
        await write(buildHeader(item.rel + '/', 'dir', 0, item.mtime));
        continue;
      }
      await write(buildHeader(item.rel, 'file', item.size, item.mtime));
      const full = path.join(serverDir, item.rel);
      const rs = fs.createReadStream(full);
      let written = 0;
      try {
        for await (const chunk of rs) {
          if (written >= item.size) break;
          const allowed = Math.min(chunk.length, item.size - written);
          written += allowed;
          await write(allowed === chunk.length ? chunk : chunk.subarray(0, allowed));
        }
      } finally {
        rs.destroy();
      }
      if (written < item.size) {
        // File shrank while we were reading it; zero-pad so the archive stays valid.
        const zeros = Buffer.alloc(Math.min(item.size - written, 1024 * 1024));
        let left = item.size - written;
        while (left > 0) {
          const n = Math.min(left, zeros.length);
          await write(zeros.subarray(0, n));
          left -= n;
        }
      }
      const padding = (BLOCK - (item.size % BLOCK)) % BLOCK;
      if (padding) await write(Buffer.alloc(padding));
      fileCount++;
      totalSourceBytes += item.size;
    }
    await write(Buffer.alloc(BLOCK * 2));
    gzip.end();
    await Promise.race([
      once(out, 'finish'),
      new Promise((_, reject) => out.once('error', reject)),
    ]);
  } catch (err) {
    try {
      gzip.destroy();
    } catch {
      /* ignore */
    }
    try {
      out.destroy();
    } catch {
      /* ignore */
    }
    await fsp.rm(part, { force: true }).catch(() => {});
    throw err;
  }

  try {
    const stat = await fsp.stat(part);
    await fsp.rename(part, paths.archive);
    const meta = {
      id,
      type: kind,
      createdAt: new Date().toISOString(),
      sizeBytes: stat.size,
      originalBytes: totalSourceBytes,
      fileCount,
      label: typeof options.label === 'string' ? options.label.slice(0, 120) : '',
      auto: Boolean(options.auto),
      levelName,
      worldDirs: kind === 'world' ? items.filter((i) => !i.rel.includes('/')).map((i) => i.rel) : [],
      mcVersion: options.mcVersion || null,
      loader: options.loader || null,
    };
    await writeJson(paths.meta, meta, 0o600);
    return meta;
  } catch (err) {
    await fsp.rm(part, { force: true }).catch(() => {});
    throw err;
  }
}

async function listBackups(dataDir, options = {}) {
  const includeParts = options.includeParts === true;
  const dir = backupDir(dataDir);
  let names;
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  const seen = new Set();
  const out = [];
  const referencedParts = new Set();
  for (const name of names) {
    let id = null;
    let isMetaOnly = false;
    if (name.endsWith('.tar.gz')) id = name.slice(0, -'.tar.gz'.length);
    else if (name.endsWith('.json')) {
      id = name.slice(0, -'.json'.length);
      isMetaOnly = true;
    } else continue;
    if (!/^backup-[A-Za-z0-9_-]{6,80}$/.test(id) || seen.has(id)) continue;
    let meta = null;
    try {
      meta = await readJson(path.join(dir, `${id}.json`), null);
    } catch {
      meta = null;
    }
    if (isMetaOnly) {
      // Composite full backups (snapshot + world backup) only have a manifest json.
      if (!meta || !meta.composite || !meta.snapshotId || !meta.worldBackupId) continue;
      seen.add(id);
      referencedParts.add(meta.worldBackupId);
      out.push({
        id,
        type: 'full',
        composite: true,
        snapshotId: meta.snapshotId,
        worldBackupId: meta.worldBackupId,
        createdAt: meta.createdAt || new Date().toISOString(),
        sizeBytes: Number(meta.sizeBytes) || 0,
        originalBytes: Number(meta.originalBytes) || 0,
        fileCount: Number(meta.fileCount) || 0,
        label: meta.label || '',
        auto: Boolean(meta.auto),
        levelName: meta.levelName || 'world',
        worldDirs: Array.isArray(meta.worldDirs) ? meta.worldDirs : [],
        mcVersion: meta.mcVersion || null,
        loader: meta.loader || null,
        loaderVersion: meta.loaderVersion || null,
      });
      continue;
    }
    let stat;
    try {
      stat = await fsp.stat(path.join(dir, name));
    } catch {
      continue;
    }
    seen.add(id);
    out.push({
      id,
      type: meta && meta.type === 'full' ? 'full' : 'world',
      composite: Boolean(meta && meta.composite),
      snapshotId: (meta && meta.snapshotId) || null,
      worldBackupId: (meta && meta.worldBackupId) || null,
      createdAt: (meta && meta.createdAt) || stat.mtime.toISOString(),
      sizeBytes: stat.size,
      originalBytes: (meta && meta.originalBytes) || 0,
      fileCount: (meta && meta.fileCount) || 0,
      label: (meta && meta.label) || '',
      auto: Boolean(meta && meta.auto),
      levelName: (meta && meta.levelName) || 'world',
      worldDirs: (meta && Array.isArray(meta.worldDirs) && meta.worldDirs) || [],
      mcVersion: (meta && meta.mcVersion) || null,
      loader: (meta && meta.loader) || null,
      loaderVersion: (meta && meta.loaderVersion) || null,
    });
  }
  const filtered = includeParts ? out : out.filter((b) => b.composite || !referencedParts.has(b.id));
  filtered.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
  return filtered;
}

async function createCompositeFullRecord(dataDir, { snapshot, worldBackup, label = '', auto = false }) {
  const id = formatBackupId();
  const dir = backupDir(dataDir);
  await ensureDir(dir);
  const paths = backupPaths(dataDir, id);
  const meta = {
    id,
    type: 'full',
    composite: true,
    snapshotId: snapshot.id,
    worldBackupId: worldBackup.id,
    createdAt: new Date().toISOString(),
    sizeBytes: (Number(snapshot.sizeBytes) || 0) + (Number(worldBackup.sizeBytes) || 0),
    originalBytes: (Number(snapshot.originalBytes) || 0) + (Number(worldBackup.originalBytes) || 0),
    fileCount: (Number(snapshot.fileCount) || 0) + (Number(worldBackup.fileCount) || 0),
    label: typeof label === 'string' ? label.slice(0, 120) : '',
    auto: Boolean(auto),
    levelName: worldBackup.levelName || 'world',
    worldDirs: Array.isArray(worldBackup.worldDirs) ? worldBackup.worldDirs : [],
    mcVersion: snapshot.mcVersion || worldBackup.mcVersion || null,
    loader: snapshot.loader || worldBackup.loader || null,
    loaderVersion: snapshot.loaderVersion || null,
  };
  await writeJson(paths.meta, meta, 0o600);
  return meta;
}

async function getBackup(dataDir, idRaw) {
  const id = validateBackupId(idRaw);
  const paths = backupPaths(dataDir, id);
  let stat = null;
  try {
    stat = await fsp.stat(paths.archive);
  } catch {
    stat = null;
  }
  const backups = await listBackups(dataDir, { includeParts: true });
  const meta = backups.find((b) => b.id === id);
  if (meta) return meta;
  if (!stat) throw httpError(404, 'Backup not found');
  return { id, type: 'world', createdAt: stat.mtime.toISOString(), sizeBytes: stat.size, label: '', auto: false };
}

async function deleteBackup(dataDir, idRaw) {
  const id = validateBackupId(idRaw);
  const paths = backupPaths(dataDir, id);
  let meta = null;
  try { meta = await readJson(paths.meta, null); } catch { meta = null; }
  let existed = false;
  try { await fsp.access(paths.archive); existed = true; } catch { /* ignore */ }
  try { await fsp.access(paths.meta); existed = true; } catch { /* ignore */ }
  await fsp.rm(paths.archive, { force: true }).catch(() => {});
  await fsp.rm(paths.meta, { force: true }).catch(() => {});
  // If this was a composite full backup, clean up its internal world archive part
  // (software snapshots live in .panel/snapshots/ and remain independent).
  if (meta && meta.composite && meta.worldBackupId && /^backup-[A-Za-z0-9_-]{6,80}$/.test(meta.worldBackupId)) {
    const wp = backupPaths(dataDir, meta.worldBackupId);
    await fsp.rm(wp.archive, { force: true }).catch(() => {});
    await fsp.rm(wp.meta, { force: true }).catch(() => {});
  }
  if (!existed) throw httpError(404, 'Backup not found');
  return { deleted: id };
}

async function pruneBackups(dataDir, { maxBackups = 10, quotaBytes = 0, log = () => {} } = {}) {
  const backups = await listBackups(dataDir);
  const removed = [];
  const remove = async (b, reason) => {
    try {
      await deleteBackup(dataDir, b.id);
      removed.push({ id: b.id, reason, sizeBytes: b.sizeBytes });
      log(`Pruned backup ${b.id} (${reason})`, 'debug');
    } catch {
      /* ignore */
    }
  };
  // Prefer dropping automatic backups first, then oldest manual ones.
  const countOrder = [...backups].sort((a, b) => {
    if (a.auto !== b.auto) return a.auto ? -1 : 1;
    return Date.parse(a.createdAt) - Date.parse(b.createdAt);
  });
  let remaining = [...backups];
  while (remaining.length > Math.max(1, maxBackups)) {
    const victim = countOrder.find((b) => remaining.some((r) => r.id === b.id));
    if (!victim) break;
    await remove(victim, 'retention count');
    remaining = remaining.filter((b) => b.id !== victim.id);
  }
  if (quotaBytes > 0) {
    let total = remaining.reduce((sum, b) => sum + b.sizeBytes, 0);
    for (const b of countOrder) {
      if (total <= quotaBytes) break;
      if (!remaining.some((r) => r.id === b.id)) continue;
      await remove(b, 'storage quota');
      remaining = remaining.filter((r) => r.id !== b.id);
      total -= b.sizeBytes;
    }
  }
  return removed;
}

async function archiveSize(dataDir, id) {
  const meta = await getBackup(dataDir, id);
  return meta.sizeBytes;
}

function parseOctal(buf, start, len) {
  const raw = buf.subarray(start, start + len);
  const end = raw.indexOf(0);
  const s = raw.subarray(0, end === -1 ? raw.length : end).toString('ascii').trim();
  if (!s) return 0;
  if (!/^[0-7]+$/.test(s)) throw httpError(400, 'Unsupported tar header');
  return parseInt(s, 8);
}

function normalizeTarPath(raw) {
  const str = String(raw || '').replace(/\\/g, '/');
  if (!str || str.includes('\0') || str.startsWith('/') || /^[A-Za-z]:/.test(str)) {
    throw httpError(400, 'Archive contains an unsafe path');
  }
  const parts = str.split('/').filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..')) throw httpError(400, 'Archive contains path traversal');
  if (!parts.length) throw httpError(400, 'Archive contains an empty path');
  return parts.join('/');
}

async function extractTarGz(archivePath, destDir, options = {}) {
  const log = options.log || (() => {});
  const maxTotalBytes = Number(options.maxTotalBytes) > 0 ? Number(options.maxTotalBytes) : 50 * 1024 * 1024 * 1024;
  const maxEntries = Number(options.maxEntries) > 0 ? Number(options.maxEntries) : 300000;
  await ensureDir(destDir);
  const rootResolved = path.resolve(destDir);
  const source = fs.createReadStream(archivePath).pipe(zlib.createGunzip({ chunkSize: 128 * 1024 }));

  let buf = Buffer.alloc(0);
  let state = 'header';
  let current = null;
  let remaining = 0;
  let pad = 0;
  let entries = 0;
  let totalBytes = 0;
  let done = false;
  let pendingLongName = null;
  let pendingPaxPath = null;
  const directories = new Set();

  const applyTarMetadata = (metaType, data) => {
    if (metaType === 'L') {
      pendingLongName = data.toString('utf8').replace(/\0.*$/, '').replace(/\0/g, '');
      return;
    }
    if (metaType !== 'x' && metaType !== 'g') return;
    let off = 0;
    while (off < data.length) {
      const sp = data.indexOf(0x20, off);
      if (sp === -1) break;
      const len = parseInt(data.toString('ascii', off, sp), 10);
      if (!Number.isFinite(len) || len <= 0 || off + len > data.length) break;
      const body = data.subarray(sp + 1, off + len - 1);
      const eq = body.indexOf(0x3d);
      if (eq > 0) {
        const key = body.toString('ascii', 0, eq);
        const value = body.toString('utf8', eq + 1);
        if (key === 'path') pendingPaxPath = value;
      }
      off += len;
    }
  };

  const ensureParents = async (rel) => {
    const parts = rel.split('/');
    parts.pop();
    let cur = '';
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      if (directories.has(cur)) continue;
      const full = path.join(rootResolved, cur);
      await fsp.mkdir(full, { recursive: true, mode: 0o755 });
      directories.add(cur);
    }
  };

  const safeJoin = (rel) => {
    const full = path.resolve(rootResolved, rel);
    if (full !== rootResolved && !full.startsWith(rootResolved + path.sep)) {
      throw httpError(400, 'Archive contains path traversal');
    }
    return full;
  };

  try {
    for await (const chunk of source) {
      if (done) continue;
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      while (!done) {
        if (state === 'header') {
          if (buf.length < BLOCK) break;
          const header = buf.subarray(0, BLOCK);
          buf = buf.subarray(BLOCK);
          if (header.every((b) => b === 0)) {
            done = true;
            break;
          }
          let name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
          const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
          if (prefix) name = `${prefix}/${name}`;
          const size = parseOctal(header, 124, 12);
          const typeflag = String.fromCharCode(header[156] || 48);
          // Verify header checksum.
          let sum = 0;
          for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 0x20 : header[i];
          const expected = parseOctal(header, 148, 8);
          if (sum !== expected) throw httpError(400, 'Archive tar header is corrupt');
          if (typeflag === 'x' || typeflag === 'g' || typeflag === 'L' || typeflag === 'K') {
            // Extended headers carry the real long path/link path for the next entry.
            current = { skip: true, metaType: typeflag, metaChunks: [] };
            if (size > 0) {
              if (size > 1024 * 1024) throw httpError(400, 'Archive metadata entry is too large');
              remaining = size;
              pad = (BLOCK - (size % BLOCK)) % BLOCK;
              state = 'data';
              continue;
            }
            applyTarMetadata(typeflag, Buffer.alloc(0));
            current = null;
            continue;
          }
          if (pendingLongName) {
            name = pendingLongName;
            pendingLongName = null;
          }
          if (pendingPaxPath) {
            name = pendingPaxPath;
            pendingPaxPath = null;
          }
          const rel = normalizeTarPath(name);
          if (rel === 'mcpanel-backup.json') {
            // Reserved metadata path; simply consume and skip.
            current = { skip: true };
          } else {
            entries++;
            if (entries > maxEntries) throw httpError(400, 'Archive contains too many entries');
            if (typeflag === '5' || rel.endsWith('/')) {
              await ensureParents(rel);
              await fsp.mkdir(safeJoin(rel), { recursive: true, mode: 0o755 });
              directories.add(rel);
              current = { skip: true };
            } else if (typeflag === '0' || typeflag === '\0') {
              await ensureParents(rel);
              const full = safeJoin(rel);
              try {
                const existing = await fsp.lstat(full);
                if (existing.isSymbolicLink() || existing.isDirectory()) {
                  await fsp.rm(full, { recursive: true, force: true });
                }
              } catch {
                /* new file */
              }
              current = { full, rel };
              if (size > 0) {
                current.fh = await fsp.open(full, 'w', 0o644);
                remaining = size;
                pad = (BLOCK - (size % BLOCK)) % BLOCK;
                state = 'data';
                totalBytes += size;
                if (totalBytes > maxTotalBytes) throw httpError(400, 'Archive expands beyond the allowed size');
                continue;
              }
              await fsp.writeFile(full, Buffer.alloc(0), { mode: 0o644 });
              current = null;
              // consume padding for zero-size file (none)
              continue;
            } else {
              throw httpError(400, `Archive contains unsupported entry type (${typeflag})`);
            }
          }
          // Handle payload for skipped/unsupported metadata entries (dirs have size 0).
          if (current && current.skip) {
            if (size > 0) {
              remaining = size;
              pad = (BLOCK - (size % BLOCK)) % BLOCK;
              state = 'data';
              continue;
            }
            current = null;
          }
        } else if (state === 'data') {
          if (!buf.length) break;
          const take = Math.min(remaining, buf.length);
          if (current && current.metaChunks) {
            current.metaChunks.push(Buffer.from(buf.subarray(0, take)));
          } else if (current && !current.skip && current.fh) {
            await current.fh.write(buf.subarray(0, take));
          }
          buf = buf.subarray(take);
          remaining -= take;
          if (remaining === 0) {
            if (current && current.fh) {
              await current.fh.close();
              current.fh = null;
            }
            if (current && current.metaChunks) {
              applyTarMetadata(current.metaType, Buffer.concat(current.metaChunks));
            }
            current = null;
            state = pad > 0 ? 'pad' : 'header';
          }
        } else if (state === 'pad') {
          if (!buf.length) break;
          const take = Math.min(pad, buf.length);
          buf = buf.subarray(take);
          pad -= take;
          if (pad === 0) state = 'header';
        }
      }
    }
  } catch (err) {
    if (current && current.fh) await current.fh.close().catch(() => {});
    throw err;
  }
  if (state === 'data' || state === 'pad') {
    if (current && current.fh) await current.fh.close().catch(() => {});
    throw httpError(400, 'Backup archive is truncated');
  }
  log(`Extracted ${entries} archive entries.`, 'debug');
  return { entries, totalBytes };
}

/**
 * Apply an extracted backup staging folder to the server folder. Existing files are
 * moved aside first so failures can be rolled back. .panel is always preserved.
 */
async function applyExtractedBackup(serverDir, extractDir, serverDataDir, meta, log = () => {}) {
  const stagingOld = path.join(serverDataDir, 'tmp', `rollback-${crypto.randomBytes(5).toString('hex')}`);
  await ensureDir(stagingOld);
  const movedOld = [];
  const movedNew = [];
  const entries = await fsp.readdir(extractDir, { withFileTypes: true });
  const names = entries.map((e) => e.name).filter((n) => n !== '.panel');
  if (!names.length) throw httpError(400, 'Backup appears to be empty');

  try {
    // Move current targets aside.
    const targets = new Set(names);
    if (meta.type === 'world') {
      for (const d of meta.worldDirs || []) targets.add(d);
      // Also move any existing world folders with the same names.
    }
    for (const name of targets) {
      if (name === '.panel' || name.includes('/') || name.includes('\\') || name === '..' || name === '.') continue;
      const src = path.join(serverDir, name);
      try {
        await fsp.lstat(src);
      } catch {
        continue;
      }
      const dst = path.join(stagingOld, name);
      await fsp.rename(src, dst);
      movedOld.push({ name, src, dst });
    }
    for (const name of names) {
      if (name === '.panel' || name === '.' || name === '..') continue;
      await fsp.rename(path.join(extractDir, name), path.join(serverDir, name));
      movedNew.push(name);
    }
    log('Restored backup files.', 'info');
    await fsp.rm(stagingOld, { recursive: true, force: true }).catch(() => {});
    return { restored: movedNew, replaced: movedOld.map((m) => m.name) };
  } catch (err) {
    // Roll back as much as possible.
    for (const name of movedNew.reverse()) {
      await fsp.rm(path.join(serverDir, name), { recursive: true, force: true }).catch(() => {});
    }
    for (const item of movedOld.reverse()) {
      await fsp.rename(item.dst, item.src).catch(() => {});
    }
    await fsp.rm(stagingOld, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

// ------------------------------ ZIP import ------------------------------

let crcTable = null;
function crc32(buffer) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buffer.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ buffer[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

/**
 * Safe zero-dependency ZIP extractor (stored + deflate, no encryption, no
 * symlinks, no ZIP64). Used for server import archives.
 */
async function extractZip(archivePath, destDir, options = {}) {
  const log = options.log || (() => {});
  const maxTotalBytes = Number(options.maxTotalBytes) > 0 ? Number(options.maxTotalBytes) : 50 * 1024 * 1024 * 1024;
  const maxEntries = Number(options.maxEntries) > 0 ? Number(options.maxEntries) : 300000;
  const maxFileBytes = Math.min(MAX_FILE_BYTES, Number(options.maxFileBytes) > 0 ? Number(options.maxFileBytes) : MAX_FILE_BYTES);
  const fh = await fsp.open(archivePath, 'r');
  try {
    const stat = await fh.stat();
    const fileSize = stat.size;
    const tailLen = Math.min(fileSize, 65557);
    if (tailLen < 22) throw httpError(400, 'ZIP archive is truncated');
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, fileSize - tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        const commentLen = tail.readUInt16LE(i + 20);
        if (i + 22 + commentLen <= tail.length) {
          eocd = i;
          break;
        }
      }
    }
    if (eocd === -1) throw httpError(400, 'Not a valid ZIP archive');
    const diskNo = tail.readUInt16LE(eocd + 4);
    const cdDisk = tail.readUInt16LE(eocd + 6);
    const entriesDisk = tail.readUInt16LE(eocd + 8);
    const entriesTotal = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    if (diskNo !== 0 || cdDisk !== 0 || entriesDisk !== entriesTotal) {
      throw httpError(400, 'Multi-disk ZIP archives are not supported');
    }
    if (entriesTotal === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      throw httpError(400, 'ZIP64 archives are not supported. Re-archive as .tar.gz or a standard .zip.');
    }
    if (cdOffset + cdSize > fileSize) throw httpError(400, 'ZIP central directory is corrupt');
    if (entriesTotal > maxEntries) throw httpError(400, 'Archive contains too many entries');
    if (cdSize > 128 * 1024 * 1024) throw httpError(400, 'ZIP central directory is too large');
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOffset);
    await ensureDir(destDir);
    const rootResolved = path.resolve(destDir);
    const directories = new Set();
    const ensureParents = async (rel) => {
      const parts = rel.split('/');
      parts.pop();
      let cur = '';
      for (const part of parts) {
        cur = cur ? `${cur}/${part}` : part;
        if (directories.has(cur)) continue;
        await fsp.mkdir(path.join(rootResolved, cur), { recursive: true, mode: 0o755 });
        directories.add(cur);
      }
    };
    const safeJoin = (rel) => {
      const full = path.resolve(rootResolved, rel);
      if (full !== rootResolved && !full.startsWith(rootResolved + path.sep)) {
        throw httpError(400, 'Archive contains path traversal');
      }
      return full;
    };
    let off = 0;
    let entries = 0;
    let totalBytes = 0;
    while (off + 46 <= cd.length) {
      if (cd.readUInt32LE(off) !== 0x02014b50) throw httpError(400, 'ZIP central directory is corrupt');
      const flags = cd.readUInt16LE(off + 8);
      const method = cd.readUInt16LE(off + 10);
      const crcExpected = cd.readUInt32LE(off + 16);
      const compSize = cd.readUInt32LE(off + 20);
      const uncompSize = cd.readUInt32LE(off + 24);
      const nameLen = cd.readUInt16LE(off + 28);
      const extraLen = cd.readUInt16LE(off + 30);
      const commentLen = cd.readUInt16LE(off + 32);
      const diskStart = cd.readUInt16LE(off + 34);
      const extAttrs = cd.readUInt32LE(off + 38);
      const localOffset = cd.readUInt32LE(off + 42);
      const next = off + 46 + nameLen + extraLen + commentLen;
      if (next > cd.length) throw httpError(400, 'ZIP central directory is corrupt');
      if (diskStart !== 0) throw httpError(400, 'Multi-disk ZIP archives are not supported');
      if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
        throw httpError(400, 'ZIP64 archives are not supported. Re-archive as .tar.gz or a standard .zip.');
      }
      if (flags & 0x1) throw httpError(400, 'Encrypted ZIP archives are not supported');
      if (method !== 0 && method !== 8) throw httpError(400, `Unsupported ZIP compression method (${method})`);
      const rawName = cd.toString('utf8', off + 46, off + 46 + nameLen);
      const isDir = rawName.endsWith('/') || rawName.endsWith('\\');
      const unixMode = (extAttrs >>> 16) & 0xffff;
      if ((unixMode & 0o170000) === 0o120000) throw httpError(400, 'Archive contains unsupported symbolic link');
      const rel = normalizeTarPath(rawName);
      if (++entries > maxEntries) throw httpError(400, 'Archive contains too many entries');
      totalBytes += uncompSize;
      if (uncompSize > maxFileBytes) throw httpError(400, 'Archive contains a file that is too large');
      if (totalBytes > maxTotalBytes) throw httpError(400, 'Archive expands beyond the allowed size');
      if (isDir || (unixMode & 0o170000) === 0o040000) {
        await ensureParents(`${rel}/x`);
        await fsp.mkdir(safeJoin(rel), { recursive: true, mode: 0o755 });
        directories.add(rel);
        off = next;
        continue;
      }
      if (localOffset + 30 > fileSize) throw httpError(400, 'ZIP local header is corrupt');
      const lh = Buffer.alloc(30);
      await fh.read(lh, 0, 30, localOffset);
      if (lh.readUInt32LE(0) !== 0x04034b50) throw httpError(400, 'ZIP local header is corrupt');
      const localNameLen = lh.readUInt16LE(26);
      const localExtraLen = lh.readUInt16LE(28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      if (dataStart + compSize > fileSize) throw httpError(400, 'ZIP entry data is truncated');
      const compressed = Buffer.alloc(compSize);
      if (compSize > 0) await fh.read(compressed, 0, compSize, dataStart);
      let data;
      if (method === 0) {
        data = compressed;
      } else {
        try {
          data = zlib.inflateRawSync(compressed, { maxOutputLength: Math.max(1, uncompSize + 1) });
        } catch (err) {
          throw httpError(400, `Could not decompress ZIP entry: ${err.message}`);
        }
      }
      if (data.length !== uncompSize) throw httpError(400, 'ZIP entry size mismatch');
      if (crc32(data) !== crcExpected) throw httpError(400, 'ZIP entry checksum mismatch');
      await ensureParents(rel);
      const full = safeJoin(rel);
      try {
        const existing = await fsp.lstat(full);
        if (existing.isSymbolicLink() || existing.isDirectory()) await fsp.rm(full, { recursive: true, force: true });
      } catch {
        /* new file */
      }
      await fsp.writeFile(full, data, { mode: 0o644 });
      off = next;
    }
    if (entries < entriesTotal) throw httpError(400, 'ZIP archive is truncated');
    log(`Extracted ${entries} archive entries.`, 'debug');
    return { entries, totalBytes };
  } finally {
    await fh.close().catch(() => {});
  }
}

async function detectArchiveType(archivePath) {
  const fh = await fsp.open(archivePath, 'r');
  try {
    const buf = Buffer.alloc(8);
    const { bytesRead } = await fh.read(buf, 0, 8, 0);
    if (bytesRead >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) return 'tar.gz';
    if (bytesRead >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) return 'zip';
    throw httpError(400, 'Unsupported archive format. Upload a .tar.gz or .zip file.');
  } finally {
    await fh.close().catch(() => {});
  }
}

async function extractArchive(archivePath, destDir, options = {}) {
  const type = await detectArchiveType(archivePath);
  if (type === 'zip') return extractZip(archivePath, destDir, options);
  return extractTarGz(archivePath, destDir, options);
}

// ------------------------------ Server import ------------------------------

const IMPORT_ROOT_MARKERS = [
  'server.properties', 'eula.txt', 'world', 'mods', 'plugins', 'config',
  'server.jar', 'server-launch.jar', '.fabric', 'libraries', 'versions', 'start.sh', 'run.sh',
];

/** If an archive wraps everything in a single folder, import from that folder. */
async function resolveImportRoot(extractDir) {
  const entries = (await fsp.readdir(extractDir, { withFileTypes: true })).filter(
    (e) => e.name !== '__MACOSX' && e.name !== '.DS_Store'
  );
  if (entries.length === 1 && entries[0].isDirectory()) {
    const candidate = path.join(extractDir, entries[0].name);
    const children = await fsp.readdir(candidate).catch(() => []);
    if (children.some((name) => IMPORT_ROOT_MARKERS.includes(name) || /^world(_|$)/.test(name))) {
      return candidate;
    }
  }
  return extractDir;
}

/**
 * Merge an extracted import tree into the server folder.
 * - `.panel` (and `.panel-*`) at the archive root are never imported.
 * - Default mode adds new files only and leaves existing user data untouched.
 * - `replace: true` overwrites files that exist in both places but still never
 *   deletes unrelated files. Callers create a safety backup before importing.
 */
async function mergeExtractedTree(serverDir, sourceRoot, options = {}) {
  const log = options.log || (() => {});
  const replace = options.replace === true;
  const stats = { added: 0, replaced: 0, skipped: 0, directories: 0, bytesAdded: 0 };
  const root = path.resolve(serverDir);

  const walk = async (relDir) => {
    const srcDir = path.join(sourceRoot, relDir);
    const entries = await fsp.readdir(srcDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const name = entry.name;
      if (!relDir && (name === '.panel' || name.startsWith('.panel-'))) continue;
      if (name === '.DS_Store' || name === 'session.lock' || name === '__MACOSX') continue;
      const rel = relDir ? `${relDir}/${name}` : name;
      const src = path.join(sourceRoot, rel);
      const dest = path.resolve(root, rel);
      if (dest !== root && !dest.startsWith(root + path.sep)) throw httpError(400, 'Archive contains path traversal');
      let st;
      try {
        st = await fsp.lstat(src);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        let destStat = null;
        try {
          destStat = await fsp.lstat(dest);
        } catch {
          /* new */
        }
        if (destStat && !destStat.isDirectory()) {
          if (!replace) {
            stats.skipped++;
            continue;
          }
          await fsp.rm(dest, { recursive: true, force: true });
          destStat = null;
        }
        if (!destStat) {
          await fsp.mkdir(dest, { recursive: true, mode: 0o755 });
          stats.directories++;
        }
        await walk(rel);
        continue;
      }
      if (!st.isFile()) continue;
      let existing = null;
      try {
        existing = await fsp.lstat(dest);
      } catch {
        /* new */
      }
      if (existing && !replace) {
        stats.skipped++;
        continue;
      }
      await fsp.mkdir(path.dirname(dest), { recursive: true, mode: 0o755 });
      const tmp = `${dest}.import-${crypto.randomBytes(4).toString('hex')}`;
      try {
        await fsp.copyFile(src, tmp);
        if (existing) {
          if (existing.isDirectory()) await fsp.rm(dest, { recursive: true, force: true });
          else await fsp.rm(dest, { force: true });
          await fsp.rename(tmp, dest);
          stats.replaced++;
        } else {
          await fsp.rename(tmp, dest);
          stats.added++;
        }
        stats.bytesAdded += st.size;
      } catch (err) {
        await fsp.rm(tmp, { force: true }).catch(() => {});
        throw err;
      }
    }
  };
  await walk('');
  log(
    `Import ${replace ? 'replace' : 'merge'}: ${stats.added} added, ${stats.replaced} replaced, ${stats.skipped} existing files kept.`,
    'info'
  );
  return stats;
}

module.exports = {
  BLOCK,
  buildHeader,
  backupDir,
  backupPaths,
  validateBackupId,
  formatBackupId,
  readLevelName,
  collectWorldDirs,
  createBackup,
  createCompositeFullRecord,
  listBackups,
  getBackup,
  deleteBackup,
  pruneBackups,
  archiveSize,
  extractTarGz,
  extractZip,
  extractArchive,
  detectArchiveType,
  resolveImportRoot,
  mergeExtractedTree,
  applyExtractedBackup,
};
