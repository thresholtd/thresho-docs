import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closedKeys, finalLf, loadLockedPack, readJson, requireThat, sdkPath, sha256, utf8 } from './io.mjs';
import { changelog, escapeHtml, escapeMarkdown, pageMarkdown, prepareAuthoring, splitAuthoring, validateMarkdown } from './markdown.mjs';
import { elementRoute, readPin, readSdk } from './sdk.mjs';
import { extractZip, verifyPack } from './zip.mjs';

const docs = 'src/content/docs/';
const generatedPaths = ['guides/quickstart.md', 'guides/authoring', 'reference'];
const sidebarPath = 'src/generated/sidebar.mjs';

const sidebarEntry = (label, route) => ({ label, slug: route.replace(/^\/|\/$/g, '') });
const fence = declaration => {
  const size = Math.max(3, ...[...declaration.matchAll(/\x60+/g)].map(match => match[0].length + 1));
  const delimiter = '\x60'.repeat(size);
  return delimiter + 'ts\n' + declaration + '\n' + delimiter;
};

function elements(components) {
  return components.map(({ name, id, props, acceptsChildren, declaration }) => {
    const table = props.length ? [
      '| Name | Kind | Required | Values |',
      '| --- | --- | --- | --- |',
      ...props.map(([prop, spec]) => '| ' + escapeMarkdown(prop) + ' | ' + escapeMarkdown(spec.kind) + ' | ' +
        (spec.required ? 'yes' : 'no') + ' | ' + escapeMarkdown(spec.values?.map(value => JSON.stringify(value)).join(', ') ?? '') + ' |'),
    ].join('\n') : 'No props.';
    return '<h2 id="' + id + '">' + escapeHtml(name) + '</h2>\n\n' + table + '\n\nAccepts children: ' +
      (acceptsChildren ? 'yes' : 'no') + '\n\n' + fence(declaration);
  }).join('\n\n');
}

export function elementIntro(copy) {
  if (!copy) return '';
  requireThat(Object.keys(copy).every(key => ['intro', 'image', 'alt', 'guide'].includes(key)) &&
    typeof copy.intro === 'string' && copy.intro && Boolean(copy.image) === Boolean(copy.alt), 'Invalid element introduction');
  const parts = [copy.intro];
  if (copy.image) parts.push('![' + copy.alt + '](' + copy.image + ')');
  if (copy.guide) parts.push('How-to: [' + copy.guide[0] + '](' + copy.guide[1] + ')');
  const body = parts.join('\n\n');
  validateMarkdown(body);
  return body + '\n\n';
}

function diagnostics(records) {
  const families = new Map();
  for (const record of records) {
    if (!families.has(record.family)) families.set(record.family, []);
    families.get(record.family).push(record);
  }
  return [...families].map(([family, group]) => '## ' + escapeMarkdown(family) + '\n\n' +
    group.map(record => '<h3 id="' + record.docsAnchor + '" data-pagefind-weight="10">' +
      escapeHtml(record.code) + '</h3>\n\n' + ['severity', 'message', 'cause', 'fix'].map(field =>
      '**' + field[0].toUpperCase() + field.slice(1) + '**: ' + escapeMarkdown(record[field])).join('\n\n')).join('\n\n')).join('\n\n');
}

function quickstart(copy, lock, files) {
  requireThat(closedKeys(copy, ['title', 'steps']) && typeof copy.title === 'string' && copy.title &&
    Array.isArray(copy.steps) && copy.steps.length === 6 &&
    copy.steps.every(step => typeof step === 'string' && step && !/[\r\n]/.test(step)), 'Invalid Quickstart copy');
  const examples = [...files.keys()].flatMap(path => /^examples\/([^/]+)\/thresho\.site\.json$/.exec(path)?.slice(1) ?? []).sort();
  requireThat(examples.length && examples.every(name => /^[a-z0-9-]+$/.test(name)), 'Invalid or empty pack example inventory');
  const values = { packUrl: lock.url, version: lock.version, list: examples.map(name => '\x60' + name + '\x60').join(', ') };
  const body = copy.steps.map((step, index) => (index + 1) + '. ' +
    step.replace(/<(packUrl|version|list)>/g, (_, key) => values[key])).join('\n');
  validateMarkdown(body);
  return body;
}

export async function generate(root, options = {}) {
  const version = await readPin(root);
  const lock = await readJson(join(root, 'pack.lock.json'));
  const sdk = await readSdk(root);
  requireThat(sdk.version === version, 'Installed SDK does not match the package pin');
  const archive = await loadLockedPack(lock, version, options);
  const files = extractZip(archive);
  verifyPack(files, sdk);
  requireThat(files.has('AUTHORING.md'), 'Missing AUTHORING.md in pack');
  const authoring = splitAuthoring(prepareAuthoring(files.get('AUTHORING.md'), version, sha256(archive)));
  const copy = await readJson(join(root, 'src/copy/quickstart.json'));
  const introductions = options.introductions ?? {};
  requireThat(Object.keys(introductions).every(name => sdk.namespaces.has(name)), 'Element introduction for an unknown namespace');
  const changelogSource = utf8(await readFile(join(root, sdkPath, 'CHANGELOG.md')));
  const output = new Map();
  const add = (path, title, body) => output.set(docs + path, pageMarkdown(title, body, version));

  add('guides/quickstart.md', copy.title, quickstart(copy, lock, files));
  for (const { title, slug, body } of authoring) add('guides/authoring/' + (slug || 'index') + '.md', title, body);
  for (const [namespace, components] of sdk.namespaces) {
    add(elementRoute(namespace).slice(1, -1) + '.md', namespace, elementIntro(introductions[namespace]) + elements(components));
  }
  add('reference/diagnostics.md', 'Diagnostics', diagnostics(sdk.records));
  add('reference/changelog.md', 'Changelog', changelog(changelogSource));

  const sidebar = [
    { label: 'Guides', items: [
      sidebarEntry(copy.title, '/guides/quickstart/'),
      { label: 'How-to', items: [
        sidebarEntry('Build a product page', '/guides/how-to/build-a-product-page/'),
        sidebarEntry('Build a shop page', '/guides/how-to/build-a-shop-page/'),
        sidebarEntry('Give a page a new look', '/guides/how-to/give-a-page-a-new-look/'),
        sidebarEntry('Change words and photos', '/guides/how-to/change-words-and-photos/'),
        sidebarEntry('Fix a failed check', '/guides/how-to/fix-a-failed-check/'),
      ] },
      sidebarEntry('Templates and overlays', '/guides/templates-and-overlays/'),
      sidebarEntry('Replicate an existing site with the Site SDK', '/guides/replicate-an-existing-site/'),
      { label: 'Authoring guide', collapsed: true, items: authoring.map(({ title, slug }) =>
        sidebarEntry(slug ? title : 'Overview', '/guides/authoring/' + (slug ? slug + '/' : ''))) },
    ] },
    { label: 'Reference', items: [
      { label: 'Elements', collapsed: true, items: [...sdk.namespaces.keys()].map(namespace => sidebarEntry(namespace, elementRoute(namespace))) },
      sidebarEntry('Diagnostics', '/reference/diagnostics/'),
      sidebarEntry('Changelog', '/reference/changelog/'),
    ] },
  ];
  output.set(sidebarPath, finalLf('export default ' + JSON.stringify(sidebar, null, 2) + ';'));
  for (const path of generatedPaths) await rm(join(root, docs + path), { recursive: true, force: true });
  for (const [path, content] of output) {
    await mkdir(join(root, dirname(path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return { pages: output.size - 1, diagnostics: sdk.records.length,
    components: [...sdk.namespaces.values()].reduce((total, group) => total + group.length, 0),
    namespaces: sdk.namespaces.size, entries: files.size };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  requireThat(args.length === 0 || args.length === 2 && args[0] === '--pack-file' && args[1],
    'Usage: node scripts/gen.mjs [--pack-file <path>]');
  const introductions = await readJson(join(process.cwd(), 'src/copy/elements.json'));
  const counts = await generate(process.cwd(), { packFile: args[1], introductions });
  console.log('Generated ' + counts.pages + ' pages from ' + counts.entries + ' pack files, ' +
    counts.diagnostics + ' diagnostics and ' + counts.components + ' components in ' + counts.namespaces + ' namespaces.');
}
