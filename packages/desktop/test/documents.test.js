'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLibraryFs } = require('../src/library-fs');
const { createVault } = require('../src/vault');
const { createDocuments, thrownAway } = require('../src/documents');

async function setup(t, text = 'one\n', delay = 100000) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-docs-'));
  const at = path.join(dir, 'n.md');
  fs.writeFileSync(at, text);
  const vault = createVault(createLibraryFs(dir, async () => {}));
  await vault.load();
  const reloaded = [];
  const docs = createDocuments(vault.files, { delay, onReload: (d) => reloaded.push(d.text()) });
  const seen = [];
  vault.files.onChange((type, file) => seen.push(docs.changed(type, file)));
  t.after(() => { docs.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const doc = await docs.open(vault.files.get('n.md'));
  return {
    dir, vault, docs, doc, reloaded,
    type: (s) => docs.change(doc, () => s),
    disk: () => fs.readFileSync(at, 'utf8'),
    outside: async (s) => { fs.writeFileSync(at, s); await vault.refresh(['n.md']); await Promise.all(seen); },
  };
}

test('typing is saved, keeping the line endings and mark the file had', async (t) => {
  const { docs, doc, type, disk } = await setup(t, '\uFEFFa\r\nb\r\n');
  assert.strictEqual(doc.text(), 'a\nb\n');
  type('a\nb\nc\n');
  assert.ok(doc.dirty);
  assert.strictEqual(await docs.save(doc), true);
  assert.strictEqual(disk(), '\uFEFFa\r\nb\r\nc\r\n');
  assert.strictEqual(doc.problem, null);
});

test('it saves by itself after a pause', async (t) => {
  const { type, disk } = await setup(t, 'one', 20);
  type('two');
  await new Promise((r) => setTimeout(r, 200));
  assert.strictEqual(disk(), 'two');
});

test('a change from outside shows up in a note with nothing unsaved', async (t) => {
  const { doc, reloaded, outside } = await setup(t);
  await outside('from another app\n');
  assert.deepStrictEqual(reloaded, ['from another app\n']);
  assert.strictEqual(doc.dirty, false);
});

test('with unsaved text, an outside change is never written over until the writer chooses', async (t) => {
  const { docs, doc, type, disk, dir } = await setup(t);
  type('mine\n');
  fs.writeFileSync(path.join(dir, 'n.md'), 'theirs, unseen\n');   // before the watcher says anything
  assert.strictEqual(await docs.save(doc), false);
  assert.strictEqual(doc.problem, 'changed');
  assert.strictEqual(disk(), 'theirs, unseen\n');
  assert.strictEqual(await docs.close(doc), false);
  assert.strictEqual((await docs.flush()).length, 1);
  await docs.keepMine(doc);
  assert.strictEqual(disk(), 'mine\n');
});

test('the writer can take the outside version', async (t) => {
  const { docs, doc, type, disk, outside } = await setup(t);
  type('mine\n');
  await outside('theirs, longer\n');
  assert.strictEqual(doc.problem, 'changed');
  await docs.takeDisk(doc);
  assert.strictEqual(doc.text(), 'theirs, longer\n');
  assert.strictEqual(doc.dirty, false);
  assert.strictEqual(disk(), 'theirs, longer\n');
});

test('a note deleted outside is not brought back unless asked', async (t) => {
  const { docs, doc, type, disk, dir, vault } = await setup(t);
  type('mine\n');
  fs.rmSync(path.join(dir, 'n.md'));
  await vault.refresh(['n.md']);
  assert.strictEqual(await docs.save(doc), false);
  assert.strictEqual(doc.problem, 'gone');
  assert.ok(!fs.existsSync(path.join(dir, 'n.md')));
  await docs.keepMine(doc);
  assert.strictEqual(disk(), 'mine\n');
});

test('text typed while a save is under way is saved afterwards', async (t) => {
  const { docs, doc, type, disk } = await setup(t);
  type('first');
  const saving = docs.save(doc);
  await Promise.resolve();
  type('first and more');
  await saving;
  await docs.save(doc);
  assert.strictEqual(disk(), 'first and more');
  assert.strictEqual(doc.dirty, false);
  assert.strictEqual(doc.problem, null);
});

test('a note the writer throws away is told apart from one that vanished from the disk', async (t) => {
  const { vault, docs, doc, type, dir } = await setup(t);
  const thrown = [];
  vault.files.onChange((kind, file, old) => { if (thrownAway(kind, file, old)) thrown.push(file.path); });
  await vault.files.move(doc.file, 'm.md');
  assert.deepStrictEqual(thrown, []);
  type('last words\n');
  await vault.files.createFolder('Book');
  await vault.files.createFolder('Book/_trash');
  await vault.files.move(doc.file, 'Book/_trash/m.md');
  assert.deepStrictEqual(thrown, ['Book/_trash/m.md']);
  // What was typed just before goes with it.
  assert.ok(await docs.save(doc));
  assert.strictEqual(fs.readFileSync(path.join(dir, 'Book/_trash/m.md'), 'utf8'), 'last words\n');
  await vault.files.move(doc.file, 'Book/_trash/k.md');   // within the trash, and out of it
  await vault.files.move(doc.file, 'n.md');
  assert.strictEqual(thrown.length, 1);
  const other = await vault.files.create('o.md', 'x');
  await vault.files.trash(other);
  assert.deepStrictEqual(thrown.slice(1), ['o.md']);
  fs.rmSync(path.join(dir, 'n.md'));
  await vault.refresh(['n.md']);
  assert.strictEqual(thrown.length, 2);
});
