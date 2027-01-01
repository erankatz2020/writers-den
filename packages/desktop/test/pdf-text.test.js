'use strict';
// The text of a PDF in the app: the library is loaded once, when it is first needed, and each file is let go after reading.
const test = require('node:test');
const assert = require('node:assert');
const { createPdfText } = require('../src/pdf-text');

const line = (str, y) => ({ str, height: 10, transform: [1, 0, 0, 10, 0, y] });
function library(items) {
  const seen = { loads: [], asked: [], destroyed: 0 };
  const lib = { GlobalWorkerOptions: {}, getDocument: (o) => { seen.asked.push(o); return { promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items }) }) }), destroy: async () => { seen.destroyed++; } }; } };
  return { seen, lib, load: async () => { seen.loads.push('pdf.js'); return lib; } };
}

test('reads the text with the library beside the page, loaded once', async () => {
  const { seen, lib, load } = library([line('Mira had the key, and she', 100), line('kept it.', 88)]);
  const read = createPdfText('file:///app/pdfjs/', load);
  assert.deepStrictEqual(seen.loads, []);
  assert.strictEqual(await read(new ArrayBuffer(2)), 'Mira had the key, and she kept it.\n');
  await read(new ArrayBuffer(2));
  assert.deepStrictEqual(seen.loads, ['pdf.js']);
  assert.strictEqual(lib.GlobalWorkerOptions.workerSrc, 'file:///app/pdfjs/pdf.worker.min.mjs');
  assert.strictEqual(seen.asked[0].cMapUrl, 'file:///app/pdfjs/cmaps/');
  assert.strictEqual(seen.destroyed, 2);
});

test('a file without text is let go too, and a library that failed to load is tried again', async () => {
  const { seen, load } = library([]);
  let first = true;
  const read = createPdfText('x/', async () => { if (first) { first = false; throw new Error('gone'); } return load(); });
  await assert.rejects(read(new ArrayBuffer(2)), /gone/);
  await assert.rejects(read(new ArrayBuffer(2)), /no text layer/);
  assert.strictEqual(seen.destroyed, 1);
});
