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
// The core's file service over that vault: what the plugin's project methods now call (host.pf).
function hostOver(app) {
  const { createProjectFiles } = require('../packages/core/src/ui/project');
  const mc = app.metadataCache, v = app.vault;
  const host = {
    settings: { get: () => ({ outlineOwnsOrder: true }) },
    project: { folderOf: () => null },
    files: {
      get: (p) => v.getAbstractFileByPath(p), read: (f) => v.read(f), cachedRead: (f) => v.cachedRead(f), process: (f, fn) => v.process(f, fn),
      create: (p, x) => v.create(p, x), createFolder: (p) => v.createFolder(p), move: (f, to) => app.fileManager.renameFile(f, to),
      processFrontMatter: (f, fn) => app.fileManager.processFrontMatter(f, fn), normalizePath: (p) => p.replace(/\/+/g, '/').replace(/^\//, ''),
      frontmatter: (f) => (mc.getFileCache(f) || {}).frontmatter || null, links: (f) => (mc.getFileCache(f) || {}).links || [],
      resolveLink: (l, from) => mc.getFirstLinkpathDest(l, from),
    },
  };
  host.pf = createProjectFiles(host);
  return host;
}
function fakePlugin() {
  const p = Object.create(L.WritersDen.prototype);
  p.app = fakeApp();
  p.host = hostOver(p.app);
  p.settings = { outlineOwnsOrder: true };
  p.openHome = async () => {}; p.openManuscript = async () => {}; p.checkNotepadContext = () => {}; p.addToDen = () => {};
  return p;
}
const orderOf = (p, path) => { const f = p.app.vault.getAbstractFileByPath(path); return f ? f.text.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) : null; };
const kids = (p, path) => p.app.vault.getAbstractFileByPath(path).children.map((f) => f.name).sort();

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
