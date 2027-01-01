'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { spawn } = require('child_process');
const { fetchJson, fetchText, downloadToFile, hostSuffix } = require('./net');
const { httpError, ensureDir, readJson, writeJson, atomicWrite, safeId, naturalCompare } = require('./util');
const { ensureEula } = require('./properties');

const MOJANG = hostSuffix('mojang.com');
const FABRIC = hostSuffix('fabricmc.net');
const FORGE = hostSuffix('minecraftforge.net');
const NEOFORGE = hostSuffix('neoforged.net');
const PAPER = hostSuffix('papermc.io');

const cache = new Map();
async function cached(key, ttlMs, loader) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const promise = Promise.resolve().then(loader);
  cache.set(key, { promise, expires: Date.now() + ttlMs });
  try {
    return await promise;
  } catch (err) {
    const cur = cache.get(key);
    if (cur && cur.promise === promise) cache.delete(key);
    throw err;
  }
}

function panelPaths(serverDir) {
  const dataDir = path.join(serverDir, '.panel');
  return {
    dataDir,
    installFile: path.join(dataDir, 'launch.json'),
    argsFile: path.join(dataDir, 'launch.args'),
    tmpDir: path.join(dataDir, 'tmp'),
    backupDir: path.join(dataDir, 'launch-backups'),
  };
}

async function readInstallInfo(serverDir) {
  const paths = panelPaths(serverDir);
  const meta = await readJson(paths.installFile, null).catch(() => null);
  if (meta && typeof meta === 'object' && typeof meta.loader === 'string') {
    return { ...meta, inferred: false };
  }
  // Infer the existing setup so the panel shows something useful before first install.
  try {
    const dir = path.join(serverDir, '.fabric', 'server');
    const entries = await fsp.readdir(dir);
    for (const name of entries) {
      const m = name.match(/^fabric-loader-server-(.+)-minecraft-(.+)\.jar$/);
      if (m) {
        return {
          loader: 'fabric',
          mcVersion: m[2],
          loaderVersion: m[1],
          jar: 'server-launch.jar',
          inferred: true,
        };
      }
    }
  } catch {
    /* no fabric install */
  }
  if (fs.existsSync(path.join(serverDir, 'server-launch.jar'))) {
    return { loader: 'fabric-or-custom', jar: 'server-launch.jar', inferred: true };
  }
  if (fs.existsSync(path.join(serverDir, 'server.jar'))) {
    return { loader: 'vanilla', jar: 'server.jar', inferred: true };
  }
  return { loader: 'unknown', inferred: true };
}

async function backupLaunchFiles(serverDir) {
  const paths = panelPaths(serverDir);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(paths.backupDir, stamp);
  await ensureDir(dest);
  const files = [
    [path.join(serverDir, 'server-launch.jar'), 'server-launch.jar'],
    [path.join(serverDir, 'server.jar'), 'server.jar'],
    [paths.installFile, 'launch.json'],
    [paths.argsFile, 'launch.args'],
  ];
  for (const [src, name] of files) {
    if (!fs.existsSync(src)) continue;
    try {
      await fsp.link(src, path.join(dest, name));
    } catch {
      await fsp.copyFile(src, path.join(dest, name)).catch(() => {});
    }
  }
  try {
    const dirs = (await fsp.readdir(paths.backupDir, { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()
      .reverse();
    for (const old of dirs.slice(5)) {
      await fsp.rm(path.join(paths.backupDir, old), { recursive: true, force: true });
    }
  } catch {
    /* ignore pruning errors */
  }
}

async function finalizeInstall(serverDir, meta, args) {
  const paths = panelPaths(serverDir);
  meta.installedAt = new Date().toISOString();
  meta.source = 'panel';
  await writeJson(paths.installFile, meta, 0o600);
  // One argument per line; start.sh reads this with mapfile.
  for (const arg of args) {
    if (typeof arg !== 'string' || /[\r\n]/.test(arg)) throw httpError(500, 'Invalid launch arguments');
  }
  await atomicWrite(paths.argsFile, args.join('\n') + '\n', 0o644);
  return meta;
}

function runProcess(cmd, args, { cwd, onLine, timeoutMs = 600000 }) {
  return new Promise((resolve, reject) => {
    const tail = [];
    const safeEnv = {};
    for (const k of ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'JAVA_HOME', 'USER']) {
      if (process.env[k] !== undefined) safeEnv[k] = process.env[k];
    }
    let child;
    try {
      child = spawn(cmd, args, { cwd, env: safeEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      return reject(err);
    }
    let settled = false;
    const finish = (err, code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve({ code, tail });
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
      finish(new Error(`Process timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
    if (timer.unref) timer.unref();
    const { StringDecoder } = require('string_decoder');
    const dec = new StringDecoder('utf8');
    let buf = '';
    const emitLine = (line) => {
      if (!line.trim()) return;
      tail.push(line);
      if (tail.length > 60) tail.shift();
      if (onLine) { try { onLine(line); } catch { /* ignore */ } }
    };
    const handle = (chunk) => {
      buf += dec.write(chunk);
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) emitLine(line);
      if (buf.length > 8192) {
        emitLine(buf.slice(0, 8192));
        buf = '';
      }
    };
    child.stdout.on('data', handle);
    child.stderr.on('data', handle);
    child.on('error', (err) => finish(err));
    child.on('close', (code) => {
      buf += dec.end();
      if (buf.trim()) emitLine(buf);
      finish(null, code);
    });
  });
}

function fileExists(p) {
  return fs.existsSync(p);
}

// ---------------- Vanilla ----------------

async function getVanillaManifest() {
  return cached('vanilla:manifest', 5 * 60 * 1000, async () => {
    const { data } = await fetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', MOJANG);
    if (!data || !Array.isArray(data.versions)) throw httpError(502, 'Invalid Mojang version manifest');
    return {
      latest: data.latest || {},
      versions: data.versions.map((v) => ({
        id: String(v.id),
        type: String(v.type),
        releaseTime: v.releaseTime,
        url: v.url,
        sha1: v.sha1,
      })),
    };
  });
}

async function listVanilla() {
  const manifest = await getVanillaManifest();
  return {
    latest: manifest.latest,
    versions: manifest.versions.map(({ id, type, releaseTime }) => ({ id, type, releaseTime })),
  };
}

async function installVanilla(serverDir, mcVersion, log) {
  safeId(mcVersion, 'Minecraft version', 64);
  const manifest = await getVanillaManifest();
  const entry = manifest.versions.find((v) => v.id === mcVersion);
  if (!entry) throw httpError(400, 'Unknown Minecraft version');
  log(`Fetching metadata for Minecraft ${mcVersion}…`);
  const { data } = await fetchJson(entry.url, MOJANG);
  const server = data && data.downloads && data.downloads.server;
  if (!server || !server.url) throw httpError(502, 'This Minecraft version has no server download');
  log('Downloading vanilla server jar…');
  await downloadToFile(server.url, path.join(serverDir, 'server.jar'), MOJANG, {
    hashes: server.sha1 ? { sha1: server.sha1 } : {},
    expectJar: true,
    maxBytes: 400 * 1024 * 1024,
    timeoutMs: 300000,
  });
  return finalizeInstall(
    serverDir,
    { loader: 'vanilla', mcVersion, loaderVersion: null, jar: 'server.jar' },
    ['-jar', 'server.jar', 'nogui']
  );
}

// ---------------- Fabric ----------------

async function getFabricGameVersions() {
  return cached('fabric:games', 5 * 60 * 1000, async () => {
    const { data } = await fetchJson('https://meta.fabricmc.net/v2/versions/game', FABRIC);
    if (!Array.isArray(data)) throw httpError(502, 'Invalid Fabric version list');
    return data;
  });
}

async function getFabricInstaller() {
  return cached('fabric:installer', 10 * 60 * 1000, async () => {
    const { data } = await fetchJson('https://meta.fabricmc.net/v2/versions/installer', FABRIC);
    if (!Array.isArray(data) || !data.length) throw httpError(502, 'Invalid Fabric installer list');
    return data.find((x) => x.stable) || data[0];
  });
}

async function listFabric(mcVersion) {
  safeId(mcVersion, 'Minecraft version', 64);
  const games = await getFabricGameVersions();
  if (!games.some((g) => g.version === mcVersion)) {
    throw httpError(400, 'Fabric does not support this Minecraft version');
  }
  const { data } = await fetchJson(
    `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}`,
    FABRIC
  );
  if (!Array.isArray(data)) throw httpError(502, 'Invalid Fabric loader list');
  const installer = await getFabricInstaller();
  return {
    loaders: data
      .filter((x) => x && x.loader && typeof x.loader.version === 'string')
      .map((x) => ({ version: x.loader.version, stable: Boolean(x.loader.stable) })),
    installer: { version: installer.version },
  };
}

async function installFabric(serverDir, mcVersion, loaderVersion, log) {
  const list = await listFabric(mcVersion);
  let loader = loaderVersion;
  if (!loader) {
    const stable = list.loaders.find((l) => l.stable);
    if (!stable) throw httpError(502, 'No Fabric loader available for this version');
    loader = stable.version;
  }
  if (!list.loaders.some((l) => l.version === loader)) {
    throw httpError(400, 'Unknown Fabric loader version for this Minecraft version');
  }
  const installer = list.installer.version;
  log(`Downloading Fabric server launcher (loader ${loader}, installer ${installer})…`);
  const url = `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}/${encodeURIComponent(loader)}/${encodeURIComponent(installer)}/server/jar`;
  await downloadToFile(url, path.join(serverDir, 'server-launch.jar'), FABRIC, {
    expectJar: true,
    maxBytes: 20 * 1024 * 1024,
    timeoutMs: 120000,
  });
  return finalizeInstall(
    serverDir,
    {
      loader: 'fabric',
      mcVersion,
      loaderVersion: loader,
      installerVersion: installer,
      jar: 'server-launch.jar',
    },
    ['-jar', 'server-launch.jar', 'nogui']
  );
}

// ---------------- Forge ----------------

function parseMavenVersions(xml) {
  const out = [];
  const re = /<version>\s*([^<\s]+)\s*<\/version>/g;
  let m;
  while ((m = re.exec(xml))) {
    if (/^[A-Za-z0-9._+~-]+$/.test(m[1])) out.push(m[1]);
  }
  return out;
}

async function getForgeVersionsAll() {
  return cached('forge:versions', 10 * 60 * 1000, async () => {
    const { text } = await fetchText(
      'https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml',
      FORGE,
      { maxBytes: 8 * 1024 * 1024 }
    );
    const versions = parseMavenVersions(text);
    if (!versions.length) throw httpError(502, 'Invalid Forge version metadata');
    return versions;
  });
}

async function listForge(mcVersion) {
  safeId(mcVersion, 'Minecraft version', 64);
  const all = await getForgeVersionsAll();
  const prefix = mcVersion + '-';
  const prefixAlt = mcVersion + '_';
  const versions = all
    .filter((v) => v.startsWith(prefix) || v.startsWith(prefixAlt))
    .map((v) => v.slice(mcVersion.length + 1))
    .filter((v) => /^[A-Za-z0-9._+~-]+$/.test(v))
    .sort((a, b) => naturalCompare(b, a))
    .slice(0, 100);
  return { versions };
}

async function installForge(serverDir, mcVersion, forgeVersion, log) {
  safeId(mcVersion, 'Minecraft version', 64);
  safeId(forgeVersion, 'Forge version', 64);
  const all = await getForgeVersionsAll();
  const full = `${mcVersion}-${forgeVersion}`;
  if (!all.includes(full) && !all.includes(`${mcVersion}_${forgeVersion}`)) {
    throw httpError(400, 'Unknown Forge version for this Minecraft version');
  }
  const coordinate = all.includes(full) ? full : `${mcVersion}_${forgeVersion}`;
  const paths = panelPaths(serverDir);
  await ensureDir(paths.tmpDir);
  const installerFile = path.join(paths.tmpDir, `forge-${coordinate}-installer.jar`);
  const url = `https://maven.minecraftforge.net/net/minecraftforge/forge/${encodeURIComponent(coordinate)}/forge-${encodeURIComponent(coordinate)}-installer.jar`;
  log(`Downloading Forge ${coordinate} installer…`);
  let result;
  try {
    await downloadToFile(url, installerFile, FORGE, {
      expectJar: true,
      maxBytes: 150 * 1024 * 1024,
      timeoutMs: 300000,
    });
    log('Running Forge installer (this can take several minutes)…');
    result = await runProcess('java', ['-jar', installerFile, '--installServer'], {
      cwd: serverDir,
      onLine: (line) => log(line),
      timeoutMs: 900000,
    });
  } finally {
    await fsp.rm(installerFile, { force: true }).catch(() => {});
  }
  if (result.code !== 0) {
    const tail = result.tail.slice(-8).join('\n');
    throw httpError(500, `Forge installer failed (exit ${result.code}). ${tail}`);
  }
  const argsRel = path.posix.join('libraries', 'net', 'minecraftforge', 'forge', coordinate, 'unix_args.txt');
  const argsFile = path.join(serverDir, ...argsRel.split('/'));
  if (fileExists(argsFile)) {
    const args = [];
    if (fileExists(path.join(serverDir, 'user_jvm_args.txt'))) args.push('@user_jvm_args.txt');
    args.push('@' + argsRel, 'nogui');
    return finalizeInstall(
      serverDir,
      { loader: 'forge', mcVersion, loaderVersion: forgeVersion, argsFile: argsRel, jar: null },
      args
    );
  }
  const candidates = [
    `forge-${coordinate}.jar`,
    `forge-${coordinate}-universal.jar`,
    `forge-${forgeVersion}.jar`,
  ];
  for (const candidate of candidates) {
    if (fileExists(path.join(serverDir, candidate))) {
      return finalizeInstall(
        serverDir,
        { loader: 'forge', mcVersion, loaderVersion: forgeVersion, jar: candidate },
        ['-jar', candidate, 'nogui']
      );
    }
  }
  throw httpError(500, 'Forge installer completed but no launch files were detected. Check the installer log.');
}

// ---------------- NeoForge ----------------

function neoForgePrefix(mcVersion) {
  if (mcVersion === '1.21') return '21.0.';
  if (mcVersion.startsWith('1.')) return mcVersion.slice(2) + '.';
  return mcVersion + '.';
}

async function getNeoForgeVersionsAll() {
  return cached('neoforge:versions', 10 * 60 * 1000, async () => {
    const { text } = await fetchText(
      'https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml',
      NEOFORGE,
      { maxBytes: 8 * 1024 * 1024 }
    );
    const versions = parseMavenVersions(text);
    if (!versions.length) throw httpError(502, 'Invalid NeoForge version metadata');
    return versions;
  });
}

async function listNeoForge(mcVersion) {
  safeId(mcVersion, 'Minecraft version', 64);
  if (mcVersion === '1.20.1') {
    throw httpError(400, 'NeoForge does not publish builds for 1.20.1 under this channel');
  }
  const all = await getNeoForgeVersionsAll();
  const prefix = neoForgePrefix(mcVersion);
  const versions = all
    .filter((v) => v.startsWith(prefix) && !/alpha|snapshot/i.test(v))
    .sort((a, b) => naturalCompare(b, a))
    .slice(0, 100);
  return { versions };
}

async function installNeoForge(serverDir, mcVersion, version, log) {
  safeId(mcVersion, 'Minecraft version', 64);
  safeId(version, 'NeoForge version', 64);
  const all = await getNeoForgeVersionsAll();
  if (!all.includes(version) || !version.startsWith(neoForgePrefix(mcVersion))) {
    throw httpError(400, 'Unknown NeoForge version for this Minecraft version');
  }
  const paths = panelPaths(serverDir);
  await ensureDir(paths.tmpDir);
  const installerFile = path.join(paths.tmpDir, `neoforge-${version}-installer.jar`);
  const url = `https://maven.neoforged.net/releases/net/neoforged/neoforge/${encodeURIComponent(version)}/neoforge-${encodeURIComponent(version)}-installer.jar`;
  log(`Downloading NeoForge ${version} installer…`);
  let result;
  try {
    await downloadToFile(url, installerFile, NEOFORGE, {
      expectJar: true,
      maxBytes: 150 * 1024 * 1024,
      timeoutMs: 300000,
    });
    log('Running NeoForge installer (this can take several minutes)…');
    result = await runProcess('java', ['-jar', installerFile, '--installServer'], {
      cwd: serverDir,
      onLine: (line) => log(line),
      timeoutMs: 900000,
    });
  } finally {
    await fsp.rm(installerFile, { force: true }).catch(() => {});
  }
  if (result.code !== 0) {
    const tail = result.tail.slice(-8).join('\n');
    throw httpError(500, `NeoForge installer failed (exit ${result.code}). ${tail}`);
  }
  const argsRel = path.posix.join('libraries', 'net', 'neoforged', 'neoforge', version, 'unix_args.txt');
  if (fileExists(path.join(serverDir, ...argsRel.split('/')))) {
    const args = [];
    if (fileExists(path.join(serverDir, 'user_jvm_args.txt'))) args.push('@user_jvm_args.txt');
    args.push('@' + argsRel, 'nogui');
    return finalizeInstall(
      serverDir,
      { loader: 'neoforge', mcVersion, loaderVersion: version, argsFile: argsRel, jar: null },
      args
    );
  }
  for (const candidate of [`neoforge-${version}.jar`, `neoforge-${version}-universal.jar`]) {
    if (fileExists(path.join(serverDir, candidate))) {
      return finalizeInstall(
        serverDir,
        { loader: 'neoforge', mcVersion, loaderVersion: version, jar: candidate },
        ['-jar', candidate, 'nogui']
      );
    }
  }
  throw httpError(500, 'NeoForge installer completed but no launch files were detected. Check the installer log.');
}

// ---------------- Paper ----------------

async function getPaperProject() {
  return cached('paper:project', 10 * 60 * 1000, async () => {
    const { data } = await fetchJson('https://fill.papermc.io/v3/projects/paper', PAPER);
    if (!data || !data.versions) throw httpError(502, 'Invalid PaperMC API response');
    const all = new Set();
    for (const family of Object.values(data.versions)) {
      if (Array.isArray(family)) for (const v of family) all.add(String(v));
    }
    return all;
  });
}

async function getPaperBuilds(mcVersion) {
  return cached(`paper:builds:${mcVersion}`, 5 * 60 * 1000, async () => {
    const { data } = await fetchJson(
      `https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(mcVersion)}/builds`,
      PAPER,
      { maxBytes: 16 * 1024 * 1024 }
    );
    if (!Array.isArray(data)) throw httpError(502, 'Invalid PaperMC builds response');
    return data;
  });
}

async function listPaper(mcVersion) {
  safeId(mcVersion, 'Minecraft version', 64);
  const all = await getPaperProject();
  if (!all.has(mcVersion)) throw httpError(400, 'Paper does not support this Minecraft version');
  const builds = await getPaperBuilds(mcVersion);
  return {
    builds: builds
      .slice()
      .sort((a, b) => b.id - a.id)
      .slice(0, 30)
      .map((b) => ({
        id: b.id,
        channel: b.channel || 'DEFAULT',
        time: b.time,
        size: b.downloads && b.downloads['server:default'] ? b.downloads['server:default'].size : null,
      })),
  };
}

async function installPaper(serverDir, mcVersion, buildId, log) {
  safeId(mcVersion, 'Minecraft version', 64);
  const all = await getPaperProject();
  if (!all.has(mcVersion)) throw httpError(400, 'Paper does not support this Minecraft version');
  const builds = await getPaperBuilds(mcVersion);
  let build;
  if (buildId !== undefined && buildId !== null && buildId !== '') {
    build = builds.find((b) => String(b.id) === String(buildId));
  } else {
    const stable = builds.filter((b) => b.channel === 'STABLE').sort((a, b) => b.id - a.id);
    build = stable[0] || builds.slice().sort((a, b) => b.id - a.id)[0];
  }
  if (!build) throw httpError(400, 'Unknown Paper build');
  const dl = build.downloads && build.downloads['server:default'];
  if (!dl || !dl.url) throw httpError(502, 'Paper build has no server download');
  log(`Downloading Paper ${mcVersion} build ${build.id}…`);
  await downloadToFile(dl.url, path.join(serverDir, 'server.jar'), PAPER, {
    hashes: dl.checksums && dl.checksums.sha256 ? { sha256: dl.checksums.sha256 } : {},
    expectJar: true,
    maxBytes: 400 * 1024 * 1024,
    timeoutMs: 300000,
  });
  return finalizeInstall(
    serverDir,
    { loader: 'paper', mcVersion, loaderVersion: `build ${build.id}`, build: build.id, jar: 'server.jar' },
    ['-jar', 'server.jar', 'nogui']
  );
}

async function installVersion(serverDir, body, log) {
  const loader = String(body.loader || '').toLowerCase();
  if (!['vanilla', 'fabric', 'forge', 'neoforge', 'paper'].includes(loader)) {
    throw httpError(400, 'Unsupported server loader');
  }
  const mcVersion = String(body.mcVersion || '');
  safeId(mcVersion, 'Minecraft version', 64);
  const paths = panelPaths(serverDir);
  await ensureDir(paths.dataDir);
  await backupLaunchFiles(serverDir);
  // EULA is accepted automatically for installs so startup never blocks on it.
  await ensureEula(serverDir);

  let meta;
  if (loader === 'vanilla') {
    meta = await installVanilla(serverDir, mcVersion, log);
  } else if (loader === 'fabric') {
    meta = await installFabric(serverDir, mcVersion, body.loaderVersion ? String(body.loaderVersion) : null, log);
  } else if (loader === 'forge') {
    meta = await installForge(serverDir, mcVersion, String(body.loaderVersion || ''), log);
  } else if (loader === 'neoforge') {
    meta = await installNeoForge(serverDir, mcVersion, String(body.loaderVersion || ''), log);
  } else {
    meta = await installPaper(serverDir, mcVersion, body.build, log);
  }
  return meta;
}

module.exports = {
  readInstallInfo,
  listVanilla,
  listFabric,
  listForge,
  listNeoForge,
  listPaper,
  installVersion,
  panelPaths,
  backupLaunchFiles,
};
