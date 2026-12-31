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
      const text = await fsp.readFile(path.join(this.serverDir, 'logs', 'latest.log'), 'utf8');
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

  pushLog(line, source = 'server') {
    const clean = String(line).replace(/\r$/, '').slice(0, MAX_LOG_LINE_LENGTH);
    if (!clean) return;
    const entry = { id: ++this.logSeq, t: Date.now(), line: clean, source };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOG_LINES) this.logs.splice(0, this.logs.length - MAX_LOG_LINES);
    this.emitEvent({ type: 'log', log: entry });
    if (source === 'server') this.parseLine(clean);
  }

  parseLine(line) {
    const join = line.match(/\]: ([A-Za-z0-9_]{1,16}) joined the game$/);
    if (join) this.setPlayer(join[1], true);

    const left = line.match(/\]: ([A-Za-z0-9_]{1,16}) left the game$/);
    if (left) this.setPlayer(left[1], false);

    const list = line.match(/(?:There are \d+ (?:of a max(?:imum)? of \d+ )?players online|players online):?\s*(.*)$/i);
    if (list) {
      const names = list[1]
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[A-Za-z0-9_]{1,16}$/.test(s));
      const changed = names.length !== this.onlinePlayers.size || names.some((n) => !this.onlinePlayers.has(n));
      this.onlinePlayers = new Set(names);
      if (changed) this.emitPlayers();
    }

    if (/Done \([^)]*\)! For help/.test(line) && this.child) {
      this.ready = true;
      if (this.state === 'starting') {
        this.state = 'running';
        this.emitEvent({ type: 'status', status: this.getStatus() });
        this.activity('Minecraft server is ready.', 'success');
        // Sync online players after startup (handles panel restarts while players were online).
        setTimeout(() => {
          if (this.child && this.child.stdin.writable) {
            try {
              this.child.stdin.write('list\n');
            } catch {
              /* ignore */
            }
          }
        }, 1000).unref();
      }
    }

    if (/Stopping the server/.test(line) && this.child) {
      if (this.state !== 'stopping') {
        this.state = 'stopping';
        this.emitEvent({ type: 'status', status: this.getStatus() });
      }
    }

    const tps = line.match(/TPS from last 1m, 5m, 15m: ([0-9.]+), ([0-9.]+), ([0-9.]+)/);
    if (tps) {
      this.tps = { '1m': Number(tps[1]), '5m': Number(tps[2]), '15m': Number(tps[3]) };
      this.emitEvent({ type: 'tps', tps: this.tps });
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
    return Boolean(this.child && this.child.exitCode === null && !this.child.killed);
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
    try {
      child = spawn(this.startScript, [], {
        cwd: this.serverDir,
        env: { ...process.env },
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

    const handleData = (which) => (chunk) => {
      if (!isCurrent()) return;
      const text = this.lineBuffers[which] + chunk.toString('utf8');
      const lines = text.split(/\r?\n/);
      this.lineBuffers[which] = lines.pop() || '';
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

    child.on('exit', (code, signal) => {
      if (!isCurrent() || errored) return;
      for (const which of ['out', 'err']) {
        if (this.lineBuffers[which] && this.lineBuffers[which].trim()) {
          this.pushLog(this.lineBuffers[which], which === 'err' ? 'stderr' : 'server');
        }
        this.lineBuffers[which] = '';
      }
      this.finishExit(child, code, signal);
    });
  }

  finishExit(child, code, signal) {
    if (this.child !== child) return;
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
        if (child.exitCode !== null || this.child !== child) return resolve(true);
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
      if (this.child === child && child.exitCode === null) {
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
      if (this.child === child && child.exitCode === null) {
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
