'use strict';
// Chapters folder: new projects keep their chapters in a folder of their own; older projects can move theirs there.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, obsidian } = require('./load-plugin');
const L = loadPlugin();

// ---- a small stand-in for Obsidian's vault, enough for the project code ----
function fakeApp() {
  const items = new Map();
  const root = { path: '/', name: '', children: [], isRoot: () => true };
  const parentOf = (path) => { const i = path.lastIndexOf('/'); return i < 0 ? root : items.get(path.slice(0, i)); };
  const attach = (f) => { f.parent = parentOf(f.path); f.parent.children.push(f); items.set(f.path, f); };
  const detach = (f) => { f.parent.children = f.parent.children.filter((x) => x !== f); items.delete(f.path); };
  const fileAt = (path, text) => {
    const f = Object.assign(new obsidian.TFile(), { path, name: path.split('/').pop(), text, stat: { mtime: Date.now(), ctime: Date.now() } });
    f.extension = f.name.includes('.') ? f.name.split('.').pop() : '';
    f.basename = f.name.replace(/\.[^.]*$/, '');
    return f;
  };
  const frontmatter = (text) => {
    const m = /^---\n([\s\S]*?)\n---/.exec(text || '');
    if (!m) return undefined;
    const fm = {};
    for (const l of m[1].split('\n')) { const k = /^([\w-]+):\s*(.*)$/.exec(l); if (k) fm[k[1]] = /^\d+$/.test(k[2]) ? Number(k[2]) : k[2].replace(/^"(.*)"$/, '$1'); }
    return fm;
  };
  const vault = {
    getRoot: () => root,
    getAbstractFileByPath: (p) => (p === '/' || p === '' ? root : items.get(p) || null),
    async createFolder(path) { if (items.has(path)) throw new Error('exists'); attach({ path, name: path.split('/').pop(), children: [] }); },
    async create(path, text) { if (items.has(path)) throw new Error('exists: ' + path); const f = fileAt(path, text); attach(f); return f; },
    async read(f) { return f.text; },
    async cachedRead(f) { return f.text; },
    async process(f, fn) { f.text = fn(f.text); return f.text; },
    getFiles: () => [...items.values()].filter((f) => !f.children),
    getMarkdownFiles: () => [...items.values()].filter((f) => !f.children && f.extension === 'md'),
    getAllLoadedFiles: () => [root, ...items.values()],
  };
  const metadataCache = {
    getFileCache(f) {
      if (!f || f.children) return null;
      const links = [...String(f.text).matchAll(/\[\[([^\]|#]+)/g)].map((m) => ({ link: m[1] }));
      return { frontmatter: frontmatter(f.text), links };
    },
    getFirstLinkpathDest(link) { return vault.getMarkdownFiles().find((f) => f.basename === link.split('/').pop()) || null; },
  };
  const fileManager = {
    async renameFile(f, to) { detach(f); f.path = to; f.name = to.split('/').pop(); attach(f); },
    async processFrontMatter(f, fn) {
      const fm = frontmatter(f.text) || {};
      fn(fm);
      const body = String(f.text).replace(/^---\n[\s\S]*?\n---\n?/, '');
      f.text = '---\n' + Object.entries(fm).map(([k, v]) => k + ': ' + v).join('\n') + '\n---\n' + body;
    },
  };
  const workspace = { getLeaf: () => ({ openFile: async () => {} }) };
  return { vault, metadataCache, fileManager, workspace, items };
}
function fakePlugin() {
  const p = Object.create(L.WritersDen.prototype);
  p.app = fakeApp();
  p.settings = { outlineOwnsOrder: true };
  p.openHome = async () => {}; p.openManuscript = async () => {}; p.checkNotepadContext = () => {}; p.addToDen = () => {};
  return p;
}
const orderOf = (p, path) => { const f = p.app.vault.getAbstractFileByPath(path); return f ? f.text.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) : null; };
const kids = (p, path) => p.app.vault.getAbstractFileByPath(path).children.map((f) => f.name).sort();

test('the chapters folder name: the property first, then a folder with a default name', () => {
  const none = () => false;
  assert.equal(L.chDirName({ 'chapters-folder': 'Draft' }, none), 'Draft');
  assert.equal(L.chDirName({ 'chapters-folder': ' /Chapters/ ' }, none), 'Chapters');
  assert.equal(L.chDirName({}, (n) => n === 'Chapters'), 'Chapters');
  assert.equal(L.chDirName(null, (n) => n === 'פרקים'), 'פרקים');
  assert.equal(L.chDirName({ type: 'project' }, none), null);
  assert.equal(L.chDefaultName('book', 'en'), 'Chapters');
  assert.equal(L.chDefaultName('book', 'he'), 'פרקים');
  assert.equal(L.chDefaultName('academic', 'en'), 'Sections');
});

test('which notes to move: linked ones are ticked; with no links at all, every chapter-like note is', () => {
  const plan = L.chMovePlan([
    { name: 'Chapter 1.md', type: '', linked: true },
    { name: 'Research notes.md', type: '', linked: false },
    { name: 'Outline.md', type: 'outline', linked: false },
    { name: '_notepad.md', type: '', linked: false },
    { name: 'Map.canvas', type: '', linked: false },
  ]);
  assert.deepEqual(plan, [{ name: 'Chapter 1.md', tick: true }, { name: 'Research notes.md', tick: false }]);
  assert.deepEqual(L.chMovePlan([{ name: 'A.md', type: '' }, { name: 'B.md', type: 'scene' }]).map((x) => x.tick), [true, true]);
  // the outline links chapters elsewhere (already moved), so an unlinked note here stays unticked
  assert.deepEqual(L.chMovePlan([{ name: 'Notes.md', type: '' }], true), [{ name: 'Notes.md', tick: false }]);
});

test('a new book project puts Chapter 1 in a Chapters folder', async () => {
  const p = fakePlugin();
  assert.equal(await p.createProject({ name: 'Book', location: '', lang: 'en', structure: 'chapters', count: 3, chapter1: true, extras: {} }), true);
  assert.deepEqual(kids(p, 'Book'), ['Chapters', 'Outline.md', '_order.md', '_project.md']);
  assert.deepEqual(kids(p, 'Book/Chapters'), ['Chapter 1.md', '_order.md']);
  assert.match(p.app.vault.getAbstractFileByPath('Book/_project.md').text, /\nchapters-folder: Chapters\n/);
  assert.deepEqual(orderOf(p, 'Book/_order.md'), ['Chapters', 'Outline.md']);
  assert.deepEqual(orderOf(p, 'Book/Chapters/_order.md'), ['Chapter 1.md']);
  const proj = p.app.vault.getAbstractFileByPath('Book');
  assert.equal(p.chaptersFolder(proj).path, 'Book/Chapters');
});

test('a Hebrew project names the folder פרקים, and an academic one keeps its sections in Sections', async () => {
  const p = fakePlugin();
  await p.createProject({ name: 'ספר', location: '', lang: 'he', structure: 'chapters', count: 0, chapter1: false, extras: {} });
  assert.deepEqual(kids(p, 'ספר'), ['Outline.md', '_order.md', '_project.md', 'פרקים']);
  await p.createProject({ name: 'Paper', location: 'Work', lang: 'en', kind: 'academic', template: 'paper', style: 'apa', extras: {} });
  assert.deepEqual(kids(p, 'Work/Paper'), ['Manuscript.md', 'Outline.md', 'Sections', '_order.md', '_project.md']);
  assert.deepEqual(orderOf(p, 'Work/Paper/Sections/_order.md'), ['Abstract.md', 'Introduction.md', 'Method.md', 'Results.md', 'Discussion.md']);
  const ex = await p.exCollect(p.app.vault.getAbstractFileByPath('Work/Paper'));
  assert.deepEqual(ex.map((c) => c.name), ['Abstract', 'Introduction', 'Method', 'Results', 'Discussion']);
});

// An older project: chapters and a working note side by side at the top.
async function oldProject(p) {
  const v = p.app.vault;
  await v.createFolder('Old');
  await v.create('Old/_project.md', '---\ntype: project\n---\n');
  await v.create('Old/Outline.md', '---\ntype: outline\n---\n\n## [[Two]]\n\n## [[One]]\n');
  await v.create('Old/One.md', 'one');
  await v.create('Old/Two.md', 'two');
  await v.create('Old/Notes.md', 'working note');
  await v.create('Old/_order.md', '---\ntype: order\n---\n\n- Outline.md\n- Two.md\n- Notes.md\n- One.md\n');
  return v.getAbstractFileByPath('Old');
}

test('an older project keeps working: its chapters are at the top', async () => {
  const p = fakePlugin(), proj = await oldProject(p);
  assert.equal(p.chaptersFolder(proj), null);
  assert.equal(p.chapterHome(proj), proj);
  assert.deepEqual((await p.exCollect(proj)).map((c) => c.name), ['Two', 'Notes', 'One']);
});

test('moving an older project’s chapters: linked notes move in order, the working note stays', async () => {
  const p = fakePlugin(), proj = await oldProject(p);
  const plan = p.chapterMoveCandidates(proj);
  assert.deepEqual(plan, [{ name: 'Notes.md', tick: false }, { name: 'One.md', tick: true }, { name: 'Two.md', tick: true }]);
  const res = await p.moveChaptersToFolder(proj, 'Chapters', plan.filter((x) => x.tick).map((x) => x.name));
  assert.deepEqual(res, { moved: 2, skipped: [] });
  assert.deepEqual(kids(p, 'Old'), ['Chapters', 'Notes.md', 'Outline.md', '_order.md', '_project.md']);
  assert.deepEqual(orderOf(p, 'Old/Chapters/_order.md'), ['Two.md', 'One.md']);
  assert.deepEqual(orderOf(p, 'Old/_order.md'), ['Chapters', 'Outline.md', 'Notes.md']);
  assert.match(p.app.vault.getAbstractFileByPath('Old/_project.md').text, /chapters-folder: Chapters/);
  assert.equal(p.chaptersFolder(proj).path, 'Old/Chapters');
  assert.deepEqual((await p.exCollect(proj)).map((c) => c.name), ['Two', 'One']);
  assert.deepEqual(p.chapterMoveCandidates(proj), [{ name: 'Notes.md', tick: false }]);
});

test('a note whose name is already taken in the folder is left in place', async () => {
  const p = fakePlugin(), proj = await oldProject(p);
  await p.app.vault.createFolder('Old/Chapters');
  await p.app.vault.create('Old/Chapters/One.md', 'other one');
  const res = await p.moveChaptersToFolder(proj, 'Chapters', ['One.md', 'Two.md']);
  assert.deepEqual(res, { moved: 1, skipped: ['One'] });
  assert.equal(p.app.vault.getAbstractFileByPath('Old/One.md').text, 'one');
});

test('the outline orders the chapters inside the chapters folder', async () => {
  const p = fakePlugin(), proj = await oldProject(p);
  await p.moveChaptersToFolder(proj, 'Chapters', ['One.md', 'Two.md']);
  const ol = p.app.vault.getAbstractFileByPath('Old/Outline.md');
  ol.text = '---\ntype: outline\n---\n\n## [[One]]\n\n## [[Two]]\n';
  assert.equal(await p.syncOutlineOrder(ol), true);
  assert.deepEqual(orderOf(p, 'Old/Chapters/_order.md'), ['One.md', 'Two.md']);
});

test('a new chapter goes in the chapters folder, made again if it was removed', async () => {
  const p = fakePlugin();
  await p.createProject({ name: 'B', location: '', lang: 'en', structure: 'chapters', count: 0, chapter1: false, extras: {} });
  const proj = p.app.vault.getAbstractFileByPath('B');
  assert.equal((await p.newChapterFolder(proj)).path, 'B/Chapters');
  p.app.items.delete('B/Chapters'); proj.children = proj.children.filter((f) => f.name !== 'Chapters');
  assert.equal(p.chaptersFolder(proj), null);
  assert.equal((await p.newChapterFolder(proj)).path, 'B/Chapters');
  const old = await oldProject(p);
  assert.equal(await p.newChapterFolder(old), old);
});

test('chapter numbers: the Shelf and Organizer order follows them, and a drag gives new numbers', async () => {
  const p = fakePlugin(), v = p.app.vault;
  await v.createFolder('Book'); await v.createFolder('Book/Chapters');
  await v.create('Book/Chapters/Burn Notice.md', '---\nchapter: 16\n---\nText');
  await v.create('Book/Chapters/He Took the Cat.md', '---\nchapter: 5\n---\nText');
  await v.create('Book/Chapters/World.md', '---\nchapter: 1\n---\nText');
  await v.create('Book/Chapters/Loose notes.md', 'No number');
  const folder = v.getAbstractFileByPath('Book/Chapters');
  const byName = folder.children.slice().sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(p.byChapterNumber(byName).map((f) => f.basename), ['World', 'He Took the Cat', 'Loose notes', 'Burn Notice']);
  // Burn Notice dragged up to second place
  await p.renumberFromOrder(folder, ['World.md', 'Burn Notice.md', 'He Took the Cat.md', 'Loose notes.md']);
  const num = (n) => p.chapterNum(v.getAbstractFileByPath('Book/Chapters/' + n));
  assert.deepEqual([num('World.md'), num('Burn Notice.md'), num('He Took the Cat.md'), num('Loose notes.md')], [1, 2, 3, null]);
});
