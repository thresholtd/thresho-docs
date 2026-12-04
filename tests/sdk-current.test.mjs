import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import test from 'node:test';
import { packName, releaseUrl, sdkName, sha256 } from '../scripts/io.mjs';
import { sdkCurrent, verifyRelease } from '../scripts/sdk-current.mjs';
import { archive, diagnosticBytes, license, packIdentity, record, version } from './fixture.mjs';

function tarball(files) {
  const entries = Object.entries(files).flatMap(([name, body]) => {
    const bytes = Buffer.from(body);
    const header = Buffer.alloc(512);
    header.write('package/' + name);
    header.write(bytes.length.toString(8).padStart(11, '0'), 124);
    header.fill(32, 148, 156);
    header.write('0', 156);
    header.write('ustar', 257);
    const sum = header.reduce((total, byte) => total + byte, 0);
    header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    return [header, bytes, Buffer.alloc((512 - bytes.length % 512) % 512)];
  });
  return gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
}

function matchingRelease(packDiagnostics = diagnosticBytes([record])) {
  const source = 'c'.repeat(40);
  const filename = packName(version);
  const identity = packIdentity(version);
  const zip = archive({
    'pack.json': JSON.stringify(identity), LICENSE: license, 'diagnostics/diagnostics.json': packDiagnostics,
  });
  const npm = tarball({
    'package.json': JSON.stringify({ name: sdkName, version }),
    'diagnostics.json': diagnosticBytes([record]), LICENSE: license,
  });
  const integrity = 'sha512-' + createHash('sha512').update(npm).digest('base64');
  const digest = sha256(zip);
  const sums = Buffer.from(digest + '  ' + filename + '\n');
  const manifest = Buffer.from(JSON.stringify({ ...identity, fileName: filename, sha256: digest, byteLength: zip.length }));
  const asset = (name, bytes) => ({
    name, size: bytes.length, browser_download_url: releaseUrl(version, name), state: 'uploaded', digest: 'sha256:' + sha256(bytes),
  });
  const release = {
    tag_name: 'v' + version, target_commitish: source, draft: false, prerelease: false,
    body: sdkName + ' ' + version + '\n\nSource commit: ' + source + '\nTarball integrity: ' +
      integrity + '\nAuthoring pack SHA-256: ' + digest + '\n',
    assets: [asset(filename, zip), asset('SHA256SUMS', sums)],
  };
  const ports = {
    latest: async () => version,
    npmVersion: async () => ({
      name: sdkName, version,
      dist: { integrity, tarball: 'https://registry.npmjs.org/@thresho/site-sdk/-/site-sdk-' + version + '.tgz' },
    }),
    tagCommit: async () => source,
    release: async () => release,
    taggedFile: async name => name === 'SHA256SUMS' ? sums : manifest,
    npmTarball: async () => npm,
    asset: async url => url.endsWith('/SHA256SUMS') ? sums : zip,
  };
  return { ports, source, integrity, release, npm, zip };
}

test('current npm tag does not request a newer release', async () => {
  const latest = async () => version;
  const release = async () => { throw new Error('unexpected GitHub request'); };
  assert.equal(await sdkCurrent(version, { latest, release }), version);
});

test('verified newer npm and public pack release fails freshness with exact message', async () => {
  const { ports, source, integrity, zip } = matchingRelease();
  const verified = await verifyRelease(version, ports);
  assert.deepEqual(verified, { source, integrity, lock: {
    version, url: releaseUrl(version), sha256: sha256(zip), byteLength: zip.length,
  } });
  const pin = '3.2.0';
  await assert.rejects(sdkCurrent(pin, ports), { message: 'The docs pin is 3.2.0. Verified npm and pack have 3.2.1.' });
});

test('an incomplete newer release reports the missing asset', async () => {
  const { ports, release } = matchingRelease();
  release.assets.pop();
  await assert.rejects(sdkCurrent('3.2.0', ports), /Incomplete release/);
});

test('a mismatch fails verification without reporting a matched update', async t => {
  for (const [name, change, expected] of [
    ['tag', ports => { ports.tagCommit = async () => 'e'.repeat(40); }, /source commit differ/],
    ['tagged checksum', ports => {
      const real = ports.taggedFile;
      ports.taggedFile = async name => name === 'SHA256SUMS' ? Buffer.from('incorrect') : real(name);
    }, /SHA256SUMS mismatch/],
    ['npm tarball', ports => { ports.npmTarball = async () => Buffer.from('incorrect'); }, /tarball integrity mismatch/],
    ['ZIP bytes', (ports, zip) => {
      const real = ports.asset;
      ports.asset = async url => url.endsWith('.zip') ? Buffer.alloc(zip.length) : real(url);
    }, /ZIP size or digest mismatch/],
  ]) {
    await t.test(name, async () => {
      const { ports, zip } = matchingRelease();
      change(ports, zip);
      await assert.rejects(sdkCurrent('3.2.0', ports), expected);
    });
  }
  await assert.rejects(sdkCurrent('3.2.0', matchingRelease(diagnosticBytes([])).ports), /diagnostics differ/);
});
