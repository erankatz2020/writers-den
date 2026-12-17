'use strict';
// The small dialogs and pickers, built in the core with a fake host: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/ui/dialogs');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

const key = (el, k, over) => { for (const fn of el.listeners.keydown || []) fn(Object.assign({ key: k, preventDefault() {} }, over)); };
const btn = (el, text) => el.all().find((e) => e.tag === 'button' && e.text === text);
const input = (el) => el.all().find((e) => e.tag === 'input');

test('askName: shows the title, the value, and gives back the trimmed name on OK or Enter', () => {
  const host = fakeHost(); const got = [];
  D.askName(host, 'New folder', 'Notes', (v) => got.push(v));
  const { el, closed } = host.state.dialog;
  assert.equal(el.all().find((e) => e.tag === 'h3').text, 'New folder');
  assert.equal(input(el).value, 'Notes');
  input(el).value = '  Plans ';
  btn(el, 'OK').click();
  assert.deepEqual(got, ['Plans']);
  assert.equal(closed(), 1);
  input(el).value = 'Again'; key(input(el), 'Enter');
  assert.deepEqual(got, ['Plans', 'Again']);
});

test('askName: an empty name is dropped unless empty names are allowed', () => {
  const host = fakeHost(); const got = [];
  D.askName(host, 'x', '', (v) => got.push(v));
  btn(host.state.dialog.el, 'OK').click();
  assert.deepEqual(got, []);
  D.askName(host, 'x', '', (v) => got.push(v), true);
  btn(host.state.dialog.el, 'OK').click();
  assert.deepEqual(got, ['']);
});

test('editText: shows a long quote cut at 300 letters, saves on the button or Cmd+Enter, and ignores an empty box', () => {
  const host = fakeHost(); const got = [];
  D.editText(host, 'Comment', 'x'.repeat(400), '', 'Add comment', (v) => got.push(v));
  const { el } = host.state.dialog;
  assert.equal(el.byClass('wr-np-modal-quote')[0].text.length, 301);
  const ta = el.all().find((e) => e.tag === 'textarea');
  btn(el, 'Add comment').click();
  assert.deepEqual(got, []);
  ta.value = ' Fix this '; key(ta, 'Enter');
  assert.deepEqual(got, [], 'plain Enter does not save');
  key(ta, 'Enter', { metaKey: true });
  assert.deepEqual(got, ['Fix this']);
});

test('askKind: needs a name; gives back the name and whether it is dashed', () => {
  const host = fakeHost(); const got = [];
  D.askKind(host, (n, d) => got.push([n, d]));
  const { el } = host.state.dialog;
  btn(el, 'Add').click();
  assert.deepEqual(got, []);
  input(el).value = ' mentor ';
  el.all().filter((e) => e.tag === 'input')[1].checked = true;
  btn(el, 'Add').click();
  assert.deepEqual(got, [['mentor', true]]);
});

test('askKind: Cancel closes without asking', () => {
  const host = fakeHost(); let asked = 0;
  D.askKind(host, () => asked++);
  btn(host.state.dialog.el, 'Cancel').click();
  assert.equal(host.state.dialog.closed(), 1);
  assert.equal(asked, 0);
});

test('askDeleteEvent: keep the note, or take it too, or cancel', () => {
  const host = fakeHost(); const got = [];
  D.askDeleteEvent(host, 'Storm', 'Storm note', (v) => got.push(v));
  const { el } = host.state.dialog;
  assert.match(el.all().find((e) => e.tag === 'h3').text, /Storm/);
  btn(el, 'Delete event, keep note').click();
  btn(el, 'Delete event and note').click();
  btn(el, 'Cancel').click();
  assert.deepEqual(got, ['event', 'both']);
});

function vaultHost() {
  const host = fakeHost();
  host.state.vault = fakeVault({
    'Book/Ch1.md': 'one', 'Book/_hidden.md': 'x', 'Book/Out.md': '---\ntype: outline\n---\n', 'Book/Sub/Deep.md': 'd', 'Notes/Idea.md': 'i',
  });
  return host;
}

test('pickNote: lists the research notes, not the ones that start with an underscore', () => {
  const host = vaultHost(); const got = [];
  D.pickNote(host, (f) => got.push(f.path));
  const { texts, spec } = host.state.pick;
  assert.ok(texts.includes('Book/Ch1.md'.replace(/\.md$/, '')) && texts.includes('Notes/Idea'));
  assert.ok(!texts.some((t) => t.includes('_hidden')));
  spec.onChoose(host.state.vault.get('Notes/Idea.md'));
  assert.deepEqual(got, ['Notes/Idea.md']);
});

test('askFolder: lists every folder, naming the root as the vault root', () => {
  const host = vaultHost();
  D.askFolder(host, () => {});
  const t = host.state.pick.texts;
  assert.ok(t.includes('/ (vault root)') && t.includes('Book') && t.includes('Book/Sub'));
  assert.ok(!t.includes('Book/Ch1.md'));
});

test('pickChapterFile: plain notes of the folder that are not yet linked', () => {
  const host = vaultHost();
  D.pickChapterFile(host, host.state.vault.get('Book'), new Set(['Ch1']), () => {});
  assert.deepEqual(host.state.pick.texts, [], 'Ch1 is taken, _hidden starts with an underscore, Out is an outline, Deep is in a subfolder');
  D.pickChapterFile(host, host.state.vault.get('Book'), new Set(), () => {});
  assert.deepEqual(host.state.pick.texts, ['Ch1']);
});
