'use strict';
// The citation dialogs, built in the core with a fake host: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/ui/dialogs-cite');
const { fakeHost } = require('./fake-host');

const tick = () => new Promise((r) => setImmediate(r));
const btn = (el, text) => el.all().find((e) => e.tag === 'button' && e.text === text);
const SOURCES = () => [
  { lib: 'zotero', k: 'A1', key: 'smith2020', a: [{ l: 'Smith', f: 'Anna' }], y: 2020, t: 'Sea and sky', pub: 'Ocean Press' },
  { lib: 'zotero', k: 'B2', key: 'lee2019', a: [{ l: 'Lee', f: 'Bo' }], y: 2019, t: 'Quiet harbors' },
  { lib: 'file', k: 'C3', key: '', a: [{ l: 'Smithson', f: 'Cy' }], y: 2021, t: 'Tides' },
];
function host() {
  const h = fakeHost();
  h.state.cite = SOURCES();
  h.state.settings = { cite: { recent: ['zotero:B2'] } };
  return h;
}
const flat = (e) => (e.text || '') + (e.children || []).map((c) => (c.textContent !== undefined && !c.children ? c.textContent : flat(c))).join('');

test('source picker: with an empty search the recent source comes first; typing filters and ranks', () => {
  const h = host();
  D.citeDialog(h, { t: 1 }, false);
  const { spec } = h.state.suggest;
  assert.deepEqual(spec.suggestions('').map((x) => x.key), ['lee2019', 'smith2020', '']);
  assert.deepEqual(spec.suggestions('smith').map((x) => x.k), ['A1', 'C3']);
  assert.deepEqual(spec.suggestions('smith 2021').map((x) => x.k), ['C3']);
  assert.deepEqual(spec.suggestions('zzz'), []);
  assert.equal(spec.instructions.length, 5);
  assert.equal(spec.instructions[3].purpose, 'insert as Smith (2020)');
});

test('source picker: picking a source makes a bubble and an Insert row; Insert puts the citation in', () => {
  const h = host();
  const target = { t: 1 };
  D.citeDialog(h, target, false);
  const { spec, above } = h.state.suggest;
  assert.equal(above[0].cls, 'wr-cite-basket is-empty');
  const [smith, lee] = [SOURCES()[0], SOURCES()[1]].map((s) => h.state.cite.find((x) => x.k === s.k));
  spec.choose(smith);
  assert.ok(h.calls.includes('suggest.reset'));
  assert.equal(above[0].byClass('wr-cite-chip').length, 1);
  assert.match(above[0].byClass('wr-cite-chip-t')[0].text, /Smith/);
  assert.equal(above[0].cls.includes('is-empty'), false);
  const go = spec.suggestions('');
  assert.equal(go.length, 4, 'the Insert row, then every source stays on offer');
  assert.deepEqual(go.slice(1).map((x) => x.k), ['B2', 'A1', 'C3']);
  const row = new (require('./fake-dom').FakeEl)(); spec.render(go[0], row);
  assert.equal(row.text, 'Insert the citation');
  spec.choose(lee);
  const row2 = new (require('./fake-dom').FakeEl)(); spec.render(spec.suggestions('')[0], row2);
  assert.equal(row2.text, 'Insert 2 sources as one citation');
  spec.choose(spec.suggestions('')[0]);   // the Insert row
  assert.ok(h.calls.includes('cite.insert:smith2020,lee2019:bracket:|'));
  assert.equal(h.state.inserted.target, target);
  assert.ok(h.calls.includes('suggest.close'));
});

test('source picker: a page can be added to a bubble; picking again removes; Backspace on an empty search removes the last', () => {
  const h = host();
  D.citeDialog(h, {}, false);
  const { spec, above } = h.state.suggest;
  const smith = h.state.cite[0], lee = h.state.cite[1];
  spec.choose(smith); spec.choose(lee); spec.choose(lee);   // lee on then off
  assert.equal(above[0].byClass('wr-cite-chip').length, 1);
  above[0].byClass('wr-cite-chip-t')[0].click();
  const inp = above[0].all().find((e) => e.tag === 'input');
  inp.value = '12-15';
  for (const fn of inp.listeners.keydown) fn({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  assert.match(above[0].byClass('wr-cite-chip-t')[0].text, /Smith, 2020, pp\. 12–15/);
  spec.choose(spec.suggestions('')[0]);
  assert.ok(h.calls.includes('cite.insert:smith2020:bracket:12-15'));
  // Backspace
  const h2 = host(); D.citeDialog(h2, {}, false);
  h2.state.suggest.spec.choose(h2.state.cite[0]);
  for (const fn of h2.state.suggest.ctl.inputEl.listeners.keydown) fn({ key: 'Backspace' });
  assert.equal(h2.state.suggest.above[0].byClass('wr-cite-chip').length, 0);
  assert.ok(h2.state.suggest.above[0].cls.includes('is-empty'));
});

test('source picker: Shift+Enter inserts the highlighted source the other way round', () => {
  const h = host();
  D.citeDialog(h, {}, false);
  const { spec } = h.state.suggest;
  h.state.suggestSelected = h.state.cite[0];
  assert.deepEqual(spec.keys[0].modifiers, ['Shift']); assert.equal(spec.keys[0].key, 'Enter');
  spec.keys[0].run();
  assert.ok(h.calls.includes('cite.insert:smith2020:narrative:'));
  const h2 = host(); D.citeDialog(h2, {}, true);
  h2.state.suggestSelected = h2.state.cite[1];
  h2.state.suggest.spec.keys[0].run();
  assert.ok(h2.calls.includes('cite.insert:lee2019:bracket:'));
  // nothing picked and nothing highlighted: nothing happens
  const h3 = host(); D.citeDialog(h3, {}, false); h3.state.suggest.spec.keys[0].run();
  assert.equal(h3.calls.filter((c) => c.startsWith('cite.insert')).length, 0);
});

test('source picker: each suggestion shows the author, key and title (and where it is from when both sources are on)', () => {
  const h = host();
  D.citeDialog(h, {}, false);
  const { spec } = h.state.suggest;
  const { FakeEl } = require('./fake-dom');
  let el = new FakeEl(); spec.render(h.state.cite[0], el);
  assert.match(flat(el), /Smith, 2020@smith2020Sea and skyOcean Press/);
  h.state.citeSource = 'both';
  el = new FakeEl(); spec.render(h.state.cite[2], el);
  assert.match(flat(el), /no key yet · fileTides/);
});

const doc = (text) => {
  const state = { text, carets: [], changes: [] };
  return Object.assign(state, {
    slice: (a, b) => state.text.slice(Math.max(0, a), b),
    change: (from, to, insert) => { state.changes.push([from, to, insert]); state.text = state.text.slice(0, from) + insert + state.text.slice(to); },
    caret: (p) => state.carets.push(p),
  });
};

test('Edit citation: shows each source with a page box; Done writes the changed citation', () => {
  const h = host();
  const ed = doc('See [@smith2020, p. 12; @lee2019] now.');
  D.citeEditDialog(h, ed, 4, 33, false);
  const { el } = h.state.dialog;
  assert.equal(h.state.dialogTitle, 'Edit citation');
  assert.equal(el.byClass('wr-cite-edit-row').length, 2);
  assert.match(flat(el.byClass('wr-cite-edit-row')[0]), /Smith, 2020Sea and sky/);
  const pages = el.byClass('wr-cite-edit-page');
  assert.equal(pages[0].value, 'p. 12');
  pages[1].value = '7-9'; for (const fn of pages[1].listeners.input) fn();
  btn(el, 'Done').click();
  assert.equal(ed.text, 'See [@smith2020, p. 12; @lee2019, pp. 7–9] now.');
  assert.equal(h.state.dialog.closed(), 1);
  assert.equal(ed.carets.pop(), 4 + '[@smith2020, p. 12; @lee2019, pp. 7–9]'.length);
});

test('Edit citation: removing every source and pressing Done deletes the citation and the space before it', () => {
  const h = host();
  const ed = doc('See [@smith2020] now.');
  D.citeEditDialog(h, ed, 4, 16, false);
  const { el } = h.state.dialog;
  el.all().find((e) => e.tag === 'button' && e.attr['aria-label'] === 'Remove this source').click();
  assert.match(h.state.dialog.el.textAll(), /No sources left: Done deletes the citation/);
  btn(h.state.dialog.el, 'Done').click();
  assert.equal(ed.text, 'See now.');
});

test('Edit citation: "Delete citation", "Show as text" and a text that changed meanwhile', () => {
  let h = host(), ed = doc('A [@lee2019]. B');
  D.citeEditDialog(h, ed, 2, 12, false);
  btn(h.state.dialog.el, 'Delete citation').click();
  assert.equal(ed.text, 'A. B');
  h = host(); ed = doc('A [@lee2019]. B');
  D.citeEditDialog(h, ed, 2, 12, false);
  btn(h.state.dialog.el, 'Show as text').click();
  assert.equal(ed.text, 'A [@lee2019]. B'); assert.deepEqual(ed.carets, [3]);
  h = host(); ed = doc('A [@lee2019]. B');
  D.citeEditDialog(h, ed, 2, 12, false);
  ed.text = 'A  @lee2019 . B';
  btn(h.state.dialog.el, 'Done').click();
  assert.ok(h.calls.includes('notice:The text changed meanwhile, so the citation was not updated.'));
  assert.equal(ed.changes.length, 0);
});

test('Edit citation: a narrative citation has no page box and no "Add a source"; a bracket one can add one', () => {
  let h = host(), ed = doc('As @lee2019 says.');
  D.citeEditDialog(h, ed, 3, 11, true);
  assert.equal(h.state.dialog.el.byClass('wr-cite-edit-page').length, 0);
  assert.equal(btn(h.state.dialog.el, 'Add a source…'), undefined);
  h = host(); ed = doc('As [@lee2019] says.');
  D.citeEditDialog(h, ed, 3, 13, false);
  btn(h.state.dialog.el, 'Add a source…').click();
  assert.ok(h.calls.includes('cite.openFromActive'));
  assert.equal(h.state.dialog.closed(), 1);
  assert.equal(ed.carets.pop(), 12);   // the caret goes just before the closing bracket
});

test('Reference style: names the project, hides the style ID box until "Another style", and warns when it is empty', async () => {
  const h = host();
  D.citeStyleDialog(h, { path: 'Book/_project.md', parent: { name: 'Book' } }, null);
  const { el } = h.state.dialog;
  assert.equal(h.state.dialog.spec.title, 'Reference style for Book');
  const rows = el.byClass('setting-item');
  const idRow = rows.find((r) => r.textAll().includes('Style ID'));
  assert.equal(idRow.hidden, true);
  const sel = el.all().find((e) => e.tag === 'select');
  assert.equal(sel.value, 'apa');
  sel.value = 'other'; sel.dispatchEvent({ type: 'change' });
  assert.equal(idRow.hidden, false);
  btn(el, 'Use this style').click(); await tick();
  assert.ok(h.calls.includes('notice:Type a style ID, or pick a style from the list.'));
  const inp = idRow.all().find((e) => e.tag === 'input'); inp.value = ' chicago-x '; inp.dispatchEvent({ type: 'input' });
  let done = 0;
  btn(el, 'Use this style').click(); await tick(); await tick();
  assert.ok(h.calls.includes('cite.setStyle:Book/_project.md:chicago-x'));
  assert.equal(h.state.dialog.closed(), 1);
  assert.equal(done, 0);
});

test('Reference style: the default style (no project), a style that is not in the list starts on "Another style", and onDone runs', async () => {
  const h = host(); h.state.citeStyle = 'american-political-science-association';
  let done = 0;
  D.citeStyleDialog(h, null, () => done++);
  assert.equal(h.state.dialog.spec.title, 'Default reference style');
  const { el } = h.state.dialog;
  assert.equal(el.all().find((e) => e.tag === 'select').value, 'other');
  const idRow = el.byClass('setting-item').find((r) => r.textAll().includes('Style ID'));
  assert.equal(idRow.hidden, false);
  assert.equal(idRow.all().find((e) => e.tag === 'input').value, 'american-political-science-association');
  btn(el, 'Use this style').click(); await tick(); await tick();
  assert.ok(h.calls.includes('cite.setStyle:default:american-political-science-association'));
  assert.equal(done, 1);
});

test('source picker: after picking one, the other sources stay in the list (the picked one is ticked) so more can be picked', () => {
  const h = host();
  D.citeDialog(h, {}, false);
  const { spec } = h.state.suggest;
  const { FakeEl } = require('./fake-dom');
  const [smith, lee, tides] = h.state.cite;
  spec.choose(smith);
  let list = spec.suggestions('');
  assert.equal(list[0].go, true);
  assert.deepEqual(list.slice(1).map((x) => x.k), ['B2', 'A1', 'C3']);
  let el = new FakeEl(); spec.render(smith, el);
  assert.match(flat(el), /✓ Smith, 2020/);
  el = new FakeEl(); spec.render(lee, el);
  assert.doesNotMatch(flat(el), /✓/);
  spec.choose(lee); spec.choose(tides);
  assert.equal(h.state.suggest.above[0].byClass('wr-cite-chip').length, 3);
  assert.equal(spec.suggestions('')[0].go, true);
  spec.choose(smith);   // picking a ticked one again takes it back out
  assert.equal(h.state.suggest.above[0].byClass('wr-cite-chip').length, 2);
  spec.choose(spec.suggestions('')[0]);
  assert.ok(h.calls.includes('cite.insert:lee2019,:bracket:|'));
});

test('library window: lists every source, search narrows, a click shows the details with Insert and Back', () => {
  const h = host(); const got = [];
  D.libraryDialog(h, (it) => got.push(it.key));
  const { el } = h.state.dialog;
  assert.equal(h.state.dialogTitle, 'Reference library');
  assert.match(el.textAll(), /3 sources/);
  assert.equal(el.byClass('wr-cite-lib-row').length, 3);
  const q = el.byClass('wr-ms-q')[0];
  q.value = 'smith 2021'; q.dispatchEvent({ type: 'input' });
  assert.equal(el.byClass('wr-cite-lib-row').length, 1);
  assert.match(el.byClass('wr-ms-sub')[0].text, /1 of 3 sources/);
  q.value = 'zzz'; q.dispatchEvent({ type: 'input' });
  assert.match(el.textAll(), /No match/);
  q.value = ''; q.dispatchEvent({ type: 'input' });
  el.byClass('wr-cite-lib-row')[0].click();            // the list is sorted by author: Lee first
  assert.match(el.textAll(), /Quiet harbors/);
  assert.match(el.textAll(), /Citation key.*@lee2019|@lee2019/);
  btn(el, 'Back to the list').click();
  assert.equal(el.byClass('wr-cite-lib-row').length, 3);
  el.byClass('wr-cite-lib-row')[0].click();
  btn(el, 'Insert').click();
  assert.deepEqual(got, ['lee2019']);
  assert.equal(h.state.dialog.closed(), 1);
});

test('library window: says where the sources come from and where Insert puts them; a row has its own Insert', () => {
  const h = host(), got = []; let more = 0;
  Object.assign(h.state, { citeSource: 'both', citeFile: 'References/my.bib' });
  D.libraryDialog(h, (it) => got.push(it.key), { where: '“Ch 3”', more: () => { more++; } });
  const { el } = h.state.dialog;
  assert.match(el.textAll(), /3 sources from Zotero and my\.bib/);
  assert.match(el.textAll(), /Insert puts the citation in\s+“Ch 3”\s*, where the cursor is/);
  el.byClass('wr-cite-lib-in')[0].dispatchEvent({ type: 'click', stopPropagation() {} });
  assert.deepEqual(got, ['lee2019']);
  assert.equal(h.state.dialog.closed(), 1);
  D.libraryDialog(h, null, { more: () => { more++; } });
  assert.match(h.state.dialog.el.textAll(), /To cite one, open a chapter/);
  btn(h.state.dialog.el, 'Where they come from…').click();
  assert.equal(more, 1);
});

test('library window: sources without an author come after the others, blank ones last, and the details say what is missing', () => {
  const h = host();
  h.state.cite = [{ k: '1', lib: 'users/0', ty: 'journalArticle', t: '', a: [], y: '' }, { k: '2', lib: 'users/0', ty: 'webpage', t: 'A page', a: [], y: '2020' }, { k: '3', lib: 'users/0', ty: 'book', t: 'Tides', a: [{ l: 'Zed' }], y: '2001' }];
  D.libraryDialog(h, null);
  const { el } = h.state.dialog, rows = () => el.byClass('wr-cite-lib-row');
  assert.deepEqual(el.byClass('wr-cite-sug-who').map((e) => e.text), ['Zed, 2001', 'No author, 2020', 'No author, n.d.']);
  rows()[2].click();
  assert.match(el.textAll(), /Journal article/);
  assert.match(el.textAll(), /has no author, year or title in Zotero/);
});

test('library window: without an insert target there is no Insert button; an empty library says so', () => {
  const h = host();
  D.libraryDialog(h, null);
  h.state.dialog.el.byClass('wr-cite-lib-row')[0].click();
  assert.equal(btn(h.state.dialog.el, 'Insert'), undefined);
  const h2 = fakeHost(); h2.state.cite = [];
  D.libraryDialog(h2, null);
  assert.match(h2.state.dialog.el.textAll(), /No sources yet/);
});

test('Sources: shows what is on, switches Zotero and the reference file on and off, and keeps at least one', async () => {
  const h = host(); h.state.citeSource = 'zotero';
  D.sourcesDialog(h, null);
  const el = () => h.state.dialog.el;
  assert.equal(h.state.dialog.spec.title, 'Sources');
  const rows = () => el().byClass('setting-item');
  assert.match(rows()[0].textAll(), /Zotero/);
  assert.match(rows()[1].textAll(), /Off/);
  const boxes = () => el().all().filter((e) => e.tag === 'input' && e.attr.type === 'checkbox');
  boxes()[1].checked = true; boxes()[1].dispatchEvent({ type: 'change' }); await tick(); await tick();
  assert.ok(h.calls.includes('cite.setSource:both'));
  boxes()[0].checked = false; boxes()[0].dispatchEvent({ type: 'change' }); await tick(); await tick();
  assert.ok(h.calls.includes('cite.setSource:file'));
  boxes()[1].checked = false; boxes()[1].dispatchEvent({ type: 'change' }); await tick(); await tick();
  assert.ok(h.calls.includes('notice:Keep at least one of the two on.'));
  assert.equal(h.state.citeSource, 'file', 'the last one stays on');
});

test('Sources: choosing a reference file lists only .bib, .json and .ris files, saves the choice and reads it', async () => {
  const h = host(); h.state.citeSource = 'file';
  const { fakeVault } = require('./fake-vault');
  h.state.vault = fakeVault({ 'References/a.bib': '@book{}', 'Notes/x.md': 'hi', 'Book/b.ris': 'TY', 'c.json': '[]' });
  D.sourcesDialog(h, null);
  btn(h.state.dialog.el, 'Choose…').click();
  assert.deepEqual(h.state.pick.texts, ['Book/b.ris', 'c.json', 'References/a.bib']);
  h.state.pick.spec.onChoose(h.state.pick.items[2]);
  await tick(); await tick();
  assert.ok(h.calls.includes('cite.setFile:References/a.bib'));
  assert.ok(h.calls.includes('cite.loadFile'));
  assert.ok(h.calls.includes('notice:Reference file: 3 sources.'));
});

test('Sources: a reference file inside a project can be moved to a References folder, and the choice follows it', async () => {
  const h = host(); h.state.citeSource = 'file'; h.state.citeFile = 'Book/Refs/lib.bib';
  const { fakeVault } = require('./fake-vault');
  h.state.vault = fakeVault({ 'Book/Refs/lib.bib': '@book{}' });
  h.state.projectFolder = { path: 'Book', name: 'Book' };
  h.project.folderOf = () => h.state.projectFolder;
  D.sourcesDialog(h, null);
  assert.match(h.state.dialog.el.textAll(), /inside the project “Book”/);
  btn(h.state.dialog.el, 'Move to References').click();
  await tick(); await tick(); await tick();
  assert.ok(h.calls.includes('move:Book/Refs/lib.bib:References/lib.bib'));
  assert.ok(h.calls.includes('cite.setFile:References/lib.bib'));
});

test('Sources: Read now and Update all sources read again; Done closes the window and runs onDone', async () => {
  const h = host(); h.state.citeSource = 'both';
  let done = 0;
  D.sourcesDialog(h, () => done++);
  btn(h.state.dialog.el, 'Read now').click(); await tick(); await tick();
  assert.ok(h.calls.includes('cite.sync:true'));
  btn(h.state.dialog.el, 'Update all sources').click(); await tick(); await tick();
  assert.ok(h.calls.includes('cite.reload'));
  btn(h.state.dialog.el, 'Done').click();
  assert.equal(h.state.dialog.closed(), 1);
});
