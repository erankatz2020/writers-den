'use strict';
// Writing a script in the editor: styling per element, the Tab/Return flow and a small badge that says which element the line is
// and what Tab gives next. The rules are in the core (logic/fountain.js, logic/script-flow.js, editor/script-marks.js); this file
// only joins them to CodeMirror. Only notes that are scripts (see isScript) are touched, and only while Settings > Scripts is on.
const { EditorView, Decoration, ViewPlugin, showPanel } = require('@codemirror/view');
const { Prec } = require('@codemirror/state');
const { editorInfoField } = require('obsidian');
const { isScript, lineTypes, scriptMode } = require('../packages/core/src/logic/fountain');
const { label, onReturn, nextOnTab, convert, needsMark, capitalsFor } = require('../packages/core/src/logic/script-flow');
const { scriptLineMarks, forceMarks, focusMarks } = require('../packages/core/src/editor/script-marks');

function scriptExtensions(plugin) {
  const armed = new WeakMap();   // view -> { from (start of the line), type }: an element chosen with Tab or Return on a line with no text yet
  const fileOf = (view) => { try { const i = view.state.field(editorInfoField, false); if (i && i.file) return i.file; } catch { /* none */ } return null; };
  const isScriptView = (view) => {
    const s = plugin.settings.script; if (!s || !s.on) return false;
    const f = fileOf(view); if (!f) return false;
    const c = plugin.app.metadataCache.getFileCache(f);
    return isScript(f.path, c && c.frontmatter);
  };
  // The element set of the note in this editor: its den-script property, else its project's kind (stage play, comic), else screenplay.
  const modeOf = (view) => {
    const f = fileOf(view); if (!f) return 'screenplay';
    const fm = (plugin.app.metadataCache.getFileCache(f) || {}).frontmatter, pf = plugin.projectFolder(f);
    const pm = pf ? plugin.app.vault.getAbstractFileByPath(pf.path + '/_project.md') : null;
    return scriptMode(fm, pm ? (plugin.app.metadataCache.getFileCache(pm) || {}).frontmatter : null);
  };
  plugin.scriptModeOf = (view) => modeOf(view);
  const docLines = (view) => { const d = view.state.doc, a = []; for (let n = 1; n <= d.lines; n++) a.push(d.line(n).text); return a; };
  const caretLine = (view) => view.state.doc.lineAt(view.state.selection.main.head);
  // The element of the caret's line, and the one before it (a character before makes the line dialogue).
  function here(view) {
    const line = caretLine(view), lines = docLines(view), mode = modeOf(view), ty = lineTypes(lines, line.number - 1, mode);
    const a = armed.get(view), on = a && a.from === line.from;
    const prev = line.number > 1 ? ty[line.number - 2] : 'blank';
    const afterCharacter = prev === 'character' || prev === 'parenthetical';
    let type = on ? a.type : ty[line.number - 1];
    if (type === 'blank') type = mode === 'comic' ? 'description' : afterCharacter ? 'dialogue' : 'action';
    return { line, type, mode, afterCharacter: mode !== 'comic' && afterCharacter && (type === 'dialogue' || type === 'parenthetical') };
  }
  const arm = (view, from, type) => armed.set(view, { from, type });
  plugin.scriptHere = (view) => (isScriptView(view) ? here(view) : null);   // for the suggestions (src/script-suggest.js)

  const styling = ViewPlugin.fromClass(class {
    constructor(view) { this.decorations = this.build(view); }
    update(u) { if (u.docChanged || u.viewportChanged || u.selectionSet || u.transactions.length) this.decorations = this.build(u.view); }
    build(view) {
      if (!isScriptView(view)) return Decoration.none;
      const mode = modeOf(view), marks = scriptLineMarks(view.state.doc, view.visibleRanges, caretLine(view).number, mode);
      const open = caretLine(view).number;
      const fade = forceMarks(view.state.doc, view.visibleRanges, open, mode).map((m) => Decoration.mark({ class: 'wd-sc-force' }).range(m.from, m.to));
      const dim = focusMarks(view.state.doc, view.visibleRanges, plugin.scriptFocus || '', mode).map((m) => Decoration.line({ class: 'wd-sc-dim' }).range(m.from));   // dialogue focus
      return Decoration.set(marks.map((m) => Decoration.line({ class: m.cls }).range(m.from)).concat(fade, dim), true);
    }
  }, { decorations: (v) => v.decorations });

  const flow = Prec.high(EditorView.domEventHandlers({
    keydown: (e, view) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || !plugin.settings.script.flow || !isScriptView(view)) return false;
      const sel = view.state.selection.main;
      if (!sel.empty) return false;
      const sg = plugin.scriptSuggest;
      if (sg) { sg.noteKey(e.key); if (e.key === 'Enter' && sg.wantsEnter()) return false; }   // Enter picks a suggestion
      if (e.key === 'Tab') {
        const h = here(view);
        let to = nextOnTab(h.type, h.afterCharacter, h.mode);
        if (e.shiftKey) { let t = h.type; for (let i = 0; i < 6; i++) { const n = nextOnTab(t, h.afterCharacter, h.mode); if (n === h.type) break; t = n; to = t; } }
        const text = convert(h.line.text, to, h.mode);
        arm(view, h.line.from, to);   // before the change, so the badge it triggers already shows the new element
        view.dispatch({ changes: { from: h.line.from, to: h.line.to, insert: text }, selection: { anchor: h.line.from + text.length } });
        if (sg) sg.retrigger();
        e.preventDefault(); return true;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        const h = here(view);
        if (sel.head !== h.line.to || !h.line.text.trim()) return false;
        const rule = onReturn(h.type, h.mode); if (!rule) return false;
        const ins = '\n' + (rule[1] ? '\n' : '');
        const mark = h.type === 'character' && needsMark(h.line.text.trim()) ? 1 : 0;   // a name with no capitals gets Fountain's "@"
        arm(view, sel.head + mark + ins.length, rule[0]);
        const ch = [{ from: sel.head, insert: ins }]; if (mark) ch.unshift({ from: h.line.from, insert: '@' });
        view.dispatch({ changes: ch, selection: { anchor: sel.head + mark + ins.length } });
        if (sg) sg.retrigger();
        e.preventDefault(); return true;
      }
      return false;
    },
  }));
  // Capitals as you type on a line made a heading, character or transition with Tab or Return.
  const capitals = EditorView.inputHandler.of((view, from, to, text) => {
    const a = armed.get(view);
    if (!a || !capitalsFor(modeOf(view)).has(a.type) || !text || text === text.toUpperCase() || !isScriptView(view)) return false;
    const line = view.state.doc.lineAt(from); if (line.from !== a.from) return false;
    view.dispatch({ changes: { from, to, insert: text.toUpperCase() }, selection: { anchor: from + text.length }, userEvent: 'input.type' });
    return true;
  });
  // A choice only holds while the caret stays on its line.
  const forget = EditorView.updateListener.of((u) => {
    const a = armed.get(u.view); if (!a) return;
    const from = u.changes.mapPos(a.from, -1);
    const line = u.state.doc.lineAt(u.state.selection.main.head);
    if (line.from !== from) armed.delete(u.view); else a.from = from;
  });
  const badge = showPanel.of((view) => {
    const dom = document.createElement('div'); dom.className = 'wd-sc-badge';
    const paint = (v) => {
      const on = isScriptView(v); dom.classList.toggle('is-hidden', !on);
      if (!on) return;
      const h = here(v);
      dom.textContent = label(h.type, h.mode) + (plugin.settings.script.flow ? '  ·  Tab: ' + label(nextOnTab(h.type, h.afterCharacter, h.mode), h.mode) : '') + (plugin.scriptFocus ? '  ·  Focus: ' + plugin.scriptFocus : '');
    };
    paint(view);
    return { dom, update: (u) => paint(u.view) };
  });
  return [styling, flow, capitals, forget, badge];
}

module.exports = { scriptExtensions };
