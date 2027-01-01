'use strict';

/**
 * Version-aware player directory, inspector and offline editor.
 *
 * - Reads usercache / whitelist / ops / bans and player NBT files from both the
 *   legacy world/playerdata layout and the newer world/players/data layout.
 * - Parses gzip-compressed NBT without external dependencies.
 * - Exposes read-only inspection (inventory, ender chest, effects, spawn,
 *   advancements, stats, gamemode, XP, health, hunger, position).
 * - Offline NBT edits create a safety copy of the playerdata file first and are
 *   rejected while the server is running (see server route) so an online player
 *   can never overwrite or corrupt the edited file.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const {
  TAG,
  readNbtFile,
  writeNbtFile,
  getTag,
  setTag,
  numericValue,
  stringValue,
  listItems,
  toPlain,
} = require('./nbt');
const { httpError, ensureDir } = require('./util');

const GAMEMODES = ['survival', 'creative', 'adventure', 'spectator'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAYER_NAME_RE = /^[A-Za-z0-9_]{1,16}$/;
const RESOURCE_ID_RE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const DIMENSION_RE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

// Directory scans can involve hundreds of playerdata files. Cache the parsed
// summaries and name maps, validating them against file stats on each call so
// repeated panel refreshes do not re-read and decompress every NBT file.
const nameMapCache = new Map();
const dataSummaryCache = new Map();
const DATA_CACHE_PRUNE_THRESHOLD = 400;
const DATA_CACHE_KEEP_AFTER_PRUNE = 200;

const EFFECT_NAMES = {
  1: 'speed',
  2: 'slowness',
  3: 'haste',
  4: 'mining_fatigue',
  5: 'strength',
  6: 'instant_health',
  7: 'instant_damage',
  8: 'jump_boost',
  9: 'nausea',
  10: 'regeneration',
  11: 'resistance',
  12: 'fire_resistance',
  13: 'water_breathing',
  14: 'invisibility',
  15: 'blindness',
  16: 'night_vision',
  17: 'hunger',
  18: 'weakness',
  19: 'poison',
  20: 'wither',
  21: 'health_boost',
  22: 'absorption',
  23: 'saturation',
  24: 'glowing',
  25: 'levitation',
  26: 'luck',
  27: 'unlucky',
  28: 'slow_falling',
  29: 'conduit_power',
  30: 'dolphins_grace',
  31: 'bad_omen',
  32: 'hero_of_the_village',
  33: 'darkness',
};

const EFFECT_IDS = Object.fromEntries(
  Object.entries(EFFECT_NAMES).map(([id, name]) => [name, Number(id)])
);

/** Return the first matching NBT field (supports legacy and snake_case names). */
function getField(compound, ...names) {
  for (const name of names) {
    const tag = getTag(compound, name);
    if (tag) return tag;
  }
  return undefined;
}

/** Set an NBT field, reusing whichever alias already exists in the file. */
function setField(compound, names, type, value) {
  let key = names[0];
  if (compound && compound.type === TAG.COMPOUND && compound.value instanceof Map) {
    for (const name of names) {
      if (compound.value.has(name)) {
        key = name;
        break;
      }
      const lower = name.toLowerCase();
      for (const existing of compound.value.keys()) {
        if (existing.toLowerCase() === lower) {
          key = existing;
          break;
        }
      }
      if (compound.value.has(key)) break;
    }
  }
  return setTag(compound, key, type, value);
}

// ---------- small helpers ----------

async function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function normalizeUuid(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().replace(/^\{|\}$/g, '').replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(s)) return null;
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

function offlineUuid(name) {
  const digest = crypto.createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest();
  digest[6] = (digest[6] & 0x0f) | 0x30;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  return normalizeUuid(digest.toString('hex'));
}

function uuidFromIntArray(values) {
  if (!Array.isArray(values) || values.length !== 4) return null;
  const buf = Buffer.alloc(16);
  for (let i = 0; i < 4; i++) buf.writeInt32BE(values[i] | 0, i * 4);
  return normalizeUuid(buf.toString('hex'));
}

function uuidFromNbt(root) {
  const ints = getTag(root, 'UUID');
  if (ints && ints.type === TAG.INT_ARRAY) {
    const uuid = uuidFromIntArray(ints.value);
    if (uuid) return uuid;
  }
  const most = getTag(root, 'UUIDMost');
  const least = getTag(root, 'UUIDLeast');
  if (most && least) {
    const buf = Buffer.alloc(16);
    const hi = BigInt.asUintN(64, typeof most.value === 'bigint' ? most.value : BigInt(Number(most.value)));
    const lo = BigInt.asUintN(64, typeof least.value === 'bigint' ? least.value : BigInt(Number(least.value)));
    buf.writeBigUInt64BE(hi, 0);
    buf.writeBigUInt64BE(lo, 8);
    return normalizeUuid(buf.toString('hex'));
  }
  return null;
}

function safeResourceId(value, label, fallbackNamespace = true) {
  let s = String(value || '').trim().toLowerCase();
  if (!s) throw httpError(400, `${label} is required`);
  if (fallbackNamespace && !s.includes(':')) s = `minecraft:${s}`;
  if (s.length > 100 || !RESOURCE_ID_RE.test(s)) throw httpError(400, `Invalid ${label}`);
  return s;
}

function parseMcVersion(raw) {
  const m = String(raw || '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3] || 0)];
}

function versionAtLeast(version, target) {
  const v = parseMcVersion(version);
  if (!v) return true; // Unknown/modern: use the current command syntax.
  const t = target.split('.').map(Number);
  while (t.length < 3) t.push(0);
  for (let i = 0; i < 3; i++) {
    if (v[i] > t[i]) return true;
    if (v[i] < t[i]) return false;
  }
  return true;
}

function commandSyntax(mcVersion) {
  return {
    mcVersion: mcVersion || null,
    effectGive: versionAtLeast(mcVersion, '1.13'),
    damage: versionAtLeast(mcVersion, '1.19.4'),
  };
}

function round4(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Number(v.toFixed(4)) : 0;
}

function gamemodeInfo(id) {
  const n = Number(id);
  const name = GAMEMODES[n] || `unknown (${Number.isFinite(n) ? n : '?'})`;
  return { id: Number.isFinite(n) ? n : 0, name };
}

async function worldDirFor(serverDir) {
  let levelName = 'world';
  try {
    const text = await fsp.readFile(path.join(serverDir, 'server.properties'), 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*level-name\s*[=:]\s*(.*?)\s*$/);
      if (m) {
        const v = m[1].replace(/\\:/g, ':').replace(/\\\\/g, '\\');
        if (v) levelName = v;
      }
    }
  } catch {
    /* default */
  }
  const resolved = path.resolve(serverDir, levelName);
  const root = path.resolve(serverDir);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw httpError(400, 'Invalid level-name in server.properties');
  }
  return resolved;
}

function stripMinecraft(id) {
  const s = String(id || '');
  return s.startsWith('minecraft:') ? s.slice('minecraft:'.length) : s;
}

function jsonTextToPlain(raw, depth = 0) {
  if (depth > 16 || raw === null || raw === undefined) return '';
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('"')) {
      try {
        const parsed = JSON.parse(trimmed);
        return stripFormatting(jsonTextToPlain(parsed, depth + 1));
      } catch {
        return stripFormatting(raw);
      }
    }
    return stripFormatting(raw);
  }
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  if (Array.isArray(raw)) return raw.map((part) => jsonTextToPlain(part, depth + 1)).join('');
  if (typeof raw === 'object') {
    let out = typeof raw.text === 'string' ? raw.text : '';
    if (raw.translate) out = raw.translate + (raw.with ? ` ${jsonTextToPlain(raw.with, depth + 1)}` : '');
    if (raw.extra) out += jsonTextToPlain(raw.extra, depth + 1);
    return stripFormatting(out);
  }
  return '';
}

function stripFormatting(text) {
  return String(text || '').replace(/§[0-9a-fk-or]/gi, '');
}

function entityName(tag) {
  if (!tag) return null;
  if (tag.type === TAG.STRING) return jsonTextToPlain(tag.value).slice(0, 120) || null;
  if (tag.type === TAG.COMPOUND) return jsonTextToPlain(toPlain(tag)).slice(0, 120) || null;
  if (tag.type === TAG.LIST) {
    const elemType = tag.value && tag.value.elemType;
    const plain = listItems(tag).map((item) => toPlain({ type: elemType, value: item }));
    return jsonTextToPlain(plain).slice(0, 120) || null;
  }
  return null;
}

function readItemName(item) {
  const tag = getTag(item, 'tag');
  if (tag && tag.type === TAG.COMPOUND) {
    const display = getTag(tag, 'display');
    if (display && display.type === TAG.COMPOUND) {
      const nameTag = getTag(display, 'Name');
      const parsed = entityName(nameTag);
      if (parsed) return parsed;
    }
  }
  const components = getTag(item, 'components');
  if (components && components.type === TAG.COMPOUND) {
    const nameTag = getTag(components, 'minecraft:custom_name') || getTag(components, 'minecraft:item_name');
    const parsed = entityName(nameTag);
    if (parsed) return parsed;
  }
  return null;
}

function readItemLore(item) {
  const out = [];
  const collect = (loreTag) => {
    if (!loreTag || loreTag.type !== TAG.LIST) return;
    for (const line of listItems(loreTag).slice(0, 12)) {
      let text = '';
      if (typeof line === 'string') text = jsonTextToPlain(line);
      else if (line instanceof Map) text = jsonTextToPlain(toPlain({ type: TAG.COMPOUND, value: line }));
      else text = jsonTextToPlain(line);
      if (text) out.push(text.slice(0, 160));
    }
  };
  const tag = getTag(item, 'tag');
  if (tag && tag.type === TAG.COMPOUND) {
    const display = getTag(tag, 'display');
    if (display && display.type === TAG.COMPOUND) collect(getTag(display, 'Lore'));
  }
  const components = getTag(item, 'components');
  if (components && components.type === TAG.COMPOUND) collect(getTag(components, 'minecraft:lore'));
  return out;
}

function readEnchantmentList(item) {
  const entries = [];
  const push = (idRaw, lvlRaw, stored = false) => {
    const level = Math.max(1, Math.min(255, numericValue(lvlRaw, 1)));
    let id = '';
    if (typeof idRaw === 'string') id = idRaw;
    else if (typeof idRaw === 'number') id = `#${idRaw}`;
    if (!id) return;
    entries.push({ id: stripMinecraft(id), fullId: id, level, stored });
  };
  // Legacy NBT tag.Enchantments / tag.StoredEnchantments
  const tag = getTag(item, 'tag');
  if (tag && tag.type === TAG.COMPOUND) {
    for (const [field, stored] of [['Enchantments', false], ['ench', false], ['StoredEnchantments', true]]) {
      const ench = getTag(tag, field);
      if (!ench || ench.type !== TAG.LIST) continue;
      for (const entry of listItems(ench)) {
        const wrapper = { type: TAG.COMPOUND, value: entry };
        const idTag = getTag(wrapper, 'id');
        const lvl = getTag(wrapper, 'lvl');
        if (idTag && idTag.type === TAG.STRING) push(idTag.value, lvl, stored);
        else if (idTag && typeof idTag.value === 'number') push(idTag.value, lvl, stored);
      }
    }
  }
  // Modern data components (1.20.5+ / 1.21+ / 26.2)
  const components = getTag(item, 'components');
  if (components && components.type === TAG.COMPOUND) {
    for (const [field, stored] of [['minecraft:enchantments', false], ['minecraft:stored_enchantments', true]]) {
      const comp = getTag(components, field);
      if (!comp || comp.type !== TAG.COMPOUND) continue;
      const levels = getTag(comp, 'levels');
      const map = levels && levels.type === TAG.COMPOUND ? levels.value : comp.value;
      if (!(map instanceof Map)) continue;
      for (const [k, v] of map.entries()) {
        if (k === 'show_in_tooltip' || k === 'levels') continue;
        push(k, v, stored);
      }
    }
  }
  return entries.slice(0, 16);
}

function readItemEnchantments(item) {
  return readEnchantmentList(item).map((e) => `${e.id} ${e.level}`).slice(0, 12);
}

function readItemExtras(item) {
  const extras = {};
  const tag = getTag(item, 'tag');
  const components = getTag(item, 'components');
  let damage = null;
  let maxDamage = null;
  let unbreakable = false;
  let rarity = null;
  let potion = null;
  let customModelData = null;

  if (tag && tag.type === TAG.COMPOUND) {
    const d = getTag(tag, 'Damage');
    if (d) damage = Math.max(0, numericValue(d, 0));
    if (numericValue(getTag(tag, 'Unbreakable'), 0) > 0) unbreakable = true;
    const p = getTag(tag, 'Potion');
    if (p && p.type === TAG.STRING) potion = stripMinecraft(p.value);
    const cmd = getTag(tag, 'CustomModelData');
    if (cmd) customModelData = numericValue(cmd, 0);
  }
  if (components && components.type === TAG.COMPOUND) {
    const d = getTag(components, 'minecraft:damage');
    if (d) damage = Math.max(0, numericValue(d, 0));
    const md = getTag(components, 'minecraft:max_damage');
    if (md) maxDamage = Math.max(1, numericValue(md, 0));
    if (getTag(components, 'minecraft:unbreakable')) unbreakable = true;
    const r = getTag(components, 'minecraft:rarity');
    if (r && r.type === TAG.STRING) rarity = r.value.toLowerCase();
    const pc = getTag(components, 'minecraft:potion_contents');
    if (pc && pc.type === TAG.COMPOUND) {
      const p = getTag(pc, 'potion');
      if (p && p.type === TAG.STRING) potion = stripMinecraft(p.value);
    } else if (pc && pc.type === TAG.STRING) {
      potion = stripMinecraft(pc.value);
    }
    const trim = getTag(components, 'minecraft:trim');
    if (trim && trim.type === TAG.COMPOUND) {
      const mat = getTag(trim, 'material');
      const pat = getTag(trim, 'pattern');
      if (mat && pat && mat.type === TAG.STRING && pat.type === TAG.STRING) {
        extras.trim = `${stripMinecraft(pat.value)} (${stripMinecraft(mat.value)})`;
      }
    }
  }
  if (damage !== null && damage > 0) extras.damage = damage;
  if (maxDamage !== null && maxDamage > 0) extras.maxDamage = maxDamage;
  if (unbreakable) extras.unbreakable = true;
  if (rarity) extras.rarity = rarity;
  if (potion) extras.potion = potion;
  if (customModelData !== null) extras.customModelData = customModelData;
  const lore = readItemLore(item);
  if (lore.length) extras.lore = lore;
  return extras;
}

function parseSingleItem(item, slotOverride) {
  if (!item || item.type !== TAG.COMPOUND) return null;
  const idTag = getTag(item, 'id');
  if (!idTag || idTag.type !== TAG.STRING) return null;
  const slot = slotOverride !== undefined ? slotOverride : numericValue(getTag(item, 'Slot'), -1);
  const countTag = getTag(item, 'count') || getTag(item, 'Count');
  const count = Math.max(1, numericValue(countTag, 1));
  const enchantmentDetails = readEnchantmentList(item);
  const extras = readItemExtras(item);
  return {
    slot,
    id: stripMinecraft(idTag.value),
    fullId: idTag.value,
    count,
    name: readItemName(item),
    enchantments: enchantmentDetails.map((e) => `${e.id} ${e.level}`).slice(0, 12),
    enchantmentDetails,
    ...extras,
  };
}

function parseItems(listTag) {
  const items = [];
  for (const entry of listItems(listTag)) {
    const parsed = parseSingleItem({ type: TAG.COMPOUND, value: entry });
    if (parsed) items.push(parsed);
  }
  items.sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id));
  return items;
}

function readEquipment(root, inventoryItems) {
  const equipment = { head: null, chest: null, legs: null, feet: null, offhand: null, body: null };
  // Legacy slots inside Inventory list
  for (const item of inventoryItems) {
    if (item.slot === 103) equipment.head = item;
    else if (item.slot === 102) equipment.chest = item;
    else if (item.slot === 101) equipment.legs = item;
    else if (item.slot === 100) equipment.feet = item;
    else if (item.slot === -106) equipment.offhand = item;
  }
  // Modern 1.21.5+ / 26.2 root `equipment` compound
  const eqTag = getTag(root, 'equipment');
  if (eqTag && eqTag.type === TAG.COMPOUND) {
    const slots = [
      ['head', 103],
      ['chest', 102],
      ['legs', 101],
      ['feet', 100],
      ['offhand', -106],
      ['body', -107],
    ];
    for (const [key, slotNum] of slots) {
      const sub = getTag(eqTag, key);
      if (sub && sub.type === TAG.COMPOUND) {
        const parsed = parseSingleItem(sub, slotNum);
        if (parsed) equipment[key] = parsed;
      }
    }
  }
  return equipment;
}

function parseEffects(listTag) {
  const effects = [];
  for (const entry of listItems(listTag)) {
    const effect = { type: TAG.COMPOUND, value: entry };
    const idTag = getTag(effect, 'Id') || getTag(effect, 'id');
    let id = null;
    let name = 'unknown';
    if (idTag) {
      if (idTag.type === TAG.STRING) {
        name = stripMinecraft(idTag.value);
        id = EFFECT_IDS[name] ?? null;
      } else {
        id = numericValue(idTag);
        name = EFFECT_NAMES[id] || `effect_${id}`;
      }
    }
    const amplifier = Math.max(0, numericValue(getTag(effect, 'Amplifier') || getTag(effect, 'amplifier'), 0));
    const duration = Math.max(0, numericValue(getTag(effect, 'Duration') || getTag(effect, 'duration'), 0));
    effects.push({ id, name, amplifier, duration });
  }
  return effects;
}

function parseAttributes(listTag) {
  let maxHealth = 20;
  for (const entry of listItems(listTag)) {
    const attr = { type: TAG.COMPOUND, value: entry };
    const nameTag = getTag(attr, 'Name') || getTag(attr, 'name');
    if (!nameTag || nameTag.type !== TAG.STRING) continue;
    const name = nameTag.value.toLowerCase();
    if (name.includes('max_health') || name.includes('maxhealth')) {
      const base = numericValue(getTag(attr, 'Base') || getTag(attr, 'base'), 20);
      if (Number.isFinite(base) && base > 0) maxHealth = base;
    }
  }
  return maxHealth;
}

function vecFromList(tag) {
  const vals = listItems(tag).map((v) => (typeof v === 'bigint' ? Number(v) : v));
  if (vals.length < 3 || vals.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return null;
  return { x: vals[0], y: vals[1], z: vals[2] };
}

function readSpawn(root, dimension) {
  // 1.21+ stores respawn data in a compound; older files use SpawnX/SpawnY/SpawnZ.
  const respawn = getTag(root, 'respawn');
  if (respawn && respawn.type === TAG.COMPOUND) {
    const posTag = getTag(respawn, 'pos');
    const pos = vecFromList(posTag);
    if (pos) {
      return {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        dimension: stringValue(respawn, 'dimension', dimension || 'minecraft:overworld'),
        angle: round4(numericValue(getTag(respawn, 'angle'), 0)),
        forced: Boolean(numericValue(getTag(respawn, 'forced'), 0)),
      };
    }
  }
  const x = getTag(root, 'SpawnX');
  const y = getTag(root, 'SpawnY');
  const z = getTag(root, 'SpawnZ');
  if (x && y && z) {
    return {
      x: numericValue(x),
      y: numericValue(y),
      z: numericValue(z),
      dimension: stringValue(root, 'SpawnDimension', dimension || 'minecraft:overworld'),
      angle: round4(numericValue(getTag(root, 'SpawnAngle'), 0)),
      forced: Boolean(numericValue(getTag(root, 'SpawnForced'), 0)),
    };
  }
  return null;
}

// ---------- directory ----------

async function loadNameMaps(serverDir) {
  const sourceFiles = ['usercache.json', 'whitelist.json', 'ops.json', 'banned-players.json', 'server.properties'];
  let signature = '';
  for (const name of sourceFiles) {
    try {
      const st = await fsp.stat(path.join(serverDir, name));
      signature += `${name}:${st.mtimeMs}:${st.ctimeMs}:${st.size};`;
    } catch {
      signature += `${name}:missing;`;
    }
  }
  const cached = nameMapCache.get(serverDir);
  if (cached && cached.signature === signature) return cached.value;

  const byUuid = new Map();
  const byName = new Map();
  const add = (uuidRaw, nameRaw) => {
    const uuid = normalizeUuid(uuidRaw);
    const name = typeof nameRaw === 'string' ? nameRaw.trim() : '';
    if (!uuid || !PLAYER_NAME_RE.test(name)) return;
    byUuid.set(uuid, name);
    byName.set(name.toLowerCase(), uuid);
  };
  const usercache = await readJsonSafe(path.join(serverDir, 'usercache.json'), []);
  if (Array.isArray(usercache)) {
    for (const entry of usercache) if (entry) add(entry.uuid, entry.name);
  }
  for (const file of ['whitelist.json', 'ops.json', 'banned-players.json']) {
    const list = await readJsonSafe(path.join(serverDir, file), []);
    if (Array.isArray(list)) for (const entry of list) if (entry) add(entry.uuid, entry.name);
  }
  let onlineMode = true;
  try {
    const text = await fsp.readFile(path.join(serverDir, 'server.properties'), 'utf8');
    const m = text.match(/^\s*online-mode\s*[=:]\s*(true|false)\s*$/im);
    if (m) onlineMode = m[1].toLowerCase() === 'true';
  } catch {
    /* default online */
  }
  const value = { byUuid, byName, onlineMode };
  nameMapCache.set(serverDir, { signature, value });
  return value;
}

// Minecraft 26.2 moved per-player files from world/{playerdata,stats,advancements}
// to world/players/{data,stats,advancements}. Support both layouts so existing
// worlds and newly generated worlds are inspected read-only without requiring
// players to rejoin.
function playerLayoutDirs(worldDir, kind) {
  if (kind === 'data') return [path.join(worldDir, 'players', 'data'), path.join(worldDir, 'playerdata')];
  if (kind === 'stats') return [path.join(worldDir, 'players', 'stats'), path.join(worldDir, 'stats')];
  if (kind === 'advancements') return [path.join(worldDir, 'players', 'advancements'), path.join(worldDir, 'advancements')];
  return [];
}

async function resolvePlayerFile(worldDir, kind, filename) {
  const dirs = playerLayoutDirs(worldDir, kind);
  for (const dir of dirs) {
    const file = path.join(dir, filename);
    try {
      if ((await fsp.stat(file)).isFile()) return { file, dir, exists: true };
    } catch {
      /* try next layout */
    }
  }
  let dir = dirs[0];
  for (const candidate of dirs) {
    try {
      if ((await fsp.stat(candidate)).isDirectory()) {
        dir = candidate;
        break;
      }
    } catch {
      /* try next layout */
    }
  }
  return { file: path.join(dir, filename), dir, exists: false };
}

async function listPlayerDataFiles(worldDir) {
  const out = new Map();
  for (const dir of playerLayoutDirs(worldDir, 'data')) {
    let entries = [];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isFile() || !ent.name.endsWith('.dat')) continue;
      const uuid = normalizeUuid(ent.name.slice(0, -4));
      if (!uuid || out.has(uuid)) continue;
      out.set(uuid, { uuid, file: path.join(dir, ent.name) });
    }
  }
  return [...out.values()];
}

async function readPlayerSummary(file) {
  let stat;
  try {
    stat = await fsp.stat(file);
  } catch {
    dataSummaryCache.delete(file);
    return null;
  }
  const cached = dataSummaryCache.get(file);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.ctimeMs === stat.ctimeMs && cached.size === stat.size) {
    return cached;
  }
  const entry = {
    mtimeMs: stat.mtimeMs,
    ctimeMs: stat.ctimeMs,
    size: stat.size,
    lastSeen: stat.mtime.toISOString(),
    summary: null,
    tagUuid: null,
    error: null,
  };
  try {
    const root = await readNbtFile(file);
    entry.summary = await summarizeDataFile(root);
    entry.tagUuid = uuidFromNbt(root);
  } catch (err) {
    dataSummaryCache.delete(file);
    entry.error = err.message;
  }
  if (!entry.error) dataSummaryCache.set(file, entry);
  return entry;
}

async function summarizeDataFile(root) {
  return {
    gamemode: gamemodeInfo(numericValue(getField(root, 'playerGameType', 'player_game_type'), 0)),
    dimension: stringValueFrom(root, ['Dimension', 'dimension'], 'minecraft:overworld'),
    health: round4(numericValue(getField(root, 'Health', 'health'), 20)),
    maxHealth: parseAttributes(getField(root, 'Attributes', 'attributes')),
    foodLevel: numericValue(getField(root, 'foodLevel', 'food_level'), 20),
    xpLevel: numericValue(getField(root, 'XpLevel', 'xp_level'), 0),
    xpProgress: round4(numericValue(getField(root, 'XpP', 'xp_p'), 0)),
    effectsCount: listItems(getField(root, 'ActiveEffects', 'active_effects')).length,
    position: vecFromList(getField(root, 'Pos', 'pos')),
  };
}

function stringValueFrom(compound, names, fallback = '') {
  for (const name of names) {
    const tag = getTag(compound, name);
    if (tag && tag.type === TAG.STRING) return tag.value;
  }
  return fallback;
}

async function listPlayers(serverDir, options = {}) {
  const onlineNames = Array.isArray(options.onlinePlayers) ? options.onlinePlayers.map(String) : [];
  const onlineSet = new Set(onlineNames.map((n) => n.toLowerCase()));
  const worldDir = await worldDirFor(serverDir);
  const maps = await loadNameMaps(serverDir);
  const files = await listPlayerDataFiles(worldDir);
  const entries = new Map();

  const ensure = (uuid, name, nameKnown) => {
    let e = entries.get(uuid);
    if (!e) {
      e = { uuid, name: name || null, nameKnown: Boolean(name), online: false, hasData: false, lastSeen: null };
      entries.set(uuid, e);
    }
    if (name && (!e.name || !e.nameKnown)) {
      e.name = name;
      e.nameKnown = true;
    }
    return e;
  };

  // Names known from caches / permission lists.
  const nameToUuid = new Map(maps.byName);
  for (const [uuid, name] of maps.byUuid) ensure(uuid, name, true);
  if (!maps.onlineMode) {
    const knownNames = new Map();
    for (const name of maps.byUuid.values()) knownNames.set(name.toLowerCase(), name);
    for (const [lower, name] of knownNames) {
      const uuid = offlineUuid(name);
      nameToUuid.set(lower, uuid);
      ensure(uuid, name, true);
    }
  }
  // Playerdata files may belong to players not present in any cache.
  for (const { uuid, file } of files) {
    let e = entries.get(uuid);
    if (!e) e = ensure(uuid, null, false);
    e.hasData = true;
    const cached = await readPlayerSummary(file);
    if (!cached) continue;
    e.lastSeen = cached.lastSeen;
    if (cached.error) {
      e.dataError = cached.error;
      continue;
    }
    Object.assign(e, cached.summary);
    if (cached.tagUuid && cached.tagUuid !== uuid) e.tagUuid = cached.tagUuid;
  }
  if (dataSummaryCache.size > DATA_CACHE_PRUNE_THRESHOLD) {
    const current = new Set(files.map((f) => f.file));
    for (const file of dataSummaryCache.keys()) {
      if (dataSummaryCache.size <= DATA_CACHE_KEEP_AFTER_PRUNE) break;
      if (!current.has(file)) dataSummaryCache.delete(file);
    }
  }
  // Online players (including ones that have not joined before).
  for (const name of onlineNames) {
    let uuid = nameToUuid.get(name.toLowerCase()) || null;
    if (!uuid && !maps.onlineMode) uuid = offlineUuid(name);
    if (!uuid) {
      entries.set(`online:${name.toLowerCase()}`, {
        uuid: null, name, nameKnown: true, online: true, hasData: false, lastSeen: null,
      });
      continue;
    }
    const e = ensure(uuid, name, true);
    e.online = true;
  }

  const [opsList, wlList, banList] = await Promise.all([
    readJsonSafe(path.join(serverDir, 'ops.json'), []),
    readJsonSafe(path.join(serverDir, 'whitelist.json'), []),
    readJsonSafe(path.join(serverDir, 'banned-players.json'), []),
  ]);
  const opsById = new Map();
  const opsByName = new Map();
  for (const o of Array.isArray(opsList) ? opsList : []) {
    if (!o) continue;
    const u = normalizeUuid(o.uuid);
    if (u) opsById.set(u, Number(o.level) || 4);
    if (typeof o.name === 'string') opsByName.set(o.name.toLowerCase(), Number(o.level) || 4);
  }
  const wlIds = new Set();
  const wlNames = new Set();
  for (const w of Array.isArray(wlList) ? wlList : []) {
    if (!w) continue;
    const u = normalizeUuid(w.uuid);
    if (u) wlIds.add(u);
    if (typeof w.name === 'string') wlNames.add(w.name.toLowerCase());
  }
  const banById = new Map();
  const banByName = new Map();
  for (const b of Array.isArray(banList) ? banList : []) {
    if (!b) continue;
    const u = normalizeUuid(b.uuid);
    const reason = typeof b.reason === 'string' ? b.reason : '';
    if (u) banById.set(u, reason);
    if (typeof b.name === 'string') banByName.set(b.name.toLowerCase(), reason);
  }

  const players = [...entries.values()].map((e) => {
    const u = e.uuid ? normalizeUuid(e.uuid) : null;
    const lower = e.name ? String(e.name).toLowerCase() : '';
    const opLevel = (u && opsById.get(u)) || (lower && opsByName.get(lower)) || 0;
    const banned = Boolean((u && banById.has(u)) || (lower && banByName.has(lower)));
    const banReason = (u && banById.get(u)) || (lower && banByName.get(lower)) || null;
    return {
      ...e,
      online: e.online || onlineSet.has(lower),
      op: opLevel > 0,
      opLevel,
      whitelisted: Boolean((u && wlIds.has(u)) || (lower && wlNames.has(lower))),
      banned,
      banReason: banned ? banReason : null,
    };
  });
  players.sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    const an = a.name || '';
    const bn = b.name || '';
    if (an && !bn) return -1;
    if (!an && bn) return 1;
    if (an && bn) return an.localeCompare(bn);
    return String(b.lastSeen || '').localeCompare(String(a.lastSeen || ''));
  });
  return {
    players,
    world: path.basename(worldDir),
    onlineMode: maps.onlineMode,
    syntax: commandSyntax(options.mcVersion || null),
  };
}

// ---------- detail ----------

async function readStatsSummary(worldDir, uuid) {
  const resolved = await resolvePlayerFile(worldDir, 'stats', `${uuid}.json`);
  if (!resolved.exists) return { available: false, highlights: [], groups: [] };
  const raw = await readJsonSafe(resolved.file, null);
  if (!raw || typeof raw !== 'object') return { available: false, highlights: [], groups: [] };
  const stats = raw.stats && typeof raw.stats === 'object' ? raw.stats : null;
  const custom = stats && stats['minecraft:custom'] && typeof stats['minecraft:custom'] === 'object' ? stats['minecraft:custom'] : null;
  const num = (...keys) => {
    if (custom) for (const k of keys) if (Number.isFinite(Number(custom[k]))) return Number(custom[k]);
    for (const k of keys) if (Number.isFinite(Number(raw[k]))) return Number(raw[k]);
    return 0;
  };
  const playTimeTicks = num('minecraft:play_time', 'minecraft:play_one_minute', 'stat.playOneMinute');
  const value = {
    playTimeTicks,
    deaths: num('minecraft:deaths', 'stat.deaths'),
    mobKills: num('minecraft:mob_kills', 'stat.mobKills'),
    playerKills: num('minecraft:player_kills', 'stat.playerKills'),
    walkCm: num('minecraft:walk_one_cm', 'stat.walkOneCm'),
    jumps: num('minecraft:jump', 'stat.jump'),
    damageDealt: num('minecraft:damage_dealt', 'stat.damageDealt'),
    damageTaken: num('minecraft:damage_taken', 'stat.damageTaken'),
    blocksMined: 0,
    blocksPlaced: 0,
    itemsCrafted: 0,
  };
  const categories = {};
  if (stats) {
    for (const [key, bucket] of Object.entries(stats)) {
      if (!bucket || typeof bucket !== 'object') continue;
      const cat = stripMinecraft(key);
      const list = [];
      let total = 0;
      for (const [entryKey, rawVal] of Object.entries(bucket)) {
        const n = Number(rawVal);
        if (!Number.isFinite(n)) continue;
        total += n;
        list.push({ id: stripMinecraft(entryKey), fullId: entryKey, value: n });
      }
      list.sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
      categories[cat] = { total, count: list.length, entries: list.slice(0, 250), truncated: list.length > 250 };
      if (key === 'minecraft:mined') value.blocksMined = total;
      else if (key === 'minecraft:used') value.blocksPlaced = total;
      else if (key === 'minecraft:crafted') value.itemsCrafted = total;
    }
  }
  const highlights = [
    { key: 'playTimeTicks', label: 'Play time', value: value.playTimeTicks, kind: 'ticks' },
    { key: 'deaths', label: 'Deaths', value: value.deaths },
    { key: 'mobKills', label: 'Mob kills', value: value.mobKills },
    { key: 'playerKills', label: 'Player kills', value: value.playerKills },
    { key: 'walkCm', label: 'Distance walked', value: value.walkCm, kind: 'cm' },
    { key: 'jumps', label: 'Jumps', value: value.jumps },
    { key: 'damageDealt', label: 'Damage dealt', value: value.damageDealt, kind: 'halfhearts' },
    { key: 'damageTaken', label: 'Damage taken', value: value.damageTaken, kind: 'halfhearts' },
    { key: 'blocksMined', label: 'Blocks mined', value: value.blocksMined },
    { key: 'blocksPlaced', label: 'Blocks placed', value: value.blocksPlaced },
    { key: 'itemsCrafted', label: 'Items crafted', value: value.itemsCrafted },
  ];
  return { available: true, value, highlights, groups: stats ? Object.keys(stats).length : 0, categories };
}

async function readAdvancementsSummary(worldDir, uuid) {
  const resolved = await resolvePlayerFile(worldDir, 'advancements', `${uuid}.json`);
  if (!resolved.exists) return { available: false, total: 0, done: 0, completed: [], entries: [], categories: [], recipesDone: 0, recipesTotal: 0 };
  const raw = await readJsonSafe(resolved.file, null);
  if (!raw || typeof raw !== 'object') return { available: false, total: 0, done: 0, completed: [], entries: [], categories: [], recipesDone: 0, recipesTotal: 0 };
  const completed = [];
  const entries = [];
  const catMap = new Map();
  let total = 0;
  let recipesDone = 0;
  let recipesTotal = 0;
  for (const key of Object.keys(raw)) {
    if (key === 'DataVersion') continue;
    const entry = raw[key];
    if (!entry || typeof entry !== 'object') continue;
    const done = entry.done === true;
    const stripped = stripMinecraft(key);
    const ns = key.includes(':') ? key.slice(0, key.indexOf(':')) : 'minecraft';
    if (stripped.startsWith('recipes/')) {
      recipesTotal++;
      if (done) recipesDone++;
      continue;
    }
    total++;
    const category = stripped.includes('/') ? stripped.slice(0, stripped.indexOf('/')) : 'other';
    const criteria = entry.criteria && typeof entry.criteria === 'object' ? Object.keys(entry.criteria) : [];
    const dates = criteria.map((c) => entry.criteria[c]).filter((v) => typeof v === 'string').sort();
    const lastDate = dates.length ? dates[dates.length - 1] : null;
    if (done) completed.push(stripped);
    entries.push({
      id: stripped,
      fullId: key,
      namespace: ns,
      category,
      name: stripped.includes('/') ? stripped.slice(stripped.indexOf('/') + 1) : stripped,
      done,
      criteriaDone: criteria.length,
      completedAt: done ? lastDate : null,
    });
    const cat = catMap.get(category) || { id: category, done: 0, total: 0 };
    cat.total++;
    if (done) cat.done++;
    catMap.set(category, cat);
  }
  completed.sort();
  entries.sort((a, b) => (a.done === b.done ? a.id.localeCompare(b.id) : a.done ? -1 : 1));
  const order = ['story', 'nether', 'end', 'adventure', 'husbandry'];
  const categories = [...catMap.values()].sort((a, b) => {
    const ai = order.indexOf(a.id);
    const bi = order.indexOf(b.id);
    if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    return a.id.localeCompare(b.id);
  });
  return {
    available: true,
    total,
    done: completed.length,
    completed: completed.slice(0, 80),
    truncated: completed.length > 80,
    entries: entries.slice(0, 300),
    entriesTruncated: entries.length > 300,
    categories,
    recipesDone,
    recipesTotal,
  };
}

async function getPlayerDetail(serverDir, uuidRaw, options = {}) {
  const uuid = normalizeUuid(uuidRaw);
  if (!uuid) throw httpError(400, 'Invalid player UUID');
  const worldDir = await worldDirFor(serverDir);
  const maps = await loadNameMaps(serverDir);
  const resolved = await resolvePlayerFile(worldDir, 'data', `${uuid}.dat`);
  const file = resolved.file;
  const online = (options.onlinePlayers || []).some((n) => String(n).toLowerCase() === String(maps.byUuid.get(uuid) || '').toLowerCase());
  const base = {
    uuid,
    name: maps.byUuid.get(uuid) || null,
    nameKnown: maps.byUuid.has(uuid),
    online,
    hasData: false,
    syntax: commandSyntax(options.mcVersion || null),
    canEditNbt: options.serverRunning !== true,
    world: path.basename(worldDir),
  };
  let stat = null;
  try {
    stat = await fsp.stat(file);
  } catch {
    stat = null;
  }
  if (!stat) {
    return {
      ...base,
      serverRunning: options.serverRunning === true,
      advancements: { available: false, total: 0, done: 0, completed: [] },
      stats: { available: false, highlights: [], groups: 0 },
      backups: [],
    };
  }
  base.hasData = true;
  base.lastSeen = stat.mtime.toISOString();
  base.fileSize = stat.size;
  let root;
  try {
    root = await readNbtFile(file);
  } catch (err) {
    return { ...base, error: err.message };
  }
  const health = numericValue(getField(root, 'Health', 'health'), 20);
  const maxHealth = parseAttributes(getField(root, 'Attributes', 'attributes'));
  const dimension = stringValueFrom(root, ['Dimension', 'dimension'], 'minecraft:overworld');
  const pos = vecFromList(getField(root, 'Pos', 'pos'));
  const rotation = listItems(getField(root, 'Rotation', 'rotation')).map((v) => Number(v));
  const inventory = parseItems(getField(root, 'Inventory', 'inventory'));
  const equipment = readEquipment(root, inventory);
  const selectedSlotRaw = numericValue(getField(root, 'SelectedItemSlot', 'selected_item_slot'), 0);
  const selectedSlot = Number.isInteger(selectedSlotRaw) && selectedSlotRaw >= 0 && selectedSlotRaw <= 8 ? selectedSlotRaw : 0;
  const enderItems = parseItems(getField(root, 'EnderItems', 'ender_items'));
  const effects = parseEffects(getField(root, 'ActiveEffects', 'active_effects'));
  const healthRounded = round4(health);
  const [advancements, stats] = await Promise.all([
    readAdvancementsSummary(worldDir, uuid),
    readStatsSummary(worldDir, uuid),
  ]);
  const backupDir = path.join(options.dataDir || path.join(serverDir, '.panel'), 'player-backups');
  let backups = [];
  try {
    const suffix = `-${uuid}.dat`;
    const names = await fsp.readdir(backupDir);
    backups = names
      .filter((n) => n.endsWith(suffix))
      .sort()
      .reverse()
      .slice(0, 10)
      .map((n) => ({ name: n, at: n.slice(0, n.length - suffix.length) }));
  } catch {
    /* no backups */
  }
  return {
    ...base,
    serverRunning: options.serverRunning === true,
    dataVersion: numericValue(getField(root, 'DataVersion', 'data_version'), 0),
    nbtUuid: uuidFromNbt(root),
    gamemode: gamemodeInfo(numericValue(getField(root, 'playerGameType', 'player_game_type'), 0)),
    dimension,
    position: pos,
    rotation: rotation.length >= 2 ? { yaw: round4(rotation[0]), pitch: round4(rotation[1]) } : null,
    spawn: readSpawn(root, dimension),
    health: {
      value: healthRounded,
      max: round4(maxHealth),
      absorption: round4(numericValue(getField(root, 'AbsorptionAmount', 'absorption_amount'), 0)),
    },
    hunger: {
      foodLevel: numericValue(getField(root, 'foodLevel', 'food_level'), 20),
      saturation: round4(numericValue(getField(root, 'foodSaturationLevel', 'food_saturation_level'), 0)),
      exhaustion: round4(numericValue(getField(root, 'foodExhaustionLevel', 'food_exhaustion_level'), 0)),
    },
    xp: {
      level: numericValue(getField(root, 'XpLevel', 'xp_level'), 0),
      progress: round4(numericValue(getField(root, 'XpP', 'xp_p'), 0)),
      total: numericValue(getField(root, 'XpTotal', 'xp_total'), 0),
    },
    effects,
    inventory: {
      items: inventory,
      count: inventory.reduce((s, i) => s + i.count, 0),
      selectedSlot,
      equipment,
    },
    enderChest: { items: enderItems, count: enderItems.reduce((s, i) => s + i.count, 0) },
    advancements,
    stats,
    backups,
  };
}

// ---------- offline editing ----------

function finiteNumber(value, label, min, max) {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw httpError(400, `${label} must be a number`);
  if (n < min || n > max) throw httpError(400, `${label} must be between ${min} and ${max}`);
  return n;
}

async function backupPlayerData(dataDir, uuid, file) {
  const dir = path.join(dataDir, 'player-backups');
  await ensureDir(dir);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(dir, `${stamp}-${crypto.randomBytes(3).toString('hex')}-${uuid}.dat`);
  await fsp.copyFile(file, dest);
  try {
    const names = (await fsp.readdir(dir)).filter((n) => n.endsWith(`-${uuid}.dat`)).sort();
    for (const old of names.slice(0, Math.max(0, names.length - 15))) {
      await fsp.rm(path.join(dir, old), { force: true }).catch(() => {});
    }
  } catch {
    /* pruning is best effort */
  }
  return dest;
}

async function editPlayer(serverDir, dataDir, uuidRaw, edits) {
  const uuid = normalizeUuid(uuidRaw);
  if (!uuid) throw httpError(400, 'Invalid player UUID');
  if (!edits || typeof edits !== 'object' || Array.isArray(edits)) throw httpError(400, 'edits must be an object');
  const allowed = new Set([
    'gamemode', 'health', 'foodLevel', 'foodSaturationLevel', 'foodExhaustionLevel',
    'xpLevel', 'xpP', 'xpTotal', 'position', 'dimension', 'clearInventory', 'clearEnderChest',
  ]);
  for (const key of Object.keys(edits)) {
    if (!allowed.has(key)) throw httpError(400, `Unknown player edit: ${key}`);
  }
  const changes = [];
  for (const [key, value] of Object.entries(edits)) {
    if (value === undefined || value === null || value === '') continue;
    changes.push([key, value]);
  }
  if (!changes.length) throw httpError(400, 'No changes were provided');
  const worldDir = await worldDirFor(serverDir);
  const resolved = await resolvePlayerFile(worldDir, 'data', `${uuid}.dat`);
  const file = resolved.file;
  let root;
  try {
    root = await readNbtFile(file);
  } catch (err) {
    if (err.status) throw err;
    throw httpError(404, 'No playerdata exists for this player yet');
  }
  const maxHealth = parseAttributes(getField(root, 'Attributes', 'attributes'));
  const applied = {};
  for (const [key, raw] of changes) {
    if (key === 'gamemode') {
      let id;
      if (typeof raw === 'string' && GAMEMODES.includes(raw.toLowerCase())) id = GAMEMODES.indexOf(raw.toLowerCase());
      else id = finiteNumber(raw, 'Gamemode', 0, 3);
      if (!Number.isInteger(id)) throw httpError(400, 'Gamemode must be survival, creative, adventure or spectator');
      setField(root, ['playerGameType', 'player_game_type'], TAG.INT, id);
      applied.gamemode = GAMEMODES[id];
    } else if (key === 'health') {
      const maxAllowed = Math.max(1, Math.min(1024, maxHealth));
      const value = finiteNumber(raw, 'Health', 1, maxAllowed);
      setField(root, ['Health', 'health'], TAG.FLOAT, value);
      applied.health = value;
    } else if (key === 'foodLevel') {
      const value = Math.round(finiteNumber(raw, 'Food level', 0, 20));
      setField(root, ['foodLevel', 'food_level'], TAG.INT, value);
      applied.foodLevel = value;
    } else if (key === 'foodSaturationLevel') {
      const value = finiteNumber(raw, 'Food saturation', 0, 20);
      setField(root, ['foodSaturationLevel', 'food_saturation_level'], TAG.FLOAT, value);
      applied.foodSaturationLevel = value;
    } else if (key === 'foodExhaustionLevel') {
      const value = finiteNumber(raw, 'Food exhaustion', 0, 20);
      setField(root, ['foodExhaustionLevel', 'food_exhaustion_level'], TAG.FLOAT, value);
      applied.foodExhaustionLevel = value;
    } else if (key === 'xpLevel') {
      const value = Math.round(finiteNumber(raw, 'XP level', 0, 100000));
      setField(root, ['XpLevel', 'xp_level'], TAG.INT, value);
      applied.xpLevel = value;
    } else if (key === 'xpP') {
      const value = finiteNumber(raw, 'XP progress', 0, 1);
      setField(root, ['XpP', 'xp_p'], TAG.FLOAT, value);
      applied.xpP = value;
    } else if (key === 'xpTotal') {
      const value = Math.round(finiteNumber(raw, 'Total XP', 0, 2147483647));
      setField(root, ['XpTotal', 'xp_total'], TAG.INT, value);
      applied.xpTotal = value;
    } else if (key === 'position') {
      if (typeof raw !== 'object' || Array.isArray(raw)) throw httpError(400, 'Position must include x, y and z');
      const x = finiteNumber(raw.x, 'X', -30000000, 30000000);
      const y = finiteNumber(raw.y, 'Y', -4096, 4096);
      const z = finiteNumber(raw.z, 'Z', -30000000, 30000000);
      setField(root, ['Pos', 'pos'], TAG.LIST, { elemType: TAG.DOUBLE, items: [x, y, z] });
      // Reset motion so a teleport does not launch the player with old velocity.
      setField(root, ['Motion', 'motion'], TAG.LIST, { elemType: TAG.DOUBLE, items: [0, 0, 0] });
      setField(root, ['FallDistance', 'fall_distance'], TAG.FLOAT, 0);
      applied.position = { x, y, z };
    } else if (key === 'dimension') {
      const dim = String(raw).trim().toLowerCase();
      if (!DIMENSION_RE.test(dim) || dim.length > 100) throw httpError(400, 'Invalid dimension identifier');
      setField(root, ['Dimension', 'dimension'], TAG.STRING, dim);
      applied.dimension = dim;
    } else if (key === 'clearInventory') {
      if (raw !== true) continue;
      setField(root, ['Inventory', 'inventory'], TAG.LIST, { elemType: TAG.COMPOUND, items: [] });
      applied.clearInventory = true;
    } else if (key === 'clearEnderChest') {
      if (raw !== true) continue;
      setField(root, ['EnderItems', 'ender_items'], TAG.LIST, { elemType: TAG.COMPOUND, items: [] });
      applied.clearEnderChest = true;
    }
  }
  const backup = await backupPlayerData(dataDir, uuid, file);
  await writeNbtFile(file, root, { gzip: true });
  return { uuid, edited: applied, backup: path.basename(backup) };
}

// ---------- online commands ----------

function cleanPlayer(raw) {
  const player = String(raw || '');
  if (!PLAYER_NAME_RE.test(player)) throw httpError(400, 'Invalid player name');
  return player;
}

function fmtCommandNumber(n, digits = 3) {
  return String(Number(n.toFixed(digits)));
}

/**
 * Build a validated vanilla command for an online player. Version-specific
 * syntax is selected from the installed Minecraft version.
 */
function buildPlayerCommand(action, body, mcVersion) {
  const syntax = commandSyntax(mcVersion);
  if (action === 'whitelist-on') return 'whitelist on';
  if (action === 'whitelist-off') return 'whitelist off';
  if (action === 'save-all') return 'save-all flush';
  const player = cleanPlayer(body.player);
  switch (action) {
    case 'whitelist-add':
      return `whitelist add ${player}`;
    case 'whitelist-remove':
      return `whitelist remove ${player}`;
    case 'op':
      return `op ${player}`;
    case 'deop':
      return `deop ${player}`;
    case 'kick':
      return `kick ${player}`;
    case 'ban':
      return `ban ${player}`;
    case 'pardon':
      return `pardon ${player}`;
    case 'kill':
      return `kill ${player}`;
    case 'gamemode': {
      const raw = String(body.value ?? '').toLowerCase();
      let mode = GAMEMODES.includes(raw) ? raw : null;
      if (!mode && /^[0-3]$/.test(raw)) mode = GAMEMODES[Number(raw)];
      if (!mode) throw httpError(400, 'Gamemode must be survival, creative, adventure or spectator');
      return `gamemode ${mode} ${player}`;
    }
    case 'xp': {
      const amount = Math.round(finiteNumber(body.amount, 'XP amount', -100000, 100000));
      const mode = body.mode === 'set' ? 'set' : 'add';
      const unit = body.unit === 'points' ? 'points' : 'levels';
      return `xp ${mode} ${player} ${amount} ${unit}`;
    }
    case 'give': {
      const item = safeResourceId(body.item, 'Item id');
      const count = Math.round(finiteNumber(body.count ?? 1, 'Count', 1, 6400));
      return `give ${player} ${item} ${count}`;
    }
    case 'clear':
      return `clear ${player}`;
    case 'teleport': {
      const x = finiteNumber(body.x, 'X', -30000000, 30000000);
      const y = finiteNumber(body.y, 'Y', -4096, 4096);
      const z = finiteNumber(body.z, 'Z', -30000000, 30000000);
      return `tp ${player} ${fmtCommandNumber(x)} ${fmtCommandNumber(y)} ${fmtCommandNumber(z)}`;
    }
    case 'damage': {
      const amount = finiteNumber(body.amount, 'Damage amount', 0.5, 1000);
      if (syntax.damage) return `damage ${player} ${fmtCommandNumber(amount, 2)}`;
      // Pre-1.19.4 fallback: instant damage deals 6 HP per amplifier level.
      const amp = Math.max(0, Math.min(255, Math.round((amount - 6) / 6)));
      return syntax.effectGive
        ? `effect give ${player} minecraft:instant_damage 1 ${amp}`
        : `effect ${player} minecraft:instant_damage 1 ${amp}`;
    }
    case 'heal': {
      const cmd = `minecraft:instant_health 1 5`;
      return syntax.effectGive ? `effect give ${player} ${cmd} true` : `effect ${player} ${cmd}`;
    }
    case 'feed': {
      const cmd = `minecraft:saturation 1 19`;
      return syntax.effectGive ? `effect give ${player} ${cmd} true` : `effect ${player} ${cmd}`;
    }
    case 'effect': {
      if (body.clear === true || !body.effect) return `effect clear ${player}`;
      const effect = safeResourceId(body.effect, 'Effect id');
      const duration = Math.round(finiteNumber(body.duration ?? 30, 'Duration', 1, 1000000));
      const amplifier = Math.round(finiteNumber(body.amplifier ?? 0, 'Amplifier', 0, 255));
      return syntax.effectGive
        ? `effect give ${player} ${effect} ${duration} ${amplifier}`
        : `effect ${player} ${effect} ${duration} ${amplifier}`;
    }
    default:
      throw httpError(400, 'Unknown player action');
  }
}

module.exports = {
  normalizeUuid,
  offlineUuid,
  listPlayers,
  getPlayerDetail,
  editPlayer,
  buildPlayerCommand,
  commandSyntax,
  versionAtLeast,
  worldDirFor,
  GAMEMODES,
  PLAYER_NAME_RE,
};
