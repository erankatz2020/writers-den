'use strict';
// exEpub and pdfToMarkdown need nothing from Obsidian or the window: the caller gives them a book id and a pdf.js loader.
const test = require('node:test');
const assert = require('node:assert/strict');
const { exBook, exDocx, exEpub, exHtmlDoc } = require('../src/logic/export');
const { pdfPagesToText, pdfToMarkdown } = require('../src/logic/import');

const book = () => exBook([{ name: 'One', text: 'It was a dark night.' }, { name: 'Two', text: 'Morning came.' }], { title: 'My Book', author: 'Me' });
const text = (u8) => Buffer.from(u8).toString('latin1');

test('exEpub makes a zip that starts with the epub mimetype and carries the given id', () => {
  const z = exEpub(book(), 'abc-123');
  const s = text(z);
  assert.equal(s.slice(0, 2), 'PK');
  assert.ok(s.includes('mimetypeapplication/epub+zip'));
  assert.ok(s.includes('urn:uuid:abc-123'));
  assert.ok(s.includes('OEBPS/ch001.xhtml') && s.includes('OEBPS/ch002.xhtml'));
  assert.ok(s.includes('It was a dark night.'));
});

test('exEpub falls back to a time-based id when no uuid is given', () => {
  assert.match(text(exEpub(book(), '')), /urn:uuid:wd-\d+/);
});

test('pdfToMarkdown reads each page through the loader it is given', async () => {
  const words = 'The quick brown fox jumps over the lazy dog again and again.'.split(' ');
  const item = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y], width: str.length * 5, height: 10, hasEOL: false });
  const page = { getTextContent: async () => ({ items: words.map((w, i) => item(w + ' ', 10 + i * 40, 700)) }) };
  let destroyed = false;
  const loader = async () => ({ getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => page, destroy() { destroyed = true; } }) }) });
  const out = await pdfToMarkdown(new ArrayBuffer(8), loader);
  assert.match(out, /quick brown fox/);
  assert.ok(destroyed);
});

test('pdfToMarkdown says so when there is no text layer (a scanned PDF)', async () => {
  const loader = async () => ({ getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items: [] }) }), destroy() {} }) }) });
  await assert.rejects(() => pdfToMarkdown(new ArrayBuffer(8), loader), /no text layer/);
});

test('without page breaks, only the first section (after the title page) and the references start a new page', () => {
  const chs = [{ name: 'Method', text: 'a' }, { name: 'Results', text: 'b' }];
  const make = (opt) => { const b = exBook(chs, { title: 'T', author: '', ...opt }); b.chapters.push({ title: 'References', refs: true, blocks: [], rtl: false }); return b; };
  const docx = (b) => (Buffer.from(exDocx(b)).toString('utf8').match(/<w:pageBreakBefore\/>/g) || []).length;
  const flows = (b) => (exHtmlDoc(b).match(/class="chapter flow"/g) || []).length;
  assert.equal(docx(make({})), 3); assert.equal(flows(make({})), 0);
  assert.equal(docx(make({ pageBreaks: false })), 2); assert.equal(flows(make({ pageBreaks: false })), 1);
});

test('a right-to-left line of a PDF is read from its right end, numbers, brackets and foreign words in their place', () => {
  const line = (y, list) => list.map(([str, x]) => ({ str, height: 10, transform: [10, 0, 0, 10, x, y] }));
  const text = (items) => pdfPagesToText([items]).trim();
  // as on paper, left to right: ( פעמיים ) חלונות 12 היא ספרה
  assert.strictEqual(text(line(100, [['(', 0], ['פעמיים', 4], [')', 40], [' ', 44], ['חלונות', 48], [' ', 80], ['12', 84], [' ', 96], ['היא ספרה', 100]])), 'היא ספרה 12 חלונות (פעמיים)');
  assert.strictEqual(text(line(100, [['אמרה מירה', 0], [' ', 50], ['New', 54], [' ', 70], ['York', 74], [' ', 95], ['היא גרה ליד', 99]])), 'היא גרה ליד New York אמרה מירה');
  // already in reading order in the file: the same
  assert.strictEqual(text(line(100, [['היא ספרה', 100], [' ', 96], ['12', 84], [' ', 80], ['חלונות', 48]])), 'היא ספרה 12 חלונות');
  // a left-to-right line stays as the file has it
  assert.strictEqual(text(line(100, [['She said ', 0], ['שלום', 50], [' (twice)', 80]])), 'She said שלום (twice)');
});
