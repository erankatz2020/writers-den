'use strict';
// Comments and wiki names in the desktop's text, on a real folder.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FakeEl } = require('../../core/test/fake-dom');
const { createLibraryFs } = require('../src/library-fs');
const { createVault } = require('../src/vault');
const { loadSettings } = require('../src/settings');
const { createDesktopHost } = require('../src/host');
const { createComments } = require('../src/comments');
const { WikiNames } = require('../../core/src/ui/wiki-names');
const { parseNotepad } = require('../../core/src/logic/notepad');

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
async function library(t, contents, extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-comments-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, text] of Object.entries(contents)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  const vault = createVault(createLibraryFs(dir, async () => {}));
  await vault.load();
  const settings = await loadSettings(vault.raw);
  const host = createDesktopHost({ vault, settings, doc: { body: new FakeEl('body'), defaultView: { setTimeout: () => 0, clearTimeout() {} } }, app: Object.assign({ currentProject: () => 'Heist', contextProject: () => 'Heist', redrawNotepad() {}, flush: async () => [] }, extra) });
  return { dir, vault, host, settings };
}
const BOOK = {
  'Heist/_project.md': '---\ntype: project\n---\n',
  'Heist/One.md': 'Mira opened\nthe safe. מירה חייכה.',
  'Heist/Wiki/Mira.md': '---\ntype: wiki\nwiki-category: character\naliases: מירה\n---\nThe thief.',
  'Heist/Wiki/Quiet.md': '---\ntype: wiki\ndetect: false\n---\n',
  'Sea/_project.md': '---\ntype: project\n---\n',
  'Sea/One.md': 'Mira again.',
};

test('a comment and a task go into the book’s Notepad with the passage, and the text is drawn again', async (t) => {
  const { dir, vault, host } = await library(t, BOOK);
  let drawn = 0, words = 'Which safe?';
  const said = [];
  // Until the word that it was added, which comes last; a slow disk only makes it take longer.
  const told = async (n) => { for (let i = 0; i < 200 && said.length < n; i++) await tick(); };
  host.ui.notice = (x) => said.push(x);
  host.ui.editText = (title, quote, value, ok, done) => done(words);
  const file = vault.files.get('Heist/One.md');
  const comments = createComments({ host, tabs: () => ({ activeFile: () => file, selection: () => 'opened\nthe safe', selectionPlace: () => '#1 · Mira ⟨…⟩ .', repaint: () => drawn++ }) });
  comments.run.comment(); await told(1);
  words = 'Check the lock'; comments.run['comment-task'](); await told(2);
  const list = parseNotepad(fs.readFileSync(path.join(dir, 'Heist/_notepad.md'), 'utf8')).comments;
  assert.deepStrictEqual(list.map((c) => [c.kind, c.path, c.passage, c.text]).sort(), [['comment', 'Heist/One.md', 'opened the safe', 'Which safe?'], ['task', 'Heist/One.md', 'opened the safe', 'Check the lock']]);
  assert.strictEqual(drawn, 2);
  await comments.load();
  assert.strictEqual(drawn, 2, 'nothing new, nothing drawn');
  assert.match(said[0], /Comment added/);
});

test('with nothing selected, no comment is asked for', async (t) => {
  const { vault, host } = await library(t, BOOK);
  const said = [];
  host.ui.notice = (x) => said.push(x);
  host.ui.editText = () => assert.fail('no window');
  let file = vault.files.get('Heist/One.md');
  const comments = createComments({ host, tabs: () => ({ activeFile: () => file, selection: () => ' ', repaint() {} }) });
  comments.run.comment(); file = null; await comments.run['send-notepad']();
  assert.deepStrictEqual(said, ['Select some text first.', 'Open a note and select some text first.']);
});

test('wiki names: only the book’s own entries, with aliases in any language, and none that opted out', async (t) => {
  const { vault, host, settings } = await library(t, BOOK);
  const names = new WikiNames(host);
  const own = names.for(vault.files.get('Heist/One.md'));
  assert.deepStrictEqual([...new Set([...own.byName.values()].map((f) => f.path))], ['Heist/Wiki/Mira.md']);
  assert.strictEqual(own.byName.size, 2);
  assert.strictEqual(names.for(vault.files.get('Sea/One.md')).regs.length, 0);
  assert.strictEqual(own.colorOf(vault.files.get('Heist/Wiki/Mira.md')), null);
  assert.strictEqual(names.for(vault.files.get('Heist/One.md')), own, 'kept until something changes');
  settings.get().wiki.underline = 'category'; names.forget();
  assert.ok(names.for(vault.files.get('Heist/One.md')).colorOf(vault.files.get('Heist/Wiki/Mira.md')));
  assert.strictEqual(names.homeOf(vault.files.get('Heist/Wiki/Mira.md'), 'Sea'), 'Heist');
});
