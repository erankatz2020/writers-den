'use strict';
// Timeline phase 4: colors, character tracks and arc beats.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L, fixture } = require('./load-plugin');   // the core modules; no plugin needed

const data = () => L.tlParse(fixture('timeline-sample.json')).data;
const placed = (d) => L.tlResolveAll(d.events).placed;

test('colors: an item’s own color, else the palette by its place in the list', () => {
  const d = data();
  assert.equal(L.tlColorOf(d, 'char', d.characters[0].id), L.TL_PALETTE[0][1]);
  assert.equal(L.tlColorOf(d, 'char', d.characters[1].id), L.TL_PALETTE[1][1]);
  assert.equal(L.tlColorOf(d, 'arc', d.arcs[2].id), L.TL_PALETTE[2][1]);
  d.colors.items['char:' + d.characters[0].id] = '#112233';
  assert.equal(L.tlColorOf(d, 'char', d.characters[0].id), '#112233');
  d.colors.items['char:' + d.characters[1].id] = 'red; background:url(x)';
  assert.equal(L.tlColorOf(d, 'char', d.characters[1].id), L.TL_PALETTE[1][1], 'anything that is not a hex color is ignored');
  assert.equal(L.tlColorOf(d, 'char', 'nobody'), L.TL_PALETTE[0][1]);
});

test('arc beats follow the arc’s order, then time', () => {
  const d = data(), p = placed(d);
  const time = L.tlArcBeats(d, 'robbery', p).map((x) => x.ev.id);
  assert.deepEqual(time, p.filter((x) => x.ev.arcs.includes('robbery')).map((x) => x.ev.id), 'no order: time order');
  assert.ok(time.length >= 3);
  const arc = d.arcs.find((a) => a.id === 'robbery');
  arc.order = [time[2], time[0]];
  const custom = L.tlArcBeats(d, 'robbery', p).map((x) => x.ev.id);
  assert.deepEqual(custom.slice(0, 2), [time[2], time[0]]);
  assert.deepEqual(custom.slice(2), time.filter((id) => id !== time[0] && id !== time[2]), 'events not in the order follow, by time');
  arc.order = ['gone', time[1]];
  assert.equal(L.tlArcBeats(d, 'robbery', p)[0].ev.id, time[1], 'ids that no longer exist are ignored');
  assert.deepEqual(L.tlArcBeats(d, 'nope', p), []);
});

test('even spacing: beats spread evenly whatever their dates', () => {
  const rs = placed(data()).slice(0, 5).map((x) => x.r);
  const f = L.tlArcFit(rs, 'even');
  assert.equal(f.sc, null);
  assert.equal(f.W, 1000);
  assert.deepEqual(f.xs, [100, 300, 500, 700, 900]);
  assert.deepEqual(L.tlArcFit([rs[0]], 'even').xs, [360], 'one beat sits in the middle');
  assert.equal(L.tlArcFit([], 'even').W, 720);
});

test('to-scale spacing: beats sit at their dates, in a fixed width', () => {
  const rs = placed(data()).filter((x) => x.ev.arcs.includes('robbery')).map((x) => x.r);
  const f = L.tlArcFit(rs, 'scale');
  assert.equal(f.W, 960);
  assert.ok(f.sc && f.sc.days > 0);
  assert.deepEqual(f.xs, f.xs.slice().sort((a, b) => a - b), 'dates in time order give left-to-right order');
  assert.ok(f.xs[0] > 0 && f.xs[f.xs.length - 1] < 960, 'room is left at both ends');
  const gap = (i) => f.xs[i + 1] - f.xs[i];
  assert.deepEqual(L.tlArcFit([rs[0]], 'scale').sc, null, 'one beat falls back to even');
  assert.ok(gap(0) > 0);
});

test('several arcs on one axis', () => {
  const d = data(), p = placed(d).filter((x) => x.ev.arcs.some((a) => a === 'robbery' || a === 'betrayal'));
  const sc = L.tlSpanFit(p.map((x) => x.r));
  assert.ok(sc.W >= 960 && sc.s < Math.min(...p.map((x) => x.r.s)) && sc.e > Math.max(...p.map((x) => x.r.e)));
  assert.equal(sc.x(sc.s), 0);
  assert.equal(L.tlTickMode(900), 'years'); assert.equal(L.tlTickMode(300), 'months'); assert.equal(L.tlTickMode(40), 'weeks');
});

test('a point sits mid-day, a span at its start', () => {
  const d = data(), p = placed(d), sc = L.tlScale('years', p, null, Date.UTC(2017, 5, 1));
  const day = p.find((x) => x.r.prec === 'day'), month = p.find((x) => x.r.prec === 'month');
  assert.equal(L.tlTrackX(day.r, sc), Math.round((sc.x(day.r.s) + sc.x(day.r.e)) / 2));
  assert.equal(L.tlTrackX(month.r, sc), sc.x(month.r.s));
});

test('first tracks: the characters with the most events', () => {
  const d = data(), top = L.tlDefaultTracks(d, 3), n = (id) => d.events.filter((e) => e.characters.includes(id)).length;
  assert.equal(top.length, 3);
  assert.ok(n(top[0]) >= n(top[1]) && n(top[1]) >= n(top[2]));
  assert.deepEqual(L.tlDefaultTracks({ characters: [{ id: 'a' }], events: [] }, 3), [], 'a character with no event is not offered');
  assert.equal(L.tlDefaultArc(d), 'robbery', 'the arc with the most events');
  assert.equal(L.tlDefaultArc({ arcs: [], events: [] }), null);
});
