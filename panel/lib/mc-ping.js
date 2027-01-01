'use strict';

/**
 * Zero-dependency Minecraft Java Server List Ping (SLP) client.
 *
 * Used by the Fleet view to fetch live player counts, version, MOTD and latency
 * from sibling Minecraft servers without requiring shared panel credentials or
 * extra Docker socket proxy permissions.
 */

const net = require('net');

function writeVarInt(num) {
  let v = num >>> 0;
  const bytes = [];
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    bytes.push(b);
  } while (v !== 0);
  return Buffer.from(bytes);
}

function readVarInt(buf, offset) {
  let numRead = 0;
  let result = 0;
  while (true) {
    if (offset + numRead >= buf.length) return null;
    if (numRead >= 5) throw new Error('VarInt too big');
    const read = buf[offset + numRead];
    if (numRead === 4 && (read & 0xf0) !== 0) throw new Error('VarInt too big');
    result |= (read & 0x7f) << (7 * numRead);
    numRead++;
    if ((read & 0x80) === 0) break;
  }
  return { value: result, size: numRead };
}

function writeString(str) {
  const b = Buffer.from(String(str), 'utf8');
  return Buffer.concat([writeVarInt(b.length), b]);
}

function packPacket(packetId, dataBuf) {
  const idBuf = writeVarInt(packetId);
  const body = dataBuf ? Buffer.concat([idBuf, dataBuf]) : idBuf;
  return Buffer.concat([writeVarInt(body.length), body]);
}

function motdToText(desc, depth = 0) {
  if (!desc || depth > 16) return '';
  if (typeof desc === 'string') return desc.replace(/§[0-9a-fk-or]/gi, '').trim();
  if (Array.isArray(desc)) return desc.slice(0, 64).map((x) => motdToText(x, depth + 1)).join('');
  if (typeof desc === 'object') {
    let out = typeof desc.text === 'string' ? desc.text : '';
    if (Array.isArray(desc.extra)) out += desc.extra.slice(0, 64).map((x) => motdToText(x, depth + 1)).join('');
    return out.replace(/§[0-9a-fk-or]/gi, '').trim();
  }
  return '';
}

function motdToFormatted(desc, depth = 0) {
  if (!desc || depth > 16) return '';
  if (typeof desc === 'string') return desc.trim();
  if (Array.isArray(desc)) return desc.slice(0, 64).map((x) => motdToFormatted(x, depth + 1)).join('');
  if (typeof desc === 'object') {
    const colorMap = {
      black: '§0', dark_blue: '§1', dark_green: '§2', dark_aqua: '§3',
      dark_red: '§4', dark_purple: '§5', gold: '§6', gray: '§7',
      dark_gray: '§8', blue: '§9', green: '§a', aqua: '§b',
      red: '§c', light_purple: '§d', yellow: '§e', white: '§f',
    };
    let prefix = '';
    if (typeof desc.color === 'string') {
      if (colorMap[desc.color]) prefix += colorMap[desc.color];
      else if (/^#[0-9a-f]{6}$/i.test(desc.color)) {
        prefix += '§x' + desc.color.slice(1).split('').map((c) => '§' + c.toLowerCase()).join('');
      }
    }
    if (desc.bold === true) prefix += '§l';
    if (desc.italic === true) prefix += '§o';
    if (desc.underlined === true) prefix += '§n';
    if (desc.strikethrough === true) prefix += '§m';
    if (desc.obfuscated === true) prefix += '§k';
    let out = typeof desc.text === 'string' ? desc.text : '';
    if (Array.isArray(desc.extra)) out += desc.extra.slice(0, 64).map((x) => motdToFormatted(x, depth + 1)).join('');
    return prefix + out;
  }
  return '';
}

function pingServer(host, port = 25565, timeoutMs = 1500) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(result);
    };

    const startedAt = Date.now();
    const safePort = Math.max(1, Math.min(65535, Math.floor(Number(port) || 25565)));
    const socket = net.createConnection({ host: String(host), port: safePort });
    let buffer = Buffer.alloc(0);
    const MAX_SLP_BUFFER = 512 * 1024;

    const timer = setTimeout(() => done({ online: false }), timeoutMs);
    if (timer.unref) timer.unref();

    socket.on('error', () => {
      clearTimeout(timer);
      done({ online: false });
    });

    socket.on('close', () => {
      clearTimeout(timer);
      done({ online: false });
    });

    socket.on('connect', () => {
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(safePort, 0);
      const handshakeData = Buffer.concat([
        writeVarInt(767), // Modern protocol version hint (ignored by status query)
        writeString(host),
        portBuf,
        writeVarInt(1), // Next state: status
      ]);
      socket.write(packPacket(0x00, handshakeData));
      socket.write(packPacket(0x00, null));
    });

    socket.on('data', (chunk) => {
      if (buffer.length + chunk.length > MAX_SLP_BUFFER) {
        clearTimeout(timer);
        return done({ online: false });
      }
      buffer = Buffer.concat([buffer, chunk]);
      try {
        const lenInfo = readVarInt(buffer, 0);
        if (!lenInfo) return;
        if (lenInfo.value < 0 || lenInfo.value > MAX_SLP_BUFFER) {
          clearTimeout(timer);
          return done({ online: false });
        }
        const totalNeeded = lenInfo.size + lenInfo.value;
        if (buffer.length < totalNeeded) return;
        let offset = lenInfo.size;
        const idInfo = readVarInt(buffer, offset);
        if (!idInfo || idInfo.value !== 0x00) {
          clearTimeout(timer);
          return done({ online: false });
        }
        offset += idInfo.size;
        const strLenInfo = readVarInt(buffer, offset);
        if (!strLenInfo || strLenInfo.value < 0 || offset + strLenInfo.size + strLenInfo.value > totalNeeded) {
          clearTimeout(timer);
          return done({ online: false });
        }
        offset += strLenInfo.size;
        const jsonStr = buffer.subarray(offset, offset + strLenInfo.value).toString('utf8');
        const parsed = JSON.parse(jsonStr);
        clearTimeout(timer);
        const players = parsed && parsed.players && typeof parsed.players === 'object' ? parsed.players : {};
        const sample = Array.isArray(players.sample)
          ? players.sample.map((p) => (p && typeof p.name === 'string' ? p.name : null)).filter(Boolean).slice(0, 12)
          : [];
        const rawFav = parsed && typeof parsed.favicon === 'string' && parsed.favicon.length < 180000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(parsed.favicon)
          ? parsed.favicon
          : null;
        const pOn = Number(players.online);
        const pMax = Number(players.max);
        done({
          online: true,
          latencyMs: Math.max(0, Date.now() - startedAt),
          playersOnline: Number.isFinite(pOn) && pOn >= 0 ? Math.floor(pOn) : 0,
          playersMax: Number.isFinite(pMax) && pMax >= 0 ? Math.floor(pMax) : 0,
          playerSample: sample,
          versionName: parsed && parsed.version && typeof parsed.version.name === 'string' ? parsed.version.name : null,
          motd: motdToText(parsed && parsed.description).slice(0, 200),
          motdRaw: motdToFormatted(parsed && parsed.description).slice(0, 500),
          favicon: rawFav,
        });
      } catch {
        clearTimeout(timer);
        done({ online: false });
      }
    });
  });
}

module.exports = { pingServer };
