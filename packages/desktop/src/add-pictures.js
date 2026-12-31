'use strict';
// Pictures brought into a note: pasted, dropped on the page, or chosen with Insert Picture. The file goes into the book's
// pictures folder and the note gets its ![[link]].
const { StateEffect, StateField } = require('@codemirror/state');
const { EditorView, dropCursor } = require('@codemirror/view');
const { exPicInfo } = require('../../core/src/logic/export');
const { frontmatterEnd } = require('../../core/src/editor/wiki-marks');
const { PICTURE } = require('./embeds');

const clean = (s) => s.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
const two = (n) => String(n).padStart(2, '0');
const pastedName = (d) => 'Picture ' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + '.' + two(d.getMinutes());
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Where a note's pictures go: the folder of that name in its book, or beside a note that is in no book. */
function picturesFolder(host, note) {
  const home = host.project.folderOf(note) || note.parent, base = home && home.path !== '/' ? home.path + '/' : '';
  const own = String(host.settings.get().pictureFolder || '').split(/[\\/]/).map(clean).filter(Boolean).join('/');
  return base + (own ? own + '/' : '');
}

/** Keep pictures ({ name, data }, name '' for one with no file of its own) in the library: { links, refused (names) }. */
async function keepPictures(host, note, list, now = new Date()) {
  const { files } = host, dir = picturesFolder(host, note), links = [], refused = [];
  for (const { name, data } of list) {
    const bytes = new Uint8Array(data), info = exPicInfo(bytes), dot = name.lastIndexOf('.');
    if (!info) { refused.push(name || 'the picture'); continue; }
    const base = clean(dot > 0 ? name.slice(0, dot) : name) || pastedName(now), written = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
    const ext = PICTURE.test(written) ? written : info.ext;
    // A name no other file in the library has: links elsewhere that use the name alone must go on meaning their own picture.
    const taken = new Set(files.all().filter((f) => !f.children).map((f) => f.name.toLowerCase()));
    let file = null;
    for (let n = 1; !file; n++) {
      const full = base + (n > 1 ? ' ' + n : '') + '.' + ext, there = files.get(dir + full);
      if (there && !there.children && there.stat.size === bytes.length && same(new Uint8Array(await files.readBinary(there)), bytes)) file = there;   // the same picture again
      else if (!there && !taken.has(full.toLowerCase())) file = await files.createBinary(dir + full, data);
    }
    links.push('!' + files.link(file));
  }
  return { links, refused };
}

// Where a picture will go once its file is written, moving with what is typed meanwhile.
const wait = StateEffect.define(), done = StateEffect.define();
const waiting = StateField.define({
  create: () => [],
  update(value, tr) {
    let out = tr.docChanged ? value.map((w) => ({ id: w.id, from: tr.changes.mapPos(w.from, -1), to: tr.changes.mapPos(w.to, -1) })) : value;
    for (const e of tr.effects) {
      if (e.is(wait)) out = out.concat(e.value);
      if (e.is(done)) out = out.filter((w) => w.id !== e.value);
    }
    return out;
  },
});

/** The picture files in a paste or a drop. A paste that is really text (Word adds a picture of it) gives none. */
function picturesIn(data) {
  const list = [...(data && data.files) || []].filter((f) => /^image\//.test(f.type) || PICTURE.test(f.name.split('.').pop()));
  const text = data && list.length ? data.getData('text/plain').trim() : '';
  // A file copied in the computer's file window comes with its name (or path) as text.
  return !text || text.split(/\r?\n/).every((line) => list.some((f) => line.trim().endsWith(f.name))) ? list : [];
}

/** @param {object} o host, blocked(event, view) (Hemingway's lock on pasting), choose() (the computer's own window: [{ name, data }]). */
function createAddPictures({ host, blocked, choose }) {
  let last = 0;
  const read = (list) => Promise.all(list.map(async (f) => ({ name: /^image\.\w+$/i.test(f.name || '') ? '' : f.name || '', data: await f.arrayBuffer() })));

  async function keep(list, note) {
    const { links, refused } = await keepPictures(host, note, await list);
    if (refused.length) host.ui.notice('Could not add ' + refused.join(', ') + '. The app shows PNG, JPEG, GIF, WebP, AVIF, BMP and SVG pictures.', 10000);
    return links;
  }
  const inCell = (view) => !!view.dom.querySelector('.wd-cell-edit');
  const notInCell = () => host.ui.notice('Pictures go in the text, not in a table. Click outside the table first.');
  const failed = (e) => { console.error(e); host.ui.notice('The picture could not be added: ' + e.message, 10000); };

  async function put(view, list, from, to, userEvent) {
    const id = ++last, note = host.editor.fileOf(view), doc = view.state.doc, front = frontmatterEnd(doc);
    // Never inside the properties at the top of the note.
    const end = front ? doc.line(front).to : -1, below = from <= end;
    if (below) from = to = end;
    view.dispatch({ effects: wait.of({ id, from, to }) });
    const before = view.state.selection, started = view.state.doc;
    let links = [];
    try { links = await keep(list, note); } catch (e) { failed(e); }
    // The note may have been left meanwhile, and a chapter's editor on the Manuscript page may be gone.
    const at = view.dom.isConnected && (view.state.field(waiting, false) || []).find((w) => w.id === id);
    if (!at) { if (links.length) host.ui.notice('The picture is in the book’s folder, but the note is no longer in front. Type ![[ to add it.'); return; }
    const insert = links.length ? (below ? '\n' : '') + links.join('\n') : null;
    const moved = view.state.doc !== started || !view.state.selection.eq(before);
    view.dispatch(insert === null ? { effects: done.of(id) } : { changes: { from: at.from, to: at.to, insert }, effects: done.of(id), userEvent,
      // The caret goes after the picture, unless the writer went on typing or moved it meanwhile.
      ...(moved ? {} : { selection: { anchor: at.from + insert.length }, scrollIntoView: true }) });
    view.focus();
  }

  const handlers = EditorView.domEventHandlers({
    paste(e, view) {
      const list = picturesIn(e.clipboardData);
      if (!list.length) return false;
      e.preventDefault();
      const { from, to } = view.state.selection.main;
      put(view, read(list), from, to, 'input.paste');
      return true;
    },
    drop(e, view) {
      const list = picturesIn(e.dataTransfer);
      if (!list.length) return false;
      e.preventDefault();
      if (blocked({ type: 'paste' }, view)) return true;
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
      put(view, read(list), pos, pos, 'input.drop');
      return true;
    },
  });

  return {
    extension: [waiting, dropCursor(), handlers],
    /** A paste in a cell of a table: pictures stay out of cells, and the writer is told. True when it was one. */
    pasteInCell(e) {
      if (!picturesIn(e.clipboardData).length) return false;
      e.preventDefault();
      notInCell();
      return true;
    },
    /** The picture on the clipboard, for Paste in the page's own menu. False when there is none. */
    async pasteFrom(view, clipboard) {
      for (const item of await clipboard.read()) {
        const type = item.types.find((t) => /^image\//.test(t));
        if (!type) continue;
        if (inCell(view)) { notInCell(); return true; }
        const { from, to } = view.state.selection.main;
        await put(view, item.getType(type).then((blob) => read([blob])), from, to, 'input.paste');
        return true;
      }
      return false;
    },
    async insert(view) {
      if (inCell(view)) { notInCell(); return; }
      const note = host.editor.fileOf(view), list = await choose();
      if (!list.length || !view.dom.isConnected || host.editor.fileOf(view) !== note) return;
      const { from, to } = view.state.selection.main;
      await put(view, list, from, to, 'input');
    },
  };
}

module.exports = { createAddPictures, keepPictures, picturesFolder, picturesIn };
