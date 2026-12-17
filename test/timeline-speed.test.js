'use strict';
// The spec's target: 500 events and 20 characters, worked out in under 100 ms. This times the work that is not drawing:
// placing every date (many of them relative), the scales and ticks, packing the cards into lanes, and the track positions.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L } = require('./load-plugin');   // the core modules; no plugin needed

function big(n, nChars) {
  const events = [], chars = [];
  for (let c = 0; c < nChars; c++) chars.push({ id: 'c' + c, name: 'Char ' + c });
  for (let i = 0; i < n; i++) {
    const k = i % 4;
    const date = k === 0 ? { type: 'day', y: 2016 + (i % 7), m: 1 + (i % 12), d: 1 + (i % 27) }
      : k === 1 ? { type: 'month', y: 2016 + (i % 7), m: 1 + (i % 12) }
        : k === 2 ? { type: 'year', y: 2016 + (i % 7) }
          : { type: 'rel', anchor: 'e' + (i - 1), n: (i % 9) + 1, unit: ['days', 'weeks', 'months', 'years'][i % 4], dir: 'after' };
    events.push({ id: 'e' + i, title: 'Event ' + i, date, characters: ['c' + (i % nChars), 'c' + ((i + 3) % nChars)], location: null, arcs: [], summary: '', note: null, chapter: null });
  }
  return { events, chars };
}

test('500 events and 20 characters: dates, scale, ticks and lanes come out in under 100 ms', () => {
  const { events } = big(500, 20);
  let best = Infinity, all, lanes = 0;
  for (let run = 0; run < 5; run++) {
    const t0 = process.hrtime.bigint();
    all = L.tlResolveAll(events);
    const sc = L.tlScale('months', all.placed, null);
    L.tlTicks(sc, 'months', 1);
    const items = all.placed.map((p) => ({ left: sc.x(p.r.s) }));
    lanes = L.tlPack(items, 120, 6);
    for (const p of all.placed) L.tlTrackX(p.r, sc);
    best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6);
  }
  assert.ok(all.placed.length + all.unplaced.length === 500, 'every event is placed or listed as unplaced');
  assert.ok(all.placed.length > 400 && lanes > 1, 'most events are placed and need several lanes (' + all.placed.length + ', ' + lanes + ')');
  assert.ok(best < 100, 'took ' + best.toFixed(1) + ' ms');
});
