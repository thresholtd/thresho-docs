import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import {
  boundedBytes, digestPattern, fetchBytes, githubAssetHost, json, packLimit, packName, readJson,
  releaseUrl, requireThat, sdkName, sha256, unpackLimit, utf8, validateLock, versionPattern,
} from './io.mjs';
import { readPin } from './sdk.mjs';
import { extractZip, verifyPack } from './zip.mjs';

const api = 'https://api.github.com/repos/thresholtd/site-sdk';
const registry = 'https://registry.npmjs.org';
const commitPattern = /^[a-f0-9]{40}$/;
const integrityPattern = /^sha512-[A-Za-z0-9+/]{86}==$/;
const npm = promisify(execFile);

function parseTar(bytes) {
  const files = new Map();
  let offset = 0;
  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) {
      requireThat(bytes.length - offset >= 1024 && bytes.subarray(offset).every(byte => byte === 0),
        'Invalid npm tarball terminator');
      return files;
    }
    const name = tarString(header.subarray(0, 100));
    const size = tarOctal(header.subarray(124, 136));
    const checksum = tarOctal(header.subarray(148, 156));
    const calculated = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
    const end = offset + 512 + size;
    requireThat(checksum === calculated && end <= bytes.length && [0, 48].includes(header[156]) && header[345] === 0 &&
      name.startsWith('package/') && !/[\\\0]/.test(name) &&
      name.split('/').every(part => part && part !== '.' && part !== '..') && !files.has(name) && files.size < 200,
    'Invalid or duplicated npm tarball entry');
    files.set(name, bytes.subarray(offset + 512, end));
    offset = Math.ceil(end / 512) * 512;
  }
  throw new Error('Missing npm tarball terminator');
}

const tarString = buffer => utf8(buffer.subarray(0, buffer.includes(0) ? buffer.indexOf(0) : buffer.length));

function tarOctal(buffer) {
  const value = tarString(buffer).trim();
  requireThat(/^[0-7]+$/.test(value), 'Invalid npm tarball length or checksum');
  return Number.parseInt(value, 8);
}

async function tarSdk(bytes, version) {
  const stream = Readable.from([bytes]).pipe(createGunzip());
  const files = parseTar(await boundedBytes(stream, unpackLimit));
  const pkg = json(files.get('package/package.json'));
  requireThat(pkg.name === sdkName && pkg.version === version, 'npm tarball package identity differs');
  return { version, diagnostics: files.get('package/diagnostics.json'), license: files.get('package/LICENSE') };
}

function notesIdentity(body, version) {
  const lines = body?.trimEnd().split('\n');
  requireThat(lines?.length === 5 && lines[0] === sdkName + ' ' + version && lines[1] === '' &&
    lines[2].startsWith('Source commit: ') && lines[3].startsWith('Tarball integrity: ') &&
    lines[4].startsWith('Authoring pack SHA-256: '), 'Malformed GitHub release notes identity');
  const source = lines[2].slice('Source commit: '.length);
  const integrity = lines[3].slice('Tarball integrity: '.length);
  const digest = lines[4].slice('Authoring pack SHA-256: '.length);
  requireThat(commitPattern.test(source) && integrityPattern.test(integrity) && digestPattern.test(digest),
    'Malformed GitHub release digest or source commit');
  return { source, integrity, digest };
}

export function releasePorts(request = fetch) {
  const fetchJson = async (url, hostname) => json(await fetchBytes(url, {
    max: 1024 * 1024, allowHost: host => host === hostname, request,
  }));
  const github = path => fetchJson(api + path, 'api.github.com');
  return {
    async latest() {
      const { stdout } = await npm('npm', ['view', sdkName, 'dist-tags.latest', '--json', '--registry=' + registry],
        { timeout: 30_000, maxBuffer: 1024 * 1024 });
      return JSON.parse(stdout);
    },
    npmVersion: version => fetchJson(registry + '/@thresho%2fsite-sdk/' + version, 'registry.npmjs.org'),
    async tagCommit(version) {
      const ref = 'refs/tags/v' + version;
      const tag = await github('/git/ref/tags/v' + version);
      requireThat(tag.ref === ref, 'GitHub tag reference does not match release');
      let object = tag.object;
      for (let depth = 0; depth < 5; depth++) {
        requireThat(commitPattern.test(object?.sha ?? ''), 'Malformed GitHub tag object');
        if (object.type === 'commit') return object.sha;
        requireThat(object.type === 'tag', 'GitHub tag does not target a commit');
        object = (await github('/git/tags/' + object.sha)).object;
      }
      throw new Error('GitHub annotated tag depth exceeds bound');
    },
    release: version => github('/releases/tags/v' + version),
    async taggedFile(name, commit) {
      const file = await github('/contents/release/' + name + '?ref=' + commit);
      requireThat(file.type === 'file' && file.path === 'release/' + name && file.encoding === 'base64' &&
        typeof file.content === 'string', 'Malformed tagged release file');
      const bytes = Buffer.from(file.content, 'base64');
      requireThat(bytes.length === file.size && bytes.length <= 4096, 'Tagged release file size mismatch');
      return bytes;
    },
    npmTarball: url => fetchBytes(url, { max: packLimit, allowHost: host => host === 'registry.npmjs.org', request }),
    asset: (url, expected) => fetchBytes(url, {
      max: packLimit, expected, allowHost: githubAssetHost, maxRedirects: 5, request,
    }),
  };
}

export async function verifyRelease(version, ports = releasePorts()) {
  requireThat(typeof version === 'string' && versionPattern.test(version), 'Invalid npm release version');
  const filename = packName(version);
  const release = await ports.release(version);
  requireThat(release?.tag_name === 'v' + version && release.draft === false && release.prerelease === false,
    'GitHub release tag or publication state differs');
  requireThat(Array.isArray(release.assets), 'Malformed GitHub release assets');
  const assets = new Map(release.assets.map(asset => [asset.name, asset]));
  const zip = assets.get(filename);
  const sums = assets.get('SHA256SUMS');
  requireThat(zip && sums, 'Incomplete release: required GitHub release asset missing');
  requireThat(assets.size === release.assets.length && assets.size === 2, 'GitHub release assets differ from release identity');
  const { source, integrity, digest } = notesIdentity(release.body, version);
  requireThat(release.target_commitish === source && await ports.tagCommit(version) === source,
    'GitHub tag, release target and release notes source commit differ');
  for (const asset of [zip, sums]) {
    requireThat(asset.state === 'uploaded' && asset.browser_download_url === releaseUrl(version, asset.name) &&
      Number.isSafeInteger(asset.size) && asset.size > 0 && asset.size <= packLimit,
    'GitHub asset URL, state or bounds differ: ' + asset.name);
  }
  requireThat(sums.size <= 4096, 'Release checksums exceed size bound');
  const lock = { version, url: zip.browser_download_url, sha256: digest, byteLength: zip.size };
  validateLock(lock, version);

  const [metadata, taggedSums, taggedManifest, checksums] = await Promise.all([
    ports.npmVersion(version), ports.taggedFile('SHA256SUMS', source), ports.taggedFile('manifest.json', source),
    ports.asset(sums.browser_download_url, sums.size),
  ]);
  const packageUrl = registry + '/@thresho/site-sdk/-/site-sdk-' + version + '.tgz';
  requireThat(metadata.name === sdkName && metadata.version === version && metadata.dist?.integrity === integrity &&
    metadata.dist?.tarball === packageUrl, 'npm metadata does not match release identity');
  const checksumLine = digest + '  ' + filename + '\n';
  requireThat(utf8(checksums) === checksumLine && checksums.equals(taggedSums) &&
    sums.digest === 'sha256:' + sha256(checksums), 'Release SHA256SUMS mismatch');
  const manifest = json(taggedManifest);
  requireThat(manifest.version === version && manifest.fileName === filename && manifest.sha256 === digest &&
    manifest.byteLength === zip.size && manifest.packId === 'thresho.presentation.authoring.format-2' &&
    manifest.formatVersion === 2, 'Tagged release manifest does not match ZIP identity');

  const [archive, tarball] = await Promise.all([ports.asset(lock.url, lock.byteLength), ports.npmTarball(packageUrl)]);
  requireThat('sha512-' + createHash('sha512').update(tarball).digest('base64') === integrity,
    'npm tarball integrity mismatch');
  requireThat(archive.length === lock.byteLength && sha256(archive) === digest && zip.digest === 'sha256:' + digest,
    'Release ZIP size or digest mismatch');
  verifyPack(extractZip(archive), await tarSdk(tarball, version));
  return { source, integrity, lock };
}

function compareVersion(left, right) {
  const l = left.split('.').map(BigInt);
  const r = right.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) {
    if (l[i] !== r[i]) return l[i] > r[i] ? 1 : -1;
  }
  return 0;
}

export async function sdkCurrent(pin, ports = releasePorts()) {
  const latest = await ports.latest();
  requireThat(typeof latest === 'string' && versionPattern.test(latest), 'Invalid npm latest dist-tag');
  const order = compareVersion(latest, pin);
  requireThat(order >= 0, 'npm latest ' + latest + ' is behind the docs pin ' + pin);
  if (order === 0) return latest;
  await verifyRelease(latest, ports);
  throw new Error('The docs pin is ' + pin + '. Verified npm and pack have ' + latest + '.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const pin = await readPin(process.cwd());
  const args = process.argv.slice(2);
  requireThat(args.length === 0 || args.length === 1 && args[0] === '--verify-pin',
    'Usage: node scripts/sdk-current.mjs [--verify-pin]');
  if (args.length) {
    const result = await verifyRelease(pin);
    const lock = await readJson('pack.lock.json');
    validateLock(lock, pin);
    requireThat(Object.keys(result.lock).every(key => result.lock[key] === lock[key]), 'Verified pack differs from local lock');
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log('Docs SDK pin matches npm latest: ' + await sdkCurrent(pin));
  }
}
