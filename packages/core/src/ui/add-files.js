'use strict';
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host instead of Obsidian.
const { SHELF_REF_EXT } = require('../logic/shelf');

// Files brought in from outside Obsidian (dropped on the Shelf, or picked with its Import button) become project files.
// Notes and plain text (.md, .markdown, .txt) come in as notes; PDF, Word, RTF, images, audio and video are kept as the
// original file. To get an editable note from a PDF, Word or RTF file, use "Make an editable note" in its Shelf menu.
async function addFilesToFolder(host, files, destPath) {
  const dir = destPath && destPath !== '/' ? destPath + '/' : '';
  let added = 0; const failed = [];
  for (const file of files) {
    try {
      const dot = file.name.lastIndexOf('.');
      const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
      const base = (dot > 0 ? file.name.slice(0, dot) : file.name).replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Imported';
      const asNote = ['md', 'markdown', 'txt'].includes(ext);
      if (!asNote && !SHELF_REF_EXT.has(ext)) { failed.push(file.name); continue; }
      const outExt = asNote ? 'md' : ext;
      let path = dir + base + '.' + outExt, n = 1;
      while (host.files.get(path)) path = dir + base + ' ' + (++n) + '.' + outExt;
      if (!asNote) await host.files.createBinary(path, await file.arrayBuffer());
      else await host.files.create(path, await file.text());
      added++;
    } catch (err) { console.error('Writer\u2019s Den drop', err); failed.push(file.name); }
  }
  if (added || failed.length) host.ui.notice((added ? 'Added ' + added + (added === 1 ? ' file' : ' files') + ' to ' + (destPath ? destPath.split('/').pop() : 'the project') + '.' : 'Nothing added.') + (failed.length ? ' Could not add: ' + failed.join(', ') + ' (type not supported, or a folder).' : ''));
  return added;
}

module.exports = { addFilesToFolder };
