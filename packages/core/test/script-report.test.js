'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { speeches, focusLines, characterStats, characterReport, dialogueNote } = require('../src/logic/script-report');

const S1 = 'INT. A - DAY\n\nANNA (V.O.)\n(softly)\nI *knew* it.\nReally.\n\nBOB\nNo.\n\nANNA\nYes.\n';
const S2 = '---\nden-type: script\n---\n\nEXT. B - DAY\n\n@דנה\nשלום לכולם\n\nBOB\nHi there friend.\n';

test('speeches: who, which lines, parentheticals, words', () => {
  const s = speeches(S1);
  assert.deepStrictEqual(s.map((x) => [x.name, x.line, x.end, x.words]), [['ANNA', 2, 5, 4], ['BOB', 7, 8, 1], ['ANNA', 10, 11, 1]]);
  assert.deepStrictEqual(s[0].parts.map((p) => p.t + ':' + p.text), ['parenthetical:(softly)', 'dialogue:I knew it.', 'dialogue:Really.']);
  assert.strictEqual(speeches(S2)[0].name, 'דנה');
});

test('focus: the name, parenthetical and dialogue lines of one character', () => {
  const lines = S1.split('\n');
  assert.deepStrictEqual([...focusLines(lines, 'anna')].sort((a, b) => a - b), [2, 3, 4, 5, 10, 11]);
  assert.strictEqual(focusLines(lines, '').size, 0);
  assert.strictEqual(focusLines(lines, 'nobody').size, 0);
});

test('stats and the report note', () => {
  const sc = [{ name: 'Scene 1', text: S1 }, { name: 'Scene 2', text: S2 }];
  const st = characterStats(sc);
  assert.deepStrictEqual(st.map((c) => [c.name, c.speeches, c.words, c.scenes.length]), [['ANNA', 2, 5, 1], ['BOB', 2, 4, 2], ['דנה', 1, 2, 1]]);
  const r = characterReport(sc, { title: 'Film', wikiNames: ['Anna'] });
  assert.match(r, /^---\ntype: report\n---\n\n# Character report: Film/);
  assert.match(r, /\| \[\[Anna\]\] \| 2 \| 5 \| 1 \| \[\[Scene 1\]\] \|/);
  assert.match(r, /\| BOB \| 2 \| 4 \| 2 \| \[\[Scene 1\]\], \[\[Scene 2\]\] \|/);
  assert.match(characterReport([], {}), /Nobody speaks yet/);
});

test('one character\u2019s dialogue note', () => {
  const sc = [{ name: 'Scene 1', text: S1 }, { name: 'Scene 2', text: S2 }];
  const d = dialogueNote(sc, 'anna');
  assert.match(d, /# Dialogue: ANNA/);
  assert.match(d, /2 speeches, 5 words/);
  assert.match(d, /## \[\[Scene 1\]\]\n\n\*\(softly\)\*\nI knew it\.\nReally\.\n\nYes\.\n/);
  assert.doesNotMatch(d, /Scene 2/);
  assert.match(dialogueNote(sc, 'zed'), /No speeches by ZED/);
});
