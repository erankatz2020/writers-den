'use strict';
// Replace in project: finding the text (whole word, match case, Hebrew prefixes), the preview, replacing, and undo.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, obsidian } = require('./load-plugin');
const L = loadPlugin();

const find = (text, word, opt) => L.rpFind(text, L.rpRegex(word, opt)).map((m) => m.text);
const replace = (text, word, by, opt) => L.rpApply(text, L.rpFind(text, L.rpRegex(word, opt)), by);
const WW = { wholeWord: true };

test('whole word: possessives match, longer words do not', () => {
  const t = 'Anna smiled. Anna’s coat, Anna\'s hat. Hannah and Annabel waved at ANNA.';
  assert.deepEqual(find(t, 'Anna', WW), ['Anna', 'Anna', 'Anna', 'ANNA']);
  assert.equal(replace(t, 'Anna', 'Lena', WW), 'Lena smiled. Lena’s coat, Lena\'s hat. Hannah and Annabel waved at Lena.');
});

test('match case', () => {
  const t = 'Rose picked a rose.';
  assert.deepEqual(find(t, 'Rose', { wholeWord: true, matchCase: true }), ['Rose']);
  assert.deepEqual(find(t, 'Rose', WW), ['Rose', 'rose']);
});

test('without whole word, text inside other words is found too', () => {
  assert.deepEqual(find('Hannah met Anna', 'anna'), ['anna', 'Anna']);
});

test('names with spaces and punctuation', () => {
  assert.equal(replace('Dr. Smith and Dr.  Smith', 'Dr. Smith', 'Dr. Jones', WW), 'Dr. Jones and Dr. Jones');
  assert.deepEqual(find('a+b (c) $5', '(c)', WW), ['(c)']);
  assert.equal(replace('cost $5 then $5.', '$5', '$6', WW), 'cost $6 then $6.');
  assert.equal(L.rpRegex('   '), null);
});

test('Hebrew: a name after the prefix letters ו ה ב כ ל מ ש is found, and the prefix is kept', () => {
  const t = 'דני הלך. ודני חזר, ולדני היה קר. דניאל לא.';
  assert.deepEqual(find(t, 'דני', WW), ['דני', 'דני', 'דני']);
  assert.equal(replace(t, 'דני', 'יוסי', WW), 'יוסי הלך. ויוסי חזר, ולדני היה קר. דניאל לא.'.replace('ולדני', 'וליוסי'));
});

test('properties, [[links]] and `code` are left alone', () => {
  const t = '---\ntitle: Anna\naliases: [Anna]\n---\nAnna read [[Anna]] and [[Notes|Anna]] and `Anna` and ![[Anna.png]]. Anna.';
  assert.equal(replace(t, 'Anna', 'Lena', WW), '---\ntitle: Anna\naliases: [Anna]\n---\nLena read [[Anna]] and [[Notes|Anna]] and `Anna` and ![[Anna.png]]. Lena.');
});

test('only the chosen matches are replaced', () => {
  const t = 'Anna, Anna, Anna.';
  const ms = L.rpFind(t, L.rpRegex('Anna', WW));
  assert.equal(L.rpApply(t, [ms[0], ms[2]], 'Lena'), 'Lena, Anna, Lena.');
  assert.equal(L.rpApply(t, [], 'Lena'), t);
  assert.throws(() => L.rpApply('Bob, Anna, Anna.', ms, 'Lena'), /changed/);
});

test('the preview shows the words around a match on its own line', () => {
  const t = 'First line.\nShe said that Anna would come.\nLast line.';
  const [m] = L.rpFind(t, L.rpRegex('Anna', WW));
  assert.deepEqual(L.rpSnippet(t, m), { before: 'She said that ', after: ' would come.' });
  const long = 'x'.repeat(60) + ' Anna ' + 'y'.repeat(60);
  const s = L.rpSnippet(long, L.rpFind(long, L.rpRegex('Anna', WW))[0], 10);
  assert.equal(s.before, '…xxxxxxxxx ');
  assert.equal(s.after, ' yyyyyyyyy…');
});

// A small project in memory: Book/_project.md, two chapters, a chapter in a subfolder, a wiki entry, an outline and an export.
function project(files) {
  const store = new Map(Object.entries(files));
  const mk = (path) => Object.assign(new obsidian.TFile(), { path, basename: path.split('/').pop().replace(/\.md$/, '') });
  const fileOf = new Map([...store.keys()].map((p) => [p, mk(p)]));
  const app = {
    vault: {
      getMarkdownFiles: () => [...fileOf.values()],
      getAbstractFileByPath: (p) => (store.has(p) ? fileOf.get(p) : null),
      read: async (f) => store.get(f.path),
      process: async (f, fn) => { const out = fn(store.get(f.path)); store.set(f.path, out); return out; },
    },
    metadataCache: { getFileCache: (f) => { const m = /^---\ntype: (\w+)\n---/.exec(store.get(f.path)); return m ? { frontmatter: { type: m[1] } } : {}; } },
  };
  const p = Object.create(L.WritersDen.prototype);
  p.app = app;
  return { p, store, folder: { path: 'Book', name: 'Book' }, file: (path) => fileOf.get(path) };
}
const BOOK = {
  'Book/_project.md': 'Anna',
  'Book/One.md': 'Anna woke. Hannah slept.',
  'Book/Two.md': 'Nobody here.',
  'Book/Part 2/Three.md': 'Anna’s turn. Anna again.',
  'Book/Wiki/Anna.md': '---\ntype: wiki\n---\nAnna is the hero.',
  'Book/Outline.md': '---\ntype: outline\n---\n# Anna begins',
  'Book/_export/Book.md': 'Anna',
  'Other/Elsewhere.md': 'Anna',
};

test('looks in the chapters of this project only (wiki and outline only when asked)', async () => {
  const { p, folder } = project(BOOK);
  const paths = (plan) => plan.map((it) => it.file.path + ':' + it.matches.length);
  assert.deepEqual(paths(await p.rpScan(folder, 'Anna', WW)), ['Book/One.md:1', 'Book/Part 2/Three.md:2']);
  assert.deepEqual(paths(await p.rpScan(folder, 'Anna', { wholeWord: true, wiki: true })), ['Book/One.md:1', 'Book/Outline.md:1', 'Book/Part 2/Three.md:2', 'Book/Wiki/Anna.md:1']);
  assert.deepEqual(await p.rpScan(folder, '', WW), []);
});

test('replace, then undo puts every note back', async () => {
  const { p, store, folder } = project(BOOK);
  const plan = await p.rpScan(folder, 'Anna', WW);
  const { rec, skipped } = await p.rpReplace(plan, 'Lena', 'Anna');
  assert.deepEqual(skipped, []);
  assert.equal(rec.n, 3);
  assert.equal(store.get('Book/One.md'), 'Lena woke. Hannah slept.');
  assert.equal(store.get('Book/Part 2/Three.md'), 'Lena’s turn. Lena again.');
  assert.equal(p.rpLast, rec);
  const res = await p.rpUndo(rec);
  assert.deepEqual(res, { restored: ['Book/One.md', 'Book/Part 2/Three.md'], kept: [] });
  assert.equal(store.get('Book/One.md'), BOOK['Book/One.md']);
  assert.equal(store.get('Book/Part 2/Three.md'), BOOK['Book/Part 2/Three.md']);
  assert.equal(p.rpLast, null);
});

test('a note edited after the preview is not replaced; a note edited after the replace is not undone', async () => {
  const { p, store, folder } = project(BOOK);
  const plan = await p.rpScan(folder, 'Anna', WW);
  store.set('Book/One.md', 'Anna woke early. Hannah slept.');
  const { rec, skipped } = await p.rpReplace(plan, 'Lena', 'Anna');
  assert.deepEqual(skipped, ['Book/One.md']);
  assert.equal(store.get('Book/One.md'), 'Anna woke early. Hannah slept.');
  store.set('Book/Part 2/Three.md', store.get('Book/Part 2/Three.md') + ' New line.');
  const res = await p.rpUndo(rec);
  assert.deepEqual(res, { restored: [], kept: ['Book/Part 2/Three.md'] });
  assert.equal(store.get('Book/Part 2/Three.md'), 'Lena’s turn. Lena again. New line.');
});

test('only the ticked matches of a file are replaced', async () => {
  const { p, store, folder } = project(BOOK);
  const plan = await p.rpScan(folder, 'Anna', WW);
  const picked = plan.filter((it) => it.file.path === 'Book/Part 2/Three.md').map((it) => ({ ...it, matches: it.matches.slice(1) }));
  await p.rpReplace(picked, 'Lena', 'Anna');
  assert.equal(store.get('Book/Part 2/Three.md'), 'Anna’s turn. Lena again.');
  assert.equal(store.get('Book/One.md'), BOOK['Book/One.md']);
});
