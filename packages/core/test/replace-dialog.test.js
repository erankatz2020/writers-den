'use strict';
// The Replace in project window, built in the core with a fake host and the real replace service over a fake vault.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createReplace } = require('../src/ui/replace');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

const tick = () => new Promise((r) => setImmediate(r));
const FILES = () => ({
  'Book/_project.md': '',
  'Book/One.md': 'Anna woke. Hannah slept.',
  'Book/Two.md': 'Nobody here.',
  'Book/Part 2/Three.md': 'Anna’s turn. Anna again.',
  'Book/Wiki/Anna.md': '---\ntype: wiki\naliases: Annie\n---\nAnna is the hero.',
});
const folder = { path: 'Book', name: 'Book' };
function open(init, files) {
  const h = fakeHost();
  h.state.vault = fakeVault(files || FILES());
  h.state.settings = {};
  h.replace = createReplace(h);
  h.replace.open(folder, init);
  return h;
}
const btn = (el, text) => el.all().find((e) => e.tag === 'button' && e.text === text);
const status = (el) => el.byClass('wr-ex-status').map((e) => e.text).join(' ');
const mainBtn = (el) => el.byClass('wr-ex-foot')[0].all().filter((e) => e.tag === 'button').pop();

test('opens with the project in the title, and asks for text to find while Find is empty', async () => {
  const h = open();
  await tick();
  assert.equal(h.state.dialogTitle, 'Replace in Book');
  assert.match(h.state.dialog.el.textAll(), /Type the text to find/);
  assert.equal(mainBtn(h.state.dialog.el).disabled, true);
});

test('shows each note with its matches, a count, and the Replace button says how many', async () => {
  const h = open({ find: 'Anna', replace: 'Lena' });
  await tick(); await tick();
  const { el } = h.state.dialog;
  assert.equal(el.byClass('wr-rp-file').length, 2);   // One.md and Part 2/Three.md; the wiki entry is not searched
  assert.match(el.byClass('wr-ex-count')[0].text, /3 of 3 matches in 2 files/);
  assert.equal(mainBtn(el).text, 'Replace 3');
  assert.equal(el.byClass('wr-rp-hit').length, 3, 'with 2 files, both are shown open');
  assert.match(el.byClass('wr-rp-hit')[0].byClass('wr-rp-snip')[0].textAll(), /Anna.*Lena/);
});

test('unticking a match lowers the count; None and All; Replace changes only the ticked, closes, and the notice undoes it', async () => {
  const h = open({ find: 'Anna', replace: 'Lena' });
  await tick(); await tick();
  const { el } = h.state.dialog;
  const hits = el.byClass('wr-rp-hit');
  const box = hits[2].all().find((e) => e.tag === 'input'); box.checked = false; box.dispatchEvent({ type: 'change' });
  assert.match(el.byClass('wr-ex-count')[0].text, /2 of 3 matches in 2 files/);
  assert.equal(mainBtn(el).text, 'Replace 2');
  btn(el, 'Untick all').click();
  assert.equal(mainBtn(el).text, 'Rename', 'only the wiki entry is left to do');
  btn(el, 'Tick all').click();
  box.checked = false; box.dispatchEvent({ type: 'change' });
  mainBtn(el).click(); await tick(); await tick(); await tick();
  assert.equal(h.state.vault.text('Book/One.md'), 'Lena woke. Hannah slept.');
  assert.equal(h.state.vault.text('Book/Part 2/Three.md'), 'Lena’s turn. Anna again.');
  assert.equal(h.state.dialog.closed(), 1);
  const note = h.state.lastNotice;
  assert.match(note.text.textAll(), /Replaced 2 matches in 2 notes/);
  const undo = note.text.all().find((e) => e.tag === 'button' && e.text === 'Undo');
  undo.click(); await tick(); await tick(); await tick();
  assert.equal(h.state.vault.text('Book/One.md'), FILES()['Book/One.md']);
  assert.equal(h.state.vault.text('Book/Part 2/Three.md'), FILES()['Book/Part 2/Three.md']);
});

test('the same text in both boxes cannot be replaced, and the window says why', async () => {
  const h = open({ find: 'Anna', replace: 'Anna' });
  await tick(); await tick();
  assert.equal(mainBtn(h.state.dialog.el).disabled, true);
  assert.match(status(h.state.dialog.el), /The new text is the same as the old/);
});

test('nothing found says so', async () => {
  const h = open({ find: 'Zzz', replace: 'Y' });
  await tick(); await tick();
  assert.match(h.state.dialog.el.textAll(), /Not found in this project/);
});

test('"Include wiki entries" is remembered for next time', async () => {
  const h = open({ find: 'Anna', replace: 'Lena' });
  await tick(); await tick();
  const chk = h.state.dialog.el.byClass('wr-ex-chk').find((l) => l.textAll().includes('Include wiki entries'));
  const box = chk.all().find((e) => e.tag === 'input'); box.checked = true; box.dispatchEvent({ type: 'change' });
  await tick(); await tick();
  assert.match(h.state.dialog.el.byClass('wr-ex-count')[0].text, /4 of 4 matches in 3 files/);
  assert.deepEqual(h.replace.opts(), { wholeWord: true, matchCase: false, wiki: true });
  h.replace.open(folder, { find: 'Anna' });
  const again = h.state.dialog.el.byClass('wr-ex-chk').find((l) => l.textAll().includes('Include wiki entries'));
  assert.equal(again.all().find((e) => e.tag === 'input').checked, true);
});

test('a wiki entry named like the Find text: offers to rename it too, and does, with the notes', async () => {
  const h = open({ find: 'Anna', replace: 'Lena' });
  await tick(); await tick();
  const { el } = h.state.dialog;
  const row = el.byClass('wr-rp-wiki')[0];
  assert.match(row.textAll(), /Also rename the wiki entry “Anna” to “Lena” \(links to it follow\)/);
  assert.equal(mainBtn(el).text, 'Replace 3');
  mainBtn(el).click(); await tick(); await tick(); await tick();
  assert.ok(h.calls.includes('move:Book/Wiki/Anna.md:Book/Wiki/Lena.md'));
  assert.match(h.state.lastNotice.text.textAll(), /Renamed the wiki entry “Anna” to “Lena”/);
});

test('a name that is taken is shown unticked with the reason; noWiki leaves the row out; close spellings are announced', async () => {
  const files = Object.assign(FILES(), { 'Book/Wiki/Lena.md': '---\ntype: wiki\n---\n' });
  let h = open({ find: 'Anna', replace: 'Lena' }, files);
  await tick(); await tick();
  assert.match(h.state.dialog.el.byClass('wr-rp-wiki')[0].textAll(), /already there/);
  h = open({ find: 'Anna', replace: 'Lena', noWiki: true, also: ['Annna'] });
  await tick(); await tick();
  assert.equal(h.state.dialog.el.byClass('wr-rp-wiki')[0].children.length, 0);
  assert.match(h.state.dialog.el.byClass('wr-np-hint').map((e) => e.text).join('|'), /Also finds the close spellings “Annna”/);
});

test('the command: opens for the project the open note is in, or says to open a note first', () => {
  const h = fakeHost();
  h.state.vault = fakeVault(FILES());
  h.replace = createReplace(h);
  h.replace.openFromContext();
  assert.ok(h.calls.includes('notice:Open a note inside a project first.'));
  h.state.projectFolder = folder;
  h.replace.openFromContext({ find: 'x' });
  assert.equal(h.state.dialogTitle, 'Replace in Book');
});

test('says how to leave something out, and marks a note whose matches are all unticked', async () => {
  const h = open({ find: 'Anna', replace: 'Lena' });
  await tick(); await tick();
  const { el } = h.state.dialog;
  assert.match(el.textAll(), /Untick a chapter or a match to leave it as it is/);
  assert.equal(el.byClass('wr-rp-left').length, 0);
  const box = el.byClass('wr-rp-file')[0].all().find((e) => e.tag === 'input'); box.checked = false; box.dispatchEvent({ type: 'change' });
  assert.equal(el.byClass('wr-rp-left').length, 1);
});

test('matches written differently are pointed out, opened, and can be left out with one click', async () => {
  const files = { 'Book/One.md': 'Rose came in. The sun rose.', 'Book/Two.md': 'Rose left.' };
  for (let i = 3; i < 30; i++) files['Book/N' + i + '.md'] = 'Rose again.';
  const h = open({ find: 'Rose', replace: 'Lily' }, files);
  await tick(); await tick(); await tick();
  const { el } = h.state.dialog;
  assert.match(el.byClass('wr-rp-odd')[0].textAll(), /1 match is written differently from “Rose”: “rose”/);
  assert.equal(el.byClass('wr-rp-hit').length, 2, 'a long list opens only the note with something to check');
  btn(el, 'Untick it').click();
  assert.match(el.byClass('wr-rp-file').map((e) => e.textAll()).join('|'), /1 of 2 will change/);
  mainBtn(el).click(); await tick(); await tick(); await tick();
  assert.equal(h.state.vault.text('Book/One.md'), 'Lily came in. The sun rose.');
});
