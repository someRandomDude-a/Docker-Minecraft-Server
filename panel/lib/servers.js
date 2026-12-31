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

function panelUrlFromLabel(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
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
      _baseUrl: isCurrent ? null : (pingHost ? `http://${pingHost}:8080` : (panelUrlFromLabel(labels['mcpanel.panel.url']) || (publicPort(ports, 8080, 'tcp') ? `http://host.docker.internal:${publicPort(ports, 8080, 'tcp')}` : null))),
      _pingHost: pingHost,
    });
  }

  // Query live Minecraft SLP stats and connection state concurrently for running containers.
  const localStatus = opts.localStatus || null;
  const resolveConnection = typeof opts.resolveConnection === 'function' ? opts.resolveConnection : null;
  await Promise.all(servers.map(async (s) => {
    if (s.isCurrent && localStatus) {
      const online = Boolean(localStatus.alive && localStatus.ready);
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
    const netInfo = await docker.ensureNetwork(internalNetName, {
      internal: true,
      labels: { 'mcpanel.managed': 'true', 'mcpanel.role': 'playit-network' },
    });
    if (netInfo && netInfo.available) {
      const members = (netInfo.data && netInfo.data.Containers) || {};
      fleetNetwork = {
        name: internalNetName,
        available: true,
        subnet: netInfo.subnet || null,
        gateway: netInfo.gateway || null,
        connectedCount: Object.keys(members).length,
      };
      // Dynamically ensure every discovered server container is attached to the shared fleet network
      for (const s of servers) {
        if (s.internalIp) continue;
        const freeIp = netInfo.subnet ? docker.pickFreeIpInSubnet(netInfo.subnet, netInfo.gateway, members) : null;
        await docker.connectContainerToNetwork(internalNetName, s.id, freeIp ? { ipv4Address: freeIp } : {}).then(() => {
          if (freeIp) {
            s.internalIp = freeIp;
            members[s.id] = { IPv4Address: `${freeIp}/24` };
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
    } else if (labelUrl) {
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
  const containers = await docker.listContainers();
  const matches = containers.filter((c) => isServerContainer(c) && String(c.Labels['mcpanel.pair']) === pairId);
  if (!matches.length) throw httpError(404, 'Server container not found');
  if (matches.length > 1) throw httpError(409, 'Multiple containers share this server id');
  const container = matches[0];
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

module.exports = {
  listServers,
  renameServer,
  serverAction,
  stopOtherServers,
  cleanupOrphans,
  removeServerContainer,
  setServerPortPublishing,
  resolveServerTarget,
  getCurrentPairId,
  validatePairId,
  validateServerName,
  isServerContainer,
  isManagedHelper,
};
