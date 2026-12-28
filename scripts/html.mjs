import { createHash } from 'node:crypto';
import { htmlToHast } from 'satteri';
import { finalLf, requireThat, site } from './io.mjs';

const executable = new Set(['', 'module', 'application/javascript', 'text/javascript']);
const dataTypes = new Set(['application/json', 'application/ld+json']);

export function elementsIn(html) {
  const tree = htmlToHast(html);
  const elements = [];
  function walk(node, parent) {
    if (node.type === 'element') elements.push({ ...node, parent });
    for (const child of node.children ?? []) walk(child, node.type === 'element' ? node.tagName : parent);
  }
  walk(tree);
  return elements;
}

export function nodeText(element) {
  return element.value ?? (element.children ?? []).map(nodeText).join('');
}

export function assertHeaderBounds(headers) {
  for (const line of headers.split('\n')) {
    requireThat(line.length <= 2000, 'Pages header line exceeds 2,000 characters');
  }
}

export function headersFor(documents, files) {
  const hashes = new Set();
  for (const [file, elements] of documents) {
    const page = new URL('/' + file, site);
    for (const { tagName, properties: attrs, children } of elements) {
      for (const attr of Object.keys(attrs)) {
        requireThat(!/^on[a-z]/i.test(attr), 'Unexpected inline handler in ' + file);
      }
      if (tagName === 'script') {
        const type = (attrs.type ?? '').trim().toLowerCase();
        requireThat(executable.has(type) || dataTypes.has(type),
          'CSP contract correction required for script type: ' + type);
        if (attrs.src !== undefined) {
          assertLocalResource(attrs.src, page, 'script', files);
        } else if (executable.has(type)) {
          hashes.add("'sha256-" + createHash('sha256').update(children.map(nodeText).join('')).digest('base64') + "'");
        }
      }
      if (tagName === 'link') {
        const relations = attrs.rel ?? [];
        for (const relation of relations) {
          if (relation === 'preload' && attrs.as === 'font') {
            assertLocalResource(attrs.href, page, 'font', files);
          } else if (['stylesheet', 'icon', 'manifest', 'modulepreload'].includes(relation)) {
            assertLocalResource(attrs.href, page, relation, files);
          } else {
            requireThat(!['preload', 'prefetch', 'preconnect', 'dns-prefetch', 'prerender'].includes(relation),
              'CSP contract correction required for link resource: ' + relation);
          }
        }
      }
      if (tagName === 'img') {
        if (attrs.src !== undefined && !attrs.src.startsWith('data:')) {
          assertLocalResource(attrs.src, page, 'image', files);
        }
        requireThat(attrs.srcSet === undefined, 'CSP contract correction required for image srcset');
      }
      requireThat(tagName !== 'meta' || !['refresh', 'content-security-policy'].includes(attrs.httpEquiv?.toLowerCase()),
        'CSP contract correction required for meta http-equiv: ' + attrs.httpEquiv);
      requireThat(!['base', 'iframe', 'embed', 'object', 'audio', 'video', 'source', 'track'].includes(tagName),
        'CSP contract correction required for resource: ' + tagName);
    }
  }

  const scripts = ["'self'", "'wasm-unsafe-eval'", ...[...hashes].sort()].join(' ');
  const header = finalLf([
    '/*',
    "  Content-Security-Policy: default-src 'none'; script-src " + scripts +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
      "worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    '  X-Frame-Options: DENY',
    '  Strict-Transport-Security: max-age=31536000',
    '/_astro/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '/fonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '/*.md',
    '  Content-Type: text/markdown; charset=utf-8',
    '/llms.txt',
    '  Content-Type: text/plain; charset=utf-8',
  ].join('\n'));
  assertHeaderBounds(header);
  return header;
}

function assertLocalResource(value, page, kind, files) {
  requireThat(typeof value === 'string' && value && new URL(value, page).origin === site.origin,
    'Invalid or remote ' + kind + ' in ' + page.pathname);
  if (files) {
    const path = decodeURIComponent(new URL(value, page).pathname).slice(1);
    requireThat(files.has(path), 'Missing local ' + kind + ' in ' + page.pathname + ': ' + value);
  }
}
