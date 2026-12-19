'use strict';
// The sources behind citations, with a fake host: the reference file, Zotero through a fake web address, and [@key] insertion.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CiteStore } = require('../src/ui/cite-store');
const { fakeHost } = require('./fake-host');

const BIB = '@book{smith2020,\n  author = {Smith, Anna},\n  title = {A Title},\n  year = {2020},\n  publisher = {Press}\n}\n';
function make(settings = {}) {
  const host = fakeHost();
  host.state.settings = { cite: { on: true, ...settings } };
  host.settings = { get: () => host.state.settings, save: async () => {} };
  host.ui = Object.assign({}, host.ui, { notice: (t) => { host.calls.push('notice:' + t); } });
  let changes = 0;
  const store = new CiteStore(host, () => { changes++; });
  return { host, store, changes: () => changes };
}

test('where the sources come from: the file if one is set and nothing else was chosen, else Zotero', () => {
  assert.equal(make().store.citeSrc(), 'zotero');
  assert.equal(make({ file: 'refs.bib' }).store.citeSrc(), 'file');
  const s = make({ file: 'refs.bib', source: 'both' }).store;
  assert.equal(s.citeUsesZotero() && s.citeUsesFile(), true);
});

test('a reference file is read, indexed by key, and a missing one is reported', async () => {
  const { host, store, changes } = make({ file: 'refs.bib', source: 'file' });
  host.state.raw.set('refs.bib', BIB);
  const r = await store.refLoad();
  assert.deepEqual([r.ok, r.n], [true, 1]);
  assert.equal(store.zot.loaded, true);
  assert.ok(store.citeItem('smith2020'));
  assert.ok(changes() > 0, 'the screens are told to paint again');
  host.state.raw.clear();
  const bad = await store.refLoad();
  assert.equal(bad.ok, false);
  assert.match(bad.error, /was not found/);
});

test('Zotero errors become plain sentences', async () => {
  const { host, store } = make({ source: 'zotero' });
  const r = await store.zotSync(true);
  assert.equal(r.ok, false);
  assert.match(store.zotErrorText(r.error), /Could not reach Zotero/);
  host.state.http = () => ({ status: 403, json: null, text: '', headers: {} });
  const r2 = await store.zotSync(true);
  assert.match(store.zotErrorText(r2.error), /does not share its library/);
});

test('a Zotero library is read page by page and kept in the cache file', async () => {
  const { host, store } = make({ source: 'zotero' });
  host.state.http = (url) => {
    if (/groups/.test(url)) return { status: 200, json: [], text: '', headers: {} };
    if (/items\/top/.test(url)) return { status: 200, json: [{ key: 'AAA', data: { itemType: 'book', title: 'Zed', creators: [{ lastName: 'Lee', firstName: 'Kim', creatorType: 'author' }], date: '2019' } }], text: '', headers: { 'last-modified-version': '7', 'total-results': '1' } };
    return { status: 200, json: {}, text: '', headers: {} };
  };
  const r = await store.zotSync(true);
  assert.equal(r.ok, true);
  assert.equal(store.zot.items.length, 1);
  assert.equal(store.zot.ver['users/0'], 7);
  assert.ok(host.state.raw.get('.plugin/zotero-library.json'));
  const again = make({ source: 'zotero' });
  again.host.state.raw = host.state.raw;
  await again.store.zotLoadCache();
  assert.equal(again.store.zot.items.length, 1, 'the next start reads the copy');
});

test('a citation goes into a chapter box at the cursor, and joins an existing one', async () => {
  const { host, store } = make({ file: 'refs.bib', source: 'file' });
  host.state.raw.set('refs.bib', BIB); await store.refLoad();
  const it = store.zot.file[0];
  const fire = [];
  const ta = { value: 'Some text. And more.', selectionEnd: 10, focus() {}, setSelectionRange() {}, dispatchEvent: (e) => fire.push(e.type) };
  await store.insertCite({ ta }, [it], false, []);
  assert.equal(ta.value, 'Some text.[@smith2020] And more.');
  ta.selectionEnd = 17;
  await store.insertCite({ ta }, [it], false, []);
  assert.match(ta.value, /\[@smith2020; @smith2020\]/);
  assert.deepEqual(store.citeRanges('x [@smith2020] y').map((r) => r.cls), ['wr-cite', 'wr-cite wr-cite-key', 'wr-cite']);
});

test('citeSearch finds sources by any word of author, year, title or key, and starts with the ones used lately', () => {
  const { citeSearch } = require('../src/logic/cite');
  const a = { lib: 'u', k: 'A', t: 'Power analyses', a: [{ l: 'Faul', f: 'Franz' }], y: '2009', ck: 'faul2009' };
  const b = { lib: 'u', k: 'B', t: 'Attachment in adults', a: [{ l: 'Bowlby', f: 'John' }], y: '1988', ck: 'bowlby1988' };
  const c = { lib: 'u', k: 'C', t: 'Faulty towers', a: [{ l: 'Cleese', f: 'John' }], y: '1975', ck: 'cleese1975' };
  const key = (it) => it.ck;
  assert.deepEqual(citeSearch([a, b, c], 'faul 2009', key, [], 10), [a]);
  assert.deepEqual(citeSearch([a, b, c], 'john', key, [], 10), [b, c]);
  assert.deepEqual(citeSearch([a, b, c], 'faul', key, [], 10), [a, c], 'a name that starts with it comes first');
  assert.deepEqual(citeSearch([a, b, c], '', key, ['u:C'], 2), [c, a], 'nothing typed: used lately first');
  assert.deepEqual(citeSearch([a, b, c], 'nothing like this', key, [], 10), []);
});
