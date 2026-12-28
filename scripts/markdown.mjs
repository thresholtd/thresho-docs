import { marked } from 'marked';
import Slugger from 'github-slugger';
import { htmlToHast } from 'satteri';
import { anchorPattern, finalLf, lf, requireThat, sha256, utf8 } from './io.mjs';

const patchVersion = '2.13.0';
const patchArchive = 'bfc7885041bee4755df7ddd977fee3d6e3e1ac238f0e5ea0839a8cc9d2173614';
const patchSource = '22d20bd1af9ec282974a5c157e2bcb9e3f9b1be3df747cacca4b50085422ab26';
const patchMatch = 'one careers.job content route at /<segment>/:slug.';
const authoringRoute = '/guides/authoring/';
const stripBlankEdges = text => text.replace(/^\n+|\n+$/g, '');
const safeCharacters = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_{|}~\x60]/g;
export const escapeMarkdown = text => text.replace(safeCharacters, char => '&#' + char.charCodeAt(0) + ';')
  .replace(/\r\n?|\n/g, ' ');
export const escapeHtml = text => text.replace(/[&<>"']/g, char => '&#' + char.charCodeAt(0) + ';');

const literal = new Set([',', ';', '"', "'", '%', '?', '(', ')', '$', '.', ':', '/', '-', '_', '+']);
const decodeCode = text => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
const canonicalHtml = source => marked.parse(source).replaceAll('&quot;', '&#34;')
  .replace(/&#(\d+);/g, (entity, code) => {
    const char = String.fromCharCode(Number(code));
    return literal.has(char) ? char : entity;
  }).replaceAll('&#34;', '"');

function readsAsText(char, before, after) {
  if (!literal.has(char)) return false;
  if (char === '_') return /[A-Za-z0-9]$/.test(before) && /^[A-Za-z0-9]/.test(after);
  if (char === '.') return !/^\s*\d+$/.test(before) && !/www$/i.test(before);
  if (char === ')') return !/^\s*\d+$/.test(before);
  if (char === ':') return !after.startsWith('//');
  if (char === '-' || char === '+') return /[^\s\-+]/.test(before);
  return true;
}

export function readableMarkdown(source) {
  const code = /^(\x60{3,}|~{3,})[^]*?^\1|(\x60+)(?!\x60)[^]*?[^\x60]\2(?!\x60)|&#(\d+);/gm;
  const result = source.replace(code, (match, fence, span, number, offset) => {
    if (!number) return match;
    const char = String.fromCharCode(Number(number));
    const before = decodeCode(source.slice(source.lastIndexOf('\n', offset) + 1, offset));
    const end = source.indexOf('\n', offset);
    const after = decodeCode(source.slice(offset + match.length, end < 0 ? undefined : end));
    return readsAsText(char, before, after) ? char : match;
  });
  requireThat(canonicalHtml(result) === canonicalHtml(source), 'Readable Markdown changes the rendered text');
  return result;
}

export function prepareAuthoring(bytes, version, archiveDigest) {
  const source = utf8(bytes);
  if (version !== patchVersion) return source;
  requireThat(archiveDigest === patchArchive, 'Authoring source adjustment requires the verified archive digest');
  requireThat(source.split(patchMatch).length === 2, 'Expected one unquoted careers.job route');
  requireThat(sha256(bytes) === patchSource && source.split('\n')[62]?.includes(patchMatch),
    'Authoring source adjustment input differs from the verified source');
  return source.replace(patchMatch, patchMatch.replace('/<segment>/:slug', '\x60/<segment>/:slug\x60'));
}

function attributeText(value) {
  const tree = htmlToHast('<a href="' + value.replaceAll('"', '&quot;') + '"></a>', { fragment: true });
  return tree.children[0].properties.href;
}

function validateDestination(raw) {
  const decoded = attributeText(raw);
  requireThat(!/[\u0000-\u001f\u007f\\]/.test(decoded), 'Disallowed Markdown URL: ' + raw);
  const href = decoded.trim();
  requireThat(!href.startsWith('//'), 'Disallowed Markdown URL: ' + raw);
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href)?.[1];
  requireThat(!scheme || scheme.toLowerCase() === 'https' && /^https:\/\/[^/]/i.test(href),
    'Disallowed Markdown URL scheme: ' + raw);
  return href;
}

export function validateMarkdown(source) {
  const tokens = marked.lexer(source);
  marked.walkTokens(tokens, token => {
    requireThat(token.type !== 'html', 'Raw HTML in SDK Markdown: ' + token.raw.trim().slice(0, 100));
    if (token.type === 'link' || token.type === 'image') validateDestination(token.href);
  });
  for (const definition of Object.values(tokens.links)) validateDestination(definition.href);
  return tokens;
}

function childrenOf(token) {
  if (token.type === 'table') return [...token.header, ...token.rows.flat()].flatMap(cell => cell.tokens);
  return token.items ?? token.tokens ?? [];
}

export function rewriteLinks(source, tokens, destination) {
  const edits = [];
  function visit(children, start, end) {
    let cursor = start;
    for (const token of children) {
      const raw = token.raw;
      const remaining = childrenOf(token);
      const isUrl = token.type === 'link' || token.type === 'image';
      const href = isUrl ? destination(token, validateDestination(token.href)) : undefined;
      let offset = source.indexOf(raw, cursor);
      if (offset < 0 || offset + raw.length > end) {
        const lines = raw.split('\n').filter(Boolean);
        offset = source.indexOf(lines[0] ?? '', cursor);
        requireThat(href === undefined, 'Cannot locate Markdown URL token: ' + raw);
        if (offset < 0 || offset >= end) offset = cursor;
        if (remaining.length) {
          cursor = visit(remaining, offset, end);
        } else if (lines.length) {
          cursor = offset + lines[0].length;
          for (const line of lines.slice(1)) {
            const nextLine = source.indexOf(line, cursor);
            if (nextLine < 0 || nextLine >= end) break;
            cursor = nextLine + line.length;
          }
        }
        continue;
      }

      if (href !== undefined) {
        const title = token.title ? ' "' + token.title.replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"' : '';
        const url = href.replace(/[<>\\]/g, char => encodeURIComponent(char)).replaceAll('&', '&amp;');
        const label = rewriteLinks(remaining.length ? remaining.map(part => part.raw).join('') : token.text,
          remaining, destination);
        const prefix = token.type === 'image' ? '!' : '';
        edits.push([offset, offset + raw.length, prefix + '[' + label + '](<' + url + '>' + title + ')']);
      } else {
        visit(remaining, offset, offset + raw.length);
      }
      cursor = offset + raw.length;
    }
    return cursor;
  }
  visit(tokens, 0, source.length);
  for (const [start, end, replacement] of edits.reverse()) {
    source = source.slice(0, start) + replacement + source.slice(end);
  }
  return source;
}

function headingText(tokens) {
  return tokens.map(token => token.type === 'image' ? '' :
    token.tokens ? headingText(token.tokens) : token.text ?? token.raw).join('');
}

function label(heading) {
  return headingText(heading.tokens).replace(/^\d+\.\s*/, '').trim();
}

const textSlug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function splitAuthoring(source) {
  source = lf(source);
  const tokens = validateMarkdown(source);
  const documents = [{ title: 'Authoring guide', slug: '' }];
  const used = new Set();
  const registry = new Map();
  const original = new Slugger();
  let emitted = new Slugger();
  let current = documents[0];
  let cursor = 0;
  let bodyStart = 0;

  for (const token of tokens) {
    const offset = source.indexOf(token.raw, cursor);
    requireThat(offset >= 0, 'Cannot locate authoring Markdown token');
    cursor = offset + token.raw.length;
    if (token.type !== 'heading') continue;
    const old = original.slug(headingText(token.tokens));
    let id;
    if (token.depth === 1) {
      requireThat(offset === 0, 'Unexpected H1 in authoring guide');
      id = textSlug(current.title);
      bodyStart = cursor;
      current.anchor = id;
    } else if (token.depth === 2) {
      current.source = source.slice(bodyStart, offset);
      const title = label(token);
      const slug = textSlug(title);
      requireThat(slug && !used.has(slug), 'Duplicate or empty authoring slug: ' + slug);
      used.add(slug);
      current = { title, slug, anchor: slug };
      documents.push(current);
      emitted = new Slugger();
      id = slug;
      bodyStart = cursor;
    } else {
      id = emitted.slug(headingText(token.tokens));
    }
    requireThat(id && id !== current.anchor || token.depth <= 2, 'Duplicate or empty emitted authoring anchor: ' + id);
    registry.set(old, authoringRoute + (current.slug ? current.slug + '/' : '') + '#' + encodeURIComponent(id));
  }
  current.source = source.slice(bodyStart);
  for (const doc of documents) {
    const local = marked.lexer(doc.source);
    const scoped = Object.assign(Object.create(null), tokens.links, local.links);
    const lexer = new marked.Lexer();
    lexer.tokens.links = scoped;
    const bodyTokens = lexer.lex(doc.source);
    const rewritten = rewriteLinks(doc.source, bodyTokens, (token, href) => {
      if (!href.startsWith('#')) {
        const ref = /^\!?\[[\s\S]*\](?:\[[^\]]*\])?$/.test(token.raw);
        if (ref && !local.links[referenceKey(token)]) return href;
        return undefined;
      }
      const route = registry.get(decodeURIComponent(href.slice(1)));
      requireThat(route, 'Unresolved authoring fragment: ' + href);
      return route;
    });
    validateMarkdown(rewritten);
    const anchor = doc.anchor ? headingAnchor(doc.anchor) + '\n\n' : '';
    doc.body = anchor + stripBlankEdges(rewritten);
  }
  const overview = documents[0];
  const links = documents.slice(1).map(doc => '- [' + escapeMarkdown(doc.title) + '](' + authoringRoute + doc.slug + '/)');
  overview.body = stripBlankEdges(overview.body) + (links.length ? '\n\n' + links.join('\n') : '');
  return documents.map(({ title, slug, body }) => ({ title, slug, body }));
}

function referenceKey(token) {
  const explicit = /\[([^\]]*)\]$/.exec(token.raw)?.[1];
  return (explicit || token.text).trim().replace(/\s+/g, ' ').toLowerCase();
}

function headingAnchor(id) {
  requireThat(anchorPattern.test(id), 'Invalid authoring anchor');
  return '<span id="' + id + '"></span>';
}

export function changelog(source) {
  source = lf(source);
  const [first] = validateMarkdown(source);
  return first?.type === 'heading' && first.depth === 1 ? source.slice(first.raw.length) : source;
}

export function pageMarkdown(title, body, version) {
  const footer = version ? '\n\nGenerated from @thresho/site-sdk ' + version + '.' : '';
  return finalLf('---\ntitle: ' + JSON.stringify(title) + '\n---\n\n' + stripBlankEdges(body) + footer);
}

export function readPageMarkdown(source) {
  const match = /^---\n([^\n]+)\n(?:[^]*?\n)?---\n\n?/.exec(source);
  requireThat(match && match[1].startsWith('title: '), 'Missing Markdown page title');
  const value = match[1].slice(7);
  return { title: value.startsWith('"') ? JSON.parse(value) : value, body: source.slice(match[0].length) };
}
