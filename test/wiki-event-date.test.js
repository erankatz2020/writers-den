'use strict';
// Wiki event entries: the optional Day, Month and Year boxes, and linking a new event note to the timeline.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin } = require('./load-plugin');
const L = loadPlugin();

test('the boxes give a date at the precision that was filled in', () => {
  assert.equal(L.tlDateFromParts({}), null);
  assert.equal(L.tlDateFromParts({ d: null, m: NaN, y: undefined }), null);
  assert.deepEqual(L.tlDateFromParts({ y: 1999 }), { type: 'year', y: 1999 });
  assert.deepEqual(L.tlDateFromParts({ m: 3, y: 1999 }), { type: 'month', y: 1999, m: 3 });
  assert.deepEqual(L.tlDateFromParts({ d: 14, m: 3, y: 1999 }), { type: 'day', y: 1999, m: 3, d: 14 });
});

test('a date without a year is kept, and the timeline says it is not placed yet', () => {
  const d = L.tlDateFromParts({ d: 14, m: 3 });
  assert.deepEqual(d, { type: 'day', m: 3, d: 14 });
  assert.equal(L.tlPartsProblem(d), '');
  assert.match(L.tlDateProblem(d), /no year yet/);
  const r = new L.TlResolver([{ id: 'a', title: 'A', date: d }]).resolve('a');
  assert.equal(r.placed, false);
});

test('impossible dates are caught, with or without a year', () => {
  assert.match(L.tlPartsProblem({ type: 'day', y: 2001, m: 2, d: 29 }), /no day 29/);
  assert.equal(L.tlPartsProblem({ type: 'day', m: 2, d: 29 }), '', '29 February is fine when the year is not known');
  assert.match(L.tlPartsProblem({ type: 'day', m: 4, d: 31 }), /no day 31/);
});

test('a date goes back into the boxes; a relative date does not', () => {
  assert.deepEqual(L.tlPartsOfDate(null), { d: null, m: null, y: null });
  assert.deepEqual(L.tlPartsOfDate({ type: 'month', y: 2000, m: 5 }), { d: null, m: 5, y: 2000 });
  assert.deepEqual(L.tlPartsOfDate({ type: 'day', y: 2000, m: 5, d: 2 }), { d: 2, m: 5, y: 2000 });
  assert.equal(L.tlPartsOfDate({ type: 'rel', anchor: 'x', n: 1, unit: 'days' }), null);
});

// A stand-in plugin: one project with a timeline (data) and a note whose properties live in fm.
function fake(data, fm) {
  const wrote = [];
  return {
    wrote, fm,
    projectFolder: () => ({ path: 'Novel' }),
    app: {
      metadataCache: { getFileCache: () => ({ frontmatter: fm }) },
      fileManager: { processFrontMatter: async (f, fn) => fn(fm) },
    },
    tlEdit: async (p, fn, create) => { wrote.push({ p, create }); fn(data); return true; },
  };
}
const note = { path: 'Novel/Wiki/Cal and Tess.md', basename: 'Cal and Tess' };

test('a new event note adds an event to the timeline and gets its timeline-id', async () => {
  const data = L.tlEmpty(), fm = { type: 'wiki', 'wiki-category': 'event' }, p = fake(data, fm);
  const id = await L.WritersDen.prototype.wikiLinkEvent.call(p, note, { date: { type: 'year', y: 1990 }, summary: 'Sad' });
  assert.equal(id, 'cal-and-tess');
  assert.equal(fm['timeline-id'], id);
  assert.deepEqual(data.events.map((e) => [e.id, e.title, e.note, e.summary, e.date]), [[id, 'Cal and Tess', note.path, 'Sad', { type: 'year', y: 1990 }]]);
  assert.equal(p.wrote[0].create, true, 'a project with no timeline yet gets one');
});

test('with no date, the event is still made (not placed), so the note is linked', async () => {
  const data = L.tlEmpty(), fm = { type: 'wiki' }, p = fake(data, fm);
  const id = await L.WritersDen.prototype.wikiLinkEvent.call(p, note, { date: null });
  assert.equal(fm['timeline-id'], id);
  assert.equal(data.events[0].date, null);
});

test('a linked note changes the date of its event and makes no second one', async () => {
  const data = L.tlEmpty(); L.tlAddEvent(data, { title: 'Cal and Tess', date: null });
  const fm = { type: 'wiki', 'timeline-id': 'cal-and-tess' }, p = fake(data, fm);
  await L.WritersDen.prototype.wikiLinkEvent.call(p, note, { date: { type: 'month', y: 1990, m: 6 } });
  assert.equal(data.events.length, 1);
  assert.deepEqual(data.events[0].date, { type: 'month', y: 1990, m: 6 });
  await L.WritersDen.prototype.wikiLinkEvent.call(p, note, {});   // changing the category to event again: nothing more happens
  assert.equal(data.events.length, 1);
  assert.deepEqual(data.events[0].date, { type: 'month', y: 1990, m: 6 });
});

// ---- templates for new wiki notes, per category (settings) ----
test('no template in the code: a wiki note with no template set starts empty', () => {
  const p = { settings: { wiki: {} } };
  for (const c of ['character', 'event', 'location', '', 'spells']) assert.equal(L.WritersDen.prototype.wikiTemplate.call(p, c), '');
});

test('each category uses its own template from the settings', () => {
  const p = { settings: { wiki: { templates: { character: '## Role\n\n## Notes', event: '## What happens\n\n\n', '': 'Loose note', spells: '## Cost' } } } };
  const t = (c) => L.WritersDen.prototype.wikiTemplate.call(p, c);
  assert.equal(t('character'), '## Role\n\n## Notes\n', 'ends in one newline');
  assert.equal(t('Characters'), '## Role\n\n## Notes\n', 'another name of the same category');
  assert.equal(t('event'), '## What happens\n');
  assert.equal(t(''), 'Loose note\n');
  assert.equal(t('Spells'), '## Cost\n');
  assert.equal(t('location'), '');
});

test('blank templates count as none, and Windows line ends are fixed', () => {
  assert.equal(L.wkTemplateText('   \n '), '');
  assert.equal(L.wkTemplateText(undefined), '');
  assert.equal(L.wkTemplateText('a\r\nb'), 'a\nb\n');
});

test('the settings list a box for every built-in category, each of your own, and no category', () => {
  const keys = L.wkTemplateCats(['spells', 'event', '', 'spells']).map((x) => x[0]);
  assert.deepEqual(keys, ['character', 'location', 'event', 'object', 'group', 'term', 'spells', '']);
});
