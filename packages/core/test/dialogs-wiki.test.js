'use strict';
// The wiki dialogs, built in the core with a fake host: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/ui/dialogs-wiki');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

const tick = () => new Promise((r) => setImmediate(r));
const btn = (el, text) => el.all().find((e) => e.tag === 'button' && e.text === text);
// the text of an element with its pieces joined as they read (no spaces added)
const flat = (e) => (e.text || '') + (e.children || []).map((c) => (c.textContent !== undefined && !c.children ? c.textContent : flat(c))).join('');
function host(files) {
  const h = fakeHost();
  h.state.vault = fakeVault(files || {});
  return h;
}

test('Set wiki categories: shows the plan by category, writes it, and the notice has an Undo', async () => {
  const h = host({ 'Book/Wiki/Mara.md': 'x', 'Book/Wiki/Reef.md': 'y' });
  const mara = h.state.vault.get('Book/Wiki/Mara.md'), reef = h.state.vault.get('Book/Wiki/Reef.md');
  h.state.migrationPlan = [{ file: mara, key: 'character' }, { file: reef, key: 'location' }];
  let refreshed = 0;
  D.wikiCategoryDialog(h, 'Book', () => refreshed++);
  const { el } = h.state.dialog;
  assert.match(el.textAll(), /2 entries sit in a folder that works as its category/);
  assert.equal(el.byClass('wr-wk-plan-h').length, 2);
  btn(el, 'Set categories').click(); await tick(); await tick();
  assert.ok(h.calls.includes('applyPlan:2'));
  assert.equal(h.state.dialog.closed(), 1);
  assert.equal(refreshed, 1);
  const note = h.state.lastNotice;
  assert.match(note.text.textAll(), /Set the category of 2 wiki entries/);
  const undo = note.text.all().find((e) => e.tag === 'button' && e.text === 'Undo');
  undo.click(); await tick(); await tick();
  assert.ok(h.calls.includes('undoPlan:2'));
  assert.ok(h.calls.includes('notice:Undone: 2 entries back as before.'));
  assert.equal(refreshed, 2);
});

test('Set wiki categories: with nothing to do it says so and has no button', () => {
  const h = host();
  h.state.migrationPlan = [];
  D.wikiCategoryDialog(h, 'Book');
  const { el } = h.state.dialog;
  assert.match(el.textAll(), /Nothing to do/);
  assert.equal(btn(el, 'Set categories'), undefined);
});

test('Where this page appears: finds the notes that name it, skips wiki pages, sorts by count', async () => {
  const h = host({
    '_project.md': '---\ntype: project\n---\n',
    'Mara.md': '---\ntype: wiki\naliases: [Captain]\n---\nabout her',
    'Ch1.md': 'Mara walked. Then Mara ran, and the Captain smiled.',
    'Ch2.md': 'Nothing here.',
    'Ch3.md': 'Once, Mara.',
    'Reef.md': '---\ntype: wiki\n---\nMara loved it.',
  });
  h.state.names = () => ['Mara', 'Captain'];
  h.state.projectFolder = h.state.vault.get('') || null;
  const file = h.state.vault.get('Mara.md');
  D.wikiMentionsDialog(h, file);
  await tick(); await tick(); await tick();
  const { el } = h.state.dialog;
  assert.match(el.byClass('wr-np-hint')[0].text, /Searching for: Mara, Captain/);
  const rows = el.byClass('wr-wk-row');
  assert.equal(rows.length, 2, 'Ch2 has none and Reef is a wiki page');
  assert.match(rows[0].byClass('wr-wk-t')[0].text, /Ch1 · 3 mentions/);
  assert.match(rows[1].byClass('wr-wk-t')[0].text, /Ch3 · 1 mention$/);
  rows[0].click();
  assert.ok(h.calls.includes('openFile:Ch1.md'));
  assert.equal(h.state.dialog.closed(), 1);
});

test('Where this page appears: says so when nothing mentions it', async () => {
  const h = host({ 'Mara.md': '---\ntype: wiki\n---\n', 'Ch1.md': 'nothing' });
  h.state.names = () => ['Mara'];
  D.wikiMentionsDialog(h, h.state.vault.get('Mara.md'));
  await tick(); await tick(); await tick();
  assert.match(h.state.dialog.el.textAll(), /No mentions in this project yet/);
});

const ask = (over) => Object.assign({ folder: { name: 'Book', path: 'Book' }, find: 'Mara', replace: 'Maria', matchCase: true, n: 3, files: 2, near: [{ text: 'Marra', n: 1 }] }, over);

test('Renamed entry: the title counts the mentions; No closes; Yes opens Replace with the boxes filled', () => {
  const h = host();
  D.renameMentionsDialog(h, ask());
  assert.equal(h.state.dialogTitle, 'Update 3 mentions of “Mara” in the book?');
  const { el } = h.state.dialog;
  assert.match(el.textAll(), /appears as plain text 3 times in 2 notes of Book/);
  assert.match(el.all().map(flat).join('|'), /Also found 1 close spelling, perhaps typos: Marra \(1\)\. They are in the preview too/);
  assert.match(el.textAll(), /“mara” in lower case is left alone/);
  btn(el, 'Yes, show me').click();
  assert.ok(h.calls.includes('replace.open:Mara>Maria'));
  assert.deepEqual(h.state.replaceInit.also, ['Marra']);
  assert.equal(h.state.replaceInit.noWiki, true);
  assert.equal(h.state.dialog.closed(), 1);
});

test('Renamed entry: with only close spellings the title and text change; No does not open Replace', () => {
  const h = host();
  D.renameMentionsDialog(h, ask({ n: 0, files: 0 }));
  assert.equal(h.state.dialogTitle, 'Update close spellings of “Mara” in the book?');
  assert.match(h.state.dialog.el.textAll(), /the old name does not appear as it is in Book/);
  btn(h.state.dialog.el, 'No').click();
  assert.equal(h.calls.filter((c) => c.startsWith('replace.open')).length, 0);
  assert.equal(h.state.dialog.closed(), 1);
});

const row = (over) => Object.assign({ name: 'Mara', kind: 'name', file: { basename: 'Mara', path: 'Wiki/Mara.md', parent: { path: 'Wiki' } }, exact: 4, near: [{ text: 'Marra', n: 2 }, { text: 'Mera', n: 1 }] }, over);

test('Wiki spellings: lists each name with its near spellings; "Change the book" opens Replace', async () => {
  const h = host();
  h.state.spellRows = [row()];
  D.wikiSpellingDialog(h, { name: 'Book', path: 'Book' });
  await tick(); await tick();
  const { el } = h.state.dialog;
  assert.equal(h.state.dialogTitle, 'Wiki spellings in Book');
  const item = el.byClass('wr-sp-item')[0];
  assert.match(flat(item), /Mara \(wiki entry\): 4 as written, but also Marra \(2\), Mera \(1\)/);
  btn(el, 'Change the book to “Mara”').click();
  assert.ok(h.calls.includes('replace.open:Marra>Mara'));
  assert.deepEqual(h.state.replaceInit.also, ['Mera']);
  assert.equal(h.state.dialog.closed(), 1);
});

test('Wiki spellings: "Rename the entry" renames the file, then checks again; not offered when the name is a problem', async () => {
  const h = host({ 'Wiki/Mara.md': 'x' });
  const f = h.state.vault.get('Wiki/Mara.md');
  h.state.spellRows = [row({ file: f })];
  D.wikiSpellingDialog(h, { name: 'Book', path: 'Book' });
  await tick(); await tick();
  h.state.spellRows = [];
  btn(h.state.dialog.el, 'Rename the entry to “Marra”').click(); await tick(); await tick(); await tick();
  assert.ok(h.calls.includes('ownRename:Wiki/Marra.md'));
  assert.ok(h.calls.includes('move:Wiki/Mara.md:Wiki/Marra.md'));
  assert.ok(h.calls.includes('notice:Renamed the wiki entry to “Marra”. Links to it follow.'));
  assert.match(h.state.dialog.el.textAll(), /Every wiki name is spelled the same way/);

  const h2 = host();
  h2.state.wikiProblem = 'taken';
  h2.state.spellRows = [row({ kind: 'alias' }), row()];
  D.wikiSpellingDialog(h2, { name: 'Book', path: 'Book' });
  await tick(); await tick();
  assert.equal(h2.state.dialog.el.all().filter((e) => e.tag === 'button' && /^Rename the entry/.test(e.text)).length, 0);
  assert.match(flat(h2.state.dialog.el.byClass('wr-sp-item')[0]), /\(alias of “Mara”\)/);
});
