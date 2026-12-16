'use strict';
// Project home contents: chapters follow their `chapter` property, not the order of their file names.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin } = require('./load-plugin');
const L = loadPlugin();

test('a chapter number is read from the chapter property', () => {
  assert.equal(L.chNumber({ chapter: 16 }), 16);
  assert.equal(L.chNumber({ chapter: '7' }), 7);
  assert.equal(L.chNumber({ chapter: ' 3 ' }), 3);
  assert.equal(L.chNumber({ chapter: 2.5 }), 2.5);
  assert.equal(L.chNumber({}), null);
  assert.equal(L.chNumber(null), null);
  assert.equal(L.chNumber({ chapter: '' }), null);
  assert.equal(L.chNumber({ chapter: 'one' }), null);
  assert.equal(L.chNumber({ chapter: true }), null);
});

test('numbered chapters come in number order, whatever their file names', () => {
  // the Shelf order with no _order.md in the Chapters folder: names, A to Z
  const shelf = [
    ['01 World\'s Okayest Therapist', 1], ['02 Your Tag Is Showing', 2], ['A Lie with a Nicer Haircut', 9],
    ['Burn Notice', 16], ['He Took the Cat', 5], ['Last Bite, for the Record', 8], ['Spin Cycle', 12],
  ].map(([name, num]) => ({ name, num }));
  const got = L.chSortByNumber(shelf).map((x) => x.name);
  assert.deepEqual(got, ['01 World\'s Okayest Therapist', '02 Your Tag Is Showing', 'He Took the Cat',
    'Last Bite, for the Record', 'A Lie with a Nicer Haircut', 'Spin Cycle', 'Burn Notice']);
});

test('a note with no number keeps its place; the numbered ones fill the other places in number order', () => {
  const items = [{ name: 'Draft idea', num: null }, { name: 'Two', num: 2 }, { name: 'Wiki', num: null }, { name: 'One', num: 1 }];
  assert.deepEqual(L.chSortByNumber(items).map((x) => x.name), ['Draft idea', 'One', 'Wiki', 'Two']);
});

test('two chapters with the same number keep the order they had', () => {
  const items = [{ name: 'Mean, Fat, and Jolly', num: 6 }, { name: 'Fat, Mean, and Fine', num: 6 }, { name: 'Five', num: 5 }];
  assert.deepEqual(L.chSortByNumber(items).map((x) => x.name), ['Five', 'Mean, Fat, and Jolly', 'Fat, Mean, and Fine']);
});

test('a project with no chapter numbers keeps its Shelf order', () => {
  const items = ['C', 'A', 'B'].map((name) => ({ name, num: null }));
  assert.deepEqual(L.chSortByNumber(items).map((x) => x.name), ['C', 'A', 'B']);
});

test('after a drag, the moved chapter takes the number of its new place and the rest count on', () => {
  // Three (3) dragged to between chapters 1 and 2
  const items = [{ name: 'One', num: 1 }, { name: 'Three', num: 3 }, { name: 'Wiki', num: null }, { name: 'Two', num: 2 }, { name: 'Four', num: 4 }];
  assert.deepEqual(L.chRenumber(items), [{ name: 'Three', from: 3, to: 2 }, { name: 'Two', from: 2, to: 3 }]);
});

test('renumbering counts from the smallest number, and tidies gaps and repeats', () => {
  const items = [{ name: 'A', num: 12 }, { name: 'D', num: 20 }, { name: 'B', num: 13 }, { name: 'C', num: 13 }];
  assert.deepEqual(L.chRenumber(items), [{ name: 'D', from: 20, to: 13 }, { name: 'B', from: 13, to: 14 }, { name: 'C', from: 13, to: 15 }]);
});

test('repeated or skipped numbers are left alone while the chapters are still in number order', () => {
  assert.deepEqual(L.chRenumber([{ name: 'A', num: 5 }, { name: 'B', num: 6 }, { name: 'C', num: 6 }, { name: 'Notes', num: null }, { name: 'D', num: 9 }]), []);
});

test('a drag that keeps the numbered chapters in order changes no numbers', () => {
  const items = [{ name: 'Notes', num: null }, { name: 'One', num: 1 }, { name: 'Two', num: 2 }, { name: 'Three', num: 3 }];
  assert.deepEqual(L.chRenumber(items), []);
  assert.deepEqual(L.chRenumber([{ name: 'A', num: null }, { name: 'B', num: null }]), []);
});

test('sorting by number and renumbering agree: what the Shelf shows needs no renumbering', () => {
  const shelf = [{ name: 'Three', num: 3 }, { name: 'Notes', num: null }, { name: 'One', num: 1 }, { name: 'Two', num: 2 }];
  assert.deepEqual(L.chRenumber(L.chSortByNumber(shelf)), []);
});
