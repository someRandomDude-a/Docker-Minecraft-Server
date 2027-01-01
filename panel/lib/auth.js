'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { ensureDir, readJson, writeJson, atomicWrite, safeEqual, httpError } = require('./util');

const COOKIE_PREFIX = 'mcpanel_sess_';
const LEGACY_COOKIE_NAME = 'mcpanel_session';
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_BLOCK_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

function deriveCookieName(instanceId) {
  const hash = crypto.createHash('sha256').update(String(instanceId || 'default')).digest('hex').slice(0, 12);
  return `${COOKIE_PREFIX}${hash}`;
}

function parseCookies(header) {
  const out = Object.create(null);
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k || Object.prototype.hasOwnProperty.call(out, k)) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

let _activeScrypt = 0;
const _scryptQueue = [];
function scryptAsync(password, salt) {
  return new Promise((resolve, reject) => {
    const run = () => {
      _activeScrypt += 1;
      crypto.scrypt(String(password), salt, 64, SCRYPT, (err, key) => {
        _activeScrypt -= 1;
        const next = _scryptQueue.shift();
        if (next) next();
        if (err) reject(err);
        else resolve(key);
      });
    };
    if (_activeScrypt < 4) run();
    else if (_scryptQueue.length >= 64) reject(httpError(429, 'Server busy authenticating; please retry shortly'));
    else _scryptQueue.push(run);
  });
}

class Auth {
  constructor(config) {
    this.dataDir = config.dataDir;
    this.username = config.username || 'admin';
    this.sessionMs = (config.sessionHours || 24) * 3600 * 1000;
    this.forceSecure = config.secureCookie === 'true' || config.secureCookie === '1';
    this.authFile = path.join(this.dataDir, 'auth.json');
    this.secretFile = path.join(this.dataDir, 'session.secret');
    this.initialPasswordFile = path.join(this.dataDir, 'initial-password.txt');
    this.secret = null;
    this.salt = null;
    this.hash = null;
    this.revoked = new Map();
    this.revokedBefore = 0;
    this.loginAttempts = new Map();
    this.generatedPassword = null;
    this.envPassword = config.password || null;
    this.trustProxy = config.trustProxy === true || config.trustProxy === 'true' || process.env.PANEL_TRUST_PROXY === 'true';
    // Instance-scoped cookie name prevents collisions across multiple panels on localhost:<port>.
    this.cookieName = config.cookieName || deriveCookieName(config.instanceId || this.dataDir);
  }

  async init() {
    await ensureDir(this.dataDir);
    let stored = await readJson(this.authFile, null).catch(() => null);
    if (!stored || typeof stored.hash !== 'string' || typeof stored.salt !== 'string') stored = null;

    if (this.envPassword) {
      // Keep the stored hash stable across restarts when the env password is unchanged.
      if (stored) {
        const candidate = await scryptAsync(this.envPassword, stored.salt);
        const expected = Buffer.from(stored.hash, 'hex');
        if (expected.length === candidate.length && crypto.timingSafeEqual(candidate, expected)) {
          this.salt = stored.salt;
          this.hash = stored.hash;
        }
      }
      if (!this.hash) {
        this.salt = crypto.randomBytes(16).toString('hex');
        this.hash = (await scryptAsync(this.envPassword, this.salt)).toString('hex');
        await writeJson(this.authFile, { salt: this.salt, hash: this.hash, updatedAt: new Date().toISOString() });
        await fsp.rm(this.initialPasswordFile, { force: true }).catch(() => {});
      }
    } else if (stored) {
      this.salt = stored.salt;
      this.hash = stored.hash;
    } else {
      this.salt = crypto.randomBytes(16).toString('hex');
      this.generatedPassword = crypto.randomBytes(18).toString('base64url');
      this.hash = (await scryptAsync(this.generatedPassword, this.salt)).toString('hex');
      await writeJson(this.authFile, { salt: this.salt, hash: this.hash, updatedAt: new Date().toISOString() });
      await atomicWrite(
        this.initialPasswordFile,
        `username=${this.username}\npassword=${this.generatedPassword}\n\n` +
          'This file was generated because PANEL_PASSWORD was not set.\n' +
          'Set PANEL_PASSWORD in .env and delete this file after logging in.\n',
        0o600
      );
    }

    let secret = null;
    try {
      secret = (await fsp.readFile(this.secretFile, 'utf8')).trim();
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    if (!secret || secret.length < 32) {
      secret = crypto.randomBytes(48).toString('base64url');
      await atomicWrite(this.secretFile, secret + '\n', 0o600);
    }
    this.secret = secret;
  }

  get signingKey() {
    if (!this._signingKey) {
      this._signingKey = crypto
        .createHmac('sha256', this.secret)
        .update(`session:${this.username}:${this.salt}:${this.hash}`)
        .digest();
    }
    return this._signingKey;
  }

  sign(payloadB64) {
    return crypto.createHmac('sha256', this.signingKey).update(payloadB64).digest('base64url');
  }

  csrfFor(token) {
    return crypto.createHmac('sha256', this.signingKey).update(`csrf:${token}`).digest('hex');
  }

  async checkCredentials(username, password) {
    const userOk = safeEqual(username, this.username);
    let passOk = false;
    try {
      const candidate = await scryptAsync(password, this.salt);
      const expected = Buffer.from(this.hash, 'hex');
      passOk = expected.length === candidate.length && crypto.timingSafeEqual(candidate, expected);
    } catch {
      passOk = false;
    }
    return userOk && passOk;
  }

  isSecureRequest(req) {
    if (this.forceSecure) return true;
    if (req.socket && req.socket.encrypted) return true;
    if (this.trustProxy) {
      const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
      return proto === 'https';
    }
    return false;
  }

  cookieHeader(req, token, maxAgeSec) {
    const parts = [
      `${this.cookieName}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      `Max-Age=${maxAgeSec}`,
    ];
    if (maxAgeSec <= 0) parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
    if (this.isSecureRequest(req)) parts.push('Secure');
    return parts.join('; ');
  }

  issueSession(req) {
    const now = Date.now();
    const payload = {
      sub: this.username,
      iat: now,
      exp: now + this.sessionMs,
      jti: crypto.randomBytes(12).toString('hex'),
    };
    const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const token = `${b64}.${this.sign(b64)}`;
    return {
      token,
      cookie: this.cookieHeader(req, token, Math.floor(this.sessionMs / 1000)),
      csrf: this.csrfFor(token),
      expiresAt: payload.exp,
    };
  }

  clearCookie(req) {
    return this.cookieHeader(req, '', 0);
  }

  verifyToken(token) {
    if (typeof token !== 'string' || token.length > 4096) return null;
    const dot = token.indexOf('.');
    if (dot <= 0) return null;
    const b64 = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expected = this.sign(b64);
    if (!safeEqual(sig, expected)) return null;
    let payload;
    try {
      payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    } catch {
      return null;
    }
    if (!payload || payload.sub !== this.username) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
    if (this.revokedBefore > 0 && payload.exp - this.sessionMs <= this.revokedBefore) return null;
    if (this.revoked.has(payload.jti)) return null;
    return payload;
  }

  authenticate(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[this.cookieName];
    if (!token) return null;
    const payload = this.verifyToken(token);
    if (!payload) return null;
    return { token, payload, csrf: this.csrfFor(token) };
  }

  logout(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[this.cookieName];
    if (!token) return;
    const payload = this.verifyToken(token);
    if (payload) {
      this.revoked.set(payload.jti, payload.exp);
      // Opportunistic cleanup of expired revocations.
      if (this.revoked.size > 500) {
        const now = Date.now();
        for (const [jti, exp] of this.revoked) if (exp <= now) this.revoked.delete(jti);
        while (this.revoked.size > 5000) {
          const entry = this.revoked.entries().next().value;
          if (!entry) break;
          const [oldest, exp] = entry;
          this.revoked.delete(oldest);
          const issuedAt = Number(exp) - this.sessionMs;
          if (Number.isFinite(issuedAt) && issuedAt > this.revokedBefore) this.revokedBefore = issuedAt;
        }
      }
    }
  }

  // --- Login rate limiting (per client IP) ---
  clientIp(req) {
    if (this.trustProxy) {
      const realIp = String(req.headers['x-real-ip'] || '').trim();
      if (realIp) return realIp.replace(/^::ffff:/, '');
      // Use rightmost proxy-appended IP (prevents client spoofing via leftmost XFF entry)
      const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1].replace(/^::ffff:/, '');
    }
    const ip = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : 'unknown';
    return ip.replace(/^::ffff:/, '');
  }

  loginBlocked(ip) {
    const entry = this.loginAttempts.get(ip);
    if (!entry) return 0;
    const now = Date.now();
    if (entry.blockedUntil && entry.blockedUntil > now) return entry.blockedUntil - now;
    if (now - entry.firstAt > LOGIN_WINDOW_MS) {
      this.loginAttempts.delete(ip);
      return 0;
    }
    return 0;
  }

  recordLoginFailure(ip) {
    const now = Date.now();
    // Cap map size against memory exhaustion without evicting actively blocked IPs first.
    if (this.loginAttempts.size > 1000) {
      for (const [k, v] of this.loginAttempts) {
        if ((!v.blockedUntil || v.blockedUntil <= now) && now - (v.firstAt || 0) > LOGIN_WINDOW_MS) {
          this.loginAttempts.delete(k);
        }
      }
      if (this.loginAttempts.size > 1000) {
        for (const [k, v] of this.loginAttempts) {
          if (!v.blockedUntil || v.blockedUntil <= now) {
            this.loginAttempts.delete(k);
            if (this.loginAttempts.size <= 1000) break;
          }
        }
      }
      if (this.loginAttempts.size > 2000) {
        const oldest = this.loginAttempts.keys().next().value;
        if (oldest) this.loginAttempts.delete(oldest);
      }
    }
    let entry = this.loginAttempts.get(ip);
    if (!entry || now - entry.firstAt > LOGIN_WINDOW_MS) {
      entry = { failures: 0, firstAt: now, blockedUntil: 0 };
    }
    entry.failures += 1;
    if (entry.failures >= MAX_FAILURES) entry.blockedUntil = now + LOGIN_BLOCK_MS;
    this.loginAttempts.set(ip, entry);
  }

  resetLoginFailures(ip) {
    this.loginAttempts.delete(ip);
  }

  requireAuth(req) {
    const session = this.authenticate(req);
    if (!session) throw httpError(401, 'Authentication required');
    return session;
  }

  requireCsrf(req, session) {
    const supplied = req.headers['x-csrf-token'];
    if (typeof supplied !== 'string' || !safeEqual(supplied, session.csrf)) {
      throw httpError(403, 'Invalid CSRF token');
    }
  }
}

module.exports = { Auth, parseCookies, deriveCookieName, COOKIE_PREFIX, LEGACY_COOKIE_NAME };
