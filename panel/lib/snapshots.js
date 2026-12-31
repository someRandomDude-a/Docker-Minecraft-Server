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
  const part = `${paths.archive}.part`;

  log('Collecting server software files for snapshot…');
  const { items, roots, modCount, pluginCount } = await walkSoftwareEntries(serverDir, dataDir, log);
  if (!items.length) throw httpError(400, 'No server software files found to snapshot yet');

  const maxArchiveBytes = Number(options.maxArchiveBytes) > 0 ? Number(options.maxArchiveBytes) : 0;
  let outputBytes = 0;
  let aborted = false;
  const out = fs.createWriteStream(part, { mode: 0o600 });
  const counter = new (require('stream').Transform)({
    transform(chunk, _enc, cb) {
      outputBytes += chunk.length;
      if (maxArchiveBytes && outputBytes > maxArchiveBytes) {
        aborted = true;
        return cb(httpError(400, 'Snapshot exceeds the configured storage quota'));
      }
      cb(null, chunk);
    },
  });
  const gzip = zlib.createGzip({ level: 4 });
  counter.pipe(gzip).pipe(out);

  const write = async (buf) => {
    if (aborted) throw httpError(400, 'Snapshot exceeds the configured storage quota');
    if (!gzip.write(buf)) await once(gzip, 'drain');
  };

  let fileCount = 0;
  let totalSourceBytes = 0;
  try {
    for (const item of items) {
      if (item.type === 'dir') {
        await write(buildHeader(item.tarRel + '/', 'dir', 0, item.mtime));
        continue;
      }
      await write(buildHeader(item.tarRel, 'file', item.size, item.mtime));
      const full = path.join(item.baseDir, item.rel);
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
    try { gzip.destroy(); } catch { /* ignore */ }
    try { out.destroy(); } catch { /* ignore */ }
    await fsp.rm(part, { force: true }).catch(() => {});
    throw err;
  }

  try {
    const stat = await fsp.stat(part);
    await fsp.rename(part, paths.archive);
    const meta = {
      id,
      type: 'snapshot',
      createdAt: new Date().toISOString(),
      sizeBytes: stat.size,
      originalBytes: totalSourceBytes,
      fileCount,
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
  } catch (err) {
    await fsp.rm(part, { force: true }).catch(() => {});
    throw err;
  }
}

async function listSnapshots(dataDir) {
  const dir = snapshotDir(dataDir);
  let names;
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    if (!name.endsWith('.tar.gz')) continue;
    const id = name.slice(0, -'.tar.gz'.length);
    if (!/^snap-[A-Za-z0-9_-]{6,80}$/.test(id)) continue;
    let stat;
    try {
      stat = await fsp.stat(path.join(dir, name));
    } catch {
      continue;
    }
    const meta = await readJson(path.join(dir, `${id}.json`), null).catch(() => null);
    out.push({
      id,
      type: 'snapshot',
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
  const paths = snapshotPaths(dataDir, id);
  let stat;
  try {
    stat = await fsp.stat(paths.archive);
  } catch {
    throw httpError(404, 'Snapshot not found');
  }
  const list = await listSnapshots(dataDir);
  return list.find((s) => s.id === id) || {
    id,
    type: 'snapshot',
    createdAt: stat.mtime.toISOString(),
    sizeBytes: stat.size,
    label: '',
    auto: false,
  };
}

async function deleteSnapshot(dataDir, idRaw) {
  const id = validateSnapshotId(idRaw);
  const paths = snapshotPaths(dataDir, id);
  let existed = false;
  try {
    await fsp.access(paths.archive);
    existed = true;
  } catch {
    /* missing */
  }
  await fsp.rm(paths.archive, { force: true }).catch(() => {});
  await fsp.rm(paths.meta, { force: true }).catch(() => {});
  if (!existed) throw httpError(404, 'Snapshot not found');
  return { deleted: id };
}

/**
 * Restore a software snapshot into serverDir.
 * - Replaces ONLY the server software layer (JARs, libraries, mods, plugins,
 *   configs, launch metadata). Worlds, player lists and secrets are untouched.
 * - Removes stale managed software roots before placing snapshot entries so
 *   switching back from e.g. Forge -> Fabric leaves no conflicting JARs/mods.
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
    log(`Extracting snapshot ${meta.id}…`);
    await extractTarGz(snapshotPaths(dataDir, meta.id).archive, tmpRoot, {
      log,
      maxTotalBytes: Number(options.maxTotalBytes) > 0 ? Number(options.maxTotalBytes) : 50 * 1024 * 1024 * 1024,
    });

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

    // Restore launch / mod manifest metadata safely.
    const metaStage = path.join(tmpRoot, '_mcpanel');
    const metaRollback = path.join(rollbackDir, '_mcpanel');
    await ensureDir(metaRollback);
    for (const name of PANEL_META_FILES) {
      const target = path.join(dataDir, name);
      const src = path.join(metaStage, name);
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
  clearModsDir,
  SOFTWARE_DIRS,
};
