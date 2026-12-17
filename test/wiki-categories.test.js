'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CORE: W } = require('./load-plugin');   // the core modules; no plugin needed

const P = 'Novel';

test('a category in the note is read as written, with built-in names recognised', () => {
  assert.deepEqual(W.wkCategoryOf({ 'wiki-category': 'character' }, P, 'Novel/Wiki/Mira.md'), { key: 'character', source: 'property' });
  assert.equal(W.wkCategoryOf({ 'wiki-category': ' Characters ' }, P, 'Novel/Wiki/Mira.md').key, 'character');
  assert.equal(W.wkCategoryOf({ 'wiki-category': 'Place' }, P, 'Novel/Wiki/Cafe.md').key, 'location');
  assert.equal(W.wkCategoryOf({ 'wiki-category': 'דמויות' }, P, 'Novel/Wiki/x.md').key, 'character');
  assert.equal(W.wkCategoryOf({ 'wiki-category': 'Spells' }, P, 'Novel/Wiki/x.md').key, 'spells', 'the writer’s own category is kept, in lower case');
});

test('with no property, the folder under Wiki is the category (older wikis)', () => {
  assert.deepEqual(W.wkCategoryOf({ type: 'wiki' }, P, 'Novel/Wiki/Characters/Mira.md'), { key: 'character', source: 'folder' });
  assert.deepEqual(W.wkCategoryOf({ type: 'wiki' }, P, 'Novel/Wiki/Places/Old/Cafe.md'), { key: 'location', source: 'folder' });
  assert.deepEqual(W.wkCategoryOf({ type: 'wiki' }, P, 'Novel/Wiki/Magic/Fire.md'), { key: 'magic', source: 'folder' });
  assert.deepEqual(W.wkCategoryOf({ type: 'wiki' }, P, 'Novel/Wiki/Mira.md'), { key: '', source: '' });
  assert.deepEqual(W.wkCategoryOf({ type: 'wiki' }, P, 'Novel/Mira.md'), { key: '', source: '' }, 'a wiki note elsewhere in the project');
  assert.equal(W.wkCategoryOf(null, P, 'Novel/Wiki/Events/Heist.md').key, 'event');
});

test('the property beats the folder, and an empty one means "no category"', () => {
  assert.equal(W.wkCategoryOf({ 'wiki-category': 'object' }, P, 'Novel/Wiki/Characters/Sword.md').key, 'object');
  assert.deepEqual(W.wkCategoryOf({ 'wiki-category': '' }, P, 'Novel/Wiki/Characters/Mira.md'), { key: '', source: 'property' });
  assert.deepEqual(W.wkCategoryOf({ 'wiki-category': null }, P, 'Novel/Wiki/Characters/Mira.md'), { key: '', source: 'property' });
});

test('groups: built-in categories in their order, then the writer’s own by name, then none', () => {
  const g = W.wkGroups([{ key: '' }, { key: 'spells' }, { key: 'event' }, { key: 'character' }, { key: 'character' }, { key: 'airships' }, { key: 'location' }]);
  assert.deepEqual(g.map((x) => x.key), ['character', 'location', 'event', 'airships', 'spells', '']);
  assert.equal(g[0].items.length, 2);
  assert.deepEqual(g.map((x) => x.label), ['Characters', 'Locations', 'Events', 'Airships', 'Spells', 'Uncategorized']);
});

test('menu options: every built-in category, then the ones notes use', () => {
  const o = W.wkOptions(['spells', 'character', '', 'spells', 'airships']);
  assert.deepEqual(o.map((x) => x[0]), ['character', 'location', 'event', 'object', 'group', 'term', 'airships', 'spells']);
  assert.equal(o[0][1], 'Character');
});

test('the migration plan lists only entries whose category comes from a folder', () => {
  const plan = W.wkPlan([{ key: 'character', source: 'folder' }, { key: 'event', source: 'property' }, { key: '', source: '' }, { key: 'magic', source: 'folder' }]);
  assert.deepEqual(plan.map((x) => x.key), ['character', 'magic']);
});

test('category values are written as safe YAML', () => {
  assert.equal(W.wkYamlValue('character'), 'character');
  assert.equal(W.wkYamlValue('דמות'), 'דמות');
  assert.equal(W.wkYamlValue('magic items'), 'magic items');
  assert.equal(W.wkYamlValue('yes'), '"yes"');
  assert.equal(W.wkYamlValue('a: b'), '"a: b"');
  assert.equal(W.wkYamlValue('#x'), '"#x"');
});

test('the category and timeline link are not shown as quick facts', () => {
  assert.ok(W.WK_RESERVED.has('wiki-category'));
  assert.ok(W.WK_RESERVED.has('timeline-id'));
});

test('a character’s name in parts: first and last names become separate aliases', () => {
  assert.deepEqual(W.wkNameParts('Momo Kiki'), ['Momo', 'Kiki']);
  assert.deepEqual(W.wkNameParts('Mira'), [], 'a single word has nothing to split');
  assert.deepEqual(W.wkNameParts('Mary Jane Watson'), ['Mary', 'Jane', 'Watson']);
  assert.deepEqual(W.wkNameParts('יוסי כהן'), ['יוסי', 'כהן']);
  assert.deepEqual(W.wkNameParts('  Momo   Kiki '), ['Momo', 'Kiki']);
});

test('particles, titles and initials are not made into aliases', () => {
  assert.deepEqual(W.wkNameParts('Ludwig van Beethoven'), ['Ludwig', 'Beethoven']);
  assert.deepEqual(W.wkNameParts('Dr. Alice Wong'), ['Alice', 'Wong']);
  assert.deepEqual(W.wkNameParts('J. R. Smith'), ['Smith']);
  assert.deepEqual(W.wkNameParts('דנה בן דוד'), ['דנה', 'דוד']);
  assert.deepEqual(W.wkNameParts('Anne-Marie O’Brien'), ['Anne-Marie', 'O’Brien']);
  assert.deepEqual(W.wkNameParts('Momo momo'), ['Momo'], 'no duplicates');
});

test('aliases already there, or used by another entry, are not added', () => {
  assert.deepEqual(W.wkAliasesToAdd('Momo Kiki', ['momo'], new Set()), ['Kiki']);
  assert.deepEqual(W.wkAliasesToAdd('Dana Roth', [], new Set(['dana'])), ['Roth'], 'another Dana keeps the name');
  assert.deepEqual(W.wkAliasesToAdd('Momo Kiki', ['Momo', 'Kiki'], new Set()), []);
});
