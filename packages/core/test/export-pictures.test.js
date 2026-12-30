'use strict';
// Tables and pictures in an exported book (issue 158): every format, what the writer is told, and the files' own sizes.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/logic/export');
const { leftOutList, leftOutText } = require('../src/ui/export-pictures');
const { CompileBook } = require('../src/ui/compile-book');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const png = (w, h) => { const u = PNG.slice(), dv = new DataView(u.buffer); dv.setUint32(16, w); dv.setUint32(20, h); return u; };
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>');
const TABLE = '| Variable | M | SD |\n| --- | :---: | ---: |\n| Age | 41.2 | 9.8 |';
const ISSUE = 'Text before.\n\n' + TABLE + '\n\nText between.\n\n![[figure1.png]]\n\nText after.';
const one = (md) => E.exBook([{ name: 'Method', text: md }], { title: 'T', titlePage: false });
const table = (md) => E.exBlocks(md).find((b) => b.t === 'table');
const cells = (b) => b.rows.map((r) => r.map((c) => E.exRunsText(c.runs)));

function make(text, pics, hooks) {
  const host = fakeHost({}), files = { 'B/_project.md': '---\ntype: project\n---\n', 'B/One.md': text, 'B/Other.md': 'A note' };
  for (const p of Object.keys(pics || {})) files[p] = '';
  host.state.vault = fakeVault(files);
  host.state.settings = { cite: { on: false } };
  host.settings = { get: () => host.state.settings, save: async () => {} };
  host.files.readBinary = async (f) => pics[f.path].slice().buffer;
  const cb = new CompileBook(host, hooks), file = host.state.vault.get('B/One.md');
  const run = async (format) => { const r = await cb.compileBook(host.state.vault.get('B'), [{ file, name: 'One' }], { title: 'Book', author: '', format }); return { r, out: host.state.raw.get(r.path) }; };
  return { host, run };
}
const text = (buf) => new TextDecoder().decode(new Uint8Array(buf));

test('a table is one block with its cells and their sides; the text around it stays apart', () => {
  const b = E.exBlocks('Before\n' + TABLE + '\nAfter');
  assert.deepEqual(b.map((x) => x.t), ['p', 'table', 'p']);
  assert.deepEqual(cells(b[1]), [['Variable', 'M', 'SD'], ['Age', '41.2', '9.8']]);
  assert.deepEqual(b[1].align, ['', 'center', 'right']);
});

test('a table without outer pipes, with \\| in a cell, with short and long rows, and inside a quote', () => {
  assert.deepEqual(cells(table('a | b\n--- | ---\n1 | 2')), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(cells(table('| a | b |\n|---|---|\n| [[Ann\\|her]] | x \\| y |\n| 1 |\n| 1 | 2 | 3 |')), [['a', 'b'], ['her', 'x | y'], ['1', ''], ['1', '2 | 3']]);
  assert.deepEqual(E.exBlocks('> [!note]\n> | a |\n> |---|\n> | 1 |\n> end').map((x) => x.t), ['quote', 'table', 'quote']);
});

test('what only looks like a table stays text', () => {
  assert.equal(table('either | or'), undefined);
  assert.deepEqual(E.exBlocks('one | two\n\n---\n\nthree').map((x) => x.t), ['p', 'hr', 'p']);
  assert.equal(table('```\n' + TABLE + '\n```'), undefined);
});

test('a right-to-left table runs from the right, and numbers follow the table', () => {
  const b = table('| שם | גיל |\n|---|---|\n| דנה | 41 |');
  assert.ok(b.rtl && b.rows[1][1].rtl);
  assert.match(text(E.exDocx(one('| שם | גיל |\n|---|---|\n| דנה | 41 |')).buffer), /<w:bidiVisual\/>/);
});

test('pictures: both ways of writing them, sizes, names with spaces and brackets', () => {
  const img = (md) => E.exInline(md).find((r) => r.img).img;
  assert.deepEqual([img('![[a b.png|300]]').target, img('![[a b.png|300]]').w], ['a b.png', 300]);
  assert.deepEqual([img('![[a.png|A map|300x200]]').alt, img('![[a.png|A map|300x200]]').h], ['A map', 200]);
  assert.deepEqual([img('![A map](img/a%20(1).png "Title")').target, img('![A map](img/a.png)').alt], ['img/a (1).png', 'A map']);
  assert.equal(img('![x|120](<my map.png>)').w, 120);
  assert.equal(img('![x](https://example.com/a.png)').web, true);
  assert.deepEqual(E.exInline('one ![[a.png]] **two**').map((r) => r.text), ['one ', '', ' ', 'two']);
});

test('Markdown keeps the table and the pictures as they were typed', async () => {
  const { r, out } = await make(ISSUE + '\n\n![alt](b.png)', {}).run('md');
  assert.ok(out.includes(TABLE) && out.includes('\n\n![[figure1.png]]\n\n') && out.includes('![alt](b.png)'));
  assert.equal(r.note, undefined);
});

test('plain text sets the table in columns and marks the picture by name, and says so', async () => {
  const { r, out } = await make(ISSUE, {}).run('txt');
  assert.ok(out.includes('Variable  M      SD\n--------  ----  ---\nAge       41.2  9.8'), out);
  assert.ok(out.includes('[figure1.png]'));
  assert.match(r.note, /Plain text cannot hold pictures: one is marked/);
});

test('Word: a real table, and the picture in the file once, no wider than the page', async () => {
  const { r, out } = await make(ISSUE + '\n\n![[figure1.png|100]]', { 'B/figure1.png': png(4000, 1000) }).run('docx');
  const t = text(out);
  assert.equal(r.note, undefined);
  assert.equal((t.match(/<w:tr>/g) || []).length, 2);
  assert.ok(!t.includes('| ---'));
  assert.equal((t.match(/<w:drawing>/g) || []).length, 2);
  assert.ok(t.includes('Extension="png"') && t.includes('Target="media/image1.png"') && !t.includes('image2.png'));
  assert.ok(t.includes('<wp:extent cx="5731510" cy="1432878"/>'), 'fitted to the page');
  assert.ok(t.includes('<wp:extent cx="952500" cy="238125"/>'), 'the width the writer gave');
});

test('ePub: the picture is a file of the book, listed in it; PDF: it is inside the page', async () => {
  const pics = { 'B/figure1.png': png(10, 10) };
  const t = text((await make(ISSUE, pics).run('epub')).out);
  assert.ok(t.includes('<img src="images/image1.png" alt=""/>') && t.includes('href="images/image1.png" media-type="image/png"') && t.includes('OEBPS/images/image1.png'));
  assert.ok(t.includes('<table dir="ltr">'));
  const p = await make(ISSUE, pics, { pdf: async () => null }).run('pdf');
  assert.match(p.out, /<img src="data:image\/png;base64,/);
  assert.match(p.out, /<td dir="ltr" style="text-align: right">9\.8<\/td>/);
});

test('what cannot be included is named, with the reason', async () => {
  const md = '![[gone.png]]\n\n![x](https://example.com/a.png)\n\n![[Other]]\n\n![[drawing.svg]]\n\n![[drawing.svg]]';
  const { r } = await make(md, { 'B/drawing.svg': SVG }).run('docx');
  assert.equal(leftOutText(r.left), 'Left out: gone.png (file not found), https://example.com/a.png (on the web, not in your files), Other (a note shown inside another), drawing.svg (this kind of picture cannot be exported).');
  assert.equal(leftOutList(r.left).length, 4);
});

test('a drawing (SVG) is redrawn for Word and kept as it is in an ePub', async () => {
  let n = 0;
  const hooks = { convertPicture: async () => { n++; return { data: png(5, 5), mime: 'image/png', ext: 'png', w: 5, h: 5 }; } };
  const w = await make('![[drawing.svg]]', { 'B/drawing.svg': SVG }, hooks).run('docx');
  assert.ok(text(w.out).includes('media/image1.png') && !w.r.left && n === 1);
  const e = await make('![[drawing.svg]]', { 'B/drawing.svg': SVG }, hooks).run('epub');
  assert.ok(text(e.out).includes('images/image1.svg') && n === 1);
});

test('a picture file is known by its contents, with its size and whether a photo lies on its side', () => {
  assert.deepEqual(E.exPicInfo(png(640, 480)), { mime: 'image/png', ext: 'png', w: 640, h: 480, turned: false });
  const exif = [0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
  const jpg = Uint8Array.from([0xFF, 0xD8, ...exif, 0xFF, 0xC0, 0, 17, 8, 0, 200, 1, 44, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(E.exPicInfo(jpg), { mime: 'image/jpeg', ext: 'jpg', w: 300, h: 200, turned: true });
  assert.equal(E.exPicInfo(new TextEncoder().encode('hello')), null);
});
