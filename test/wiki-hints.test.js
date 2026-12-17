'use strict';
// Wiki suggestions: names in the text that have no entry.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CORE: L } = require('./load-plugin');   // the core modules; no plugin needed
const names = (texts, known, o) => L.wkFindNames(texts, known || [], o).map((x) => x.name);

const CH1 = 'The rain fell on the city. Mira walked to the bank. "Where is Avi?" asked Dana Roth. Dana Roth had no answer. Then Avi came, and Mira smiled. She told Avi about the plan. Avi laughed.';
const CH2 = 'The plan was simple. Avi met Mira at the old harbour. Later, Dana Roth said nothing to Levin. Levin knew. Levin waited. The harbour was quiet. Mira nodded.';

test('finds names used often, with their counts, most used first', () => {
  const r = L.wkFindNames([CH1, CH2], []);
  assert.deepEqual(r.map((x) => x.name), ['Avi', 'Mira', 'Dana Roth', 'Levin']);
  assert.equal(r.find((x) => x.name === 'Avi').count, 5);
  assert.equal(r.find((x) => x.name === 'Dana Roth').count, 3);
});

test('ordinary words at the start of a sentence are not names', () => {
  const r = names([CH1, CH2]);
  for (const w of ['The', 'Then', 'She', 'Later', 'Where']) assert.ok(!r.includes(w), w);
});

test('a word the text also writes in lower case is not a name', () => {
  assert.ok(!names(['The cat sat. The cat ran. A cat in the hall. Cat people. Cat Cat Cat.']).includes('Cat'));
  assert.deepEqual(names(['Plan one. Then a plan. The plan. Plan two. Plan.']), []);
});

test('names that already have an entry, or are part of one, are left out', () => {
  assert.deepEqual(names([CH1, CH2], ['Mira Shalev', 'Mira', 'Avi']), ['Dana Roth', 'Levin']);
  assert.deepEqual(names([CH1, CH2], ['dana roth', 'MIRA', 'avi']), ['Levin']);
  assert.ok(!names([CH1, CH2], ['Avi Ben-David']).includes('Avi'), 'a part of a known name');
});

test('thresholds: a single word needs three, a longer name two; limits apply', () => {
  assert.deepEqual(names(['Said Zed twice. Zed again.']), [], 'Zed only twice');
  assert.deepEqual(names(['we met Vera Lund. later Vera Lund left.']), ['Vera Lund']);
  assert.deepEqual(names(['we met Zed. then Zed. also Zed.']), ['Zed']);
  assert.deepEqual(names(['we met Zed. then Zed. also Zed.'], [], { minOne: 4 }), []);
  assert.equal(L.wkFindNames([CH1, CH2], [], { limit: 2 }).length, 2);
});

test('a name used only at the start of sentences is not enough for a single word', () => {
  assert.deepEqual(names(['Kiki ran. Kiki hid. Kiki slept.']), []);
  assert.deepEqual(names(['Kiki ran. Then Kiki hid. Kiki slept.']), ['Kiki']);
});

test('months, days and titles are not names; leading small words are trimmed', () => {
  assert.deepEqual(names(['We met in March and Monday and March. March, again. Monday Monday.']), []);
  assert.deepEqual(names(['They saw The Glass Vault. We love The Glass Vault. Take the road to the end.']), ['Glass Vault']);
});

test('quotes, dashes and paragraph starts count as sentence starts', () => {
  assert.deepEqual(names(['"Nia," he said.\n\nNia stood.\n\nNia sat.']), []);
  assert.deepEqual(names(['He said that Nia left.\n\nNia stood.\n\nNia sat.']), ['Nia']);
});

test('writing with no capitals gives nothing, and the code does not choke on it', () => {
  assert.deepEqual(names(['מירה הלכה לבנק. אבי חיכה. מירה חזרה. אבי צחק. מירה ישבה.']), []);
  assert.deepEqual(names([]), []);
  assert.deepEqual(names(['']), []);
});

test('accented and hyphenated names', () => {
  assert.deepEqual(names(['Then Émile came. Émile sat. Émile left. Then Mary-Jane came. Mary-Jane sat. Mary-Jane left.']).sort(), ['Mary-Jane', 'Émile']);
});

test("a possessive counts as the name itself: Gloria's is Gloria", () => {
  const r = L.wkFindNames(["we saw Gloria's car. then Gloria left. Gloria’s dog barked. later Gloria came."], []);
  assert.deepEqual(r, [{ name: 'Gloria', count: 4 }]);
  assert.deepEqual(names(["at Rodney's house. at Rodney's shop. by Rodney's door."]), ['Rodney']);
});

test("contractions like I'd, I've, I'll and Don't are not names", () => {
  const text = "so I'd go. then I've said it. and I'll go. then I'm here. we Don't. so I'd. so I've. so I'll. so I'm. Don't. Don't.";
  assert.deepEqual(names([text]), []);
  assert.deepEqual(names(["then I'd see Mira. so I've met Mira. and I'd ask Mira."]), ['Mira']);
});
