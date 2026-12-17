'use strict';
// Timeline phase 5: event colors, the calendar, wiki underline colors.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L, fixture } = require('./load-plugin');   // the core modules; no plugin needed
const data = () => L.tlParse(fixture('timeline-sample.json')).data;
const placed = (d) => L.tlResolveAll(d.events).placed;
const ev = (d, id) => d.events.find((e) => e.id === id);

test('event color follows "color events by"', () => {
  const d = data(), e = ev(d, 'meet2');
  d.colors.colorBy = 'theme'; assert.equal(L.tlEventColor(d, e), null);
  d.colors.colorBy = 'char'; assert.equal(L.tlEventColor(d, e), L.tlColorOf(d, 'char', e.characters[0]));
  d.colors.colorBy = 'arc'; assert.equal(L.tlEventColor(d, e), L.tlColorOf(d, 'arc', e.arcs[0]));
  d.colors.colorBy = 'location'; assert.equal(L.tlEventColor(d, e), e.location ? L.tlColorOf(d, 'location', e.location) : null);
  d.colors.colorBy = 'own'; assert.equal(L.tlEventColor(d, e), null);
  d.colors.items['event:meet2'] = '#123456'; assert.equal(L.tlEventColor(d, e), '#123456');
  d.colors.items['event:meet2'] = 'javascript:1'; assert.equal(L.tlEventColor(d, e), null, 'not a hex color: ignored');
});

test('changing a character’s color recolors their events and track', () => {
  const d = data(); d.colors.colorBy = 'char';
  const mine = d.events.filter((e) => e.characters[0] === 'mira');
  assert.ok(mine.length > 1);
  d.colors.items['char:mira'] = '#abcdef';
  assert.ok(mine.every((e) => L.tlEventColor(d, e) === '#abcdef'));
  assert.equal(L.tlColorOf(d, 'char', 'mira'), '#abcdef', 'the track uses the same color');
  const other = d.events.find((e) => e.characters[0] && e.characters[0] !== 'mira');
  assert.notEqual(L.tlEventColor(d, other), '#abcdef');
});

test('an event with no character, arc or location takes the accent', () => {
  const d = data(), e = ev(d, 'meet2'); e.characters = []; e.arcs = []; e.location = null;
  for (const by of ['char', 'arc', 'location']) { d.colors.colorBy = by; assert.equal(L.tlEventColor(d, e), null, by); }
});

test('dots show the others beyond the first', () => {
  const d = data(), e = ev(d, 'meet2'); d.colors.colorBy = 'char';
  const dots = L.tlEventDots(d, e);
  assert.equal(dots.length, e.characters.length - 1);
  assert.equal(dots[0].color, L.tlColorOf(d, 'char', e.characters[1]));
  d.colors.colorBy = 'theme'; assert.deepEqual(L.tlEventDots(d, e), []);
});

test('the calendar is offered only when an event has a full date', () => {
  const d = data();
  assert.equal(L.tlHasFullDates(placed(d)), true);
  for (const e of d.events) e.date = { type: 'month', y: 2017, m: 3 };
  assert.equal(L.tlHasFullDates(placed(d)), false, 'month-only dates do not count');
  d.events[0].date = { type: 'day', y: 2017, m: 4, d: 12 };
  assert.equal(L.tlHasFullDates(placed(d)), true, 'it appears once one is added');
});

test('calendar months: grid, week start, strips', () => {
  const d = data(), p = placed(d), keys = L.tlCalKeys(p);
  assert.deepEqual(keys, keys.slice().sort((a, b) => a - b));
  const apr = 2017 * 12 + 3, m = L.tlCalMonth(p, apr, 1);
  assert.equal(m.title, 'April 2017');
  assert.deepEqual(m.dows, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.equal(m.cells.length % 7, 0);
  assert.equal(m.cells.filter(Boolean).length, 30);
  assert.equal(m.cells.findIndex(Boolean), 5, '1 April 2017 was a Saturday: five blank cells with Monday first');
  const sun = L.tlCalMonth(p, apr, 0);
  assert.deepEqual(sun.dows.slice(0, 2), ['Sun', 'Mon']);
  assert.equal(sun.cells.findIndex(Boolean), 6, 'and six with Sunday first');
  const day12 = m.cells.find((c) => c && c.day === 12);
  assert.ok(day12.items.some((x) => x.ev.id === 'meet2'), 'Second meeting sits on 12 April');
  const mar = L.tlCalMonth(p, 2017 * 12 + 2, 1);
  assert.ok(mar.monthOnly.some((x) => x.ev.id === 'meet1'), 'a month-only event goes in the strip');
  assert.ok(m.yearOnly.every((x) => x.r.prec === 'year'));
  assert.ok(L.tlCalMonth(p, 2016 * 12, 1).yearOnly.length >= 1, 'a year-only event is named under its year');
});

test('wiki underline colors', () => {
  assert.equal(L.wkCatColor('character'), L.WK_CAT_COLORS.character);
  assert.equal(L.wkCatColor(''), null, 'no category: the usual underline');
  const a = L.wkCatColor('spells');
  assert.match(a, /^#[0-9a-f]{6}$/);
  assert.equal(L.wkCatColor('spells'), a, 'a custom category keeps its color');
  assert.equal(new Set(Object.values(L.WK_CAT_COLORS)).size, 6);
});

// Story colors must stay visible on both themes. The stylesheet draws a color as chosen on dark themes and mixes in 26% black (in oklab)
// on light themes; this repeats that arithmetic and checks the palette against typical page backgrounds (WCAG 1.4.11: 3:1 for graphics).
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const hex = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
function toOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((c) => Math.min(1, Math.max(0, c)));
}
const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (x, y) => { const [hi, lo] = lum(x) > lum(y) ? [x, y] : [y, x]; return (lum(hi) + 0.05) / (lum(lo) + 0.05); };
const shown = (h, shift) => fromOklab(toOklab(hex(h)).map((v) => v * (1 - shift)));

test('story colors keep 3:1 contrast on light and dark pages', () => {
  const lightBgs = ['#ffffff', '#f6f6f6'].map(hex), darkBgs = ['#1e1e1e', '#262626'].map(hex);
  for (const [name, h] of L.TL_PALETTE) {
    for (const bg of lightBgs) assert.ok(contrast(shown(h, 0.26), bg) >= 3, name + ' on a light page: ' + contrast(shown(h, 0.26), bg).toFixed(2));
    for (const bg of darkBgs) assert.ok(contrast(hex(h), bg) >= 3, name + ' on a dark page: ' + contrast(hex(h), bg).toFixed(2));
  }
});
