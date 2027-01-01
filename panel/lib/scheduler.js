'use strict';

/**
 * Lightweight scheduled task runner (restarts & console commands).
 *
 * Stored in `<dataDir>/schedules.json`.
 * Zero idle overhead: checks once every 30s and returns immediately when no
 * tasks are enabled. Supports daily `HH:MM` (server local time) or interval
 * schedules, plus a "Wait until empty" guard for restarts so active players
 * are never kicked unexpectedly.
 */

const path = require('path');
const crypto = require('crypto');
const { readJson, writeJson, httpError } = require('./util');

const VALID_TYPES = new Set(['restart', 'command']);
const VALID_MODES = new Set(['daily', 'interval']);

function computeNextRunAt(task, fromMs = Date.now()) {
  if (!task || !task.enabled) return null;
  if (task.mode === 'interval') {
    const mins = Math.max(5, Math.min(10080, Math.floor(Number(task.intervalMinutes) || 60)));
    return fromMs + mins * 60 * 1000;
  }
  // Daily HH:MM (local container time)
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(task.dailyTime || '04:00'));
  const hh = m ? Number(m[1]) : 4;
  const mm = m ? Number(m[2]) : 0;
  const d = new Date(fromMs);
  d.setSeconds(0, 0);
  d.setHours(hh, mm, 0, 0);
  if (d.getTime() <= fromMs + 1000) {
    d.setDate(d.getDate() + 1);
  }
  return d.getTime();
}

function normalizeTask(input, existing = null) {
  const src = input && typeof input === 'object' ? input : {};
  const id = existing ? existing.id : crypto.randomBytes(6).toString('hex');
  const name = String(src.name !== undefined ? src.name : (existing ? existing.name : '')).trim().slice(0, 60);
  const type = VALID_TYPES.has(src.type) ? src.type : (existing ? existing.type : 'restart');
  const mode = VALID_MODES.has(src.mode) ? src.mode : (existing ? existing.mode : 'daily');
  const enabled = typeof src.enabled === 'boolean' ? src.enabled : (existing ? existing.enabled : true);
  const dailyTime = String(src.dailyTime !== undefined ? src.dailyTime : (existing ? existing.dailyTime : '04:00')).trim();
  const rawInterval = Number(src.intervalMinutes !== undefined ? src.intervalMinutes : (existing ? existing.intervalMinutes : 360));
  if (!Number.isFinite(rawInterval) || rawInterval < 5 || rawInterval > 10080) {
    throw httpError(400, 'Interval must be between 5 and 10080 minutes');
  }
  const intervalMinutes = Math.floor(rawInterval);
  const command = String(src.command !== undefined ? src.command : (existing ? existing.command : '')).replace(/[\r\n\0]/g, ' ').replace(/^\/+/, '').trim().slice(0, 300);
  const waitUntilEmpty = typeof src.waitUntilEmpty === 'boolean'
    ? src.waitUntilEmpty
    : (existing ? Boolean(existing.waitUntilEmpty) : type === 'restart');
  const announceRestart = typeof src.announceRestart === 'boolean'
    ? src.announceRestart
    : (existing ? Boolean(existing.announceRestart) : true);

  if (mode === 'daily' && !/^([01]\d|2[0-3]):([0-5]\d)$/.test(dailyTime)) {
    throw httpError(400, 'Daily time must be in HH:MM 24-hour format');
  }
  if (type === 'command' && !command) {
    throw httpError(400, 'Command task requires a console command');
  }

  const task = {
    id,
    name: name || (type === 'restart' ? 'Scheduled restart' : command.slice(0, 36)),
    type,
    mode,
    dailyTime,
    intervalMinutes,
    command: type === 'command' ? command : '',
    waitUntilEmpty: type === 'restart' ? waitUntilEmpty : false,
    announceRestart: type === 'restart' ? announceRestart : false,
    enabled,
    waitingForEmpty: existing ? Boolean(existing.waitingForEmpty) : false,
    lastRunAt: existing ? (existing.lastRunAt || null) : null,
    lastResult: existing ? (existing.lastResult || null) : null,
    nextRunAt: null,
  };
  if (task.enabled) {
    const keepNext = existing
      && existing.enabled
      && existing.mode === task.mode
      && existing.dailyTime === task.dailyTime
      && existing.intervalMinutes === task.intervalMinutes
      && existing.nextRunAt
      && existing.nextRunAt > Date.now();
    task.nextRunAt = keepNext ? existing.nextRunAt : computeNextRunAt(task);
  }
  return task;
}

class TaskScheduler {
  constructor(dataDir, { isRunning, getOnlineCount, isBusy, runCommand, runRestart, onLog = () => {} }) {
    this.file = path.join(dataDir, 'schedules.json');
    this.isRunning = isRunning;
    this.getOnlineCount = getOnlineCount;
    this.isBusy = isBusy;
    this.runCommand = runCommand;
    this.runRestart = runRestart;
    this.onLog = onLog;
    this.tasks = [];
    this.timer = null;
    this._runningIds = new Set();
  }

  async init() {
    const saved = await readJson(this.file, null).catch(() => null);
    if (saved && Array.isArray(saved.tasks)) {
      this.tasks = [];
      for (const raw of saved.tasks.slice(0, 30)) {
        try {
          const t = normalizeTask(raw, raw);
          t.waitingForEmpty = false;
          if (t.enabled && (!t.nextRunAt || t.nextRunAt <= Date.now())) {
            t.nextRunAt = computeNextRunAt(t);
          }
          this.tasks.push(t);
        } catch { /* ignore corrupted entry */ }
      }
    }
    this.start();
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => { this.tick().catch(() => {}); }, 30000);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async save() {
    this._saveChain = (this._saveChain || Promise.resolve()).then(
      () => writeJson(this.file, { version: 1, tasks: this.tasks }, 0o600).catch(() => {})
    );
    return this._saveChain;
  }

  list() {
    return this.tasks.map((t) => ({ ...t }));
  }

  async create(input) {
    if (this.tasks.length >= 25) throw httpError(400, 'Maximum of 25 scheduled tasks reached');
    const task = normalizeTask(input, null);
    this.tasks.push(task);
    await this.save();
    return { ...task };
  }

  async update(id, input) {
    const idx = this.tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw httpError(404, 'Scheduled task not found');
    const next = normalizeTask(input, this.tasks[idx]);
    if (!next.enabled) next.waitingForEmpty = false;
    this.tasks[idx] = next;
    await this.save();
    return { ...next };
  }

  async remove(id) {
    const idx = this.tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw httpError(404, 'Scheduled task not found');
    this.tasks.splice(idx, 1);
    await this.save();
    return { ok: true, id };
  }

  async runNow(id) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) throw httpError(404, 'Scheduled task not found');
    return this._execute(task, { manual: true });
  }

  async tick() {
    if (!this.tasks.length || this._ticking) return;
    this._ticking = true;
    try {
      const now = Date.now();
      let changed = false;
      for (const task of [...this.tasks]) {
        if (!task.enabled || this._runningIds.has(task.id)) continue;
        const due = task.waitingForEmpty || (task.nextRunAt && now >= task.nextRunAt);
        if (!due) continue;
        if (this.isBusy && this.isBusy()) continue;

        if (task.type === 'restart') {
          if (!this.isRunning()) {
            task.waitingForEmpty = false;
            task.lastRunAt = now;
            task.lastResult = 'Skipped (server offline)';
            task.nextRunAt = computeNextRunAt(task, now);
            changed = true;
            continue;
          }
          const online = Number(this.getOnlineCount ? this.getOnlineCount() : 0) || 0;
          if (task.waitUntilEmpty && online > 0) {
            if (!task.waitingForEmpty) {
              task.waitingForEmpty = true;
              task.lastResult = `Waiting for ${online} player(s) to leave`;
              this.onLog(`Scheduled restart "${task.name}" waiting until server is empty (${online} online).`, 'info');
              changed = true;
            }
            continue;
          }
        } else if (task.type === 'command' && !this.isRunning()) {
          task.lastRunAt = now;
          task.lastResult = 'Skipped (server offline)';
          task.nextRunAt = computeNextRunAt(task, now);
          changed = true;
          continue;
        }

        await this._execute(task, { manual: false });
        changed = true;
      }
      if (changed) await this.save();
    } finally {
      this._ticking = false;
    }
  }

  async _execute(taskRef, { manual = false } = {}) {
    const taskId = taskRef.id;
    if (this._runningIds.has(taskId)) return { ok: false, skipped: true };
    this._runningIds.add(taskId);
    const now = Date.now();
    const task = this.tasks.find((t) => t.id === taskId) || taskRef;
    try {
      task.waitingForEmpty = false;
      task.lastRunAt = now;
      if (!manual) task.nextRunAt = computeNextRunAt(task, now);

      if (task.type === 'command') {
        if (!this.isRunning()) {
          task.lastResult = 'Skipped (server offline)';
          await this.save();
          return { ok: false, result: task.lastResult };
        }
        await this.runCommand(task.command);
        task.lastResult = `Ran: ${task.command}`;
        this.onLog(`Scheduled task "${task.name}" executed command: ${task.command}`, 'info');
      } else {
        if (!this.isRunning()) {
          task.lastResult = 'Skipped (server offline)';
          await this.save();
          return { ok: false, result: task.lastResult };
        }
        task.lastResult = manual ? 'Manual restart triggered' : 'Restart triggered';
        await this.save();
        await this.runRestart(task, { manual });
      }
      await this.save();
      return { ok: true, result: task.lastResult };
    } catch (err) {
      task.lastResult = `Error: ${err && err.message ? err.message : err}`;
      await this.save();
      this.onLog(`Scheduled task "${task.name}" failed: ${task.lastResult}`, 'warn');
      return { ok: false, result: task.lastResult };
    } finally {
      this._runningIds.delete(task.id);
    }
  }
}

module.exports = { TaskScheduler, computeNextRunAt };
