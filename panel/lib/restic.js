'use strict';

/**
 * Lightweight zero-dependency wrapper around the `restic` CLI.
 *
 * - One repository per server: `<dataDir>/restic-repo`
 * - Auto-managed encryption key: `<dataDir>/restic.key` (mode 0600)
 * - Zero idle overhead: CLI runs only during backup, restore, ZIP download,
 *   stats check, or prune (0 MB RAM / 0% CPU when idle).
 * - Safe process execution: always `shell: false` with validated argument arrays.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { httpError, ensureDir } = require('./util');

const RESTIC_ID_RE = /^[a-f0-9]{8,64}$/i;
let _availCache = null; // { available: boolean, version: string|null, checkedAt: number }
const _statsCache = new Map(); // repoPath -> { at, data }

function repoDir(dataDir) {
  return path.join(dataDir, 'restic-repo');
}

function keyFile(dataDir) {
  return path.join(dataDir, 'restic.key');
}

function cacheDir(dataDir) {
  return path.join(dataDir, 'restic-cache');
}

function validateResticId(id) {
  const s = String(id || '').trim();
  if (!RESTIC_ID_RE.test(s)) throw httpError(400, 'Invalid restic snapshot id');
  return s;
}

function invalidateStats(dataDir) {
  _statsCache.delete(repoDir(dataDir));
}

async function ensureKey(dataDir) {
  const kf = keyFile(dataDir);
  await ensureDir(dataDir);
  try {
    const st = await fsp.stat(kf);
    if (st.isFile() && st.size >= 16) return kf;
  } catch { /* check repo below */ }
  // Never overwrite a missing/corrupt key if the repo already exists!
  if (await isInitialized(dataDir)) {
    throw httpError(500, 'restic repository exists but restic.key is missing or invalid; refusing to overwrite key');
  }
  const secret = crypto.randomBytes(32).toString('base64url');
  try {
    await fsp.writeFile(kf, `${secret}\n`, { mode: 0o600, flag: 'wx' });
  } catch (err) {
    if (err && err.code === 'EEXIST') return kf;
    throw err;
  }
  return kf;
}

function buildEnv(dataDir) {
  const safe = {};
  for (const k of ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'USER']) {
    if (process.env[k] !== undefined) safe[k] = process.env[k];
  }
  return {
    ...safe,
    RESTIC_REPOSITORY: repoDir(dataDir),
    RESTIC_PASSWORD_FILE: keyFile(dataDir),
    RESTIC_CACHE_DIR: cacheDir(dataDir),
    RESTIC_PROGRESS_FPS: '0.5',
  };
}

function runRestic(args, { env = process.env, cwd = undefined, onLine = null, timeoutMs = 30 * 60 * 1000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('restic', args, {
      env,
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    let stdout = '';
    let stderr = '';
    let lineBuf = '';
    let settled = false;
    const timer = timeoutMs > 0 ? setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      setTimeout(() => {
        if (child.exitCode === null) {
          try { child.kill('SIGKILL'); } catch { /* ignore */ }
        }
      }, 6000).unref?.();
      reject(httpError(504, `restic timed out (${args[0]})`));
    }, timeoutMs) : null;
    if (timer && timer.unref) timer.unref();

    child.stdout.on('data', (chunk) => {
      const txt = chunk.toString('utf8');
      if (stdout.length < 4 * 1024 * 1024) stdout += txt;
      if (onLine) {
        lineBuf += txt;
        let idx;
        while ((idx = lineBuf.indexOf('\n')) >= 0) {
          const line = lineBuf.slice(0, idx).trim();
          lineBuf = lineBuf.slice(idx + 1);
          if (line) onLine(line);
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 1024 * 1024) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (err && err.code === 'ENOENT') {
        reject(httpError(500, 'restic binary is not installed in this container'));
      } else {
        reject(err);
      }
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (onLine && lineBuf.trim()) onLine(lineBuf.trim());
      if (code === 0) resolve({ stdout, stderr, code });
      else {
        const msg = (stderr || stdout || `exit ${code}`).trim().split('\n').slice(-4).join(' | ');
        reject(httpError(500, `restic ${args[0]} failed: ${msg.slice(0, 320)}`));
      }
    });
  });
}

async function isAvailable({ force = false } = {}) {
  if (!force && _availCache && Date.now() - _availCache.checkedAt < 5 * 60 * 1000) {
    return _availCache;
  }
  try {
    const { stdout } = await runRestic(['version'], { timeoutMs: 5000 });
    const line = stdout.trim().split('\n')[0] || 'restic';
    _availCache = { available: true, version: line, checkedAt: Date.now() };
  } catch {
    _availCache = { available: false, version: null, checkedAt: Date.now() };
  }
  return _availCache;
}

async function isInitialized(dataDir) {
  try {
    await fsp.access(path.join(repoDir(dataDir), 'config'));
    return true;
  } catch {
    return false;
  }
}

async function ensureRepo(dataDir, { log = () => {} } = {}) {
  const avail = await isAvailable();
  if (!avail.available) {
    throw httpError(500, 'restic is not installed in this container (rebuild image to enable deduplicated backups)');
  }
  await ensureKey(dataDir);
  await ensureDir(cacheDir(dataDir));
  if (await isInitialized(dataDir)) return repoDir(dataDir);
  log('Initializing deduplicated restic repository…');
  await ensureDir(repoDir(dataDir));
  await runRestic(['init'], { env: buildEnv(dataDir), timeoutMs: 60000 });
  invalidateStats(dataDir);
  return repoDir(dataDir);
}

/**
 * Backup relative paths under `rootDir` into the server's single restic repo.
 */
async function backupPaths(dataDir, { rootDir, paths, tags = [], excludes = [], timeIso = null, log = () => {} } = {}) {
  if (!Array.isArray(paths) || !paths.length) {
    throw httpError(400, 'Nothing to back up');
  }
  await ensureRepo(dataDir, { log });
  const args = ['backup', '--json', '--one-file-system=false'];
  if (timeIso) args.push(`--time=${String(timeIso)}`);
  for (const t of tags) {
    const clean = String(t || '').trim().slice(0, 100);
    if (clean) args.push(`--tag=${clean}`);
  }
  for (const ex of excludes) {
    if (ex) args.push(`--exclude=${String(ex)}`);
  }
  args.push('--', ...paths);

  let summary = null;
  let lastLoggedPct = -1;
  await runRestic(args, {
    env: buildEnv(dataDir),
    cwd: rootDir,
    onLine: (line) => {
      try {
        const msg = JSON.parse(line);
        if (msg.message_type === 'summary') {
          summary = msg;
        } else if (msg.message_type === 'status' && typeof msg.percent_done === 'number') {
          const pct = Math.floor(msg.percent_done * 100);
          if (pct >= lastLoggedPct + 25 && pct > 0 && pct < 100) {
            lastLoggedPct = pct;
            log(`Deduplicating & compressing… ${pct}%`);
          }
        }
      } catch { /* ignore non-json line */ }
    },
  });

  if (!summary || !summary.snapshot_id) {
    throw httpError(500, 'restic backup completed without returning a snapshot ID');
  }
  invalidateStats(dataDir);
  return {
    resticId: String(summary.snapshot_id),
    shortId: String(summary.snapshot_id).slice(0, 8),
    filesNew: Number(summary.files_new) || 0,
    filesChanged: Number(summary.files_changed) || 0,
    filesUnmodified: Number(summary.files_unmodified) || 0,
    dataAdded: Number(summary.data_added) || 0,
    totalBytesProcessed: Number(summary.total_bytes_processed) || 0,
    totalFilesProcessed: Number(summary.total_files_processed) || 0,
  };
}

async function restoreSnapshot(dataDir, resticIdRaw, targetDir, { log = () => {} } = {}) {
  const resticId = validateResticId(resticIdRaw);
  await ensureRepo(dataDir, { log });
  await ensureDir(targetDir);
  await runRestic(['restore', resticId, '--target', targetDir, '--json'], {
    env: buildEnv(dataDir),
    timeoutMs: 30 * 60 * 1000,
  });
  return { resticId, targetDir };
}

/**
 * Stream a snapshot directly to an HTTP response as a `.zip` archive with zero
 * temporary archive created on disk.
 */
async function streamDumpZip(dataDir, resticIdRaw, res, downloadFilename) {
  const resticId = validateResticId(resticIdRaw);
  if (!(await isInitialized(dataDir))) {
    throw httpError(404, 'Restic repository is not initialized yet');
  }
  const safeName = String(downloadFilename || `${resticId}.zip`).replace(/[^A-Za-z0-9._-]/g, '_');
  const child = spawn('restic', ['dump', '-a', 'zip', resticId, '/'], {
    env: buildEnv(dataDir),
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });

  let stderr = '';
  let headersSent = false;
  let settled = false;
  const killChild = () => {
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
    setTimeout(() => { if (child.exitCode === null) { try { child.kill('SIGKILL'); } catch { /* ignore */ } } }, 4000).unref?.();
  };

  await new Promise((resolve, reject) => {
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 32768) stderr += chunk.toString('utf8');
    });
    child.stdout.once('data', (firstChunk) => {
      if (settled) return;
      headersSent = true;
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.write(firstChunk);
      child.stdout.pipe(res);
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      if (!headersSent) reject(err);
      else { try { res.destroy(); } catch { /* ignore */ } resolve(); }
    });
    res.on('close', () => {
      if (settled) return;
      settled = true;
      if (child.exitCode === null) killChild();
      resolve();
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      if (code === 0) {
        if (!headersSent) {
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="${safeName}"`,
            'Cache-Control': 'no-store',
          });
          res.end();
        }
        resolve();
      } else if (!headersSent) {
        reject(httpError(500, `restic dump failed: ${stderr.trim().slice(0, 240) || `exit ${code}`}`));
      } else {
        // Destroy response instead of calling res.end() so browser knows the ZIP download was truncated/failed
        try { res.destroy(new Error('restic dump failed mid-stream')); } catch { /* ignore */ }
        resolve();
      }
    });
  });
}

async function forgetSnapshots(dataDir, resticIds, { prune = true, log = () => {} } = {}) {
  const clean = [...new Set((resticIds || []).filter((id) => RESTIC_ID_RE.test(String(id || ''))))];
  if (!clean.length || !(await isInitialized(dataDir))) return { forgot: [] };
  const args = ['forget', ...clean];
  if (prune) args.push('--prune');
  await runRestic(args, { env: buildEnv(dataDir), timeoutMs: 15 * 60 * 1000 });
  invalidateStats(dataDir);
  if (prune) log(`Pruned unreferenced chunks after deleting ${clean.length} snapshot(s).`, 'info');
  return { forgot: clean };
}

async function getRepoStats(dataDir, { force = false } = {}) {
  const avail = await isAvailable();
  const initialized = await isInitialized(dataDir);
  if (!avail.available || !initialized) {
    return {
      available: avail.available,
      version: avail.version,
      initialized,
      rawBytes: 0,
      logicalBytes: 0,
      savedBytes: 0,
      savedPct: 0,
    };
  }
  const rp = repoDir(dataDir);
  const cached = _statsCache.get(rp);
  if (!force && cached && Date.now() - cached.at < 30000) return cached.data;

  let rawBytes = 0;
  let logicalBytes = 0;
  let ok = false;
  try {
    // Run sequentially to avoid competing repo scans/locks
    const rawRes = await runRestic(['stats', '--mode', 'raw-data', '--json'], { env: buildEnv(dataDir), timeoutMs: 30000 });
    const logRes = await runRestic(['stats', '--mode', 'restore-size', '--json'], { env: buildEnv(dataDir), timeoutMs: 30000 });
    const rawJson = JSON.parse(rawRes.stdout || '{}');
    const logJson = JSON.parse(logRes.stdout || '{}');
    rawBytes = Math.max(0, Number(rawJson.total_size) || 0);
    logicalBytes = Math.max(0, Number(logJson.total_size) || 0);
    ok = true;
  } catch {
    if (cached && cached.data) return cached.data;
  }
  const savedBytes = Math.max(0, logicalBytes - rawBytes);
  const savedPct = logicalBytes > 0 ? Math.round((savedBytes / logicalBytes) * 1000) / 10 : 0;
  const data = {
    available: true,
    version: avail.version,
    initialized: true,
    rawBytes,
    logicalBytes,
    savedBytes,
    savedPct,
  };
  if (ok) _statsCache.set(rp, { at: Date.now(), data });
  return data;
}

const BLOCKED_SNAPSHOT_TOP = new Set(['.panel', '.git']);
const BLOCKED_SNAPSHOT_NAMES = new Set(['.env', '.env.local', 'restic.key', 'session.secret', 'auth.json', 'panel.json', 'playit.json', 'initial-password.txt', 'id_rsa']);

function normalizeSnapshotRelPath(raw) {
  const s = String(raw || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!s) return '';
  if (s.includes('\0')) throw httpError(400, 'Invalid snapshot path');
  const parts = s.split('/');
  for (const p of parts) {
    if (!p || p === '.' || p === '..') throw httpError(400, 'Invalid snapshot path segment');
    const low = p.toLowerCase();
    if (BLOCKED_SNAPSHOT_NAMES.has(low) || low.startsWith('.env.')) throw httpError(403, 'Access to internal secret files is blocked');
  }
  if (BLOCKED_SNAPSHOT_TOP.has(parts[0].toLowerCase())) {
    throw httpError(403, 'Access to internal .panel metadata is blocked');
  }
  return parts.join('/');
}

/**
 * List immediate children of `dirRel` inside a restic snapshot.
 * Strictly blocks `.panel` and secret filenames.
 */
async function listSnapshotFiles(dataDir, resticIdRaw, dirRelRaw = '') {
  const resticId = validateResticId(resticIdRaw);
  const dirRel = normalizeSnapshotRelPath(dirRelRaw);
  if (!(await isInitialized(dataDir))) throw httpError(404, 'Restic repository is not initialized yet');

  const prefix = dirRel ? `${dirRel}/` : '';
  const dirs = new Map();
  const files = [];

  await runRestic(['ls', '--json', resticId], {
    env: buildEnv(dataDir),
    timeoutMs: 30000,
    onLine: (line) => {
      let obj;
      try { obj = JSON.parse(line); } catch { return; }
      if (!obj || obj.struct_type !== 'node' || !obj.path) return;
      const p = String(obj.path).replace(/^\/+/, '');
      if (!p) return;
      const parts = p.split('/');
      const base = parts[parts.length - 1] || '';
      const baseLow = base.toLowerCase();
      if (parts.some((seg) => BLOCKED_SNAPSHOT_TOP.has(seg.toLowerCase()))) return;
      if (BLOCKED_SNAPSHOT_NAMES.has(baseLow) || baseLow.startsWith('.env.')) return;
      if (prefix && !p.startsWith(prefix)) return;
      const rest = prefix ? p.slice(prefix.length) : p;
      if (!rest) return;
      const slash = rest.indexOf('/');
      if (slash !== -1) {
        const dName = rest.slice(0, slash);
        if (!dirs.has(dName)) dirs.set(dName, { name: dName, path: `${prefix}${dName}`, type: 'dir', size: 0 });
        return;
      }
      if (obj.type === 'dir') {
        if (!dirs.has(rest)) dirs.set(rest, { name: rest, path: p, type: 'dir', size: 0, mtime: obj.mtime || null });
      } else if (obj.type === 'file') {
        files.push({
          name: rest,
          path: p,
          type: 'file',
          size: Number(obj.size) || 0,
          mtime: obj.mtime || null,
        });
      }
    },
  });

  const sortedDirs = [...dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return { path: dirRel, entries: [...sortedDirs, ...files] };
}

/**
 * Stream a single file from a restic snapshot to an HTTP response safely.
 */
async function streamDumpFile(dataDir, resticIdRaw, relPathRaw, res, { timeoutMs = 120000 } = {}) {
  const resticId = validateResticId(resticIdRaw);
  const rel = normalizeSnapshotRelPath(relPathRaw);
  if (!rel) throw httpError(400, 'File path is required');
  if (!(await isInitialized(dataDir))) throw httpError(404, 'Restic repository is not initialized yet');
  // Verify entry is a regular file (restic dump emits a tar stream for directories!)
  const parentRel = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
  const baseName = path.posix.basename(rel);
  const listing = await listSnapshotFiles(dataDir, resticId, parentRel);
  if (!Array.isArray(listing.entries) || !listing.entries.some((f) => f.type === 'file' && f.name === baseName)) {
    throw httpError(404, 'File not found in snapshot (directories cannot be downloaded as single files)');
  }
  const safeName = path.basename(rel).replace(/[^A-Za-z0-9._-]/g, '_');

  const child = spawn('restic', ['dump', resticId, `/${rel}`], {
    env: buildEnv(dataDir),
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });
  let stderr = '';
  let headersSent = false;
  let settled = false;
  const killChild = () => {
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
    setTimeout(() => { if (child.exitCode === null) { try { child.kill('SIGKILL'); } catch { /* ignore */ } } }, 4000).unref?.();
  };
  await new Promise((resolve, reject) => {
    const timer = timeoutMs > 0 ? setTimeout(() => {
      if (settled) return;
      settled = true;
      killChild();
      if (!headersSent) reject(httpError(504, 'Single-file download timed out'));
      else { try { res.destroy(new Error('restic dump timed out')); } catch {} resolve(); }
    }, timeoutMs) : null;
    if (timer && timer.unref) timer.unref();
    const clearT = () => { if (timer) clearTimeout(timer); };
    child.stderr.on('data', (c) => { if (stderr.length < 16384) stderr += c.toString('utf8'); });
    child.stdout.once('data', (firstChunk) => {
      if (settled) return;
      headersSent = true;
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'no-store',
      });
      res.write(firstChunk);
      child.stdout.pipe(res);
    });
    res.on('close', () => {
      if (settled) return;
      settled = true;
      clearT();
      if (child.exitCode === null) killChild();
      resolve();
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearT();
      if (!headersSent) reject(err);
      else { try { res.destroy(); } catch {} resolve(); }
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearT();
      if (code === 0) {
        if (!headersSent) {
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${safeName}"`,
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox",
            'Cache-Control': 'no-store',
          });
          res.end();
        }
        resolve();
      } else if (!headersSent) {
        reject(httpError(404, `Could not read file from snapshot: ${stderr.trim().slice(0, 180) || `exit ${code}`}`));
      } else {
        try { res.destroy(new Error('restic dump failed mid-stream')); } catch {}
        resolve();
      }
    });
  });
}

/**
 * Extract a single file from a restic snapshot to `destPath` (used for safe selective restore).
 */
async function extractSingleFile(dataDir, resticIdRaw, relPathRaw, destPath, { maxBytes = 64 * 1024 * 1024, timeoutMs = 120000 } = {}) {
  const resticId = validateResticId(resticIdRaw);
  const rel = normalizeSnapshotRelPath(relPathRaw);
  if (!rel) throw httpError(400, 'File path is required');
  // Verify target entry is actually a regular file (restic dump emits a tar archive for directories!)
  const parentRel = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
  const baseName = path.posix.basename(rel);
  const listing = await listSnapshotFiles(dataDir, resticId, parentRel);
  if (!Array.isArray(listing.entries) || !listing.entries.some((f) => f.type === 'file' && f.name === baseName)) {
    throw httpError(404, 'File not found in snapshot (directories cannot be restored as single files)');
  }
  await ensureDir(path.dirname(destPath));
  const out = fs.createWriteStream(destPath, { mode: 0o644 });
  const child = spawn('restic', ['dump', resticId, `/${rel}`], {
    env: buildEnv(dataDir),
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });
  let total = 0;
  let stderr = '';
  let aborted = null;
  let settled = false;
  let draining = false;
  const timer = timeoutMs > 0 ? setTimeout(() => {
    if (settled) return;
    fail(httpError(504, 'Single-file restore timed out'));
  }, timeoutMs) : null;
  if (timer && timer.unref) timer.unref();
  const clearT = () => { if (timer) clearTimeout(timer); };
  const killChild = () => {
    try { child.kill('SIGTERM'); } catch {}
    setTimeout(() => { if (child.exitCode === null) { try { child.kill('SIGKILL'); } catch {} } }, 4000).unref?.();
  };
  let fail;
  await new Promise((resolve, reject) => {
    fail = (err) => {
      if (settled) return;
      settled = true;
      clearT();
      aborted = err;
      killChild();
      try { out.destroy(); } catch {}
      reject(err);
    };
    out.on('error', (err) => fail(err));
    child.stderr.on('data', (c) => { if (stderr.length < 16384) stderr += c.toString('utf8'); });
    child.stdout.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (maxBytes > 0 && total > maxBytes) {
        fail(httpError(413, `File exceeds single-restore size limit (${Math.round(maxBytes / 1024 / 1024)} MB)`));
        return;
      }
      if (!out.write(chunk) && !draining) {
        draining = true;
        child.stdout.pause();
        out.once('drain', () => {
          draining = false;
          if (!settled) child.stdout.resume();
        });
      }
    });
    child.on('error', (err) => fail(err));
    child.on('close', (code) => {
      if (settled) return;
      clearT();
      out.end(() => {
        if (settled) return;
        settled = true;
        if (code === 0) resolve();
        else reject(httpError(404, `File restore failed: ${stderr.trim().slice(0, 200) || `exit ${code}`}`));
      });
    });
  });
  return { rel, size: total };
}

module.exports = {
  repoDir,
  keyFile,
  validateResticId,
  normalizeSnapshotRelPath,
  isAvailable,
  isInitialized,
  ensureRepo,
  backupPaths,
  restoreSnapshot,
  listSnapshotFiles,
  streamDumpFile,
  extractSingleFile,
  streamDumpZip,
  forgetSnapshots,
  getRepoStats,
  invalidateStats,
};
