import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTocItems, extractRenderedHeadings } from '../scripts/toc.mjs';

test('keeps existing headings unchanged when raw HTML only adds h3 diagnostic headings', () => {
  const html = [
    '<h2 id="source">source</h2>',
    '<h3 id="code-one" data-pagefind-weight="10">CODE_ONE</h3>',
    '<h2 id="overlay">overlay</h2>',
    '<h3 id="code-two" data-pagefind-weight="10">CODE_TWO</h3>',
  ].join('\n');
  const existing = [
    { depth: 2, slug: 'source', text: 'source' },
    { depth: 2, slug: 'overlay', text: 'overlay' },
  ];
  assert.equal(extractRenderedHeadings(html, existing, 2, 3), existing);
});

test('keeps existing headings unchanged when rendered HTML adds no new heading IDs', () => {
  const existing = [{ depth: 2, slug: 'intro', text: 'Intro' }];
  const result = extractRenderedHeadings('<h2 id="intro">Intro</h2>', existing, 2, 3);
  assert.equal(result, existing);
});

test('extracts raw element component headings and builds ToC items in document order', () => {
  const html = '<h2 id="cart-adjustment">Cart.Adjustment</h2><h2 id="cart-checkout">Cart.Checkout</h2>';
  const headings = extractRenderedHeadings(html, [], 2, 3);
  assert.deepEqual(headings, [
    { depth: 2, slug: 'cart-adjustment', text: 'Cart.Adjustment' },
    { depth: 2, slug: 'cart-checkout', text: 'Cart.Checkout' },
  ]);
  const toc = buildTocItems(headings, { depth: 2, slug: '_top', text: 'Overview', children: [] });
  assert.deepEqual(toc.map(item => item.slug), ['_top', 'cart-adjustment', 'cart-checkout']);
});
