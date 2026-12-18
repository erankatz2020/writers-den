'use strict';
// Comment and task highlights in the text, as rules: each comment keeps only the words it was made on, and the passage is
// found again by those words (spaces and line breaks between them may differ). It needs no CodeMirror and no Obsidian;
// the editor extension turns the marks into decorations. Moved out of src/plugin.js (phase 5).

// A regular expression that finds a passage by its words, or null for an empty or unusable one.
function passageRegex(p) {
  const w = String(p).trim().split(/\s+/).filter(Boolean);
  if (!w.length) return null;
  try { return new RegExp(w.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'u'); } catch { return null; }
}

// text: the whole note; list: all comments [{ path, kind, passage, text }]; path: this note.
// Returns [{ from, to, cls, tip }] for the comments and tasks still open whose passage is still in the text.
function commentMarks(text, list, path) {
  const out = [];
  for (const c of list) {
    if (c.path !== path || c.kind === 'done') continue;
    const re = passageRegex(c.passage), m = re ? re.exec(text) : null;
    if (m && m[0].length) out.push({ from: m.index, to: m.index + m[0].length, cls: 'wr-cm-hl wr-cm-hl-' + c.kind, tip: (c.kind === 'comment' ? 'Comment' : 'Task') + '\n' + (c.text || '') });
  }
  return out;
}

module.exports = { passageRegex, commentMarks };
