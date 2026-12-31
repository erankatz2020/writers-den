'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { gapAt } = require('../src/table-drag');

test('a dragged row goes to the gap it is nearest to, also from right to left', () => {
  const spans = [{ start: 0, end: 10 }, { start: 10, end: 30 }, { start: 30, end: 40 }];
  assert.deepEqual([-5, 4, 6, 19, 21, 99].map((at) => gapAt(spans, at)), [0, 0, 1, 1, 2, 3]);
  assert.deepEqual([99, 36, 34, 21, 19, -5].map((at) => gapAt([...spans].reverse(), at, true)), [0, 0, 1, 1, 2, 3]);
});
