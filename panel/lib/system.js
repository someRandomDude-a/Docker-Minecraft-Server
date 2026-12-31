'use strict';

const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');

let lastCpuSample = null;
const CPU_COUNT = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;

async function readFirst(...files) {
  for (const file of files) {
    try {
      return await fsp.readFile(file, 'utf8');
    } catch {
      /* try next */
    }
  }
  return null;
}

async function getMemoryInfo() {
  let limit = 0;
  let used = 0;

  const maxRaw = await readFirst('/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes');
  const curRaw = await readFirst('/sys/fs/cgroup/memory.current', '/sys/fs/cgroup/memory/memory.usage_in_bytes');
  if (maxRaw) {
    const trimmed = maxRaw.trim();
    const parsed = trimmed === 'max' ? NaN : Number(trimmed);
    if (Number.isFinite(parsed) && parsed > 0 && parsed < 2 ** 55) limit = parsed;
  }
  if (curRaw) {
    const parsed = Number(curRaw.trim());
    if (Number.isFinite(parsed) && parsed >= 0) used = parsed;
  }
  if (!limit) limit = os.totalmem();
  if (!used) used = os.totalmem() - os.freemem();
  return { limitBytes: limit, usedBytes: Math.min(used, limit) };
}

async function getProcessInfo(pid) {
  if (!pid) return { rssBytes: 0, cpuPercent: 0 };
  let rssBytes = 0;
  try {
    const status = await fsp.readFile(`/proc/${pid}/status`, 'utf8');
    const m = status.match(/^VmRSS:\s+(\d+)\s+kB$/m);
    if (m) rssBytes = Number(m[1]) * 1024;
  } catch {
    /* not on Linux or process gone */
  }

  let cpuPercent = 0;
  try {
    const stat = await fsp.readFile(`/proc/${pid}/stat`, 'utf8');
    const close = stat.lastIndexOf(')');
    if (close > 0) {
      const fields = stat.slice(close + 2).trim().split(/\s+/);
      const utime = Number(fields[11]) || 0;
      const stime = Number(fields[12]) || 0;
      const ticks = utime + stime;
      const now = Date.now();
      if (lastCpuSample && lastCpuSample.pid === pid && now > lastCpuSample.time) {
        // Linux USER_HZ is 100 on virtually all systems.
        const deltaTicks = Math.max(0, ticks - lastCpuSample.ticks);
        const deltaMs = now - lastCpuSample.time;
        cpuPercent = Math.min(100 * CPU_COUNT, (deltaTicks / 100 / (deltaMs / 1000)) * 100);
      }
      lastCpuSample = { pid, ticks, time: now };
    }
  } catch {
    /* ignore */
  }
  return { rssBytes, cpuPercent: Math.round(cpuPercent * 10) / 10 };
}

async function getDiskInfo(serverDir) {
  try {
    const stats = await fsp.statfs(serverDir);
    const total = stats.blocks * stats.bsize;
    const free = stats.bavail * stats.bsize;
    return { totalBytes: total, usedBytes: total - free, freeBytes: free };
  } catch {
    return { totalBytes: 0, usedBytes: 0, freeBytes: 0 };
  }
}

async function directorySize(dir, maxEntries = 100000) {
  let total = 0;
  let count = 0;
  const stack = [dir];
  while (stack.length && count < maxEntries) {
    const current = stack.pop();
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      count++;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) {
        try {
          total += (await fsp.stat(full)).size;
        } catch {
          /* ignore */
        }
      }
    }
  }
  return total;
}

async function getSystemInfo(serverDir, pid) {
  const [memory, processInfo, disk] = await Promise.all([
    getMemoryInfo(),
    getProcessInfo(pid),
    getDiskInfo(serverDir),
  ]);
  return {
    memory,
    process: processInfo,
    disk,
    cpuCount: CPU_COUNT,
    loadAvg: os.loadavg ? os.loadavg().map((n) => Math.round(n * 100) / 100) : [],
    hostUptimeSec: Math.floor(os.uptime()),
  };
}

module.exports = { getSystemInfo, directorySize };
