'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { httpError, readJson, writeJson, ensureDir, plainObject, AsyncLock } = require('./util');
const settingsLock = new AsyncLock();

const MB = 1024 * 1024;
const GB = 1024 * MB;
const ENV_TUNNEL_PORT = (() => {
  const n = parseInt(process.env.PANEL_PLAYIT_DEFAULT_PORT || '', 10);
  return Number.isFinite(n) && n >= 1 && n <= 65535 ? n : 25565;
})();

const DEFAULT_SETTINGS = Object.freeze({
  storage: {
    // 0 means unlimited.
    backupQuotaBytes: 10 * GB,
    maxBackups: 10,
    autoBackupEnabled: false,
    autoBackupIntervalHours: 24,
    autoBackupKind: 'world',
    autoBackupSkipIfIdle: false,
    maxUploadBytes: 2 * GB,
    maxServerBytes: 0,
    tempRetentionHours: 24,
    logRetentionDays: 14,
  },
  playit: {
    autoStartAgent: true,
    autoCreateTunnel: true,
    defaultTunnelName: 'Minecraft Java',
    defaultTunnelPort: ENV_TUNNEL_PORT,
    defaultTunnelProtocol: 'both',
    defaultTunnelLocalIp: '127.0.0.1',
    pullImageOnStart: false,
  },
});

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function settingsFile(dataDir) {
  return path.join(dataDir, 'settings.json');
}

function normalizeSettings(raw) {
  const out = deepClone(DEFAULT_SETTINGS);
  if (!plainObject(raw)) return out;
  if (plainObject(raw.storage)) {
    const s = raw.storage;
    const intField = (key, min, max) => {
      if (s[key] === undefined) return;
      const n = Number(s[key]);
      if (Number.isFinite(n)) out.storage[key] = Math.max(min, Math.min(max, Math.round(n)));
    };
    intField('backupQuotaBytes', 0, 1e15);
    intField('maxBackups', 1, 500);
    if (typeof s.autoBackupEnabled === 'boolean') out.storage.autoBackupEnabled = s.autoBackupEnabled;
    intField('autoBackupIntervalHours', 1, 720);
    if (s.autoBackupKind === 'world' || s.autoBackupKind === 'full') out.storage.autoBackupKind = s.autoBackupKind;
    if (typeof s.autoBackupSkipIfIdle === 'boolean') out.storage.autoBackupSkipIfIdle = s.autoBackupSkipIfIdle;
    intField('maxUploadBytes', MB, 50 * GB);
    intField('maxServerBytes', 0, 1e15);
    intField('tempRetentionHours', 1, 720);
    intField('logRetentionDays', 1, 3650);
  }
  if (plainObject(raw.playit)) {
    const p = raw.playit;
    if (typeof p.autoStartAgent === 'boolean') out.playit.autoStartAgent = p.autoStartAgent;
    if (typeof p.autoCreateTunnel === 'boolean') out.playit.autoCreateTunnel = p.autoCreateTunnel;
    if (typeof p.defaultTunnelName === 'string') {
      const name = p.defaultTunnelName.replace(/[^\x20-\x7E]/g, '-').trim().slice(0, 60);
      out.playit.defaultTunnelName = name.length >= 3 ? name : DEFAULT_SETTINGS.playit.defaultTunnelName;
    }
    if (Number.isFinite(Number(p.defaultTunnelPort))) {
      out.playit.defaultTunnelPort = Math.max(1, Math.min(65535, Math.round(Number(p.defaultTunnelPort))));
    }
    if (['tcp', 'udp', 'both'].includes(p.defaultTunnelProtocol)) out.playit.defaultTunnelProtocol = p.defaultTunnelProtocol;
    if (typeof p.defaultTunnelLocalIp === 'string' && /^[A-Za-z0-9.:_-]{1,64}$/.test(p.defaultTunnelLocalIp)) {
      out.playit.defaultTunnelLocalIp = p.defaultTunnelLocalIp;
    }
    if (typeof p.pullImageOnStart === 'boolean') out.playit.pullImageOnStart = p.pullImageOnStart;
  }
  return out;
}

async function readPanelSettings(dataDir) {
  const raw = await readJson(settingsFile(dataDir), null).catch(() => null);
  return normalizeSettings(raw);
}

async function writePanelSettings(dataDir, patch) {
  if (!plainObject(patch)) throw httpError(400, 'Settings body must be an object');
  // Reject nonsensical values from an API caller instead of silently clamping them.
  const validation = validatePatch(patch);
  if (validation) throw httpError(400, validation);
  return settingsLock.run(async () => {
    const current = await readPanelSettings(dataDir);
    const nextRaw = {
      storage: { ...current.storage, ...(plainObject(patch.storage) ? patch.storage : {}) },
      playit: { ...current.playit, ...(plainObject(patch.playit) ? patch.playit : {}) },
    };
    const next = normalizeSettings(nextRaw);
    await ensureDir(dataDir);
    await writeJson(settingsFile(dataDir), next, 0o600);
    return next;
  });
}

function validatePatch(patch) {
  if (patch.storage !== undefined) {
    if (!plainObject(patch.storage)) return 'storage must be an object';
    const s = patch.storage;
    const byteFields = ['backupQuotaBytes', 'maxUploadBytes', 'maxServerBytes'];
    for (const key of byteFields) {
      if (s[key] === undefined) continue;
      const n = Number(s[key]);
      const min = key === 'maxUploadBytes' ? MB : 0;
      if (!Number.isFinite(n) || n < min || n > 1e15) return `Invalid ${key}`;
    }
    for (const [key, min, max] of [
      ['maxBackups', 1, 500],
      ['autoBackupIntervalHours', 1, 720],
      ['tempRetentionHours', 1, 720],
      ['logRetentionDays', 1, 3650],
    ]) {
      if (s[key] === undefined) continue;
      const n = Number(s[key]);
      if (!Number.isFinite(n) || n < min || n > max) return `Invalid ${key}`;
    }
    if (s.autoBackupKind !== undefined && !['world', 'full'].includes(s.autoBackupKind)) {
      return 'Invalid autoBackupKind';
    }
    if (s.autoBackupSkipIfIdle !== undefined && typeof s.autoBackupSkipIfIdle !== 'boolean') {
      return 'Invalid autoBackupSkipIfIdle';
    }
  }
  if (patch.playit !== undefined) {
    if (!plainObject(patch.playit)) return 'playit must be an object';
    const p = patch.playit;
    if (p.defaultTunnelName !== undefined) {
      if (typeof p.defaultTunnelName !== 'string' || !/^[\x20-\x7E]{3,60}$/.test(p.defaultTunnelName.trim())) {
        return 'Tunnel name must be 3-60 plain ASCII characters';
      }
    }
    if (p.defaultTunnelPort !== undefined) {
      const n = Number(p.defaultTunnelPort);
      if (!Number.isInteger(n) || n < 1 || n > 65535) return 'Invalid tunnel port';
    }
    if (p.defaultTunnelProtocol !== undefined && !['tcp', 'udp', 'both'].includes(p.defaultTunnelProtocol)) {
      return 'Invalid tunnel protocol';
    }
    if (p.defaultTunnelLocalIp !== undefined) {
      if (typeof p.defaultTunnelLocalIp !== 'string' || !/^[A-Za-z0-9.:_-]{1,64}$/.test(p.defaultTunnelLocalIp)) {
        return 'Invalid local IP';
      }
    }
  }
  return null;
}

async function dirStats(dir, maxEntries = 200000) {
  let bytes = 0;
  let files = 0;
  let truncated = false;
  const stack = [dir];
  while (stack.length) {
    if (files >= maxEntries) {
      truncated = true;
      break;
    }
    const current = stack.pop();
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (files >= maxEntries) {
        truncated = true;
        break;
      }
      files++;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) {
        try {
          bytes += (await fsp.lstat(full)).size;
        } catch {
          /* file vanished */
        }
      }
    }
  }
  return { bytes, files, truncated };
}

function isWorldDirName(name, levelName) {
  if (levelName && (name === levelName || name === `${levelName}_nether` || name === `${levelName}_the_end`)) return true;
  if (name === 'world' || name === 'world_nether' || name === 'world_the_end') return true;
  return /^world(?:[_-].*)?$/i.test(name);
}

const usageCache = new Map(); // key -> { at, data }
const usageInFlight = new Map();
const USAGE_TTL_MS = 60 * 1000;

function invalidateStorageCache(serverDir) {
  if (!serverDir) { usageCache.clear(); return; }
  for (const k of usageCache.keys()) {
    if (k.startsWith(`${serverDir}|`)) usageCache.delete(k);
  }
}

async function getStorageUsage(serverDir, dataDir, opts = {}) {
  const key = `${serverDir}|${dataDir}`;
  const force = Boolean(opts && opts.force);
  const cached = usageCache.get(key);
  if (!force && cached) {
    const age = Date.now() - cached.at;
    if (age < USAGE_TTL_MS) return cached.data;
    // Stale-while-revalidate: return last snapshot immediately & refresh in background!
    if (!usageInFlight.has(key)) {
      const bg = _computeStorageUsage(serverDir, dataDir)
        .then((res) => { usageCache.set(key, { at: Date.now(), data: res }); return res; })
        .catch(() => cached.data)
        .finally(() => usageInFlight.delete(key));
      usageInFlight.set(key, bg);
    }
    return cached.data;
  }
  const inFlight = usageInFlight.get(key);
  if (inFlight && !force) return inFlight;
  const p = _computeStorageUsage(serverDir, dataDir)
    .then((res) => { usageCache.set(key, { at: Date.now(), data: res }); return res; })
    .finally(() => { if (usageInFlight.get(key) === p) usageInFlight.delete(key); });
  usageInFlight.set(key, p);
  return p;
}

async function _computeStorageUsage(serverDir, dataDir) {
  const breakdown = {
    world: 0,
    mods: 0,
    plugins: 0,
    logs: 0,
    backups: 0,
    snapshots: 0,
    panel: 0,
    other: 0,
  };
  let totalBytes = 0;
  let totalFiles = 0;
  let truncated = false;
  let levelName = 'world';
  try {
    const props = await fsp.readFile(path.join(serverDir, 'server.properties'), 'utf8');
    const m = props.match(/^\s*level-name\s*[=:]\s*(.+?)\s*$/m);
    if (m && /^[A-Za-z0-9._-]{1,80}$/.test(m[1])) levelName = m[1];
  } catch {
    /* defaults */
  }
  let entries;
  try {
    entries = await fsp.readdir(serverDir, { withFileTypes: true });
  } catch {
    entries = [];
  }
  const top = [];
  for (const entry of entries) {
    const full = path.join(serverDir, entry.name);
    let stat;
    try {
      stat = await fsp.lstat(full);
    } catch {
      continue;
    }
    let bytes = 0;
    let files = 0;
    if (stat.isDirectory()) {
      if (entry.name === '.panel') {
        // Walk .panel children once so backups/ and snapshots/ are never traversed twice
        let restBytes = 0;
        let restFiles = 0;
        let bBytes = 0;
        let sBytes = 0;
        let pTrunc = false;
        const pChildren = await fsp.readdir(full, { withFileTypes: true }).catch(() => []);
        for (const ch of pChildren) {
          const cf = path.join(full, ch.name);
          const cst = await fsp.lstat(cf).catch(() => null);
          if (!cst) continue;
          if (cst.isDirectory()) {
            const ds = await dirStats(cf).catch(() => ({ bytes: 0, files: 0 }));
            restBytes += ds.bytes;
            restFiles += ds.files;
            pTrunc = pTrunc || Boolean(ds.truncated);
            if (ch.name === 'backups') bBytes += ds.bytes;
            else if (ch.name === 'snapshots') sBytes += ds.bytes;
          } else if (cst.isFile()) {
            restBytes += cst.size;
            restFiles += 1;
          }
        }
        breakdown.backups += bBytes;
        breakdown.snapshots += sBytes;
        breakdown.panel += Math.max(0, restBytes - bBytes - sBytes);
        bytes = restBytes;
        files = restFiles;
        totalBytes += restBytes;
        totalFiles += restFiles;
        truncated = truncated || pTrunc;
        top.push({ name: entry.name, bytes: restBytes, files: restFiles, kind: 'panel' });
        continue;
      }
      const ds = await dirStats(full);
      bytes = ds.bytes;
      files = ds.files;
      truncated = truncated || ds.truncated;
      if (isWorldDirName(entry.name, levelName)) breakdown.world += bytes;
      else if (entry.name === 'mods') breakdown.mods += bytes;
      else if (entry.name === 'plugins') breakdown.plugins += bytes;
      else if (entry.name === 'logs') breakdown.logs += bytes;
      else breakdown.other += bytes;
    } else if (stat.isFile()) {
      bytes = stat.size;
      files = 1;
      if (entry.name.startsWith('world') && entry.name.endsWith('.dat')) breakdown.world += bytes;
      else breakdown.other += bytes;
    }
    totalBytes += bytes;
    totalFiles += files;
    top.push({ name: entry.name, bytes, files, kind: entry.isDirectory() ? 'dir' : 'file' });
  }
  top.sort((a, b) => b.bytes - a.bytes);
  let disk = { totalBytes: 0, freeBytes: 0, usedBytes: 0 };
  try {
    const stats = await fsp.statfs(serverDir);
    const total = stats.blocks * stats.bsize;
    const free = stats.bavail * stats.bsize;
    disk = { totalBytes: total, freeBytes: free, usedBytes: total - free };
  } catch {
    /* ignore */
  }
  let backupCount = 0;
  try {
    const bfiles = await fsp.readdir(path.join(dataDir, 'backups'));
    const ids = new Set();
    for (const name of bfiles) {
      if (name.endsWith('.json') || name.endsWith('.tar.gz')) {
        ids.add(name.replace(/\.(?:json|tar\.gz)$/, ''));
      }
    }
    backupCount = ids.size;
  } catch {
    /* none */
  }
  return {
    totalBytes,
    totalFiles,
    truncated,
    breakdown,
    backupCount,
    top: top.slice(0, 12),
    disk,
    levelName,
  };
}

async function cleanTemp(dataDir, olderThanHours) {
  let removed = 0;
  let freedBytes = 0;
  const cutoff = olderThanHours > 0 ? Date.now() - olderThanHours * 3600 * 1000 : 0;

  // Sweep tmp/ and abandoned staging/ (interrupted modpack/version downloads)
  for (const sub of ['tmp', 'staging']) {
    const dir = path.join(dataDir, sub);
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      try {
        const stat = await fsp.lstat(full);
        if (cutoff && stat.mtimeMs > cutoff) continue;
        const before = entry.isDirectory() ? (await dirStats(full)).bytes : stat.size;
        await fsp.rm(full, { recursive: true, force: true });
        removed++;
        freedBytes += before;
      } catch {
        /* ignore */
      }
    }
  }

  // Cap cached vanilla texture versions (keep newest 2) and player heads (keep newest 500)
  try {
    const vDir = path.join(dataDir, 'cache', 'vanilla');
    const vEnts = await fsp.readdir(vDir, { withFileTypes: true });
    const dirs = [];
    for (const e of vEnts) {
      if (!e.isDirectory()) continue;
      const p = path.join(vDir, e.name);
      const st = await fsp.stat(p).catch(() => null);
      if (st) dirs.push({ p, mtimeMs: st.mtimeMs });
    }
    dirs.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const old of dirs.slice(2)) {
      const before = (await dirStats(old.p)).bytes;
      await fsp.rm(old.p, { recursive: true, force: true }).catch(() => {});
      removed++;
      freedBytes += before;
    }
  } catch { /* no vanilla cache yet */ }

  try {
    const hDir = path.join(dataDir, 'cache', 'heads');
    const hEnts = await fsp.readdir(hDir, { withFileTypes: true });
    if (hEnts.length > 500) {
      const files = [];
      for (const e of hEnts) {
        if (!e.isFile()) continue;
        const p = path.join(hDir, e.name);
        const st = await fsp.stat(p).catch(() => null);
        if (st) files.push({ p, mtimeMs: st.mtimeMs, size: st.size });
      }
      files.sort((a, b) => b.mtimeMs - a.mtimeMs);
      for (const old of files.slice(500)) {
        await fsp.rm(old.p, { force: true }).catch(() => {});
        removed++;
        freedBytes += old.size;
      }
    }
  } catch { /* no heads cache yet */ }

  return { removed, freedBytes };
}

async function cleanLogs(serverDir, retentionDays) {
  const logsDir = path.join(serverDir, 'logs');
  let removed = 0;
  let freedBytes = 0;
  let entries;
  try {
    entries = await fsp.readdir(logsDir, { withFileTypes: true });
  } catch {
    return { removed: 0, freedBytes: 0 };
  }
  const cutoff = Date.now() - Math.max(1, retentionDays || 14) * 86400 * 1000;
  for (const entry of entries) {
    if (!entry.isFile() || entry.name === 'latest.log') continue;
    if (!/\.log(?:\.gz)?$/i.test(entry.name) && !/^[-0-9]+\.log\.gz$/i.test(entry.name)) continue;
    const full = path.join(logsDir, entry.name);
    try {
      const stat = await fsp.stat(full);
      if (stat.mtimeMs > cutoff) continue;
      await fsp.rm(full, { force: true });
      removed++;
      freedBytes += stat.size;
    } catch {
      /* ignore */
    }
  }
  return { removed, freedBytes };
}

module.exports = {
  DEFAULT_SETTINGS,
  MB,
  GB,
  normalizeSettings,
  readPanelSettings,
  writePanelSettings,
  getStorageUsage,
  invalidateStorageCache,
  dirStats,
  cleanTemp,
  cleanLogs,
  isWorldDirName,
};
