'use strict';
// Timeline phase 2, the parts that need no screen: scales, ticks, lanes, vertical gaps, and adding and deleting events.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L, fixture } = require('./load-plugin');   // the core modules; no plugin needed

const data = () => L.tlParse(fixture('timeline-sample.json')).data;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const sampleAll = () => L.tlResolveAll(data().events);

test('Years and Months span the whole book, padded to whole years', () => {
  const all = sampleAll(), y = L.tlScale('years', all.placed, null), m = L.tlScale('months', all.placed, null);
  assert.deepEqual([iso(y.s), iso(y.e)], ['2016-01-01', '2019-01-01']);
  assert.deepEqual([iso(m.s), iso(m.e)], ['2016-01-01', '2019-01-01']);
  assert.equal(y.W, Math.round(1096 * 1)); assert.equal(m.W, Math.round(1096 * 2.7));
  assert.equal(y.x(y.s), 0); assert.equal(y.x(y.e), y.W);
});

test('an event ending exactly on New Year does not add an empty year', () => {
  const sc = L.tlScale('years', L.tlResolveAll([{ id: 'a', title: 'a', date: { type: 'year', y: 2020 } }]).placed, null);
  assert.deepEqual([iso(sc.s), iso(sc.e)], ['2020-01-01', '2021-01-01']);
});

test('Weeks and Days are centred on the selected event: 12 weeks or 24 days either side', () => {
  const all = sampleAll(), rob = all.placed.find((p) => p.ev.id === 'robbery').r;
  const w = L.tlScale('weeks', all.placed, rob), d = L.tlScale('days', all.placed, rob);
  assert.equal(w.ppd, 8); assert.equal(d.ppd, 30);
  assert.equal(w.W, 168 * 8); assert.equal(d.W, 48 * 30);
  const mid = (sc) => (sc.s + sc.e) / 2, c = (rob.s + rob.e) / 2;
  assert.ok(Math.abs(mid(w) - c) <= 864e5); assert.ok(Math.abs(mid(d) - c) <= 864e5);
  assert.ok(d.x(rob.s) > 0 && d.x(rob.e) < d.W);
});

test('with nothing selected, Weeks centres on the first event; with no events it still gives a scale', () => {
  const all = sampleAll(), w = L.tlScale('weeks', all.placed, null);
  const first = all.placed[0].r, c = (first.s + first.e) / 2;   // a whole-year span: its middle is what is centred
  assert.ok(c >= w.s && c < w.e);
  const none = L.tlScale('years', [], null, Date.UTC(2030, 5, 5));
  assert.deepEqual([iso(none.s), iso(none.e)], ['2030-01-01', '2031-01-01']);
});

test('ticks: Years has the year and quarter marks', () => {
  const sc = L.tlScale('years', sampleAll().placed, null), t = L.tlTicks(sc, 'years');
  assert.deepEqual(t.filter((k) => k.major).map((k) => k.label), ['2016', '2017', '2018', '2019']);
  assert.equal(t.length, 3 * 4 + 1);
  assert.equal(t[0].left, 0);
});

test('ticks: Months labels January with its year; Weeks start on the chosen weekday', () => {
  const sc = L.tlScale('months', sampleAll().placed, null), t = L.tlTicks(sc, 'months');
  assert.equal(t.length, 37); assert.equal(t[0].label, 'Jan 2016'); assert.equal(t[1].label, 'Feb'); assert.ok(t[0].major && !t[1].major);
  const w = L.tlScale('weeks', sampleAll().placed, null);
  assert.ok(L.tlTicks(w, 'weeks', 1).every((k) => new Date(k.t).getUTCDay() === 1));
  assert.ok(L.tlTicks(w, 'weeks', 0).every((k) => new Date(k.t).getUTCDay() === 0));
});

test('ticks: Days marks every day, with the month named on the 1st', () => {
  const d = L.tlScale('days', sampleAll().placed, sampleAll().placed.find((p) => p.ev.id === 'robbery').r), t = L.tlTicks(d, 'days');
  assert.equal(t.length, 48);
  assert.ok(t.some((k) => k.label === 'Aug 1'));
  assert.equal(t.find((k) => k.label === '14').left % 30, 15);   // a day's label sits in the middle of the day
});

test('cards pack into lanes so none overlap', () => {
  const items = [{ left: 0 }, { left: 50 }, { left: 100 }, { left: 190 }, { left: 200 }];
  const lanes = L.tlPack(items, 178, 10);
  assert.deepEqual(items.map((i) => i.lane), [0, 1, 2, 0, 3]);   // the card at 190 fits back in lane 0; the one at 200 finds every lane busy
  assert.equal(lanes, 4);
  assert.equal(L.tlPack([], 178, 10), 1);
  for (const a of items) for (const b of items) if (a !== b && a.lane === b.lane) assert.ok(a.left + 178 + 10 <= b.left || b.left + 178 + 10 <= a.left);
});

test('vertical gaps grow with the log of the days, and say so in words', () => {
  assert.equal(L.tlGapHeight(0), 0);
  const h = [1, 7, 30, 120, 365, 5000].map(L.tlGapHeight);
  for (let i = 1; i < h.length; i++) assert.ok(h[i] > h[i - 1] || h[i] === 120);
  assert.ok(h.every((x) => x <= 120));
  assert.ok(L.tlGapHeight(240) < 2 * L.tlGapHeight(30));   // log, not linear
  assert.deepEqual([1, 3, 20, 100, 240, 800].map((d) => L.tlHuman(d, true)), ['about 1 day', 'about 3 days', 'about 3 weeks', 'about 3 months', 'about 8 months', 'about 2 years']);
  assert.equal(L.tlHuman(1), '1 day');
});

test('Hebrew projects run right to left; mixed text goes by the larger script', () => {
  assert.equal(L.tlIsRtl(['השוד בבנק', 'מירה']), true);
  assert.equal(L.tlIsRtl(['The bank robbery']), false);
  assert.equal(L.tlIsRtl(['The bank', 'שוד']), false);
  assert.equal(L.tlIsRtl([]), false);
});

test('switching a date\'s type keeps the day or year it already had', () => {
  const rob = sampleAll().placed.find((p) => p.ev.id === 'robbery').r, others = ['arrest', 'meet1'];
  assert.deepEqual(L.tlConvertDate(null, rob, 'year', others), { type: 'year', y: 2017 });
  assert.deepEqual(L.tlConvertDate(null, rob, 'month', others), { type: 'month', y: 2017, m: 7 });
  assert.deepEqual(L.tlConvertDate(null, rob, 'day', others), { type: 'day', y: 2017, m: 7, d: 14 });
  assert.deepEqual(L.tlConvertDate(null, rob, 'rel', others), { type: 'rel', anchor: 'arrest', n: 1, unit: 'weeks' });
  const r = { type: 'rel', anchor: 'meet1', n: -2, unit: 'days' };
  assert.equal(L.tlConvertDate(r, rob, 'rel', others), r);   // already relative: left as it is
  assert.deepEqual(L.tlConvertDate(null, null, 'day', [], Date.UTC(2024, 1, 29)), { type: 'day', y: 2024, m: 2, d: 29 });
  assert.equal(L.tlDateProblem(L.tlConvertDate(null, rob, 'rel', [])), 'no anchor event');
});

test('a new event starts at the selected event\'s date, at its precision', () => {
  const at = (id) => sampleAll().placed.find((p) => p.ev.id === id).r;
  assert.deepEqual(L.tlDefaultDate(at('robbery')), { type: 'day', y: 2017, m: 7, d: 14 });
  assert.deepEqual(L.tlDefaultDate(at('levin')), { type: 'month', y: 2017, m: 11 });
  assert.deepEqual(L.tlDefaultDate(at('arrest')), { type: 'year', y: 2016 });
  assert.deepEqual(L.tlDefaultDate(at('betray')), { type: 'month', y: 2018, m: 3 });   // relative: its resolved precision
  assert.deepEqual(L.tlDefaultDate(null, Date.UTC(2025, 0, 9)), { type: 'day', y: 2025, m: 1, d: 9 });
});

test('adding events gives each a unique readable id', () => {
  const d = data(), a = L.tlAddEvent(d, { title: 'The bank robbery', date: { type: 'year', y: 2020 } });
  assert.equal(a.id, 'the-bank-robbery'); assert.equal(d.events.length, 11);
  const b = L.tlAddEvent(d, { title: 'The bank robbery', date: { type: 'year', y: 2021 } });
  assert.equal(b.id, 'the-bank-robbery-2');
  assert.deepEqual([b.characters, b.location, b.arcs, b.note, b.chapter, b.summary], [[], null, [], null, null, '']);
});

test('deleting an event cleans arcs and phases, counts dependents, and undo puts it all back', () => {
  const d = data();
  d.arcs.find((a) => a.id === 'robbery').order = ['meet2', 'robbery', 'split'];
  const before = JSON.stringify(d), rec = L.tlDeleteEvent(d, 'robbery');
  assert.equal(rec.dependents, 2);   // "Splitting the goods" and "Avi betrays Mira" are relative to it
  assert.ok(!d.events.some((e) => e.id === 'robbery'));
  assert.deepEqual(d.arcs.find((a) => a.id === 'robbery').order, ['meet2', 'split']);
  const left = L.tlResolveAll(d.events);
  assert.deepEqual(left.unplaced.map((u) => u.ev.id).sort(), ['betray', 'split']);
  const rec2 = L.tlDeleteEvent(d, 'betray');
  assert.equal(d.relationships[0].phases.length, 1);   // Mira and Avi's "enemies" phase started at the betrayal
  assert.equal(L.tlDeleteEvent(d, 'nope'), null);
  assert.ok(L.tlRestoreEvent(d, rec2)); assert.ok(L.tlRestoreEvent(d, rec));
  assert.equal(JSON.stringify(d), before);
  assert.equal(L.tlRestoreEvent(d, rec), false);   // not twice
});
