'use strict';
// Pictures, tables and embedded notes shown in the writing page. live-preview.js finds the pictures and embeds in the lines it
// draws; a table takes several lines, which only a state field may replace, so tables are found here. Where the caret is, the
// Markdown shows again (with the picture still under it), and nothing here ever changes the note.
const { StateField, StateEffect } = require('@codemirror/state');
const { Decoration, WidgetType, EditorView, keymap } = require('@codemirror/view');
const { cellSpans, noteSection, tablesIn } = require('../../core/src/logic/embeds');
const { exFindImages, exPicInfo } = require('../../core/src/logic/export');
const { mostlyRtl } = require('../../core/src/logic/direction');
const { drawTable, renderMarkdown } = require('./markdown-view');

const PICTURE = /^(png|jpe?g|gif|webp|svg|avif|bmp|tiff?|heic|ico)$/i;

// Something outside the text changed: a picture's file, an embedded note, the setting.
const refreshEmbeds = StateEffect.define();

/** The library's pictures, each file read once until it changes. */
function createPictures(files, win) {
  const seen = new Map();   // path -> { key, load: Promise<{ url, w, h }> }
  const drop = (path) => { const old = seen.get(path); seen.delete(path); if (old) old.load.then((p) => win.URL.revokeObjectURL(p.url), () => {}); };
  return {
    load(file) {
      const key = file.stat.mtime + ':' + file.stat.size, had = seen.get(file.path);
      if (had && had.key === key) return had.load;
      if (had) drop(file.path);
      const load = (async () => {
        const data = new Uint8Array(await files.readBinary(file)), info = exPicInfo(data);
        if (!info) throw new Error('This kind of picture cannot be shown');
        return { url: win.URL.createObjectURL(new win.Blob([data], { type: info.mime })), w: info.turned ? 0 : info.w, h: info.turned ? 0 : info.h };
      })();
      load.catch(() => { if (seen.get(file.path) && seen.get(file.path).load === load) seen.delete(file.path); });
      seen.set(file.path, { key, load });
      return load;
    },
    drop,
    clear() { for (const path of [...seen.keys()]) drop(path); },
  };
}

/**
 * What one note's embeds are. @param {object} o files (the vault's), pictures (createPictures), source() (the note's path),
 * on() (whether to show them), open(file) and follow(target, sourcePath) (a click on a link in an embedded note).
 */
function createEmbeds({ files, pictures, source, on = () => true, open = () => {}, follow = () => {} }) {
  // { kind: 'picture' | 'note', file, sub } for what `img` (exFindImages) names; { why } when it cannot be shown; null for other files.
  function find(img, from = source()) {
    if (img.web) return { why: 'A picture on the web is not loaded. Save it in your library to see it here.' };
    const [name, ...rest] = img.target.split('#');
    if (!name.trim()) return null;
    const file = files.resolveLink(name.trim(), from);
    if (!file || file.children) return { why: 'This file was not found.' };
    if (PICTURE.test(file.extension)) return { kind: 'picture', file };
    if (file.extension === 'md' && /^!\[\[/.test(img.raw)) return file.path === source() ? { why: 'A note cannot be shown inside itself.' } : { kind: 'note', file, sub: rest.join('#').trim() };
    return null;
  }

  function picture(el, img, file, changed = () => {}) {
    const box = el.createSpan({ cls: 'wd-pic' }), im = box.createEl('img', { attr: { alt: img.alt || file.basename, draggable: 'false' } });
    const size = (w, h) => { if (w) im.style.width = w + 'px'; if (w && h) im.style.aspectRatio = w + ' / ' + h; };
    size(img.w, img.h);
    const failed = (why) => { box.empty(); box.addClass('is-bad'); box.setText(file.name + ': ' + why); changed(); };
    pictures.load(file).then((p) => {
      // Its size is known before it is drawn, so the text under it moves once and not twice.
      if (p.w && p.h && !img.h) { im.style.aspectRatio = p.w + ' / ' + p.h; if (!img.w) im.style.width = p.w + 'px'; }
      im.addEventListener('load', () => changed());
      im.addEventListener('error', () => failed('This picture cannot be shown'));
      im.src = p.url;
      changed();
    }, (e) => failed(e.message));
    return box;
  }

  // How Markdown is drawn inside a table or an embedded note at `from`: pictures as pictures, notes in it as links.
  const drawing = (from, changed) => ({
    image: (el, raw) => {
      const found = exFindImages(raw)[0], to = found && find(found.img, from);
      if (to && to.kind === 'picture') { picture(el, found.img, to.file, changed); return true; }
      return false;
    },
    links: true,
  });

  return { find, picture, drawing, files, source, on, open, follow };
}

// A click on a link inside a widget opens it; anywhere else puts the caret in the Markdown, so it can be changed. The editor
// hands the click over (widgetClicks), so what goes before it there, like Hemingway's lock on the mouse, still does.
const CLICK = new WeakMap();
const clicks = (el, embeds, from, caret) => CLICK.set(el, (e, view) => {
  const link = e.target.closest('[data-link]');
  if (link) { embeds.follow(link.getAttribute('data-link'), from()); return; }
  view.dispatch({ selection: { anchor: Math.min(view.state.doc.length, caret(e)) }, userEvent: 'select.pointer' });
  view.focus();
});
const widgetClicks = EditorView.domEventHandlers({
  mousedown(e, view) {
    const el = e.button === 0 && e.target.closest && e.target.closest('.wd-pic, .wd-embed, .wd-tablebox');
    if (!el) return false;
    // A picture inside a table or an embedded note belongs to that.
    const act = CLICK.get(el) || CLICK.get(el.parentElement && el.parentElement.closest('.wd-embed, .wd-tablebox'));
    if (!act || (e.target === el && e.offsetX >= el.clientWidth)) return false;   // its scrollbar
    e.preventDefault();
    act(e, view);
    return true;
  },
});

class PictureWidget extends WidgetType {
  constructor(embeds, img, file) { super(); this.embeds = embeds; this.img = img; this.file = file; this.key = [file.path, file.stat.mtime, img.w, img.h, img.alt].join('\n'); }
  eq(o) { return o.key === this.key; }
  toDOM(view) {
    const holder = createSpan();
    const box = this.embeds.picture(holder, this.img, this.file, () => view.requestMeasure());
    clicks(box, this.embeds, () => '', () => view.posAtDOM(box));
    return box;
  }
  ignoreEvent(e) { return e.type !== 'mousedown'; }
}

class NoteWidget extends WidgetType {
  constructor(embeds, file, sub) { super(); this.embeds = embeds; this.file = file; this.sub = sub; this.key = [file.path, file.stat.mtime, sub].join('\n'); }
  eq(o) { return o.key === this.key; }
  toDOM(view) {
    const { embeds, file, sub } = this, el = createDiv({ cls: 'wd-embed' });
    const name = file.basename + (sub && sub[0] !== '^' ? ' › ' + sub.split('#').join(' › ') : '');
    const head = el.createEl('button', { cls: 'wd-embed-name', text: name, attr: { dir: 'auto', 'aria-label': 'Open ' + file.basename } });
    head.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    head.addEventListener('click', () => embeds.open(file));
    const body = el.createDiv({ cls: 'wd-embed-text' });
    const measure = () => view.requestMeasure();
    embeds.files.cachedRead(file).then((text) => {
      const part = noteSection(text, sub);
      if (part === null) body.createDiv({ cls: 'wd-embed-none', text: 'There is no “' + sub.replace(/^\^/, '') + '” in this note.' });
      else if (!part.trim()) body.createDiv({ cls: 'wd-embed-none', text: 'This note is empty.' });
      else renderMarkdown(part, body, embeds.drawing(file.path, measure));
      measure();
    }).catch((e) => { body.createDiv({ cls: 'wd-embed-none', text: 'This note could not be read: ' + e.message }); measure(); });
    clicks(el, embeds, () => file.path, () => view.posAtDOM(el));
    return el;
  }
  ignoreEvent(e) { return e.type !== 'mousedown'; }
}

class TableWidget extends WidgetType {
  constructor(embeds, table) { super(); this.embeds = embeds; this.table = table; this.key = JSON.stringify([table.align, table.rows]); }
  eq(o) { return o.key === this.key && o.version === this.version; }
  toDOM(view) {
    const { embeds, table } = this, el = createDiv({ cls: 'wd-tablebox' });
    const rtl = mostlyRtl(table.rows.flat().join(' '));
    el.setAttribute('dir', rtl ? 'rtl' : 'ltr');
    drawTable(el, table, embeds.drawing(embeds.source(), () => view.requestMeasure()));
    // The caret goes to the end of the cell that was clicked.
    clicks(el, embeds, embeds.source, (e) => {
      const doc = view.state.doc, first = doc.lineAt(view.posAtDOM(el)), cell = e.target.closest('td, th');
      if (!cell) return first.from;
      const row = cell.parentElement.rowIndex, line = doc.line(Math.min(doc.lines, first.number + row + (row ? 1 : 0)));
      const span = cellSpans(line.text)[cell.cellIndex];
      return span ? line.from + span.to : line.to;
    });
    return el;
  }
  ignoreEvent(e) { return e.type !== 'mousedown'; }
}

function frontLines(doc) {
  if (doc.lines < 2 || doc.line(1).text !== '---') return 0;
  for (let n = 2; n <= doc.lines; n++) if (doc.line(n).text === '---') return n;
  return 0;
}
/** The note's tables with their places: [{ from, to, align, rows }]. */
const tablesOf = (doc) => tablesIn([...doc.iterLines()], frontLines(doc)).map((t) => ({ from: doc.line(t.first + 1).from, to: doc.line(t.last + 1).to, align: t.align, rows: t.rows }));
const inside = (sel, t) => sel.ranges.some((r) => r.from <= t.to && r.to >= t.from);

/** The tables of the page, as an editor extension. */
function tables(embeds) {
  let version = 0;
  const draw = (state, list) => Decoration.set(embeds.on() ? list.filter((t) => !inside(state.selection, t)).map((t) => {
    const widget = new TableWidget(embeds, t);
    widget.version = version;
    return Decoration.replace({ widget, block: true }).range(t.from, t.to);
  }) : []);
  const field = StateField.define({
    create(state) { const list = tablesOf(state.doc); return { list, deco: draw(state, list) }; },
    update(value, tr) {
      const fresh = tr.effects.some((e) => e.is(refreshEmbeds));
      if (fresh) version++;
      if (!tr.docChanged && !tr.selection && !fresh) return value;
      const list = tr.docChanged ? tablesOf(tr.state.doc) : value.list;
      return list.length || value.list.length ? { list, deco: draw(tr.state, list) } : { list, deco: value.deco };
    },
    provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
  });
  // The arrow keys go into a table that is drawn, instead of over it.
  const step = (down) => (view) => {
    const sel = view.state.selection.main, doc = view.state.doc;
    if (!sel.empty || !embeds.on()) return false;
    const line = doc.lineAt(sel.head), t = view.state.field(field).list.find((x) => (down ? x.from === line.to + 1 : x.to === line.from - 1));
    if (!t) return false;
    // Only from the line's own last (or first) row on the screen.
    const next = view.moveVertically(sel, down);
    if (next.head >= line.from && next.head <= line.to && next.head !== sel.head && next.head !== (down ? line.to : line.from)) return false;
    view.dispatch({ selection: { anchor: down ? t.from : doc.lineAt(t.to).from }, scrollIntoView: true, userEvent: 'select' });
    return true;
  };
  return [field, widgetClicks, keymap.of([{ key: 'ArrowDown', run: step(true) }, { key: 'ArrowUp', run: step(false) }])];
}

/** The widget for a picture or embed that previewRanges() found, or { why } or null when it stays as written. */
function embedWidget(embeds, img) {
  const to = embeds.find(img);
  if (!to || to.why) return to;
  return { widget: to.kind === 'picture' ? new PictureWidget(embeds, img, to.file) : new NoteWidget(embeds, to.file, to.sub) };
}

module.exports = { PICTURE, createEmbeds, createPictures, embedWidget, refreshEmbeds, tables, tablesOf };
