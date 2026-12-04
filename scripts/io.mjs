import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

export const site = new URL('https://docs.thresho.com');
export const sdkName = '@thresho/site-sdk';
export const sdkPath = 'node_modules/@thresho/site-sdk';
export const packLimit = 8 * 1024 * 1024;
export const unpackLimit = 32 * 1024 * 1024;
export const versionPattern = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/;
export const digestPattern = /^[a-f0-9]{64}$/;
export const anchorPattern = /^[a-z0-9-]+$/;
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const utf8 = bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
export const json = bytes => JSON.parse(utf8(bytes));
export const readJson = async path => json(await readFile(path));
export const readText = async path => utf8(await readFile(path));
export const lf = text => text.replace(/\r\n?/g, '\n');
export const finalLf = text => lf(text).replace(/\n*$/, '\n');
export const closedKeys = (value, keys) =>
  value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

export function releaseUrl(version, file = packName(version)) {
  requireThat(versionPattern.test(version), 'Invalid SDK version');
  return 'https://github.com/thresholtd/site-sdk/releases/download/v' + version + '/' + file;
}

export const packName = version => 'thresho-authoring-pack-' + version + '.zip';

export function validateLock(lock, version) {
  requireThat(closedKeys(lock, ['version', 'url', 'sha256', 'byteLength']) &&
    lock.version === version && lock.url === releaseUrl(version) &&
    typeof lock.sha256 === 'string' && digestPattern.test(lock.sha256) &&
    Number.isSafeInteger(lock.byteLength) && lock.byteLength > 0 && lock.byteLength <= packLimit,
  'Invalid pack lock');
}

export async function boundedBytes(stream, max, expected) {
  requireThat(stream, 'Response is missing a body');
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    total += chunk.byteLength;
    requireThat(total <= max && (expected === undefined || total <= expected), 'Body exceeds byte bound');
    chunks.push(Buffer.from(chunk));
  }
  requireThat(expected === undefined || total === expected, 'Body byte length mismatch');
  return Buffer.concat(chunks, total);
}

export async function fetchBytes(rawUrl, {
  max, expected, allowHost, request = fetch, timeout = 30_000, maxRedirects = 0,
}) {
  let url = new URL(rawUrl);
  const signal = AbortSignal.timeout(timeout);
  for (let hop = 0; ; hop++) {
    requireThat(url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      allowHost(url.hostname), 'Disallowed download hostname or URL');
    const response = await request(url, { redirect: 'manual', signal });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      requireThat(hop < maxRedirects && location, 'Download redirect limit or missing Location');
      url = new URL(location, url);
      continue;
    }
    const length = response.headers.get('content-length');
    if (response.status !== 200 ||
        (length !== null && (!/^\d+$/.test(length) || Number(length) > max ||
        (expected !== undefined && Number(length) !== expected)))) {
      await response.body?.cancel();
      throw new Error(response.status === 200 ? 'Download Content-Length mismatch or bound exceeded' :
        'Download failed with HTTP ' + response.status);
    }
    return boundedBytes(response.body, max, expected);
  }
}

export const githubAssetHost = host => host === 'github.com' || host.endsWith('.githubusercontent.com');

export async function loadLockedPack(lock, version, options = {}) {
  validateLock(lock, version);
  const { packFile, request, timeout } = options;
  const bytes = packFile === undefined ? await fetchBytes(lock.url, {
    max: packLimit, expected: lock.byteLength, allowHost: githubAssetHost, maxRedirects: 5, request, timeout,
  }) : await boundedBytes(createReadStream(packFile), packLimit, lock.byteLength);
  requireThat(sha256(bytes) === lock.sha256, 'Pack SHA-256 mismatch');
  return bytes;
}

export async function listFiles(root) {
  const files = [];
  async function visit(relative) {
    const entries = await readdir(join(root, relative), { withFileTypes: true });
    for (const entry of entries) {
      const path = join(relative, entry.name);
      if (entry.isDirectory()) {
        await visit(path);
      } else {
        requireThat(entry.isFile(), 'Unexpected non-file: ' + path);
        files.push(path);
      }
    }
  }
  await visit('');
  return files.sort();
}

export async function checkFileBounds(root, files) {
  requireThat(files.length <= 20_000, 'Too many output files');
  for (const file of files) {
    requireThat((await stat(join(root, file))).size <= 25 * 1024 * 1024, 'Output file exceeds 25 MiB: ' + file);
  }
}
