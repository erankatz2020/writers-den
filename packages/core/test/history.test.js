'use strict';
// The Writing history screen, drawn with a fake host and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { HistoryUI } = require('../src/ui/history');
const { fakeHost } = require('./fake-host');
const { FakeEl } = require('./fake-dom');
const { fmtN, fmtK, signed, niceStep, pad2, MON } = require('../src/logic/format');

// the charts are SVG, which the screen builds with document.createElementNS
class FakeSvg {
  constructor(name) { this.name = name; this.attrs = {}; this.children = []; this.style = {}; this.listeners = {}; }
  set textContent(v) { this.text = v; }
  get textContent() { return this.text; }
  setAttribute(k, v) { this.attrs[k] = v; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener(n, f) { this.listeners[n] = f; }
}
global.document = { createElementNS: (ns, name) => new FakeSvg(name) };

const row = (added, deleted) => ({ words: added - deleted, mins: 10, added, deleted });
const source = (key, name, days) => ({ key, name, rows: new Map(Object.entries(days)), files: new Map() });
const buttons = (el) => el.all().filter((e) => e.tag === 'button');

test('the daily tab shows the open month and its numbers from the host sources', async () => {
  const host = fakeHost({ logSources: async () => [source('Book', 'Book', { '2026-03-15': row(500, 100), '2026-03-14': row(300, 0), '2026-02-20': row(999, 0) })] });
  const el = new FakeEl();
  await new HistoryUI(host, el).draw();
  const text = el.textAll();
  assert.match(text, /March 2026/);
  assert.match(text, /\+700 words net logged|\+1,?699 words net logged/);
  assert.match(text, /Words, net/);
  assert.match(text, /\+700/);   // 400 + 300 in March
});

test('the arrows move the month, and the tabs switch the view', async () => {
  const ui = new HistoryUI(fakeHost({ logSources: async () => [source('Book', 'Book', { '2026-03-15': row(10, 0) })] }), new FakeEl());
  await ui.draw();
  buttons(ui.contentEl).find((b) => b.text === '‹').click();
  await new Promise((r) => setImmediate(r));
  assert.match(ui.contentEl.textAll(), /February 2026/);
  buttons(ui.contentEl).find((b) => b.text === 'Calendar').click();
  await new Promise((r) => setImmediate(r));
  assert.equal(ui.tab, 'calendar');
  assert.match(ui.contentEl.textAll(), /2026/);
  buttons(ui.contentEl).find((b) => b.text === 'Yearly').click();
  await new Promise((r) => setImmediate(r));
  assert.equal(ui.tab, 'yearly');
});

test('it opens on the project of the open note, and the back button asks the host', async () => {
  const host = fakeHost({ currentProjectPath: () => 'Novels/Book', logSources: async () => [source('Novels/Book', 'Book', { '2026-03-15': row(10, 0) })], allProjects: () => [{ name: 'Book', path: 'Novels/Book' }] });
  const ui = new HistoryUI(host, new FakeEl());
  await ui.draw();
  assert.equal(ui.scope, 'Novels/Book');
  const back = buttons(ui.contentEl).find((b) => b.attr && b.attr['aria-label'] === 'Back to the project');
  assert.match(back.textAll(), /Book/);
  back.click();
  assert.ok(host.calls.includes('icon:chevron-left'));
  assert.ok(host.calls.includes('goProject:Novels/Book'));
});

test('the number formatters came across unchanged', () => {
  assert.equal(fmtN(1234.6), '1,235');
  assert.equal(fmtK(12500), '12.5k');
  assert.equal(fmtK(950), '950');
  assert.equal(signed(5), '+5');
  assert.equal(signed(-5), '−5');
  assert.equal(signed(0), '0');
  assert.equal(niceStep(130), 200);
  assert.equal(pad2(7), '07');
  assert.equal(MON.length, 12);
});
