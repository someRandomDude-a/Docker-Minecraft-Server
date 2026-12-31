'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { fetchJson, fetchBuffer, downloadToFile, hostSuffix } = require('./net');
const {
  httpError,
  ensureDir,
  readJson,
  writeJson,
  safeFilename,
  safeId,
  sanitizeModFilename,
} = require('./util');

const MODRINTH = hostSuffix('modrinth.com');
const MOD_LOADERS = ['fabric', 'forge', 'neoforge', 'quilt'];
const SORTS = ['relevance', 'downloads', 'follows', 'newest', 'updated'];
const MAX_MOD_BYTES = 200 * 1024 * 1024;
const MAX_DEPENDENCY_STEPS = 40;

const projectCache = new Map();

function checkModrinthId(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    throw httpError(400, `Invalid Modrinth ${label}`);
  }
  return value;
}

function safeSlug(value) {
  return String(value || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'project';
}

function normalizeLoader(loader) {
  const l = String(loader || '').toLowerCase();
  if (l.startsWith('fabric')) return 'fabric';
  if (MOD_LOADERS.includes(l)) return l;
  return null;
}

function panelModsPaths(serverDir) {
  const dataDir = path.join(serverDir, '.panel');
  return {
    dataDir,
    manifestFile: path.join(dataDir, 'mods.json'),
    modsDir: path.join(serverDir, 'mods'),
  };
}

async function readManifest(serverDir) {
  const { manifestFile } = panelModsPaths(serverDir);
  const data = await readJson(manifestFile, null).catch(() => null);
  if (!data || typeof data !== 'object' || !data.mods || typeof data.mods !== 'object') {
    return { version: 1, mods: {} };
  }
  return data;
}

async function saveManifest(serverDir, manifest) {
  const { manifestFile } = panelModsPaths(serverDir);
  await writeJson(manifestFile, manifest, 0o600);
}

async function listModFiles(serverDir) {
  const { modsDir } = panelModsPaths(serverDir);
  try {
    const entries = await fsp.readdir(modsDir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && (e.name.endsWith('.jar') || e.name.endsWith('.jar.disabled')))
      .map((e) => e.name);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function baseModName(filename) {
  return filename.endsWith('.disabled') ? filename.slice(0, -'.disabled'.length) : filename;
}

async function hashFile(file) {
  const hash = crypto.createHash('sha1');
  const stream = fs.createReadStream(file);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

async function fetchProjectsByIds(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  if (unique.length === 1) {
    const id = unique[0];
    if (projectCache.has(id)) return new Map([[id, projectCache.get(id)]]);
  }
  const missing = unique.filter((id) => !projectCache.has(id));
  if (missing.length) {
    const { data } = await fetchJson(
      `https://api.modrinth.com/v2/projects?ids=${encodeURIComponent(JSON.stringify(missing))}`,
      MODRINTH,
      { timeoutMs: 12000 }
    );
    if (Array.isArray(data)) {
      for (const p of data) {
        if (p && p.id) {
          const slim = {
            id: p.id,
            slug: p.slug || p.id,
            title: p.title || p.slug || p.id,
            description: p.description || '',
            iconUrl: p.icon_url || null,
            projectType: p.project_type || 'mod',
            downloads: p.downloads || 0,
            categories: Array.isArray(p.categories) ? p.categories : [],
          };
          projectCache.set(p.id, slim);
          if (slim.slug) projectCache.set(slim.slug, slim);
        }
      }
    }
  }
  const out = new Map();
  for (const id of unique) if (projectCache.has(id)) out.set(id, projectCache.get(id));
  return out;
}

async function getProject(id) {
  checkModrinthId(id, 'project');
  const map = await fetchProjectsByIds([id]);
  return map.get(id) || { id, slug: id, title: id, description: '', iconUrl: null, categories: [] };
}

/**
 * Identify pre-existing / manually added mods by SHA1 against Modrinth, so updates
 * and dependency checks can match them by project instead of guessing filenames.
 */
async function identifyInstalledMods(serverDir, log = () => {}, timeoutMs = 8000) {
  const manifest = await readManifest(serverDir);
  const files = await listModFiles(serverDir);
  const existingKeys = new Set(Object.keys(manifest.mods));
  // Drop records for files that no longer exist.
  for (const key of existingKeys) {
    if (!files.includes(key)) {
      delete manifest.mods[key];
      existingKeys.delete(key);
    }
  }
  const unknown = files.filter((f) => !existingKeys.has(f));
  let changed = existingKeys.size !== Object.keys(manifest.mods).length;
  if (!unknown.length) {
    if (changed) await saveManifest(serverDir, manifest);
    return manifest;
  }

  const { modsDir } = panelModsPaths(serverDir);
  const byHash = new Map();
  for (const filename of unknown) {
    try {
      const hash = await hashFile(path.join(modsDir, filename));
      byHash.set(hash, filename);
    } catch {
      /* ignore unreadable file */
    }
  }
  if (!byHash.size) return manifest;

  let versions;
  try {
    const { data } = await fetchJson('https://api.modrinth.com/v2/version_files', MODRINTH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashes: [...byHash.keys()], algorithm: 'sha1' }),
      timeoutMs,
    });
    if (!data || typeof data !== 'object') return manifest;
    versions = Object.entries(data);
  } catch (err) {
    log(`Could not identify installed mods via Modrinth: ${err.message}`, 'debug');
    return manifest;
  }

  const projectIds = [...new Set(versions.map(([, v]) => v && v.project_id).filter(Boolean))];
  let projects = new Map();
  try {
    projects = await fetchProjectsByIds(projectIds);
  } catch {
    /* project info is optional */
  }

  let updated = false;
  for (const [hash, version] of versions) {
    const filename = byHash.get(hash);
    if (!filename || !version || !version.project_id) continue;
    const project = projects.get(version.project_id) || { slug: version.project_id, title: version.project_id, iconUrl: null };
    manifest.mods[filename] = {
      filename,
      projectId: version.project_id,
      slug: project.slug || version.project_id,
      title: project.title || version.project_id,
      iconUrl: project.iconUrl || null,
      versionId: version.id || null,
      versionNumber: version.version_number || version.name || null,
      versionType: version.version_type || null,
      loaders: Array.isArray(version.loaders) ? version.loaders : [],
      gameVersions: Array.isArray(version.game_versions) ? version.game_versions : [],
      identifiedBy: 'hash',
      installedAt: manifest.mods[filename]?.installedAt || new Date().toISOString(),
    };
    updated = true;
  }
  if (updated || changed) await saveManifest(serverDir, manifest);
  return manifest;
}

function findRecordByProject(manifest, projectId) {
  for (const [filename, rec] of Object.entries(manifest.mods)) {
    if (rec && rec.projectId === projectId) return { filename, rec };
  }
  return null;
}

async function fileExists(p) {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

// ---------------- Search / browsing ----------------

async function search(query) {
  const q = String(query.q || '').trim().slice(0, 120);
  const loader = normalizeLoader(query.loader);
  if (!loader) {
    throw httpError(400, 'Select a supported mod loader (Fabric, Forge, NeoForge or Quilt)');
  }
  let mc = '';
  if (query.mc) {
    if (typeof query.mc !== 'string' || !/^[A-Za-z0-9._+~-]{1,64}$/.test(query.mc)) {
      throw httpError(400, 'Invalid Minecraft version');
    }
    mc = query.mc;
  }
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 20, 1), 30);
  const offset = Math.min(Math.max(parseInt(query.offset, 10) || 0, 0), 1000);
  const index = SORTS.includes(query.sort) ? query.sort : 'relevance';

  const facets = [['project_type:mod'], [`categories:${loader}`]];
  if (mc) facets.push([`versions:${mc}`]);

  const params = new URLSearchParams({
    query: q,
    facets: JSON.stringify(facets),
    limit: String(limit),
    offset: String(offset),
    index,
  });
  const { data } = await fetchJson(`https://api.modrinth.com/v2/search?${params.toString()}`, MODRINTH, {
    timeoutMs: 15000,
  });
  if (!data || !Array.isArray(data.hits)) throw httpError(502, 'Invalid Modrinth search response');
  return {
    total: data.total_hits || 0,
    offset,
    limit,
    hits: data.hits.map((h) => ({
      projectId: h.project_id,
      slug: h.slug,
      title: h.title,
      description: h.description,
      author: h.author,
      iconUrl: h.icon_url || null,
      categories: Array.isArray(h.display_categories) && h.display_categories.length ? h.display_categories : h.categories || [],
      downloads: h.downloads || 0,
      follows: h.follows || 0,
      versions: Array.isArray(h.versions) ? h.versions.slice(-5).reverse() : [],
      projectType: h.project_type || 'mod',
    })),
  };
}

async function getCompatibleVersions(projectId, loader, mc) {
  checkModrinthId(projectId, 'project');
  const params = new URLSearchParams();
  if (loader) params.set('loaders', JSON.stringify([loader]));
  if (mc) params.set('game_versions', JSON.stringify([mc]));
  const { data } = await fetchJson(
    `https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}/version?${params.toString()}`,
    MODRINTH,
    { timeoutMs: 15000 }
  );
  if (!Array.isArray(data)) throw httpError(502, 'Invalid Modrinth version response');
  return data.slice().sort((a, b) => Date.parse(b.date_published || 0) - Date.parse(a.date_published || 0));
}

async function getVersion(versionId) {
  checkModrinthId(versionId, 'version');
  const { data } = await fetchJson(`https://api.modrinth.com/v2/version/${encodeURIComponent(versionId)}`, MODRINTH, {
    timeoutMs: 15000,
  });
  if (!data || typeof data !== 'object') throw httpError(404, 'Modrinth version not found');
  return data;
}

async function listProjectVersions(projectId, loaderRaw, mcRaw) {
  checkModrinthId(projectId, 'project');
  const loader = normalizeLoader(loaderRaw);
  if (!loader) throw httpError(400, 'Unsupported mod loader');
  let mc = '';
  if (mcRaw) {
    if (typeof mcRaw !== 'string' || !/^[A-Za-z0-9._+~-]{1,64}$/.test(mcRaw)) {
      throw httpError(400, 'Invalid Minecraft version');
    }
    mc = mcRaw;
  }
  const versions = await getCompatibleVersions(projectId, loader, mc);
  const project = await getProject(projectId).catch(() => null);
  return {
    project: project
      ? {
          projectId: project.id,
          slug: project.slug,
          title: project.title,
          description: project.description,
          iconUrl: project.iconUrl,
          categories: project.categories,
        }
      : null,
    versions: versions.map((v) => ({
      id: v.id,
      name: v.name,
      versionNumber: v.version_number,
      versionType: v.version_type,
      gameVersions: v.game_versions || [],
      loaders: v.loaders || [],
      datePublished: v.date_published,
      downloads: v.downloads || 0,
      dependencies: (v.dependencies || []).map((d) => ({
        projectId: d.project_id || null,
        dependencyType: d.dependency_type,
      })),
    })),
  };
}

// ---------------- Installing ----------------

function pickPrimaryFile(version) {
  if (!version || !Array.isArray(version.files) || !version.files.length) return null;
  return version.files.find((f) => f && f.primary) || version.files[0];
}

function validateModFileUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) throw httpError(502, 'Invalid mod file URL');
  return url;
}

async function resolveInstallContext(body, meta) {
  let loader;
  if (body.loader) {
    loader = normalizeLoader(body.loader);
    if (!loader) throw httpError(400, 'Unsupported mod loader');
  } else {
    loader = normalizeLoader(meta.loader);
    if (!loader) {
      throw httpError(400, 'Current server loader does not support mods. Install Fabric, Forge, NeoForge or Quilt first.');
    }
  }
  let mc = '';
  const rawMc = body.mcVersion || meta.mcVersion || '';
  if (rawMc) {
    if (typeof rawMc !== 'string' || !/^[A-Za-z0-9._+~-]{1,64}$/.test(rawMc)) {
      throw httpError(400, 'Invalid Minecraft version');
    }
    mc = rawMc;
  }
  if (!mc) throw httpError(400, 'Minecraft version is required');
  return { loader, mc };
}

async function installMod(serverDir, body, meta, log = () => {}, options = {}) {
  const { loader, mc } = await resolveInstallContext(body, meta);
  const configuredMax = Number(options.maxBytes);
  const maxModBytes = Number.isFinite(configuredMax) && configuredMax > 0 ? Math.min(MAX_MOD_BYTES, configuredMax) : MAX_MOD_BYTES;
  const requestedProject = checkModrinthId(String(body.projectId || ''), 'project');
  let targetVersion;
  if (body.versionId) {
    targetVersion = await getVersion(checkModrinthId(String(body.versionId), 'version'));
  } else {
    const versions = await getCompatibleVersions(requestedProject, loader, mc);
    targetVersion = versions[0];
    if (!targetVersion) {
      throw httpError(400, `No compatible version found for ${loader} ${mc}`);
    }
  }
  if (Array.isArray(targetVersion.loaders) && targetVersion.loaders.length && !targetVersion.loaders.includes(loader)) {
    throw httpError(400, `Selected version does not support ${loader}`);
  }
  if (
    Array.isArray(targetVersion.game_versions) &&
    targetVersion.game_versions.length &&
    !targetVersion.game_versions.includes(mc)
  ) {
    throw httpError(400, `Selected version does not support Minecraft ${mc}`);
  }

  const manifest = await identifyInstalledMods(serverDir, log).catch(() => readManifest(serverDir));
  const { modsDir } = panelModsPaths(serverDir);
  await ensureDir(modsDir);

  const installed = [];
  const skipped = [];
  const processedProjects = new Set();
  const queue = [
    {
      version: targetVersion,
      projectId: targetVersion.project_id || requestedProject,
      dependency: false,
    },
  ];

  let steps = 0;
  while (queue.length && steps < MAX_DEPENDENCY_STEPS) {
    steps++;
    const item = queue.shift();
    const version = item.version;
    const projectId = version.project_id || item.projectId;
    if (!projectId || processedProjects.has(projectId)) continue;
    processedProjects.add(projectId);

    const primary = pickPrimaryFile(version);
    if (!primary || !primary.filename || !primary.url) {
      if (item.dependency) {
        skipped.push({ projectId, reason: 'No downloadable file' });
        log(`Dependency ${projectId} has no downloadable file; skipping.`, 'warn');
        continue;
      }
      throw httpError(502, 'Modrinth version has no downloadable file');
    }
    const filename = sanitizeModFilename(primary.filename);
    const url = validateModFileUrl(primary.url);

    let project;
    try {
      project = await getProject(projectId);
    } catch {
      project = { id: projectId, slug: projectId, title: projectId, iconUrl: null };
    }
    const slug = safeSlug(project.slug);
    const title = project.title || filename;

    if (item.dependency) {
      const existingRecord = findRecordByProject(manifest, projectId);
      if (existingRecord && (await fileExists(path.join(modsDir, existingRecord.filename)))) {
        skipped.push({ projectId, slug, title, filename: existingRecord.filename, reason: 'Already installed' });
        log(`Dependency already installed: ${title}`, 'debug');
        continue;
      }
      // Exact filename match that has not been identified yet.
      let alreadyPresent = false;
      for (const candidate of [filename, filename + '.disabled']) {
        if (await fileExists(path.join(modsDir, candidate))) {
          skipped.push({ projectId, slug, title, filename: candidate, reason: 'Already installed' });
          alreadyPresent = true;
          break;
        }
      }
      if (alreadyPresent) continue;
    }

    const expectedSize = Number(primary.size) || 0;
    if (expectedSize > maxModBytes) throw httpError(413, 'Mod file exceeds the configured upload limit');

    const hashes = {};
    if (primary.hashes && typeof primary.hashes === 'object') {
      if (primary.hashes.sha512) hashes.sha512 = primary.hashes.sha512;
      if (primary.hashes.sha1) hashes.sha1 = primary.hashes.sha1;
    }

    log(`Downloading ${title} ${version.version_number || version.name || ''}`.trim() + '…');
    const dest = path.join(modsDir, filename);
    await downloadToFile(url, dest, MODRINTH, {
      hashes,
      expectJar: true,
      maxBytes: maxModBytes,
      timeoutMs: 240000,
    });

    // Remove older files from this same project that the panel knows about.
    const previous = findRecordByProject(manifest, projectId);
    if (previous && previous.filename !== filename) {
      await fsp.rm(path.join(modsDir, previous.filename), { force: true }).catch(() => {});
      delete manifest.mods[previous.filename];
    }
    for (const [key, rec] of Object.entries(manifest.mods)) {
      if (key !== filename && rec && rec.projectId === projectId) delete manifest.mods[key];
    }

    manifest.mods[filename] = {
      filename,
      projectId,
      slug,
      title,
      iconUrl: project.iconUrl || null,
      versionId: version.id || null,
      versionNumber: version.version_number || version.name || null,
      versionType: version.version_type || null,
      loaders: Array.isArray(version.loaders) ? version.loaders : [loader],
      gameVersions: Array.isArray(version.game_versions) ? version.game_versions : [mc],
      installedBy: 'panel',
      installedAt: new Date().toISOString(),
    };
    await saveManifest(serverDir, manifest);
    installed.push({
      projectId,
      slug,
      title,
      filename,
      versionId: version.id || null,
      versionNumber: manifest.mods[filename].versionNumber,
      dependency: item.dependency,
    });

    for (const dep of version.dependencies || []) {
      if (!dep || dep.dependency_type !== 'required' || !dep.project_id) continue;
      const depProjectId = dep.project_id;
      if (processedProjects.has(depProjectId)) continue;
      let depVersion = null;
      if (dep.version_id) {
        try {
          depVersion = await getVersion(dep.version_id);
        } catch {
          depVersion = null;
        }
      }
      if (!depVersion) {
        try {
          const list = await getCompatibleVersions(depProjectId, loader, mc);
          depVersion = list[0] || null;
        } catch (err) {
          log(`Could not resolve dependency ${depProjectId}: ${err.message}`, 'warn');
        }
      }
      if (!depVersion) {
        skipped.push({ projectId: depProjectId, reason: `No compatible version for ${loader} ${mc}` });
        log(`No compatible version found for required dependency ${depProjectId}.`, 'warn');
        continue;
      }
      if (
        Array.isArray(depVersion.loaders) &&
        depVersion.loaders.length &&
        !depVersion.loaders.includes(loader)
      ) {
        try {
          const list = await getCompatibleVersions(depProjectId, loader, mc);
          if (list[0]) depVersion = list[0];
          else {
            skipped.push({ projectId: depProjectId, reason: `No compatible ${loader} version` });
            log(`Dependency ${depProjectId} does not support ${loader}; skipping.`, 'warn');
            continue;
          }
        } catch {
          skipped.push({ projectId: depProjectId, reason: `Could not resolve ${loader} version` });
          continue;
        }
      }
      queue.push({ version: depVersion, projectId: depVersion.project_id || depProjectId, dependency: true });
    }
  }

  if (queue.length) log('Stopped resolving dependencies at the safety limit.', 'warn');
  return { installed, skipped, loader, mcVersion: mc };
}

// ---------------- Installed mods management ----------------

async function listMods(serverDir, log = () => {}) {
  let manifest;
  try {
    manifest = await identifyInstalledMods(serverDir, log);
  } catch {
    manifest = await readManifest(serverDir);
  }
  const { modsDir } = panelModsPaths(serverDir);
  const files = await listModFiles(serverDir);
  const mods = [];
  for (const filename of files) {
    let stat;
    try {
      stat = await fsp.stat(path.join(modsDir, filename));
    } catch {
      continue;
    }
    const rec = manifest.mods[filename] || null;
    mods.push({
      filename,
      baseName: baseModName(filename),
      enabled: filename.endsWith('.jar'),
      size: stat.size,
      modifiedAt: stat.mtimeMs,
      projectId: rec?.projectId || null,
      slug: rec?.slug || null,
      title: rec?.title || null,
      iconUrl: rec?.iconUrl || null,
      versionNumber: rec?.versionNumber || null,
      versionId: rec?.versionId || null,
      loaders: rec?.loaders || [],
      gameVersions: rec?.gameVersions || [],
    });
  }
  mods.sort((a, b) => (a.title || a.filename).localeCompare(b.title || b.filename));
  return { mods, loader: null };
}

/**
 * Ask Modrinth for the newest compatible version of every installed mod. Only
 * entries whose latest version id differs from the installed one are returned,
 * so the UI can offer one-click updates.
 */
async function checkModUpdates(serverDir, options = {}) {
  const log = options.log || (() => {});
  const manifest = await identifyInstalledMods(serverDir, log).catch(() => readManifest(serverDir));
  const { modsDir } = panelModsPaths(serverDir);
  const files = await listModFiles(serverDir);
  const byHash = new Map();
  for (const filename of files) {
    try {
      const hash = await hashFile(path.join(modsDir, filename));
      byHash.set(hash, filename);
    } catch {
      /* unreadable file */
    }
  }
  if (!byHash.size) return { updates: [], checked: 0 };
  const loader = options.loader ? normalizeLoader(options.loader) : '';
  const mc = typeof options.mc === 'string' ? options.mc.trim().slice(0, 40) : '';
  const requestBody = { hashes: [...byHash.keys()], algorithm: 'sha1' };
  if (loader) requestBody.loaders = [loader];
  if (mc) requestBody.game_versions = [mc];
  let data;
  try {
    ({ data } = await fetchJson('https://api.modrinth.com/v2/version_files/update', MODRINTH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
      timeoutMs: Number(options.timeoutMs) || 20000,
    }));
  } catch (err) {
    throw httpError(502, `Could not check Modrinth for updates: ${err.message}`);
  }
  if (!data || typeof data !== 'object') return { updates: [], checked: byHash.size };
  const updates = [];
  for (const [hash, latest] of Object.entries(data)) {
    const filename = byHash.get(hash);
    if (!filename || !latest || !latest.id) continue;
    const rec = manifest.mods[filename];
    if (rec && rec.versionId && rec.versionId === latest.id) continue;
    const primary = pickPrimaryFile(latest);
    if (!primary || !primary.filename || !primary.url) continue;
    try {
      validateModFileUrl(primary.url);
    } catch {
      continue;
    }
    updates.push({
      filename,
      projectId: latest.project_id || rec?.projectId || null,
      title: rec?.title || latest.project_id || filename,
      iconUrl: rec?.iconUrl || null,
      currentVersionId: rec?.versionId || null,
      currentVersionNumber: rec?.versionNumber || null,
      latestVersionId: latest.id,
      latestVersionNumber: latest.version_number || latest.name || null,
      latestVersionType: latest.version_type || null,
      latestFilename: sanitizeModFilename(primary.filename),
      loaders: Array.isArray(latest.loaders) ? latest.loaders : [],
      gameVersions: Array.isArray(latest.game_versions) ? latest.game_versions : [],
      size: Number(primary.size) || 0,
    });
  }
  updates.sort((a, b) => (a.title || a.filename).localeCompare(b.title || b.filename));
  return { updates, checked: byHash.size };
}

async function toggleMod(serverDir, filenameRaw) {
  const filename = safeFilename(filenameRaw);
  const { modsDir } = panelModsPaths(serverDir);
  if (!filename.endsWith('.jar') && !filename.endsWith('.jar.disabled')) {
    throw httpError(400, 'Only .jar files can be toggled');
  }
  const source = path.join(modsDir, filename);
  if (!(await fileExists(source))) throw httpError(404, 'Mod file not found');
  const targetName = filename.endsWith('.disabled') ? filename.slice(0, -'.disabled'.length) : filename + '.disabled';
  safeFilename(targetName);
  const target = path.join(modsDir, targetName);
  if (await fileExists(target)) throw httpError(409, `A file named ${targetName} already exists`);
  await fsp.rename(source, target);
  const manifest = await readManifest(serverDir);
  if (manifest.mods[filename]) {
    const rec = manifest.mods[filename];
    delete manifest.mods[filename];
    rec.filename = targetName;
    manifest.mods[targetName] = rec;
    await saveManifest(serverDir, manifest);
  }
  return { filename: targetName, enabled: targetName.endsWith('.jar') };
}

async function deleteMod(serverDir, filenameRaw) {
  const filename = safeFilename(filenameRaw);
  const { modsDir } = panelModsPaths(serverDir);
  if (!filename.endsWith('.jar') && !filename.endsWith('.jar.disabled')) {
    throw httpError(400, 'Only .jar files can be deleted');
  }
  const file = path.join(modsDir, filename);
  if (!(await fileExists(file))) throw httpError(404, 'Mod file not found');
  await fsp.rm(file, { force: true });
  const manifest = await readManifest(serverDir);
  if (manifest.mods[filename]) {
    delete manifest.mods[filename];
    await saveManifest(serverDir, manifest);
  }
  return { deleted: filename };
}

// ---------------- Icon proxy ----------------

const iconCache = new Map();
const ICON_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

async function fetchIcon(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length > 1000) throw httpError(400, 'Invalid icon URL');
  const key = rawUrl;
  const hit = iconCache.get(key);
  if (hit && hit.expires > Date.now()) return hit;
  const { buffer, contentType } = await fetchBuffer(rawUrl, MODRINTH, {
    maxBytes: 1024 * 1024,
    timeoutMs: 12000,
    accept: 'image/*',
  });
  const type = contentType.split(';')[0].trim().toLowerCase();
  if (!ICON_TYPES.has(type)) throw httpError(502, 'Unsupported icon content type');
  const entry = { buffer, contentType: type, expires: Date.now() + 60 * 60 * 1000 };
  iconCache.set(key, entry);
  if (iconCache.size > 80) {
    const oldest = iconCache.keys().next().value;
    iconCache.delete(oldest);
  }
  return entry;
}

module.exports = {
  MOD_LOADERS,
  normalizeLoader,
  search,
  listProjectVersions,
  installMod,
  listMods,
  checkModUpdates,
  toggleMod,
  deleteMod,
  fetchIcon,
  identifyInstalledMods,
};
