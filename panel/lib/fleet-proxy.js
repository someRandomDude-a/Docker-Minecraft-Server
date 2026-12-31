'use strict';

/**
 * Secure fleet proxy for managing sibling Obsidian Panel containers inside a
 * single unified UI.
 *
 * - Only proxies to validated containers labelled `mcpanel.pair` discovered
 *   through the Docker API (never arbitrary user-supplied URLs — zero SSRF).
 * - Keeps sibling session cookies & CSRF tokens strictly in memory, keyed by
 *   the hub browser session ID.
 * - Supports optional zero-prompt SSO across fleet containers via a shared
 *   `PANEL_FLEET_KEY` (>= 24 chars) checked with constant-time comparison.
 *   Containers without a matching key cleanly prompt for their panel login.
 * - Streams JSON, SSE (`text/event-stream`), binary downloads (backups,
 *   snapshots, skins), and archive uploads transparently.
 */

const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { httpError, safeEqual } = require('./util');

const ALLOWED_PREFIXES = [
  '/api/status',
  '/api/logs',
  '/api/events',
  '/api/metrics',
  '/api/addons',
  '/api/network/',
  '/api/server/',
  '/api/players',
  '/api/mods',
  '/api/modrinth/',
  '/api/versions/',
  '/api/backups',
  '/api/snapshots',
  '/api/storage',
  '/api/settings',
  '/api/import',
  '/api/jobs/',
  '/api/playit',
  '/api/assets/',
  '/api/console/',
  '/api/files',
  '/api/resources',
];

function isAllowedRemotePath(pathname) {
  return ALLOWED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
}

function getFleetKey() {
  const raw = String(process.env.PANEL_FLEET_KEY || '').trim();
  return raw.length >= 24 ? raw : '';
}

function verifyFleetKeyHeader(req) {
  const expected = getFleetKey();
  if (!expected) return false;
  const provided = String(req.headers['x-fleet-key'] || '').trim();
  if (!provided || provided.length < 24) return false;
  return safeEqual(provided, expected);
}

class FleetProxy {
  constructor() {
    // sessionId -> Map<pairId, { cookie, csrf, baseUrl, username, connectedAt }>
    this.sessions = new Map();
  }

  _bucket(sessionId) {
    const key = String(sessionId || 'default');
    let map = this.sessions.get(key);
    if (!map) {
      map = new Map();
      this.sessions.set(key, map);
    }
    return map;
  }

  getSession(sessionId, pairId) {
    const map = this.sessions.get(String(sessionId || 'default'));
    return map ? map.get(pairId) || null : null;
  }

  clearSession(sessionId, pairId) {
    const map = this.sessions.get(String(sessionId || 'default'));
    if (!map) return;
    if (pairId) map.delete(pairId);
    else this.sessions.delete(String(sessionId || 'default'));
  }

  hashSessionKey(session) {
    const raw = (session && session.token) || (session && session.csrf) || 'anon';
    return crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 24);
  }

  async _fetchJson(baseUrl, apiPath, opts = {}) {
    const targetUrl = new URL(apiPath, baseUrl);
    const bodyStr = opts.body !== undefined ? JSON.stringify(opts.body) : null;
    const mod = targetUrl.protocol === 'https:' ? https : http;
    return new Promise((resolve, reject) => {
      const headers = {
        Accept: 'application/json',
        ...(opts.headers || {}),
      };
      if (bodyStr !== null) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(bodyStr);
      }
      const req = mod.request(targetUrl, {
        method: opts.method || 'GET',
        headers,
        timeout: opts.timeoutMs || 10000,
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let data = null;
          try { data = JSON.parse(text); } catch { data = null; }
          const setCookies = res.headers['set-cookie'] || [];
          const cookie = setCookies.length ? String(setCookies[0]).split(';')[0] : '';
          resolve({ status: res.statusCode || 500, data, text, cookie });
        });
      });
      req.on('timeout', () => { req.destroy(new Error('Remote server timed out')); });
      req.on('error', reject);
      if (bodyStr !== null) req.write(bodyStr);
      req.end();
    });
  }

  // Synchronous check of whether a valid cached session exists (does not hit network).
  peekSession(sessionId, target) {
    if (!target || !target.running) return { connected: false, connectionState: 'offline', sso: false, addons: [] };
    const existing = this.getSession(sessionId, target.pairId);
    if (existing && existing.baseUrl === target.baseUrl) {
      return {
        connected: true,
        connectionState: 'connected',
        sso: Boolean(existing.sso),
        username: existing.username || 'admin',
        addons: Array.isArray(existing.addons) ? existing.addons : [],
      };
    }
    return { connected: false, connectionState: 'auth_required', sso: false, addons: [] };
  }

  async fetchRemoteAddons(baseUrl, cookie) {
    try {
      const res = await this._fetchJson(baseUrl, '/api/addons', {
        method: 'GET',
        headers: { Cookie: cookie },
        timeoutMs: 4000,
      });
      if (res.status === 200 && res.data && Array.isArray(res.data.addons)) {
        return res.data.addons;
      }
    } catch {
      /* ignore */
    }
    return [];
  }

  async trySso(sessionKey, target) {
    const key = getFleetKey();
    if (!key || !target.baseUrl || !target.running) return null;
    try {
      const res = await this._fetchJson(target.baseUrl, '/api/fleet/sso', {
        method: 'POST',
        headers: { 'X-Fleet-Key': key },
        body: {},
        timeoutMs: 4000,
      });
      if (res.status === 200 && res.cookie && res.data && res.data.csrf) {
        const addons = await this.fetchRemoteAddons(target.baseUrl, res.cookie);
        const rec = {
          cookie: res.cookie,
          csrf: res.data.csrf,
          username: res.data.username || 'admin',
          baseUrl: target.baseUrl,
          connectedAt: Date.now(),
          sso: true,
          addons,
        };
        this._bucket(sessionKey).set(target.pairId, rec);
        return rec;
      }
    } catch {
      /* sibling may not share fleet key or may be booting */
    }
    return null;
  }

  async ensureSession(sessionKey, target) {
    if (!target.running) throw httpError(503, `Server "${target.defaultName}" container is stopped.`);
    if (!target.baseUrl) throw httpError(502, `No reachable internal address for "${target.defaultName}".`);
    const existing = this.getSession(sessionKey, target.pairId);
    if (existing && existing.baseUrl === target.baseUrl) return existing;
    const sso = await this.trySso(sessionKey, target);
    if (sso) return sso;
    return null;
  }

  async loginRemote(sessionKey, target, username, password) {
    if (!target.running) throw httpError(503, `Server "${target.defaultName}" container is stopped.`);
    if (!target.baseUrl) throw httpError(502, `No reachable internal address for "${target.defaultName}".`);
    const res = await this._fetchJson(target.baseUrl, '/api/login', {
      method: 'POST',
      body: { username: String(username || 'admin'), password: String(password || '') },
      timeoutMs: 10000,
    });
    if (res.status !== 200 || !res.cookie || !res.data || !res.data.csrf) {
      const msg = (res.data && res.data.error) || `Sign in failed (HTTP ${res.status})`;
      throw httpError(res.status >= 400 && res.status < 500 ? res.status : 401, msg);
    }
    const addons = Array.isArray(res.data.addons)
      ? res.data.addons
      : await this.fetchRemoteAddons(target.baseUrl, res.cookie);
    const rec = {
      cookie: res.cookie,
      csrf: res.data.csrf,
      username: res.data.username || username || 'admin',
      baseUrl: target.baseUrl,
      connectedAt: Date.now(),
      sso: false,
      addons,
    };
    this._bucket(sessionKey).set(target.pairId, rec);
    return rec;
  }

  async proxyRequest(req, res, sessionKey, target, remotePathWithQuery) {
    const parsedRemote = new URL(remotePathWithQuery, 'http://localhost');
    if (!isAllowedRemotePath(parsedRemote.pathname)) {
      throw httpError(404, 'Endpoint is not available for remote fleet proxy');
    }

    let remoteSession = await this.ensureSession(sessionKey, target);
    if (!remoteSession) {
      const err = httpError(401, `Sign in to "${target.defaultName}" to manage it.`);
      err.fleetAuthRequired = true;
      throw err;
    }

    const doProxy = (sess) => new Promise((resolve, reject) => {
      const targetUrl = new URL(remotePathWithQuery, target.baseUrl);
      const mod = targetUrl.protocol === 'https:' ? https : http;
      const isMutating = !['GET', 'HEAD'].includes(req.method.toUpperCase());
      const headers = {
        Cookie: sess.cookie,
        Accept: req.headers.accept || '*/*',
      };
      if (isMutating) headers['X-CSRF-Token'] = sess.csrf;
      if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'];
      if (req.headers['content-length']) headers['Content-Length'] = req.headers['content-length'];

      const proxyReq = mod.request(targetUrl, {
        method: req.method,
        headers,
        timeout: parsedRemote.pathname === '/api/events' ? 0 : 120000,
      }, (proxyRes) => {
        const status = proxyRes.statusCode || 502;
        if (status === 401 && parsedRemote.pathname !== '/api/events') {
          proxyRes.resume();
          return resolve({ authExpired: true });
        }
        const outHeaders = {};
        for (const h of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'x-accel-buffering']) {
          if (proxyRes.headers[h] !== undefined) outHeaders[h] = proxyRes.headers[h];
        }
        if (parsedRemote.pathname === '/api/events') {
          outHeaders.Connection = 'keep-alive';
          outHeaders['Cache-Control'] = 'no-cache, no-transform';
        }
        res.writeHead(status, outHeaders);
        proxyRes.pipe(res);
        proxyRes.on('error', () => { try { res.destroy(); } catch { /* ignore */ } });
        req.on('close', () => { try { proxyReq.destroy(); } catch { /* ignore */ } });
        resolve({ authExpired: false });
      });

      proxyReq.on('error', reject);
      proxyReq.on('timeout', () => { proxyReq.destroy(new Error('Remote server request timed out')); });

      if (isMutating) req.pipe(proxyReq);
      else proxyReq.end();
    });

    let result = await doProxy(remoteSession);
    if (result && result.authExpired) {
      this.clearSession(sessionKey, target.pairId);
      // Try automatic SSO refresh once before asking the user to sign in again.
      const refreshed = await this.trySso(sessionKey, target);
      if (refreshed) {
        result = await doProxy(refreshed);
        if (!result.authExpired) return;
      }
      if (!res.writableEnded) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ error: `Session expired for "${target.defaultName}". Sign in again.`, fleetAuthRequired: true }));
      }
    }
  }
}

module.exports = { FleetProxy, verifyFleetKeyHeader, getFleetKey };
