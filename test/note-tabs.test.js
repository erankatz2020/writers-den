'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tabOf, closeDeleted } = require('../src/note-tabs');

function workspace() {
  const ws = { leftSplit: {}, rightSplit: {}, rootSplit: {}, leaves: [], log: [], iterateAllLeaves(fn) { ws.leaves.forEach(fn); } };
  const add = (name, view, state, root = ws.rootSplit) => { const l = { name, view, getRoot: () => root, getViewState: () => ({ state }), detach: () => { ws.log.push('close ' + name); ws.leaves = ws.leaves.filter((x) => x !== l); } }; ws.leaves.push(l); return l; };
  return { ws, add };
}
const note = (file, log, name) => ({ file, save: async () => { log.push('save ' + name); } });

test('a deleted chapter’s tabs are saved and closed; other tabs and the sidebars stay', async () => {
  const { ws, add } = workspace(), two = { path: 'P/_trash/Two.md' }, one = { path: 'P/Chapters/One.md' };
  add('two', note(two, ws.log, 'two'), {});
  add('one', note(one, ws.log, 'one'), {});
  add('sleeping', {}, { file: 'P/Chapters/Two.md' });   // not loaded yet: it still has the old path
  add('backlinks', { file: two }, {}, ws.rightSplit);
  add('home', {}, { project: 'P' });
  await closeDeleted(ws, two, 'P/Chapters/Two.md');
  assert.deepEqual(ws.log, ['save two', 'close two', 'close sleeping']);
  assert.deepEqual(ws.leaves.map((l) => l.name), ['one', 'backlinks', 'home']);
});

test('a rename, a move inside the trash and a restore close nothing; a deleted folder closes what was in it', async () => {
  const { ws, add } = workspace(), f = { path: 'P/_trash/Part/Two.md' };
  add('two', note(f, ws.log, 'two'), {});
  await closeDeleted(ws, { path: 'P/Chapters/New.md' }, 'P/Chapters/Two.md');
  await closeDeleted(ws, f, 'P/_trash/Two.md');
  await closeDeleted(ws, { path: 'P/Chapters/Two.md' }, 'P/_trash/Two.md');
  assert.deepEqual(ws.log, []);
  await closeDeleted(ws, { path: 'P/_trash/Part' }, 'P/Part');
  assert.deepEqual(ws.log, ['save two', 'close two']);
});

test('the tab a note is open in is found, not the sidebar that follows it', () => {
  const { ws, add } = workspace(), f = { path: 'P/One.md' };
  add('backlinks', { file: f }, {}, ws.rightSplit);
  assert.equal(tabOf(ws, f), null);
  const tab = add('one', { file: f }, {});
  assert.equal(tabOf(ws, f), tab);
});
