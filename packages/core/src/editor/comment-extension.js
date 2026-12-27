'use strict';
// The passages with a comment or a task, highlighted in the editor. The rules are in comment-marks.js.
const { Decoration, ViewPlugin } = require('@codemirror/view');
const { commentMarks } = require('./comment-marks');

/** hooks: version() changes when the list does; list() gives the notepad's comments. */
function commentExtension(host, hooks) {
  const fileOf = (view) => host.editor.fileOf(view) || host.editor.activeFile();
  const pl = ViewPlugin.fromClass(class {
    constructor(view) { this.v = -1; this.decorations = this.build(view); }
    update(u) { if (u.docChanged || this.v !== hooks.version()) this.decorations = this.build(u.view); }
    build(view) {
      this.v = hooks.version();
      const file = fileOf(view);
      if (!file) return Decoration.none;
      const marks = commentMarks(view.state.doc.toString(), hooks.list(), file.path);
      if (!marks.length) return Decoration.none;
      const out = marks.map((m) => Decoration.mark({ class: m.cls, attributes: { 'data-wr-tip': m.tip } }).range(m.from, m.to));
      return Decoration.set(out, true);
    }
  }, { decorations: (v) => v.decorations });
  return [pl];
}

module.exports = { commentExtension };
