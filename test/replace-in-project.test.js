'use strict';
// Replace in project: finding the text (whole word, match case, Hebrew prefixes), the preview, replacing, and undo.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, obsidian } = require('./load-plugin');
const L = loadPlugin();
const R = require('../packages/core/src/logic/replace');   // the search, preview and undo pieces

const find = (text, word, opt) => R.rpFind(text, R.rpRegex(word, opt)).map((m) => m.text);
const replace = (text, word, by, opt) => R.rpApply(text, R.rpFind(text, R.rpRegex(word, opt)), by);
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
  assert.equal(R.rpRegex('   '), null);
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
  const ms = R.rpFind(t, R.rpRegex('Anna', WW));
  assert.equal(R.rpApply(t, [ms[0], ms[2]], 'Lena'), 'Lena, Anna, Lena.');
  assert.equal(R.rpApply(t, [], 'Lena'), t);
  assert.throws(() => R.rpApply('Bob, Anna, Anna.', ms, 'Lena'), /changed/);
});

test('the preview shows the words around a match on its own line', () => {
  const t = 'First line.\nShe said that Anna would come.\nLast line.';
  const [m] = R.rpFind(t, R.rpRegex('Anna', WW));
  assert.deepEqual(R.rpSnippet(t, m), { before: 'She said that ', after: ' would come.' });
  const long = 'x'.repeat(60) + ' Anna ' + 'y'.repeat(60);
  const s = R.rpSnippet(long, R.rpFind(long, R.rpRegex('Anna', WW))[0], 10);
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
  assert.deepEqual(R.rpWikiHits(e, 'anna').map((h) => h.kind + ':' + h.file.basename), ['name:Anna']);
  assert.deepEqual(R.rpWikiHits(e, 'anna', true), []);
  assert.deepEqual(R.rpWikiHits(e, ' Annie ').map((h) => h.kind + ':' + h.alias), ['alias:Annie']);
  assert.deepEqual(R.rpWikiHits(e, 'Ann'), []);
  assert.equal(R.rpWikiNameProblem('Lena'), '');
  assert.match(R.rpWikiNameProblem('Lena/2'), /cannot contain/);
  assert.match(R.rpWikiNameProblem(' '), /empty/);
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
  const hits = R.rpWikiHits(e, 'Scrooge');
  assert.deepEqual(hits.map((h) => h.kind + ':' + (h.alias || h.file.basename) + (h.part ? ' (part)' : '')), ['name:Ebenezer Scrooge (part)', 'alias:Scrooge']);
  assert.equal(R.rpWikiTarget(hits[0], 'Marley'), 'Ebenezer Marley');
  assert.equal(R.rpWikiTarget(hits[0], ''), 'Ebenezer');
  assert.equal(R.rpWikiTarget(hits[1], ' Marley '), 'Marley');
  assert.deepEqual(R.rpWikiHits(e, 'scrooge', true), []);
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

// ---- After a wiki entry is renamed: "Update N mentions of 'Old' in the book?" ----

test('a rename counts only when the name changed, not a move to another folder', () => {
  assert.deepEqual(R.rpRenamed('Book/Wiki/Anna.md', 'Book/Wiki/Lena.md'), { from: 'Anna', to: 'Lena' });
  assert.equal(R.rpRenamed('Book/Wiki/Anna.md', 'Book/Wiki/People/Anna.md'), null);
  assert.deepEqual(R.rpRenamed('Book/Wiki/Ebenezer Scrooge.md', 'Book/Wiki/People/Ebenezer Marley.md'), { from: 'Ebenezer Scrooge', to: 'Ebenezer Marley' });
});

test('match case is turned on when the name is also an everyday word in the book', () => {
  assert.equal(R.rpCaseMatters('Rose', ['Rose', 'rose']), true);
  assert.equal(R.rpCaseMatters('Rose', ['Rose', 'ROSE']), false);
  assert.equal(R.rpCaseMatters('Anna', ['Anna']), false);
  assert.equal(R.rpCaseMatters('דני', ['דני']), false);
});

// The project after Obsidian renamed the entry (and updated [[links]]), as the rename check sees it.
function renamed(files, from, to) {
  const t = project(files), f = t.file(from);
  return t.p.app.fileManager.renameFile(f, to).then(() => {
    t.p.projectFolder = (x) => (x.path.startsWith('Book/') ? t.folder : null);
    return { ...t, f };
  });
}
const ROSE_BOOK = {
  'Book/_project.md': '',
  'Book/One.md': 'Rose picked a rose. [[Rose]] smiled. Rosie waved.',
  'Book/Two.md': 'Rose’s garden.',
  'Book/Wiki/Rose.md': '---\ntype: wiki\naliases: [Rosie]\n---\nRose is the gardener.',
  'Book/Wiki/Places/Garden.md': '---\ntype: wiki\n---\nA garden.',
  'Book/Notes.md': 'Rose.',
  'Loose/Wiki/Tom.md': '---\ntype: wiki\n---\nTom.',
  'Loose/Story.md': 'Tom ran.',
};

test('after renaming a wiki entry: counts the old name in the book, whole word, match case for an everyday word', async () => {
  const { p, f } = await renamed(ROSE_BOOK, 'Book/Wiki/Rose.md', 'Book/Wiki/Lily.md');
  const ask = await p.rpRenameCheck(f, 'Book/Wiki/Rose.md');
  assert.equal(ask.find, 'Rose'); assert.equal(ask.replace, 'Lily');
  assert.equal(ask.matchCase, true);   // "a rose" stays
  assert.equal(ask.n, 3);              // One.md (Rose, not [[Rose]], not Rosie), Two.md (Rose’s), Notes.md
  assert.equal(ask.files, 3);
});

test('after renaming: the preview and undo it opens change only the mentions of the old name', async () => {
  const { p, store, f } = await renamed(ROSE_BOOK, 'Book/Wiki/Rose.md', 'Book/Wiki/Lily.md');
  const ask = await p.rpRenameCheck(f, 'Book/Wiki/Rose.md');
  const plan = await p.rpScan(ask.folder, ask.find, { wholeWord: true, matchCase: ask.matchCase });
  const { rec } = await p.rpReplace(plan, ask.replace, ask.find);
  assert.equal(store.get('Book/One.md'), 'Lily picked a rose. [[Lily]] smiled. Rosie waved.');
  assert.equal(store.get('Book/Two.md'), 'Lily’s garden.');
  await p.rpUndo(rec);
  assert.equal(store.get('Book/One.md'), 'Rose picked a rose. [[Lily]] smiled. Rosie waved.');
});

test('after renaming: no question when there is nothing to ask', async () => {
  // Moved to another category only.
  let t = await renamed(ROSE_BOOK, 'Book/Wiki/Rose.md', 'Book/Wiki/Places/Rose.md');
  assert.equal(await t.p.rpRenameCheck(t.f, 'Book/Wiki/Rose.md'), null);
  // Not a wiki entry.
  t = await renamed(ROSE_BOOK, 'Book/Notes.md', 'Book/Ideas.md');
  assert.equal(await t.p.rpRenameCheck(t.f, 'Book/Notes.md'), null);
  // A wiki entry outside any book.
  t = await renamed(ROSE_BOOK, 'Loose/Wiki/Tom.md', 'Loose/Wiki/Tim.md');
  assert.equal(await t.p.rpRenameCheck(t.f, 'Loose/Wiki/Tom.md'), null);
  // No mentions of the old name.
  t = await renamed(ROSE_BOOK, 'Book/Wiki/Places/Garden.md', 'Book/Wiki/Places/Orchard.md');
  assert.equal(await t.p.rpRenameCheck(t.f, 'Book/Wiki/Places/Garden.md'), null);
  // Renamed again before the question came up.
  t = await renamed(ROSE_BOOK, 'Book/Wiki/Rose.md', 'Book/Wiki/Lily.md');
  await t.p.app.fileManager.renameFile(t.f, 'Book/Wiki/Iris.md');
  assert.equal(await t.p.rpRenameCheck(t.f, 'Book/Wiki/Rose.md', 'Book/Wiki/Lily.md'), null);
});

test('a rename made by Replace in project (or its undo) does not ask again', async () => {
  const { p, folder, file } = project(WIKI_BOOK);
  const waits = [];
  global.window = { setTimeout: (fn) => { waits.push(fn); return waits.length; }, clearTimeout: (n) => { waits[n - 1] = null; } };
  try {
    const { rec } = await p.rpReplace(await p.rpScan(folder, 'Anna', WW), 'Lena', 'Anna', p.rpWikiFind(folder, 'Anna'));
    const f = Object.assign(file('Book/Wiki/Lena.md'), { extension: 'md' });
    p.rpOnRename(f, 'Book/Wiki/Anna.md');
    assert.equal(waits.length, 0);
    await p.rpUndo(rec);
    p.rpOnRename(Object.assign(file('Book/Wiki/Anna.md'), { extension: 'md' }), 'Book/Wiki/Lena.md');
    assert.equal(waits.length, 0);
    // A rename made by the writer does ask (after a moment): Lena (as it was before the undo) to Anna, here.
    p.rpOnRename(f, 'Book/Wiki/Lena.md');
    assert.equal(waits.length, 1);
    // Renamed twice in a row: one question, about the first name.
    const asked = [];
    p.rpRenameCheck = async (x, from, to) => { asked.push(from + ' > ' + to); return null; };
    p.rpOnRename(Object.assign(f, { path: 'Book/Wiki/Iris.md', basename: 'Iris' }), 'Book/Wiki/Anna.md');
    waits.filter(Boolean).forEach((fn) => fn());
    assert.deepEqual(asked, ['Book/Wiki/Lena.md > Book/Wiki/Iris.md']);
  } finally { delete global.window; }
});

test('after renaming a two-word entry with a list of aliases (the Demo Vault case): asks about the full old name only', async () => {
  const files = {
    'Book/_project.md': '---\ntype: project\n---\n',
    'Book/01-stave-one.md': '---\nchapter: 1\n---\n“It comes from other regions, Ebenezer Scrooge,” said Scrooge.',
    'Book/02-stave-two.md': 'Pay to Mr. Ebenezer Scrooge or his order. Ebenezer laughed.',
    'Book/Wiki/Ebenezer Scrooge.md': '---\ntype: wiki\naliases:\n  - Scrooge\n---\nA miser.',
  };
  const { p, f } = await renamed(files, 'Book/Wiki/Ebenezer Scrooge.md', 'Book/Wiki/Ebinezer Scrooge.md');
  const ask = await p.rpRenameCheck(f, 'Book/Wiki/Ebenezer Scrooge.md', 'Book/Wiki/Ebinezer Scrooge.md');
  assert.deepEqual({ find: ask.find, replace: ask.replace, matchCase: ask.matchCase, n: ask.n, files: ask.files },
    { find: 'Ebenezer Scrooge', replace: 'Ebinezer Scrooge', matchCase: false, n: 2, files: 2 });
});

// ---- Close spellings ("Ebenezer" in the book, "Ebinezer" in the wiki) ----

const near = (text, name) => R.rpNearList(R.rpNear(text, name), [name]);

test('typo distance: changed, added, left out, and swapped letters', () => {
  assert.equal(R.rpDist('ebenezer', 'ebinezer', 2), 1);
  assert.equal(R.rpDist('scrooge', 'scroge', 2), 1);
  assert.equal(R.rpDist('marley', 'mraley', 2), 1);
  assert.equal(R.rpDist('marley', 'marlie', 2), 2);
  assert.equal(R.rpDist('cratchit', 'tim', 1), 2);   // stops counting above the limit
});

test('finds close spellings of a name: same words, a small typo each, case alone does not count', () => {
  const t = 'Pay Mr. Ebenezer Scrooge now. Ebinezer Scrooge here, EBINEZER SCROOGE there. Ebenezer Scroge too. Ebenezer’s hat. Ebenezer\nScrooge.';
  assert.deepEqual(near(t, 'Ebinezer Scrooge'), [{ text: 'Ebenezer Scroge', n: 1 }, { text: 'Ebenezer Scrooge', n: 1 }]);
});

test('a full name shares its typos between its words, so a short word can have one', () => {
  assert.deepEqual(near('Erab Flotzi came.', 'Eran Flotzi'), [{ text: 'Erab Flotzi', n: 1 }]);
  assert.deepEqual(near('David boggo drank.', 'David bogo'), [{ text: 'David boggo', n: 1 }]);
  assert.deepEqual(near('Davib Bogo drank.', 'David Bogo'), [{ text: 'Davib Bogo', n: 1 }]);
  assert.deepEqual(near('Eran Flotxi came.', 'Eran Flotzi'), [{ text: 'Eran Flotxi', n: 1 }]);
  assert.deepEqual(near('Iran Flotzi came.', 'Eran Flotzi'), []);            // another first letter is another name
  assert.deepEqual(near('Erab Flotxi came.', 'Eran Flotzi'), [{ text: 'Erab Flotxi', n: 1 }]);   // two typos in a name of ten letters
  assert.deepEqual(near('Jo Bloggs.', 'Jo Bloggz'), [{ text: 'Jo Bloggs', n: 1 }]);
  assert.deepEqual(near('Ja Bloggs.', 'Jo Bloggz'), []);                       // a word under 4 letters must match exactly
  assert.deepEqual(near('Erab Flotxo came.', 'Eran Flotzi'), []);             // three typos is too many
});

test('close spellings stay careful: short names, other first letters, lower-case words, links and properties', () => {
  assert.deepEqual(near('Tom met Tim.', 'Tom'), []);                       // too short to check
  assert.deepEqual(near('Marley and Harley.', 'Marley'), []);              // a different first letter is another name
  assert.deepEqual(near('Belle ate. Her belly ached.', 'Belle'), []);       // a lower-case word is not the name
  assert.deepEqual(near('Bella came.', 'Belle'), [{ text: 'Bella', n: 1 }]);
  assert.deepEqual(near('---\nname: Ebenezer Scrooge\n---\n[[Ebenezer Scrooge]] `Ebenezer Scrooge`', 'Ebinezer Scrooge'), []);
  assert.deepEqual(near('Ebenezer Marley', 'Ebinezer Scrooge'), []);       // every word must be close
  assert.deepEqual(near('Ebenezer', 'Ebinezer Scrooge'), []);              // same number of words
  assert.equal(R.rpNearOk('Bob'), false); assert.equal(R.rpNearOk('Ebinezer Scrooge'), true);
});

const CAROL = {
  'Book/_project.md': '',
  'Book/01.md': 'Mr. Ebenezer Scrooge sat. Ebenezer Scrooge rose. Jacob Marley was dead.',
  'Book/02.md': 'Pay Ebenezer Scrooge. Jacob Marly again.',
  'Book/Wiki/Ebinezer Scrooge.md': '---\ntype: wiki\naliases: [Scrooge]\n---\nA miser.',
  'Book/Wiki/Jacob Marley.md': '---\ntype: wiki\n---\nHis partner.',
  'Book/Wiki/Belle.md': '---\ntype: wiki\n---\nHis fiancée.',
  'Book/Wiki/Bella.md': '---\ntype: wiki\n---\nSomeone else.',
};

test('after renaming with no exact mentions: offers the close spellings of the old name, but never the new name', async () => {
  // "Ebinezer Scrooge" renamed to "Ebenezar Scrooge": the book's "Ebenezer Scrooge" is a close spelling of the old name.
  let t = await renamed(CAROL, 'Book/Wiki/Ebinezer Scrooge.md', 'Book/Wiki/Ebenezar Scrooge.md');
  let ask = await t.p.rpRenameCheck(t.f, 'Book/Wiki/Ebinezer Scrooge.md', 'Book/Wiki/Ebenezar Scrooge.md');
  assert.equal(ask.n, 0);
  assert.deepEqual(ask.near, [{ text: 'Ebenezer Scrooge', n: 3 }]);
  // The preview it opens finds them, and replacing them works with undo.
  const plan = await t.p.rpScan(ask.folder, ask.find, { wholeWord: true, also: ask.near.map((x) => x.text) });
  assert.equal(plan.reduce((s, it) => s + it.matches.length, 0), 3);
  const { rec } = await t.p.rpReplace(plan, ask.replace, ask.find);
  assert.equal(t.store.get('Book/01.md'), 'Mr. Ebenezar Scrooge sat. Ebenezar Scrooge rose. Jacob Marley was dead.');
  await t.p.rpUndo(rec);
  assert.equal(t.store.get('Book/01.md'), CAROL['Book/01.md']);
  // Fixing the typo the other way ("Ebinezer" to the book's "Ebenezer"): nothing to ask.
  t = await renamed(CAROL, 'Book/Wiki/Ebinezer Scrooge.md', 'Book/Wiki/Ebenezer Scrooge.md');
  assert.equal(await t.p.rpRenameCheck(t.f, 'Book/Wiki/Ebinezer Scrooge.md', 'Book/Wiki/Ebenezer Scrooge.md'), null);
});

test('also-spellings in one scan: overlapping matches are counted once', async () => {
  const { p, folder } = project({ 'Book/_project.md': '', 'Book/One.md': 'Ebenezer Scrooge and Ebinezer Scrooge.' });
  const plan = await p.rpScan(folder, 'Ebinezer Scrooge', { wholeWord: true, also: ['Ebenezer Scrooge', 'Ebinezer Scrooge'] });
  assert.deepEqual(plan[0].matches.map((m) => m.text), ['Ebenezer Scrooge', 'Ebinezer Scrooge']);
});

test('Check wiki spellings: lists names the book spells differently, never another entry\'s name', async () => {
  const { p, folder } = project(CAROL);
  const rows = await p.rpSpellCheck(folder);
  assert.deepEqual(rows.map((r) => [r.name, r.kind, r.exact, r.near.map((x) => x.text + ':' + x.n).join(', ')]), [
    ['Ebinezer Scrooge', 'name', 0, 'Ebenezer Scrooge:3'],
    ['Jacob Marley', 'name', 1, 'Jacob Marly:1'],
  ]);
});
