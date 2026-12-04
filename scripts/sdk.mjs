import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { anchorPattern, json, lf, readJson, readText, requireThat, sdkName, sdkPath, versionPattern } from './io.mjs';

const diagnosticKeys = ['cause', 'code', 'docsAnchor', 'docsUrl', 'family', 'fix', 'message', 'severity'];
const diagnosticPrefix = 'https://docs.thresho.com/reference/diagnostics#';

export async function readSdkIdentity(root) {
  const pkg = await readJson(join(root, sdkPath, 'package.json'));
  requireThat(pkg.name === sdkName && versionPattern.test(pkg.version), 'Invalid published SDK identity');
  return {
    version: pkg.version,
    diagnostics: await readFile(join(root, sdkPath, 'diagnostics.json')),
    license: await readFile(join(root, sdkPath, 'LICENSE')),
  };
}

export async function readPin(root) {
  const pin = (await readJson(join(root, 'package.json'))).dependencies[sdkName];
  requireThat(typeof pin === 'string' && versionPattern.test(pin), 'SDK pin must be an exact release');
  return pin;
}

export function readDiagnostics(bytes) {
  const catalog = json(bytes);
  requireThat(catalog.formatVersion === 2 && Array.isArray(catalog.diagnostics), 'Invalid diagnostics format version or list');
  const codes = new Set();
  for (const record of catalog.diagnostics) {
    requireThat(record && Object.keys(record).length === diagnosticKeys.length &&
      diagnosticKeys.every(key => Object.hasOwn(record, key) && typeof record[key] === 'string' && record[key]),
    'Unknown, missing or invalid diagnostic field');
    const { code, docsAnchor, docsUrl } = record;
    requireThat(/^[A-Z0-9]+(?:_[A-Z0-9]+)*$/.test(code) && !codes.has(code), 'Duplicate or invalid diagnostic code: ' + code);
    requireThat(anchorPattern.test(docsAnchor) && docsAnchor === code.toLowerCase().replaceAll('_', '-'),
      'Invalid docsAnchor for ' + code);
    requireThat(docsUrl === diagnosticPrefix + docsAnchor, 'Invalid docsUrl for ' + code);
    codes.add(code);
  }
  return catalog.diagnostics;
}

export function readVocabulary(vocabulary) {
  const groups = new Map();
  const ids = new Set();
  requireThat(vocabulary?.components && typeof vocabulary.components === 'object' &&
    !Array.isArray(vocabulary.components), 'Invalid SDK components');
  for (const [name, component] of Object.entries(vocabulary.components).sort(([a], [b]) => compare(a, b))) {
    const qualified = /^([A-Z][A-Za-z0-9]*)\.([A-Z][A-Za-z0-9]*)$/.exec(name);
    requireThat(qualified && qualified[1] === component?.namespace, 'Invalid or bare vocabulary component key: ' + name);
    const [, namespace, member] = qualified;
    const id = name.toLowerCase().replace('.', '-');
    requireThat(anchorPattern.test(id) && !ids.has(id), 'Duplicate or invalid component ID: ' + id);
    ids.add(id);
    requireThat(typeof component.acceptsChildren === 'boolean' && component.props &&
      typeof component.props === 'object' && !Array.isArray(component.props), 'Invalid component metadata: ' + name);
    const props = Object.entries(component.props).sort(([a], [b]) => compare(a, b));
    for (const [prop, spec] of props) {
      requireThat(prop && spec && typeof spec.kind === 'string' && typeof spec.required === 'boolean' &&
        (spec.values === undefined || Array.isArray(spec.values) && spec.values.every(value =>
          value === null || ['string', 'boolean', 'number'].includes(typeof value))),
      'Invalid prop metadata: ' + name + '.' + prop);
    }
    if (!groups.has(namespace)) {
      requireThat(![...groups.keys()].some(key => key.toLowerCase() === namespace.toLowerCase()),
        'Duplicate namespace route: ' + namespace);
      groups.set(namespace, []);
    }
    groups.get(namespace).push({ name, member, id, props, acceptsChildren: component.acceptsChildren });
  }
  requireThat(groups.size > 0, 'SDK has no component namespaces');
  return new Map([...groups].sort(([a], [b]) => compare(a, b)));
}

export const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export const elementRoute = namespace => '/reference/elements/' + namespace.toLowerCase() + '/';

export function declarations(source) {
  source = lf(source);
  const namespaces = new Map();
  const declarationStart = /^export declare const ([A-Za-z][A-Za-z0-9]*):[ \t]*\{/gm;
  for (const block of source.matchAll(declarationStart)) {
    const members = new Map();
    const opening = block.index + block[0].length;
    const tokenizer = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[{}()[\];]/g;
    tokenizer.lastIndex = opening;
    let start = opening;
    const stack = [];
    let closed = false;
    for (let token; (token = tokenizer.exec(source));) {
      const symbol = token[0];
      if (symbol === '}' && stack.length === 0) {
        requireThat(source.slice(start, token.index).trim() === '', 'Unterminated declaration in ' + block[1]);
        closed = true;
        break;
      }
      if (symbol === ';' && stack.length === 0) {
        const signature = source.slice(start, tokenizer.lastIndex).replace(/^\r?\n/, '');
        const name = /^\s*readonly "([A-Za-z][A-Za-z0-9]*)"\s*:/.exec(signature)?.[1];
        requireThat(name && !members.has(name), 'Invalid or duplicate readonly declaration in ' + block[1]);
        members.set(name, signature);
        start = tokenizer.lastIndex;
      } else if (symbol in closingSymbol) {
        stack.push(closingSymbol[symbol]);
      } else if (['}', ')', ']'].includes(symbol)) {
        requireThat(stack.pop() === symbol, 'Unbalanced declaration in ' + block[1]);
      }
    }
    requireThat(closed && !namespaces.has(block[1]), 'Invalid or duplicate declaration namespace: ' + block[1]);
    namespaces.set(block[1], members);
  }
  return namespaces;
}

const closingSymbol = { '{': '}', '(': ')', '[': ']' };

export async function readSdk(root) {
  const sdk = await readSdkIdentity(root);
  const vocabulary = await readJson(join(root, sdkPath, 'vocabulary.json'));
  const namespaces = readVocabulary(vocabulary);
  const source = await readText(join(root, sdkPath, 'index.d.ts'));
  const types = declarations(source);
  for (const [namespace, components] of namespaces) {
    for (const component of components) {
      component.declaration = types.get(namespace)?.get(component.member);
      requireThat(component.declaration, 'Missing index.d.ts declaration for ' + component.name);
    }
  }
  return { ...sdk, namespaces, records: readDiagnostics(sdk.diagnostics) };
}
