'use strict';
// The tabs that show a file: to bring one forward instead of opening it twice, and to close them when the file is deleted
// into the project's _trash. Obsidian sees that as a move, so by itself the tab would follow the note there.
const { inTrash } = require('../packages/core/src/logic/trash');

// The path a tab shows. A tab Obsidian has not loaded yet has no view to ask, only its saved state. Our own screens
// (Cardstack, Manuscript) keep the file in their state too.
function pathOf(leaf) {
  const v = leaf.view;
  if (v && v.file && v.file.path) return v.file.path;
  const s = leaf.getViewState && leaf.getViewState();
  return (s && s.state && typeof s.state.file === 'string' && s.state.file) || '';
}
// Tabs of the main area and of windows of their own; the sidebars (backlinks, outline) follow a note but are not its tab.
function tabsShowing(ws, test) {
  const out = [];
  ws.iterateAllLeaves((l) => {
    const root = l.getRoot && l.getRoot();
    if (root === ws.leftSplit || root === ws.rightSplit) return;
    const path = pathOf(l);
    if (path && test(path)) out.push(l);
  });
  return out;
}
/** The tab a file is open in, or null. */
const tabOf = (ws, file) => tabsShowing(ws, (p) => p === file.path)[0] || null;

/** A file or folder moved: if that was a delete, save and close the tabs that show it. */
async function closeDeleted(ws, f, oldPath) {
  if (!inTrash(f.path) || inTrash(oldPath)) return;
  const under = (p, base) => p === base || p.startsWith(base + '/');
  for (const leaf of tabsShowing(ws, (p) => under(p, f.path) || under(p, oldPath))) {
    // What was typed a moment ago goes along, for Undo. A tab that cannot be saved stays.
    if (leaf.view && leaf.view.file && typeof leaf.view.save === 'function') await leaf.view.save();
    leaf.detach();
  }
}

module.exports = { tabOf, closeDeleted };
