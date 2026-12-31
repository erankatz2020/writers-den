'use strict';
// The keyboard shortcuts the writer can change: their names, the keys they start with, and how a pressed key is read.
// Keys are written as Electron writes them ('Shift+CmdOrCtrl+H'). Used by the menu (main process) and the page.

// [id, group, name, keys]. `editor` ones act inside the text; the others are menu commands of the same id.
const SHORTCUTS = [
  ['bold', 'Formatting', 'Bold', 'CmdOrCtrl+B', 'editor'],
  ['italic', 'Formatting', 'Italic', 'CmdOrCtrl+I', 'editor'],
  ['underline', 'Formatting', 'Underline', 'CmdOrCtrl+U', 'editor'],
  ['link', 'Formatting', 'Make a [[link]]', 'CmdOrCtrl+K', 'editor'],
  ['insert-picture', 'Formatting', 'Insert a picture', ''],
  ['insert-table', 'Formatting', 'Insert a table', 'Shift+CmdOrCtrl+T'],
  ['comment', 'Comments', 'Comment on the selected text', 'Shift+CmdOrCtrl+M'],
  ['comment-task', 'Comments', 'Add a task about the selected text', ''],
  ['send-notepad', 'Comments', 'Send the selected text to the Notepad', ''],
  ['find', 'Window', 'Find', 'CmdOrCtrl+F'],
  ['replace', 'Window', 'Replace in this book', 'Shift+CmdOrCtrl+H'],
  ['left-sidebar', 'Window', 'Show or hide the left sidebar', 'CmdOrCtrl+\\'],
  ['right-sidebar', 'Window', 'Show or hide the right sidebar', 'Shift+CmdOrCtrl+\\'],
  ['toggle-dark', 'Window', 'Dark look on or off', 'Shift+CmdOrCtrl+L'],
  ['toggle-band', 'Writing room', 'Focus band on or off', ''],
  ['toggle-typewriter', 'Writing room', 'Typewriter scrolling on or off', ''],
  ['toggle-glow', 'Writing room', 'Lamp glow on or off', ''],
  ['toggle-page', 'Writing room', 'Page frame on or off', ''],
  ['toggle-zen', 'Writing room', 'Zen on or off', 'Shift+CmdOrCtrl+F'],
  ['toggle-hemingway', 'Writing room', 'Hemingway on or off', ''],
  ['toggle-prose', 'Writing room', 'Prose check on or off', ''],
  ['toggle-wiki', 'Writing room', 'Wiki names on or off', ''],
  ['toggle-session', 'Writing room', 'Writing session: show or hide', ''],
  ['toggle-timer', 'Writing room', 'Start or pause the timer', ''],
  ['new-session', 'Writing room', 'New writing session', ''],
  ['writing-log', 'Writing room', 'Writing log', ''],
  ['writing-history', 'Writing room', 'Writing history', ''],
  ['open-folder', 'Files', 'Open library folder', 'CmdOrCtrl+O'],
  ['save', 'Files', 'Save', 'CmdOrCtrl+S'],
  ['close-tab', 'Files', 'Close tab', 'CmdOrCtrl+W'],
  ['export', 'Files', 'Export book', 'Shift+CmdOrCtrl+E'],
  ['cite', 'Citations', 'Insert citation', 'Shift+CmdOrCtrl+C'],
  ['cite-narrative', 'Citations', 'Insert citation: Smith (2020)', ''],
  ['cite-library', 'Citations', 'Reference library', ''],
  ['script-scene', 'Scripts', 'New script scene', ''],
  ['script-import', 'Scripts', 'Import a script', ''],
  ['script-focus', 'Scripts', 'Dialogue focus: one character’s speeches', ''],
  ['script-report', 'Scripts', 'Character report', ''],
  ['script-dialogue', 'Scripts', 'One character’s dialogue as a note', ''],
].map(([id, group, name, keys, where]) => ({ id, group, name, keys, editor: where === 'editor' }));

// Keys the computer and the text itself need.
const TAKEN = ['CmdOrCtrl+A', 'CmdOrCtrl+C', 'CmdOrCtrl+V', 'CmdOrCtrl+X', 'CmdOrCtrl+Z', 'Shift+CmdOrCtrl+Z', 'CmdOrCtrl+Q', 'CmdOrCtrl+H', 'CmdOrCtrl+M', 'CmdOrCtrl+,', 'Shift+CmdOrCtrl+W', 'CmdOrCtrl+-', 'CmdOrCtrl+=', 'CmdOrCtrl+0'];

/** Every shortcut's keys: what the writer saved, else what it starts with ('' = none). */
const keysFor = (saved) => Object.fromEntries(SHORTCUTS.map((s) => [s.id, saved && typeof saved[s.id] === 'string' ? saved[s.id] : s.keys]));

// The physical key, so that a Hebrew (or any) keyboard layout gives the same shortcut.
const CODES = { Backslash: '\\', Slash: '/', Comma: ',', Period: '.', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Space: 'Space', Enter: 'Enter', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
const keyName = (code) => {
  const m = /^(?:Key([A-Z])|Digit(\d)|(F\d{1,2}))$/.exec(code || '');
  return m ? m[1] || m[2] || m[3] : CODES[code] || '';
};

/** The shortcut a key press makes, or '' when it cannot be one (plain typing, or a modifier alone). */
function fromEvent(e, mac) {
  const key = keyName(e.code);
  const main = mac ? e.metaKey : e.ctrlKey;
  if (!key || (!main && !e.altKey && !/^F\d/.test(key))) return '';
  return [e.shiftKey && 'Shift', mac && e.ctrlKey && 'Ctrl', e.altKey && 'Alt', main && 'CmdOrCtrl', key].filter(Boolean).join('+');
}

/** Why these keys cannot be given to `id`, or '' when they can. */
function refusal(keys, id, saved) {
  if (TAKEN.includes(keys)) return 'The computer or the text already uses these keys.';
  const now = keysFor(saved);
  const other = SHORTCUTS.find((s) => s.id !== id && now[s.id] === keys);
  return other ? 'Already used by “' + other.name + '”.' : '';
}

const MAC = { CmdOrCtrl: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃' };
/** How the keys are shown to the writer. */
function pretty(keys, mac) {
  if (!keys) return '';
  const parts = keys.split('+');
  return mac ? parts.map((p) => MAC[p] || p).join('') : parts.map((p) => (p === 'CmdOrCtrl' ? 'Ctrl' : p)).join('+');
}

module.exports = { SHORTCUTS, keysFor, fromEvent, refusal, pretty };
