'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const { Auth } = require('./lib/auth');
const { ProcessManager } = require('./lib/minecraft');
const { getSystemInfo } = require('./lib/system');
const properties = require('./lib/properties');
const versions = require('./lib/versions');
const modrinth = require('./lib/modrinth');
const backups = require('./lib/backups');
const storage = require('./lib/storage');
const settingsSchema = require('./lib/settings-schema');
const players = require('./lib/players');
const { fetchBuffer, hostIs } = require('./lib/net');
const { PlayitManager } = require('./lib/playit');
const { httpError, HttpError, AsyncLock, ensureDir, readJson, writeJson, plainObject } = require('./lib/util');

const SERVER_DIR = path.resolve(process.env.SERVER_DIR || '/Server');
const DATA_DIR = path.join(SERVER_DIR, '.panel');
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Math.max(1, Math.min(65535, parseInt(process.env.PANEL_PORT || '8080', 10) || 8080));
const BIND = process.env.PANEL_BIND || '0.0.0.0';
const START_SCRIPT = process.env.PANEL_START_SCRIPT || '/start.sh';
const AUTO_START = process.env.PANEL_AUTO_START !== 'false';
const AUTO_RESTART = process.env.PANEL_AUTO_RESTART !== 'false';
const PANEL_VERSION = '1.1.2';
const MAX_BODY_BYTES = 256 * 1024;

const auth = new Auth({
  dataDir: DATA_DIR,
  username: process.env.PANEL_USERNAME || 'admin',
  password: process.env.PANEL_PASSWORD || null,
  sessionHours: parseFloat(process.env.PANEL_SESSION_HOURS || '24') || 24,
  secureCookie: process.env.PANEL_COOKIE_SECURE || process.env.PANEL_SECURE_COOKIE || 'auto',
});

const pm = new ProcessManager({
  serverDir: SERVER_DIR,
  startScript: START_SCRIPT,
  autoRestart: AUTO_RESTART,
  autoAcceptEula: process.env.PANEL_AUTO_ACCEPT_EULA !== 'false',
});

const playit = new PlayitManager({
  serverDir: SERVER_DIR,
  dataDir: DATA_DIR,
  onActivity: (message, level) => pm.activity(message, level || 'info'),
});

const lock = new AsyncLock();
const sseClients = new Set();
const skinCache = new Map();
const SKIN_CACHE_TTL_MS = 6 * 3600 * 1000;
const SKIN_CACHE_MAX = 256;
const jobs = new Map();
let activeJobId = null;
let nextAutoBackupAt = null;
let autoBackupTimer = null;

// ---------------- SSE / events ----------------

function sendSse(res, event) {
  try {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  } catch {
    /* client disconnected */
  }
}

function broadcast(event) {
  if (!sseClients.size) return;
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

pm.on('event', (event) => broadcast(event));

function publicJob(job) {
  return {
    id: job.id,
    type: job.type,
    title: job.title,
    status: job.status,
    message: job.message,
    error: job.error,
    result: job.result,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    logs: job.logs.slice(-120),
  };
}

function scheduleJobBroadcast(job) {
  if (job._broadcastTimer) return;
  job._broadcastTimer = setTimeout(() => {
    job._broadcastTimer = null;
    broadcast({ type: 'job', job: publicJob(job) });
  }, 120);
  if (job._broadcastTimer.unref) job._broadcastTimer.unref();
}

function broadcastJobNow(job) {
  if (job._broadcastTimer) {
    clearTimeout(job._broadcastTimer);
    job._broadcastTimer = null;
  }
  broadcast({ type: 'job', job: publicJob(job) });
}

function pruneJobs() {
  const finished = [...jobs.values()].filter((j) => j.status !== 'running').sort((a, b) => a.startedAt - b.startedAt);
  while (jobs.size > 30 && finished.length) {
    const oldest = finished.shift();
    jobs.delete(oldest.id);
  }
}

function startJob(type, title, fn) {
  if (activeJobId) {
    throw httpError(409, 'Another operation is already in progress');
  }
  const id = crypto.randomBytes(10).toString('hex');
  const job = {
    id,
    type,
    title,
    status: 'running',
    message: 'Starting…',
    logs: [],
    startedAt: Date.now(),
    finishedAt: null,
    result: null,
    error: null,
  };
  jobs.set(id, job);
  activeJobId = id;
  scheduleJobBroadcast(job);

  const log = (line, level = 'info') => {
    const text = String(line == null ? '' : line).replace(/\x1b\[[0-9;]*m/g, '').slice(0, 2000);
    if (!text.trim()) return;
    job.logs.push({ t: Date.now(), line: text, level });
    if (job.logs.length > 400) job.logs.splice(0, job.logs.length - 400);
    job.message = text.slice(0, 160);
    scheduleJobBroadcast(job);
  };

  setImmediate(async () => {
    try {
      const result = await fn(log, job);
      job.result = result === undefined ? null : result;
      job.status = 'done';
      job.message = 'Completed';
      job.finishedAt = Date.now();
      activeJobId = null;
      pruneJobs();
      broadcastJobNow(job);
    } catch (err) {
      job.status = 'error';
      job.error = err && err.message ? err.message : 'Operation failed';
      job.message = job.error;
      job.finishedAt = Date.now();
      log(`Error: ${job.error}`, 'error');
      activeJobId = null;
      pruneJobs();
      broadcastJobNow(job);
    }
  });

  return job;
}

function requireNoJob() {
  if (activeJobId) throw httpError(409, 'Another operation is already in progress');
}

// ---------------- HTTP helpers ----------------

function setSecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'accelerometer=(), camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
      "connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
  );
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if ((req.socket && req.socket.encrypted) || proto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
}

function sendJson(res, status, data, extraHeaders = {}) {
  if (res.writableEnded) return;
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  if (res.writableEnded) return;
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
    ...extraHeaders,
  });
  res.end(body);
}

function receiveUpload(req, dest, maxBytes) {
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(dest, { mode: 0o600 });
    let total = 0;
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      try {
        req.unpipe(out);
      } catch {
        /* ignore */
      }
      out.destroy();
      req.resume();
      reject(err);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        fail(httpError(413, 'Archive is larger than the configured upload limit'));
        return;
      }
      if (!out.write(chunk)) {
        req.pause();
        out.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    });
    req.on('end', () => {
      if (settled) return;
      out.end(() => {
        if (settled) return;
        settled = true;
        resolve(total);
      });
    });
    req.on('aborted', () => fail(httpError(400, 'Upload was aborted')));
    req.on('error', (err) => fail(err));
    out.on('error', (err) => fail(err));
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        failed = true;
        reject(httpError(413, 'Request body is too large'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      if (!total) return resolve({});
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      if (!ct.startsWith('application/json')) {
        return reject(httpError(415, 'Content-Type must be application/json'));
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks, total).toString('utf8'));
        if (!plainObject(parsed)) return reject(httpError(400, 'JSON body must be an object'));
        resolve(parsed);
      } catch {
        reject(httpError(400, 'Invalid JSON body'));
      }
    });
    req.on('error', () => {
      if (!failed) reject(httpError(400, 'Failed to read request body'));
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function checkSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw httpError(403, 'Invalid Origin header');
  }
  const host = req.headers.host;
  if (!host || parsed.host.toLowerCase() !== String(host).toLowerCase()) {
    throw httpError(403, 'Cross-origin request blocked');
  }
}

async function parseJsonFile(file, fallback) {
  const data = await readJson(file, fallback).catch(() => fallback);
  return data;
}

// ---------------- Static files ----------------

const STATIC_FILES = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8', cache: 'no-store' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8', cache: 'no-store' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8', cache: 'no-cache' },
  '/style.css': { file: 'style.css', type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/favicon.svg': { file: 'favicon.svg', type: 'image/svg+xml', cache: 'public, max-age=86400' },
};

const staticAssetCache = new Map();

async function loadStaticAsset(entry) {
  let asset = staticAssetCache.get(entry.file);
  if (asset) return asset;
  const data = await fsp.readFile(path.join(PUBLIC_DIR, entry.file));
  const compressible = /^(?:text\/|image\/svg\+xml|application\/(?:javascript|json))/.test(entry.type);
  asset = {
    data,
    gzip: compressible && data.length >= 1024 ? zlib.gzipSync(data, { level: 6 }) : null,
    etag: `"${crypto.createHash('sha1').update(data).digest('base64url')}"`,
  };
  staticAssetCache.set(entry.file, asset);
  return asset;
}

async function serveStatic(req, res, pathname) {
  const entry = STATIC_FILES[pathname];
  if (!entry) return false;
  try {
    const asset = await loadStaticAsset(entry);
    const headers = {
      'Content-Type': entry.type,
      'Cache-Control': entry.cache,
      ETag: asset.etag,
      Vary: 'Accept-Encoding',
    };
    if (req.headers['if-none-match'] === asset.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    let body = asset.data;
    if (asset.gzip && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
      headers['Content-Encoding'] = 'gzip';
      body = asset.gzip;
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(body);
    return true;
  } catch {
    sendText(res, 404, 'Not found');
    return true;
  }
}

// ---------------- Route helpers for domain data ----------------

async function getInstallInfoSafe() {
  return versions.readInstallInfo(SERVER_DIR).catch(() => ({ loader: 'unknown', inferred: true }));
}

async function buildStatus() {
  const server = pm.getStatus();
  const [system, install] = await Promise.all([
    getSystemInfo(SERVER_DIR, server.pid),
    getInstallInfoSafe(),
  ]);
  const job = activeJobId ? jobs.get(activeJobId) : null;
  return {
    server,
    system,
    install,
    activeJob: job ? publicJob(job) : null,
  };
}

// ---------------- Backups & storage helpers ----------------

async function performBackup({ kind = 'world', label = '', auto = false, log = () => {} } = {}) {
  const settings = await storage.readPanelSettings(DATA_DIR);
  const backupKind = kind === 'full' ? 'full' : 'world';
  const lim = settings.storage;
  if (lim.maxServerBytes > 0) {
    const usage = await storage.getStorageUsage(SERVER_DIR, DATA_DIR);
    if (usage.totalBytes >= lim.maxServerBytes) {
      throw httpError(400, 'Server storage limit reached. Raise the limit or free up space before creating a backup.');
    }
  }
  const wasReady = pm.isAlive() && pm.getStatus().ready;
  let quiesced = false;
  if (wasReady && !auto) log('Flushing world data before backup…');
  if (wasReady) {
    try {
      await pm.sendCommand('save-off');
      await pm.sendCommand('save-all flush');
      quiesced = true;
      await sleep(900);
    } catch (err) {
      log(`Could not pause saves (${err.message}); continuing with a live snapshot.`, 'warn');
    }
  }
  try {
    const metaInfo = await getInstallInfoSafe();
    const meta = await backups.createBackup(SERVER_DIR, DATA_DIR, {
      kind: backupKind,
      label,
      auto,
      log,
      mcVersion: metaInfo.mcVersion || null,
      loader: metaInfo.loader || null,
      maxArchiveBytes: lim.backupQuotaBytes > 0 ? lim.backupQuotaBytes : 0,
    });
    if (lim.backupQuotaBytes > 0 && meta.sizeBytes > lim.backupQuotaBytes) {
      await backups.deleteBackup(DATA_DIR, meta.id).catch(() => {});
      throw httpError(400, 'Backup exceeds the configured backup storage quota.');
    }
    const pruned = await backups.pruneBackups(DATA_DIR, {
      maxBackups: lim.maxBackups,
      quotaBytes: lim.backupQuotaBytes,
      log,
    });
    log(`Created ${backupKind} backup ${meta.id} (${meta.fileCount} files, ${meta.sizeBytes} bytes).`, 'success');
    if (pruned.length) log(`Pruned ${pruned.length} older backup${pruned.length === 1 ? '' : 's'}.`, 'info');
    return { ...meta, pruned: pruned.length };
  } finally {
    if (quiesced && pm.isAlive()) {
      try {
        await pm.sendCommand('save-on');
      } catch {
        /* server stopped while backing up */
      }
    }
  }
}

async function restoreBackupJob(id, log) {
  const meta = await backups.getBackup(DATA_DIR, id);
  const settings = await storage.readPanelSettings(DATA_DIR);
  const wasAlive = pm.isAlive() || pm.getStatus().state === 'stopping';
  if (wasAlive) {
    log('Stopping Minecraft server before restore…');
    await pm.stop();
  }
  // Keep a safety backup of the current state before replacing files.
  try {
    log('Creating a pre-restore safety backup…');
    await performBackup({
      kind: meta.type,
      label: `Before restoring ${meta.id}`,
      auto: true,
      log,
    });
  } catch (err) {
    log(`Skipped pre-restore safety backup: ${err.message}`, 'warn');
  }
  const tmpRoot = path.join(DATA_DIR, 'tmp', `restore-${crypto.randomBytes(6).toString('hex')}`);
  await ensureDir(tmpRoot);
  try {
    log(`Extracting ${meta.type} backup ${meta.id}…`);
    await backups.extractTarGz(backups.backupPaths(DATA_DIR, meta.id).archive, tmpRoot, {
      log,
      maxTotalBytes: settings.storage.maxServerBytes > 0 ? settings.storage.maxServerBytes : 50 * 1024 * 1024 * 1024,
    });
    const result = await backups.applyExtractedBackup(SERVER_DIR, tmpRoot, DATA_DIR, meta, log);
    // The EULA is always auto-accepted after restoring files as well.
    await properties.ensureEula(SERVER_DIR);
    log('Restore completed.', 'success');
    let started = false;
    let startError = null;
    if (wasAlive) {
      log('Starting Minecraft server after restore…');
      try {
        await pm.start();
        started = true;
      } catch (err) {
        startError = err.message;
        log(`Restore succeeded, but the server did not start: ${err.message}`, 'warn');
      }
    }
    pm.activity(`Restored ${meta.type} backup ${meta.id}.`, 'success');
    return { restored: meta.id, type: meta.type, ...result, started, startError };
  } finally {
    await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
  }
}

function scheduleFile() {
  return path.join(DATA_DIR, 'backup-schedule.json');
}

async function rescheduleAutoBackups(settingsArg) {
  const settings = settingsArg || (await storage.readPanelSettings(DATA_DIR));
  if (!settings.storage.autoBackupEnabled) {
    nextAutoBackupAt = null;
    return nextAutoBackupAt;
  }
  const intervalMs = settings.storage.autoBackupIntervalHours * 3600 * 1000;
  const saved = await readJson(scheduleFile(), null).catch(() => null);
  let next = saved && Number.isFinite(Number(saved.nextRunAt)) ? Number(saved.nextRunAt) : null;
  if (!next || next > Date.now() + intervalMs + 60000) {
    const last = saved && Number.isFinite(Number(saved.lastRunAt)) ? Number(saved.lastRunAt) : null;
    next = last && last + intervalMs > Date.now() ? last + intervalMs : Date.now() + intervalMs;
  }
  nextAutoBackupAt = next;
  await writeJson(scheduleFile(), { ...(saved || {}), nextRunAt: next }, 0o600).catch(() => {});
  return next;
}

function startAutoBackupLoop() {
  if (autoBackupTimer) return;
  autoBackupTimer = setInterval(async () => {
    try {
      if (shuttingDown || activeJobId || !nextAutoBackupAt || Date.now() < nextAutoBackupAt) return;
      const settings = await storage.readPanelSettings(DATA_DIR);
      if (!settings.storage.autoBackupEnabled) {
        nextAutoBackupAt = null;
        return;
      }
      const lastRunAt = Date.now();
      nextAutoBackupAt = lastRunAt + settings.storage.autoBackupIntervalHours * 3600 * 1000;
      await writeJson(scheduleFile(), { lastRunAt, nextRunAt: nextAutoBackupAt }, 0o600).catch(() => {});
      const kind = settings.storage.autoBackupKind === 'full' ? 'full' : 'world';
      startJob('backup', `Scheduled ${kind} backup`, async (log) => {
        return performBackup({ kind, label: 'Scheduled backup', auto: true, log });
      });
    } catch (err) {
      console.warn('[panel] Scheduled backup check failed:', err.message);
    }
  }, 30000);
  if (autoBackupTimer.unref) autoBackupTimer.unref();
}

async function getStorageOverview() {
  const [settings, usage] = await Promise.all([
    storage.readPanelSettings(DATA_DIR),
    storage.getStorageUsage(SERVER_DIR, DATA_DIR),
  ]);
  return {
    settings,
    usage,
    schedule: {
      enabled: settings.storage.autoBackupEnabled,
      intervalHours: settings.storage.autoBackupIntervalHours,
      kind: settings.storage.autoBackupKind,
      nextRunAt: nextAutoBackupAt,
    },
    limits: {
      backupQuotaBytes: settings.storage.backupQuotaBytes,
      maxBackups: settings.storage.maxBackups,
      maxUploadBytes: settings.storage.maxUploadBytes,
      maxServerBytes: settings.storage.maxServerBytes,
    },
  };
}

async function getPlayersData() {
  const readList = async (name) => {
    const data = await parseJsonFile(path.join(SERVER_DIR, name), []);
    return Array.isArray(data) ? data : [];
  };
  const [whitelist, ops, banned, meta] = await Promise.all([
    readList('whitelist.json'),
    readList('ops.json'),
    readList('banned-players.json'),
    getInstallInfoSafe(),
  ]);
  const settings = await properties.readSettings(SERVER_DIR).catch(() => ({ properties: {} }));
  const online = pm.getStatus().onlinePlayers;
  const directory = await players
    .listPlayers(SERVER_DIR, { onlinePlayers: online, mcVersion: meta.mcVersion || null })
    .catch(() => ({ players: [], syntax: players.commandSyntax(meta.mcVersion || null), world: null, onlineMode: true }));
  return {
    online,
    onlinePlayers: online,
    maxPlayers: Number(settings.properties['max-players']) || 20,
    whitelist: whitelist
      .filter((p) => p && typeof p.name === 'string')
      .map((p) => ({ name: p.name, uuid: p.uuid || null })),
    ops: ops
      .filter((p) => p && typeof p.name === 'string')
      .map((p) => ({ name: p.name, uuid: p.uuid || null, level: p.level })),
    banned: banned
      .filter((p) => p && typeof p.name === 'string')
      .map((p) => ({ name: p.name, reason: p.reason || '', expires: p.expires || 'forever' })),
    players: directory.players || [],
    syntax: directory.syntax,
    world: directory.world,
    onlineMode: directory.onlineMode,
    serverRunning: pm.isAlive(),
  };
}

// ---------------- API handlers ----------------

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method.toUpperCase();
  const mutating = !['GET', 'HEAD'].includes(method);

  if (pathname === '/api/session' && method === 'GET') {
    const session = auth.authenticate(req);
    if (!session) return sendJson(res, 200, { authenticated: false });
    return sendJson(res, 200, {
      authenticated: true,
      username: auth.username,
      csrf: session.csrf,
      expiresAt: session.payload.exp,
      panelVersion: PANEL_VERSION,
    });
  }

  if (pathname === '/api/login' && method === 'POST') {
    checkSameOrigin(req);
    const body = await readJsonBody(req);
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (username.length > 128 || password.length > 512) throw httpError(400, 'Invalid credentials');
    const ip = auth.clientIp(req);
    const blockedMs = auth.loginBlocked(ip);
    if (blockedMs > 0) {
      throw httpError(429, `Too many failed attempts. Try again in ${Math.ceil(blockedMs / 1000)} seconds.`);
    }
    if (!username || !password || !auth.checkCredentials(username, password)) {
      auth.recordLoginFailure(ip);
      await sleep(400);
      throw httpError(401, 'Invalid username or password');
    }
    auth.resetLoginFailures(ip);
    const session = auth.issueSession(req);
    res.setHeader('Set-Cookie', session.cookie);
    return sendJson(res, 200, { ok: true, username: auth.username, csrf: session.csrf, expiresAt: session.expiresAt });
  }

  // Everything below requires an authenticated session.
  const session = auth.requireAuth(req);
  if (mutating) {
    checkSameOrigin(req);
    auth.requireCsrf(req, session);
  }

  if (pathname === '/api/logout' && method === 'POST') {
    auth.logout(req);
    res.setHeader('Set-Cookie', auth.clearCookie(req));
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/events' && method === 'GET') {
    return handleEvents(req, res);
  }

  if (pathname === '/api/status' && method === 'GET') {
    return sendJson(res, 200, await buildStatus());
  }

  if (pathname === '/api/logs' && method === 'GET') {
    return sendJson(res, 200, { logs: pm.getLogs() });
  }

  if (pathname === '/api/server/start' && method === 'POST') {
    requireNoJob();
    await lock.run(async () => {
      await pm.start();
    });
    return sendJson(res, 200, { status: pm.getStatus() });
  }

  if (pathname === '/api/server/stop' && method === 'POST') {
    requireNoJob();
    await lock.run(async () => {
      await pm.stop();
    });
    return sendJson(res, 200, { status: pm.getStatus() });
  }

  if (pathname === '/api/server/restart' && method === 'POST') {
    requireNoJob();
    await lock.run(async () => {
      if (pm.isAlive()) await pm.stop();
      await pm.start();
    });
    return sendJson(res, 200, { status: pm.getStatus() });
  }

  if (pathname === '/api/server/command' && method === 'POST') {
    const body = await readJsonBody(req);
    if (typeof body.command !== 'string') throw httpError(400, 'command must be a string');
    await pm.sendCommand(body.command);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/players' && method === 'GET') {
    return sendJson(res, 200, await getPlayersData());
  }

  if (pathname === '/api/players/action' && method === 'POST') {
    const body = await readJsonBody(req);
    const action = String(body.action || '');
    const meta = await getInstallInfoSafe();
    const command = players.buildPlayerCommand(action, body, meta.mcVersion || null);
    await pm.sendCommand(command);
    return sendJson(res, 200, { ok: true, command, syntax: players.commandSyntax(meta.mcVersion || null) });
  }

  if (pathname === '/api/players/edit' && method === 'POST') {
    requireNoJob();
    if (pm.isAlive()) {
      throw httpError(409, 'Stop the Minecraft server before editing playerdata files offline.');
    }
    const body = await readJsonBody(req);
    const result = await lock.run(() => players.editPlayer(SERVER_DIR, DATA_DIR, body.uuid, body.edits));
    pm.activity(`Updated offline playerdata for ${result.uuid} (backup saved).`, 'info');
    const meta = await getInstallInfoSafe();
    const detail = await players.getPlayerDetail(SERVER_DIR, result.uuid, {
      onlinePlayers: pm.getStatus().onlinePlayers,
      mcVersion: meta.mcVersion || null,
      serverRunning: false,
      dataDir: DATA_DIR,
    });
    return sendJson(res, 200, { ok: true, ...result, detail });
  }

  const playerSkinMatch = pathname.match(/^\/api\/players\/([0-9a-fA-F-]{32,36})\/skin$/);
  if (playerSkinMatch && method === 'GET') {
    const uuid = players.normalizeUuid(playerSkinMatch[1]);
    if (!uuid) throw httpError(400, 'Invalid player UUID');
    let icon = skinCache.get(uuid);
    if (!icon || icon.expires <= Date.now()) {
      const url = `https://mc-heads.net/avatar/${uuid}/64`;
      const fetched = await fetchBuffer(url, hostIs('mc-heads.net'), {
        maxBytes: 512 * 1024,
        timeoutMs: 9000,
        accept: 'image/png,image/*',
      });
      const type = String(fetched.contentType || '').split(';')[0].trim().toLowerCase();
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(type)) throw httpError(404, 'No skin available');
      icon = { buffer: fetched.buffer, type, expires: Date.now() + SKIN_CACHE_TTL_MS };
      if (skinCache.size >= SKIN_CACHE_MAX) {
        const oldest = skinCache.keys().next().value;
        if (oldest) skinCache.delete(oldest);
      }
      skinCache.set(uuid, icon);
    }
    res.writeHead(200, {
      'Content-Type': icon.type,
      'Cache-Control': 'private, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Length': icon.buffer.length,
    });
    return res.end(icon.buffer);
  }

  const playerDetailMatch = pathname.match(/^\/api\/players\/([0-9a-fA-F-]{32,36})$/);
  if (playerDetailMatch && method === 'GET') {
    const meta = await getInstallInfoSafe();
    const detail = await players.getPlayerDetail(SERVER_DIR, playerDetailMatch[1], {
      onlinePlayers: pm.getStatus().onlinePlayers,
      mcVersion: meta.mcVersion || null,
      serverRunning: pm.isAlive(),
      dataDir: DATA_DIR,
    });
    return sendJson(res, 200, detail);
  }

  // ----- Playit.gg (paired agent container + tunnels) -----
  if (pathname === '/api/playit' && method === 'GET') {
    const status = await playit.getStatus({ refreshAgent: url.searchParams.get('refresh') === '1' });
    return sendJson(res, 200, status);
  }

  if (pathname === '/api/playit/link/start' && method === 'POST') {
    const link = await playit.startLink();
    return sendJson(res, 200, { link });
  }

  if (pathname === '/api/playit/link/poll' && method === 'POST') {
    const poll = await playit.pollLink();
    return sendJson(res, 200, { poll });
  }

  if (pathname === '/api/playit/link/cancel' && method === 'POST') {
    return sendJson(res, 200, playit.cancelLink());
  }

  if (pathname === '/api/playit/key' && method === 'POST') {
    const body = await readJsonBody(req);
    if (typeof body.secretKey !== 'string') throw httpError(400, 'secretKey is required');
    const result = await playit.setManualKey(body.secretKey, { start: body.start !== false });
    return sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: true }) });
  }

  if (pathname === '/api/playit/unlink' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await playit.unlink({ deleteTunnels: body.deleteTunnels === true });
    return sendJson(res, 200, { ok: true, ...result, status: await playit.getStatus({ refreshAgent: true }) });
  }

  if (pathname === '/api/playit/tunnels' && method === 'GET') {
    return sendJson(res, 200, { tunnels: await playit.listTunnels() });
  }

  if (pathname === '/api/playit/tunnels' && method === 'POST') {
    const body = await readJsonBody(req);
    const created = await playit.createTunnel({
      name: body.name,
      localPort: body.localPort,
      localIp: body.localIp,
      portType: body.portType,
      region: body.region,
    });
    return sendJson(res, 200, { ok: true, tunnel: created, tunnels: await playit.listTunnels().catch(() => []) });
  }

  const playitTunnelMatch = pathname.match(/^\/api\/playit\/tunnels\/([A-Za-z0-9][A-Za-z0-9_-]{7,79})(\/delete)?$/);
  if (playitTunnelMatch && method === 'POST') {
    const tunnelId = playitTunnelMatch[1];
    if (playitTunnelMatch[2] === '/delete') {
      await playit.deleteTunnel(tunnelId);
      return sendJson(res, 200, { ok: true, tunnels: await playit.listTunnels().catch(() => []) });
    }
    const body = await readJsonBody(req);
    await playit.updateTunnel(tunnelId, {
      name: body.name,
      localIp: body.localIp,
      localPort: body.localPort,
      enabled: body.enabled,
    });
    return sendJson(res, 200, { ok: true, tunnels: await playit.listTunnels().catch(() => []) });
  }

  const playitAgentMatch = pathname.match(/^\/api\/playit\/agent\/(start|stop|restart|recreate|remove)$/);
  if (playitAgentMatch && method === 'POST') {
    const action = playitAgentMatch[1];
    let body = {};
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err.status !== 415) throw err;
    }
    let result;
    if (action === 'start') result = await playit.startAgent({ pull: body.pull === true });
    else if (action === 'stop') result = await playit.stopAgent();
    else if (action === 'restart') result = await playit.restartAgent({ pull: body.pull === true });
    else if (action === 'recreate') result = await playit.recreateAgent({ pull: body.pull !== false });
    else result = await playit.removeAgent();
    return sendJson(res, 200, { ok: true, result, status: await playit.getStatus({ refreshAgent: true }) });
  }

  if (pathname === '/api/playit/logs' && method === 'GET') {
    return sendJson(res, 200, await playit.getAgentLogs({ tail: url.searchParams.get('tail') || '200' }));
  }

  if (pathname === '/api/playit/routing' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await playit.setRouting({ disableIp6: body.disableIp6 === true, automatic: body.automatic !== false });
    return sendJson(res, 200, { ok: true, ...result });
  }

  // ----- Backups -----
  if (pathname === '/api/backups' && method === 'GET') {
    const settings = await storage.readPanelSettings(DATA_DIR);
    const list = await backups.listBackups(DATA_DIR);
    const totalBytes = list.reduce((sum, b) => sum + b.sizeBytes, 0);
    return sendJson(res, 200, {
      backups: list,
      totalBytes,
      quotaBytes: settings.storage.backupQuotaBytes,
      maxBackups: settings.storage.maxBackups,
      schedule: {
        enabled: settings.storage.autoBackupEnabled,
        intervalHours: settings.storage.autoBackupIntervalHours,
        kind: settings.storage.autoBackupKind,
        nextRunAt: nextAutoBackupAt,
      },
    });
  }

  if (pathname === '/api/backups' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    const kind = body.kind === 'full' ? 'full' : 'world';
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 120) : '';
    const job = startJob('backup', `Create ${kind} backup`, async (log) => {
      const meta = await performBackup({ kind, label, auto: false, log });
      pm.activity(`Created ${kind} backup ${meta.id}.`, 'success');
      return meta;
    });
    return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
  }

  const backupMatch = pathname.match(/^\/api\/backups\/(backup-[A-Za-z0-9_-]{6,80})(?:\/(restore|download))?$/);
  if (backupMatch) {
    const backupId = backupMatch[1];
    const action = backupMatch[2] || '';
    if (!action && method === 'DELETE') {
      requireNoJob();
      const result = await lock.run(() => backups.deleteBackup(DATA_DIR, backupId));
      return sendJson(res, 200, { ok: true, ...result });
    }
    if (action === 'restore' && method === 'POST') {
      requireNoJob();
      await backups.getBackup(DATA_DIR, backupId); // 404 early
      const job = startJob('backup-restore', `Restore ${backupId}`, async (log) => {
        return restoreBackupJob(backupId, log);
      });
      return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
    }
    if (action === 'download' && method === 'GET') {
      const meta = await backups.getBackup(DATA_DIR, backupId);
      const file = backups.backupPaths(DATA_DIR, backupId).archive;
      const stat = await fsp.stat(file);
      res.writeHead(200, {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${meta.id}.tar.gz"`,
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
      });
      const stream = fs.createReadStream(file);
      stream.on('error', () => {
        try {
          res.destroy();
        } catch {
          /* ignore */
        }
      });
      stream.pipe(res);
      return;
    }
  }

  // ----- Server import (existing .tar.gz / .zip) -----
  if (pathname === '/api/import' && method === 'POST') {
    requireNoJob();
    const settings = await storage.readPanelSettings(DATA_DIR);
    const lim = settings.storage;
    const maxUpload = lim.maxUploadBytes > 0 ? lim.maxUploadBytes : 512 * 1024 * 1024;
    const declared = Number(req.headers['content-length'] || 0);
    if (Number.isFinite(declared) && declared > maxUpload) {
      throw httpError(413, `Archive exceeds the configured upload limit (${Math.round(maxUpload / (1024 * 1024))} MB)`);
    }
    if (declared === 0) throw httpError(400, 'Archive upload is empty');
    let remainingMax = 50 * 1024 * 1024 * 1024;
    if (lim.maxServerBytes > 0) {
      const usage = await storage.getStorageUsage(SERVER_DIR, DATA_DIR);
      if (usage.totalBytes >= lim.maxServerBytes) {
        throw httpError(400, 'Server storage limit reached. Raise the limit or free up space before importing.');
      }
      remainingMax = Math.max(1, lim.maxServerBytes - usage.totalBytes);
    }
    const replace = url.searchParams.get('replace') === '1';
    const uploadPath = path.join(DATA_DIR, 'tmp', `import-${crypto.randomBytes(8).toString('hex')}.upload`);
    await ensureDir(path.dirname(uploadPath));
    let uploaded = 0;
    try {
      uploaded = await receiveUpload(req, uploadPath, maxUpload);
    } catch (err) {
      await fsp.rm(uploadPath, { force: true }).catch(() => {});
      throw err;
    }
    if (!uploaded) {
      await fsp.rm(uploadPath, { force: true }).catch(() => {});
      throw httpError(400, 'Archive upload is empty');
    }
    const job = startJob('import', replace ? 'Import server (replace files)' : 'Import server (merge)', async (log) => {
      const staging = path.join(DATA_DIR, 'tmp', `import-extract-${crypto.randomBytes(6).toString('hex')}`);
      let wasAlive = false;
      let stopped = false;
      let restarted = false;
      try {
        const type = await backups.detectArchiveType(uploadPath);
        log(`Extracting ${type} archive…`);
        await ensureDir(staging);
        const extracted = await backups.extractArchive(uploadPath, staging, { maxTotalBytes: remainingMax, log });
        const sourceRoot = await backups.resolveImportRoot(staging);
        wasAlive = pm.isAlive();
        if (wasAlive) {
          log('Stopping Minecraft server before import…');
          await pm.stop();
          stopped = true;
        }
        let safetyBackup = null;
        try {
          log('Creating pre-import safety backup…');
          safetyBackup = await performBackup({ kind: 'full', label: 'Before import', auto: true, log });
        } catch (err) {
          throw httpError(400, `Could not create the safety backup, import aborted: ${err.message}`);
        }
        log('Merging imported files into the server folder…');
        const merge = await backups.mergeExtractedTree(SERVER_DIR, sourceRoot, { replace, log });
        if (replace) {
          const srcNames = new Set(await fsp.readdir(sourceRoot).catch(() => []));
          if (['server.jar', 'server-launch.jar', '.fabric', 'libraries', 'versions'].some((n) => srcNames.has(n))) {
            await fsp.rm(path.join(DATA_DIR, 'launch.json'), { force: true }).catch(() => {});
            log('Cleared saved version metadata; it will be re-detected on the next status refresh.', 'info');
          }
        }
        await properties.ensureEula(SERVER_DIR);
        let started = false;
        let startError = null;
        if (wasAlive) {
          log('Starting Minecraft server after import…');
          restarted = true;
          try {
            await pm.start();
            started = true;
          } catch (err) {
            startError = err.message;
            log(`Import succeeded, but the server did not restart: ${err.message}`, 'warn');
          }
        }
        pm.activity(`Imported server archive (${merge.added} added, ${merge.replaced} replaced).`, 'success');
        return {
          ...merge,
          extractedEntries: extracted.entries,
          type,
          replace,
          safetyBackup: safetyBackup ? safetyBackup.id : null,
          started,
          startError,
        };
      } catch (err) {
        if (stopped && wasAlive && !restarted) {
          try {
            await pm.start();
            log('Restarted the server after the failed import.', 'warn');
          } catch (restartErr) {
            log(`Could not restart server after failed import: ${restartErr.message}`, 'error');
          }
        }
        throw err;
      } finally {
        await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
        await fsp.rm(uploadPath, { force: true }).catch(() => {});
      }
    });
    return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
  }

  // ----- Storage limits & maintenance -----
  if (pathname === '/api/storage' && method === 'GET') {
    return sendJson(res, 200, await getStorageOverview());
  }

  if (pathname === '/api/storage/settings' && method === 'PUT') {
    const body = await readJsonBody(req);
    const saved = await storage.writePanelSettings(DATA_DIR, {
      storage: body.storage,
      playit: body.playit,
    });
    await rescheduleAutoBackups(saved);
    return sendJson(res, 200, { ok: true, ...(await getStorageOverview()) });
  }

  if (pathname === '/api/storage/cleanup' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    const targets = Array.isArray(body.targets) ? body.targets.filter((t) => t === 'temp' || t === 'logs') : ['temp'];
    if (!targets.length) throw httpError(400, 'Choose at least one cleanup target');
    const settings = await storage.readPanelSettings(DATA_DIR);
    const result = {};
    if (targets.includes('temp')) result.temp = await storage.cleanTemp(DATA_DIR, 0);
    if (targets.includes('logs')) result.logs = await storage.cleanLogs(SERVER_DIR, settings.storage.logRetentionDays);
    return sendJson(res, 200, { ok: true, ...result, overview: await getStorageOverview() });
  }

  // ----- Settings / server.properties -----
  if (pathname === '/api/settings' && method === 'GET') {
    const settings = await properties.readSettings(SERVER_DIR);
    return sendJson(res, 200, {
      ...settings,
      fields: settingsSchema.describeSettings(settings),
      schema: settingsSchema.getSchema(),
    });
  }

  if (pathname === '/api/settings/schema' && method === 'GET') {
    return sendJson(res, 200, settingsSchema.getSchema());
  }

  if (pathname === '/api/settings' && method === 'PUT') {
    requireNoJob();
    const body = await readJsonBody(req);
    if (body.raw !== undefined && body.properties !== undefined) {
      throw httpError(400, 'Send either raw or properties, not both');
    }
    if (body.raw === undefined && (body.properties === null || typeof body.properties !== 'object' || Array.isArray(body.properties))) {
      throw httpError(400, 'properties must be an object');
    }
    const updated = await lock.run(async () => {
      if (body.raw !== undefined) {
        return properties.writeRawSettings(SERVER_DIR, body.raw);
      }
      // The EULA is always kept accepted automatically by the panel.
      const result = await properties.writeSettings(SERVER_DIR, body.properties, true);
      await properties.ensureEula(SERVER_DIR);
      return result;
    });
    if (pm.isAlive()) {
      pm.activity('Server properties changed. Restart the server to apply them.', 'warn');
    } else {
      pm.activity('Server properties saved.', 'success');
    }
    return sendJson(res, 200, {
      ...updated,
      fields: settingsSchema.describeSettings(updated),
      schema: settingsSchema.getSchema(),
      restartRequired: pm.isAlive(),
    });
  }

  // ----- Mods -----
  if (pathname === '/api/mods' && method === 'GET') {
    const data = await modrinth.listMods(SERVER_DIR);
    return sendJson(res, 200, { mods: data.mods });
  }

  if (pathname === '/api/mods/updates' && method === 'GET') {
    const meta = await getInstallInfoSafe();
    const loaderParam = url.searchParams.get('loader');
    const mcParam = url.searchParams.get('mc');
    const metaLoader = String(meta.loader || '').toLowerCase();
    let loader = loaderParam || (modrinth.MOD_LOADERS.includes(metaLoader) ? metaLoader : '');
    if (loader) loader = modrinth.normalizeLoader(loader);
    const mc = mcParam !== null && mcParam !== '' ? mcParam : (meta.mcVersion || '');
    return sendJson(res, 200, await modrinth.checkModUpdates(SERVER_DIR, { loader, mc }));
  }

  if (pathname === '/api/mods/toggle' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    if (typeof body.filename !== 'string') throw httpError(400, 'filename is required');
    const result = await lock.run(() => modrinth.toggleMod(SERVER_DIR, body.filename));
    pm.activity(`Mod ${result.enabled ? 'enabled' : 'disabled'}: ${result.filename}. Restart required.`, 'info');
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/mods/delete' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    if (typeof body.filename !== 'string') throw httpError(400, 'filename is required');
    const result = await lock.run(() => modrinth.deleteMod(SERVER_DIR, body.filename));
    pm.activity(`Removed mod ${result.deleted}. Restart required if server is running.`, 'info');
    return sendJson(res, 200, result);
  }

  // ----- Modrinth -----
  if (pathname === '/api/modrinth/search' && method === 'GET') {
    const result = await modrinth.search({
      q: url.searchParams.get('q') || '',
      loader: url.searchParams.get('loader') || '',
      mc: url.searchParams.get('mc') || '',
      sort: url.searchParams.get('sort') || 'relevance',
      limit: url.searchParams.get('limit') || '20',
      offset: url.searchParams.get('offset') || '0',
    });
    return sendJson(res, 200, result);
  }

  const projectVersionsMatch = pathname.match(/^\/api\/modrinth\/project\/([A-Za-z0-9_-]{1,64})\/versions$/);
  if (projectVersionsMatch && method === 'GET') {
    const result = await modrinth.listProjectVersions(
      projectVersionsMatch[1],
      url.searchParams.get('loader') || '',
      url.searchParams.get('mc') || ''
    );
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/modrinth/icon' && method === 'GET') {
    const target = url.searchParams.get('url') || '';
    const icon = await modrinth.fetchIcon(target);
    res.writeHead(200, {
      'Content-Type': icon.contentType,
      'Cache-Control': 'private, max-age=3600',
      'Content-Length': icon.buffer.length,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return res.end(icon.buffer);
  }

  if (pathname === '/api/modrinth/install' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    const projectId = String(body.projectId || '');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(projectId)) throw httpError(400, 'Invalid Modrinth project id');
    if (body.versionId !== undefined && !/^[A-Za-z0-9_-]{1,64}$/.test(String(body.versionId))) {
      throw httpError(400, 'Invalid Modrinth version id');
    }
    const limits = (await storage.readPanelSettings(DATA_DIR)).storage;
    if (limits.maxServerBytes > 0) {
      const usage = await storage.getStorageUsage(SERVER_DIR, DATA_DIR);
      if (usage.totalBytes >= limits.maxServerBytes) {
        throw httpError(400, 'Server storage limit reached. Raise the limit or free up space before installing mods.');
      }
    }
    const job = startJob('mod-install', 'Install mod from Modrinth', async (log) => {
      const meta = await getInstallInfoSafe();
      const result = await modrinth.installMod(
        SERVER_DIR,
        {
          projectId,
          versionId: body.versionId ? String(body.versionId) : undefined,
          loader: body.loader ? String(body.loader) : undefined,
          mcVersion: body.mcVersion ? String(body.mcVersion) : undefined,
        },
        meta,
        log,
        { maxBytes: limits.maxUploadBytes }
      );
      if (pm.isAlive()) {
        pm.activity('Mods changed. Restart the server to load them.', 'info');
      }
      return result;
    });
    return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
  }

  // ----- Minecraft / loader versions -----
  if (pathname === '/api/versions/vanilla' && method === 'GET') {
    return sendJson(res, 200, await versions.listVanilla());
  }

  if (pathname === '/api/versions/fabric' && method === 'GET') {
    return sendJson(res, 200, await versions.listFabric(url.searchParams.get('mc') || ''));
  }

  if (pathname === '/api/versions/forge' && method === 'GET') {
    return sendJson(res, 200, await versions.listForge(url.searchParams.get('mc') || ''));
  }

  if (pathname === '/api/versions/neoforge' && method === 'GET') {
    return sendJson(res, 200, await versions.listNeoForge(url.searchParams.get('mc') || ''));
  }

  if (pathname === '/api/versions/paper' && method === 'GET') {
    return sendJson(res, 200, await versions.listPaper(url.searchParams.get('mc') || ''));
  }

  if (pathname === '/api/server/install' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    const loader = String(body.loader || '').toLowerCase();
    if (!['vanilla', 'fabric', 'forge', 'neoforge', 'paper'].includes(loader)) {
      throw httpError(400, 'Unsupported server loader');
    }
    const mcVersion = String(body.mcVersion || '');
    if (!/^[A-Za-z0-9._+~-]{1,64}$/.test(mcVersion)) throw httpError(400, 'Invalid Minecraft version');
    if (body.loaderVersion !== undefined && body.loaderVersion !== null &&
        !/^[A-Za-z0-9._+~-]{1,64}$/.test(String(body.loaderVersion))) {
      throw httpError(400, 'Invalid loader version');
    }
    if (body.build !== undefined && body.build !== null && !/^[0-9]{1,10}$/.test(String(body.build))) {
      throw httpError(400, 'Invalid build number');
    }
    const options = {
      loader,
      mcVersion,
      loaderVersion: body.loaderVersion ? String(body.loaderVersion) : undefined,
      build: body.build ? String(body.build) : undefined,
      acceptEula: body.acceptEula === true,
      stopServer: body.stopServer === true,
      startAfter: body.startAfter === true,
    };
    const job = startJob('server-install', `Install ${loader} ${mcVersion}`, async (log) => {
      if (pm.isAlive() && !options.stopServer) {
        throw httpError(409, 'Server is running. Stop it or confirm stopServer before installing.');
      }
      if (pm.isAlive()) {
        log('Stopping Minecraft server before installation…');
        await pm.stop();
      }
      const meta = await versions.installVersion(SERVER_DIR, options, log);
      pm.activity(`Installed ${meta.loader} ${meta.mcVersion}.`, 'success');
      let startError = null;
      if (options.startAfter) {
        log('Starting server with the new version…');
        try {
          await pm.start();
        } catch (err) {
          startError = err.message;
          log(`Installed, but failed to start server: ${err.message}`, 'warn');
        }
      } else {
        log('Installation complete. Start the server when you are ready.');
      }
      return { meta, started: options.startAfter && !startError, startError };
    });
    return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
  }

  const jobMatch = pathname.match(/^\/api\/jobs\/([a-f0-9]{20})$/);
  if (jobMatch && method === 'GET') {
    const job = jobs.get(jobMatch[1]);
    if (!job) throw httpError(404, 'Job not found');
    return sendJson(res, 200, { job: publicJob(job) });
  }

  throw httpError(404, 'Not found');
}

async function handleEvents(req, res) {
  const install = await getInstallInfoSafe();
  const job = activeJobId ? jobs.get(activeJobId) : null;
  const snapshot = {
    type: 'snapshot',
    logs: pm.getLogs(),
    status: pm.getStatus(),
    players: pm.getStatus().onlinePlayers,
    activeJob: job ? publicJob(job) : null,
    install,
  };

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  sendSse(res, snapshot);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* ignore */
    }
  }, 15000);
  if (heartbeat.unref) heartbeat.unref();

  const cleanup = () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
}

// ---------------- Server setup ----------------

let httpServer = null;
let shuttingDown = false;

async function handleRequest(req, res) {
  setSecurityHeaders(req, res);
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return sendText(res, 400, 'Bad request');
  }
  const pathname = decodeURIComponentSafe(url.pathname);
  if (!pathname) return sendText(res, 400, 'Bad request');

  try {
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (await serveStatic(req, res, pathname)) return;
    }
    sendText(res, 404, 'Not found');
  } catch (err) {
    if (res.writableEnded) return;
    if (err instanceof HttpError) {
      return sendJson(res, err.status, { error: err.message });
    }
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      return sendJson(res, 504, { error: 'Upstream request timed out' });
    }
    if (err && err.message && /fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|socket/i.test(err.message + (err.cause?.code || ''))) {
      console.error('[panel] upstream error:', err.cause?.code || err.message);
      return sendJson(res, 502, { error: 'Upstream service is unavailable' });
    }
    console.error('[panel] request error:', err);
    return sendJson(res, 500, { error: 'Internal server error' });
  }
}

function decodeURIComponentSafe(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

async function main() {
  await ensureDir(DATA_DIR);
  await ensureDir(path.join(DATA_DIR, 'tmp'));
  await auth.init();
  await pm.init();
  // Accept the EULA automatically as soon as the panel boots so the server
  // never stalls on the confirmation prompt.
  await properties.ensureEula(SERVER_DIR).catch(() => {});
  await playit.init();
  const initialSettings = await storage.readPanelSettings(DATA_DIR);
  await rescheduleAutoBackups(initialSettings).catch(() => {});
  startAutoBackupLoop();

  httpServer = http.createServer(handleRequest);
  httpServer.headersTimeout = 20000;
  // Stop/restart requests wait for the server to save and exit, which can take up to ~60s.
  httpServer.requestTimeout = 180000;
  httpServer.keepAliveTimeout = 65000;

  await new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(PORT, BIND, () => {
      httpServer.removeListener('error', reject);
      resolve();
    });
  });

  console.log(`[panel] Minecraft Server Panel v${PANEL_VERSION}`);
  console.log(`[panel] Listening on http://${BIND === '0.0.0.0' ? '0.0.0.0' : BIND}:${PORT} (server dir: ${SERVER_DIR})`);
  if (auth.generatedPassword) {
    console.log('[panel] PANEL_PASSWORD was not set. Generated a random login password:');
    console.log(`[panel]   username: ${auth.username}`);
    console.log(`[panel]   password: ${auth.generatedPassword}`);
    console.log(`[panel] Also saved to ${auth.initialPasswordFile}. Set PANEL_PASSWORD in .env to choose your own.`);
  } else if (!process.env.PANEL_PASSWORD) {
    console.log('[panel] Using the password hash stored in .panel/auth.json (PANEL_PASSWORD is not set).');
  }
  if (BIND === '0.0.0.0') {
    console.log('[panel] Tip: put the panel behind HTTPS (reverse proxy / playit tunnel) before exposing it to the internet.');
  }

  if (AUTO_START) {
    setTimeout(() => {
      if (shuttingDown) return;
      pm.start().catch((err) => {
        console.warn(`[panel] Auto-start skipped: ${err.message}`);
        pm.activity(`Auto-start skipped: ${err.message}`, 'warn');
      });
    }, 400);
  }

  // Bring up the paired playit agent container again after a panel restart.
  setTimeout(async () => {
    if (shuttingDown) return;
    try {
      const state = await playit.getState();
      if (!state.secretKey) return;
      const settings = await storage.readPanelSettings(DATA_DIR);
      if (!settings.playit.autoStartAgent) return;
      const status = await playit.startAgent({ pull: settings.playit.pullImageOnStart });
      if (status && status.running) console.log('[panel] Paired playit agent container is running.');
    } catch (err) {
      console.warn(`[panel] Playit agent auto-start skipped: ${err.message}`);
      pm.activity(`Playit agent auto-start skipped: ${err.message}`, 'warn');
    }
  }, 1500);

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[panel] Received ${signal}, shutting down…`);
    if (autoBackupTimer) {
      clearInterval(autoBackupTimer);
      autoBackupTimer = null;
    }
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
    sseClients.clear();
    try {
      await playit.stopAgent();
    } catch {
      /* Docker may be unavailable or the agent may not exist */
    }
    try {
      await pm.stop(40000);
    } catch (err) {
      console.error('[panel] Error while stopping server:', err.message);
    }
    const forceTimer = setTimeout(() => process.exit(0), 3000);
    if (forceTimer.unref) forceTimer.unref();
    if (httpServer) {
      httpServer.close(() => process.exit(0));
      httpServer.closeAllConnections?.();
    } else {
      process.exit(0);
    }
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => {
    console.error('[panel] Unhandled rejection:', err);
  });
  process.on('uncaughtException', (err) => {
    console.error('[panel] Uncaught exception:', err);
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[panel] Fatal startup error:', err);
    process.exit(1);
  });
}

module.exports = { main };
