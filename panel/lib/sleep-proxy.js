'use strict';

/**
 * Ultra-lightweight zero-dependency Minecraft Java Wake-on-Connect proxy.
 *
 * When the Minecraft JVM is stopped (sleeping), this ~few-KB TCP listener holds
 * the server port:
 *  - Server List Ping (SLP): replies cleanly to any MC version (1.8-26.2+) with
 *    a sleeping MOTD, 0/<maxPlayers>, and real server-icon.png favicon if present.
 *  - Login Start: sends a crisp formatted disconnect message telling the player
 *    the server is waking up and triggers onWake() once (debounced).
 *
 * Releases the socket cleanly BEFORE the real Minecraft JVM binds the port.
 */

const net = require('net');
const fs = require('fs');
const path = require('path');

function writeVarInt(num) {
  let v = num >>> 0;
  const bytes = [];
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    bytes.push(b);
  } while (v !== 0);
  return Buffer.from(bytes);
}

function readVarInt(buf, offset) {
  let numRead = 0;
  let result = 0;
  while (true) {
    if (offset + numRead >= buf.length) return null;
    if (numRead >= 5) throw new Error('VarInt too big');
    const read = buf[offset + numRead];
    if (numRead === 4 && (read & 0xf0) !== 0) throw new Error('VarInt too big');
    result |= (read & 0x7f) << (7 * numRead);
    numRead++;
    if ((read & 0x80) === 0) break;
  }
  return { value: result, size: numRead };
}

function readUnsignedVarInt(buf, offset, maxVal = 0x7fffffff) {
  const v = readVarInt(buf, offset);
  if (!v) return null;
  if (v.value < 0 || v.value > maxVal) throw new Error('VarInt out of bounds');
  return v;
}

function writeString(str) {
  const b = Buffer.from(String(str), 'utf8');
  return Buffer.concat([writeVarInt(b.length), b]);
}

function packPacket(packetId, dataBuf) {
  const idBuf = writeVarInt(packetId);
  const body = dataBuf ? Buffer.concat([idBuf, dataBuf]) : idBuf;
  return Buffer.concat([writeVarInt(body.length), body]);
}

const DEFAULT_SLEEP_MOTD = '§e💤 Server is sleeping\n§7Join to wake it up!';

function normalizeWhitelistSet(serverDir) {
  const names = new Set();
  for (const file of ['whitelist.json', 'ops.json']) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(serverDir, file), 'utf8'));
      if (Array.isArray(raw)) {
        for (const entry of raw) {
          if (entry && typeof entry.name === 'string' && entry.name.trim()) {
            names.add(entry.name.trim().toLowerCase());
          }
        }
      }
    } catch { /* optional or missing file */ }
  }
  return names;
}

class SleepProxy {
  constructor({ serverDir, onWake, getWakePhase = null, onLog = () => {} }) {
    this.serverDir = serverDir;
    this.onWake = onWake;
    this.getWakePhase = typeof getWakePhase === 'function' ? getWakePhase : null;
    this.onLog = onLog;
    this.server = null;
    this.port = null;
    this.waking = false;
    this.wakePhase = null;
    this.lastWakeAt = 0;
    this.maxPlayers = 20;
    this.versionLabel = 'Sleeping';
    this.motd = DEFAULT_SLEEP_MOTD;
    this.whitelistOnly = false;
    this._faviconCache = { mtimeMs: -1, size: -1, dataUrl: null };
    this._wlCache = { sig: '', set: new Set(), checkedAt: 0 };
    this._sockets = new Set();
    this._ipCounts = new Map();
    this._lock = Promise.resolve();
  }

  _loadWhitelistSetCached() {
    const now = Date.now();
    if (now - this._wlCache.checkedAt < 2000) return this._wlCache.set;
    let sig = '';
    const stats = [];
    for (const file of ['whitelist.json', 'ops.json']) {
      try {
        const st = fs.statSync(path.join(this.serverDir, file));
        sig += `${file}:${st.mtimeMs}:${st.size};`;
        stats.push(file);
      } catch {
        sig += `${file}:missing;`;
      }
    }
    this._wlCache.checkedAt = now;
    if (sig === this._wlCache.sig) return this._wlCache.set;
    const names = normalizeWhitelistSet(this.serverDir);
    this._wlCache = { sig, set: names, checkedAt: now };
    return names;
  }

  setOptions({ motd, whitelistOnly } = {}) {
    if (typeof motd === 'string') {
      const cleaned = motd.replace(/\r\n/g, '\n').replace(/\r/g, '\n').slice(0, 240);
      this.motd = cleaned.trim() ? cleaned : DEFAULT_SLEEP_MOTD;
    }
    if (typeof whitelistOnly === 'boolean') {
      this.whitelistOnly = whitelistOnly;
    }
  }

  setWakePhase(phase) {
    this.wakePhase = phase || null;
  }

  _currentPhaseMessage() {
    const dynamic = this.getWakePhase ? this.getWakePhase() : null;
    const phase = dynamic || this.wakePhase || (this.waking ? 'starting' : 'sleeping');
    switch (phase) {
      case 'waking':
        return {
          status: 'Waking container…',
          motd: '§a⟳ Waking server container…\n§7Reconnect in ~20–30 seconds!',
          kick: '§a§lWaking server container…\n\n§7Please wait ~20–30 seconds and click Join again.',
        };
      case 'starting':
        return {
          status: 'Starting JVM…',
          motd: '§a⟳ Starting Minecraft JVM…\n§7Reconnect in ~15–25 seconds!',
          kick: '§a§lStarting Minecraft JVM…\n\n§7Please wait ~15–25 seconds and click Join again.',
        };
      case 'loading':
        return {
          status: 'Loading world…',
          motd: '§e⟳ Loading world & mods…\n§7Almost ready — try again in ~10s!',
          kick: '§e§lLoading world & mods…\n\n§7Almost ready! Reconnect in ~10 seconds.',
        };
      case 'ready':
        return {
          status: 'Almost ready…',
          motd: '§a✓ Almost ready!\n§7Click Join in a few seconds.',
          kick: '§a§lServer is almost ready!\n\n§7Click Join again in a few seconds.',
        };
      default:
        return {
          status: this.versionLabel,
          motd: this.motd,
          kick: '§e§lServer was sleeping — waking it up now!\n\n§7Please reconnect in ~15–30 seconds.',
        };
    }
  }

  isActive() {
    return Boolean(this.server && this.server.listening);
  }

  getStatus() {
    return {
      active: this.isActive(),
      port: this.port,
      waking: this.waking,
      wakePhase: this.waking ? (this.wakePhase || 'starting') : null,
      lastWakeAt: this.lastWakeAt || null,
      motd: this.motd,
      whitelistOnly: this.whitelistOnly,
    };
  }

  loadFaviconDataUrl() {
    try {
      const f = path.join(this.serverDir, 'server-icon.png');
      const st = fs.statSync(f);
      if (st.isFile() && st.size > 0 && st.size < 65536) {
        if (this._faviconCache.mtimeMs === st.mtimeMs && this._faviconCache.size === st.size) {
          return this._faviconCache.dataUrl;
        }
        const buf = fs.readFileSync(f);
        // Validate PNG magic header (8 bytes)
        if (buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47
          || buf[4] !== 0x0d || buf[5] !== 0x0a || buf[6] !== 0x1a || buf[7] !== 0x0a) {
          this._faviconCache = { mtimeMs: st.mtimeMs, size: st.size, dataUrl: null };
          return null;
        }
        const dataUrl = 'data:image/png;base64,' + buf.toString('base64');
        this._faviconCache = { mtimeMs: st.mtimeMs, size: st.size, dataUrl };
        return dataUrl;
      }
    } catch {
      this._faviconCache = { mtimeMs: -1, size: -1, dataUrl: null };
    }
    return null;
  }

  _serialize(fn) {
    const p = this._lock.then(fn, fn);
    this._lock = p.then(() => undefined, () => undefined);
    return p;
  }

  async start({ port = 25565, maxPlayers = 20, versionLabel = 'Sleeping', motd, whitelistOnly } = {}) {
    return this._serialize(async () => {
      this.setOptions({ motd, whitelistOnly });
      const nextPort = Number(port) || 25565;
      if (this.isActive() && this.port === nextPort) {
        this.maxPlayers = Number(maxPlayers) || 20;
        this.versionLabel = versionLabel || 'Sleeping';
        return true;
      }
      await this._stopUnlocked();
      this.port = nextPort;
      this.maxPlayers = Number(maxPlayers) || 20;
      this.versionLabel = versionLabel || 'Sleeping';
      this.waking = false;
      this.wakePhase = null;

      return new Promise((resolve) => {
        const srv = net.createServer((sock) => this.handleSocket(sock));
        srv.maxConnections = 64;
        srv.on('error', (err) => {
          this.onLog(`Wake listener could not bind :${this.port}: ${err.message}`, 'warn');
          if (this.server === srv) {
            this.server = null;
            try { srv.close(); } catch {}
          }
          resolve(false);
        });
        srv.listen(this.port, '0.0.0.0', () => {
          this.server = srv;
          this.onLog(`Wake-on-Connect listener active on :${this.port}`, 'info');
          resolve(true);
        });
      });
    });
  }

  async stop() {
    return this._serialize(() => this._stopUnlocked());
  }

  async _stopUnlocked() {
    const srv = this.server;
    this.server = null;
    for (const sock of this._sockets) {
      try { sock.destroy(); } catch {}
    }
    this._sockets.clear();
    this._ipCounts.clear();
    if (!srv) return;
    await new Promise((resolve) => {
      try {
        srv.close(() => resolve());
        setTimeout(resolve, 400).unref?.();
      } catch {
        resolve();
      }
    });
  }

  handleSocket(socket) {
    const ip = String(socket.remoteAddress || 'unknown');
    const curIpCount = this._ipCounts.get(ip) || 0;
    if (curIpCount >= 8) {
      try { socket.destroy(); } catch {}
      return;
    }
    this._ipCounts.set(ip, curIpCount + 1);
    this._sockets.add(socket);

    let buffer = Buffer.alloc(0);
    let state = 0; // 0 = handshake, 1 = status, 2 = login
    let protocolVersion = 767;
    let statusSent = false;
    let packetsHandled = 0;
    const timer = setTimeout(() => { try { socket.destroy(); } catch {} }, 6000);
    if (timer.unref) timer.unref();

    const cleanup = () => {
      clearTimeout(timer);
      if (!this._sockets.delete(socket)) return;
      const c = (this._ipCounts.get(ip) || 1) - 1;
      if (c <= 0) this._ipCounts.delete(ip);
      else this._ipCounts.set(ip, c);
    };
    socket.on('error', () => { try { socket.destroy(); } catch {} });
    socket.on('close', cleanup);

    socket.on('data', (chunk) => {
      if (buffer.length + chunk.length > 4096) {
        try { socket.destroy(); } catch {}
        return;
      }
      buffer = Buffer.concat([buffer, chunk]);
      try {
        while (buffer.length > 0) {
          if (++packetsHandled > 8) return socket.destroy();
          const lenInfo = readUnsignedVarInt(buffer, 0, 4096);
          if (!lenInfo) return;
          if (lenInfo.value === 0) {
            buffer = buffer.subarray(lenInfo.size);
            continue;
          }
          const totalLen = lenInfo.size + lenInfo.value;
          if (totalLen <= lenInfo.size || totalLen > 4096) return socket.destroy();
          if (buffer.length < totalLen) return;
          const packet = buffer.subarray(lenInfo.size, totalLen);
          buffer = buffer.subarray(totalLen);

          const idInfo = readUnsignedVarInt(packet, 0, 128);
          if (!idInfo) continue;
          const id = idInfo.value;
          let off = idInfo.size;

          if (state === 0 && id === 0) {
            const pv = readUnsignedVarInt(packet, off, 0x7fffffff);
            if (!pv) return socket.destroy();
            protocolVersion = pv.value;
            off += pv.size;
            const hostLen = readUnsignedVarInt(packet, off, 2048);
            if (!hostLen) return socket.destroy();
            off += hostLen.size + hostLen.value + 2;
            if (off > packet.length) return socket.destroy();
            const nextState = readUnsignedVarInt(packet, off, 3);
            if (!nextState) return socket.destroy();
            state = nextState.value;
          } else if (state === 1 && id === 0) {
            if (statusSent) return socket.destroy();
            statusSent = true;
            const phase = this._currentPhaseMessage();
            const resp = {
              version: { name: phase.status, protocol: protocolVersion },
              players: { max: this.maxPlayers, online: 0 },
              description: { text: phase.motd },
            };
            const fav = this.loadFaviconDataUrl();
            if (fav) resp.favicon = fav;
            socket.write(packPacket(0, writeString(JSON.stringify(resp))));
          } else if (state === 1 && id === 1) {
            const payload = packet.subarray(off, off + 8);
            socket.write(packPacket(1, payload));
            socket.end();
            return;
          } else if (state === 2 && id === 0) {
            let playerName = 'Player';
            const nl = readUnsignedVarInt(packet, off, 64);
            let validName = false;
            if (nl && nl.value >= 1 && nl.value <= 16 && off + nl.size + nl.value <= packet.length) {
              const rawName = packet.subarray(off + nl.size, off + nl.size + nl.value).toString('utf8');
              if (/^[A-Za-z0-9_]{1,16}$/.test(rawName)) {
                playerName = rawName;
                validName = true;
              }
            }
            if (this.whitelistOnly) {
              const allowed = this._loadWhitelistSetCached();
              // Fail CLOSED when whitelistOnly is enabled (even while waking or if list is empty/invalid name)
              if (!validName || allowed.size === 0 || !allowed.has(playerName.toLowerCase())) {
                const denyObj = { text: '§c§lNot whitelisted\n\n§7You are not allowed to wake this server.' };
                socket.write(packPacket(0, writeString(JSON.stringify(denyObj))));
                socket.end();
                this.onLog(`Blocked wake attempt from non-whitelisted player "${playerName.replace(/[\x00-\x1f\x7f]/g, '')}".`, 'warn');
                return;
              }
            }
            const safeLogName = playerName.replace(/[\x00-\x1f\x7f]/g, '');
            const wasWaking = this.waking;
            const phase = this._currentPhaseMessage();
            const kickText = wasWaking
              ? phase.kick
              : '§e§lServer was sleeping — waking it up now!\n\n§7Please reconnect in ~15–30 seconds.';
            socket.write(packPacket(0, writeString(JSON.stringify({ text: kickText }))));
            socket.end();
            this.triggerWake(safeLogName);
            return;
          } else {
            return socket.destroy();
          }
        }
      } catch {
        try { socket.destroy(); } catch {}
      }
    });
  }

  triggerWake(playerName) {
    const now = Date.now();
    if (this.waking && now - this.lastWakeAt < 20000) return;
    this.waking = true;
    this.wakePhase = 'waking';
    this.lastWakeAt = now;
    this.onLog(`Player "${playerName}" connected — waking up Minecraft server!`, 'success');
    Promise.resolve(this.onWake(playerName)).catch((err) => {
      this.waking = false;
      this.wakePhase = null;
      this.onLog(`Wake failed: ${err && err.message ? err.message : err}`, 'error');
    });
  }
}

module.exports = { SleepProxy, DEFAULT_SLEEP_MOTD };
