'use strict';
// Timeline phase 6: relationship phases, edges as of an event, the change list.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L, fixture } = require('./load-plugin');   // the core modules; no plugin needed
const data = () => L.tlParse(fixture('timeline-sample.json')).data;
const order = (d) => L.tlResolveAll(d.events).placed.map((x) => x.ev.id);
const at = (d, id) => L.tlRelEdges(d, order(d), order(d).indexOf(id));

test('Mira and Avi: no edge before they meet, friends from the first meeting', () => {
  const d = data();
  assert.deepEqual(at(d, 'arrest'), []);
  const e = at(d, 'meet1');
  assert.equal(e.length, 1);
  assert.deepEqual([e[0].kind, e[0].label, e[0].dashed, e[0].changed, e[0].prev], ['friend', 'friends', false, true, null]);
  const later = at(d, 'robbery')[0];
  assert.equal(later.kind, 'friend'); assert.equal(later.changed, false);
});

test('stepping to the betrayal turns the edge dashed and lists the change', () => {
  const d = data(), e = at(d, 'betray');
  assert.equal(e[0].kind, 'enemy'); assert.equal(e[0].dashed, true); assert.equal(e[0].changed, true);
  assert.equal(e[0].prev.kind, 'friend');
  const names = L.tlRelChanges(d, e);
  assert.equal(names.length, 1);
  assert.match(names[0], /^Mira Shalev and Avi Ben-David: friends → enemies$/);
  assert.deepEqual(L.tlRelChanges(d, at(d, 'reckon')), [], 'nothing turns at the reckoning');
});

test('a first phase reads as "now …"', () => {
  const d = data();
  assert.match(L.tlRelChanges(d, at(d, 'meet1'))[0], /: now friends$/);
});

test('dashed kinds are rival and enemy only', () => {
  const d = data(); const r = d.relationships[0];
  for (const [k, dashed] of [['friend', false], ['family', false], ['romance', false], ['ally', false], ['other', false], ['rival', true], ['enemy', true]]) {
    r.phases[0].kind = k; assert.equal(at(d, 'meet1')[0].dashed, dashed, k);
  }
});

test('phases in force are chosen by time, not by their order in the file', () => {
  const d = data(); d.relationships[0].phases.reverse();
  assert.equal(at(d, 'robbery')[0].kind, 'friend'); assert.equal(at(d, 'betray')[0].kind, 'enemy');
});

test('a phase that starts at an unplaced or missing event never applies; a missing character hides the edge', () => {
  const d = data(); d.relationships[0].phases.push({ from: 'ghost', kind: 'family', label: '' });
  assert.equal(at(d, 'reckon')[0].kind, 'enemy');
  d.characters = d.characters.filter((c) => c.id !== 'avi');
  assert.deepEqual(at(d, 'reckon'), []);
});

test('adding a phase: new pair, same pair either way round, replacing at the same event', () => {
  const d = data();
  L.tlAddPhase(d, 'mira', 'dana', 'dana', 'ally', 'the crew');
  assert.equal(d.relationships.length, 2);
  assert.deepEqual(at(d, 'dana').map((e) => e.label).sort(), ['friends', 'the crew']);
  L.tlAddPhase(d, 'dana', 'mira', 'robbery', 'rival', '');
  assert.equal(d.relationships.length, 2, 'the pair is found in either order');
  assert.equal(d.relationships[1].phases.length, 2);
  assert.equal(at(d, 'robbery').find((e) => e.a === 'mira' && e.b === 'dana').label, 'rival', 'an empty label shows the kind');
  L.tlAddPhase(d, 'mira', 'dana', 'robbery', 'enemy', 'split');
  assert.equal(d.relationships[1].phases.length, 2, 'the same event replaces its phase');
  assert.equal(at(d, 'robbery').find((e) => e.a === 'mira' && e.b === 'dana').label, 'split');
  L.tlAddPhase(d, 'mira', 'dana', 'split', 'nonsense', 'x');
  assert.equal(d.relationships[1].phases.find((p) => p.from === 'split').kind, 'other', 'an unknown kind becomes other');
});

test('removing a phase; the last one removes the pair', () => {
  const d = data();
  assert.deepEqual(L.tlPhasesAt(d, 'betray').map((x) => x.phase.kind), ['enemy']);
  assert.equal(L.tlRemovePhase(d, 'avi', 'mira', 'betray'), true);
  assert.equal(d.relationships[0].phases.length, 1);
  assert.equal(L.tlRemovePhase(d, 'mira', 'avi', 'meet1'), true);
  assert.equal(d.relationships.length, 0);
  assert.equal(L.tlRemovePhase(d, 'mira', 'avi', 'meet1'), false);
});

test('the circle: fixed, starts at the top, inside the box', () => {
  const p = L.tlCirclePos(5, 280, 236, 46);
  assert.equal(p.length, 5);
  assert.deepEqual(p[0], { x: 140, y: 46 });
  for (const q of p) assert.ok(q.x >= 46 && q.x <= 234 && q.y >= 26 && q.y <= 210, JSON.stringify(q));
  assert.deepEqual(L.tlCirclePos(5, 280, 236, 46), p, 'the same every time');
  assert.equal(new Set(p.map((q) => q.x + ',' + q.y)).size, 5);
});

test('deleting an event takes its phases and undo brings them back', () => {
  const d = data(), rec = L.tlDeleteEvent(d, 'betray');
  assert.equal(L.tlPhasesAt(d, 'betray').length, 0);
  L.tlRestoreEvent(d, rec);
  assert.deepEqual(L.tlPhasesAt(d, 'betray').map((x) => x.phase.kind), ['enemy']);
});
