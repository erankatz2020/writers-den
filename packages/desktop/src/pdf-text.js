'use strict';
// The text of a PDF, read by pdf.js (Mozilla's library; Chromium's own viewer shows a PDF but does not give its text).
// The build puts the library in dist/pdfjs, beside the page's script, and it is loaded when the first PDF is read. The
// reading is done in a worker, so a long book does not hold the window up. Nothing is fetched from the web.
const { pdfToMarkdown } = require('../../core/src/logic/import');

// base: the address of dist/pdfjs/. load: gives the library (a test gives its own).
function createPdfText(base, load) {
  let lib = null;
  const library = () => {
    if (!lib) lib = load().catch((e) => { lib = null; throw e; });
    return lib;
  };
  return async (buf) => {
    const pdfjs = await library();
    pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    let task = null;
    // cMaps: the tables that Chinese, Japanese and Korean PDFs need for their text.
    const getDocument = (o) => (task = pdfjs.getDocument(Object.assign({ cMapUrl: base + 'cmaps/', cMapPacked: true, verbosity: 0 }, o)));
    try { return await pdfToMarkdown(buf, async () => ({ getDocument })); } finally { if (task) await task.destroy().catch(() => {}); }
  };
}

module.exports = { createPdfText };
