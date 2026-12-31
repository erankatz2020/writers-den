'use strict';
// Comment and task highlights as rules: no editor, no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseNotepad, serializeNotepad } = require('../src/logic/notepad');
const { commentMarks, findPassage, passageRegex, placeOf } = require('../src/editor/comment-marks');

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

const NAMES = '---\ndescription: Ann comes home\n---\nAnnoyed, Ann left. Ann said no. Then Ann said yes, and Ann slept.\nAnn said no.';
const nth = (text, word, n) => { let at = -1; for (let i = 0; i < n; i++) at = text.indexOf(word, at + 1); return at; };
// A comment on the n-th "word", after a trip through the Notepad file.
const commented = (text, word, n) => {
  const from = nth(text, word, n), m = parseNotepad('');
  m.comments.push({ path: 'a.md', date: '2026-01-01', kind: 'comment', passage: word, at: placeOf(text, from, from + word.length), text: 'who?' });
  return parseNotepad(serializeNotepad(m)).comments[0];
};

test('a comment on a name stays on the one that was picked, each of them', () => {
  for (let n = 3; n <= 7; n++) assert.equal(findPassage(NAMES, commented(NAMES, 'Ann', n)).from, nth(NAMES, 'Ann', n), 'number ' + n);
  const he = '\u05DE\u05D9\u05E8\u05D4 \u05D4\u05DC\u05DB\u05D4. \u05DE\u05D9\u05E8\u05D4 \u05D7\u05D6\u05E8\u05D4. \u05DE\u05D9\u05E8\u05D4 \u05D9\u05E9\u05E0\u05D4.', name = '\u05DE\u05D9\u05E8\u05D4';
  for (let n = 1; n <= 3; n++) assert.equal(findPassage(he, commented(he, name, n)).from, nth(he, name, n));
});

test('it stays there when text is added before it, next to it, or when the same words stand around another', () => {
  const c = commented(NAMES, 'Ann', 5);   // Then Ann said yes
  const more = NAMES.replace('Annoyed', 'Ann and Ann met. Annoyed');
  assert.equal(findPassage(more, c).from, more.indexOf('Ann said yes'));
  const near = NAMES.replace('Then Ann said yes', 'Then old Ann said yes');
  assert.equal(findPassage(near, c).from, near.indexOf('Ann said yes'));
  const twins = 'Ann said no.\nAnn said no.\nAnn said no.';
  assert.equal(findPassage(twins, commented(twins, 'Ann', 2)).from, 13);
});

test('a comment from before places were kept goes to the first whole word under the properties', () => {
  assert.equal(findPassage(NAMES, { passage: 'Ann' }).from, NAMES.indexOf('Ann left'));
  assert.equal(findPassage(NAMES, { passage: 'Bob' }), null);
  assert.equal(findPassage(NAMES, { passage: 'comes home' }).from, NAMES.indexOf('comes home'));
});

test('spaces picked along with the words do not change the place', () => {
  const at = NAMES.indexOf(' Ann said yes');
  assert.equal(placeOf(NAMES, at, at + 5), placeOf(NAMES, at + 1, at + 4));
  assert.equal(placeOf(NAMES, 5, 5), '');
});
