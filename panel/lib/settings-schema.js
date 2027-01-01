'use strict';

/**
 * Metadata, validation and editor layout for every common server.properties option.
 * Unknown/custom keys are preserved and shown in a "Custom" category by the panel.
 */

const { httpError } = require('./util');

const CATEGORIES = [
  { id: 'general', name: 'General & Server List', description: 'Server identity, ports, player slots and join behaviour.' },
  { id: 'gameplay', name: 'Gameplay', description: 'Game mode, difficulty, mobs, PvP and world rules.' },
  { id: 'world', name: 'World & Dimensions', description: 'World folder, seed, type and generation bounds.' },
  { id: 'players', name: 'Permissions & Chat', description: 'Operator levels, command blocks and player visibility.' },
  { id: 'network', name: 'Network & Performance', description: 'Compression, remote connections, view distance and tick limits.' },
  { id: 'rcon', name: 'RCON & Query', description: 'Remote administration and server-list query endpoints.' },
  { id: 'resourcepack', name: 'Resource Packs', description: 'Server resource pack delivery and initial data packs.' },
  { id: 'advanced', name: 'Advanced & Diagnostics', description: 'Chunk I/O, JMX monitoring, filtering and experimental toggles.' },
  { id: 'custom', name: 'Custom / Version-specific', description: 'Keys not in the panel schema. They are preserved exactly.' },
];

const BOOL_DESC = (on, off) => ({ trueLabel: on, falseLabel: off });

const SCHEMA = {
  // ---------------- General ----------------
  motd: {
    category: 'general', label: 'Message of the Day', type: 'string', default: 'A Minecraft Server', maxLength: 300,
    description: 'Text shown under the server name in the multiplayer server list. Supports formatting codes (§).',
    placeholder: 'A Minecraft Server',
  },
  'server-port': {
    category: 'general', label: 'Server port', type: 'integer', default: 25565, min: 1, max: 65535,
    description: 'TCP port the Minecraft server listens on. Playit tunnels default to this port.',
    restartRequired: true,
  },
  'server-ip': {
    category: 'general', label: 'Bind address', type: 'string', default: '', maxLength: 64, restartRequired: true,
    description: 'IP address to bind to. Leave empty to listen on all interfaces (recommended).',
    placeholder: 'blank = all interfaces',
  },
  'max-players': {
    category: 'general', label: 'Max players', type: 'integer', default: 20, min: 0, max: 10000,
    description: 'Maximum number of players allowed online at once.',
  },
  'online-mode': {
    category: 'general', label: 'Online mode (Mojang auth)', type: 'boolean', default: true, restartRequired: true,
    description: 'Verify players against Mojang sessions. Disable only for proxy/offline-mode setups; offline servers need extra protection.',
  },
  'enforce-secure-profile': {
    category: 'general', label: 'Enforce secure chat profile', type: 'boolean', default: true,
    description: 'Requires players to have a valid Mojang public key to join and chat on 1.19+.',
  },
  'hide-online-players': {
    category: 'general', label: 'Hide online player list', type: 'boolean', default: false,
    description: 'Hides the player sample list from the server ping response.',
  },
  'white-list': {
    category: 'general', label: 'Whitelist enabled', type: 'boolean', default: false,
    description: 'Only players on the whitelist may join.',
  },
  'enforce-whitelist': {
    category: 'general', label: 'Enforce whitelist immediately', type: 'boolean', default: false,
    description: 'Kicks whitelisted players who are removed from the list without waiting for a restart.',
  },
  'accepts-transfers': {
    category: 'general', label: 'Accept transfers', type: 'boolean', default: false,
    description: 'Allow players to be transferred from another server to this one (1.20.5+).',
  },
  'pause-when-empty-seconds': {
    category: 'general', label: 'Pause when empty (seconds)', type: 'integer', default: 60, min: 0, max: 86400,
    description: 'Pauses the world simulation after this many seconds with no players. 0 disables pausing.',
  },
  'player-idle-timeout': {
    category: 'general', label: 'Idle timeout (minutes)', type: 'integer', default: 0, min: 0, max: 525600,
    description: 'Kick players idle for this many minutes. 0 disables idle kicking.',
  },
  'log-ips': {
    category: 'general', label: 'Log player IP addresses', type: 'boolean', default: true,
    description: 'Write player IP addresses into the server log.',
  },
  'bug-report-link': {
    category: 'general', label: 'Bug report link', type: 'string', default: '', maxLength: 500,
    description: 'Optional URL shown on the server bug report screen (1.20.1+).',
    placeholder: 'https://example.com/report',
  },

  // ---------------- Gameplay ----------------
  gamemode: {
    category: 'gameplay', label: 'Default game mode', type: 'enum', default: 'survival',
    options: ['survival', 'creative', 'adventure', 'spectator'],
    description: 'Game mode for new players and players without an explicit mode set.',
  },
  'force-gamemode': {
    category: 'gameplay', label: 'Force game mode', type: 'boolean', default: false,
    description: 'Forces players into the default game mode every time they join.',
  },
  difficulty: {
    category: 'gameplay', label: 'Difficulty', type: 'enum', default: 'easy',
    options: ['peaceful', 'easy', 'normal', 'hard'],
    description: 'Controls mob damage, hunger and spawning behaviour.',
  },
  hardcore: {
    category: 'gameplay', label: 'Hardcore mode', type: 'boolean', default: false,
    description: 'Players are locked to spectator mode when they die.',
  },
  pvp: {
    category: 'gameplay', label: 'PvP enabled', type: 'boolean', default: true,
    description: 'Allow players to damage each other.',
  },
  'allow-flight': {
    category: 'gameplay', label: 'Allow flight', type: 'boolean', default: false,
    description: 'Prevents flying players from being kicked. Enable if you use flight mods or plugins.',
  },
  'allow-nether': {
    category: 'gameplay', label: 'Allow Nether', type: 'boolean', default: true, restartRequired: true,
    description: 'Allow players to travel to the Nether dimension.',
  },
  'spawn-monsters': {
    category: 'gameplay', label: 'Spawn hostile mobs', type: 'boolean', default: true,
    description: 'Allow natural spawning of hostile mobs.',
  },
  'spawn-animals': {
    category: 'gameplay', label: 'Spawn passive animals', type: 'boolean', default: true,
    description: 'Allow natural spawning of passive animals.',
  },
  'spawn-npcs': {
    category: 'gameplay', label: 'Spawn villagers', type: 'boolean', default: true,
    description: 'Allow villages and NPC-style mobs to spawn.',
  },
  'generate-structures': {
    category: 'gameplay', label: 'Generate structures', type: 'boolean', default: true, restartRequired: true,
    description: 'Generate villages, temples, fortresses and other structures in new chunks.',
  },
  'spawn-protection': {
    category: 'gameplay', label: 'Spawn protection radius', type: 'integer', default: 16, min: 0, max: 29999984,
    description: 'Radius around world spawn where non-operators cannot build or break blocks. 0 disables it.',
  },
  'max-build-height': {
    category: 'world', label: 'Max build height', type: 'integer', default: 320, min: 0, max: 4096,
    description: 'Build height limit used by older world formats; modern worlds use dimension limits.',
  },
  'max-world-size': {
    category: 'world', label: 'World border radius', type: 'integer', default: 29999984, min: 0, max: 29999984,
    description: 'Maximum world border radius in blocks from the centre.',
  },
  'max-chained-neighbor-updates': {
    category: 'gameplay', label: 'Max chained neighbour updates', type: 'integer', default: 1000000, min: 0, max: 2147483647,
    description: 'Limits cascading block updates before the server skips further updates.',
  },
  'max-command-fork-count': {
    category: 'advanced', label: 'Max command fork count', type: 'integer', default: 65536, min: 1, max: 2147483647,
    description: 'Maximum number of forked command executions (functions/execute) allowed at once.',
  },

  // ---------------- World ----------------
  'level-name': {
    category: 'world', label: 'Level / world folder name', type: 'string', default: 'world', maxLength: 80, restartRequired: true,
    pattern: '^(?!\\.+$)[A-Za-z0-9._-]{1,80}$', patternHint: 'Letters, numbers, dot, underscore or dash only (cannot be "." or "..").',
    description: 'Folder name containing the main world. Changing this starts/uses a different world.',
  },
  'level-seed': {
    category: 'world', label: 'Level seed', type: 'string', default: '', maxLength: 128, restartRequired: true,
    description: 'Seed for new chunk generation. Leave empty for a random seed.',
  },
  'level-type': {
    category: 'world', label: 'Level type', type: 'string', default: 'minecraft:normal', restartRequired: true,
    suggestions: ['minecraft:normal', 'minecraft:flat', 'minecraft:large_biomes', 'minecraft:amplified', 'minecraft:single_biome_surface', 'default', 'flat', 'largeBiomes', 'amplified'],
    description: 'World generator preset for new worlds. Modern versions use namespaced ids like minecraft:normal.',
  },
  'generator-settings': {
    category: 'world', label: 'Generator settings', type: 'string', default: '{}', maxLength: 1024, restartRequired: true,
    description: 'JSON generator settings (used by superflat/custom worlds).',
    placeholder: '{}',
  },
  'initial-enabled-packs': {
    category: 'resourcepack', label: 'Initial enabled data packs', type: 'string', default: 'vanilla', maxLength: 1000,
    description: 'Comma-separated data packs enabled when a new world is created.',
  },
  'initial-disabled-packs': {
    category: 'resourcepack', label: 'Initial disabled data packs', type: 'string', default: '', maxLength: 1000,
    description: 'Comma-separated data packs that are present but disabled in new worlds.',
  },

  // ---------------- Players & permissions ----------------
  'op-permission-level': {
    category: 'players', label: 'Operator permission level', type: 'integer', default: 4, min: 1, max: 4,
    description: 'Default permission level for new operators: 1 bypass spawn protection, 2 use command blocks, 3 full commands, 4 owner-level.',
  },
  'function-permission-level': {
    category: 'players', label: 'Function permission level', type: 'integer', default: 2, min: 1, max: 4,
    description: 'Permission level used when running commands from data pack functions.',
  },
  'enable-command-block': {
    category: 'players', label: 'Enable command blocks', type: 'boolean', default: false, restartRequired: true,
    description: 'Allow command blocks to be placed and executed.',
  },
  'broadcast-console-to-ops': {
    category: 'players', label: 'Broadcast console commands to ops', type: 'boolean', default: true,
    description: 'Show command output and console commands to online operators.',
  },

  // ---------------- Network & performance ----------------
  'network-compression-threshold': {
    category: 'network', label: 'Network compression threshold (bytes)', type: 'integer', default: 256, min: -1, max: 65535,
    description: 'Compress packets larger than this many bytes. -1 disables compression; 0 compresses everything.',
  },
  'prevent-proxy-connections': {
    category: 'network', label: 'Prevent proxy connections', type: 'boolean', default: false, restartRequired: true,
    description: 'Kick players whose IP does not match their Mojang authentication route. Usually incompatible with proxies/tunnels.',
  },
  'enable-status': {
    category: 'network', label: 'Enable server status ping', type: 'boolean', default: true,
    description: 'Respond to server list pings so players see the MOTD, version and online count.',
  },
  'use-native-transport': {
    category: 'network', label: 'Use Linux native transport', type: 'boolean', default: true,
    description: 'Use Linux epoll networking when available. Usually harmless to leave enabled.',
  },
  'rate-limit': {
    category: 'network', label: 'Packet rate limit', type: 'integer', default: 0, min: 0, max: 100000,
    description: 'Kick players who send more than this many packets per second. 0 disables the limit.',
  },
  'view-distance': {
    category: 'network', label: 'View distance (chunks)', type: 'integer', default: 10, min: 3, max: 32,
    description: 'How many chunks are sent to players. Higher values cost CPU, memory and bandwidth.',
  },
  'simulation-distance': {
    category: 'network', label: 'Simulation distance (chunks)', type: 'integer', default: 10, min: 3, max: 32,
    description: 'How many chunks around players actively tick entities and blocks.',
  },
  'entity-broadcast-range-percentage': {
    category: 'network', label: 'Entity broadcast range (%)', type: 'integer', default: 100, min: 10, max: 1000,
    description: 'Scales how far away entities are sent to players.',
  },
  'max-tick-time': {
    category: 'network', label: 'Max tick time (ms)', type: 'integer', default: 60000, min: -1, max: 2147483647,
    description: 'Watchdog limit for a single server tick in milliseconds. -1 disables the watchdog; 60000 is the default.',
  },
  'sync-chunk-writes': {
    category: 'network', label: 'Synchronous chunk writes', type: 'boolean', default: false,
    description: 'Forces chunk writes to complete synchronously. Slower but can help with crash consistency.',
  },
  'enable-jmx-monitoring': {
    category: 'advanced', label: 'Enable JMX monitoring', type: 'boolean', default: false, restartRequired: true,
    description: 'Expose JVM metrics through JMX when the server starts.',
  },

  // ---------------- RCON & query ----------------
  'enable-query': {
    category: 'rcon', label: 'Enable GameSpy4 query', type: 'boolean', default: false, restartRequired: true,
    description: 'Enable the UDP query protocol used by some server list tools.',
  },
  'query.port': {
    category: 'rcon', label: 'Query port', type: 'integer', default: 25565, min: 1, max: 65535, restartRequired: true,
    description: 'UDP port for the query endpoint.',
  },
  'enable-rcon': {
    category: 'rcon', label: 'Enable RCON', type: 'boolean', default: false, restartRequired: true,
    description: 'Enable remote console (RCON). The panel does not expose RCON publicly; keep the port private.',
  },
  'rcon.password': {
    category: 'rcon', label: 'RCON password', type: 'string', default: '', maxLength: 128, sensitive: true,
    description: 'Password for RCON clients. Use a long random value if RCON is enabled.',
  },
  'rcon.port': {
    category: 'rcon', label: 'RCON port', type: 'integer', default: 25575, min: 1, max: 65535, restartRequired: true,
    description: 'TCP port for RCON.',
  },
  'broadcast-rcon-to-ops': {
    category: 'rcon', label: 'Broadcast RCON commands to ops', type: 'boolean', default: true,
    description: 'Show RCON command output to online operators.',
  },

  // ---------------- Resource pack ----------------
  'require-resource-pack': {
    category: 'resourcepack', label: 'Require resource pack', type: 'boolean', default: false,
    description: 'Kick players who decline or fail to download the server resource pack.',
  },
  'resource-pack': {
    category: 'resourcepack', label: 'Resource pack URL', type: 'string', default: '', maxLength: 1000,
    description: 'HTTPS URL of the resource pack sent to players.',
    placeholder: 'https://example.com/pack.zip',
  },
  'resource-pack-id': {
    category: 'resourcepack', label: 'Resource pack id', type: 'string', default: '', maxLength: 128,
    description: 'Optional unique id for the resource pack (newer versions).',
  },
  'resource-pack-prompt': {
    category: 'resourcepack', label: 'Resource pack prompt', type: 'string', default: '', maxLength: 500,
    description: 'Optional prompt shown when players are asked to download the resource pack.',
  },
  'resource-pack-sha1': {
    category: 'resourcepack', label: 'Resource pack SHA-1', type: 'string', default: '', maxLength: 40,
    pattern: '^[a-fA-F0-9]{40}$', patternAllowEmpty: true, patternHint: 'Must be a 40-character SHA-1 hex digest (or blank).',
    description: 'SHA-1 checksum of the resource pack zip, used to verify downloads and cache it.',
  },

  // ---------------- Advanced ----------------
  'region-file-compression': {
    category: 'advanced', label: 'Region file compression', type: 'enum', default: 'deflate',
    options: ['deflate', 'lz4', 'none'],
    description: 'Compression method for region files (lz4 requires a compatible server build).',
  },
  'text-filtering-config': {
    category: 'advanced', label: 'Text filtering config', type: 'string', default: '', maxLength: 500,
    description: 'Path to a chat filtering configuration file used on some realms/proxies.',
  },
  'text-filtering-version': {
    category: 'advanced', label: 'Text filtering version', type: 'integer', default: 0, min: 0, max: 999999,
    description: 'Protocol version marker for chat filtering configuration.',
  },
  'enable-code-of-conduct': {
    category: 'advanced', label: 'Enable code of conduct prompt', type: 'boolean', default: false,
    description: 'Show the code of conduct acknowledgement on first join in versions that support it.',
  },
  'max-portal-links': {
    category: 'advanced', label: 'Max portal links', type: 'integer', default: 256, min: 1, max: 1000000,
    description: 'Maximum number of portal links tracked per world in versions that expose this option.',
  },
};

// Normalize type labels/defaults for the frontend and validation.
for (const [key, meta] of Object.entries(SCHEMA)) {
  meta.key = key;
  if (!meta.restartRequired) meta.restartRequired = false;
  if (meta.type === 'boolean') {
    if (meta.default === undefined) meta.default = false;
    meta.control = 'toggle';
  } else if (meta.type === 'enum') {
    meta.control = 'select';
  } else if (meta.type === 'integer' || meta.type === 'number') {
    meta.control = 'number';
  } else {
    meta.control = meta.sensitive ? 'password' : 'text';
  }
}

function fieldMeta(key) {
  return (Object.prototype.hasOwnProperty.call(SCHEMA, key) ? SCHEMA[key] : null) || {
    key,
    category: 'custom',
    label: key,
    type: 'string',
    control: 'text',
    maxLength: 2048,
    default: '',
    restartRequired: false,
    custom: true,
    description: 'Custom or version-specific option. It is preserved in server.properties and sent to the server as-is.',
  };
}

function normalizeOutgoingValue(key, value) {
  if (typeof key !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(key)) throw httpError(400, 'Invalid property key');
  let str = value;
  if (typeof value === 'boolean') str = value ? 'true' : 'false';
  else if (typeof value === 'number' && Number.isFinite(value)) str = String(value);
  else if (value === null || value === undefined) str = '';
  else if (typeof value !== 'string') throw httpError(400, `Invalid value for ${key}`);
  if (str.length > 2048) throw httpError(400, `Value for ${key} is too long`);
  // Allow literal \n only for MOTD (two-line server list description); reject NUL/CR everywhere
  const badRe = key === 'motd' ? /[\0\r]/ : /[\0\r\n]/;
  if (badRe.test(str)) throw httpError(400, `Invalid characters in ${key}`);
  return str;
}

function validateSettingValue(key, value) {
  let str = normalizeOutgoingValue(key, value);
  const meta = fieldMeta(key);
  if (meta.type === 'boolean') {
    const lower = str.trim().toLowerCase();
    if (lower !== 'true' && lower !== 'false') throw httpError(400, `${meta.label} must be true or false`);
    return lower;
  }
  if (meta.type === 'integer') {
    if (!/^-?\d+$/.test(str.trim())) throw httpError(400, `${meta.label} must be a whole number`);
    const n = Number(str.trim());
    if (!Number.isSafeInteger(n)) throw httpError(400, `${meta.label} is out of range`);
    if (meta.min !== undefined && n < meta.min) throw httpError(400, `${meta.label} must be at least ${meta.min}`);
    if (meta.max !== undefined && n > meta.max) throw httpError(400, `${meta.label} must be at most ${meta.max}`);
    return String(n);
  }
  if (meta.type === 'number') {
    const trimmed = str.trim();
    if (!trimmed) throw httpError(400, `${meta.label} must be a number`);
    const n = Number(trimmed);
    if (!Number.isFinite(n)) throw httpError(400, `${meta.label} must be a number`);
    if (meta.min !== undefined && n < meta.min) throw httpError(400, `${meta.label} must be at least ${meta.min}`);
    if (meta.max !== undefined && n > meta.max) throw httpError(400, `${meta.label} must be at most ${meta.max}`);
    return String(n);
  }
  if (meta.type === 'enum') {
    const options = (meta.options || []).map((o) => (typeof o === 'string' ? o : o.value));
    if (!options.includes(str)) throw httpError(400, `${meta.label} must be one of: ${options.join(', ')}`);
    return str;
  }
  if (meta.maxLength && str.length > meta.maxLength) {
    throw httpError(400, `${meta.label} must be at most ${meta.maxLength} characters`);
  }
  if (meta.pattern) {
    if (str !== '' || !meta.patternAllowEmpty) {
      const re = new RegExp(meta.pattern);
      if (!re.test(str)) throw httpError(400, `${meta.label}: ${meta.patternHint || 'invalid format'}`);
    }
  }
  return str;
}

function getSchema() {
  return {
    categories: CATEGORIES,
    properties: SCHEMA,
    eula: {
      autoAccepted: true,
      description: 'The panel automatically writes eula=true to eula.txt so startup and installs never stop at the EULA prompt.',
    },
  };
}

function describeSettings(settings) {
  return settings.entries.map((key) => {
    const meta = fieldMeta(key);
    return {
      key,
      value: settings.properties[key],
      meta,
      changed: meta.default !== undefined && String(meta.default) !== String(settings.properties[key]),
    };
  });
}

module.exports = {
  CATEGORIES,
  SCHEMA,
  getSchema,
  fieldMeta,
  validateSettingValue,
  describeSettings,
};
