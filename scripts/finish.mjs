import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { checkFileBounds, finalLf, listFiles, readText, requireThat, site } from './io.mjs';
import { elementsIn, headersFor } from './html.mjs';
import { escapeMarkdown, readableMarkdown, readPageMarkdown, rewriteLinks } from './markdown.mjs';

export const siteDescription = 'How to write a thresho site package: guides, elements, diagnostics and changes.';
const docs = 'src/content/docs/';
const slugPattern = /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/;

export function copyPath(route) {
  return route.slice(1) + 'index.md';
}

export async function contentPages(root, sidebar) {
  const [guides, reference] = sidebar;
  const authoring = guides.items.find(item => item.label === 'Authoring guide');
  const howTo = guides.items.find(item => item.label === 'How-to');
  const sections = [
    ['Guides', guides.items.filter(item => item.slug)],
    ...(howTo ? [['How-to', howTo.items]] : []),
    ['Authoring guide', authoring.items],
    ['Reference', [...reference.items[0].items, ...reference.items.slice(1)]],
  ];
  const pages = new Map();
  for (const entry of [{ slug: '' }, ...sections.flatMap(([, entries]) => entries)]) {
    const { slug } = entry;
    requireThat(slug === '' || slugPattern.test(slug), 'Invalid sidebar route');
    const route = slug ? '/' + slug + '/' : '/';
    requireThat(!pages.has(route), 'Duplicate sidebar route: ' + route);
    const sourcePath = slug === 'guides/authoring' ? slug + '/index.md' : (slug || 'index') + '.md';
    const source = await readText(join(root, docs + sourcePath));
    pages.set(route, readPageMarkdown(source));
  }
  return { pages, sections };
}

export function llmsIndex(pages, sections) {
  const sectionsText = sections.map(([label, entries]) => '## ' + label + '\n\n' +
    entries.map(({ slug }) => {
      const route = '/' + slug + '/';
      return '- [' + escapeMarkdown(pages.get(route).title) + '](' + new URL(copyPath(route), site) + ')';
    }).join('\n')).join('\n\n');
  return readableMarkdown(finalLf('# thresho docs\n\n> ' + siteDescription + '\n\n' + sectionsText));
}

export function markdownCopy({ title, body }, route) {
  const canonical = new URL(route, site);
  const content = rewriteLinks(body, marked.lexer(body), (_, href) =>
    /^[a-z][a-z0-9+.-]*:/i.test(href) ? undefined : new URL(href, canonical).href);
  return readableMarkdown(finalLf('# ' + escapeMarkdown(title) + '\n\n' + content));
}

export async function loadSidebar(root) {
  return (await import(pathToFileURL(join(root, 'src/generated/sidebar.mjs')).href)).default;
}

export async function finish(root, sidebar) {
  const dist = join(root, 'dist');
  const files = await listFiles(dist);
  await checkFileBounds(dist, files);
  const { pages, sections } = await contentPages(root, sidebar);
  const html = new Map();
  for (const path of files.filter(file => file.endsWith('.html'))) {
    const text = await readText(join(dist, path));
    html.set(path, { text, elements: elementsIn(text) });
  }
  const headers = headersFor([...html].map(([file, value]) => [file, value.elements]), new Set(files));
  for (const [route, page] of pages) {
    const path = route.slice(1) + 'index.html';
    const source = html.get(path)?.text;
    requireThat(source?.match(/<\/head>/g)?.length === 1, 'Missing HTML head at ' + route);
    const markdown = copyPath(route);
    const alternate = '<link rel="alternate" type="text/markdown" href="' + new URL(markdown, site) + '">';
    const describedBy = '<link rel="describedby" href="/llms.txt">';
    await writeFile(join(dist, path), source.replace('</head>', alternate + describedBy + '</head>'));
    await writeFile(join(dist, markdown), markdownCopy(page, route));
  }
  await writeFile(join(dist, 'llms.txt'), llmsIndex(pages, sections));
  await writeFile(join(dist, '_headers'), headers);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = process.cwd();
  await finish(root, await loadSidebar(root));
}
