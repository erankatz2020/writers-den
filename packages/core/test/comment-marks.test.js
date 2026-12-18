'use strict';
// Comment and task highlights as rules: no editor, no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { commentMarks, passageRegex } = require('../src/editor/comment-marks');

test('a passage is found by its words, whatever the spacing or line breaks between them', () => {
  const re = passageRegex('the  old\nhouse');
  assert.ok(re.test('by the old house.'));
  assert.ok(re.test('by the old\n   house.'));
  assert.equal(passageRegex('   '), null);
  assert.ok(passageRegex('a (b) [c] *d*').test('a (b) [c] *d*'), 'special characters are literal');
});

test('only this note\'s open comments and tasks are marked, each with its text as the tip', () => {
  const text = 'It was the old house. She left.';
  const list = [
    { path: 'a.md', kind: 'comment', passage: 'old house', text: 'Describe it' },
    { path: 'a.md', kind: 'task', passage: 'She left', text: 'Why?' },
    { path: 'a.md', kind: 'done', passage: 'It was', text: 'x' },
    { path: 'b.md', kind: 'comment', passage: 'old house', text: 'other note' },
    { path: 'a.md', kind: 'comment', passage: 'no longer there', text: 'gone' },
  ];
  assert.deepEqual(commentMarks(text, list, 'a.md').map((m) => [text.slice(m.from, m.to), m.cls, m.tip]), [
    ['old house', 'wr-cm-hl wr-cm-hl-comment', 'Comment\nDescribe it'],
    ['She left', 'wr-cm-hl wr-cm-hl-task', 'Task\nWhy?'],
  ]);
  assert.deepEqual(commentMarks(text, [], 'a.md'), []);
});
