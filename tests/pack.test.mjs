import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchBytes, githubAssetHost, loadLockedPack, packLimit, unpackLimit } from '../scripts/io.mjs';
import { extractZip, inspectZip, verifyPack } from '../scripts/zip.mjs';
import { archive, diagnosticBytes, license, lockFor, packIdentity, record, version, workspace } from './fixture.mjs';

test('fetch follows at most five manually inspected HTTPS GitHub hops', async () => {
  const body = archive({ 'README.md': 'hello' });
  const lock = lockFor(body, version);
  let hops = 0;
  const request = async (url, options) => {
    assert.equal(options.redirect, 'manual');
    assert.equal(url.protocol, 'https:');
    hops++;
    return hops <= 5 ? Response.redirect('https://release-assets.githubusercontent.com/hop-' + hops, 302) : new Response(body);
  };
  assert.deepEqual(await loadLockedPack(lock, version, { request }), body);
  assert.equal(hops, 6);
});

test('rejects unsafe redirect host, scheme, credentials and nonstandard port before fetching', async t => {
  for (const target of ['https://github.com.example.org/file', 'http://github.com/file',
    'https://githubusercontent.com/file', 'https://user@github.com/file', 'https://github.com:444/file']) {
    await t.test(target, async () => {
      const pack = archive({ LICENSE: license });
      const request = async url => {
        assert.equal(url.hostname, 'github.com');
        return Response.redirect(target, 302);
      };
      await assert.rejects(loadLockedPack(lockFor(pack, version), version, { request }), /Disallowed download/);
    });
  }
});

test('rejects a sixth redirect and works with a relative allowed redirect', async () => {
  const body = archive({ LICENSE: license });
  const lock = lockFor(body, version);
  const redirect = () => new Response(null, { status: 302, headers: { location: '/next' } });
  let calls = 0;
  await assert.rejects(loadLockedPack(lock, version, { request: async () => {
    calls++;
    return redirect();
  } }), /redirect limit/);
  assert.equal(calls, 6);
  const request = async url => url.pathname === '/next' ? new Response(body) : redirect();
  assert.deepEqual(await loadLockedPack(lock, version, { request }), body);
});

test('one timeout signal bounds redirect and response body together', async () => {
  const keeper = setTimeout(() => {}, 1000);
  try {
    let shared;
    const request = async (url, { signal }) => {
      if (url.pathname !== '/stalled') {
        shared = signal;
        return Response.redirect('https://github.com/stalled', 302);
      }
      assert.equal(shared, signal);
      return new Response(new ReadableStream({ start(controller) {
        signal.addEventListener('abort', () => controller.error(signal.reason));
      } }));
    };
    const lock = lockFor(Buffer.from('a'), version);
    await assert.rejects(loadLockedPack(lock, version, { request, timeout: 25 }), { name: 'TimeoutError' });
  } finally {
    clearTimeout(keeper);
  }
});

test('stream over bound is canceled without reading to EOF', async () => {
  const chunk = Buffer.alloc(1024 * 1024);
  let calls = 0;
  let canceled = false;
  const response = new Response(new ReadableStream({
    pull(controller) { calls++; controller.enqueue(chunk); },
    cancel() { canceled = true; },
  }));
  await assert.rejects(fetchBytes('https://github.com/file', {
    max: packLimit, allowHost: githubAssetHost, request: async () => response,
  }), /exceeds byte bound/);
  assert(canceled);
  assert(calls <= 10);
});

test('locked files and HTTP bodies require exact length and checksum', async t => {
  const { pack, packFile } = await workspace(t);
  const lock = lockFor(pack, version);
  assert.deepEqual(await loadLockedPack(lock, version, { packFile }), pack);
  await assert.rejects(loadLockedPack({ ...lock, sha256: 'a'.repeat(64) }, version, { packFile }), /SHA-256 mismatch/);
  await assert.rejects(loadLockedPack({ ...lock, byteLength: pack.length - 1 }, version, { packFile }), /exceeds byte bound/);
  await assert.rejects(loadLockedPack({ ...lock, byteLength: pack.length + 1 }, version, { packFile }), /byte length mismatch/);
  await assert.rejects(loadLockedPack(lock, version, {
    request: async () => new Response(pack, { headers: { 'content-length': String(pack.length + 1) } }),
  }), /Content-Length mismatch/);
  await assert.rejects(loadLockedPack({ ...lock, extra: true }, version, { packFile }), /Invalid pack lock/);
  await assert.rejects(loadLockedPack({ ...lock, byteLength: packLimit + 1 }, version, { packFile }), /Invalid pack lock/);
});

test('ZIP checks central entry and cumulative expansion bounds before inflation', () => {
  const names = n => Object.fromEntries(Array.from({ length: n }, (_, index) => [index + '.txt', 'a']));
  assert.equal(inspectZip(archive(names(200))).length, 200);
  assert.throws(() => inspectZip(archive(names(201))), /entry count/);
  const bytes = archive({ 'ok.txt': Buffer.alloc(1000) }, 6);
  const central = bytes.readUInt32LE(bytes.length - 6);
  bytes.writeUInt32LE(unpackLimit + 1, central + 24);
  assert.throws(() => inspectZip(bytes), /declared expansion/);
});

test('lying central and local sizes abort incremental ZIP inflation', () => {
  const bytes = archive({ 'ok.txt': Buffer.alloc(unpackLimit + 1024 * 1024, 0x61) }, 6);
  const central = bytes.readUInt32LE(bytes.length - 6);
  bytes.writeUInt32LE(unpackLimit, 22);
  bytes.writeUInt32LE(unpackLimit, central + 24);
  assert.equal(inspectZip(bytes)[0].size, unpackLimit);
  assert.throws(() => extractZip(bytes), /streamed expansion exceeds 32 MiB/);
});

test('ZIP refuses unsafe paths and duplicate names', () => {
  for (const name of ['/a.md', '../a.md', 'x/../a.md', 'a\\b.md', 'a\0b.md', 'C:/a.md', 'a//b.md']) {
    assert.throws(() => extractZip(archive({ [name]: 'a' })), /Unsafe ZIP path/);
  }
  const bytes = archive({ 'aa.md': 'one', 'bb.md': 'two' });
  const second = bytes.readUInt32LE(bytes.length - 6) + 46 + 'aa.md'.length;
  bytes.write('aa.md', second + 46);
  assert.throws(() => inspectZip(bytes), /Duplicate ZIP name/);
});

test('ZIP rejects invalid UTF-8 text and local directory discrepancies', () => {
  assert.throws(() => extractZip(archive({ 'bad.md': [0xc0, 0xab] })), /UTF-8/i);
  const bytes = archive({ 'name.txt': 'abc' });
  bytes.write('else.txt', 30);
  assert.throws(() => inspectZip(bytes), /local name/);
});

test('ZIP checks each uncompressed entry CRC', () => {
  const bytes = archive({ 'abc.txt': 'abc' });
  bytes[37] ^= 1;
  assert.throws(() => extractZip(bytes), /CRC mismatch/);
});

test('pack identity requires matching version, diagnostic bytes and MIT license', () => {
  const diagnostics = diagnosticBytes([record]);
  const files = {
    'pack.json': JSON.stringify(packIdentity(version)),
    'diagnostics/diagnostics.json': diagnostics,
    'LICENSE': license,
  };
  const sdk = { version, diagnostics, license };
  const validate = overrides => verifyPack(extractZip(archive({ ...files, ...overrides })), sdk);
  validate();
  assert.throws(() => validate({ 'pack.json': JSON.stringify(packIdentity('3.2.0')) }), /identity mismatch/);
  assert.throws(() => validate({ 'diagnostics/diagnostics.json': diagnosticBytes([]) }), /diagnostics differ/);
  assert.throws(() => validate({ 'LICENSE': 'MIT License\nChanged\n' }), /license differ/);
});
