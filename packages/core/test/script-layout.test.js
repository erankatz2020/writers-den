'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/logic/script-layout');
const E = require('../src/logic/script-export');

const text = (page) => page.lines.map((l) => (l.blank ? '' : ' '.repeat(l.ind) + L.segText(l.segs)));

test('inline marks become runs', () => {
  assert.deepEqual(L.inlineRuns('a *b* **c** _d_'), [
    { text: 'a ', b: false, i: false, u: false }, { text: 'b', b: false, i: true, u: false }, { text: ' ', b: false, i: false, u: false },
    { text: 'c', b: true, i: false, u: false }, { text: ' ', b: false, i: false, u: false }, { text: 'd', b: false, i: false, u: true }]);
  assert.equal(L.runsText(L.inlineRuns('2 \\* 3 [[note]]')), '2 * 3 ');
});
test('wrapRuns breaks at the width and splits a word that is too long', () => {
  assert.equal(L.wrapRuns(L.inlineRuns('one two three'), 7).length, 2);
  assert.equal(L.wrapRuns(L.inlineRuns('x'.repeat(25)), 10).length, 3);
  assert.equal(L.wrapRuns(L.inlineRuns('דני אמר שלום לכולם'), 8).length, 3);
});
test('elements: heading, action, dialogue block, transition; scene numbers', () => {
  const els = L.parseScript('---\nden-type: script\n---\nint. hall - day\n\nShe waits.\nStill.\n\nANNA\n(soft)\nHi.\nThere.\n\nCUT TO:\n\n.FLASHBACK #7A#\n', { sceneNumbers: true });
  assert.deepEqual(els.map((e) => e.t), ['heading', 'action', 'dialogue', 'transition', 'heading']);
  assert.equal(els[0].sn, '1'); assert.equal(els[4].sn, '7A');
  assert.equal(L.runsText(els[0].runs), 'INT. HALL - DAY');
  assert.equal(els[1].lines.length, 2);
  assert.deepEqual(els[2].parts.map((p) => p.t), ['parenthetical', 'dialogue']);
  assert.equal(els[2].parts[1].lines.length, 2);
});
test('a page has the usual columns', () => {
  const [pg] = L.scriptPages('INT. HALL - DAY\n\nShe waits.\n\n@ANNA\n(soft)\nHello.\n\nCUT TO:\n', {});
  const t = text(pg);
  assert.equal(t[0], 'INT. HALL - DAY');
  assert.equal(t.filter((x) => !x).length, 3);   // one blank line between elements
  assert.ok(t.includes(' '.repeat(22) + 'ANNA')); assert.ok(t.includes(' '.repeat(16) + '(soft)')); assert.ok(t.includes(' '.repeat(10) + 'Hello.'));
  assert.ok(t[t.length - 1].endsWith('CUT TO:') && t[t.length - 1].length === 60);
});
test('a long speech breaks with (MORE) and comes back with (CONT\'D)', () => {
  const speech = Array.from({ length: 70 }, (_, i) => 'Sentence number ' + i + ' goes here.').join(' ');
  const pages = L.scriptPages('INT. A - DAY\n\nANNA\n' + speech + '\n', {});
  assert.equal(pages.length, 2);
  assert.ok(pages.every((p) => p.lines.length <= L.CAP));
  assert.ok(L.segText(pages[0].lines[pages[0].lines.length - 1].segs) === '(MORE)');
  assert.equal(L.segText(pages[1].lines[0].segs), "ANNA (CONT'D)");
});
test('a heading is not left at the foot of a page, and a page break starts a new page', () => {
  const filler = Array.from({ length: 26 }, (_, i) => 'Action ' + i + '.').join('\n\n');
  const pages = L.scriptPages(filler + '\n\nINT. NEXT - DAY\n\nA line.\n', {});
  assert.equal(pages.length, 2);
  assert.equal(L.segText(pages[1].lines[0].segs), 'INT. NEXT - DAY');
  assert.equal(L.scriptPages('One.\n\n===\n\nTwo.\n', {}).length, 2);
});
test('no page is longer than a page, whatever the script', () => {
  const body = Array.from({ length: 80 }, (_, i) => 'INT. P' + i + ' - DAY\n\nAnna does thing number ' + i + ' with some words around it.\n\nANNA\nWords. More words, and more.\n').join('\n');
  const pages = L.scriptPages(body, {});
  assert.ok(pages.length > 3 && pages.every((p) => p.lines.length <= L.CAP));
});
test('PDF page: A4 or Letter, numbers from page 2, scene numbers both sides, title page', () => {
  const t = 'INT. A - DAY\n\nHi.\n';
  const h = E.scriptHtml(t, { title: 'My <Movie>', author: 'A', titlePage: true, sceneNumbers: true, paper: 'a4' });
  assert.ok(h.includes('size:210mm 297mm') && h.includes('My &lt;Movie&gt;') && h.includes('Written by'));
  assert.equal((h.match(/class="sn [lr]"/g) || []).length, 2);
  assert.ok(!h.includes('class="pn"'));
  assert.ok(E.scriptHtml(t, { paper: 'letter' }).includes('size:8.5in 11in'));
  const long = Array.from({ length: 70 }, (_, i) => 'Action ' + i + '.').join('\n\n');
  assert.ok(E.scriptHtml(long, {}).includes('class="pn">2.<'));
});
test('Word file is a zip with the script in it', () => {
  const u8 = E.scriptDocx('INT. A - DAY\n\nHi & bye.\n\n@ANNA\nHello.\n', { title: 'T', author: 'A', titlePage: true, sceneNumbers: true });
  assert.equal(String.fromCharCode(u8[0], u8[1]), 'PK');
  const s = Buffer.from(u8).toString('latin1');
  assert.ok(s.includes('word/document.xml') && s.includes('Hi &amp; bye.') && s.includes('INT. A - DAY') && s.includes('w:titlePg'));
});
