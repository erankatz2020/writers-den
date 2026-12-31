'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { changeTo } = require('../src/chapter-box');

test('a text put in from outside changes only the part that differs', () => {
  const put = (a, b) => { const c = changeTo(a, b); return c && [a.slice(0, c.from) + c.insert + a.slice(c.to), c]; };
  assert.equal(put('same', 'same'), null);
  assert.deepEqual(put('One two.', 'One new two.'), ['One new two.', { from: 4, to: 4, insert: 'new ' }]);
  for (const [a, b] of [['', 'x'], ['x', ''], ['aaa', 'aa'], ['aa', 'aaaa'], ['abcab', 'ab'], ['ab', 'ba']]) assert.equal(put(a, b)[0], b);
});
