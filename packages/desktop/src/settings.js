'use strict';
// The settings the screens read, kept in the library's own hidden folder (.writers-den), so they travel
// with the library. The Settings window (settings-window.js) changes them.
const FILE = '.writers-den/settings.json';

const defaults = () => ({
  checkUpdates: true,       // look for a newer version of the app when it opens
  projectFolder: '',        // where New project puts the new folder (empty: the library folder itself)
  paper: 'auto', paperWas: '', denDark: 'lamplight', fontSize: 0, textWidth: 680, lineHeight: 1.7, font: '',   // Appearance
  pictureFolder: 'Pictures',   // where a picture that is pasted, dropped or inserted goes, inside its book
  embeds: true,             // pictures, tables and embedded notes shown in the page
  bubble: true,             // the formatting menu over selected text
  // The writing room: focus band (frame), how strongly it covers (dim), typewriter, lamp glow, Page frame (pageLook).
  frame: true, bandLines: 9, dim: 0.9, grips: 'visible', typewriter: true, twTopSpace: false,
  glow: { on: true, strength: 50, size: 50, vignette: true }, pageLook: false, pageJustify: false,
  zenHidesSidebars: true, zenCount: true, zenFullscreen: false, zenBar: 'hover',
  hem: { backspace: true, undo: true, cut: true, paste: false, nav: true, selectAll: true, mouse: true }, hemFlash: true,
  prose: { on: false, seen: false, long: true, longN: 20, vlong: 30, adv: true, pas: true, fill: true, dup: true },
  script: { on: true, flow: true, suggest: true },   // scripts: the layout, the Tab and Return keys, the list of names
  // The buttons on the bar under the page; the session's is sessionChip.
  bar: { band: true, glow: true, type: true, paper: true, page: true, hemingway: true, prose: true, wiki: true, table: false, cite: true, zen: true },
  sessionChip: true, timerMinutes: 0, goalWords: 0, goalScope: 'day', logEnabled: true, zenCountMode: 'chapter',
  keys: {},                 // shortcuts the writer changed (shortcuts.js)
  notepadPath: 'Notepad.md',
  timelineOrient: 'h', timelineRes: 'years', timelineArcSpacing: 'even', timelineWeekStart: 1,
  cite: { on: true, hover: true, formatted: true, color: '', style: 'apa', url: 'http://127.0.0.1:23119', keys: {}, recent: [], file: '' },
  wiki: { on: true, hover: true, underline: 'one', hints: true, nameAliases: true, cats: {}, templates: {} },
  logPath: 'Writing Log.md',
  outlineOwnsOrder: true,
  exportFormat: 'docx', exportAuthor: '', exportTitlePage: true, exportPageNumbers: true, exportSkipDrafts: false,
  exportComments: false, exportTasks: false, exportSceneNumbers: false, exportScriptFormat: 'pdf', exportPaper: 'letter',
  newNames: {},
});

async function loadSettings(raw) {
  const out = defaults();
  let saved = {};
  // A file that cannot be read is left as it is until something is saved.
  try { if (await raw.exists(FILE)) saved = JSON.parse(await raw.read(FILE)) || {}; } catch (e) { console.error(e); }
  for (const key of Object.keys(saved)) {
    out[key] = out[key] && typeof out[key] === 'object' ? Object.assign(out[key], saved[key]) : saved[key];
  }
  return { get: () => out, save: () => raw.write(FILE, JSON.stringify(out, null, 2) + '\n') };
}

module.exports = { loadSettings, FILE };
