import { htmlToHast } from 'satteri';

function textOf(node) {
  return node.value ?? (node.children ?? []).map(textOf).join('');
}

export function extractRenderedHeadings(html, existingHeadings, minDepth, maxDepth) {
  if (!html) return existingHeadings;
  const known = new Set(existingHeadings.map(heading => heading.slug));
  const rawMaxDepth = Math.min(maxDepth, 2);
  const found = [];
  function walk(node) {
    if (node.type === 'element' && /^h[1-6]$/.test(node.tagName)) {
      const depth = Number(node.tagName[1]);
      const slug = node.properties?.id;
      if (depth >= minDepth && depth <= rawMaxDepth && typeof slug === 'string' && slug) {
        found.push({ depth, slug, text: textOf(node) });
      }
    }
    for (const child of node.children ?? []) walk(child);
  }
  walk(htmlToHast(html, { fragment: true }));
  if (!found.some(heading => !known.has(heading.slug))) return existingHeadings;
  return found;
}

export function buildTocItems(headings, overviewItem) {
  const items = [{ ...overviewItem, children: [] }];
  function inject(list, item) {
    const last = list.at(-1);
    if (!last || last.depth >= item.depth) list.push(item);
    else inject(last.children, item);
  }
  for (const heading of headings) inject(items, { ...heading, children: [] });
  return items;
}
