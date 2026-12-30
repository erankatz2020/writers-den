'use strict';
// Timeline phase 1: _timeline.json reading and writing, the four date types, relative resolution, and the Unplaced tray.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L, fixture } = require('./core');   // the core modules; no plugin needed

const sample = () => JSON.parse(fixture('timeline-sample.json'));
const day = (y, m, d) => ({ type: 'day', y, m, d });
const ev = (id, date, title) => ({ id, title: title || id, date, characters: [], location: null, arcs: [], summary: '', note: null, chapter: null });
const rel = (anchor, n, unit) => ({ type: 'rel', anchor, n, unit });
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const resolveOf = (events) => { const r = new L.TlResolver(events); return (id) => r.resolve(id); };

test('the sample\'s ten events resolve as in the Dates table', () => {
  const at = resolveOf(sample().events), got = (id) => { const r = at(id); return [r.prec, iso(r.s), iso(r.e), r.how]; };
  assert.deepEqual(got('arrest'), ['year', '2016-01-01', '2017-01-01', '2016']);
  assert.deepEqual(got('meet1'), ['month', '2017-03-01', '2017-04-01', 'March 2017']);
  assert.deepEqual(got('meet2'), ['day', '2017-04-12', '2017-04-13', '12 Apr 2017']);
  assert.deepEqual(got('robbery'), ['day', '2017-07-14', '2017-07-15', '14 Jul 2017']);
  assert.deepEqual(got('levin'), ['month', '2017-11-01', '2017-12-01', 'November 2017']);
  assert.deepEqual(got('dana'), ['day', '2017-04-26', '2017-04-27', '2 weeks after Second meeting at the café (12 Apr 2017), so 26 Apr 2017']);
  assert.deepEqual(got('split'), ['day', '2017-07-17', '2017-07-18', '3 days after The bank robbery (14 Jul 2017), so 17 Jul 2017']);
});

test('"8 months after The robbery" is March 2018, and says how it got there', () => {
  const r = resolveOf(sample().events)('betray');
  assert.equal(r.prec, 'month');
  assert.equal(iso(r.s), '2018-03-01'); assert.equal(iso(r.e), '2018-04-01');
  assert.equal(r.how, '8 months after The bank robbery (14 Jul 2017), so March 2018');
});

test('sorting: start, then day before month before year, then title', () => {
  const evs = [ev('y', { type: 'year', y: 2020 }, 'Zed'), ev('m', { type: 'month', y: 2020, m: 1 }, 'Beta'), ev('d2', day(2020, 1, 1), 'Beta'), ev('d1', day(2020, 1, 1), 'Alpha'), ev('early', day(2019, 12, 31))];
  assert.deepEqual(L.tlResolveAll(evs).placed.map((p) => p.ev.id), ['early', 'd1', 'd2', 'm', 'y']);
  assert.deepEqual(L.tlResolveAll(sample().events).placed.map((p) => p.ev.id), ['arrest', 'meet1', 'meet2', 'dana', 'rehearsal', 'robbery', 'split', 'levin', 'betray', 'reckon']);
});

test('days and weeks keep the anchor\'s precision; months and years make spans', () => {
  const at = resolveOf([
    ev('m', { type: 'month', y: 2017, m: 3 }), ev('y', { type: 'year', y: 2016 }), ev('d', day(2017, 1, 31)),
    ev('m10', rel('m', 10, 'days')), ev('m40', rel('m', 40, 'days')), ev('y400', rel('y', 400, 'days')),
    ev('d1m', rel('d', 1, 'months')), ev('d2y', rel('d', 2, 'years')), ev('y1m', rel('y', 14, 'months')),
  ]);
  assert.deepEqual([at('m10').prec, iso(at('m10').s)], ['month', '2017-03-01']);   // 11 Mar is still March
  assert.deepEqual([at('m40').prec, iso(at('m40').s)], ['month', '2017-04-01']);   // 11 Apr: the month it lands in
  assert.deepEqual([at('y400').prec, iso(at('y400').s)], ['year', '2017-01-01']);
  assert.deepEqual([at('d1m').prec, iso(at('d1m').s), iso(at('d1m').e)], ['month', '2017-02-01', '2017-03-01']);   // 31 Jan + 1 month: Feb, not "31 Feb"
  assert.deepEqual([at('d2y').prec, iso(at('d2y').s), iso(at('d2y').e)], ['year', '2019-01-01', '2020-01-01']);
  assert.deepEqual([at('y1m').prec, iso(at('y1m').s)], ['month', '2017-03-01']);
});

test('negative offsets count back, across month and year ends', () => {
  const at = resolveOf([ev('a', day(2017, 3, 2)), ev('w', rel('a', -3, 'weeks')), ev('mo', rel('a', -3, 'months')), ev('yr', rel('a', -1, 'years')), ev('one', rel('a', -1, 'days'))]);
  assert.equal(iso(at('w').s), '2017-02-09');
  assert.equal(iso(at('mo').s), '2016-12-01');
  assert.equal(iso(at('yr').s), '2016-01-01');
  assert.equal(at('w').how, '3 weeks before a (2 Mar 2017), so 9 Feb 2017');
  assert.equal(at('one').how, '1 day before a (2 Mar 2017), so 1 Mar 2017');
});

test('a relative date may hang off another relative date, and leap years are right', () => {
  const at = resolveOf([ev('a', day(2020, 2, 28)), ev('b', rel('a', 1, 'days')), ev('c', rel('b', 1, 'days')), ev('d', rel('c', 1, 'days'))]);
  assert.deepEqual(['b', 'c', 'd'].map((k) => iso(at(k).s)), ['2020-02-29', '2020-03-01', '2020-03-02']);
  assert.equal(L.tlDateProblem(day(2020, 2, 29)), '');
  assert.match(L.tlDateProblem(day(2021, 2, 29)), /no day 29/);
});

test('a cycle leaves its events unplaced, with the reason; the rest still place', () => {
  const evs = [ev('a', rel('b', 1, 'days'), 'Alpha'), ev('b', rel('a', 1, 'days'), 'Beta'), ev('c', rel('a', 1, 'days'), 'Gamma'), ev('ok', day(2020, 1, 1)), ev('self', rel('self', 1, 'days'))];
  const all = L.tlResolveAll(evs);
  assert.deepEqual(all.placed.map((p) => p.ev.id), ['ok']);
  const why = Object.fromEntries(all.unplaced.map((u) => [u.ev.id, u.reason]));
  assert.deepEqual(Object.keys(why).sort(), ['a', 'b', 'c', 'self']);
  assert.match(why.a, /cycle: “Alpha” after “Beta” after “Alpha”/);
  assert.match(why.b, /cycle/);
  assert.match(why.self, /cycle/);
  assert.match(why.c, /anchor “Alpha” is not placed/);   // not in the cycle, just stuck behind it
});

test('a missing anchor, or a malformed date, is unplaced rather than an error', () => {
  const all = L.tlResolveAll([ev('lost', rel('gone', 1, 'days')), ev('bad', { type: 'month', y: 2017, m: 13 }), ev('none', null), ev('unit', rel('bad', 1, 'fortnights')), ev('nan', rel('bad', 1.5, 'days'))]);
  assert.equal(all.placed.length, 0);
  const why = Object.fromEntries(all.unplaced.map((u) => [u.ev.id, u.reason]));
  assert.match(why.lost, /does not exist/);
  assert.match(why.bad, /1 to 12/);
  assert.match(why.none, /no date/);
  assert.match(why.unit, /unit/);
  assert.match(why.nan, /whole number/);
});

test('changing an anchor moves everything that depends on it, and only that', () => {
  const evs = sample().events, r = new L.TlResolver(evs);
  for (const e of evs) r.resolve(e.id);
  const unrelated = r.resolve('rehearsal');
  assert.ok(r.cache.has('rehearsal'));
  r.update(Object.assign({}, evs.find((e) => e.id === 'robbery'), { date: day(2017, 8, 1) }));
  assert.ok(r.cache.has('rehearsal') && r.resolve('rehearsal') === unrelated);   // untouched, not recomputed
  assert.ok(!r.cache.has('split') && !r.cache.has('betray'));                    // dependents forgotten
  assert.equal(iso(r.resolve('split').s), '2017-08-04');
  assert.equal(iso(r.resolve('betray').s), '2018-04-01');
  r.remove('robbery');
  assert.match(r.resolve('split').reason, /does not exist/);
});

test('a resolved chain stays fast: 500 events in a line', () => {
  const evs = [ev('e0', day(2000, 1, 1))];
  for (let i = 1; i < 500; i++) evs.push(ev('e' + i, rel('e' + (i - 1), 1, 'weeks')));
  evs.reverse();
  // The best of five: one run can be held up by a busy computer, as GitHub's Macs are; slow code is slow every time.
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const t0 = process.hrtime.bigint();
    const all = L.tlResolveAll(evs);
    best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6);
    assert.equal(all.placed.length, 500);
  }
  assert.ok(best < 100, best + ' ms');
});

test('years below 100 and far-off years are kept as written', () => {
  const at = resolveOf([ev('a', { type: 'year', y: 33 }), ev('b', day(1, 1, 1))]);
  assert.equal(new Date(at('a').s).getUTCFullYear(), 33);
  assert.equal(L.tlFormat(at('a')), '33');
  assert.equal(new Date(at('b').s).getUTCFullYear(), 1);
});

test('slugs: readable, never reused, any script', () => {
  assert.equal(L.tlSlug('The bank robbery', []), 'the-bank-robbery');
  assert.equal(L.tlSlug('The bank robbery', ['the-bank-robbery']), 'the-bank-robbery-2');
  assert.equal(L.tlSlug('The bank robbery', new Set(['the-bank-robbery', 'the-bank-robbery-2'])), 'the-bank-robbery-3');
  assert.equal(L.tlSlug('השוד בבנק', []), 'השוד-בבנק');
  assert.equal(L.tlSlug('  !!! ', []), 'event');
});

test('reading: an empty or missing file is an empty timeline; the sample round-trips unchanged', () => {
  for (const t of [null, '', '  \n']) { const r = L.tlParse(t); assert.equal(r.error, ''); assert.deepEqual(r.data, L.tlEmpty()); }
  const text = fixture('timeline-sample.json'), r = L.tlParse(text);
  assert.equal(r.error, ''); assert.equal(r.readOnly, false);
  assert.equal(L.tlSerialize(r.data), text);
  assert.equal(L.tlParse(L.tlSerialize(r.data)).data.events.length, 10);
});

test('reading: damaged data is repaired in memory, unknown fields survive', () => {
  const r = L.tlParse(JSON.stringify({ version: 1, future: { x: 1 }, events: [{ id: 'a', title: 5, date: day(2020, 1, 1), characters: ['x', 'x', 7], extra: 'keep' }, { id: 'a' }, { title: 'no id' }, null], colors: { colorBy: 'rainbow', items: [] }, view: { tab: 'arcs', chars: 'mira' }, relationships: [{ a: 'x', b: 'y', phases: [{ from: 'a', kind: 'frenemy' }, {}] }, 5] }));
  assert.equal(r.error, '');
  assert.deepEqual(r.data.future, { x: 1 });
  assert.equal(r.data.events.length, 1);
  assert.deepEqual([r.data.events[0].title, r.data.events[0].characters, r.data.events[0].extra, r.data.events[0].location], ['', ['x'], 'keep', null]);
  assert.deepEqual([r.data.colors.colorBy, r.data.colors.items], ['char', {}]);
  assert.deepEqual([r.data.view.tab, r.data.view.chars, r.data.view.res], ['arcs', [], 'years']);
  assert.deepEqual(r.data.relationships.length === 1 && r.data.relationships[0].phases, [{ from: 'a', kind: 'other', label: '' }]);
});

test('reading: broken JSON gives no data and an error, so it is never overwritten', () => {
  for (const t of ['{ "events": [', '[]', '"text"', '12']) { const r = L.tlParse(t); assert.equal(r.data, null); assert.ok(r.error); }
});

test('reading: a file from a newer version is read-only', () => {
  const r = L.tlParse(JSON.stringify({ version: 2, events: [] }));
  assert.equal(r.readOnly, true); assert.equal(r.error, ''); assert.equal(r.data.version, 2);
});

test('the file is _timeline.json, beside _project.md', () => { assert.equal(L.TL_FILE, '_timeline.json'); });
