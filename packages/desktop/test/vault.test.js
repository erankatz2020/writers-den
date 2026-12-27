'use strict';
// The vault over a real folder on disk.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLibraryFs } = require('../src/library-fs');
const { createVault } = require('../src/vault');

async function library(t, contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-vault-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  for (const [rel, text] of Object.entries(contents)) put(rel, text);
  const trashed = [];
  const io = createLibraryFs(dir, async (full) => { trashed.push(path.relative(dir, full)); fs.rmSync(full, { recursive: true }); });
  const vault = createVault(io);
  await vault.load();
  return { dir, put, io, vault, files: vault.files, trashed, disk: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8') };
}

const BOOK = {
  'Heist/_project.md': '---\ntype: project\n---\n',
  'Heist/Chapters/1 Start.md': '---\nstatus: draft\ntags: [opening]\n---\nMarguerite met [[Margo|her double]] #night\n![[plan.png]]\n`[[not a link]]`\n',
  'Heist/Wiki/Margo.md': 'See [the start](../Chapters/1%20Start.md#top).\n',
  'Heist/plan.png': 'png',
  '.obsidian/app.json': '{}',
};

test('the tree, the books, properties, tags and links', async (t) => {
  const { files, vault } = await library(t, BOOK);
  const ch = files.get('Heist/Chapters/1 Start.md');
  assert.strictEqual(ch.basename, '1 Start');
  assert.strictEqual(ch.parent.parent.path, 'Heist');
  assert.strictEqual(ch.parent.parent.parent, files.root());
  assert.ok(files.root().isRoot() && !ch.parent.isRoot());
  assert.strictEqual(files.get('.obsidian/app.json'), null);
  assert.deepStrictEqual(vault.books(), [{ name: 'Heist', path: 'Heist' }]);
  assert.deepStrictEqual(files.frontmatter(ch), { status: 'draft', tags: ['opening'] });
  assert.deepStrictEqual(files.tags(ch), ['#opening', '#night']);
  assert.deepStrictEqual(files.links(ch), [{ link: 'Margo' }]);
  assert.strictEqual(files.resolveLink('margo', ch.path).path, 'Heist/Wiki/Margo.md');
  assert.strictEqual(files.resolveLink('Chapters/1 Start#x', ''), ch);
  assert.strictEqual(files.resolveLink('Nobody', ch.path), null);
  assert.deepStrictEqual(files.resolvedLinks()[ch.path], { 'Heist/Wiki/Margo.md': 1, 'Heist/plan.png': 1 });
});

test('a link prefers the note beside it over one with the same name elsewhere', async (t) => {
  const { files } = await library(t, { 'A/Key.md': '', 'B/Key.md': '', 'B/x.md': '[[Key]]' });
  assert.strictEqual(files.resolveLink('Key', 'B/x.md').path, 'B/Key.md');
  assert.strictEqual(files.link(files.get('A/Key.md')), '[[A/Key]]');
});

test('renaming a note rewrites the links to it and keeps the same file object', async (t) => {
  const { files, disk } = await library(t, BOOK);
  const margo = files.get('Heist/Wiki/Margo.md'), renames = [];
  files.onChange((type, f, old) => { if (type === 'rename') renames.push([old, f.path]); });
  await files.move(margo, 'Heist/Wiki/Margaret.md');
  assert.strictEqual(files.get('Heist/Wiki/Margaret.md'), margo);
  assert.match(disk('Heist/Chapters/1 Start.md'), /\[\[Margaret\|her double\]\]/);
  assert.match(disk('Heist/Chapters/1 Start.md'), /`\[\[not a link\]\]`/);
  assert.deepStrictEqual(renames, [['Heist/Wiki/Margo.md', 'Heist/Wiki/Margaret.md']]);
});

test('moving a folder keeps relative links and boards pointing at their files', async (t) => {
  const { files, disk } = await library(t, { ...BOOK, 'Heist/Board.canvas': JSON.stringify({ nodes: [{ type: 'file', file: 'Heist/Chapters/1 Start.md' }] }) });
  await files.move(files.get('Heist/Chapters'), 'Heist/Text/Parts');
  assert.match(disk('Heist/Wiki/Margo.md'), /\(\.\.\/Text\/Parts\/1%20Start\.md#top\)/);
  assert.strictEqual(JSON.parse(disk('Heist/Board.canvas')).nodes[0].file, 'Heist/Text/Parts/1 Start.md');
});

test('a move or a create never writes over another file', async (t) => {
  const { files, disk } = await library(t, { 'a.md': 'A', 'b.md': 'B' });
  await assert.rejects(files.move(files.get('a.md'), 'b.md'), /already exists/);
  await assert.rejects(files.create('b.md', 'new'), /already exists/);
  assert.strictEqual(disk('b.md'), 'B');
  await files.move(files.get('a.md'), 'A.md');
  assert.strictEqual(files.get('A.md').basename, 'A');
});

test('changing properties and text', async (t) => {
  const { files, disk, put } = await library(t, { 'n.md': '---\r\ntitle: One\r\n---\r\nBody\r\n', 'bad.md': '---\n: : :\n  - [\n---\nx\n' });
  const n = files.get('n.md');
  await files.processFrontMatter(n, (fm) => { fm.status = 'done'; });
  assert.strictEqual(disk('n.md'), '---\r\ntitle: One\r\nstatus: done\r\n---\r\nBody\r\n');
  assert.strictEqual(files.frontmatter(n).status, 'done');
  put('n.md', 'changed outside');
  await files.process(n, (text) => text + '!');
  assert.strictEqual(disk('n.md'), 'changed outside!');
  await assert.rejects(files.processFrontMatter(files.get('bad.md'), (fm) => { fm.a = 1; }));
  assert.match(disk('bad.md'), /: : :/);
});

test('changes made outside the app are picked up', async (t) => {
  const { dir, put, vault, files } = await library(t, { 'Book/one.md': 'one' });
  put('Book/New/two.md', '[[one]]');
  put('Book/one.md', 'one, longer #tag');
  await vault.refresh(['Book/New', 'Book/one.md']);
  assert.ok(files.get('Book/New/two.md'));
  assert.deepStrictEqual(files.tags(files.get('Book/one.md')), ['#tag']);
  fs.rmSync(path.join(dir, 'Book/New'), { recursive: true });
  await vault.refresh(['Book/New']);
  assert.strictEqual(files.get('Book/New/two.md'), null);
  assert.strictEqual(files.markdown().length, 1);
});

test('trash goes through the computer, and nothing reaches outside the library', async (t) => {
  const { files, vault, trashed, io } = await library(t, { 'a.md': 'A' });
  await files.trash(files.get('a.md'));
  assert.deepStrictEqual(trashed, ['a.md']);
  assert.strictEqual(files.get('a.md'), null);
  await assert.rejects(vault.raw.read('../secret'), /Outside/);
  await assert.rejects(io.read('a/../../x'), /Outside/);
  await assert.rejects(io.remove('/'), /itself/);
});

test('the watcher reports a new file', async (t) => {
  const { io, put } = await library(t, { 'a.md': 'A' });
  let stop;
  t.after(() => stop());
  const seen = new Promise((resolve, reject) => {
    const give = setTimeout(() => reject(new Error('nothing reported')), 10000);
    stop = io.watch((paths) => { if (paths.includes('late.md')) { clearTimeout(give); resolve(); } }, 50);
  });
  setTimeout(() => put('late.md', 'x'), 300);
  await seen;
});

test('a rename outside the app that only changes capital letters leaves one file', async (t) => {
  const { dir, vault, files } = await library(t, { 'Book/key.md': 'x' });
  fs.renameSync(path.join(dir, 'Book/key.md'), path.join(dir, 'Book/Key.md'));
  await vault.refresh(['Book/key.md', 'Book/Key.md']);
  assert.deepStrictEqual(files.markdown().map((f) => f.path), ['Book/Key.md']);
});
