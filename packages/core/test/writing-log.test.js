'use strict';
// The Writing log screen, drawn with a fake host and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { WritingLogUI } = require('../src/ui/writing-log');
const { fakeHost } = require('./fake-host');
const { FakeEl } = require('./fake-dom');
const { dateAdd, bucketOf, bucketsFor, bucketStart, parseLog, serializeLog } = require('../src/logic/log');

const row = (words, mins = 10) => ({ words, mins, added: Math.max(words, 0), deleted: 0 });
const source = (key, name, days) => ({ key, name, rows: new Map(Object.entries(days).map(([d, w]) => [d, row(w)])), files: new Map() });
const cards = (el) => Object.fromEntries(el.byClass('wr-log-card').map((c) => [c.byClass('wr-log-label')[0].text, c.byClass('wr-log-num')[0].text]));

test('the log adds up today, the week, the month and the total from the host sources', async () => {
  const host = fakeHost({ logSources: async () => [source('Book', 'Book', { '2026-03-15': 500, '2026-03-14': 300, '2026-03-01': 200, '2026-02-20': 1000 })] });
  const el = new FakeEl();
  await new WritingLogUI(host, el).draw();
  const c = cards(el);
  assert.equal(c['Today'], '500');
  assert.equal(c['Last 7 days'], '800');
  assert.equal(c['This month'], '1000');
  assert.equal(c['Total'], '2000');
  assert.equal(c['Streak'], '2 days');
});

test('it opens on the project of the open note, and on all writing when there is none', async () => {
  const sources = [source('Book', 'Book', { '2026-03-15': 100 }), source('Other', 'Other', { '2026-03-15': 40 })];
  const projects = [{ name: 'Book', path: 'Book' }, { name: 'Other', path: 'Other' }];
  const inProject = new WritingLogUI(fakeHost({ logSources: async () => sources, allProjects: () => projects, currentProjectPath: () => 'Other' }), new FakeEl());
  await inProject.draw();
  assert.equal(inProject.scope, 'Other');
  assert.equal(cards(inProject.contentEl)['Total'], '40');
  const none = new WritingLogUI(fakeHost({ logSources: async () => sources, allProjects: () => projects }), new FakeEl());
  await none.draw();
  assert.equal(none.scope, 'all');
  assert.equal(cards(none.contentEl)['Total'], '140');
});

test('with nothing logged it says so; the History button asks the host, or the caller if one is set', async () => {
  const host = fakeHost();
  const ui = new WritingLogUI(host, new FakeEl());
  await ui.draw();
  assert.match(ui.contentEl.textAll(), /Nothing logged yet/);
  const hist = ui.contentEl.all().find((e) => e.tag === 'button' && e.text === 'History tab');
  hist.click();
  assert.deepEqual(host.calls, ['openHistory']);
  let called = 0;
  ui.onHistory = () => { called++; };
  ui.contentEl.all().find((e) => e.text === 'History tab').click();
  assert.equal(called, 1);
  assert.deepEqual(host.calls, ['openHistory']);
});

test('the Pin button only shows when the caller gave it something to do', async () => {
  const ui = new WritingLogUI(fakeHost(), new FakeEl());
  await ui.draw();
  assert.equal(ui.contentEl.all().some((e) => e.text === 'Pin to sidebar'), false);
  let pinned = 0;
  ui.onPin = () => { pinned++; };
  await ui.draw();
  ui.contentEl.all().find((e) => e.text === 'Pin to sidebar').click();
  assert.equal(pinned, 1);
});

test('the log file maths came across unchanged', () => {
  assert.equal(dateAdd('2026-03-01', -1), '2026-02-28');
  assert.equal(bucketOf('2026-03-15', 'week'), '2026-03-09');
  assert.equal(bucketOf('2026-03-15', 'month'), '2026-03');
  assert.equal(bucketsFor('day', '2026-03-15').length, 30);
  assert.equal(bucketStart('2026-03'), '2026-03-01');
  const rows = parseLog(serializeLog(new Map([['2026-03-15', row(120, 7)]]), new Map()));
  assert.equal(rows.get('2026-03-15').words, 120);
});
