'use strict';
// The writing modes' decisions as rules: no editor, no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldCenter, hemKeyLocked, hemInputLocked } = require('../src/editor/writing-modes');

const TW = { active: true, typewriter: true, changed: true, moved: false, hasFocus: true, paneTw: true, pointer: false };

test('typewriter scrolling moves the page for typing and arrow keys, in a focused Den pane, not for a click', () => {
  assert.equal(shouldCenter(TW), true);
  assert.equal(shouldCenter(Object.assign({}, TW, { changed: false, moved: true })), true);
  assert.equal(shouldCenter(Object.assign({}, TW, { pointer: true })), false, 'a mouse click should not yank the page');
  for (const off of [{ active: false }, { typewriter: false }, { changed: false }, { hasFocus: false }, { paneTw: false }]) {
    assert.equal(shouldCenter(Object.assign({}, TW, off)), false, JSON.stringify(off));
  }
});

const ALL = { backspace: true, undo: true, cut: true, paste: true, selectAll: true, nav: true };
const NONE = { backspace: false, undo: false, cut: false, paste: false, selectAll: false, nav: false };
const key = (k, mods) => Object.assign({ key: k, metaKey: false, ctrlKey: false }, mods);

test('Hemingway locks only the keys its settings name', () => {
  assert.equal(hemKeyLocked(key('Backspace'), ALL), true);
  assert.equal(hemKeyLocked(key('Delete'), ALL), true);
  assert.equal(hemKeyLocked(key('h', { ctrlKey: true }), ALL), true, 'Ctrl+H deletes on a Mac');
  assert.equal(hemKeyLocked(key('z', { metaKey: true }), ALL), true);
  assert.equal(hemKeyLocked(key('Y', { ctrlKey: true }), ALL), true);
  assert.equal(hemKeyLocked(key('x', { metaKey: true }), ALL), true);
  assert.equal(hemKeyLocked(key('v', { metaKey: true }), ALL), true);
  assert.equal(hemKeyLocked(key('a', { metaKey: true }), ALL), true);
  assert.equal(hemKeyLocked(key('a', { ctrlKey: true }), ALL), true, 'Ctrl+A moves to the line start (nav)');
  assert.equal(hemKeyLocked(key('a', { ctrlKey: true }), Object.assign({}, NONE, { selectAll: true })), false, 'Ctrl+A is not select-all');
  assert.equal(hemKeyLocked(key('ArrowLeft'), ALL), true);
  assert.equal(hemKeyLocked(key('PageUp'), ALL), true);
  assert.equal(hemKeyLocked(key('e'), ALL), false, 'plain letters always type');
  assert.equal(hemKeyLocked(key('Enter'), ALL), false);
  for (const k of [key('Backspace'), key('z', { metaKey: true }), key('ArrowUp'), key('v', { metaKey: true })]) assert.equal(hemKeyLocked(k, NONE), false);
});

test('Hemingway locks the edits behind those keys (menu, drag, dictation) too', () => {
  assert.equal(hemInputLocked('deleteContentBackward', ALL), true);
  assert.equal(hemInputLocked('deleteByCut', ALL), true);
  assert.equal(hemInputLocked('deleteByCut', Object.assign({}, NONE, { backspace: true })), false, 'cut follows the cut setting');
  assert.equal(hemInputLocked('historyUndo', ALL), true);
  assert.equal(hemInputLocked('historyRedo', ALL), true);
  assert.equal(hemInputLocked('insertFromPaste', ALL), true);
  assert.equal(hemInputLocked('insertText', ALL), false);
  assert.equal(hemInputLocked(undefined, ALL), false);
  assert.equal(hemInputLocked('deleteContentBackward', NONE), false);
});
