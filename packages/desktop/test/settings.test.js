'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadSettings } = require('../src/settings');
const { sections } = require('../src/settings-window');

const load = async (saved) => (await loadSettings({ exists: async () => !!saved, read: async () => JSON.stringify(saved) })).get();

test('the bottom bar: Table is off to start, and what the writer chose is kept', async () => {
  assert.equal((await load(null)).bar.table, false);
  const s = await load({ bar: { zen: false, table: true } });
  assert.deepEqual([s.bar.zen, s.bar.table, s.bar.band], [false, true, true]);
});

test('every switch in Settings has a value to start with, and is there once', async () => {
  const s = await load(null), paths = sections({}).flatMap((x) => x.rows.map((r) => r.path).filter(Boolean));
  assert.equal(new Set(paths).size, paths.length);
  for (const p of paths) assert.notEqual(p.split('.').reduce((o, k) => o && o[k], s), undefined, p);
});
