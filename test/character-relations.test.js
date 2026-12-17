'use strict';
// Relationships on a character's wiki page: the same relationships as the Timeline, plus ties set by hand "from the start".
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L, fixture } = require('./load-plugin');   // the core modules; no plugin needed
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

test('the graph settles: linked circles end near the set distance, inside the box, apart from each other', () => {
  const o = { w: 300, h: 260, margin: 34, len: 95, anchor: 0 };
  const nodes = [{ x: 150, y: 130 }, { x: 150, y: 40 }, { x: 151, y: 41 }, { x: 260, y: 130 }];
  const links = [[0, 1], [0, 2], [0, 3]];
  let left = Infinity, n = 0;
  while (left > 0.05 && n < 2000) { left = L.tlForceStep(nodes, links, o); n++; }
  assert.ok(n < 2000, 'it comes to rest');
  for (const nd of nodes) assert.ok(nd.x >= 34 && nd.x <= 266 && nd.y >= 34 && nd.y <= 226, 'inside the box');
  assert.ok(Math.hypot(nodes[0].x - 150, nodes[0].y - 130) < 20, 'the anchor stays near the middle');
  assert.ok(Math.hypot(nodes[1].x - nodes[2].x, nodes[1].y - nodes[2].y) > 40, 'two circles that started together move apart');
  for (const [i, j] of links) { const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y); assert.ok(d > 60 && d < 160, 'link length ' + d); }
});

test('a circle being dragged does not move by itself', () => {
  const nodes = [{ x: 100, y: 100, fixed: true }, { x: 110, y: 100 }];
  L.tlForceStep(nodes, [[0, 1]], { w: 300, h: 260, margin: 30 });
  assert.deepEqual([nodes[0].x, nodes[0].y], [100, 100]);
  assert.notEqual(nodes[1].x, 110);
});

test('each phase of a tie can be edited from the character page, and the Timeline sees the same change', () => {
  const d = data(), o = order(d);
  const r = L.tlCharRels(d, 'mira', o)[0];
  assert.deepEqual(r.steps.map((s) => s.own), ['friends', 'enemies'], 'the label as written, for the label box');
  // change the kind and label of the phase that starts at an event, as the page does
  L.tlAddPhase(d, 'mira', 'avi', r.steps[0].from, 'rival', 'wary');
  const back = L.tlCharRels(d, 'avi', o)[0];
  assert.deepEqual(back.steps.map((s) => [s.from, s.kind, s.label]), [['meet1', 'rival', 'wary'], ['betray', 'enemy', 'enemies']], 'still at the same event');
  assert.equal(L.tlRelEdges(d, o, o.indexOf('meet1'))[0].label, 'wary', 'the Timeline graph shows the edit');
  assert.equal(L.tlPhasesAt(d, 'meet1')[0].phase.kind, 'rival');
});

test('removing one event phase keeps the rest of the tie; removing the last removes the tie', () => {
  const d = data(), o = order(d);
  assert.ok(L.tlRemovePhase(d, 'mira', 'avi', 'betray'));
  const r = L.tlCharRels(d, 'mira', o)[0];
  assert.deepEqual(r.steps.map((s) => s.from), ['meet1']);
  assert.equal(L.tlPhasesAt(d, 'betray').length, 0, 'gone from the event on the Timeline too');
  assert.ok(L.tlRemovePhase(d, 'avi', 'mira', 'meet1'));
  assert.deepEqual(L.tlCharRels(d, 'mira', o), []);
});

test('the page says when each phase starts', () => {
  const t = (id) => ({ meet1: 'They meet', betray: 'The betrayal' })[id];
  assert.equal(L.tlStepWhen(L.TL_START, 0, t), 'from the start');
  assert.equal(L.tlStepWhen('meet1', 0, t), 'from “They meet”');
  assert.equal(L.tlStepWhen('betray', 1, t), 'at “The betrayal”');
});

test('long names in the graph are kept whole and slide in from the edge', () => {
  assert.equal(L.tlShortName('Douglas R. Ashford'), 'Douglas R. Ashford');
  assert.equal(L.tlShortName('Bartholomew Fitzwilliam-Montgomery III').length, 24);
  assert.ok(L.tlShortName('Bartholomew Fitzwilliam-Montgomery III').endsWith('…'));
  assert.equal(L.tlLabelX(280, 100, 300), 246, 'a name near the right edge moves left to fit');
  assert.equal(L.tlLabelX(10, 60, 300), 34);
  assert.equal(L.tlLabelX(150, 60, 300), 150, 'one in the middle stays put');
});

test('colleague is a built-in kind', () => {
  assert.ok(L.TL_KINDS.includes('colleague'));
  const d = data();
  L.tlAddPhase(d, 'dana', 'yossi', L.TL_START, 'colleague', '');
  assert.equal(L.tlCharRels(d, 'dana', order(d))[0].kind, 'colleague');
});

test('a kind of the writer’s own is kept with the project and drawn in both graphs', () => {
  const d = data();
  assert.equal(L.tlAddKind(d, '  Mentor ', false), 'Mentor');
  assert.equal(L.tlAddKind(d, 'mentor', true), 'Mentor', 'the same name in other letters is the same kind');
  assert.equal(L.tlAddKind(d, 'Friend'), 'friend', 'a built-in kind is not added twice');
  assert.equal(L.tlAddKind(d, 'ex', true), 'ex');
  assert.equal(L.tlAddKind(d, '   '), '');
  assert.deepEqual(L.tlKindsOf(d).slice(-2), ['Mentor', 'ex']);
  L.tlAddPhase(d, 'dana', 'yossi', L.TL_START, 'Mentor', '');
  L.tlAddPhase(d, 'mira', 'avi', 'meet1', 'ex', '');
  const o = order(d);
  const page = L.tlCharRels(d, 'dana', o)[0];
  assert.deepEqual([page.kind, page.label, page.dashed], ['Mentor', 'Mentor', false]);
  const tl = L.tlRelEdges(d, o, o.indexOf('meet1')).find((e) => e.a === 'mira');
  assert.deepEqual([tl.kind, tl.dashed], ['ex', true], 'a dashed kind of their own is drawn dashed');
  assert.ok(L.tlIsDashed(d, 'enemy'));
  // saved and read back, the kinds and the ties that use them survive
  const back = L.tlParse(L.tlSerialize(d)).data;
  assert.deepEqual(back.kinds.map((k) => [k.name, k.dashed]), [['Mentor', false], ['ex', true]]);
  assert.equal(L.tlCharRels(back, 'dana', order(back))[0].kind, 'Mentor');
});

test('an unknown kind still reads as other, and bad kinds entries are dropped', () => {
  const raw = JSON.parse(fixture('timeline-sample.json'));
  raw.kinds = [{ name: 'mentor' }, { name: '' }, 'junk', { name: 'enemy' }, { name: 'Mentor' }];
  raw.relationships[0].phases[0].kind = 'stranger';
  const d = L.tlParse(JSON.stringify(raw)).data;
  assert.deepEqual(d.kinds.map((k) => k.name), ['mentor']);
  assert.equal(d.relationships[0].phases[0].kind, 'other');
  assert.equal(L.tlParse(fixture('timeline-sample.json')).data.kinds, undefined, 'a file without kinds of its own gets none written');
});
