import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { marked } from 'marked';
import { generate } from '../scripts/gen.mjs';
import { listFiles, readText } from '../scripts/io.mjs';
import { markdownCopy } from '../scripts/finish.mjs';
import { changelog, escapeMarkdown, prepareAuthoring, readableMarkdown, splitAuthoring, validateMarkdown } from '../scripts/markdown.mjs';
import { readDiagnostics, readVocabulary } from '../scripts/sdk.mjs';
import { diagnosticBytes, record, workspace } from './fixture.mjs';

test('fixture generation is byte deterministic and uses lexical examples and exact declarations', async t => {
  const { root, packFile } = await workspace(t);
  const run = async () => {
    await generate(root, { packFile });
    const files = await listFiles(join(root, 'src'));
    return Promise.all(files.map(async file => [file, await readText(join(root, 'src', file))]));
  };
  const first = await run();
  assert.deepEqual(await run(), first);
  const files = new Map(first);
  const quickstart = files.get('content/docs/guides/quickstart.md');
  assert.match(quickstart, /site-sdk@3\.2\.1/);
  assert.match(quickstart, /\x60alpha\x60, \x60zeta\x60/);
  const catalog = files.get('content/docs/reference/elements/catalog.md');
  assert.match(catalog, /readonly "Products": \(props: \{\n    foo: \{ nested: string; again: true \| "true" \};\n  \} & \{ another: "a;b"; \}\) => JSX.Element;/);
  const table = marked.lexer(catalog).find(token => token.type === 'table');
  assert.match(table.rows[0][3].text, /^true&#44; &#34;true&#34;&#44; &#34;&#124; &#60;script&#62;&#34;$/);
  assert.match(catalog, /Accepts children: no/);
  for (const [file, text] of files) {
    assert(!text.includes('\r'), file);
    assert(text.endsWith('\n') && !text.endsWith('\n\n'), file);
  }
});

test('escapes hostile SDK content without disabling legitimate guide and changelog Markdown', async t => {
  const hostile = '</h3><script>alert(1)</script>\n\n![alt](https://example.com/track)';
  const { root, packFile } = await workspace(t, [
    '# Authoring', '', 'A **strong** introduction.', '', '## 1. Help', '',
    '- A [legitimate link](https://example.com) and \x60<Component />\x60.', '',
    '\x60\x60\x60tsx', '<Component />', '\x60\x60\x60', '',
  ].join('\n'), [{ ...record, family: hostile, message: hostile, fix: hostile }]);
  await generate(root, { packFile });
  const base = join(root, 'src/content/docs');
  const diagnostics = await readText(join(base, 'reference/diagnostics.md'));
  assert(!diagnostics.includes('<script>'));
  assert(!diagnostics.includes('![alt]'));
  assert.match(diagnostics, /&#60;&#47;h3&#62;&#60;script&#62;/);
  assert.match(await readText(join(base, 'guides/authoring/index.md')), /\*\*strong\*\*/);
  assert.match(await readText(join(base, 'guides/authoring/help.md')), /- A \[legitimate link\]\(https:\/\/example.com\) and \x60<Component \/>\x60/);
  assert.match(await readText(join(base, 'reference/changelog.md')), /\*\*Bold\*\* and <https:\/\/example.com> and \x60<div\/>\x60/);
});

test('generation fails if a vocabulary component has no declaration', async t => {
  const { root, packFile } = await workspace(t);
  const declaration = join(root, 'node_modules/@thresho/site-sdk/index.d.ts');
  await writeFile(declaration, (await readText(declaration)).replace('"Products"', '"Other"'));
  await assert.rejects(generate(root, { packFile }), /Missing index\.d\.ts declaration for Catalog\.Products/);
});

test('leading code indentation cannot become executable HTML during generation', async t => {
  const { root, packFile } = await workspace(t,
    '# Guide\n\n## 1. Example\n\n    <script>sample()</script>\n');
  await writeFile(join(root, 'node_modules/@thresho/site-sdk/CHANGELOG.md'),
    '# Changes\n\n    <script>sample()</script>\n');
  await generate(root, { packFile });
  for (const page of ['guides/authoring/example.md', 'reference/changelog.md']) {
    const contents = await readText(join(root, 'src/content/docs', page));
    assert.match(contents, /^ {4}<script>sample\(\)<\/script>$/m);
    const html = marked.parse(contents);
    assert(html.includes('&lt;script&gt;sample()&lt;/script&gt;'));
    assert(!html.includes('<script>'));
  }
});

test('bare and mismatched vocabulary keys are refused', () => {
  for (const name of ['Products', 'Catalog.Products']) {
    assert.throws(() => readVocabulary({ components: { [name]: { namespace: 'Cart' } } }), /Invalid or bare/);
  }
});

test('diagnostics refuse unexpected fields, duplicates and anchor or URL drift', () => {
  assert.throws(() => readDiagnostics(diagnosticBytes([{ ...record, unknown: 'field' }])), /Unknown, missing or invalid/);
  assert.throws(() => readDiagnostics(diagnosticBytes([record, record])), /Duplicate or invalid diagnostic code/);
  assert.throws(() => readDiagnostics(diagnosticBytes([{ ...record, docsAnchor: 'other' }])), /Invalid docsAnchor/);
  assert.throws(() => readDiagnostics(diagnosticBytes([{ ...record, docsUrl: 'https://example.com' }])), /Invalid docsUrl/);
  assert.throws(() => readDiagnostics(diagnosticBytes([{ ...record, code: '</h3><script>' }])), /Duplicate or invalid diagnostic code/);
});

test('lexer rejects raw HTML, protocol-relative links, obfuscated and other URL schemes', () => {
  for (const source of ['<img src="x">', 'text <video> text', '[x](//example.com)',
    '![x](//example.com/a.png)', '[x](mailto:x@example.com)', '[x](javascript:alert%281%29)',
    '[x](javascript&colon;alert%281%29)', '[x](&#47;&#47;example.com)',
    '[x](http://example.com)', '[x](https:example.com)', '[x][bad]\n\n[bad]: ftp://example.com']) {
    assert.throws(() => validateMarkdown(source), /Raw HTML|Disallowed Markdown URL/, source);
  }
  assert.doesNotThrow(() => validateMarkdown('\x60<img src="x">\x60\n\n\x60\x60\x60tsx\n<img/>\n\x60\x60\x60\n\n[x](https://example.com)'));
  assert.throws(() => changelog('# Changes\n\n<div>bad</div>'), /Raw HTML/);
});

test('split authoring rewrites original fragments to real page-local anchors', () => {
  const source = [
    '# The guide', '', '[Second](#2-second) and [Specific](#child-here-1).', '',
    '## 1. First', '', '### Child here', '', '[Back](#the-guide)', '',
    '## 2. Second', '', '### Child here', '', '[Previous](#child-here) and \x60[Previous](#child-here)\x60.',
  ].join('\n');
  const [overview, first, second] = splitAuthoring(source);
  assert.match(overview.body, /\/guides\/authoring\/second\/#second/);
  assert.match(overview.body, /\/guides\/authoring\/second\/#child-here/);
  assert.match(first.body, /\/guides\/authoring\/#authoring-guide/);
  assert.match(second.body, /\/guides\/authoring\/first\/#child-here/);
  assert.match(second.body, /\x60\[Previous\]\(#child-here\)\x60/);
  assert.match(second.body, /^<span id="second"><\/span>/);
  assert.throws(() => splitAuthoring('# Authoring\n\n## 1. Same\n\n## 2. Same'), /Duplicate or empty authoring slug/);
  assert.throws(() => splitAuthoring('# Authoring\n\nGo [missing](#missing)'), /Unresolved authoring fragment/);
});

test('Markdown mirrors resolve fragment, sibling, image and reference links on the canonical HTML URL', () => {
  const input = [
    '[Target](#anchor) and [Peer](../peer/#peer) and ![Photo](pic.png "Alt title").', '',
    '> - \x60[Target](#anchor)\x60 and [Target](#anchor), then [Reference][id].', '',
    '[id]: ../ref/', '', '\x60\x60\x60md', '[Target](#anchor)', '\x60\x60\x60', '',
  ].join('\n');
  const result = markdownCopy({ title: 'Demo', body: input }, '/guides/demo/');
  assert(result.startsWith('# Demo\n\n'));
  assert.match(result, /<https:\/\/docs.thresho.com\/guides\/demo\/#anchor>/);
  assert.match(result, /<https:\/\/docs.thresho.com\/guides\/peer\/#peer>/);
  assert.match(result, /!\[Photo\]\(<https:\/\/docs.thresho.com\/guides\/demo\/pic.png> "Alt title"\)/);
  assert.match(result, /<https:\/\/docs.thresho.com\/guides\/ref\/>/);
  assert.match(result, /- \x60\[Target\]\(#anchor\)\x60 and \[Target\]\(<https:\/\/docs.thresho.com\/guides\/demo\/#anchor>\)/);
  assert.match(result, /\x60\x60\x60md\n\[Target\]\(#anchor\)\n\x60\x60\x60\n$/);
});

test('the pinned unquoted route adjustment refuses altered archives, zero matches and duplicates', async () => {
  const text = 'one careers.job content route at /<segment>/:slug.';
  const digest = 'bfc7885041bee4755df7ddd977fee3d6e3e1ac238f0e5ea0839a8cc9d2173614';
  assert.throws(() => prepareAuthoring(Buffer.from(text), '2.13.0', 'a'.repeat(64)), /archive digest/);
  assert.throws(() => prepareAuthoring(Buffer.from('altered'), '2.13.0', digest), /Expected one/);
  assert.throws(() => prepareAuthoring(Buffer.from(text + '\n' + text), '2.13.0', digest), /Expected one/);
  assert.throws(() => prepareAuthoring(Buffer.from(text + ' <aside>'), '2.13.0', digest), /input differs/);
  assert.throws(() => splitAuthoring(prepareAuthoring(Buffer.from('# Guide\n\n<aside>'), '3.2.1', digest)), /Raw HTML/);
});

test('plain-text copies show ordinary punctuation and keep Markdown and HTML syntax escaped', () => {
  const plain = 'Use "full_time", then add /:slug; the ratio is 4.5:1.';
  assert.equal(readableMarkdown(escapeMarkdown(plain)), plain);
  const hostile = '<script>alert(1)</script> ![x](https://example.com) https://example.com www.example.com a@example.com _x_ *y* | \x60z\x60';
  const readable = readableMarkdown(escapeMarkdown(hostile));
  assert(!/<(?:script|img|a|em|strong|code)\b/.test(marked.parse(readable)));
  for (const start of ['1. item', '1) item', '- item', '+ item', '# title', '--- x']) {
    assert.match(marked.parse(readableMarkdown(escapeMarkdown(start))), /^<p>/, start);
  }
  const code = '\x60&#44;\x60\n\n\x60\x60\x60ts\n&#44;\n\x60\x60\x60\n';
  assert.equal(readableMarkdown(code), code);
});

test('hand-written examples return markup without brackets, as the compiler requires', async () => {
  const guides = (await listFiles('src/content/docs')).filter(file => file === 'index.md' ||
    file.startsWith('guides/how-to/') || file === 'guides/replicate-an-existing-site.md');
  assert(guides.length >= 6);
  for (const file of guides) {
    const source = await readText(join('src/content/docs', file));
    for (const [, code] of source.matchAll(/^\x60{3}tsx[^\n]*\n([^]*?)^\x60{3}/gm)) assert.doesNotMatch(code, /return \(/, file);
  }
});
