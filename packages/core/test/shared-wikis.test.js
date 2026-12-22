'use strict';
// Shared wikis: which entries a project sees, joining and leaving, moving entries, and what the Wiki screen, the timeline and
// Replace in project make of an entry that belongs to several projects.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');
const { swIds, swNewId } = require('../src/logic/shared-wiki');
const { WikiTools } = require('../src/ui/wiki-tools');
const { WikiUI } = require('../src/ui/wiki');
const { ProjectBookkeeping } = require('../src/ui/project-bookkeeping');
const { createProjectCreate } = require('../src/ui/project-create');
const { createReplace } = require('../src/ui/replace');
const { sharedWikisDialog } = require('../src/ui/dialogs-shared-wikis');
const { wikiMentionsDialog } = require('../src/ui/dialogs-wiki');
const { tlParse, tlRemapPath, tlSerialize } = require('../src/logic/timeline');

const S = 'Shared wikis/Harbor';
const FILES = () => ({
  'One/_project.md': '---\ntype: project\nshared-wikis: Harbor\n---\n',
  'One/Ch1.md': 'Mara met Tom. Mara left.', 'One/Wiki/Tom.md': '---\ntype: wiki\nwiki-category: character\n---\n',
  'Two/_project.md': '---\ntype: project\nshared-wikis: Harbor\n---\n',
  'Two/Ch1.md': 'Mara came back.', 'Two/Wiki/Zed.md': '---\ntype: wiki\n---\n',
  'Three/_project.md': '---\ntype: project\n---\n', 'Three/Ch1.md': 'Mara is someone else here.',
  [S + '/_wiki.md']: '---\ntype: shared-wiki\nwiki-id: Harbor\nprojects: chosen\n---\n',
  [S + '/Mara.md']: '---\ntype: wiki\nwiki-category: character\n---\nA sailor.',
  [S + '/Locations/Dock.md']: '---\ntype: wiki\n---\n',
});
const PROJECTS = ['One', 'Two', 'Three'];
function make(files = FILES()) {
  const host = fakeHost({
    allProjects: () => PROJECTS.filter((p) => host.state.vault.get(p + '/_project.md')).map((p) => ({ name: p, path: p })),
    project: { folderOf: (f) => { const p = PROJECTS.find((x) => f && f.path.startsWith(x + '/')); return p ? host.state.vault.get(p) : null; } },
  });
  host.state.vault = fakeVault(files);
  host.state.settings = { wiki: {} };
  const get = (p) => host.state.vault.get(p);
  return { host, sw: host.sw, get, text: (p) => host.state.vault.text(p), seen: (p) => host.sw.entries(p).map((x) => x.file.basename) };
}
const tick = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const change = (el, value) => { el.value = value; for (const fn of el.listeners.change || []) fn({}); };
const button = (el, text) => el.all().find((e) => e.tag === 'button' && e.textAll().includes(text));

test('the property reads as a list or as text, and a new id is unique', () => {
  assert.deepEqual(swIds({ 'shared-wikis': ['A', ' B ', 'A', null] }), ['A', 'B']);
  assert.deepEqual(swIds({ 'shared-wikis': 'A, 1984' }), ['A', '1984']);
  assert.deepEqual(swIds({ 'shared-wikis': 1984 }), ['1984']);
  assert.deepEqual(swIds(null), []);
  assert.equal(swNewId('Harbor', ['harbor']), 'Harbor 2');
  assert.equal(swNewId('סדרה, א', []), 'סדרה א');
});

test('a project sees its own entries first, then those of the shared wikis it uses', () => {
  const { sw, seen } = make();
  assert.deepEqual(seen('One'), ['Tom', 'Mara', 'Dock']);
  assert.deepEqual(seen('Two'), ['Zed', 'Mara', 'Dock']);
  assert.deepEqual(seen('Three'), []);
  assert.deepEqual(seen(S), ['Mara', 'Dock'], 'the shared wiki by itself');
  assert.deepEqual(sw.projects(sw.list()[0]).map((p) => p.name), ['One', 'Two']);
});

test('a category folder works inside a shared wiki', () => {
  const { sw, get } = make();
  assert.deepEqual(sw.category(get(S + '/Locations/Dock.md'), 'One'), { key: 'location', source: 'folder' });
});

test('a project leaves and joins again without touching an entry', async () => {
  const { sw, seen, text } = make(), before = text(S + '/Mara.md');
  await sw.setProject(sw.list()[0], 'Two', false);
  assert.deepEqual(seen('Two'), ['Zed']);
  assert.doesNotMatch(text('Two/_project.md'), /shared-wikis/);
  assert.deepEqual(seen('One'), ['Tom', 'Mara', 'Dock'], 'the other project keeps it');
  await sw.setProject(sw.list()[0], 'Two', true);
  assert.deepEqual(seen('Two'), ['Zed', 'Mara', 'Dock']);
  assert.equal(text(S + '/Mara.md'), before);
});

test('a wiki for every project reaches new ones; going back to chosen ones keeps everyone in', async () => {
  const { host, sw, seen } = make();
  await sw.setAll(sw.list()[0], true);
  assert.deepEqual(seen('Three'), ['Mara', 'Dock']);
  await sw.setAll(sw.list()[0], false);
  assert.deepEqual(sw.projects(sw.list()[0]).map((p) => p.name), PROJECTS);
  assert.ok(host.state.vault.get('Three/_project.md'));
});

test('a renamed shared wiki keeps its projects', async () => {
  const { sw, seen } = make();
  const w = await sw.rename(sw.list()[0], 'Sea');
  assert.equal(w.path, 'Shared wikis/Sea');
  assert.equal(sw.list()[0].id, 'Harbor');
  assert.deepEqual(seen('Two'), ['Zed', 'Mara', 'Dock']);
});

test('creating one: beside the projects, with a name that works', async () => {
  const { host, sw } = make();
  host.state.settings.projectFolder = 'Books';
  await assert.rejects(sw.create('a/b', {}), /cannot contain/);
  await assert.rejects(sw.create(' ', {}), /name/);
  const w = await sw.create('Papers', { all: false, projects: ['Three'] });
  assert.equal(w.path, 'Books/Shared wikis/Papers');
  assert.deepEqual(sw.of('Three').map((x) => x.name), ['Papers']);
  await assert.rejects(sw.create('Papers', {}), /already there/);
});

test('moving entries: a taken name stays, a folder category is kept, and back again', async () => {
  const files = FILES(); files['One/Wiki/Mara.md'] = '---\ntype: wiki\n---\nmine'; files['One/Wiki/Characters/Ida.md'] = '---\ntype: wiki\n---\n';
  const { sw, get, text } = make(files), w = sw.list()[0];
  const r = await sw.move(['One/Wiki/Tom.md', 'One/Wiki/Mara.md', 'One/Wiki/Characters/Ida.md'].map(get), w, 'One');
  assert.deepEqual(r, { moved: [S + '/Tom.md', S + '/Ida.md'], skipped: ['Mara'] });
  assert.equal(text('One/Wiki/Mara.md'), '---\ntype: wiki\n---\nmine');
  assert.match(text(S + '/Ida.md'), /wiki-category: character/);
  assert.match(sw.moveText(r, 'X'), /Moved 2 entries to X\. Not moved.*Mara/);
  const b = await sw.move([get(S + '/Tom.md')], null, 'Two');
  assert.deepEqual(b.moved, ['Two/Wiki/Tom.md']);
});

test('a new entry goes where it was asked to, and the next one starts there', async () => {
  const { host } = make(), wk = new WikiTools(host);
  host.pc = createProjectCreate(host);
  let made = null;
  wk.newWikiEntry('One', 'location', (f) => { made = f; });
  const el = host.state.dialog.el, sel = el.all().filter((e) => e.tag === 'select')[0];
  assert.deepEqual(sel.children.map((o) => o.text), ['Only this project', 'Harbor (shared)']);
  change(el.all().find((e) => e.attr['aria-label'] === 'Category'), 'location');
  change(sel, 'Harbor');
  assert.match(el.textAll(), /Creating in: Shared wikis\/Harbor\/Locations/);
  el.all().find((e) => e.attr.placeholder === 'Name').value = 'Pier';
  button(el, 'Create').click();
  await tick();
  assert.equal(made.path, S + '/Locations/Pier.md');
  assert.equal((await wk.createWikiNote('One', { cat: 'character', name: 'Ann' })).path, S + '/Ann.md');
  assert.equal((await wk.createWikiNote('One', { cat: 'event', name: 'Storm', fm: ['timeline-id: e1'] })).path, 'One/Wiki/Storm.md', 'an event of this project’s timeline stays with it');
  assert.equal((await wk.createWikiNote('Two', { cat: 'character', name: 'Bo' })).path, 'Two/Wiki/Bo.md', 'each project has its own choice');
});

test('name parts of a shared character do not clash with any project that uses it', async () => {
  const files = FILES(); files[S + '/Ann Zed.md'] = '---\ntype: wiki\nwiki-category: character\n---\n';
  const { host, get } = make(files);
  assert.deepEqual(await new WikiTools(host).wikiAddNameAliases(get(S + '/Ann Zed.md')), ['Ann'], 'Zed is an entry of Two');
});

test('a shared event is dated on each project’s own timeline and gets no timeline-id', async () => {
  const files = FILES(); files[S + '/Storm.md'] = '---\ntype: wiki\nwiki-category: event\n---\n';
  const { host, get, text } = make(files), pc = createProjectCreate(host), tl = { One: tlParse('').data, Two: tlParse('').data };
  host.timeline.edit = async (p, fn) => { fn(tl[p]); return true; };
  const f = get(S + '/Storm.md');
  await pc.wikiLinkEvent(f, { date: { year: 1901 } }, 'One');
  await pc.wikiLinkEvent(f, { date: { year: 1902 } }, 'Two');
  await pc.wikiLinkEvent(f, { date: { year: 1903 } }, 'Two');
  assert.deepEqual([tl.One, tl.Two].map((d) => d.events.map((e) => [e.note, e.date.year])), [[[f.path, 1901]], [[f.path, 1903]]]);
  assert.doesNotMatch(text(f.path), /timeline-id/);
  assert.equal(await pc.wikiLinkEvent(f, {}), '', 'no project, no timeline');
});

test('every timeline follows a shared entry that is renamed, and a folder’s notes one after another', async () => {
  const files = FILES();
  for (const p of ['One', 'Two']) { const d = tlParse('').data; d.characters.push({ id: 'm', name: 'Mara', note: S + '/Mara.md' }, { id: 'd', name: 'Dock', note: S + '/Locations/Dock.md' }); files[p + '/_timeline.json'] = tlSerialize(d); }
  const { host, get, text } = make(files), pbk = new ProjectBookkeeping(host, {}), f = get(S + '/Mara.md'), d = get(S + '/Locations/Dock.md');
  const follow = (x, old) => { const to = x.path; return pbk.tlFollow(x, old, (data) => tlRemapPath(data, old, to, true)); };
  await host.files.move(f, S + '/Maren.md'); await host.files.move(d, S + '/Dock.md');
  follow(f, S + '/Mara.md');
  await follow(d, S + '/Locations/Dock.md');
  for (const p of ['One', 'Two']) assert.deepEqual(tlParse(text(p + '/_timeline.json')).data.characters.map((c) => [c.name, c.note]), [['Maren', S + '/Maren.md'], ['Dock', S + '/Dock.md']]);
  assert.deepEqual(pbk.tlFollowers(get('One/Ch1.md'), null), ['One']);
});

test('where a shared entry appears: every project that uses it, and no other', async () => {
  const { host, get } = make();
  wikiMentionsDialog(host, get(S + '/Mara.md'));
  await tick();
  assert.deepEqual(host.state.dialog.el.byClass('wr-wk-t').map((e) => e.text), ['One / Ch1 · 2 mentions', 'Two / Ch1 · 1 mention']);
});

test('after renaming a shared entry the question covers every project that uses it', async () => {
  const { host, get } = make(), rp = createReplace(host), f = get(S + '/Mara.md');
  await host.files.move(f, S + '/Maren.md');
  const ask = await rp.renameCheck(f, S + '/Mara.md', f.path);
  assert.deepEqual([ask.n, ask.files, ask.folder.folders], [3, 2, ['One', 'Two']]);
  assert.deepEqual(rp.wikiEntries(get('One')).map((e) => e.file.basename).sort(), ['Dock', 'Maren', 'Tom'], 'Replace and the spelling check know the shared names');
});

async function screen(path, sel) {
  const m = make(), el = new FakeEl(), ui = new WikiUI(m.host, el);
  ui.projectPath = path; ui.sel = sel || null;
  await ui.draw(); await tick();
  return Object.assign(m, { el, ui, names: () => el.byClass('wr-wk-row').filter((r) => !r.cls.includes('wr-wk-cat')).map((r) => r.byClass('wr-wk-name')[0].text) });
}

test('the Wiki screen shows and marks shared entries, and Belongs to moves one', async () => {
  const s = await screen('One', S + '/Mara.md');
  assert.deepEqual(s.names().sort(), ['Dock', 'Mara', 'Tom']);
  assert.equal(s.el.byClass('wr-wk-shared').length, 2);
  assert.match(s.el.textAll(), /Used by 2 projects/);
  const sel = s.el.all().find((e) => e.attr['aria-label'] === 'Which wiki it belongs to');
  assert.equal(sel.value, S);
  change(sel, '');
  await tick();
  assert.equal(s.ui.sel, 'One/Wiki/Mara.md', 'it stays open');
  assert.deepEqual(s.seen('Two'), ['Zed', 'Dock']);
});

test('the Wiki screen on a shared wiki alone has no timeline, and goes back to the projects', async () => {
  const s = await screen(S, S + '/Mara.md');
  assert.deepEqual(s.names().sort(), ['Dock', 'Mara']);
  assert.equal(s.el.byClass('wr-wk-rel').length, 0);
  assert.match(s.el.textAll(), /Shared wiki/);
  s.el.byClass('wr-hm-btn')[0].click();
  assert.ok(s.host.calls.includes('goProject:null'));
});

test('an entry the project no longer sees is not left open', async () => {
  const s = await screen('Three', S + '/Mara.md');
  assert.equal(s.ui.sel, null);
});

test('the window makes a shared wiki out of a project’s own wiki', async () => {
  const { host, sw, seen } = make();
  let changes = 0;
  sharedWikisDialog(host, 'One', () => changes++, () => {});
  const el = host.state.dialog.el, checks = () => el.all().filter((e) => e.attr.type === 'checkbox'), box = () => el.byClass('wr-sw-box');
  assert.equal(box().length, 2, 'the one there is, and the form');
  el.all().find((e) => e.attr['aria-label'] === 'Name').value = 'Series';
  const form = box()[1].all().filter((e) => e.attr.type === 'checkbox');
  assert.deepEqual(form.map((i) => i.checked), [true, false, false, false], 'this project is ticked; moving is not');
  form[0].checked = false; form[3].checked = true;
  button(el, 'Create').click(); await tick();
  assert.match(el.textAll(), /Tick “One” too/);
  form[0].checked = true; form[2].checked = true;
  button(el, 'Create').click(); await tick(20);
  assert.deepEqual(seen('Three'), ['Tom']);
  assert.equal(sw.entries('One').find((x) => x.file.basename === 'Tom').shared.name, 'Series');
  assert.equal(changes, 1);
  assert.equal(box().length, 3);
  assert.ok(checks().length > 0);
});
