'use strict';
// Events that last a while: an optional end date (a year, a month or a day) after the start.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin } = require('./load-plugin');
const L = loadPlugin();

const ev = (id, date, end, extra) => Object.assign({ id, title: id, date, end, characters: [], arcs: [], location: null, summary: '', note: null, chapter: null }, extra || {});
const one = (e) => new L.TlResolver([e]).resolve(e.id);

test('an event with an end stretches from its start to the end of its end date', () => {
  const r = one(ev('sg', { type: 'month', y: 2022, m: 3 }, { type: 'month', y: 2022, m: 6 }));
  assert.equal(r.placed, true);
  assert.equal(r.s, L.tlUTC(2022, 2, 1));
  assert.equal(r.e, L.tlUTC(2022, 3, 1), 'its own span stays the start month');
  assert.equal(r.until, L.tlUTC(2022, 6, 1), 'until the end of June');
  assert.equal(L.tlUntil(r), r.until);
  assert.equal(L.tlFormat(r), 'March 2022 – June 2022');
  assert.match(r.how, /until June 2022/);
});

test('an event without an end behaves exactly as before', () => {
  const r = one(ev('a', { type: 'day', y: 2020, m: 1, d: 5 }));
  assert.equal(r.until, undefined);
  assert.equal(L.tlUntil(r), r.e);
  assert.equal(L.tlFormat(r), '5 Jan 2020');
});

test('start and end can be as exact as you know, each on its own', () => {
  const r = one(ev('a', { type: 'day', y: 2022, m: 3, d: 14 }, { type: 'year', y: 2024 }));
  assert.equal(L.tlFormat(r), '14 Mar 2022 – 2024');
  assert.equal(r.until, L.tlUTC(2025, 0, 1));
});

test('an end before the start is left off and named', () => {
  const r = one(ev('a', { type: 'year', y: 2022 }, { type: 'month', y: 2021, m: 5 }));
  assert.equal(r.placed, true);
  assert.equal(r.until, undefined);
  assert.match(r.endIssue, /before the start/);
  assert.match(L.tlEndProblem({ type: 'year', y: 2022 }, { type: 'month', y: 2021, m: 5 }), /before the start/);
  assert.equal(L.tlEndProblem({ type: 'month', y: 2022, m: 3 }, { type: 'month', y: 2022, m: 6 }), '');
});

test('an end in the same month or year as the start stretches nothing', () => {
  const r = one(ev('a', { type: 'month', y: 2022, m: 3 }, { type: 'day', y: 2022, m: 3, d: 20 }));
  assert.equal(r.until, undefined);
  assert.equal(r.endIssue, undefined);
});

test('an end needs a year and cannot be relative', () => {
  assert.match(L.tlEndProblem(null, { type: 'month', m: 6 }), /needs a year/);
  assert.match(L.tlEndProblem(null, { type: 'rel', anchor: 'x', n: 1, unit: 'days' }), /cannot be relative/);
  assert.match(L.tlEndProblem(null, { type: 'day', y: 2021, m: 2, d: 30 }), /no day 30/);
  assert.equal(L.tlEndProblem(null, null), '');
  const r = one(ev('a', { type: 'year', y: 2020 }, { type: 'rel', anchor: 'x', n: 1, unit: 'days' }));
  assert.equal(r.until, undefined); assert.match(r.endIssue, /cannot be relative/);
});

test('with an end but no start, the event is placed at its end', () => {
  const r = one(ev('a', null, { type: 'month', y: 2022, m: 6 }));
  assert.equal(r.placed, true);
  assert.equal(r.onlyEnd, true);
  assert.equal(r.s, L.tlUTC(2022, 5, 1));
  assert.match(r.how, /no start date/);
  assert.equal(one(ev('b', null, { type: 'month', m: 6 })).placed, false, 'an end with no year places nothing');
});

test('a relative start can have an end, checked against where the start lands', () => {
  const rs = new L.TlResolver([ev('rob', { type: 'year', y: 2020 }), ev('run', { type: 'rel', anchor: 'rob', n: 2, unit: 'months' }, { type: 'year', y: 2021 }), ev('bad', { type: 'rel', anchor: 'rob', n: 3, unit: 'years' }, { type: 'year', y: 2021 })]);
  assert.equal(rs.resolve('run').until, L.tlUTC(2022, 0, 1));
  assert.match(rs.resolve('bad').endIssue, /before the start/);
});

test('events are still ordered by their start; the scale reaches the end of the last bar', () => {
  const all = L.tlResolveAll([ev('late', { type: 'year', y: 2023 }), ev('long', { type: 'year', y: 2020 }, { type: 'year', y: 2030 })]);
  assert.deepEqual(all.placed.map((x) => x.ev.id), ['long', 'late']);
  const sc = L.tlScale('years', all.placed, null);
  assert.equal(sc.e, L.tlUTC(2031, 0, 1));
});

test('ongoing: events still under way at a point in the story', () => {
  const all = L.tlResolveAll([ev('sg', { type: 'month', y: 2022, m: 3 }, { type: 'month', y: 2022, m: 6 }), ev('call', { type: 'day', y: 2022, m: 5, d: 1 }), ev('home', { type: 'day', y: 2022, m: 8, d: 1 })]);
  const at = (id) => L.tlOngoing(all.placed, all.placed.find((x) => x.ev.id === id).r.s).map((x) => x.ev.id);
  assert.deepEqual(at('call'), ['sg']);
  assert.deepEqual(at('home'), []);
});

test('the end date is kept when the file is read and written, and an old file reads as before', () => {
  const text = JSON.stringify({ version: 1, events: [{ id: 'sg', title: 'Singapore', date: { type: 'month', y: 2022, m: 3 }, end: { type: 'month', y: 2022, m: 6 } }, { id: 'x', title: 'X', date: { type: 'year', y: 2000 } }] });
  const { data } = L.tlParse(text);
  assert.deepEqual(data.events[0].end, { type: 'month', y: 2022, m: 6 });
  const back = JSON.parse(L.tlSerialize(data));
  assert.deepEqual(back.events[0].end, { type: 'month', y: 2022, m: 6 });
  assert.equal('end' in back.events[1], false, 'no end key appears on events without one');
});

test('packing gives a bar its whole length in its lane', () => {
  const items = [{ left: 0, w: 500 }, { left: 200 }];
  L.tlPack(items, 178, 10);
  assert.notEqual(items[0].lane, items[1].lane);
});

// ---- wiki notes ----
function fake(data, fm) {
  return {
    projectFolder: () => ({ path: 'Novel' }),
    app: { metadataCache: { getFileCache: () => ({ frontmatter: fm }) }, fileManager: { processFrontMatter: async (f, fn) => fn(fm) } },
    tlEdit: async (p, fn) => { fn(data); return true; },
  };
}
const note = { path: 'Novel/Wiki/Singapore.md', basename: 'Singapore' };

test('a new wiki event can carry an end date onto the timeline, and it can be changed and removed', async () => {
  const data = L.tlEmpty(), fm = { type: 'wiki' }, p = fake(data, fm), link = (o) => L.WritersDen.prototype.wikiLinkEvent.call(p, note, o);
  await link({ date: { type: 'month', y: 2022, m: 3 }, end: { type: 'month', y: 2022, m: 6 } });
  assert.deepEqual(data.events[0].end, { type: 'month', y: 2022, m: 6 });
  await link({ end: { type: 'year', y: 2023 } });
  assert.deepEqual(data.events[0].end, { type: 'year', y: 2023 });
  assert.deepEqual(data.events[0].date, { type: 'month', y: 2022, m: 3 }, 'changing the end leaves the start');
  await link({ date: { type: 'year', y: 2021 } });
  assert.deepEqual(data.events[0].end, { type: 'year', y: 2023 }, 'changing the start leaves the end');
  await link({ end: null });
  assert.equal('end' in data.events[0], false);
  assert.equal(data.events.length, 1);
});
