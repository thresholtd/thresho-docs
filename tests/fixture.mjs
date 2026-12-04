import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { zipSync } from 'fflate';
import { releaseUrl, sha256 } from '../scripts/io.mjs';

export const version = '3.2.1';
export const license = Buffer.from('MIT License\n\nTest copyright\n');
export const record = {
  cause: 'Fixture cause', code: 'FIXTURE_DIAGNOSTIC', docsAnchor: 'fixture-diagnostic',
  docsUrl: 'https://docs.thresho.com/reference/diagnostics#fixture-diagnostic', family: 'source',
  fix: 'Fixture fix', message: 'Fixture message', severity: 'error',
};
export const diagnosticBytes = records => Buffer.from(JSON.stringify({ formatVersion: 2, diagnostics: records }));
export const packIdentity = version => ({ packId: 'thresho.presentation.authoring.format-2', formatVersion: 2, version });
export const archive = (entries, level = 0) =>
  Buffer.from(zipSync(Object.fromEntries(Object.entries(entries).map(([name, value]) => [name, Buffer.from(value)])), { level }));
export const lockFor = (pack, version) =>
  ({ version, url: releaseUrl(version), sha256: sha256(pack), byteLength: pack.length });

export async function workspace(t, authoring, records = [record]) {
  const root = await mkdtemp(join(tmpdir(), 'thresho-docs-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const sdk = 'node_modules/@thresho/site-sdk/';
  const diagnostics = diagnosticBytes(records);
  const pack = archive({
    'pack.json': JSON.stringify(packIdentity(version)),
    'diagnostics/diagnostics.json': diagnostics,
    'LICENSE': license,
    'AUTHORING.md': authoring ?? '# Authoring\n\nIntro **bold**.\n\n## 1. First\n\n[Next](#2-second)\n\n## 2. Second\n\nBody.\n',
    'examples/zeta/thresho.site.json': '{}',
    'examples/alpha/thresho.site.json': '{}',
  });
  const files = {
    'package.json': JSON.stringify({ dependencies: { '@thresho/site-sdk': version } }),
    'pack.lock.json': JSON.stringify(lockFor(pack, version)),
    'pack.zip': pack,
    [sdk + 'package.json']: JSON.stringify({ name: '@thresho/site-sdk', version }),
    [sdk + 'diagnostics.json']: diagnostics,
    [sdk + 'LICENSE']: license,
    [sdk + 'CHANGELOG.md']: '# History\n\n## 3.2.1\n\n**Bold** and <https://example.com> and \x60<div/>\x60.\n',
    [sdk + 'index.d.ts']: [
      'export declare const Catalog: {',
      '  readonly "Products": (props: {',
      '    foo: { nested: string; again: true | "true" };',
      '  } & { another: "a;b"; }) => JSX.Element;',
      '};',
      '',
    ].join('\n'),
    [sdk + 'vocabulary.json']: JSON.stringify({ components: { 'Catalog.Products': {
      namespace: 'Catalog', acceptsChildren: false,
      props: { foo: { kind: 'literal', required: true, values: [true, 'true', '| <script>'] } },
    } } }),
  };
  const copyFiles = ['src/copy/quickstart.json', 'src/content/docs/index.md',
    'src/content/docs/guides/templates-and-overlays.md', 'src/content/docs/404.md'];
  for (const file of copyFiles) files[file] = await readFile(file);
  for (const [file, content] of Object.entries(files)) {
    const path = join(root, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  return { root, pack, packFile: join(root, 'pack.zip') };
}
