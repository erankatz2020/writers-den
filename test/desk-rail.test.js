'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CORE: W } = require('./load-plugin');   // the core modules; no plugin needed

test('the project page rail runs Outline, Organizer, Wiki, Timeline, Corkboard, Manuscript', () => {
  assert.deepEqual(W.DESK_RAIL.map((r) => r[2]), ['Outline', 'Organizer', 'Wiki', 'Timeline', 'Corkboard', 'Manuscript']);
});

test('every rail button has an icon and a tooltip', () => {
  for (const [key, icon, label, tip] of W.DESK_RAIL) {
    assert.ok(key && icon && label && tip, 'missing field on ' + key);
  }
});
