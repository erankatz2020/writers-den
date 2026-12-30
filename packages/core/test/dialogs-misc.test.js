'use strict';
// The last small dialogs, built in the core with a fake host: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/ui/dialogs-misc');
const { fakeHost } = require('./fake-host');

const tick = () => new Promise((r) => setImmediate(r));
const btn = (el, text) => el.all().find((e) => e.tag === 'button' && e.text === text);
const inputs = (el) => el.all().filter((e) => e.tag === 'input');
const FILES = () => [
  { path: 'Book/Ch1.md', basename: 'Ch1', parent: { name: 'Book' } },
  { path: 'Book/Notes/Idea.md', basename: 'Idea', parent: { name: 'Notes' } },
  { path: 'Book/Notes/Map.md', basename: 'Map', parent: { name: 'Notes' } },
];

test('Add existing files: lists the files, counts the ticked ones, hands them back on Add', () => {
  const h = fakeHost(); let got = null;
  D.msAddDialog(h, FILES(), (fs) => { got = fs; });
  const { el } = h.state.dialog;
  assert.equal(h.state.dialogTitle, 'Add existing files');
  assert.equal(el.byClass('wr-ms-pick')[0].byClass('wr-ms-prow').length, 3);
  assert.equal(btn(el, 'Add files').text, 'Add files');
  const boxes = el.byClass('wr-ms-pick')[0].byClass('wr-ms-prow').map((r) => inputs(r)[0]);
  boxes[0].checked = true; boxes[0].dispatchEvent({ type: 'change' });
  boxes[2].checked = true; boxes[2].dispatchEvent({ type: 'change' });
  const ok = el.all().find((e) => e.tag === 'button' && /^Add 2 files$/.test(e.text));
  assert.ok(ok);
  ok.click();
  assert.deepEqual(got.map((f) => f.path), ['Book/Ch1.md', 'Book/Notes/Map.md']);
  assert.equal(h.state.dialog.closed(), 1);
});

test('Add existing files: search narrows the list; Select all ticks what is shown; nothing ticked adds nothing', () => {
  const h = fakeHost(); let got = null;
  D.msAddDialog(h, FILES(), (fs) => { got = fs; });
  const { el } = h.state.dialog;
  const q = el.byClass('wr-ms-q')[0];
  q.value = 'ma'; q.dispatchEvent({ type: 'input' });
  assert.equal(el.byClass('wr-ms-pick')[0].byClass('wr-ms-prow').length, 1);
  const all = el.all().find((e) => e.tag === 'label' && e.byClass('wr-ms-pn')[0] && e.byClass('wr-ms-pn')[0].text === 'Select all');
  const sab = inputs(all)[0]; sab.checked = true; sab.dispatchEvent({ type: 'change' });
  assert.ok(el.all().find((e) => e.tag === 'button' && e.text === 'Add 1 file'));
  q.value = 'zzz'; q.dispatchEvent({ type: 'input' });
  assert.match(el.textAll(), /No match/);
  btn(h.state.dialog.el, 'Cancel').click();
  assert.equal(got, null);
  const h2 = fakeHost(); let n = 0;
  D.msAddDialog(h2, [], () => n++);
  assert.match(h2.state.dialog.el.textAll(), /No other files in this project/);
  btn(h2.state.dialog.el, 'Add files').click();
  assert.equal(n, 0); assert.equal(h2.state.dialog.closed(), 1);
});

test('Add comment: shortens a long quote, sends the text on the button and on Cmd+Enter', () => {
  const h = fakeHost(); const got = [];
  const long = 'x'.repeat(200);
  D.msCommentDialog(h, long, (v) => got.push(v));
  const { el } = h.state.dialog;
  assert.equal(h.state.dialogTitle, 'Add comment');
  assert.equal(el.byClass('wr-ms-cm-q')[0].text, 'x'.repeat(140) + '…');
  const ta = el.byClass('wr-ms-cm-new')[0];
  ta.value = 'nice';
  btn(el, 'Comment (Ctrl+Enter)').click();
  assert.deepEqual(got, ['nice']);
  const h2 = fakeHost(); const g2 = [];
  D.msCommentDialog(h2, 'short', (v) => g2.push(v));
  const t2 = h2.state.dialog.el.byClass('wr-ms-cm-new')[0]; t2.value = 'again';
  for (const fn of t2.listeners.keydown) fn({ key: 'Enter', metaKey: true, preventDefault() {} });
  assert.deepEqual(g2, ['again']); assert.equal(h2.state.dialog.closed(), 1);
  const h3 = fakeHost();
  D.msCommentDialog(h3, 'q', () => { throw new Error('no'); });
  btn(h3.state.dialog.el, 'Cancel').click();
  assert.equal(h3.state.dialog.closed(), 1);
});

test('Send to Notepad: shows the text (shortened when long); Send gives the comment without trailing space', () => {
  const h = fakeHost(); const got = [];
  D.commentDialog(h, 'y'.repeat(400), (c) => got.push(c));
  const { el } = h.state.dialog;
  assert.equal(el.all().find((e) => e.tag === 'h3').text, 'Send to Notepad');
  assert.equal(el.byClass('wr-np-modal-quote')[0].text, 'y'.repeat(300) + '…');
  assert.match(el.byClass('wr-np-hint')[0].text, /^(Cmd|Ctrl)\+Enter to send/);
  const ta = el.byClass('wr-np-edit-area')[0]; ta.value = 'because  \n';
  btn(el, 'Send (Ctrl+Enter)').click();
  assert.deepEqual(got, ['because']);
  assert.equal(h.state.dialog.closed(), 1);
  const h2 = fakeHost(); const g2 = [];
  D.commentDialog(h2, 'short', (c) => g2.push(c));
  for (const fn of h2.state.dialog.el.byClass('wr-np-edit-area')[0].listeners.keydown) fn({ key: 'Enter', ctrlKey: true, preventDefault() {} });
  assert.deepEqual(g2, ['']);
});

test('Prose legend: one row per color, and a note that nothing is saved', () => {
  const h = fakeHost();
  D.proseLegendDialog(h);
  const { el } = h.state.dialog;
  assert.equal(el.all().find((e) => e.tag === 'h3').text, 'Prose check: what the colors mean');
  assert.equal(el.byClass('wr-pr-sw').length, 6);
  assert.deepEqual(el.byClass('wr-pr-sw').map((e) => e.text), ['Long sentence', 'Very long sentence', 'Adverb', 'Passive voice', 'Filler word', 'Doubled word']);
  assert.match(el.byClass('wr-np-hint')[0].text, /Nothing is saved into your notes/);
});

test('Writing log window: draws the log, and its pin and History buttons close it and go there', async () => {
  const h = fakeHost({ logSources: async () => [{ key: 'Book', name: 'Book', rows: new Map(), files: new Map() }] });
  D.writingLogDialog(h);
  await tick(); await tick();
  const { el, spec } = h.state.dialog;
  assert.equal(spec.cls, 'wr-log-modal');
  assert.ok(el.byClass('wr-log-card').length > 0);
  btn(el, 'Pin to sidebar').click();
  assert.ok(h.calls.includes('openLogSidebar'));
  assert.equal(h.state.dialog.closed(), 1);
  D.writingLogDialog(h); await tick(); await tick();
  btn(h.state.dialog.el, 'History tab').click();
  assert.ok(h.calls.includes('openHistory'));
});

test('Writing log window: starts with the book it is given, and has no pin button where there is no sidebar for it', async () => {
  const h = fakeHost({ openLogSidebar: undefined, allProjects: () => [{ name: 'A', path: 'A' }, { name: 'B', path: 'B' }], logSources: async () => [] });
  D.writingLogDialog(h, 'B'); await tick(); await tick();
  const { el } = h.state.dialog;
  assert.equal(btn(el, 'Pin to sidebar'), undefined);
  assert.equal(el.all().find((e) => e.tag === 'option' && e.selected).text, 'Project: B');
});

test('Which chapters go in: the two buttons answer; closing the window follows the outline; it answers once', () => {
  let h = fakeHost(); const got = [];
  D.manuscriptSourceDialog(h, (v) => got.push(v));
  assert.equal(h.state.dialogTitle, 'Which chapters go in?');
  btn(h.state.dialog.el, 'Pick chapters').click();
  assert.deepEqual(got, [true]);
  assert.equal(h.state.dialog.closed(), 1);
  h = fakeHost(); const g2 = [];
  D.manuscriptSourceDialog(h, (v) => g2.push(v));
  btn(h.state.dialog.el, 'Follow the outline').click();
  assert.deepEqual(g2, [false]);
  h = fakeHost(); const g3 = [];
  D.manuscriptSourceDialog(h, (v) => g3.push(v));
  h.state.dialog.spec.onClose(); h.state.dialog.spec.onClose();
  assert.deepEqual(g3, [false]);
});

test('Delete manuscript: names it, says the chapters stay, deletes only on the red button', () => {
  let h = fakeHost(); let n = 0;
  D.deleteManuscriptDialog(h, 'Draft', () => n++);
  assert.equal(h.state.dialogTitle, 'Delete this manuscript?');
  assert.match(h.state.dialog.el.textAll(), /“Draft” will be moved to the trash/);
  assert.match(h.state.dialog.el.textAll(), /chapters are not deleted/);
  btn(h.state.dialog.el, 'Cancel').click();
  assert.equal(n, 0); assert.equal(h.state.dialog.closed(), 1);
  h = fakeHost();
  D.deleteManuscriptDialog(h, 'Draft', () => n++);
  btn(h.state.dialog.el, 'Delete manuscript').click();
  assert.equal(n, 1); assert.equal(h.state.dialog.closed(), 1);
});

test('Delete project: names it and what is in it, Cancel does nothing, the red button deletes', () => {
  let h = fakeHost(); let n = 0;
  D.deleteProjectDialog(h, 'Heist', { notes: 12, wiki: 5 }, () => n++);
  assert.equal(h.state.dialogTitle, 'Delete this project?');
  const txt = h.state.dialog.el.textAll();
  assert.match(txt, /“Heist” and everything in it will be moved to the trash/);
  assert.match(txt, /12 notes \(5 of them in the wiki\)/);
  btn(h.state.dialog.el, 'Cancel').click();
  assert.equal(n, 0); assert.equal(h.state.dialog.closed(), 1);
  h = fakeHost();
  D.deleteProjectDialog(h, 'Heist', { notes: 1, wiki: 0 }, () => n++);
  assert.match(h.state.dialog.el.textAll(), /1 note,/);
  btn(h.state.dialog.el, 'Delete project').click();
  assert.equal(n, 1); assert.equal(h.state.dialog.closed(), 1);
});
