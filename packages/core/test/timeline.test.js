'use strict';
// The Timeline screen, drawn with a fake host, an in-memory vault and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { TimelineUI } = require('../src/ui/timeline');
const { tlKindSelect } = require('../src/ui/timeline-widgets');
const { tlSerialize, tlParse, tlAddEvent } = require('../src/logic/timeline');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const tick = () => new Promise((r) => setImmediate(r));
function timelineText() {
  const d = tlParse('').data;
  tlAddEvent(d, { title: 'The storm', date: { type: 'day', y: 1990, m: 3, d: 4 } }).note = 'Book/Storm.md';
  tlAddEvent(d, { title: 'Aftermath', date: { type: 'year', y: 1991 } });
  return tlSerialize(d);
}
const FILES = () => ({
  'Book/_project.md': '---\ntype: project\n---\n',
  'Book/_timeline.json': timelineText(),
  'Book/Storm.md': '---\ntype: wiki\ntimeline-id: x\n---\nA big storm',
});
async function open(files = FILES(), over) {
  const host = fakeHost(over);
  host.state.vault = fakeVault(files);
  const el = new FakeEl();
  const ui = new TimelineUI(host, el);
  ui.projectPath = 'Book';
  await ui.load();
  return { host, el, ui };
}

test('draws the project timeline: tabs, a card for each event, and the count', async () => {
  const { el, ui } = await open();
  assert.equal(ui.data.events.length, 2);
  assert.deepEqual(el.byClass('wr-tl-tab').map((t) => t.text).slice(0, 3), ['Main timeline', 'Characters', 'Arcs']);
  assert.match(el.textAll(), /The storm/);
  assert.match(el.textAll(), /Aftermath/);
  assert.match(el.textAll(), /2 events/);
});

test('shows a message instead of the screen when the project has no folder', async () => {
  const { el } = await open({});
  assert.match(el.textAll(), /Open the timeline from a project/);
});

test('an unusable timeline file is left alone and explained', async () => {
  const { el, host } = await open(Object.assign(FILES(), { 'Book/_timeline.json': '{ not json' }));
  assert.match(el.textAll(), /The timeline file can’t be used/);
  assert.equal(host.state.timelineWritten, undefined);
});

test('adding an event saves the file through the host after a moment', async () => {
  const { ui, host } = await open();
  ui.addEvent();
  assert.equal(ui.data.events.length, 3);
  await ui.flush();
  assert.equal(host.state.timelineWritten.events.length, 3);
  assert.ok(host.calls.includes('timeline.write:Book'));
});

test('the Back button goes to the project through the host', async () => {
  const { el, host } = await open();
  el.byClass('wr-hm-btn')[0].click();
  assert.ok(host.calls.some((c) => c.startsWith('goProject')));
});

test('deleting an event with a wiki note asks, and “keep note” leaves the note', async () => {
  const { ui, host } = await open();
  const ev = ui.data.events.find((e) => e.title === 'The storm');
  ui.deleteEvent(ev.id);
  assert.deepEqual(host.state.deleteAsker && [host.state.deleteAsker.title, host.state.deleteAsker.noteName], ['The storm', 'Storm']);
  host.state.deleteAsker.done('event');
  await tick();
  assert.equal(ui.data.events.some((e) => e.title === 'The storm'), false);
  assert.ok(host.state.vault.get('Book/Storm.md'));
  assert.ok(host.calls.some((c) => c.startsWith('notice:')));
});

test('“delete event and note” sends the note to the trash', async () => {
  const { ui, host } = await open();
  const ev = ui.data.events.find((e) => e.title === 'The storm');
  ui.deleteEvent(ev.id);
  host.state.deleteAsker.done('both');
  await tick();
  assert.ok(host.calls.includes('trash:Book/Storm.md'));
  assert.equal(host.state.vault.get('Book/Storm.md'), null);
});

test('deleting an event with no note needs no question', async () => {
  const { ui, host } = await open();
  const ev = ui.data.events.find((e) => e.title === 'Aftermath');
  ui.deleteEvent(ev.id);
  await tick();
  assert.equal(host.state.deleteAsker, undefined);
  assert.equal(ui.data.events.length, 1);
});

test('an event whose note moved is found again by its timeline-id', async () => {
  const files = FILES();
  const { host } = await open(files, { });
  const ui = new TimelineUI(host, new FakeEl());
  ui.projectPath = 'Book';
  const d = tlParse(files['Book/_timeline.json']).data;
  const id = d.events.find((e) => e.title === 'The storm').id;
  host.state.noteIds = { [id]: 'Book/Moved.md' };
  const moved = Object.assign({}, files, { 'Book/Moved.md': 'x' }); delete moved['Book/Storm.md'];
  host.state.vault = fakeVault(moved);
  await ui.load();
  assert.equal(ui.data.events.find((e) => e.id === id).note, 'Book/Moved.md');
});

test('a change to the timeline file from outside is shown', async () => {
  const { ui, host } = await open();
  const d = tlParse(host.state.vault.text('Book/_timeline.json')).data;
  tlAddEvent(d, { title: 'Written elsewhere', date: { type: 'year', y: 2000 } });
  host.state.vault.set('Book/_timeline.json', tlSerialize(d));
  await ui.onFileModified({ path: 'Book/_timeline.json' });
  assert.equal(ui.data.events.length, 3);
});

test('the relationship-kind dropdown asks the host for a new kind and keeps it on the list', () => {
  const host = fakeHost();
  const parent = new FakeEl();
  const data = tlParse('').data;
  const sel = tlKindSelect(host, parent, data, 'friend', {});
  sel.value = '\u0000new';
  for (const fn of sel.listeners.change || []) fn({ stopImmediatePropagation() {} });
  assert.ok(host.calls.includes('askKind'));
  host.state.kindAsker.onSubmit('mentor', false);
  assert.ok(sel.all().some((o) => o.attr && o.attr.value === 'mentor') || sel.value === 'mentor');
});
