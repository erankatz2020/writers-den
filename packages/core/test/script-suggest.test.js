'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/logic/script-suggest');

const wiki = [
  { name: 'Anna Reyes', aliases: ['Annie'], path: 'W/Anna Reyes.md' },
  { name: 'Danny', aliases: [], path: 'W/Danny.md' },
  { name: 'דני', aliases: ['דנדן'], path: 'W/דני.md' },
];

test('context: a character line is a name until an extension starts', () => {
  assert.deepStrictEqual(S.suggestContext('character', 'AN'), { kind: 'character', query: 'AN', from: 0 });
  assert.deepStrictEqual(S.suggestContext('character', '@דנ'), { kind: 'character', query: 'דנ', from: 1 });
  assert.strictEqual(S.suggestContext('character', 'ANNA (V'), null);
  assert.strictEqual(S.suggestContext('action', 'AN'), null);
});

test('context: scene heading prefix, place, then time', () => {
  assert.strictEqual(S.suggestContext('heading', 'INT.').kind, 'prefix');
  assert.deepStrictEqual(S.suggestContext('heading', 'INT. KIT'), { kind: 'place', query: 'KIT', from: 5 });
  assert.deepStrictEqual(S.suggestContext('heading', 'EXT. '), { kind: 'place', query: '', from: 5 });
  assert.deepStrictEqual(S.suggestContext('heading', 'INT. KITCHEN - '), { kind: 'time', query: '', from: 15 });
  assert.deepStrictEqual(S.suggestContext('heading', 'INT. KITCHEN - NI'), { kind: 'time', query: 'NI', from: 15 });
  assert.strictEqual(S.suggestContext('heading', 'I').kind, 'prefix');
});

test('speakers: most recent first, extensions stripped, the line being typed left out', () => {
  const lines = ['ANNA', 'Hi.', '', 'DANNY (V.O.)', 'Hello.', '', 'ANNA', 'Again.', '', 'MI'];
  assert.deepStrictEqual(S.speakers(lines, 9), ['ANNA', 'DANNY']);
});

test('characters: wiki names and aliases match, prefix matches first', () => {
  const lines = ['x'];
  const r = S.characterChoices({ query: 'an', wiki, lines, line: 0 });
  assert.deepStrictEqual(r.map((x) => x.text), ['ANNA REYES', 'ANNIE', 'DANNY']);
  assert.strictEqual(r[1].alias, 'Anna Reyes');
});

test('characters: works for any alphabet', () => {
  const r = S.characterChoices({ query: 'דנ', wiki, lines: [''], line: 0 });
  assert.deepStrictEqual(r.map((x) => x.text), ['דני', 'דנדן']);
});

test('characters: with nothing typed, guess the other speaker first', () => {
  const lines = ['ANNA', 'Hi.', '', 'DANNY', 'Hello.', '', ''];
  const r = S.characterChoices({ query: '', wiki, lines, line: 6 });
  assert.strictEqual(r[0].text, 'ANNA');
  assert.strictEqual(r[0].guess, true);
  assert.strictEqual(r[1].text, 'DANNY');
});

test('characters: people who speak but are not in the Wiki are offered too', () => {
  const lines = ['WAITER', 'Menu?', '', ''];
  const r = S.characterChoices({ query: 'wa', wiki, lines, line: 3 });
  assert.deepStrictEqual(r.map((x) => [x.text, x.source]), [['WAITER', 'script']]);
});

test('places: wiki locations and places already used', () => {
  const locs = [{ name: 'Kitchen', aliases: ['The kitchen'], path: 'W/Kitchen.md' }];
  const lines = ['INT. BEDROOM - NIGHT', '', 'EXT. GARDEN - DAY', '', 'INT. '];
  assert.deepStrictEqual(S.placeChoices({ query: '', wiki: locs, lines }).map((x) => x.text), ['KITCHEN', 'THE KITCHEN', 'GARDEN', 'BEDROOM']);
  assert.deepStrictEqual(S.placeChoices({ query: 'be', wiki: locs, lines }).map((x) => x.text), ['BEDROOM']);
  assert.deepStrictEqual(S.placesUsed(lines), ['GARDEN', 'BEDROOM']);
});

test('places: the heading being typed is not offered back', () => {
  const lines = ['INT. BEDROOM - NIGHT', '', 'INT. BE'];
  assert.deepStrictEqual(S.placeChoices({ query: 'BE', wiki: [], lines, line: 2 }).map((x) => x.text), ['BEDROOM']);
});

test('times and prefixes', () => {
  assert.deepStrictEqual(S.timeChoices('ni').map((x) => x.text), ['NIGHT']);
  assert.ok(S.timeChoices('').length > 5);
  assert.deepStrictEqual(S.prefixChoices('I').map((x) => x.text), ['INT.', 'INT./EXT.', 'I/E']);
  assert.deepStrictEqual(S.prefixChoices('INT.'), [{ text: 'INT./EXT.', source: 'common' }]);
});

test('known names: in the wiki by title or alias, or already speaking', () => {
  const lines = ['WAITER', 'Menu?', '', 'ZED'];
  assert.strictEqual(S.isKnown('annie', wiki, lines, 3), true);
  assert.strictEqual(S.isKnown('waiter (V.O.)', wiki, lines, 3), true);
  assert.strictEqual(S.isKnown('Zed', wiki, lines, 3), false);
  assert.strictEqual(S.inWiki('WAITER', wiki), false);
  assert.strictEqual(S.inWiki('ANNIE', wiki), true);
});

test('the rows of the list: an offer to add a new name, and nothing for a finished one', () => {
  const o = { chars: wiki, locs: [], lines: ['ZED'], line: 0, canAdd: true };
  assert.deepStrictEqual(S.suggestions('character', Object.assign({ query: 'Zed' }, o)), [{ text: 'ZED', source: 'add', add: true }]);
  assert.deepStrictEqual(S.suggestions('character', Object.assign({ query: 'Zed' }, o, { canAdd: false })), []);
  assert.deepStrictEqual(S.suggestions('time', { query: 'night' }), []);
  assert.deepStrictEqual(S.suggestions('time', { query: 'ni' }).map((x) => x.text), ['NIGHT']);
  assert.strictEqual(S.completes({ text: 'NIGHT' }, 'ni'), true);
  assert.strictEqual(S.completes({ text: 'ZED', add: true }, 'Ze'), false);
  assert.strictEqual(S.entryName('MRS. HALE'), 'Mrs. Hale');
});
