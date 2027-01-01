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
const { fetchJson } = require('../../lib/net');
const { httpError, ensureDir, readJson, writeJson, AsyncLock, safeEqual } = require('../../lib/util');
const docker = require('../../lib/docker');
const { readPanelSettings } = require('../../lib/storage');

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
  NotAllowedWithReadOnly: 'This linked playit agent is read-only, so its tunnels cannot be changed from the panel. Manage them at playit.gg, or unlink and use "Link playit account" to create a self-managed agent.',
  AgentNotSelfManaged: 'This linked playit agent is assignable (not self-managed), so its tunnels cannot be changed from the panel. Manage them at playit.gg or relink with a self-managed agent.',
  SelfManagedAgentCanOnlyAffectSelf: 'A self-managed playit agent can only change its own tunnels.',
  ScopeNotAllowed: 'This playit agent key does not have permission for that operation.',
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

function validateAccountId(id) {
  if (typeof id !== 'string' || !/^acct_[A-Za-z0-9_-]{6,40}$/.test(id)) {
    throw httpError(400, 'Invalid playit account id');
  }
  return id;
}

function validateAccountLabel(raw, fallback = 'Playit Account') {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return s || fallback;
}

function newAccountId() {
  return `acct_${crypto.randomBytes(6).toString('hex')}`;
}

function maskKey(secretKey) {
  return secretKey && secretKey.length >= 4 ? `••••••••${secretKey.slice(-4)}` : '';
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
    this.stateLock = new AsyncLock();
    this.networkLock = new AsyncLock();
    this.accountLock = new AsyncLock();
    this.pendingLink = null;
    this.linkPolling = null;
    this.lastError = null;
    this.agentCache = null;
    this.agentCaches = new Map();
    this.agentError = null;
    this._afterLinkRunning = null;
    this._autoStartTimer = null;
  }

  async init() {
    await ensureDir(this.dataDir);
    await this.stateLock.run(async () => {
      const state = await this.readState();
      // Migrate an existing playit agent key from the legacy SECRET_KEY env var.
      if (!state.accounts.length) {
        const envKey = String(process.env.SECRET_KEY || '').trim();
        if (envKey && envKey !== 'YOUR_PLAYIT_SECRET_KEY' && /^[A-Za-z0-9_-]{20,256}$/.test(envKey)) {
          const acct = {
            id: newAccountId(),
            label: 'Imported (env)',
            secretKey: envKey,
            agentId: null,
            agentName: null,
            linkedAt: new Date().toISOString(),
            source: 'env',
            isSelfManaged: null,
            hasPremium: false,
            accountStatus: null,
          };
          await this.writeState({ ...state, activeAccountId: acct.id, accounts: [acct] });
        }
      }
    });
  }

  _normalizeState(raw) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    let accounts = [];
    if (Array.isArray(obj.accounts)) {
      for (const a of obj.accounts) {
        if (!a || typeof a !== 'object' || typeof a.secretKey !== 'string' || !a.secretKey) continue;
        const id = typeof a.id === 'string' && /^acct_[A-Za-z0-9_-]{6,40}$/.test(a.id) ? a.id : newAccountId();
        accounts.push({
          id,
          label: validateAccountLabel(a.label, a.agentName || (a.agentId ? `Agent ${String(a.agentId).slice(0, 8)}` : 'Playit Account')),
          secretKey: a.secretKey,
          agentId: a.agentId || null,
          agentName: a.agentName || null,
          linkedAt: a.linkedAt || null,
          source: ['claim', 'manual', 'env'].includes(a.source) ? a.source : 'manual',
          isSelfManaged: typeof a.isSelfManaged === 'boolean' ? a.isSelfManaged : null,
          hasPremium: Boolean(a.hasPremium),
          accountStatus: a.accountStatus || null,
        });
      }
    } else if (typeof obj.secretKey === 'string' && obj.secretKey) {
      // Seamless deterministic migration from v1 single-account schema.
      const id = `acct_${crypto.createHash('sha256').update(obj.secretKey).digest('hex').slice(0, 12)}`;
      accounts.push({
        id,
        label: validateAccountLabel(obj.agentName || (obj.agentId ? `Agent ${String(obj.agentId).slice(0, 8)}` : 'Primary account')),
        secretKey: obj.secretKey,
        agentId: obj.agentId || null,
        agentName: obj.agentName || null,
        linkedAt: obj.linkedAt || new Date().toISOString(),
        source: 'manual',
        isSelfManaged: null,
        hasPremium: false,
        accountStatus: null,
      });
    }
    let activeAccountId = typeof obj.activeAccountId === 'string' ? obj.activeAccountId : null;
    if (activeAccountId && !accounts.some((a) => a.id === activeAccountId)) activeAccountId = null;
    if (!activeAccountId && !Array.isArray(obj.accounts) && accounts.length) activeAccountId = accounts[0].id;
    const active = accounts.find((a) => a.id === activeAccountId) || null;
    return {
      version: 2,
      activeAccountId,
      accounts,
      internalIp: typeof obj.internalIp === 'string' && /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(obj.internalIp.trim()) ? obj.internalIp.trim() : null,
      // Legacy top-level mirror fields kept in sync for internal/older readers.
      secretKey: active ? active.secretKey : '',
      linkedAt: active ? active.linkedAt : null,
      agentId: active ? active.agentId : null,
      agentName: active ? active.agentName : null,
      updatedAt: obj.updatedAt || null,
    };
  }

  async readState() {
    const raw = await readJson(this.stateFile, null).catch(() => null);
    return this._normalizeState(raw);
  }

  async writeState(state) {
    await ensureDir(this.dataDir);
    const normalized = this._normalizeState(state);
    const out = {
      version: 2,
      activeAccountId: normalized.activeAccountId || null,
      accounts: normalized.accounts,
      internalIp: normalized.internalIp || null,
      // Keep v1 fields mirrored so downgrades / external checks stay sane.
      secretKey: normalized.secretKey || '',
      linkedAt: normalized.linkedAt || null,
      agentId: normalized.agentId || null,
      agentName: normalized.agentName || null,
      updatedAt: new Date().toISOString(),
    };
    await writeJson(this.stateFile, out, 0o600);
    return out;
  }

  _getAccount(state, accountId) {
    if (!accountId) {
      return state.accounts.find((a) => a.id === state.activeAccountId) || null;
    }
    return state.accounts.find((a) => a.id === accountId) || null;
  }

  async getState() {
    return this.readState();
  }

  async saveKey(secretKey, agentData, opts = {}) {
    return this.stateLock.run(async () => {
      const state = await this.readState();
      const label = opts.label ? validateAccountLabel(opts.label) : null;
      const source = opts.source || 'manual';
      const perms = (agentData && agentData.permissions) || {};
      const agentId = (agentData && agentData.agent_id) || null;
      const existing = opts.upgradeAccountId
        ? state.accounts.find((a) => a.id === opts.upgradeAccountId)
        : state.accounts.find((a) => safeEqual(a.secretKey, secretKey) || (agentId && a.agentId === agentId));
      let account;
      if (existing) {
        if (opts.upgradeAccountId && existing.agentId && agentId && existing.agentId !== agentId) {
          existing.upgradedFromAgentId = existing.agentId;
        }
        existing.secretKey = secretKey;
        existing.agentId = agentId || existing.agentId;
        existing.agentName = (agentData && agentData.name) || existing.agentName;
        if (label) existing.label = label;
        if (opts.upgradeAccountId) existing.source = source;
        if (typeof perms.is_self_managed === 'boolean') existing.isSelfManaged = perms.is_self_managed;
        if (typeof perms.has_premium === 'boolean') existing.hasPremium = perms.has_premium;
        if (perms.account_status) existing.accountStatus = perms.account_status;
        // Remove any duplicate entry that shares the new secret key/agentId.
        if (opts.upgradeAccountId) {
          state.accounts = state.accounts.filter((a) => a.id === existing.id || (!safeEqual(a.secretKey, secretKey) && (!agentId || a.agentId !== agentId)));
        }
        account = existing;
      } else {
        account = {
          id: newAccountId(),
          label: label || validateAccountLabel((agentData && agentData.name) || (agentId ? `Agent ${String(agentId).slice(0, 8)}` : `Playit Account ${state.accounts.length + 1}`)),
          secretKey,
          agentId,
          agentName: (agentData && agentData.name) || null,
          linkedAt: new Date().toISOString(),
          source,
          isSelfManaged: typeof perms.is_self_managed === 'boolean' ? perms.is_self_managed : null,
          hasPremium: Boolean(perms.has_premium),
          accountStatus: perms.account_status || null,
        };
        state.accounts.push(account);
      }
      const attach = opts.attach !== false;
      if (attach || !state.activeAccountId) {
        state.activeAccountId = account.id;
      }
      if (agentData) {
        const cacheEntry = { data: agentData, expires: Date.now() + AGENT_CACHE_MS };
        this.agentCaches.set(account.id, cacheEntry);
        if (state.activeAccountId === account.id) this.agentCache = cacheEntry;
      }
      this.agentError = null;
      await this.writeState(state);
      return account;
    });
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

  async fetchAgentData(secretKey, { force = false, cacheKey = null } = {}) {
    const key = secretKey || (await this.readState()).secretKey;
    if (!key) return null;
    if (cacheKey) {
      const hit = this.agentCaches.get(cacheKey);
      if (!force && hit && hit.expires > Date.now()) return hit.data;
    } else if (!force && this.agentCache && this.agentCache.expires > Date.now()) {
      return this.agentCache.data;
    }
    const data = await this.apiRequest('/v1/agents/rundata', {}, { key, timeoutMs: 15000 });
    const entry = { data, expires: Date.now() + AGENT_CACHE_MS };
    if (cacheKey) this.agentCaches.set(cacheKey, entry);
    else this.agentCache = entry;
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
    const ctx = await this.getPairContext();
    if (!ctx.canManage) throw httpError(503, ctx.reason || 'Docker container management is unavailable');

    return this.containerLock.run(async () => {
      // Re-read state INSIDE containerLock so concurrent account switches never use a stale SECRET_KEY
      const state = await this.readState();
      if (!state.secretKey) throw httpError(400, 'Link a playit account or save a secret key first');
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
            SecurityOpt: ['no-new-privileges:true'],
            PidsLimit: 128,
            Memory: 256 * 1024 * 1024,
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
      label: p.label || null,
      attach: p.attach !== false,
      upgradeAccountId: p.upgradeAccountId || null,
      status: p.status,
      error: p.error || null,
      createdAt: p.createdAt,
      expiresAt: p.expiresAt,
    };
  }

  async startLink(opts = {}) {
    const code = crypto.randomBytes(5).toString('hex');
    let label = opts.label ? validateAccountLabel(opts.label) : null;
    let attach = opts.attach !== false;
    let upgradeAccountId = null;
    if (opts.upgradeAccountId) {
      upgradeAccountId = validateAccountId(opts.upgradeAccountId);
      const state = await this.readState();
      const target = state.accounts.find((a) => a.id === upgradeAccountId);
      if (!target) throw httpError(404, 'Playit account to upgrade was not found');
      if (!label) label = target.label;
      if (opts.attach === undefined) attach = state.activeAccountId === target.id;
    }
    const pendingObj = {
      code,
      label,
      attach,
      upgradeAccountId,
      link: `https://playit.gg/claim/${code}`,
      status: 'WaitingForUserVisit',
      error: null,
      createdAt: Date.now(),
      expiresAt: Date.now() + CLAIM_TTL_MS,
    };
    this.pendingLink = pendingObj;
    // Prime the claim so the code is registered with playit. Failure here can be retried by polling.
    try {
      await this.claimSetup(code);
    } catch (err) {
      // Only update status if this pending link is still active (not cancelled/replaced).
      if (this.pendingLink === pendingObj && err instanceof PlayitApiError) {
        pendingObj.status = 'error';
        pendingObj.error = err.message;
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
    if (this.linkPolling && this._linkPollingTarget === this.pendingLink) return this.linkPolling;
    const target = this.pendingLink;
    this._linkPollingTarget = target;
    const p = this._pollLinkOnce().finally(() => {
      if (this.linkPolling === p) {
        this.linkPolling = null;
        this._linkPollingTarget = null;
      }
    });
    this.linkPolling = p;
    return p;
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
      if (this.pendingLink !== pending) return this.linkState();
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
        if (this.pendingLink !== pending) return this.linkState();
        const secretKey = validateSecretKey(exchanged && exchanged.secret_key);
        let agentData = null;
        try {
          agentData = await this.verifyKey(secretKey);
        } catch (err) {
          // Some accounts need a moment for a fresh key to become active.
          await new Promise((resolve) => setTimeout(resolve, 1200));
          agentData = await this.verifyKey(secretKey);
        }
        if (this.pendingLink !== pending) return this.linkState();
        const saved = await this.saveKey(secretKey, agentData, {
          label: pending.label,
          source: 'claim',
          attach: pending.attach !== false,
          upgradeAccountId: pending.upgradeAccountId || null,
        });
        const shouldAttach = pending.attach !== false;
        const upgraded = Boolean(pending.upgradeAccountId);
        if (this.pendingLink === pending) this.pendingLink = null;
        if (shouldAttach) this._kickAfterLink();
        this.onActivity(upgraded ? `Playit account "${saved.label}" upgraded to self-managed.` : `Playit account "${saved.label}" linked.`, 'success');
        return { status: 'linked', accountId: saved.id, upgraded, link: null, error: null };
      }
      if (statusData === 'UserRejected') {
        pending.error = 'The link request was rejected on playit.gg. Start linking again.';
        pending.status = 'UserRejected';
      }
      return this.linkState();
    } catch (err) {
      if (this.pendingLink === pending && err instanceof PlayitApiError) {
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
    // Never auto-create tunnels on link: compare against our server config so existing
    // tunnels can be imported/attached directly.
    try {
      const tunnels = await this.listTunnels();
      const matches = await this.compareTunnelsWithServer(tunnels);
      if (matches.directMatch) {
        this.onActivity(`Found matching existing Playit tunnel "${matches.directMatch.name || matches.directMatch.address}" — ready to use directly.`, 'success');
      } else if (tunnels.length > 0) {
        this.onActivity(`Linked account has ${tunnels.length} existing tunnel${tunnels.length === 1 ? '' : 's'}. Review and attach one in Network.`, 'info');
      } else {
        this.onActivity('Linked Playit account has no tunnels yet. Create or attach one when ready.', 'info');
      }
    } catch (err) {
      this.lastError = `Could not inspect playit tunnels: ${err.message}`;
    }
    if (settings.playit.autoStartAgent) {
      try {
        this.onActivity('Starting playit agent container…', 'info');
        await this.startAgent({ pull: settings.playit.pullImageOnStart });
        this.lastError = null;
      } catch (err) {
        this.lastError = `Playit agent container: ${err.message}`;
      }
    }
    // Refresh tunnel cache so addresses show up as soon as playit assigns them.
    this.agentCache = null;
    this.agentCaches.clear();
    setTimeout(() => {
      this.agentCache = null;
      this.agentCaches.clear();
    }, 4000).unref?.();
  }

  async readLocalGamePort() {
    try {
      const propsText = await require('fs').promises.readFile(path.join(this.serverDir, 'server.properties'), 'utf8');
      const m = propsText.match(/^\s*server-port\s*[=:]\s*(\d+)\s*$/m);
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= 65535) return Number(m[1]);
    } catch {
      /* default */
    }
    return 25565;
  }

  async compareTunnelsWithServer(tunnels = []) {
    const gamePort = await this.readLocalGamePort();
    const state = await this.readState();
    const internalIp = state.internalIp || null;
    const directMatches = [];
    const importable = [];
    for (const t of Array.isArray(tunnels) ? tunnels : []) {
      const tPort = Number(t.localPort || (t.config && t.config.local_port) || 0);
      const tIp = String(t.localIp || (t.config && t.config.local_ip) || '127.0.0.1').trim();
      const portMatches = tPort === gamePort;
      const ipMatchesLocal = tIp === '127.0.0.1' || tIp === '0.0.0.0' || tIp === 'localhost';
      const ipMatchesInternal = Boolean(internalIp && tIp === internalIp);
      const item = {
        ...t,
        matchReason: portMatches && (ipMatchesLocal || ipMatchesInternal)
          ? 'Already points at this server'
          : portMatches
            ? `Matches port ${gamePort} (IP: ${tIp})`
            : `Points at ${tIp}:${tPort || '?'}`,
        worksDirectly: Boolean(portMatches && (ipMatchesLocal || ipMatchesInternal)),
      };
      if (item.worksDirectly) directMatches.push(item);
      else importable.push(item);
    }
    return {
      gamePort,
      internalIp,
      directMatch: directMatches[0] || null,
      directMatches,
      importable,
    };
  }

  async ensureSharedNetworkInfo(accountId) {
    return this.networkLock.run(async () => {
      const netName = process.env.PANEL_INTERNAL_NETWORK || 'mcpanel-playit-net';
      const netState = await docker.ensureNetwork(netName, {
        internal: true,
        labels: { 'mcpanel.managed': 'true', 'mcpanel.role': 'playit-network' },
      }).catch(() => ({ available: false }));
      if (!netState || !netState.available) {
        return { supported: false, netName: null, subnet: null, gateway: null, serverIp: null };
      }

      const subnet = netState.subnet || null;
      const gateway = netState.gateway || null;
      const state = await this.readState();
      const self = await docker.getSelfContainer().catch(() => null);
      let serverIp = state.internalIp || null;

      if (self && self.Id) {
        const nets = (self.NetworkSettings && self.NetworkSettings.Networks) || {};
        if (nets[netName] && nets[netName].IPAddress) {
          serverIp = nets[netName].IPAddress;
        } else {
          // Validate any stored override actually belongs to the dynamically allocated subnet
          if (serverIp && subnet && !docker.ipInSubnet(serverIp, subnet)) {
            serverIp = null;
          }
          if (!serverIp && subnet) {
            const containersMap = (netState.data && netState.data.Containers) || {};
            serverIp = docker.pickFreeIpInSubnet(subnet, gateway, containersMap);
          }
          // Connect with chosen static IP (or let Docker assign one if subnet info unavailable)
          await docker.connectContainerToNetwork(netName, self.Id, serverIp ? { ipv4Address: serverIp } : {}).catch(async () => {
            // Retry with auto-assigned IP on race/conflict
            await docker.connectContainerToNetwork(netName, self.Id, {}).catch(() => {});
          });
          const refreshed = await docker.inspectContainer(self.Id).catch(() => null);
          const assigned = refreshed && refreshed.found && refreshed.data.NetworkSettings && refreshed.data.NetworkSettings.Networks && refreshed.data.NetworkSettings.Networks[netName];
          if (assigned && assigned.IPAddress) serverIp = assigned.IPAddress;
        }
        if (serverIp && serverIp !== state.internalIp) {
          await this.stateLock.run(async () => {
            const latest = await this.readState();
            if (latest.internalIp !== serverIp) {
              latest.internalIp = serverIp;
              await this.writeState(latest);
            }
          }).catch(() => {});
        }
      }
      return { supported: true, netName, subnet, gateway, serverIp, accountId };
    });
  }

  async setInternalIp(ipRaw) {
    const ip = String(ipRaw || '').trim();
    if (ip && !/^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(ip)) {
      throw httpError(400, 'Enter a valid IPv4 address');
    }
    return this.networkLock.run(async () => {
      const netName = process.env.PANEL_INTERNAL_NETWORK || 'mcpanel-playit-net';
      const netState = await docker.ensureNetwork(netName, {
        internal: true,
        labels: { 'mcpanel.managed': 'true', 'mcpanel.role': 'playit-network' },
      }).catch(() => ({ available: false }));
      if (!netState.available) {
        throw httpError(503, 'Docker network management is unavailable; cannot change internal IP');
      }
      if (ip && netState.subnet && !docker.ipInSubnet(ip, netState.subnet)) {
        throw httpError(400, `IP ${ip} must be inside the active network subnet (${netState.subnet})`);
      }
      const self = await docker.getSelfContainer().catch(() => null);
      let assignedIp = ip || null;
      if (self && self.Id) {
        // Capture live IP on netName BEFORE disconnecting for accurate rollback
        const curNets = (self.NetworkSettings && self.NetworkSettings.Networks) || {};
        const prevLiveIp = (curNets[netName] && curNets[netName].IPAddress) || null;
        await docker.disconnectContainerFromNetwork(netName, self.Id, true).catch(() => {});
        try {
          await docker.connectContainerToNetwork(netName, self.Id, ip ? { ipv4Address: ip } : {});
        } catch (err) {
          // Attempt rollback reconnect so container isn't left stranded off the internal network
          await docker.connectContainerToNetwork(netName, self.Id, prevLiveIp ? { ipv4Address: prevLiveIp } : {}).catch(() => {});
          throw httpError(409, `Could not assign IP ${ip || 'auto'}: ${err.message}`);
        }
        const refreshed = await docker.inspectContainer(self.Id).catch(() => null);
        const netCfg = refreshed && refreshed.found && refreshed.data.NetworkSettings && refreshed.data.NetworkSettings.Networks && refreshed.data.NetworkSettings.Networks[netName];
        if (netCfg && netCfg.IPAddress) assignedIp = netCfg.IPAddress;
      }
      await this.stateLock.run(async () => {
        const latest = await this.readState();
        latest.internalIp = assignedIp;
        await this.writeState(latest);
      });
      return { ok: true, internalIp: assignedIp, subnet: netState.subnet || null, netName };
    });
  }

  async setManualKey(rawKey, { start = true, label = null, attach = true } = {}) {
    const key = validateSecretKey(rawKey);
    const agentData = await this.verifyKey(key);
    const { prevActive, saved, changed } = await this.accountLock.run(async () => {
      const state = await this.readState();
      const prev = state.activeAccountId;
      const acct = await this.saveKey(key, agentData, { label, source: 'manual', attach });
      if (attach) this.pendingLink = null;
      return { prevActive: prev, saved: acct, changed: attach && (!prev || prev !== acct.id) };
    });
    let container = null;
    if (attach && start) {
      this._kickAfterLink();
      await Promise.race([this.waitForAfterLink(), new Promise((resolve) => setTimeout(resolve, 2500))]);
      container = await this.containerStatus().catch(() => null);
    } else {
      container = await this.containerStatus().catch(() => null);
    }
    return { linked: Boolean(attach || prevActive), accountId: saved.id, agentId: agentData.agent_id, changed, container, lastError: this.lastError };
  }

  async attachAccount(accountIdRaw, { start = true } = {}) {
    const accountId = validateAccountId(accountIdRaw);
    const account = await this.accountLock.run(async () => {
      const found = await this.stateLock.run(async () => {
        const state = await this.readState();
        const acct = state.accounts.find((a) => a.id === accountId);
        if (!acct) throw httpError(404, 'Playit account not found');
        state.activeAccountId = acct.id;
        await this.writeState(state);
        this.agentCache = this.agentCaches.get(acct.id) || null;
        this.agentError = null;
        this.lastError = null;
        return acct;
      });
      return found;
    });
    if (start) {
      this._kickAfterLink();
      await Promise.race([this.waitForAfterLink(), new Promise((resolve) => setTimeout(resolve, 2500))]);
    }
    this.onActivity(`Attached playit account "${account.label}" to this server.`, 'info');
    return { ok: true, accountId: account.id, lastError: this.lastError };
  }

  async detachAccount(accountId = null) {
    return this.accountLock.run(async () => {
      const state = await this.readState();
      const active = this._getAccount(state);
      if (accountId && (!active || active.id !== accountId)) {
        return { ok: true, detached: null, error: null };
      }
      let containerErr = null;
      try {
        await this.removeAgent();
      } catch (err) {
        containerErr = err.message;
      }
      await this.stateLock.run(async () => {
        const latest = await this.readState();
        if (!accountId || latest.activeAccountId === (active && active.id)) {
          latest.activeAccountId = null;
          await this.writeState(latest);
        }
        this.agentCache = null;
        if (active) this.agentCaches.delete(active.id);
        this.agentError = null;
        this.lastError = null;
      });
      if (active) this.onActivity(`Detached playit account "${active.label}" from this server.`, 'info');
      return { ok: true, detached: active ? active.id : null, error: containerErr };
    });
  }

  async renameAccount(accountIdRaw, labelRaw) {
    const accountId = validateAccountId(accountIdRaw);
    return this.stateLock.run(async () => {
      const state = await this.readState();
      const account = state.accounts.find((a) => a.id === accountId);
      if (!account) throw httpError(404, 'Playit account not found');
      account.label = validateAccountLabel(labelRaw, account.label);
      await this.writeState(state);
      return { ok: true, id: account.id, label: account.label };
    });
  }

  async removeAccount(accountIdRaw, { deleteTunnels = false } = {}) {
    const accountId = validateAccountId(accountIdRaw);
    return this.accountLock.run(() => this._removeAccountUnlocked(accountId, { deleteTunnels }));
  }

  async _removeAccountUnlocked(accountId, { deleteTunnels = false } = {}) {
    const state = await this.readState();
    const idx = state.accounts.findIndex((a) => a.id === accountId);
    if (idx === -1) throw httpError(404, 'Playit account not found');
    const account = state.accounts[idx];
    const wasActive = state.activeAccountId === account.id;
    let deletedTunnels = [];
    let tunnelDeleteError = null;
    if (deleteTunnels && account.secretKey) {
      try {
        const tunnels = await this.listTunnels(account.id);
        for (const t of tunnels) {
          try {
            await this.deleteTunnel(t.id, account.id);
            deletedTunnels.push(t.id);
          } catch (err) {
            tunnelDeleteError = err.message;
          }
        }
      } catch (err) {
        tunnelDeleteError = err.message;
      }
    }
    if (wasActive) {
      try {
        await this.removeAgent();
      } catch (err) {
        tunnelDeleteError = tunnelDeleteError || err.message;
      }
      this.agentCache = null;
      this.agentError = null;
      this.lastError = null;
    }
    this.agentCaches.delete(account.id);
    await this.stateLock.run(async () => {
      const latest = await this.readState();
      latest.accounts = latest.accounts.filter((a) => a.id !== account.id);
      if (latest.activeAccountId === account.id) latest.activeAccountId = null;
      await this.writeState(latest);
    });
    this.onActivity(`Removed playit account "${account.label}".`, 'info');
    return { removed: account.id, wasActive, deletedTunnels, error: tunnelDeleteError };
  }

  async unlink({ deleteTunnels = false } = {}) {
    return this.accountLock.run(async () => {
      const state = await this.readState();
      if (!state.activeAccountId) {
        this.pendingLink = null;
        return { linked: false, deletedTunnels: [], error: null };
      }
      const res = await this._removeAccountUnlocked(state.activeAccountId, { deleteTunnels });
      this.pendingLink = null;
      return { linked: false, deletedTunnels: res.deletedTunnels, error: res.error };
    });
  }

  // ---------------- Tunnels ----------------

  async getAgentInfo({ force = false, accountId = null } = {}) {
    const state = await this.readState();
    const account = this._getAccount(state, accountId);
    if (!account || !account.secretKey) return { linked: false, agent: null, error: null };
    try {
      const data = await this.fetchAgentData(account.secretKey, { force, cacheKey: account.id });
      const permissions = (data && data.permissions) || {};
      const tunnels = Array.isArray(data && data.tunnels) ? data.tunnels : [];
      const pending = Array.isArray(data && data.pending) ? data.pending : [];
      const notices = Array.isArray(data && data.notices) ? data.notices : [];
      let dirty = false;
      if (data.agent_id && data.agent_id !== account.agentId) { account.agentId = data.agent_id; dirty = true; }
      if (typeof permissions.is_self_managed === 'boolean' && account.isSelfManaged !== permissions.is_self_managed) { account.isSelfManaged = permissions.is_self_managed; dirty = true; }
      if (typeof permissions.has_premium === 'boolean' && account.hasPremium !== permissions.has_premium) { account.hasPremium = permissions.has_premium; dirty = true; }
      if (permissions.account_status && account.accountStatus !== permissions.account_status) { account.accountStatus = permissions.account_status; dirty = true; }
      if (dirty) {
        await this.stateLock.run(async () => {
          const latest = await this.readState();
          const target = latest.accounts.find((a) => a.id === account.id);
          // Skip stale response if the account's secret key was upgraded/changed mid-flight
          if (!target || !safeEqual(target.secretKey, account.secretKey)) return;
          let changed = false;
          if (data.agent_id && data.agent_id !== target.agentId) { target.agentId = data.agent_id; changed = true; }
          if (typeof permissions.is_self_managed === 'boolean' && target.isSelfManaged !== permissions.is_self_managed) { target.isSelfManaged = permissions.is_self_managed; changed = true; }
          if (typeof permissions.has_premium === 'boolean' && target.hasPremium !== permissions.has_premium) { target.hasPremium = permissions.has_premium; changed = true; }
          if (permissions.account_status && target.accountStatus !== permissions.account_status) { target.accountStatus = permissions.account_status; changed = true; }
          if (changed) await this.writeState(latest);
        }).catch(() => {});
      }
      return {
        linked: true,
        agent: {
          id: data.agent_id || account.agentId,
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
      if (!accountId || account.id === state.activeAccountId) this.agentError = err.message;
      return { linked: true, agent: null, error: err.message, agentId: account.agentId };
    }
  }

  async listTunnels(accountId = null) {
    const state = await this.readState();
    const account = this._getAccount(state, accountId);
    if (!account || !account.secretKey) throw httpError(400, 'Link a playit account first');
    const data = await this.apiRequest('/v1/tunnels/list', {}, { key: account.secretKey, timeoutMs: 20000 });
    const list = Array.isArray(data && data.tunnels) ? data.tunnels : [];
    return list.map(normalizeTunnel).filter(Boolean);
  }

  async createTunnel(input, accountId = null) {
    const state = await this.readState();
    const account = this._getAccount(state, accountId);
    if (!account || !account.secretKey) throw httpError(400, 'Link a playit account first');
    const settings = await readPanelSettings(this.dataDir);
    const name = validateTunnelName(input.name === undefined || input.name === '' ? settings.playit.defaultTunnelName : input.name);
    const localPort = validatePort(input.localPort, settings.playit.defaultTunnelPort);
    const localIp = validateLocalIp(input.localIp === undefined || input.localIp === '' ? settings.playit.defaultTunnelLocalIp : input.localIp);
    const portType = validateProtocol(input.portType === undefined || input.portType === '' ? settings.playit.defaultTunnelProtocol : input.portType);
    const region = String(input.region || 'global').toLowerCase();
    if (region !== 'global') throw httpError(400, 'Only the free "global" region is supported from the panel');
    const agentData = await this.verifyKey(account.secretKey);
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
    const data = await this.apiRequest('/v1/tunnels/create', body, { key: account.secretKey, timeoutMs: 25000 });
    if (!data || !data.id) throw httpError(502, 'Playit did not return the new tunnel id');
    this.agentCache = null;
    this.agentCaches.delete(account.id);
    this.onActivity(`Created playit tunnel "${name}" (${portType} → ${localIp}:${localPort}).`, 'success');
    return { id: data.id, name, localIp, localPort, portType, address: '', accountId: account.id };
  }

  async updateTunnel(idRaw, input = {}, accountId = null) {
    const id = validateTunnelId(idRaw);
    const state = await this.readState();
    const account = this._getAccount(state, accountId);
    if (!account || !account.secretKey) throw httpError(400, 'Link a playit account first');
    const key = account.secretKey;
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
        const tunnels = await this.listTunnels(account.id);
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
    this.agentCaches.delete(account.id);
    return { id, updated: true };
  }

  async attachTunnelToServer(accountIdRaw, tunnelIdRaw, localPortOverride = null) {
    const accountId = validateAccountId(accountIdRaw);
    const tunnelId = validateTunnelId(tunnelIdRaw);
    const state = await this.readState();
    const account = state.accounts.find((a) => a.id === accountId);
    if (!account) throw httpError(404, 'Playit account not found');
    let port = localPortOverride ? validatePort(localPortOverride, 25565) : 25565;
    if (!localPortOverride) {
      try {
        const propsText = await require('fs').promises.readFile(path.join(this.serverDir, 'server.properties'), 'utf8');
        const m = propsText.match(/^\s*server-port\s*[=:]\s*(\d+)\s*$/m);
        if (m && Number(m[1]) >= 1 && Number(m[1]) <= 65535) port = Number(m[1]);
      } catch { /* default */ }
    }
    // Ensure tunnel points to 127.0.0.1:<server-port> (if editable / self-managed).
    let tunnelUpdated = false;
    let tunnelWarning = null;
    try {
      await this.updateTunnel(tunnelId, { localIp: '127.0.0.1', localPort: port, enabled: true }, account.id);
      tunnelUpdated = true;
    } catch (err) {
      tunnelWarning = err.message;
    }
    // Attach this account's agent container to the server so traffic arrives at 127.0.0.1:<port>.
    await this.attachAccount(account.id, { start: true });
    return { ok: true, accountId: account.id, tunnelId, localIp: '127.0.0.1', localPort: port, tunnelUpdated, warning: tunnelWarning };
  }

  async setTunnelEnabled(idRaw, enabled, accountId = null) {
    const id = validateTunnelId(idRaw);
    const state = await this.readState();
    const account = this._getAccount(state, accountId);
    if (!account || !account.secretKey) throw httpError(400, 'Link a playit account first');
    await this.apiRequest('/tunnels/enable', { tunnel_id: id, enabled: Boolean(enabled) }, { key: account.secretKey, timeoutMs: 15000 });
    this.agentCache = null;
    this.agentCaches.delete(account.id);
    return { id, enabled: Boolean(enabled) };
  }

  async deleteTunnel(idRaw, accountId = null) {
    const id = validateTunnelId(idRaw);
    const state = await this.readState();
    const account = this._getAccount(state, accountId);
    if (!account || !account.secretKey) throw httpError(400, 'Link a playit account first');
    await this.apiRequest('/tunnels/delete', { tunnel_id: id }, { key: account.secretKey, timeoutMs: 15000 });
    this.agentCache = null;
    this.agentCaches.delete(account.id);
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
    const active = this._getAccount(state);
    const linked = Boolean(active && active.secretKey);
    const keyHint = active ? maskKey(active.secretKey) : '';

    const [container, ...accountInfos] = await Promise.all([
      this.containerStatus(),
      ...state.accounts.map(async (acct) => {
        const isActive = Boolean(active && acct.id === active.id);
        const [info, tunnelsResult] = await Promise.all([
          this.getAgentInfo({ force: refreshAgent, accountId: acct.id }),
          this.listTunnels(acct.id).then((tunnels) => ({ tunnels, error: null })).catch((err) => ({ tunnels: [], error: err.message })),
        ]);
        const perms = info.agent ? info.agent.permissions : null;
        return {
          id: acct.id,
          label: acct.label,
          keyHint: maskKey(acct.secretKey),
          linkedAt: acct.linkedAt,
          source: acct.source,
          isActive,
          agentId: (info.agent && info.agent.id) || acct.agentId || null,
          agent: info.agent,
          agentError: info.error || null,
          isSelfManaged: perms ? perms.isSelfManaged : acct.isSelfManaged,
          hasPremium: perms ? perms.hasPremium : acct.hasPremium,
          accountStatus: perms ? perms.accountStatus : acct.accountStatus,
          tunnels: tunnelsResult.tunnels.map((t) => ({ ...t, accountId: acct.id, accountLabel: acct.label })),
          tunnelsError: tunnelsResult.error,
        };
      }),
    ]);

    const activeInfo = accountInfos.find((a) => a.isActive) || null;
    const tunnels = activeInfo ? activeInfo.tunnels : [];
    const tunnelsError = activeInfo ? activeInfo.tunnelsError : null;
    let routing = null;
    let routingError = null;
    if (linked && activeInfo && activeInfo.agent && activeInfo.agent.permissions.hasPremium) {
      try {
        const r = await this.getRouting();
        routing = r.routing;
        routingError = r.error || null;
      } catch (err) {
        routingError = err.message;
      }
    }

    let serverPort = settings.playit.defaultTunnelPort || 25565;
    try {
      const propsText = await require('fs').promises.readFile(path.join(this.serverDir, 'server.properties'), 'utf8');
      const m = propsText.match(/^\s*server-port\s*[=:]\s*(\d+)\s*$/m);
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= 65535) serverPort = Number(m[1]);
    } catch { /* default */ }

    return {
      linked,
      activeAccountId: active ? active.id : null,
      accounts: accountInfos,
      serverPort,
      internalIp: state.internalIp || null,
      keyHint,
      linkedAt: active ? active.linkedAt : null,
      agentId: activeInfo ? activeInfo.agentId : null,
      agent: activeInfo ? activeInfo.agent : null,
      agentError: activeInfo ? activeInfo.agentError : null,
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
