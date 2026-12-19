'use strict';
// The hover cards, drawn into a fake page with a fake host.
const test = require('node:test');
const assert = require('node:assert/strict');
const { HoverCards } = require('../src/ui/hover-cards');
const { fakeHost } = require('./fake-host');
const { FakeEl } = require('./fake-dom');

function setup(over = {}) {
  const host = fakeHost();
  host.state.settings = { cite: { on: true, hover: true, file: 'refs/library.bib' }, wiki: { hover: true } };
  host.settings = { get: () => host.state.settings, save: async () => {} };
  const item = { lib: 'file', k: 'a', t: 'A Title', a: [{ l: 'Smith', f: 'Anna' }], y: '2020', pub: 'Press' };
  host.cite = Object.assign({}, host.cite, { item: (k) => (k === 'smith2020' ? item : null), loaded: () => true, usesZotero: () => false, styleFor: () => 'apa', keyFixer: () => null }, over.cite);
  host.cb = Object.assign({}, host.cb, { citeSourcesName: () => 'your reference file', citeSuggest: () => ['smith2020'] });
  const doc = new FakeEl(); doc.body = doc; globalThis.activeDocument = doc;
  globalThis.activeWindow = { open() {} };
  return { host, doc, cards: new HoverCards(host) };
}
const span = (doc, attr, val) => { const s = doc.createSpan({ cls: 'x' }); s.setAttribute(attr, val); Object.defineProperty(s, 'ownerDocument', { value: doc }); return s; };

test('a known citation shows its title, authors, year and where it came from', () => {
  const { doc, cards } = setup();
  cards.showCiteCard(span(doc, 'data-cite', 'smith2020'));
  const t = doc.textAll();
  assert.match(t, /A Title/); assert.match(t, /Smith, Anna/); assert.match(t, /2020/); assert.match(t, /@smith2020 · from library\.bib/);
  cards.hideCiteCard();
  assert.equal(doc.byClass('wr-cite-card').length, 0);
});

test('an unknown key says so and offers a suggestion', () => {
  const { doc, cards } = setup();
  cards.showCiteCard(span(doc, 'data-cite', 'smith2021'));
  assert.match(doc.textAll(), /source not found/);
  assert.match(doc.textAll(), /Did you mean\s+@smith2020/);
});

test('a wiki card shows the entry\u2019s name, aliases, description and facts, and hides again', async () => {
  const { host, doc, cards } = setup();
  const f = { path: 'W/Anna.md', basename: 'Anna', name: 'Anna.md', extension: 'md' };
  host.files = Object.assign({}, host.files, { get: (p) => (p === f.path ? f : null), frontmatter: () => ({ type: 'wiki', aliases: ['Annie'], description: 'The heroine', age: 30 }), cachedRead: async () => '---\ntype: wiki\n---\nBody text' });
  host.render = { session: () => ({ markdown: async (md, el) => { el.setText(md); }, dispose() {} }) };
  await cards.showWikiCard(span(doc, 'data-wiki', f.path));
  const t = doc.textAll();
  assert.match(t, /Anna/); assert.match(t, /Also: Annie/); assert.match(t, /The heroine/); assert.match(t, /age:\s+30/); assert.match(t, /Body text/);
  cards.hideWikiCard();
  assert.equal(doc.byClass('wr-wiki-card').length, 0);
});
