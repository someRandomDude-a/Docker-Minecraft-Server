'use strict';

/**
 * Dynamic Minecraft asset extractor & cache:
 *  - Extracts advancement trees (structure, parents, frames, icons, lang strings)
 *    directly from the server JAR, installed mod JARs, and world datapacks so
 *    any MC version or modded advancement tab appears automatically.
 *  - Serves real pixel-art PNG textures for inventory, ender chest, and
 *    advancements — extracted from mod JARs for modded items and lazily cached
 *    from Mojang's official client JAR for vanilla items.
 *  - Caches real Minecraft skin head/face avatars for player cards.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { ZipReader } = require('./zip');
const { fetchJson, fetchBuffer, downloadToFile, hostSuffix } = require('./net');
const { ensureDir, readJson, writeJson, atomicWrite, AsyncLock } = require('./util');

const MOJANG_META = hostSuffix('mojang.com');
const MC_HEADS = hostSuffix('mc-heads.net');

const ASSET_ID_RE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const SIMPLE_NAME_RE = /^[a-z0-9_./-]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const advLock = new AsyncLock();
const vanillaLock = new AsyncLock();
const modTexIndexCache = new Map(); // serverDir -> { sig, entries: Map<ns:item|block, {jar, entry}> }
const modTexIndexInFlight = new Map();
const hudSpriteIndexCache = new Map(); // serverDir -> { sig, entries: Map<relLower, {jar, entry}> }
const hudSpriteIndexInFlight = new Map();

const HEAD_TTL_MS = 24 * 60 * 60 * 1000;
const VANILLA_MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

function cacheRoot(serverDir) {
  return path.join(serverDir, '.panel', 'cache');
}

async function worldDatapacksDir(serverDir) {
  try {
    const raw = await fsp.readFile(path.join(serverDir, 'server.properties'), 'utf8');
    const props = require('./properties').parseProperties(raw);
    const lvl = String((props && props.map && props.map['level-name']) || 'world').trim();
    if (lvl && /^[A-Za-z0-9._-]+$/.test(lvl) && !/^\.+$/.test(lvl)) {
      return path.join(serverDir, lvl, 'datapacks');
    }
  } catch { /* fallback */ }
  return path.join(serverDir, 'world', 'datapacks');
}

function normalizeId(raw, defaultNs = 'minecraft') {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes(':')) return ASSET_ID_RE.test(s) ? s : null;
  return SIMPLE_NAME_RE.test(s) ? `${defaultNs}:${s}` : null;
}

function humanizeId(id) {
  const name = String(id || '').split(':').pop().split('/').pop();
  return name
    .replace(/[_.-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

const mcAssetHudChecked = new Set();

function resolveText(comp, lang, depth = 0) {
  if (depth > 16 || comp === null || comp === undefined) return '';
  if (typeof comp === 'string') return comp;
  if (Array.isArray(comp)) return comp.map((c) => resolveText(c, lang, depth + 1)).join('');
  if (typeof comp !== 'object') return String(comp);
  let out = '';
  if (typeof comp.text === 'string') out += comp.text;
  else if (typeof comp.translate === 'string') {
    const rawTpl = (lang && Object.prototype.hasOwnProperty.call(lang, comp.translate) ? lang[comp.translate] : null) || comp.fallback || comp.translate;
    const template = typeof rawTpl === 'string' ? rawTpl : comp.translate;
    const args = Array.isArray(comp.with) ? comp.with.map((a) => resolveText(a, lang, depth + 1)) : [];
    let idx = 0;
    out += template.replace(/%(?:(\d+)\$)?s/g, (_, n) => {
      const i = n ? Number(n) - 1 : idx++;
      return args[i] !== undefined ? args[i] : '';
    });
  }
  if (Array.isArray(comp.extra)) out += comp.extra.map((e) => resolveText(e, lang, depth + 1)).join('');
  return out;
}

async function listArchiveSources(serverDir) {
  const sources = [];
  const pushIfFile = async (p, kind) => {
    try {
      const st = await fsp.stat(p);
      if (st.isFile() && st.size > 22) sources.push({ path: p, kind, mtimeMs: st.mtimeMs, size: st.size });
    } catch {
      /* ignore missing */
    }
  };

  // 1. Server JARs (vanilla, paper, fabric bundled, etc.)
  await pushIfFile(path.join(serverDir, 'server.jar'), 'server');
  await pushIfFile(path.join(serverDir, 'server-launch.jar'), 'server');
  const versionsDir = path.join(serverDir, 'versions');
  try {
    for (const ent of await fsp.readdir(versionsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const sub = path.join(versionsDir, ent.name);
      for (const f of await fsp.readdir(sub)) {
        if (f.endsWith('.jar')) await pushIfFile(path.join(sub, f), 'server');
      }
    }
  } catch {
    /* none */
  }
  // Paper / Purpur cache jars
  const cacheDir = path.join(serverDir, 'cache');
  try {
    for (const f of await fsp.readdir(cacheDir)) {
      if (/^mojang_.*\.jar$/i.test(f)) await pushIfFile(path.join(cacheDir, f), 'server');
    }
  } catch {
    /* none */
  }

  // 2. Installed mods
  const modsDir = path.join(serverDir, 'mods');
  try {
    for (const f of (await fsp.readdir(modsDir)).sort()) {
      if (f.endsWith('.jar')) await pushIfFile(path.join(modsDir, f), 'mod');
    }
  } catch {
    /* none */
  }

  // 3. World datapacks (zip archives only here; folder packs handled separately)
  const dpDir = await worldDatapacksDir(serverDir);
  try {
    for (const ent of await fsp.readdir(dpDir, { withFileTypes: true })) {
      if (ent.isFile() && ent.name.endsWith('.zip')) {
        await pushIfFile(path.join(dpDir, ent.name), 'datapack');
      }
    }
  } catch {
    /* none */
  }

  return sources;
}

function sourcesSignature(sources, vanillaLangExists) {
  const h = crypto.createHash('sha1');
  for (const s of sources) {
    h.update(`${s.kind}|${s.path}|${s.size}|${Math.floor(s.mtimeMs)}\n`);
  }
  h.update(`vlang:${vanillaLangExists ? 1 : 0}`);
  return h.digest('hex').slice(0, 16);
}

/**
 * Clean topological tree layout inside a single advancement tab.
 */
function layoutTabNodes(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map();
  const roots = [];
  for (const n of nodes) {
    if (n.parent && byId.has(n.parent)) {
      if (!children.has(n.parent)) children.set(n.parent, []);
      children.get(n.parent).push(n);
    } else {
      roots.push(n);
    }
  }
  // Sort deterministically: root first, then alphabetical title.
  const cmp = (a, b) => a.title.localeCompare(b.title);
  roots.sort(cmp);
  for (const list of children.values()) list.sort(cmp);

  // Assign x (depth) and y (leaf-order spacing) like Minecraft's tree drawer.
  let nextLeafY = 0;
  const assign = (node, depth, visited) => {
    if (visited.has(node.id)) return node.y ?? 0;
    visited.add(node.id);
    node.x = depth;
    const kids = children.get(node.id) || [];
    if (!kids.length) {
      node.y = nextLeafY;
      nextLeafY += 1;
      return node.y;
    }
    const ys = kids.map((k) => assign(k, depth + 1, visited));
    node.y = (Math.min(...ys) + Math.max(...ys)) / 2;
    return node.y;
  };
  const visited = new Set();
  for (const r of roots) {
    assign(r, 0, visited);
    nextLeafY += 0.5;
  }
  // Catch any cycle orphans
  for (const n of nodes) {
    if (!visited.has(n.id)) {
      n.x = 0;
      n.y = nextLeafY++;
    }
  }
  return nodes;
}

const VANILLA_TAB_META = {
  'minecraft:story/root': { label: 'Minecraft', icon: 'minecraft:grass_block', bg: 'stone', order: 0 },
  'minecraft:nether/root': { label: 'Nether', icon: 'minecraft:netherrack', bg: 'nether', order: 1 },
  'minecraft:end/root': { label: 'The End', icon: 'minecraft:end_stone', bg: 'end', order: 2 },
  'minecraft:adventure/root': { label: 'Adventure', icon: 'minecraft:map', bg: 'adventure', order: 3 },
  'minecraft:husbandry/root': { label: 'Husbandry', icon: 'minecraft:hay_block', bg: 'husbandry', order: 4 },
};

async function detectMcVersion(serverDir) {
  const launch = await readJson(path.join(serverDir, '.panel', 'launch.json'), null).catch(() => null);
  if (launch && typeof launch.mcVersion === 'string' && launch.mcVersion) return launch.mcVersion;
  try {
    const dir = path.join(serverDir, '.fabric', 'server');
    for (const f of await fsp.readdir(dir)) {
      const m = f.match(/minecraft-([^/]+?)\.jar$/);
      if (m) return m[1];
    }
  } catch {
    /* ignore */
  }
  try {
    const verDir = path.join(serverDir, 'versions');
    const entries = (await fsp.readdir(verDir)).filter((n) => /^\d+\.\d+/.test(n));
    if (entries.length) return entries[0];
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Lazily ensure vanilla lang + item/block texture index is downloaded from
 * Mojang's official client JAR into Server/.panel/cache/vanilla/<ver>/.
 * Runs at most once per Minecraft version and only extracts textures + en_us.json.
 */
async function ensureVanillaAssets(serverDir, mcVersionRaw, { force = false } = {}) {
  const mcVersion = mcVersionRaw || (await detectMcVersion(serverDir));
  if (!mcVersion || !/^[A-Za-z0-9._+-]{1,40}$/.test(mcVersion)) return null;

  const baseDir = path.join(cacheRoot(serverDir), 'vanilla', mcVersion);
  const doneFile = path.join(baseDir, '.ready.json');
  if (!force && fs.existsSync(doneFile)) return baseDir;

  return vanillaLock.run(async () => {
    if (!force && fs.existsSync(doneFile)) return baseDir;
    await ensureDir(baseDir);

    const tmpJar = path.join(baseDir, 'client.tmp.jar');
    try {
      const { data: manifest } = await fetchJson(VANILLA_MANIFEST_URL, MOJANG_META, { timeoutMs: 12000 });
      const versions = manifest && Array.isArray(manifest.versions) ? manifest.versions : [];
      const entry = versions.find((v) => v.id === mcVersion);
      if (!entry || !entry.url) return null;

      const { data: meta } = await fetchJson(entry.url, MOJANG_META, { timeoutMs: 12000 });
      const clientObj = meta && meta.downloads && meta.downloads.client;
      const clientUrl = clientObj && clientObj.url;
      if (!clientUrl) return null;

      await downloadToFile(clientUrl, tmpJar, MOJANG_META, {
        timeoutMs: 90000,
        maxBytes: 80 * 1024 * 1024,
        hashes: clientObj.sha1 ? { sha1: clientObj.sha1 } : undefined,
      });

      const zip = await ZipReader.open(tmpJar);
      let texCount = 0;
      try {
        // Extract item & block textures + en_us.json only (tiny footprint, ~2-4MB).
        const itemOut = path.join(baseDir, 'textures', 'item');
        const blockOut = path.join(baseDir, 'textures', 'block');
        await ensureDir(itemOut);
        await ensureDir(blockOut);

        for (const name of zip.list('assets/minecraft/textures/item/')) {
          if (!name.endsWith('.png')) continue;
          const rel = name.slice('assets/minecraft/textures/item/'.length);
          if (!rel || rel.includes('..') || rel.includes('/')) continue;
          const buf = await zip.readBuffer(name, 2 * 1024 * 1024);
          if (buf) {
            await fsp.writeFile(path.join(itemOut, rel), buf);
            texCount++;
          }
        }
        for (const name of zip.list('assets/minecraft/textures/block/')) {
          if (!name.endsWith('.png')) continue;
          const rel = name.slice('assets/minecraft/textures/block/'.length);
          if (!rel || rel.includes('..') || rel.includes('/')) continue;
          const buf = await zip.readBuffer(name, 2 * 1024 * 1024);
          if (buf) {
            await fsp.writeFile(path.join(blockOut, rel), buf);
            texCount++;
          }
        }
        // Extract HUD + server_list sprites (hearts, food, armor, xp bar, ping bars) per server MC version!
        for (const prefix of ['assets/minecraft/textures/gui/sprites/hud/', 'assets/minecraft/textures/gui/sprites/server_list/']) {
          for (const name of zip.list(prefix)) {
            if (!name.endsWith('.png')) continue;
            const rel = name.slice('assets/minecraft/textures/gui/sprites/'.length);
            if (!rel || rel.includes('..')) continue;
            const buf = await zip.readBuffer(name, 256 * 1024);
            if (buf) {
              const outFile = path.join(baseDir, 'textures', 'gui', 'sprites', ...rel.split('/'));
              await ensureDir(path.dirname(outFile));
              await fsp.writeFile(outFile, buf);
              texCount++;
            }
          }
        }
        const langBuf = await zip.readBuffer('assets/minecraft/lang/en_us.json', 8 * 1024 * 1024);
        if (langBuf) {
          await fsp.writeFile(path.join(baseDir, 'en_us.json'), langBuf);
        }
      } finally {
        await zip.close();
      }
      await writeJson(doneFile, { mcVersion, texCount, extractedAt: new Date().toISOString() }, 0o600);
      return baseDir;
    } catch {
      return null;
    } finally {
      await fsp.rm(tmpJar, { force: true }).catch(() => {});
    }
  });
}

async function loadVanillaLang(serverDir) {
  const mcVersion = await detectMcVersion(serverDir);
  if (!mcVersion) return {};
  const file = path.join(cacheRoot(serverDir), 'vanilla', mcVersion, 'en_us.json');
  const lang = await readJson(file, null).catch(() => null);
  return lang && typeof lang === 'object' ? lang : {};
}

async function getAdvancementsTree(serverDir, { forceRefresh = false, ensureAssets = false } = {}) {
  return advLock.run(async () => {
    const mcVersion = await detectMcVersion(serverDir);
    if (ensureAssets && mcVersion) {
      await ensureVanillaAssets(serverDir, mcVersion).catch(() => {});
    }
    const sources = await listArchiveSources(serverDir);
    const vLangFile = mcVersion ? path.join(cacheRoot(serverDir), 'vanilla', mcVersion, 'en_us.json') : null;
    const hasVLang = Boolean(vLangFile && fs.existsSync(vLangFile));
    const sig = sourcesSignature(sources, hasVLang);
    const cacheFile = path.join(cacheRoot(serverDir), 'advancements.json');

    if (!forceRefresh) {
      const cached = await readJson(cacheFile, null).catch(() => null);
      if (cached && cached.sig === sig && cached.tree) {
        return { ...cached.tree, cached: true, mcVersion, hasVanillaAssets: hasVLang };
      }
    }

    const lang = hasVLang ? await loadVanillaLang(serverDir) : {};
    const rawAdv = new Map(); // id -> { id, ns, relPath, json, source }

    for (const src of sources) {
      let zip;
      try {
        zip = await ZipReader.open(src.path);
      } catch {
        continue;
      }
      try {
        // Load mod/datapack en_us.json translations
        for (const name of zip.list('assets/')) {
          if (!/^assets\/[a-z0-9_.-]+\/lang\/en_us\.json$/i.test(name)) continue;
          try {
            const obj = await zip.readJson(name, 4 * 1024 * 1024);
            if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
              for (const [k, v] of Object.entries(obj)) {
                if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
                if (typeof v === 'string') lang[k] = v;
              }
            }
          } catch {
            /* ignore broken lang */
          }
        }
        // Load advancement definitions (supports both 1.21+ `advancement/` and legacy `advancements/`)
        for (const name of zip.list('data/')) {
          const m = name.match(/^data\/([a-z0-9_.-]+)\/advancements?\/(.+)\.json$/i);
          if (!m) continue;
          const ns = m[1].toLowerCase();
          const rel = m[2].toLowerCase();
          if (rel.startsWith('recipes/') || rel.startsWith('recipe/')) continue;
          const id = `${ns}:${rel}`;
          try {
            const json = await zip.readJson(name, 512 * 1024);
            if (!json || typeof json !== 'object') continue;
            // Datapacks override mods override server JAR
            rawAdv.set(id, { id, ns, rel, json, source: src.kind });
          } catch {
            /* ignore malformed advancement */
          }
        }
      } finally {
        await zip.close();
      }
    }

    // Also scan folder-based datapacks in <level-name>/datapacks/<pack>/data/...
    const dpDir = await worldDatapacksDir(serverDir);
    try {
      for (const ent of await fsp.readdir(dpDir, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        const dataDir = path.join(dpDir, ent.name, 'data');
        await scanFolderDatapack(dataDir, rawAdv);
      }
    } catch {
      /* none */
    }

    // Resolve root tab for each advancement that has a `display` block.
    const resolveRoot = (id, depth = 0) => {
      if (depth > 32) return id;
      const item = rawAdv.get(id);
      if (!item || !item.json.parent) return id;
      const pid = normalizeId(item.json.parent);
      if (!pid || !rawAdv.has(pid)) return id;
      return resolveRoot(pid, depth + 1);
    };

    const tabGroups = new Map(); // rootId -> Array<node>
    const nodesOut = {};

    for (const entry of rawAdv.values()) {
      const disp = entry.json.display;
      if (!disp || typeof disp !== 'object') continue;
      if (disp.hidden === true && !entry.rel.endsWith('/root')) continue;
      const rootId = resolveRoot(entry.id);
      const parentId = entry.json.parent ? normalizeId(entry.json.parent) : null;
      const iconRaw = disp.icon && (disp.icon.id || disp.icon.item);
      const icon = normalizeId(iconRaw) || 'minecraft:book';
      const title = resolveText(disp.title, lang) || humanizeId(entry.id);
      const description = resolveText(disp.description, lang) || '';
      const frame = ['task', 'goal', 'challenge'].includes(disp.frame) ? disp.frame : 'task';

      const node = {
        id: entry.id,
        shortId: entry.ns === 'minecraft' ? entry.rel : entry.id,
        tab: rootId,
        parent: parentId && rawAdv.has(parentId) && rawAdv.get(parentId).json.display ? parentId : null,
        title,
        description,
        frame,
        icon,
        source: entry.source,
        x: 0,
        y: 0,
      };
      if (!tabGroups.has(rootId)) tabGroups.set(rootId, []);
      tabGroups.get(rootId).push(node);
    }

    const tabs = [];
    for (const [rootId, list] of tabGroups.entries()) {
      const laidOut = layoutTabNodes(list);
      for (const n of laidOut) nodesOut[n.id] = n;
      const rootNode = rawAdv.get(rootId);
      const disp = rootNode && rootNode.json && rootNode.json.display;
      const vanilla = VANILLA_TAB_META[rootId];
      const label = vanilla
        ? vanilla.label
        : (disp ? resolveText(disp.title, lang) : null) || humanizeId(rootId.split(':')[0]);
      const icon = vanilla
        ? vanilla.icon
        : normalizeId(disp && disp.icon && (disp.icon.id || disp.icon.item)) || 'minecraft:book';
      const bg = vanilla ? vanilla.bg : 'stone';
      tabs.push({
        id: rootId,
        label,
        icon,
        bg,
        count: laidOut.length,
        order: vanilla ? vanilla.order : 10,
      });
    }

    tabs.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));

    const tree = {
      tabs,
      nodes: nodesOut,
      totalCount: Object.keys(nodesOut).length,
      sources: {
        serverJars: sources.filter((s) => s.kind === 'server').length,
        mods: sources.filter((s) => s.kind === 'mod').length,
        datapacks: sources.filter((s) => s.kind === 'datapack').length,
      },
      generatedAt: new Date().toISOString(),
    };

    await ensureDir(cacheRoot(serverDir));
    await writeJson(cacheFile, { sig, tree }, 0o600).catch(() => {});
    return { ...tree, cached: false, mcVersion, hasVanillaAssets: hasVLang };
  });
}

async function scanFolderDatapack(dataDir, rawAdv) {
  let namespaces;
  try {
    namespaces = await fsp.readdir(dataDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const nsEnt of namespaces) {
    if (!nsEnt.isDirectory()) continue;
    const ns = nsEnt.name.toLowerCase();
    for (const folder of ['advancement', 'advancements']) {
      const advRoot = path.join(dataDir, nsEnt.name, folder);
      await walkAdvFolder(advRoot, advRoot, ns, rawAdv);
    }
  }
}

async function walkAdvFolder(root, cur, ns, rawAdv) {
  let entries;
  try {
    entries = await fsp.readdir(cur, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = path.join(cur, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'recipes' || ent.name === 'recipe') continue;
      await walkAdvFolder(root, full, ns, rawAdv);
    } else if (ent.isFile() && ent.name.endsWith('.json')) {
      const rel = path.relative(root, full).replace(/\\/g, '/').replace(/\.json$/i, '').toLowerCase();
      try {
        const json = await readJson(full, null);
        if (json && typeof json === 'object') {
          rawAdv.set(`${ns}:${rel}`, { id: `${ns}:${rel}`, ns, rel, json, source: 'datapack' });
        }
      } catch {
        /* ignore */
      }
    }
  }
}

async function getModTextureIndex(serverDir) {
  const existing = modTexIndexInFlight.get(serverDir);
  if (existing) return existing;
  const p = _buildModTextureIndex(serverDir).finally(() => modTexIndexInFlight.delete(serverDir));
  modTexIndexInFlight.set(serverDir, p);
  return p;
}

async function _buildModTextureIndex(serverDir) {
  const modsDir = path.join(serverDir, 'mods');
  const jars = [];
  try {
    const names = (await fsp.readdir(modsDir)).sort();
    for (const f of names) {
      if (!f.endsWith('.jar')) continue;
      const p = path.join(modsDir, f);
      const st = await fsp.stat(p).catch(() => null);
      if (st && st.isFile()) jars.push({ path: p, mtimeMs: st.mtimeMs, size: st.size });
    }
  } catch {
    modTexIndexCache.delete(serverDir);
    return new Map();
  }
  const sig = jars.map((j) => `${path.basename(j.path)}:${j.size}:${Math.floor(j.mtimeMs)}`).join('|');
  const cached = modTexIndexCache.get(serverDir);
  if (cached && cached.sig === sig) return cached.entries;

  const entries = new Map();
  for (const j of jars) {
    let zip;
    try {
      zip = await ZipReader.open(j.path);
    } catch {
      continue;
    }
    try {
      for (const name of zip.list('assets/')) {
        const m = name.match(/^assets\/([a-z0-9_.-]+)\/textures\/(item|block)\/([a-z0-9_.-]+)\.png$/i);
        if (!m) continue;
        const ns = m[1].toLowerCase();
        const kind = m[2].toLowerCase();
        const tex = m[3].toLowerCase();
        const key = `${ns}:${tex}`;
        // Prefer item texture over block texture
        if (!entries.has(key) || kind === 'item') {
          entries.set(key, { jar: j.path, entry: name });
        }
      }
    } finally {
      await zip.close();
    }
  }
  if (modTexIndexCache.size > 32) modTexIndexCache.delete(modTexIndexCache.keys().next().value);
  modTexIndexCache.set(serverDir, { sig, entries });
  return entries;
}

const BLOCK_ITEM_ALIASES = {
  grass_block: 'grass_block_side',
  oak_log: 'oak_log',
  birch_log: 'birch_log',
  spruce_log: 'spruce_log',
  jungle_log: 'jungle_log',
  acacia_log: 'acacia_log',
  dark_oak_log: 'dark_oak_log',
  crafting_table: 'crafting_table_front',
  furnace: 'furnace_front',
  blast_furnace: 'blast_furnace_front',
  smoker: 'smoker_front',
  tnt: 'tnt_side',
  bookshelf: 'bookshelf',
  enchanting_table: 'enchanting_table_top',
  hay_block: 'hay_block_side',
  chest: 'oak_planks',
  ender_chest: 'obsidian',
  banner: 'white_wool',
  bed: 'red_wool',
  shield: 'oak_planks',
  dragon_head: 'obsidian',
  skull: 'bone_block_side',
  shulker: 'purpur_block',
  strider: 'netherrack',
  pot: 'terracotta',
  copper: 'copper_block',
  netherite: 'netherite_ingot',
  fish: 'cod',
  honey: 'honey_bottle',
  wool: 'white_wool',
  brick: 'bricks',
  nether_brick: 'nether_bricks',
  magma: 'magma',
  beacon: 'beacon',
  torch: 'torch',
  lantern: 'lantern',
  eye_of_ender: 'ender_eye',
  totem: 'totem_of_undying',
};

async function getItemTexture(serverDir, rawId) {
  const id = normalizeId(rawId);
  if (!id) return null;
  const [ns, rawName] = id.split(':');
  const name = rawName.split('/').pop();
  if (!name || !/^[a-z0-9_.-]+$/.test(name)) return null;

  // 1. For modded namespaces (or overrides in mods), read straight from the mod JAR (no duplicate disk cache!)
  if (ns !== 'minecraft') {
    const idx = await getModTextureIndex(serverDir);
    const hit = idx.get(`${ns}:${name}`);
    if (hit) {
      let zip;
      try {
        zip = await ZipReader.open(hit.jar);
        const buf = await zip.readBuffer(hit.entry, 2 * 1024 * 1024);
        if (buf) return buf;
      } catch {
        /* fall through */
      } finally {
        if (zip) await zip.close();
      }
    }
    return null;
  }

  // 3. Vanilla textures from lazily cached Mojang client JAR
  const mcVersion = await detectMcVersion(serverDir);
  let baseDir = mcVersion ? path.join(cacheRoot(serverDir), 'vanilla', mcVersion) : null;
  if (!baseDir || !fs.existsSync(path.join(baseDir, '.ready.json'))) {
    // Trigger background download only once (don't block long if offline)
    ensureVanillaAssets(serverDir, mcVersion).catch(() => {});
    return null;
  }

  const candidates = [
    path.join(baseDir, 'textures', 'item', `${name}.png`),
    path.join(baseDir, 'textures', 'block', `${name}.png`),
  ];
  const alias = BLOCK_ITEM_ALIASES[name];
  if (alias) {
    candidates.push(path.join(baseDir, 'textures', 'item', `${alias}.png`));
    candidates.push(path.join(baseDir, 'textures', 'block', `${alias}.png`));
  }
  if (!name.endsWith('_side')) candidates.push(path.join(baseDir, 'textures', 'block', `${name}_side.png`));
  if (!name.endsWith('_top')) candidates.push(path.join(baseDir, 'textures', 'block', `${name}_top.png`));
  if (!name.endsWith('_front')) candidates.push(path.join(baseDir, 'textures', 'block', `${name}_front.png`));

  for (const file of candidates) {
    try {
      return await fsp.readFile(file);
    } catch {
      /* try next */
    }
  }
  return null;
}

const PLAYER_NAME_RE = /^[A-Za-z0-9_]{1,16}$/;

async function getPlayerHead(serverDir, uuidRaw, nameRaw) {
  const uuid = String(uuidRaw || '').toLowerCase();
  const name = typeof nameRaw === 'string' && PLAYER_NAME_RE.test(nameRaw.trim()) ? nameRaw.trim() : '';
  // Prefer Mojang username when available so offline/cracked v3 UUIDs still show real skins!
  const lookupKey = name || (UUID_RE.test(uuid) ? uuid : '');
  if (!lookupKey) return null;
  const cacheKey = name ? `name_${name.toLowerCase()}` : uuid;
  const cacheDir = path.join(cacheRoot(serverDir), 'heads');
  const file = path.join(cacheDir, `${cacheKey}.png`);

  try {
    const st = await fsp.stat(file);
    if (st.isFile() && st.size > 64) {
      if (Date.now() - st.mtimeMs < HEAD_TTL_MS) {
        return await fsp.readFile(file);
      }
      refreshHead(cacheDir, file, lookupKey).catch(() => {});
      return await fsp.readFile(file);
    }
  } catch { /* miss */ }
  return await refreshHead(cacheDir, file, lookupKey);
}

async function refreshHead(cacheDir, file, lookupKey) {
  try {
    const { buffer, contentType } = await fetchBuffer(`https://mc-heads.net/avatar/${encodeURIComponent(lookupKey)}/64`, MC_HEADS, {
      timeoutMs: 6000,
      maxBytes: 256 * 1024,
    });
    if (!buffer || buffer.length < 64) return null;
    if (contentType && !contentType.toLowerCase().includes('png') && !contentType.toLowerCase().includes('image')) {
      return null;
    }
    await ensureDir(cacheDir);
    await atomicWrite(file, buffer, 0o644).catch(() => {});
    return buffer;
  } catch {
    return null;
  }
}

// ---------- Pure-Node PNG average color extractor (real block colors!) ----------
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function averagePngColor(buf) {
  if (!buf || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  let plte = null;
  let trns = null;
  const idatParts = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    if (pos + 12 + len > buf.length) break;
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR' && len >= 13) {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idatParts.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (!width || !height || width > 256 || height > 4096 || bitDepth !== 8 || !idatParts.length) return null;
  if (![0, 2, 3, 4, 6].includes(colorType)) return null;
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = width * bpp;
  const maxInflate = Math.min(8 * 1024 * 1024, height * (1 + stride) + 1024);
  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(idatParts), { maxOutputLength: maxInflate });
  } catch {
    return null;
  }
  const sampleH = Math.min(height, width); // Only top frame for animated textures
  if (raw.length < sampleH * (1 + stride)) return null;
  const prev = Buffer.alloc(stride);
  const cur = Buffer.alloc(stride);
  let rSum = 0, gSum = 0, bSum = 0, count = 0;
  for (let y = 0; y < sampleH; y++) {
    const rowOff = y * (1 + stride);
    const filter = raw[rowOff];
    for (let i = 0; i < stride; i++) {
      const x = raw[rowOff + 1 + i];
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = x;
      if (filter === 1) v = (x + a) & 255;
      else if (filter === 2) v = (x + b) & 255;
      else if (filter === 3) v = (x + ((a + b) >> 1)) & 255;
      else if (filter === 4) v = (x + paeth(a, b, c)) & 255;
      cur[i] = v;
    }
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 255;
      if (colorType === 6) {
        r = cur[x * 4]; g = cur[x * 4 + 1]; b = cur[x * 4 + 2]; a = cur[x * 4 + 3];
      } else if (colorType === 2) {
        r = cur[x * 3]; g = cur[x * 3 + 1]; b = cur[x * 3 + 2];
      } else if (colorType === 4) {
        r = g = b = cur[x * 2]; a = cur[x * 2 + 1];
      } else if (colorType === 0) {
        r = g = b = cur[x];
      } else if (colorType === 3 && plte) {
        const idx = cur[x];
        if (idx * 3 + 2 < plte.length) {
          r = plte[idx * 3]; g = plte[idx * 3 + 1]; b = plte[idx * 3 + 2];
          if (trns && idx < trns.length) a = trns[idx];
        } else a = 0;
      }
      if (a < 128) continue;
      rSum += r; gSum += g; bSum += b; count++;
    }
    cur.copy(prev);
  }
  if (!count) return null;
  return [Math.round(rSum / count), Math.round(gSum / count), Math.round(bSum / count)];
}

const metaLock = new AsyncLock();
async function getAssetMetadata(serverDir, { forceRefresh = false } = {}) {
  return metaLock.run(async () => {
    const mcVersion = await detectMcVersion(serverDir);
    const sources = await listArchiveSources(serverDir);
    const vBase = mcVersion ? path.join(cacheRoot(serverDir), 'vanilla', mcVersion) : null;
    const hasV = Boolean(vBase && fs.existsSync(path.join(vBase, '.ready.json')));
    const sig = sourcesSignature(sources, hasV) + ':v3';
    const cacheFile = path.join(cacheRoot(serverDir), 'assets-meta.json');
    const colorCacheFile = path.join(cacheRoot(serverDir), 'block-colors.json');

    if (!forceRefresh) {
      const cached = await readJson(cacheFile, null).catch(() => null);
      if (cached && cached.sig === sig && cached.meta) return cached.meta;
    }

    const rawLang = hasV ? await loadVanillaLang(serverDir) : {};
    const enchantments = {};
    const biomes = {};
    const blockColors = {};

    // Extract average block colors from cached vanilla textures (huge map upgrade!)
    if (hasV) {
      const bDir = path.join(vBase, 'textures', 'block');
      try {
        for (const f of await fsp.readdir(bDir)) {
          if (!f.endsWith('.png')) continue;
          const name = f.slice(0, -4).replace(/_(top|side|front|still)$/, '');
          if (blockColors[`minecraft:${name}`] && !f.endsWith('_top.png')) continue;
          const buf = await fsp.readFile(path.join(bDir, f)).catch(() => null);
          const col = averagePngColor(buf);
          if (col) blockColors[`minecraft:${name}`] = col;
        }
      } catch { /* ignore */ }
    }

    // Scan mod JARs, server JARs, and datapacks for lang, enchantments, and modded block colors
    for (const src of sources) {
      let zip;
      try { zip = await ZipReader.open(src.path); } catch { continue; }
      try {
        for (const name of zip.list('assets/')) {
          if (/^assets\/[a-z0-9_.-]+\/lang\/en_us\.json$/i.test(name)) {
            try {
              const obj = await zip.readJson(name, 4 * 1024 * 1024);
              if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                for (const [k, v] of Object.entries(obj)) {
                  if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
                  if (typeof v === 'string') rawLang[k] = v;
                }
              }
            } catch { /* ignore */ }
          } else if (src.kind === 'mod') {
            const bm = name.match(/^assets\/([a-z0-9_.-]+)\/textures\/block\/([a-z0-9_.-]+)\.png$/i);
            if (bm) {
              const key = `${bm[1].toLowerCase()}:${bm[2].toLowerCase().replace(/_(top|side|front|still)$/, '')}`;
              if (!blockColors[key] || name.endsWith('_top.png')) {
                const buf = await zip.readBuffer(name, 512 * 1024).catch(() => null);
                const col = averagePngColor(buf);
                if (col) blockColors[key] = col;
              }
            }
          }
        }
        // Enchantment metadata (1.21+ / 26.2 data-driven enchantments!)
        for (const name of zip.list('data/')) {
          const em = name.match(/^data\/([a-z0-9_.-]+)\/enchantment\/([a-z0-9_.-]+)\.json$/i);
          if (em) {
            const id = `${em[1].toLowerCase()}:${em[2].toLowerCase()}`;
            try {
              const json = await zip.readJson(name, 128 * 1024);
              if (!json || typeof json !== 'object') continue;
              const desc = resolveText(json.description, rawLang);
              enchantments[id] = {
                id,
                title: desc || humanizeId(id),
                maxLevel: Number(json.max_level) || 1,
                weight: Number(json.weight) || 1,
                rarity: (Number(json.weight) || 10) <= 1 ? 'epic' : (Number(json.weight) || 10) <= 2 ? 'rare' : (Number(json.weight) || 10) <= 5 ? 'uncommon' : 'common',
              };
            } catch { /* ignore */ }
            continue;
          }
          // Worldgen biome metadata (real water/foliage/grass/fog colors for vanilla + modded biomes!)
          const bm = name.match(/^data\/([a-z0-9_.-]+)\/worldgen\/biome\/([a-z0-9_.-]+)\.json$/i);
          if (bm) {
            const id = `${bm[1].toLowerCase()}:${bm[2].toLowerCase()}`;
            try {
              const json = await zip.readJson(name, 128 * 1024);
              if (!json || typeof json !== 'object') continue;
              const fx = json.effects && typeof json.effects === 'object' ? json.effects : {};
              const intToRgb = (n) => (typeof n === 'number' && Number.isFinite(n))
                ? [(n >> 16) & 255, (n >> 8) & 255, n & 255]
                : null;
              const grassCol = intToRgb(fx.grass_color) || intToRgb(fx.foliage_color);
              const waterCol = intToRgb(fx.water_color);
              const skyCol = intToRgb(fx.sky_color) || intToRgb(fx.fog_color);
              const langKey = `biome.${bm[1].toLowerCase()}.${bm[2].toLowerCase()}`;
              biomes[id] = {
                id,
                title: rawLang[langKey] || humanizeId(id),
                temperature: typeof json.temperature === 'number' ? json.temperature : 0.5,
                downfall: typeof json.downfall === 'number' ? json.downfall : 0.5,
                color: grassCol || waterCol || skyCol || null,
                waterColor: waterCol || null,
              };
            } catch { /* ignore */ }
          }
        }
      } finally {
        await zip.close();
      }
    }

    // Build compact unified lang dictionary covering vanilla + modded items, blocks,
    // enchantments, biomes, effects, potions, entities, stats, advancements, tooltips
    const lang = {};
    for (const [k, v] of Object.entries(rawLang)) {
      if (typeof v !== 'string') continue;
      if (
        k.startsWith('item.') ||
        k.startsWith('block.') ||
        k.startsWith('enchantment.') ||
        k.startsWith('biome.') ||
        k.startsWith('tooltip.') ||
        k.startsWith('effect.') ||
        k.startsWith('potion.') ||
        k.startsWith('entity.') ||
        k.startsWith('stat.') ||
        k.startsWith('advancements.') ||
        k.startsWith('structure.') ||
        k.endsWith('.desc') ||
        k.endsWith('.description') ||
        k.endsWith('.tooltip')
      ) {
        lang[k] = v;
      }
    }
    // Backfill biome titles from lang dictionary too
    for (const [k, v] of Object.entries(lang)) {
      const m = k.match(/^biome\.([a-z0-9_.-]+)\.([a-z0-9_.-]+)$/);
      if (!m) continue;
      const id = `${m[1]}:${m[2]}`;
      if (!biomes[id]) biomes[id] = { id, title: v, color: null, waterColor: null };
      else if (!biomes[id].title) biomes[id].title = v;
    }
    // Backfill enchantment titles from lang dictionary too
    for (const [k, v] of Object.entries(lang)) {
      const m = k.match(/^enchantment\.([a-z0-9_.-]+)\.([a-z0-9_.-]+)$/);
      if (m) {
        const id = `${m[1]}:${m[2]}`;
        if (!enchantments[id]) {
          enchantments[id] = { id, title: v, maxLevel: 1, weight: 5, rarity: 'common' };
        } else if (!enchantments[id].title) {
          enchantments[id].title = v;
        }
      }
    }

    const biomeColorMap = {};
    for (const [id, b] of Object.entries(biomes)) {
      if (b && Array.isArray(b.color) && b.color.length === 3) biomeColorMap[id] = b.color;
    }

    const meta = {
      lang,
      enchantments,
      biomes,
      langCount: Object.keys(lang).length,
      enchantmentCount: Object.keys(enchantments).length,
      biomeCount: Object.keys(biomes).length,
      blockColorCount: Object.keys(blockColors).length,
      generatedAt: new Date().toISOString(),
    };
    await ensureDir(cacheRoot(serverDir));
    await writeJson(cacheFile, { sig, meta }, 0o600).catch(() => {});
    await writeJson(colorCacheFile, { sig, colors: blockColors, biomeColors: biomeColorMap }, 0o600).catch(() => {});
    return meta;
  });
}

async function getBlockColorMap(serverDir) {
  const colorCacheFile = path.join(cacheRoot(serverDir), 'block-colors.json');
  const cached = await readJson(colorCacheFile, null).catch(() => null);
  if (cached && cached.colors) return cached.colors;
  await getAssetMetadata(serverDir).catch(() => {});
  const refreshed = await readJson(colorCacheFile, null).catch(() => null);
  return (refreshed && refreshed.colors) || {};
}

async function getBiomeColorMap(serverDir) {
  const colorCacheFile = path.join(cacheRoot(serverDir), 'block-colors.json');
  const cached = await readJson(colorCacheFile, null).catch(() => null);
  if (cached && cached.biomeColors) return cached.biomeColors;
  await getAssetMetadata(serverDir).catch(() => {});
  const refreshed = await readJson(colorCacheFile, null).catch(() => null);
  return (refreshed && refreshed.biomeColors) || {};
}

const HUD_SPRITES = {
  heart_full: ['hud/heart/full.png', 'hud/heart/hardcore_full.png'],
  heart_half: ['hud/heart/half.png'],
  heart_empty: ['hud/heart/container.png'],
  food_full: ['hud/food_full.png'],
  food_half: ['hud/food_half.png'],
  food_empty: ['hud/food_empty.png'],
  armor_full: ['hud/armor_full.png'],
  armor_half: ['hud/armor_half.png'],
  armor_empty: ['hud/armor_empty.png'],
  xp_bg: ['hud/experience_bar_background.png'],
  xp_fill: ['hud/experience_bar_progress.png'],
  ping_5: ['server_list/ping_5.png', 'icon/ping_5.png'],
  ping_4: ['server_list/ping_4.png', 'icon/ping_4.png'],
  ping_3: ['server_list/ping_3.png', 'icon/ping_3.png'],
  ping_2: ['server_list/ping_2.png', 'icon/ping_2.png'],
  ping_1: ['server_list/ping_1.png', 'icon/ping_1.png'],
  ping_off: ['server_list/unreachable.png', 'icon/ping_unknown.png'],
};

async function getServerIcon(serverDir) {
  const iconFile = path.join(serverDir, 'server-icon.png');
  try {
    const st = await fsp.stat(iconFile);
    if (st.isFile() && st.size > 0 && st.size <= 2 * 1024 * 1024) {
      return await fsp.readFile(iconFile);
    }
  } catch { /* no custom server icon */ }
  return null;
}

async function getModHudSpriteIndex(serverDir) {
  const existing = hudSpriteIndexInFlight.get(serverDir);
  if (existing) return existing;
  const p = _buildModHudSpriteIndex(serverDir).finally(() => hudSpriteIndexInFlight.delete(serverDir));
  hudSpriteIndexInFlight.set(serverDir, p);
  return p;
}

async function _buildModHudSpriteIndex(serverDir) {
  const modsDir = path.join(serverDir, 'mods');
  const jars = [];
  try {
    const names = (await fsp.readdir(modsDir)).sort();
    for (const f of names) {
      if (!f.endsWith('.jar')) continue;
      const p = path.join(modsDir, f);
      const st = await fsp.stat(p).catch(() => null);
      if (st && st.isFile()) jars.push({ path: p, mtimeMs: st.mtimeMs, size: st.size });
    }
  } catch {
    hudSpriteIndexCache.delete(serverDir);
    return new Map();
  }
  const sig = jars.map((j) => `${path.basename(j.path)}:${j.size}:${Math.floor(j.mtimeMs)}`).join('|');
  const cached = hudSpriteIndexCache.get(serverDir);
  if (cached && cached.sig === sig) return cached.entries;

  const entries = new Map();
  const marker = '/textures/gui/sprites/';
  // Scan in reverse sorted order so later JARs win deterministically; prefer assets/minecraft/ overrides
  for (const j of jars.slice().reverse()) {
    let zip;
    try { zip = await ZipReader.open(j.path); } catch { continue; }
    try {
      for (const name of zip.list('assets/')) {
        const lower = name.toLowerCase();
        const idx = lower.indexOf(marker);
        if (idx === -1 || !lower.endsWith('.png')) continue;
        const isMc = lower.startsWith('assets/minecraft/');
        const rel = lower.slice(idx + marker.length);
        const cur = entries.get(rel);
        if (!cur || (isMc && !cur.isMc)) entries.set(rel, { jar: j.path, entry: name, isMc });
      }
    } finally {
      await zip.close();
    }
  }
  if (hudSpriteIndexCache.size > 32) hudSpriteIndexCache.delete(hudSpriteIndexCache.keys().next().value);
  hudSpriteIndexCache.set(serverDir, { sig, entries });
  return entries;
}

async function getHudSprite(serverDir, spriteRaw) {
  const key = String(spriteRaw || '').trim().toLowerCase();
  const candidates = HUD_SPRITES[key];
  if (!candidates) return null;

  // 1. Read custom overrides straight from THIS server's mod JARs using cached O(1) index
  const modHudIndex = await getModHudSpriteIndex(serverDir);
  for (const rel of candidates) {
    const hit = modHudIndex.get(rel.toLowerCase());
    if (!hit) continue;
    let zip;
    try { zip = await ZipReader.open(hit.jar); } catch { continue; }
    try {
      const buf = await zip.readBuffer(hit.entry, 512 * 1024);
      if (buf && buf.length > 32) return buf;
    } catch {
      /* corrupt or oversized override; fall through to vanilla */
    } finally {
      await zip.close();
    }
  }

  // 2. Fall back to THIS server's vanilla MC client JAR sprites (cached per server version!)
  const mcVersion = await detectMcVersion(serverDir);
  if (mcVersion) {
    const vBase = path.join(cacheRoot(serverDir), 'vanilla', mcVersion);
    const localDone = path.join(vBase, '.ready.json');
    if (fs.existsSync(localDone)) {
      for (const rel of candidates) {
        const p = path.join(vBase, 'textures', 'gui', 'sprites', ...rel.split('/'));
        try { return await fsp.readFile(p); } catch { /* miss */ }
      }
      // Existing cache predates HUD/server_list extraction — re-extract once per server+version.
      const hudKey = `${serverDir}:${mcVersion}`;
      if (!mcAssetHudChecked.has(hudKey) && !fs.existsSync(path.join(vBase, 'textures', 'gui', 'sprites', 'server_list'))) {
        ensureVanillaAssets(serverDir, mcVersion, { force: true })
          .then(() => mcAssetHudChecked.add(hudKey))
          .catch(() => {});
      }
    }
  }
  return null;
}

module.exports = {
  getAdvancementsTree,
  getItemTexture,
  getHudSprite,
  getServerIcon,
  getPlayerHead,
  getAssetMetadata,
  getBlockColorMap,
  getBiomeColorMap,
  ensureVanillaAssets,
  detectMcVersion,
};
