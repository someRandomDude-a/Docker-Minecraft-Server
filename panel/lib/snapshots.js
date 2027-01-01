'use strict';

/**
 * Server software snapshots (separate from world backups).
 *
 * A snapshot captures the runnable server software layer — loader JARs,
 * libraries, versions, mods, plugins, configs and launch metadata — without
 * touching world data, player lists, auth, or playit secrets.
 *
 * Full backups compose a software snapshot + a world backup so users can roll
 * back software independently of worlds, or restore both together.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { once } = require('events');
const { httpError, ensureDir, readJson, writeJson } = require('./util');
const { BLOCK, buildHeader, extractTarGz } = require('./backups');
const restic = require('./restic');

const MAX_FILE_BYTES = 8 * 1024 * 1024 * 1024 - 1;
const EXCLUDED_NAMES = new Set(['.DS_Store', 'session.lock']);

// Directories that belong strictly to server software / modpack content.
const SOFTWARE_DIRS = [
  '.fabric',
  '.quilt',
  'libraries',
  'versions',
  'mods',
  'plugins',
  'config',
  'defaultconfigs',
  'kubejs',
  'scripts',
  'resourcepacks',
  'shaderpacks',
  'patchouli_books',
  'global_packs',
  'coremods',
  'asm',
];

const SOFTWARE_FILES = new Set([
  'server.jar',
  'server-launch.jar',
  'run.sh',
  'run.bat',
  'user_jvm_args.txt',
  'fabric-server-launch.jar',
  'fabric-server-launcher.properties',
]);

const SOFTWARE_FILE_RE = /^(?:forge|neoforge|paper|purpur|spigot|fabric|quilt|minecraft_server)[^/\\]*\.jar$/i;
const PANEL_META_FILES = ['launch.json', 'launch.args', 'mods.json'];

function snapshotDir(dataDir) {
  return path.join(dataDir, 'snapshots');
}

function snapshotPaths(dataDir, id) {
  const dir = snapshotDir(dataDir);
  return {
    archive: path.join(dir, `${id}.tar.gz`),
    meta: path.join(dir, `${id}.json`),
  };
}

function validateSnapshotId(id) {
  if (typeof id !== 'string' || !/^snap-[A-Za-z0-9_-]{6,80}$/.test(id)) {
    throw httpError(400, 'Invalid snapshot id');
  }
  return id;
}

function formatSnapshotId(date = new Date()) {
  const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-');
  return `snap-${stamp}-${crypto.randomBytes(3).toString('hex')}`;
}

function isSoftwareFile(name) {
  return SOFTWARE_FILES.has(name) || SOFTWARE_FILE_RE.test(name);
}

async function collectSoftwareRoots(serverDir) {
  let entries;
  try {
    entries = await fsp.readdir(serverDir, { withFileTypes: true });
  } catch {
    throw httpError(400, 'Server folder is missing');
  }
  const dirSet = new Set(SOFTWARE_DIRS);
  const roots = [];
  for (const entry of entries) {
    if (EXCLUDED_NAMES.has(entry.name)) continue;
    if (entry.isDirectory() && dirSet.has(entry.name)) {
      roots.push(entry.name);
    } else if (entry.isFile() && isSoftwareFile(entry.name)) {
      roots.push(entry.name);
    }
  }
  return roots.sort();
}

async function walkSoftwareEntries(serverDir, dataDir, log = () => {}) {
  const roots = await collectSoftwareRoots(serverDir);
  const items = [];
  let modCount = 0;
  let pluginCount = 0;

  const visit = async (baseDir, rel, prefix = '') => {
    const full = path.join(baseDir, rel);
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
    const tarRel = prefix ? `${prefix}/${rel}` : rel;
    if (stat.isDirectory()) {
      if (EXCLUDED_NAMES.has(path.basename(rel))) return;
      items.push({ baseDir, rel, tarRel, type: 'dir', mtime: stat.mtimeMs });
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
        await visit(baseDir, `${rel}/${entry.name}`, prefix);
      }
    } else if (stat.isFile()) {
      if (stat.size > MAX_FILE_BYTES) throw httpError(400, `File is too large for tar: ${rel}`);
      if (/^mods\/[^/]+\.jar(?:\.disabled)?$/i.test(rel)) modCount++;
      if (/^plugins\/[^/]+\.jar(?:\.disabled)?$/i.test(rel)) pluginCount++;
      items.push({ baseDir, rel, tarRel, type: 'file', size: stat.size, mtime: stat.mtimeMs });
    }
  };

  for (const root of roots) await visit(serverDir, root);

  // Include panel launch & mod manifests under _mcpanel/ so version info and mod
  // identifications come back cleanly when restoring a snapshot.
  for (const name of PANEL_META_FILES) {
    const full = path.join(dataDir, name);
    try {
      const stat = await fsp.lstat(full);
      if (stat.isFile()) {
        items.push({ baseDir: dataDir, rel: name, tarRel: `_mcpanel/${name}`, type: 'file', size: stat.size, mtime: stat.mtimeMs });
      }
    } catch {
      /* optional */
    }
  }
  return { items, roots, modCount, pluginCount };
}

async function createSnapshot(serverDir, dataDir, options = {}) {
  const log = options.log || (() => {});
  const id = formatSnapshotId();
  const dir = snapshotDir(dataDir);
  await ensureDir(dir);
  const paths = snapshotPaths(dataDir, id);

  log('Collecting server software files for deduplicated snapshot…');
  const { items, roots, modCount, pluginCount } = await walkSoftwareEntries(serverDir, dataDir, log);
  if (!roots.length && !items.length) throw httpError(400, 'No server software files found to snapshot yet');

  const backupTargets = [...roots];
  for (const name of PANEL_META_FILES) {
    const p = path.join(dataDir, name);
    try {
      const st = await fsp.stat(p);
      if (st.isFile()) backupTargets.push(path.join('.panel', name));
    } catch { /* optional */ }
  }
  if (!backupTargets.length) throw httpError(400, 'No server software files found to snapshot yet');

  const tags = ['snapshot', `id:${id}`];
  if (options.auto) tags.push('auto');
  if (options.loader) tags.push(`loader:${String(options.loader).slice(0, 24)}`);
  if (options.mcVersion) tags.push(`mc:${String(options.mcVersion).slice(0, 24)}`);

  const r = await restic.backupPaths(dataDir, {
    rootDir: serverDir,
    paths: backupTargets,
    tags,
    excludes: ['**/.DS_Store', '**/session.lock', '**/*.tmp', '**/*.tmp-*'],
    log,
  });

  const meta = {
    id,
    type: 'snapshot',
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
    modCount,
    pluginCount,
    roots,
    label: typeof options.label === 'string' ? options.label.slice(0, 120) : '',
    auto: Boolean(options.auto),
    mcVersion: options.mcVersion || null,
    loader: options.loader || null,
    loaderVersion: options.loaderVersion || null,
    build: options.build || null,
    linkedBackupId: options.linkedBackupId || null,
  };
  await writeJson(paths.meta, meta, 0o600);
  return meta;
}

async function listSnapshots(dataDir) {
  const dir = snapshotDir(dataDir);
  let names;
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  const seen = new Set();
  const out = [];
  for (const name of names) {
    let id = null;
    let isMetaOnly = false;
    if (name.endsWith('.tar.gz')) id = name.slice(0, -'.tar.gz'.length);
    else if (name.endsWith('.json')) {
      id = name.slice(0, -'.json'.length);
      isMetaOnly = true;
    } else continue;
    if (!/^snap-[A-Za-z0-9_-]{6,80}$/.test(id) || seen.has(id)) continue;

    const meta = await readJson(path.join(dir, `${id}.json`), null).catch(() => null);
    if (isMetaOnly) {
      if (!meta || meta.engine !== 'restic' || !meta.resticId) continue;
      seen.add(id);
      out.push({
        id,
        type: 'snapshot',
        engine: 'restic',
        resticId: meta.resticId,
        shortId: meta.shortId || meta.resticId.slice(0, 8),
        createdAt: meta.createdAt || new Date().toISOString(),
        sizeBytes: Number(meta.sizeBytes) || 0,
        originalBytes: Number(meta.originalBytes) || 0,
        fileCount: Number(meta.fileCount) || 0,
        modCount: Number(meta.modCount) || 0,
        pluginCount: Number(meta.pluginCount) || 0,
        roots: Array.isArray(meta.roots) ? meta.roots : [],
        label: meta.label || '',
        auto: Boolean(meta.auto),
        mcVersion: meta.mcVersion || null,
        loader: meta.loader || null,
        loaderVersion: meta.loaderVersion || null,
        build: meta.build || null,
        linkedBackupId: meta.linkedBackupId || null,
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
      type: 'snapshot',
      engine: 'legacy',
      createdAt: (meta && meta.createdAt) || stat.mtime.toISOString(),
      sizeBytes: stat.size,
      originalBytes: (meta && meta.originalBytes) || 0,
      fileCount: (meta && meta.fileCount) || 0,
      modCount: (meta && meta.modCount) || 0,
      pluginCount: (meta && meta.pluginCount) || 0,
      roots: (meta && Array.isArray(meta.roots) && meta.roots) || [],
      label: (meta && meta.label) || '',
      auto: Boolean(meta && meta.auto),
      mcVersion: (meta && meta.mcVersion) || null,
      loader: (meta && meta.loader) || null,
      loaderVersion: (meta && meta.loaderVersion) || null,
      build: (meta && meta.build) || null,
      linkedBackupId: (meta && meta.linkedBackupId) || null,
    });
  }
  out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
  return out;
}

async function getSnapshot(dataDir, idRaw) {
  const id = validateSnapshotId(idRaw);
  const list = await listSnapshots(dataDir);
  const found = list.find((s) => s.id === id);
  if (found) return found;
  throw httpError(404, 'Snapshot not found');
}

async function deleteSnapshot(dataDir, idRaw, options = {}) {
  const id = validateSnapshotId(idRaw);
  const paths = snapshotPaths(dataDir, id);
  const meta = await readJson(paths.meta, null).catch(() => null);
  let existed = false;
  if (meta && meta.engine === 'restic' && meta.resticId) {
    existed = true;
    await restic.forgetSnapshots(dataDir, [meta.resticId], { prune: options.prune !== false, log: options.log || (() => {}) });
  }
  try { await fsp.access(paths.archive); existed = true; } catch { /* missing */ }
  try { await fsp.access(paths.meta); existed = true; } catch { /* missing */ }
  await fsp.rm(paths.archive, { force: true }).catch(() => {});
  await fsp.rm(paths.meta, { force: true }).catch(() => {});
  if (!existed) throw httpError(404, 'Snapshot not found');
  return { deleted: id };
}

/**
 * Restore a software snapshot into serverDir.
 * Supports both restic deduplicated snapshots and legacy `.tar.gz` archives.
 */
async function applySnapshot(serverDir, dataDir, idRaw, options = {}) {
  const log = options.log || (() => {});
  const meta = await getSnapshot(dataDir, idRaw);
  const tmpRoot = path.join(dataDir, 'tmp', `snap-restore-${crypto.randomBytes(6).toString('hex')}`);
  const rollbackDir = path.join(dataDir, 'tmp', `snap-rollback-${crypto.randomBytes(5).toString('hex')}`);
  await ensureDir(tmpRoot);
  await ensureDir(rollbackDir);
  const movedOld = [];
  const movedNew = [];
  const metaOld = [];
  const metaNew = [];

  try {
    if (meta.engine === 'restic' && meta.resticId) {
      log(`Restoring snapshot ${meta.id} from restic…`);
      await restic.restoreSnapshot(dataDir, meta.resticId, tmpRoot, { log });
    } else {
      log(`Extracting legacy snapshot ${meta.id}…`);
      await extractTarGz(snapshotPaths(dataDir, meta.id).archive, tmpRoot, {
        log,
        maxTotalBytes: Number(options.maxTotalBytes) > 0 ? Number(options.maxTotalBytes) : 50 * 1024 * 1024 * 1024,
      });
    }

    const extractedEntries = await fsp.readdir(tmpRoot, { withFileTypes: true });
    const newRoots = extractedEntries.map((e) => e.name).filter((n) => n !== '_mcpanel' && n !== '.panel');
    const existingRoots = await collectSoftwareRoots(serverDir);
    const toRemove = new Set([...existingRoots, ...newRoots]);

    for (const name of toRemove) {
      if (name === '.panel' || name.includes('/') || name.includes('\\') || name === '.' || name === '..') continue;
      const src = path.join(serverDir, name);
      try {
        await fsp.lstat(src);
      } catch {
        continue;
      }
      const dst = path.join(rollbackDir, name);
      await fsp.rename(src, dst);
      movedOld.push({ name, src, dst });
    }
    for (const name of newRoots) {
      await fsp.rename(path.join(tmpRoot, name), path.join(serverDir, name));
      movedNew.push(name);
    }

    // Restore launch / mod manifest metadata safely (supports both _mcpanel & .panel layouts).
    const metaStageLegacy = path.join(tmpRoot, '_mcpanel');
    const metaStageRestic = path.join(tmpRoot, '.panel');
    const metaRollback = path.join(rollbackDir, '_mcpanel');
    await ensureDir(metaRollback);
    for (const name of PANEL_META_FILES) {
      const target = path.join(dataDir, name);
      let src = path.join(metaStageRestic, name);
      try { await fsp.lstat(src); } catch { src = path.join(metaStageLegacy, name); }
      let hasOld = false;
      try {
        await fsp.lstat(target);
        hasOld = true;
      } catch { /* none */ }
      if (hasOld) {
        const bak = path.join(metaRollback, name);
        await fsp.rename(target, bak);
        metaOld.push({ name, target, bak });
      }
      try {
        await fsp.lstat(src);
        await fsp.rename(src, target);
        metaNew.push(target);
      } catch {
        /* snapshot didn't include this optional file */
      }
    }

    log(`Restored server snapshot ${meta.id}.`, 'info');
    return { restored: meta.id, loader: meta.loader, mcVersion: meta.mcVersion, restoredRoots: movedNew, replacedRoots: movedOld.map((m) => m.name) };
  } catch (err) {
    for (const target of metaNew.reverse()) await fsp.rm(target, { force: true }).catch(() => {});
    for (const m of metaOld.reverse()) await fsp.rename(m.bak, m.target).catch(() => {});
    for (const name of movedNew.reverse()) await fsp.rm(path.join(serverDir, name), { recursive: true, force: true }).catch(() => {});
    for (const m of movedOld.reverse()) await fsp.rename(m.dst, m.src).catch(() => {});
    throw err;
  } finally {
    await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    await fsp.rm(rollbackDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function migrateLegacySnapshots(dataDir, { log = () => {} } = {}) {
  const list = await listSnapshots(dataDir);
  const legacy = list.filter((s) => s.engine === 'legacy');
  const migrated = [];
  for (const snap of legacy) {
    const paths = snapshotPaths(dataDir, snap.id);
    const tmpRoot = path.join(dataDir, 'tmp', `migrate-snap-${crypto.randomBytes(5).toString('hex')}`);
    await ensureDir(tmpRoot);
    try {
      log(`Migrating legacy snapshot ${snap.id} into restic…`);
      await extractTarGz(paths.archive, tmpRoot, { log, maxTotalBytes: 50 * 1024 * 1024 * 1024 });
      const entries = (await fsp.readdir(tmpRoot)).filter((n) => n !== '_mcpanel');
      const targets = [...entries];
      const legacyMeta = path.join(tmpRoot, '_mcpanel');
      try {
        await fsp.lstat(legacyMeta);
        const dstPanel = path.join(tmpRoot, '.panel');
        await ensureDir(dstPanel);
        for (const fn of PANEL_META_FILES) {
          try { await fsp.rename(path.join(legacyMeta, fn), path.join(dstPanel, fn)); targets.push(path.join('.panel', fn)); } catch { /* optional */ }
        }
      } catch { /* no _mcpanel */ }
      if (!targets.length) continue;
      const tags = ['snapshot', `id:${snap.id}`, 'migrated'];
      if (snap.auto) tags.push('auto');
      if (snap.loader) tags.push(`loader:${String(snap.loader).slice(0, 24)}`);
      if (snap.mcVersion) tags.push(`mc:${String(snap.mcVersion).slice(0, 24)}`);
      const r = await restic.backupPaths(dataDir, {
        rootDir: tmpRoot,
        paths: targets,
        tags,
        timeIso: snap.createdAt,
        log,
      });
      await writeJson(paths.meta, {
        ...snap,
        engine: 'restic',
        resticId: r.resticId,
        shortId: r.shortId,
        sizeBytes: r.dataAdded,
        originalBytes: r.totalBytesProcessed || snap.originalBytes || snap.sizeBytes,
        fileCount: r.totalFilesProcessed || snap.fileCount,
      }, 0o600);
      await fsp.rm(paths.archive, { force: true }).catch(() => {});
      migrated.push(snap.id);
    } finally {
      await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  }
  return migrated;
}

async function clearModsDir(serverDir, log = () => {}) {
  const modsDir = path.join(serverDir, 'mods');
  let removed = 0;
  try {
    const entries = await fsp.readdir(modsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && (entry.name.endsWith('.jar') || entry.name.endsWith('.jar.disabled'))) {
        await fsp.rm(path.join(modsDir, entry.name), { force: true }).catch(() => {});
        removed++;
      }
    }
  } catch {
    /* no mods dir */
  }
  await writeJson(path.join(serverDir, '.panel', 'mods.json'), { version: 1, mods: {} }, 0o600).catch(() => {});
  if (removed) log(`Cleared ${removed} mod file${removed === 1 ? '' : 's'} for loader switch.`, 'info');
  return removed;
}

module.exports = {
  snapshotDir,
  snapshotPaths,
  validateSnapshotId,
  formatSnapshotId,
  collectSoftwareRoots,
  createSnapshot,
  listSnapshots,
  getSnapshot,
  deleteSnapshot,
  applySnapshot,
  migrateLegacySnapshots,
  clearModsDir,
  SOFTWARE_DIRS,
  PANEL_META_FILES,
};
