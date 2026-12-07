'use strict';
// When a citation's key matches no source: the close keys offered ("did you mean…?") and the export message.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, fakePlugin, fixture } = require('./load-plugin');
const L = loadPlugin();

const items = L.refParse('library.bib', fixture('sample-library.bib')).concat(L.refParse('library.ris', fixture('sample-library.ris')));
const plugin = fakePlugin(L.WritersDen, items);
const suggest = (key, max) => plugin.citeSuggest(key, max);

test('a small spelling mistake finds the right key', () => {
  assert.deepEqual(suggest('smth2020'), ['smith2020']);
  assert.deepEqual(suggest('bowlbey1969'), ['bowlby1969']);
  assert.deepEqual(suggest('Gottman1999'), ['gottman1999']);   // case does not matter
});

test('same name, wrong year or letter, still finds it', () => {
  assert.deepEqual(suggest('smith2021'), ['smith2020']);
  assert.deepEqual(suggest('rivera2018b'), ['rivera2018']);
});

test('nothing close: no suggestion', () => {
  assert.deepEqual(suggest('zzz'), []);
  assert.deepEqual(suggest('completelydifferent1950'), []);
});

test('closest first, and no more than asked for', () => {
  const p = fakePlugin(L.WritersDen, ['katz2020', 'katz2020a', 'katz2020b', 'katz2021', 'katz2019'].map((ck) => ({ ck, a: [], y: '' })));
  assert.deepEqual(p.citeSuggest('katz2020c'), ['katz2020', 'katz2020a', 'katz2020b']);
  assert.deepEqual(p.citeSuggest('katz2020c', 1), ['katz2020']);
});

test('says where it looked for sources', () => {
  assert.equal(fakePlugin(L.WritersDen, [], { source: 'file', file: 'Refs/library.bib' }).citeSourcesName(), 'your reference file (library.bib)');
  assert.equal(fakePlugin(L.WritersDen, [], { source: 'zotero' }).citeSourcesName(), 'your Zotero library');
  assert.equal(fakePlugin(L.WritersDen, [], { source: 'both', file: '' }).citeSourcesName(), 'your Zotero library or your reference file');
});

test('the export message lists missing keys with a likely match', () => {
  assert.equal(plugin.citeBookNote({ missing: ['smth2020'], refs: [] }),
    'One citation has no matching source in your reference file (library.bib), so it is left as tags in the text: @smth2020 (did you mean @smith2020?). Fix the key, or add the source and run “Citations: reload the sources”, then export again.');
  assert.match(plugin.citeBookNote({ missing: ['smth2020', 'zzz'], refs: [] }), /^2 citations have no matching source .*: @smth2020 \(did you mean @smith2020\?\), @zzz\. /);
  assert.equal(plugin.citeBookNote({ missing: [], refs: [] }), '');
  assert.equal(plugin.citeBookNote(null), '');
});
