import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { idsFor, verifyCopy, verifyExtensionTable, verifyMirrors, verifyReferences } from '../scripts/check.mjs';
import { llmsIndex, markdownCopy } from '../scripts/finish.mjs';
import { assertHeaderBounds, elementsIn, headersFor } from '../scripts/html.mjs';
import { checkFileBounds } from '../scripts/io.mjs';
import { record, workspace } from './fixture.mjs';

const diagnosticFile = 'reference/diagnostics/index.html';
const namespaceFile = 'reference/elements/catalog/index.html';
const diagnosticHeading = '<h3 id="fixture-diagnostic" data-pagefind-weight="10">FIXTURE_DIAGNOSTIC</h3>';
const componentHeading = '<h2 id="catalog-products">Catalog.Products</h2>';

function documents(html) {
  return new Map(Object.entries(html).map(([file, source]) => {
    const elements = elementsIn(source);
    return [file, { elements, ids: idsFor(file, elements) }];
  }));
}

const sdk = {
  records: [record],
  namespaces: new Map([['Catalog', [{ id: 'catalog-products', name: 'Catalog.Products' }]]]),
};

test('requires an exact diagnostic h3, namespace and component with distinct IDs', () => {
  const valid = { 'index.html': '<h1 id="home">Home</h1>', [diagnosticFile]: diagnosticHeading, [namespaceFile]: componentHeading };
  const verify = html => verifyReferences(documents(html), new Set(Object.keys(html)), sdk);
  verify(valid);
  assert.throws(() => verify({ ...valid, [diagnosticFile]: '<h3 id="other">FIXTURE_DIAGNOSTIC</h3>' }), /Missing diagnostic heading/);
  assert.throws(() => verify({ ...valid, [diagnosticFile]: diagnosticHeading.replaceAll('h3', 'h2') }), /Missing diagnostic heading/);
  assert.throws(() => verify({ ...valid, [diagnosticFile]: diagnosticHeading + diagnosticHeading }), /Duplicate HTML id/);
  assert.throws(() => verify({ [diagnosticFile]: diagnosticHeading }), /Missing namespace page/);
  assert.throws(() => verify({ ...valid, [namespaceFile]: '<h2 id="other">Other</h2>' }), /Missing component section/);
});

test('checks internal links and fragments across canonical paths and slash redirects', () => {
  const verify = html => verifyReferences(documents(html), new Set(Object.keys(html)), { records: [], namespaces: new Map() });
  const valid = {
    'index.html': '<h1 id="home">Home</h1><a href="/guides/help#example">Link</a><a href="#home">Top</a>',
    'guides/help/index.html': '<h2 id="example">Example</h2><a href="../../#home">Back</a>',
  };
  verify(valid);
  assert.throws(() => verify({ ...valid, 'index.html': '<a href="/gone/">Gone</a>' }), /Broken internal link/);
  assert.throws(() => verify({ ...valid, 'index.html': '<a href="/guides/help/#wrong">Gone</a>' }), /Broken internal fragment/);
});

test('mirrors and llms.txt enumerate only the declared canonical content pages', async t => {
  const { root } = await workspace(t);
  const dist = join(root, 'dist');
  await mkdir(dist);
  await mkdir(join(dist, 'guide'));
  const pages = new Map([
    ['/', { title: 'Home', body: 'Home.\n' }],
    ['/guide/', { title: 'Guide', body: '[Home](/)\n' }],
  ]);
  const sections = [['Guides', [{ slug: 'guide' }]], ['Authoring guide', []], ['Reference', []]];
  const htmlFor = route => '<head><link rel="canonical" href="https://docs.thresho.com' + route +
    '"><link rel="alternate" type="text/markdown" href="https://docs.thresho.com' + route +
    'index.md"><link rel="describedby" href="/llms.txt"></head><body><h1>Page</h1></body>';
  const source = { 'index.html': htmlFor('/'), 'guide/index.html': htmlFor('/guide/'), '404.html': '<h1>Page not found</h1>' };
  const files = new Set([...Object.keys(source), 'index.md', 'guide/index.md', 'llms.txt']);
  for (const [route, page] of pages) await writeFile(join(dist, route.slice(1) + 'index.md'), markdownCopy(page, route));
  await writeFile(join(dist, 'llms.txt'), llmsIndex(pages, sections));
  const verify = (html = source, names = files) => verifyMirrors(dist, documents(html), names, pages, sections);
  await verify();
  await assert.rejects(verify(source, new Set([...files].filter(file => file !== 'index.md'))), /Missing Markdown copy/);
  await assert.rejects(verify({ ...source, 'index.html': htmlFor('/').replace('text/markdown', 'text/plain') }), /Markdown discovery/);
  await assert.rejects(verify({ ...source, '404.html': htmlFor('/404') }), /404 has Markdown discovery/);
  await writeFile(join(dist, 'llms.txt'), llmsIndex(pages, sections) + '- [Extra](https://docs.thresho.com/extra/index.md)\n');
  await assert.rejects(verify(), /llms.txt differs/);
});

test('CSP hashes exact executable script text once and ignores JSON data scripts', () => {
  const inline = '\n  const text = "&amp;";\n';
  const hash = "'sha256-" + createHash('sha256').update(inline).digest('base64') + "'";
  const script = '<script>' + inline + '</script>';
  const payload = '<script type=application/json>{"x":"value"}</script>' +
    '<script type=application/ld+json>{"@context":"https://schema.org"}</script>';
  const modules = '<script src="/_astro/script.js" type="module"></script>';
  const header = headersFor([['index.html', elementsIn(script + modules + payload)], ['a/index.html', elementsIn(script)]]);
  assert.equal(header.match(/'sha256-[A-Za-z0-9+/=]+'/g)?.length, 1);
  assert(header.includes(hash));
  assert(header.includes("script-src 'self' 'wasm-unsafe-eval'"));
});

test('CSP explicitly rejects importmaps, remote script/style and unexpected active sources', () => {
  for (const [html, reason] of [
    ['<script type="importmap">{}</script>', /contract correction required for script type: importmap/],
    ['<script src="//example.com/script.js"></script>', /remote script/],
    ['<link rel="stylesheet" href="https://example.com/style.css">', /remote stylesheet/],
    ['<link rel="preload" as="font" href="https://example.com/font.woff2">', /remote font/],
    ['<link rel="preload" as="script" href="/script.js">', /contract correction required for link resource: preload/],
    ['<iframe src="/frame/"></iframe>', /contract correction required for resource/],
    ['<button onclick="alert(1)">Click</button>', /Unexpected inline handler/],
  ]) assert.throws(() => headersFor([['index.html', elementsIn(html)]]), reason);
  const missing = '<link rel="icon" href="/favicon.svg">';
  assert.throws(() => headersFor([['index.html', elementsIn(missing)]], new Set()), /Missing local icon/);
});

test('header length, file count and file size have explicit bounds', async t => {
  assert.doesNotThrow(() => assertHeaderBounds('x'.repeat(2000)));
  assert.throws(() => assertHeaderBounds('  Content-Security-Policy: ' + 'x'.repeat(1980)), /exceeds 2,000/);
  const inline = Array.from({ length: 40 }, (_, index) => '<script>let x=' + index + '</script>').join('');
  assert.throws(() => headersFor([['index.html', elementsIn(inline)]]), /exceeds 2,000/);
  const { root } = await workspace(t);
  const big = 'big.txt';
  await writeFile(join(root, big), Buffer.alloc(25 * 1024 * 1024 + 1));
  await assert.rejects(checkFileBounds(root, [big]), /exceeds 25 MiB/);
  await assert.rejects(checkFileBounds(root, Array(20_001).fill(big)), /Too many output files/);
});

test('committed copy rejects emoji and em dashes and requires exact extension schema members', () => {
  const schema = { properties: { extension: { properties: { contentKeys: {}, imageSlots: {} } } } };
  const table = '| Member | What it opens |\n| --- | --- |\n| \x60contentKeys\x60 | text |\n| \x60imageSlots\x60 | images |\n';
  verifyExtensionTable(table, schema);
  assert.throws(() => verifyExtensionTable(table.replace('imageSlots', 'contentKeys'), schema), /does not match manifest schema/);
  assert.throws(() => verifyExtensionTable(table.replace('imageSlots', 'other'), schema), /does not match manifest schema/);
  assert.throws(() => verifyCopy('a \u2014 long dash'), /emoji or an em dash/);
  assert.throws(() => verifyCopy('Happy \u{1f600} face'), /emoji or an em dash/);
});
