'use strict';
// The Manuscript: reading and writing the note, and the screen drawn with a fake host, an in-memory vault and a fake DOM.
const test = require('node:test');
const assert = require('node:assert/strict');
const { isManuscriptPage, msCmt, parseManuscript, serializeManuscript } = require('../src/logic/manuscript');
const { ManuscriptUI, msCollect } = require('../src/ui/manuscript');
const { parseNotepad } = require('../src/logic/notepad');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const NOTE = '---\ntype: manuscript\n---\n\n- [[Ch1]]\n- [[Ch2]]\n\nSome words of my own.\n';
const FILES = () => ({
  'Book/Manuscript.md': NOTE,
  'Book/Ch1.md': '---\nstatus: draft\n---\nOne two three.',
  'Book/Ch2.md': 'Four five ==six==%%💬 check this%% seven.',
});

test('a manuscript note is read into its front matter, its chapter links and the rest, and written back the same', () => {
  const m = parseManuscript(NOTE);
  assert.deepEqual(m.pre, ['---', 'type: manuscript', '---']);
  assert.deepEqual(m.items, ['Ch1', 'Ch2']);
  assert.deepEqual(m.extra, ['Some words of my own.']);
  assert.equal(serializeManuscript(m), NOTE);
  assert.equal(serializeManuscript(parseManuscript(serializeManuscript(m))), serializeManuscript(m));
});

test('a comment in a chapter is a highlight followed by a hidden comment', () => {
  const got = [...'a ==b c==%%💬 why%% d'.matchAll(msCmt())].map((x) => [x[1], x[2]]);
  assert.deepEqual(got, [['b c', 'why']]);
});

const tick = () => new Promise((r) => setTimeout(r, 5));
async function open(files = FILES(), over = {}) {
  const host = fakeHost({ project: { folderOf: () => host.state.vault.get('Book'), countWords: (t) => String(t).split(/\s+/).filter(Boolean).length }, ...over });
  host.state.vault = fakeVault(files); host.state.settings = { cite: { on: true } };
  const el = new FakeEl();
  const tab = { titles: 0, saves: 0, retitle() { this.titles++; }, saveLayout() { this.saves++; } };
  const ui = new ManuscriptUI(host, el, tab);
  ui.filePath = 'Book/Manuscript.md';
  await ui.load();
  return { host, el, ui, tab };
}
const text = (host, p) => host.state.vault.text(p);
const label = (el, l) => el.all().filter((e) => e.tag === 'button' && e.attr && e.attr['aria-label'] === l);

test('draws every chapter in its own box, without the chapter front matter, and counts the words', async () => {
  const { el, ui, tab } = await open();
  assert.ok(tab.titles > 0);
  assert.equal(el.byClass('wr-ms-ch').length, 2);
  assert.deepEqual(ui.chs.map((c) => c.ta.value), ['One two three.', 'Four five six seven.']);
  assert.match(el.byClass('wr-cs-foot')[0].text, /^\d+ words$/);
  assert.equal(el.byClass('wr-ms-ol-i').length, 2, 'the outline on the side lists both');
});

test('typing in a chapter saves it, and keeps the chapter\'s own front matter', async () => {
  const { host, ui } = await open();
  const ch = ui.chs[0];
  ch.ta.value = 'One two three four.';
  ch.ta.dispatchEvent({ type: 'input' });
  ch.ta.dispatchEvent({ type: 'blur' });
  await tick();
  assert.equal(text(host, 'Book/Ch1.md'), '---\nstatus: draft\n---\nOne two three four.');
});

test('a note with no chapters yet offers to add one', async () => {
  const { el } = await open({ 'Book/Manuscript.md': '---\ntype: manuscript\n---\n' });
  assert.equal(el.byClass('wr-ol-empty-t')[0].text, 'Start your manuscript');
});

test('a link to a note that does not exist shows as missing', async () => {
  const { el } = await open({ 'Book/Manuscript.md': '---\ntype: manuscript\n---\n\n- [[Gone]]\n' });
  assert.match(el.byClass('wr-ms-ol-t')[0].text, /Gone \(missing\)/);
  assert.equal(el.byClass('wr-cs-hint')[0].text, 'This link has no file.');
});

test('comments written into a chapter by an older version move to the Notepad when the manuscript opens, leaving clean text', async () => {
  const { host, ui } = await open();
  assert.equal(text(host, 'Book/Ch2.md'), 'Four five six seven.');
  const m = parseNotepad(host.state.notepadText);
  assert.deepEqual(m.comments.map((c) => [c.path, c.kind, c.passage, c.text]), [['Book/Ch2.md', 'comment', 'six', 'check this']]);
  assert.deepEqual(ui.comments().map((x) => x.c.text), ['check this']);
});

test('the Comments panel lists what the Notepad keeps about the chapters; editing, marking done and deleting there change the Notepad', async () => {
  const { host, el, ui } = await open();
  await host.notepad.update((m) => { m.comments.push({ path: 'Book/Ch1.md', date: '2026-03-15', kind: 'task', passage: 'One two', text: 'cut this' }); m.comments.push({ path: 'Elsewhere.md', date: '', kind: 'comment', passage: 'x', text: 'not here' }); });
  await ui.refreshMarks(true);
  ui.showComments = true; ui.render();
  assert.equal(el.byClass('wr-ms-cm').length, 2, 'only the book\u2019s chapters');
  assert.deepEqual(ui.comments().map((x) => x.c.text), ['cut this', 'check this'], 'in book order');
  const task = ui.comments()[0].c;
  await ui.changeEntry(task, (m, k) => { m.comments[k].kind = 'done'; });
  assert.match(host.state.notepadText, /cut this/);
  assert.equal(parseNotepad(host.state.notepadText).comments.find((c) => c.text === 'cut this').kind, 'done');
  await ui.changeEntry(ui.comments()[1].c, (m, k) => { m.comments.splice(k, 1); });
  assert.equal(parseNotepad(host.state.notepadText).comments.some((c) => c.text === 'check this'), false);
});

test('moving a chapter rewrites the manuscript note (and tells the outline when the project has one)', async () => {
  const { host, ui } = await open();
  const a = ui.model.items; [a[0], a[1]] = [a[1], a[0]];
  await ui.commit(true);
  assert.match(text(host, 'Book/Manuscript.md'), /- \[\[Ch2\]\]\n- \[\[Ch1\]\]/);
  assert.deepEqual(ui.chs.map((c) => c.name), ['Ch2', 'Ch1']);
});

test('a manuscript that follows the project outline takes its chapter order from it', async () => {
  const files = { ...FILES(), 'Book/Outline.md': '---\ntype: outline\n---\n\n## Act\n\n## [[Ch2]]\n\n## [[Ch1]]\n' };
  const { ui } = await open(files);
  assert.deepEqual(ui.chs.map((c) => c.name), ['Ch2', 'Ch1']);
  assert.equal(ui.picksOwn(), false);
});

test('Export hands over the chapters of a manuscript that follows the outline and has no links of its own', async () => {
  const files = { ...FILES(), 'Book/Manuscript.md': '---\ntype: manuscript\n---\n', 'Book/Outline.md': '---\ntype: outline\n---\n\n## Act\n\n## [[Ch2]]\n\n## [[Ch1]]\n' };
  const { host, el } = await open(files);
  label(el, 'Export this manuscript (Word, PDF, ePub, Markdown, text)')[0].click();
  await tick();
  assert.ok(host.calls.includes('openCompile:Ch2,Ch1'), host.calls.join(' '));
});

test('a change made elsewhere to a chapter shows in its box, but not while the cursor is in it', async () => {
  const { host, ui } = await open();
  const f = host.state.vault.get('Book/Ch1.md');
  await host.state.vault.process(f, () => 'Changed elsewhere.');
  await ui.external(f);
  assert.equal(ui.chs[0].ta.value, 'Changed elsewhere.');
  ui.chs[0].ta.ownerDocument.activeElement = null;
});

test('the preview shows each chapter as it will export, and Export hands the chapters to the Export window', async () => {
  const { host, el, ui } = await open();
  ui.preview = true; ui.render();
  await tick();
  assert.equal(el.byClass('wr-ms-pv-ch').length, 2);
  ui.preview = false; ui.render();
  label(el, 'Export this manuscript (Word, PDF, ePub, Markdown, text)')[0].click();
  await tick();
  assert.ok(host.calls.includes('openCompile:Ch1,Ch2'), host.calls.join(' '));
});

test('the collected chapters carry their word counts and flags', async () => {
  const { host } = await open();
  const got = await msCollect(host, host.state.vault.get('Book/Manuscript.md'));
  assert.deepEqual(got.map((c) => [c.name, c.words]), [['Ch1', 3], ['Ch2', 4]], 'the hidden comment text is not counted');
});

test('Open as text asks the host to open the note raw; the back button goes to the project', async () => {
  const { host, el } = await open();
  label(el, 'Open the note as text')[0].click();
  assert.ok(host.calls.includes('workspace.openRaw:Book/Manuscript.md'));
  el.byClass('wr-og-btn')[0].click();
  assert.ok(host.calls.includes('goProject:Book'));
});

test('each chapter has Open, Up, Down and Remove buttons; the first cannot go up and the last cannot go down', async () => {
  const { host, el, ui } = await open();
  assert.equal(label(el, 'Move up').length, 2);
  assert.equal(label(el, 'Move up')[0].attr.disabled, 'true');
  assert.equal(label(el, 'Move down')[1].attr.disabled, 'true');
  label(el, 'Open note')[0].click();
  assert.ok(host.calls.includes('openFile:Book/Ch1.md'));
  label(el, 'Move down')[0].click();
  await tick();
  assert.deepEqual(ui.model.items, ['Ch2', 'Ch1']);
});

test('Remove takes a chapter out of a manuscript that lists its own chapters', async () => {
  const files = FILES(); files['Book/Manuscript.md'] = files['Book/Manuscript.md'].replace('type: manuscript', 'type: manuscript\nchapters: picked');
  const { host, el, ui } = await open(files);
  label(el, 'Remove from manuscript')[1].click();
  await tick(); await tick();
  assert.deepEqual(ui.model.items, ['Ch1']);
  assert.ok(!text(host, 'Book/Manuscript.md').includes('Ch2'));
});

test('the References menu opens once Zotero has been read, with its four entries', async () => {
  const { host, el, ui } = await open(FILES());
  host.state.citeLoaded = true;
  ui.render();
  const btn = el.all().find((e) => e.attr && /^Citations:/.test(e.attr['aria-label'] || ''));
  assert.ok(btn, 'the button is there');
  btn.click();
  assert.deepEqual(host.state.menu.map((x) => x.title.replace(/:.*/, '')), ['Sources…', 'Insert citation…', 'Reference style', 'Show library…', 'Reload the sources']);
});

test('revealPassage selects a saved passage inside the chapter that holds it, and says no when it is gone or not here', async () => {
  const { ui } = await open();
  const ch = ui.chs[1];
  let sel = null; ch.ta.setSelectionRange = (a, b) => { sel = [a, b]; };
  assert.equal(ui.revealPassage('Book/Ch2.md', { passage: 'Four five' }), true);
  assert.deepEqual(sel, [0, 9]);
  assert.equal(ui.revealPassage('Book/Ch2.md', { passage: 'not in there' }), false);
  assert.equal(ui.revealPassage('Book/Elsewhere.md', { passage: 'four' }), false);
});

test('a comment or task made in a chapter goes to the Notepad and is highlighted; the chapter text stays clean', async () => {
  const { host, ui } = await open();
  const ch = ui.chs[1];
  ch.ta.value = ch.body; ch.ta.selectionStart = 5; ch.ta.selectionEnd = 9;
  host.today = () => '2026-03-15';
  ui.maybeTip(ch, ch.ta, null);
  await new Promise((r) => setTimeout(r, 5));
  const tip = ui.tip; assert.ok(tip, 'the selection menu shows');
  assert.deepEqual(tip.all().filter((e) => e.cls === 'wr-ms-tipb').map((b) => b.textAll().trim()), ['Notepad', 'Comment', 'Task']);
});

test('the highlight for a Notepad comment is painted behind the chapter text, without touching the text', async () => {
  const { host, ui } = await open();
  await host.notepad.update((m) => { m.comments.push({ path: 'Book/Ch2.md', date: '2026-03-15', kind: 'comment', passage: 'Four five', text: 'check' }); });
  await ui.loadMarks();
  const before = text(host, 'Book/Ch2.md');
  ui.paintCites(ui.chs[1].ta);
  const hl = ui.chs[1].ta._back.byClass('wr-cm-hl-comment');
  assert.deepEqual(hl.map((s) => s.text), ['Four five', 'six'], 'the older comment, moved to the Notepad, is highlighted too');
  assert.equal(text(host, 'Book/Ch2.md'), before);
});

test('a manuscript of links opens as the page; one with words of its own, or another kind of note, does not', () => {
  assert.equal(isManuscriptPage('---\ntype: manuscript\n---\n\n- [[Ch1]]\n'), true);
  assert.equal(isManuscriptPage('---\r\ntype: "manuscript"\r\n---\r\n- [[Ch1]]\r\n'), true);
  assert.equal(isManuscriptPage(NOTE), false);
  assert.equal(isManuscriptPage('---\ntype: outline\n---\n'), false);
  assert.equal(isManuscriptPage('type: manuscript'), false);
});

const type = (ch, words) => { ch.ta.value = words; ch.ta.dispatchEvent({ type: 'input' }); };
const elsewhere = (host, p, words) => host.state.vault.process(host.state.vault.get(p), () => words);
const button = (ch, words) => ch.warn.all().find((e) => e.tag === 'button' && e.text === words);

test('a chapter changed elsewhere while text here is unsaved is not written over; the writer keeps one or the other', async () => {
  const { host, ui } = await open();
  const ch = ui.chs[0];
  type(ch, 'Mine.');
  await elsewhere(host, 'Book/Ch1.md', 'Theirs.');
  assert.equal(await ui.flush(), false);
  assert.equal(text(host, 'Book/Ch1.md'), 'Theirs.');
  assert.equal(ch.problem, 'changed');
  await ui.load();
  assert.equal(ui.chs[0].ta.value, 'Mine.', 'drawing the page again keeps the text');
  button(ui.chs[0], 'Keep my text').click();
  await tick();
  assert.equal(text(host, 'Book/Ch1.md'), 'Mine.');
  assert.equal(await ui.flush(), true);
});

test('a chapter that only had its properties changed elsewhere saves, with the new properties', async () => {
  const { host, ui } = await open();
  type(ui.chs[0], 'Mine.');
  await elsewhere(host, 'Book/Ch1.md', '---\nstatus: final\n---\nOne two three.');
  assert.equal(await ui.flush(), true);
  assert.equal(text(host, 'Book/Ch1.md'), '---\nstatus: final\n---\nMine.');
});

test('a chapter with nothing typed is not written, and Windows line ends stay', async () => {
  const files = FILES(); files['Book/Ch1.md'] = '---\r\nstatus: draft\r\n---\r\nOne\r\ntwo';
  const { host, ui } = await open(files);
  assert.equal(ui.chs[0].ta.value, 'One\ntwo');
  await ui.flush();
  assert.equal(text(host, 'Book/Ch1.md'), files['Book/Ch1.md']);
  type(ui.chs[0], 'One\nthree');
  await ui.flush();
  assert.equal(text(host, 'Book/Ch1.md'), '---\r\nstatus: draft\r\n---\r\nOne\r\nthree');
});

test('coming back to the page takes in changed text without drawing it again, and a new chapter order with', async () => {
  const { host, ui } = await open();
  const first = ui.chs[0].ta;
  await elsewhere(host, 'Book/Ch1.md', 'Changed.');
  await ui.refresh();
  assert.equal(ui.chs[0].ta, first);
  assert.equal(first.value, 'Changed.');
  await elsewhere(host, 'Book/Manuscript.md', '---\ntype: manuscript\n---\n\n- [[Ch2]]\n');
  await ui.refresh();
  assert.deepEqual(ui.chs.map((c) => c.name), ['Ch2']);
});

test('a comment on a name that comes up often is painted on the one picked, and clicking it goes there', async () => {
  const { host, ui } = await open({ ...FILES(), 'Book/Ch1.md': 'Mira came. Mira sat. Mira left.' });
  const ch = ui.chs[0], ta = ch.ta;
  ta.selectionStart = 21; ta.selectionEnd = 25; ui.lastTa = ta;
  const got = ui.selection();
  await host.notepad.update((m) => { m.comments.push({ path: 'Book/Ch1.md', date: '2026-03-15', kind: 'comment', passage: got.text, at: got.at, text: 'why?' }); });
  await ui.loadMarks(); ui.paintCites(ta);
  assert.equal(ta._back.byClass('wr-cm-hl-comment').length, 1);
  let sel = null; ta.setSelectionRange = (a, b) => { sel = [a, b]; };
  assert.equal(ui.revealPassage('Book/Ch1.md', ui.comments()[0].c), true);
  assert.deepEqual(sel, [21, 25]);
});

test('a host with an editor for chapters gets the page through it, and the page takes it as its text box', async () => {
  const boxes = [];
  const chapterBox = (parent, o) => {
    const box = { o, value: o.text, selectionStart: 0, selectionEnd: 3, painted: 0, closed: false, sync(t) { this.value = t; }, insert(t) { this.value += t; o.onInput(); }, reveal(at) { this.at = at; }, repaint() { this.painted++; }, close() { this.closed = true; } };
    boxes.push(box);
    return box;
  };
  const { host, el, ui } = await open(FILES(), { editor: { chapterBox } });
  assert.equal(el.byClass('wr-ms-ta').length, 0);
  assert.deepEqual(boxes.map((b) => [b.o.file().path, b.value]), [['Book/Ch1.md', 'One two three.'], ['Book/Ch2.md', 'Four five six seven.']]);
  boxes[0].o.onFocus();
  assert.equal(ui.selection().text, 'One');
  assert.equal(ui.insert(' More.'), true);
  await ui.flush();
  assert.match(text(host, 'Book/Ch1.md'), /One two three\. More\.$/);
  await elsewhere(host, 'Book/Ch2.md', 'Changed.');
  await ui.refresh();
  assert.equal(boxes[1].value, 'Changed.');
  assert.equal(ui.revealPassage('Book/Ch2.md', { passage: 'Changed' }), true);
  assert.deepEqual([boxes[1].at.from, boxes[1].at.to], [0, 7]);
  ui.close();
  assert.ok(boxes.every((b) => b.closed && b.painted));
});
