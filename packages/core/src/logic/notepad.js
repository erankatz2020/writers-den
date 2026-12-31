'use strict';
// Notepad: one plain markdown file per project. "## Tasks" holds "- [ ] task" lines, "## Notes" holds
// "- note" lines. Extra lines of a note are indented by two spaces; a pinned note starts with a pin emoji;
// a comment on a note is indented lines starting with a speech-balloon emoji. Under "## Comments", a line with a round
// pin says which place a passage is about when its words are there more than once (editor/comment-marks.js). Anything else in the file is kept.
// Moved out of src/plugin.js unchanged (phase 3 of the shared core split).
const PIN = '\u{1F4CC} ';
const CMT = '\u{1F4AC} ';
const DOC = '\u{1F4C4} ';
const AT = '\u{1F4CD} ';

function parseNotepad(text) {
  const blocks = [];
  let cur = { head: null, lines: [] };
  blocks.push(cur);
  for (const ln of text.split('\n')) {
    const m = /^##\s+(.*?)\s*$/.exec(ln);
    if (m) { cur = { head: m[1], lines: [] }; blocks.push(cur); } else cur.lines.push(ln);
  }
  const model = { blocks, tasks: [], notes: [], comments: [], hasTasks: false, hasNotes: false, hasComments: false };
  for (const b of blocks) {
    const h = (b.head || '').toLowerCase();
    if (h === 'tasks' && !model.hasTasks) {
      model.hasTasks = true; b.kind = 'tasks';
      for (const ln of b.lines) {
        const t = /^- \[( |x|X)\] ?(.*)$/.exec(ln);
        if (t) model.tasks.push({ done: t[1] !== ' ', text: t[2] });
      }
    } else if (h === 'comments' && !model.hasComments) {
      model.hasComments = true; b.kind = 'comments';
      let c = null;
      for (const ln of b.lines) {
        const n = /^- (.*)$/.exec(ln);
        if (n) { c = { passage: n[1], path: '', date: '', kind: 'comment', text: '' }; model.comments.push(c); }
        else if (c && /^ {2}/.test(ln)) {
          const rest = ln.slice(2);
          if (rest.startsWith(DOC)) { const parts = rest.slice(DOC.length).split(' \u00b7 '); c.kind = parts.length > 2 && /^(task|done)$/.test(parts[parts.length - 1]) ? parts.pop() : 'comment'; c.date = parts.length > 1 ? parts.pop() : ''; c.path = parts.join(' \u00b7 '); }
          else if (rest.startsWith(AT)) c.at = rest.slice(AT.length);
          else if (rest.startsWith(CMT)) c.text += (c.text ? '\n' : '') + rest.slice(CMT.length);
        }
      }
    } else if (h === 'notes' && !model.hasNotes) {
      model.hasNotes = true; b.kind = 'notes';
      let note = null;
      for (const ln of b.lines) {
        const n = /^- ?(.*)$/.exec(ln);
        if (n) { note = { text: n[1], comment: '', pinned: false }; model.notes.push(note); }
        else if (note && /^ {2}/.test(ln)) {
          const rest = ln.slice(2);
          if (rest.startsWith(CMT)) note.comment += (note.comment ? '\n' : '') + rest.slice(CMT.length);
          else note.text += '\n' + rest;
        }
      }
      for (const nn of model.notes) if (nn.text.startsWith(PIN)) { nn.pinned = true; nn.text = nn.text.slice(PIN.length); }
    }
  }
  return model;
}

function serializeNotepad(m) {
  const taskLines = () => ['## Tasks', '', ...m.tasks.map((t) => '- [' + (t.done ? 'x' : ' ') + '] ' + t.text.replace(/\n/g, ' '))];
  const noteLines = () => {
    const out = ['## Notes', ''];
    for (const n of m.notes) {
      const ls = String(n.text).split('\n');
      out.push('- ' + (n.pinned ? PIN : '') + ls[0]);
      for (const l of ls.slice(1)) out.push('  ' + l);
      if (n.comment) for (const l of String(n.comment).split('\n')) out.push('  ' + CMT + l);
    }
    return out;
  };
  const commentLines = () => {
    const out = ['## Comments', ''];
    for (const c of m.comments) {
      out.push('- ' + String(c.passage).replace(/\s+/g, ' '));
      out.push('  ' + DOC + c.path + ' \u00b7 ' + c.date + (c.kind !== 'comment' ? ' \u00b7 ' + c.kind : ''));
      if (c.at) out.push('  ' + AT + String(c.at).replace(/\s+/g, ' '));
      if (c.text) for (const l of String(c.text).split('\n')) out.push('  ' + CMT + l);
    }
    return out;
  };
  const parts = [];
  for (const b of m.blocks) {
    let body;
    if (b.kind === 'tasks') body = taskLines();
    else if (b.kind === 'notes') body = noteLines();
    else if (b.kind === 'comments') body = commentLines();
    else if (b.head == null) body = b.lines.slice();
    else body = ['## ' + b.head, ...b.lines];
    while (body.length && body[body.length - 1].trim() === '') body.pop();
    if (body.length) parts.push(body.join('\n'));
  }
  if (!m.hasTasks) parts.push(taskLines().join('\n').replace(/\s+$/, ''));
  if (!m.hasNotes) parts.push(noteLines().join('\n').replace(/\s+$/, ''));
  if (!m.hasComments && m.comments.length) parts.push(commentLines().join('\n').replace(/\s+$/, ''));
  return parts.join('\n\n') + '\n';
}

module.exports = { PIN, CMT, DOC, parseNotepad, serializeNotepad };
