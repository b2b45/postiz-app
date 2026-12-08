import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { DeskError } from './errors.ts';

export type ZipFile = { name: string; data: Buffer };

function crc32(buf: Buffer): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      const mask = -(c & 1);
      c = (c >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return ~c >>> 0;
}

function findEocd(buffer: Buffer): number {
  const start = Math.max(0, buffer.length - 22 - 65535);
  for (let i = buffer.length - 22; i >= start; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

/** Read a normal zip (stored or deflated). Refuses paths that climb out. */
export function unzip(buffer: Buffer): ZipFile[] {
  if (buffer.length < 22) {
    throw new DeskError('That zip file could not be read.');
  }
  const eocd = findEocd(buffer);
  if (eocd < 0) throw new DeskError('That zip file could not be read.');
  const count = buffer.readUInt16LE(eocd + 10);
  if (count === 0xffff) {
    throw new DeskError('That zip is too large for this desk. Unzip it and point at the folder.');
  }
  let offset = buffer.readUInt32LE(eocd + 16);
  const out: ZipFile[] = [];
  for (let i = 0; i < count; i++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new DeskError('That zip file could not be read.');
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOff = buffer.readUInt32LE(offset + 42);
    const nameRaw = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    const name = nameRaw.replace(/\\/g, '/');
    offset += 46 + nameLen + extraLen + commentLen;
    if (!name || name.endsWith('/')) continue;
    if (name.split('/').includes('..') || name.startsWith('/')) {
      throw new DeskError('That zip file has an unsafe path.');
    }
    if (localOff + 30 > buffer.length || buffer.readUInt32LE(localOff) !== 0x04034b50) {
      throw new DeskError('That zip file could not be read.');
    }
    const localNameLen = buffer.readUInt16LE(localOff + 26);
    const localExtraLen = buffer.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > buffer.length) {
      throw new DeskError('That zip file could not be read.');
    }
    const compressed = buffer.subarray(dataStart, dataStart + compSize);
    let data: Buffer;
    if (method === 0) data = Buffer.from(compressed);
    else if (method === 8) data = inflateRawSync(compressed);
    else {
      throw new DeskError(
        'That zip uses a compression this desk cannot read. Zip it again as a normal zip.'
      );
    }
    out.push({ name, data });
  }
  return out;
}

/** Build a zip. Tests use this; packs from other tools are read by `unzip`. */
export function zipFiles(
  files: ZipFile[],
  method: 'store' | 'deflate' = 'deflate'
): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let cursor = 0;
  for (const file of files) {
    const name = Buffer.from(file.name.replace(/\\/g, '/'), 'utf8');
    const stored = method === 'store' ? file.data : deflateRawSync(file.data);
    const flags = 0x800;
    const compression = method === 'store' ? 0 : 8;
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(compression, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(compression, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(stored.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(cursor, 42);
    locals.push(local, name, stored);
    centrals.push(central, name);
    cursor += local.length + name.length + stored.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(cursor, 16);
  return Buffer.concat([...locals, centralBuf, eocd]);
}
