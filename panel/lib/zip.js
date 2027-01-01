'use strict';

/**
 * Tiny zero-dependency ZIP archive reader for reading entries from Minecraft
 * server JARs, mod JARs, datapack zips, and Modrinth .mrpack archives.
 *
 * Uses central directory parsing (works reliably even when local headers use
 * data descriptors). Supports STORE (0) and DEFLATE (8) via Node's zlib.
 */

const fs = require('fs');
const fsp = fs.promises;
const zlib = require('zlib');

const EOCD_SIG = 0x06054b50;
const CDH_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;
const MAX_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_ENTRIES = 100000;

const MAX_CD_BYTES = 16 * 1024 * 1024;

function safeEntryName(name) {
  const s = String(name || '').replace(/\\/g, '/');
  if (!s || s.includes('\0') || s.startsWith('/') || /^[A-Za-z]:/.test(s)) {
    return null;
  }
  const parts = s.split('/').filter((p) => p !== '' && p !== '.');
  if (!parts.length || parts.some((p) => p === '..')) return null;
  return parts.join('/');
}

class ZipReader {
  constructor(fd, fileSize, entries) {
    this.fd = fd;
    this.fileSize = fileSize;
    this.entries = entries; // Map<string, Entry>
  }

  static async open(filePath) {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile() || stat.size < 22) {
      throw new Error('Not a valid ZIP archive');
    }
    const fh = await fsp.open(filePath, 'r');
    try {
      const entries = await parseCentralDirectory(fh, stat.size);
      return new ZipReader(fh, stat.size, entries);
    } catch (err) {
      await fh.close().catch(() => {});
      throw err;
    }
  }

  has(name) {
    return this.entries.has(name);
  }

  list(prefix = '') {
    if (!prefix) return [...this.entries.keys()];
    const out = [];
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) out.push(key);
    }
    return out;
  }

  async readBuffer(name, maxBytes = MAX_ENTRY_BYTES) {
    const fd = this.fd;
    if (!fd) throw new Error('ZIP reader is closed');
    const entry = this.entries.get(name);
    if (!entry) return null;
    if (entry.uncompressedSize > maxBytes || entry.compressedSize > (entry.method === 0 ? maxBytes : Math.max(maxBytes * 2, 1024 * 1024))) {
      throw new Error(`ZIP entry too large: ${name}`);
    }
    const lfh = Buffer.alloc(30);
    const { bytesRead } = await fd.read(lfh, 0, 30, entry.localOffset);
    if (bytesRead < 30 || lfh.readUInt32LE(0) !== LFH_SIG) {
      throw new Error(`Corrupt local header for ${name}`);
    }
    const fnLen = lfh.readUInt16LE(26);
    const extraLen = lfh.readUInt16LE(28);
    const dataOffset = entry.localOffset + 30 + fnLen + extraLen;
    if (dataOffset + entry.compressedSize > this.fileSize) {
      throw new Error(`Truncated ZIP entry: ${name}`);
    }
    const raw = Buffer.alloc(entry.compressedSize);
    if (entry.compressedSize > 0) {
      await readExact(fd, raw, entry.compressedSize, dataOffset);
    }
    if (entry.method === 0) {
      if (raw.length > maxBytes) throw new Error(`ZIP entry exceeds limit: ${name}`);
      return raw;
    }
    if (entry.method === 8) {
      return await new Promise((resolve, reject) => {
        zlib.inflateRaw(raw, { maxOutputLength: maxBytes }, (err, out) => (err ? reject(err) : resolve(out)));
      });
    }
    throw new Error(`Unsupported ZIP compression method ${entry.method} for ${name}`);
  }

  async readText(name, maxBytes = MAX_ENTRY_BYTES) {
    const buf = await this.readBuffer(name, maxBytes);
    return buf ? buf.toString('utf8') : null;
  }

  async readJson(name, maxBytes = 8 * 1024 * 1024) {
    const text = await this.readText(name, maxBytes);
    if (text === null) return null;
    return JSON.parse(text);
  }

  async close() {
    if (this.fd) {
      const fd = this.fd;
      this.fd = null;
      await fd.close().catch(() => {});
    }
  }
}

async function readExact(fh, buf, length, position) {
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await fh.read(buf, offset, length - offset, position + offset);
    if (bytesRead <= 0) throw new Error('Unexpected EOF reading ZIP');
    offset += bytesRead;
  }
}

async function parseCentralDirectory(fh, fileSize) {
  const searchLen = Math.min(fileSize, 65557);
  const tail = Buffer.alloc(searchLen);
  await readExact(fh, tail, searchLen, fileSize - searchLen);

  let eocdPos = -1;
  for (let i = searchLen - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD_SIG) {
      const commentLen = tail.readUInt16LE(i + 20);
      if (i + 22 + commentLen === searchLen) {
        eocdPos = i;
        break;
      }
    }
  }
  if (eocdPos === -1) throw new Error('ZIP EOCD record not found');

  const diskNo = tail.readUInt16LE(eocdPos + 4);
  const cdDisk = tail.readUInt16LE(eocdPos + 6);
  const totalEntries = tail.readUInt16LE(eocdPos + 10);
  const cdSize = tail.readUInt32LE(eocdPos + 12);
  const cdOffset = tail.readUInt32LE(eocdPos + 16);

  if (diskNo !== 0 || cdDisk !== 0) throw new Error('Multi-disk ZIP archives are not supported');
  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported by ZipReader');
  }
  if (totalEntries > MAX_ENTRIES) throw new Error('ZIP archive has too many entries');
  if (cdSize > MAX_CD_BYTES) throw new Error('ZIP central directory too large');
  if (cdOffset + cdSize > fileSize) throw new Error('Invalid ZIP central directory bounds');

  const cd = Buffer.alloc(cdSize);
  await readExact(fh, cd, cdSize, cdOffset);

  const entries = new Map();
  let pos = 0;
  while (pos + 46 <= cdSize) {
    if (entries.size >= MAX_ENTRIES) throw new Error('ZIP archive has too many entries');
    if (cd.readUInt32LE(pos) !== CDH_SIG) throw new Error('Corrupt ZIP central directory header');
    const method = cd.readUInt16LE(pos + 10);
    const compressedSize = cd.readUInt32LE(pos + 20);
    const uncompressedSize = cd.readUInt32LE(pos + 24);
    const fnLen = cd.readUInt16LE(pos + 28);
    const extraLen = cd.readUInt16LE(pos + 30);
    const commentLen = cd.readUInt16LE(pos + 32);
    const localOffset = cd.readUInt32LE(pos + 42);
    const recEnd = pos + 46 + fnLen + extraLen + commentLen;
    if (recEnd > cdSize) throw new Error('Truncated ZIP central directory entry');
    if (localOffset + 30 > fileSize) throw new Error('Invalid ZIP local header offset');
    const rawName = cd.toString('utf8', pos + 46, pos + 46 + fnLen);
    pos = recEnd;
    if (/[\\/]$/.test(rawName)) continue;
    const name = safeEntryName(rawName);
    if (!name || entries.has(name)) continue;
    entries.set(name, {
      name,
      method,
      compressedSize,
      uncompressedSize,
      localOffset,
    });
  }
  return entries;
}

module.exports = { ZipReader, safeEntryName };
