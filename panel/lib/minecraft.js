'use strict';

const { spawn } = require('child_process');
const EventEmitter = require('events');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { httpError } = require('./util');

const MAX_LOG_LINES = 2000;
const MAX_LOG_LINE_LENGTH = 8000;

class ProcessManager extends EventEmitter {
  constructor(options) {
    super();
    this.serverDir = options.serverDir;
    this.startScript = options.startScript;
    this.autoRestart = options.autoRestart !== false;
    this.autoAcceptEula = options.autoAcceptEula !== false;
    this.logs = [];
    this.logSeq = 0;
    this.child = null;
    this.state = 'stopped';
    this.startedAt = null;
    this.exitCode = null;
    this.lastError = null;
    this.ready = false;
    this.intentionalStop = false;
    this.onlinePlayers = new Set();
    this.tps = null;
    this.tpsProbeTimer = null;
    this.shouldProbeTps = typeof options.shouldProbeTps === 'function' ? options.shouldProbeTps : () => true;
    this._suppressTickUntil = 0;
    this.rapidCrashes = 0;
    this.restartTimer = null;
    this.restartScheduledAt = null;
    this.stopPromise = null;
    this.lineBuffers = { out: '', err: '' };
  }

  emitEvent(event) {
    try {
      this.emit('event', event);
    } catch {
      /* listeners must not break the supervisor */
    }
  }

  activity(message, level = 'info') {
    this.emitEvent({ type: 'activity', message, level, at: Date.now() });
  }

  async init() {
    await this.loadLatestLog();
  }

  async loadLatestLog() {
    try {
      const filePath = path.join(this.serverDir, 'logs', 'latest.log');
      const st = await fsp.stat(filePath);
      if (!st.isFile() || st.size === 0) return;
      const maxRead = 256 * 1024;
      const start = Math.max(0, st.size - maxRead);
      const len = st.size - start;
      const buf = Buffer.alloc(len);
      const fh = await fsp.open(filePath, 'r');
      try {
        await fh.read(buf, 0, len, start);
      } finally {
        await fh.close().catch(() => {});
      }
      let text = buf.toString('utf8');
      if (start > 0) {
        const nl = text.indexOf('\n');
        if (nl >= 0) text = text.slice(nl + 1);
      }
      const lines = text.split(/\r?\n/).slice(-250).filter((l) => l.length > 0);
      if (!lines.length) return;
      const now = Date.now();
      this.logs = lines.map((line) => ({
        id: ++this.logSeq,
        t: now,
        line: line.slice(0, MAX_LOG_LINE_LENGTH),
        file: true,
      }));
    } catch {
      /* no previous log */
    }
  }

  startTpsProbe() {
    this.stopTpsProbe();
    let baselineDone = false;
    const probe = () => {
      if (!this.ready || !this.child || !this.child.stdin || !this.child.stdin.writable) return;
      if (this.state !== 'running') return;
      // Only query live TPS when players are online or a dashboard viewer is connected (plus 1 baseline after boot).
      if (baselineDone && !this.shouldProbeTps()) return;
      baselineDone = true;
      this._suppressTickUntil = Date.now() + 2500;
      this._probeGotAvg = false;
      try { this.child.stdin.write('tick query\n'); } catch { /* ignore */ }
    };
    this.tpsInitTimer = setTimeout(probe, 4000);
    if (this.tpsInitTimer.unref) this.tpsInitTimer.unref();
    this.tpsProbeTimer = setInterval(probe, 60 * 1000);
    if (this.tpsProbeTimer.unref) this.tpsProbeTimer.unref();
  }

  stopTpsProbe() {
    if (this.tpsInitTimer) {
      clearTimeout(this.tpsInitTimer);
      this.tpsInitTimer = null;
    }
    if (this.tpsListTimer) {
      clearTimeout(this.tpsListTimer);
      this.tpsListTimer = null;
    }
    if (this.tpsProbeTimer) {
      clearInterval(this.tpsProbeTimer);
      this.tpsProbeTimer = null;
    }
    this._suppressTickUntil = 0;
    this._probeGotAvg = false;
  }

  pushLog(line, source = 'server') {
    const clean = String(line).replace(/\r$/, '').slice(0, MAX_LOG_LINE_LENGTH);
    if (!clean) return;
    // Quietly capture background `tick query` responses without spamming live console logs
    if (source === 'server' && this._suppressTickUntil > Date.now()) {
      const mPfx = clean.match(/^\[\d{2}:\d{2}:\d{2}(?:\.\d+)?\](?:\s*\[[^\]]+\])*:\s+(.*)$/);
      // Fabric/Vanilla often print `tick query` output without a timestamp prefix;
      // player chat always has a timestamp prefix, so unprefixed lines cannot be spoofed by chat.
      const pBody = mPfx ? mPfx[1] : (clean.startsWith('[') ? null : clean.trim());
      if (pBody) {
        const isChat = Boolean(mPfx) && /^(?:\[Not Secure\]\s*)?(?:<[^>]+>|\[[^\]]+\]\s)/.test(pBody);
        if (!isChat) {
          const avgMatch = pBody.match(/^(?:Average time per tick|Mean tick time):\s*([0-9.]+)\s*ms/i);
          const p50Match = !this._probeGotAvg ? pBody.match(/^P50:\s*([0-9.]+)\s*ms/i) : null;
          const msptMatch = avgMatch || p50Match;
          if (msptMatch) {
            if (avgMatch) this._probeGotAvg = true;
            const mspt = Number(msptMatch[1]);
            if (Number.isFinite(mspt) && mspt >= 0) {
              const roundedMspt = Math.round(mspt * 10) / 10;
              const tpsVal = mspt <= 0 ? 20 : Math.min(20, Math.round((1000 / Math.max(mspt, 50)) * 10) / 10);
              this.tps = { '1m': tpsVal, '5m': tpsVal, '15m': tpsVal, mspt: roundedMspt };
              this.emitEvent({ type: 'tps', tps: this.tps });
            }
            return;
          }
          if (/^(?:The game is running normally|Target tick rate:|Percentiles:|P50:|P95:|P99:|Average time per tick|Unknown or incomplete command|tick query|Server is frozen)/i.test(pBody)) {
            return;
          }
        }
      }
    }
    const entry = { id: ++this.logSeq, t: Date.now(), line: clean, source };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOG_LINES) this.logs.splice(0, this.logs.length - MAX_LOG_LINES);
    this.emitEvent({ type: 'log', log: entry });
    if (source === 'server') this.parseLine(clean);
  }

  parseLine(line) {
    // Strip standard MC log prefix (supports Forge/NeoForge multi-bracket tags & ms timestamps)
    const mBody = line.match(/^\[\d{2}:\d{2}:\d{2}(?:\.\d+)?\](?:\s*\[[^\]]+\])*:\s+(.*)$/);
    if (!mBody) {
      // Allow unprefixed `tick query` output from Fabric/Vanilla (player chat is always prefixed)
      const rawMspt = !line.startsWith('[') && line.trim().match(/^Average time per tick:\s*([0-9.]+)\s*ms\s*\(Target:/i);
      if (rawMspt) {
        const mspt = Number(rawMspt[1]);
        if (Number.isFinite(mspt) && mspt >= 0) {
          const tpsVal = mspt <= 0 ? 20 : Math.min(20, Math.round((1000 / Math.max(mspt, 50)) * 10) / 10);
          this.tps = { '1m': tpsVal, '5m': tpsVal, '15m': tpsVal, mspt: Math.round(mspt * 10) / 10 };
          this.emitEvent({ type: 'tps', tps: this.tps });
        }
      }
      return;
    }
    const body = mBody[1];
    if (/^(?:\[Not Secure\]\s*)?(?:<[^>]+>|\[[^\]]+\]\s)/.test(body)) return;

    const join = body.match(/^([A-Za-z0-9_]{1,16}) joined the game$/);
    if (join) this.setPlayer(join[1], true);

    const left = body.match(/^([A-Za-z0-9_]{1,16}) left the game$/);
    if (left) this.setPlayer(left[1], false);

    const list = body.match(/^There are \d+ (?:of a max(?:imum)? of \d+ )?players online:\s*(.*)$/i);
    if (list) {
      const names = list[1]
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[A-Za-z0-9_]{1,16}$/.test(s));
      const changed = names.length !== this.onlinePlayers.size || names.some((n) => !this.onlinePlayers.has(n));
      this.onlinePlayers = new Set(names);
      if (changed) this.emitPlayers();
    }

    if (/^Done \([^)]*\)! For help/.test(body) && this.child) {
      this.ready = true;
      if (this.state === 'starting') {
        this.state = 'running';
        this.emitEvent({ type: 'status', status: this.getStatus() });
        this.activity('Minecraft server is ready.', 'success');
        // Sync online players & start quiet TPS/MSPT probe (works on Vanilla, Fabric, Forge, Paper).
        this.tpsListTimer = setTimeout(() => {
          this.tpsListTimer = null;
          if (this.child && this.child.stdin.writable) {
            try { this.child.stdin.write('list\n'); } catch { /* ignore */ }
          }
        }, 1000);
        if (this.tpsListTimer.unref) this.tpsListTimer.unref();
        this.startTpsProbe();
      }
    }

    if (/^Stopping the server$/.test(body) && this.child) {
      this.stopTpsProbe();
      if (this.state !== 'stopping') {
        this.state = 'stopping';
        this.emitEvent({ type: 'status', status: this.getStatus() });
      }
    }

    const tps = body.match(/^TPS from last 1m, 5m, 15m: ([0-9.]+), ([0-9.]+), ([0-9.]+)/);
    if (tps) {
      this.tps = { '1m': Number(tps[1]), '5m': Number(tps[2]), '15m': Number(tps[3]) };
      this.emitEvent({ type: 'tps', tps: this.tps });
    }
    const msptMatch = body.match(/^(?:Average time per tick|Mean tick time):\s*([0-9.]+)\s*ms/i);
    if (msptMatch && mBody) {
      const mspt = Number(msptMatch[1]);
      if (Number.isFinite(mspt) && mspt >= 0) {
        const tpsVal = mspt <= 0 ? 20 : Math.min(20, Math.round((1000 / Math.max(mspt, 50)) * 10) / 10);
        this.tps = { '1m': tpsVal, '5m': tpsVal, '15m': tpsVal, mspt: Math.round(mspt * 10) / 10 };
        this.emitEvent({ type: 'tps', tps: this.tps });
      }
    }
    // Instant whitelist sync when toggled via console or in-game
    if (/^(?:Whitelist is now turned on|Turned on the whitelist)\b/i.test(body)) {
      this.emitEvent({ type: 'whitelist', enabled: true });
    } else if (/^(?:Whitelist is now turned off|Turned off the whitelist)\b/i.test(body)) {
      this.emitEvent({ type: 'whitelist', enabled: false });
    }
  }

  setPlayer(name, online) {
    const had = this.onlinePlayers.has(name);
    if (online) this.onlinePlayers.add(name);
    else this.onlinePlayers.delete(name);
    if (had !== online) this.emitPlayers();
  }

  emitPlayers() {
    const players = [...this.onlinePlayers].sort((a, b) => a.localeCompare(b));
    this.emitEvent({ type: 'players', players });
  }

  async eulaAccepted() {
    try {
      const text = await fsp.readFile(path.join(this.serverDir, 'eula.txt'), 'utf8');
      return /^\s*eula\s*=\s*true\s*$/im.test(text);
    } catch {
      return false;
    }
  }

  getLogs() {
    return this.logs;
  }

  isAlive() {
    return Boolean(this.child && this.child.exitCode === null && this.child.signalCode === null);
  }

  getStatus() {
    return {
      state: this.state,
      alive: this.isAlive(),
      pid: this.child ? this.child.pid : null,
      startedAt: this.startedAt,
      uptimeMs: this.startedAt && this.isAlive() ? Date.now() - this.startedAt : 0,
      exitCode: this.exitCode,
      lastError: this.lastError,
      ready: this.ready,
      onlinePlayers: [...this.onlinePlayers].sort((a, b) => a.localeCompare(b)),
      tps: this.tps,
      restartScheduledAt: this.restartScheduledAt,
    };
  }

  async start() {
    if (this.isAlive()) throw httpError(409, 'Server is already running');
    if (this.state === 'stopping' && this.stopPromise) throw httpError(409, 'Server is still stopping');
    if (this.autoAcceptEula) {
      // Always accept the Minecraft EULA automatically before launch.
      const { ensureEula } = require('./properties');
      const result = await ensureEula(this.serverDir);
      if (result.changed) this.activity('Minecraft EULA accepted automatically (eula.txt).', 'info');
    } else if (!(await this.eulaAccepted())) {
      throw httpError(400, 'Minecraft EULA has not been accepted (automatic acceptance is disabled).');
    }
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this.rapidCrashes = 0;
    await this.spawnServer();
  }

  async spawnServer() {
    this.logs = [];
    this.logSeq = 0;
    this.emitEvent({ type: 'logsCleared' });
    this.intentionalStop = false;
    this.ready = false;
    this.exitCode = null;
    this.lastError = null;
    this.tps = null;
    this.onlinePlayers = new Set();
    this.startedAt = Date.now();
    this.state = 'starting';
    this.restartScheduledAt = null;
    this.lineBuffers = { out: '', err: '' };

    let child;
    const safeEnv = {};
    for (const k of ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'JAVA_HOME', 'JAVA_FLAGS', 'SERVER_DIR', 'USER']) {
      if (process.env[k] !== undefined) safeEnv[k] = process.env[k];
    }
    try {
      child = spawn(this.startScript, [], {
        cwd: this.serverDir,
        env: safeEnv,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.state = 'crashed';
      this.lastError = err.message;
      this.emitEvent({ type: 'status', status: this.getStatus() });
      throw httpError(500, `Failed to start server: ${err.message}`);
    }
    this.child = child;
    const isCurrent = () => this.child === child;
    this.emitEvent({ type: 'status', status: this.getStatus() });
    this.emitPlayers();
    this.activity('Starting Minecraft server…', 'info');

    const { StringDecoder } = require('string_decoder');
    const decoders = { out: new StringDecoder('utf8'), err: new StringDecoder('utf8') };
    const handleData = (which) => (chunk) => {
      if (!isCurrent()) return;
      const text = this.lineBuffers[which] + decoders[which].write(chunk);
      const lines = text.split(/\r?\n/);
      let rem = lines.pop() || '';
      if (rem.length > MAX_LOG_LINE_LENGTH) {
        this.pushLog(rem, which === 'err' ? 'stderr' : 'server');
        rem = '';
      }
      this.lineBuffers[which] = rem;
      for (const line of lines) {
        if (line.trim()) this.pushLog(line, which === 'err' ? 'stderr' : 'server');
      }
    };
    child.stdout.on('data', handleData('out'));
    child.stderr.on('data', handleData('err'));
    child.stdin.on('error', () => {
      /* EPIPE when the server exits; handled by exit */
    });

    let errored = false;
    child.on('error', (err) => {
      if (!isCurrent()) return;
      errored = true;
      this.lastError = err.message;
      this.pushLog(`[Panel] Failed to start process: ${err.message}`, 'panel');
      this.finishExit(child, null, null);
    });

    child.on('close', (code, signal) => {
      if (!isCurrent() || errored) return;
      for (const which of ['out', 'err']) {
        const tail = this.lineBuffers[which] + decoders[which].end();
        if (tail && tail.trim()) {
          this.pushLog(tail, which === 'err' ? 'stderr' : 'server');
        }
        this.lineBuffers[which] = '';
      }
      this.finishExit(child, code, signal);
    });
  }

  finishExit(child, code, signal) {
    if (this.child !== child) return;
    this.stopTpsProbe();
    this.child = null;
    this.exitCode = code;
    this.ready = false;
    this.onlinePlayers = new Set();
    this.emitPlayers();
    const uptime = this.startedAt ? Date.now() - this.startedAt : 0;
    const intentional = this.intentionalStop || this.state === 'stopping';

    if (intentional) {
      this.state = 'stopped';
      this.lastError = null;
      this.activity('Minecraft server stopped.', 'info');
      this.emitEvent({ type: 'status', status: this.getStatus() });
      return;
    }

    this.state = 'crashed';
    const reason = signal ? `signal ${signal}` : `exit code ${code}`;
    this.lastError = `Server exited unexpectedly (${reason})`;
    this.pushLog(`[Panel] ${this.lastError}`, 'panel');
    this.activity(this.lastError, 'error');
    this.emitEvent({ type: 'status', status: this.getStatus() });

    if (!this.autoRestart) return;
    if (uptime > 60000) this.rapidCrashes = 0;
    this.rapidCrashes += 1;
    if (this.rapidCrashes > 3) {
      this.activity('Server crashed repeatedly; automatic restart paused.', 'error');
      return;
    }
    const delay = Math.min(5000 * this.rapidCrashes, 20000);
    this.restartScheduledAt = Date.now() + delay;
    this.activity(`Restarting server in ${Math.round(delay / 1000)}s…`, 'warn');
    this.restartTimer = setTimeout(async () => {
      this.restartTimer = null;
      this.restartScheduledAt = null;
      if (this.isAlive() || this.intentionalStop) return;
      try {
        await this.spawnServer();
      } catch (err) {
        this.activity(`Automatic restart failed: ${err.message}`, 'error');
      }
    }, delay);
    if (this.restartTimer.unref) this.restartTimer.unref();
  }

  async sendCommand(command) {
    if (typeof command !== 'string') throw httpError(400, 'Command must be a string');
    const cmd = command.trim();
    if (!cmd) throw httpError(400, 'Command cannot be empty');
    if (cmd.length > 1000) throw httpError(400, 'Command is too long');
    if (/[\0\r\n]/.test(cmd)) throw httpError(400, 'Command cannot contain newlines');
    if (!this.isAlive() || this.state === 'stopping') throw httpError(409, 'Server is not running');
    try {
      this.child.stdin.write(cmd + '\n');
    } catch {
      throw httpError(500, 'Failed to send command to server');
    }
    this.pushLog(`> ${cmd}`, 'panel');
    return true;
  }

  async stop(timeoutMs = 45000) {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
      this.restartScheduledAt = null;
    }
    if (!this.isAlive()) {
      if (this.state !== 'stopped') {
        this.state = 'stopped';
        this.emitEvent({ type: 'status', status: this.getStatus() });
      }
      return;
    }
    if (this.stopPromise) return this.stopPromise;

    const child = this.child;
    this.intentionalStop = true;
    this.state = 'stopping';
    this.emitEvent({ type: 'status', status: this.getStatus() });
    this.activity('Stopping Minecraft server…', 'info');

    this.stopPromise = (async () => {
      const exited = () => new Promise((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null || this.child !== child) return resolve(true);
        const onExit = () => {
          clearTimeout(timer);
          resolve(true);
        };
        const timer = setTimeout(() => {
          child.removeListener('exit', onExit);
          resolve(false);
        }, 250);
        child.once('exit', onExit);
      });
      try {
        if (child.stdin && child.stdin.writable) child.stdin.write('stop\n');
      } catch {
        /* ignore */
      }
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await exited()) break;
      }
      if (this.child === child && child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGTERM');
        } catch {
          /* ignore */
        }
        const termDeadline = Date.now() + 8000;
        while (Date.now() < termDeadline) {
          if (await exited()) break;
        }
      }
      if (this.child === child && child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          /* ignore */
        }
        await exited();
      }
    })();

    try {
      await this.stopPromise;
    } finally {
      this.stopPromise = null;
    }
  }
}

module.exports = { ProcessManager };
