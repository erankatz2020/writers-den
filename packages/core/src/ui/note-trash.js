'use strict';
// Deleting notes from the Home list, the Outline, the Organizer and the Corkboard: ask first (naming what links to them),
// move them to the project's _trash (the same place the Shelf's delete puts things, so Shelf > Show > Trash restores them),
// and keep an Undo on screen for a minute. Outside a project the notes go to Obsidian's trash instead.
const { deleteNotesDialog } = require('./dialogs-misc');

const isFile = (f) => !!f && f.children === undefined && f.extension !== undefined;
const INDEX_HEAD = '# Trash\n\nWhere each deleted item came from, so it can be restored.\n\n';

function createNoteTrash(host) {
  const files = host.files;
  async function ensureFolder(path) {
    let dir = '';
    for (const q of path.split('/')) { dir = dir ? dir + '/' + q : q; if (!files.get(dir)) { try { await files.createFolder(dir); } catch { /* exists */ } } }
  }
  function uniquePath(dir, name) {
    const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    let p = dir + '/' + name, n = 1;
    while (files.get(p)) p = dir + '/' + base + ' ' + (++n) + ext;
    return p;
  }
  async function index(root, fn) {
    const path = root + '/_trash/_trash.md';
    let f = files.get(path);
    if (!isFile(f)) f = await files.create(path, INDEX_HEAD);
    await files.process(f, (text) => {
      const map = new Map();
      for (const ln of text.split('\n')) { const m = /^- (.+?) ← (.+)$/.exec(ln); if (m) map.set(m[1], m[2]); }
      fn(map);
      return INDEX_HEAD + [...map.entries()].map(([k, v]) => '- ' + k + ' ← ' + v).join('\n') + (map.size ? '\n' : '');
    });
  }

  // What links to these notes: the project's outline, its manuscripts, its timeline. Words for the question.
  function usedBy(project, list) {
    if (!project) return [];
    const mine = new Set(list.map((f) => f.path)), out = [];
    const links = (src) => files.links(src).some((l) => { const t = files.resolveLink(l.link, src.path); return t && mine.has(t.path); });
    if (host.pf.findOutlines(project).some(links)) out.push('the outline');
    if (host.pf.findManuscripts(project).some(links)) out.push('a manuscript');
    let ids = null;
    try { ids = host.timeline.noteIds(project.path); } catch { ids = null; }
    if (ids && [...ids.values()].some((p) => mine.has(p))) out.push('the timeline');
    return out;
  }

  // Move the notes into the project's _trash. Returns what Undo needs: [[path in the trash, where it came from]].
  async function toTrash(project, list) {
    const dir = project.path + '/_trash';
    await ensureFolder(dir);
    const moved = [];
    for (const x of list) { const orig = x.path, np = uniquePath(dir, x.name); await files.move(x, np); moved.push([np, orig]); }
    await index(project.path, (map) => { for (const [np, o] of moved) map.set(np.split('/').pop(), o); });
    return moved;
  }
  async function putBack(project, moved) {
    let back = 0;
    await index(project.path, (map) => { for (const [np] of moved) map.delete(np.split('/').pop()); });
    for (const [np, orig] of moved) {
      const f = files.get(np);
      if (!isFile(f)) continue;
      const parts = orig.split('/'), name = parts.pop(), dir = parts.join('/');
      if (dir) await ensureFolder(dir);
      await files.move(f, uniquePath(dir, name)); back++;
    }
    return back;
  }

  // Ask, then delete. list: the notes (files only). opts.extra: { label, run(deleted) } a second red button that also does
  // something else (the Outline's "and take it out of the outline"); opts.after(deleted, extraChosen) runs once they are gone.
  function askDelete(list, opts) {
    opts = opts || {};
    list = (list || []).filter(isFile);
    if (!list.length) return;
    const project = host.project.folderOf(list[0]);
    const names = list.map((f) => f.basename || f.name);
    const used = usedBy(project, list);
    deleteNotesDialog(host, { names, used, inProject: !!project, extra: opts.extra && opts.extra.label }, async (withExtra) => {
      if (!project) {
        for (const x of list) await files.trash(x);
        host.ui.notice(names.length === 1 ? '“' + names[0] + '” moved to the trash.' : names.length + ' notes moved to the trash.');
        if (opts.after) opts.after(list, !!withExtra);
        return;
      }
      const moved = await toTrash(project, list);
      if (opts.after) opts.after(list, !!withExtra);
      const frag = activeDocument.createDocumentFragment(), box = frag.createDiv({ cls: 'wr-rp-notice' });
      box.createDiv({ text: (names.length === 1 ? '“' + names[0] + '”' : names.length + ' notes') + ' moved to the project’s trash (Shelf > Show > Trash).' });
      let note = null;
      box.createEl('button', { text: 'Undo' }).addEventListener('click', async (e) => {
        e.stopPropagation(); if (note) note.hide();
        const n = await putBack(project, moved);
        host.ui.notice(n === 1 ? 'Put back.' : 'Put back ' + n + ' notes.');
      });
      note = host.ui.notice(frag, 60000);
    });
  }

  return { askDelete, usedBy, toTrash, putBack };
}

module.exports = { createNoteTrash };
