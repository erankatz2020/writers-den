'use strict';
// Wiki names underlined in the editor; Cmd/Ctrl+click opens the entry. The rules are in wiki-marks.js.
const { EditorView, Decoration, ViewPlugin } = require('@codemirror/view');
const { wikiMarks } = require('./wiki-marks');

/** hooks: version() changes when the marks must be worked out again; wikiFor(file) gives the names that apply to a note;
 * homeOf(entry, projectPath), openWiki(home, path) and openWikiNote(entry) say where a click goes. */
function wikiExtension(host, hooks) {
  const fileOf = (view) => host.editor.fileOf(view) || host.editor.activeFile();
  const pl = ViewPlugin.fromClass(class {
    constructor(view) { this.v = -1; this.decorations = this.build(view); }
    update(u) { if (u.docChanged || u.viewportChanged || this.v !== hooks.version()) this.decorations = this.build(u.view); }
    build(view) {
      this.v = hooks.version();
      if (!host.settings.get().wiki.on) return Decoration.none;
      const file = fileOf(view);
      if (!file) return Decoration.none;
      const w = hooks.wikiFor(file);
      if (!w.regs.length) return Decoration.none;
      const marks = wikiMarks(view.state.doc, view.visibleRanges, w, file);
      const out = marks.map((m) => Decoration.mark(m.color ? { class: m.cls, attributes: { 'data-wiki': m.path, style: '--wr-wiki-c: ' + m.color } } : { class: m.cls, attributes: { 'data-wiki': m.path } }).range(m.from, m.to));
      return Decoration.set(out, true);
    }
  }, { decorations: (v) => v.decorations });
  const click = EditorView.domEventHandlers({
    mousedown(e, view) {
      if (!(e.metaKey || e.ctrlKey)) return false;
      const el = e.target && e.target.closest ? e.target.closest('.wr-wiki') : null;
      if (!el) return false;
      const f = host.files.get(el.getAttribute('data-wiki'));
      if (!f || f.children) return false;
      e.preventDefault();
      // the entry in the project's Wiki view (not the note's file in a tab)
      const from = fileOf(view), here = from && host.project.folderOf(from), home = hooks.homeOf(f, here ? here.path : null);
      if (home) hooks.openWiki(home, f.path); else hooks.openWikiNote(f);
      return true;
    },
  });
  return [pl, click];
}

module.exports = { wikiExtension };
