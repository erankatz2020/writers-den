'use strict';
// The Cardstack: reading and writing the note, and the screen drawn with a fake host, an in-memory vault and a fake DOM.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCards, serializeCards } = require('../src/logic/cards');
const { writeIfUnchanged } = require('../src/logic/write');
const { CardstackUI } = require('../src/ui/cardstack');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const NOTE = '---\ntype: cards\n---\n\n## Scenes <!-- x -->\n<!-- wd size=4 -->\nsection note\n\n### Opening\n<!-- wd color=yellow -->\nA rainy start.\n\n### Second\nbody two\n\n## Quotes\n\n### Q1\n\\## not a heading\n';

test('a cards note is read into sections and cards, and written back the same', () => {
  const m = parseCards(NOTE);
  assert.deepEqual(m.pre, ['---', 'type: cards', '---']);
  assert.deepEqual(m.sections.map((s) => [s.title, s.size, s.cards.length]), [['Scenes <!-- x -->', 4, 2], ['Quotes', 3, 1]]);
  assert.deepEqual(m.sections[0].cards.map((c) => [c.title, c.color, c.body]), [['Opening', 'yellow', 'A rainy start.'], ['Second', '', 'body two']]);
  assert.equal(m.sections[1].cards[0].body, '## not a heading', 'an escaped heading in a card is kept as text');
  assert.equal(serializeCards(parseCards(serializeCards(m))), serializeCards(m), 'writing then reading changes nothing');
  assert.match(serializeCards(m), /<!-- wd size=4 -->/);
  assert.match(serializeCards(m), /<!-- wd color=yellow -->/);
  assert.match(serializeCards(m), /\\## not a heading/);
});

test('an unknown colour is dropped; a size outside 1 to 5 is ignored', () => {
  const m = parseCards('## S\n<!-- wd size=9 -->\n### C\n<!-- wd color=purple -->\nx');
  assert.equal(m.sections[0].size, 3);
  assert.equal(m.sections[0].cards[0].color, '');
});

test('writeIfUnchanged writes only while the file still holds what the view last saw', async () => {
  const v = fakeVault({ 'a.md': 'one' }), f = v.get('a.md');
  const files = { process: (file, fn) => v.process(file, fn) };
  assert.equal(await writeIfUnchanged(files, f, 'one', 'two'), true);
  assert.equal(v.text('a.md'), 'two');
  assert.equal(await writeIfUnchanged(files, f, 'one', 'three'), false);
  assert.equal(v.text('a.md'), 'two', 'a clash leaves the file alone');
});

const tick = () => new Promise((r) => setImmediate(r));
async function open(text = NOTE) {
  const host = fakeHost({ project: { folderOf: () => ({ path: 'Book' }), countWords: (t) => String(t).split(/\s+/).filter(Boolean).length } });
  host.state.vault = fakeVault({ 'Book/Cards.md': text });
  const el = new FakeEl();
  const tab = { titles: 0, retitle() { this.titles++; } };
  const ui = new CardstackUI(host, el, tab);
  ui.filePath = 'Book/Cards.md';
  await ui.load();
  return { host, el, ui, tab };
}
const file = (host) => host.state.vault.text('Book/Cards.md');
const label = (el, l) => el.all().filter((e) => e.tag === 'button' && e.attr && e.attr['aria-label'] === l);

test('draws the sections and cards, with the word count', async () => {
  const { el, tab } = await open();
  assert.ok(tab.titles > 0);
  assert.equal(el.byClass('wr-cs-sec').length, 2);
  assert.equal(el.byClass('wr-cs-card').length, 3);
  assert.match(el.byClass('wr-cs-foot')[0].text, /words/);
  assert.equal(el.byClass('wr-cs-ct')[0].value, 'Opening');
});

test('adding a section and a card writes the note', async () => {
  const { host, el, ui } = await open();
  label(el, 'Add a card')[0].click();
  await ui.flush(); await tick();
  assert.match(file(host), /### \u200B/);
  el.all().find((e) => e.tag === 'button' && /Section/.test(e.textAll())).click();
  await tick(); await tick();
  assert.match(file(host), /## Untitled Section/);
});

test('typing in a card is saved after a moment; making cards larger changes the section size; undo brings it back', async () => {
  const { host, el, ui } = await open();
  const title = el.byClass('wr-cs-ct')[0];
  title.value = 'Opening, rewritten';
  for (const fn of title.listeners.input) fn({});
  await ui.flush(); await tick();
  assert.match(file(host), /### Opening, rewritten/);
  label(el, 'Larger cards')[0].click(); await tick(); await tick();
  assert.match(file(host), /<!-- wd size=5 -->/);
  await ui.step(-1); await tick();
  assert.match(file(host), /<!-- wd size=4 -->/);
  await ui.step(1); await tick();
  assert.match(file(host), /<!-- wd size=5 -->/);
});

test('deleting a card or a section, moving a section and colouring a card all write the note', async () => {
  const { host, el } = await open();
  label(el, 'Delete card')[0].click(); await tick(); await tick();
  assert.doesNotMatch(file(host), /### Opening/);
  label(el, 'Move section down')[0].click(); await tick(); await tick();
  assert.ok(file(host).indexOf('## Quotes') < file(host).indexOf('## Scenes'));
  label(el, 'blue')[0].click(); await tick(); await tick();
  assert.match(file(host), /<!-- wd color=blue -->/);
  label(el, 'Delete section')[0].click(); await tick(); await tick();
  assert.doesNotMatch(file(host), /## Quotes/);
});

test('a note that changed elsewhere is not overwritten: the edit is refused and the note reloaded', async () => {
  const { host, ui } = await open();
  host.state.vault.get('Book/Cards.md');
  await host.state.vault.process(host.state.vault.get('Book/Cards.md'), (t) => t + '\n## Added elsewhere\n');
  ui.model.sections.push({ title: 'Mine', lvl: 2, size: 3, notes: [], cards: [] });
  await ui.commit(true);
  assert.ok(host.calls.some((c) => /^notice:This note changed elsewhere/.test(c)));
  assert.match(file(host), /Added elsewhere/);
  assert.doesNotMatch(file(host), /Mine/);
});

test('a missing note says so', async () => {
  const host = fakeHost();
  const el = new FakeEl();
  const ui = new CardstackUI(host, el, { retitle() {} });
  ui.filePath = 'Nope.md';
  await ui.load();
  assert.match(el.textAll(), /no longer exists/);
});

test('the screen keeps the keyboard focus: after a drawing replaced the focused button, the keys still reach it', async () => {
  const { el, ui } = await open();
  ui.start();
  assert.equal(el.attr.tabindex, '-1', 'the screen can take focus');
  const doc = { activeElement: null };
  Object.defineProperty(el, 'ownerDocument', { get: () => doc });
  let focused = 0;
  el.focus = () => { focused++; doc.activeElement = el; };
  el.contains = (x) => x === el || FakeEl.prototype.contains.call(el, x);
  doc.activeElement = label(el, 'Larger cards')[0];
  ui.render();
  assert.equal(focused, 1, 'focus went back to the screen when the button it was on was drawn away');
});

test('a note with Windows line ends shows its cards and keeps its line ends', () => {
  const crlf = NOTE.replace(/\n/g, '\r\n'), m = parseCards(crlf);
  assert.deepEqual(m.sections.map((s) => s.cards.length), [2, 1]);
  assert.equal(serializeCards(m), serializeCards(parseCards(NOTE)).replace(/\n/g, '\r\n'));
});

test('a click on the icon in a button leaves the focus alone; a click on the background takes it', async () => {
  const { el, ui } = await open();
  ui.start();
  let focused = 0; el.focus = () => { focused++; };
  const press = (closest) => { for (const fn of el.listeners.mousedown) fn({ target: { tagName: 'svg', closest: () => closest } }); };
  press({}); assert.equal(focused, 0);
  press(null); assert.equal(focused, 1);
});

test('brought forward again, the screen takes in what changed on disk meanwhile', async () => {
  const { host, el, ui } = await open();
  const cards = () => el.byClass('wr-cs-card').length;
  Object.defineProperty(el, 'ownerDocument', { get: () => ({ activeElement: null }) });
  await ui.refresh(); assert.equal(cards(), 3);
  await host.state.vault.process(host.state.vault.get('Book/Cards.md'), (t) => t + '\n### Q2\n');
  await ui.refresh(); assert.equal(cards(), 4);
});
