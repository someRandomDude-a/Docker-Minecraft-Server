'use strict';

/**
 * Playit.gg integration.
 *
 * - Links an agent using the current playit cloud claim flow
 *   (https://playit.gg/claim/<code> -> /claim/setup -> /claim/exchange).
 * - Stores the agent secret key in .panel/playit.json (0600) and never returns it
 *   to the browser.
 * - Manages one paired playit agent container per Minecraft server container through
 *   the Docker Engine API. The agent container shares the server container's network
 *   namespace (NetworkMode: container:<server>), so 127.0.0.1:<server-port> always
 *   points at this Minecraft server.
 * - Manages playit tunnels (create/list/edit/enable/delete) through the current
 *   Agent-Key API.
 */

const crypto = require('crypto');
const path = require('path');
const { fetchJson } = require('./net');
const { httpError, ensureDir, readJson, writeJson, AsyncLock, safeEqual } = require('./util');
const docker = require('./docker');
const { readPanelSettings } = require('./storage');

const PLAYIT_VERSION_TEXT = 'ObsidianPanel 1.0';
const CLAIM_TTL_MS = 10 * 60 * 1000;
const AGENT_CACHE_MS = 8000;

const FAIL_MESSAGES = {
  InvalidAgentKey: 'The playit secret key is invalid or was revoked.',
  AuthRequired: 'The playit agent key is missing or rejected.',
  AgentNotFound: 'This playit agent no longer exists on the account.',
  InvalidAgentId: 'Playit did not recognise this agent id.',
  AgentVersionTooOld: 'The playit agent is outdated. Update the agent image and try again.',
  RequiresVerifiedAccount: 'Verify your playit.gg account email before creating tunnels.',
  RequiresPlayitPremium: 'This feature requires playit Premium.',
  RegionRequiresPlayitPremium: 'Non-global regions require playit Premium.',
  PublicPortRequiresPlayitPremium: 'Choosing a public port requires playit Premium.',
  TunnelNameIsNotAscii: 'Tunnel names must use plain ASCII characters.',
  TunnelNameTooLong: 'Tunnel names must be at most 60 characters.',
  InvalidTunnelConfig: 'Playit rejected the tunnel settings.',
  InvalidPortCount: 'Invalid port count for a playit tunnel.',
  TunnelNotFound: 'That playit tunnel no longer exists.',
  NotAccepted: 'The playit link has not been approved yet.',
  CodeNotFound: 'That playit link code was not found.',
  CodeExpired: 'The playit link code expired. Start linking again.',
  InvalidCode: 'That playit link code is invalid.',
  UserRejected: 'The playit link request was rejected on playit.gg.',
  VersionTextTooLong: 'The panel version string is too long for playit.',
  TunnelHasInvalidSettingsForType: 'The tunnel settings are incompatible with its protocol.',
  AgentNotFoundOnAccount: 'This playit agent was removed from the account.',
};

function humanizePlayitError(code) {
  const raw = typeof code === 'string' ? code : code && code.message ? code.message : JSON.stringify(code);
  const base = typeof code === 'string' ? code : '';
  const friendly = FAIL_MESSAGES[base];
  if (friendly) return `${friendly} (${base})`;
  return `Playit error: ${raw || 'Unknown error'}`;
}

class PlayitApiError extends Error {
  constructor(code, httpStatus) {
    super(humanizePlayitError(code));
    this.name = 'PlayitApiError';
    this.code = typeof code === 'string' ? code : 'PlayitError';
    this.status = httpStatus || 400;
    this.playitCode = code;
  }
}

function resolveApiBase() {
  const raw = String(process.env.PLAYIT_API_BASE || 'https://api.playit.gg').trim().replace(/\/+$/, '');
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('PLAYIT_API_BASE is not a valid URL');
  }
  const local = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && (local || process.env.PLAYIT_ALLOW_INSECURE_HTTP === 'true'))) {
    throw new Error('PLAYIT_API_BASE must use HTTPS');
  }
  if (u.username || u.password) throw new Error('PLAYIT_API_BASE must not contain credentials');
  return raw;
}

function validateTunnelId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/.test(id)) {
    throw httpError(400, 'Invalid playit tunnel id');
  }
  return id;
}

function validateSecretKey(raw) {
  const key = String(raw || '').trim();
  if (!/^[A-Za-z0-9_-]{20,256}$/.test(key)) throw httpError(400, 'Invalid playit secret key format');
  return key;
}

function validateTunnelName(raw) {
  const name = String(raw || '').trim();
  if (!/^[\x20-\x7E]{3,60}$/.test(name)) {
    throw httpError(400, 'Tunnel name must be 3-60 plain ASCII characters');
  }
  if (/[<>]/.test(name)) throw httpError(400, 'Tunnel name contains unsupported characters');
  return name;
}

function validatePort(value, fallback) {
  const n = Number(value === undefined || value === null || value === '' ? fallback : value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw httpError(400, 'Invalid network port');
  return n;
}

function validateLocalIp(raw) {
  const ip = String(raw || '127.0.0.1').trim();
  if (!/^[A-Za-z0-9.:_-]{1,64}$/.test(ip)) throw httpError(400, 'Invalid local IP or hostname');
  return ip;
}

function validateProtocol(raw) {
  const p = String(raw || 'both').toLowerCase();
  if (!['tcp', 'udp', 'both'].includes(p)) throw httpError(400, 'Protocol must be tcp, udp or both');
  return p;
}

function extractFieldsFromOrigin(origin) {
  const fields = {};
  const visit = (obj, depth) => {
    if (!obj || typeof obj !== 'object' || depth > 6) return;
    if (Array.isArray(obj.fields)) {
      for (const f of obj.fields) {
        if (f && typeof f.name === 'string' && f.value !== undefined && f.value !== null) {
          fields[f.name] = String(f.value);
        }
      }
    }
    for (const value of Object.values(obj)) {
      if (value && typeof value === 'object') visit(value, depth + 1);
    }
  };
  visit(origin, 0);
  return {
    localIp: fields.local_ip || fields.localIp || null,
    localPort: fields.local_port || fields.localPort || null,
  };
}

function normalizeAddresses(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object') continue;
    const type = String(item.type || '');
    let value = item.value;
    if (typeof value === 'string') value = { address: value };
    if (!value || typeof value !== 'object') continue;
    const address = typeof value.address === 'string' ? value.address : '';
    if (!address) continue;
    let hostPort = '';
    if (address.includes(':') && !address.startsWith('[')) hostPort = address;
    else if (address.includes(']') && /]:\d+$/.test(address)) hostPort = address;
    else if (value.default_port) hostPort = `${address}:${value.default_port}`;
    out.push({ type, address: hostPort || address, rawAddress: address, port: value.default_port || null });
  }
  const rank = { domain: 0, auto: 1, addr4: 2, addr6: 3 };
  out.sort((a, b) => (rank[a.type] ?? 9) - (rank[b.type] ?? 9));
  const preferred = out.find((a) => ['domain', 'auto', 'addr4', 'addr6'].includes(a.type)) || out.find((a) => a.address.includes(':') && !a.type.startsWith('ip')) || null;
  return { addresses: out, primary: preferred };
}

function normalizeTunnel(t) {
  if (!t || typeof t !== 'object') return null;
  const id = String(t.id || '');
  if (!id) return null;
  const { addresses, primary } = normalizeAddresses(t.connect_addresses);
  const local = extractFieldsFromOrigin(t.origin);
  const offlineReasons = Array.isArray(t.offline_reasons)
    ? t.offline_reasons
        .map((r) => (typeof r === 'string' ? r : r && typeof r === 'object' ? r.reason || r.type || JSON.stringify(r) : String(r)))
        .slice(0, 5)
    : [];
  return {
    id,
    name: typeof t.name === 'string' && t.name.trim() ? t.name.trim() : 'Tunnel',
    enabled: t.user_enabled !== false && t.enabled !== false,
    portType: t.port_type || t.portType || 'tcp',
    portCount: Number(t.port_count || t.portCount || 1),
    tunnelType: t.tunnel_type || t.tunnelType || null,
    address: primary ? primary.address : '',
    addresses,
    localIp: local.localIp || '127.0.0.1',
    localPort: local.localPort ? Number(local.localPort) : null,
    offlineReasons,
    createdAt: t.created_at || t.createdAt || null,
    rawEnabled: t.enabled !== undefined ? Boolean(t.enabled) : null,
  };
}

class PlayitManager {
  constructor(options) {
    this.serverDir = options.serverDir;
    this.dataDir = options.dataDir;
    this.image = process.env.PLAYIT_IMAGE || 'ghcr.io/playit-cloud/playit-agent:latest';
    this.onActivity = typeof options.onActivity === 'function' ? options.onActivity : () => {};
    this.stateFile = path.join(this.dataDir, 'playit.json');
    this.apiBase = resolveApiBase();
    this.containerLock = new AsyncLock();
    this.pendingLink = null;
    this.linkPolling = null;
    this.lastError = null;
    this.agentCache = null;
    this.agentError = null;
    this._afterLinkRunning = null;
    this._autoStartTimer = null;
  }

  async init() {
    await ensureDir(this.dataDir);
    const state = await this.readState();
    // Migrate an existing playit agent key from the legacy SECRET_KEY env var.
    if (!state.secretKey) {
      const envKey = String(process.env.SECRET_KEY || '').trim();
      if (envKey && envKey !== 'YOUR_PLAYIT_SECRET_KEY' && /^[A-Za-z0-9_-]{20,256}$/.test(envKey)) {
        await this.writeState({ ...state, secretKey: envKey, linkedAt: new Date().toISOString() });
      }
    }
  }

  async readState() {
    const raw = await readJson(this.stateFile, null).catch(() => null);
    const state = raw && typeof raw === 'object' ? raw : {};
    return {
      version: 1,
      secretKey: typeof state.secretKey === 'string' ? state.secretKey : '',
      linkedAt: state.linkedAt || null,
      agentId: state.agentId || null,
      agentName: state.agentName || null,
      updatedAt: state.updatedAt || null,
    };
  }

  async writeState(state) {
    await ensureDir(this.dataDir);
    const out = {
      version: 1,
      secretKey: state.secretKey || '',
      linkedAt: state.linkedAt || null,
      agentId: state.agentId || null,
      agentName: state.agentName || null,
      updatedAt: new Date().toISOString(),
    };
    await writeJson(this.stateFile, out, 0o600);
    return out;
  }

  async getState() {
    return this.readState();
  }

  async saveKey(secretKey, agentData) {
    const state = await this.readState();
    state.secretKey = secretKey;
    state.linkedAt = state.linkedAt || new Date().toISOString();
    state.agentId = (agentData && agentData.agent_id) || state.agentId || null;
    state.agentName = (agentData && agentData.name) || state.agentName || null;
    this.agentCache = agentData ? { data: agentData, expires: Date.now() + AGENT_CACHE_MS } : null;
    this.agentError = null;
    return this.writeState(state);
  }

  async apiRequest(apiPath, body = {}, { key = null, auth = true, timeoutMs = 20000 } = {}) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (auth && key) headers.Authorization = `Agent-Key ${key}`;
    let res;
    try {
      res = await fetch(`${this.apiBase}${apiPath}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'error',
      });
    } catch (err) {
      if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw httpError(504, 'Playit API timed out');
      }
      throw httpError(502, 'Could not reach the playit API');
    }
    const text = await res.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      throw httpError(502, `Playit API returned an invalid response (HTTP ${res.status})`);
    }
    if (res.status === 429) throw httpError(429, 'Playit API rate limit reached. Wait a minute and try again.');
    if (!parsed || typeof parsed !== 'object' || !('status' in parsed)) {
      throw httpError(502, `Unexpected playit API response (HTTP ${res.status})`);
    }
    if (parsed.status === 'success') return parsed.data;
    if (parsed.status === 'fail') throw new PlayitApiError(parsed.data, 400);
    const message = parsed.data && typeof parsed.data === 'object' ? parsed.data.message || parsed.data.type || 'error' : parsed.data;
    throw new PlayitApiError(String(message || 'error'), 502);
  }

  async verifyKey(secretKey) {
    const key = validateSecretKey(secretKey);
    const data = await this.apiRequest('/v1/agents/rundata', {}, { key, timeoutMs: 20000 });
    if (!data || typeof data !== 'object' || !data.agent_id) {
      throw httpError(502, 'Playit did not return an agent id for this key');
    }
    return data;
  }

  async fetchAgentData(secretKey, { force = false } = {}) {
    const key = secretKey || (await this.readState()).secretKey;
    if (!key) return null;
    if (!force && this.agentCache && this.agentCache.expires > Date.now()) return this.agentCache.data;
    const data = await this.apiRequest('/v1/agents/rundata', {}, { key, timeoutMs: 15000 });
    this.agentCache = { data, expires: Date.now() + AGENT_CACHE_MS };
    this.agentError = null;
    return data;
  }

  // ---------------- Docker pair management ----------------

  async getPairContext({ log = () => {} } = {}) {
    const dockerAvailable = await docker.available();
    if (!dockerAvailable) {
      return {
        dockerAvailable: false,
        canManage: false,
        reason: `Docker API is not available (${docker.DOCKER_ENDPOINT}). Check that your Docker socket proxy (or mounted Docker socket) is reachable and that DOCKER_HOST is configured correctly.`,
      };
    }
    const self = await docker.getSelfContainer();
    if (!self || !self.Id) {
      return {
        dockerAvailable: true,
        canManage: false,
        reason: 'Could not identify this server container through the Docker socket.',
      };
    }
    const labels = (self.Config && self.Config.Labels) || {};
    const pairId = String(
      labels['mcpanel.pair'] || process.env.PANEL_PAIR_ID || process.env.PLAYIT_PAIR_ID || `srv-${String(self.Id).slice(0, 12)}`
    ).replace(/[^A-Za-z0-9_.-]/g, '-');
    const volumeName = String(labels['mcpanel.playit.volume'] || `mcpanel-playit-${pairId}-data`).replace(/[^A-Za-z0-9_.-]/g, '-');
    const containerName = String(labels['mcpanel.playit.container'] || `mcpanel-playit-${pairId}`).replace(/[^A-Za-z0-9_.-]/g, '-');
    const serverName = labels['mcpanel.server.name'] || (self.Name ? String(self.Name).replace(/^\//, '') : 'minecraft-server');
    return {
      dockerAvailable: true,
      canManage: true,
      selfId: self.Id,
      selfShortId: String(self.Id).slice(0, 12),
      selfName: self.Name ? String(self.Name).replace(/^\//, '') : null,
      pairId,
      pairLabel: labels['mcpanel.pair.name'] || serverName,
      containerName,
      volumeName,
      labels,
    };
  }

  async containerStatus() {
    const ctx = await this.getPairContext();
    const base = {
      dockerAvailable: ctx.dockerAvailable,
      canManage: ctx.canManage,
      reason: ctx.reason || null,
      image: this.image,
      pair: ctx.canManage
        ? {
            id: ctx.pairId,
            name: ctx.pairLabel,
            serverContainerId: ctx.selfId,
            serverContainerName: ctx.selfName,
            playitContainerName: ctx.containerName,
            volumeName: ctx.volumeName,
            networkMode: `container:${ctx.selfShortId}`,
          }
        : null,
    };
    if (!ctx.canManage) {
      return { ...base, exists: false, running: false, state: 'unmanaged' };
    }
    try {
      const inspect = await docker.inspectContainer(ctx.containerName);
      if (!inspect.found) {
        return { ...base, exists: false, running: false, container: null };
      }
      const c = inspect.data;
      const labels = (c.Config && c.Config.Labels) || {};
      return {
        ...base,
        exists: true,
        running: Boolean(c.State && c.State.Running),
        state: (c.State && c.State.Status) || 'unknown',
        startedAt: c.State && c.State.StartedAt ? c.State.StartedAt : null,
        finishedAt: c.State && c.State.FinishedAt ? c.State.FinishedAt : null,
        exitCode: c.State ? c.State.ExitCode : null,
        container: {
          id: c.Id || null,
          shortId: c.Id ? c.Id.slice(0, 12) : null,
          name: ctx.containerName,
          image: (c.Config && c.Config.Image) || this.image,
          managed: labels['mcpanel.managed'] === 'true',
          pair: labels['mcpanel.pair'] || ctx.pairId,
          createdAt: c.Created || null,
          networkMode: c.HostConfig ? c.HostConfig.NetworkMode : null,
          restartPolicy: c.HostConfig && c.HostConfig.RestartPolicy ? c.HostConfig.RestartPolicy.Name : null,
        },
      };
    } catch (err) {
      return { ...base, exists: false, running: false, error: err.message };
    }
  }

  async ensureAgentContainer({ recreate = false, pull = false } = {}) {
    const state = await this.readState();
    if (!state.secretKey) throw httpError(400, 'Link a playit account or save a secret key first');
    const ctx = await this.getPairContext();
    if (!ctx.canManage) throw httpError(503, ctx.reason || 'Docker container management is unavailable');

    return this.containerLock.run(async () => {
      const current = await this.containerStatus();
      let needCreate = !current.exists;
      if (current.exists && !recreate) {
        const c = (await docker.inspectContainer(ctx.containerName)).data;
        const env = (c.Config && c.Config.Env) || [];
        const currentSecret = env.find((e) => String(e).startsWith('SECRET_KEY='));
        const expectedSecret = `SECRET_KEY=${state.secretKey}`;
        const currentImage = (c.Config && c.Config.Image) || '';
        const currentNet = (c.HostConfig && c.HostConfig.NetworkMode) || '';
        if (currentSecret !== expectedSecret || currentImage !== this.image || currentNet !== `container:${ctx.selfId}`) {
          needCreate = true;
        }
        if (needCreate) {
          if (c.State && c.State.Running) await docker.stopContainer(c.Id, 10).catch(() => {});
          await docker.removeContainer(c.Id, true);
          current.exists = false;
        }
      } else if (current.exists && recreate) {
        const c = (await docker.inspectContainer(ctx.containerName)).data;
        if (c.State && c.State.Running) await docker.stopContainer(c.Id, 10).catch(() => {});
        await docker.removeContainer(c.Id, true);
        current.exists = false;
      }

      if (!current.exists) {
        // Ensure image exists locally (or pull when requested).
        const img = await docker.inspectImage(this.image);
        if (!img.found || pull) {
          this.onActivity(`${pull || !img.found ? 'Pulling' : 'Checking'} playit agent image ${this.image}…`, 'info');
          await docker.pullImage(this.image);
        } else if (pull) {
          await docker.pullImage(this.image);
        }
        const spec = {
          Image: this.image,
          Env: [`SECRET_KEY=${state.secretKey}`, `PLAYIT_LOG=${process.env.PLAYIT_LOG || 'info'}`],
          Labels: {
            'mcpanel.managed': 'true',
            'mcpanel.role': 'playit',
            'mcpanel.pair': ctx.pairId,
            'mcpanel.server.container': ctx.selfId,
          },
          HostConfig: {
            NetworkMode: `container:${ctx.selfId}`,
            RestartPolicy: { Name: 'unless-stopped' },
            Mounts: [
              {
                Type: 'volume',
                Source: ctx.volumeName,
                Target: '/var/lib/playit',
              },
            ],
            LogConfig: {
              Type: 'json-file',
              Config: { 'max-size': '5m', 'max-file': '2' },
            },
          },
          AttachStdout: false,
          AttachStderr: false,
          Tty: false,
        };
        this.onActivity(`Creating paired playit container ${ctx.containerName} for ${ctx.pairLabel}…`, 'info');
        const id = await docker.createContainer(ctx.containerName, spec);
        await docker.startContainer(id);
      } else if (!current.running) {
        const inspect = await docker.inspectContainer(ctx.containerName);
        await docker.startContainer(inspect.data.Id);
      }
      // Give the daemon a moment to report the running state.
      await new Promise((resolve) => setTimeout(resolve, 300));
      return this.containerStatus();
    });
  }

  async startAgent({ pull = false } = {}) {
    const status = await this.ensureAgentContainer({ recreate: false, pull });
    if (status.running) this.onActivity('Playit agent container is running.', 'success');
    return status;
  }

  async stopAgent() {
    const ctx = await this.getPairContext();
    if (!ctx.canManage) throw httpError(503, ctx.reason || 'Docker container management is unavailable');
    return this.containerLock.run(async () => {
      const inspect = await docker.inspectContainer(ctx.containerName);
      if (inspect.found && inspect.data.State && inspect.data.State.Running) {
        await docker.stopContainer(inspect.data.Id, 10);
      }
      return this.containerStatus();
    });
  }

  async restartAgent({ pull = false } = {}) {
    return this.ensureAgentContainer({ recreate: false, pull });
  }

  async recreateAgent({ pull = true } = {}) {
    return this.ensureAgentContainer({ recreate: true, pull });
  }

  async removeAgent() {
    const ctx = await this.getPairContext();
    if (!ctx.canManage) return { removed: false, reason: ctx.reason };
    return this.containerLock.run(async () => {
      const inspect = await docker.inspectContainer(ctx.containerName);
      if (!inspect.found) return { removed: false };
      if (inspect.data.State && inspect.data.State.Running) await docker.stopContainer(inspect.data.Id, 10).catch(() => {});
      await docker.removeContainer(inspect.data.Id, true);
      return { removed: true };
    });
  }

  async getAgentLogs({ tail = 200 } = {}) {
    const ctx = await this.getPairContext();
    if (!ctx.canManage) throw httpError(503, ctx.reason || 'Docker container management is unavailable');
    const inspect = await docker.inspectContainer(ctx.containerName);
    if (!inspect.found) return { exists: false, logs: [] };
    const logs = await docker.getContainerLogs(inspect.data.Id, { tail });
    return { exists: true, logs };
  }

  // ---------------- Account linking ----------------

  linkState() {
    if (!this.pendingLink) return null;
    const p = this.pendingLink;
    return {
      code: p.code,
      link: p.link,
      status: p.status,
      error: p.error || null,
      createdAt: p.createdAt,
      expiresAt: p.expiresAt,
    };
  }

  async startLink() {
    const code = crypto.randomBytes(5).toString('hex');
    this.pendingLink = {
      code,
      link: `https://playit.gg/claim/${code}`,
      status: 'WaitingForUserVisit',
      error: null,
      createdAt: Date.now(),
      expiresAt: Date.now() + CLAIM_TTL_MS,
    };
    // Prime the claim so the code is registered with playit. Failure here can be retried by polling.
    try {
      await this.claimSetup(code);
    } catch (err) {
      // Network errors are surfaced on the first poll; invalid code is practically impossible.
      if (err instanceof PlayitApiError) {
        this.pendingLink.status = 'error';
        this.pendingLink.error = err.message;
      }
    }
    return this.linkState();
  }

  async claimSetup(code) {
    const data = await this.apiRequest(
      '/claim/setup',
      { code, agent_type: 'self-managed', version: PLAYIT_VERSION_TEXT },
      { auth: false, timeoutMs: 15000 }
    );
    return typeof data === 'string' ? data : 'WaitingForUserVisit';
  }

  cancelLink() {
    this.pendingLink = null;
    return { ok: true };
  }

  async pollLink() {
    if (this.linkPolling) return this.linkPolling;
    this.linkPolling = this._pollLinkOnce().finally(() => {
      this.linkPolling = null;
    });
    return this.linkPolling;
  }

  async _pollLinkOnce() {
    const pending = this.pendingLink;
    if (!pending) {
      const state = await this.readState();
      if (state.secretKey) return { status: 'linked', link: null, error: null };
      throw httpError(400, 'No playit link is active. Start linking first.');
    }
    if (Date.now() > pending.expiresAt) {
      pending.status = 'expired';
      pending.error = 'Link code expired. Start linking again.';
      this.pendingLink = pending;
      return this.linkState();
    }
    if (pending.status === 'rejected' || pending.status === 'expired') return this.linkState();

    try {
      const statusData = await this.claimSetup(pending.code);
      pending.status = statusData;
      pending.error = null;
      if (statusData === 'UserAccepted') {
        let exchanged = null;
        try {
          exchanged = await this.apiRequest('/claim/exchange', { code: pending.code }, { auth: false, timeoutMs: 15000 });
        } catch (err) {
          if (err instanceof PlayitApiError && err.code === 'NotAccepted') {
            return this.linkState();
          }
          throw err;
        }
        const secretKey = validateSecretKey(exchanged && exchanged.secret_key);
        let agentData = null;
        try {
          agentData = await this.verifyKey(secretKey);
        } catch (err) {
          // Some accounts need a moment for a fresh key to become active.
          await new Promise((resolve) => setTimeout(resolve, 1200));
          agentData = await this.verifyKey(secretKey);
        }
        await this.saveKey(secretKey, agentData);
        this.pendingLink = null;
        this._kickAfterLink();
        this.onActivity('Playit account linked.', 'success');
        return { status: 'linked', link: null, error: null };
      }
      if (statusData === 'UserRejected') {
        pending.error = 'The link request was rejected on playit.gg. Start linking again.';
        pending.status = 'UserRejected';
      }
      return this.linkState();
    } catch (err) {
      if (err instanceof PlayitApiError) {
        pending.status = 'error';
        pending.error = err.message;
      }
      throw err;
    }
  }

  _kickAfterLink() {
    if (this._afterLinkRunning) return this._afterLinkRunning;
    this._afterLinkRunning = this.afterLink()
      .catch((err) => {
        this.lastError = err.message || 'Post-link playit setup failed';
      })
      .finally(() => {
        this._afterLinkRunning = null;
      });
    return this._afterLinkRunning;
  }

  async waitForAfterLink() {
    if (this._afterLinkRunning) await this._afterLinkRunning.catch(() => {});
  }

  async afterLink() {
    this.lastError = null;
    const settings = await readPanelSettings(this.dataDir);
    // Create a Minecraft tunnel automatically when the agent has no tunnels yet.
    let tunnels = [];
    let tunnelsOk = false;
    try {
      tunnels = await this.listTunnels();
      tunnelsOk = true;
    } catch (err) {
      this.lastError = `Could not list playit tunnels: ${err.message}`;
    }
    if (tunnelsOk && settings.playit.autoCreateTunnel && tunnels.length === 0) {
      try {
        let port = settings.playit.defaultTunnelPort;
        try {
          const propsText = await require('fs').promises.readFile(path.join(this.serverDir, 'server.properties'), 'utf8');
          const m = propsText.match(/^\s*server-port\s*[=:]\s*(\d+)\s*$/m);
          if (m && Number(m[1]) >= 1 && Number(m[1]) <= 65535) port = Number(m[1]);
        } catch {
          /* use setting */
        }
        const created = await this.createTunnel({
          name: settings.playit.defaultTunnelName,
          localPort: port,
          portType: settings.playit.defaultTunnelProtocol,
          localIp: settings.playit.defaultTunnelLocalIp,
        });
        this.onActivity(`Created playit tunnel "${settings.playit.defaultTunnelName}" for port ${port}.`, 'success');
        this.lastCreatedTunnel = created;
      } catch (err) {
        this.lastError = `Automatic tunnel setup failed: ${err.message}`;
      }
    }
    if (settings.playit.autoStartAgent) {
      try {
        this.onActivity('Starting paired playit agent container…', 'info');
        await this.startAgent({ pull: settings.playit.pullImageOnStart });
        this.lastError = null;
      } catch (err) {
        this.lastError = `Playit agent container: ${err.message}`;
      }
    }
    // Refresh tunnel cache so addresses show up as soon as playit assigns them.
    this.agentCache = null;
    this.agentCache = null;
    setTimeout(() => {
      this.agentCache = null;
    }, 4000).unref?.();
  }

  async setManualKey(rawKey, { start = true } = {}) {
    const key = validateSecretKey(rawKey);
    const agentData = await this.verifyKey(key);
    const state = await this.readState();
    const changed = !state.secretKey || !safeEqual(state.secretKey, key);
    await this.saveKey(key, agentData);
    this.pendingLink = null;
    let container = null;
    if (changed && start) {
      const settings = await readPanelSettings(this.dataDir);
      this._kickAfterLink();
      // wait briefly for the background setup so the caller gets useful feedback
      await Promise.race([this.waitForAfterLink(), new Promise((resolve) => setTimeout(resolve, 2500))]);
      container = await this.containerStatus().catch(() => null);
      if (!settings.playit.autoStartAgent) container = await this.containerStatus().catch(() => null);
    } else {
      container = await this.containerStatus().catch(() => null);
    }
    return { linked: true, agentId: agentData.agent_id, changed, container, lastError: this.lastError };
  }

  async unlink({ deleteTunnels = false } = {}) {
    const state = await this.readState();
    let deletedTunnels = [];
    let tunnelDeleteError = null;
    if (deleteTunnels && state.secretKey) {
      try {
        const tunnels = await this.listTunnels();
        for (const t of tunnels) {
          try {
            await this.deleteTunnel(t.id);
            deletedTunnels.push(t.id);
          } catch (err) {
            tunnelDeleteError = err.message;
          }
        }
      } catch (err) {
        tunnelDeleteError = err.message;
      }
    }
    try {
      await this.removeAgent();
    } catch (err) {
      // Container removal failure should not block unlinking; report it.
      tunnelDeleteError = tunnelDeleteError || err.message;
    }
    this.pendingLink = null;
    this.agentCache = null;
    this.agentError = null;
    this.lastError = null;
    await this.writeState({ secretKey: '', linkedAt: null, agentId: null, agentName: null });
    this.onActivity('Playit account unlinked.', 'info');
    return { linked: false, deletedTunnels, error: tunnelDeleteError };
  }

  // ---------------- Tunnels ----------------

  async getAgentInfo({ force = false } = {}) {
    const state = await this.readState();
    if (!state.secretKey) return { linked: false, agent: null, error: null };
    try {
      const data = await this.fetchAgentData(state.secretKey, { force });
      const permissions = (data && data.permissions) || {};
      const tunnels = Array.isArray(data && data.tunnels) ? data.tunnels : [];
      const pending = Array.isArray(data && data.pending) ? data.pending : [];
      const notices = Array.isArray(data && data.notices) ? data.notices : [];
      if (data.agent_id && data.agent_id !== state.agentId) {
        state.agentId = data.agent_id;
        await this.writeState(state);
      }
      return {
        linked: true,
        agent: {
          id: data.agent_id || state.agentId,
          permissions: {
            isSelfManaged: Boolean(permissions.is_self_managed),
            hasPremium: Boolean(permissions.has_premium),
            accountStatus: permissions.account_status || 'unknown',
          },
          tunnels: tunnels.map((t) => ({
            id: t.id || null,
            name: t.name || 'Tunnel',
            displayAddress: t.display_address || '',
            portType: t.port_type || null,
            portCount: t.port_count || 1,
            tunnelType: t.tunnel_type || null,
            tunnelTypeDisplay: t.tunnel_type_display || null,
            disabledReason: t.disabled_reason || null,
            localIp: extractFieldsFromOrigin({ fields: (t.agent_config && t.agent_config.fields) || [] }).localIp,
            localPort: extractFieldsFromOrigin({ fields: (t.agent_config && t.agent_config.fields) || [] }).localPort,
          })),
          pendingCount: pending.length,
          pending: pending.slice(0, 10).map((p) => ({ id: p.id || null, name: p.name || 'Tunnel', status: p.status_msg || '' })),
          notices: notices.slice(0, 10),
        },
        error: null,
      };
    } catch (err) {
      this.agentError = err.message;
      return { linked: true, agent: null, error: err.message, agentId: state.agentId };
    }
  }

  async listTunnels() {
    const state = await this.readState();
    if (!state.secretKey) throw httpError(400, 'Link a playit account first');
    const data = await this.apiRequest('/v1/tunnels/list', {}, { key: state.secretKey, timeoutMs: 20000 });
    const list = Array.isArray(data && data.tunnels) ? data.tunnels : [];
    return list.map(normalizeTunnel).filter(Boolean);
  }

  async createTunnel(input) {
    const state = await this.readState();
    if (!state.secretKey) throw httpError(400, 'Link a playit account first');
    const settings = await readPanelSettings(this.dataDir);
    const name = validateTunnelName(input.name === undefined || input.name === '' ? settings.playit.defaultTunnelName : input.name);
    const localPort = validatePort(input.localPort, settings.playit.defaultTunnelPort);
    const localIp = validateLocalIp(input.localIp === undefined || input.localIp === '' ? settings.playit.defaultTunnelLocalIp : input.localIp);
    const portType = validateProtocol(input.portType === undefined || input.portType === '' ? settings.playit.defaultTunnelProtocol : input.portType);
    const region = String(input.region || 'global').toLowerCase();
    if (region !== 'global') throw httpError(400, 'Only the free "global" region is supported from the panel');
    const agentData = await this.verifyKey(state.secretKey);
    const agentId = agentData.agent_id;
    const body = {
      name,
      protocol: {
        type: 'raw-ports',
        details: {
          port_type: portType,
          port_count: 1,
          software_description: name,
        },
      },
      origin: {
        type: 'agent',
        data: {
          agent_id: agentId,
          config: {
            fields: [
              { name: 'local_ip', value: localIp },
              { name: 'local_port', value: String(localPort) },
            ],
          },
        },
      },
      endpoint: { type: 'region', details: { region: 'global', port: null } },
      enabled: true,
    };
    const data = await this.apiRequest('/v1/tunnels/create', body, { key: state.secretKey, timeoutMs: 25000 });
    if (!data || !data.id) throw httpError(502, 'Playit did not return the new tunnel id');
    this.agentCache = null;
    this.onActivity(`Created playit tunnel "${name}" (${portType} → ${localIp}:${localPort}).`, 'success');
    return { id: data.id, name, localIp, localPort, portType, address: '' };
  }

  async updateTunnel(idRaw, input = {}) {
    const id = validateTunnelId(idRaw);
    const state = await this.readState();
    if (!state.secretKey) throw httpError(400, 'Link a playit account first');
    const key = state.secretKey;
    const names = Object.keys(input).filter((k) => input[k] !== undefined);
    if (!names.length) throw httpError(400, 'Nothing to update');
    let updated = false;
    if (input.name !== undefined) {
      const name = validateTunnelName(input.name);
      await this.apiRequest('/tunnels/rename', { tunnel_id: id, name }, { key, timeoutMs: 15000 });
      updated = true;
    }
    if (input.localIp !== undefined || input.localPort !== undefined) {
      // Resolve existing values for a partial update.
      let current = null;
      try {
        const tunnels = await this.listTunnels();
        current = tunnels.find((t) => t.id === id) || null;
      } catch {
        current = null;
      }
      const localIp = validateLocalIp(input.localIp !== undefined ? input.localIp : (current && current.localIp) || '127.0.0.1');
      const localPort = validatePort(input.localPort !== undefined ? input.localPort : (current && current.localPort) || 25565);
      await this.apiRequest(
        '/v1/tunnels/config',
        {
          tunnel_id: id,
          new_agent_id: null,
          new_config: {
            fields: [
              { name: 'local_ip', value: localIp },
              { name: 'local_port', value: String(localPort) },
            ],
          },
        },
        { key, timeoutMs: 20000 }
      );
      updated = true;
    }
    if (input.enabled !== undefined) {
      const enabled = Boolean(input.enabled);
      await this.apiRequest('/tunnels/enable', { tunnel_id: id, enabled }, { key, timeoutMs: 15000 });
      updated = true;
    }
    if (!updated) throw httpError(400, 'Nothing to update');
    this.agentCache = null;
    return { id, updated: true };
  }

  async setTunnelEnabled(idRaw, enabled) {
    const id = validateTunnelId(idRaw);
    const state = await this.readState();
    if (!state.secretKey) throw httpError(400, 'Link a playit account first');
    await this.apiRequest('/tunnels/enable', { tunnel_id: id, enabled: Boolean(enabled) }, { key: state.secretKey, timeoutMs: 15000 });
    this.agentCache = null;
    return { id, enabled: Boolean(enabled) };
  }

  async deleteTunnel(idRaw) {
    const id = validateTunnelId(idRaw);
    const state = await this.readState();
    if (!state.secretKey) throw httpError(400, 'Link a playit account first');
    await this.apiRequest('/tunnels/delete', { tunnel_id: id }, { key: state.secretKey, timeoutMs: 15000 });
    this.agentCache = null;
    this.onActivity('Deleted playit tunnel.', 'info');
    return { deleted: id };
  }

  async getRouting() {
    const state = await this.readState();
    if (!state.secretKey) throw httpError(400, 'Link a playit account first');
    const agentData = await this.fetchAgentData(state.secretKey, { force: true });
    try {
      const routing = await this.apiRequest('/agents/routing/get', { agent_id: agentData.agent_id }, { key: state.secretKey, timeoutMs: 15000 });
      return { routing: { agentId: routing.agent_id || agentData.agent_id, targets4: routing.targets4 || [], targets6: routing.targets6 || [], disableIp6: Boolean(routing.disable_ip6) } };
    } catch (err) {
      return { routing: null, error: err.message };
    }
  }

  async setRouting({ disableIp6 = false, automatic = true } = {}) {
    const state = await this.readState();
    if (!state.secretKey) throw httpError(400, 'Link a playit account first');
    const agentData = await this.fetchAgentData(state.secretKey, { force: true });
    if (!automatic) throw httpError(400, 'Only automatic routing is supported from the panel');
    await this.apiRequest('/agents/routing/set', {
      agent_id: agentData.agent_id,
      routing: { type: 'Automatic' },
      disable_ip6: Boolean(disableIp6),
    }, { key: state.secretKey, timeoutMs: 15000 });
    return { ok: true, disableIp6: Boolean(disableIp6) };
  }

  // ---------------- Combined public status ----------------

  async getStatus({ refreshAgent = false } = {}) {
    const state = await this.readState();
    const settings = await readPanelSettings(this.dataDir);
    const linked = Boolean(state.secretKey);
    let keyHint = '';
    if (linked && state.secretKey.length >= 4) keyHint = `••••••••${state.secretKey.slice(-4)}`;
    const [container, agentInfo] = await Promise.all([
      this.containerStatus(),
      linked ? this.getAgentInfo({ force: refreshAgent }) : Promise.resolve({ linked: false, agent: null, error: null }),
    ]);
    let tunnels = [];
    let tunnelsError = null;
    if (linked) {
      try {
        tunnels = await this.listTunnels();
      } catch (err) {
        tunnelsError = err.message;
      }
    }
    let routing = null;
    let routingError = null;
    if (linked && agentInfo.agent && agentInfo.agent.permissions.hasPremium) {
      try {
        const r = await this.getRouting();
        routing = r.routing;
        routingError = r.error || null;
      } catch (err) {
        routingError = err.message;
      }
    }
    return {
      linked,
      keyHint,
      linkedAt: state.linkedAt,
      agentId: (agentInfo.agent && agentInfo.agent.id) || state.agentId || null,
      agent: agentInfo.agent,
      agentError: agentInfo.error || null,
      link: this.linkState(),
      linkActive: Boolean(this.pendingLink),
      container,
      tunnels,
      tunnelsError,
      routing,
      routingError,
      settings: settings.playit,
      image: this.image,
      apiBase: this.apiBase.replace(/^https?:\/\//, ''),
      lastError: this.lastError || null,
      afterLinkRunning: Boolean(this._afterLinkRunning),
      apiVersion: PLAYIT_VERSION_TEXT,
    };
  }
}

module.exports = {
  PlayitManager,
  PlayitApiError,
  humanizePlayitError,
  normalizeTunnel,
  normalizeAddresses,
  PLAYIT_VERSION_TEXT,
};
