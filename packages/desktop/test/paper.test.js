'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { paperFor, otherLook } = require('../src/paper');

test('the paper a setting stands for', () => {
  assert.equal(paperFor('auto', 'library', true), 'library');
  assert.equal(paperFor('auto', 'library', false), 'parchment');
  assert.equal(paperFor('nonsense', '', true), 'lamplight');
  assert.equal(paperFor('parchment', 'library', true), 'parchment');
  assert.equal(paperFor('white', 'library', true), 'white');
});

test('dark and back: the writer gets the paper they had', () => {
  const turn = (s, night) => Object.assign({}, s, otherLook(s, night));
  const twice = (s, night) => { const a = turn(s, night); return [a.paper, turn(a, night).paper]; };
  assert.deepEqual(twice({ paper: 'auto', paperWas: '', denDark: 'library' }, false), ['library', 'auto']);
  assert.deepEqual(twice({ paper: 'auto', paperWas: '', denDark: 'lamplight' }, true), ['parchment', 'auto']);
  assert.deepEqual(twice({ paper: 'library', paperWas: '', denDark: 'lamplight' }, false), ['parchment', 'library']);
  // Auto turned dark by itself since: a click still changes the look.
  assert.equal(turn({ paper: 'lamplight', paperWas: 'auto', denDark: 'lamplight' }, true).paper, 'parchment');
});
