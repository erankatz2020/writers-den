'use strict';
// Writing a script in the editor: styling per element, the Tab/Return flow and a small badge that says which element the line is
// and what Tab gives next. The rules are in logic/fountain.js, logic/script-flow.js and script-marks.js; this file only joins
// them to CodeMirror. Only notes that are scripts (see isScript) are touched, and only while Settings > Scripts is on.
const { EditorView, Decoration, ViewPlugin, showPanel } = require('@codemirror/view');
const { Prec, StateEffect, StateField } = require('@codemirror/state');
const { isScript, lineTypes, scriptMode } = require('../logic/fountain');
const { label, onReturn, nextOnTab, convert, needsMark, capitalsFor } = require('../logic/script-flow');
const { projectLang, scriptWords } = require('../logic/script-words');
const { scriptLineMarks, forceMarks, focusMarks } = require('./script-marks');

// An element chosen with Tab or Return on a line that may have no text yet: { from (the start of the line), type }. It is part of the
// note's own state, and holds only while the caret stays on its line.
const arm = StateEffect.define();
const armed = StateField.define({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(arm)) return e.value;
    if (!value || (!tr.docChanged && !tr.selection)) return value;
    const from = tr.changes.mapPos(value.from, -1);
    return tr.state.doc.lineAt(tr.state.selection.main.head).from === from ? { from, type: value.type } : null;
  },
});

/** hooks: focus() is the character whose speeches are in focus (or ''); suggest() is the host's suggestion list, or null;
 * expose({ modeOf, here }) hands the host what its suggestions need to know about a line. */
function scriptExtensions(host, hooks) {
  const armedIn = (view) => view.state.field(armed, false);
  const fileOf = (view) => host.editor.fileOf(view);
  const isScriptView = (view) => {
    const s = host.settings.get().script; if (!s || !s.on) return false;
    const f = fileOf(view); if (!f) return false;
    return isScript(f.path, host.files.frontmatter(f));
  };
  // The element set of the note in this editor: its den-script property, else its project's kind (stage play, comic), else screenplay.
  const projectOf = (f) => {
    const pf = host.project.folderOf(f), pm = pf ? host.files.get(pf.path + '/_project.md') : null;
    return { fm: pm ? host.files.frontmatter(pm) : null, name: pf ? pf.name : '' };
  };
  const modeOf = (view) => { const f = fileOf(view); return f ? scriptMode(host.files.frontmatter(f), projectOf(f).fm) : 'screenplay'; };
  // The project's language: a script with nothing in it yet starts with the words of that one.
  const langOf = (view) => { const f = fileOf(view), p = f && projectOf(f); return p ? projectLang(p.fm, p.name) : ''; };
  const docLines = (view) => { const d = view.state.doc, a = []; for (let n = 1; n <= d.lines; n++) a.push(d.line(n).text); return a; };
  const caretLine = (view) => view.state.doc.lineAt(view.state.selection.main.head);
  // The element of the caret's line, and the one before it (a character before makes the line dialogue).
  function here(view) {
    const line = caretLine(view), lines = docLines(view), mode = modeOf(view), ty = lineTypes(lines, line.number - 1, mode);
    const a = armedIn(view), on = a && a.from === line.from;
    const prev = line.number > 1 ? ty[line.number - 2] : 'blank';
    const afterCharacter = prev === 'character' || prev === 'parenthetical';
    let type = on ? a.type : ty[line.number - 1];
    if (type === 'blank') type = mode === 'comic' ? 'description' : afterCharacter ? 'dialogue' : 'action';
    return { line, type, mode, afterCharacter: mode !== 'comic' && afterCharacter && (type === 'dialogue' || type === 'parenthetical') };
  }
  hooks.expose({ modeOf, here: (view) => (isScriptView(view) ? Object.assign(here(view), { lang: langOf(view) }) : null) });

  const styling = ViewPlugin.fromClass(class {
    constructor(view) { this.decorations = this.build(view); }
    update(u) { if (u.docChanged || u.viewportChanged || u.selectionSet || u.transactions.length) this.decorations = this.build(u.view); }
    build(view) {
      if (!isScriptView(view)) return Decoration.none;
      const mode = modeOf(view), marks = scriptLineMarks(view.state.doc, view.visibleRanges, caretLine(view).number, mode);
      const line = caretLine(view), open = line.number, a = armedIn(view);
      // A line made a name, dialogue and so on already sits where that goes: empty, or while a name without capitals has no "@" yet.
      if (a && a.from === line.from) {
        const cls = 'wd-sc wd-sc-' + a.type + (mode !== 'screenplay' ? ' wd-sc-m-' + mode : ''), m = marks.find((x) => x.from === line.from);
        if (m) m.cls = cls; else marks.push({ from: line.from, cls });
      }
      const fade = forceMarks(view.state.doc, view.visibleRanges, open, mode).map((m) => Decoration.mark({ class: 'wd-sc-force' }).range(m.from, m.to));
      const dim = focusMarks(view.state.doc, view.visibleRanges, hooks.focus() || '', mode).map((m) => Decoration.line({ class: 'wd-sc-dim' }).range(m.from));   // dialogue focus
      return Decoration.set(marks.map((m) => Decoration.line({ class: m.cls }).range(m.from)).concat(fade, dim), true);
    }
  }, { decorations: (v) => v.decorations });

  const flow = Prec.high(EditorView.domEventHandlers({
    keydown: (e, view) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || !host.settings.get().script.flow || !isScriptView(view)) return false;
      const sel = view.state.selection.main;
      if (!sel.empty) return false;
      const sg = hooks.suggest();
      if (sg) { sg.noteKey(e.key); if (e.key === 'Enter' && sg.wantsEnter(view)) return false; }   // Enter picks a suggestion
      if (e.key === 'Tab') {
        const h = here(view);
        let to = nextOnTab(h.type, h.afterCharacter, h.mode);
        if (e.shiftKey) { let t = h.type; for (let i = 0; i < 6; i++) { const n = nextOnTab(t, h.afterCharacter, h.mode); if (n === h.type) break; t = n; to = t; } }
        const text = convert(h.line.text, to, h.mode, scriptWords(view.state.doc.toString(), langOf(view)));
        view.dispatch({ changes: { from: h.line.from, to: h.line.to, insert: text }, selection: { anchor: h.line.from + text.length }, effects: arm.of({ from: h.line.from, type: to }) });
        if (sg) sg.retrigger(view);
        e.preventDefault(); return true;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        const h = here(view);
        if (sel.head !== h.line.to || !h.line.text.trim()) return false;
        const rule = onReturn(h.type, h.mode); if (!rule) return false;
        const ins = '\n' + (rule[1] ? '\n' : '');
        const mark = h.type === 'character' && needsMark(h.line.text.trim()) ? 1 : 0;   // a name with no capitals gets Fountain's "@"
        const ch = [{ from: sel.head, insert: ins }]; if (mark) ch.unshift({ from: h.line.from, insert: '@' });
        view.dispatch({ changes: ch, selection: { anchor: sel.head + mark + ins.length }, effects: arm.of({ from: sel.head + mark + ins.length, type: rule[0] }) });
        if (sg) sg.retrigger(view);
        e.preventDefault(); return true;
      }
      return false;
    },
  }));
  // Capitals as you type on a line made a heading, character or transition with Tab or Return.
  const capitals = EditorView.inputHandler.of((view, from, to, text) => {
    const a = armedIn(view);
    if (!a || !capitalsFor(modeOf(view)).has(a.type) || !text || text === text.toUpperCase() || !isScriptView(view)) return false;
    const line = view.state.doc.lineAt(from); if (line.from !== a.from) return false;
    view.dispatch({ changes: { from, to, insert: text.toUpperCase() }, selection: { anchor: from + text.length }, userEvent: 'input.type' });
    return true;
  });
  const badge = showPanel.of((view) => {
    const dom = document.createElement('div'); dom.className = 'wd-sc-badge';
    const paint = (v) => {
      const h = isScriptView(v) ? here(v) : null, on = !!h && !!label(h.type, h.mode); dom.classList.toggle('is-hidden', !on);   // the properties are no element
      if (!on) return;
      dom.textContent = label(h.type, h.mode) + (host.settings.get().script.flow ? '  ·  Tab: ' + label(nextOnTab(h.type, h.afterCharacter, h.mode), h.mode) : '') + (hooks.focus() ? '  ·  Focus: ' + hooks.focus() : '');
    };
    paint(view);
    return { dom, update: (u) => paint(u.view) };
  });
  return [styling, flow, capitals, badge, armed];
}

module.exports = { scriptExtensions, arm, armed };
