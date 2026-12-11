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
// Reads "type: x" and "aliases: [a, b]" from a note's properties.
function fmOf(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text || ''); if (!m) return null;
  const fm = {};
  for (const ln of m[1].split('\n')) { const [k, v] = ln.split(/:\s*/); fm[k] = /^\[/.test(v) ? v.slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean) : v; }
  return fm;
}
function project(files) {
  const store = new Map(Object.entries(files));
  const mk = (path) => Object.assign(new obsidian.TFile(), { path, name: path.split('/').pop(), basename: path.split('/').pop().replace(/\.md$/, ''), parent: { path: path.slice(0, path.lastIndexOf('/')) } });
  const fileOf = new Map([...store.keys()].map((p) => [p, mk(p)]));
  const app = {
    vault: {
      getMarkdownFiles: () => [...fileOf.values()],
      getAbstractFileByPath: (p) => (store.has(p) ? fileOf.get(p) : null),
      read: async (f) => store.get(f.path),
      process: async (f, fn) => { const out = fn(store.get(f.path)); store.set(f.path, out); return out; },
    },
    metadataCache: { getFileCache: (f) => { const fm = fmOf(store.get(f.path)); return fm ? { frontmatter: fm } : {}; } },
    fileManager: {
      // Like Obsidian: move the note, and update [[links]] to it in every note.
      renameFile: async (f, to) => {
        const old = f.basename, nb = to.split('/').pop().replace(/\.md$/, '');
        store.set(to, store.get(f.path)); store.delete(f.path); fileOf.delete(f.path);
        Object.assign(f, { path: to, basename: nb, parent: { path: to.slice(0, to.lastIndexOf('/')) } }); fileOf.set(to, f);
        for (const [k, v] of store) store.set(k, v.split('[[' + old + ']]').join('[[' + nb + ']]'));
      },
      processFrontMatter: async (f, fn) => {
        const fm = fmOf(store.get(f.path)); fn(fm);
        const body = store.get(f.path).replace(/^---\n[\s\S]*?\n---\n/, '');
        store.set(f.path, '---\ntype: ' + fm.type + (fm.aliases ? '\naliases: [' + fm.aliases.join(', ') + ']' : '') + '\n---\n' + body);
      },
    },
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

test('spots a wiki entry whose name or alias is the text being replaced', () => {
  const e = [{ file: { basename: 'Anna' }, aliases: ['Annie'] }, { file: { basename: 'Rose' }, aliases: [] }];
  assert.deepEqual(L.rpWikiHits(e, 'anna').map((h) => h.kind + ':' + h.file.basename), ['name:Anna']);
  assert.deepEqual(L.rpWikiHits(e, 'anna', true), []);
  assert.deepEqual(L.rpWikiHits(e, ' Annie ').map((h) => h.kind + ':' + h.alias), ['alias:Annie']);
  assert.deepEqual(L.rpWikiHits(e, 'Ann'), []);
  assert.equal(L.rpWikiNameProblem('Lena'), '');
  assert.match(L.rpWikiNameProblem('Lena/2'), /cannot contain/);
  assert.match(L.rpWikiNameProblem(' '), /empty/);
});

const WIKI_BOOK = {
  'Book/_project.md': '',
  'Book/One.md': 'Anna met [[Anna]]. Annie laughed.',
  'Book/Two.md': 'See [[Anna]] later.',
  'Book/Wiki/Anna.md': '---\ntype: wiki\naliases: [Annie, Ann]\n---\nAnna is the hero.',
  'Book/Wiki/Bob.md': '---\ntype: wiki\n---\nBob.',
};

test('renames the wiki entry too, links follow, and undo puts it all back', async () => {
  const { p, store, folder } = project(WIKI_BOOK);
  const hits = p.rpWikiFind(folder, 'Anna', false);
  assert.deepEqual(hits.map((h) => h.kind + ':' + h.file.path), ['name:Book/Wiki/Anna.md']);
  assert.equal(p.rpWikiProblem(hits[0], 'Lena'), '');
  assert.match(p.rpWikiProblem(hits[0], 'Bob'), /already there/);
  const plan = await p.rpScan(folder, 'Anna', WW);
  const { rec } = await p.rpReplace(plan, 'Lena', 'Anna', hits);
  assert.equal(store.get('Book/One.md'), 'Lena met [[Lena]]. Annie laughed.');
  assert.equal(store.get('Book/Two.md'), 'See [[Lena]] later.');
  assert.ok(store.has('Book/Wiki/Lena.md') && !store.has('Book/Wiki/Anna.md'));
  assert.deepEqual(rec.renames, [{ from: 'Book/Wiki/Anna.md', to: 'Book/Wiki/Lena.md' }]);
  const res = await p.rpUndo(rec);
  assert.deepEqual(res.kept, []);
  assert.deepEqual([...store.entries()].sort(), Object.entries(WIKI_BOOK).sort());
});

test('changes a matching alias in the wiki entry, and undo puts it back', async () => {
  const { p, store, folder } = project(WIKI_BOOK);
  const hits = p.rpWikiFind(folder, 'Annie', true);
  assert.deepEqual(hits.map((h) => h.kind + ':' + h.alias), ['alias:Annie']);
  const plan = await p.rpScan(folder, 'Annie', WW);
  const { rec } = await p.rpReplace(plan, 'Lenny', 'Annie', hits);
  assert.equal(store.get('Book/One.md'), 'Anna met [[Anna]]. Lenny laughed.');
  assert.equal(store.get('Book/Wiki/Anna.md'), '---\ntype: wiki\naliases: [Lenny, Ann]\n---\nAnna is the hero.');
  await p.rpUndo(rec);
  assert.deepEqual([...store.entries()].sort(), Object.entries(WIKI_BOOK).sort());
});

test('the wiki entry can be renamed even with no mentions in the text', async () => {
  const { p, store, folder } = project({ 'Book/_project.md': '', 'Book/Wiki/Zed.md': '---\ntype: wiki\n---\nZed.' });
  const { rec } = await p.rpReplace([], 'Zara', 'Zed', p.rpWikiFind(folder, 'Zed'));
  assert.ok(store.has('Book/Wiki/Zara.md'));
  assert.equal(p.rpLast, rec);
  await p.rpUndo(rec);
  assert.ok(store.has('Book/Wiki/Zed.md') && !store.has('Book/Wiki/Zara.md'));
});

test('a word inside the entry\'s name: offers to rename just that word, and to change the matching alias', () => {
  const e = [{ file: { basename: 'Ebenezer Scrooge' }, aliases: ['Scrooge', 'Mr. Scrooge'] }, { file: { basename: 'Scroogeson' }, aliases: [] }];
  const hits = L.rpWikiHits(e, 'Scrooge');
  assert.deepEqual(hits.map((h) => h.kind + ':' + (h.alias || h.file.basename) + (h.part ? ' (part)' : '')), ['name:Ebenezer Scrooge (part)', 'alias:Scrooge']);
  assert.equal(L.rpWikiTarget(hits[0], 'Marley'), 'Ebenezer Marley');
  assert.equal(L.rpWikiTarget(hits[0], ''), 'Ebenezer');
  assert.equal(L.rpWikiTarget(hits[1], ' Marley '), 'Marley');
  assert.deepEqual(L.rpWikiHits(e, 'scrooge', true), []);
});

test('renaming a surname: the entry is renamed and the alias changed, links follow, one undo puts it all back', async () => {
  const files = {
    'Book/_project.md': '',
    'Book/One.md': 'Scrooge sat. [[Ebenezer Scrooge]] was cold.',
    'Book/Wiki/Ebenezer Scrooge.md': '---\ntype: wiki\naliases: [Scrooge]\n---\nA miser.',
  };
  const { p, store, folder } = project(files);
  const hits = p.rpWikiFind(folder, 'Scrooge', false);
  assert.deepEqual(hits.map((h) => h.kind), ['name', 'alias']);
  const { rec } = await p.rpReplace(await p.rpScan(folder, 'Scrooge', WW), 'Marley', 'Scrooge', hits);
  assert.equal(store.get('Book/One.md'), 'Marley sat. [[Ebenezer Marley]] was cold.');
  assert.equal(store.get('Book/Wiki/Ebenezer Marley.md'), '---\ntype: wiki\naliases: [Marley]\n---\nA miser.');
  await p.rpUndo(rec);
  assert.deepEqual([...store.entries()].sort(), Object.entries(files).sort());
});
