'use strict';
// Finding [@key] citations in the text and reading their parts (prefix, page, "-" to hide the author).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { citeMatches, citeParse, citeRebuild, citeLocator, citeLocParts, citeScan, citeReplaceText, citeMakeKey, citeShort, citeText } = require('./load-plugin').loadPlugin();

const keysOf = (line) => citeMatches(line).map((c) => [c.bracket, c.keys.map((k) => k.key)]);

test('finds bracketed and in-sentence citations with their positions', () => {
  const line = 'As [see @smith2020, p. 12; -@jones2019] and @lee2015 show.';
  const found = citeMatches(line);
  assert.deepEqual(keysOf(line), [[true, ['smith2020', 'jones2019']], [false, ['lee2015']]]);
  assert.equal(line.slice(found[0].from, found[0].to), '[see @smith2020, p. 12; -@jones2019]');
  assert.equal(line.slice(found[0].keys[1].from, found[0].keys[1].to), '@jones2019');
  assert.equal(line.slice(found[1].from, found[1].to), '@lee2015');
});

test('leaves alone things that only look like citations', () => {
  assert.deepEqual(keysOf('Mail me@example.com'), []);
  assert.deepEqual(keysOf('A link [@smith2020](https://x.org)'), []);
  assert.deepEqual(keysOf('An image ![@smith2020] and a wiki link [[@smith2020]]'), []);
  assert.deepEqual(keysOf('A footnote [^1] and [no keys here]'), []);
});

test('keys may hold Pandoc punctuation inside but not at the end', () => {
  assert.deepEqual(keysOf('[@doe:2020.a]'), [[true, ['doe:2020.a']]]);
  assert.deepEqual(keysOf('See @smith2020.'), [[false, ['smith2020']]]);
  assert.deepEqual(keysOf('[@כהן2019]'), [[true, ['כהן2019']]]);
});

test('splits a citation into its sources and builds it back', () => {
  const parts = citeParse('see @a, p. 12; -@b; chap. 3');
  assert.deepEqual(parts, [
    { prefix: 'see ', suppress: false, key: 'a', loc: 'p. 12' },
    { prefix: '', suppress: true, key: 'b', loc: 'chap. 3' },
  ]);
  assert.equal(citeRebuild(citeParse('see @a, p. 12; -@b')), '[see @a, p. 12; -@b]');
});

test('turns a typed page into a page label', () => {
  assert.equal(citeLocator('12'), 'p. 12');
  assert.equal(citeLocator('12 - 15'), 'pp. 12–15');
  assert.equal(citeLocator('chap. 3'), 'chap. 3');
  assert.deepEqual(citeLocParts('p. 12'), { label: 'page', locator: '12' });
  assert.deepEqual(citeLocParts('chap. 3'), { label: 'chapter', locator: '3' });
  assert.deepEqual(citeLocParts('see note'), { suffix: 'see note' });
  assert.deepEqual(citeLocParts(''), {});
});

test('skips citations inside code blocks', () => {
  const md = 'x [@a]\n```\n[@b]\n```\n@c';
  assert.deepEqual(citeScan(md), [['[@a]', false], ['@c', true]]);
  assert.equal(citeReplaceText(md, (src) => '<' + src + '>'), 'x <[@a]>\n```\n[@b]\n```\n<@c>');
  assert.equal(citeReplaceText('keep [@a]', () => null), 'keep [@a]');
});

test('makes a key from name and year when a source has none', () => {
  assert.equal(citeMakeKey({ a: [{ l: 'Müller' }], y: '2020' }, () => false), 'muller2020');
  assert.equal(citeMakeKey({ a: [{ l: 'Müller' }], y: '2020' }, (k) => k === 'muller2020'), 'muller2020a');
  assert.equal(citeMakeKey({ a: [], t: '', y: '' }, () => false), 'ref');
});

test('short labels for the picker and hover card', () => {
  assert.equal(citeShort({ a: [{ l: 'Smith' }], y: '2020' }), 'Smith, 2020');
  assert.equal(citeShort({ a: [{ l: 'Smith' }, { l: 'Jones' }], y: '2020' }), 'Smith & Jones, 2020');
  assert.equal(citeShort({ a: [{ l: 'A' }, { l: 'B' }, { l: 'C' }] }), 'A et al., n.d.');
  assert.equal(citeText('<i>Title</i> &amp; more&#x2019;s'), 'Title & more’s');
});
