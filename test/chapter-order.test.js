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

test('chapters with no number come after the numbered ones, in the order they had', () => {
  const items = [{ name: 'Draft idea', num: null }, { name: 'Two', num: 2 }, { name: 'Loose scene', num: null }, { name: 'One', num: 1 }];
  assert.deepEqual(L.chSortByNumber(items).map((x) => x.name), ['One', 'Two', 'Draft idea', 'Loose scene']);
});

test('two chapters with the same number keep the order they had', () => {
  const items = [{ name: 'Mean, Fat, and Jolly', num: 6 }, { name: 'Fat, Mean, and Fine', num: 6 }, { name: 'Five', num: 5 }];
  assert.deepEqual(L.chSortByNumber(items).map((x) => x.name), ['Five', 'Mean, Fat, and Jolly', 'Fat, Mean, and Fine']);
});

test('a project with no chapter numbers keeps its Shelf order', () => {
  const items = ['C', 'A', 'B'].map((name) => ({ name, num: null }));
  assert.deepEqual(L.chSortByNumber(items).map((x) => x.name), ['C', 'A', 'B']);
});
