'use strict';
// The prose check as rules, over a plain document object shaped like CodeMirror's Text: no editor, no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { proseSentences, proseMarks, proseStats } = require('../src/editor/prose');

function textDoc(text) {
  const lines = []; let from = 0;
  text.split('\n').forEach((t, i) => { lines.push({ number: i + 1, from, to: from + t.length, text: t }); from += t.length + 1; });
  return { lines: lines.length, line: (n) => lines[n - 1], lineAt: (pos) => lines.find((l) => pos >= l.from && pos <= l.to) || lines[lines.length - 1], length: text.length };
}
const PS = { on: true, long: true, longN: 14, vlong: 25, dup: true, adv: true, pas: true, fill: true };
const all = (text, ps) => { const d = textDoc(text); return proseMarks(d, [{ from: 0, to: d.length }], ps || PS); };
const word = (text, m) => text.slice(m.from, m.to);

test('sentences split at . ! ? but not at abbreviations or decimals inside a sentence', () => {
  const s = 'Dr. Katz left. He ran! Why? Because e.g. it rained.';
  assert.deepEqual(proseSentences(s).map(([a, b]) => s.slice(a, b).trim()), ['Dr. Katz left.', 'He ran!', 'Why?', 'Because e.g. it rained.']);
});

test('adverbs, passive voice, filler and doubled words are marked; nothing else is', () => {
  const text = 'She walked slowly. The door was opened by him. It was really nice. The the end.';
  const marks = all(text);
  const by = (cls) => marks.filter((m) => m.cls === cls).map((m) => word(text, m));
  assert.deepEqual(by('wr-pr-adv'), ['slowly', 'really']);
  assert.deepEqual(by('wr-pr-pas'), ['was opened']);
  assert.deepEqual(by('wr-pr-fill'), ['really']);
  assert.deepEqual(by('wr-pr-dup'), ['The the']);
});

test('long and very long sentences are marked whole, by the word counts in the settings', () => {
  const s14 = Array.from({ length: 14 }, (_, i) => 'w' + i).join(' ') + '.';
  const s25 = Array.from({ length: 25 }, (_, i) => 'w' + i).join(' ') + '.';
  assert.deepEqual(all(s14).map((m) => m.cls), ['wr-pr-long']);
  assert.deepEqual(all(s25).map((m) => m.cls), ['wr-pr-vlong']);
  assert.deepEqual(all(s14, Object.assign({}, PS, { long: false })).map((m) => m.cls), []);
});

test('nothing is marked when the check is off, in the properties, in headings, quotes, code and tables', () => {
  assert.deepEqual(all('She walked slowly.', Object.assign({}, PS, { on: false })), []);
  assert.deepEqual(all('---\nx: slowly\n---\nPlain.'), []);
  for (const line of ['# Slowly done', '> slowly said', '```slowly', '| slowly | x |']) assert.deepEqual(all(line), [], line);
});

test('only the visible ranges are looked at', () => {
  const text = 'First slowly.\n\nSecond quickly.';
  const d = textDoc(text), far = d.line(3).from;
  assert.deepEqual(proseMarks(d, [{ from: far, to: d.length }], PS).map((m) => word(text, m)), ['quickly']);
});

test('Hebrew gets the long-sentence and doubled-word checks only', () => {
  const text = 'הלך לאט מאוד מאוד אל הבית.';
  assert.deepEqual(all(text).map((m) => m.cls), ['wr-pr-dup']);
});

test('the statistics: sentences, words, long sentences, and a reading grade for English', () => {
  const st = proseStats('---\nx: y\n---\nThe cat sat. The dog ran far away from home today.', PS);
  assert.equal(st.sents, 2); assert.equal(st.words, 11); assert.equal(st.long, 0);
  assert.ok(st.grade !== null && st.grade >= 0);
  assert.equal(proseStats('', PS), null);
  assert.equal(proseStats('הלך הביתה היום.', PS).grade, null, 'no grade for Hebrew');
});

test('every mark says why it is there, for the tooltip', () => {
  const text = 'She walked slowly. The door was opened by him. It was really nice. The the end.';
  const tips = {}; for (const m of all(text)) if (!tips[m.cls]) tips[m.cls] = m.tip;
  assert.match(tips['wr-pr-adv'], /Adverb: “slowly”/);
  assert.match(tips['wr-pr-pas'], /Passive voice: “was opened”.*who does the action/);
  assert.match(tips['wr-pr-fill'], /Filler word: “really”/);
  assert.match(tips['wr-pr-dup'], /Doubled word: “The the”/);
  const s = Array.from({ length: 16 }, (_, i) => 'w' + i).join(' ') + '.';
  assert.match(all(s)[0].tip, /Long sentence: 16 words \(your limit is 14\)/);
  const v = Array.from({ length: 26 }, (_, i) => 'w' + i).join(' ') + '.';
  assert.match(all(v)[0].tip, /Very long sentence: 26 words \(marked from 25\)/);
});
