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
const snapshots = require('./lib/snapshots');
const restic = require('./lib/restic');
const storage = require('./lib/storage');
const settingsSchema = require('./lib/settings-schema');
const players = require('./lib/players');
const mcAssets = require('./lib/mc-assets');
const filesLib = require('./lib/files');
const docker = require('./lib/docker');
const { SleepProxy, DEFAULT_SLEEP_MOTD } = require('./lib/sleep-proxy');
const { TaskScheduler } = require('./lib/scheduler');
const { fetchBuffer, hostIs } = require('./lib/net');
const { loadAddons } = require('./lib/addons');
const { MetricsTracker } = require('./lib/metrics');
const { FleetProxy, verifyFleetKeyHeader, getFleetKey } = require('./lib/fleet-proxy');
const serverRegistry = require('./lib/servers');
const { httpError, HttpError, AsyncLock, ensureDir, readJson, writeJson, atomicWrite, plainObject } = require('./lib/util');

const SERVER_DIR = path.resolve(process.env.SERVER_DIR || '/Server');
const DATA_DIR = path.join(SERVER_DIR, '.panel');
const PUBLIC_DIR = path.join(__dirname, 'public');
const ADDONS_DIR = path.join(__dirname, 'addons');
const PORT = Math.max(1, Math.min(65535, parseInt(process.env.PANEL_PORT || '8080', 10) || 8080));
const BIND = process.env.PANEL_BIND || '0.0.0.0';
const START_SCRIPT = process.env.PANEL_START_SCRIPT || '/start.sh';
const AUTO_START = process.env.PANEL_AUTO_START !== 'false';
const AUTO_RESTART = process.env.PANEL_AUTO_RESTART !== 'false';
const PANEL_VERSION = '4.0.0';
const SLEEP_FILE = path.join(DATA_DIR, 'sleep.json');
let sleepSettings = {
  enabled: process.env.PANEL_SLEEP_ENABLED === 'true',
  idleStopMinutes: Math.max(0, parseInt(process.env.PANEL_IDLE_STOP_MINUTES || '0', 10) || 0),
  motd: DEFAULT_SLEEP_MOTD,
  whitelistOnly: false,
};
let emptySinceAt = null;
let lastPlayerActivityAt = 0;
async function loadSleepSettings() {
  const saved = await readJson(SLEEP_FILE, null).catch(() => null);
  if (saved && typeof saved === 'object') {
    if (typeof saved.enabled === 'boolean') sleepSettings.enabled = saved.enabled;
    if (Number.isFinite(Number(saved.idleStopMinutes))) {
      sleepSettings.idleStopMinutes = Math.max(0, Math.min(1440, Math.floor(Number(saved.idleStopMinutes))));
    }
    if (typeof saved.motd === 'string' && saved.motd.trim()) {
      sleepSettings.motd = saved.motd.replace(/\r\n/g, '\n').replace(/\r/g, '\n').slice(0, 240);
    }
    if (typeof saved.whitelistOnly === 'boolean') sleepSettings.whitelistOnly = saved.whitelistOnly;
  }
  return sleepSettings;
}
function computeWakePhase() {
  const st = pm.getStatus ? pm.getStatus() : {};
  if (st.state === 'starting') return 'loading';
  if (st.state === 'running') return 'ready';
  if (sleepProxy.waking) return 'starting';
  return 'sleeping';
}
const sleepProxy = new SleepProxy({
  serverDir: SERVER_DIR,
  getWakePhase: computeWakePhase,
  onLog: (msg, level) => pm.activity(msg, level),
  onWake: async () => {
    await lock.run(async () => {
      if (shuttingDown || activeJobId) {
        sleepProxy.setWakePhase('sleeping');
        return;
      }
      sleepProxy.setWakePhase('starting');
      await sleepProxy.stop();
      if (!pm.isAlive() && !activeJobId && !shuttingDown) await pm.start();
    });
  },
});
async function syncSleepProxy() {
  sleepProxy.setOptions({
    motd: sleepSettings.motd,
    whitelistOnly: sleepSettings.whitelistOnly,
  });
  if (!sleepSettings.enabled || pm.isAlive()) {
    await sleepProxy.stop();
    return;
  }
  const props = await properties.readSettings(SERVER_DIR).catch(() => ({ properties: {} }));
  const port = Number(props.properties['server-port']) || 25565;
  const maxPlayers = Number(props.properties['max-players']) || 20;
  const inst = await getInstallInfoSafe();
  await sleepProxy.start({
    port,
    maxPlayers,
    versionLabel: inst && inst.mcVersion ? `${inst.mcVersion} (Sleeping)` : 'Sleeping',
    motd: sleepSettings.motd,
    whitelistOnly: sleepSettings.whitelistOnly,
  });
}
const AUTO_STOP_SIBLING = process.env.PANEL_AUTO_STOP_CONTAINER === 'true'
  || (process.env.PANEL_AUTO_STOP_CONTAINER !== 'false' && Boolean(process.env.PANEL_PAIR_ID && process.env.PANEL_PAIR_ID !== 'minecraft-server'));
let diskUsageCache = { at: 0, serverBytes: 0 };
async function getCachedServerBytes() {
  if (Date.now() - diskUsageCache.at < 30000) return diskUsageCache.serverBytes;
  try {
    const u = await storage.getStorageUsage(SERVER_DIR, DATA_DIR);
    diskUsageCache = { at: Date.now(), serverBytes: Number(u.totalBytes) || 0 };
  } catch { /* keep previous */ }
  return diskUsageCache.serverBytes;
}
const MAX_BODY_BYTES = 256 * 1024;
const fleetProxy = new FleetProxy();
let currentPairIdCache = null;

const auth = new Auth({
  dataDir: DATA_DIR,
  instanceId: process.env.PANEL_PAIR_ID || `${DATA_DIR}:${PORT}`,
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
  shouldProbeTps: () => (pm.onlinePlayers && pm.onlinePlayers.size > 0) || sseClients.size > 0,
});

let addons = {
  list: () => [],
  has: () => false,
  get: () => null,
  handleApi: async () => false,
  serveStatic: async () => false,
  onStart: () => {},
  onShutdown: async () => {},
};

const metrics = new MetricsTracker(DATA_DIR, async () => {
  const srv = pm.getStatus();
  const sys = await getSystemInfo(SERVER_DIR, srv.pid).catch(() => null);
  const props = await properties.readSettings(SERVER_DIR).catch(() => ({ properties: {} }));
  const mem = sys && sys.memory;
  const memLimit = (mem && (mem.limitBytes || mem.totalBytes)) || 0;
  const memUsed = (mem && mem.usedBytes) || 0;
  const memPct = memLimit ? Math.min(100, (memUsed / memLimit) * 100) : 0;
  const rawCpu = sys && sys.process && typeof sys.process.cpuPercent === 'number'
    ? sys.process.cpuPercent
    : (sys && sys.cpu && typeof sys.cpu.percent === 'number' ? sys.cpu.percent : 0);
  const cpuCores = Math.max(1, Number(sys && sys.cpuCount) || 1);
  const cpuPct = Math.min(100, Math.max(0, rawCpu / cpuCores));
  const tpsVal = (srv.tps && typeof srv.tps === 'object' && typeof srv.tps['1m'] === 'number')
    ? srv.tps['1m']
    : (typeof srv.tps === 'number' ? srv.tps : null);
  return {
    online: Boolean(srv.alive && srv.ready),
    players: Array.isArray(srv.onlinePlayers) ? srv.onlinePlayers.length : 0,
    maxPlayers: Number(props.properties['max-players']) || 20,
    tps: tpsVal,
    memPct,
    memUsedBytes: memUsed,
    cpuPct,
  };
});

const lock = new AsyncLock();
const sseClients = new Set();
const skinCache = new Map();
const SKIN_CACHE_TTL_MS = 6 * 3600 * 1000;
const SKIN_CACHE_MAX = 256;
const jobs = new Map();
let activeJobId = null;
let uploadInFlight = false;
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
    if (res.destroyed || res.writableEnded || res.writableLength > 1024 * 1024) {
      sseClients.delete(res);
      try { res.destroy(); } catch { /* ignore */ }
      continue;
    }
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

pm.on('event', (event) => {
  if (event && (event.type === 'players' || event.type === 'player_join' || event.type === 'player_leave')) {
    if (pm.onlinePlayers && pm.onlinePlayers.size > 0) lastPlayerActivityAt = Date.now();
  }
  broadcast(event);
});

const scheduler = new TaskScheduler(DATA_DIR, {
  isRunning: () => pm.isAlive(),
  getOnlineCount: () => (pm.onlinePlayers ? pm.onlinePlayers.size : 0),
  isBusy: () => Boolean(activeJobId),
  onLog: (msg, level) => pm.activity(msg, level),
  runCommand: async (cmd) => {
    pm.sendCommand(cmd);
  },
  runRestart: async (task) => {
    const online = pm.onlinePlayers ? pm.onlinePlayers.size : 0;
    if (task.announceRestart && online > 0) {
      try {
        pm.sendCommand('say [Panel] Scheduled restart in 10 seconds...');
      } catch { /* ignore */ }
      await new Promise((r) => setTimeout(r, 10000));
    }
    pm.activity(`Running scheduled restart: ${task.name}`, 'info');
    await lock.run(() => pm.restart());
  },
});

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
  if ((req.socket && req.socket.encrypted) || (auth.trustProxy && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https')) {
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
      if (err && err.destroyReq) {
        try { req.destroy(); } catch { /* ignore */ }
      } else {
        req.resume();
      }
      reject(err);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        const err = httpError(413, 'Archive is larger than the configured upload limit');
        err.destroyReq = true;
        fail(err);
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
  '/mc-advancements.js': { file: 'mc-advancements.js', type: 'text/javascript; charset=utf-8', cache: 'no-cache' },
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

async function buildStatus(req) {
  const server = pm.getStatus();
  const [system, install, props, panelSettings, serverBytes] = await Promise.all([
    getSystemInfo(SERVER_DIR, server.pid),
    getInstallInfoSafe(),
    properties.readSettings(SERVER_DIR).catch(() => ({ properties: {} })),
    storage.readPanelSettings(DATA_DIR).catch(() => ({ storage: { maxServerBytes: 0 } })),
    getCachedServerBytes(),
  ]);
  const maxServerBytes = Number(panelSettings && panelSettings.storage && panelSettings.storage.maxServerBytes) || 0;
  const pct = maxServerBytes > 0 ? (serverBytes / maxServerBytes) * 100 : null;
  system.diskLimit = {
    serverBytes,
    maxServerBytes,
    pct,
    nearLimit: pct !== null && pct >= 80 && pct < 100,
    overLimit: pct !== null && pct >= 100,
    volume: system.disk || null,
  };
  const serverPort = Number(props.properties['server-port']) || 25565;
  const hostPort = parseInt(process.env.MINECRAFT_HOST_PORT || '', 10) || serverPort;
  const hostHeader = req ? String(req.headers.host || 'localhost').split(':')[0] : 'localhost';
  const job = activeJobId ? jobs.get(activeJobId) : null;
  return {
    server: { ...server, sleeping: sleepProxy.isActive(), waking: sleepProxy.waking },
    system,
    install,
    sleep: { ...sleepSettings, ...sleepProxy.getStatus() },
    network: {
      serverPort,
      hostPort,
      panelPort: PORT,
      address: `${hostHeader}:${hostPort}`,
      playitInstalled: addons.has('playit'),
    },
    panelVersion: PANEL_VERSION,
    activeJob: job ? publicJob(job) : null,
  };
}

async function buildSessionPayload(csrf, expiresAt) {
  if (!currentPairIdCache) currentPairIdCache = await serverRegistry.getCurrentPairId().catch(() => 'local');
  const props = await properties.readSettings(SERVER_DIR).catch(() => ({ properties: {} }));
  const serverPort = Number(props.properties['server-port']) || 25565;
  const hostPort = parseInt(process.env.MINECRAFT_HOST_PORT || '', 10) || serverPort;
  return {
    authenticated: true,
    username: auth.username,
    csrf,
    expiresAt,
    panelVersion: PANEL_VERSION,
    serverId: currentPairIdCache,
    currentPairId: currentPairIdCache,
    hostPort,
    panelPort: PORT,
    addons: addons.list(),
    fleetKeyEnabled: Boolean(getFleetKey()),
  };
}

// ---------------- Backups & storage helpers ----------------

async function performSnapshot({ label = '', auto = false, linkedBackupId = null, log = () => {} } = {}) {
  const settings = await storage.readPanelSettings(DATA_DIR);
  const lim = settings.storage;
  const metaInfo = await getInstallInfoSafe();
  const snap = await snapshots.createSnapshot(SERVER_DIR, DATA_DIR, {
    label,
    auto,
    linkedBackupId,
    log,
    mcVersion: metaInfo.mcVersion || null,
    loader: metaInfo.loader || null,
    loaderVersion: metaInfo.loaderVersion || null,
    build: metaInfo.build || null,
    maxArchiveBytes: lim.backupQuotaBytes > 0 ? lim.backupQuotaBytes : 0,
  });
  log(`Created server snapshot ${snap.id} (${snap.fileCount} files, ${snap.modCount} mods).`, 'success');
  return snap;
}

async function performBackup({ kind = 'world', label = '', auto = false, protectIds = [], log = () => {} } = {}) {
  const settings = await storage.readPanelSettings(DATA_DIR);
  const backupKind = kind === 'full' ? 'full' : 'world';
  const lim = settings.storage;
  if (lim.maxServerBytes > 0) {
    const usage = await storage.getStorageUsage(SERVER_DIR, DATA_DIR);
    if (usage.totalBytes >= lim.maxServerBytes) {
      log('Warning: server disk usage exceeds the configured disk limit.', 'warn');
      pm.activity('Server disk usage exceeds the configured disk limit.', 'warn');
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
    if (backupKind === 'full') {
      // Full backup = separate server software snapshot + world backup linked together.
      const baseLabel = label || 'Full backup';
      log('Step 1/2: Creating server software snapshot…');
      const snap = await performSnapshot({
        label: `${baseLabel} (software)`,
        auto,
        log,
      });
      log('Step 2/2: Creating world backup…');
      let worldMeta;
      try {
        worldMeta = await backups.createBackup(SERVER_DIR, DATA_DIR, {
          kind: 'world',
          label: `${baseLabel} (world)`,
          auto,
          log,
          mcVersion: metaInfo.mcVersion || null,
          loader: metaInfo.loader || null,
          maxArchiveBytes: lim.backupQuotaBytes > 0 ? lim.backupQuotaBytes : 0,
        });
      } catch (err) {
        await snapshots.deleteSnapshot(DATA_DIR, snap.id).catch(() => {});
        throw err;
      }
      let fullRestic = null;
      try {
        let srvEntries = await fsp.readdir(SERVER_DIR);
        const secretNames = new Set(['.env', '.env.local', '.git', 'restic.key', 'session.secret', 'auth.json', 'playit.json', 'initial-password.txt', 'id_rsa', 'panel.json']);
        srvEntries = srvEntries.filter((n) => n !== '.panel' && n !== 'logs' && n !== 'crash-reports' && n !== '.DS_Store' && n !== 'session.lock' && !secretNames.has(n.toLowerCase()) && !n.toLowerCase().startsWith('.env.'));
        if (srvEntries.length) {
          log('Step 3/3: Indexing full server snapshot for single-ZIP download…');
          fullRestic = await restic.backupPaths(DATA_DIR, {
            rootDir: SERVER_DIR,
            paths: srvEntries,
            tags: ['full-bundle', `mc:${metaInfo.mcVersion || 'unknown'}`],
            excludes: [
              '**/.DS_Store', '**/session.lock', '**/*.tmp', '**/*.tmp-*',
              '**/.env', '**/.env.*', '**/.git', '**/restic.key', '**/session.secret',
              '**/auth.json', '**/playit.json', '**/initial-password.txt', '**/id_rsa', '**/panel.json',
            ],
            log,
          });
        }
      } catch (err) {
        log(`Could not index full ZIP bundle (${err.message}); parts remain saved.`, 'warn');
      }
      const meta = await backups.createCompositeFullRecord(DATA_DIR, {
        snapshot: snap,
        worldBackup: worldMeta,
        fullRestic,
        label: baseLabel,
        auto,
      });
      const pruned = await backups.pruneBackups(DATA_DIR, {
        maxBackups: lim.maxBackups,
        quotaBytes: lim.backupQuotaBytes,
        protectIds,
        log,
      });
      if (lim.backupQuotaBytes > 0) {
        const rs = await restic.getRepoStats(DATA_DIR, { force: true });
        if (rs.rawBytes > lim.backupQuotaBytes) {
          log(`Warning: restic repo (${Math.round(rs.rawBytes / 1048576)} MB) exceeds configured backup quota (${Math.round(lim.backupQuotaBytes / 1048576)} MB).`, 'warn');
        }
      }
      log(`Created full backup ${meta.id} (snapshot ${snap.id} + world ${worldMeta.id}).`, 'success');
      storage.invalidateStorageCache(SERVER_DIR);
      if (pruned.length) log(`Pruned ${pruned.length} older backup${pruned.length === 1 ? '' : 's'}.`, 'info');
      return { ...meta, pruned: pruned.length };
    }
    const meta = await backups.createBackup(SERVER_DIR, DATA_DIR, {
      kind: 'world',
      label,
      auto,
      log,
      mcVersion: metaInfo.mcVersion || null,
      loader: metaInfo.loader || null,
      maxArchiveBytes: lim.backupQuotaBytes > 0 ? lim.backupQuotaBytes : 0,
    });
    if (lim.backupQuotaBytes > 0) {
      const rs = await restic.getRepoStats(DATA_DIR, { force: true });
      if (rs.rawBytes > lim.backupQuotaBytes) {
        // Attempt auto-prune first before rejecting
        await backups.pruneBackups(DATA_DIR, { maxBackups: lim.maxBackups, quotaBytes: lim.backupQuotaBytes, protectIds, log });
        const rsAfter = await restic.getRepoStats(DATA_DIR, { force: true });
        if (rsAfter.rawBytes > lim.backupQuotaBytes) {
          await backups.deleteBackup(DATA_DIR, meta.id).catch(() => {});
          throw httpError(400, 'Backup exceeds the configured deduplicated backup storage quota.');
        }
      }
    }
    const pruned = await backups.pruneBackups(DATA_DIR, {
      maxBackups: lim.maxBackups,
      quotaBytes: lim.backupQuotaBytes,
      protectIds,
      log,
    });
    log(`Created world backup ${meta.id} (${meta.fileCount} files, ${meta.sizeBytes} bytes).`, 'success');
    storage.invalidateStorageCache(SERVER_DIR);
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

async function restoreSnapshotJob(id, log) {
  const meta = await snapshots.getSnapshot(DATA_DIR, id);
  const settings = await storage.readPanelSettings(DATA_DIR);
  const wasAlive = pm.isAlive() || pm.getStatus().state === 'stopping';
  if (wasAlive) {
    log('Stopping Minecraft server before switching snapshot…');
    await pm.stop();
  }
  try {
    log('Saving safety snapshot of current server software…');
    await performSnapshot({ label: `Before restoring ${meta.id}`, auto: true, log });
  } catch (err) {
    log(`Skipped pre-restore safety snapshot: ${err.message}`, 'warn');
  }
  const result = await snapshots.applySnapshot(SERVER_DIR, DATA_DIR, meta.id, {
    log,
    maxTotalBytes: settings.storage.maxServerBytes > 0 ? settings.storage.maxServerBytes : 50 * 1024 * 1024 * 1024,
  });
  await properties.ensureEula(SERVER_DIR);
  let started = false;
  let startError = null;
  if (wasAlive) {
    log('Starting Minecraft server with restored snapshot…');
    try {
      await pm.start();
      started = true;
    } catch (err) {
      startError = err.message;
      log(`Snapshot restored, but the server did not start: ${err.message}`, 'warn');
    }
  }
  pm.activity(`Restored server snapshot ${meta.id}.`, 'success');
  return { ...result, started, startError };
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
      protectIds: [meta.id, meta.worldBackupId].filter(Boolean),
      log,
    });
  } catch (err) {
    log(`Skipped pre-restore safety backup: ${err.message}`, 'warn');
  }
  if (meta.composite && meta.snapshotId && meta.worldBackupId) {
    log(`Restoring full backup ${meta.id}: verifying world archive before modifying server software…`);
    const worldMeta = await backups.getBackup(DATA_DIR, meta.worldBackupId);
    const tmpRoot = path.join(DATA_DIR, 'tmp', `restore-${crypto.randomBytes(6).toString('hex')}`);
    await ensureDir(tmpRoot);
    let worldRes;
    let snapRes;
    try {
      // Extract and verify world backup FIRST so a missing/corrupt world never leaves half-restored software
      if (worldMeta.engine === 'restic' && worldMeta.resticId) {
        await restic.restoreSnapshot(DATA_DIR, worldMeta.resticId, tmpRoot, { log });
      } else {
        await backups.extractTarGz(backups.backupPaths(DATA_DIR, worldMeta.id).archive, tmpRoot, {
          log,
          maxTotalBytes: settings.storage.maxServerBytes > 0 ? settings.storage.maxServerBytes : 50 * 1024 * 1024 * 1024,
        });
      }
      snapRes = await snapshots.applySnapshot(SERVER_DIR, DATA_DIR, meta.snapshotId, {
        log,
        maxTotalBytes: settings.storage.maxServerBytes > 0 ? settings.storage.maxServerBytes : 50 * 1024 * 1024 * 1024,
      });
      worldRes = await backups.applyExtractedBackup(SERVER_DIR, tmpRoot, DATA_DIR, worldMeta, log);
    } finally {
      await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
    await properties.ensureEula(SERVER_DIR);
    let started = false;
    let startError = null;
    if (wasAlive) {
      log('Starting Minecraft server after full restore…');
      try { await pm.start(); started = true; } catch (err) { startError = err.message; log(`Restore succeeded, but the server did not start: ${err.message}`, 'warn'); }
    }
    pm.activity(`Restored full backup ${meta.id}.`, 'success');
    return { restored: meta.id, type: 'full', composite: true, snapshot: snapRes, world: worldRes, started, startError };
  }
  const tmpRoot = path.join(DATA_DIR, 'tmp', `restore-${crypto.randomBytes(6).toString('hex')}`);
  await ensureDir(tmpRoot);
  try {
    if (meta.engine === 'restic' && meta.resticId) {
      log(`Restoring ${meta.type} backup ${meta.id} from restic…`);
      await restic.restoreSnapshot(DATA_DIR, meta.resticId, tmpRoot, { log });
    } else {
      log(`Extracting legacy ${meta.type} backup ${meta.id}…`);
      await backups.extractTarGz(backups.backupPaths(DATA_DIR, meta.id).archive, tmpRoot, {
        log,
        maxTotalBytes: settings.storage.maxServerBytes > 0 ? settings.storage.maxServerBytes : 50 * 1024 * 1024 * 1024,
      });
    }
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
      const savedSched = await readJson(scheduleFile(), null).catch(() => null);
      const lastRunPrev = savedSched && Number.isFinite(Number(savedSched.lastRunAt)) ? Number(savedSched.lastRunAt) : 0;
      if (shuttingDown || activeJobId) return;
      const lastRunAt = Date.now();
      const prevNext = nextAutoBackupAt;
      nextAutoBackupAt = lastRunAt + settings.storage.autoBackupIntervalHours * 3600 * 1000;
      if (settings.storage.autoBackupSkipIfIdle && lastRunPrev > 0) {
        const curOnline = pm.onlinePlayers ? pm.onlinePlayers.size : 0;
        if (curOnline === 0 && lastPlayerActivityAt <= lastRunPrev) {
          await writeJson(scheduleFile(), { lastRunAt: lastRunPrev, lastSkippedAt: lastRunAt, nextRunAt: nextAutoBackupAt }, 0o600).catch(() => {});
          pm.activity('Skipped scheduled backup (no player activity since last backup).', 'info');
          return;
        }
      }
      const kind = settings.storage.autoBackupKind === 'full' ? 'full' : 'world';
      try {
        startJob('backup', `Scheduled ${kind} backup`, async (log) => {
          return performBackup({ kind, label: 'Scheduled backup', auto: true, log });
        });
        await writeJson(scheduleFile(), { lastRunAt, nextRunAt: nextAutoBackupAt }, 0o600).catch(() => {});
      } catch (jobErr) {
        nextAutoBackupAt = prevNext;
        throw jobErr;
      }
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
      skipIfIdle: Boolean(settings.storage.autoBackupSkipIfIdle),
      nextRunAt: nextAutoBackupAt,
      lastPlayerActivityAt: lastPlayerActivityAt || null,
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
    whitelistEnabled: String(settings.properties['white-list']).toLowerCase() === 'true',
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
    if (!session) return sendJson(res, 200, { authenticated: false, panelVersion: PANEL_VERSION });
    return sendJson(res, 200, await buildSessionPayload(session.csrf, session.payload.exp));
  }

  // Optional internal fleet SSO (only active when PANEL_FLEET_KEY >= 24 chars is set).
  if (pathname === '/api/fleet/sso' && method === 'POST') {
    const ip = auth.clientIp(req);
    const blockedMs = auth.loginBlocked(ip);
    if (blockedMs > 0) {
      throw httpError(429, `Too many failed attempts. Try again in ${Math.ceil(blockedMs / 1000)} seconds.`);
    }
    if (!verifyFleetKeyHeader(req)) {
      auth.recordLoginFailure(ip);
      throw httpError(401, 'Fleet SSO is not enabled or key mismatch');
    }
    auth.resetLoginFailures(ip);
    const issued = auth.issueSession(req);
    res.setHeader('Set-Cookie', issued.cookie);
    return sendJson(res, 200, { ok: true, ...(await buildSessionPayload(issued.csrf, issued.expiresAt)) });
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
    if (!username || !password || !(await auth.checkCredentials(username, password))) {
      auth.recordLoginFailure(ip);
      await sleep(400);
      throw httpError(401, 'Invalid username or password');
    }
    auth.resetLoginFailures(ip);
    const session = auth.issueSession(req);
    res.setHeader('Set-Cookie', session.cookie);
    return sendJson(res, 200, { ok: true, ...(await buildSessionPayload(session.csrf, session.expiresAt)) });
  }

  // Everything below requires an authenticated session.
  const session = auth.requireAuth(req);
  if (mutating) {
    checkSameOrigin(req);
    auth.requireCsrf(req, session);
  }

  if (pathname === '/api/logout' && method === 'POST') {
    fleetProxy.clearSession(fleetProxy.hashSessionKey(session));
    auth.logout(req);
    res.setHeader('Set-Cookie', auth.clearCookie(req));
    return sendJson(res, 200, { ok: true });
  }

  // ----- Fleet auth & transparent server proxy -----
  const fleetMatch = pathname.match(/^\/api\/fleet\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})(\/.*)?$/);
  if (fleetMatch) {
    const pairId = fleetMatch[1];
    const sub = fleetMatch[2] || '';
    const sessionKey = fleetProxy.hashSessionKey(session);
    const target = await serverRegistry.resolveServerTarget(pairId);

    if ((sub === '/auth-status' || sub === '/session') && method === 'GET') {
      if (target.isCurrent) {
        return sendJson(res, 200, {
          connected: true,
          connectionState: 'local',
          isCurrent: true,
          running: true,
          pairId: target.pairId,
          name: target.defaultName,
          addons: addons.list(),
        });
      }
      if (!target.running) {
        return sendJson(res, 200, {
          connected: false,
          connectionState: 'offline',
          isCurrent: false,
          running: false,
          pairId: target.pairId,
          name: target.defaultName,
          addons: [],
        });
      }
      const sess = await fleetProxy.ensureSession(sessionKey, target).catch(() => null);
      return sendJson(res, 200, {
        connected: Boolean(sess),
        connectionState: sess ? 'connected' : 'auth_required',
        isCurrent: false,
        running: true,
        sso: Boolean(sess && sess.sso),
        pairId: target.pairId,
        name: target.defaultName,
        addons: sess && Array.isArray(sess.addons) ? sess.addons : [],
      });
    }

    if ((sub === '/login' || sub === '/connect') && method === 'POST') {
      if (target.isCurrent) {
        return sendJson(res, 200, { ok: true, connected: true, connectionState: 'local', isCurrent: true, addons: addons.list() });
      }
      const body = await readJsonBody(req);
      const rec = await fleetProxy.loginRemote(sessionKey, target, body.username, body.password);
      return sendJson(res, 200, {
        ok: true,
        connected: true,
        connectionState: 'connected',
        username: rec.username,
        pairId: target.pairId,
        addons: Array.isArray(rec.addons) ? rec.addons : [],
      });
    }

    if (sub === '/logout' && method === 'POST') {
      fleetProxy.clearSession(sessionKey, target.pairId);
      return sendJson(res, 200, { ok: true, connected: false });
    }

    // Safe addon asset proxy so switching from a no-playit hub to a with-playit server loads its UI cleanly.
    const addonAssetMatch = sub.match(/^\/addon-asset\/([a-z0-9][a-z0-9_-]{0,31})\/([A-Za-z0-9_.-]+\.(?:js|css))$/);
    if (addonAssetMatch && method === 'GET') {
      if (target.isCurrent) {
        const ok = await addons.serveStatic(req, res, `/addons/${addonAssetMatch[1]}/${addonAssetMatch[2]}`);
        if (ok) return;
        throw httpError(404, 'Addon asset not found');
      }
      if (!target.running || !target.baseUrl) throw httpError(503, 'Remote server is offline');
      const assetUrl = new URL(`/addons/${addonAssetMatch[1]}/${addonAssetMatch[2]}`, target.baseUrl);
      const mod = assetUrl.protocol === 'https:' ? require('https') : require('http');
      await new Promise((resolve, reject) => {
        const expectedMime = addonAssetMatch[2].endsWith('.css') ? 'text/css' : 'text/javascript';
        const r = mod.get(assetUrl, { timeout: 8000 }, (pr) => {
          const out = { 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' };
          const ct = String(pr.headers['content-type'] || '');
          out['Content-Type'] = ct.includes('css') || ct.includes('javascript') ? ct : `${expectedMime}; charset=utf-8`;
          if (pr.headers['content-length']) out['Content-Length'] = pr.headers['content-length'];
          res.writeHead(pr.statusCode || 404, out);
          pr.pipe(res);
          pr.on('end', resolve);
          pr.on('error', reject);
        });
        const onClose = () => { if (!res.writableEnded) { try { r.destroy(); } catch {} } };
        res.on('close', onClose);
        r.on('close', () => res.off('close', onClose));
        r.on('timeout', () => { r.destroy(new Error('Addon asset timed out')); });
        r.on('error', reject);
      });
      return;
    }

    // Forward /api/fleet/:pairId/api/... -> remote /api/...
    if (sub.startsWith('/api/')) {
      if (target.isCurrent) {
        // Prevent infinite recursion through /api/fleet/<local>/api/fleet/<local>/...
        if (sub.startsWith('/api/fleet/')) throw httpError(400, 'Nested fleet proxy requests are not allowed');
        const rewritten = new URL(`${sub}${url.search}`, 'http://localhost');
        return handleApi(req, res, rewritten);
      }
      await fleetProxy.proxyRequest(req, res, sessionKey, target, `${sub}${url.search}`);
      return;
    }

    throw httpError(404, 'Not found');
  }

  if (pathname === '/api/events' && method === 'GET') {
    return handleEvents(req, res);
  }

  if (pathname === '/api/status' && method === 'GET') {
    return sendJson(res, 200, await buildStatus(req));
  }

  if (pathname === '/api/logs' && method === 'GET') {
    return sendJson(res, 200, { logs: pm.getLogs() });
  }

  if (pathname === '/api/server/start' && method === 'POST') {
    requireNoJob();
    await sleepProxy.stop();
    await lock.run(async () => {
      await pm.start();
    });
    emptySinceAt = null;
    return sendJson(res, 200, { status: pm.getStatus() });
  }

  if (pathname === '/api/server/stop' && method === 'POST') {
    requireNoJob();
    await lock.run(async () => {
      await pm.stop();
    });
    emptySinceAt = null;
    await syncSleepProxy();
    if (AUTO_STOP_SIBLING && !sleepSettings.enabled) {
      pm.activity('Sibling MC server stopped — shutting down container to free RAM…', 'info');
      setTimeout(async () => {
        try {
          if (shuttingDown || activeJobId || pm.isAlive()) return;
          const self = await docker.getSelfContainer();
          if (self && self.Id) await docker.stopContainer(self.Id, 10);
        } catch { /* ignore */ }
      }, 3000).unref?.();
    }
    return sendJson(res, 200, { status: pm.getStatus(), autoStopContainer: AUTO_STOP_SIBLING });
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
    const body = await readJsonBody(req);
    const result = await lock.run(() => {
      if (pm.isAlive()) {
        throw httpError(409, 'Stop the Minecraft server before editing playerdata files offline.');
      }
      return players.editPlayer(SERVER_DIR, DATA_DIR, body.uuid, body.edits);
    });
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

  // ----- Addons, metrics & direct network info -----
  if (pathname === '/api/addons' && method === 'GET') {
    return sendJson(res, 200, { addons: addons.list() });
  }

  if (pathname === '/api/metrics' && method === 'GET') {
    const range = url.searchParams.get('range') || '1h';
    const sys = await getSystemInfo(SERVER_DIR, pm.getStatus().pid).catch(() => null);
    const memLimitBytes = (sys && sys.memory && (sys.memory.limitBytes || sys.memory.totalBytes)) || 0;
    return sendJson(res, 200, metrics.getSummary(range, memLimitBytes));
  }

  if (pathname === '/api/network/info' && method === 'GET') {
    const props = await properties.readSettings(SERVER_DIR).catch(() => ({ properties: {} }));
    const serverPort = Number(props.properties['server-port']) || 25565;
    const serverIp = String(props.properties['server-ip'] || '').trim() || '0.0.0.0';
    const hostHeader = String(req.headers.host || 'localhost').split(':')[0];
    const gameHostPort = parseInt(process.env.MINECRAFT_HOST_PORT || '', 10) || serverPort;
    let internalIp = null;
    try {
      const self = await docker.getSelfContainer();
      const nets = (self && self.NetworkSettings && self.NetworkSettings.Networks) || {};
      const internalNetName = process.env.PANEL_INTERNAL_NETWORK || 'mcpanel-playit-net';
      internalIp = (nets[internalNetName] && nets[internalNetName].IPAddress)
        || (Object.values(nets).find((n) => n && n.IPAddress) || {}).IPAddress
        || null;
    } catch { /* docker socket optional */ }
    return sendJson(res, 200, {
      serverPort,
      serverIp,
      bindAddress: `${serverIp}:${serverPort}`,
      hostPort: gameHostPort,
      panelPort: PORT,
      internalIp,
      address: `${hostHeader}:${gameHostPort}`,
      playitInstalled: addons.has('playit'),
    });
  }

  // Optional addon API routes (e.g. /api/playit/* when the playit addon is installed)
  if (await addons.handleApi(req, res, url, { sendJson, readJsonBody })) {
    return;
  }
  if (pathname.startsWith('/api/playit')) {
    throw httpError(404, 'The Playit.gg addon is not installed in this panel build. Expose port 25565 directly or install the playit addon build.');
  }

  // ----- Backups (restic deduplicated engine + legacy migration) -----
  if (pathname === '/api/backups' && method === 'GET') {
    const settings = await storage.readPanelSettings(DATA_DIR);
    const [list, snapList, resticStats] = await Promise.all([
      backups.listBackups(DATA_DIR),
      snapshots.listSnapshots(DATA_DIR),
      activeJobId ? Promise.resolve({ initialized: false, rawBytes: 0, busy: true }) : restic.getRepoStats(DATA_DIR),
    ]);
    const legacyBackups = list.filter((b) => b.engine === 'legacy' && !b.composite).length;
    const legacySnaps = snapList.filter((s) => s.engine === 'legacy').length;
    const totalBytes = resticStats.initialized
      ? resticStats.rawBytes + list.filter((b) => b.engine === 'legacy').reduce((sum, b) => sum + b.sizeBytes, 0)
      : list.reduce((sum, b) => sum + b.sizeBytes, 0);
    return sendJson(res, 200, {
      backups: list,
      totalBytes,
      restic: resticStats,
      legacyCount: legacyBackups + legacySnaps,
      quotaBytes: settings.storage.backupQuotaBytes,
      maxBackups: settings.storage.maxBackups,
      schedule: {
        enabled: settings.storage.autoBackupEnabled,
        intervalHours: settings.storage.autoBackupIntervalHours,
        kind: settings.storage.autoBackupKind,
        skipIfIdle: Boolean(settings.storage.autoBackupSkipIfIdle),
        nextRunAt: nextAutoBackupAt,
      },
    });
  }

  if (pathname === '/api/backups/migrate-restic' && method === 'POST') {
    requireNoJob();
    const job = startJob('backup-migrate', 'Migrate legacy backups to restic', async (log) => {
      const migratedSnaps = await snapshots.migrateLegacySnapshots(DATA_DIR, { log });
      const migratedBackups = await backups.migrateLegacyBackups(DATA_DIR, { log });
      const stats = await restic.getRepoStats(DATA_DIR, { force: true });
      const total = migratedSnaps.length + migratedBackups.length;
      log(`Migrated ${total} legacy archive${total === 1 ? '' : 's'} into restic.`, 'success');
      pm.activity(`Migrated ${total} legacy backup/snapshot archive${total === 1 ? '' : 's'} to restic.`, 'success');
      return { migratedSnapshots: migratedSnaps.length, migratedBackups: migratedBackups.length, restic: stats };
    });
    return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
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
      if (meta.engine === 'restic') {
        let resticTargetId = meta.fullResticId || meta.resticId;
        let suffix = '';
        if (!resticTargetId && meta.composite && meta.worldBackupId) {
          const wMeta = await backups.getBackup(DATA_DIR, meta.worldBackupId);
          resticTargetId = wMeta.resticId;
          suffix = '-world';
        }
        if (resticTargetId) {
          await restic.streamDumpZip(DATA_DIR, resticTargetId, res, `${meta.id}${suffix}.zip`);
          return;
        }
      }
      const targetId = meta.composite && meta.worldBackupId ? meta.worldBackupId : meta.id;
      const file = backups.backupPaths(DATA_DIR, targetId).archive;
      const stat = await fsp.stat(file);
      res.writeHead(200, {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${meta.id}${meta.composite ? '-world' : ''}.tar.gz"`,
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

  // ----- Snapshot / Backup File Browser (restic ls, single-file download, selective restore w/ undo) -----
  const browseMatch = pathname.match(/^\/api\/(snapshots|backups)\/((?:snap|backup)-[A-Za-z0-9_-]{6,80})\/(files|file-download|file-restore)$/);
  if (browseMatch) {
    const kind = browseMatch[1];
    const recId = browseMatch[2];
    const op = browseMatch[3];
    const meta = kind === 'snapshots'
      ? await snapshots.getSnapshot(DATA_DIR, recId)
      : await backups.getBackup(DATA_DIR, recId);
    if (meta.engine !== 'restic') throw httpError(400, 'File browser requires a restic snapshot (migrate legacy archive first)');
    let resticTargetId = meta.fullResticId || meta.resticId;
    if (!resticTargetId && meta.composite && meta.worldBackupId) {
      const wMeta = await backups.getBackup(DATA_DIR, meta.worldBackupId);
      resticTargetId = wMeta.resticId;
    }
    if (!resticTargetId) throw httpError(404, 'Restic snapshot reference missing');

    if (op === 'files' && method === 'GET') {
      const dirPath = url.searchParams.get('path') || '';
      const listing = await restic.listSnapshotFiles(DATA_DIR, resticTargetId, dirPath);
      return sendJson(res, 200, { id: meta.id, ...listing });
    }
    if (op === 'file-download' && method === 'GET') {
      const filePath = url.searchParams.get('path') || '';
      await restic.streamDumpFile(DATA_DIR, resticTargetId, filePath, res);
      return;
    }
    if (op === 'file-restore' && method === 'POST') {
      requireNoJob();
      const body = await readJsonBody(req);
      const rel = restic.normalizeSnapshotRelPath(String(body.path || ''));
      if (!rel) throw httpError(400, 'File path is required');
      const cls = filesLib.classifyFile(path.basename(rel));
      if (!cls || !cls.editable) {
        throw httpError(403, 'Only whitelisted editable config/text files can be restored individually. Use full backup/snapshot restore for jars or binaries.');
      }
      return lock.run(async () => {
        if (pm.isAlive()) {
          throw httpError(409, 'Stop the Minecraft server before restoring files.');
        }
        // Canonical realpath containment inside SERVER_DIR (including ancestor symlink check)
        const { full } = await filesLib.resolveSafePath(SERVER_DIR, rel);
        // Save undo backup copy of existing file before replacing
        let hadExisting = false;
        try {
          const st = await fsp.lstat(full);
          if (st.isSymbolicLink() || st.isDirectory()) {
            throw httpError(400, 'Cannot overwrite a directory or symbolic link');
          }
          if (st.isFile()) {
            hadExisting = true;
            const bakDir = path.join(DATA_DIR, 'file-backups');
            await ensureDir(bakDir);
            const hash = crypto.createHash('sha1').update(rel).digest('hex').slice(0, 12);
            await fsp.copyFile(full, path.join(bakDir, `${hash}-${path.basename(full)}.bak`)).catch(() => {});
          }
        } catch (err) {
          if (err && err.code !== 'ENOENT') throw err;
        }
        const tmpDest = path.join(DATA_DIR, 'tmp', `sfr-${crypto.randomBytes(5).toString('hex')}`);
        try {
          const info = await restic.extractSingleFile(DATA_DIR, resticTargetId, rel, tmpDest, { maxBytes: 64 * 1024 * 1024 });
          await fsp.mkdir(path.dirname(full), { recursive: true, mode: 0o755 });
          try {
            await fsp.rename(tmpDest, full);
          } catch (rErr) {
            if (rErr && rErr.code === 'EXDEV') {
              await fsp.copyFile(tmpDest, full);
            } else {
              throw rErr;
            }
          }
          pm.activity(`Restored file "${rel}" from ${meta.id}.`, 'success');
          return sendJson(res, 200, { ok: true, path: rel, size: info.size, undoAvailable: hadExisting });
        } finally {
          await fsp.rm(tmpDest, { force: true }).catch(() => {});
        }
      });
    }
  }

  // ----- Server software snapshots (separate from world backups) -----
  if (pathname === '/api/snapshots' && method === 'GET') {
    const list = await snapshots.listSnapshots(DATA_DIR);
    const totalBytes = list.reduce((sum, s) => sum + s.sizeBytes, 0);
    return sendJson(res, 200, { snapshots: list, totalBytes });
  }

  if (pathname === '/api/snapshots' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 120) : '';
    const job = startJob('snapshot', 'Create server software snapshot', async (log) => {
      const meta = await performSnapshot({ label, auto: false, log });
      pm.activity(`Created server snapshot ${meta.id}.`, 'success');
      return meta;
    });
    return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
  }

  const snapMatch = pathname.match(/^\/api\/snapshots\/(snap-[A-Za-z0-9_-]{6,80})(?:\/(restore|download))?$/);
  if (snapMatch) {
    const snapId = snapMatch[1];
    const action = snapMatch[2] || '';
    if (!action && method === 'DELETE') {
      requireNoJob();
      const result = await lock.run(() => snapshots.deleteSnapshot(DATA_DIR, snapId));
      return sendJson(res, 200, { ok: true, ...result });
    }
    if (action === 'restore' && method === 'POST') {
      requireNoJob();
      await snapshots.getSnapshot(DATA_DIR, snapId);
      const job = startJob('snapshot-restore', `Restore snapshot ${snapId}`, async (log) => {
        return restoreSnapshotJob(snapId, log);
      });
      return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
    }
    if (action === 'download' && method === 'GET') {
      const meta = await snapshots.getSnapshot(DATA_DIR, snapId);
      if (meta.engine === 'restic' && meta.resticId) {
        await restic.streamDumpZip(DATA_DIR, meta.resticId, res, `${meta.id}.zip`);
        return;
      }
      const file = snapshots.snapshotPaths(DATA_DIR, snapId).archive;
      const stat = await fsp.stat(file);
      res.writeHead(200, {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${meta.id}.tar.gz"`,
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
      });
      const stream = fs.createReadStream(file);
      stream.on('error', () => { try { res.destroy(); } catch { /* ignore */ } });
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
    const hasContentLength = req.headers['content-length'] !== undefined;
    const declared = Number(req.headers['content-length'] || 0);
    if (hasContentLength && Number.isFinite(declared) && declared > maxUpload) {
      throw httpError(413, `Archive exceeds the configured upload limit (${Math.round(maxUpload / (1024 * 1024))} MB)`);
    }
    if (hasContentLength && declared === 0) throw httpError(400, 'Archive upload is empty');
    const remainingMax = 50 * 1024 * 1024 * 1024;
    if (lim.maxServerBytes > 0) {
      const usage = await storage.getStorageUsage(SERVER_DIR, DATA_DIR);
      if (usage.totalBytes >= lim.maxServerBytes) {
        pm.activity('Warning: importing while over the configured server disk limit.', 'warn');
      }
    }
    const replace = url.searchParams.get('replace') === '1';
    const uploadPath = path.join(DATA_DIR, 'tmp', `import-${crypto.randomBytes(8).toString('hex')}.upload`);
    await ensureDir(path.dirname(uploadPath));
    if (uploadInFlight) throw httpError(409, 'Another archive upload is already in progress');
    uploadInFlight = true;
    let uploaded = 0;
    try {
      uploaded = await receiveUpload(req, uploadPath, maxUpload);
    } catch (err) {
      await fsp.rm(uploadPath, { force: true }).catch(() => {});
      throw err;
    } finally {
      uploadInFlight = false;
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

  // ----- Multi-server orchestrator / fleet controls -----
  if (pathname === '/api/servers' && method === 'GET') {
    const sessionKey = fleetProxy.hashSessionKey(session);
    const props = await properties.readSettings(SERVER_DIR).catch(() => ({ properties: {} }));
    const meta = await getInstallInfoSafe();
    const list = await serverRegistry.listServers(DATA_DIR, {
      localStatus: pm.getStatus(),
      localPort: Number(props.properties['server-port']) || 25565,
      localMaxPlayers: Number(props.properties['max-players']) || 20,
      localVersion: meta && meta.mcVersion ? `${meta.loader && meta.loader !== 'unknown' ? `${meta.loader} ` : ''}${meta.mcVersion}` : null,
      localAddons: addons.list().filter((a) => a.enabled).map((a) => a.id),
      resolveConnection: async (srv) => {
        const target = { pairId: srv.pairId, defaultName: srv.defaultName, running: srv.running, baseUrl: srv._baseUrl };
        const peek = fleetProxy.peekSession(sessionKey, target);
        if (peek.connected) {
          return { ...peek, addons: peek.addons.filter((a) => a.enabled).map((a) => a.id) };
        }
        // Only try SSO automatically when a fleet key is configured.
        if (getFleetKey() && target.running && target.baseUrl) {
          const sso = await fleetProxy.trySso(sessionKey, target).catch(() => null);
          if (sso) {
            return {
              connected: true,
              connectionState: 'connected',
              sso: true,
              addons: (sso.addons || []).filter((a) => a.enabled).map((a) => a.id),
            };
          }
        }
        return peek;
      },
    });
    return sendJson(res, 200, { ...list, fleetKeyEnabled: Boolean(getFleetKey()) });
  }

  if (pathname === '/api/servers/names' && method === 'PUT') {
    const body = await readJsonBody(req);
    const result = await serverRegistry.renameServer(DATA_DIR, body.pairId, body.name);
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/servers/stop-others' && method === 'POST') {
    const result = await serverRegistry.stopOtherServers();
    if (result.stopped.length) pm.activity(`Stopped ${result.stopped.length} sibling server container(s).`, 'info');
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/servers/create' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await serverRegistry.createServerContainer(body || {});
    pm.activity(`Provisioned new server container "${result.displayName}" (${result.pairId}).`, 'success');
    return sendJson(res, 201, result);
  }

  if (pathname === '/api/servers/cleanup' && method === 'POST') {
    const result = await serverRegistry.cleanupOrphans();
    if (result.removed.length) pm.activity(`Cleaned up ${result.removed.length} orphan helper container(s).`, 'info');
    return sendJson(res, 200, result);
  }

  const serverDeleteMatch = pathname.match(/^\/api\/servers\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})$/);
  if (serverDeleteMatch && method === 'DELETE') {
    const result = await serverRegistry.removeServerContainer(DATA_DIR, serverDeleteMatch[1]);
    fleetProxy.clearSession(fleetProxy.hashSessionKey(session), serverDeleteMatch[1]);
    pm.activity(`Removed stopped container "${result.removed}" (world data kept intact).`, 'info');
    return sendJson(res, 200, result);
  }

  const serverActionMatch = pathname.match(/^\/api\/servers\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})\/(start|stop|restart)$/);
  if (serverActionMatch && method === 'POST') {
    const result = await serverRegistry.serverAction(DATA_DIR, serverActionMatch[1], serverActionMatch[2]);
    if (serverActionMatch[2] === 'stop') {
      fleetProxy.clearSession(fleetProxy.hashSessionKey(session), serverActionMatch[1]);
    }
    return sendJson(res, 200, result);
  }

  const serverPortsMatch = pathname.match(/^\/api\/servers\/([A-Za-z0-9][A-Za-z0-9_.-]{0,63})\/ports$/);
  if (serverPortsMatch && method === 'POST') {
    const body = await readJsonBody(req);
    const publish = body.publish === true;
    const hostPort = body.hostPort ? Number(body.hostPort) : undefined;
    const result = await serverRegistry.setServerPortPublishing(serverPortsMatch[1], publish, hostPort);
    pm.activity(`${result.published ? `Published MC port :${result.hostPort}` : 'Unpublished MC host port'} for ${result.pairId}.`, 'info');
    return sendJson(res, 200, result);
  }

  // ----- Dynamic Minecraft Assets (advancements tree, item textures, lang/enchant meta, player heads) -----
  if (pathname === '/api/assets/meta' && method === 'GET') {
    const refresh = url.searchParams.get('refresh') === '1';
    const meta = await mcAssets.getAssetMetadata(SERVER_DIR, { forceRefresh: refresh });
    return sendJson(res, 200, meta);
  }

  if (pathname === '/api/assets/advancements' && method === 'GET') {
    const refresh = url.searchParams.get('refresh') === '1';
    const tree = await mcAssets.getAdvancementsTree(SERVER_DIR, { forceRefresh: refresh, ensureAssets: true });
    return sendJson(res, 200, tree);
  }

  if (pathname === '/api/assets/server-icon' && method === 'GET') {
    // Serve server-icon.png directly from disk (no duplicate memory cache!) with lightweight ETag.
    const iconFile = path.join(SERVER_DIR, 'server-icon.png');
    const st = await fsp.stat(iconFile).catch(() => null);
    if (st && st.isFile() && st.size > 0) {
      const etag = `"si-${st.size}-${Math.floor(st.mtimeMs)}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
        return res.end();
      }
      const buf = await fsp.readFile(iconFile);
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-cache',
        'ETag': etag,
        'Content-Length': buf.length,
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
      return res.end(buf);
    }
    const buf = await mcAssets.getServerIcon(SERVER_DIR);
    if (!buf) return sendJson(res, 404, { error: 'Server icon unavailable' });
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'no-cache',
      'Content-Length': buf.length,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return res.end(buf);
  }

  if (pathname === '/api/assets/server-icon' && method === 'POST') {
    const body = await readJsonBody(req);
    const dataUrl = String(body.dataUrl || '');
    const m = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    if (!m) throw httpError(400, 'Expected a base64 PNG image (data:image/png;base64,...)');
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length < 33 || buf.length > 256 * 1024) throw httpError(400, 'PNG size must be under 256 KB');
    if (buf.readUInt32BE(0) !== 0x89504e47) throw httpError(400, 'Invalid PNG signature');
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width !== 64 || height !== 64) throw httpError(400, `Server icon must be exactly 64×64 PNG (got ${width}×${height})`);
    const target = path.join(SERVER_DIR, 'server-icon.png');
    await atomicWrite(target, buf, 0o644);
    pm.activity('Updated server-icon.png (64×64). Restart Minecraft to broadcast it in-game.', 'success');
    return sendJson(res, 200, { ok: true, size: buf.length });
  }

  if (pathname === '/api/assets/server-icon' && method === 'DELETE') {
    await fsp.rm(path.join(SERVER_DIR, 'server-icon.png'), { force: true }).catch(() => {});
    pm.activity('Removed custom server-icon.png (reverted to default).', 'info');
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/assets/hud' && method === 'GET') {
    const sprite = url.searchParams.get('sprite') || '';
    const buf = await mcAssets.getHudSprite(SERVER_DIR, sprite);
    if (!buf) return sendJson(res, 404, { error: 'HUD sprite not available' });
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=3600',
      'Content-Length': buf.length,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return res.end(buf);
  }

  if (pathname === '/api/assets/texture' && method === 'GET') {
    const itemId = url.searchParams.get('id') || '';
    const buf = await mcAssets.getItemTexture(SERVER_DIR, itemId);
    if (!buf) return sendJson(res, 404, { error: 'Texture not cached' });
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=86400',
      'Content-Length': buf.length,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return res.end(buf);
  }

  if (pathname === '/api/assets/player-head' && method === 'GET') {
    const uuid = url.searchParams.get('uuid') || '';
    const name = url.searchParams.get('name') || '';
    const buf = await mcAssets.getPlayerHead(SERVER_DIR, uuid, name);
    if (!buf) return sendJson(res, 404, { error: 'Avatar unavailable' });
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=3600',
      'Content-Length': buf.length,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return res.end(buf);
  }

  // ----- Strictly whitelisted Server Files / Config Editor (no arbitrary uploads!) -----
  if (pathname === '/api/files' && method === 'GET') {
    const rel = url.searchParams.get('path') || '';
    return sendJson(res, 200, await filesLib.listDir(SERVER_DIR, rel));
  }

  if (pathname === '/api/files/read' && method === 'GET') {
    const rel = url.searchParams.get('path') || '';
    return sendJson(res, 200, await filesLib.readFile(SERVER_DIR, rel));
  }

  if (pathname === '/api/files/write' && method === 'PUT') {
    requireNoJob();
    const body = await readJsonBody(req);
    const result = await lock.run(() => filesLib.writeFile(SERVER_DIR, String(body.path || ''), body.content));
    pm.activity(`Saved config file: ${result.path}`, 'success');
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/files/undo' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    const result = await lock.run(() => filesLib.undoLastFileEdit(SERVER_DIR, String(body.path || '')));
    pm.activity(`Undid last change to: ${result.path}`, 'info');
    return sendJson(res, 200, result);
  }

  // ----- Wake-on-Connect Sleep Proxy & Activity-Aware Idle Auto-Stop -----
  if (pathname === '/api/sleep' && method === 'GET') {
    return sendJson(res, 200, { ...sleepSettings, ...sleepProxy.getStatus() });
  }

  if (pathname === '/api/sleep' && method === 'PUT') {
    const body = await readJsonBody(req);
    if (typeof body.enabled === 'boolean') sleepSettings.enabled = body.enabled;
    if (body.idleStopMinutes !== undefined) {
      const m = Math.floor(Number(body.idleStopMinutes));
      if (!Number.isFinite(m) || m < 0 || m > 1440) throw httpError(400, 'idleStopMinutes must be 0-1440');
      sleepSettings.idleStopMinutes = m;
    }
    if (typeof body.motd === 'string') {
      const cleaned = body.motd.replace(/\r\n/g, '\n').replace(/\r/g, '\n').slice(0, 240);
      sleepSettings.motd = cleaned.trim() ? cleaned : DEFAULT_SLEEP_MOTD;
    }
    if (typeof body.whitelistOnly === 'boolean') sleepSettings.whitelistOnly = body.whitelistOnly;
    await writeJson(SLEEP_FILE, sleepSettings, 0o600);
    await syncSleepProxy();
    return sendJson(res, 200, { ok: true, ...sleepSettings, ...sleepProxy.getStatus() });
  }

  // ----- Scheduled Tasks & Restarts -----
  if (pathname === '/api/schedules' && method === 'GET') {
    return sendJson(res, 200, { tasks: scheduler.list() });
  }
  if (pathname === '/api/schedules' && method === 'POST') {
    const body = await readJsonBody(req);
    const task = await scheduler.create(body);
    return sendJson(res, 201, { ok: true, task, tasks: scheduler.list() });
  }
  const schedRunMatch = pathname.match(/^\/api\/schedules\/([a-f0-9]{12})\/run$/);
  if (schedRunMatch && method === 'POST') {
    const result = await scheduler.runNow(schedRunMatch[1]);
    return sendJson(res, 200, { ...result, tasks: scheduler.list() });
  }
  const schedIdMatch = pathname.match(/^\/api\/schedules\/([a-f0-9]{12})$/);
  if (schedIdMatch && method === 'PUT') {
    const body = await readJsonBody(req);
    const task = await scheduler.update(schedIdMatch[1], body);
    return sendJson(res, 200, { ok: true, task, tasks: scheduler.list() });
  }
  if (schedIdMatch && method === 'DELETE') {
    const result = await scheduler.remove(schedIdMatch[1]);
    return sendJson(res, 200, { ...result, tasks: scheduler.list() });
  }

  // ----- Backup Restore Preview (safe summary of what will be replaced) -----
  const backupPreviewMatch = pathname.match(/^\/api\/backups\/([A-Za-z0-9_.-]{1,120})\/preview$/);
  if (backupPreviewMatch && method === 'GET') {
    const found = await backups.getBackup(DATA_DIR, backupPreviewMatch[1]);
    const summary = {
      id: found.id,
      type: found.type || 'world',
      composite: Boolean(found.composite),
      snapshotId: found.snapshotId || null,
      linkedSnapshotId: found.snapshotId || null,
      sizeBytes: found.sizeBytes || 0,
      createdAt: found.createdAt || null,
      replaces: found.type === 'full'
        ? ['world/ (overworld, nether, end, playerdata, stats, advancements)', 'Server software, mods & configs (from linked snapshot)']
        : ['world/ (overworld, nether, end, playerdata, stats, advancements)'],
      keeps: ['server.properties & panel settings', 'Unrelated backups & snapshots', 'Playit accounts & tunnels'],
    };
    return sendJson(res, 200, summary);
  }

  // ----- Server Memory / CPU Resource Limits -----
  if (pathname === '/api/resources' && method === 'GET') {
    const sys = await getSystemInfo(SERVER_DIR, pm.getStatus().pid);
    const totalHostBytes = require('os').totalmem();
    const freeHostBytes = require('os').freemem();
    let containerMemoryLimit = 0;
    let containerNanoCpus = 0;
    let canUpdateContainer = false;
    try {
      const self = await docker.getSelfContainer();
      if (self && self.Id) {
        canUpdateContainer = true;
        containerMemoryLimit = Number(self.HostConfig && self.HostConfig.Memory) || 0;
        containerNanoCpus = Number(self.HostConfig && self.HostConfig.NanoCpus) || 0;
      }
    } catch { /* docker optional */ }
    const memCfg = await readJson(path.join(DATA_DIR, 'memory.json'), {}).catch(() => ({}));
    return sendJson(res, 200, {
      hostTotalBytes: totalHostBytes,
      hostFreeBytes: freeHostBytes,
      usedBytes: sys.memory ? sys.memory.usedBytes || 0 : 0,
      containerLimitBytes: containerMemoryLimit,
      containerCpuLimit: containerNanoCpus ? Math.round((containerNanoCpus / 1e9) * 100) / 100 : 0,
      configuredJvmMb: Number(memCfg.jvmMaxMb) || null,
      canUpdateContainer,
      cpuCount: sys.cpuCount || 1,
    });
  }

  if (pathname === '/api/resources' && method === 'POST') {
    const body = await readJsonBody(req);
    const totalHostMb = Math.floor(require('os').totalmem() / (1024 * 1024));
    const maxCpus = require('os').cpus().length || 1;
    const limitMb = body.limitMb === null || body.limitMb === 0 ? 0 : Math.floor(Number(body.limitMb));
    if (limitMb !== 0 && (!Number.isFinite(limitMb) || limitMb < 512 || limitMb > totalHostMb)) {
      throw httpError(400, `Memory limit must be 0 (unlimited) or between 512 MB and ${totalHostMb} MB`);
    }
    const cpuCores = body.cpuCores === undefined || body.cpuCores === null || body.cpuCores === '' ? null : Number(body.cpuCores);
    if (cpuCores !== null && (!Number.isFinite(cpuCores) || (cpuCores !== 0 && (cpuCores < 0.25 || cpuCores > maxCpus)))) {
      throw httpError(400, `CPU limit must be 0 (unlimited) or between 0.25 and ${maxCpus} cores`);
    }
    const jvmMb = body.jvmMaxMb === null || body.jvmMaxMb === undefined || body.jvmMaxMb === '' ? null : Math.floor(Number(body.jvmMaxMb));
    if (jvmMb !== null && (!Number.isFinite(jvmMb) || jvmMb < 512 || (limitMb > 0 && jvmMb > limitMb))) {
      throw httpError(400, `JVM max memory must be between 512 MB and ${limitMb || totalHostMb} MB`);
    }

    let dockerUpdated = false;
    const self = await docker.getSelfContainer().catch(() => null);
    if (self && self.Id) {
      const patch = {};
      if (limitMb !== null) patch.memoryBytes = limitMb === 0 ? 0 : limitMb * 1024 * 1024;
      if (cpuCores !== null) patch.nanoCpus = cpuCores === 0 ? 0 : Math.floor(cpuCores * 1e9);
      if (Object.keys(patch).length) {
        await docker.updateContainer(self.Id, patch);
        dockerUpdated = true;
      }
    }
    const prevMemCfg = await readJson(path.join(DATA_DIR, 'memory.json'), {}).catch(() => ({}));
    const prevJvmMb = prevMemCfg.jvmMaxMb;
    await writeJson(path.join(DATA_DIR, 'memory.json'), { limitMb, cpuCores, jvmMaxMb: jvmMb, updatedAt: new Date().toISOString() }, 0o600);
    if (jvmMb !== null) {
      const jvmFile = path.join(SERVER_DIR, 'user_jvm_args.txt');
      await atomicWrite(jvmFile, `# Managed by Obsidian Panel\n-Xms${Math.max(512, Math.floor(jvmMb / 2))}M\n-Xmx${jvmMb}M\n`, 0o644).catch(() => {});
    }
    const jvmChanged = jvmMb !== null && Number(prevJvmMb) !== jvmMb;
    const restartRequired = Boolean(jvmChanged && pm.isAlive());
    pm.activity(`Updated limits: RAM ${limitMb ? `${(limitMb / 1024).toFixed(1)} GB` : 'Unlimited'}${cpuCores ? `, CPU ${cpuCores} cores` : ''}${jvmMb ? `, JVM -Xmx${jvmMb}M` : ''}.${restartRequired ? ' Restart MC to apply new -Xmx.' : ''}`, restartRequired ? 'warn' : 'success');
    return sendJson(res, 200, { ok: true, limitMb, cpuCores, jvmMaxMb: jvmMb, dockerUpdated, restartRequired });
  }

  // ----- Console autocomplete metadata -----
  if (pathname === '/api/console/autocomplete' && method === 'GET') {
    const pData = await players.listPlayers(SERVER_DIR, { onlinePlayers: [...pm.onlinePlayers] }).catch(() => ({ players: [] }));
    const playerNames = [...new Set((pData.players || []).map((p) => p.name).filter(Boolean))].sort();
    return sendJson(res, 200, {
      players: playerNames,
      online: [...pm.onlinePlayers],
      dimensions: ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'],
      commands: [
        'help', 'list', 'say', 'tell', 'msg', 'tp', 'teleport', 'gamemode', 'give', 'clear',
        'effect', 'enchant', 'xp', 'experience', 'kill', 'kick', 'ban', 'pardon', 'banlist',
        'op', 'deop', 'whitelist', 'time', 'weather', 'gamerule', 'difficulty', 'seed',
        'setworldspawn', 'spawnpoint', 'save-all', 'save-on', 'save-off', 'stop', 'tps',
        'locate', 'execute', 'summon', 'fill', 'setblock', 'title', 'advancement', 'data',
      ],
      gamerules: [
        'keepInventory', 'doDaylightCycle', 'doWeatherCycle', 'doMobSpawning', 'mobGriefing',
        'pvp', 'naturalRegeneration', 'doFireTick', 'doInsomnia', 'playersSleepingPercentage',
        'showDeathMessages', 'announceAdvancements', 'fallDamage', 'fireDamage', 'drowningDamage',
      ],
    });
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
    storage.invalidateStorageCache(SERVER_DIR);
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
      type: url.searchParams.get('type') || 'mod',
      loader: url.searchParams.get('loader') || '',
      mc: url.searchParams.get('mc') || '',
      categories: url.searchParams.get('categories') || '',
      serverSide: url.searchParams.get('serverSide') || 'compatible',
      environment: url.searchParams.get('environment') || '',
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
      url.searchParams.get('mc') || '',
      url.searchParams.get('type') || 'mod'
    );
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/modrinth/modpack/install' && method === 'POST') {
    requireNoJob();
    const body = await readJsonBody(req);
    const projectId = String(body.projectId || '');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(projectId)) throw httpError(400, 'Invalid Modrinth project id');
    const mode = body.mode === 'merge' ? 'merge' : 'clean';
    const saveSnapshot = body.saveSnapshot !== false;
    const job = startJob('modpack-install', 'Install Modrinth modpack', async (log) => {
      // 1. Stage & download everything first while server stays running.
      log('Staging modpack files before stopping the server…');
      const staged = await modrinth.stageModpack(SERVER_DIR, {
        projectId,
        versionId: body.versionId ? String(body.versionId) : undefined,
        loader: body.loader ? String(body.loader) : undefined,
        mc: body.mc ? String(body.mc) : undefined,
      }, log);

      // 2. Always stop server before swapping files.
      if (pm.isAlive()) {
        log('Stopping Minecraft server before atomic swap…');
        await pm.stop();
      }

      // 3. Optional pre-install software snapshot.
      let safetySnapshot = null;
      if (saveSnapshot) {
        try {
          log('Saving pre-modpack software snapshot…');
          safetySnapshot = await performSnapshot({ label: `Before modpack ${staged.name}`, auto: true, log });
        } catch (err) {
          log(`Snapshot skipped: ${err.message}`, 'warn');
        }
      }

      // 4. Atomic swap (clean or merge).
      await modrinth.applyStagedModpack(SERVER_DIR, staged, { mode, log });

      // 5. Install matching loader/version if detected.
      if (staged.loader && staged.mcVersion) {
        log(`Ensuring ${staged.loader} ${staged.mcVersion} is installed…`);
        await versions.installVersion(SERVER_DIR, {
          loader: staged.loader,
          mcVersion: staged.mcVersion,
          loaderVersion: staged.loaderVersion || undefined,
          acceptEula: true,
        }, log);
      }

      // 6. Start server back up.
      log('Starting server with new modpack…');
      let startError = null;
      try {
        await pm.start();
      } catch (err) {
        startError = err.message;
        log(`Modpack installed, start failed: ${err.message}`, 'warn');
      }
      pm.activity(`Installed modpack "${staged.name}" (${mode}).`, 'success');
      return {
        name: staged.name,
        mode,
        files: staged.downloaded.length,
        skippedClientOnly: staged.skippedClientOnly,
        safetySnapshot: safetySnapshot ? safetySnapshot.id : null,
        startError,
      };
    });
    return sendJson(res, 202, { jobId: job.id, job: publicJob(job) });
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
        pm.activity('Warning: installing mod while over the configured server disk limit.', 'warn');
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
          replaceFilename: body.replaceFilename ? String(body.replaceFilename) : undefined,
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
      acceptEula: body.acceptEula !== false,
      stopServer: true, // Always stop before swapping server software
      startAfter: body.startAfter !== false,
      saveSnapshot: body.saveSnapshot !== false,
      clearMods: body.clearMods === true,
    };
    const job = startJob('server-install', `Install ${loader} ${mcVersion}`, async (log) => {
      // Mandatory staged flow: stop cleanly -> optional snapshot -> atomic install -> restart
      if (pm.isAlive()) {
        log('Stopping Minecraft server before atomic install…');
        await pm.stop();
      }
      let safetySnapshot = null;
      if (options.saveSnapshot) {
        try {
          const prev = await getInstallInfoSafe();
          const prevTag = prev && prev.loader ? `${prev.loader}${prev.mcVersion ? ` ${prev.mcVersion}` : ''}` : 'previous';
          log(`Saving snapshot of current server software (${prevTag})…`);
          safetySnapshot = await performSnapshot({ label: `Before switching to ${loader} ${mcVersion} (${prevTag})`, auto: true, log });
        } catch (err) {
          log(`Could not save pre-switch snapshot: ${err.message}`, 'warn');
        }
      }
      if (options.clearMods) {
        await snapshots.clearModsDir(SERVER_DIR, log);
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
      return { meta, safetySnapshot: safetySnapshot ? safetySnapshot.id : null, started: options.startAfter && !startError, startError };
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
  if (sseClients.size >= 32) {
    throw httpError(429, 'Too many active live log streams');
  }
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
      if (await addons.serveStatic(req, res, pathname)) return;
      if (await serveStatic(req, res, pathname)) return;
    }
    sendText(res, 404, 'Not found');
  } catch (err) {
    if (res.headersSent || res.writableEnded) {
      try { res.destroy(); } catch {}
      return;
    }
    if (err instanceof HttpError) {
      const payload = { error: err.message };
      if (err.fleetAuthRequired) payload.fleetAuthRequired = true;
      return sendJson(res, err.status, payload);
    }
    if (err && err.name === 'PlayitApiError') {
      const status = Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 502;
      return sendJson(res, status, { error: err.message, code: err.code || 'PlayitError' });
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
  addons = await loadAddons(ADDONS_DIR, {
    serverDir: SERVER_DIR,
    dataDir: DATA_DIR,
    onActivity: (message, level) => pm.activity(message, level || 'info'),
    isShuttingDown: () => shuttingDown,
  });
  await metrics.init().catch(() => {});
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

  // Let optional addons start background tasks after boot.
  await loadSleepSettings().catch(() => {});
  await scheduler.init().catch(() => {});
  // Safe startup sweep: clean abandoned staging/tmp dirs older than 1h and cap caches.
  // Asset extraction is strictly lazy on demand (zero idle CPU/RAM!).
  storage.cleanTemp(DATA_DIR, 1).catch(() => {});
  addons.onStart();
  if (!pm.isAlive() && sleepSettings.enabled) {
    setTimeout(() => { syncSleepProxy().catch(() => {}); }, 2000).unref?.();
  }
  // Activity-aware idle auto-stop watcher (checks every 60s only when configured > 0)
  const idleTimer = setInterval(async () => {
    if (shuttingDown || sleepSettings.idleStopMinutes <= 0 || !pm.isAlive() || activeJobId) {
      emptySinceAt = null;
      return;
    }
    const online = pm.onlinePlayers ? pm.onlinePlayers.size : 0;
    if (online > 0) {
      emptySinceAt = null;
      return;
    }
    if (!emptySinceAt) emptySinceAt = Date.now();
    if (Date.now() - emptySinceAt >= sleepSettings.idleStopMinutes * 60 * 1000) {
      emptySinceAt = null;
      try {
        const stopped = await lock.run(async () => {
          if (shuttingDown || sleepSettings.idleStopMinutes <= 0 || activeJobId || !pm.isAlive()) return false;
          if ((pm.onlinePlayers ? pm.onlinePlayers.size : 0) > 0) return false;
          pm.activity(`No players online for ${sleepSettings.idleStopMinutes}m — putting server to sleep.`, 'info');
          await pm.stop();
          return true;
        });
        if (stopped) await syncSleepProxy();
      } catch { /* ignore */ }
    }
  }, 60 * 1000);
  if (idleTimer.unref) idleTimer.unref();

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
  await sleepProxy.stop().catch(() => {});
    console.log(`[panel] Received ${signal}, shutting down…`);
    metrics.stop();
    scheduler.stop();
    await metrics.flush().catch(() => {});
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
    await addons.onShutdown();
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
    shutdown('uncaughtException').finally(() => process.exit(1));
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[panel] Fatal startup error:', err);
    process.exit(1);
  });
}

module.exports = { main };
