'use strict';

/**
 * Zero-dependency NBT (Named Binary Tag) reader/writer.
 *
 * Used by the player inspector/editor to read and safely rewrite offline
 * playerdata files. Every tag keeps its original type so unknown/version
 * specific fields round-trip untouched when a known field is edited.
 */

const fs = require('fs');
const fsp = fs.promises;
const zlib = require('zlib');
const { atomicWrite, httpError } = require('./util');

const TAG = {
  END: 0,
  BYTE: 1,
  SHORT: 2,
  INT: 3,
  LONG: 4,
  FLOAT: 5,
  DOUBLE: 6,
  BYTE_ARRAY: 7,
  STRING: 8,
  LIST: 9,
  COMPOUND: 10,
  INT_ARRAY: 11,
  LONG_ARRAY: 12,
};

const MAX_DEPTH = 512;
const MAX_COLLECTION = 1_000_000;
const MAX_NODES = 250_000;

class NbtReader {
  constructor(buffer) {
    this.buf = buffer;
    this.off = 0;
    this.nodes = 0;
  }

  bumpNodes() {
    if (++this.nodes > MAX_NODES) throw new Error('NBT document exceeds maximum node limit');
  }

  need(n) {
    if (n < 0 || this.off + n > this.buf.length) throw new Error('NBT data is truncated or corrupted');
  }

  i8() {
    this.need(1);
    const v = this.buf.readInt8(this.off);
    this.off += 1;
    return v;
  }

  u8() {
    this.need(1);
    const v = this.buf[this.off];
    this.off += 1;
    return v;
  }

  i16() {
    this.need(2);
    const v = this.buf.readInt16BE(this.off);
    this.off += 2;
    return v;
  }

  u16() {
    this.need(2);
    const v = this.buf.readUInt16BE(this.off);
    this.off += 2;
    return v;
  }

  i32() {
    this.need(4);
    const v = this.buf.readInt32BE(this.off);
    this.off += 4;
    return v;
  }

  i64() {
    this.need(8);
    const v = this.buf.readBigInt64BE(this.off);
    this.off += 8;
    return v;
  }

  f32() {
    this.need(4);
    const v = this.buf.readFloatBE(this.off);
    this.off += 4;
    return v;
  }

  f64() {
    this.need(8);
    const v = this.buf.readDoubleBE(this.off);
    this.off += 8;
    return v;
  }

  str() {
    const len = this.u16();
    this.need(len);
    const v = this.buf.toString('utf8', this.off, this.off + len);
    this.off += len;
    return v;
  }

  payload(type, depth) {
    if (depth > MAX_DEPTH) throw new Error('NBT nesting is too deep');
    switch (type) {
      case TAG.BYTE:
        return this.i8();
      case TAG.SHORT:
        return this.i16();
      case TAG.INT:
        return this.i32();
      case TAG.LONG:
        return this.i64();
      case TAG.FLOAT:
        return this.f32();
      case TAG.DOUBLE:
        return this.f64();
      case TAG.BYTE_ARRAY: {
        const len = this.i32();
        if (len < 0 || len > MAX_COLLECTION) throw new Error('Invalid NBT byte array length');
        this.need(len);
        const out = Buffer.from(this.buf.subarray(this.off, this.off + len));
        this.off += len;
        return out;
      }
      case TAG.STRING:
        return this.str();
      case TAG.LIST: {
        const elemType = this.u8();
        const len = this.i32();
        if (elemType > 12) throw new Error('Invalid NBT list element type');
        if (len < 0 || len > MAX_COLLECTION) throw new Error('Invalid NBT list length');
        if (elemType === TAG.END && len > 0) throw new Error('Invalid NBT list element type');
        const value = [];
        for (let i = 0; i < len; i++) {
          this.bumpNodes();
          value.push(this.payload(elemType, depth + 1));
        }
        return { elemType, items: value };
      }
      case TAG.COMPOUND: {
        const value = new Map();
        for (;;) {
          const childType = this.u8();
          if (childType === TAG.END) break;
          if (childType < 1 || childType > 12) throw new Error('Unknown NBT tag type');
          this.bumpNodes();
          const name = this.str();
          value.set(name, { type: childType, value: this.payload(childType, depth + 1) });
        }
        return value;
      }
      case TAG.INT_ARRAY: {
        const len = this.i32();
        if (len < 0 || len > MAX_COLLECTION) throw new Error('Invalid NBT int array length');
        this.need(len * 4);
        const out = new Array(len);
        for (let i = 0; i < len; i++) out[i] = this.i32();
        return out;
      }
      case TAG.LONG_ARRAY: {
        const len = this.i32();
        if (len < 0 || len > MAX_COLLECTION) throw new Error('Invalid NBT long array length');
        this.need(len * 8);
        const out = new Array(len);
        for (let i = 0; i < len; i++) out[i] = this.i64();
        return out;
      }
      default:
        throw new Error(`Unknown NBT tag type ${type}`);
    }
  }
}

/** Parse an NBT buffer. Returns the root payload tag `{ type: 10, value: Map }`. */
function parseNbt(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 3) throw new Error('NBT data is empty');
  const reader = new NbtReader(buffer);
  const type = reader.u8();
  if (type !== TAG.COMPOUND) throw new Error('NBT root must be a compound tag');
  reader.str(); // root name (always empty in vanilla files)
  const payload = reader.payload(type, 0);
  return { type: TAG.COMPOUND, value: payload };
}

function writeStringChunks(chunks, value) {
  const buf = Buffer.from(String(value), 'utf8');
  if (buf.length > 65535) throw new Error('NBT string is too long');
  const len = Buffer.alloc(2);
  len.writeUInt16BE(buf.length, 0);
  chunks.push(len, buf);
}

function writePayload(chunks, type, value) {
  switch (type) {
    case TAG.BYTE: {
      const b = Buffer.alloc(1);
      b.writeInt8(Number(value), 0);
      chunks.push(b);
      break;
    }
    case TAG.SHORT: {
      const b = Buffer.alloc(2);
      b.writeInt16BE(Number(value), 0);
      chunks.push(b);
      break;
    }
    case TAG.INT: {
      const b = Buffer.alloc(4);
      b.writeInt32BE(Number(value), 0);
      chunks.push(b);
      break;
    }
    case TAG.LONG: {
      const b = Buffer.alloc(8);
      b.writeBigInt64BE(typeof value === 'bigint' ? value : BigInt(Math.trunc(Number(value))), 0);
      chunks.push(b);
      break;
    }
    case TAG.FLOAT: {
      const b = Buffer.alloc(4);
      b.writeFloatBE(Number(value), 0);
      chunks.push(b);
      break;
    }
    case TAG.DOUBLE: {
      const b = Buffer.alloc(8);
      b.writeDoubleBE(Number(value), 0);
      chunks.push(b);
      break;
    }
    case TAG.BYTE_ARRAY: {
      const buf = Buffer.isBuffer(value) ? value : Buffer.from(value || []);
      const len = Buffer.alloc(4);
      len.writeInt32BE(buf.length, 0);
      chunks.push(len, buf);
      break;
    }
    case TAG.STRING:
      writeStringChunks(chunks, value);
      break;
    case TAG.LIST: {
      const elemType = value.elemType || TAG.END;
      const items = Array.isArray(value.items) ? value.items : Array.isArray(value.value) ? value.value : [];
      const head = Buffer.alloc(5);
      head.writeUInt8(elemType, 0);
      head.writeInt32BE(items.length, 1);
      chunks.push(head);
      for (const item of items) writePayload(chunks, elemType, item);
      break;
    }
    case TAG.COMPOUND: {
      const map = value instanceof Map ? value : new Map();
      for (const [name, child] of map) {
        if (!child || typeof child !== 'object' || !child.type) continue;
        if (child.type === TAG.END) continue;
        const typeBuf = Buffer.alloc(1);
        typeBuf.writeUInt8(child.type, 0);
        chunks.push(typeBuf);
        writeStringChunks(chunks, name);
        writePayload(chunks, child.type, child.value);
      }
      chunks.push(Buffer.from([TAG.END]));
      break;
    }
    case TAG.INT_ARRAY: {
      const arr = Array.from(value || []);
      const head = Buffer.alloc(4);
      head.writeInt32BE(arr.length, 0);
      const body = Buffer.alloc(arr.length * 4);
      for (let i = 0; i < arr.length; i++) body.writeInt32BE(Number(arr[i]), i * 4);
      chunks.push(head, body);
      break;
    }
    case TAG.LONG_ARRAY: {
      const arr = Array.from(value || []);
      const head = Buffer.alloc(4);
      head.writeInt32BE(arr.length, 0);
      const body = Buffer.alloc(arr.length * 8);
      for (let i = 0; i < arr.length; i++) {
        body.writeBigInt64BE(typeof arr[i] === 'bigint' ? arr[i] : BigInt(Math.trunc(Number(arr[i]))), i * 8);
      }
      chunks.push(head, body);
      break;
    }
    default:
      throw new Error(`Cannot write NBT tag type ${type}`);
  }
}

/** Serialize a root compound tag to a Buffer. */
function writeNbt(root) {
  if (!root || root.type !== TAG.COMPOUND) throw new Error('NBT root must be a compound tag');
  const chunks = [Buffer.from([TAG.COMPOUND, 0, 0])];
  writePayload(chunks, TAG.COMPOUND, root.value);
  return Buffer.concat(chunks);
}

function isGzip(buffer) {
  return buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
}

const MAX_NBT_UNZIP_BYTES = 32 * 1024 * 1024;

function readNbtBuffer(buffer, { gzip } = {}) {
  const raw = gzip === true || (gzip === undefined && isGzip(buffer))
    ? zlib.gunzipSync(buffer, { maxOutputLength: MAX_NBT_UNZIP_BYTES })
    : buffer;
  return parseNbt(raw);
}

async function readNbtFile(file) {
  let st;
  try {
    st = await fsp.stat(file);
  } catch (err) {
    throw httpError(422, `Could not read NBT file: ${err.message}`);
  }
  if (!st.isFile() || st.size > MAX_NBT_UNZIP_BYTES) {
    throw httpError(422, 'NBT file is missing or exceeds maximum allowed size');
  }
  const buffer = await fsp.readFile(file);
  try {
    const raw = isGzip(buffer)
      ? await new Promise((resolve, reject) => zlib.gunzip(buffer, { maxOutputLength: MAX_NBT_UNZIP_BYTES }, (e, b) => (e ? reject(e) : resolve(b))))
      : buffer;
    return parseNbt(raw);
  } catch (err) {
    throw httpError(422, `Could not read NBT file: ${err.message}`);
  }
}

async function writeNbtFile(file, root, { gzip = true, mode = 0o644 } = {}) {
  const raw = writeNbt(root);
  const data = gzip
    ? await new Promise((resolve, reject) => zlib.gzip(raw, { level: 6 }, (e, b) => (e ? reject(e) : resolve(b))))
    : raw;
  await atomicWrite(file, data, mode);
  return data.length;
}

// ------------------------------ helpers ---------------------------------

function getTag(compoundTag, name) {
  if (!compoundTag || compoundTag.type !== TAG.COMPOUND) return undefined;
  if (compoundTag.value.has(name)) return compoundTag.value.get(name);
  const lower = String(name).toLowerCase();
  for (const [key, tag] of compoundTag.value) {
    if (key.toLowerCase() === lower) return tag;
  }
  return undefined;
}

function setTag(compoundTag, name, type, value) {
  if (!compoundTag || compoundTag.type !== TAG.COMPOUND) throw new Error('Not a compound tag');
  const tag = { type, value };
  compoundTag.value.set(name, tag);
  return tag;
}

function deleteTag(compoundTag, name) {
  if (!compoundTag || compoundTag.type !== TAG.COMPOUND) return false;
  if (compoundTag.value.delete(name)) return true;
  const lower = String(name).toLowerCase();
  for (const key of [...compoundTag.value.keys()]) {
    if (key.toLowerCase() === lower) {
      compoundTag.value.delete(key);
      return true;
    }
  }
  return false;
}

function numericValue(tag, fallback = 0) {
  if (!tag) return fallback;
  if (typeof tag.value === 'bigint') return Number(tag.value);
  if (typeof tag.value === 'number') return tag.value;
  const n = Number(tag.value);
  return Number.isFinite(n) ? n : fallback;
}

function scalarValue(compoundTag, name, fallback = undefined) {
  const tag = getTag(compoundTag, name);
  if (!tag) return fallback;
  if (typeof tag.value === 'bigint') return Number(tag.value);
  return tag.value;
}

function stringValue(compoundTag, name, fallback = '') {
  const tag = getTag(compoundTag, name);
  if (!tag || tag.type !== TAG.STRING) return fallback;
  return tag.value;
}

function listItems(tag) {
  if (!tag || tag.type !== TAG.LIST) return [];
  return Array.isArray(tag.value.items) ? tag.value.items : [];
}

/** Convert a tag to plain JS values (for debugging and non-critical views). */
function toPlain(tag) {
  if (!tag || typeof tag !== 'object') return null;
  const { type, value } = tag;
  switch (type) {
    case TAG.BYTE:
    case TAG.SHORT:
    case TAG.INT:
    case TAG.FLOAT:
    case TAG.DOUBLE:
      return value;
    case TAG.LONG:
      return typeof value === 'bigint' && (value > 9007199254740991n || value < -9007199254740991n) ? value.toString() : Number(value);
    case TAG.BYTE_ARRAY:
      return Buffer.isBuffer(value) ? Array.from(value) : value;
    case TAG.STRING:
      return value;
    case TAG.LIST:
      return listItems(tag).map((item) => toPlain({ type: tag.value.elemType, value: item }));
    case TAG.COMPOUND: {
      const out = Object.create(null);
      for (const [key, child] of value) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        out[key] = toPlain(child);
      }
      return out;
    }
    case TAG.INT_ARRAY:
      return Array.from(value || []);
    case TAG.LONG_ARRAY:
      return Array.from(value || []).map((v) => (typeof v === 'bigint' ? v.toString() : String(v)));
    default:
      return null;
  }
}

module.exports = {
  TAG,
  parseNbt,
  writeNbt,
  readNbtBuffer,
  readNbtFile,
  writeNbtFile,
  isGzip,
  getTag,
  setTag,
  deleteTag,
  numericValue,
  scalarValue,
  stringValue,
  listItems,
  toPlain,
};
