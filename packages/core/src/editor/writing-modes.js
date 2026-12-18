'use strict';
// The writing modes' decisions, as rules: when typewriter scrolling should move the page, and which keys and edits
// Hemingway mode locks. They look at plain facts (a key name, whether a modifier is held, the kind of edit) and decide;
// the editor extensions in src/plugin.js read the facts from CodeMirror and do the scrolling, blocking and flashing.
// Moved out of src/plugin.js (phase 5).

// Typewriter scrolling: keep the caret's line in the middle of the pane. o: { active, typewriter, changed, moved,
// hasFocus, paneTw, pointer }. The page moves for typing and arrow keys, not for a mouse click.
function shouldCenter(o) {
  if (!o.active || !o.typewriter) return false;
  if (!(o.changed || o.moved)) return false;
  if (!o.hasFocus || !o.paneTw) return false;
  return !o.pointer;
}

const NAV_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

// Hemingway: is this key press one of the "go back and fiddle" keys the settings h lock? e: { key, metaKey, ctrlKey }.
function hemKeyLocked(e, h) {
  const k = e.key, mod = e.metaKey || e.ctrlKey, ctrlOnly = e.ctrlKey && !e.metaKey;
  const lk = (k || '').toLowerCase();
  if (h.backspace && (k === 'Backspace' || k === 'Delete' || (ctrlOnly && (lk === 'h' || lk === 'd' || lk === 'k')))) return true;
  if (h.undo && mod && (lk === 'z' || lk === 'y')) return true;
  if (h.cut && mod && lk === 'x') return true;
  if (h.paste && mod && lk === 'v') return true;
  if (h.selectAll && mod && lk === 'a' && !ctrlOnly) return true;
  return !!(h.nav && (NAV_KEYS.includes(k) || (ctrlOnly && ['a', 'e', 'b', 'f', 'n', 'p'].includes(lk))));
}

// Hemingway: is this kind of edit (the browser's inputType) one the settings h lock?
function hemInputLocked(inputType, h) {
  const t = inputType || '';
  return !!((h.backspace && t.startsWith('delete') && t !== 'deleteByCut')
    || (h.cut && t === 'deleteByCut')
    || (h.undo && (t === 'historyUndo' || t === 'historyRedo'))
    || (h.paste && t === 'insertFromPaste'));
}

module.exports = { shouldCenter, hemKeyLocked, hemInputLocked };
