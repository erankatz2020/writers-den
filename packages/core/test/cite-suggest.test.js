'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { citeTrigger } = require('../src/logic/cite');

test('the source list opens at [@, ;@ and an @ that starts a word', () => {
  assert.deepEqual(citeTrigger('as shown [@smith 20'), { query: 'smith 20', bracket: true });
  assert.deepEqual(citeTrigger('[@a; @'), { query: '', bracket: true });
  assert.deepEqual(citeTrigger('@'), { query: '', bracket: false });
  assert.deepEqual(citeTrigger('see @smi'), { query: 'smi', bracket: false });
});

test('an e-mail address, a finished citation or prose after an @ opens nothing', () => {
  for (const s of ['me@example', '[@smith]', 'see @smith and', 'plain text']) assert.equal(citeTrigger(s), null, s);
});
