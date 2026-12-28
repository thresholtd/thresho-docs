import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { copyPath, contentPages, llmsIndex, loadSidebar, markdownCopy } from './finish.mjs';
import { assertHeaderBounds, elementsIn, headersFor, nodeText } from './html.mjs';
import { checkFileBounds, listFiles, readJson, readText, requireThat, sdkPath, site } from './io.mjs';
import { elementRoute, readSdk } from './sdk.mjs';

const docsFiles = ['index.md', 'guides/templates-and-overlays.md', 'guides/replicate-an-existing-site.md', '404.md',
  'guides/how-to/build-a-product-page.md', 'guides/how-to/build-a-shop-page.md',
  'guides/how-to/give-a-page-a-new-look.md', 'guides/how-to/change-words-and-photos.md', 'guides/how-to/fix-a-failed-check.md'];
const docsRoot = 'src/content/docs';
const diagnosticsPath = 'reference/diagnostics/index.html';

export function idsFor(path, elements) {
  const ids = new Map();
  for (const { tagName, properties, children } of elements) {
    const { id } = properties;
    if (id === undefined) continue;
    requireThat(!ids.has(id), 'Duplicate HTML id in ' + path + ': ' + id);
    ids.set(id, { tagName, properties, text: nodeText({ children }) });
  }
  return ids;
}

export function verifyReferences(documents, files, sdk) {
  const diagnostics = documents.get(diagnosticsPath)?.ids;
  for (const { docsAnchor, code } of sdk.records) {
    const target = diagnostics?.get(docsAnchor);
    requireThat(target?.tagName === 'h3' && target.text === code && target.properties.dataPagefindWeight === '10',
      'Missing diagnostic heading: ' + docsAnchor);
  }
  for (const [namespace, components] of sdk.namespaces) {
    const file = elementRoute(namespace).slice(1) + 'index.html';
    const page = documents.get(file);
    requireThat(page, 'Missing namespace page: ' + namespace);
    for (const { id, name } of components) {
      const heading = page.ids.get(id);
      requireThat(heading?.tagName === 'h2' && heading.text === name, 'Missing component section: ' + name);
    }
  }
  for (const [file, { elements }] of documents) {
    const basePath = '/' + file.replace(/(?:^|\/)index\.html$/, suffix => suffix.startsWith('/') ? '/' : '');
    for (const { tagName, properties: { href } } of elements) {
      if (tagName !== 'a' || href === undefined) continue;
      const target = new URL(href, new URL(basePath, site));
      if (target.origin !== site.origin) continue;
      const path = decodeURIComponent(target.pathname).slice(1);
      const resolved = files.has(path) ? path : path.replace(/\/?$/, '/') + 'index.html';
      const normalized = resolved === '/index.html' ? 'index.html' : resolved;
      requireThat(files.has(normalized), 'Broken internal link in ' + file + ': ' + href);
      if (target.hash && normalized.endsWith('.html')) {
        requireThat(documents.get(normalized)?.ids.has(decodeURIComponent(target.hash.slice(1))),
          'Broken internal fragment in ' + file + ': ' + href);
      }
    }
  }
}

export function verifyExtensionTable(markdown, schema) {
  const tables = marked.lexer(markdown).filter(token => token.type === 'table');
  const table = tables.find(token => token.header.map(cell => cell.text).join('|') === 'Member|What it opens');
  const keys = table?.rows.map(([cell]) => cell.tokens.length === 1 && cell.tokens[0].type === 'codespan' ?
    cell.tokens[0].text : cell.text).sort();
  const expected = Object.keys(schema.properties.extension.properties).sort();
  requireThat(JSON.stringify(keys) === JSON.stringify(expected), 'Extension table does not match manifest schema');
}

export function verifyCopy(content) {
  requireThat(!/[\u2014\u200d\u20e3\ufe0f]|\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}/u.test(content),
    'Committed copy contains emoji or an em dash');
}

function linksInHead(elements, rel) {
  return elements.filter(element => element.tagName === 'link' && element.parent === 'head' &&
    element.properties.rel?.includes(rel));
}

export async function verifyMirrors(dist, documents, files, pages, sections) {
  const expected = new Set(['404.html']);
  for (const [route, page] of pages) {
    const file = route.slice(1) + 'index.html';
    expected.add(file);
    const markdown = copyPath(route);
    requireThat(files.has(markdown), 'Missing Markdown copy: ' + markdown);
    requireThat(await readText(join(dist, markdown)) === markdownCopy(page, route), 'Markdown copy differs: ' + markdown);
    const elements = documents.get(file)?.elements;
    requireThat(elements, 'Missing HTML page: ' + route);
    const canonicals = linksInHead(elements, 'canonical');
    requireThat(canonicals.length === 1 && canonicals[0].properties.href === new URL(route, site).href,
      'Missing canonical HTML URL: ' + route);
    const alternates = linksInHead(elements, 'alternate').filter(link => link.properties.type === 'text/markdown');
    const described = linksInHead(elements, 'describedby');
    requireThat(alternates.length === 1 && alternates[0].properties.href === new URL(markdown, site).href &&
      described.length === 1 && described[0].properties.href === '/llms.txt',
    'Missing or incorrect Markdown discovery links: ' + route);
  }
  requireThat(documents.size === expected.size && [...expected].every(path => documents.has(path)),
    'HTML pages differ from the declared site map');
  const error = documents.get('404.html').elements;
  requireThat(!linksInHead(error, 'alternate').some(link => link.properties.type === 'text/markdown') &&
    !linksInHead(error, 'describedby').length && !files.has('404.md'), '404 has Markdown discovery');
  requireThat(await readText(join(dist, 'llms.txt')) === llmsIndex(pages, sections), 'llms.txt differs from the declared site map');
}

export async function check(root, sidebar) {
  const dist = join(root, 'dist');
  const files = new Set(await listFiles(dist));
  await checkFileBounds(dist, [...files]);
  requireThat(!files.has('_redirects'), 'Unexpected _redirects');
  const documents = new Map();
  for (const path of files) {
    if (!path.endsWith('.html')) continue;
    const elements = elementsIn(await readText(join(dist, path)));
    requireThat(elements.filter(node => node.tagName === 'h1').length === 1, 'Expected one H1 in ' + path);
    documents.set(path, { elements, ids: idsFor(path, elements) });
  }

  const sdk = await readSdk(root);
  verifyReferences(documents, files, sdk);
  const { pages, sections } = await contentPages(root, sidebar);
  await verifyMirrors(dist, documents, files, pages, sections);
  const headers = await readText(join(dist, '_headers'));
  assertHeaderBounds(headers);
  requireThat(headers === headersFor([...documents].map(([path, { elements }]) => [path, elements]), files),
    'Security headers do not match emitted HTML');
  for (const file of docsFiles) verifyCopy(await readText(join(root, docsRoot, file)));
  verifyCopy(JSON.stringify(await readJson(join(root, 'src/copy/quickstart.json'))));
  verifyCopy(JSON.stringify(await readJson(join(root, 'src/copy/elements.json'))));
  verifyCopy(await readText(join(root, 'astro.config.mjs')));
  verifyExtensionTable(await readText(join(root, docsRoot, 'guides/templates-and-overlays.md')),
    await readJson(join(root, sdkPath, 'schema/manifest.schema.json')));
  const index = await readJson(join(dist, 'pagefind/pagefind-entry.json'));
  const packageLock = await readJson(join(root, 'package-lock.json'));
  const starlight = packageLock.packages['node_modules/@astrojs/starlight'];
  const resolvedPagefind = packageLock.packages['node_modules/@astrojs/starlight/node_modules/pagefind'] ??
    packageLock.packages['node_modules/pagefind'];
  const pinnedPagefind = (await readJson(join(root, 'package.json'))).devDependencies.pagefind;
  requireThat(starlight.dependencies.pagefind && resolvedPagefind.version === pinnedPagefind &&
    index.version === pinnedPagefind && Object.values(index.languages).reduce((count, entry) => count + entry.page_count, 0) === pages.size,
  'Pagefind version or indexed page count differs');
  console.log('Verified ' + documents.size + ' HTML pages, ' + pages.size + ' Markdown copies, ' + files.size +
    ' output files and Pagefind ' + index.version + '. Longest _headers line: ' +
    Math.max(...headers.split('\n').map(line => line.length)) + ' characters.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = process.cwd();
  await check(root, await loadSidebar(root));
}
