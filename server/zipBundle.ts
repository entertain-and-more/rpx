import path from 'node:path';
import zlib from 'node:zlib';

export interface ZipEntryInput {
  name: string;
  data: Buffer;
}

const MAX_ZIP_BYTES = 64 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 128 * 1024 * 1024;
const MAX_ENTRIES = 500;

const RESERVED_WIN_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function isSafeZipEntryName(name: string): boolean {
  if (!name || typeof name !== 'string') return false;
  if (name.includes('\\') || name.includes(':') || name.includes('\0') || name.startsWith('/')) {
    return false;
  }
  const parts = name.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..') return false;
    if (part.endsWith('.') || part.endsWith(' ')) return false;
    for (let i = 0; i < part.length; i++) {
      if (part.charCodeAt(i) < 32) return false;
    }
    const base = part.split('.')[0].toUpperCase();
    if (RESERVED_WIN_NAMES.has(base)) return false;
  }
  return path.posix.normalize(name) === name;
}

export function createZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  // Deterministic DOS timestamp (2026-12-06 12:00:00)
  const dosTime = (12 << 11) | (0 << 5) | 0;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 6;

  const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of sorted) {
    if (!isSafeZipEntryName(entry.name)) {
      throw new Error(`Unsicherer ZIP-Eintragsname: ${entry.name}`);
    }
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const uncompressed = entry.data;
    const fileCrc = crc32(uncompressed);
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // Deflate
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(fileCrc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE((3 << 8) | 20, 4); // UNIX + spec 2.0
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(fileCrc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export function extractVerifiedZipBuffer(zipBuffer: Buffer): Map<string, Buffer> {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22 || zipBuffer.length > MAX_ZIP_BYTES) {
    throw new Error('ZIP-Archiv ist ungültig oder überschreitet die Maximalgröße (64 MB).');
  }

  // Locate End of Central Directory (last 64 KB comment window)
  const searchStart = Math.max(0, zipBuffer.length - (22 + 65535));
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= searchStart; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Ungültiges ZIP-Archiv (EOCD-Signatur fehlt).');
  }

  const entryCount = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const centralOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (entryCount === 0 || entryCount > MAX_ENTRIES) {
    throw new Error('ZIP-Eintragsanzahl ungültig.');
  }
  if (centralOffset + centralSize > eocdOffset) {
    throw new Error('ZIP-Verzeichnis außerhalb der Dateigrenzen.');
  }

  const files = new Map<string, Buffer>();
  const seenLower = new Set<string>();
  let totalUncompressed = 0;
  let pos = centralOffset;

  for (let idx = 0; idx < entryCount; idx++) {
    if (pos + 46 > eocdOffset || zipBuffer.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error('Beschädigter ZIP-Verzeichniseintrag.');
    }
    const flags = zipBuffer.readUInt16LE(pos + 8);
    const method = zipBuffer.readUInt16LE(pos + 10);
    const expectedCrc = zipBuffer.readUInt32LE(pos + 16);
    const compSize = zipBuffer.readUInt32LE(pos + 20);
    const uncompSize = zipBuffer.readUInt32LE(pos + 24);
    const nameLen = zipBuffer.readUInt16LE(pos + 28);
    const extraLen = zipBuffer.readUInt16LE(pos + 30);
    const commentLen = zipBuffer.readUInt16LE(pos + 32);
    const externalAttrs = zipBuffer.readUInt32LE(pos + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(pos + 42);

    const nameEnd = pos + 46 + nameLen;
    if (nameEnd + extraLen + commentLen > eocdOffset) {
      throw new Error('ZIP-Header überschreitet Grenzen.');
    }
    const name = zipBuffer.subarray(pos + 46, nameEnd).toString('utf-8');
    pos = nameEnd + extraLen + commentLen;

    if ((flags & 1) !== 0) {
      throw new Error(`Verschlüsselter ZIP-Eintrag nicht zulässig: ${name}`);
    }
    const unixMode = (externalAttrs >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error(`Symlink im ZIP nicht zulässig: ${name}`);
    }
    if (name.endsWith('/')) {
      continue;
    }
    if (!isSafeZipEntryName(name)) {
      throw new Error(`Unsicherer ZIP-Pfad abgelehnt: ${name}`);
    }
    const lower = name.toLowerCase();
    if (seenLower.has(lower)) {
      throw new Error(`Doppelter ZIP-Eintrag abgelehnt: ${name}`);
    }
    seenLower.add(lower);

    totalUncompressed += uncompSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Entpackte ZIP-Größe überschreitet das Limit von 128 MB.');
    }

    if (
      localHeaderOffset + 30 > centralOffset ||
      zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      throw new Error(`Ungültiger lokaler ZIP-Header für ${name}`);
    }
    const lNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > centralOffset) {
      throw new Error(`ZIP-Payload außerhalb der Grenzen für ${name}`);
    }

    const rawSlice = zipBuffer.subarray(dataStart, dataEnd);
    let output: Buffer;
    if (method === 0) {
      output = Buffer.from(rawSlice);
    } else if (method === 8) {
      output = zlib.inflateRawSync(rawSlice, { maxOutputLength: MAX_UNCOMPRESSED_BYTES });
    } else {
      throw new Error(`Nicht unterstützte ZIP-Kompression (${method}) für ${name}`);
    }

    if (output.length !== uncompSize) {
      throw new Error(`ZIP-Größenfehler für ${name}`);
    }
    if (crc32(output) !== expectedCrc) {
      throw new Error(`ZIP-Prüfsummenfehler (CRC32) für ${name}`);
    }
    files.set(name, output);
  }

  return files;
}
