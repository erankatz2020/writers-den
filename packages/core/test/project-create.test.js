'use strict';
// Making a new project, the wiki note templates, and linking a wiki event to the timeline, in the core with the fake vault.
// Ported from test/chapters-folder.test.js, test/wiki-event-date.test.js and test/timeline-end-dates.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createProjectCreate } = require('../src/ui/project-create');
const { createProjectFiles } = require('../src/ui/project');
const { tlEmpty, tlAddEvent } = require('../src/logic/timeline');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

function setup(files, settings) {
  const h = fakeHost();
  h.state.vault = fakeVault(files || {});
  h.state.settings = Object.assign({ outlineOwnsOrder: true }, settings || {});
  h.project.folderOf = () => ({ path: 'Novel' });
  const pc = createProjectCreate(h);
  return { h, pc, v: h.state.vault };
}
const orderOf = (v, path) => { const t = v.text(path); return t == null ? null : t.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)); };
const kids = (v, path) => v.get(path).children.map((f) => f.name).sort();

test('a new book project puts Chapter 1 in a Chapters folder', async () => {
  const { pc, v, h } = setup(); const opened = [];
  assert.equal(await pc.createProject({ name: 'Book', location: '', lang: 'en', structure: 'chapters', count: 3, chapter1: true, extras: {} }, async (r) => { opened.push(r.kind + ':' + (r.first && r.first.path)); }), true);
  assert.deepEqual(opened, ['book:Book/Chapters/Chapter 1.md']);
  assert.deepEqual(kids(v, 'Book'), ['Chapters', 'Outline.md', '_order.md', '_project.md']);
  assert.deepEqual(kids(v, 'Book/Chapters'), ['Chapter 1.md', '_order.md']);
  assert.match(v.text('Book/_project.md'), /\nchapters-folder: Chapters\n/);
  assert.deepEqual(orderOf(v, 'Book/_order.md'), ['Chapters', 'Outline.md']);
  assert.deepEqual(orderOf(v, 'Book/Chapters/_order.md'), ['Chapter 1.md']);
  h.project.folderOf = (f) => v.get(f.path.split('/')[0]);
  assert.equal(createProjectFiles(h).chaptersFolder(v.get('Book')).path, 'Book/Chapters');
});

test('a project whose folder exists is not made again', async () => {
  const { pc, h } = setup({ 'Book/x.md': '' });
  assert.equal(await pc.createProject({ name: 'Book', location: '', lang: 'en', structure: 'blank', extras: {} }), false);
  assert.match(h.state.lastNotice.text, /already exists/);
});

test('a Hebrew project names the folder פרקים, and an academic one keeps its sections in Sections', async () => {
  const { pc, v, h } = setup();
  await pc.createProject({ name: 'ספר', location: '', lang: 'he', structure: 'chapters', count: 0, chapter1: false, extras: {} });
  assert.deepEqual(kids(v, 'ספר'), ['Outline.md', '_order.md', '_project.md', 'פרקים']);
  const opened = [];
  await pc.createProject({ name: 'Paper', location: 'Work', lang: 'en', kind: 'academic', template: 'paper', style: 'apa', extras: {} }, async (r) => opened.push(r.kind));
  assert.deepEqual(opened, ['academic']);
  assert.deepEqual(kids(v, 'Work/Paper'), ['Manuscript.md', 'Outline.md', 'Sections', '_order.md', '_project.md']);
  assert.deepEqual(orderOf(v, 'Work/Paper/Sections/_order.md'), ['Abstract.md', 'Introduction.md', 'Method.md', 'Results.md', 'Discussion.md']);
  h.project.folderOf = (f) => v.get(f.path.split('/').slice(0, 2).join('/'));
  const ex = await createProjectFiles(h).exCollect(v.get('Work/Paper'));
  assert.deepEqual(ex.map((c) => c.name), ['Abstract', 'Introduction', 'Method', 'Results', 'Discussion']);
});

test('a new book project with the wiki option gets its first character note from the template', async () => {
  const { pc, v } = setup({}, { wiki: { templates: { character: '## Role' } } });
  await pc.createProject({ name: 'B', location: '', lang: 'en', structure: 'blank', chapter1: false, extras: { wiki: true } });
  assert.match(v.text('B/Wiki/Main character.md'), /wiki-category: character\n---\n\n## Role\n$/);
});

test('no template in the code: a wiki note with no template set starts empty', () => {
  const { pc } = setup({}, { wiki: {} });
  for (const c of ['character', 'event', 'location', '', 'spells']) assert.equal(pc.wikiTemplate(c), '');
});

test('each category uses its own template from the settings', () => {
  const { pc } = setup({}, { wiki: { templates: { character: '## Role\n\n## Notes', event: '## What happens\n\n\n', '': 'Loose note', spells: '## Cost' } } });
  assert.equal(pc.wikiTemplate('character'), '## Role\n\n## Notes\n', 'ends in one newline');
  assert.equal(pc.wikiTemplate('Characters'), '## Role\n\n## Notes\n', 'another name of the same category');
  assert.equal(pc.wikiTemplate('event'), '## What happens\n');
  assert.equal(pc.wikiTemplate(''), 'Loose note\n');
  assert.equal(pc.wikiTemplate('Spells'), '## Cost\n');
  assert.equal(pc.wikiTemplate('location'), '');
});

// A project with a timeline (data) and a note whose properties live in fm.
function linkSetup(data, fm) {
  const s = setup(); const wrote = [];
  s.h.files.frontmatter = () => fm;
  s.h.files.processFrontMatter = async (f, fn) => fn(fm);
  s.h.timeline.edit = async (p, fn, create) => { wrote.push({ p, create }); fn(data); return true; };
  return { pc: s.pc, wrote, h: s.h };
}
const note = { path: 'Novel/Wiki/Cal and Tess.md', basename: 'Cal and Tess' };

test('a new event note adds an event to the timeline and gets its timeline-id', async () => {
  const data = tlEmpty(), fm = { type: 'wiki', 'wiki-category': 'event' }, { pc, wrote } = linkSetup(data, fm);
  const id = await pc.wikiLinkEvent(note, { date: { type: 'year', y: 1990 }, summary: 'Sad' });
  assert.equal(id, 'cal-and-tess');
  assert.equal(fm['timeline-id'], id);
  assert.deepEqual(data.events.map((e) => [e.id, e.title, e.note, e.summary, e.date]), [[id, 'Cal and Tess', note.path, 'Sad', { type: 'year', y: 1990 }]]);
  assert.equal(wrote[0].create, true, 'a project with no timeline yet gets one');
});

test('with no date, the event is still made (not placed), so the note is linked', async () => {
  const data = tlEmpty(), fm = { type: 'wiki' }, { pc } = linkSetup(data, fm);
  const id = await pc.wikiLinkEvent(note, { date: null });
  assert.equal(fm['timeline-id'], id);
  assert.equal(data.events[0].date, null);
});

test('a linked note changes the date of its event and makes no second one', async () => {
  const data = tlEmpty(); tlAddEvent(data, { title: 'Cal and Tess', date: null });
  const fm = { type: 'wiki', 'timeline-id': 'cal-and-tess' }, { pc } = linkSetup(data, fm);
  await pc.wikiLinkEvent(note, { date: { type: 'month', y: 1990, m: 6 } });
  assert.equal(data.events.length, 1);
  assert.deepEqual(data.events[0].date, { type: 'month', y: 1990, m: 6 });
  await pc.wikiLinkEvent(note, {});
  assert.equal(data.events.length, 1);
  assert.deepEqual(data.events[0].date, { type: 'month', y: 1990, m: 6 });
});

test('a new wiki event can carry an end date onto the timeline, and it can be changed and removed', async () => {
  const data = tlEmpty(), fm = { type: 'wiki' }, { pc } = linkSetup(data, fm), n = { path: 'Novel/Wiki/Singapore.md', basename: 'Singapore' };
  const link = (o) => pc.wikiLinkEvent(n, o);
  await link({ date: { type: 'month', y: 2022, m: 3 }, end: { type: 'month', y: 2022, m: 6 } });
  assert.deepEqual(data.events[0].end, { type: 'month', y: 2022, m: 6 });
  await link({ end: { type: 'year', y: 2023 } });
  assert.deepEqual(data.events[0].end, { type: 'year', y: 2023 });
  assert.deepEqual(data.events[0].date, { type: 'month', y: 2022, m: 3 }, 'changing the end leaves the start');
  await link({ date: { type: 'year', y: 2021 } });
  assert.deepEqual(data.events[0].end, { type: 'year', y: 2023 }, 'changing the start leaves the end');
  await link({ end: null });
  assert.equal('end' in data.events[0], false);
  assert.equal(data.events.length, 1);
});

test('when the timeline file cannot be changed, the note is told so and nothing is linked', async () => {
  const data = tlEmpty(), fm = { type: 'wiki' }, { pc, h } = linkSetup(data, fm);
  h.timeline.edit = async () => false;
  assert.equal(await pc.wikiLinkEvent(note, { date: null }), '');
  assert.match(h.state.lastNotice.text, /could not be added to the timeline/);
  assert.equal(fm['timeline-id'], undefined);
});

test('a non-fiction book is chapters, with its kind and reference style kept', async () => {
  const h = fakeHost(); h.state.vault = fakeVault({});
  const pc = createProjectCreate(h);
  await pc.createProject({ name: 'Tides', location: '', lang: 'en', kind: 'nonfiction', style: 'apa', structure: 'chapters', extras: {} }, async () => {});
  const note = await h.state.vault.read(h.state.vault.get('Tides/_project.md'));
  assert.match(note, /kind: nonfiction/); assert.match(note, /citation-style: apa/);
});
