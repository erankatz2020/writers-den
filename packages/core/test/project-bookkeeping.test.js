'use strict';
// The files a project keeps beside its chapters, with a fake host and an in-memory vault.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ProjectBookkeeping } = require('../src/ui/project-bookkeeping');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

function make(files, hooks) {
  const host = fakeHost({});
  host.state.vault = fakeVault(files);
  host.state.settings = {};
  host.settings = { get: () => host.state.settings, save: async () => {} };
  host.ui = Object.assign({}, host.ui, { notice: (t) => { host.calls.push('notice:' + (typeof t === 'string' ? t : 'frag')); return { hide() {} }; } });
  return { host, pf: new ProjectBookkeeping(host, hooks) };
}
const BASE = { 'P/_project.md': '---\ntype: project\n---\n', 'P/Ch1.md': 'one two' };

test('a timeline is read, written, and the saved hook hears about it; a bad file is never overwritten', async () => {
  const saved = [];
  const { host, pf } = make(BASE, { timelineSaved: (p, d) => saved.push(p) });
  const folder = host.state.vault.get('P');
  const r = await pf.readTimeline(folder);
  assert.equal(r.exists, false);
  assert.equal(await pf.writeTimeline(folder, r.data), true);
  assert.deepEqual(saved, ['P']);
  assert.equal((await pf.readTimeline(folder)).exists, true);
  assert.equal(pf.tlProjectOf('P/Ch1.md'), 'P');
  assert.equal(pf.tlProjectOf('Other/x.md'), null);
  await host.state.vault.process(host.state.vault.get('P/_timeline.json'), () => '{not json');
  assert.equal(await pf.writeTimeline(folder, r.data), false, 'left alone');
  assert.ok(host.calls.some((c) => /^notice:Timeline not saved/.test(c)));
});

test('an edit goes to an open Timeline tab first, else to the file', async () => {
  const tab = { data: { n: 1 }, error: '', readOnly: false, changed() { this.did = true; } };
  const withTab = make(BASE, { timelineTab: () => tab });
  assert.equal(await withTab.pf.tlEdit('P', (d) => { d.n = 2; return true; }), true);
  assert.equal(tab.data.n, 2); assert.equal(tab.did, true);
  const noTab = make(BASE, {});
  assert.equal(await noTab.pf.tlEdit('P', () => true), false, 'no timeline file and not asked to make one');
  assert.equal(await noTab.pf.tlEdit('P', () => true, true), true);
  assert.ok(noTab.host.state.vault.get('P/_timeline.json'));
});

test('event notes are found by their timeline-id', () => {
  const { pf } = make(Object.assign({}, BASE, { 'P/Wiki/Fall.md': '---\ntype: wiki\ntimeline-id: e7\n---\n', 'P/Wiki/Other.md': '---\ntype: wiki\n---\n' }));
  assert.deepEqual([...pf.tlNoteIds('P')], [['e7', 'P/Wiki/Fall.md']]);
});

test('descriptions follow a renamed file', async () => {
  const { host, pf } = make(Object.assign({}, BASE, { 'P/a.pdf': 'x' }));
  const f = host.state.vault.get('P/a.pdf');
  await pf.writeDescFile(f, 'The map');
  assert.deepEqual(await pf.readDescs(host.state.vault.get('P')), { 'a.pdf': 'The map' });
  host.state.vault.add('P/b.pdf', 'x');
  await pf.followDescFile('P/a.pdf', host.state.vault.get('P/b.pdf'));
  assert.deepEqual(await pf.readDescs(host.state.vault.get('P')), { 'b.pdf': 'The map' });
  await pf.writeDescFile(host.state.vault.get('P/b.pdf'), '');
  assert.deepEqual(await pf.readDescs(host.state.vault.get('P')), {});
});

test('the notepad file is made when missing, an old _scratchpad.md is kept, and an update goes through the parser', async () => {
  const { host, pf } = make(Object.assign({}, BASE, { 'Old/_project.md': '---\ntype: project\n---\n', 'Old/_scratchpad.md': '# Notepad\n' }));
  assert.equal(pf.projectNotepadPath('Old'), 'Old/_scratchpad.md');
  assert.equal(pf.projectNotepadPath('P'), 'P/_notepad.md');
  await pf.notepadUpdateAt('P/_notepad.md', (m) => { m.notes.unshift({ text: 'hello', comment: '', pinned: false }); });
  assert.match(await pf.notepadReadAt('P/_notepad.md'), /hello/);
  assert.ok(host.state.vault.get('P/_notepad.md'));
});

test('a note\u2019s folder can be made a project, once', async () => {
  const { host, pf } = make({ 'Q/Note.md': 'x' }, { contextChanged: () => { host.calls.push('ctx'); } });
  assert.equal(await pf.makeProject(host.state.vault.get('Q/Note.md')), true);
  assert.ok(host.state.vault.get('Q/_project.md'));
  assert.equal(await pf.makeProject(host.state.vault.get('Q/Note.md')), false);
  assert.ok(host.calls.some((c) => /already a project/.test(c)));
  assert.equal(await pf.makeProject(null), false);
});

test('only a project folder can be deleted; its views close first, and it goes to the trash', async () => {
  const closed = [];
  const { host, pf } = make(Object.assign({}, BASE, { 'Plain/x.md': 'x' }), { closeViews: (inside) => closed.push(inside('P/Ch1.md'), inside('Plain/x.md')), contextChanged: () => host.calls.push('ctx') });
  await pf.deleteProject('Plain');
  assert.ok(host.state.vault.get('Plain'), 'not a project: untouched');
  pf.askDeleteProject('Plain');
  assert.ok(host.calls.some((c) => /not a project folder/.test(c)));
  await pf.deleteProject('P');
  assert.deepEqual(closed, [true, false]);
  assert.ok(host.calls.includes('trash:P'));
  assert.ok(host.calls.includes('ctx'));
});
