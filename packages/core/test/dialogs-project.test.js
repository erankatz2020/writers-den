'use strict';
// The project and file dialogs, built in the core with a fake host: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/ui/dialogs-project');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

const tick = () => new Promise((r) => setImmediate(r));
const btn = (el, text) => el.all().find((e) => e.tag === 'button' && e.text === text);
const byPlaceholder = (el, p) => el.all().find((e) => e.placeholder === p || (e.attr && e.attr.placeholder === p));
const byTag = (el, tag) => el.all().filter((e) => e.tag === tag);
function host(files) {
  const h = fakeHost();
  h.state.vault = fakeVault(files || { 'Book/Ch1.md': 'one' });
  h.state.settings = { cite: { style: 'apa' }, projectFolder: 'Projects', exportFormat: 'docx', exportAuthor: 'Me', exportTitlePage: true };
  return h;
}

test('New file: a name is needed; the kind, description and tags come back in what is created', () => {
  const h = host(); const got = [];
  D.newFileDialog(h, h.state.vault.get('Book'), (o) => got.push(o));
  const { el } = h.state.dialog;
  assert.equal(el.all().find((e) => e.tag === 'h3').text, 'New file');
  assert.equal(el.byClass('wr-sh-kind').length, 7);
  btn(el, 'Create').click();
  assert.deepEqual(got, [], 'no name, nothing made');
  el.byClass('wr-sh-kind').find((k) => k.textAll().includes('Outline')).click();
  byPlaceholder(el, 'Name').value = 'Plan';
  byPlaceholder(el, 'Description (optional)').value = ' a plan ';
  byPlaceholder(el, 'Tags, separated by commas (optional)').value = '#one, two';
  btn(el, 'Create').click();
  assert.equal(got.length, 1);
  assert.deepEqual(got[0], { kind: 'outline', cat: '', date: undefined, end: undefined, name: 'Plan', desc: 'a plan', tags: ['one', 'two'] });
  assert.equal(h.state.dialog.closed(), 1);
});

test('New file: locked to one kind it shows that kind in the title and no kind buttons', () => {
  const h = host();
  D.newFileDialog(h, h.state.vault.get('Book'), () => {}, 'manuscript', true);
  const { el } = h.state.dialog;
  assert.equal(el.all().find((e) => e.tag === 'h3').text, 'New manuscript');
  assert.equal(el.byClass('wr-sh-kind').length, 0);
  D.newFileDialog(h, h.state.vault.get('Book'), () => {}, 'text', true);
  assert.equal(h.state.dialog.el.all().find((e) => e.tag === 'h3').text, 'New chapter');
});

test('New file: a wiki entry picks its category and says where it will be made', () => {
  const h = host(); const got = [];
  D.newFileDialog(h, h.state.vault.get('Book'), (o) => got.push(o), 'wiki', true, { cats: [['character', 'Character'], ['event', 'Event']], cat: 'character', where: (k) => 'Book/Wiki/' + k });
  const { el } = h.state.dialog;
  const sel = el.all().find((e) => e.tag === 'select');
  sel.value = 'character'; sel.dispatchEvent({ type: 'change' });
  assert.match(el.byClass('wr-np-hint').map((e) => e.text).join('|'), /Creating in: Book\/Wiki\/character/);
  byPlaceholder(el, 'Name').value = 'Mara';
  btn(el, 'Create').click();
  assert.equal(got[0].cat, 'character'); assert.equal(got[0].kind, 'wiki'); assert.equal(got[0].name, 'Mara');
});

test('New Project: a name is needed, a bad character is refused, and the answers go to the host', async () => {
  const h = host();
  D.newProjectDialog(h);
  const { el } = h.state.dialog;
  assert.ok(h.calls.includes('folderSuggest'));
  assert.equal(byPlaceholder(el, '(vault root)').value, 'Projects');
  btn(el, 'Create').click(); await tick();
  assert.match(el.byClass('wr-ex-status').map((e) => e.text).join(' '), /Give the project a name/);
  assert.ok(el.byClass('wr-ex-status').some((e) => /Give the project a name/.test(e.text) && e.cls.includes('is-warn')), 'a warning is marked so it stands out');
  const name = byPlaceholder(el, 'My Book');
  name.value = 'a/b'; btn(el, 'Create').click(); await tick();
  assert.ok(h.calls.includes('notice:That name has a character that is not allowed in a file name.'));
  name.value = 'Sea Book'; btn(el, 'Create').click(); await tick();
  const o = h.state.created;
  assert.equal(o.name, 'Sea Book'); assert.equal(o.location, 'Projects'); assert.equal(o.kind, 'book'); assert.equal(o.den, true); assert.equal(o.structure, 'chapters');
  assert.equal(h.state.dialog.closed(), 1);
});

test('New Project: an academic project shows the style choices, and "Another style" needs a style id', async () => {
  const h = host();
  D.newProjectDialog(h);
  const { el } = h.state.dialog;
  const [kind, , , , template, style] = byTag(el, 'select');
  kind.value = 'academic'; kind.dispatchEvent({ type: 'change' });
  style.value = 'other'; style.dispatchEvent({ type: 'change' });
  byPlaceholder(el, 'My Paper').value = 'Paper';
  btn(el, 'Create').click(); await tick();
  assert.match(el.byClass('wr-ex-status').map((e) => e.text).join(' '), /Type a style ID/);
  byPlaceholder(el, 'from zotero.org/styles, e.g. american-political-science-association').value = 'chicago-x';
  assert.ok(template);
  btn(el, 'Create').click(); await tick();
  assert.equal(h.state.created.style, 'chicago-x'); assert.equal(h.state.created.kind, 'academic');
});

test('New Project: a non-fiction book has chapters and the reference style, not sections', async () => {
  const h = host();
  D.newProjectDialog(h);
  const { el } = h.state.dialog;
  const [kind] = byTag(el, 'select');
  kind.value = 'nonfiction'; kind.dispatchEvent({ type: 'change' });
  byPlaceholder(el, 'My Book').value = 'Tides';
  btn(el, 'Create').click(); await tick();
  assert.equal(h.state.created.kind, 'nonfiction'); assert.ok(h.state.created.style); assert.equal(h.state.created.structure, 'chapters');
});

const chapters = () => [
  { file: { path: 'Book/Ch1.md' }, name: 'Ch1', words: 1200, flag: '' },
  { file: { path: 'Book/Ch2.md' }, name: 'Ch2', words: 800, flag: 'draft' },
];

test('Compile: lists the chapters, exports the ticked ones, and keeps the settings it changes', async () => {
  const h = host();
  D.compileDialog(h, { name: 'Book', path: 'Book' }, chapters());
  const { el } = h.state.dialog;
  assert.equal(el.byClass('wr-ex-count')[0].text, '2 of 2 chapters');
  assert.equal(el.byClass('wr-ex-item').length, 2);
  const boxes = el.byClass('wr-ex-item').map((r) => byTag(r, 'input')[0]);
  boxes[1].checked = false; boxes[1].dispatchEvent({ type: 'change' });
  assert.equal(el.byClass('wr-ex-count')[0].text, '1 of 2 chapters');
  btn(el, 'Export').click(); await tick(); await tick();
  assert.ok(h.calls.includes('compile:1:docx'));
  assert.equal(h.state.compiled.title, 'Book'); assert.equal(h.state.compiled.author, 'Me');
  assert.ok(h.calls.some((c) => c.startsWith('showInFolder:Book/_export/')));
  assert.equal(h.state.dialog.closed(), 1);
});

test('Compile: when something was left out, the window stays, lists it once, and opens the folder only when asked', async () => {
  const h = host(), miss = { name: 'gone.png', why: 'file not found' };
  h.project.compile = async () => ({ path: 'Book/_export/Book.docx', left: [miss, miss] });
  D.compileDialog(h, { name: 'Book', path: 'Book' }, chapters());
  const { el } = h.state.dialog;
  btn(el, 'Export').click(); await tick(); await tick();
  assert.equal(h.state.dialog.closed(), 0);
  assert.match(h.state.dialogTitle, /left out/);
  assert.deepEqual(byTag(el, 'li').map((e) => e.text), ['gone.png (file not found)']);
  assert.ok(!h.calls.some((c) => c.startsWith('showInFolder')));
  btn(el, 'Show the file').click();
  assert.ok(h.calls.includes('showInFolder:Book/_export/Book.docx'));
  assert.equal(h.state.dialog.closed(), 1);
});

test('Compile: "Skip chapters flagged Draft" skips them, and with none ticked it says so', async () => {
  const h = host();
  D.compileDialog(h, { name: 'Book', path: 'Book' }, chapters());
  const { el } = h.state.dialog;
  const skip = el.byClass('wr-ex-chk').find((l) => l.textAll().includes('Skip chapters'));
  const box = byTag(skip, 'input')[0]; box.checked = true; box.dispatchEvent({ type: 'change' }); await tick();
  assert.equal(h.state.settings.exportSkipDrafts, true);
  assert.equal(el.byClass('wr-ex-count')[0].text, '1 of 2 chapters');
  btn(el, 'None').click();
  btn(el, 'Export').click(); await tick();
  assert.match(el.byClass('wr-ex-status').map((e) => e.text).join(' '), /Pick at least one chapter/);
});

test('Move chapters into a folder: only ticked notes move, the folder name is checked, done runs after', async () => {
  const h = host(); let done = 0;
  h.state.moveCandidates = [{ name: 'Ch1.md', tick: true }, { name: 'Notes.md', tick: false }];
  D.chapterMoveDialog(h, { name: 'Book', path: 'Book' }, () => done++);
  const { el } = h.state.dialog;
  const rows = el.byClass('wr-cc-row');
  assert.equal(rows.length, 2);
  assert.match(rows[1].textAll(), /not in the outline or manuscript/);
  const name = byTag(el, 'input').find((i) => i.attr.type === 'text');
  name.value = '_bad'; btn(el, 'Move').click(); await tick();
  assert.match(el.byClass('wr-ex-status').map((e) => e.text).join(' '), /plain folder name/);
  name.value = 'Chapters'; btn(el, 'Move').click(); await tick(); await tick();
  assert.ok(h.calls.includes('moveChapters:Chapters:Ch1.md'));
  assert.ok(h.calls.some((c) => c.startsWith('notice:Moved 1 chapter into Chapters.')));
  assert.equal(done, 1); assert.equal(h.state.dialog.closed(), 1);
});

test('Add to this canvas: the ones already there cannot be ticked; "Add missing" adds the rest', async () => {
  const h = host();
  const groups = [{ label: 'Chapters', items: [{ name: 'Ch1', file: { path: 'Book/Ch1.md' }, onCanvas: true }, { name: 'Ch2', file: { path: 'Book/Ch2.md' }, onCanvas: false }, { name: 'Ch3', file: { path: 'Book/Ch3.md' }, onCanvas: false }] }];
  D.canvasChaptersDialog(h, { path: 'Book/c.canvas' }, groups);
  const { el } = h.state.dialog;
  const rows = el.byClass('wr-cc-row');
  assert.match(rows[0].textAll(), /already on the canvas/);
  assert.equal(byTag(rows[0], 'input')[0].disabled, true);
  btn(el, 'Add selected').click(); await tick();
  assert.ok(h.calls.includes('notice:Nothing to add.'));
  btn(el, 'Add missing').click(); await tick(); await tick();
  assert.ok(h.calls.includes('canvas:2'));
  assert.ok(h.calls.includes('notice:Added 2 items to the canvas.'));
});
