'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { stripFrontmatter, wrapLines, scriptLength, fmtLength, titlePage, compileFountain, PAGE_LINES } = require('../src/logic/script-compile');

const scene1 = '---\nden-type: script\nchapter: 1\n---\nINT. KITCHEN - DAY\n\nANNA\nHello there.\n\nDANNY\nHi.\n';
const scene2 = '---\nden-type: script\n---\nEXT. STREET - NIGHT\n\nShe walks away.\n';

test('frontmatter is dropped', () => {
  assert.equal(stripFrontmatter(scene2), 'EXT. STREET - NIGHT\n\nShe walks away.\n');
  assert.equal(stripFrontmatter('no props'), 'no props');
});
test('wrapLines breaks at spaces and splits very long words', () => {
  assert.equal(wrapLines('one two three', 7), 2);
  assert.equal(wrapLines('', 10), 1);
  assert.equal(wrapLines('x'.repeat(25), 10), 3);
  assert.equal(wrapLines('דני אמר שלום לכולם', 8), 3);   // counts characters, any alphabet
});
test('script length counts printed lines and blank lines between elements', () => {
  const len = scriptLength(scene1);
  // heading, blank, ANNA, dialogue, blank, DANNY, dialogue = 7 lines
  assert.equal(len.lines, 7);
  assert.equal(len.pages, 7 / PAGE_LINES);
  const long = 'EXT. HILL - DAY\n\n' + Array.from({ length: 60 }, (_, i) => 'Line ' + i + '.').join('\n\n');
  assert.ok(scriptLength(long).pages > 2);
  assert.equal(scriptLength('# Act one\n= a synopsis\n[[a note]]\n').lines, 0);
});
test('a page break fills the page', () => {
  assert.equal(scriptLength('Action.\n\n===\n\nMore.').lines, PAGE_LINES + 1);
});
test('fmtLength words', () => {
  assert.equal(fmtLength({ lines: 0, pages: 0, minutes: 0 }), 'No pages yet');
  assert.equal(fmtLength({ lines: 55, pages: 1, minutes: 1 }), '1 page · about 1 min');
  assert.equal(fmtLength({ lines: 77, pages: 1.4, minutes: 1 }), '1.4 pages · about 1 min');
});
test('title page keys', () => {
  assert.equal(titlePage({ title: 'The Movie', author: 'A. Writer', credit: 'Written by' }), 'Title: The Movie\nCredit: Written by\nAuthor: A. Writer');
  assert.equal(titlePage({}), '');
});
test('compile joins scenes and numbers the headings once', () => {
  const out = compileFountain([{ name: 'a', text: scene1 }, { name: 'b', text: scene2 }], { titlePage: true, title: 'The Movie', author: 'A. Writer', credit: 'Written by', sceneNumbers: true });
  assert.ok(out.startsWith('Title: The Movie\nCredit: Written by\nAuthor: A. Writer\n\nINT. KITCHEN - DAY #1#\n'));
  assert.ok(out.includes('\n\nEXT. STREET - NIGHT #2#\n'));
  assert.ok(!out.includes('den-type'));
  const again = compileFountain([{ name: 'a', text: out }], { sceneNumbers: true });
  assert.ok(again.includes('DAY #1#') && !again.includes('#1# #'));
  assert.equal(compileFountain([{ name: 'b', text: scene2 }], {}), 'EXT. STREET - NIGHT\n\nShe walks away.\n');
});
