'use strict';
// The outline and wiki helpers, with a fake host and an in-memory vault.
const test = require('node:test');
const assert = require('node:assert/strict');
const { WikiTools } = require('../src/ui/wiki-tools');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

const FILES = {
  'P/_project.md': '---\ntype: project\n---\n',
  'P/Chapters/One.md': 'one', 'P/Chapters/Two.md': 'two',
  'P/Outline.md': '---\ntype: outline\n---\n\n# Act\n\n## [[Two]]\n\n## [[One]]\n',
  'P/Wiki/Anna Marie Smith.md': '---\ntype: wiki\nwiki-category: character\n---\nAnna',
  'P/Wiki/Paris.md': '---\ntype: wiki\nwiki-category: location\n---\nA city',
  'P/Wiki/Bob.md': '---\ntype: wiki\nwiki-category: character\naliases: Bobby\n---\nBob',
};
function make(files = FILES) {
  const host = fakeHost({ project: { folderOf: (f) => (f && f.path.startsWith('P/') ? host.state.vault.get('P') : null) } });
  host.state.vault = fakeVault(files);
  host.state.settings = { wiki: {} };
  host.settings = { get: () => host.state.settings, save: async () => { host.calls.push('save'); } };
  host.ui = Object.assign({}, host.ui, { notice: (t) => { host.calls.push('notice:' + t); } });
  host.files = Object.assign({}, host.files, { resolveLink: (name) => host.files.markdown().find((f) => f.basename === name) || null });
  host.timeline = Object.assign({}, host.timeline, { projectChapters: () => [], read: async () => ({ data: null }), edit: async () => false });
  return { host, wk: new WikiTools(host) };
}

test('a chapter takes its number from its place in the outline', async () => {
  const { host, wk } = make();
  await wk.syncChapterNumbers(host.state.vault.get('P/Outline.md'));
  assert.equal(host.state.vault.frontmatter(host.state.vault.get('P/Chapters/Two.md')).chapter, 1);
  assert.equal(host.state.vault.frontmatter(host.state.vault.get('P/Chapters/One.md')).chapter, 2);
});

test('the project\u2019s wiki entries are listed with their category, and names include aliases', () => {
  const { host, wk } = make();
  const list = wk.wikiEntryList('P');
  assert.deepEqual(list.map((x) => [x.file.basename, x.key]).sort(), [['Anna Marie Smith', 'character'], ['Bob', 'character'], ['Paris', 'location']]);
  assert.deepEqual(wk.tlWikiEntries('P', 'location'), [{ name: 'Paris', path: 'P/Wiki/Paris.md' }]);
  assert.deepEqual(wk.namesOf(host.state.vault.get('P/Wiki/Bob.md')), ['Bob', 'Bobby']);
  assert.ok(wk.wikiTakenNames('P', 'P/Wiki/Bob.md').has('anna marie smith'));
});

test('a character\u2019s first and last names become aliases, without taking a name another entry uses', async () => {
  const { host, wk } = make();
  const f = host.state.vault.get('P/Wiki/Anna Marie Smith.md');
  const added = await wk.wikiAddNameAliases(f);
  assert.ok(added.length > 0 && added.every((a) => /^(Anna|Smith|Marie)$/.test(a)), 'name parts: ' + added);
  assert.deepEqual(await wk.wikiAddNameAliases(host.state.vault.get('P/Wiki/Paris.md')), [], 'not a character');
});

test('a new wiki note is made in the project\u2019s Wiki folder, from the kind\u2019s template', async () => {
  const { host, wk } = make();
  host.pc = Object.assign({}, host.pc, { wikiTemplate: () => 'TEMPLATE', wikiLinkEvent: async () => '' });
  const f = await wk.createWikiNote('P', { cat: 'location', name: 'Berlin', desc: 'Capital' });
  assert.equal(f.path, 'P/Wiki/Berlin.md');
  const t = host.state.vault.text('P/Wiki/Berlin.md');
  assert.match(t, /type: wiki/); assert.match(t, /wiki-category: location/); assert.match(t, /TEMPLATE/);
  const again = await wk.createWikiNote('P', { cat: 'location', name: 'Berlin' });
  assert.equal(again.path, 'P/Wiki/Berlin 2.md', 'a taken name gets a number');
});

test('an outline is made from the project\u2019s chapters, and categories the writer adds are remembered per project', async () => {
  const { host, wk } = make();
  host.pf = Object.assign({}, host.pf, { chapterHome: () => host.state.vault.get('P/Chapters'), folderOrder: async () => [{ name: 'One.md' }, { name: 'Two.md' }] });
  const o = await wk.createOutline(host.state.vault.get('P'));
  assert.equal(o.path, 'P/Outline 2.md');
  assert.match(host.state.vault.text(o.path), /## \[\[One\]\]\n\n## \[\[Two\]\]/);
  await wk.wikiAddCat('P', 'faction');
  assert.deepEqual(wk.wikiExtraCats('P'), ['faction']);
  await wk.wikiDropCat('P', 'faction');
  assert.deepEqual(wk.wikiExtraCats('P'), []);
});

test('the Wiki tab suggests names the chapters use that have no entry, and a hidden one stays hidden', async () => {
  const files = Object.assign({}, FILES, { 'P/Chapters/One.md': 'Zelda walked in. Zelda sat. Zelda spoke. Then Zelda left.' });
  const { host, wk } = make(files);
  host.timeline.projectChapters = () => host.files.markdown().filter((f) => f.path.startsWith('P/Chapters/')).map((f) => { f.stat.size = 100; return f; });
  let h = await wk.wikiHints('P');
  assert.ok(h.text.some((x) => x.name === 'Zelda'), JSON.stringify(h.text));
  await wk.wikiHideHint('P', 'Zelda');
  h = await wk.wikiHints('P');
  assert.equal(h.text.some((x) => x.name === 'Zelda'), false);
});
