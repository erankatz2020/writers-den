'use strict';
// The tabs over the editor, one editor shared between them, and the bar that says when a note cannot be saved.
const { createDocuments, thrownAway } = require('./documents');
const { shownName } = require('../../core/src/logic/fountain');
const { newState, readAs, EditorView } = require('./editor');
const { placeholder } = require('@codemirror/view');
const { citeTarget, createChapterBox } = require('./chapter-box');
const { placeOf } = require('../../core/src/editor/comment-marks');
const { linkOptions } = require('./link-suggest');
const { createEmbeds, createPictures, refreshEmbeds } = require('./embeds');
const { forCell, insertTable } = require('./tables');
const { formatKey } = require('./format');

const WORDS = {
  changed: 'This note was changed outside the app, and you have changes that are not saved.',
  gone: 'This note was deleted or moved outside the app.',
  error: 'This note could not be saved: ',
};

// home: { el, title() } - the first tab, which cannot be closed: the Library, or the book it has open.
function createTabs(el, vault, { home = null, onActive = () => {}, confirm = (m) => window.confirm(m), ends = null, editor = {}, openNote = null } = {}) {
  const bar = el.createDiv({ cls: 'wd-tabs', attr: { role: 'tablist' } });
  const warning = el.createDiv({ cls: 'wd-warning', attr: { role: 'alert' } });
  const host = el.createDiv({ cls: 'wd-editor' });
  if (home) el.appendChild(home.el);
  const none = el.createDiv({ cls: 'wd-none', text: 'Choose a note to open it.' });
  const view = new EditorView({ parent: host });
  // A tab is a note ({ doc, state, scroll }) or a screen ({ view: { el, title, shown(), closed() } }).
  const tabs = [];
  let active = null;

  const fileIn = (doc) => (typeof doc.file === 'function' ? doc.file() : doc.file);   // a chapter's box asks its page
  const pictures = createPictures(vault.files, window);
  const embedsFor = (doc) => createEmbeds({
    files: vault.files, pictures, source: () => fileIn(doc).path, on: () => !editor.settings || editor.settings().embeds !== false,
    open: (file) => (openNote || openFile)(file).catch((e) => console.error(e)), follow: (target, path) => follow(target, { path }),
    menu: editor.menu, blocked: editor.blocked, pasteInCell: editor.pasteInCell, formatKey: (e) => formatKey(e, editor.settings && editor.settings().keys),
  });

  const docs = createDocuments(vault.files, { onState: () => draw(), onReload: reload });

  const isScript = (tab) => !!(editor.isScript && editor.isScript(fileIn(tab.doc)));
  // What an editor needs to know of its note: doc is a document, or a chapter's { file() }.
  const optionsFor = (doc, script, extensions) => ({
    onLink: (target) => follow(target, fileIn(doc)), embeds: embedsFor(doc), script, notes: (withPictures) => linkOptions(vault.files, fileIn(doc), withPictures),
    extensions, complete: editor.complete, settings: editor.settings, buttons: editor.buttons,
  });
  const stateFor = (tab) => newState(tab.doc.text(), (state) => {
    tab.state = state;
    const text = state.doc;
    docs.change(tab.doc, () => text.toString());
  }, optionsFor(tab.doc, (tab.script = isScript(tab)), editor.extensions));

  // A [[link]] opens the note it names, if there is one.
  function follow(target, source) {
    const to = vault.files.resolveLink(target, source.path);
    if (to && to.extension === 'md') (openNote || openFile)(to, source).catch((e) => console.error(e));
  }

  // New text from the disk: a fresh state, with the caret where it was.
  function reload(doc) {
    const tab = tabs.find((t) => t.doc === doc);
    if (!tab) return;
    const old = tab === active ? view.state : tab.state;
    const at = old.selection.main.head;
    tab.state = stateFor(tab);
    tab.state = tab.state.update({ selection: { anchor: Math.min(at, tab.state.doc.length) } }).state;
    if (tab === active) { const top = view.scrollDOM.scrollTop; view.setState(tab.state); view.scrollDOM.scrollTop = top; }
  }

  function draw() {
    bar.empty();
    if (ends) bar.appendChild(ends.left);   // the sidebar buttons, at the two ends of the bar
    if (home) {
      const item = bar.createDiv({ cls: 'wd-tab wd-tab-home' + (active ? '' : ' is-active'), attr: { role: 'tab', 'aria-selected': String(!active) } });
      item.createSpan({ text: home.title(), attr: { dir: 'auto' } });
      item.addEventListener('click', () => goHome());
    }
    for (const tab of tabs) {
      if (tab.view) {
        const item = bar.createDiv({ cls: 'wd-tab' + (tab === active ? ' is-active' : ''), attr: { role: 'tab', 'aria-selected': String(tab === active) } });
        item.createSpan({ text: tab.view.title });
        item.createEl('button', { text: '×', attr: { 'aria-label': 'Close ' + tab.view.title } }).addEventListener('click', (e) => { e.stopPropagation(); close(tab); });
        item.addEventListener('click', () => show(tab));
        continue;
      }
      const item = bar.createDiv({ cls: 'wd-tab' + (tab === active ? ' is-active' : ''), attr: { role: 'tab', 'aria-selected': String(tab === active), title: tab.doc.file.path } });
      item.createSpan({ text: shownName(tab.doc.file), attr: { dir: 'auto' } });
      if (tab.doc.dirty) item.createSpan({ cls: 'wd-dot', text: '●', attr: { 'aria-label': 'Not saved yet' } });
      const x = item.createEl('button', { text: '×', attr: { 'aria-label': 'Close ' + shownName(tab.doc.file) } });
      x.addEventListener('click', (e) => { e.stopPropagation(); close(tab); });
      item.addEventListener('click', () => show(tab));
    }
    if (ends && ends.tools) bar.appendChild(ends.tools);   // the dark look and Find
    if (ends) bar.appendChild(ends.right);
    warning.empty();
    const doc = active && active.doc;
    warning.toggle(!!(doc && doc.problem));
    if (doc && doc.problem) {
      warning.createSpan({ text: WORDS[doc.problem] + (doc.problem === 'error' ? doc.message : '') });
      const button = (text, run) => warning.createEl('button', { text }).addEventListener('click', () => run().catch((e) => { doc.problem = 'error'; doc.message = e.message; draw(); }));
      if (doc.problem === 'changed') {
        button('Keep my text', () => docs.keepMine(doc));
        button('Use the other version', async () => { if (confirm('Replace your unsaved changes with the version on disk?')) await docs.takeDisk(doc); });
      }
      if (doc.problem === 'gone') button('Save it again', () => docs.keepMine(doc));
      if (doc.problem === 'error') button('Try again', () => docs.save(doc));
    }
    host.toggle(!!(active && active.doc));
    for (const tab of tabs) if (tab.view) tab.view.el.toggle(tab === active);
    none.toggle(!active && !home);
    if (home) home.el.toggle(!active);
  }

  // Leave the note that is showing (saving it) for the first tab.
  function goHome() {
    leave();
    active = null;
    onActive(null);
    draw();
  }

  // The note in front, if one is, keeps its place and is saved. Gives back the saving.
  function leave() {
    if (active && active.view && active.view.flush) return active.view.flush();
    if (!active || !active.doc) return Promise.resolve();
    active.state = view.state; active.scroll = view.scrollDOM.scrollTop;
    return docs.save(active.doc);
  }

  function show(tab) {
    if (tab.view) {
      const saved = leave();
      active = tab;
      onActive(null, tab.view);
      draw();
      // After the save, so the screen reads what was just typed.
      saved.then(() => tab.view.shown()).catch((e) => console.error(e));
      return;
    }
    if (active !== tab) {
      leave();
      active = tab;
      view.setState(tab.state);
      view.requestMeasure({ read: () => null, write: () => { view.scrollDOM.scrollTop = tab.scroll; } });
      onActive(tab.doc.file);
    }
    draw();
    view.focus();
  }

  async function openFile(file) {
    const doc = await docs.open(file);
    let tab = tabs.find((t) => t.doc === doc);
    if (!tab) {
      tab = { doc, scroll: 0 };
      tab.state = stateFor(tab);
      tabs.push(tab);
    }
    show(tab);
  }

  function openView(screen) {
    let tab = tabs.find((t) => t.view === screen);
    if (!tab) { tab = { view: screen }; tabs.push(tab); el.appendChild(screen.el); }
    show(tab);
  }

  async function close(tab) {
    if (!tab) return;
    if (tab.view && tab.view.flush) await tab.view.flush();
    if (tab.view && tab.view.unsaved && tab.view.unsaved().length && !confirm('“' + tab.view.title + '” has changes that could not be saved. Close it and lose them?')) { show(tab); return; }
    if (tab.doc && !(await docs.close(tab.doc))) {
      if (!confirm('“' + tab.doc.file.basename + '” has changes that could not be saved. Close it and lose them?')) { show(tab); return; }
      await docs.close(tab.doc, true);
    }
    const i = tabs.indexOf(tab);
    if (i < 0) return;
    tabs.splice(i, 1);
    if (tab.view) { tab.view.el.detach(); tab.view.closed(); }
    if (tab === active) {
      active = null;
      const next = tabs[Math.min(i, tabs.length - 1)];
      if (next && !home) { show(next); return; }
      onActive(null);
    }
    draw();
  }

  // The pictures and embedded notes of every open note are looked up again: the setting, or a file, changed.
  let looking = 0;
  function redrawEmbeds() {
    const effects = refreshEmbeds.of(null);
    for (const tab of tabs) if (tab.doc && tab !== active) tab.state = tab.state.update({ effects }).state;
    if (active && active.doc) view.dispatch({ effects });
    for (const v of boxes.keys()) v.dispatch({ effects });
  }
  // A note became a script or stopped being one: its properties, or the setting, changed.
  function readScripts() {
    for (const tab of tabs) {
      if (!tab.doc || isScript(tab) === tab.script) continue;
      tab.script = !tab.script;
      const effects = readAs(tab.script);
      if (tab === active) view.dispatch({ effects }); else tab.state = tab.state.update({ effects }).state;
    }
    for (const [v, own] of boxes) {
      if (isScript({ doc: own }) === own.script) continue;
      own.script = !own.script;
      v.dispatch({ effects: readAs(own.script) });
    }
  }
  // A note thrown away in the app takes its tab with it; only text that could not be saved keeps it open.
  async function closeThrown(file) {
    const tab = tabs.find((t) => t.doc && t.doc.file === file);
    if (tab && (await docs.save(tab.doc))) await close(tab);
  }
  vault.files.onChange((type, file, oldPath) => {
    readScripts();
    docs.changed(type, file).then(() => (thrownAway(type, file, oldPath) ? closeThrown(file) : null)).catch((e) => console.error(e));
    // The note in front, or a chapter of the Manuscript, just saved.
    if (file.children || (type === 'modify' && ((active && active.doc && active.doc.file === file) || [...boxes.values()].some((own) => own.file() === file)))) return;
    if (type === 'delete') pictures.drop(file.path);
    window.clearTimeout(looking);
    looking = window.setTimeout(redrawEmbeds, 150);
  });
  draw();

  // Open a note with the caret at its very end, ready to carry on.
  async function openAtEnd(file) {
    await openFile(file);
    view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true });
  }

  // Text from the Notepad, put where the caret is. False when no note is showing.
  function insert(text) {
    if (!active || !active.doc) return false;
    view.dispatch(view.state.replaceSelection(forCell(view, text)), { scrollIntoView: true });
    view.focus();
    return true;
  }

  // The note in front as the core's citation code writes into one. Null when no note is.
  function editorTarget() {
    if (!active || !active.doc) return null;
    const doc = active.doc;
    return citeTarget(view, () => !!active && active.doc === doc);
  }

  // The chapters of the Manuscript page, each in an editor of its own.
  const boxes = new Map();   // its view -> { file(), script }
  let lastBox = null;
  function chapterBox(parent, { file, text, onInput, onFocus, onBlur }) {
    const own = { file, script: isScript({ doc: { file } }) };
    let mine = null;
    return createChapterBox(parent, {
      text, onInput, onBlur, onFocus: () => { lastBox = mine; onFocus(); },
      made: (v) => { mine = v; boxes.set(v, own); }, gone: (v) => { boxes.delete(v); if (lastBox === v) lastBox = null; },
      stateFor: (words, onEdit) => newState(words, onEdit, optionsFor(own, own.script, [placeholder('Start writing…'), ...(editor.chapterExtensions || [])])),
    });
  }
  // Where the writer is: the note in front, or the chapter last used on the page in front. { view, file } or null.
  function front() {
    if (active && active.doc) return { view, file: active.doc.file };
    return active && lastBox && active.view.el.contains(lastBox.dom) ? { view: lastBox, file: boxes.get(lastBox).file() } : null;
  }
  // Something the editor's extensions show changed outside the text.
  const repaint = () => { if (active && active.doc) view.dispatch({}); for (const v of boxes.keys()) v.dispatch({}); };

  // Open a note and select what find() points at in its text: { from, to }, or null.
  async function openSelecting(file, find) {
    await openFile(file);
    const at = find(view.state.doc.toString());
    if (at) view.dispatch({ selection: { anchor: at.from, head: at.to }, scrollIntoView: true });
    return !!at;
  }

  return {
    pane: host,
    focus: () => (front() || { view }).view.focus(),
    activeText: () => (active && active.doc ? view.state.doc.toString().replace(/^---\n[\s\S]*?\n---\n?/, '') : ''),
    toEnd: () => { if (active && active.doc) { view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true }); view.focus(); } },
    insert,
    // Pictures, or a new table, where the caret is, and where on the screen that is.
    insertPicture: (add) => { const at = front(); return at ? add.insert(at.view) : Promise.resolve(); },
    insertTable: (rows, cols) => { const at = front(); if (at) insertTable(at.view, rows, cols); },
    caretBox: () => { const v = (front() || { view }).view; return v.coordsAtPos(v.state.selection.main.head); },
    selection: () => { const r = view.state.selection.main; return active && active.doc ? view.state.sliceDoc(r.from, r.to) : ''; },
    // Which place in the note the selected text is, for a comment on it.
    selectionPlace: () => { const r = view.state.selection.main; return active && active.doc ? placeOf(view.state.doc.toString(), r.from, r.to) : ''; },
    editorTarget,
    chapterBox,
    frontFile: () => { const at = front(); return at && at.file; },
    fileOf: (v) => (boxes.has(v) ? boxes.get(v).file() : active && active.doc ? active.doc.file : null),
    isChapter: (v) => boxes.has(v),
    repaint,
    redrawEmbeds,
    readScripts,
    openSelecting,
    activeFile: () => (active && active.doc ? active.doc.file : null),
    openView,
    closeView: (screen) => close(tabs.find((t) => t.view === screen)),
    activeView: () => (active && active.view ? active.view : null),
    open: openFile,
    openAtEnd,
    goHome,
    redraw: draw,
    onHome: () => !active,
    // Close the notes of a folder that is about to go.
    closeUnder: async (inside) => { for (const t of tabs.slice()) if (inside(t.doc ? t.doc.file.path : t.view.book)) await close(t); },
    closeActive: () => close(active),
    saveActive: () => (active && active.doc ? docs.save(active.doc) : active && active.view && active.view.flush ? active.view.flush() : Promise.resolve(true)),
    // Everything typed goes to disk; gives back the notes that could not be saved.
    flush: async () => {
      for (const tab of tabs) if (tab.view && tab.view.flush) await tab.view.flush();
      const left = tabs.flatMap((tab) => (tab.view && tab.view.unsaved ? tab.view.unsaved() : []));
      return left.concat(await docs.flush());
    },
    destroy() { window.clearTimeout(looking); pictures.clear(); docs.stop(); view.destroy(); el.empty(); },
  };
}

module.exports = { createTabs };
