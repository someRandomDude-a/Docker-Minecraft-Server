'use strict';

/**
 * Lightweight server-scoped metrics ring buffer.
 *
 * Stored in `<serverDir>/.panel/metrics.json` so every server tracks its own
 * player count, TPS, memory, and CPU history cleanly (last 180 points).
 */

const path = require('path');
const { readJson, writeJson } = require('./util');

const MAX_POINTS = 180;
const SAMPLE_INTERVAL_MS = 60 * 1000;

class MetricsTracker {
  constructor(dataDir, collectFn) {
    this.file = path.join(dataDir, 'metrics.json');
    this.collectFn = collectFn;
    this.points = [];
    this.timer = null;
    this.dirty = false;
    this.lastWriteAt = 0;
  }

  async init() {
    const saved = await readJson(this.file, null).catch(() => null);
    if (saved && Array.isArray(saved.points)) {
      this.points = saved.points.slice(-MAX_POINTS).filter((p) => p && Number.isFinite(p.t));
    }
    this.start();
  }

  start() {
    if (this.timer) return;
    // Sample once quickly after startup, then every minute.
    const first = setTimeout(() => { this.sample().catch(() => {}); }, 8000);
    if (first.unref) first.unref();
    this.timer = setInterval(() => { this.sample().catch(() => {}); }, SAMPLE_INTERVAL_MS);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sample() {
    if (typeof this.collectFn !== 'function') return;
    const snap = await this.collectFn();
    if (!snap) return;
    const prev = this.points.length ? this.points[this.points.length - 1] : null;
    // Idle guard: if Minecraft is offline and the previous point was already offline,
    // skip pushing/writing duplicate idle points to save CPU, RAM, and disk writes.
    if (!snap.online && prev && !prev.online && Date.now() - prev.t < 15 * 60 * 1000) {
      return;
    }
    const point = {
      t: Date.now(),
      online: Boolean(snap.online),
      players: Math.max(0, Number(snap.players) || 0),
      maxPlayers: Math.max(0, Number(snap.maxPlayers) || 0),
      tps: typeof snap.tps === 'number' && Number.isFinite(snap.tps) ? Math.round(snap.tps * 10) / 10 : null,
      memPct: typeof snap.memPct === 'number' && Number.isFinite(snap.memPct) ? Math.round(snap.memPct * 10) / 10 : 0,
      memUsedBytes: Math.max(0, Number(snap.memUsedBytes) || 0),
      cpuPct: typeof snap.cpuPct === 'number' && Number.isFinite(snap.cpuPct) ? Math.round(snap.cpuPct * 10) / 10 : 0,
    };
    this.points.push(point);
    if (this.points.length > MAX_POINTS) this.points.splice(0, this.points.length - MAX_POINTS);
    this.dirty = true;
    // Persist immediately at most every 2 minutes to reduce disk churn.
    if (Date.now() - this.lastWriteAt > 2 * 60 * 1000) {
      await this.flush();
    }
  }

  async flush() {
    if (!this.dirty) return;
    this.dirty = false;
    this.lastWriteAt = Date.now();
    await writeJson(this.file, { version: 1, points: this.points }, 0o600).catch(() => {});
  }

  getSummary() {
    const pts = this.points;
    let peakPlayers = 0;
    let avgTpsSum = 0;
    let avgTpsN = 0;
    let onlineSamples = 0;
    for (const p of pts) {
      if (p.players > peakPlayers) peakPlayers = p.players;
      if (p.online) onlineSamples++;
      if (typeof p.tps === 'number') { avgTpsSum += p.tps; avgTpsN++; }
    }
    return {
      points: pts,
      stats: {
        samples: pts.length,
        peakPlayers,
        avgTps: avgTpsN ? Math.round((avgTpsSum / avgTpsN) * 10) / 10 : null,
        uptimePct: pts.length ? Math.round((onlineSamples / pts.length) * 1000) / 10 : 0,
      },
    };
  }
}

module.exports = { MetricsTracker };
