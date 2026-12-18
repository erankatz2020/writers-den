'use strict';
// Counting words, the same way everywhere (notes, the writing log, the Organizer). Moved out of src/plugin.js.
function countWords(text) {
  const t = String(text).replace(/^---\n[\s\S]*?\n---\n?/, '');
  const m = t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}
module.exports = { countWords };
