import { Inflate } from 'fflate';
import { crc32 } from 'node:zlib';
import { json, packLimit, requireThat, unpackLimit, utf8 } from './io.mjs';

const endSignature = 0x06054b50;
const directorySignature = 0x02014b50;
const localSignature = 0x04034b50;
const descriptorSignature = 0x08074b50;

function endRecord(zip) {
  for (let offset = zip.length - 22; offset >= Math.max(0, zip.length - 22 - 65535); offset--) {
    if (zip.readUInt32LE(offset) === endSignature &&
        offset + 22 + zip.readUInt16LE(offset + 20) === zip.length) return offset;
  }
  throw new Error('Missing ZIP end record');
}

function localData(zip, entry, directoryOffset) {
  const { flags, method, crc, compressed, size, rawName, offset } = entry;
  requireThat(offset + 30 <= directoryOffset && zip.readUInt32LE(offset) === localSignature &&
    zip.readUInt16LE(offset + 6) === flags && zip.readUInt16LE(offset + 8) === method, 'Invalid ZIP local header');
  const nameLength = zip.readUInt16LE(offset + 26);
  const start = offset + 30 + nameLength + zip.readUInt16LE(offset + 28);
  const end = start + compressed;
  requireThat(end <= directoryOffset && rawName.equals(zip.subarray(offset + 30, offset + 30 + nameLength)),
    'Invalid ZIP local name or data bounds');
  let next = end;
  if (flags & 8) {
    if (next + 4 <= directoryOffset && zip.readUInt32LE(next) === descriptorSignature) next += 4;
    requireThat(next + 12 <= directoryOffset && zip.readUInt32LE(next) === crc &&
      zip.readUInt32LE(next + 4) === compressed && zip.readUInt32LE(next + 8) === size,
    'Invalid ZIP data descriptor');
    next += 12;
  } else {
    requireThat(zip.readUInt32LE(offset + 14) === crc && zip.readUInt32LE(offset + 18) === compressed &&
      zip.readUInt32LE(offset + 22) === size, 'ZIP local and central sizes or CRC disagree');
  }
  return { bytes: zip.subarray(start, end), next };
}

export function inspectZip(zip) {
  requireThat(Buffer.isBuffer(zip) && zip.length <= packLimit, 'ZIP compressed bound exceeded');
  const end = endRecord(zip);
  const count = zip.readUInt16LE(end + 10);
  const directorySize = zip.readUInt32LE(end + 12);
  const directoryOffset = zip.readUInt32LE(end + 16);
  requireThat(count <= 200, 'ZIP entry count exceeds 200');
  requireThat(zip.readUInt32LE(end + 4) === 0 && zip.readUInt16LE(end + 8) === count &&
    directoryOffset + directorySize === end, 'Invalid ZIP central directory');
  let cursor = directoryOffset;
  let declared = 0;
  const names = new Set();
  const entries = [];
  for (let index = 0; index < count; index++) {
    requireThat(cursor + 46 <= end && zip.readUInt32LE(cursor) === directorySignature, 'Invalid ZIP central entry');
    const flags = zip.readUInt16LE(cursor + 8);
    const method = zip.readUInt16LE(cursor + 10);
    const crc = zip.readUInt32LE(cursor + 16);
    const compressed = zip.readUInt32LE(cursor + 20);
    const size = zip.readUInt32LE(cursor + 24);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const nameEnd = cursor + 46 + nameLength;
    const next = nameEnd + zip.readUInt16LE(cursor + 30) + zip.readUInt16LE(cursor + 32);
    const mode = zip.readUInt32LE(cursor + 38) >>> 16 & 0xf000;
    requireThat(next <= end && zip.readUInt16LE(cursor + 34) === 0 &&
      [0, 0x4000, 0x8000].includes(mode) &&
      (flags & ~(0x800 | 8 | 6)) === 0 && [0, 8].includes(method) &&
      (method === 0 ? compressed === size : compressed > 0), 'Unsupported ZIP entry');
    const rawName = zip.subarray(cursor + 46, nameEnd);
    const name = utf8(rawName);
    const path = name.endsWith('/') ? name.slice(0, -1) : name;
    requireThat(!/[\\:\0]/.test(path) && path.split('/').every(part => part && part !== '.' && part !== '..'),
      'Unsafe ZIP path');
    requireThat(!names.has(path), 'Duplicate ZIP name: ' + path);
    names.add(path);
    declared += size;
    requireThat(declared <= unpackLimit, 'ZIP declared expansion exceeds 32 MiB');
    entries.push({ name, flags, method, crc, compressed, size, rawName, offset: zip.readUInt32LE(cursor + 42) });
    cursor = next;
  }
  requireThat(cursor === end, 'ZIP central directory length mismatch');
  const sorted = [...entries].sort((a, b) => a.offset - b.offset);
  let next = 0;
  for (const entry of sorted) {
    requireThat(entry.offset === next, 'ZIP local entries overlap or are not contiguous');
    const data = localData(zip, entry, directoryOffset);
    entry.bytes = data.bytes;
    next = data.next;
  }
  requireThat(next === directoryOffset, 'ZIP local directory length mismatch');
  return entries;
}

export function extractZip(zip) {
  const entries = inspectZip(zip);
  const files = new Map();
  let total = 0;
  for (const entry of entries) {
    const chunks = [];
    let size = 0;
    let crc = 0;
    const append = chunk => {
      size += chunk.byteLength;
      total += chunk.byteLength;
      requireThat(total <= unpackLimit, 'ZIP streamed expansion exceeds 32 MiB');
      requireThat(size <= entry.size, 'ZIP streamed expansion exceeds declared size');
      crc = crc32(chunk, crc);
      chunks.push(chunk);
    };
    if (entry.method === 0) {
      append(entry.bytes);
    } else {
      const inflater = new Inflate(append);
      for (let offset = 0; offset < entry.bytes.length; offset += 1024) {
        inflater.push(entry.bytes.subarray(offset, offset + 1024), offset + 1024 >= entry.bytes.length);
      }
    }
    requireThat(size === entry.size && crc === entry.crc, 'ZIP uncompressed size or CRC mismatch');
    const bytes = Buffer.concat(chunks, size);
    if (/(?:^|\/)(?:LICENSE|README|NOTICE)$|\.(?:md|json|jsonc|txt|[cm]?[jt]sx?|css|html|svg|xml|ya?ml|toml|csv|tsv)$/i.test(entry.name)) {
      utf8(bytes);
    }
    if (!entry.name.endsWith('/')) files.set(entry.name, bytes);
    else requireThat(size === 0, 'ZIP directory contains file data');
  }
  return files;
}

export function verifyPack(files, sdk) {
  requireThat(files.has('pack.json'), 'Missing pack SDK identity');
  const identity = json(files.get('pack.json'));
  requireThat(identity.packId === 'thresho.presentation.authoring.format-2' &&
    identity.formatVersion === 2 && identity.version === sdk.version, 'Pack SDK identity mismatch');
  requireThat(Buffer.isBuffer(sdk.diagnostics) && files.get('diagnostics/diagnostics.json')?.equals(sdk.diagnostics),
    'Pack and SDK diagnostics differ');
  requireThat(Buffer.isBuffer(sdk.license) && files.get('LICENSE')?.equals(sdk.license) &&
    sdk.license.subarray(0, 12).toString() === 'MIT License\n',
    'Pack and SDK MIT license differ');
}
