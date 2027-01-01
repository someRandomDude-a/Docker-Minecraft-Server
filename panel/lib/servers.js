'use strict';

/**
 * Multi-server discovery and lightweight container controls.
 *
 * Every Obsidian Panel container carries the mcpanel.pair label. All panels
 * share the Docker API (through the configured off-the-shelf socket proxy), so
 * any panel can discover sibling server containers, show their health, rename
 * them in the local dashboard, and start/stop/restart them without mounting the
 * Docker socket into the panel.
 */

const path = require('path');
const docker = require('./docker');
const { pingServer } = require('./mc-ping');
const { httpError, readJson, writeJson, AsyncLock } = require('./util');
const fleetNetLock = new AsyncLock();

const renameLock = new AsyncLock();
const PAIR_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

function validatePairId(raw) {
  const value = String(raw || '').trim();
  if (!PAIR_ID_RE.test(value)) throw httpError(400, 'Invalid server id');
  return value;
}

function validateServerName(raw) {
  const value = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!value || value.length > 60) throw httpError(400, 'Server name must be 1-60 characters');
  return value;
}

async function readNames(dataDir) {
  const raw = await readJson(path.join(dataDir, 'servers.json'), null).catch(() => null);
  const map = {};
  if (raw && typeof raw === 'object' && raw.names && typeof raw.names === 'object' && !Array.isArray(raw.names)) {
    for (const [key, value] of Object.entries(raw.names)) {
      if (!PAIR_ID_RE.test(key) || typeof value !== 'string') continue;
      const name = value.trim().slice(0, 60);
      if (name) map[key] = name;
    }
  }
  return map;
}

async function writeNames(dataDir, names) {
  await writeJson(path.join(dataDir, 'servers.json'), { version: 1, names }, 0o600);
}

function publicPort(ports, privatePort, type) {
  for (const p of Array.isArray(ports) ? ports : []) {
    if (!p || Number(p.PrivatePort) !== privatePort) continue;
    if (String(p.Type || '').toLowerCase() !== type) continue;
    const pub = Number(p.PublicPort);
    if (Number.isInteger(pub) && pub > 0) return pub;
  }
  return null;
}

function isPrivateOrDockerHost(urlStr) {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    // Reject loopback/localhost and link-local cloud metadata ranges for SSO label URLs
    if (host === 'localhost' || host === '::1' || host.startsWith('169.254.') || host.includes('169.254.')) return false;
    if (host === 'host.docker.internal') return true;
    const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m) return false;
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  } catch {
    return false;
  }
}

function panelUrlFromLabel(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    // Block entire link-local cloud metadata range & IPv6-mapped metadata/loopback
    if (host.startsWith('169.254.') || host.includes('169.254.') || host.includes('a9fe:') || host === 'metadata.google.internal') return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function isManagedHelper(container) {
  const labels = container && container.Labels;
  if (!labels || typeof labels !== 'object') return false;
  return labels['mcpanel.role'] === 'playit' || labels['mcpanel.role'] === 'playit-shared' || labels['mcpanel.managed'] === 'true';
}

function findOrphans(containers, runningPairIds, allPairIds) {
  const orphans = [];
  for (const c of containers) {
    if (!isManagedHelper(c)) continue;
    const labels = c.Labels || {};
    // Shared per-account playit containers stay healthy as long as ANY server container exists
    if (labels['mcpanel.role'] === 'playit-shared') continue;
    const pairId = String(labels['mcpanel.pair'] || '');
    const containerName = String((Array.isArray(c.Names) && c.Names[0]) || '').replace(/^\//, '');
    const running = c.State === 'running';
    const parentMissing = !pairId || !allPairIds.has(pairId);
    const parentStopped = Boolean(pairId && allPairIds.has(pairId) && !runningPairIds.has(pairId));
    // Orphan = parent server removed, or parent server stopped while helper is still running/leftover.
    if (parentMissing || (parentStopped && running)) {
      orphans.push({
        id: c.Id,
        shortId: String(c.Id || '').slice(0, 12),
        name: containerName || String(c.Id || '').slice(0, 12),
        pairId: pairId || null,
        role: labels['mcpanel.role'] || 'helper',
        state: c.State || 'unknown',
        running,
        reason: parentMissing ? 'Parent server removed' : 'Parent server stopped',
      });
    }
  }
  return orphans;
}
function isServerContainer(container) {
  const labels = container && container.Labels;
  if (!labels || typeof labels !== 'object') return false;
  if (!PAIR_ID_RE.test(String(labels['mcpanel.pair'] || ''))) return false;
  // Exclude the managed playit agent containers (they share the pair label).
  if (labels['mcpanel.role'] === 'playit' || labels['mcpanel.role'] === 'playit-shared' || labels['mcpanel.managed'] === 'true') return false;
  return true;
}

function parseDockerUptimeMs(statusText) {
  const s = String(statusText || '').trim();
  if (!/^Up\b/i.test(s)) return null;
  if (/less than a second/i.test(s)) return 1000;
  if (/about a minute/i.test(s)) return 60 * 1000;
  if (/about an hour/i.test(s)) return 60 * 60 * 1000;
  const m = s.match(/^Up\s+(?:about\s+)?(\d+|a|an)\s+(second|minute|hour|day|week|month|year)s?/i);
  if (!m) return null;
  const n = (m[1].toLowerCase() === 'a' || m[1].toLowerCase() === 'an') ? 1 : Number(m[1]);
  if (!Number.isFinite(n) || n < 0) return null;
  const unit = m[2].toLowerCase();
  const mult = {
    second: 1000,
    minute: 60 * 1000,
    hour: 60 * 60 * 1000,
    day: 24 * 60 * 60 * 1000,
    week: 7 * 24 * 60 * 60 * 1000,
    month: 30 * 24 * 60 * 60 * 1000,
    year: 365 * 24 * 60 * 60 * 1000,
  }[unit];
  return mult ? n * mult : null;
}

async function listServers(dataDir, opts = {}) {
  let dockerAvailable = false;
  let self = null;
  let containers = [];
  try {
    dockerAvailable = await docker.available();
    if (!dockerAvailable) {
      return { dockerAvailable: false, servers: [], currentPairId: null, fleet: null, error: 'Docker API is not available' };
    }
    [self, containers] = await Promise.all([docker.getSelfContainer(), docker.listContainers()]);
  } catch (err) {
    return { dockerAvailable: false, servers: [], currentPairId: null, fleet: null, error: err.message || 'Could not list containers' };
  }

  const internalNetName = process.env.PANEL_INTERNAL_NETWORK || 'mcpanel-playit-net';
  const names = await readNames(dataDir);
  const selfId = self && self.Id;
  const selfNet = self && self.NetworkSettings && self.NetworkSettings.Networks ? Object.keys(self.NetworkSettings.Networks) : [];
  const servers = [];
  for (const c of containers) {
    if (!isServerContainer(c)) continue;
    const labels = c.Labels;
    const pairId = String(labels['mcpanel.pair']);
    const containerName = String((Array.isArray(c.Names) && c.Names[0]) || '').replace(/^\//, '') || pairId;
    const defaultName = String(labels['mcpanel.server.displayName'] || labels['mcpanel.server.name'] || containerName);
    const ports = Array.isArray(c.Ports) ? c.Ports : [];
    const isCurrent = Boolean(selfId && c.Id === selfId);
    const cNets = c.NetworkSettings && c.NetworkSettings.Networks ? c.NetworkSettings.Networks : {};
    // Pick best reachable host for SLP ping inside Docker (127.0.0.1 for self, shared network IP for siblings).
    let pingHost = null;
    if (isCurrent) pingHost = '127.0.0.1';
    else {
      for (const netName of selfNet) {
        if (cNets[netName] && cNets[netName].IPAddress) {
          pingHost = cNets[netName].IPAddress;
          break;
        }
      }
      if (!pingHost) {
        const firstNet = Object.values(cNets).find((n) => n && n.IPAddress);
        if (firstNet) pingHost = firstNet.IPAddress;
      }
    }
    servers.push({
      id: c.Id,
      shortId: String(c.Id || '').slice(0, 12),
      pairId,
      containerName,
      defaultName,
      displayName: names[pairId] || defaultName,
      customName: Boolean(names[pairId]),
      state: c.State || 'unknown',
      running: c.State === 'running',
      statusText: c.Status || '',
      uptimeMs: c.State === 'running' ? parseDockerUptimeMs(c.Status) : null,
      image: c.Image || '',
      created: c.Created ? c.Created * 1000 : null,
      isCurrent,
      panelPort: publicPort(ports, 8080, 'tcp'),
      panelUrl: panelUrlFromLabel(labels['mcpanel.panel.url']),
      gamePort: publicPort(ports, 25565, 'tcp'),
      gameUdpPort: publicPort(ports, 25565, 'udp'),
      gamePortPublished: Boolean(publicPort(ports, 25565, 'tcp')),
      internalIp: (cNets[internalNetName] && cNets[internalNetName].IPAddress) || null,
      composeProject: labels['com.docker.compose.project'] || null,
      mc: null,
      connectionState: isCurrent ? 'local' : (c.State === 'running' ? 'auth_required' : 'offline'),
      sso: false,
      addons: [],
      _baseUrl: isCurrent ? null : (pingHost ? `http://${pingHost}:8080` : (() => {
        const lu = panelUrlFromLabel(labels['mcpanel.panel.url']);
        if (lu && isPrivateOrDockerHost(lu)) return lu;
        return publicPort(ports, 8080, 'tcp') ? `http://host.docker.internal:${publicPort(ports, 8080, 'tcp')}` : null;
      })()),
      _pingHost: pingHost,
    });
  }

  // Query live Minecraft SLP stats and connection state concurrently for running containers.
  const localStatus = opts.localStatus || null;
  const resolveConnection = typeof opts.resolveConnection === 'function' ? opts.resolveConnection : null;
  await Promise.all(servers.map(async (s) => {
    if (s.isCurrent && localStatus) {
      const online = Boolean(localStatus.alive && localStatus.ready);
      if (localStatus.alive && localStatus.startedAt) {
        s.uptimeMs = Math.max(0, Date.now() - Number(localStatus.startedAt));
        s.startedAt = Number(localStatus.startedAt);
      }
      const ping = online ? await pingServer('127.0.0.1', Number(opts.localPort) || 25565, 900) : null;
      s.connectionState = 'local';
      s.addons = Array.isArray(opts.localAddons) ? opts.localAddons : [];
      s.mc = {
        online,
        playersOnline: ping && ping.online ? ping.playersOnline : (Array.isArray(localStatus.onlinePlayers) ? localStatus.onlinePlayers.length : 0),
        playersMax: ping && ping.online ? ping.playersMax : (Number(opts.localMaxPlayers) || 20),
        playerSample: Array.isArray(localStatus.onlinePlayers) ? localStatus.onlinePlayers.slice(0, 12) : [],
        versionName: (ping && ping.online && ping.versionName) || opts.localVersion || null,
        motd: (ping && ping.online && ping.motd) || null,
        motdRaw: (ping && ping.online && (ping.motdRaw || ping.motd)) || null,
        favicon: (ping && ping.online && ping.favicon) || null,
        latencyMs: ping && ping.online ? ping.latencyMs : null,
        tps: typeof localStatus.tps === 'number' ? localStatus.tps : null,
      };
    } else if (s.running) {
      const [ping, conn] = await Promise.all([
        s._pingHost ? pingServer(s._pingHost, 25565, 1100) : Promise.resolve(null),
        resolveConnection ? resolveConnection(s).catch(() => null) : Promise.resolve(null),
      ]);
      if (ping && ping.online) s.mc = ping;
      if (conn) {
        s.connectionState = conn.connectionState || (conn.connected ? 'connected' : 'auth_required');
        s.sso = Boolean(conn.sso);
        s.addons = Array.isArray(conn.addons) ? conn.addons : [];
      }
    } else {
      s.connectionState = 'offline';
    }
    delete s._baseUrl;
    delete s._pingHost;
  }));

  servers.sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }) || a.containerName.localeCompare(b.containerName);
  });

  const allPairIds = new Set(servers.map((s) => s.pairId));
  const runningPairIds = new Set(servers.filter((s) => s.running).map((s) => s.pairId));
  const orphans = findOrphans(containers, runningPairIds, allPairIds);

  const latencies = servers.map((s) => (s.mc && s.mc.online && typeof s.mc.latencyMs === 'number' ? s.mc.latencyMs : null)).filter((v) => v !== null);
  const fleet = {
    total: servers.length,
    running: servers.filter((s) => s.running).length,
    stopped: servers.filter((s) => !s.running).length,
    mcOnline: servers.filter((s) => s.mc && s.mc.online).length,
    playersOnline: servers.reduce((sum, s) => sum + ((s.mc && s.mc.playersOnline) || 0), 0),
    playersMax: servers.reduce((sum, s) => sum + ((s.mc && s.mc.online && s.mc.playersMax) || 0), 0),
    avgLatencyMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null,
    connectedCount: servers.filter((s) => s.connectionState === 'local' || s.connectionState === 'connected').length,
    authRequiredCount: servers.filter((s) => s.connectionState === 'auth_required').length,
    orphanCount: orphans.length,
  };

  let fleetNetwork = { name: internalNetName, available: false, subnet: null, gateway: null, connectedCount: 0 };
  try {
    const netInfo = await fleetNetLock.run(() => docker.ensureNetwork(internalNetName, {
      internal: true,
      labels: { 'mcpanel.managed': 'true', 'mcpanel.role': 'playit-network' },
    }));
    if (netInfo && netInfo.available) {
      const members = (netInfo.data && netInfo.data.Containers) || {};
      fleetNetwork = {
        name: internalNetName,
        available: true,
        subnet: netInfo.subnet || null,
        gateway: netInfo.gateway || null,
        connectedCount: Object.keys(members).length,
      };
      // Dynamically ensure running server containers are attached to the shared fleet network
      const netMask = netInfo.subnet && netInfo.subnet.includes('/') ? netInfo.subnet.split('/')[1] : '24';
      for (const s of servers) {
        if (s.internalIp || !s.running) continue;
        const freeIp = netInfo.subnet ? docker.pickFreeIpInSubnet(netInfo.subnet, netInfo.gateway, members) : null;
        await docker.connectContainerToNetwork(internalNetName, s.id, freeIp ? { ipv4Address: freeIp } : {}).then(() => {
          if (freeIp) {
            s.internalIp = freeIp;
            members[s.id] = { IPv4Address: `${freeIp}/${netMask}` };
          }
          fleetNetwork.connectedCount++;
        }).catch(() => {});
      }
    }
  } catch {
    /* network API optional */
  }

  return {
    dockerAvailable: true,
    servers,
    orphans,
    fleet,
    network: fleetNetwork,
    currentPairId: servers.find((s) => s.isCurrent)?.pairId || null,
    error: null,
  };
}

async function resolveServerTarget(pairIdRaw) {
  const pairId = validatePairId(pairIdRaw);
  let self = null;
  let containers = [];
  try {
    [self, containers] = await Promise.all([docker.getSelfContainer(), docker.listContainers()]);
  } catch (err) {
    throw httpError(502, `Docker API is unavailable: ${err.message}`);
  }
  const matches = containers.filter((c) => isServerContainer(c) && String(c.Labels['mcpanel.pair']) === pairId);
  if (!matches.length) throw httpError(404, `Server "${pairId}" not found`);
  if (matches.length > 1) throw httpError(409, 'Multiple containers share this server id');
  const c = matches[0];
  const isCurrent = Boolean(self && c.Id === self.Id);
  const containerName = String((Array.isArray(c.Names) && c.Names[0]) || '').replace(/^\//, '') || pairId;
  const ports = Array.isArray(c.Ports) ? c.Ports : [];
  const labelUrl = panelUrlFromLabel(c.Labels['mcpanel.panel.url']);
  const selfNet = self && self.NetworkSettings && self.NetworkSettings.Networks ? Object.keys(self.NetworkSettings.Networks) : [];
  const cNets = c.NetworkSettings && c.NetworkSettings.Networks ? c.NetworkSettings.Networks : {};

  let baseUrl = null;
  if (isCurrent) {
    baseUrl = null; // handled locally
  } else {
    // Prefer a shared Docker network IP (direct container-to-container over HTTP port 8080).
    let ip = null;
    for (const netName of selfNet) {
      if (cNets[netName] && cNets[netName].IPAddress) {
        ip = cNets[netName].IPAddress;
        break;
      }
    }
    if (!ip) {
      const firstNet = Object.values(cNets).find((n) => n && n.IPAddress);
      if (firstNet) ip = firstNet.IPAddress;
    }
    if (ip) {
      baseUrl = `http://${ip}:8080`;
    } else if (labelUrl && isPrivateOrDockerHost(labelUrl)) {
      // Only trust private/Docker network label URLs (never leak X-Fleet-Key to arbitrary external hosts)
      baseUrl = labelUrl;
    } else {
      const pub = publicPort(ports, 8080, 'tcp');
      if (pub) baseUrl = `http://host.docker.internal:${pub}`;
    }
  }

  return {
    pairId,
    containerId: c.Id,
    containerName,
    defaultName: String(c.Labels['mcpanel.server.displayName'] || c.Labels['mcpanel.server.name'] || containerName),
    running: c.State === 'running',
    state: c.State || 'unknown',
    isCurrent,
    baseUrl,
  };
}

async function getCurrentPairId() {
  try {
    const self = await docker.getSelfContainer();
    const label = self && self.Config && self.Config.Labels && self.Config.Labels['mcpanel.pair'];
    if (label && PAIR_ID_RE.test(String(label))) return String(label);
    const name = self && self.Name ? String(self.Name).replace(/^\//, '') : '';
    if (name && PAIR_ID_RE.test(name)) return name;
  } catch {
    /* docker unavailable */
  }
  return process.env.PANEL_PAIR_ID && PAIR_ID_RE.test(process.env.PANEL_PAIR_ID) ? process.env.PANEL_PAIR_ID : 'local';
}

async function renameServer(dataDir, pairIdRaw, nameRaw) {
  const pairId = validatePairId(pairIdRaw);
  const empty = nameRaw === null || nameRaw === undefined || (typeof nameRaw === 'string' && !nameRaw.trim());
  if (!empty && typeof nameRaw !== 'string') throw httpError(400, 'Server name must be text');
  const name = empty ? null : validateServerName(nameRaw);
  return renameLock.run(async () => {
    const names = await readNames(dataDir);
    if (name) names[pairId] = name;
    else delete names[pairId];
    await writeNames(dataDir, names);
    return { ok: true, pairId, name, reset: !name };
  });
}

async function serverAction(dataDir, pairIdRaw, action) {
  const pairId = validatePairId(pairIdRaw);
  if (!['start', 'stop', 'restart'].includes(action)) throw httpError(400, 'Unsupported server action');
  let self = null;
  let containers = [];
  try {
    [self, containers] = await Promise.all([docker.getSelfContainer(), docker.listContainers()]);
  } catch (err) {
    throw httpError(502, `Docker API is unavailable: ${err.message}`);
  }
  const matches = containers.filter((c) => isServerContainer(c) && String(c.Labels['mcpanel.pair']) === pairId);
  if (!matches.length) throw httpError(404, 'Server not found');
  if (matches.length > 1) throw httpError(409, 'Multiple containers use this server id; resolve the duplicate PANEL_PAIR_ID first');
  const container = matches[0];
  if (self && container.Id === self.Id) {
    throw httpError(400, 'Use the main Start, Restart and Stop controls for this server');
  }
  if (action === 'start') await docker.startContainer(container.Id);
  else if (action === 'stop') {
    await docker.stopContainer(container.Id, 60);
    // Cleanly stop any paired helper/playit agent containers for this server.
    for (const h of containers) {
      if (isManagedHelper(h) && String((h.Labels && h.Labels['mcpanel.pair']) || '') === pairId && h.State === 'running') {
        await docker.stopContainer(h.Id, 10).catch(() => {});
      }
    }
  } else await docker.restartContainer(container.Id, 60);
  return { ok: true, pairId, action, containerName: String((container.Names && container.Names[0]) || '').replace(/^\//, '') };
}

async function stopOtherServers() {
  let self = null;
  let containers = [];
  try {
    [self, containers] = await Promise.all([docker.getSelfContainer(), docker.listContainers()]);
  } catch (err) {
    throw httpError(502, `Docker API is unavailable: ${err.message}`);
  }
  const stopped = [];
  const errors = [];
  for (const c of containers) {
    if (!isServerContainer(c)) continue;
    if (self && c.Id === self.Id) continue;
    if (c.State !== 'running') continue;
    const pairId = String(c.Labels['mcpanel.pair']);
    try {
      await docker.stopContainer(c.Id, 45);
      for (const h of containers) {
        if (isManagedHelper(h) && String((h.Labels && h.Labels['mcpanel.pair']) || '') === pairId && h.State === 'running') {
          await docker.stopContainer(h.Id, 10).catch(() => {});
        }
      }
      stopped.push(pairId);
    } catch (err) {
      errors.push({ pairId, error: err.message });
    }
  }
  return { ok: true, stopped, errors };
}

async function cleanupOrphans() {
  let containers = [];
  try {
    containers = await docker.listContainers();
  } catch (err) {
    throw httpError(502, `Docker API is unavailable: ${err.message}`);
  }
  const serverContainers = containers.filter(isServerContainer);
  const allPairIds = new Set(serverContainers.map((c) => String(c.Labels['mcpanel.pair'])));
  const runningPairIds = new Set(serverContainers.filter((c) => c.State === 'running').map((c) => String(c.Labels['mcpanel.pair'])));
  const orphans = findOrphans(containers, runningPairIds, allPairIds);
  const removed = [];
  const errors = [];
  for (const o of orphans) {
    try {
      if (o.running) await docker.stopContainer(o.id, 10).catch(() => {});
      await docker.removeContainer(o.id, true);
      removed.push(o.name);
    } catch (err) {
      errors.push({ name: o.name, error: err.message });
    }
  }
  const removedNetworks = await docker.cleanupUnusedManagedNetworks().catch(() => []);
  return { ok: true, removed, removedNetworks, errors };
}

async function removeServerContainer(dataDir, pairIdRaw) {
  const pairId = validatePairId(pairIdRaw);
  let self = null;
  let containers = [];
  try {
    [self, containers] = await Promise.all([docker.getSelfContainer(), docker.listContainers()]);
  } catch (err) {
    throw httpError(502, `Docker API is unavailable: ${err.message}`);
  }
  const matches = containers.filter((c) => isServerContainer(c) && String(c.Labels['mcpanel.pair']) === pairId);
  if (!matches.length) throw httpError(404, 'Server container not found');
  if (matches.length > 1) throw httpError(409, 'Multiple containers share this server id');
  const container = matches[0];
  if (self && container.Id === self.Id) {
    throw httpError(400, 'Cannot remove the active hub container');
  }
  if (container.State === 'running') {
    throw httpError(409, 'Stop the server container before removing it');
  }
  // Also clean up any paired helper/playit agent containers (never touches world volumes).
  for (const h of containers) {
    if (isManagedHelper(h) && String((h.Labels && h.Labels['mcpanel.pair']) || '') === pairId) {
      if (h.State === 'running') await docker.stopContainer(h.Id, 10).catch(() => {});
      await docker.removeContainer(h.Id, true).catch(() => {});
    }
  }
  await docker.removeContainer(container.Id, false);
  const removedNetworks = await docker.cleanupUnusedManagedNetworks().catch(() => []);
  return { ok: true, pairId, removed: String((container.Names && container.Names[0]) || '').replace(/^\//, '') || pairId, removedNetworks };
}

async function setServerPortPublishing(pairIdRaw, publish, hostPortRaw) {
  const pairId = validatePairId(pairIdRaw);
  const [self, containers] = await Promise.all([docker.getSelfContainer(), docker.listContainers()]);
  if (!self || !self.Id) {
    throw httpError(503, 'Cannot verify hub container identity; aborting port update safely.');
  }
  const matches = containers.filter((c) => isServerContainer(c) && String(c.Labels['mcpanel.pair']) === pairId);
  if (!matches.length) throw httpError(404, 'Server container not found');
  if (matches.length > 1) throw httpError(409, 'Multiple containers share this server id');
  const container = matches[0];
  if (self && container.Id === self.Id) {
    throw httpError(400, 'Cannot recreate the active hub container from inside itself. Update ports in docker-compose.yml instead.');
  }
  const insp = await docker.inspectContainer(container.Id);
  if (!insp.found || !insp.data) throw httpError(404, 'Could not inspect container');

  const existingBindings = { ...((insp.data.HostConfig && insp.data.HostConfig.PortBindings) || {}) };
  const exposedPorts = { ...((insp.data.Config && insp.data.Config.ExposedPorts) || {}) };

  const currentTcp = existingBindings['25565/tcp'] && existingBindings['25565/tcp'][0] && existingBindings['25565/tcp'][0].HostPort;
  const hostPort = Number(hostPortRaw || currentTcp || 25565);
  if (publish && (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535)) {
    throw httpError(400, 'Host port must be between 1 and 65535');
  }

  if (publish) {
    existingBindings['25565/tcp'] = [{ HostIp: '', HostPort: String(hostPort) }];
    existingBindings['25565/udp'] = [{ HostIp: '', HostPort: String(hostPort) }];
    exposedPorts['25565/tcp'] = {};
    exposedPorts['25565/udp'] = {};
  } else {
    delete existingBindings['25565/tcp'];
    delete existingBindings['25565/udp'];
  }

  const res = await docker.recreateContainerWithPorts(container.Id, existingBindings, { exposedPorts });
  return { ok: true, pairId, published: Boolean(publish), hostPort: publish ? hostPort : null, containerId: res.id };
}

async function createServerContainer(opts = {}) {
  const pairId = validatePairId(opts.pairId);
  const displayName = validateServerName(opts.name || pairId);
  const self = await docker.getSelfContainer();
  if (!self || !self.Config || !self.Config.Image) {
    throw httpError(503, 'Cannot inspect hub container to provision a new server');
  }
  const existing = await docker.listContainers();
  if (existing.some((c) => isServerContainer(c) && String(c.Labels['mcpanel.pair']) === pairId)) {
    throw httpError(409, `A server with id "${pairId}" already exists`);
  }

  // Pick free host ports if publishPorts is enabled
  const usedHostPorts = new Set();
  for (const c of existing) {
    for (const p of Array.isArray(c.Ports) ? c.Ports : []) {
      if (p && Number(p.PublicPort) > 0) usedHostPorts.add(Number(p.PublicPort));
    }
  }
  const pickFreePort = (start) => {
    let port = start;
    while (usedHostPorts.has(port) && port < 65500) port++;
    usedHostPorts.add(port);
    return port;
  };
  const publishPorts = opts.publishPorts !== false;
  const checkExplicitPort = (raw, label) => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 65535) throw httpError(400, `${label} must be an integer between 1 and 65535`);
    if (usedHostPorts.has(n)) throw httpError(409, `${label} ${n} is already in use by another container`);
    usedHostPorts.add(n);
    return n;
  };
  const panelPort = publishPorts ? (opts.panelPort !== undefined && opts.panelPort !== null && opts.panelPort !== '' ? checkExplicitPort(opts.panelPort, 'Panel port') : pickFreePort(8081)) : null;
  const gamePort = publishPorts ? (opts.gamePort !== undefined && opts.gamePort !== null && opts.gamePort !== '' ? checkExplicitPort(opts.gamePort, 'Game port') : pickFreePort(25566)) : null;

  const portBindings = {};
  const exposedPorts = { '8080/tcp': {}, '25565/tcp': {}, '25565/udp': {} };
  if (publishPorts) {
    portBindings['8080/tcp'] = [{ HostIp: '', HostPort: String(panelPort) }];
    portBindings['25565/tcp'] = [{ HostIp: '', HostPort: String(gamePort) }];
    portBindings['25565/udp'] = [{ HostIp: '', HostPort: String(gamePort) }];
  }

  const memMb = Math.min(Math.max(Number(opts.memoryMb) || 0, 0), 512 * 1024);
  if (memMb > 0 && memMb < 512) {
    throw httpError(400, 'memoryMb must be 0 (unlimited) or at least 512 MB');
  }
  const cpuCores = Math.min(Math.max(Number(opts.cpuCores) || 0, 0), 128);
  const hostCfg = {
    PortBindings: portBindings,
    RestartPolicy: { Name: 'unless-stopped' },
    SecurityOpt: ['no-new-privileges:true'],
    PidsLimit: 512,
    Binds: [`mcpanel-srv-${pairId}-data:/Server`],
    LogConfig: { Type: 'json-file', Config: { 'max-size': '10m', 'max-file': '3' } },
  };
  if (memMb >= 512) hostCfg.Memory = Math.floor(memMb * 1024 * 1024);
  if (cpuCores >= 0.25) hostCfg.NanoCpus = Math.floor(cpuCores * 1e9);

  // Inherit panel credentials, DOCKER_HOST, TLS settings, and optional FLEET_KEY from hub safely
  const selfEnv = Array.isArray(self.Config.Env) ? self.Config.Env : [];
  const inheritPrefixes = [
    'PANEL_USERNAME=', 'PANEL_PASSWORD=', 'PANEL_FLEET_KEY=',
    'DOCKER_HOST=', 'PANEL_DOCKER_HOST=',
    'DOCKER_TLS_CA=', 'DOCKER_TLS_CERT=', 'DOCKER_TLS_KEY=',
    'PANEL_TLS_CA=', 'PANEL_TLS_CERT=', 'PANEL_TLS_KEY=',
  ];
  const env = selfEnv.filter((e) => inheritPrefixes.some((p) => String(e).startsWith(p)));
  env.push(`PANEL_PAIR_ID=${pairId}`);
  env.push(`PANEL_AUTO_START=${opts.autoStart ? 'true' : 'false'}`);
  env.push(`PANEL_SLEEP_ENABLED=${opts.wakeOnConnect !== false ? 'true' : 'false'}`);
  if (gamePort) env.push(`MINECRAFT_HOST_PORT=${gamePort}`);
  if (panelPort) env.push(`PANEL_HOST_PORT=${panelPort}`);

  const spec = {
    Image: self.Config.Image,
    Env: env,
    ExposedPorts: exposedPorts,
    Labels: {
      'mcpanel.pair': pairId,
      'mcpanel.server.name': displayName,
      'mcpanel.server.displayName': displayName,
      'mcpanel.playit.container': `mcpanel-playit-${pairId}`,
      'mcpanel.playit.volume': `mcpanel-playit-${pairId}-data`,
      ...(opts.cloneFrom ? { 'mcpanel.clone.from': String(opts.cloneFrom).slice(0, 64) } : {}),
    },
    HostConfig: hostCfg,
  };

  const containerId = await docker.createContainer(pairId, spec);
  try {
    // Ensure the dynamic internal network exists before connecting (survives hub recreates).
    const internalNetName = process.env.PANEL_INTERNAL_NETWORK || 'mcpanel-playit-net';
    await docker.ensureNetwork(internalNetName).catch(() => {});
    // Connect to same networks as hub + dynamic internal playit network
    const selfNets = (self.NetworkSettings && self.NetworkSettings.Networks) ? Object.keys(self.NetworkSettings.Networks) : [];
    for (const netName of new Set([...selfNets, internalNetName])) {
      if (netName === 'bridge' || netName === 'host' || netName === 'none') continue;
      await docker.connectContainerToNetwork(netName, containerId, {}).catch(() => {});
    }
    await docker.startContainer(containerId);
  } catch (err) {
    // Clean up orphaned container on network/start failure
    await docker.removeContainer(containerId, true).catch(() => {});
    throw err;
  }
  return {
    ok: true,
    pairId,
    displayName,
    containerId,
    panelPort,
    gamePort,
    publishPorts,
    volume: `mcpanel-srv-${pairId}-data`,
  };
}

module.exports = {
  listServers,
  renameServer,
  serverAction,
  stopOtherServers,
  cleanupOrphans,
  removeServerContainer,
  setServerPortPublishing,
  createServerContainer,
  resolveServerTarget,
  getCurrentPairId,
  validatePairId,
  validateServerName,
  isServerContainer,
  isManagedHelper,
};
