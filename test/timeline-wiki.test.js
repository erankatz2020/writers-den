'use strict';
// Timeline phase 3: how events, notes and chapters follow renames and deletes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L, fixture } = require('./load-plugin');   // the core modules; no plugin needed

const data = () => {
  const d = L.tlParse(fixture('timeline-sample.json')).data;
  d.events[0].note = 'Novel/Wiki/Heist.md';      // "The bank robbery" or whichever comes first
  d.events[0].title = 'Heist';
  d.events[1].chapter = 'Novel/Chapter 1.md';
  d.characters[0].note = 'Novel/Wiki/Mira.md'; d.characters[0].name = 'Mira';
  d.locations[0].note = 'Novel/Wiki/Cafe.md';
  return d;
};

test('note names drop characters a file name or link cannot hold', () => {
  assert.equal(L.tlNoteName('The bank robbery'), 'The bank robbery');
  assert.equal(L.tlNoteName('Who? What: why/how'), 'Who What why how');
  assert.equal(L.tlNoteName('A [B] #c ^d | e'), 'A B c d e');
  assert.equal(L.tlNoteName('  '), 'Untitled event');
  assert.equal(L.tlNoteName('...hidden'), 'hidden');
  assert.equal(L.tlNoteName('הפריצה לכספת'), 'הפריצה לכספת');
});

test('renaming an event note gives its event the new title, and the path follows', () => {
  const d = data(), id = d.events[0].id;
  assert.ok(L.tlRemapPath(d, 'Novel/Wiki/Heist.md', 'Novel/Wiki/The big heist.md', true));
  assert.equal(d.events[0].note, 'Novel/Wiki/The big heist.md');
  assert.equal(d.events[0].title, 'The big heist');
  assert.equal(d.events[0].id, id, 'the id never changes');
});

test('moving a note to another folder keeps the title', () => {
  const d = data();
  L.tlRemapPath(d, 'Novel/Wiki/Heist.md', 'Novel/Archive/Heist.md', true);
  assert.deepEqual([d.events[0].note, d.events[0].title], ['Novel/Archive/Heist.md', 'Heist']);
});

test('a title that is the note name apart from forbidden characters is not rewritten', () => {
  const d = data(); d.events[0].title = 'Heist: part 1';
  L.tlRemapPath(d, 'Novel/Wiki/Heist.md', 'Novel/Wiki/Heist part 1.md', true);
  assert.equal(d.events[0].title, 'Heist: part 1');
});

test('renaming a person’s note renames them only if they were named after it', () => {
  const d = data();
  L.tlRemapPath(d, 'Novel/Wiki/Mira.md', 'Novel/Wiki/Mira Shalev.md', true);
  assert.deepEqual([d.characters[0].note, d.characters[0].name], ['Novel/Wiki/Mira Shalev.md', 'Mira Shalev']);
  const e = data(); e.characters[0].name = 'The planner';
  L.tlRemapPath(e, 'Novel/Wiki/Mira.md', 'Novel/Wiki/Mira Shalev.md', true);
  assert.equal(e.characters[0].name, 'The planner');
});

test('renaming a folder (the project or the Wiki) moves every path under it', () => {
  const d = data();
  assert.ok(L.tlRemapPath(d, 'Novel', 'Book', false));
  assert.deepEqual([d.events[0].note, d.events[1].chapter, d.characters[0].note, d.locations[0].note],
    ['Book/Wiki/Heist.md', 'Book/Chapter 1.md', 'Book/Wiki/Mira.md', 'Book/Wiki/Cafe.md']);
  assert.equal(d.events[0].title, 'Heist');
  assert.equal(L.tlRemapPath(d, 'Novel', 'Elsewhere', false), false, 'nothing left under the old name');
});

test('a path that only starts with the same letters is left alone', () => {
  const d = data();
  assert.equal(L.tlRemapPath(d, 'Novel/Wiki/Heis', 'x', false), false);
  assert.equal(d.events[0].note, 'Novel/Wiki/Heist.md');
});

test('deleting a note leaves the event, with no note', () => {
  const d = data(), n = d.events.length;
  assert.ok(L.tlForgetPath(d, 'Novel/Wiki/Heist.md'));
  assert.equal(d.events.length, n);
  assert.deepEqual([d.events[0].note, d.events[0].title], [null, 'Heist']);
  assert.equal(L.tlForgetPath(d, 'Novel/Wiki/Heist.md'), false);
});

test('deleting a chapter or a whole folder unlinks what was in it', () => {
  const d = data();
  L.tlForgetPath(d, 'Novel/Chapter 1.md'); assert.equal(d.events[1].chapter, null);
  L.tlForgetPath(d, 'Novel/Wiki'); assert.deepEqual([d.events[0].note, d.characters[0].note, d.locations[0].note], [null, null, null]);
});

test('chapter links, for the Shelf’s clock mark', () => {
  const d = data(); d.events[2].chapter = 'Novel/Chapter 1.md';
  const m = L.tlChapterLinks(d);
  assert.deepEqual([...m.keys()], ['Novel/Chapter 1.md']);
  assert.equal(m.get('Novel/Chapter 1.md'), d.events[1].id, 'the first event linking a chapter wins');
});

test('a parsed timeline keeps note and chapter paths', () => {
  const d = data(), back = L.tlParse(L.tlSerialize(d)).data;
  assert.deepEqual([back.events[0].note, back.events[1].chapter], ['Novel/Wiki/Heist.md', 'Novel/Chapter 1.md']);
});
