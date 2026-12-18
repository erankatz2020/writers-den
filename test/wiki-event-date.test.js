'use strict';
// Wiki event entries: the optional Day, Month and Year boxes, and linking a new event note to the timeline.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin } = require('./load-plugin');
const L = loadPlugin();

test('the boxes give a date at the precision that was filled in', () => {
  assert.equal(L.tlDateFromParts({}), null);
  assert.equal(L.tlDateFromParts({ d: null, m: NaN, y: undefined }), null);
  assert.deepEqual(L.tlDateFromParts({ y: 1999 }), { type: 'year', y: 1999 });
  assert.deepEqual(L.tlDateFromParts({ m: 3, y: 1999 }), { type: 'month', y: 1999, m: 3 });
  assert.deepEqual(L.tlDateFromParts({ d: 14, m: 3, y: 1999 }), { type: 'day', y: 1999, m: 3, d: 14 });
});

test('a date without a year is kept, and the timeline says it is not placed yet', () => {
  const d = L.tlDateFromParts({ d: 14, m: 3 });
  assert.deepEqual(d, { type: 'day', m: 3, d: 14 });
  assert.equal(L.tlPartsProblem(d), '');
  assert.match(L.tlDateProblem(d), /no year yet/);
  const r = new L.TlResolver([{ id: 'a', title: 'A', date: d }]).resolve('a');
  assert.equal(r.placed, false);
});

test('impossible dates are caught, with or without a year', () => {
  assert.match(L.tlPartsProblem({ type: 'day', y: 2001, m: 2, d: 29 }), /no day 29/);
  assert.equal(L.tlPartsProblem({ type: 'day', m: 2, d: 29 }), '', '29 February is fine when the year is not known');
  assert.match(L.tlPartsProblem({ type: 'day', m: 4, d: 31 }), /no day 31/);
});

test('a date goes back into the boxes; a relative date does not', () => {
  assert.deepEqual(L.tlPartsOfDate(null), { d: null, m: null, y: null });
  assert.deepEqual(L.tlPartsOfDate({ type: 'month', y: 2000, m: 5 }), { d: null, m: 5, y: 2000 });
  assert.deepEqual(L.tlPartsOfDate({ type: 'day', y: 2000, m: 5, d: 2 }), { d: 2, m: 5, y: 2000 });
  assert.equal(L.tlPartsOfDate({ type: 'rel', anchor: 'x', n: 1, unit: 'days' }), null);
});

test('blank templates count as none, and Windows line ends are fixed', () => {
  assert.equal(L.wkTemplateText('   \n '), '');
  assert.equal(L.wkTemplateText(undefined), '');
  assert.equal(L.wkTemplateText('a\r\nb'), 'a\nb\n');
});

test('the settings list a box for every built-in category, each of your own, and no category', () => {
  const keys = L.wkTemplateCats(['spells', 'event', '', 'spells']).map((x) => x[0]);
  assert.deepEqual(keys, ['character', 'location', 'event', 'object', 'group', 'term', 'spells', '']);
});
