'use strict';
// A project's own trash, the _trash folder a deleted note is moved to. A link by name ("[[Chapter 2]]") still finds the note
// there, so what lists a book's chapters asks here instead of the vault.

/** Is this path inside a project's _trash? */
const inTrash = (path) => String(path || '').split('/').slice(0, -1).includes('_trash');

/** The file a chapter's link points to, or null when that file was deleted. A new note with the deleted one's name counts. */
function chapterFile(files, target, from) {
  const f = files.resolveLink(target, from);
  if (!f || !inTrash(f.path)) return f || null;
  const root = f.path.slice(0, ('/' + f.path).indexOf('/_trash/'));
  return files.markdown().filter((x) => x.name === f.name && x.path.startsWith(root) && !inTrash(x.path))
    .sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))[0] || null;
}

module.exports = { inTrash, chapterFile };
