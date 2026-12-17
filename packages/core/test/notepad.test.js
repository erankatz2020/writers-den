'use strict';
// The Notepad screen, drawn with a fake host and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { NotepadUI } = require('../src/ui/notepad');
const { parseNotepad, serializeNotepad } = require('../src/logic/notepad');
const { fakeHost } = require('./fake-host');
const { FakeEl } = require('./fake-dom');

const tick = () => new Promise((r) => setImmediate(r));
const NOTEPAD = '# Notepad\n\n## Tasks\n\n- [ ] Fix the ending\n- [x] Name the dog\n\n## Notes\n\n- \u{1F4CC} Keep the rain\n  second line\n  \u{1F4AC} why\n- Plain note\n';
async function open(over, text = NOTEPAD) {
  const host = fakeHost(over);
  host.state.notepadText = text;
  const el = new FakeEl();
  const ui = new NotepadUI(host, el);
  host.state.uis.push(ui);
  await ui.reload(true);
  return { host, el, ui };
}
const find = (el, pred) => el.all().find(pred);
const tabs = (el) => el.byClass('wr-np-tab').map((b) => b.text);

test('it shows the tabs with their counts, and the open tasks on the first', async () => {
  const { el } = await open();
  assert.deepEqual(tabs(el), ['Tasks 1', 'Notes 2', 'Comments', 'Note']);
  const rows = el.byClass('wr-np-task');
  assert.equal(rows.length, 2);
  assert.match(rows[0].textAll(), /Fix the ending/);
  assert.match(el.textAll(), /Test project/);
});

test('adding a task through the box writes it to the notepad file', async () => {
  const { host, el } = await open();
  const input = find(el, (e) => e.cls.includes('wr-np-add'));
  input.value = 'Call the editor';
  for (const fn of input.listeners.keydown) fn({ key: 'Enter' });
  await tick(); await tick();
  assert.deepEqual(parseNotepad(host.state.notepadText).tasks.map((t) => t.text), ['Fix the ending', 'Name the dog', 'Call the editor']);
});

test('ticking a task saves it as done', async () => {
  const { host, el } = await open();
  const cb = find(el.byClass('wr-np-task')[0], (e) => e.tag === 'input');
  cb.checked = true;
  for (const fn of cb.listeners.change) fn();
  await tick(); await tick();
  assert.equal(parseNotepad(host.state.notepadText).tasks[0].done, true);
});

test('the Notes tab shows pinned notes first, with their comment', async () => {
  const { el, ui } = await open();
  ui.tab = 'notes'; ui.render();
  const cards = el.byClass('wr-np-card');
  assert.equal(cards.length, 2);
  assert.match(cards[0].textAll(), /Keep the rain/);
  assert.match(cards[0].textAll(), /second line/);
  assert.match(cards[0].textAll(), /why/);
  assert.match(cards[1].textAll(), /Plain note/);
});

test('the Insert button on a note asks the host to put it at the cursor', async () => {
  const { host, el, ui } = await open();
  ui.tab = 'notes'; ui.render();
  const card = el.byClass('wr-np-card')[1];
  const btn = (label) => find(card, (e) => e.attr && e.attr['aria-label'] === label);
  btn('Insert at the cursor in your note').click();
  assert.ok(host.calls.includes('insert:Plain note'));
});

test('a comment jumps to its passage through the host, and Edit opens the text box', async () => {
  const text = NOTEPAD + '\n## Comments\n\n- The rain fell\n  \u{1F4C4} Book/Ch1.md · 2026-03-01\n  \u{1F4AC} too soft\n';
  const { host, el, ui } = await open({}, text);
  ui.tab = 'comments'; ui.cmScope = 'all'; ui.render();
  const card = el.byClass('wr-cm-card')[0];
  assert.match(card.textAll(), /The rain fell/);
  card.byClass('wr-np-card-main')[0].click();
  assert.ok(host.calls.includes('jump:The rain fell'));
  find(card, (e) => e.attr && e.attr['aria-label'] === 'Edit').click();
  assert.ok(host.calls.includes('editText:Edit comment'));
  host.state.editor.onSubmit('even softer');
  await tick(); await tick();
  assert.equal(parseNotepad(host.state.notepadText).comments[0].text, 'even softer');
});

test('with no research note it offers to choose one; choosing goes through the host', async () => {
  const { host, el, ui } = await open();
  ui.tab = 'note'; ui.render();
  assert.match(el.textAll(), /No research note for this project yet/);
  find(el, (e) => e.tag === 'button' && e.text === 'Choose a note').click();
  assert.ok(host.calls.includes('pickNote'));
  assert.equal(ui.editing, true);
  host.state.picker.onDone();
  assert.equal(ui.editing, false);
});

test('a research note is read through the host and rendered as markdown', async () => {
  const f = { path: 'Research/Rain.md', name: 'Rain.md', basename: 'Rain', extension: 'md' };
  const { host, el, ui } = await open({});
  host.state.research = f;
  host.state.files.set(f.path, '---\ntag: x\n---\nIt rained.');
  ui.tab = 'note'; ui.render();
  await tick();
  assert.ok(host.calls.includes('markdown'));
  assert.match(el.textAll(), /It rained\./);
  assert.doesNotMatch(el.textAll(), /tag: x/);
  assert.match(el.textAll(), /Rain/);
});

test('the notepad file maths came across unchanged', () => {
  const m = parseNotepad(NOTEPAD);
  assert.equal(m.tasks.length, 2);
  assert.equal(m.notes[0].pinned, true);
  assert.equal(m.notes[0].comment, 'why');
  assert.equal(serializeNotepad(m), NOTEPAD.replace('# Notepad\n\n', '# Notepad\n\n'));
});
