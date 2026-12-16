'use strict';
// Relationships on a character's wiki page: the same relationships as the Timeline, plus ties set by hand "from the start".
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, fixture } = require('./load-plugin');
const L = loadPlugin();
const data = () => L.tlParse(fixture('timeline-sample.json')).data;
const order = (d) => L.tlResolveAll(d.events).placed.map((x) => x.ev.id);

test('a character page shows where each relationship ends up, and how it got there', () => {
  const d = data(), rels = L.tlCharRels(d, 'mira', order(d));
  assert.equal(rels.length, 1);
  assert.equal(rels[0].other, 'avi');
  assert.deepEqual([rels[0].kind, rels[0].label, rels[0].dashed, rels[0].start], ['enemy', 'enemies', true, null]);
  assert.deepEqual(rels[0].steps.map((s) => s.from), ['meet1', 'betray']);
  assert.equal(L.tlCharRels(d, 'avi', order(d))[0].other, 'mira', 'the same tie shows from either side');
  assert.deepEqual(L.tlCharRels(d, 'dana', order(d)), []);
});

test('a tie set by hand holds from the start, on the page and in the timeline graph', () => {
  const d = data();
  L.tlAddPhase(d, 'dana', 'yossi', L.TL_START, 'family', 'siblings');
  const o = order(d), rels = L.tlCharRels(d, 'dana', o);
  assert.deepEqual([rels[0].other, rels[0].label, rels[0].start.kind], ['yossi', 'siblings', 'family']);
  const first = L.tlRelEdges(d, o, 0);
  assert.ok(first.some((e) => e.a === 'dana' && e.b === 'yossi' && !e.changed), 'shown at the very first event, never as a change');
  assert.deepEqual(L.tlRelChanges(d, first), []);
});

test('a later event phase takes over from the hand-set start', () => {
  const d = data();
  L.tlAddPhase(d, 'mira', 'avi', L.TL_START, 'rival', 'old rivals');
  const o = order(d);
  assert.equal(L.tlRelEdges(d, o, 0)[0].label, 'old rivals');
  assert.equal(L.tlRelEdges(d, o, o.indexOf('meet1'))[0].prev.label, 'old rivals');
  const r = L.tlCharRels(d, 'mira', o)[0];
  assert.deepEqual(r.steps.map((s) => s.from), ['', 'meet1', 'betray']);
  assert.equal(r.label, 'enemies');
});

test('removing the hand-set tie drops the pair only when nothing else is left', () => {
  const d = data();
  L.tlAddPhase(d, 'dana', 'yossi', L.TL_START, 'friend', '');
  assert.ok(L.tlRemovePhase(d, 'yossi', 'dana', L.TL_START));
  assert.equal(d.relationships.length, 1);
  L.tlAddPhase(d, 'mira', 'avi', L.TL_START, 'friend', '');
  L.tlRemovePhase(d, 'mira', 'avi', L.TL_START);
  assert.equal(d.relationships[0].phases.length, 2, 'the event phases stay');
});

test('the start survives saving and reading back', () => {
  const d = data();
  L.tlAddPhase(d, 'dana', 'yossi', L.TL_START, 'ally', '');
  const back = L.tlParse(L.tlSerialize(d)).data;
  assert.equal(L.tlCharRels(back, 'dana', order(back))[0].kind, 'ally');
});

test('a wiki note finds its timeline character by link, then by name or alias', () => {
  const d = data();
  d.characters[0].note = 'Novel/Wiki/Mira.md';
  assert.equal(L.tlCharOfNote(d, 'Novel/Wiki/Mira.md', ['Mira']), 'mira');
  assert.equal(L.tlCharOfNote(d, 'Novel/Wiki/Avi.md', ['Avi', 'Avi Ben-David']), 'avi');
  assert.equal(L.tlCharOfNote(d, 'Novel/Wiki/Mira Shalev.md', ['Mira Shalev']), null, 'a name already linked to another note does not count');
  assert.equal(L.tlCharOfNote(d, 'Novel/Wiki/Noa.md', ['Noa']), null);
});

test('adding a wiki character to the timeline links a same-named one, or makes a new one', () => {
  const d = data(), n = d.characters.length;
  assert.equal(L.tlEnsureChar(d, 'Yossi', 'Novel/Wiki/Yossi.md'), 'yossi');
  assert.equal(d.characters.find((c) => c.id === 'yossi').note, 'Novel/Wiki/Yossi.md');
  const id = L.tlEnsureChar(d, 'Noa', 'Novel/Wiki/Noa.md');
  assert.equal(d.characters.length, n + 1);
  assert.deepEqual(d.characters.find((c) => c.id === id), { id, name: 'Noa', note: 'Novel/Wiki/Noa.md' });
  assert.equal(L.tlEnsureChar(d, 'Noa', 'Novel/Wiki/Noa.md'), id, 'never twice');
});

test('one neighbour sits above the middle; more go round a circle', () => {
  assert.deepEqual(L.tlStarPos(1, 300, 230, 34), [{ x: 150, y: 34 }]);
  assert.equal(L.tlStarPos(5, 300, 230, 34).length, 5);
  assert.deepEqual(L.tlStarPos(0, 300, 230, 34), []);
});
