'use strict';

/**
 * Lightweight server-scoped metrics ring buffer.
 *
 * Stored in `<serverDir>/.panel/metrics.json` so every server tracks its own
 * player count, TPS, memory, and CPU history cleanly (last 180 points).
 */

const path = require('path');
const { readJson, writeJson } = require('./util');

const MAX_POINTS = 1440; // 24h at 1-minute resolution (compact ~120KB JSON)
const SAMPLE_INTERVAL_MS = 60 * 1000;
const RANGE_MS = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
};

function downsamplePoints(pts, maxOut = 120) {
  if (pts.length <= maxOut) return pts;
  const bucketSize = pts.length / maxOut;
  const out = [];
  for (let i = 0; i < maxOut; i++) {
    const start = Math.floor(i * bucketSize);
    const end = Math.min(pts.length, Math.floor((i + 1) * bucketSize));
    if (end <= start) continue;
    let playersMax = 0;
    let memSum = 0;
    let memBytesMax = 0;
    let cpuSum = 0;
    let tpsSum = 0;
    let tpsN = 0;
    let onlineAny = false;
    let maxPlayers = 0;
    const last = pts[end - 1];
    for (let j = start; j < end; j++) {
      const p = pts[j];
      if (p.players > playersMax) playersMax = p.players;
      if (p.maxPlayers > maxPlayers) maxPlayers = p.maxPlayers;
      memSum += p.memPct || 0;
      if ((p.memUsedBytes || 0) > memBytesMax) memBytesMax = p.memUsedBytes || 0;
      cpuSum += p.cpuPct || 0;
      if (typeof p.tps === 'number') { tpsSum += p.tps; tpsN++; }
      if (p.online) onlineAny = true;
    }
    const count = end - start;
    out.push({
      t: last.t,
      online: onlineAny,
      players: playersMax,
      maxPlayers,
      tps: tpsN ? Math.round((tpsSum / tpsN) * 10) / 10 : null,
      memPct: Math.round((memSum / count) * 10) / 10,
      memUsedBytes: memBytesMax,
      cpuPct: Math.round((cpuSum / count) * 10) / 10,
    });
  }
  return out;
}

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
    this.firstTimer = setTimeout(() => { this.firstTimer = null; this.sample().catch(() => {}); }, 8000);
    if (this.firstTimer.unref) this.firstTimer.unref();
    this.timer = setInterval(() => { this.sample().catch(() => {}); }, SAMPLE_INTERVAL_MS);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.firstTimer) {
      clearTimeout(this.firstTimer);
      this.firstTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sample() {
    if (typeof this.collectFn !== 'function' || this._sampling) return;
    this._sampling = true;
    try {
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
      this._seq = (this._seq || 0) + 1;
      this.dirty = true;
      // Persist immediately at most every 2 minutes to reduce disk churn.
      if (Date.now() - this.lastWriteAt > 2 * 60 * 1000) {
        await this.flush();
      }
    } finally {
      this._sampling = false;
    }
  }

  async flush() {
    if (!this.dirty) return;
    if (this._flushing) return this._flushing;
    this._flushing = (async () => {
      try {
        while (this.dirty) {
          const seq = this._seq || 0;
          const snapPoints = [...this.points];
          this.lastWriteAt = Date.now();
          this.dirty = false;
          try {
            await writeJson(this.file, { version: 1, points: snapPoints }, 0o600);
          } catch {
            this.dirty = true;
            break;
          }
          if ((this._seq || 0) !== seq) this.dirty = true;
        }
      } finally {
        this._flushing = null;
      }
    })();
    return this._flushing;
  }

  getSummary(range = '1h', fallbackMemLimitBytes = 0) {
    const key = Object.prototype.hasOwnProperty.call(RANGE_MS, range) ? range : '1h';
    const cutoff = Date.now() - RANGE_MS[key];
    const memLimit = Number(fallbackMemLimitBytes) > 0 ? Number(fallbackMemLimitBytes) : 0;
    const pts = this.points
      .filter((p) => p.t >= cutoff)
      .map((p) => {
        if ((!p.memPct || p.memPct <= 0) && p.memUsedBytes > 0 && memLimit > 0) {
          return { ...p, memPct: Math.min(100, Math.round((p.memUsedBytes / memLimit) * 1000) / 10) };
        }
        return p;
      });
    let peakPlayers = 0;
    let peakMemPct = 0;
    let peakCpuPct = 0;
    let avgTpsSum = 0;
    let minTps = null;
    let avgTpsN = 0;
    let onlineSamples = 0;
    for (const p of pts) {
      if (p.players > peakPlayers) peakPlayers = p.players;
      if ((p.memPct || 0) > peakMemPct) peakMemPct = p.memPct || 0;
      if ((p.cpuPct || 0) > peakCpuPct) peakCpuPct = p.cpuPct || 0;
      if (p.online) onlineSamples++;
      if (typeof p.tps === 'number') {
        avgTpsSum += p.tps;
        avgTpsN++;
        if (minTps === null || p.tps < minTps) minTps = p.tps;
      }
    }
    return {
      range: key,
      points: downsamplePoints(pts, 120),
      stats: {
        samples: pts.length,
        totalStored: this.points.length,
        peakPlayers,
        peakMemPct: Math.round(peakMemPct * 10) / 10,
        peakCpuPct: Math.round(peakCpuPct * 10) / 10,
        avgTps: avgTpsN ? Math.round((avgTpsSum / avgTpsN) * 10) / 10 : null,
        minTps: minTps !== null ? Math.round(minTps * 10) / 10 : null,
        uptimePct: pts.length ? Math.round((onlineSamples / pts.length) * 1000) / 10 : 0,
      },
    };
  }
}

module.exports = { MetricsTracker, RANGE_MS };
