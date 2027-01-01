'use strict';
// "Make an editable note": a note next to a PDF, Word or RTF file, with its text. The original file is kept. Used by the
// Shelf, a project's Materials page and the desktop app's PDF tab.
const { docxToMarkdown, rtfToText } = require('../logic/import');

const KINDS = ['pdf', 'docx', 'rtf'];
const canMakeNote = (file) => !!file && !file.children && KINDS.includes(String(file.extension).toLowerCase());

// What to say about a file that gave no text.
function whyNot(file, err) {
  const msg = String((err && err.message) || '');
  if (/no text layer/.test(msg)) return file.name + ' has no text to take: it looks like a scan, pictures of pages.';
  if (err && err.name === 'PasswordException') return file.name + ' is locked with a password.';
  return 'Could not read ' + file.name + '.';
}

/** @returns {Promise<object[]>} the new notes; a notice says what was made and what could not be read. */
async function makeNotes(host, files) {
  const made = [], failed = [];
  for (const f of files) {
    try {
      const ext = String(f.extension).toLowerCase(), buf = await host.files.readBinary(f);
      let text;
      if (ext === 'docx') text = await docxToMarkdown(buf);
      else if (ext === 'pdf') text = await host.files.pdfToMarkdown(buf);
      else text = rtfToText(new TextDecoder('utf-8').decode(buf));
      const dir = f.parent && f.parent.path && f.parent.path !== '/' ? f.parent.path + '/' : '';
      let path = dir + f.basename + '.md', n = 1;
      while (host.files.get(path)) path = dir + f.basename + ' ' + (++n) + '.md';
      made.push(await host.files.create(path, text));
    } catch (err) { console.error('Writer\u2019s Den make note', err); failed.push(whyNot(f, err)); }
  }
  const one = made.length === 1;
  host.ui.notice([made.length ? 'Made ' + (one ? 'a note' : made.length + ' notes') + ' from ' + (one ? 'the file' : 'the files') + '. The original ' + (one ? 'file is' : 'files are') + ' kept.' : 'No note made.'].concat(failed).join(' '));
  return made;
}

module.exports = { canMakeNote, makeNotes };
