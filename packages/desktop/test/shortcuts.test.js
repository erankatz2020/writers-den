'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { SHORTCUTS, keysFor, fromEvent, refusal, pretty } = require('../src/shortcuts');
const { sections } = require('../src/settings-window');
const { loadSettings } = require('../src/settings');

test('a key press reads the same on any keyboard layout', () => {
  assert.strictEqual(fromEvent({ code: 'KeyB', key: 'נ', metaKey: true }, true), 'CmdOrCtrl+B');
  assert.strictEqual(fromEvent({ code: 'Backslash', ctrlKey: true, shiftKey: true }, false), 'Shift+CmdOrCtrl+\\');
  assert.strictEqual(fromEvent({ code: 'KeyB' }, true), '');
  assert.strictEqual(fromEvent({ code: 'MetaLeft', metaKey: true }, true), '');
  assert.strictEqual(pretty('Shift+CmdOrCtrl+H', true), '⇧⌘H');
  assert.strictEqual(pretty('Shift+CmdOrCtrl+H', false), 'Shift+Ctrl+H');
});

test('shortcuts start apart, keep what the writer saved, and refuse what is taken', () => {
  const used = SHORTCUTS.map((s) => s.keys).filter(Boolean);
  assert.strictEqual(new Set(used).size, used.length);
  for (const s of SHORTCUTS) assert.strictEqual(refusal(s.keys || 'CmdOrCtrl+J', s.id, {}), '', s.id);
  assert.strictEqual(keysFor({ bold: 'Alt+B', find: '' }).bold, 'Alt+B');
  assert.strictEqual(keysFor({ find: '' }).find, '');
  assert.match(refusal('CmdOrCtrl+I', 'bold', {}), /Italic/);
  assert.match(refusal('CmdOrCtrl+C', 'bold', {}), /already uses/);
});

test('every setting in the window has a starting value', async () => {
  const settings = await loadSettings({ exists: async () => false });
  const all = sections({ folderName: 'Books', changeFolder() {}, sources() {} });
  for (const section of all) for (const row of section.rows) {
    if (!row.path) continue;
    const value = row.path.split('.').reduce((o, k) => o && o[k], settings.get());
    assert.notStrictEqual(value, undefined, row.path);
  }
});
