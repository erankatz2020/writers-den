'use strict';
// Citations in the editor: colour, the formatted look in Live Preview, a click to edit, and the fix for a misspelt key.
// The rules are in cite-marks.js.
const { EditorView, Decoration, ViewPlugin, WidgetType } = require('@codemirror/view');
const { citeMarks } = require('./cite-marks');
const { citeMatches } = require('../logic/cite');
const { citeEditDialog } = require('../ui/dialogs-cite');

// A citation shown formatted in the editor; a click opens it for editing (like a citation in Zotero's Word add-on).
class CiteWidget extends WidgetType {
  constructor(host, text, tip, key) { super(); this.host = host; this.text = text; this.tip = tip; this.key = key; }
  eq(o) { return o.text === this.text && o.tip === this.tip && o.key === this.key; }
  toDOM(view) {
    const s = createSpan({ cls: 'wr-cite wr-cite-fmt' + (this.key ? ' wr-cite-key' : ''), text: this.text });
    s.setAttribute('aria-label', this.tip); s.setAttribute('dir', 'auto');
    if (this.key) s.setAttribute('data-cite', this.key);
    s.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      let pos = -1; try { pos = view.posAtDOM(s); } catch { /* gone */ }
      if (pos >= 0) editCiteAt(this.host, view, pos);
    });
    return s;
  }
  ignoreEvent() { return true; }
}

// A click on a formatted citation: open it for editing.
function editCiteAt(host, view, pos) {
  const line = view.state.doc.lineAt(pos);
  const c = citeMatches(line.text).find((x) => pos >= line.from + x.from && pos <= line.from + x.to);
  if (!c) return;
  const ed = {
    slice: (a, b) => view.state.doc.sliceString(a, b),
    change: (from, to, insert) => view.dispatch({ changes: { from, to, insert } }),
    caret: (pos) => { try { view.dispatch({ selection: { anchor: pos } }); view.focus(); } catch { /* ignore */ } },
  };
  citeEditDialog(host, ed, line.from + c.from, line.from + c.to, !c.bracket);
}

// Colour [@key] tags; keys that are not in the Zotero library get a red wavy underline. In Live Preview a citation
// whose sources are all known shows formatted, e.g. (Katz et al., 2026), unless the cursor is in it; a click edits it.
/** hooks: version(); known() (are the sources loaded?); item(key); styleFor(file); format(src, narrative, style, need);
 * queue(style, need). */
function citeExtension(host, hooks) {
  return ViewPlugin.fromClass(class {
    constructor(view) { this.t = -1; this.decorations = this.build(view); }
    update(u) { if (u.docChanged || u.viewportChanged || u.selectionSet || this.t !== hooks.version() || this.lp !== host.editor.livePreview(u.view)) this.decorations = this.build(u.view); }
    build(view) {
      this.t = hooks.version(); this.lp = host.editor.livePreview(view);
      const cite = host.settings.get().cite;
      if (!cite.on) return Decoration.none;
      const known = hooks.known(), col = cite.color;
      const look = col && /^#[0-9a-f]{3,8}$/i.test(col) ? { style: '--wr-cite-color: ' + col } : {};
      const fmtOn = this.lp && known && cite.formatted !== false;
      const style = fmtOn ? hooks.styleFor(host.editor.fileOf(view)) : '';
      const { marks, need } = citeMarks(view.state.doc, view.visibleRanges, {
        item: (k) => hooks.item(k), known, fmtOn, style, look, sel: view.state.selection.ranges,
        format: (src, narr, st, nd) => hooks.format(src, narr, st, nd),
      });
      const out = marks.map((m) => (m.type === 'widget'
        ? Decoration.replace({ widget: new CiteWidget(host, m.text, m.tip, m.key) }).range(m.from, m.to)
        : Decoration.mark({ class: m.cls, attributes: m.attrs }).range(m.from, m.to)));
      if (need.length) hooks.queue(style, need);
      return Decoration.set(out, true);
    }
  }, { decorations: (v) => v.decorations });
}

// For a citation shown in the editor: a function that swaps a misspelt key for a suggested one, or null (reading view, chapter boxes).
function citeKeyFixer(el) {
  const view = EditorView && EditorView.findFromDOM ? EditorView.findFromDOM(el) : null;
  if (!view) return null;
  return (key, k2) => {
    let pos; try { pos = view.posAtDOM(el); } catch { return; }
    const line = view.state.doc.lineAt(pos), rel = pos - line.from;
    let at = line.text.indexOf('@' + key, Math.max(0, rel - 2));
    if (at < 0) at = line.text.indexOf('@' + key);
    if (at < 0) return;
    view.dispatch({ changes: { from: line.from + at + 1, to: line.from + at + 1 + key.length, insert: k2 } });
    view.focus();
  };
}

module.exports = { citeExtension, citeKeyFixer };
