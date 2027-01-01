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
const restic = require('./restic');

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
  const levelName = await readLevelName(serverDir);

  let targetPaths = [];
  let worldDirs = [];
  if (kind === 'world') {
    worldDirs = await collectWorldDirs(serverDir, levelName);
    if (!worldDirs.length) throw httpError(400, 'No world folder found to back up yet');
    targetPaths = worldDirs;
  } else {
    let entries;
    try { entries = await fsp.readdir(serverDir); } catch { throw httpError(400, 'Server folder is missing'); }
    const secretExcludes = new Set(['.env', '.env.local', '.git', 'restic.key', 'session.secret', 'auth.json', 'playit.json', 'initial-password.txt', 'id_rsa', 'panel.json']);
    targetPaths = entries.filter((name) => !FULL_EXCLUDES.has(name) && !EXCLUDED_NAMES.has(name) && !secretExcludes.has(name.toLowerCase()) && !name.toLowerCase().startsWith('.env.'));
    if (!targetPaths.length) throw httpError(400, 'Nothing to back up yet');
  }

  log(`Creating deduplicated ${kind} backup…`);
  const tags = [kind, `id:${id}`];
  if (options.auto) tags.push('auto');
  if (options.loader) tags.push(`loader:${String(options.loader).slice(0, 24)}`);
  if (options.mcVersion) tags.push(`mc:${String(options.mcVersion).slice(0, 24)}`);

  const r = await restic.backupPaths(dataDir, {
    rootDir: serverDir,
    paths: targetPaths,
    tags,
    excludes: [
      '**/.DS_Store', '**/session.lock', '**/*.tmp', '**/*.tmp-*',
      '**/.env', '**/.env.*', '**/.git', '**/restic.key', '**/session.secret',
      '**/auth.json', '**/playit.json', '**/initial-password.txt', '**/id_rsa', '**/panel.json',
    ],
    log,
  });

  const meta = {
    id,
    type: kind,
    engine: 'restic',
    resticId: r.resticId,
    shortId: r.shortId,
    createdAt: new Date().toISOString(),
    sizeBytes: r.dataAdded,
    originalBytes: r.totalBytesProcessed,
    fileCount: r.totalFilesProcessed,
    filesNew: r.filesNew,
    filesChanged: r.filesChanged,
    filesUnmodified: r.filesUnmodified,
    label: typeof options.label === 'string' ? options.label.slice(0, 120) : '',
    auto: Boolean(options.auto),
    levelName,
    worldDirs: kind === 'world' ? worldDirs : [],
    mcVersion: options.mcVersion || null,
    loader: options.loader || null,
  };
  await writeJson(paths.meta, meta, 0o600);
  return meta;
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
      if (meta && meta.composite && meta.snapshotId && meta.worldBackupId) {
        seen.add(id);
        referencedParts.add(meta.worldBackupId);
        out.push({
          id,
          type: 'full',
          composite: true,
          engine: meta.engine === 'restic' || meta.fullResticId ? 'restic' : 'legacy',
          resticId: meta.fullResticId || meta.resticId || null,
          fullResticId: meta.fullResticId || null,
          shortId: meta.shortId || (meta.fullResticId ? meta.fullResticId.slice(0, 8) : null),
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
      if (!meta || meta.engine !== 'restic' || !meta.resticId) continue;
      seen.add(id);
      out.push({
        id,
        type: meta.type === 'full' ? 'full' : 'world',
        composite: false,
        engine: 'restic',
        resticId: meta.resticId,
        shortId: meta.shortId || meta.resticId.slice(0, 8),
        snapshotId: meta.snapshotId || null,
        worldBackupId: meta.worldBackupId || null,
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
      engine: 'legacy',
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

async function createCompositeFullRecord(dataDir, { snapshot, worldBackup, fullRestic = null, label = '', auto = false }) {
  const id = formatBackupId();
  const dir = backupDir(dataDir);
  await ensureDir(dir);
  const paths = backupPaths(dataDir, id);
  const meta = {
    id,
    type: 'full',
    composite: true,
    engine: snapshot.engine === 'restic' && worldBackup.engine === 'restic' ? 'restic' : 'legacy',
    fullResticId: fullRestic ? fullRestic.resticId : null,
    // Keep resticId null on composite backups when fullRestic fails so callers fall back cleanly to `-world`.
    resticId: fullRestic ? fullRestic.resticId : null,
    shortId: fullRestic ? fullRestic.shortId : (worldBackup.shortId || null),
    snapshotId: snapshot.id,
    worldBackupId: worldBackup.id,
    createdAt: new Date().toISOString(),
    sizeBytes: (Number(snapshot.sizeBytes) || 0) + (Number(worldBackup.sizeBytes) || 0) + (fullRestic ? Number(fullRestic.dataAdded) || 0 : 0),
    originalBytes: fullRestic ? (Number(fullRestic.totalBytesProcessed) || 0) : ((Number(snapshot.originalBytes) || 0) + (Number(worldBackup.originalBytes) || 0)),
    fileCount: fullRestic ? (Number(fullRestic.totalFilesProcessed) || 0) : ((Number(snapshot.fileCount) || 0) + (Number(worldBackup.fileCount) || 0)),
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
  const backups = await listBackups(dataDir, { includeParts: true });
  const meta = backups.find((b) => b.id === id);
  if (meta) return meta;
  throw httpError(404, 'Backup not found');
}

async function deleteBackup(dataDir, idRaw, options = {}) {
  const id = validateBackupId(idRaw);
  const paths = backupPaths(dataDir, id);
  let meta = null;
  try { meta = await readJson(paths.meta, null); } catch { meta = null; }
  let existed = false;
  // Compute restic snapshot IDs and part backup IDs still referenced by surviving backups
  const survivors = (await listBackups(dataDir, { includeParts: true })).filter((b) => b.id !== id);
  const keepResticIds = new Set();
  const keepPartIds = new Set();
  for (const s of survivors) {
    if (s.fullResticId) keepResticIds.add(s.fullResticId);
    if (s.engine === 'restic' && s.resticId) keepResticIds.add(s.resticId);
    if (s.composite && s.worldBackupId && /^backup-[A-Za-z0-9_-]{6,80}$/.test(s.worldBackupId)) {
      keepPartIds.add(s.worldBackupId);
      const wm = await readJson(backupPaths(dataDir, s.worldBackupId).meta, null).catch(() => null);
      if (wm && wm.engine === 'restic' && wm.resticId) keepResticIds.add(wm.resticId);
    }
  }
  const toForget = [];
  if (meta && meta.fullResticId && !keepResticIds.has(meta.fullResticId)) toForget.push(meta.fullResticId);
  if (meta && meta.engine === 'restic' && meta.resticId && !keepResticIds.has(meta.resticId)) toForget.push(meta.resticId);
  let wp = null;
  if (meta && meta.composite && meta.worldBackupId && /^backup-[A-Za-z0-9_-]{6,80}$/.test(meta.worldBackupId) && !keepPartIds.has(meta.worldBackupId)) {
    wp = backupPaths(dataDir, meta.worldBackupId);
    const wMeta = await readJson(wp.meta, null).catch(() => null);
    if (wMeta && wMeta.engine === 'restic' && wMeta.resticId && !keepResticIds.has(wMeta.resticId)) {
      toForget.push(wMeta.resticId);
    }
  }
  // Forget restic snapshots BEFORE deleting metadata so failures don't silently orphan data.
  if (toForget.length && options.skipForget !== true) {
    const uniq = [...new Set(toForget)];
    await restic.forgetSnapshots(dataDir, uniq, { prune: options.prune !== false, log: options.log || (() => {}) });
    existed = true;
  }
  try { await fsp.access(paths.archive); existed = true; } catch { /* ignore */ }
  try { await fsp.access(paths.meta); existed = true; } catch { /* ignore */ }
  await fsp.rm(paths.archive, { force: true }).catch(() => {});
  await fsp.rm(paths.meta, { force: true }).catch(() => {});
  if (wp) {
    await fsp.rm(wp.archive, { force: true }).catch(() => {});
    await fsp.rm(wp.meta, { force: true }).catch(() => {});
  }
  if (!existed) throw httpError(404, 'Backup not found');
  return { deleted: id, forgotten: toForget };
}

async function migrateLegacyBackups(dataDir, { log = () => {} } = {}) {
  const list = await listBackups(dataDir, { includeParts: true });
  const legacy = list.filter((b) => !b.composite && b.engine === 'legacy');
  const migrated = [];
  for (const b of legacy) {
    const paths = backupPaths(dataDir, b.id);
    const tmpRoot = path.join(dataDir, 'tmp', `migrate-bk-${crypto.randomBytes(5).toString('hex')}`);
    await ensureDir(tmpRoot);
    try {
      log(`Migrating legacy backup ${b.id} into restic…`);
      await extractTarGz(paths.archive, tmpRoot, { log, maxTotalBytes: 50 * 1024 * 1024 * 1024 });
      const entries = await fsp.readdir(tmpRoot);
      if (!entries.length) continue;
      const tags = [b.type === 'full' ? 'full' : 'world', `id:${b.id}`, 'migrated'];
      if (b.auto) tags.push('auto');
      if (b.loader) tags.push(`loader:${String(b.loader).slice(0, 24)}`);
      if (b.mcVersion) tags.push(`mc:${String(b.mcVersion).slice(0, 24)}`);
      const r = await restic.backupPaths(dataDir, {
        rootDir: tmpRoot,
        paths: entries,
        tags,
        timeIso: b.createdAt,
        log,
      });
      await writeJson(paths.meta, {
        ...b,
        engine: 'restic',
        resticId: r.resticId,
        shortId: r.shortId,
        sizeBytes: r.dataAdded,
        originalBytes: r.totalBytesProcessed || b.originalBytes || b.sizeBytes,
        fileCount: r.totalFilesProcessed || b.fileCount,
      }, 0o600);
      await fsp.rm(paths.archive, { force: true }).catch(() => {});
      migrated.push(b.id);
    } finally {
      await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  }
  return migrated;
}

async function pruneBackups(dataDir, { maxBackups = 10, quotaBytes = 0, protectIds = [], log = () => {} } = {}) {
  const backups = await listBackups(dataDir);
  const protectedSet = new Set((protectIds || []).filter(Boolean));
  const removed = [];
  const victims = [];
  // Prefer dropping automatic backups first, then oldest manual ones (never drop protected IDs).
  const countOrder = [...backups]
    .filter((b) => !protectedSet.has(b.id) && (!b.worldBackupId || !protectedSet.has(b.worldBackupId)))
    .sort((a, b) => {
      if (a.auto !== b.auto) return a.auto ? -1 : 1;
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    });
  let remaining = [...backups];
  while (remaining.length > Math.max(1, maxBackups)) {
    const victim = countOrder.find((b) => remaining.some((r) => r.id === b.id));
    if (!victim) break;
    victims.push({ b: victim, reason: 'retention count' });
    remaining = remaining.filter((b) => b.id !== victim.id);
  }
  if (quotaBytes > 0) {
    // Compare against backup logical size sum so standalone software snapshots in the shared restic
    // repo don't trigger over-pruning all backups down to 1 when rawBytes exceeds backupQuotaBytes.
    let total = remaining.reduce((sum, b) => sum + (Number(b.sizeBytes) || 0), 0);
    for (const b of countOrder) {
      if (total <= quotaBytes || remaining.length <= 1) break;
      if (!remaining.some((r) => r.id === b.id)) continue;
      victims.push({ b, reason: 'storage quota' });
      remaining = remaining.filter((r) => r.id !== b.id);
      total = Math.max(0, total - (Number(b.sizeBytes) || 0));
    }
  }
  // Forget restic snapshots BEFORE deleting metadata so failures never orphan chunks!
  // Never forget a restic snapshot or delete a worldBackupId still referenced by a surviving backup.
  const keepIds = new Set();
  const keepPartIds = new Set();
  for (const r of remaining) {
    if (r.fullResticId) keepIds.add(r.fullResticId);
    if (r.engine === 'restic' && r.resticId) keepIds.add(r.resticId);
    if (r.composite && r.worldBackupId && /^backup-[A-Za-z0-9_-]{6,80}$/.test(r.worldBackupId)) {
      keepPartIds.add(r.worldBackupId);
      const wMeta = await readJson(backupPaths(dataDir, r.worldBackupId).meta, null).catch(() => null);
      if (wMeta && wMeta.engine === 'restic' && wMeta.resticId) keepIds.add(wMeta.resticId);
    }
  }
  const allToForget = [];
  for (const { b } of victims) {
    if (b.fullResticId && !keepIds.has(b.fullResticId)) allToForget.push(b.fullResticId);
    if (b.engine === 'restic' && b.resticId && !keepIds.has(b.resticId)) allToForget.push(b.resticId);
    if (b.composite && b.worldBackupId && /^backup-[A-Za-z0-9_-]{6,80}$/.test(b.worldBackupId) && !keepPartIds.has(b.worldBackupId)) {
      const wMeta = await readJson(backupPaths(dataDir, b.worldBackupId).meta, null).catch(() => null);
      if (wMeta && wMeta.engine === 'restic' && wMeta.resticId && !keepIds.has(wMeta.resticId)) {
        allToForget.push(wMeta.resticId);
      }
    }
  }
  if (allToForget.length) {
    await restic.forgetSnapshots(dataDir, [...new Set(allToForget)], { prune: true, log });
  }
  for (const { b, reason } of victims) {
    try {
      await deleteBackup(dataDir, b.id, { skipForget: true });
      removed.push({ id: b.id, reason, sizeBytes: b.sizeBytes });
      log(`Pruned backup ${b.id} (${reason})`, 'debug');
    } catch { /* ignore */ }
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
  let str = String(raw || '').replace(/\\/g, '/');
  while (str.startsWith('./')) str = str.slice(2);
  if (!str || str === '.' || str.includes('\0') || str.startsWith('/') || /^[A-Za-z]:/.test(str)) {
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
  const rawStream = fs.createReadStream(archivePath);
  const gunzip = zlib.createGunzip({ chunkSize: 128 * 1024 });
  rawStream.on('error', (err) => gunzip.destroy(err));
  const source = rawStream.pipe(gunzip);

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
          const magic = header.subarray(257, 263).toString('ascii');
          const prefix = magic.startsWith('ustar') ? header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '') : '';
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
          const rawIsDir = /[\\/]$/.test(name);
          const rel = normalizeTarPath(name);
          if (rel === 'mcpanel-backup.json') {
            // Reserved metadata path; simply consume and skip.
            current = { skip: true };
          } else {
            entries++;
            if (entries > maxEntries) throw httpError(400, 'Archive contains too many entries');
            if (typeflag === '5' || rawIsDir) {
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
                  if (existing.isDirectory()) {
                    for (const d of [...directories]) {
                      if (d === rel || d.startsWith(rel + '/')) directories.delete(d);
                    }
                  }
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
  } finally {
    try { rawStream.destroy(); } catch {}
    try { gunzip.destroy(); } catch {}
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
    if (cdSize > 32 * 1024 * 1024) throw httpError(400, 'ZIP central directory is too large');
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
      await ensureParents(rel);
      const full = safeJoin(rel);
      try {
        const existing = await fsp.lstat(full);
        if (existing.isSymbolicLink() || existing.isDirectory()) {
          await fsp.rm(full, { recursive: true, force: true });
          if (existing.isDirectory()) {
            for (const d of [...directories]) {
              if (d === rel || d.startsWith(rel + '/')) directories.delete(d);
            }
          }
        }
      } catch {
        /* new file */
      }
      if (method === 8 && compSize === 0) throw httpError(400, 'Corrupt deflated ZIP entry (empty compressed stream)');
      // Stream entry directly to disk with incremental CRC32 & size check (no huge heap buffers!)
      if (!crcTable) {
        crcTable = new Int32Array(256);
        for (let n = 0; n < 256; n++) {
          let c = n;
          for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
          crcTable[n] = c;
        }
      }
      let outLen = 0;
      let crc = -1;
      const checker = new (require('stream').Transform)({
        transform(chunk, _enc, cb) {
          outLen += chunk.length;
          if (outLen > uncompSize) return cb(httpError(400, 'ZIP entry expands beyond declared size'));
          for (let i = 0; i < chunk.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ chunk[i]) & 0xff];
          cb(null, chunk);
        },
      });
      const entryIn = compSize > 0
        ? fs.createReadStream(archivePath, { start: dataStart, end: dataStart + compSize - 1, autoClose: true })
        : require('stream').Readable.from([]);
      const outStream = fs.createWriteStream(full, { mode: 0o644 });
      const { pipeline } = require('stream/promises');
      try {
        if (method === 0) {
          await pipeline(entryIn, checker, outStream);
        } else {
          await pipeline(entryIn, zlib.createInflateRaw(), checker, outStream);
        }
      } catch (err) {
        await fsp.rm(full, { force: true }).catch(() => {});
        throw httpError(400, `Could not extract ZIP entry: ${err.message}`);
      }
      if (outLen !== uncompSize) {
        await fsp.rm(full, { force: true }).catch(() => {});
        throw httpError(400, 'ZIP entry size mismatch');
      }
      if (((crc ^ -1) >>> 0) !== crcExpected) {
        await fsp.rm(full, { force: true }).catch(() => {});
        throw httpError(400, 'ZIP entry checksum mismatch');
      }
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
  migrateLegacyBackups,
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
