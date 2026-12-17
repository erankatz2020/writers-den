'use strict';
// Writer’s Den: a focus band + typewriter scrolling + a scoped paper look,
// applied to ONE pinned writing pane or to ALL panes (a setting).
// Plain JavaScript on purpose: no build step, no dependencies. Obsidian supplies the modules below.
const { Plugin, PluginSettingTab, Setting, Notice, MarkdownView, ItemView, Menu, Modal, FuzzySuggestModal, SuggestModal, requestUrl, sanitizeHTMLToDom, TFile, getAllTags, normalizePath, setIcon, editorInfoField, loadPdfJs, addIcon, AbstractInputSuggest, MarkdownRenderer, Component, editorLivePreviewField } = require('obsidian');
const { EditorView, Decoration, ViewPlugin, WidgetType } = require('@codemirror/view');
const { Prec } = require('@codemirror/state');

const DEFAULTS = {
  bubble: true,                   // selection bubble (comment, task, notepad, link, highlight)
  wiki: { on: true, nameAliases: true, underline: 'one' },   // underline wiki names in chapters; a character's first and last names become aliases
  cite: { on: true, hover: true, formatted: true, color: '', style: 'apa', url: 'http://127.0.0.1:23119', keys: {}, recent: [], file: '' },   // citations from Zotero, or from a reference file (.bib, .json, .ris)
  prose: { on: false, seen: false, long: true, longN: 20, vlong: 30, adv: true, pas: true, fill: true, dup: true },   // Prose check
  scope: 'pinned',      // 'pinned' = only the pinned writing pane, 'all' = every note pane
  glow: { on: true, strength: 50, size: 50, vignette: true },   // lamp glow around the focus band, and a soft shadow at the pane edges
  frame: true,          // focus band
  typewriter: true,     // keep the line you are typing in the middle
  denDark: 'lamplight',  // dark paper look of the Den pane: 'lamplight' | 'library'
  paper: 'auto',        // 'off' | 'auto' (Lamplight in dark mode, Parchment in light) | 'lamplight' | 'parchment' | 'library'
  bandLines: 9,         // lines visible inside the band
  dim: 0.9,             // how strongly text outside the band is covered (1 = hidden, 0 = fully visible)
  hemFlash: true,       // flash the pane briefly when a locked key is pressed
  hem: { backspace: true, undo: true, cut: true, paste: false, nav: true, selectAll: true, mouse: true },
  twTopSpace: false,    // typewriter: leave empty room above the first line (so the first lines can reach the middle)
  notepadPath: 'Notepad.md',   // the general notepad (used outside any project)
  keySound: 'off',                // 'off' | 'soft' | 'typewriter': typing sounds in Writer’s Den panes
  keyLast: 'soft',
  soundFolder: 'Typewriter sounds',   // vault folder with typewriter recordings (used by the Typewriter sound)
  keyVolume: 0.4,
  orgCols: ['flag', 'words', 'target', 'read', 'synopsis'],   // Organizer columns
  outlineOwnsOrder: true,         // the outline note sets the order of the chapters it links to
  cardSize: 240,                  // Corkboard card width in px
  orgSort: null,                  // Organizer sort: { col, dir } or null for manual order
  logEnabled: true,               // keep a words-per-day log
  logPath: 'Writing Log.md',      // log file for notes outside any project
  sessionChip: true,              // timer + word count in the status bar
  timerMinutes: 0,                // 0 = stopwatch, otherwise a countdown
  goalWords: 0,                   // 0 = no goal
  goalScope: 'day',               // 'day' | 'session'
  daily: { date: '', words: 0 },
  shelfView: 'grid',             // 'grid' | 'list' | 'details'
  shelfColors: {},               // folder path -> color
  shelfEdge: true,               // hover the shelf's edge to slide it in
  shelfSide: 'left',             // the edge the shelf slides in from: 'left' | 'right' | 'top' | 'bottom'
  shelfSort: 'manual',           // 'manual' | 'name' | 'recent'
  timelineOrient: 'h',           // a new timeline opens horizontal ('h') or vertical ('v')
  timelineRes: 'years',          // ...at this scale: years, months, weeks or days
  timelineArcSpacing: 'even',    // ...and spaces a single arc's beats evenly ('even') or to scale ('scale')
  timelineWeekStart: 1,          // the Timeline's weeks start on: 1 = Monday, 0 = Sunday
  slideEdge: true,                // hover the notepad's edge to slide it in (also outside Zen)
  slideSide: 'right',             // the edge the notepad slides in from: 'left' | 'right' | 'top' | 'bottom'
  askComment: true,               // ask for a comment when sending a selection to the notepad
  pageJustify: false,  // Page look: justify the text like a printed page
  pageLook: false,     // text sits on an outlined page over a darker ground
  grips: 'visible',     // resize handles: 'visible' | 'hover' | 'off'
  textWidth: 680,       // px
  lineHeight: 1.9,
  fontSize: 0,                    // text size in px for Writer’s Den panes only; 0 = Obsidian's own size
  font: '',             // CSS font-family; empty = your theme's font
  zenHidesSidebars: true,
  zenFullscreen: false,
  focusDim: 0.8,       // Focus view: how dark the rest of the window gets (0-1)
  focusWidth: 780,     // Focus view: paper width in px
  focusSize: 20,       // Focus view: text size in px
  research: {},         // research note per project (project folder path -> note path)
  researchSplit: false, // show the research note under the tab (split) instead of as its own tab
  zenBar: 'hover',      // Den bar in Zen: 'hover' (appears when the mouse nears the bottom) | 'show' | 'hide'
  exportPageNumbers: true,
  projectFolder: '',    // where "New project" puts the new folder (empty = vault root)
  exportFormat: 'docx', exportAuthor: '', exportTitlePage: true, exportSkipDrafts: false, exportComments: false, exportTasks: false,
  zenCount: true,       // a faint word count in the corner while in Zen
  zenCountMode: 'chapter', // 'chapter' | 'session' | 'both'
};


// ---------------------------------------------------------------------------------------------
// Notepad: one plain markdown file per project. "## Tasks" holds "- [ ] task" lines, "## Notes" holds
// "- note" lines. Extra lines of a note are indented by two spaces; a pinned note starts with a pin emoji;
// a comment on a note is indented lines starting with a speech-balloon emoji. Anything else in the file is kept.
// A project is a folder that contains a file called _project.md; its notepad is _notepad.md in that folder.
// ---------------------------------------------------------------------------------------------
// Chapters folder: a new project keeps its chapters in a folder of their own (named in _project.md as chapters-folder),
// so the top of the project holds only the outline, the manuscript, the wiki and working notes. A project without one
// (made before 0.7.0) keeps its chapters at the top of the project folder; its home offers to move them.
const CH_DIR_PROP = 'chapters-folder';
const CH_DIR_DEFAULTS = ['Chapters', 'פרקים', 'Sections', 'חלקים'];
function chDefaultName(kind, lang) { return kind === 'academic' ? (lang === 'he' ? 'חלקים' : 'Sections') : (lang === 'he' ? 'פרקים' : 'Chapters'); }
// The chapters folder's name: the project's chapters-folder property, else a subfolder with one of the default names
// (has(name) says whether the project has that subfolder). null: the chapters sit at the top of the project.
function chDirName(fm, has) {
  const v = fm ? fm[CH_DIR_PROP] : null;
  if (v != null && String(v).trim()) return String(v).trim().replace(/^\/+|\/+$/g, '');
  for (const n of CH_DIR_DEFAULTS) if (has(n)) return n;
  return null;
}
// Which top-level notes of an older project to move into the chapters folder, ticked or not. files: [{ name, type, linked }]
// where linked = the outline or a manuscript links to it, or it has a chapter number. When the outline and manuscripts link
// nothing at all (useLinks false), every chapter-like note is ticked; otherwise only the linked ones, so working notes stay.
function chMovePlan(files, useLinks) {
  const ok = new Set(['', 'chapter', 'scene']);
  const cand = files.filter((f) => /\.md$/i.test(f.name) && !f.name.startsWith('_') && ok.has(String(f.type || '').toLowerCase()));
  const anyLinked = useLinks != null ? !!useLinks : cand.some((f) => f.linked);
  return cand.map((f) => ({ name: f.name, tick: anyLinked ? !!f.linked : true }));
}

// A chapter's number from its `chapter` property (frontmatter), or null when it has none.
function chNumber(fm) {
  const v = fm ? fm.chapter : null;
  if (v == null || typeof v === 'boolean') return null;
  const t = String(v).trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}
// Put chapters in reading order. items: [{ num }] already in the Shelf's order (_order.md, then names).
// The numbered ones are put in number order, in the places numbered ones already hold, so anything
// without a number (a folder, a canvas, a working note) stays where it was. Ties keep the order they had.
function chSortByNumber(items) {
  const slots = [], numbered = [];
  items.forEach((x, i) => { if (x.num != null) { slots.push(i); numbered.push({ x, i }); } });
  numbered.sort((a, b) => a.x.num - b.x.num || a.i - b.i);
  const out = items.slice();
  slots.forEach((at, k) => { out[at] = numbered[k].x; });
  return out;
}
// After a chapter is dragged to a new place: number the numbered ones again in their new order, counting up
// by one from the smallest number they had (so a book that starts at 0, or a folder that starts at 12, keeps that).
// items: [{ name, num }] in the new order. Returns only the ones whose number changes: [{ name, from, to }].
// Nothing changes unless a numbered chapter is out of number order, so moving a working note or making a copy
// renumbers nothing, and a folder you never drag in keeps its numbers as they are.
function chRenumber(items) {
  const numbered = items.filter((x) => x.num != null);
  if (numbered.every((x, k) => k === 0 || numbered[k - 1].num <= x.num)) return [];   // still in number order: leave them be
  const start = Math.floor(Math.min(...numbered.map((x) => x.num)));
  return numbered.map((x, k) => ({ name: x.name, from: x.num, to: start + k })).filter((c) => c.from !== c.to);
}

const NP_VIEW = 'writing-den-notepad';
const PIN = '\u{1F4CC} ';
const CMT = '\u{1F4AC} ';
const DOC = '\u{1F4C4} ';

function parseNotepad(text) {
  const blocks = [];
  let cur = { head: null, lines: [] };
  blocks.push(cur);
  for (const ln of text.split('\n')) {
    const m = /^##\s+(.*?)\s*$/.exec(ln);
    if (m) { cur = { head: m[1], lines: [] }; blocks.push(cur); } else cur.lines.push(ln);
  }
  const model = { blocks, tasks: [], notes: [], comments: [], hasTasks: false, hasNotes: false, hasComments: false };
  for (const b of blocks) {
    const h = (b.head || '').toLowerCase();
    if (h === 'tasks' && !model.hasTasks) {
      model.hasTasks = true; b.kind = 'tasks';
      for (const ln of b.lines) {
        const t = /^- \[( |x|X)\] ?(.*)$/.exec(ln);
        if (t) model.tasks.push({ done: t[1] !== ' ', text: t[2] });
      }
    } else if (h === 'comments' && !model.hasComments) {
      model.hasComments = true; b.kind = 'comments';
      let c = null;
      for (const ln of b.lines) {
        const n = /^- (.*)$/.exec(ln);
        if (n) { c = { passage: n[1], path: '', date: '', kind: 'comment', text: '' }; model.comments.push(c); }
        else if (c && /^ {2}/.test(ln)) {
          const rest = ln.slice(2);
          if (rest.startsWith(DOC)) { const parts = rest.slice(DOC.length).split(' \u00b7 '); c.kind = parts.length > 2 && /^(task|done)$/.test(parts[parts.length - 1]) ? parts.pop() : 'comment'; c.date = parts.length > 1 ? parts.pop() : ''; c.path = parts.join(' \u00b7 '); }
          else if (rest.startsWith(CMT)) c.text += (c.text ? '\n' : '') + rest.slice(CMT.length);
        }
      }
    } else if (h === 'notes' && !model.hasNotes) {
      model.hasNotes = true; b.kind = 'notes';
      let note = null;
      for (const ln of b.lines) {
        const n = /^- ?(.*)$/.exec(ln);
        if (n) { note = { text: n[1], comment: '', pinned: false }; model.notes.push(note); }
        else if (note && /^ {2}/.test(ln)) {
          const rest = ln.slice(2);
          if (rest.startsWith(CMT)) note.comment += (note.comment ? '\n' : '') + rest.slice(CMT.length);
          else note.text += '\n' + rest;
        }
      }
      for (const nn of model.notes) if (nn.text.startsWith(PIN)) { nn.pinned = true; nn.text = nn.text.slice(PIN.length); }
    }
  }
  return model;
}

function serializeNotepad(m) {
  const taskLines = () => ['## Tasks', '', ...m.tasks.map((t) => '- [' + (t.done ? 'x' : ' ') + '] ' + t.text.replace(/\n/g, ' '))];
  const noteLines = () => {
    const out = ['## Notes', ''];
    for (const n of m.notes) {
      const ls = String(n.text).split('\n');
      out.push('- ' + (n.pinned ? PIN : '') + ls[0]);
      for (const l of ls.slice(1)) out.push('  ' + l);
      if (n.comment) for (const l of String(n.comment).split('\n')) out.push('  ' + CMT + l);
    }
    return out;
  };
  const commentLines = () => {
    const out = ['## Comments', ''];
    for (const c of m.comments) {
      out.push('- ' + String(c.passage).replace(/\s+/g, ' '));
      out.push('  ' + DOC + c.path + ' \u00b7 ' + c.date + (c.kind !== 'comment' ? ' \u00b7 ' + c.kind : ''));
      if (c.text) for (const l of String(c.text).split('\n')) out.push('  ' + CMT + l);
    }
    return out;
  };
  const parts = [];
  for (const b of m.blocks) {
    let body;
    if (b.kind === 'tasks') body = taskLines();
    else if (b.kind === 'notes') body = noteLines();
    else if (b.kind === 'comments') body = commentLines();
    else if (b.head == null) body = b.lines.slice();
    else body = ['## ' + b.head, ...b.lines];
    while (body.length && body[body.length - 1].trim() === '') body.pop();
    if (body.length) parts.push(body.join('\n'));
  }
  if (!m.hasTasks) parts.push(taskLines().join('\n').replace(/\s+$/, ''));
  if (!m.hasNotes) parts.push(noteLines().join('\n').replace(/\s+$/, ''));
  if (!m.hasComments && m.comments.length) parts.push(commentLines().join('\n').replace(/\s+$/, ''));
  return parts.join('\n\n') + '\n';
}

// Asks for an optional comment when you send a selection to the notepad.
class CommentModal extends Modal {
  constructor(app, text, onSubmit) { super(app); this.text = text; this.onSubmit = onSubmit; }
  onOpen() {
    const c = this.contentEl;
    c.createEl('h3', { text: 'Send to Notepad' });
    const quote = c.createDiv({ cls: 'wr-np-modal-quote', text: this.text.length > 300 ? this.text.slice(0, 300) + '…' : this.text });
    quote.setAttribute('dir', 'auto');
    this.ta = c.createEl('textarea', { cls: 'wr-np-edit-area', attr: { rows: '3', placeholder: 'Comment (optional): why you are keeping this', dir: 'auto' } });
    const row = c.createDiv({ cls: 'wr-np-modal-row' });
    row.createEl('span', { cls: 'wr-np-hint', text: 'Cmd+Enter to send, Esc to cancel' });
    const btn = row.createEl('button', { text: 'Send', cls: 'mod-cta' });
    btn.addEventListener('click', () => this.submit());
    this.ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.submit(); } });
    window.setTimeout(() => this.ta.focus(), 0);
  }
  submit() { const c = this.ta.value.replace(/\s+$/, ''); this.close(); this.onSubmit(c); }
  onClose() { this.contentEl.empty(); }
}

// Asks for a new kind of relationship: its name, and whether it is drawn as a broken line.
class KindModal extends Modal {
  constructor(app, onSubmit) { super(app); this.onSubmit = onSubmit; }
  onOpen() {
    const c = this.contentEl;
    c.createEl('h3', { text: 'New kind of relationship' });
    this.inp = c.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', placeholder: 'For example mentor, neighbour, ex', maxlength: '40', dir: 'auto', 'aria-label': 'Name of the new kind' } });
    const dl = c.createEl('label', { cls: 'wr-kind-dashed' });
    this.dash = dl.createEl('input', { attr: { type: 'checkbox' } });
    dl.createSpan({ text: ' Draw it as a dashed line, like rival and enemy (for ties with tension)' });
    c.createDiv({ cls: 'wr-hm-sub', text: 'It is kept with this project and shows in every list of kinds, here and on the Timeline.' });
    const row = c.createDiv({ cls: 'wr-np-modal-row' });
    row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    row.createEl('button', { text: 'Add', cls: 'mod-cta' }).addEventListener('click', () => this.submit());
    this.inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.submit(); } });
    window.setTimeout(() => this.inp.focus(), 0);
  }
  submit() { const n = this.inp.value.trim(); if (!n) { this.inp.focus(); return; } this.close(); this.onSubmit(n, this.dash.checked); }
  onClose() { this.contentEl.empty(); }
}

// The notepad's screen. It draws into any element, so the sidebar view and the Zen slide-in panel share it.
class NotePicker extends FuzzySuggestModal {
  constructor(app, onChoose, onDone) { super(app); this.onChoose = onChoose; this.onDone = onDone; this.setPlaceholder('Choose the research note'); }
  getItems() { return this.app.vault.getMarkdownFiles().filter((f) => !f.name.startsWith('_')); }
  getItemText(f) { return f.path.replace(/\.md$/, ''); }
  onChooseItem(f) { this.onChoose(f); }
  onClose() { super.onClose(); window.setTimeout(() => this.onDone && this.onDone(), 0); }
}

class NotepadUI {
  constructor(plugin, contentEl) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.contentEl = contentEl;
    this.tab = 'tasks';
    this.cmScope = 'note';
    this.model = null;
    this.editing = false;
    this.composing = false;
    this.dragIdx = null;
    this.dragKind = null;
    this._refocusAdd = false;
    this.comp = new Component();
    this.comp.load();
    // Drop a note anywhere on the panel to make it the research note.
    const el = this.contentEl;
    el.addEventListener('dragover', (e) => { if (this.dragIdx == null && this.dragNote(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; el.addClass('wr-rs-drop'); } });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.removeClass('wr-rs-drop'); });
    el.addEventListener('drop', (e) => { el.removeClass('wr-rs-drop'); if (this.dragIdx != null) return; const f = this.dragNote(e); if (f) { e.preventDefault(); e.stopPropagation(); this.plugin.setResearch(f); } });
  }

  // Which note is being dragged? From the Shelf, the file explorer or a tab; or a [[link]] dropped as text.
  dragNote(e) {
    const p = this.plugin, ws = this.app;
    let f = p.dragFile ? ws.vault.getAbstractFileByPath(p.dragFile) : null;
    const dm = ws.dragManager && ws.dragManager.draggable;
    if (!f && dm) f = dm.file || (dm.files && dm.files[0]) || (dm.leaf && dm.leaf.view && dm.leaf.view.file) || (dm.view && dm.view.file) || null;
    if (!f && e.dataTransfer) {
      const t = (e.dataTransfer.getData('text/plain') || '').trim();
      const m = t.match(/^!?\[\[([^\]|#]+)/);
      if (m) f = ws.metadataCache.getFirstLinkpathDest(m[1], '');
    }
    return f instanceof TFile && f.extension === 'md' ? f : null;
  }

  async reload(force) {
    if (this.editing && !force) return;
    try { this.model = parseNotepad(await this.plugin.notepadRead()); }
    catch { this.contentEl.setText('Could not read the notepad file.'); return; }
    this.render();
  }
  async mutate(fn) { await this.plugin.notepadUpdate(fn); await this.reload(true); }
  focusAdd() { const i = this.contentEl.querySelector('.wr-np-add'); if (i) i.focus(); }

  iconBtn(parent, icon, label, fn, extra) {
    const b = parent.createDiv({ cls: 'clickable-icon wr-np-btn' + (extra ? ' ' + extra : ''), attr: { 'aria-label': label } });
    setIcon(b, icon);
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  }

  async openFile() {
    const f = await this.plugin.notepadFile();
    await this.app.workspace.getLeaf('tab').openFile(f);
  }

  render() {
    const m = this.model, split = !!this.plugin.settings.researchSplit;
    this.contentEl.empty();
    const c = this.contentEl.createDiv({ cls: 'wr-np-shell' });
    if (split && this.tab === 'note') this.tab = 'tasks';
    const head = c.createDiv({ cls: 'wr-np-head' });
    const left = head.createDiv({ cls: 'wr-np-headtext' });
    left.createSpan({ cls: 'wr-np-title', text: 'Notepad' });
    left.createSpan({ cls: 'wr-np-proj', text: this.plugin.notepadLabel() });
    const btns = head.createDiv({ cls: 'wr-np-btns' });
    if (this.tab !== 'note') this.iconBtn(btns, 'plus', this.tab === 'tasks' ? 'Add a task' : 'Add a note', () => {
      if (this.tab === 'tasks') this.focusAdd(); else if (this.tab === 'comments') new Notice('Select text in a note and use the bubble'); else { this.composing = true; this.render(); }
    });
    this.iconBtn(btns, split ? 'panel-top' : 'rows-2', split ? 'Research note: back to its own tab' : 'Research note: show it under the tabs (split)', () => { this.plugin.settings.researchSplit = !split; this.plugin.saveSettings(); this.plugin.notepadUIs().forEach((u) => u.render()); });
    this.iconBtn(btns, 'file-text', 'Open the notepad file as a note', () => this.openFile());
    const ov = this.plugin.spOverlay;
    if (ov && ov.ui === this) {
      const pb = this.iconBtn(btns, ov.pinned ? 'pin-off' : 'pin', ov.pinned ? 'Unpin: let the panel slide away again' : 'Pin: keep the panel open', () => { ov.pinned = !ov.pinned; this.plugin.notepadUIs().forEach((u) => u.render()); });
      if (ov.pinned) pb.addClass('is-active');
    }

    const tabs = c.createDiv({ cls: 'wr-np-tabs' });
    for (const [k, label, n] of [['tasks', 'Tasks', m.tasks.filter((t) => !t.done).length + m.comments.filter((x) => x.kind === 'task').length], ['notes', 'Notes', m.notes.length], ['comments', 'Comments', m.comments.filter((x) => x.kind === 'comment').length], ...(split ? [] : [['note', 'Note', 0]])]) {
      const b = tabs.createEl('button', { cls: 'wr-np-tab' + (this.tab === k ? ' is-active' : ''), text: label + (n ? ' ' + n : '') });
      b.setAttribute('aria-label', { tasks: 'Tasks: your to-do list and tasks sent from a selection', notes: 'Notes: snippets you sent here from your writing', comments: 'Comments: remarks attached to passages', note: 'The research note for this project' }[k]);
      b.addEventListener('click', () => { this.tab = k; this.render(); });
    }
    const body = split ? c.createDiv({ cls: 'wr-np-top' }) : c;
    if (this.tab === 'tasks') this.renderTasks(body); else if (this.tab === 'comments') this.renderComments(body); else if (this.tab === 'note') this.renderResearch(c); else this.renderNotes(body);
    if (split) this.renderResearch(c.createDiv({ cls: 'wr-np-bottom' }));
  }

  // The research note: read-only, rendered like reading view. Chosen per project.
  renderResearch(c) {
    const p = this.plugin, f = p.researchFile();
    const bar = c.createDiv({ cls: 'wr-rs-bar' });
    bar.createSpan({ cls: 'wr-rs-title', text: f ? f.basename : 'Research note' });
    const bb = bar.createDiv({ cls: 'wr-np-btns' });
    this.iconBtn(bb, 'search', f ? 'Choose another note' : 'Choose a note', () => this.pickResearch());
    if (f) this.iconBtn(bb, 'external-link', 'Open it in a pane to edit', () => this.app.workspace.getLeaf('tab').openFile(f));
    const box = c.createDiv({ cls: 'wr-rs-body markdown-rendered' });
    if (!f) {
      box.createDiv({ cls: 'wr-np-empty', text: 'No research note for this project yet.' });
      const b = box.createEl('button', { cls: 'mod-cta', text: 'Choose a note', attr: { 'aria-label': 'Search your notes and pick the research note (or drag a note here)' } });
      b.addEventListener('click', () => this.pickResearch());
      return;
    }
    // Remember where you scrolled to, per note, so the panel comes back to the same spot.
    if (!p.rsScroll) p.rsScroll = {};
    let ready = false;
    box.addEventListener('scroll', () => { if (ready) p.rsScroll[f.path] = box.scrollTop; });
    this.app.vault.cachedRead(f).then((txt) => {
      box.empty();
      const md = txt.replace(/^---\n[\s\S]*?\n---\n?/, '');
      MarkdownRenderer.render(this.app, md, box, f.path, this.comp);
      box.querySelectorAll('a.internal-link').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); this.app.workspace.openLinkText(a.getAttribute('data-href') || a.getAttribute('href'), f.path, e.metaKey || e.ctrlKey); }));
      const y = p.rsScroll[f.path] || 0;
      const put = () => { if (y) box.scrollTop = y; };
      put(); window.requestAnimationFrame(put); window.setTimeout(put, 120); window.setTimeout(() => { put(); ready = true; }, 300);
    });
  }
  pickResearch() {
    this.editing = true;
    new NotePicker(this.app, (f) => this.plugin.setResearch(f), () => { this.editing = false; }).open();
  }

  // Drag to reorder inside the panel. A note is also plain text, so dropping it into a note inserts it there.
  dnd(el, i, kind) {
    el.addEventListener('dragstart', (e) => {
      this.dragKind = kind; this.dragIdx = i;
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('text/plain', (kind === 'notes' ? this.model.notes[i] : this.model.tasks[i]).text);
      el.addClass('is-dragging');
    });
    el.addEventListener('dragend', () => { el.removeClass('is-dragging'); this.dragIdx = null; });
    el.addEventListener('dragover', (e) => {
      if (this.dragIdx != null && this.dragKind === kind) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; el.addClass('is-over'); }
    });
    el.addEventListener('dragleave', () => el.removeClass('is-over'));
    el.addEventListener('drop', (e) => {
      el.removeClass('is-over');
      if (this.dragIdx == null || this.dragKind !== kind) return;
      e.preventDefault();
      const from = this.dragIdx, to = i;
      this.dragIdx = null;
      if (from === to) return;
      this.mutate((mm) => { const arr = kind === 'tasks' ? mm.tasks : mm.notes; const x = arr.splice(from, 1)[0]; arr.splice(to, 0, x); });
    });
  }

  renderTasks(c) {
    const m = this.model;
    const add = c.createEl('input', { cls: 'wr-np-add', attr: { type: 'text', placeholder: 'Add a task and press Enter', dir: 'auto', 'aria-label': 'Type a task and press Enter' } });
    add.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && add.value.trim()) {
        const v = add.value.trim();
        this._refocusAdd = true;
        this.mutate((mm) => { mm.tasks.push({ done: false, text: v }); });
      }
    });
    const list = c.createDiv({ cls: 'wr-np-list' });
    m.tasks.forEach((t, i) => {
      const row = list.createDiv({ cls: 'wr-np-task' + (t.done ? ' is-done' : '') });
      row.draggable = true;
      const cb = row.createEl('input', { attr: { type: 'checkbox', 'aria-label': t.done ? 'Mark as not done' : 'Mark as done' } });
      cb.checked = t.done;
      cb.addEventListener('change', () => this.mutate((mm) => { if (mm.tasks[i]) mm.tasks[i].done = cb.checked; }));
      const txt = row.createDiv({ cls: 'wr-np-task-text', text: t.text });
      txt.setAttribute('dir', 'auto');
      txt.setAttribute('aria-label', 'Click to edit, drag to reorder');
      txt.addEventListener('click', () => this.editTask(row, txt, i, t));
      this.iconBtn(row, 'x', 'Delete', () => this.mutate((mm) => { mm.tasks.splice(i, 1); }), 'wr-np-del');
      this.dnd(row, i, 'tasks');
    });
    // Tasks added from a selection: same list, with the passage underneath; click to jump to it.
    m.comments.forEach((cm, i) => {
      if (cm.kind === 'comment') return;
      const row = list.createDiv({ cls: 'wr-np-task wr-cm-task' + (cm.kind === 'done' ? ' is-done' : '') });
      const cb = row.createEl('input', { attr: { type: 'checkbox', 'aria-label': cm.kind === 'done' ? 'Mark as not done' : 'Mark as done' } });
      cb.checked = cm.kind === 'done';
      cb.addEventListener('change', () => this.mutate((mm) => { if (mm.comments[i]) mm.comments[i].kind = cb.checked ? 'done' : 'task'; }));
      const box = row.createDiv({ cls: 'wr-np-task-text' });
      box.createDiv({ text: cm.text }).setAttribute('dir', 'auto');
      box.createDiv({ cls: 'wr-cm-meta', text: '\u201c' + (cm.passage.length > 70 ? cm.passage.slice(0, 70) + '\u2026' : cm.passage) + '\u201d \u00b7 ' + cm.path.split('/').pop().replace(/\.md$/, '') }).setAttribute('dir', 'auto');
      box.setAttribute('aria-label', 'Jump to this passage in the note');
      box.addEventListener('click', () => this.plugin.jumpToPassage(cm));
      this.iconBtn(row, 'x', 'Delete', () => this.mutate((mm) => { mm.comments.splice(i, 1); }), 'wr-np-del');
    });
    if (!m.tasks.length && !m.comments.some((x) => x.kind !== 'comment')) list.createDiv({ cls: 'wr-np-empty', text: 'No tasks yet.' });
    if (this._refocusAdd) { this._refocusAdd = false; add.focus(); }
  }

  editTask(row, txt, i, t) {
    this.editing = true; row.draggable = false;
    const inp = document.createElement('input');
    inp.type = 'text'; inp.value = t.text; inp.className = 'wr-np-edit'; inp.setAttribute('dir', 'auto');
    txt.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const finish = (save) => {
      if (done) return; done = true; this.editing = false;
      const v = inp.value.trim();
      if (save && v && v !== t.text) this.mutate((mm) => { if (mm.tasks[i]) mm.tasks[i].text = v; });
      else if (save && !v) this.mutate((mm) => { mm.tasks.splice(i, 1); });
      else this.render();
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') { e.stopPropagation(); finish(false); } });
    inp.addEventListener('blur', () => finish(true));
  }

  renderComments(c) {
    const m = this.model, p = this.plugin;
    const cur = p.contextFile();
    const bar = c.createDiv({ cls: 'wr-cm-bar' });
    const mk = (k, label) => { const b = bar.createEl('button', { cls: 'wr-np-tab' + (this.cmScope === k ? ' is-active' : ''), text: label, attr: { 'aria-label': k === 'note' ? 'Only the comments in the open note' : 'Comments from every note' } }); b.addEventListener('click', () => { this.cmScope = k; this.render(); }); };
    mk('note', 'This note'); mk('all', 'All');
    const idx = m.comments.map((x, i) => i).filter((i) => m.comments[i].kind === 'comment' && (this.cmScope === 'all' || !cur || m.comments[i].path === cur.path));
    const list = c.createDiv({ cls: 'wr-np-list' });
    for (const i of idx) {
      const cm = m.comments[i];
      const card = list.createDiv({ cls: 'wr-np-card wr-cm-card is-' + cm.kind });
      const main = card.createDiv({ cls: 'wr-np-card-main' });
      main.createDiv({ cls: 'wr-cm-passage', text: cm.passage.length > 160 ? cm.passage.slice(0, 160) + '…' : cm.passage }).setAttribute('dir', 'auto');
      if (cm.text) main.createDiv({ cls: 'wr-cm-text', text: cm.text }).setAttribute('dir', 'auto');
      const base = cm.path.split('/').pop().replace(/\.md$/, '');
      main.createDiv({ cls: 'wr-cm-meta', text: (cm.kind === 'comment' ? '💬 ' : '☑ ') + base + ' · ' + cm.date });
      main.setAttribute('aria-label', 'Jump to this passage in the note');
      main.addEventListener('click', () => p.jumpToPassage(cm));
      const act = card.createDiv({ cls: 'wr-np-card-bar' });
      if (cm.kind !== 'comment') this.iconBtn(act, cm.kind === 'done' ? 'square' : 'check-square', cm.kind === 'done' ? 'Mark open again' : 'Mark done', () => this.mutate((mm) => { const x = mm.comments[i]; if (x) x.kind = x.kind === 'done' ? 'task' : 'done'; }));
      this.iconBtn(act, 'pencil', 'Edit', () => new TextModal(this.app, cm.kind === 'comment' ? 'Edit comment' : 'Edit task', cm.passage, cm.text, 'Save', (v) => this.mutate((mm) => { if (mm.comments[i]) mm.comments[i].text = v; })).open());
      this.iconBtn(act, 'trash-2', cm.kind === 'comment' ? 'Resolve: remove the comment and its highlight' : 'Delete', () => this.mutate((mm) => { mm.comments.splice(i, 1); }));
    }
    if (!idx.length) list.createDiv({ cls: 'wr-np-empty', text: 'No comments yet. Select text in a note and use the speech-bubble or checkbox button.' });
  }

  renderNotes(c) {
    const m = this.model;
    const list = c.createDiv({ cls: 'wr-np-list wr-np-notes' });
    if (this.composing) {
      const card = list.createDiv({ cls: 'wr-np-card' });
      const ed = this.noteEditor({ text: '', comment: '' },
        (t, cm) => { this.composing = false; if (t) this.mutate((mm) => { mm.notes.unshift({ text: t, comment: cm, pinned: false }); }); else this.render(); },
        () => { this.composing = false; this.render(); });
      card.appendChild(ed.wrap);
      window.setTimeout(() => ed.ta.focus(), 0);
    }
    const order = m.notes.map((_, i) => i).sort((a, b) => (m.notes[b].pinned ? 1 : 0) - (m.notes[a].pinned ? 1 : 0) || a - b);
    for (const i of order) {
      const n = m.notes[i];
      const card = list.createDiv({ cls: 'wr-np-card' + (n.pinned ? ' is-pinned' : '') });
      card.draggable = true;
      const main = card.createDiv({ cls: 'wr-np-card-main' });
      const body = main.createDiv({ cls: 'wr-np-card-text', text: n.text || 'Empty note' });
      body.setAttribute('dir', 'auto');
      if (n.comment) { const cm = main.createDiv({ cls: 'wr-np-card-comment', text: n.comment }); cm.setAttribute('dir', 'auto'); }
      main.setAttribute('aria-label', 'Click to edit, drag to reorder or drop into a note');
      main.addEventListener('click', () => this.editNote(card, main, i, n));
      const bar = card.createDiv({ cls: 'wr-np-card-bar' });
      this.iconBtn(bar, n.pinned ? 'pin-off' : 'pin', n.pinned ? 'Unpin' : 'Pin to the top', () => this.mutate((mm) => { if (mm.notes[i]) mm.notes[i].pinned = !mm.notes[i].pinned; }));
      this.iconBtn(bar, 'corner-down-left', 'Insert at the cursor in your note', () => this.plugin.insertIntoNote(n.text));
      this.iconBtn(bar, 'copy', 'Copy', () => { navigator.clipboard.writeText(n.text); new Notice('Copied'); });
      this.iconBtn(bar, 'trash-2', 'Delete', () => this.mutate((mm) => { mm.notes.splice(i, 1); }));
      this.dnd(card, i, 'notes');
    }
    if (!m.notes.length && !this.composing) list.createDiv({ cls: 'wr-np-empty', text: 'No notes yet. Select text in a note and run "Notepad: send selection to notes", or press +.' });
  }

  // Two boxes: the note and an optional comment. Saves when you click away or press Cmd+Enter; Esc cancels.
  noteEditor(n, onSave, onCancel) {
    this.editing = true;
    const wrap = createDiv({ cls: 'wr-np-editor' });
    const ta = wrap.createEl('textarea', { cls: 'wr-np-edit-area', attr: { dir: 'auto', placeholder: 'Note' } });
    ta.value = n.text; ta.rows = Math.max(3, String(n.text).split('\n').length + 1);
    const cm = wrap.createEl('textarea', { cls: 'wr-np-edit-area wr-np-comment-edit', attr: { rows: '2', dir: 'auto', placeholder: 'Comment (optional)' } });
    cm.value = n.comment || '';
    let done = false;
    const finish = (save) => {
      if (done) return; done = true; this.editing = false;
      if (save) onSave(ta.value.replace(/\s+$/, ''), cm.value.replace(/\s+$/, '')); else onCancel();
    };
    wrap.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) finish(true);
    });
    wrap.addEventListener('focusout', (e) => { if (!wrap.contains(e.relatedTarget)) finish(true); });
    return { wrap, ta };
  }

  editNote(card, main, i, n) {
    card.draggable = false;
    const ed = this.noteEditor(n,
      (t, cm) => {
        if (!t) this.mutate((mm) => { mm.notes.splice(i, 1); });
        else if (t !== n.text || cm !== (n.comment || '')) this.mutate((mm) => { if (mm.notes[i]) { mm.notes[i].text = t; mm.notes[i].comment = cm; } });
        else this.render();
      },
      () => this.render());
    main.replaceWith(ed.wrap);
    ed.ta.focus(); ed.ta.setSelectionRange(ed.ta.value.length, ed.ta.value.length);
  }
}

// The notepad in the sidebar: a thin view around NotepadUI.
class NotepadView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.ui = null; }
  getViewType() { return NP_VIEW; }
  getDisplayText() { return 'Notepad'; }
  getIcon() { return 'clipboard-list'; }
  async onOpen() {
    this.contentEl.addClass('wr-np');
    this.ui = new NotepadUI(this.plugin, this.contentEl);
    await this.ui.reload(true);
  }
  async onClose() { this.ui = null; }
}

// ---------------------------------------------------------------------------------------------
// Shelf: the files of a project as icon tiles. A project is a folder containing _project.md.
// Files starting with "_" are hidden here. Manual order is kept in a plain file, _order.md, in each folder.
// ---------------------------------------------------------------------------------------------
const SH_VIEW = 'writing-den-shelf';
const TYPE_ICONS = { manuscript: 'book-open', outline: 'list-tree', wiki: 'users', cards: 'layout-grid', grid: 'layout-dashboard', text: 'file-text' };

class NameModal extends Modal {
  constructor(app, title, value, onSubmit, allowEmpty) { super(app); this.title = title; this.value = value || ''; this.onSubmit = onSubmit; this.allowEmpty = !!allowEmpty; }
  onOpen() {
    const c = this.contentEl;
    c.createEl('h3', { text: this.title });
    this.inp = c.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', dir: 'auto' } });
    this.inp.value = this.value;
    const row = c.createDiv({ cls: 'wr-np-modal-row' });
    row.createEl('span', { cls: 'wr-np-hint', text: 'Enter to confirm, Esc to cancel' });
    const b = row.createEl('button', { text: 'OK', cls: 'mod-cta' });
    const go = () => { const v = this.inp.value.trim(); this.close(); if (v || this.allowEmpty) this.onSubmit(v); };
    b.addEventListener('click', go);
    this.inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    window.setTimeout(() => { this.inp.focus(); this.inp.select(); }, 0);
  }
  onClose() { this.contentEl.empty(); }
}

class FolderPicker extends FuzzySuggestModal {
  constructor(app, onChoose) { super(app); this.onChoose = onChoose; this.setPlaceholder('Move to which folder?'); }
  getItems() { return this.app.vault.getAllLoadedFiles().filter((f) => f.children && !f.path.startsWith('.')); }
  getItemText(f) { return f.path === '/' ? '/ (vault root)' : f.path; }
  onChooseItem(f) { this.onChoose(f); }
}

// Pick an existing file in the outline's folder to link to a planned chapter.
class ChapterFilePicker extends FuzzySuggestModal {
  constructor(app, folder, taken, onChoose) { super(app); this.folder = folder; this.taken = taken; this.onChoose = onChoose; this.setPlaceholder('Link which file to this chapter?'); }
  getItems() {
    return this.app.vault.getMarkdownFiles().filter((f) => {
      if (f.name.startsWith('_') || f.parent !== this.folder || this.taken.has(f.basename)) return false;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      return !(fm && ['outline', 'wiki', 'cards'].includes(fm.type));
    });
  }
  getItemText(f) { return f.basename; }
  onChooseItem(f) { this.onChoose(f); }
}

// Add to a canvas: lists the project's chapters, wiki entries and other files, marking the ones already on it.
class CanvasChaptersModal extends Modal {
  constructor(app, plugin, canvasFile, groups) { super(app); this.plugin = plugin; this.canvasFile = canvasFile; this.groups = groups; this.picked = new Set(); this.boxes = []; }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl('h3', { text: 'Add to this canvas' });
    const all = this.groups.flatMap((g) => g.items);
    const missing = all.filter((i) => !i.onCanvas);
    if (!missing.length) contentEl.createEl('p', { text: 'Everything in this project is already on the canvas.' });
    const list = contentEl.createDiv({ cls: 'wr-cc-list' });
    for (const g of this.groups) {
      list.createDiv({ cls: 'wr-cc-head', text: g.label });
      for (const it of g.items) {
        const row = list.createEl('label', { cls: 'wr-cc-row' + (it.onCanvas ? ' wr-cc-on' : '') });
        const box = row.createEl('input', { attr: { type: 'checkbox' } });
        box.checked = false; box.disabled = it.onCanvas;
        if (it.onCanvas) box.addClass('wr-cc-placeholder');   // keeps the text aligned, but nothing to tick
        row.createSpan({ text: ' ' + it.name + (it.onCanvas ? '  (already on the canvas)' : '') });
        box.addEventListener('change', () => { if (box.checked) this.picked.add(it.file.path); else this.picked.delete(it.file.path); });
        if (!it.onCanvas) this.boxes.push({ it, box });
      }
    }
    const foot = contentEl.createDiv({ cls: 'wr-cc-foot' });
    const btn = (t, cb, cta) => foot.createEl('button', { text: t, cls: cta ? 'mod-cta' : '' }).addEventListener('click', cb);
    btn('Select all', () => { for (const { it, box } of this.boxes) if (!it.onCanvas) { box.checked = true; this.picked.add(it.file.path); } });
    btn('Deselect all', () => { for (const { it, box } of this.boxes) if (!it.onCanvas) { box.checked = false; this.picked.delete(it.file.path); } });
    btn('Add missing', () => this.run(missing.map((i) => i.file.path)));
    btn('Add selected', () => this.run([...this.picked]), true);
    btn('Cancel', () => this.close());
  }
  async run(paths) {
    if (!paths.length) { new Notice('Nothing to add.'); return; }
    const n = await this.plugin.addChaptersToCanvas(this.canvasFile, paths);
    new Notice('Added ' + n + ' item' + (n === 1 ? '' : 's') + ' to the canvas.');
    this.close();
  }
  onClose() { this.contentEl.empty(); }
}

// The project page's left rail, top to bottom, in the order a book is made: plan, organise, build the world, write it out.
// The New button always comes after these. [key, icon, label, tooltip]
const DESK_RAIL = [
  ['outline', 'list-tree', 'Outline', 'Open the outline'],
  ['organizer', 'table', 'Organizer', 'Open the organizer'],
  ['wiki', 'users', 'Wiki', 'Open the wiki'],
  ['timeline', 'clock', 'Timeline', 'Open the timeline'],
  ['corkboard', 'layout-grid', 'Corkboard', 'Open the corkboard'],
  ['manuscript', 'book-open', 'Manuscript', 'Open the manuscript'],
];

// New file: choose a kind, name it, add a description and tags. Kinds other than "Text" get a frontmatter type.
const KINDS = [
  ['text', 'Text', 'file-text', ''],
  ['manuscript', 'Manuscript', 'book-open', ''],
  ['outline', 'Outline', 'list-tree', '# Act One\n\n## Chapter one\n'],
  ['wiki', 'Wiki', 'users', ''],   // a wiki note starts with its category's template from the settings (empty if none)
  ['cards', 'Cards', 'layout-grid', '## Section 1\n'],
  ['grid', 'Blank canvas', 'layout-dashboard', ''],
];
// Day, Month and Year boxes for an event's date, all optional. parts: { d, m, y } to start with. onChange(date, problem)
// runs after each edit with the date (tlDateFromParts) and what is wrong with it ('' when nothing). Returns { date(), problem(), recheck() }.
// o.end: these are the boxes for an end date; o.check(date) then names anything else wrong with it (such as being before the start).
function tlDateBoxes(parent, parts, onChange, disabled, o) {
  const row = parent.createDiv({ cls: 'wr-date-boxes' }), p = parts || {}, end = !!(o && o.end), what = end ? 'the end date' : 'the date';
  const aria = (label) => (end ? 'End ' + label.toLowerCase() : label) + ' (optional)';
  const box = (label) => { const l = row.createEl('label', { cls: 'wr-date-box' }); l.createSpan({ cls: 'wr-np-hint', text: label }); return l; };
  const num = (label, val, min, max, ph) => {
    const i = box(label).createEl('input', { attr: { type: 'number', min: String(min), max: String(max), placeholder: ph, 'aria-label': aria(label) } });
    if (val != null) i.value = String(val);
    i.disabled = !!disabled; return i;
  };
  const day = num('Day', p.d, 1, 31, 'DD');
  const mon = box('Month').createEl('select', { cls: 'dropdown', attr: { 'aria-label': aria('Month') } });
  mon.createEl('option', { text: '—', value: '' });
  TL_MONTHS.forEach((n, i) => { const o = mon.createEl('option', { text: n, value: String(i + 1) }); if (p.m === i + 1) o.selected = true; });
  mon.disabled = !!disabled;
  const year = num('Year', p.y, -9999, 9999, 'YYYY');
  const warn = parent.createDiv({ cls: 'wr-date-warn', attr: { role: 'status' } });
  const val = (el) => (el.value.trim() === '' ? null : Number(el.value));
  const date = () => tlDateFromParts({ d: val(day), m: val(mon), y: val(year) });
  const problem = () => {
    const bad = [day, mon, year].some((el) => el.value.trim() !== '' && !Number.isInteger(Number(el.value)));
    return bad ? 'use whole numbers' : tlPartsProblem(date()) || (end && date() && date().y == null ? 'the end needs a year' : '') || (o && o.check ? o.check(date()) : '');
  };
  const show = () => { const pr = problem(), d = date(); warn.setText(pr ? 'Check ' + what + ': ' + pr + '.' : !end && d && d.y == null ? 'No year yet, so the timeline lists it under Not placed.' : ''); return pr; };
  const changed = () => { const pr = show(); if (onChange) onChange(date(), pr); };
  for (const el of [day, mon, year]) el.addEventListener('change', changed);
  for (const el of [day, year]) el.addEventListener('input', () => warn.setText(''));
  return { date, problem, recheck: show, els: [day, mon, year] };
}

class NewFileModal extends Modal {
  // opts (for wiki entries): { cats: [[key, label]], cat: the one chosen to start with, where(key): the folder path an entry of that category goes in }
  constructor(app, folder, onCreate, kind, locked, opts) { super(app); this.folder = folder; this.onCreate = onCreate; this.kind = kind || 'text'; this.locked = !!locked; this.opts = opts || null; }
  onOpen() {
    const c = this.contentEl;
    const kdef = KINDS.find((x) => x[0] === this.kind);
    c.createEl('h3', { text: this.locked && kdef ? 'New ' + (this.kind === 'text' ? 'chapter' : kdef[1].toLowerCase()) : 'New file' });
    let showCat = null;
    const kinds = this.locked ? createDiv() : c.createDiv({ cls: 'wr-sh-kinds' });
    const draw = () => {
      kinds.empty();
      for (const [k, label, icon] of KINDS) {
        const b = kinds.createDiv({ cls: 'wr-sh-kind' + (this.kind === k ? ' is-active' : '') });
        setIcon(b.createDiv({ cls: 'wr-sh-kind-icon' }), icon);
        b.createDiv({ text: label });
        b.addEventListener('click', () => { this.kind = k; draw(); if (showCat) showCat(); });
      }
    };
    draw();
    const where = c.createDiv({ cls: 'wr-np-hint', text: 'Creating in: ' + (this.folder.path === '/' ? 'Main' : this.folder.path) });
    const o = this.opts;
    let catSel = null, catNew = null, dateBoxes = null, endBoxes = null, dateWrap = null;
    const chosen = () => (catSel ? (catSel.value === '__new__' ? wkKey(catNew.value) : catSel.value) : '');
    if (o && o.cats) {
      const catWrap = c.createDiv();
      showCat = () => catWrap.toggleClass('wr-hidden', this.kind !== 'wiki');
      catWrap.createDiv({ cls: 'wr-np-hint', text: 'Category' });
      catSel = catWrap.createEl('select', { cls: 'wr-sh-name', attr: { 'aria-label': 'Category' } });
      for (const [k, l] of [['', 'None']].concat(o.cats, [['__new__', 'New category…']])) { const op = catSel.createEl('option', { text: l, value: k }); if (k === (o.cat || '')) op.selected = true; }
      catNew = catWrap.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', placeholder: 'Name of the new category', dir: 'auto' } });
      // an event has a date (all of it optional); it goes to the project's timeline, which the note is linked to
      dateWrap = catWrap.createDiv({ cls: 'wr-date-wrap' });
      dateWrap.createDiv({ cls: 'wr-np-hint', text: 'Date (optional)' });
      dateBoxes = tlDateBoxes(dateWrap, null, () => { if (endBoxes) endBoxes.recheck(); });
      // an event that lasts a while ("works in Singapore, March 2022 to June 2022") also has an end; the timeline draws it as a bar
      dateWrap.createDiv({ cls: 'wr-np-hint', text: 'Ends (optional, for an event that lasts a while)' });
      endBoxes = tlDateBoxes(dateWrap, null, null, false, { end: true, check: (end) => tlEndProblem(dateBoxes.date(), end) });
      const sync = () => { catNew.toggleClass('wr-hidden', catSel.value !== '__new__'); dateWrap.toggleClass('wr-hidden', chosen() !== 'event'); if (o.where) where.setText('Creating in: ' + o.where(chosen())); };
      catSel.addEventListener('change', sync); catNew.addEventListener('input', sync); sync(); showCat();
    }
    this.name = c.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', placeholder: 'Name', dir: 'auto' } });
    this.desc = c.createEl('textarea', { cls: 'wr-sh-name wr-sh-desc', attr: { rows: '4', maxlength: '200', placeholder: 'Description (optional)', dir: 'auto' } });
    const count = c.createDiv({ cls: 'wr-np-hint wr-sh-desc-count', text: '0 / 200' });
    this.desc.addEventListener('input', () => count.setText(this.desc.value.length + ' / 200'));
    this.tags = c.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', placeholder: 'Tags, separated by commas (optional)', dir: 'auto' } });
    const row = c.createDiv({ cls: 'wr-np-modal-row' });
    row.createEl('span', { cls: 'wr-np-hint', text: 'Enter to create (Cmd/Ctrl+Enter in the description)' });
    const b = row.createEl('button', { text: 'Create', cls: 'mod-cta' });
    const go = () => {
      const n = this.name.value.trim();
      if (!n) { this.name.focus(); return; }
      const cat = this.kind === 'wiki' ? chosen() : '', isEvent = cat === 'event' && dateBoxes;
      if (isEvent && dateBoxes.problem()) { new Notice('Check the date: ' + dateBoxes.problem() + '.'); dateBoxes.els[0].focus(); return; }
      if (isEvent && endBoxes.problem()) { new Notice('Check the end date: ' + endBoxes.problem() + '.'); endBoxes.els[0].focus(); return; }
      this.close();
      this.onCreate({ kind: this.kind, cat, date: isEvent ? dateBoxes.date() : undefined, end: isEvent ? endBoxes.date() || undefined : undefined, name: n, desc: this.desc.value.trim(), tags: this.tags.value.split(/[,\s]+/).map((x) => x.replace(/^#/, '').trim()).filter(Boolean) });
    };
    b.addEventListener('click', go);
    for (const i of [this.name, this.desc, this.tags].concat(dateBoxes ? [dateBoxes.els[0], dateBoxes.els[2], endBoxes.els[0], endBoxes.els[2]] : [])) i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (i !== this.desc || e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } });
    window.setTimeout(() => this.name.focus(), 0);
  }
  onClose() { this.contentEl.empty(); }
}

const SH_COLORS = [['Red', '#e5534b'], ['Orange', '#e08a2c'], ['Yellow', '#c9a227'], ['Green', '#3fa55b'], ['Teal', '#2a9d9d'], ['Blue', '#3b82f6'], ['Purple', '#8b5cf6'], ['Pink', '#ec4899'], ['Gray', '#8a8f98']];
const SH_VIEWS = ['grid', 'list', 'details'];
// Reference files the Shelf shows next to notes and canvases (Obsidian opens all of these itself).
const SHELF_REF_EXT = new Set(['pdf', 'docx', 'rtf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'mp3', 'wav', 'ogg', 'm4a', 'flac', 'webm', 'mp4', 'mov', 'mkv', 'ogv']);
const SHELF_REF_ICONS = { pdf: 'wd-pdf', docx: 'wd-doc', rtf: 'wd-rtf', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image', avif: 'image', bmp: 'image', mp3: 'music', wav: 'music', ogg: 'music', m4a: 'music', flac: 'music', webm: 'film', mp4: 'film', mov: 'film', mkv: 'film', ogv: 'film' };

// ---- import: Word (.docx) and RTF to markdown, without any library ----
const ZIP_MAX = 64 * 1024 * 1024;   // refuse to unpack more than this from one zip entry
async function unzipEntry(buf, wanted) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), len = buf.byteLength;
  const bad = () => new Error('damaged zip file');
  // The end-of-central-directory record is within the last 64 KB.
  let e = len - 22; const lowest = Math.max(0, len - 22 - 65535);
  while (e >= lowest && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < lowest) throw new Error('not a zip file');
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  if (n === 0xFFFF || p === 0xFFFFFFFF) throw new Error('zip64 files are not supported');
  for (let k = 0; k < n; k++) {
    if (p + 46 > len || dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    if (p + 46 + nl > len) throw bad();
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    if (name === wanted) {
      if (csize === 0xFFFFFFFF || usize === 0xFFFFFFFF || off === 0xFFFFFFFF) throw new Error('zip64 files are not supported');
      if (usize > ZIP_MAX) throw new Error('file is too large to import');
      if (off + 30 > len || dv.getUint32(off, true) !== 0x04034b50) throw bad();
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      if (start + csize > len) throw bad();
      const data = u8.slice(start, start + csize);
      if (method === 0) return data.buffer;
      if (method !== 8) throw new Error('unsupported zip compression (method ' + method + ')');
      // Inflate with a cap on the real output size: the size a zip declares can be wrong, or a lie.
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const parts = []; let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > ZIP_MAX) { try { await reader.cancel(); } catch { /* ignore */ } throw new Error('file is too large to import'); }
        parts.push(value);
      }
      const out = new Uint8Array(total); let o = 0;
      for (const c of parts) { out.set(c, o); o += c.length; }
      return out.buffer;
    }
    p += 46 + nl + el + cl;
  }
  return null;
}
function xmlText(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
function docxXmlToMarkdown(xml) {
  const flag = (props, tag) => { const m = new RegExp('<w:' + tag + '(\\s[^>]*)?/>').exec(props); return !!m && !/w:val="(0|false|none)"/.test(m[1] || ''); };
  const paras = [];
  for (const pm of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []) {
    const style = (/<w:pStyle w:val="([^"]+)"/.exec(pm) || [])[1] || '';
    let h = 0; const hm = /^(?:Heading|heading|כותרת)\s?(\d)$/.exec(style);
    if (hm) h = Math.min(6, +hm[1]); else if (/^(Title|כותרת)$/i.test(style)) h = 1;
    const list = /<w:numPr>/.test(pm);
    const runs = [];
    for (const rm of pm.match(/<w:r[ >][\s\S]*?<\/w:r>/g) || []) {
      const props = (/<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(rm) || [null, ''])[1];
      let text = '';
      for (const t of rm.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:tab\/>|<w:br\/>/g) || []) text += t === '<w:tab/>' ? ' ' : t === '<w:br/>' ? '\n' : xmlText(t.replace(/<[^>]+>/g, ''));
      if (text) runs.push({ text, b: !h && flag(props, 'b'), i: flag(props, 'i') });
    }
    const merged = [];
    for (const r of runs) { const l = merged[merged.length - 1]; if (l && l.b === r.b && l.i === r.i) l.text += r.text; else merged.push({ ...r }); }
    let line = '';
    for (const r of merged) {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text);
      const mark = (r.b ? '**' : '') + (r.i ? '*' : '');
      line += m[2] ? m[1] + mark + m[2] + mark.split('').reverse().join('') + m[3] : r.text;
    }
    line = line.replace(/\s+$/, '');
    if (!line) continue;
    paras.push((h ? '#'.repeat(h) + ' ' : list ? '- ' : '') + line);
  }
  // list items stay together; everything else is a paragraph
  let out = '';
  paras.forEach((p, i) => { out += (i && !(p.startsWith('- ') && paras[i - 1].startsWith('- ')) ? '\n\n' : i ? '\n' : '') + p; });
  return out + '\n';
}
async function docxToMarkdown(buf) {
  const x = await unzipEntry(buf, 'word/document.xml');
  if (!x) throw new Error('no document.xml');
  return docxXmlToMarkdown(new TextDecoder('utf-8').decode(x));
}
function rtfToText(rtf) {
  const cp = (/\\ansicpg(\d+)/.exec(rtf) || [])[1];
  let dec; try { dec = new TextDecoder(cp ? 'windows-' + cp : 'windows-1252'); } catch { dec = new TextDecoder('windows-1252'); }
  const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer', 'footnote', 'generator', 'listtable', 'listoverridetable', 'rsidtbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl', 'fldinst', 'bkmkstart', 'bkmkend']);
  let out = '', i = 0, st = { skip: false, uc: 1 };
  const stack = [];
  const n = rtf.length;
  let skipFallback = 0;
  while (i < n) {
    const ch = rtf[i];
    if (ch === '{') { stack.push({ ...st }); i++; continue; }
    if (ch === '}') { st = stack.pop() || st; i++; continue; }
    if (ch === '\\') {
      i++;
      const c = rtf[i];
      if (c === '\\' || c === '{' || c === '}') { if (!st.skip && !skipFallback) out += c; else if (skipFallback) skipFallback--; i++; continue; }
      if (c === '*') { st.skip = true; i++; continue; }
      if (c === "'") { const b = parseInt(rtf.substr(i + 1, 2), 16); i += 3; if (skipFallback) { skipFallback--; continue; } if (!st.skip && !isNaN(b)) out += dec.decode(Uint8Array.of(b)); continue; }
      if (c === '~') { if (!st.skip) out += ' '; i++; continue; }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
      if (!m) { i++; continue; }
      i += m[0].length;
      const w = m[1], val = m[2] !== undefined ? parseInt(m[2], 10) : null;
      if (SKIP.has(w)) st.skip = true;
      else if (w === 'par' || w === 'sect' || w === 'page') { if (!st.skip) out += '\n\n'; }
      else if (w === 'line') { if (!st.skip) out += '\n'; }
      else if (w === 'tab') { if (!st.skip) out += ' '; }
      else if (w === 'uc' && val !== null) st.uc = val;
      else if (w === 'u' && val !== null) { if (!st.skip) out += String.fromCodePoint(val < 0 ? val + 65536 : val); skipFallback = st.uc; }
      continue;
    }
    i++;
    if (ch === '\r' || ch === '\n') continue;
    if (skipFallback) { skipFallback--; continue; }
    if (!st.skip) out += ch;
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

// PDF: Obsidian ships pdf.js, so text is read with its own loader. Layout is guessed from line positions.
function pdfPagesToText(pages) {
  const out = [];
  for (const items of pages) {
    const lines = [];
    let cur = null;
    for (const it of items) {
      if (typeof it.str !== 'string') continue;
      const y = it.transform ? it.transform[5] : 0, h = it.height || (it.transform ? Math.abs(it.transform[3]) : 10) || 10;
      if (!cur || Math.abs(y - cur.y) > h * 0.5) { cur = { y, h, text: '' }; lines.push(cur); }
      cur.text += it.str; cur.h = Math.max(cur.h, h);
    }
    const ls = lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text && !/^\d{1,4}$/.test(l.text));
    let para = '';
    const hs = ls.map((l) => l.h).sort((x, y) => x - y), med = hs.length ? hs[Math.floor(hs.length / 2)] : 10;
    const isHead = (l) => l.h >= med * 1.25 && l.text.length < 100;
    ls.forEach((l, i) => {
      const prev = ls[i - 1];
      const gap = prev ? prev.y - l.y : 0;
      if (isHead(l)) { if (para) out.push(para); para = ''; out.push('## ' + l.text); }
      else if (prev && isHead(prev)) para = l.text;
      else if (prev && gap > prev.h * 1.7) { out.push(para); para = l.text; }
      else if (!para) para = l.text;
      else if (/[A-Za-zÀ-ɏ]-$/.test(para) && /^[a-zß-ɏ]/.test(l.text)) para = para.slice(0, -1) + l.text;
      else para += ' ' + l.text;
    });
    if (para) out.push(para);
  }
  // join paragraphs that were only split by a page break
  const joined = [];
  for (const p of out) {
    const last = joined[joined.length - 1];
    if (last !== undefined && !/[.!?:;"”’)׃]$/.test(last) && /^[a-zא-ת]/.test(p) && last.length > 60) joined[joined.length - 1] = last + ' ' + p;
    else joined.push(p);
  }
  return joined.join('\n\n') + '\n';
}
async function pdfToMarkdown(buf) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) { const page = await doc.getPage(n); const tc = await page.getTextContent(); pages.push(tc.items); }
  try { doc.destroy(); } catch { /* ignore */ }
  const text = pdfPagesToText(pages);
  if (text.trim().length < 20) throw new Error('no text layer (a scanned PDF)');
  return text;
}

// ---------------------------------------------------------------------------------------------
// Citations: [@key] tags in the text (the Pandoc format, so chapters stay readable by other tools),
// looked up in the user's Zotero library through Zotero's local API (http://127.0.0.1:23119/api/,
// switched on in Zotero: Settings > Advanced > "Allow other applications on this computer to
// communicate with Zotero"). A copy of the library is kept in the plugin folder, so tags still
// resolve when Zotero is closed. Nothing leaves the computer.
// ---------------------------------------------------------------------------------------------
// A citation key: starts with a letter, digit or _, may hold : . # $ % & + ? < > ~ / - inside (Pandoc's rule).
const CITE_KEY_SRC = '[\\p{L}\\p{N}_](?:[\\p{L}\\p{N}_]|[:.#$%&+?<>~/-](?=[\\p{L}\\p{N}_]))*';
const CITE_IN_BRACKET = new RegExp('(^|[\\s;\\[])(-?)@(' + CITE_KEY_SRC + ')', 'gu');
const CITE_BARE = new RegExp('(?<![\\p{L}\\p{N}_@.\\]\\[`])@(' + CITE_KEY_SRC + ')', 'gu');
// Citations in one line of text: [{ from, to, bracket, keys: [{ from, to, key }] }].
// [see @smith2020, p. 12; -@jones2019] is a bracketed citation; @smith2020 alone is an author-in-text one.
function citeMatches(text) {
  const out = [], taken = [];
  const re = /\[([^[\]\n]*)\]/g;
  let m;
  while ((m = re.exec(text))) {
    const a = m.index, b = a + m[0].length;
    if (text[b] === '(' || text[b] === '[' || text[a - 1] === '[' || text[a - 1] === '!' || text[a + 1] === '^') continue;
    const keys = [];
    CITE_IN_BRACKET.lastIndex = 0;
    let k;
    while ((k = CITE_IN_BRACKET.exec(m[1]))) {
      const kf = a + 1 + k.index + k[1].length + k[2].length;
      keys.push({ from: kf, to: kf + 1 + k[3].length, key: k[3] });
    }
    if (!keys.length) continue;
    out.push({ from: a, to: b, bracket: true, keys });
    taken.push([a, b]);
  }
  CITE_BARE.lastIndex = 0;
  while ((m = CITE_BARE.exec(text))) {
    const a = m.index, b = a + m[0].length;
    if (taken.some(([x, y]) => a >= x && a < y)) continue;
    out.push({ from: a, to: b, bracket: false, keys: [{ from: a, to: b, key: m[1] }] });
  }
  return out.sort((x, y) => x.from - y.from);
}
// One Zotero item (local API JSON) reduced to what the plugin needs.
function zotCompact(it) {
  const d = it.data || {}, m = it.meta || {}, lib = it.library || {};
  let ck = d.citationKey || '';
  if (!ck && d.extra) { const x = /^\s*Citation Key:\s*(\S+)/mi.exec(d.extra); if (x) ck = x[1]; }
  const cr = d.creators || [];
  let who = cr.filter((c) => c.creatorType === 'author');
  if (!who.length) who = cr.filter((c) => c.creatorType === 'editor');
  if (!who.length) who = cr;
  const y = /\d{4}/.exec(m.parsedDate || d.date || '');
  return {
    k: it.key || d.key, lib: lib.type === 'group' ? 'groups/' + lib.id : 'users/0', libId: lib.id || 0,
    ck, t: d.title || d.caseName || d.nameOfAct || d.subject || '',
    a: who.map((c) => c.lastName ? { l: c.lastName, f: c.firstName || '' } : { l: c.name || '' }).filter((c) => c.l),
    ed: who.length && who[0].creatorType === 'editor', y: y ? y[0] : '', ty: d.itemType || '',
    pub: d.publicationTitle || d.bookTitle || d.proceedingsTitle || d.websiteTitle || d.university || d.publisher || '',
  };
}
// "Smith, 2020", "Smith & Jones, 2020", "Smith et al., 2020" (for the picker and the hover card; not a citation style).
function citeShort(it) {
  const a = it.a || [];
  const who = !a.length ? (it.t || '?').split(/\s+/).slice(0, 3).join(' ') : a.length === 1 ? a[0].l : a.length === 2 ? a[0].l + ' & ' + a[1].l : a[0].l + ' et al.';
  return who + ', ' + (it.y || 'n.d.');
}
// What the user typed in a bubble as a page: "12" or "12-15" becomes "p. 12" / "pp. 12-15"; anything else is kept.
function citeLocator(s) {
  s = String(s || '').trim();
  if (/^\d+$/.test(s)) return 'p. ' + s;
  if (/^\d+\s*[-–]\s*\d+$/.test(s)) return 'pp. ' + s.replace(/\s*[-–]\s*/, '–');
  return s;
}
// Zotero's formatted citation (HTML) as plain text.
function citeText(html) {
  const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(html || '').replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ent[n.toLowerCase()] || m).replace(/\s+/g, ' ').trim();
}
// The sources inside one bracketed citation: "see @a, p. 12; -@b" -> [{ prefix: 'see ', suppress, key, loc }].
function citeParse(inner) {
  const out = [];
  for (const seg of String(inner).split(';')) {
    const m = new RegExp('^(.*?)(-?)@(' + CITE_KEY_SRC + ')(.*)$', 'su').exec(seg.replace(/^\s+/, ''));
    if (!m) { if (out.length && seg.trim()) out[out.length - 1].loc += (out[out.length - 1].loc ? '; ' : '') + seg.trim(); continue; }
    out.push({ prefix: m[1], suppress: m[2] === '-', key: m[3], loc: m[4].replace(/^\s*,\s*/, '').trim() });
  }
  return out;
}
// Back to text: [see @a, p. 12; @b]
function citeRebuild(parts) {
  return '[' + parts.map((p) => (p.prefix || '') + (p.suppress ? '-' : '') + '@' + p.key + (p.loc ? ', ' + p.loc : '')).join('; ') + ']';
}
// The citation as the reader will see it, from each source's citation in the chosen style (e.g. "(Katz et al., 2026)").
// parts: [{ single, prefix, suppress, loc }]. Narrative (@key in the sentence): "Katz et al. (2026)".
function citeCluster(parts, narrative) {
  let open = '', close = '', dot = false;
  const inners = parts.map((p) => {
    const m = /^([([])([\s\S]*)([)\]])$/.exec(p.single.trim());
    if (m && !open) { open = m[1]; close = m[3]; }
    let inner = m ? m[2] : p.single.trim();
    if (!m && /\.$/.test(inner)) { inner = inner.slice(0, -1); dot = true; }
    if (narrative) {
      const k = inner.lastIndexOf(', ');
      if (k > 0) return inner.slice(0, k) + ' (' + inner.slice(k + 2) + (p.loc ? ', ' + p.loc : '') + ')';
      return inner + (p.loc ? ' (' + p.loc + ')' : '');
    }
    if (p.suppress) { const k = inner.lastIndexOf(', '); if (k > 0) inner = inner.slice(k + 2); }
    return (p.prefix ? p.prefix.trim() + ' ' : '') + inner + (p.loc ? ', ' + p.loc : '');
  });
  if (narrative) return inners.join(', ') + (dot ? '.' : '');
  return open + inners.join('; ') + close + (dot ? '.' : '');
}
// Several sources in IEEE: each number in its own brackets, "[2], [1]" (other styles join them inside one pair).
function citeJoin(parts, narrative, style) {
  if (!narrative && parts.length > 1 && refFamily(style) === 'ieee' && parts.every((p) => /^\[\d+\]$/.test(p.single.trim()))) return parts.map((p) => citeCluster([p], false)).join(', ');
  return citeCluster(parts, narrative);
}
// A page cited in a footnote style (Chicago notes): the page takes the place of the source's page range
// ("…(2020): 455–470." -> "…(2020): 460."), or follows a book's publication details ("…1969), 12.").
// Returns [note, locator left to add]; anything but a page is left to add as before.
function citeNotePage(single, loc) {
  const lp = citeLocParts(loc);
  if (lp.label !== 'page') return [single, loc];
  const s = String(single);
  if (/([:,] )[\dIVXLCivxlc]+\s*[–-]\s*[\dIVXLCivxlc]+(\.?)$/.test(s)) return [s.replace(/([:,] )[\dIVXLCivxlc]+\s*[–-]\s*[\dIVXLCivxlc]+(\.?)$/, '$1' + lp.locator + '$2'), ''];
  if (/\)\.$/.test(s)) return [s.slice(0, -1) + ', ' + lp.locator + '.', ''];
  return [single, loc];
}
// Citation styles to offer (Zotero style IDs). Any other style from zotero.org/styles can be typed in.
const CITE_STYLES = [
  ['apa', 'APA, 7th edition'], ['modern-language-association', 'MLA, 9th edition'],
  ['chicago-author-date', 'Chicago, author-date'], ['chicago-notes-bibliography', 'Chicago, notes and bibliography (footnotes)'],
  ['harvard-cite-them-right', 'Harvard (Cite Them Right)'], ['american-sociological-association', 'ASA (American Sociological Association)'],
  ['american-medical-association', 'AMA (American Medical Association)'], ['ieee', 'IEEE'], ['nature', 'Nature'],
];
// A key for an item that has none in Zotero: lastname + year (+ a, b, ...), like Better BibTeX's default.
function citeMakeKey(it, taken) {
  const word = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  let base = word(it.a && it.a[0] ? it.a[0].l : '') || word(String(it.t || '').split(/\s+/)[0]) || 'ref';
  base = base.toLowerCase() + (it.y || '');
  if (!/^[\p{L}\p{N}_]/u.test(base)) base = 'ref' + base;
  let key = base, n = 0;
  while (taken(key)) key = base + String.fromCharCode(97 + (n++ % 26)) + (n > 26 ? Math.floor(n / 26) : '');
  return key;
}

// ---- reference files (BibTeX, CSL JSON, RIS) for Mendeley, EndNote, JabRef… users without Zotero ----
// Each source becomes the same small record as a Zotero item (lib 'file'), plus the details a style needs (x).
const REF_EXTS = ['bib', 'json', 'ris'];
const REF_KEY_RE = new RegExp('^' + CITE_KEY_SRC + '$', 'u');
function refItem(o) {
  const a = (o.a || []).filter((n) => n && n.l), eds = (o.eds || []).filter((n) => n && n.l);
  const y = /\d{4}/.exec(String(o.y || ''));
  return {
    k: '', lib: 'file', libId: 0, ck: o.ck && REF_KEY_RE.test(o.ck) ? o.ck : '', t: refClean(o.t), a: a.length ? a : eds, ed: !a.length && eds.length > 0,
    y: y ? y[0] : '', ty: o.ty || 'other', pub: refClean(o.pub || o.publisher || ''),
    x: { pub: refClean(o.pub), eds: a.length ? eds : [], vol: refClean(o.vol), no: refClean(o.no), pp: refClean(o.pp).replace(/\s*[-–]+\s*/g, '–'),
      publisher: refClean(o.publisher), place: refClean(o.place), doi: refClean(o.doi).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, ''), url: refClean(o.url) },
  };
}
function refClean(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim(); }
// LaTeX in BibTeX fields: accents, special letters and commands to plain text.
const REF_ACC = { "'": '́', '`': '̀', '^': '̂', '"': '̈', '~': '̃', '=': '̄', '.': '̇', c: '̧', v: '̌', u: '̆', H: '̋', k: '̨', r: '̊' };
const REF_SPECIAL = { ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı' };
function refTex(s) {
  return String(s || '')
    .replace(/\\([`'^"~=.])\s*(?:\{\\?([A-Za-z])\}|\\?([A-Za-z]))/g, (m, a, b, c) => ((b || c) === 'i' ? 'i' : b || c) + REF_ACC[a])
    .replace(/\\([cvuHkr])(?:\s*\{\\?([A-Za-z])\}|\s+\\?([A-Za-z]))/g, (m, a, b, c) => (b || c) + REF_ACC[a])
    .replace(/\{\\(ss|o|O|ae|AE|oe|OE|aa|AA|l|L|i)\}|\\(ss|o|O|ae|AE|oe|OE|aa|AA|l|L|i)(?![A-Za-z])(?:\{\}|\s)?/g, (m, a, b) => REF_SPECIAL[a || b])
    .replace(/\\([&%$#_{}])/g, '$1').replace(/---/g, '—').replace(/--/g, '–').replace(/``/g, '“').replace(/''/g, '”')
    .replace(/\\(?:url|href)\s*\{([^}]*)\}(?:\s*\{[^}]*\})?/g, '$1')
    .replace(/\\[A-Za-z]+\s*/g, '').replace(/[{}]/g, '').replace(/(^|[^\\])~/g, '$1 ').normalize('NFC');
}
// Split at depth 0 of braces where re matches (re anchored at the position, sticky).
function refSplit(s, re) {
  const out = []; let d = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') d++; else if (c === '}') d--;
    else if (d === 0) { re.lastIndex = i; const m = re.exec(s); if (m && m.index === i) { out.push(s.slice(start, i)); i += m[0].length - 1; start = i + 1; } }
  }
  out.push(s.slice(start));
  return out.map((x) => x.trim()).filter(Boolean);
}
// One BibTeX name: "Last, First", "First von Last", or {Corporate Name}.
function refBibName(s) {
  s = s.trim();
  if (/^\{[^{}]*\}$/.test(s)) return { l: refTex(s) };
  const parts = refSplit(s, /,/y);
  if (parts.length >= 2) return { l: refTex(parts[0]), f: refTex(parts[parts.length - 1]) };
  const w = refSplit(s, /\s+/y);
  if (w.length === 1) return { l: refTex(w[0]) };
  let j = w.findIndex((x, i) => i > 0 && i < w.length - 1 && /^[a-z]/.test(x));
  if (j < 0) j = w.length - 1;
  return { l: refTex(w.slice(j).join(' ')), f: refTex(w.slice(0, j).join(' ')) };
}
function refBibNames(s) { return s ? refSplit(s, /\s+and\s+/iy).filter((x) => !/^others$/i.test(x)).map(refBibName) : []; }
// The fields of one entry: name = {…} | "…" | 2020 | macro, joined with #.
function refBibFields(s, strings) {
  const f = {}; let i = 0;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  while (i < s.length) {
    const m = /^[\s,]*([\w:.+-]+)\s*=\s*/.exec(s.slice(i));
    if (!m) break;
    i += m[0].length;
    let val = '';
    for (;;) {
      ws();
      const c = s[i];
      if (c === '{' || c === '"') {
        let d = 0, k = i;
        if (c === '{') { for (; k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && --d === 0) break; } }
        else { for (k = i + 1; k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}') d--; else if (s[k] === '"' && d === 0) break; } }
        val += s.slice(i + 1, k); i = k + 1;
      } else {
        const w = /^[^\s,#}]+/.exec(s.slice(i));
        if (!w) break;
        const lw = w[0].toLowerCase();
        val += Object.prototype.hasOwnProperty.call(strings, lw) ? strings[lw] : w[0]; i += w[0].length;
      }
      ws();
      if (s[i] === '#') { i++; continue; }
      break;
    }
    f[m[1].toLowerCase()] = val;
  }
  return f;
}
function refParseBib(src) {
  const out = [], strings = {};
  let i = 0;
  while ((i = src.indexOf('@', i)) >= 0) {
    const m = /^@\s*([a-zA-Z]+)\s*([{(])/.exec(src.slice(i, i + 80));
    if (!m) { i++; continue; }
    const type = m[1].toLowerCase(), paren = m[2] === '(';
    const j = i + m[0].length;
    let d = 0, k = j;
    for (; k < src.length; k++) {
      const c = src[k];
      if (c === '{') d++;
      else if (c === '}') { if (d === 0 && !paren) break; d--; }
      else if (c === ')' && d === 0 && paren) break;
    }
    const body = src.slice(j, k); i = k + 1;
    if (type === 'comment' || type === 'preamble') continue;
    if (type === 'string') { Object.assign(strings, refBibFields(body, strings)); continue; }
    const c = body.indexOf(',');
    if (c < 0) continue;
    const f = refBibFields(body.slice(c + 1), strings), t = (n) => refTex(f[n] || '');
    const ty = type === 'article' ? 'article' : ['book', 'booklet', 'mvbook', 'collection'].includes(type) ? 'book'
      : ['inbook', 'incollection', 'inproceedings', 'conference', 'inreference'].includes(type) ? 'chapter'
      : /thesis$/.test(type) ? 'thesis' : ['online', 'electronic', 'www'].includes(type) ? 'web' : ['techreport', 'report'].includes(type) ? 'report' : 'other';
    out.push(refItem({
      ck: body.slice(0, c).trim(), ty, t: t('title'), a: refBibNames(f.author), eds: refBibNames(f.editor),
      y: f.year || f.date || '', pub: t('journal') || t('journaltitle') || t('booktitle') || t('howpublished'),
      vol: t('volume'), no: t('number') || t('issue'), pp: t('pages'),
      publisher: t('publisher') || t('school') || t('institution') || t('organization'), place: t('address') || t('location'),
      doi: t('doi'), url: t('url'),
    }));
  }
  return out;
}
// CSL JSON (Zotero, Mendeley, Pandoc): an array of items, or { items: [...] }.
function refParseCsl(src) {
  let j = JSON.parse(src);
  if (j && !Array.isArray(j)) j = Array.isArray(j.items) ? j.items : [j];
  const names = (arr) => (Array.isArray(arr) ? arr : []).map((n) => n && n.family ? { l: (n['non-dropping-particle'] ? n['non-dropping-particle'] + ' ' : '') + n.family, f: n.given || '' } : { l: (n && (n.literal || n.given)) || '' });
  const year = (d) => !d ? '' : d['date-parts'] && d['date-parts'][0] ? String(d['date-parts'][0][0] || '') : String(d.raw || d.literal || d.season || '');
  return (j || []).filter((o) => o && typeof o === 'object').map((o) => {
    const type = String(o.type || '');
    const ty = /^article/.test(type) ? 'article' : type === 'book' ? 'book' : ['chapter', 'paper-conference', 'entry-encyclopedia', 'entry-dictionary', 'entry'].includes(type) ? 'chapter'
      : type === 'thesis' ? 'thesis' : ['webpage', 'post', 'post-weblog'].includes(type) ? 'web' : type === 'report' ? 'report' : 'other';
    return refItem({
      ck: o['citation-key'] || o.citationKey || (typeof o.id === 'string' ? o.id : ''), ty, t: o.title, a: names(o.author), eds: names(o.editor),
      y: year(o.issued), pub: o['container-title'], vol: o.volume, no: o.issue || o.number, pp: o.page,
      publisher: o.publisher, place: o['publisher-place'], doi: o.DOI || o.doi, url: o.URL || o.url,
    });
  });
}
// RIS (EndNote, Mendeley, RefWorks, most databases): "TY  - JOUR" … "ER  -".
function refParseRis(src) {
  const out = [];
  let cur = null, last = '';
  const done = () => {
    const g = (...tags) => { for (const t of tags) if (cur[t] && cur[t][0]) return cur[t][0]; return ''; };
    const all = (...tags) => tags.reduce((a, t) => a.concat(cur[t] || []), []);
    const name = (v) => { const k = v.indexOf(','); return k > 0 ? { l: v.slice(0, k).trim(), f: v.slice(k + 1).replace(/,.*$/, '').trim() } : { l: v.trim() }; };
    const type = g('TY');
    const ty = ['JOUR', 'JFULL', 'MGZN', 'NEWS', 'EJOUR', 'INPR'].includes(type) ? 'article' : ['BOOK', 'EBOOK', 'EDBOOK', 'WHOLE'].includes(type) ? 'book'
      : ['CHAP', 'ECHAP', 'CONF', 'CPAPER'].includes(type) ? 'chapter' : type === 'THES' ? 'thesis' : ['ELEC', 'WEB', 'BLOG'].includes(type) ? 'web' : type === 'RPRT' ? 'report' : 'other';
    const sp = g('SP'), ep = g('EP');
    const id = g('ID');
    out.push(refItem({
      ck: /\p{L}/u.test(id) ? id : '', ty, t: ty === 'book' ? g('TI', 'T1', 'BT', 'CT') : g('TI', 'T1', 'CT'),
      a: all('AU', 'A1').map(name), eds: all('ED').concat(ty === 'chapter' ? all('A2') : []).map(name),
      y: g('PY', 'Y1', 'DA'), pub: ty === 'article' ? g('JF', 'T2', 'JO', 'JA') : ty === 'book' ? g('T2') : g('T2', 'BT', 'JF', 'JO'),
      vol: g('VL'), no: g('IS', 'M1'), pp: sp + (ep && ep !== sp ? '–' + ep : ''), publisher: g('PB'), place: g('CY', 'PP'), doi: g('DO'), url: g('UR', 'L2'),
    }));
    cur = null;
  };
  for (const line of String(src).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9])\s{1,2}-(?:\s(.*))?$/.exec(line);
    if (!m) { if (cur && last && line.trim()) { const a = cur[last]; a[a.length - 1] += ' ' + line.trim(); } continue; }
    const tag = m[1], v = (m[2] || '').trim();
    if (tag === 'TY') { if (cur) done(); cur = { TY: [v] }; last = ''; continue; }
    if (!cur) continue;
    if (tag === 'ER') { done(); continue; }
    (cur[tag] = cur[tag] || []).push(v); last = tag;
  }
  if (cur) done();
  return out;
}
// Read a reference file: items with a citation key each (made from name + year where the file has none).
function refParse(name, text) {
  const ext = String(name).split('.').pop().toLowerCase();
  const items = ext === 'bib' ? refParseBib(text) : ext === 'json' ? refParseCsl(text) : ext === 'ris' ? refParseRis(text) : null;
  if (!items) throw new Error('Not a .bib, .json or .ris file.');
  const seen = new Set(), out = [];
  for (const it of items) if (it.ck && !seen.has(it.ck)) { seen.add(it.ck); out.push(it); }   // a repeated key: the first one counts
  for (const it of items) if (!it.ck) { it.ck = citeMakeKey(it, (k) => seen.has(k)); seen.add(it.ck); out.push(it); }
  for (const it of out) it.k = it.ck;
  return out;
}
// ---- formatting a source from a file in a style (Zotero formats its own sources) ----
// The common families: author-date (APA, Harvard, Chicago, ASA), MLA, footnotes (Chicago notes), numbered (IEEE, AMA, Vancouver, Nature).
function refFamily(style) {
  const s = String(style || '').toLowerCase();
  if (citeIsNoteStyle(s)) return 'note';
  if (/ieee/.test(s)) return 'ieee';
  if (/vancouver|medical|nature|numeric|bmj|lancet|plos|nlm|american-chemical/.test(s)) return 'num';
  if (/modern-language|^mla/.test(s)) return 'mla';
  if (/harvard|cite-them-right/.test(s)) return 'harvard';
  if (/chicago|sociological|turabian|^asa/.test(s)) return 'chicago';
  return 'apa';
}
// Markdown without the formatting (for the citation as text).
function refPlain(md) { return String(md || '').replace(/\\([*_\\[\]])|\*/g, (m, c) => c || ''); }
// { cit, bib } as markdown (titles in *italics*). Numbered styles give (1) / [1]; the book renumbers them.
function refFormat(it, style) {
  const fam = refFamily(style), x = it.x || {}, A = it.a || [], ty = it.ty, eds = x.eds || [];
  const md = (s) => String(s || '').replace(/([*_\\[\]])/g, '\\$1');
  const ital = (s) => (s ? '*' + md(s) + '*' : '');
  const stop = (s) => (!s ? '' : /[.?!]\**[”’]?$/.test(s) ? s : s + '.');
  const list = (arr, sep, two, last) => (arr.length < 2 ? arr[0] || '' : arr.length === 2 ? arr[0] + two + arr[1] : arr.slice(0, -1).join(sep) + last + arr[arr.length - 1]);
  const ini = (f, dot) => String(f || '').split(/[\s.]+/).filter(Boolean).map((w) => w.split('-').map((p) => (p ? p[0].toUpperCase() + (dot === false ? '' : '.') : '')).join('-')).join(dot === false ? '' : ' ');
  const y = it.y || 'n.d.', title = it.t || 'Untitled', pub = x.pub || '', pp = x.pp || '';
  const shortT = title.split(/\s+/).slice(0, 4).join(' ');
  const lead = (and, etal, last) => (!A.length ? null : A.length === 1 ? A[0].l : A.length === 2 ? A[0].l + and + A[1].l : A.length < (etal || 3) ? list(A.map((n) => n.l), ', ', and, last || ',' + and) : A[0].l + ' et al.');
  const pubPlace = (sep) => [x.place, x.publisher].filter(Boolean).join(sep || ': ');
  const link = x.doi ? 'https://doi.org/' + x.doi : x.url || '';
  const q = (s, p) => '“' + md(s) + (p && !/[.?!]$/.test(s) ? p : '') + '”';   // "Title." with the punctuation inside the quotes
  const full = (n) => (n.f ? n.f + ' ' : '') + n.l;
  const tidy = (s) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/,\s*\./g, '.').replace(/\.\.+/g, '.').replace(/\(\s*\)/g, '').trim();
  let cit = '', bib = '';
  if (fam === 'apa') {
    const au = list(A.map((n) => (n.f ? n.l + ', ' + ini(n.f) : n.l)), ', ', ', & ', ', & ') + (it.ed ? (A.length > 1 ? ' (Eds.)' : ' (Ed.)') : '');
    const auD = au && !/\.$/.test(au) ? au + '.' : au;
    const edl = list(eds.map((n) => (n.f ? ini(n.f) + ' ' : '') + n.l), ', ', ' & ', ', & ');
    let T, R;
    if (ty === 'article') { T = stop(md(title)); R = pub ? ital(pub) + (x.vol ? ', ' + ital(x.vol) : '') + (x.no ? '(' + md(x.no) + ')' : '') + (pp ? ', ' + pp : '') + '.' : ''; }
    else if (ty === 'chapter') { T = stop(md(title)); R = 'In ' + (edl ? edl + (eds.length > 1 ? ' (Eds.), ' : ' (Ed.), ') : '') + ital(pub || 'Untitled') + (pp ? ' (pp. ' + pp + ')' : '') + '.' + (x.publisher ? ' ' + stop(md(x.publisher)) : ''); }
    else { T = stop(ital(title)); R = x.publisher ? stop(md(x.publisher)) : pub ? stop(md(pub)) : ''; }
    bib = (au ? auD + ' (' + y + '). ' + T : T + ' (' + y + ').') + ' ' + R + (link ? ' ' + link : '');
    cit = '(' + (lead(' & ') || (ty === 'book' ? ital(shortT) : q(shortT))) + ', ' + y + ')';
  } else if (fam === 'harvard') {
    const au = (A.length > 3 ? [A[0]] : A).map((n) => (n.f ? n.l + ', ' + ini(n.f) : n.l));
    const auS = list(au, ', ', ' and ', ' and ') + (A.length > 3 ? ' et al.' : '') + (it.ed ? (A.length > 1 ? ' (eds)' : ' (ed.)') : '');
    const head = (auS || ital(title)) + ' (' + y + ') ';
    const avail = link ? ' Available at: ' + link + '.' : '';
    if (ty === 'article') bib = head + '‘' + md(title) + '’, ' + [ital(pub), (x.vol ? md(x.vol) : '') + (x.no ? '(' + md(x.no) + ')' : ''), pp ? (pp.includes('–') ? 'pp. ' : 'p. ') + pp : ''].filter(Boolean).join(', ') + '.' + avail;
    else if (ty === 'chapter') bib = head + '‘' + md(title) + '’, in ' + (eds.length ? list(eds.map((n) => (n.f ? n.l + ', ' + ini(n.f) : n.l)), ', ', ' and ', ' and ') + (eds.length > 1 ? ' (eds) ' : ' (ed.) ') : '') + ital(pub || 'Untitled') + '. ' + (pubPlace() ? md(pubPlace()) + ', ' : '') + (pp ? 'pp. ' + pp : '') + '.' + avail;
    else bib = head + (auS ? ital(title) + '. ' : '') + (pubPlace() ? md(pubPlace()) + '.' : '') + avail;
    cit = '(' + (lead(' and ', 4, ' and ') || ital(shortT)) + ', ' + y + ')';
  } else if (fam === 'mla') {
    const au = !A.length ? '' : A.length === 1 ? (A[0].f ? A[0].l + ', ' + A[0].f : A[0].l) : A.length === 2 ? (A[0].f ? A[0].l + ', ' + A[0].f : A[0].l) + ', and ' + full(A[1]) : (A[0].f ? A[0].l + ', ' + A[0].f : A[0].l) + ', et al.';
    const head = au ? stop(md(au) + (it.ed ? (A.length > 1 ? ', editors' : ', editor') : '')) + ' ' : '';
    const ppS = pp ? (pp.includes('–') ? 'pp. ' : 'p. ') + pp : '';
    const lk = x.doi ? 'https://doi.org/' + x.doi : x.url ? x.url.replace(/^https?:\/\//, '') : '';
    if (ty === 'article') bib = head + q(title, '.') + ' ' + [ital(pub), x.vol ? 'vol. ' + md(x.vol) : '', x.no ? 'no. ' + md(x.no) : '', y, ppS, lk].filter(Boolean).join(', ') + '.';
    else if (ty === 'chapter') bib = head + q(title, '.') + ' ' + [ital(pub || 'Untitled'), eds.length ? 'edited by ' + list(eds.map(full), ', ', ' and ', ', and ') : '', md(x.publisher), y, ppS].filter(Boolean).join(', ') + '.';
    else bib = head + stop(ital(title)) + ' ' + [md(x.publisher || pub), y, lk].filter(Boolean).join(', ') + '.';
    cit = '(' + (lead(' and ') || (ty === 'book' ? ital(shortT) : q(shortT))) + ')';
  } else if (fam === 'chicago' || fam === 'note') {
    const inv = A.map((n, i) => (i === 0 && n.f ? n.l + ', ' + n.f : full(n)));
    const au = stop(md(list(inv, ', ', inv.length === 2 && A[0].f ? ', and ' : ' and ', ', and ')) + (it.ed ? (A.length > 1 ? ', eds' : ', ed') : ''));
    const edl = list(eds.map(full), ', ', ' and ', ', and ');
    const lk = link ? ' ' + link + '.' : '';
    if (fam === 'chicago') {
      let T, R;
      if (ty === 'article') { T = q(title, '.'); R = ital(pub) + (x.vol ? ' ' + md(x.vol) : '') + (x.no ? ' (' + md(x.no) + ')' : '') + (pp ? ': ' + pp : '') + '.'; }
      else if (ty === 'chapter') { T = q(title, '.'); R = 'In ' + ital(pub || 'Untitled') + (edl ? ', edited by ' + md(edl) : '') + (pp ? ', ' + pp : '') + '. ' + (pubPlace() ? md(pubPlace()) + '.' : ''); }
      else { T = stop(ital(title)); R = pubPlace() ? md(pubPlace()) + '.' : ''; }
      bib = (A.length ? au + ' ' + y + '. ' + T : stop(T) + ' ' + y + '.') + ' ' + R + lk;
      cit = '(' + (lead(' and ', 4) || ital(shortT)) + ' ' + y + ')';
    } else {
      const head = A.length ? au + ' ' : '';
      const pubY = [pubPlace(), y].filter(Boolean).join(', ');
      if (ty === 'article') bib = head + q(title, '.') + ' ' + ital(pub) + (x.vol ? ' ' + md(x.vol) : '') + (x.no ? ', no. ' + md(x.no) : '') + ' (' + y + ')' + (pp ? ': ' + pp : '') + '.' + lk;
      else if (ty === 'chapter') bib = head + q(title, '.') + ' In ' + ital(pub || 'Untitled') + (edl ? ', edited by ' + md(edl) : '') + (pp ? ', ' + pp : '') + '. ' + md(pubY) + '.' + lk;
      else bib = head + stop(ital(title)) + ' ' + md(pubY) + '.' + lk;
      // The note: First Last, “Title,” Journal 3, no. 2 (2020): 1–10.
      const who = A.length > 3 ? full(A[0]) + ' et al.' : list(A.map(full), ', ', ' and ', ', and ');
      const nh = who ? md(who) + (it.ed ? (A.length > 1 ? ', eds.' : ', ed.') : '') + ', ' : '';
      if (ty === 'article') cit = nh + q(title, ',') + ' ' + ital(pub) + (x.vol ? ' ' + md(x.vol) : '') + (x.no ? ', no. ' + md(x.no) : '') + ' (' + y + ')' + (pp ? ': ' + pp : '') + '.';
      else if (ty === 'chapter') cit = nh + q(title, ',') + ' in ' + ital(pub || 'Untitled') + (edl ? ', ed. ' + md(edl) : '') + ' (' + md(pubY) + ')' + (pp ? ', ' + pp : '') + '.';
      else cit = nh + ital(title) + ' (' + md(pubY) + ').';
    }
  } else if (fam === 'ieee') {
    const au = A.length > 6 ? (A[0].f ? ini(A[0].f) + ' ' : '') + A[0].l + ' et al.' : list(A.map((n) => (n.f ? ini(n.f) + ' ' : '') + n.l), ', ', ' and ', ', and ');
    const head = au ? md(au) + (it.ed ? (A.length > 1 ? ', Eds.' : ', Ed.') : '') + ', ' : '';
    if (ty === 'article') bib = head + q(title, ',') + ' ' + [ital(pub), x.vol ? 'vol. ' + md(x.vol) : '', x.no ? 'no. ' + md(x.no) : '', pp ? (pp.includes('–') ? 'pp. ' : 'p. ') + pp : '', y, x.doi ? 'doi: ' + md(x.doi) : ''].filter(Boolean).join(', ') + '.';
    else if (ty === 'chapter') bib = head + q(title, ',') + ' in ' + [ital(pub || 'Untitled') + (eds.length ? ', ' + md(list(eds.map((n) => (n.f ? ini(n.f) + ' ' : '') + n.l), ', ', ' and ', ', and ')) + (eds.length > 1 ? ', Eds.' : ', Ed.') : ''), md(pubPlace()), y, pp ? 'pp. ' + pp : ''].filter(Boolean).join(', ') + '.';
    else bib = head + ital(title) + '. ' + [md(pubPlace()), y].filter(Boolean).join(', ') + '.' + (link ? ' [Online]. Available: ' + link : '');
    cit = '[1]';
  } else {
    const au = (A.length > 6 ? A.slice(0, 3) : A).map((n) => n.l + (n.f ? ' ' + ini(n.f, false) : '')).join(', ') + (A.length > 6 ? ', et al' : '') + (it.ed ? ', eds' : '');
    const head = au ? stop(md(au)) + ' ' : '';
    if (ty === 'article') bib = head + stop(md(title)) + ' ' + (pub ? stop(ital(pub)) + ' ' : '') + y + (x.vol ? ';' + md(x.vol) : '') + (x.no ? '(' + md(x.no) + ')' : '') + (pp ? ':' + pp : '') + '.' + (x.doi ? ' doi:' + md(x.doi) : '');
    else if (ty === 'chapter') bib = head + stop(md(title)) + ' In: ' + (eds.length ? md(eds.map((n) => n.l + (n.f ? ' ' + ini(n.f, false) : '')).join(', ')) + (eds.length > 1 ? ', eds. ' : ', ed. ') : '') + stop(ital(pub || 'Untitled')) + ' ' + [md(x.publisher), y].filter(Boolean).join('; ') + (pp ? ':' + pp : '') + '.';
    else bib = head + stop(ital(title)) + ' ' + [md(x.publisher || pub), y].filter(Boolean).join('; ') + '.' + (link ? ' ' + link : '');
    cit = '(1)';
  }
  return { cit: tidy(cit), bib: tidy(bib) };
}

// ---------------------------------------------------------------------------------------------
// Compile / export: chapters -> Word, PDF, ePub, Markdown, plain text. No libraries: a small zip writer,
// hand-written .docx / .epub parts, and one HTML page for PDF. Direction is decided per paragraph
// (Hebrew text is right-to-left, English left-to-right).
// ---------------------------------------------------------------------------------------------
const EX_FORMATS = { docx: 'Word (.docx)', pdf: 'PDF', epub: 'ePub', md: 'Markdown (.md)', txt: 'Plain text (.txt)' };
const EX_RTL_CH = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/, EX_LAT_CH = /[A-Za-z\u00C0-\u024F\u0400-\u04FF]/;
// eslint-disable-next-line no-control-regex -- strips characters that are invalid in XML
const exEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
function exIsRtl(s) {
  let h = 0, l = 0;
  for (const ch of String(s)) { if (EX_RTL_CH.test(ch)) h++; else if (EX_LAT_CH.test(ch)) l++; }
  return h > l;
}
const exRunsText = (runs) => runs.map((r) => r.text).join('');

// Links, images, highlights and the like are flattened to their text; bold and italic are kept as runs.
function exFlatten(s) {
  return String(s)
    .replace(/!\[\[[^\]]*\]\]/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]#|]*)(?:#[^\]]*)?\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/==([^=]+)==/g, '$1').replace(/~~([^~]+)~~/g, '$1').replace(/`([^`]+)`/g, '$1')
    .replace(/\^\[[^\]]*\]/g, '').replace(/ \^[A-Za-z0-9-]+$/, '');
}
function exInline(src) {
  const s = exFlatten(src).replace(/\\\*/g, '').replace(/\\_/g, '');
  const runs = [], isW = (c) => /[\p{L}\p{N}]/u.test(c);
  let b = false, i = false, buf = '';
  const flush = () => { if (buf) { runs.push({ text: buf.replace(//g, '*').replace(//g, '_'), b, i }); buf = ''; } };
  for (let k = 0; k < s.length;) {
    const ch = s[k];
    if (ch === '*' || ch === '_') {
      let n = 1; while (s[k + n] === ch && n < 3) n++;
      const prev = s[k - 1] || ' ', next = s[k + n] || ' ';
      const active = n >= 3 ? (b && i) : n === 2 ? b : i;
      const opening = !active && !/\s/.test(next) && (ch === '*' || !isW(prev));
      const closing = active && !/\s/.test(prev) && (ch === '*' || !isW(next));
      if (opening || closing) { flush(); if (n >= 2) b = !b; if (n === 1 || n === 3) i = !i; k += n; continue; }
      buf += s.slice(k, k + n); k += n; continue;
    }
    buf += ch; k++;
  }
  flush();
  return runs;
}
// Front matter and %%comments%% never reach the book.
function exStrip(text) {
  return String(text).replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/==([^=\n][\s\S]*?)==%%💬[\s\S]*?%%/g, '$1').replace(/^[ \t]*%%[\s\S]*?%%[ \t]*\n/gm, '').replace(/%%[\s\S]*?%%/g, '').replace(/<!--[\s\S]*?-->/g, '');
}
// Markdown -> blocks: {t:'h'|'p'|'quote'|'li'|'hr', runs, rtl}. Lines of one paragraph are joined with a space.
function exBlocks(md) {
  const out = [];
  let para = [], quote = [], inCode = false;
  const mk = (t, text, extra) => Object.assign({ t, runs: exInline(text), rtl: exIsRtl(text) }, extra || {});
  const flush = () => {
    if (para.length) { const t = para.join(' ').trim(); if (t) out.push(mk('p', t)); para = []; }
    if (quote.length) { const t = quote.join(' ').trim(); if (t) out.push(mk('quote', t)); quote = []; }
  };
  for (const raw of exStrip(md).split('\n')) {
    const ln = raw.replace(/\s+$/, '');
    if (/^```/.test(ln)) { flush(); inCode = !inCode; continue; }
    if (inCode) { if (ln.trim()) out.push({ t: 'p', runs: [{ text: ln, b: false, i: false }], rtl: exIsRtl(ln) }); continue; }
    if (!ln.trim()) { flush(); continue; }
    let m;
    if ((m = /^(#{1,6})\s+(.*?)(?:\s+#+)?$/.exec(ln))) { flush(); out.push(mk('h', m[2], { level: m[1].length })); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(ln)) { flush(); out.push({ t: 'hr' }); continue; }
    if ((m = /^>\s?(.*)$/.exec(ln))) { if (para.length) flush(); quote.push(m[1]); continue; }
    if ((m = /^\s*(?:([-*+])|(\d+)[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(ln))) { flush(); out.push(mk('li', m[3], { ordered: !!m[2], n: m[2] ? parseInt(m[2], 10) : 0 })); continue; }
    if (quote.length) flush();
    para.push(ln.trim());
  }
  flush();
  return out;
}
// One chapter: the first level-1 heading is its title (otherwise the file name); other level-1 headings become level 2.
function exChapter(name, text) {
  const blocks = exBlocks(text);
  let title = name;
  const first = blocks.findIndex((b) => b.t !== 'hr');
  if (first >= 0 && blocks[first].t === 'h' && blocks[first].level === 1) { title = exRunsText(blocks[first].runs).trim() || name; blocks.splice(first, 1); }
  for (const b of blocks) if (b.t === 'h') b.level = Math.min(4, Math.max(2, b.level));
  return { title, blocks, rtl: exIsRtl(title + ' ' + blocks.map((b) => b.runs ? exRunsText(b.runs) : '').join(' ').slice(0, 4000)) };
}
// Notepad comments and tasks for one chapter, as small paragraphs at the end of it.
function exNotes(entries, opt) {
  const cut = (s) => { const w = String(s).trim().split(/\s+/); return w.length > 14 ? w.slice(0, 14).join(' ') + '…' : w.join(' '); };
  const rows = entries.filter((e) => (e.kind === 'comment' ? opt.comments : opt.tasks));
  if (!rows.length) return [];
  const out = [{ t: 'h', level: 2, runs: [{ text: 'Notes', b: false, i: false }], rtl: false, note: true }];
  for (const e of rows) {
    const mark = e.kind === 'task' ? '☐ ' : e.kind === 'done' ? '☑ ' : '• ';
    const body = (e.text || '').replace(/\n+/g, ' ').trim();
    const text = mark + '“' + cut(e.passage) + '”' + (body ? ' — ' + body : '');
    out.push({ t: 'p', runs: [{ text, b: false, i: false }], rtl: exIsRtl(e.passage + ' ' + body), note: true });
  }
  return out;
}

// ---- zip (store only) ----
const EX_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function exCrc(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = EX_CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function exZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = exCrc(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

// ---- Word (.docx) ----
function exDocx(book) {
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const FONT = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>';
  // Live Zotero citations: a Word field whose code Zotero's add-on reads (ADDIN ZOTERO_ITEM ...), showing the formatted text.
  const fieldRuns = (instr, inner) => '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ' + exEsc(instr) + ' </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' + inner + '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
  // Footnotes: a reference in the text, the note itself in word/footnotes.xml (ids from 1; Word numbers them).
  const fnXml = [];
  let noteIndex = 0;   // while writing a footnote: its number (Zotero's noteIndex for a citation inside it)
  const footRef = (id) => {
    const nt = book.notes && book.notes[id];
    if (!nt) return '';
    const wid = fnXml.length + 1, outer = noteIndex;
    noteIndex = wid;
    const b = { runs: exInline(exNoFn(nt.md)), rtl: exIsRtl(nt.md) };
    fnXml.push('<w:footnote w:id="' + wid + '"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/>' + (b.rtl ? '<w:bidi/>' : '') + '</w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>' + b.runs.map((r) => run(r, b.rtl, false)).join('') + '</w:p></w:footnote>');
    noteIndex = outer;
    return '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="' + wid + '"/></w:r>';
  };
  const run = (r, rtl, small) => {
    if (!/[\uE120\uE130]/.test(r.text)) return run1(r, rtl, small);
    return r.text.split(/(\uE120\d+\uE121|\uE130\d+\uE131)/).map((seg) => {
      let m = /^\uE130(\d+)\uE131$/.exec(seg);
      if (m) return footRef(+m[1]);
      m = /^\uE120(\d+)\uE121$/.exec(seg);
      const fd = m && book.fields ? book.fields[+m[1]] : null;
      if (fd) {
        const json = Object.assign({}, fd.json, { properties: Object.assign({}, fd.json.properties, { noteIndex }) });
        return fieldRuns('ADDIN ZOTERO_ITEM CSL_CITATION ' + JSON.stringify(json), run1(Object.assign({}, r, { text: fd.text }), rtl, small));
      }
      return seg && !m ? run1(Object.assign({}, r, { text: seg }), rtl, small) : '';
    }).join('');
  };
  const run1 = (r, rtl, small) => {
    const pr = (r.b ? '<w:b/><w:bCs/>' : '') + (r.i ? '<w:i/><w:iCs/>' : '') + (small ? '<w:color w:val="666666"/><w:sz w:val="20"/><w:szCs w:val="20"/>' : '') + (rtl ? '<w:rtl/>' : '');
    return '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + exEsc(r.text) + '</w:t></w:r>';
  };
  const para = (b, o) => {
    o = o || {};
    const ppr = (o.style ? '<w:pStyle w:val="' + o.style + '"/>' : '') + (o.keepNext ? '<w:keepNext/>' : '') + (o.pageBreak ? '<w:pageBreakBefore/>' : '') + (b.rtl ? '<w:bidi/>' : '') +
      (o.spacing || '') + (o.ind || '') + (o.jc ? '<w:jc w:val="' + o.jc + '"/>' : '');
    return '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + (o.pre || '') + (o.prefix ? run({ text: o.prefix }, b.rtl, b.note) : '') + b.runs.map((r) => run(r, b.rtl, b.note)).join('') + (o.post || '') + '</w:p>';
  };
  const body = [];
  const plain = (text, o) => para({ runs: [{ text, b: false, i: false }], rtl: exIsRtl(text) }, o);
  if (book.titlePage) {
    body.push(plain(book.title, { style: 'Title', jc: 'center', spacing: '<w:spacing w:before="3600" w:after="240"/>' }));
    if (book.author) body.push(plain(book.author, { jc: 'center' }));
  }
  book.chapters.forEach((ch, ci) => {
    body.push(para({ runs: [{ text: ch.title, b: false, i: false }], rtl: exIsRtl(ch.title) }, { style: 'Heading1', pageBreak: true, jc: 'center' }));
    let first = true;
    for (const b of ch.blocks) {
      if (b.t === 'h') { body.push(para(b, { style: 'Heading' + Math.min(3, b.level), keepNext: true })); first = true; }
      else if (b.t === 'hr') { body.push(plain('* * *', { jc: 'center', spacing: '<w:spacing w:before="240" w:after="240"/>' })); first = true; }
      else if (b.t === 'quote') { body.push(para(b, { ind: '<w:ind w:start="720" w:end="720"/>', spacing: '<w:spacing w:after="160" w:line="360" w:lineRule="auto"/>' })); first = false; }
      else if (b.t === 'li') { body.push(para(b, { prefix: b.ordered ? b.n + '. ' : '• ', ind: '<w:ind w:start="720" w:hanging="360"/>', spacing: '<w:spacing w:after="60" w:line="360" w:lineRule="auto"/>' })); first = false; }
      else if (b.ref && ch.bibField) {
        const bi = ch.blocks.indexOf(b), last = ch.blocks.length - 1;
        body.push(para(b, { ind: '<w:ind w:start="720" w:hanging="720"/>', spacing: '<w:spacing w:after="120" w:line="360" w:lineRule="auto"/>',
          pre: bi === 0 ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ADDIN ZOTERO_BIBL {"uncited":[],"omitted":[],"custom":[]} CSL_BIBLIOGRAPHY </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : '',
          post: bi === last ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : '' }));
      }
      else if (b.ref) { body.push(para(b, { ind: '<w:ind w:start="720" w:hanging="720"/>', spacing: '<w:spacing w:after="120" w:line="360" w:lineRule="auto"/>' })); }
      else if (b.note) { body.push(para(b, { spacing: '<w:spacing w:after="80"/>' })); }
      else { body.push(para(b, { spacing: '<w:spacing w:after="0" w:line="360" w:lineRule="auto"/>', ind: first ? '' : '<w:ind w:firstLine="360"/>' })); first = false; }
    }
  });
  const pn = book.pageNumbers;
  const sect = '<w:sectPr>' + (pn ? '<w:footerReference w:type="default" r:id="rId2"/>' : '') + '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>' + (pn && book.titlePage ? '<w:titlePg/>' : '') + '</w:sectPr>';
  // Zotero's document preferences (style, fields), kept where its Word add-on looks: custom properties ZOTERO_PREF_1, _2, … (255 characters each).
  let zprefs = null;
  if (book.fields) {
    const sid = /^https?:/.test(book.zoteroStyle) ? book.zoteroStyle : 'http://www.zotero.org/styles/' + book.zoteroStyle;
    const data = '<data data-version="3" zotero-version="7.0"><session id="' + Math.random().toString(36).slice(2, 10) + '"/><style id="' + exEsc(sid) + '" hasBibliography="1" bibliographyStyleHasBeenSet="0"/><prefs><pref name="fieldType" value="Field"/>' + (book.noteStyle ? '<pref name="noteType" value="1"/>' : '') + '</prefs></data>';
    const chunks = data.match(/[\s\S]{1,255}/g);
    zprefs = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
      chunks.map((c, i) => '<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="' + (i + 2) + '" name="ZOTERO_PREF_' + (i + 1) + '"><vt:lpwstr>' + exEsc(c) + '</vt:lpwstr></property>').join('') + '</Properties>';
  }
  const footer = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ' + NS + '><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>';
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + body.join('') + sect + '</w:body></w:document>';
  const st = (id, name, ppr, rpr, extra) => '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' + (extra || '') + '<w:qFormat/><w:pPr>' + ppr + '</w:pPr><w:rPr>' + rpr + '</w:rPr></w:style>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + NS + '><w:docDefaults><w:rPrDefault><w:rPr>' + FONT + '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="' + book.lang + '" w:bidi="he-IL"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    st('Title', 'Title', '<w:spacing w:before="0" w:after="240"/><w:jc w:val="center"/>', '<w:b/><w:bCs/><w:sz w:val="56"/><w:szCs w:val="56"/>') +
    st('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="480" w:after="360"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>', '<w:b/><w:bCs/><w:sz w:val="36"/><w:szCs w:val="36"/>') +
    st('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="360" w:after="160"/><w:outlineLvl w:val="1"/>', '<w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/>') +
    st('Heading3', 'heading 3', '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="2"/>', '<w:b/><w:bCs/><w:i/><w:iCs/><w:sz w:val="24"/><w:szCs w:val="24"/>') +
    st('FootnoteText', 'footnote text', '<w:spacing w:after="40" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="20"/><w:szCs w:val="20"/>') +
    '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>' +
    '</w:styles>';
  return exZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' + (pn ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' + (fnXml.length ? '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>' : '') + (zprefs ? '<Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/>' : '') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' + (zprefs ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/>' : '') + '</Relationships>' },
    { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + exEsc(book.title) + '</dc:title><dc:creator>' + exEsc(book.author || '') + '</dc:creator></cp:coreProperties>' },
    { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' + (pn ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : '') + (fnXml.length ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>' : '') + '</Relationships>' },
    { name: 'word/document.xml', data: doc },
    { name: 'word/styles.xml', data: styles },
    ...(pn ? [{ name: 'word/footer1.xml', data: footer }] : []),
    ...(zprefs ? [{ name: 'docProps/custom.xml', data: zprefs }] : []),
    ...(fnXml.length ? [{ name: 'word/footnotes.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes ' + NS + '><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>' + fnXml.join('') + '</w:footnotes>' }] : []),
  ]);
}

// ---- footnotes ----
// A footnote in the compiled text is a marker U+E130 id U+E131; its text is book.notes[id].md (markdown).
const FN_RE = /(\d+)/g;
const exNoFn = (s) => String(s).replace(FN_RE, '');
// Markdown footnotes (^[inline] and [^id] with "[^id]: text" lines) turned into markers; their texts go into notes.
function exFootnotes(md, notes) {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n'), defs = new Map(), keep = [];
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (/^\s*(```|~~~)/.test(ln)) { fence = !fence; keep.push(ln); continue; }
    const m = fence ? null : /^\[\^([^\]\s]+)\]:\s?(.*)$/.exec(ln);
    if (m) { let body = m[2]; while (i + 1 < lines.length && /^( {2,}|\t)\S/.test(lines[i + 1])) body += ' ' + lines[++i].trim(); defs.set(m[1], body.trim()); continue; }
    keep.push(ln);
  }
  const mark = (t) => { notes.push({ md: t }); return '' + (notes.length - 1) + ''; };
  return keep.join('\n')
    .replace(/\^\[((?:[^[\]\n]|\[[^\]\n]*\])*)\]/g, (_, t) => mark(t.trim()))
    .replace(/\[\^([^\]\s]+)\](?!:)/g, (m0, id) => (defs.has(id) ? mark(defs.get(id)) : m0));
}
// Numbers footnote markers in reading order and remembers which ones a chapter used (for notes at its end).
function exFnCtx(book) { return { book, n: 0, list: [] }; }
function exFnTake(ctx, id) { ctx.n++; ctx.list.push({ n: ctx.n, id }); return ctx.n; }
function exNotesHtml(ctx) {
  if (!ctx || !ctx.list.length) return '';
  const items = ctx.list.map((x) => { const nt = ctx.book.notes[x.id]; return '<li value="' + x.n + '">' + exRunsHtml(exInline(exNoFn(nt ? nt.md : ''))) + '</li>'; }).join('');
  ctx.list = [];
  return '<div class="notes"><p class="notes-h">' + (ctx.book.rtl ? 'הערות' : 'Notes') + '</p><ol>' + items + '</ol></div>';
}
// Is this a footnote style (citations go in footnotes)? Zotero does not say, so go by the style's name.
function citeIsNoteStyle(style) { return /(^|-)notes?(-|$)/.test(String(style)) || ['oscola', 'modern-humanities-research-association', 'mhra'].includes(String(style)); }

// ---- HTML (for PDF and ePub) ----
const exRunsHtml = (runs, ctx) => runs.map((r) => { let t = exEsc(r.text).replace(FN_RE, (_, id) => (ctx ? '<sup class="fnref">' + exFnTake(ctx, +id) + '</sup>' : '')); if (r.b) t = '<strong>' + t + '</strong>'; if (r.i) t = '<em>' + t + '</em>'; return t; }).join('');
function exBlocksHtml(blocks, ctx) {
  let h = '', list = null, first = true;
  const close = () => { if (list) { h += '</' + list + '>'; list = null; } };
  for (const b of blocks) {
    const dir = b.rtl ? 'rtl' : 'ltr';
    if (b.t === 'li') { const tag = b.ordered ? 'ol' : 'ul'; if (list !== tag) { close(); h += '<' + tag + ' dir="' + dir + '">'; list = tag; } h += '<li>' + exRunsHtml(b.runs, ctx) + '</li>'; first = false; continue; }
    close();
    if (b.t === 'h') { const lv = Math.min(6, Math.max(2, b.level)); h += '<h' + lv + ' dir="' + dir + '">' + exRunsHtml(b.runs, ctx) + '</h' + lv + '>'; first = true; }
    else if (b.t === 'hr') { h += '<p class="scene">* * *</p>'; first = true; }
    else if (b.t === 'quote') { h += '<blockquote dir="' + dir + '"><p>' + exRunsHtml(b.runs, ctx) + '</p></blockquote>'; first = false; }
    else if (b.ref) h += '<p dir="' + dir + '" class="ref">' + exRunsHtml(b.runs, ctx) + '</p>';
    else { const cls = b.note ? 'note' : first ? 'first' : ''; h += '<p dir="' + dir + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + exRunsHtml(b.runs, ctx) + '</p>'; if (!b.note) first = false; }
  }
  close();
  return h;
}
const EX_CSS = 'body { font-family: "Frank Ruhl Libre", "Literata", Georgia, "Times New Roman", serif; font-size: 12pt; line-height: 1.55; color: #111; }\n' +
  'p { margin: 0; text-indent: 1.4em; text-align: justify; }\n' +
  'p.first, p.scene, p.note, p.author { text-indent: 0; }\n' +
  'p.scene { text-align: center; margin: 1.2em 0; }\n' +
  'p.note { font-size: 10pt; color: #555; margin: 0.3em 0; text-align: start; }\n' +
  'h1 { text-align: center; font-size: 1.7em; margin: 2.2em 0 1.4em; }\n' +
  'h2 { font-size: 1.3em; margin: 1.6em 0 0.6em; } h3 { font-size: 1.1em; font-style: italic; margin: 1.2em 0 0.5em; }\n' +
  'blockquote { margin: 0.8em 2em; font-style: italic; } blockquote p { text-indent: 0; }\n' +
  'ul, ol { margin: 0.6em 0; } li { margin: 0.15em 0; }\n' +
  'p.author { text-align: center; }\n' +
  'sup.fnref { font-size: 0.7em; line-height: 0; } .notes { margin-top: 2em; font-size: 0.85em; border-top: 1px solid #999; padding-top: 0.5em; } .notes-h { font-weight: bold; text-indent: 0; } .notes li { margin: 0.2em 0; }\n' +
  'p.ref { text-indent: -2em; padding-inline-start: 2em; text-align: start; margin: 0 0 0.6em; }\n' +
  '.titlepage { text-align: center; padding-top: 28%; } .titlepage h1 { font-size: 2.6em; margin: 0 0 0.5em; }\n' +
  '.chapter { page-break-before: always; break-before: page; }\n' +
  '@page { size: A4; margin: 2.5cm; }\n';
function exHtmlDoc(book, forEpub) {
  const title = '<div class="titlepage" dir="' + (exIsRtl(book.title) ? 'rtl' : 'ltr') + '"><h1>' + exEsc(book.title) + '</h1>' + (book.author ? '<p class="author">' + exEsc(book.author) + '</p>' : '') + '</div>';
  const fc = exFnCtx(book);
  const chapters = book.chapters.map((ch) => '<section class="chapter"><h1 dir="' + (exIsRtl(ch.title) ? 'rtl' : 'ltr') + '">' + exEsc(ch.title) + '</h1>' + exBlocksHtml(ch.blocks, fc) + exNotesHtml(fc) + '</section>').join('\n');
  return '<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" lang="' + book.lang + '" dir="' + (book.rtl ? 'rtl' : 'ltr') + '"><head><meta charset="utf-8"/><title>' + exEsc(book.title) + '</title><style>' + EX_CSS + '</style></head><body>' + (book.titlePage ? title : '') + chapters + '</body></html>';
}

// ---- ePub 3 ----
function exEpub(book) {
  const efc = exFnCtx(book);
  const id = 'urn:uuid:' + (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : 'wd-' + Date.now());
  const x = (title, inner, dir) => '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="' + book.lang + '" xml:lang="' + book.lang + '" dir="' + dir + '"><head><meta charset="utf-8"/><title>' + exEsc(title) + '</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>' + inner + '</body></html>';
  const files = [];
  const chap = book.chapters.map((ch, i) => ({ href: 'ch' + String(i + 1).padStart(3, '0') + '.xhtml', id: 'ch' + (i + 1), title: ch.title, ch }));
  if (book.titlePage) files.push({ name: 'OEBPS/title.xhtml', data: x(book.title, '<div class="titlepage"><h1 dir="' + (exIsRtl(book.title) ? 'rtl' : 'ltr') + '">' + exEsc(book.title) + '</h1>' + (book.author ? '<p class="author">' + exEsc(book.author) + '</p>' : '') + '</div>', book.rtl ? 'rtl' : 'ltr') });
  for (const c of chap) files.push({ name: 'OEBPS/' + c.href, data: x(c.title, '<h1 dir="' + (exIsRtl(c.title) ? 'rtl' : 'ltr') + '">' + exEsc(c.title) + '</h1>' + exBlocksHtml(c.ch.blocks, efc) + exNotesHtml(efc), book.rtl ? 'rtl' : 'ltr') });
  const nav = x('Contents', '<nav epub:type="toc" id="toc"><h1>' + (book.rtl ? 'תוכן עניינים' : 'Contents') + '</h1><ol>' + chap.map((c) => '<li><a href="' + c.href + '">' + exEsc(c.title) + '</a></li>').join('') + '</ol></nav>', book.rtl ? 'rtl' : 'ltr');
  const ncx = '<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="' + exEsc(id) + '"/></head><docTitle><text>' + exEsc(book.title) + '</text></docTitle><navMap>' + chap.map((c, i) => '<navPoint id="n' + (i + 1) + '" playOrder="' + (i + 1) + '"><navLabel><text>' + exEsc(c.title) + '</text></navLabel><content src="' + c.href + '"/></navPoint>').join('') + '</navMap></ncx>';
  const manifest = (book.titlePage ? '<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>' : '') + '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>' + chap.map((c) => '<item id="' + c.id + '" href="' + c.href + '" media-type="application/xhtml+xml"/>').join('');
  const spine = (book.titlePage ? '<itemref idref="title"/>' : '') + chap.map((c) => '<itemref idref="' + c.id + '"/>').join('');
  const opf = '<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">' + exEsc(id) + '</dc:identifier><dc:title>' + exEsc(book.title) + '</dc:title>' + (book.author ? '<dc:creator>' + exEsc(book.author) + '</dc:creator>' : '') + '<dc:language>' + book.lang + '</dc:language><meta property="dcterms:modified">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</meta></metadata><manifest>' + manifest + '</manifest><spine toc="ncx"' + (book.rtl ? ' page-progression-direction="rtl"' : '') + '>' + spine + '</spine></package>';
  const css = EX_CSS.replace(/@page[^\n]*\n/, '').replace(/body \{[^}]*\}\n/, 'body { font-family: serif; line-height: 1.5; }\n').replace('.titlepage { text-align: center; padding-top: 28%; }', '.titlepage { text-align: center; margin-top: 30%; }');
  return exZip([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OEBPS/content.opf', data: opf }, { name: 'OEBPS/nav.xhtml', data: nav }, { name: 'OEBPS/toc.ncx', data: ncx }, { name: 'OEBPS/style.css', data: css },
    ...files,
  ]);
}

// ---- Markdown and plain text ----
function exMarkdown(book) {
  let s = '', fn = 0;
  const fnList = [];
  const fnMark = (t) => t.replace(FN_RE, (_, id) => { fn++; fnList.push([fn, +id]); return '[^' + fn + ']'; });
  if (book.titlePage) s += '# ' + book.title + '\n\n' + (book.author ? '*' + book.author + '*\n\n' : '');
  for (const ch of book.chapters) {
    s += (s ? '\n\n' : '') + '## ' + ch.title + '\n\n';
    const parts = [];
    for (const b of ch.blocks) {
      const t = fnMark(b.runs ? b.runs.map((r) => (r.b && r.i ? '***' + r.text + '***' : r.b ? '**' + r.text + '**' : r.i ? '*' + r.text + '*' : r.text)).join('') : '');
      if (b.t === 'h') parts.push('#'.repeat(Math.min(6, b.level + 1)) + ' ' + t);
      else if (b.t === 'hr') parts.push('* * *');
      else if (b.t === 'quote') parts.push('> ' + t);
      else if (b.t === 'li') parts.push((b.ordered ? b.n + '. ' : '- ') + t);
      else parts.push(b.note ? '<sub>' + t + '</sub>' : t);
    }
    s += parts.map((p, i) => (i && /^(- |\d+\. )/.test(p) && /^(- |\d+\. )/.test(parts[i - 1]) ? '\n' : (i ? '\n\n' : '')) + p).join('');
    if (fnList.length) { s += '\n\n' + fnList.map(([n, id]) => '[^' + n + ']: ' + exNoFn((book.notes[id] || {}).md || '')).join('\n'); fnList.length = 0; }
  }
  return s.replace(/\n{3,}/g, '\n\n') + '\n';
}
function exPlain(book) {
  let s = '', fn = 0;
  const fnList = [];
  const fnMark = (t) => t.replace(FN_RE, (_, id) => { fn++; fnList.push([fn, +id]); return '[' + fn + ']'; });
  if (book.titlePage) s += book.title + '\n' + (book.author ? book.author + '\n' : '') + '\n\n';
  for (const ch of book.chapters) {
    s += ch.title + '\n\n';
    s += ch.blocks.map((b, i, a) => (i ? (b.t === 'li' && a[i - 1].t === 'li' ? '\n' : '\n\n') : '') + (b.t === 'hr' ? '* * *' : (b.t === 'li' ? (b.ordered ? b.n + '. ' : '- ') : '') + fnMark(exRunsText(b.runs)))).join('') + '\n\n\n';
    if (fnList.length) { s += (book.rtl ? 'הערות' : 'Notes') + '\n' + fnList.map(([n, id]) => n + '. ' + exRunsText(exInline(exNoFn((book.notes[id] || {}).md || '')))).join('\n') + '\n\n\n'; fnList.length = 0; }
  }
  return s.replace(/\n{4,}/g, '\n\n\n').trimEnd() + '\n';
}
// Whole-book assembly from [{name, text, notes}].
function exBook(chapters, opt) {
  const chs = chapters.map((c) => { const ch = exChapter(c.name, c.text); if (c.notes && c.notes.length) ch.blocks.push(...c.notes); return ch; });
  const score = chs.reduce((a, c) => a + (c.rtl ? 1 : -1), 0);
  const rtl = chs.length ? (chs.filter((c) => c.rtl).length * 2 > chs.length || (score === 0 && chs[0].rtl)) : false;
  return { title: opt.title, author: opt.author, titlePage: opt.titlePage !== false, pageNumbers: opt.pageNumbers !== false, chapters: chs, rtl, lang: rtl ? 'he' : 'en' };
}

// ---- citations in the compiled book (export and the Manuscript Preview) ----
// Zotero's bibliography entry (HTML) as markdown: italics and bold kept, the number of a numbered style left out.
function citeBibMd(html) {
  return citeText(String(html || '').replace(/<div class="csl-left-margin">[\s\S]*?<\/div>/g, '')
    .replace(/<\/?(i|em)(\s[^>]*)?>/g, '*').replace(/<\/?(b|strong)(\s[^>]*)?>/g, '**')).replace(/\*\s+\*/g, ' ');
}
// A plain entry when Zotero can't format it: Last, F., & Last, F. (Year). *Title*. Publication.
function citeFallbackBib(it) {
  const a = (it.a || []).map((x) => x.f ? x.l + ', ' + x.f.split(/[\s-]+/).filter(Boolean).map((w) => w[0] + '.').join(' ') : x.l);
  const who = a.length > 1 ? a.slice(0, -1).join(', ') + ', & ' + a[a.length - 1] : a[0] || '';
  return (who ? who + ' ' : '') + '(' + (it.y || 'n.d.') + '). *' + (it.t || 'Untitled') + '*.' + (it.pub ? ' ' + it.pub + '.' : '');
}
function citeRefTitle(style, rtl) {
  if (rtl) return 'רשימת מקורות';
  if (style === 'modern-language-association') return 'Works Cited';
  if (/^chicago-notes/.test(style)) return 'Bibliography';
  return 'References';
}
// CSL-JSON for one item from the local API's include=csljson (a string or an array).
function citeCslOf(v) {
  try { const j = typeof v === 'string' ? JSON.parse(v) : v; const it = Array.isArray(j) ? j[0] : j && j.items ? j.items[0] : j; return it && typeof it === 'object' ? it : null; } catch { return null; }
}
// "p. 12" -> { label: 'page', locator: '12' }; anything not a known locator stays as a suffix.
function citeLocParts(loc) {
  loc = String(loc || '').trim();
  if (!loc) return {};
  const labels = [[/^(pp?\.?|pages?)\s*/i, 'page'], [/^(chap\.?|chapters?|ch\.)\s*/i, 'chapter'], [/^(sec\.?|sections?|§)\s*/i, 'section'], [/^(fig\.?|figures?)\s*/i, 'figure'], [/^(vol\.?|volumes?)\s*/i, 'volume'], [/^(para\.?|paragraphs?|¶)\s*/i, 'paragraph']];
  for (const [re, label] of labels) if (re.test(loc)) { const rest = loc.replace(re, ''); if (/^[\d\s–,-]+[a-z]?$/i.test(rest)) return { label, locator: rest.trim() }; }
  if (/^[\d\s–,-]+$/.test(loc)) return { label: 'page', locator: loc };
  return { suffix: loc };
}
// The citations in markdown text, in reading order: [[src, narrative]].
function citeScan(md) {
  const out = [];
  let fence = false;
  for (const line of String(md).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (!fence && line.includes('@')) for (const c of citeMatches(line)) out.push([line.slice(c.from, c.to), !c.bracket]);
  }
  return out;
}
// Each citation in markdown text replaced by its text from look(src, narrative) (null keeps the tag). Code blocks are left alone.
function citeReplaceText(md, look) {
  let fence = false;
  return String(md).split('\n').map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return line; }
    if (fence || !line.includes('@')) return line;
    let out = line;
    for (const c of citeMatches(line).reverse()) {
      const t = look(line.slice(c.from, c.to), !c.bracket);
      if (t !== null && t !== undefined) out = out.slice(0, c.from) + t + out.slice(c.to);
    }
    return out;
  }).join('\n');
}

// A citation shown formatted in the editor; a click opens it for editing (like a citation in Zotero's Word add-on).
class CiteWidget extends WidgetType {
  constructor(plugin, text, tip, key) { super(); this.plugin = plugin; this.text = text; this.tip = tip; this.key = key; }
  eq(o) { return o.text === this.text && o.tip === this.tip && o.key === this.key; }
  toDOM(view) {
    const s = createSpan({ cls: 'wr-cite wr-cite-fmt' + (this.key ? ' wr-cite-key' : ''), text: this.text });
    s.setAttribute('aria-label', this.tip); s.setAttribute('dir', 'auto');
    if (this.key) s.setAttribute('data-cite', this.key);
    s.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      let pos = -1; try { pos = view.posAtDOM(s); } catch { /* gone */ }
      if (pos >= 0) this.plugin.editCiteAt(view, pos);
    });
    return s;
  }
  ignoreEvent() { return true; }
}
// Edit one citation: a page for each source, remove a source, add one, or delete the citation.
class CiteEditModal extends Modal {
  constructor(app, plugin, view, from, to, narrative) {
    super(app);
    this.plugin = plugin; this.view = view; this.from = from; this.to = to; this.narrative = narrative;
    this.orig = view.state.doc.sliceString(from, to);
    this.parts = narrative ? [{ prefix: '', suppress: false, key: this.orig.slice(1), loc: '' }] : citeParse(this.orig.slice(1, -1));
  }
  onOpen() {
    this.titleEl.setText('Edit citation');
    this.modalEl.addClass('wr-cite-edit');
    this.draw();
  }
  draw() {
    const c = this.contentEl; c.empty();
    for (const p of this.parts) {
      const it = this.plugin.citeItem(p.key);
      const row = c.createDiv({ cls: 'wr-cite-edit-row' });
      const info = row.createDiv({ cls: 'wr-cite-edit-info' });
      info.createDiv({ cls: 'wr-cite-sug-who', text: it ? citeShort(it) : '@' + p.key + ' (source not found)' }).setAttribute('dir', 'auto');
      if (it && it.t) info.createDiv({ cls: 'wr-cite-sug-t', text: it.t }).setAttribute('dir', 'auto');
      if (!this.narrative) {
        const page = row.createEl('input', { cls: 'wr-cite-edit-page', attr: { type: 'text', placeholder: 'page' } });
        page.value = p.loc;
        page.addEventListener('input', () => { p.loc = page.value; });
        page.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.save(); } });
      }
      const x = row.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Remove this source' } }); setIcon(x, 'x');
      x.addEventListener('click', () => { this.parts = this.parts.filter((q) => q !== p); this.draw(); });
    }
    if (!this.parts.length) c.createDiv({ cls: 'wr-cite-sug-pub', text: 'No sources left: Done deletes the citation.' });
    const bar = c.createDiv({ cls: 'modal-button-container' });
    if (!this.narrative) bar.createEl('button', { text: 'Add a source…' }).addEventListener('click', () => this.addSource());
    bar.createEl('button', { text: 'Show as text' }).addEventListener('click', () => { this.close(); this.caret(this.from + 1); });
    bar.createEl('button', { cls: 'mod-warning', text: 'Delete citation' }).addEventListener('click', () => { this.parts = []; this.save(); });
    bar.createEl('button', { cls: 'mod-cta', text: 'Done' }).addEventListener('click', () => this.save());
  }
  text() {
    if (!this.parts.length) return '';
    if (this.narrative) return '@' + this.parts[0].key;
    return citeRebuild(this.parts.map((p) => Object.assign({}, p, { loc: /^\s*[\d–-]+\s*$/.test(p.loc) ? citeLocator(p.loc) : p.loc.trim() })));
  }
  // Write the change, if the citation is still where it was.
  apply() {
    const v = this.view, now = v.state.doc.sliceString(this.from, this.to);
    if (now !== this.orig) { new Notice('The text changed meanwhile, so the citation was not updated.'); return false; }
    let from = this.from, to = this.to, insert = this.text();
    if (!insert) { const doc = v.state.doc; if (doc.sliceString(from - 1, from) === ' ' && /^[\s.,;:!?)]?$/.test(doc.sliceString(to, to + 1))) from--; }
    v.dispatch({ changes: { from, to, insert } });
    this.to = from + insert.length; this.from = from; this.orig = insert;
    return true;
  }
  caret(pos) { try { this.view.dispatch({ selection: { anchor: pos } }); this.view.focus(); } catch { /* ignore */ } }
  save() { const ok = this.apply(); this.close(); if (ok) this.caret(this.to); }
  addSource() {
    if (!this.apply() || !this.parts.length) { this.close(); return; }
    this.close();
    this.caret(this.to - 1);
    const ed = this.plugin.app.workspace.activeEditor && this.plugin.app.workspace.activeEditor.editor;
    void this.plugin.openCite(ed || null);
  }
}
// Which reference style a project uses (kept in its _project.md as citation-style).
class CiteStyleModal extends Modal {
  constructor(app, plugin, projectFile, onDone) { super(app); this.plugin = plugin; this.pf = projectFile; this.onDone = onDone; }
  onOpen() {
    const c = this.contentEl, cur = this.plugin.citeStyleFor(this.pf);
    this.titleEl.setText(this.pf ? 'Reference style for ' + (this.pf.parent ? this.pf.parent.name : 'this project') : 'Default reference style');
    c.createEl('p', { cls: 'setting-item-description', text: 'How citations and the reference list look: in your notes, in the Preview and when you export. You can change it any time (command: “Citations: reference style for this project”).' });
    const known = CITE_STYLES.some(([id]) => id === cur);
    let choice = known ? cur : 'other', other = known ? '' : cur;
    const otherSet = new Setting(c).setName('Style ID').setDesc('Any style from zotero.org/styles: the last part of its link, e.g. american-political-science-association.')
      .addText((t) => t.setPlaceholder('style-id').setValue(other).onChange((v) => { other = v.trim(); }));
    new Setting(c).setName('Style').addDropdown((d) => {
      for (const [id, name] of CITE_STYLES) d.addOption(id, name);
      d.addOption('other', 'Another style…');
      d.setValue(choice).onChange((v) => { choice = v; otherSet.settingEl.toggle(v === 'other'); });
    });
    c.appendChild(otherSet.settingEl);
    otherSet.settingEl.toggle(choice === 'other');
    new Setting(c).addButton((b) => b.setCta().setButtonText('Use this style').onClick(async () => {
      const id = choice === 'other' ? other : choice;
      if (!id) { new Notice('Type a style ID, or pick a style from the list.'); return; }
      await this.plugin.setCiteStyle(this.pf, id);
      this.close();
      if (this.onDone) this.onDone();
    }));
  }
}

// The citation picker, modelled on Zotero's own in Word: type an author, a year or words from a title; Enter (or a
// click) turns the source into a bubble and clears the search for the next one; Enter on an empty search inserts
// them all as one citation, [@a; @b]. Click a bubble to add a page. Shift+Enter: author in the sentence, Smith (2020).
const CITE_GO = { go: true };
class CiteModal extends SuggestModal {
  constructor(app, plugin, target, narrative) {
    super(app);
    this.plugin = plugin; this.target = target; this.narrative = narrative;
    this.picked = [];   // [{ it, loc }]
    this.limit = 60;
    this.setPlaceholder('Search your sources: author, year or title…');
    this.setInstructions([
      { command: '↵ / click', purpose: 'add the source' },
      { command: '↵ on an empty search', purpose: 'insert' },
      { command: 'click a bubble', purpose: 'add a page' },
      { command: 'shift ↵', purpose: narrative ? 'insert as (Smith, 2020)' : 'insert as Smith (2020)' },
      { command: 'esc', purpose: 'close' },
    ]);
    this.scope.register(['Shift'], 'Enter', (e) => {
      const ch = this.chooser, sel = ch && ch.values ? ch.values[ch.selectedItem] : null;
      if (sel && sel !== CITE_GO && !this.has(sel)) this.picked.push({ it: sel, loc: '' });
      this.finish(!this.narrative);
      e.preventDefault(); return false;
    });
    this.basketEl = createDiv({ cls: 'wr-cite-basket is-empty' });
    this.inputEl.parentElement.before(this.basketEl);
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !this.inputEl.value && this.picked.length) { this.picked.pop(); this.drawBasket(); this.again(); }
    });
  }
  has(it) { return this.picked.some((p) => p.it === it); }
  finish(narrative) {
    if (!this.picked.length) return;
    const list = this.picked.slice();
    this.close();
    void this.plugin.insertCite(this.target, list.map((p) => p.it), narrative, list.map((p) => p.loc));
  }
  drawBasket() {
    const el = this.basketEl;
    el.empty();
    el.toggleClass('is-empty', !this.picked.length);
    for (const p of this.picked) {
      const c = el.createSpan({ cls: 'wr-cite-chip', attr: { 'aria-label': 'Click to add a page' } });
      const label = c.createSpan({ cls: 'wr-cite-chip-t', text: citeShort(p.it) + (p.loc ? ', ' + citeLocator(p.loc) : '') }); label.setAttribute('dir', 'auto');
      label.addEventListener('click', () => {
        label.empty();
        const inp = label.createEl('input', { cls: 'wr-cite-chip-in', attr: { type: 'text', placeholder: 'page, e.g. 12 or 12-15' } });
        inp.value = p.loc;
        const done = (keep) => { if (keep) p.loc = inp.value.trim(); this.drawBasket(); this.inputEl.focus(); };
        inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); done(false); } });
        inp.addEventListener('blur', () => done(true));
        inp.focus();
      });
      const x = c.createSpan({ cls: 'wr-cite-chip-x', attr: { 'aria-label': 'Remove' } }); setIcon(x, 'x');
      x.addEventListener('click', () => { this.picked = this.picked.filter((q) => q !== p); this.drawBasket(); this.again(); });
    }
  }
  again() { this.inputEl.value = ''; this.inputEl.dispatchEvent(new Event('input')); this.inputEl.focus(); }
  // Picking a source keeps the window open: it becomes a bubble above the search box.
  selectSuggestion(it) {
    if (it === CITE_GO) { this.finish(this.narrative); return; }
    if (this.has(it)) this.picked = this.picked.filter((p) => p.it !== it); else this.picked.push({ it, loc: '' });
    this.drawBasket();
    this.again();
  }
  hay(it) { return it._h || (it._h = [(it.a || []).map((a) => a.l + ' ' + (a.f || '')).join(' '), it.y, it.t, it.pub, this.plugin.citeKeyOf(it)].join(' ').toLowerCase()); }
  getSuggestions(q) {
    const items = this.plugin.citeAll(), words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) {
      if (this.picked && this.picked.length) return [CITE_GO];
      const rec = this.plugin.settings.cite.recent || [], byId = new Map(items.map((x) => [x.lib + ':' + x.k, x]));
      const first = rec.map((id) => byId.get(id)).filter(Boolean);
      const seen = new Set(first);
      return first.concat(items.filter((x) => !seen.has(x)).slice(0, this.limit - first.length));
    }
    const out = [];
    for (const it of items) {
      const h = this.hay(it);
      if (!words.every((w) => h.includes(w))) continue;
      const lead = ((it.a && it.a[0] && it.a[0].l) || '').toLowerCase();
      out.push({ it, s: (lead.startsWith(words[0]) ? 2 : 0) + (String(it.y) === words[words.length - 1] ? 1 : 0) });
      if (out.length > 2000) break;
    }
    return out.sort((a, b) => b.s - a.s).slice(0, this.limit).map((x) => x.it);
  }
  renderSuggestion(it, el) {
    if (it === CITE_GO) {
      el.addClass('wr-cite-go');
      el.setText(this.picked.length === 1 ? 'Insert the citation' : 'Insert ' + this.picked.length + ' sources as one citation');
      el.createSpan({ cls: 'wr-cite-sug-key', text: '  ↵  or search for another source' });
      return;
    }
    el.addClass('wr-cite-sug');
    const on = this.has(it);
    if (on) el.addClass('is-picked');
    const top = el.createDiv({ cls: 'wr-cite-sug-top' });
    top.createSpan({ cls: 'wr-cite-sug-who', text: (on ? '✓ ' : '') + citeShort(it) }).setAttribute('dir', 'auto');
    const key = this.plugin.citeKeyOf(it);
    top.createSpan({ cls: 'wr-cite-sug-key', text: (key ? '@' + key : 'no key yet') + (this.plugin.citeSrc() === 'both' ? (it.lib === 'file' ? ' · file' : ' · Zotero') : '') });
    el.createDiv({ cls: 'wr-cite-sug-t', text: it.t || '(no title)' }).setAttribute('dir', 'auto');
    if (it.pub) el.createDiv({ cls: 'wr-cite-sug-pub', text: it.pub }).setAttribute('dir', 'auto');
  }
  onChooseSuggestion() { /* picking is handled in selectSuggestion */ }
}

// The Compile window: pick chapters, format and options, then write the file to <project>/_export/.
class CompileModal extends Modal {
  constructor(plugin, folder, chapters) {
    super(plugin.app);
    this.plugin = plugin; this.folder = folder; this.chapters = chapters;
    this.sel = new Set(chapters.map((c) => c.file.path));
  }
  onOpen() {
    const p = this.plugin, s = p.settings, c = this.contentEl;
    this.titleEl.setText('Compile / export');
    c.addClass('wr-ex');
    const field = (label) => { const r = c.createDiv({ cls: 'wr-ex-row' }); r.createSpan({ cls: 'wr-ex-lab', text: label }); return r; };
    const t = field('Title').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto' } }); t.value = this.folder.name;
    const a = field('Author').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto' } }); a.value = s.exportAuthor || '';
    a.addEventListener('change', async () => { s.exportAuthor = a.value.trim(); await p.saveSettings(); });
    const f = field('Format').createEl('select', { cls: 'dropdown' });
    for (const [k, l] of Object.entries(EX_FORMATS)) f.createEl('option', { text: l, attr: { value: k } });
    f.value = EX_FORMATS[s.exportFormat] ? s.exportFormat : 'docx';
    f.addEventListener('change', async () => { s.exportFormat = f.value; await p.saveSettings(); });
    const chk = (label, key, onChange) => {
      const l = c.createEl('label', { cls: 'wr-ex-chk' });
      const i = l.createEl('input', { attr: { type: 'checkbox' } }); i.checked = !!s[key];
      l.createSpan({ text: label });
      i.addEventListener('change', async () => { s[key] = i.checked; await p.saveSettings(); if (onChange) onChange(); });
    };
    chk('Title page', 'exportTitlePage');
    chk('Page numbers (Word and PDF)', 'exportPageNumbers');
    chk('Skip chapters flagged Draft', 'exportSkipDrafts', () => this.drawList());
    chk('Add my comments (as notes at the end of each chapter)', 'exportComments');
    chk('Add my tasks (as notes at the end of each chapter, plus open Notepad tasks)', 'exportTasks');

    const head = c.createDiv({ cls: 'wr-ex-head' });
    this.count = head.createSpan({ cls: 'wr-ex-count' });
    const all = head.createEl('button', { text: 'All' }), none = head.createEl('button', { text: 'None' });
    all.addEventListener('click', () => { this.chapters.forEach((ch) => this.sel.add(ch.file.path)); this.drawList(); });
    none.addEventListener('click', () => { this.sel.clear(); this.drawList(); });
    this.list = c.createDiv({ cls: 'wr-ex-list' });
    this.drawList();

    const foot = c.createDiv({ cls: 'wr-ex-foot' });
    this.status = foot.createSpan({ cls: 'wr-ex-status' });
    const cancel = foot.createEl('button', { text: 'Cancel' });
    const go = foot.createEl('button', { text: 'Export', cls: 'mod-cta' });
    cancel.addEventListener('click', () => this.close());
    go.addEventListener('click', async () => {
      const chosen = this.chapters.filter((ch) => this.sel.has(ch.file.path) && !(s.exportSkipDrafts && ch.flag === 'draft'));
      if (!chosen.length) { this.status.setText('Pick at least one chapter.'); return; }
      go.disabled = true; this.status.setText('Working…');
      try {
        const out = await p.compileBook(this.folder, chosen, { title: t.value.trim() || this.folder.name, author: a.value.trim(), format: f.value, titlePage: !!s.exportTitlePage, pageNumbers: !!s.exportPageNumbers, comments: !!s.exportComments, tasks: !!s.exportTasks });
        new Notice(out.note || 'Exported ' + chosen.length + (chosen.length === 1 ? ' chapter' : ' chapters') + ' to ' + out.path, 8000);
        this.close();
        try { if (this.app.showInFolder) this.app.showInFolder(out.path); } catch { /* not on every platform */ }
      } catch (e) { console.error(e); this.status.setText('Failed: ' + (e && e.message ? e.message : e)); go.disabled = false; }
    });
  }
  drawList() {
    const s = this.plugin.settings, l = this.list; l.empty();
    let n = 0;
    for (const ch of this.chapters) {
      const skipped = s.exportSkipDrafts && ch.flag === 'draft';
      const on = this.sel.has(ch.file.path) && !skipped; if (on) n++;
      const row = l.createEl('label', { cls: 'wr-ex-item' + (skipped ? ' is-skipped' : '') });
      const i = row.createEl('input', { attr: { type: 'checkbox' } }); i.checked = on; i.disabled = !!skipped;
      i.addEventListener('change', () => { if (i.checked) this.sel.add(ch.file.path); else this.sel.delete(ch.file.path); this.drawList(); });
      row.createSpan({ cls: 'wr-ex-name', text: ch.name, attr: { dir: 'auto' } });
      if (FLAGS[ch.flag]) row.createSpan({ cls: 'wr-ex-flag', text: FLAGS[ch.flag].label });
      row.createSpan({ cls: 'wr-ex-words', text: ch.words.toLocaleString() + ' words' });
    }
    this.count.setText(n + ' of ' + this.chapters.length + ' chapters');
  }
  onClose() { this.contentEl.empty(); }
}

// Folder suggestions while typing, like Obsidian's own folder fields.
const FolderSuggest = AbstractInputSuggest ? class extends AbstractInputSuggest {
  constructor(app, inputEl) { super(app, inputEl); this.inputEl = inputEl; }
  getSuggestions(q) {
    const l = String(q).toLowerCase();
    return this.app.vault.getAllLoadedFiles().filter((f) => f.children && f.path !== '/' && !f.path.startsWith('.') && f.path.toLowerCase().includes(l)).sort((a, b) => a.path.localeCompare(b.path)).slice(0, 60);
  }
  renderSuggestion(f, el) { el.setText(f.path); }
  selectSuggestion(f) { this.inputEl.value = f.path; this.inputEl.dispatchEvent(new Event('input')); this.close(); }
} : null;
// Reference files in the vault (.bib, .json, .ris) while typing the path.
const RefFileSuggest = AbstractInputSuggest ? class extends AbstractInputSuggest {
  constructor(app, inputEl, onPick) { super(app, inputEl); this.inputEl = inputEl; this.onPick = onPick; }
  getSuggestions(q) {
    const l = String(q).toLowerCase();
    return this.app.vault.getFiles().filter((f) => REF_EXTS.includes(f.extension) && !f.path.startsWith('.') && f.path.toLowerCase().includes(l)).sort((a, b) => a.path.localeCompare(b.path)).slice(0, 60);
  }
  renderSuggestion(f, el) { el.setText(f.path); }
  selectSuggestion(f) { this.inputEl.value = f.path; this.close(); if (this.onPick) this.onPick(f.path); }
} : null;
// New project wizard: asks a few questions, then scaffolds a folder with everything the Den tools need
// (_project.md, Outline, _order.md, first chapter and the extras you tick).
// Section files for a new academic project. share: rough % of the target words per section.
const ACADEMIC_TEMPLATES = {
  paper: {
    label: 'Research paper (Abstract, Introduction, Method, Results, Discussion)',
    en: ['Abstract', 'Introduction', 'Method', 'Results', 'Discussion'],
    he: ['תקציר', 'מבוא', 'שיטה', 'תוצאות', 'דיון'],
    enHints: ['The study in about 250 words: aim, method, main findings, meaning.', 'The question, what is known, the gap, and your hypotheses.', 'Participants, measures, procedure and analysis.', 'What you found, without interpretation.', 'What the findings mean, limits, and future research.'],
    heHints: ['המחקר בכ־250 מילים: מטרה, שיטה, ממצאים עיקריים, משמעות.', 'השאלה, מה ידוע, הפער וההשערות.', 'משתתפים, כלים, הליך וניתוח.', 'מה נמצא, בלי פרשנות.', 'משמעות הממצאים, מגבלות ומחקר המשך.'],
    share: [3, 25, 20, 20, 32],
  },
  chapter: {
    label: 'Book chapter or essay (Introduction, three sections, Conclusion)',
    en: ['Introduction', 'Section 1', 'Section 2', 'Section 3', 'Conclusion'],
    he: ['מבוא', 'חלק 1', 'חלק 2', 'חלק 3', 'סיכום'],
    enHints: ['The question and why it matters; the road map.', 'Rename to the first part of your argument.', 'Rename to the second part.', 'Rename to the third part.', 'What the reader should take away.'],
    heHints: ['השאלה ולמה היא חשובה; מפת הדרכים.', 'שנו את השם לחלק הראשון של הטיעון.', 'שנו את השם לחלק השני.', 'שנו את השם לחלק השלישי.', 'מה הקורא צריך לקחת מכאן.'],
    share: [12, 25, 25, 25, 13],
  },
  thesis: {
    label: 'Thesis (Abstract, Introduction, Literature Review, Method, Results, Discussion, Conclusion)',
    en: ['Abstract', 'Introduction', 'Literature Review', 'Method', 'Results', 'Discussion', 'Conclusion'],
    he: ['תקציר', 'מבוא', 'סקירת ספרות', 'שיטה', 'תוצאות', 'דיון', 'סיכום'],
    enHints: ['The whole thesis in brief.', 'The question, its context and the plan of the thesis.', 'What has been studied, and the gap you address.', 'Design, participants, measures, procedure and analysis.', 'What you found.', 'What it means, and its limits.', 'Contributions and future research.'],
    heHints: ['התזה כולה בקצרה.', 'השאלה, ההקשר ומבנה העבודה.', 'מה נחקר, והפער שהעבודה עוסקת בו.', 'מערך, משתתפים, כלים, הליך וניתוח.', 'מה נמצא.', 'מה זה אומר, ומגבלות.', 'תרומות ומחקר המשך.'],
    share: [2, 10, 25, 15, 18, 22, 8],
  },
  blank: {
    label: 'Blank (one section)', en: ['Draft'], he: ['טיוטה'], enHints: [''], heHints: [''], share: [100],
  },
};
class NewProjectModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; }
  onOpen() {
    const p = this.plugin, c = this.contentEl;
    this.titleEl.setText('New Project');
    c.addClass('wr-ex');
    const row = (l) => { const r = c.createDiv({ cls: 'wr-ex-row' }); r.createSpan({ cls: 'wr-ex-lab', text: l }); return r; };
    const name = row('Name').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto', placeholder: 'My Book' } });
    const loc = row('Location').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', placeholder: '(vault root)' } });
    if (FolderSuggest) new FolderSuggest(p.app, loc);
    loc.value = p.settings.projectFolder || '';
    const sel = (l, opts) => { const s = row(l).createEl('select', { cls: 'dropdown' }); for (const [v, t] of opts) s.createEl('option', { value: v, text: t }); return s; };
    const kind = sel('Kind', [['book', 'Book or story'], ['academic', 'Academic or non-fiction (with citations)']]);
    const lang = sel('Language', [['en', 'English (left to right)'], ['he', 'Hebrew (right to left)'], ['auto', 'Mixed / decide per line']]);
    const structure = sel('Structure', [['chapters', 'Chapters'], ['acts', 'Three acts, with chapters'], ['blank', 'Blank (one chapter)']]);
    const template = sel('Sections', Object.keys(ACADEMIC_TEMPLATES).map((k) => [k, ACADEMIC_TEMPLATES[k].label]));
    const style = sel('Reference style', CITE_STYLES.map(([id, n]) => [id, n]).concat([['other', 'Another style…']]));
    style.value = CITE_STYLES.some(([id]) => id === p.settings.cite.style) ? p.settings.cite.style : 'apa';
    const styleId = row('Style ID').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', placeholder: 'from zotero.org/styles, e.g. american-political-science-association' } });
    const count = row('Planned chapters').createEl('input', { cls: 'wr-ex-in', attr: { type: 'number', min: '1', max: '60' } });
    count.value = '';
    count.placeholder = 'none (optional)';
    const target = row('Target words').createEl('input', { cls: 'wr-ex-in', attr: { type: 'number', min: '0', step: '1000', placeholder: 'optional, e.g. 80000' } });
    structure.addEventListener('change', () => { count.disabled = structure.value === 'blank'; });
    const rowOf = (el) => el.closest('.wr-ex-row');
    const academicFields = () => {
      const ac = kind.value === 'academic';
      for (const el of [structure, count]) rowOf(el).toggle(!ac);
      for (const el of [template, style]) rowOf(el).toggle(ac);
      rowOf(styleId).toggle(ac && style.value === 'other');
      if (ex && ex.wiki) rowOf(ex.wiki).toggle(!ac);
      if (ch1Label) ch1Label.setText(ac ? ' Open the manuscript when it is ready' : ' Create Chapter 1 now and open it');
      name.placeholder = ac ? 'My Paper' : 'My Book';
    };
    kind.addEventListener('change', academicFields);
    style.addEventListener('change', academicFields);
    const chk = (l, on) => { const r = c.createDiv({ cls: 'wr-ex-row' }); const lb = r.createEl('label'); const i = lb.createEl('input', { attr: { type: 'checkbox' } }); i.checked = !!on; lb.createSpan({ text: ' ' + l }); return i; };
    c.createDiv({ cls: 'wr-ex-status', text: 'Extras' });
    const ex = {
      wiki: chk('Wiki starter page (rename it to your main character)', false),
    };
    const ch1 = chk('Create Chapter 1 now and open it', false);
    const ch1Label = ch1.parentElement.querySelector('span');
    academicFields();
    const den = chk('Turn the Den on in the first chapter', true);
    c.createDiv({ cls: 'wr-ex-status', text: 'The project is a new folder inside the location. Start typing to pick an existing folder, or enter a new path (it will be created). Chapters go in a Chapters folder inside it, so working notes at the top never mix with them. Planned chapters appear in the Outline. Chapter files that are not in the outline are listed there, with a button to add them.' });
    const foot = c.createDiv({ cls: 'wr-ex-foot' });
    const status = foot.createSpan({ cls: 'wr-ex-status' });
    const cancel = foot.createEl('button', { text: 'Cancel' }), go = foot.createEl('button', { text: 'Create', cls: 'mod-cta' });
    cancel.addEventListener('click', () => this.close());
    const run = async () => {
      const n = name.value.trim();
      if (!n) { status.setText('Give the project a name.'); return; }
      if (/[\\/:*?"<>|]/.test(n)) { new Notice('That name has a character that is not allowed in a file name.'); status.setText('The name cannot contain \\ / : * ? " < > |'); return; }
      go.disabled = true;
      const o = {
        name: n, location: loc.value, lang: lang.value, structure: structure.value,
        count: parseInt(count.value, 10) || 0, target: parseInt(target.value, 10) || 0, den: den.checked, chapter1: ch1.checked,
        extras: { wiki: ex.wiki.checked },
        kind: kind.value, template: template.value, style: style.value === 'other' ? styleId.value.trim() : style.value,
      };
      if (o.kind === 'academic' && !o.style) { status.setText('Type a style ID, or pick a style from the list.'); go.disabled = false; return; }
      try { const ok = await p.createProject(o); if (ok) this.close(); else go.disabled = false; }
      catch (e) { console.error(e); status.setText('Failed: ' + (e && e.message ? e.message : e)); go.disabled = false; }
    };
    go.addEventListener('click', run);
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
    window.setTimeout(() => name.focus(), 30);
  }
  onClose() { this.contentEl.empty(); }
}
// ---------------------------------------------------------------------------------------------
// Project home: a tab with two levels, like Studio's. "Projects" lists every project (with a
// Continue writing card); a project opens its dashboard: create tiles, recent files, writing log.
// ---------------------------------------------------------------------------------------------
const HM_VIEW = 'writing-den-home';
class HomeView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.projectPath = null; this._t = null; }
  getViewType() { return HM_VIEW; }
  getDisplayText() { return this.projectPath ? this.projectPath.split('/').pop() : 'Writing Projects'; }
  getIcon() { return 'home'; }
  getState() { return { project: this.projectPath }; }
  async setState(state, result) {
    this.projectPath = state && state.project ? state.project : null;
    await super.setState(state, result);
    await this.draw();
  }
  async onOpen() {
    this.contentEl.addClass('wr-home');
    const later = () => { window.clearTimeout(this._t); this._t = window.setTimeout(() => { if (this.contentEl.isConnected) this.draw(); }, 800); };
    for (const ev of ['create', 'delete', 'rename']) this.registerEvent(this.app.vault.on(ev, later));
    this.registerEvent(this.app.workspace.on('active-leaf-change', (l) => { if (l === this.leaf) later(); }));
    await this.draw();
  }
  async onClose() { window.clearTimeout(this._t); }
  // ---- data ----
  files(path) {
    return this.app.vault.getFiles().filter((f) => f.path.startsWith(path + '/') && (f.extension === 'md' || f.extension === 'canvas') && !f.path.slice(path.length + 1).split('/').some((s) => s.startsWith('_') || s.startsWith('.')));
  }
  fmType(f) { const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter; return fm && fm.type ? String(fm.type) : ''; }
  isChapter(f) { return f.extension === 'md' && ['', 'chapter', 'scene'].includes(this.fmType(f)); }
  // A project's chapters: the notes in its chapters folder, or (older projects) every chapter-like note in it.
  chapterFiles(path) {
    const cf = this.plugin.chaptersFolder(this.app.vault.getAbstractFileByPath(path));
    return this.files(cf ? cf.path : path).filter((f) => this.isChapter(f));
  }
  iconOf(f) { return f.extension === 'canvas' ? 'layout-dashboard' : (TYPE_ICONS[this.fmType(f)] || 'file-text'); }
  newest(list) { return list.slice().sort((a, b) => b.stat.mtime - a.stat.mtime); }
  when(ms) { return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
  mins(m) { m = Math.round(m); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  // Open a file in this tab (like navigating), with the Den on for chapters.
  async openFile(f) {
    const p = this.plugin;
    const pf = p.projectFolder(f);
    const marker = pf && this.app.vault.getAbstractFileByPath(normalizePath(pf.path + '/_project.md'));
    if (marker instanceof TFile) p.ctxFile = f;
    await this.leaf.openFile(f);
    if (f.extension === 'md' && this.isChapter(f) && this.leaf.view instanceof MarkdownView) p.addToDen(this.leaf);
  }
  projectTo(path) {
    this.projectPath = path;
    this.deskSel = null;
    if (this.leaf.updateHeader) this.leaf.updateHeader();
    this.draw();
  }
  btn(parent, icon, label, tip, fn) {
    const b = parent.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': tip || label } });
    if (icon) setIcon(b.createSpan({ cls: 'wr-hm-btn-icon' }), icon);
    if (label) b.createSpan({ text: label });
    b.addEventListener('click', fn);
    return b;
  }
  // ---- drawing ----
  syncTitle() {
    const t = this.getDisplayText();
    if (this.titleEl && this.titleEl.setText) this.titleEl.setText(t);
    if (this.leaf.updateHeader) this.leaf.updateHeader();
  }
  async draw() {
    const c = this.contentEl;
    c.empty();
    if (this.projectPath && !(this.app.vault.getAbstractFileByPath(normalizePath(this.projectPath + '/_project.md')) instanceof TFile)) this.projectPath = null;
    this.syncTitle();
    if (this.projectPath) await this.drawProject(c); else await this.drawProjects(c);
  }
  async drawProjects(c) {
    const p = this.plugin;
    const top = c.createDiv({ cls: 'wr-hm-top wr-bs-top' });
    top.createEl('h2', { text: 'Writing Projects' });
    top.createDiv({ cls: 'wr-bs-spacer' });
    const projects = p.allProjects().map((pr) => {
      const fs = this.files(pr.path), chs = this.chapterFiles(pr.path);
      return Object.assign({ fs, chs, latest: this.newest(chs)[0] || null }, pr, { last: fs.length ? Math.max(...fs.map((f) => f.stat.mtime)) : 0 });
    }).sort((x, y) => y.last - x.last);
    if (!projects.length) {
      this.btn(top, 'plus', 'New project', 'New project', () => new NewProjectModal(p).open());
      c.createDiv({ cls: 'wr-hm-empty', text: 'No projects yet. Click New project to create one.' });
      return;
    }
    const best = projects.filter((pr) => pr.latest).map((pr) => ({ f: pr.latest, project: pr.name })).sort((x, y) => y.f.stat.mtime - x.f.stat.mtime)[0];
    const desk = c.createDiv({ cls: 'wr-dk wr-hp' });
    // left: the paper with the last lines of whatever you wrote most recently
    const left = desk.createDiv({ cls: 'wr-dk-mid wr-hp-left' });
    const paper = left.createDiv({ cls: 'wr-dk-paper' });
    if (best) {
      paper.createDiv({ cls: 'wr-hm-eyebrow', text: 'Continue writing · ' + best.project }).setAttribute('dir', 'auto');
      paper.createEl('h1', { cls: 'wr-dk-title', text: best.f.basename }).setAttribute('dir', 'auto');
      let raw = '';
      try { raw = await this.app.vault.cachedRead(best.f); } catch { /* unreadable */ }
      const paras = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).slice(-3);
      if (this._hpComp) this.removeChild(this._hpComp);
      this._hpComp = new Component(); this.addChild(this._hpComp);
      const lines = paper.createDiv({ cls: 'wr-dk-lines markdown-rendered' });
      if (!paras.length) lines.createDiv({ cls: 'wr-dk-empty', text: 'Empty so far. Pick up here to begin.' });
      for (let i2 = 0; i2 < paras.length; i2++) {
        const fade = paras.length - 1 - i2;
        const el = lines.createDiv({ cls: 'wr-dk-p' + (fade === 2 ? ' is-far' : fade === 1 ? ' is-near' : '') });
        el.setAttribute('dir', 'auto');
        const t = paras[i2];
        try { await MarkdownRenderer.render(this.app, t.length > 900 ? t.slice(-900).replace(/^\S*\s/, '') : t, el, best.f.path, this._hpComp); } catch { el.setText(t); }
        if (fade === 0) (el.lastElementChild || el).createSpan({ cls: 'wr-dk-caret' });
      }
      const act = left.createDiv({ cls: 'wr-hp-actions' });
      act.createEl('button', { cls: 'mod-cta', text: 'Pick up here' }).addEventListener('click', () => this.pickUp(best.f));
      act.createSpan({ cls: 'wr-hm-sub', text: 'edited ' + this.when(best.f.stat.mtime) });
    } else {
      paper.createDiv({ cls: 'wr-dk-empty', text: 'Open a project and start a chapter. Your last lines will show up here.' });
    }
    // right: your books, plain rows
    const side = desk.createDiv({ cls: 'wr-dk-margin wr-hp-side' });
    const hd = side.createDiv({ cls: 'wr-hp-head' });
    hd.createEl('h3', { text: 'Your books' });
    hd.createSpan({ cls: 'wr-hm-sub', text: projects.length + (projects.length === 1 ? ' project' : ' projects') });
    const list = side.createDiv({ cls: 'wr-hp-list' });
    const paintList = () => {
      list.empty();
      const q = (this.shelfQ || '').trim().toLowerCase();
      const vis = projects.filter((pr) => !q || pr.name.toLowerCase().includes(q));
      for (const pr of vis) {
        const r = list.createDiv({ cls: 'wr-hp-row', attr: { role: 'button', tabindex: '0' } });
        r.createSpan({ cls: 'wr-hp-name', text: pr.name }).setAttribute('dir', 'auto');
        const n = pr.chs.length;
        r.createSpan({ cls: 'wr-hm-sub wr-hp-meta', text: n + (n === 1 ? ' chapter' : ' chapters') + (pr.last ? ' · ' + this.when(pr.last) : '') });
        r.addEventListener('click', () => this.projectTo(pr.path));
        r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.projectTo(pr.path); } });
      }
      if (!vis.length) list.createDiv({ cls: 'wr-hm-sub wr-bs-none', text: 'No project matches that.' });
    };
    // header controls: search and New
    const lab = top.createEl('label', { cls: 'wr-bs-search' });
    setIcon(lab.createSpan({ cls: 'wr-bs-search-icon' }), 'search');
    const qi = lab.createEl('input', { attr: { type: 'search', placeholder: 'Find a project', 'aria-label': 'Find a project' } });
    qi.value = this.shelfQ || '';
    qi.addEventListener('input', () => { this.shelfQ = qi.value; paintList(); });
    this.btn(top, 'plus', 'New project', 'New project', () => new NewProjectModal(p).open());
    paintList();
    await this.drawTotals(c);
  }
  // Writing log across all projects: totals, streaks and a calendar of the last 16 weeks.
  async drawTotals(c) {
    const p = this.plugin;
    let srcs = [];
    try { srcs = (await p.logSources()).filter((x) => x.key !== 'general'); } catch (e) { console.error(e); }
    const byDay = new Map();
    for (const x of srcs) for (const [d, r] of x.rows) { const e = byDay.get(d) || { added: 0, mins: 0, projects: [] }; e.added += r.added || 0; e.mins += r.mins || 0; if ((r.added || 0) > 0 || (r.mins || 0) > 0) e.projects.push({ name: x.name, added: r.added || 0 }); byDay.set(d, e); }
    const wrote = (d) => { const e = byDay.get(d); return !!e && (e.added > 0 || e.mins > 0); };
    const ymd = (d) => d.toLocaleDateString('en-CA');
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const day = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return ymd(d); };
    let cur = 0, k = wrote(day(0)) ? 0 : -1;
    while (wrote(day(k))) { cur++; k--; }
    const dates = [...byDay.keys()].filter(wrote).sort();
    let best = 0, run = 0, prev = null;
    for (const d of dates) { run = prev && (Date.parse(d) - Date.parse(prev)) / 86400000 === 1 ? run + 1 : 1; if (run > best) best = run; prev = d; }
    let words = 0, mins = 0, max = 0;
    for (const e of byDay.values()) { words += e.added; mins += e.mins; if (e.added > max) max = e.added; }
    const sec = c.createDiv({ cls: 'wr-hm-totals' });
    sec.createDiv({ cls: 'wr-hm-eyebrow', text: 'Writing log · all projects' });
    const stats = sec.createDiv({ cls: 'wr-hm-stats wr-hm-stats-wide' });
    const dn = (n) => n + (n === 1 ? ' day' : ' days');
    for (const [big, small] of [[String(dates.length), 'days written'], [words.toLocaleString(), 'words written'], [this.mins(mins), 'writing time'], [dn(cur), 'current streak'], [dn(best), 'longest streak']]) {
      const st = stats.createDiv({ cls: 'wr-hm-stat' }); st.createDiv({ cls: 'wr-hm-stat-big', text: big }); st.createDiv({ cls: 'wr-hm-sub', text: small });
    }
    const weeks = 16, start = -(today.getDay() + (weeks - 1) * 7);
    const heat = sec.createDiv({ cls: 'wr-hm-heat' });
    for (let i = 0; i < weeks * 7; i++) {
      const n = start + i, d = day(n), e = byDay.get(d);
      const lvl = !e ? 0 : e.added > 0 ? Math.min(4, Math.max(1, Math.ceil(e.added / (max || 1) * 4))) : (e.mins > 0 ? 1 : 0);
      const cell = heat.createDiv({ cls: 'wr-hm-cell lv' + lvl + (n > 0 ? ' is-future' : '') + (n === 0 ? ' is-today' : '') });
      const dmy = d.split('-').reverse().join('-');
      cell.setAttribute('aria-label', dmy + (e && (e.added > 0 || e.mins > 0) ? ': ' + e.added.toLocaleString() + ' words, ' + this.mins(e.mins) + ' · ' + e.projects.sort((a, b) => b.added - a.added).map((q) => q.name + ' (' + q.added.toLocaleString() + ')').join(', ') : ''));
    }
  }
  // Chapters of a project in reading order: by their `chapter` property, then the Shelf's order (_order.md, folders first, names).
  async orderedChapters(folder) {
    const v = this.app.vault, out = [];
    const walk = async (fo) => {
      const kids = (fo.children || []).filter((x) => !x.name.startsWith('_') && !x.name.startsWith('.'));
      const of = v.getAbstractFileByPath(fo.path + '/_order.md');
      let names = [];
      if (of instanceof TFile) { try { names = (await v.read(of)).split('\n').map((l) => /^( *)- (.+)$/.exec(l)).filter(Boolean).map((m) => m[2].trim()); } catch { /* no order */ } }
      const idx = new Map(names.map((n, i) => [n, i]));
      const pos = (x) => (idx.has(x.name) ? idx.get(x.name) : 1e9);
      kids.sort((a, b) => pos(a) - pos(b) || (a.children ? 0 : 1) - (b.children ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      for (const k of kids) { if (k.children) await walk(k); else if (k instanceof TFile && k.extension === 'md' && this.isChapter(k)) out.push(k); }
    };
    await walk(this.plugin.chapterHome(folder));
    // the `chapter` property wins: Burn Notice with chapter: 16 is chapter 16, wherever its file sits
    return this.plugin.byChapterNumber(out);
  }
  // The number shown for a chapter: its `chapter` property, else its place in the list.
  chapterLabel(f, chapters) {
    const n = chNumber((this.app.metadataCache.getFileCache(f) || {}).frontmatter);
    return n != null ? n : chapters.indexOf(f) + 1;
  }
  // Create something in the project through the usual dialog, then open it. A chapter goes in the chapters folder.
  async createKind(k, folder, path) {
    const p = this.plugin;
    if (k === 'wiki') { p.newWikiEntry(path, '', (f) => f && p.openWiki(path, f.path)); return; }
    if (k === 'text') folder = await p.newChapterFolder(folder);
    new NewFileModal(this.app, folder, async (o) => {
      const f = await p.createKindFile(folder, o);
      if (!f) return;
      if (k === 'wiki') await p.openWiki(path);
      else if (k === 'outline') await p.openOutline(f);
      else if (k === 'cards') await p.openCardstack(f);
      else if (k === 'manuscript') await p.openManuscript(f);
      else await this.openFile(f);
    }, k, true).open();
  }
  // Open a chapter and put the cursor at its very end, ready to carry on.
  async pickUp(f) {
    await this.openFile(f);
    try {
      const view = this.leaf.view;
      if (view instanceof MarkdownView && view.editor) { const ed = view.editor, ln = ed.lastLine(); ed.setCursor({ line: ln, ch: ed.getLine(ln).length }); ed.focus(); }
    } catch { /* cursor placement is a nicety */ }
  }
  async drawProject(c) {
    const p = this.plugin, v = this.app.vault;
    const path = this.projectPath, name = path.split('/').pop();
    const folder = v.getAbstractFileByPath(path);
    const marker = v.getAbstractFileByPath(normalizePath(path + '/_project.md'));
    p.ctxFile = marker; p.checkNotepadContext(); p.followShelf();
    const top = c.createDiv({ cls: 'wr-hm-top' });
    this.btn(top, 'chevron-left', '', 'Back to Writing Projects', () => this.projectTo(null));
    const crumb = top.createEl('h2'); const cl = crumb.createSpan({ cls: 'wr-hm-crumb is-link', text: 'Writing Projects / ' }); cl.addEventListener('click', () => this.projectTo(null)); crumb.createSpan({ text: name }).setAttribute('dir', 'auto');
    const desk = c.createDiv({ cls: 'wr-dk' });
    const chapters = await this.orderedChapters(folder);
    const latest = chapters.slice().sort((x, y) => y.stat.mtime - x.stat.mtime)[0];
    const sel = chapters.find((f) => f.path === this.deskSel) || latest || null;
    const show = (f) => { this.deskSel = f ? f.path : null; this.draw(); };
    // left rail: views you open, plus New
    const rail = desk.createDiv({ cls: 'wr-dk-rail' });
    const rbtn = (icon, label, tip, fn) => {
      const b = rail.createEl('button', { cls: 'wr-dk-rbtn', attr: { 'aria-label': tip || label } });
      setIcon(b.createSpan({ cls: 'wr-dk-ricon' }), icon);
      b.createSpan({ cls: 'wr-dk-rlabel', text: label });
      b.addEventListener('click', fn);
      return b;
    };
    const open = {
      outline: () => p.openOutline(),
      organizer: () => p.openOrganizer(),
      wiki: () => p.openWiki(path),
      timeline: () => p.openTimeline(path),
      corkboard: () => p.openCorkboard(),
      manuscript: () => { const ms = p.findManuscripts(folder); if (ms.length) p.openManuscript(ms[0]); else this.createKind('manuscript', folder, path); },
    };
    for (const [key, icon, label, tip] of DESK_RAIL) rbtn(icon, label, tip, open[key]);
    rbtn('plus', 'New', 'Create something new', (ev) => {
      const m = new Menu();
      m.addItem((i) => i.setTitle('Chapter').setIcon('file-text').onClick(() => this.createKind('text', folder, path)));
      m.addSeparator();
      for (const [k, label, icon] of [['cards', 'Cards', 'layout-grid'], ['wiki', 'Wiki entry', 'users']]) m.addItem((i) => i.setTitle(label).setIcon(icon).onClick(() => this.createKind(k, folder, path)));
      m.addSeparator();
      for (const [k, label] of [['grid', 'Blank canvas']]) m.addItem((i) => i.setTitle(label).setIcon('layout-dashboard').onClick(() => this.createKind(k, folder, path)));
      m.showAtMouseEvent(ev);
    }).addClass('is-new');
    // the open book: contents on the left page, the last lines of the selected chapter on the right
    const mid = desk.createDiv({ cls: 'wr-dk-mid' });
    const book = mid.createDiv({ cls: 'wr-np-book' });
    const lp = book.createDiv({ cls: 'wr-np-page wr-np-left' });
    const rp = book.createDiv({ cls: 'wr-np-page wr-np-right' });
    const wc = new Map(); let words = 0;
    for (const f of chapters) { let n = 0; try { n = p.countWords(await v.cachedRead(f)); } catch { /* skip */ } wc.set(f.path, n); words += n; }
    lp.createDiv({ cls: 'wr-np-eyebrow', text: 'CONTENTS' });
    lp.createEl('h1', { cls: 'wr-np-title', text: name }).setAttribute('dir', 'auto');
    if (!chapters.length) lp.createDiv({ cls: 'wr-hm-sub', text: 'No chapters yet.' });
    chapters.forEach((f) => {
      const r = lp.createDiv({ cls: 'wr-np-ch' + (f === sel ? ' is-sel' : ''), attr: { role: 'button', tabindex: '0' } });
      r.createSpan({ cls: 'wr-np-num', text: String(this.chapterLabel(f, chapters)).padStart(2, '0') });
      r.createSpan({ cls: 'wr-np-chname', text: f.basename }).setAttribute('dir', 'auto');
      if (f === latest) setIcon(r.createSpan({ cls: 'wr-np-here', attr: { 'aria-label': 'Last edited' } }), 'bookmark');
      r.createSpan({ cls: 'wr-np-dots' });
      r.createSpan({ cls: 'wr-np-words', text: (wc.get(f.path) || 0).toLocaleString() });
      r.addEventListener('click', () => show(f));
      r.addEventListener('dblclick', () => this.openFile(f));
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(f); } });
    });
    const nc = lp.createEl('button', { cls: 'wr-np-new', text: '+ New chapter' });
    nc.addEventListener('click', () => this.createKind('text', folder, path));
    if (!sel) {
      rp.createDiv({ cls: 'wr-np-eyebrow', text: 'CHAPTER 1' });
      rp.createDiv({ cls: 'wr-dk-empty', text: 'Nothing written here yet.' });
      rp.createEl('button', { cls: 'mod-cta', text: 'Start the first chapter' }).addEventListener('click', () => this.createKind('text', folder, path));
    } else {
      rp.createDiv({ cls: 'wr-np-ribbon' });
      rp.createDiv({ cls: 'wr-np-eyebrow', text: 'CHAPTER ' + this.chapterLabel(sel, chapters) });
      rp.createEl('h2', { cls: 'wr-np-ctitle', text: sel.basename }).setAttribute('dir', 'auto');
      let raw = '';
      try { raw = await v.cachedRead(sel); } catch { /* unreadable */ }
      const paras = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).slice(-3);
      if (this._spComp) this.removeChild(this._spComp);
      this._spComp = new Component(); this.addChild(this._spComp);
      const act = rp.createDiv({ cls: 'wr-np-actions' });
      act.createEl('button', { cls: 'mod-cta', text: 'Pick up here' }).addEventListener('click', () => this.pickUp(sel));
      act.createEl('button', { cls: 'wr-dk-link', text: 'Open full chapter' }).addEventListener('click', () => this.openFile(sel));
      const lines = rp.createDiv({ cls: 'wr-dk-lines wr-np-lines markdown-rendered' });
      if (!paras.length) lines.createDiv({ cls: 'wr-dk-empty', text: 'Empty so far. Pick up here to begin.' });
      for (let i2 = 0; i2 < paras.length; i2++) {
        const fade = paras.length - 1 - i2;
        const el = lines.createDiv({ cls: 'wr-dk-p' + (fade === 2 ? ' is-far' : fade === 1 ? ' is-near' : '') });
        el.setAttribute('dir', 'auto');
        const t = paras[i2];
        try { await MarkdownRenderer.render(this.app, t.length > 900 ? t.slice(-900).replace(/^\S*\s/, '') : t, el, sel.path, this._spComp); } catch { el.setText(t); }
        if (fade === 0) (el.lastElementChild || el).createSpan({ cls: 'wr-dk-caret' });
      }
    }
    // under the book: progress as one italic line, the writing log, other files
    let rows = new Map();
    try { await p.flushLog(); const lf = v.getAbstractFileByPath(normalizePath(path + '/_writing-log.md')); if (lf instanceof TFile) rows = parseLog(await v.read(lf)); } catch (e) { console.error(e); }
    let days = 0, mins = 0;
    for (const r of rows.values()) { if (r.mins > 0 || r.added > 0) days++; mins += r.mins; }
    const foot = mid.createDiv({ cls: 'wr-np-foot' });
    foot.createSpan({ text: words.toLocaleString() + ' words so far' });
    if (days) { foot.createSpan({ text: days + (days === 1 ? ' day' : ' days') + ' written' }); foot.createSpan({ text: this.mins(mins) + ' at the desk' }); }
    foot.createEl('button', { cls: 'wr-dk-link', text: 'Writing log ›' }).addEventListener('click', () => p.openHistory());
    const chSet = new Set(chapters.map((f) => f.path));
    const others = this.newest(this.files(path).filter((f) => !chSet.has(f.path))).slice(0, 4);
    if (others.length) {
      const al = mid.createDiv({ cls: 'wr-np-foot wr-np-also' });
            for (const f of others) {
        const b = al.createEl('button', { cls: 'wr-np-alsob', attr: { 'aria-label': f.basename } });
        setIcon(b.createSpan({ cls: 'wr-np-alsoi' }), this.iconOf(f));
        b.createSpan({ text: f.basename }).setAttribute('dir', 'auto');
        b.addEventListener('click', () => this.openFile(f));
      }
    }
    // An older project with its chapters loose at the top: offer to move them into a Chapters folder.
    if (!p.chaptersFolder(folder) && p.chapterMoveCandidates(folder).length) {
      const mv = mid.createDiv({ cls: 'wr-np-foot wr-np-move' });
      mv.createSpan({ text: 'Chapters and working notes share the project folder.' });
      mv.createEl('button', { cls: 'wr-dk-link', text: 'Move the chapters into a Chapters folder…' }).addEventListener('click', () => new ChapterMoveModal(p, folder, () => this.draw()).open());
    }
  }
}
// Move an older project's chapters into a Chapters folder. Lists the notes at the top of the project, with the ones the
// outline or a manuscript links to ticked. Files are moved with Obsidian's own rename, so links to them keep working;
// nothing is deleted, and moving them back by hand is all it takes to undo.
class ChapterMoveModal extends Modal {
  constructor(plugin, folder, done) { super(plugin.app); this.plugin = plugin; this.folder = folder; this.done = done; }
  onOpen() {
    const c = this.contentEl, p = this.plugin;
    this.titleEl.setText('Move chapters into a folder');
    c.addClass('wr-ex');
    const plan = p.chapterMoveCandidates(this.folder);
    c.createEl('p', { text: 'Ticked notes move into the folder below. Links to them keep working, and nothing is deleted. Notes you leave unticked stay where they are, as working notes.' });
    const r = c.createDiv({ cls: 'wr-ex-row' });
    r.createSpan({ cls: 'wr-ex-lab', text: 'Folder' });
    const name = r.createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto' } });
    name.value = 'Chapters';
    const list = c.createDiv({ cls: 'wr-cc-list' });
    const boxes = [];
    for (const it of plan) {
      const row = list.createEl('label', { cls: 'wr-cc-row' });
      const box = row.createEl('input', { attr: { type: 'checkbox' } });
      box.checked = it.tick;
      row.createSpan({ text: ' ' + it.name.replace(/\.md$/i, '') + (it.tick ? '' : '  (not in the outline or manuscript)') }).setAttribute('dir', 'auto');
      boxes.push({ it, box });
    }
    const foot = c.createDiv({ cls: 'wr-cc-foot' });
    const status = foot.createSpan({ cls: 'wr-ex-status' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const go = foot.createEl('button', { text: 'Move', cls: 'mod-cta' });
    go.addEventListener('click', async () => {
      const dir = name.value.trim();
      if (!dir || /[\\/:*?"<>|]/.test(dir) || dir.startsWith('_') || dir.startsWith('.')) { status.setText('Pick a plain folder name, for example Chapters.'); return; }
      const names = boxes.filter((b) => b.box.checked).map((b) => b.it.name);
      if (!names.length) { status.setText('Tick at least one chapter.'); return; }
      go.disabled = true;
      try {
        const res = await p.moveChaptersToFolder(this.folder, dir, names);
        new Notice('Moved ' + res.moved + (res.moved === 1 ? ' chapter' : ' chapters') + ' into ' + dir + '.' + (res.skipped.length ? ' Left in place (a file with that name is already in ' + dir + '): ' + res.skipped.join(', ') + '.' : ''));
        this.close();
        if (this.done) this.done();
      } catch (e) { console.error(e); status.setText('Failed: ' + (e && e.message ? e.message : e)); go.disabled = false; }
    });
  }
  onClose() { this.contentEl.empty(); }
}
// "Set wiki categories from folders": writes wiki-category into the entries of an older wiki whose only category is the folder they sit in.
class WikiCategoryModal extends Modal {
  constructor(plugin, projectPath, done) { super(plugin.app); this.plugin = plugin; this.projectPath = projectPath; this.done = done; }
  onOpen() {
    const c = this.contentEl, plan = this.plugin.wikiMigrationPlan(this.projectPath);
    c.createEl('h3', { text: 'Set wiki categories from folders' });
    if (!plan.length) { c.createDiv({ cls: 'wr-hm-sub', text: 'Nothing to do: every wiki entry either has a category already or is not in a category folder.' }); return; }
    c.createDiv({ cls: 'wr-hm-sub', text: plan.length + (plan.length === 1 ? ' entry sits' : ' entries sit') + ' in a folder that works as its category, but ' + (plan.length === 1 ? 'has' : 'have') + ' no wiki-category property yet. This writes the category into each note’s properties. The notes stay where they are, and nothing else in them changes.' });
    const box = c.createDiv({ cls: 'wr-wk-plan' });
    for (const g of wkGroups(plan.map((x) => ({ key: x.key, name: x.file.basename })))) {
      box.createDiv({ cls: 'wr-wk-plan-h', text: g.label + ' (' + g.items.length + ')' });
      box.createDiv({ cls: 'wr-hm-sub', text: g.items.map((x) => x.name).join(', ') }).setAttribute('dir', 'auto');
    }
    const row = c.createDiv({ cls: 'wr-np-modal-row' });
    row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const go = row.createEl('button', { text: 'Set categories', cls: 'mod-cta' });
    go.addEventListener('click', async () => {
      go.disabled = true;
      try {
        const done = await this.plugin.wikiApplyPlan(plan);
        this.close();
        const frag = activeDocument.createDocumentFragment(), nb = frag.createDiv({ cls: 'wr-rp-notice' });
        nb.createDiv({ text: 'Set the category of ' + done.length + (done.length === 1 ? ' wiki entry.' : ' wiki entries.') });
        let note = null;
        if (done.length) nb.createEl('button', { text: 'Undo' }).addEventListener('click', async (e) => { e.stopPropagation(); if (note) note.hide(); const n = await this.plugin.wikiUndoPlan(done); new Notice('Undone: ' + n + (n === 1 ? ' entry' : ' entries') + ' back as before.'); if (this.done) this.done(); });
        note = new Notice(frag, 20000);
        if (this.done) this.done();
      } catch (e) { console.error(e); new Notice('Could not set the categories: ' + (e && e.message ? e.message : e)); go.disabled = false; }
    });
  }
  onClose() { this.contentEl.empty(); }
}
// ---------------------------------------------------------------------------------------------
// Wiki tab: the story bible of one project. An index on the left (entries = notes with
// type: wiki, categories = subfolders of the project's Wiki folder, drag to move) and the
// selected entry on the right. Everything lives in the notes: title = file name, aliases and
// quick facts = frontmatter, body = plain markdown.
// ---------------------------------------------------------------------------------------------
// ---- Wiki categories ----
// A wiki entry's category is the property wiki-category in its note (character, location, event, object, group, term,
// or any name the writer makes up). Older wikis used folders: an entry with no wiki-category takes the category of the
// folder it sits in (the first folder under the project's Wiki folder). A wiki-category that is present but empty
// means "no category", even in a folder.
const WK_CAT_PROP = 'wiki-category';
const WK_CATS = [['character', 'Character', 'Characters'], ['location', 'Location', 'Locations'], ['event', 'Event', 'Events'], ['object', 'Object', 'Objects'], ['group', 'Group', 'Groups'], ['term', 'Term', 'Terms']];
// Other names for the built-in categories, in a property or as a folder name (lower case).
const WK_ALIASES = {
  character: ['characters', 'person', 'people', 'דמות', 'דמויות'],
  location: ['locations', 'place', 'places', 'מקום', 'מקומות'],
  event: ['events', 'אירוע', 'אירועים'],
  object: ['objects', 'item', 'items', 'חפץ', 'חפצים'],
  group: ['groups', 'organization', 'organizations', 'faction', 'factions', 'קבוצה', 'קבוצות'],
  term: ['terms', 'concept', 'concepts', 'מונח', 'מונחים'],
};
// A category name as a key: trimmed and lower case, with the other names of a built-in category turned into it.
function wkKey(v) {
  const k = String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toLowerCase();
  for (const [id] of WK_CATS) if (k === id || WK_ALIASES[id].includes(k)) return id;
  return k;
}
const wkIsBuiltin = (key) => WK_CATS.some((c) => c[0] === key);
function wkLabel(key, plural) {
  const c = WK_CATS.find((x) => x[0] === key);
  if (c) return plural ? c[2] : c[1];
  return key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Uncategorized';
}
// The category a note has: { key, source }. source is 'property', 'folder', or '' (none). fm: the note's properties.
function wkCategoryOf(fm, projectPath, path) {
  if (fm && Object.prototype.hasOwnProperty.call(fm, WK_CAT_PROP)) {
    const v = fm[WK_CAT_PROP];
    return { key: typeof v === 'string' || typeof v === 'number' ? wkKey(v) : '', source: 'property' };
  }
  const dirs = String(path).slice(String(projectPath).length + 1).split('/').slice(0, -1);
  if (dirs[0] === 'Wiki') dirs.shift();
  const key = dirs.length ? wkKey(dirs[0]) : '';
  return { key, source: key ? 'folder' : '' };
}
// Entries ([{ key, ... }]) in groups: the built-in categories first (in their order), then the writer's own by name, then no category.
function wkGroups(items) {
  const by = new Map();
  for (const it of items) { if (!by.has(it.key)) by.set(it.key, { key: it.key, label: wkLabel(it.key, true), items: [] }); by.get(it.key).items.push(it); }
  const rank = (g) => (g.key === '' ? 2 : wkIsBuiltin(g.key) ? 0 : 1);
  return [...by.values()].sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? WK_CATS.findIndex((c) => c[0] === a.key) - WK_CATS.findIndex((c) => c[0] === b.key) : a.label.localeCompare(b.label)));
}
// The categories to offer in a menu: every built-in one, then the writer's own that notes use: [[key, label]].
function wkOptions(usedKeys) {
  const custom = [...new Set(usedKeys || [])].filter((k) => k && !wkIsBuiltin(k)).sort((a, b) => a.localeCompare(b));
  return WK_CATS.map((c) => [c[0], c[1]]).concat(custom.map((k) => [k, wkLabel(k)]));
}
// A template from the settings as a note's body: '' when there is none, otherwise ending in a newline.
function wkTemplateText(t) { return typeof t === 'string' && t.trim() ? t.replace(/\r\n?/g, '\n').replace(/\n*$/, '\n') : ''; }
// The categories the settings offer a template box for: the built-in ones, then every other one the writer made or gave a template, then No category.
function wkTemplateCats(extra) {
  return wkOptions(extra).concat([['', 'No category']]);
}
// What "Set wiki categories from folders" would do: the entries with a folder category and no property. list: [{ key, source, ... }].
function wkPlan(list) { return list.filter((x) => x.source === 'folder' && x.key); }
// A category as YAML: plain when that is safe, quoted otherwise.
function wkYamlValue(v) { return /^[\p{L}][\p{L}\p{N} _-]*$/u.test(v) && !/^(true|false|null|yes|no|on|off|y|n)$/i.test(v) ? v : JSON.stringify(v); }

// A character's name in parts: "Momo Kiki" gives Momo and Kiki, so each is underlined on its own. Left out: single words,
// initials and titles ("J.", "Dr."), and particles ("van", "de", "בן") that would underline ordinary text.
const WK_PARTICLES = new Set(['van', 'von', 'der', 'den', 'de', 'del', 'della', 'di', 'da', 'du', 'la', 'le', 'al', 'el', 'bin', 'ibn', 'abu', 'of', 'the', 'בן', 'בר', 'בת', 'אבו', 'אל', 'דה']);
function wkNameParts(name) {
  const words = String(name == null ? '' : name).trim().split(/\s+/).filter(Boolean), out = [];
  if (words.length < 2) return out;
  for (const w0 of words) {
    const w = w0.replace(/^[("'“‘]+|[)"'”’,;:!?]+$/g, '');
    if (w.length < 2 || w.endsWith('.') || WK_PARTICLES.has(w.toLowerCase())) continue;
    if (w[0] === w[0].toLowerCase() && w[0] !== w[0].toUpperCase()) continue;   // a lower-case word in a Latin name is a particle
    if (!out.some((x) => x.toLowerCase() === w.toLowerCase())) out.push(w);
  }
  return out;
}
// The parts to add as aliases: not already aliases of this entry, and not a name or alias of another entry (two Danas stay apart).
function wkAliasesToAdd(name, have, taken) {
  const h = new Set((have || []).map((x) => String(x).trim().toLowerCase())), t = taken || new Set();
  return wkNameParts(name).filter((x) => !h.has(x.toLowerCase()) && !t.has(x.toLowerCase()));
}

// ---- Wiki hints: names that appear in the chapters but have no wiki entry ----
// No AI: a name is a run of capitalised words (up to four) that the text never writes in lower case, seen often enough. A single
// word also has to turn up somewhere other than the start of a sentence, where every word is capitalised. Writing without capitals
// (Hebrew) gives nothing here; the timeline's own characters and locations cover that.
const WK_NOT_NAMES = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'mr', 'mrs', 'ms', 'dr', 'sir', 'madam', 'god', 'christmas', 'english', 'chapter']);
function wkFindNames(texts, knownNames, opts) {
  const o = opts || {}, minOne = o.minOne || 3, minMany = o.minMany || 2, limit = o.limit || 60;
  const WORD = /\p{L}[\p{L}'’-]*/gu, SENT = /[.!?…:;"“”‘«»(—–-]/, lower = new Set(), midCap = new Set(), docs = [];
  // pass 1: every word, whether it opens a sentence, the words the text writes in lower case, the capitalised words met mid-sentence
  for (const text of texts) {
    const t = String(text), words = [];
    for (const m of t.matchAll(WORD)) {
      // "Gloria's" counts as Gloria; a contraction ("I'd", "I've", "Don't") is never a name
      const raw = m[0].replace(/['’-]+$/, ''), w = raw.replace(/['’]s$/i, ''), pre = t.slice(0, m.index).replace(/[ \t\u00a0*_#>]+$/, '');
      const contraction = /['’](d|ve|ll|re|m|t)$/i.test(raw);
      const start = pre === '' || /\n$/.test(pre) || SENT.test(pre[pre.length - 1]);
      if (/^\p{Ll}/u.test(w)) lower.add(w.toLowerCase()); else if (/^\p{Lu}/u.test(w) && !start) midCap.add(w.toLowerCase());
      words.push({ w, a: m.index, b: m.index + w.length, start, contraction });
    }
    docs.push({ t, words });
  }
  const known = new Set([...knownNames].map((n) => String(n).toLowerCase())), knownWords = new Set();
  for (const n of known) for (const w of n.split(/\s+/)) knownWords.add(w);
  const seen = new Map();
  // pass 2: runs of capitalised words; a word that opens a sentence only counts as part of a name if it is a capitalised name elsewhere ("Then Avi" is Avi)
  for (const { t, words } of docs) {
    let i = 0;
    while (i < words.length) {
      if (!/^\p{Lu}/u.test(words[i].w)) { i++; continue; }
      let j = i;
      while (j + 1 < words.length && /^\p{Lu}/u.test(words[j + 1].w) && /^[ \u00a0]$/.test(t.slice(words[j].b, words[j + 1].a))) j++;
      const bad = (k) => { const l = words[k].w.toLowerCase(); return words[k].contraction || lower.has(l) || WK_NOT_NAMES.has(l) || words[k].w.length < 2 || (words[k].start && !midCap.has(l)); };
      let from = i, to = j;
      while (from <= to && bad(from)) from++;
      while (to >= from && bad(to)) to--;
      if (from <= to && to - from < 4) {
        const name = words.slice(from, to + 1).map((x) => x.w).join(' '), key = name.toLowerCase(), r = seen.get(key) || { name, count: 0, mid: 0, words: to - from + 1 };
        r.count++; if (!words[from].start) r.mid++;
        seen.set(key, r);
      }
      i = j + 1;
    }
  }
  const out = [];
  for (const [key, r] of seen) {
    if (known.has(key) || key.split(' ').every((w) => knownWords.has(w))) continue;
    if (r.words === 1 ? r.count < minOne || r.mid < 1 : r.count < minMany) continue;
    out.push({ name: r.name, count: r.count });
  }
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

const WK_VIEW = 'writing-den-wiki';
const WK_RESERVED = new Set(['type', 'aliases', 'alias', 'tags', 'description', 'cssclasses', 'detect', 'flag', 'target', 'favorite', 'created', WK_CAT_PROP, 'timeline-id']);
class WikiView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf); this.plugin = plugin; this.projectPath = null; this.sel = null; this.q = ''; this.collapsed = new Set(); this.curCat = ''; this.drag = null; this._t = null; this._save = null;
  }
  getViewType() { return WK_VIEW; }
  getDisplayText() { return this.projectPath ? 'Wiki · ' + this.projectPath.split('/').pop() : 'Wiki'; }
  getIcon() { return 'users'; }
  getState() { return { project: this.projectPath, sel: this.sel }; }
  async setState(state, result) {
    await this.flushBody();
    this.projectPath = state && state.project ? state.project : null;
    this.sel = state && state.sel ? state.sel : null;
    await super.setState(state, result);
    await this.draw();
  }
  async onOpen() {
    this.contentEl.addClass('wr-wk');
    const later = () => { window.clearTimeout(this._t); this._t = window.setTimeout(() => { if (this.contentEl.isConnected && !this.contentEl.querySelector('textarea:focus, input:focus')) this.draw(); }, 600); };
    for (const ev of ['create', 'delete', 'rename']) this.registerEvent(this.app.vault.on(ev, later));
    this.registerEvent(this.app.metadataCache.on('changed', later));
    await this.draw();
  }
  async onClose() { window.clearTimeout(this._t); await this.flushBody(); }
  // ---- data ----
  get root() { return this.projectPath + '/Wiki'; }
  catOf(f) { return wkCategoryOf(this.fmOf(f), this.projectPath, f.path).key; }
  fmOf(f) { return (this.app.metadataCache.getFileCache(f) || {}).frontmatter || {}; }
  entries() {
    const p = this.projectPath + '/';
    return this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(p) && !f.name.startsWith('_') && this.fmOf(f).type === 'wiki').sort((a, b) => a.basename.localeCompare(b.basename));
  }
  aliasesOf(f) { let al = this.fmOf(f).aliases || this.fmOf(f).alias || []; if (typeof al === 'string') al = al.split(','); return al.map((x) => String(x).trim()).filter(Boolean); }
  groups(files) {
    const gs = wkGroups(files.map((f) => ({ f, key: this.catOf(f) })));
    for (const k of this.plugin.wikiExtraCats(this.projectPath)) if (!gs.some((g) => g.key === k)) gs.push({ key: k, label: wkLabel(k, true), items: [] });   // a category made with "New category" shows at once, empty
    return gs;
  }
  // ---- drawing ----
  async draw() {
    const c = this.contentEl;
    c.empty();
    if (!this.projectPath) { c.createDiv({ cls: 'wr-hm-empty', text: 'Open the wiki from a project (Writing Projects, then a project, then Wiki).' }); return; }
    const p = this.plugin;
    const top = c.createDiv({ cls: 'wr-hm-top' });
    const back = top.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Back to the project' } });
    setIcon(back.createSpan({ cls: 'wr-hm-btn-icon' }), 'chevron-left'); back.createSpan({ text: p.backLabel(this.projectPath) });
    back.addEventListener('click', () => p.goProject(p.leafOf(c), this.projectPath));
    const h = top.createEl('h2'); const hl = h.createSpan({ cls: 'wr-hm-crumb is-link', text: this.projectPath.split('/').pop() + ' / ' }); hl.addEventListener('click', () => p.goProject(p.leafOf(c), this.projectPath)); h.createSpan({ text: 'Wiki' });
    const body = c.createDiv({ cls: 'wr-wk-body' });
    const side = body.createDiv({ cls: 'wr-wk-side' }), main = body.createDiv({ cls: 'wr-wk-main' });
    this.drawIndex(side); this.loadHints();
    const f = this.sel && this.app.vault.getAbstractFileByPath(this.sel);
    if (f instanceof TFile && this.fmOf(f).type === 'wiki') await this.drawEntry(main, f);
    else { this.sel = null; this.drawEmpty(main); }
  }
  drawEmpty(m) {
    const box = m.createDiv({ cls: 'wr-wk-empty' });
    box.createEl('h3', { text: 'Your story bible' });
    box.createDiv({ cls: 'wr-hm-sub', text: 'Keep characters, locations, events, objects and terms here. Their names are underlined in your chapters, and Cmd/Ctrl+click opens the entry. Categories are optional: a flat list of entries is a perfectly good wiki.' });
    const row = box.createDiv({ cls: 'wr-wk-empty-btns' });
    const a = row.createEl('button', { cls: 'mod-cta', text: '+ Add an entry' }); a.addEventListener('click', () => this.newEntry());
    const b = row.createEl('button', { text: 'Add a category' }); b.addEventListener('click', () => this.newCategory());
    box.createDiv({ cls: 'wr-hm-sub', text: 'Drag an entry onto a category to change its category. Right-click for more.' });
  }
  drawIndex(side) {
    const q = side.createEl('input', { cls: 'wr-wk-search', attr: { type: 'search', placeholder: 'Search wiki…', dir: 'auto' } });
    q.value = this.q;
    const list = side.createDiv({ cls: 'wr-wk-list' });
    const fill = () => {
      list.empty();
      const needle = this.q.trim().toLowerCase();
      if (needle) {
        const hits = this.entries().filter((f) => (f.basename + ' ' + this.aliasesOf(f).join(' ')).toLowerCase().includes(needle));
        if (!hits.length) list.createDiv({ cls: 'wr-hm-sub wr-wk-none', text: 'No matches.' });
        for (const f of hits) this.entryRow(list, f, 0);
        return;
      }
      const groups = this.groups(this.entries());
      const extra = ['character', 'location'].filter((k) => this.hintsFor(k).length && !groups.some((g) => g.key === k));   // suggestions with no group to sit in yet
      if (!groups.length && !extra.length) list.createDiv({ cls: 'wr-hm-sub wr-wk-none', text: 'Nothing here yet.' });
      if (groups.length === 1 && groups[0].key === '') for (const it of groups[0].items) this.entryRow(list, it.f, 0);   // no categories: a flat list
      else for (const g of groups) this.drawGroup(list, g);
      for (const k of extra) this.drawGroup(list, { key: k, label: wkLabel(k, true), items: [] });
    };
    this._fill = fill;
    q.addEventListener('input', () => { this.q = q.value; fill(); });
    fill();
    const foot = side.createDiv({ cls: 'wr-wk-foot' });
    const ne = foot.createEl('button', { cls: 'wr-hm-btn' }); setIcon(ne.createSpan({ cls: 'wr-hm-btn-icon' }), 'plus'); ne.createSpan({ text: 'New entry' }); ne.addEventListener('click', () => this.newEntry());
    const nc = foot.createEl('button', { cls: 'wr-hm-btn' }); setIcon(nc.createSpan({ cls: 'wr-hm-btn-icon' }), 'tag'); nc.createSpan({ text: 'New category' }); nc.addEventListener('click', () => this.newCategory());
    const plan = this.plugin.wikiMigrationPlan(this.projectPath);
    if (plan.length) { const mb = foot.createEl('button', { cls: 'wr-hm-btn', text: 'Set categories from folders (' + plan.length + ')', attr: { 'aria-label': 'Write the category of ' + plan.length + ' entries that only have a folder as their category' } }); mb.addEventListener('click', () => new WikiCategoryModal(this.plugin, this.projectPath, () => this.draw()).open()); }
  }
  drawGroup(list, g) {
    const open = !this.collapsed.has(g.key);
    const row = list.createDiv({ cls: 'wr-wk-row wr-wk-cat' + (this.curCat === g.key ? ' is-cur' : '') });
    setIcon(row.createSpan({ cls: 'wr-wk-ico' }), open ? 'chevron-down' : 'chevron-right');
    setIcon(row.createSpan({ cls: 'wr-wk-ico' }), 'tag');
    row.createSpan({ cls: 'wr-wk-name', text: g.label }).setAttribute('dir', 'auto');
    row.createSpan({ cls: 'wr-wk-count', text: String(g.items.length) });
    row.addEventListener('click', () => { this.curCat = g.key; if (open) this.collapsed.add(g.key); else this.collapsed.delete(g.key); this.draw(); });
    row.addEventListener('contextmenu', (e) => this.catMenu(e, g));
    // The whole category takes a drop, not just its title: dropping on any entry in it (or a suggestion) files the dragged entry there.
    const takeDrop = (el) => {
      el.addEventListener('dragover', (e) => { if (this.drag) { e.preventDefault(); row.addClass('is-drop'); } });
      el.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !row.contains(e.relatedTarget)) row.removeClass('is-drop'); });
      el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); row.removeClass('is-drop'); this.dropOn(g.key); });
    };
    takeDrop(row);
    if (open) { for (const it of g.items) takeDrop(this.entryRow(list, it.f, 1)); for (const h of this.hintsFor(g.key)) takeDrop(this.hintRow(list, h)); }
  }
  // ---- suggestions: names with no entry yet, greyed out ----
  loadHints() {
    const pp = this.projectPath;
    this.plugin.wikiHints(pp).then((h) => {
      if (this.projectPath !== pp || !this.contentEl.isConnected) return;
      const same = JSON.stringify(h) === JSON.stringify(this.hints);
      this.hints = h;
      if (!same && this._fill && !this.q.trim()) this._fill();
    }).catch((e) => console.error('Writer’s Den wiki hints', e));
  }
  // [{ name, count?, id?, kind }]: the timeline's first (they are certain), then names found in the text.
  hintsFor(cat) {
    const h = this.hints;
    if (!h) return [];
    if (cat === 'character') return h.timeline.character.map((x) => ({ name: x.name, id: x.id, kind: 'character', from: 'timeline' })).concat(h.text.map((x) => ({ name: x.name, count: x.count, from: 'text' })));
    if (cat === 'location') return h.timeline.location.map((x) => ({ name: x.name, id: x.id, kind: 'location', from: 'timeline' }));
    return [];
  }
  hintRow(list, h) {
    const row = list.createDiv({ cls: 'wr-wk-row wr-wk-e1 wr-wk-hint', attr: { tabindex: '0', role: 'button', title: h.from === 'timeline' ? 'In your timeline, with no wiki entry. Click to make one.' : 'Appears ' + h.count + ' times in your chapters, with no wiki entry. Click to make a character note.' } });
    setIcon(row.createSpan({ cls: 'wr-wk-ico' }), 'file-plus');
    row.createSpan({ cls: 'wr-wk-name', text: h.name }).setAttribute('dir', 'auto');
    row.createSpan({ cls: 'wr-wk-count', text: h.from === 'timeline' ? 'timeline' : '×' + h.count });
    const make = (cat) => this.makeFromHint(h, cat);
    row.addEventListener('click', () => make(h.kind || 'character'));
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); make(h.kind || 'character'); } });
    row.addEventListener('contextmenu', (e) => this.hintMenu(e, h, make));
    return row;
  }
  hintMenu(e, h, make) {
    e.preventDefault();
    const m = new Menu();
    for (const [k, l] of wkOptions([])) m.addItem((i) => i.setTitle('Make a ' + l.toLowerCase() + ' note').setIcon('file-plus').onClick(() => make(k)));
    m.addSeparator();
    m.addItem((i) => i.setTitle('Not a name: hide it').setIcon('eye-off').onClick(async () => { await this.plugin.wikiHideHint(this.projectPath, h.name); this.hints = null; this.loadHints(); this.draw(); }));
    m.showAtMouseEvent(e);
  }
  async makeFromHint(h, cat) {
    const f = await this.plugin.createWikiNote(this.projectPath, { cat, name: tlNoteName(h.name) });
    if (!f) return;
    if (h.id) await this.plugin.tlAttachNote(this.projectPath, h.kind === 'location' ? 'location' : 'character', h.id, f.path);
    this.hints = null; this.sel = f.path; this.curCat = cat; this.draw();
  }
  entryRow(list, f, depth) {
    const row = list.createDiv({ cls: 'wr-wk-row' + (this.sel === f.path ? ' is-sel' : '') });
    row.addClass(depth ? 'wr-wk-e1' : 'wr-wk-e0');
    setIcon(row.createSpan({ cls: 'wr-wk-ico' }), 'file-text');
    row.createSpan({ cls: 'wr-wk-name', text: f.basename }).setAttribute('dir', 'auto');
    row.setAttribute('draggable', 'true');
    row.addEventListener('click', async () => { await this.flushBody(); this.sel = f.path; this.curCat = this.catOf(f); this.draw(); });
    row.addEventListener('contextmenu', (e) => this.entryMenu(e, f));
    row.addEventListener('dragstart', (e) => { this.drag = f.path; e.dataTransfer.setData('text/plain', f.path); });
    row.addEventListener('dragend', () => { this.drag = null; });
    return row;
  }
  // ---- actions ----
  // New entry: the plugin asks for the name and category and makes the note (in Wiki, or the folder an older wiki kept that category in).
  newEntry(cat) { this.plugin.newWikiEntry(this.projectPath, typeof cat === 'string' ? cat : this.curCat, (f) => { if (f) { this.sel = f.path; this.draw(); } }); }
  newCategory() {
    new NameModal(this.app, 'New category', '', async (v) => { const key = wkKey(v); if (!key) return; await this.plugin.wikiAddCat(this.projectPath, key); this.curCat = key; this.collapsed.delete(key); this.draw(); }).open();   // the category appears as an empty group; drag entries in, or use + New entry
  }
  // Sets an entry's category. An empty one is kept as an explicit "no category", so a folder does not bring one back.
  async setCategory(f, key) {
    await this.setFm(f, (y) => { y[WK_CAT_PROP] = key; });
    if (key === 'character') await this.plugin.wikiAddNameAliases(f, 'character');
    if (key === 'event') await this.plugin.wikiLinkEvent(f, {});   // an entry that becomes an event goes on the timeline (its date is set below the category)
  }
  async dropOn(key) {
    const src = this.drag; this.drag = null;
    const f = src && this.app.vault.getAbstractFileByPath(src);
    if (f instanceof TFile && this.catOf(f) !== key) await this.setCategory(f, key);
  }
  entryMenu(e, f) {
    e.preventDefault();
    const m = new Menu();
    m.addItem((i) => i.setTitle('Open in editor').setIcon('file-text').onClick(() => this.openNote(f)));
    m.addItem((i) => i.setTitle('Delete').setIcon('trash').onClick(async () => { await this.app.fileManager.trashFile(f); if (this.sel === f.path) this.sel = null; this.draw(); }));
    m.showAtMouseEvent(e);
  }
  catMenu(e, g) {
    e.preventDefault();
    const m = new Menu();
    if (!g.items.length && g.key && !wkIsBuiltin(g.key)) m.addItem((i) => i.setTitle('Delete this empty category').setIcon('trash').onClick(async () => { await this.plugin.wikiDropCat(this.projectPath, g.key); this.draw(); }));
    if (g.items.length && g.key && !wkIsBuiltin(g.key)) m.addItem((i) => i.setTitle('Rename category').setIcon('pencil').onClick(() => {
      new NameModal(this.app, 'Rename category', g.label, async (v) => { const key = wkKey(v); if (!key || key === g.key) return; for (const it of g.items) await this.setCategory(it.f, key); this.draw(); }).open();
    }));
    if (g.key) m.addItem((i) => i.setTitle('Remove this category from its entries').setIcon('x').onClick(async () => { for (const it of g.items) await this.setCategory(it.f, ''); this.draw(); }));
    if (g.key === 'character') m.addItem((i) => i.setTitle('Add first and last names as aliases').setIcon('tags').onClick(async () => { await this.plugin.wikiAddNameAliasesAll(this.projectPath); this.draw(); }));
    m.addItem((i) => i.setTitle('New entry in ' + g.label.toLowerCase()).setIcon('plus').onClick(() => this.newEntry(g.key)));
    m.showAtMouseEvent(e);
  }
  async openNote(f) {
    const leaf = this.app.workspace.getLeaf('tab');
    await leaf.openFile(f);
    if (leaf.view instanceof MarkdownView) this.plugin.addToDen(leaf);
  }
  async setFm(f, fn) { await this.flushBody(); await this.app.fileManager.processFrontMatter(f, fn); }
  // ---- the entry ----
  // An event entry's date: Day, Month and Year boxes that edit its event on the project's timeline (made on the first date).
  async drawEventDate(m, f) {
    const row = m.createDiv({ cls: 'wr-wk-catrow wr-wk-daterow' });
    row.createSpan({ cls: 'wr-wk-lab', text: 'Date' });
    const erow = m.createDiv({ cls: 'wr-wk-catrow wr-wk-daterow' });   // the optional end, placed now so it sits right under the date
    const ev = await this.plugin.wikiEventOf(f), parts = tlPartsOfDate(ev ? ev.date : null);
    const tl = () => this.plugin.openTimeline(this.projectPath, ev ? ev.id : undefined);
    if (!parts) {   // relative to another event: only the timeline can edit that
      row.createSpan({ cls: 'wr-hm-sub', text: ev.date.n + ' ' + ev.date.unit + ' from another event. ' });
      const b = row.createEl('button', { cls: 'wr-hm-btn', text: 'Edit in the timeline' }); b.addEventListener('click', tl);
      erow.remove();
      return;
    }
    const boxes = row.createDiv({ cls: 'wr-wk-datebox' });
    let start = ev ? ev.date : null, endB = null;
    tlDateBoxes(boxes, parts, async (date, problem) => { if (problem) return; start = date; if (endB) endB.recheck(); await this.plugin.wikiLinkEvent(f, { date }); });
    // the optional end, for an event that lasts a while; the timeline draws it as a bar from start to end
    erow.createSpan({ cls: 'wr-wk-lab', text: 'Ends' });
    endB = tlDateBoxes(erow.createDiv({ cls: 'wr-wk-datebox' }), tlPartsOfDate(ev && ev.end ? ev.end : null) || {}, async (end, problem) => { if (!problem) await this.plugin.wikiLinkEvent(f, { end: end || null }); }, false, { end: true, check: (end) => tlEndProblem(start, end) });
    if (ev) { const b = row.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Show this event on the timeline' } }); setIcon(b.createSpan({ cls: 'wr-hm-btn-icon' }), 'clock'); b.createSpan({ text: 'Timeline' }); b.addEventListener('click', tl); }
  }
  async drawEntry(m, f) {
    const fm = this.fmOf(f);
    const head = m.createDiv({ cls: 'wr-wk-head' });
    const title = head.createEl('input', { cls: 'wr-wk-title', attr: { type: 'text', dir: 'auto', 'aria-label': 'Entry name' } });
    title.value = f.basename;
    title.addEventListener('change', async () => {
      const v = title.value.trim();
      if (!v || v === f.basename) { title.value = f.basename; return; }
      if (/[\\/:*?"<>|]/.test(v)) { new Notice('The name cannot contain \\ / : * ? " < > |'); title.value = f.basename; return; }
      const to = f.parent.path + '/' + v + '.md';
      if (this.app.vault.getAbstractFileByPath(to)) { new Notice('That name is taken.'); title.value = f.basename; return; }
      await this.flushBody(); await this.app.fileManager.renameFile(f, to); this.sel = to; this.draw();
    });
    const rel = f.parent.path === this.projectPath || f.parent.path === this.root ? '' : f.parent.path.startsWith(this.root + '/') ? f.parent.path.slice(this.root.length + 1) : f.parent.path.slice(this.projectPath.length + 1);
    head.createDiv({ cls: 'wr-hm-sub', text: rel ? 'in ' + rel : 'top level' });
    const open = head.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Open this note in the editor' } });
    setIcon(open.createSpan({ cls: 'wr-hm-btn-icon' }), 'external-link'); open.createSpan({ text: 'Open in editor' });
    open.addEventListener('click', () => this.openNote(f));
    const cr = m.createDiv({ cls: 'wr-wk-catrow' });
    cr.createSpan({ cls: 'wr-wk-lab', text: 'Category' });
    const cur = this.catOf(f), cs = cr.createEl('select', { cls: 'wr-wk-catsel', attr: { 'aria-label': 'Category' } });
    for (const [k, l] of [['', 'None']].concat(wkOptions(this.entries().map((x) => this.catOf(x)).concat(cur, this.plugin.wikiExtraCats(this.projectPath))), [['__new__', 'New category…']])) { const o = cs.createEl('option', { text: l, value: k }); if (k === cur) o.selected = true; }
    cs.addEventListener('change', () => {
      if (cs.value !== '__new__') { this.setCategory(f, cs.value); return; }
      cs.value = cur;
      new NameModal(this.app, 'New category', '', (v) => { const key = wkKey(v); if (key) this.setCategory(f, key); }).open();
    });
    if (cur === 'event') this.drawEventDate(m, f).catch((e) => console.error('Writer’s Den event date', e));   // the row is placed at once; its boxes fill in when the timeline is read
    const relBox = cur === 'character' ? m.createDiv({ cls: 'wr-wk-rel' }) : null;   // placed below the description once it exists, and filled in when the timeline is read
    const desc = m.createEl('input', { cls: 'wr-wk-desc', attr: { type: 'text', dir: 'auto', placeholder: 'Description (optional)', maxlength: '200' } });
    desc.value = fm.description ? String(fm.description) : '';
    desc.addEventListener('change', () => this.setFm(f, (x) => { const v = desc.value.trim(); if (v) x.description = v; else delete x.description; }));
    // aliases
    const al = m.createDiv({ cls: 'wr-wk-aliases' });
    al.createSpan({ cls: 'wr-wk-lab', text: 'Aliases' });
    for (const a of this.aliasesOf(f)) {
      const chip = al.createSpan({ cls: 'wr-wk-chip' }); chip.createSpan({ text: a }).setAttribute('dir', 'auto');
      const x = chip.createSpan({ cls: 'wr-wk-chip-x', text: '×', attr: { 'aria-label': 'Remove alias' } });
      x.addEventListener('click', () => this.setFm(f, (y) => { const cur = this.aliasesOf(f).filter((z) => z !== a); if (cur.length) { y.aliases = cur; delete y.alias; } else { delete y.aliases; delete y.alias; } }));
    }
    const add = al.createEl('input', { cls: 'wr-wk-chip-in', attr: { type: 'text', dir: 'auto', placeholder: '+ Add alias' } });
    add.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const v = add.value.trim(); if (!v) return;
      this.setFm(f, (y) => { const cur = this.aliasesOf(f); if (!cur.includes(v)) cur.push(v); y.aliases = cur; delete y.alias; });
    });
    // quick facts
    const qf = m.createDiv({ cls: 'wr-wk-facts' });
    qf.createDiv({ cls: 'wr-hm-eyebrow', text: 'Quick facts' });
    const facts = Object.keys(fm).filter((k) => !WK_RESERVED.has(k) && ['string', 'number', 'boolean'].includes(typeof fm[k]));
    for (const k of facts) this.factRow(qf, f, k, String(fm[k]));
    const addf = qf.createEl('button', { cls: 'wr-hm-btn', text: '+ Add a fact' });
    addf.addEventListener('click', () => { addf.remove(); this.factRow(qf, f, '', '', true); });
    // body
    const raw = await this.app.vault.read(f);
    const mm = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(raw);
    const bodyText = (mm ? raw.slice(mm[0].length) : raw).replace(/^\s*\n/, '');
    const ta = m.createEl('textarea', { cls: 'wr-wk-text', attr: { dir: 'auto', placeholder: 'Write about this entry…', spellcheck: 'true' } });
    ta.value = bodyText;
    this._ta = { f, ta };
    if (relBox) { ta.after(relBox); this.drawRelations(relBox, f).catch((e) => console.error('Writer’s Den character relationships', e)); }   // the description comes first; the graph sits below it
    ta.addEventListener('input', () => { window.clearTimeout(this._save); this._save = window.setTimeout(() => this.flushBody(), 700); });
    ta.addEventListener('blur', () => this.flushBody());
    // links
    const linked = [];
    const rl = this.app.metadataCache.resolvedLinks;
    for (const src of Object.keys(rl)) if (src !== f.path && rl[src][f.path]) { const sf = this.app.vault.getAbstractFileByPath(src); if (sf instanceof TFile) linked.push(sf); }
    this.refList(m, 'Linked from', linked);
    const mentioned = this.refList(m, 'Mentioned in', []);
    this.findMentions(f).then((hits) => mentioned.set(hits));
    // detect
    const dt = m.createEl('label', { cls: 'wr-wk-detect' });
    const cb = dt.createEl('input', { attr: { type: 'checkbox' } }); cb.checked = fm.detect !== false;
    dt.createSpan({ text: ' Underline this name in chapters' });
    cb.addEventListener('change', () => this.setFm(f, (y) => { if (cb.checked) delete y.detect; else y.detect = false; }));
  }
  // A character's relationships: a small graph with this character in the middle and the people they are tied to
  // around them, as things stand at the end of the story. It reads and writes the same relationships as the Timeline,
  // so a tie made here shows there too (in force from the start), and one that changes at an event shows here.
  async drawRelations(box, f) {
    const p = this.plugin, r = await p.tlDataFor(this.projectPath);
    box.empty();
    const head = box.createDiv({ cls: 'wr-wk-rel-head' });
    head.createDiv({ cls: 'wr-hm-eyebrow', text: 'Relationships' });
    const d = r.data || tlEmpty(), ro = !!(r.error || r.readOnly);
    const order = tlResolveAll(d.events).placed.map((x) => x.ev.id), evTitle = (id) => { const e = d.events.find((x) => x.id === id); return e ? e.title : id; };
    const me = tlCharOfNote(d, f.path, p.wikiNamesOf(f)), rels = me ? tlCharRels(d, me, order) : [];
    const nameOf = (id) => { const c = d.characters.find((x) => x.id === id); return c && c.name ? c.name : id; };
    const noteOf = (id) => { const c = d.characters.find((x) => x.id === id), nf = c && c.note && this.app.vault.getAbstractFileByPath(c.note); return nf instanceof TFile && this.fmOf(nf).type === 'wiki' ? nf : null; };
    const go = async (nf) => { await this.flushBody(); this.sel = nf.path; this.curCat = this.catOf(nf); this.draw(); };
    if (r.exists && d.events.length) {
      const b = head.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Open the timeline, where relationships can change at events' } });
      setIcon(b.createSpan({ cls: 'wr-hm-btn-icon' }), 'clock'); b.createSpan({ text: 'Timeline' });
      b.addEventListener('click', () => p.openTimeline(this.projectPath));
    }
    // the graph
    const W = 300, H = 260, SVGNS = 'http://www.w3.org/2000/svg';
    const mk = (parent, tag, attrs) => { const e = box.ownerDocument.createElementNS(SVGNS, tag); for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
    const gbox = box.createDiv({ cls: 'wr-wk-rel-graph' }); if (!rels.length) gbox.hide();
    const svg = mk(gbox, 'svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': 'How ' + f.basename + ' is related to other characters. Drag the circles to move them.' });
    const pos = tlStarPos(rels.length, W, H, 40), lineG = mk(svg, 'g', {}), labG = mk(svg, 'g', {});
    const nodes = [], edges = [];
    const node = (x, y, big, name, color, nf) => {
      const g = mk(svg, 'g', { class: 'wr-tl-node wr-wk-rel-node' + (nf ? '' : ' is-still') }), r0 = big ? 15 : 11;
      const ring = mk(g, 'circle', { class: 'wr-tl-nodering', r: r0 + 3 });
      const dot = mk(g, 'circle', { class: 'wr-tl-nodedot', r: r0 }); if (color) dot.style.setProperty('--tl-c', color);
      const bg = mk(g, 'rect', { class: 'wr-tl-nodebg', rx: 4 }), text = mk(g, 'text', { class: 'wr-tl-nodel', 'text-anchor': 'middle' }); text.textContent = tlShortName(name);
      if (nf) {
        Object.entries({ tabindex: '0', role: 'link', 'aria-label': 'Open ' + name + '’s page' }).forEach(([k, v]) => g.setAttribute(k, v));
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(nf); } });
      }
      nodes.push({ x, y, r: r0, g, ring, dot, text, bg, nf });
    };
    node(W / 2, H / 2, true, f.basename, me ? tlColorOf(d, 'char', me) : null, null);   // node 0: this character, held in the middle
    rels.forEach((x, i) => {
      node(pos[i].x, pos[i].y, false, nameOf(x.other), tlColorOf(d, 'char', x.other), noteOf(x.other));
      const t = mk(labG, 'text', { class: 'wr-tl-edgel', 'text-anchor': 'middle' }); t.textContent = x.label;
      edges.push({ a: 0, b: i + 1, t: 0.6, line: mk(lineG, 'line', { class: 'wr-tl-edge' + (x.dashed ? ' is-dashed' : '') }), text: t });   // the label a little past the middle, clear of the name under the centre
    });
    if (rels.length) tlPlayGraph(svg, nodes, edges, { w: W, h: H, margin: 34, len: 120, anchor: 0, auto: true, onTap: (i) => { if (nodes[i].nf) go(nodes[i].nf); } });
    if (r.error) { box.createDiv({ cls: 'wr-hm-sub', text: 'This project’s _timeline.json is ' + r.error + ', so relationships can’t be changed here.' }); return; }
    if (r.readOnly && r.exists) box.createDiv({ cls: 'wr-hm-sub', text: 'The timeline was made by a newer Writer’s Den, so relationships can’t be changed here.' });
    if (!rels.length) box.createDiv({ cls: 'wr-hm-sub', text: 'No relationships yet. Add one below, or in the Timeline where they can change at events.' });
    // the list: one row per relationship, with how it changed through the story
    const edit = async (fn) => { const ok = await p.tlEdit(this.projectPath, (dd) => { fn(dd); return true; }, true); if (ok) { await this.flushBody(); this.draw(); } };
    for (const x of rels) {
      const row = box.createDiv({ cls: 'wr-wk-rel-row' }), nf = noteOf(x.other);
      const who = row.createSpan({ cls: 'wr-wk-rel-who' + (nf ? ' is-link' : ''), text: nameOf(x.other) }); who.setAttribute('dir', 'auto');
      if (nf) who.addEventListener('click', () => go(nf));
      // every phase of the tie can be changed here, the same as on the Timeline: one line per phase, in story order
      // (most ties have just one). A phase that starts at an event stays at that event; only its kind and label change.
      const many = x.steps.length > 1;
      if (ro) {
        row.createSpan({ cls: 'wr-hm-sub', text: x.steps.map((s, i) => s.label + ' ' + tlStepWhen(s.from, i, evTitle)).join(' → ') }).setAttribute('dir', 'auto');
        continue;
      }
      x.steps.forEach((s, i) => {
        const line = many ? box.createDiv({ cls: 'wr-wk-rel-row wr-wk-rel-phase' }) : row;
        const when = tlStepWhen(s.from, i, evTitle);
        if (many) line.createSpan({ cls: 'wr-hm-sub wr-wk-rel-when', text: when }).setAttribute('dir', 'auto');
        else if (s.from !== TL_START) box.createDiv({ cls: 'wr-hm-sub wr-wk-rel-note', text: 'Starts at “' + evTitle(s.from) + '” on the Timeline' }).setAttribute('dir', 'auto');
        const k = tlKindSelect(this.app, line, d, s.kind, { 'aria-label': 'Kind of relationship with ' + nameOf(x.other) + ' ' + when });
        const l = line.createEl('input', { cls: 'wr-wk-rel-lab', attr: { type: 'text', placeholder: 'Label (optional)', 'aria-label': 'Label', dir: 'auto' } }); l.value = s.own;
        const save = () => edit((dd) => tlAddPhase(dd, me, x.other, s.from, tlKindOfSelect(dd, k), l.value.trim()));
        k.addEventListener('change', save); l.addEventListener('change', save);
        const atEvent = s.from !== TL_START;
        const tip = atEvent ? 'Remove this change at “' + evTitle(s.from) + '” (it goes from the Timeline too)' : many ? 'Remove how they start out' : 'Remove this relationship';
        const del = line.createEl('button', { cls: 'wr-wk-rel-x', text: '×', attr: { 'aria-label': tip } });
        let armed = 0;
        del.addEventListener('click', () => {
          // a change set at an event takes a second click, since it also comes off the Timeline
          if (atEvent && !armed) {
            del.setText('Remove?'); del.addClass('mod-warning');
            armed = window.setTimeout(() => { armed = 0; del.setText('×'); del.removeClass('mod-warning'); }, 4000);
            return;
          }
          window.clearTimeout(armed);
          edit((dd) => tlRemovePhase(dd, me, x.other, s.from));
        });
      });
    }
    if (ro) return;
    // add one: anyone on the timeline or in the wiki's characters, not yet tied to this character
    const taken = new Set(rels.map((x) => x.other)); if (me) taken.add(me);
    const opts = d.characters.filter((c) => !taken.has(c.id) && c.note !== f.path).map((c) => ({ v: 'c:' + c.id, name: c.name || c.id }));
    const onTl = new Set(d.characters.map((c) => c.note).filter(Boolean)), tlNames = new Set(d.characters.map((c) => String(c.name || '').toLowerCase()));
    for (const w of p.tlWikiEntries(this.projectPath, 'character')) if (w.path !== f.path && !onTl.has(w.path) && !tlNames.has(w.name.toLowerCase())) opts.push({ v: 'w:' + w.path, name: w.name });
    opts.sort((a, b) => a.name.localeCompare(b.name));
    if (!opts.length) { if (!rels.length) box.createDiv({ cls: 'wr-hm-sub', text: 'Add another character to the wiki to tie them together.' }); return; }
    const add = box.createDiv({ cls: 'wr-wk-rel-row wr-wk-rel-add' });
    const who = add.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Character' } });
    who.createEl('option', { value: '', text: 'Add a relationship with…' });
    for (const o of opts) who.createEl('option', { value: o.v, text: o.name });
    const k = tlKindSelect(this.app, add, d, 'friend', { 'aria-label': 'Kind of relationship' });
    const l = add.createEl('input', { cls: 'wr-wk-rel-lab', attr: { type: 'text', placeholder: 'Label (optional)', 'aria-label': 'Label', dir: 'auto' } });
    const btn = add.createEl('button', { cls: 'mod-cta', text: 'Add' });
    btn.addEventListener('click', () => {
      if (!who.value) { who.focus(); return; }
      const pick = who.value, label = l.value.trim();
      edit((dd) => {
        const a = tlEnsureChar(dd, f.basename, f.path);
        const b = pick.startsWith('c:') ? pick.slice(2) : tlEnsureChar(dd, tlBase(pick.slice(2)), pick.slice(2));
        tlAddPhase(dd, a, b, TL_START, tlKindOfSelect(dd, k), label);
      });
    });
  }
  factRow(parent, f, key, val, focus) {
    const row = parent.createDiv({ cls: 'wr-wk-fact' });
    const k = row.createEl('input', { cls: 'wr-wk-fact-k', attr: { type: 'text', placeholder: 'Fact', dir: 'auto' } }); k.value = key;
    const v = row.createEl('input', { cls: 'wr-wk-fact-v', attr: { type: 'text', placeholder: 'Value', dir: 'auto' } }); v.value = val;
    const x = row.createSpan({ cls: 'wr-wk-chip-x', text: '×', attr: { 'aria-label': 'Remove fact' } });
    let cur = key;
    const save = async () => {
      const nk = k.value.trim(), nv = v.value.trim();
      if (!nk) return;
      if (WK_RESERVED.has(nk.toLowerCase())) { new Notice('"' + nk + '" is used by Writer’s Den. Pick another fact name.'); return; }
      await this.setFm(f, (y) => { if (cur && cur !== nk) delete y[cur]; y[nk] = nv; });
      cur = nk;
    };
    k.addEventListener('change', save); v.addEventListener('change', save);
    x.addEventListener('click', () => { if (!cur) { row.remove(); return; } this.setFm(f, (y) => { delete y[cur]; }); });
    if (focus) window.setTimeout(() => k.focus(), 0);
  }
  // A collapsible list of notes; returns {set(items)} where an item is a file or {f, n}.
  refList(m, label, files) {
    const det = m.createEl('details', { cls: 'wr-wk-refs' });
    const sum = det.createEl('summary', { text: label + ' ' + files.length });
    const body = det.createDiv();
    const set = (items) => {
      sum.setText(label + ' ' + items.length); body.empty();
      for (const it of items) {
        const f = it.f || it, r = body.createDiv({ cls: 'wr-wk-ref' });
        r.createSpan({ text: f.basename }).setAttribute('dir', 'auto');
        if (it.n) r.createSpan({ cls: 'wr-hm-sub', text: ' · ' + it.n + (it.n === 1 ? ' time' : ' times') });
        r.addEventListener('click', async () => { const leaf = this.app.workspace.getLeaf('tab'); await leaf.openFile(f); if (leaf.view instanceof MarkdownView) this.plugin.addToDen(leaf); });
      }
    };
    set(files);
    return { set };
  }
  async findMentions(f) {
    const regs = wikiRegexes(this.plugin.wikiNamesOf(f)), out = [];
    if (!regs.length) return out;
    for (const c of this.app.vault.getMarkdownFiles()) {
      if (!c.path.startsWith(this.projectPath + '/') || c.name.startsWith('_') || c === f) continue;
      if (['wiki', 'outline', 'cards', 'project', 'order'].includes(this.fmOf(c).type)) continue;
      let text = ''; try { text = await this.app.vault.cachedRead(c); } catch { continue; }
      const n = wikiMatches(text, regs).length;
      if (n) out.push({ f: c, n });
    }
    return out.sort((a, b) => b.n - a.n);
  }
  // Saves the body textarea back into the note, keeping its frontmatter as it is on disk.
  async flushBody() {
    window.clearTimeout(this._save); this._save = null;
    const t = this._ta; if (!t || !t.ta.isConnected) { this._ta = null; return; }
    const val = t.ta.value;
    await this.app.vault.process(t.f, (raw) => {
      const mm = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(raw);
      const head = mm ? mm[0] : '';
      const cur = (mm ? raw.slice(head.length) : raw).replace(/^\s*\n/, '');
      if (cur === val) return raw;
      return head + (head ? '\n' : '') + val;
    });
  }
}
// Files brought in from outside Obsidian (dropped on the Shelf, or picked with its Import button) become project files.
// Notes and plain text (.md, .markdown, .txt) come in as notes; PDF, Word, RTF, images, audio and video are kept as the
// original file. To get an editable note from a PDF, Word or RTF file, use "Make an editable note" in its Shelf menu.
async function addFilesToFolder(app, files, destPath) {
  const dir = destPath && destPath !== '/' ? destPath + '/' : '';
  let added = 0; const failed = [];
  for (const file of files) {
    try {
      const dot = file.name.lastIndexOf('.');
      const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
      const base = (dot > 0 ? file.name.slice(0, dot) : file.name).replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Imported';
      const asNote = ['md', 'markdown', 'txt'].includes(ext);
      if (!asNote && !SHELF_REF_EXT.has(ext)) { failed.push(file.name); continue; }
      const outExt = asNote ? 'md' : ext;
      let path = dir + base + '.' + outExt, n = 1;
      while (app.vault.getAbstractFileByPath(path)) path = dir + base + ' ' + (++n) + '.' + outExt;
      if (!asNote) await app.vault.createBinary(path, await file.arrayBuffer());
      else await app.vault.create(path, await file.text());
      added++;
    } catch (err) { console.error('Writer\u2019s Den drop', err); failed.push(file.name); }
  }
  if (added || failed.length) new Notice((added ? 'Added ' + added + (added === 1 ? ' file' : ' files') + ' to ' + (destPath ? destPath.split('/').pop() : 'the project') + '.' : 'Nothing added.') + (failed.length ? ' Could not add: ' + failed.join(', ') + ' (type not supported, or a folder).' : ''));
  return added;
}

class ShelfUI {
  constructor(plugin, contentEl) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.contentEl = contentEl;
    this.rootPath = null;      // folder the breadcrumb starts from ('' = vault root)
    this.cwd = '';             // folder shown now
    this.query = '';
    this.show = 'all';         // 'all' | 'fav' | 'tags' | 'recent'
    this.tagSel = new Set();
    this.sel = new Set();      // selected paths
    this.anchor = null;
    this.focusPath = null;     // keyboard focus
    this.items = [];
    this.flat = false;
    this.typed = '';
    this.dragPaths = null;
    this.onPicked = null;      // called after a file is opened (the slide-in uses it to close itself)
    this.onEscape = null;
    this._t = null; this._tok = 0;
  }

  async start() {
    try {
      this.contentEl.addClass('wr-sh');
      this.contentEl.tabIndex = -1;
      this.contentEl.setText('Loading shelf...');
      const v = this.app.vault;
      const again = () => { if (!this.contentEl.isConnected) return; window.clearTimeout(this._t); this._t = window.setTimeout(() => this.render(), 150); };
      this.plugin.registerEvent(v.on('create', again));
      this.plugin.registerEvent(v.on('delete', again));
      this.plugin.registerEvent(v.on('rename', again));
      this.plugin.registerEvent(this.app.metadataCache.on('changed', again));
      this.contentEl.addEventListener('keydown', (e) => this.onKey(e));
      const onItem = (e) => e.target.closest && e.target.closest('.wr-sh-tile, input, select, button, .clickable-icon, .wr-sh-crumb');
      this.contentEl.addEventListener('contextmenu', (e) => { if (onItem(e)) return; this.bgMenu(e, this.folder(this.cwd) || this.app.vault.getRoot()); });
      // dropping on the empty space below the list puts the item at the very end, at the top level
      const ce = this.contentEl;
      ce.addEventListener('dragover', (e) => { if (!this.dragPaths || onItem(e)) return; e.preventDefault(); ce.addClass('is-drop-end'); });
      ce.addEventListener('dragleave', (e) => { if (!ce.contains(e.relatedTarget)) ce.removeClass('is-drop-end'); });
      ce.addEventListener('drop', async (e) => {
        ce.removeClass('is-drop-end');
        if (!this.dragPaths || onItem(e)) return;
        e.preventDefault();
        const paths = this.dragPaths; this.dragPaths = null;
        await this.dropAtEnd(paths);
      });
      ce.addEventListener('dragend', () => ce.removeClass('is-drop-end'));
      // files dragged in from Finder / the desktop: dropped on a folder they go into it, anywhere else into the folder you are in
      const outside = (e) => !this.dragPaths && this.show !== 'trash' && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
      const dropFolder = (e) => {
        const tile = e.target.closest && e.target.closest('.wr-sh-tile');
        const f = tile && tile.dataset.path ? this.app.vault.getAbstractFileByPath(tile.dataset.path) : null;
        return f && f.children ? { path: f.path, tile } : { path: this.cwd, tile: null };
      };
      const clearFiles = () => { ce.removeClass('is-drop-files'); ce.querySelectorAll('.wr-sh-tile.is-drop-files').forEach((x) => x.removeClass('is-drop-files')); };
      ce.addEventListener('dragover', (e) => {
        if (!outside(e)) return;
        e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy';
        clearFiles();
        const d = dropFolder(e);
        if (d.tile) d.tile.addClass('is-drop-files'); else ce.addClass('is-drop-files');
      });
      ce.addEventListener('dragleave', (e) => { if (!ce.contains(e.relatedTarget)) clearFiles(); });
      ce.addEventListener('drop', async (e) => {
        if (!outside(e)) return;
        e.preventDefault(); e.stopPropagation();
        const d = dropFolder(e);
        clearFiles();
        await this.addOutsideFiles(Array.from(e.dataTransfer.files || []), d.path);
      });
      this.contentEl.addEventListener('click', (e) => { if (!onItem(e) && this.sel.size) { this.sel.clear(); this.refreshSel(); } });
      this.syncRoot(true);
      await this.render();
    } catch (e) {
      console.error('Writer’s Den shelf open', e);
      this.contentEl.empty();
      this.contentEl.createDiv({ text: 'Shelf open error: ' + (e && e.message ? e.message : e) + '\n' + String(e && e.stack || '').split('\n').slice(0, 3).join('\n'), attr: { style: 'white-space: pre-wrap; padding: 10px; color: var(--text-error); font-size: 12px;' } });
    }
  }

  // The shelf follows the project of the note you are in.
  syncRoot(force) {
    const proj = this.plugin.projectFolder(this.plugin.contextFile());
    const root = proj ? proj.path : '';
    if (force || root !== this.rootPath) { this.rootPath = root; this.cwd = root; this.show = 'all'; this.tagSel.clear(); this.sel.clear(); }
  }
  followContext() { const before = this.rootPath; this.syncRoot(false); if (this.rootPath !== before) this.render(); else this.refreshCurrent(); }
  refreshCurrent() { const f = this.plugin.contextFile(); this.contentEl.querySelectorAll('.wr-sh-tile').forEach((t) => t.toggleClass('is-current', !!f && t.dataset.path === f.path)); }
  refreshSel() { this.contentEl.querySelectorAll('.wr-sh-tile').forEach((t) => t.toggleClass('is-selected', this.sel.has(t.dataset.path))); }

  folder(path) { const f = path ? this.app.vault.getAbstractFileByPath(path) : this.app.vault.getRoot(); return f && f.children ? f : null; }
  visible(f) {
    if (f.name.startsWith('_') || f.name.startsWith('.')) return false;
    if (f.children) return true;
    return f.extension === 'md' || f.extension === 'canvas' || SHELF_REF_EXT.has(String(f.extension).toLowerCase());
  }
  allFiles(folder, out) {
    for (const c of folder.children) { if (!this.visible(c)) continue; if (c.children) this.allFiles(c, out); else out.push(c); }
    return out;
  }
  fmOf(f) { const c = this.app.metadataCache.getFileCache(f); return (c && c.frontmatter) || {}; }
  isFav(f) { const v = this.fmOf(f).favorite; return v === true || v === 'true'; }
  tagsOf(f) { const c = this.app.metadataCache.getFileCache(f); const t = c ? (getAllTags(c) || []) : []; return [...new Set(t.map((x) => x.replace(/^#/, '')))]; }
  descOf(f) { const d = this.fmOf(f).description; return d ? String(d) : ''; }
  allTags() {
    const root = this.folder(this.rootPath || '') || this.app.vault.getRoot();
    const set = new Set();
    for (const f of this.allFiles(root, [])) for (const t of this.tagsOf(f)) set.add(t);
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  // _order.md: "- name" lines, one per file (the Shelf is a flat list).
  async readOrder(folder) {
    const f = this.app.vault.getAbstractFileByPath((folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_order.md');
    if (!(f instanceof TFile)) return [];
    const t = await this.app.vault.read(f);
    return t.split('\n').map((l) => /^ *- (.+)$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1].trim() }));
  }
  async writeOrder(folder, entries) {
    const path = (folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_order.md';
    const text = '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + entries.map((e) => '- ' + e.name).join('\n') + '\n';
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) await this.app.vault.process(f, () => text); else await this.app.vault.create(path, text);
    await this.plugin.renumberFromOrder(folder, entries.map((e) => e.name));
  }
  async sorted(folder, items) {
    const s = this.plugin.settings;
    const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    const folderFirst = (a, b) => (a.children ? 0 : 1) - (b.children ? 0 : 1);
    if (s.shelfSort === 'name') return items.sort((a, b) => folderFirst(a, b) || byName(a, b));
    if (s.shelfSort === 'recent') return items.sort((a, b) => folderFirst(a, b) || ((b.stat ? b.stat.mtime : 0) - (a.stat ? a.stat.mtime : 0)));
    const order = await this.readOrder(folder);
    const idx = new Map(order.map((e, i) => [e.name, i]));
    const pos = (f) => (idx.has(f.name) ? idx.get(f.name) : 1e9);
    return this.plugin.byChapterNumber(items.sort((a, b) => pos(a) - pos(b) || folderFirst(a, b) || byName(a, b)));
  }
  async entriesOf(folder) {
    const cur = await this.sorted(folder, folder.children.filter((c) => this.visible(c)));
    return cur.map((c) => ({ name: c.name }));
  }
  async duplicate(files) {
    for (const x of files) {
      const nf = await this.copyFile(x, x.parent);
      if (this.plugin.settings.shelfSort === 'manual' && !this.flat && x.parent) await this.placeAfter(x.parent, nf, x);
    }
  }
  // A duplicate lands right after its original.
  async placeAfter(folder, nf, orig) {
    const entries = (await this.entriesOf(folder)).filter((e) => e.name !== nf.name);
    const oi = entries.findIndex((e) => e.name === orig.name);
    if (oi < 0) return;
    entries.splice(oi + 1, 0, { name: nf.name });
    await this.writeOrder(folder, entries);
    this.render();
  }
  iconFor(f) {
    if (f.children) return 'folder';
    if (f.extension === 'canvas') return 'layout-dashboard';
    if (SHELF_REF_ICONS[String(f.extension).toLowerCase()]) return SHELF_REF_ICONS[String(f.extension).toLowerCase()];
    const t = this.fmOf(f).type;
    return TYPE_ICONS[t] || 'file-text';
  }

  async render() {
    try { await this.draw(); }
    catch (e) {
      console.error('Writer’s Den shelf', e);
      this.contentEl.empty();
      this.contentEl.createDiv({ text: 'Shelf error: ' + (e && e.message ? e.message : e) + (e && e.stack ? '\n' + String(e.stack).split('\n').slice(0, 3).join('\n') : ''), attr: { style: 'white-space: pre-wrap; padding: 10px; color: var(--text-error); font-size: 12px;' } });
    }
  }

  async draw() {
    const el = this.contentEl, s = this.plugin.settings;
    const tok = ++this._tok;
    const keepFocus = document.activeElement && document.activeElement.classList.contains('wr-sh-search');
    const folder = this.folder(this.cwd) || this.folder(this.rootPath) || this.app.vault.getRoot();
    this.cwd = folder.path === '/' ? '' : folder.path;
    const rootFolder = this.folder(this.rootPath || '') || this.app.vault.getRoot();
    const q = this.query.trim().toLowerCase();
    const flat = this.show !== 'all' || !!q;

    let items;
    if (flat) {
      items = this.show === 'trash' ? this.trashItems() : this.allFiles(rootFolder, []);
      if (this.show === 'fav') items = items.filter((f) => this.isFav(f));
      else if (this.show === 'tags') items = items.filter((f) => { const t = this.tagsOf(f); return this.tagSel.size ? [...this.tagSel].every((x) => t.includes(x)) : t.length > 0; });
      if (q) items = items.filter((f) => f.basename.toLowerCase().includes(q));
      if (this.show === 'recent') items = items.sort((a, b) => b.stat.mtime - a.stat.mtime).slice(0, 40);
      else items.sort((a, b) => a.basename.localeCompare(b.basename, undefined, { numeric: true }));
    } else {
      items = await this.sorted(folder, folder.children.filter((f) => this.visible(f)));
    }
    if (tok !== this._tok) return;
    this.items = items; this.flat = flat;
    const view = s.shelfView;

    el.empty();
    const head = el.createDiv({ cls: 'wr-np-head' });
    const left = head.createDiv({ cls: 'wr-np-headtext' });
    left.createSpan({ cls: 'wr-np-title', text: 'Shelf' });
    const rootObj = this.rootPath ? this.app.vault.getAbstractFileByPath(this.rootPath) : null;
    left.createSpan({ cls: 'wr-np-proj', text: rootObj ? rootObj.name : 'Main (no project)' });
    const btns = head.createDiv({ cls: 'wr-np-btns' });
    const ib = (parent, icon, label, fn, extra) => { const b = parent.createDiv({ cls: 'clickable-icon wr-np-btn' + (extra ? ' ' + extra : ''), attr: { 'aria-label': label } }); setIcon(b, icon); b.addEventListener('click', fn); return b; };
    ib(btns, 'file-plus', 'New file', () => this.newFile(folder));
    ib(btns, 'folder-plus', 'New folder', () => this.newFolder(folder));
    ib(btns, 'book-plus', 'New Project', () => { if (this.onPicked) this.onPicked(); new NewProjectModal(this.plugin).open(); });
    ib(btns, 'upload', 'Add files (notes become notes; PDF, Word and RTF files are kept as they are)', () => this.importFiles(folder));
    ib(btns, 'file-output', 'Compile / export this project', () => this.plugin.openCompile(rootObj && rootObj.children ? rootObj : null));
    const nextView = SH_VIEWS[(SH_VIEWS.indexOf(view) + 1) % SH_VIEWS.length];
    ib(btns, { grid: 'list', list: 'table', details: 'layout-grid' }[view] || 'list', 'View: ' + view + ' (click for ' + nextView + ')', async () => { s.shelfView = nextView; await this.plugin.saveSettings(); this.render(); });

    const bar = el.createDiv({ cls: 'wr-sh-bar' });
    const search = bar.createEl('input', { cls: 'wr-sh-search', attr: { type: 'text', placeholder: 'Search by name', dir: 'auto', 'aria-label': 'Search files by name' } });
    search.value = this.query;
    search.addEventListener('input', () => { this.query = search.value; window.clearTimeout(this._q); this._q = window.setTimeout(() => this.render(), 120); });
    search.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); this.focusList(); } });
    const sort = bar.createEl('select', { cls: 'dropdown wr-sh-sort', attr: { 'aria-label': 'Sort: manual order, by name, or most recently edited' } });
    for (const [k, l] of [['manual', 'Manual'], ['name', 'Name'], ['recent', 'Recent']]) { const o = sort.createEl('option', { text: l, value: k }); if (s.shelfSort === k) o.selected = true; }
    sort.addEventListener('change', async () => { s.shelfSort = sort.value; await this.plugin.saveSettings(); this.render(); });

    const filters = el.createDiv({ cls: 'wr-sh-filters' });
    filters.createSpan({ cls: 'wr-sh-filters-label', text: 'Show' });
    for (const [k, icon, label] of [['fav', 'star', 'Favorites'], ['tags', 'tag', 'Tags'], ['recent', 'clock', 'Recent'], ['trash', 'trash-2', 'Trash']]) {
      const b = ib(filters, icon, label, (e) => {
        if (k === 'tags') { this.tagMenu(e); return; }
        this.show = this.show === k ? 'all' : k; this.render();
      }, this.show === k ? 'is-active' : '');
      if (k === 'tags' && this.tagSel.size) b.createSpan({ cls: 'wr-sh-badge', text: String(this.tagSel.size) });
    }
    if (this.show !== 'all') filters.createSpan({ cls: 'wr-sh-filters-label', text: { fav: 'Favorites', tags: this.tagSel.size ? [...this.tagSel].map((t) => '#' + t).join(' ') : 'Tagged', recent: 'Recently edited', trash: 'Trash (right-click to restore)' }[this.show] });

    const crumbs = el.createDiv({ cls: 'wr-sh-crumbs' });
    const rootName = this.rootPath ? this.rootPath.split('/').pop() : 'Main';
    const parts = [{ name: rootName, path: this.rootPath || '' }];
    if (this.cwd !== (this.rootPath || '')) {
      const rel = this.cwd.slice(this.rootPath ? this.rootPath.length + 1 : 0).split('/');
      let acc = this.rootPath || '';
      for (const p of rel) { acc = acc ? acc + '/' + p : p; parts.push({ name: p, path: acc }); }
    }
    parts.forEach((p, i) => {
      if (i) crumbs.createSpan({ cls: 'wr-sh-sep', text: '›' });
      const c = crumbs.createSpan({ cls: 'wr-sh-crumb' + (i === parts.length - 1 ? ' is-last' : ''), text: p.name });
      c.setAttribute('dir', 'auto');
      c.setAttribute('aria-label', 'Go to this folder');
      c.addEventListener('click', () => { this.cwd = p.path; this.query = ''; this.show = 'all'; this.render(); });
      this.dropOn(c, p.path);
    });

    const grid = el.createDiv({ cls: 'wr-sh-items is-' + view });
    const cur = this.plugin.contextFile();
    for (const f of items) {
      const t = grid.createDiv({ cls: 'wr-sh-tile' + (cur && f.path === cur.path ? ' is-current' : '') + (this.sel.has(f.path) ? ' is-selected' : ''), attr: { 'data-path': f.path } });
      const ic = t.createDiv({ cls: 'wr-sh-icon' });
      setIcon(ic, this.iconFor(f));
      const col = f.children && s.shelfColors ? s.shelfColors[f.path] : null;
      if (col) { ic.style.color = col; const sv = ic.querySelector('svg'); if (sv) { sv.style.color = col; sv.style.stroke = col; sv.style.fill = col + '33'; } }
      const label = t.createDiv({ cls: 'wr-sh-label' });
      const nm = label.createDiv({ cls: 'wr-sh-name-text', text: f.children ? f.name : f.basename });
      nm.setAttribute('dir', 'auto');
      if (flat && f.parent && f.parent.path !== (this.rootPath || '')) label.createDiv({ cls: 'wr-sh-sub', text: f.parent.path });
      const tl = !f.children && this.plugin.tlLinkOf ? this.plugin.tlLinkOf(f.path) : null;
      if (tl) { const ck = t.createDiv({ cls: 'wr-sh-tl', attr: { 'aria-label': 'Linked to an event on the timeline. Click to show it.' } }); setIcon(ck, 'clock'); ck.addEventListener('click', (e) => { e.stopPropagation(); this.plugin.openTimeline(tl.project, tl.id); }); }
      if (view === 'details' && !f.children) {
        const tg = this.tagsOf(f);
        if (tg.length) { const row = label.createDiv({ cls: 'wr-sh-tags' }); for (const x of tg) row.createSpan({ cls: 'wr-sh-tag', text: '#' + x }); }
        const d = t.createDiv({ cls: 'wr-sh-desc', text: this.descOf(f) || '—' });
        d.setAttribute('dir', 'auto');
        if (f.extension === 'md') d.addEventListener('click', (e) => { e.stopPropagation(); this.editDesc(f); });
        t.createDiv({ cls: 'wr-sh-date', text: f.stat ? new Date(f.stat.mtime).toLocaleDateString() : '', attr: { title: f.stat ? 'Created ' + new Date(f.stat.ctime).toLocaleDateString() : '' } });
      }
      if (!f.children && f.extension === 'md') {
        const fav = this.isFav(f);
        const star = t.createDiv({ cls: 'wr-sh-star' + (fav ? ' is-fav' : ''), attr: { 'aria-label': fav ? 'Remove from favorites' : 'Favorite' } });
        setIcon(star, 'star');
        star.addEventListener('click', (e) => { e.stopPropagation(); this.toggleFav([f]); });
      }
      t.addEventListener('click', (e) => this.onTileClick(e, f));
      t.addEventListener('contextmenu', (e) => this.menu(e, f, folder));
      this.dnd(t, f, folder, flat);
    }
    if (this.show === 'trash' && items.length) { const eb = el.createEl('button', { cls: 'wr-sh-empty-trash', text: 'Empty trash', attr: { 'aria-label': 'Delete everything in the trash for good' } }); eb.addEventListener('click', () => this.deleteFiles(items, true)); el.insertBefore(eb, grid); }
    if (!items.length) grid.createDiv({ cls: 'wr-np-empty', text: this.show === 'trash' ? 'The trash is empty.' : flat ? 'Nothing here.' : 'Empty. Use the buttons above to add a file or folder, or drop files here.' });
    if (keepFocus) { const i = el.querySelector('.wr-sh-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    this.applyFocus(false);
  }

  // ---- click, selection ----
  onTileClick(e, f) {
    if (e.shiftKey) {
      const list = this.items.map((x) => x.path);
      const a = this.anchor && list.includes(this.anchor) ? list.indexOf(this.anchor) : list.indexOf(f.path);
      const b = list.indexOf(f.path);
      this.sel = new Set(list.slice(Math.min(a, b), Math.max(a, b) + 1));
      this.refreshSel(); return;
    }
    if (e.altKey) {
      if (this.sel.has(f.path)) this.sel.delete(f.path); else this.sel.add(f.path);
      this.anchor = f.path; this.refreshSel(); return;
    }
    this.anchor = f.path;
    if (this.sel.size) { this.sel.clear(); this.refreshSel(); }
    this.focusPath = f.path;
    this.openItem(f, e.metaKey || e.ctrlKey);
  }
  targetsFor(f) {
    if (this.sel.has(f.path) && this.sel.size > 1) return [...this.sel].map((p) => this.app.vault.getAbstractFileByPath(p)).filter(Boolean);
    return [f];
  }

  // ---- drag and drop ----
  dropOn(el, destPath) {
    el.addEventListener('dragover', (e) => { if (this.dragPaths) { e.preventDefault(); el.addClass('is-over'); } });
    el.addEventListener('dragleave', () => el.removeClass('is-over'));
    el.addEventListener('drop', async (e) => {
      el.removeClass('is-over');
      if (!this.dragPaths) return;
      e.preventDefault();
      const paths = this.dragPaths; this.dragPaths = null;
      await this.moveMany(paths, destPath);
    });
  }
  // Files dropped from outside Obsidian become project files (see addFilesToFolder).
  async addOutsideFiles(files, destPath) { await addFilesToFolder(this.app, files, destPath); }
  async moveMany(paths, destPath) {
    for (const p of paths) await this.moveInto(this.app.vault.getAbstractFileByPath(p), destPath);
  }
  async moveInto(src, destPath) {
    if (!src) return;
    const destFolder = this.folder(destPath);
    if (!destFolder || (src.parent && src.parent.path === destFolder.path) || destFolder.path === src.path || destFolder.path.startsWith(src.path + '/')) return;
    const np = (destPath && destPath !== '/' ? destPath + '/' : '') + src.name;
    if (this.app.vault.getAbstractFileByPath(np)) { new Notice('"' + src.name + '" already exists there.'); return; }
    await this.app.fileManager.renameFile(src, np);
    new Notice('Moved to ' + (destFolder.name || 'Main'));
  }
  dnd(t, f, folder, flat) {
    t.draggable = true;
    t.addEventListener('dragstart', (e) => {
      if (!this.sel.has(f.path)) { this.sel.clear(); this.refreshSel(); }
      const paths = this.sel.size > 1 && this.sel.has(f.path) ? [...this.sel] : [f.path];
      this.dragPaths = paths; this.plugin.dragFile = paths[0];
      e.dataTransfer.effectAllowed = 'copyMove';
      // dropped into a note's text, this becomes a link to the file
      const src = this.plugin.contextFile();
      const links = paths.map((p) => { const x = this.app.vault.getAbstractFileByPath(p); return x && !x.children ? this.app.fileManager.generateMarkdownLink(x, src ? src.path : '') : p; });
      e.dataTransfer.setData('text/plain', links.join('\n'));
      t.addClass('is-dragging');
    });
    t.addEventListener('dragend', () => { this.dragPaths = null; this.plugin.dragFile = null; t.removeClass('is-dragging'); });
    // Where would a drop land? Top half = before this row, bottom half = after it.
    const where = (e) => {
      if (f.children) return 'into';
      const r = t.getBoundingClientRect();
      const after = (e.clientY - r.top) > r.height / 2;
      return after ? 'after' : 'before';
    };
    const clear = () => { for (const c of ['is-into', 'is-drop-before', 'is-drop-after']) t.removeClass(c); };
    t.addEventListener('dragover', (e) => {
      if (!this.dragPaths || this.dragPaths.includes(f.path)) return;
      e.preventDefault();
      clear();
      t.addClass('is-' + (f.children ? 'into' : 'drop-' + where(e)));
    });
    t.addEventListener('dragleave', clear);
    t.addEventListener('drop', async (e) => {
      const pos = where(e);
      clear();
      if (!this.dragPaths || this.dragPaths.includes(f.path)) return;
      e.preventDefault();
      const paths = this.dragPaths; this.dragPaths = null;
      if (f.children) { await this.moveMany(paths, f.path); return; }
      const srcs = paths.map((p) => this.app.vault.getAbstractFileByPath(p)).filter(Boolean);
      if (flat || srcs.some((x) => !x.parent || x.parent.path !== folder.path)) { await this.moveMany(paths, this.cwd); return; }
      if (this.plugin.settings.shelfSort !== 'manual') { new Notice('Switch to Manual sort to reorder.'); return; }
      const entries = await this.entriesOf(folder);
      const names = new Set(srcs.map((x) => x.name));
      const moving = entries.filter((en) => names.has(en.name));
      const rest = entries.filter((en) => !names.has(en.name));
      const ti = rest.findIndex((x) => x.name === f.name);
      if (ti < 0) return;
      rest.splice(pos === 'before' ? ti : ti + 1, 0, ...moving);
      await this.writeOrder(folder, rest);
      this.render();
    });
  }

  async dropAtEnd(paths) {
    const folder = this.folder(this.cwd) || this.app.vault.getRoot();
    const srcs = paths.map((p) => this.app.vault.getAbstractFileByPath(p)).filter(Boolean);
    if (this.flat || srcs.some((x) => !x.parent || x.parent.path !== folder.path)) { await this.moveMany(paths, this.cwd); return; }
    if (this.plugin.settings.shelfSort !== 'manual') { new Notice('Switch to Manual sort to reorder.'); return; }
    const entries = await this.entriesOf(folder);
    const names = new Set(srcs.map((x) => x.name));
    await this.writeOrder(folder, entries.filter((en) => !names.has(en.name)).concat(entries.filter((en) => names.has(en.name))));
    this.render();
  }

  // ---- open ----
  openItem(f, newTab, plain) {
    if (f.children) { this.cwd = f.path; this.query = ''; this.show = 'all'; this.render(); return; }
    const fmc = !plain && f.extension === 'md' && this.app.metadataCache.getFileCache(f);
    if (fmc && fmc.frontmatter && fmc.frontmatter.type === 'manuscript') {
      this.app.vault.cachedRead(f).then((t) => { if (t.replace(MS_FM, '').split('\n').every((l) => !l.trim() || MS_LINK.test(l))) { this.plugin.openManuscript(f); if (this.onPicked) this.onPicked(); } else this.openItem(f, newTab, true); });
      return;
    }
    if (fmc && fmc.frontmatter && fmc.frontmatter.type === 'outline') { this.plugin.openOutline(f); if (this.onPicked) this.onPicked(); return; }
    if (fmc && fmc.frontmatter && fmc.frontmatter.type === 'cards') { this.plugin.openCardstack(f); if (this.onPicked) this.onPicked(); return; }
    // Obsidian has no view for Word or RTF files: they open in the computer's own app.
    if (['docx', 'rtf'].includes(String(f.extension).toLowerCase()) && typeof this.app.openWithDefaultApp === 'function') { void this.app.openWithDefaultApp(f.path); return; }
    // Everything opened from the Shelf gets its own tab; a file that is already open in a tab is brought forward instead of opened twice.
    const ws = this.app.workspace;
    let leaf = null;
    ws.iterateAllLeaves((l) => { if (!leaf && l.view && l.view.file === f && l.getRoot && l.getRoot() === ws.rootSplit) leaf = l; });
    if (leaf) { ws.setActiveLeaf(leaf, { focus: true }); if (this.onPicked) this.onPicked(); return; }
    leaf = ws.getLeaf('tab');
    leaf.openFile(f);
    if (this.onPicked) this.onPicked();
  }

  // ---- keyboard ----
  cols() {
    const tiles = this.contentEl.querySelectorAll('.wr-sh-tile');
    if (!tiles.length) return 1;
    const top = tiles[0].offsetTop; let n = 0;
    for (const t of tiles) { if (t.offsetTop === top) n++; else break; }
    return Math.max(1, n);
  }
  goUp() {
    const base = this.rootPath || '';
    if (this.cwd === base) return;
    const f = this.folder(this.cwd);
    if (!f || !f.parent) return;
    this.cwd = f.parent.path === '/' ? '' : f.parent.path;
    this.show = 'all'; this.query = '';
    this.render();
  }
  applyFocus(scroll) {
    this.contentEl.querySelectorAll('.wr-sh-tile').forEach((t) => {
      const on = t.dataset.path === this.focusPath;
      t.toggleClass('is-focus', on);
      if (on && scroll) t.scrollIntoView({ block: 'nearest' });
    });
  }
  setFocus(path) { this.focusPath = path; this.applyFocus(true); }
  focusList() {
    this.contentEl.focus();
    if (!this.items.length) return;
    if (!this.items.some((x) => x.path === this.focusPath)) {
      const cur = this.plugin.contextFile();
      const hit = cur && this.items.find((x) => x.path === cur.path);
      this.focusPath = (hit || this.items[0]).path;
    }
    this.applyFocus(true);
  }
  onKey(e) {
    const tg = e.target;
    if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
    const k = e.key;
    if (k === 'Escape') {
      if (this.sel.size) { this.sel.clear(); this.refreshSel(); return; }
      if (this.onEscape) this.onEscape();
      return;
    }
    const items = this.items;
    if (!items.length) return;
    const i = items.findIndex((x) => x.path === this.focusPath);
    const grid = this.plugin.settings.shelfView === 'grid';
    const cols = grid ? this.cols() : 1;
    const go = (n) => { n = Math.max(0, Math.min(items.length - 1, n)); this.setFocus(items[n].path); e.preventDefault(); };
    const mod = e.metaKey || e.ctrlKey;
    if (k === 'ArrowDown') go(i < 0 ? 0 : i + cols);
    else if (k === 'ArrowUp') { if (mod) { this.goUp(); e.preventDefault(); } else go(i < 0 ? 0 : i - cols); }
    else if (k === 'ArrowRight') { if (grid) go(i < 0 ? 0 : i + 1); else { const f = items[i]; if (f && f.children) { this.openItem(f, false); e.preventDefault(); } } }
    else if (k === 'ArrowLeft') { if (grid) go(i < 0 ? 0 : i - 1); else { this.goUp(); e.preventDefault(); } }
    else if (k === 'Enter') { const f = items[i]; if (f) { this.openItem(f, mod || e.shiftKey); e.preventDefault(); } }
    else if (k.length === 1 && !mod && !e.altKey) {
      this.typed += k.toLowerCase();
      window.clearTimeout(this._tt); this._tt = window.setTimeout(() => { this.typed = ''; }, 700);
      const j = items.findIndex((f) => (f.children ? f.name : f.basename).toLowerCase().startsWith(this.typed));
      if (j >= 0) go(j);
    }
  }

  // ---- menus and actions ----
  tagMenu(e) {
    const tags = this.allTags();
    const m = new Menu();
    if (!tags.length) m.addItem((i) => i.setTitle('No tags in this project yet').setDisabled(true));
    for (const t of tags) m.addItem((i) => i.setTitle('#' + t).setChecked(this.tagSel.has(t)).onClick(() => {
      if (this.tagSel.has(t)) this.tagSel.delete(t); else this.tagSel.add(t);
      this.show = this.tagSel.size ? 'tags' : 'all';
      this.render();
    }));
    if (this.tagSel.size) { m.addSeparator(); m.addItem((i) => i.setTitle('Clear tag filter').onClick(() => { this.tagSel.clear(); this.show = 'all'; this.render(); })); }
    m.showAtMouseEvent(e);
  }
  bgMenu(e, folder) {
    e.preventDefault();
    const m = new Menu();
    m.addItem((i) => i.setTitle('New file').setIcon('file-plus').onClick(() => this.newFile(folder)));
    m.addItem((i) => i.setTitle('New folder').setIcon('folder-plus').onClick(() => this.newFolder(folder)));
    const clip = this.plugin.drClip;
    if (clip && clip.paths.length) m.addItem((i) => i.setTitle('Paste').setIcon('clipboard-paste').onClick(() => this.paste(folder)));
    m.addSeparator();
    for (const [k, l] of [['manual', 'Manual'], ['name', 'Name'], ['recent', 'Date modified']]) m.addItem((i) => i.setTitle('Sort: ' + l).setChecked(this.plugin.settings.shelfSort === k).onClick(async () => { this.plugin.settings.shelfSort = k; await this.plugin.saveSettings(); this.render(); }));
    m.showAtMouseEvent(e);
  }
  // ---- trash: inside a project, deleted items wait in _trash and can be restored ----
  trashFolder() { return this.rootPath ? this.app.vault.getAbstractFileByPath(this.rootPath + '/_trash') : null; }
  trashItems() {
    const t = this.trashFolder();
    return t && t.children ? t.children.filter((f) => f.children || f.extension === 'md' || f.extension === 'canvas').filter((f) => !f.name.startsWith('_') && !f.name.startsWith('.')) : [];
  }
  async trashIndex(fn) {
    const path = this.rootPath + '/_trash/_trash.md';
    let f = this.app.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) f = await this.app.vault.create(path, '# Trash\n\nWhere each deleted item came from, so it can be restored.\n\n');
    await this.app.vault.process(f, (text) => {
      const map = new Map();
      for (const ln of text.split('\n')) { const m = /^- (.+?) \u2190 (.+)$/.exec(ln); if (m) map.set(m[1], m[2]); }
      fn(map);
      return '# Trash\n\nWhere each deleted item came from, so it can be restored.\n\n' + [...map.entries()].map(([k, v]) => '- ' + k + ' \u2190 ' + v).join('\n') + (map.size ? '\n' : '');
    });
  }
  async ensureFolder(path) {
    let dir = '';
    for (const q of path.split('/')) { dir = dir ? dir + '/' + q : q; if (!this.app.vault.getAbstractFileByPath(dir)) { try { await this.app.vault.createFolder(dir); } catch { /* exists */ } } }
  }
  uniquePath(dir, name) {
    const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    let p = dir + '/' + name, n = 1;
    while (this.app.vault.getAbstractFileByPath(p)) p = dir + '/' + base + ' ' + (++n) + ext;
    return p;
  }
  async deleteFiles(targets, forever) {
    if (!this.rootPath || forever) { for (const x of targets) await this.app.fileManager.trashFile(x); if (forever && this.rootPath) await this.trashIndex((map) => { for (const x of targets) map.delete(x.name); }); return; }
    const dir = this.rootPath + '/_trash';
    await this.ensureFolder(dir);
    const moved = [];
    for (const x of targets) { const orig = x.path, np = this.uniquePath(dir, x.name); await this.app.fileManager.renameFile(x, np); moved.push([np.split('/').pop(), orig]); }
    await this.trashIndex((map) => { for (const [n, o] of moved) map.set(n, o); });
    new Notice(moved.length + (moved.length === 1 ? ' item' : ' items') + ' moved to the trash (Shelf > Show > Trash)');
  }
  async restore(targets) {
    const dest = [];
    await this.trashIndex((map) => { for (const x of targets) { dest.push([x, map.get(x.name) || (this.rootPath + '/' + x.name)]); map.delete(x.name); } });
    for (const [x, orig] of dest) {
      const parts = orig.split('/'), name = parts.pop(), dir = parts.join('/');
      if (dir) await this.ensureFolder(dir);
      await this.app.fileManager.renameFile(x, this.uniquePath(dir, name));
    }
    new Notice('Restored ' + dest.length + (dest.length === 1 ? ' item' : ' items'));
  }
  trashMenu(e, f) {
    e.preventDefault();
    if (!this.sel.has(f.path)) { this.sel.clear(); this.refreshSel(); }
    const targets = this.targetsFor(f);
    const m = new Menu();
    m.addItem((i) => i.setTitle('Restore').setIcon('undo-2').onClick(() => this.restore(targets)));
    if (!f.children) m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.openItem(f, false)));
    m.addItem((i) => i.setTitle('Delete forever').setIcon('trash-2').onClick(() => this.deleteFiles(targets, true)));
    m.showAtMouseEvent(e);
  }
  menu(e, f, folder) {
    if (this.show === 'trash') { this.trashMenu(e, f); return; }
    e.preventDefault();
    if (!this.sel.has(f.path)) { this.sel.clear(); this.refreshSel(); }
    const targets = this.targetsFor(f);
    const files = targets.filter((x) => !x.children);
    const many = targets.length > 1;
    const m = new Menu();
    if (!many) {
      m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.openItem(f, false)));
      if (!f.children) m.addItem((i) => i.setTitle('Open in a new tab').setIcon('file-plus').onClick(() => this.openItem(f, true)));
    }
    const convertible = files.filter((x) => ['pdf', 'docx', 'rtf'].includes(String(x.extension).toLowerCase()));
    if (convertible.length) m.addItem((i) => i.setTitle('Make an editable note').setIcon('pencil').onClick(() => { void this.makeNotes(convertible); }));
    const noteFiles = files.filter((x) => x.extension === 'md');
    if (noteFiles.length) {
      const allFav = noteFiles.every((x) => this.isFav(x));
      m.addItem((i) => i.setTitle(allFav ? 'Remove from favorites' : 'Favorite').setIcon('star').onClick(() => this.toggleFav(noteFiles, !allFav)));
    }
    m.addSeparator();
    m.addItem((i) => i.setTitle('Copy').setIcon('copy').onClick(() => { this.plugin.drClip = { mode: 'copy', paths: files.map((x) => x.path) }; new Notice('Copied ' + files.length + (files.length === 1 ? ' file' : ' files')); }));
    m.addItem((i) => i.setTitle('Cut').setIcon('scissors').onClick(() => { this.plugin.drClip = { mode: 'cut', paths: targets.map((x) => x.path) }; new Notice('Cut ' + targets.length + (targets.length === 1 ? ' item' : ' items')); }));
    const clip = this.plugin.drClip;
    if (clip && clip.paths.length) m.addItem((i) => i.setTitle('Paste').setIcon('clipboard-paste').onClick(() => this.paste(f.children ? f : folder)));
    if (files.length) m.addItem((i) => i.setTitle('Duplicate').setIcon('files').onClick(() => this.duplicate(files)));
    m.addSeparator();
    if (!many) m.addItem((i) => i.setTitle('Rename').setIcon('pencil').onClick(() => new NameModal(this.app, 'Rename', f.children ? f.name : f.basename, async (v) => {
      const np = (f.parent && f.parent.path !== '/' ? f.parent.path + '/' : '') + v + (f.children ? '' : '.' + f.extension);
      if (this.app.vault.getAbstractFileByPath(np)) { new Notice('That name is taken.'); return; }
      await this.app.fileManager.renameFile(f, np);
    }).open()));
    if (noteFiles.length) m.addItem((i) => i.setTitle(many ? 'Add tags…' : 'Tags…').setIcon('tag').onClick(() => this.editTags(noteFiles)));
    if (!many && f.extension === 'md') m.addItem((i) => i.setTitle('Description…').setIcon('text').onClick(() => this.editDesc(f)));
    if (!many && f.children) m.addItem((i) => {
      i.setTitle('Folder color').setIcon('palette');
      let sub = null;
      try { sub = i.setSubmenu(); } catch { sub = null; }
      if (sub) {
        for (const [n, c] of SH_COLORS) sub.addItem((si) => si.setTitle(n).onClick(() => this.setColor(f, c)));
        sub.addItem((si) => si.setTitle('No color').onClick(() => this.setColor(f, null)));
      } else i.onClick(() => { const cur = (this.plugin.settings.shelfColors || {})[f.path]; const idx = SH_COLORS.findIndex((x) => x[1] === cur); this.setColor(f, idx + 1 >= SH_COLORS.length ? null : SH_COLORS[idx + 1][1]); });
    });
    m.addItem((i) => i.setTitle('Move to folder…').setIcon('folder-input').onClick(() => new FolderPicker(this.app, async (dest) => { for (const x of targets) await this.moveInto(x, dest.path === '/' ? '' : dest.path); }).open()));
    m.addSeparator();
    m.addItem((i) => i.setTitle(many ? 'Delete ' + targets.length + ' items' : 'Delete').setIcon('trash-2').onClick(async () => { await this.deleteFiles(targets, this.show === 'trash'); this.sel.clear(); }));
    m.showAtMouseEvent(e);
  }

  async setColor(f, color) {
    const s = this.plugin.settings;
    if (!s.shelfColors) s.shelfColors = {};
    if (color) s.shelfColors[f.path] = color; else delete s.shelfColors[f.path];
    await this.plugin.saveSettings();
    this.render();
  }
  async toggleFav(files, value) {
    files = files.filter((x) => x.extension === 'md');
    const on = value === undefined ? !files.every((x) => this.isFav(x)) : value;
    for (const f of files) await this.app.fileManager.processFrontMatter(f, (fm) => { if (on) fm.favorite = true; else delete fm.favorite; });
  }
  editDesc(f) {
    if (f.extension !== 'md') return;
    new NameModal(this.app, 'Description', this.descOf(f), async (v) => {
      await this.app.fileManager.processFrontMatter(f, (fm) => { if (v) fm.description = v; else delete fm.description; });
    }, true).open();
  }
  editTags(files) {
    files = files.filter((x) => x.extension === 'md');
    if (!files.length) return;
    const many = files.length > 1;
    const norm = (t) => Array.isArray(t) ? t.map((x) => String(x).replace(/^#/, '')) : typeof t === 'string' ? t.split(/[,\s]+/).filter(Boolean).map((x) => x.replace(/^#/, '')) : [];
    const cur = many ? '' : norm(this.fmOf(files[0]).tags).join(', ');
    new NameModal(this.app, many ? 'Add tags to ' + files.length + ' files (comma separated)' : 'Tags (comma separated)', cur, async (v) => {
      const list = v.split(/[,\s]+/).map((x) => x.replace(/^#/, '').trim()).filter(Boolean);
      for (const f of files) await this.app.fileManager.processFrontMatter(f, (fm) => {
        const next = many ? [...new Set([...norm(fm.tags), ...list])] : list;
        if (next.length) fm.tags = next; else delete fm.tags;
      });
    }, true).open();
  }
  async copyFile(f, destFolder) {
    const dir = destFolder && destFolder.path !== '/' ? destFolder.path : '';
    let n = 1, path;
    do { path = (dir ? dir + '/' : '') + f.basename + '_' + n + '.' + f.extension; n++; } while (this.app.vault.getAbstractFileByPath(path));
    return await this.app.vault.copy(f, path);
  }
  async paste(destFolder) {
    const clip = this.plugin.drClip;
    if (!clip || !clip.paths.length) return;
    const destPath = destFolder.path === '/' ? '' : destFolder.path;
    for (const p of clip.paths) {
      const src = this.app.vault.getAbstractFileByPath(p);
      if (!src) continue;
      if (clip.mode === 'cut') await this.moveInto(src, destPath);
      else if (src.children) new Notice('Folders can\'t be copied here.');
      else await this.copyFile(src, destFolder);
    }
    if (clip.mode === 'cut') this.plugin.drClip = null;
  }

  // ---- creating and importing ----
  newFile(folder) {
    if (this.onPicked) this.onPicked();   // the slide-in closes so the dialog is not hidden behind it
    const pf = this.plugin.projectFolder({ parent: folder });
    const opts = pf ? { cats: this.plugin.wikiCatOptions(pf.path), cat: '' } : null;   // a wiki entry made inside a project can pick its category
    new NewFileModal(this.app, folder, async (o) => { const f = await this.plugin.createKindFile(folder, o); if (f) { if (o.kind === 'outline') this.plugin.openOutline(f); else if (o.kind === 'cards') this.plugin.openCardstack(f); else if (o.kind === 'manuscript') this.plugin.openManuscript(f); else this.openItem(f, false); } }, undefined, false, opts).open();
  }
  newFolder(folder) {
    if (this.onPicked) this.onPicked();   // the slide-in closes so the dialog is not hidden behind it
    new NameModal(this.app, 'New folder', '', async (v) => {
      const path = (folder.path && folder.path !== '/' ? folder.path + '/' : '') + v;
      if (this.app.vault.getAbstractFileByPath(path)) { new Notice('That name is taken.'); return; }
      await this.app.vault.createFolder(path);
    }).open();
  }
  importFiles(folder) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.accept = '.md,.markdown,.txt,.docx,.rtf,.pdf';
    inp.addEventListener('change', async () => {
      // the same as dropping the files on the Shelf: notes become notes, PDF, Word and RTF files are kept as they are
      await addFilesToFolder(this.app, Array.from(inp.files || []), folder.path);
    });
    inp.click();
  }
  // "Make an editable note": a note next to a PDF, Word or RTF file, with its text. The original file is kept.
  async makeNotes(files) {
    const made = [], failed = [];
    for (const f of files) {
      try {
        const ext = String(f.extension).toLowerCase(), buf = await this.app.vault.readBinary(f);
        let text;
        if (ext === 'docx') text = await docxToMarkdown(buf);
        else if (ext === 'pdf') text = await pdfToMarkdown(buf);
        else text = rtfToText(new TextDecoder('utf-8').decode(buf));
        const dir = f.parent && f.parent.path && f.parent.path !== '/' ? f.parent.path + '/' : '';
        let path = dir + f.basename + '.md', n = 1;
        while (this.app.vault.getAbstractFileByPath(path)) path = dir + f.basename + ' ' + (++n) + '.md';
        made.push(await this.app.vault.create(path, text));
      } catch (err) { console.error('Writer\u2019s Den make note', err); failed.push(f.name); }
    }
    new Notice((made.length ? 'Made ' + (made.length === 1 ? 'a note' : made.length + ' notes') + ' from ' + (made.length === 1 ? 'the file' : 'the files') + '. The original ' + (made.length === 1 ? 'file is' : 'files are') + ' kept.' : 'No note made.') + (failed.length ? ' Could not read: ' + failed.join(', ') + '.' : ''));
    if (made.length === 1) this.openItem(made[0], false);
  }
}

class ShelfView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.ui = null; }
  getViewType() { return SH_VIEW; }
  getDisplayText() { return 'Shelf'; }
  getIcon() { return 'library'; }
  async onOpen() { this.ui = new ShelfUI(this.plugin, this.contentEl); await this.ui.start(); }
  async onClose() { if (this.ui) window.clearTimeout(this.ui._t); this.ui = null; }
}

// ---------------------------------------------------------------------------------------------
// Writing log: words and minutes per day, kept in a plain markdown table. One file per project
// (_writing-log.md in the project folder), or "Writing Log.md" for notes outside any project.
// ---------------------------------------------------------------------------------------------
const LOG_FILES = '## By chapter';
// Per-chapter words and minutes live in a second table at the end of the log file; the day table above it is unchanged.
function parseLogFiles(text) {
  const files = new Map();
  const i = String(text).indexOf('\n' + LOG_FILES);
  if (i < 0) return files;
  for (const ln of String(text).slice(i).split('\n')) {
    const m = /^\|\s*(.+?)\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(-?\d+)\s*\|\s*(-?[\d.]+)\s*\|\s*$/.exec(ln);
    if (m) files.set(m[2] + '\t' + m[1], { words: parseInt(m[3], 10), mins: parseFloat(m[4]) });
  }
  return files;
}
function parseLog(text) {
  const rows = new Map();
  const cut = String(text).indexOf('\n' + LOG_FILES);
  if (cut >= 0) text = String(text).slice(0, cut);
  for (const ln of String(text).split('\n')) {
    const m = /^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(-?\d+)\s*\|\s*(-?[\d.]+)\s*\|(?:\s*(\d+)\s*\|\s*(\d+)\s*\|)?/.exec(ln);
    if (!m) continue;
    const words = parseInt(m[2], 10);
    rows.set(m[1], { words, mins: parseFloat(m[3]), added: m[4] !== undefined ? parseInt(m[4], 10) : Math.max(words, 0), deleted: m[5] !== undefined ? parseInt(m[5], 10) : Math.max(-words, 0) });
  }
  return rows;
}
function serializeLog(rows, files) {
  const dates = [...rows.keys()].sort().reverse();
  const body = dates.map((d) => { const r = rows.get(d); return '| ' + d + ' | ' + r.words + ' | ' + r.mins + ' | ' + r.added + ' | ' + r.deleted + ' |'; });
  return '---\ntype: writing-log\n---\n\n# Writing log\n\nWords (net), minutes of active writing, and words added and deleted per day. Kept up to date by Writer’s Den.\n\n| Date | Words | Minutes | Added | Deleted |\n|---|---|---|---|---|\n' + body.join('\n') + '\n' + chapterSection(files);
}
function chapterSection(files) {
  if (!files || !files.size) return '';
  const keys = [...files.keys()].sort().reverse();
  const body = keys.map((k) => { const [d, n] = k.split('\t'); const r = files.get(k); return '| ' + n + ' | ' + d + ' | ' + r.words + ' | ' + r.mins + ' |'; });
  return '\n' + LOG_FILES + '\n\nWords (net) and minutes per chapter per day.\n\n| Chapter | Date | Words | Minutes |\n|---|---|---|---|\n' + body.join('\n') + '\n';
}
function dateAdd(str, n) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d + n).toLocaleDateString('en-CA');
}

const LG_VIEW = 'writing-den-log';

function mondayOf(str) {
  const [y, m, d] = str.split('-').map(Number);
  return dateAdd(str, -((new Date(y, m - 1, d).getDay() + 6) % 7));
}
function bucketOf(date, period) {
  if (period === 'day') return date;
  if (period === 'week') return mondayOf(date);
  if (period === 'month') return date.slice(0, 7);
  return date.slice(0, 4);
}
function bucketsFor(period, today) {
  const out = [];
  if (period === 'day') for (let i = 29; i >= 0; i--) out.push(dateAdd(today, -i));
  else if (period === 'week') { const m = mondayOf(today); for (let i = 11; i >= 0; i--) out.push(dateAdd(m, -7 * i)); }
  else if (period === 'month') { const [y, mo] = today.split('-').map(Number); for (let i = 11; i >= 0; i--) out.push(new Date(y, mo - 1 - i, 1).toLocaleDateString('en-CA').slice(0, 7)); }
  else { const y = +today.slice(0, 4); for (let i = 4; i >= 0; i--) out.push(String(y - i)); }
  return out;
}
function bucketStart(b) { return b.length === 4 ? b + '-01-01' : b.length === 7 ? b + '-01' : b; }

// The log's screen. It draws into any element, so a popup and a sidebar tab share it.
class WritingLogUI {
  constructor(plugin, contentEl) { this.plugin = plugin; this.contentEl = contentEl; this.manual = false; this.scope = 'all'; this.chapter = 'all'; this.period = 'day'; this.onPin = null; }
  async draw() {
    const p = this.plugin, c = this.contentEl;
    if (!this.manual) { const pf = p.projectFolder(p.contextFile()); this.scope = pf ? pf.path : 'all'; }
    const sources = await p.logSources();
    if (!c.isConnected) return;
    const chosen = this.scope === 'all' ? sources : sources.filter((x) => x.key === this.scope);
    const names = new Map();
    for (const sr of chosen) for (const k of sr.files.keys()) { const [dd, n] = k.split('\t'); if (!names.has(n) || names.get(n) < dd) names.set(n, dd); }
    if (this.chapter !== 'all' && !names.has(this.chapter)) this.chapter = 'all';
    const data = new Map();
    const addTo = (d, r) => { const o = data.get(d) || { words: 0, mins: 0 }; o.words += r.words; o.mins += r.mins; data.set(d, o); };
    if (this.chapter === 'all') { for (const sr of chosen) for (const [d, r] of sr.rows) addTo(d, r); }
    else for (const sr of chosen) for (const [k, r] of sr.files) { const [dd, n] = k.split('\t'); if (n === this.chapter) addTo(dd, r); }

    c.empty();
    const top = c.createDiv({ cls: 'wr-log-top' });
    top.createEl('h3', { text: 'Writing log' });
    const btns = top.createDiv({ cls: 'wr-log-btns' });
    const hb = btns.createEl('button', { text: 'History tab' }); hb.addEventListener('click', () => (this.onHistory ? this.onHistory() : p.openHistory()));
    if (this.onPin) { const pin = btns.createEl('button', { text: 'Pin to sidebar' }); pin.addEventListener('click', () => this.onPin()); }

    const bar = c.createDiv({ cls: 'wr-log-controls' });
    const sel = bar.createEl('select', { cls: 'dropdown' });
    for (const pr of p.allProjects()) { const o = sel.createEl('option', { text: 'Project: ' + pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    const oa = sel.createEl('option', { text: 'All writing', value: 'all' }); if (this.scope === 'all') oa.selected = true;
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.chapter = 'all'; this.draw(); });
    if (names.size) {
      const cs = bar.createEl('select', { cls: 'dropdown' });
      cs.createEl('option', { text: 'All chapters', value: 'all' });
      for (const n of [...names.keys()].sort((a, b) => a.localeCompare(b))) { const o = cs.createEl('option', { text: n, value: n }); if (this.chapter === n) o.selected = true; }
      cs.addEventListener('change', () => { this.chapter = cs.value; this.draw(); });
    }
    const seg = bar.createDiv({ cls: 'wr-log-seg' });
    for (const [k, l] of [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']]) {
      const b = seg.createEl('button', { text: l, cls: this.period === k ? 'is-active' : '' });
      b.addEventListener('click', () => { this.period = k; this.draw(); });
    }

    const today = p.today();
    const val = (d) => (data.get(d) ? data.get(d).words : 0);
    let week = 0; for (let i = 0; i < 7; i++) week += val(dateAdd(today, -i));
    const month = [...data.entries()].filter(([d]) => d.slice(0, 7) === today.slice(0, 7)).reduce((a, [, r]) => a + r.words, 0);
    const total = [...data.values()].reduce((a, r) => a + r.words, 0);
    const mins = [...data.values()].reduce((a, r) => a + r.mins, 0);
    let best = null; for (const [d, r] of data) if (!best || r.words > best.words) best = { d, words: r.words };
    let streak = 0, dd = val(today) > 0 ? today : dateAdd(today, -1);
    while (val(dd) > 0) { streak++; dd = dateAdd(dd, -1); }
    const cards = c.createDiv({ cls: 'wr-log-cards' });
    for (const [label, v] of [['Today', val(today)], ['Last 7 days', week], ['This month', month], ['Total', total], ['Streak', streak + (streak === 1 ? ' day' : ' days')], ['Best day', best ? best.words : 0], ['Time written', Math.round(mins) + ' min']]) {
      const k = cards.createDiv({ cls: 'wr-log-card' });
      k.createDiv({ cls: 'wr-log-num', text: String(v) });
      k.createDiv({ cls: 'wr-log-label', text: label });
    }

    // totals per bucket (day / week / month / year)
    const sums = new Map();
    for (const [d, r] of data) { const b = bucketOf(d, this.period); const o = sums.get(b) || { words: 0, mins: 0, days: 0 }; o.words += r.words; o.mins += r.mins; if (r.words > 0) o.days++; sums.set(b, o); }
    const buckets = bucketsFor(this.period, today);
    const cur = bucketOf(today, this.period);
    const bval = (b) => (sums.get(b) ? Math.max(0, sums.get(b).words) : 0);
    const max = Math.max(1, ...buckets.map(bval));
    const chart = c.createDiv({ cls: 'wr-log-chart' });
    const every = { day: 5, week: 2, month: 1, year: 1 }[this.period];
    buckets.forEach((b, i) => {
      const col = chart.createDiv({ cls: 'wr-log-col', attr: { title: b + ': ' + bval(b) + ' words' } });
      const br = col.createDiv({ cls: 'wr-log-bar' + (b === cur ? ' is-today' : '') });
      br.style.height = Math.round(bval(b) / max * 100) + '%';
      const lab = this.period === 'day' ? b.slice(8) : this.period === 'week' ? b.slice(5) : this.period === 'month' ? b.slice(2) : b;
      col.createDiv({ cls: 'wr-log-day', text: (buckets.length - 1 - i) % every === 0 ? lab : '' });
    });

    // which project the words came from, over the range the chart shows
    if (this.scope === 'all') {
      const from = bucketStart(buckets[0]);
      const per = sources.map((sr) => { let w = 0, m = 0; for (const [d, r] of sr.rows) if (d >= from) { w += r.words; m += r.mins; } return { name: sr.name, words: w, mins: Math.round(m * 10) / 10 }; }).filter((x) => x.words !== 0 || x.mins > 0).sort((a, b) => b.words - a.words);
      if (per.length) {
        c.createEl('h4', { text: 'By project (' + { day: 'last 30 days', week: 'last 12 weeks', month: 'last 12 months', year: 'last 5 years' }[this.period] + ')' });
        const pm = Math.max(1, ...per.map((x) => Math.max(0, x.words)));
        const list = c.createDiv({ cls: 'wr-log-proj' });
        for (const x of per) {
          const row = list.createDiv({ cls: 'wr-log-proj-row' });
          row.createSpan({ cls: 'wr-log-proj-name', text: x.name });
          const bw = row.createDiv({ cls: 'wr-log-proj-bar' });
          bw.createDiv({ cls: 'wr-log-proj-fill' }).style.width = Math.round(Math.max(0, x.words) / pm * 100) + '%';
          row.createSpan({ cls: 'wr-log-proj-num', text: x.words + ' words · ' + x.mins + ' min' });
        }
      }
    }

    if (this.chapter !== 'all') c.createDiv({ cls: 'wr-hi-note', text: 'Chapter figures are counted from the day this feature was added, so earlier writing is not included.' });
    // which chapter the words went into, over the range the chart shows
    if (this.chapter === 'all' && names.size) {
      const from = bucketStart(buckets[0]), perc = new Map();
      for (const sr of chosen) for (const [k, r] of sr.files) { const [dd, n] = k.split('\t'); if (dd < from) continue; const o = perc.get(n) || { words: 0, mins: 0 }; o.words += r.words; o.mins += r.mins; perc.set(n, o); }
      const per = [...perc.entries()].map(([n, o]) => ({ name: n, words: o.words, mins: Math.round(o.mins * 10) / 10 })).filter((x) => x.words || x.mins).sort((a, b) => b.words - a.words);
      if (per.length) {
        c.createEl('h4', { text: 'By chapter (' + { day: 'last 30 days', week: 'last 12 weeks', month: 'last 12 months', year: 'last 5 years' }[this.period] + ')' });
        const pm = Math.max(1, ...per.map((x) => Math.max(0, x.words)));
        const list = c.createDiv({ cls: 'wr-log-proj' });
        for (const x of per) {
          const row = list.createDiv({ cls: 'wr-log-proj-row' });
          row.createSpan({ cls: 'wr-log-proj-name', text: x.name });
          const bw = row.createDiv({ cls: 'wr-log-proj-bar' });
          bw.createDiv({ cls: 'wr-log-proj-fill' }).style.width = Math.round(Math.max(0, x.words) / pm * 100) + '%';
          row.createSpan({ cls: 'wr-log-proj-num', text: x.words + ' words \u00b7 ' + x.mins + ' min' });
        }
      }
    }

    const rows = [...sums.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 90);
    const wrap = c.createDiv({ cls: 'wr-log-table' });
    const tbl = wrap.createEl('table');
    const hr = tbl.createEl('thead').createEl('tr');
    for (const h of [{ day: 'Date', week: 'Week of', month: 'Month', year: 'Year' }[this.period], 'Words', 'Minutes', this.period === 'day' ? '' : 'Days written']) hr.createEl('th', { text: h });
    const tb = tbl.createEl('tbody');
    for (const [b, r] of rows) { const tr = tb.createEl('tr'); tr.createEl('td', { text: b }); tr.createEl('td', { text: String(r.words) }); tr.createEl('td', { text: String(Math.round(r.mins * 10) / 10) }); tr.createEl('td', { text: this.period === 'day' ? '' : String(r.days) }); }
    if (!rows.length) c.createDiv({ cls: 'wr-np-empty', text: 'Nothing logged yet. Start writing in a note and it will appear here.' });
  }
}

class WritingLogModal extends Modal {
  constructor(app, plugin) { super(app); this.plugin = plugin; }
  onOpen() {
    this.modalEl.addClass('wr-log-modal');
    this.ui = new WritingLogUI(this.plugin, this.contentEl);
    this.ui.onPin = () => { this.close(); this.plugin.toggleLogSidebar(true); };
    this.ui.onHistory = () => { this.close(); this.plugin.openHistory(); };
    this.ui.draw();
  }
  onClose() { this.ui = null; this.contentEl.empty(); }
}
class WritingLogView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.ui = null; }
  getViewType() { return LG_VIEW; }
  getDisplayText() { return 'Writing log'; }
  getIcon() { return 'bar-chart-3'; }
  async onOpen() { this.contentEl.addClass('wr-log-view'); this.ui = new WritingLogUI(this.plugin, this.contentEl); await this.ui.draw(); }
  async onClose() { this.ui = null; }
}

// ---------------------------------------------------------------------------------------------
// Writing history: a full-tab view in the style of Word-Smith's History (daily / monthly / yearly /
// calendar, words added and deleted). It reads the same writing-log files as the log pane.
// ---------------------------------------------------------------------------------------------
const HI_VIEW = 'writing-den-history';
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad2 = (n) => String(n).padStart(2, '0');
const fmtN = (n) => Math.round(n).toLocaleString('en-US');
const fmtK = (n) => (Math.abs(n) >= 1000 ? (Math.round(n / 100) / 10) + 'k' : String(Math.round(n)));
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmtN(Math.abs(n));
function svgEl(parent, name, attrs, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}
function niceStep(x) { const e = Math.pow(10, Math.floor(Math.log10(Math.max(x, 1)))); const f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; }

class HistoryUI {
  constructor(plugin, el) {
    this.plugin = plugin; this.contentEl = el; this.manual = false; this.scope = 'all'; this.tab = 'daily';
    const t = plugin.today(); this.y = +t.slice(0, 4); this.m = +t.slice(5, 7);
    this.show = { added: true, deleted: true, net: false, avg: false }; this.cal = 'net';
  }
  setInfo(t) { if (this.info) this.info.setText(t || ' '); }
  async draw() {
    const p = this.plugin, c = this.contentEl;
    if (!this.manual) { const pf = p.projectFolder(p.contextFile()); this.scope = pf ? pf.path : 'all'; }
    const sources = await p.logSources();
    if (!c.isConnected) return;
    const chosen = this.scope === 'all' ? sources : sources.filter((x) => x.key === this.scope);
    const data = new Map();
    for (const sr of chosen) for (const [d, r] of sr.rows) {
      const o = data.get(d) || { added: 0, deleted: 0, net: 0, mins: 0 };
      o.added += r.added; o.deleted += r.deleted; o.net += r.words; o.mins += r.mins; data.set(d, o);
    }
    const today = p.today();
    const first = [...data.keys()].sort()[0];
    const st = c.scrollTop;
    c.empty();

    // header: which project, and the totals
    const head = c.createDiv({ cls: 'wr-hi-head' });
    const sel = head.createEl('select', { cls: 'dropdown' });
    for (const pr of p.allProjects()) { const o = sel.createEl('option', { text: pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    const oa = sel.createEl('option', { text: 'All writing', value: 'all' }); if (this.scope === 'all') oa.selected = true;
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.draw(); });
    const totalNet = [...data.values()].reduce((a, r) => a + r.net, 0);
    head.createSpan({ cls: 'wr-hi-sub', text: signed(totalNet) + ' words net logged' });

    // tabs and navigation
    const bar = c.createDiv({ cls: 'wr-hi-bar' });
    const hp = this.scope && this.scope !== 'all' ? this.scope : '';
    const back = bar.createEl('button', { attr: { 'aria-label': 'Back to the project' } }); setIcon(back.createSpan(), 'chevron-left'); back.createSpan({ text: ' ' + this.plugin.backLabel(hp) });
    back.addEventListener('click', () => this.plugin.goProject(this.plugin.leafOf(c), hp));
    const seg = bar.createDiv({ cls: 'wr-log-seg' });
    for (const [k, l] of [['daily', 'Daily'], ['monthly', 'Monthly'], ['yearly', 'Yearly'], ['calendar', 'Calendar']]) {
      const b = seg.createEl('button', { text: l, cls: this.tab === k ? 'is-active' : '' });
      b.addEventListener('click', () => { this.tab = k; this.draw(); });
    }
    const step = (n) => { if (this.tab === 'daily') { const d = new Date(this.y, this.m - 1 + n, 1); this.y = d.getFullYear(); this.m = d.getMonth() + 1; } else this.y += n; this.draw(); };
    let from, to, label = '';
    if (this.tab === 'daily') { from = this.y + '-' + pad2(this.m) + '-01'; to = this.y + '-' + pad2(this.m) + '-' + pad2(new Date(this.y, this.m, 0).getDate()); label = MON[this.m - 1] + ' ' + this.y; }
    else if (this.tab === 'yearly') { from = first || today; to = today; }
    else { from = this.y + '-01-01'; to = this.y + '-12-31'; label = String(this.y); }
    if (this.tab !== 'yearly') {
      const nv = bar.createDiv({ cls: 'wr-hi-nav' });
      const pb = nv.createEl('button', { text: '‹' }); pb.addEventListener('click', () => step(-1));
      const nb = nv.createEl('button', { text: '›' }); nb.addEventListener('click', () => step(1));
      nv.createSpan({ cls: 'wr-hi-period', text: label });
    }

    // the five numbers
    const inRange = [...data.entries()].filter(([d]) => d >= from && d <= to);
    const net = inRange.reduce((a, [, r]) => a + r.net, 0);
    const act = inRange.filter(([, r]) => r.added + r.deleted > 0);
    const avg = act.length ? net / act.length : 0;
    let best = 0; for (const [, r] of inRange) if (r.net > best) best = r.net;
    const endD = to < today ? to : today;
    const span = endD >= from ? Math.round((new Date(endD) - new Date(from)) / 864e5) + 1 : 0;
    const wrote = (d) => data.has(d) && data.get(d).added > 0;
    let streak = 0, dd = wrote(today) ? today : dateAdd(today, -1);
    while (wrote(dd)) { streak++; dd = dateAdd(dd, -1); }
    const cards = c.createDiv({ cls: 'wr-hi-cards' });
    for (const [v, l] of [[signed(net), 'Words, net'], [fmtN(avg), 'Daily average'], [fmtN(best), 'Best day'], [act.length + ' of ' + span, 'Active days'], [streak + (streak === 1 ? ' day' : ' days'), 'Streak']]) {
      const k = cards.createDiv({ cls: 'wr-hi-card' });
      k.createDiv({ cls: 'wr-hi-num', text: v });
      k.createDiv({ cls: 'wr-hi-lab', text: l });
    }
    this.info = c.createDiv({ cls: 'wr-hi-info', text: ' ' });

    if (this.tab === 'calendar') this.calendar(c, data, today);
    else {
      const items = [];
      const zero = { added: 0, deleted: 0, net: 0 };
      const sumOf = (pre) => { const o = { added: 0, deleted: 0, net: 0 }; for (const [d, r] of data) if (d.startsWith(pre)) { o.added += r.added; o.deleted += r.deleted; o.net += r.net; } return o; };
      if (this.tab === 'daily') {
        const last = new Date(this.y, this.m, 0).getDate();
        for (let d = 1; d <= last; d++) {
          const date = this.y + '-' + pad2(this.m) + '-' + pad2(d);
          items.push(Object.assign({ label: String(d), title: new Date(this.y, this.m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), cur: date === today, future: date > today }, data.get(date) || zero));
        }
      } else if (this.tab === 'monthly') {
        for (let mo = 1; mo <= 12; mo++) { const pre = this.y + '-' + pad2(mo); items.push(Object.assign({ label: MON[mo - 1].slice(0, 3), title: MON[mo - 1] + ' ' + this.y, cur: today.startsWith(pre), future: pre > today.slice(0, 7) }, sumOf(pre))); }
      } else {
        const ty = +today.slice(0, 4), y0 = first ? +first.slice(0, 4) : ty;
        for (let y = y0; y <= ty; y++) items.push(Object.assign({ label: String(y), title: String(y), cur: y === ty, future: false }, sumOf(String(y))));
      }
      this.chart(c, items);
    }
    if (first) c.createDiv({ cls: 'wr-hi-note', text: '* Counting since ' + new Date(first + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '. Words added and deleted are counted from the moment Writer’s Den began logging them.' });
    else c.createDiv({ cls: 'wr-hi-note', text: 'Nothing logged yet. Start writing in a note and it will appear here.' });
    c.scrollTop = st;
  }
  legend(parent, defs, isOn, toggle) {
    const lg = parent.createDiv({ cls: 'wr-hi-legend' });
    for (const [k, l, cls] of defs) {
      const b = lg.createEl('button', { cls: 'wr-hi-leg' + (isOn(k) ? '' : ' is-off') });
      b.createSpan({ cls: 'wr-hi-sw ' + cls });
      b.createSpan({ text: l });
      b.addEventListener('click', () => toggle(k));
    }
  }
  chart(parent, items) {
    const W = 900, H = 290, L = 44, R = 8, T = 24, B = 26, pw = W - L - R, ph = H - T - B;
    const sh = this.show, n = items.length;
    const vals = [];
    for (const it of items) { if (it.added > 0) vals.push(it.added); if (it.deleted > 0) vals.push(it.deleted); }
    vals.sort((a, b) => a - b);
    const max = vals.length ? vals[vals.length - 1] : 1;
    const p90 = vals.length ? vals[Math.floor(0.9 * (vals.length - 1))] : 1;
    const cap = vals.length >= 5 && max > p90 * 1.6 ? Math.max(1, Math.ceil(p90 * 1.3)) : max;
    let up = sh.added ? Math.min(cap, Math.max(1, ...items.map((i) => i.added))) : 0;
    let dn = sh.deleted ? Math.min(cap, Math.max(1, ...items.map((i) => i.deleted))) : 0;
    if (sh.net) { up = Math.max(up, Math.min(cap, Math.max(0, ...items.map((i) => i.net)))); dn = Math.max(dn, Math.min(cap, Math.max(0, ...items.map((i) => -i.net)))); }
    if (!up && !dn) up = 1;
    const unit = ph / (up + dn), zy = T + up * unit;
    const svg = svgEl(parent, 'svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'wr-hi-svg' });
    const st = niceStep(Math.max(up, dn) / 3);
    for (let v = st; v <= up; v += st) { const y = zy - v * unit; svgEl(svg, 'line', { x1: L, x2: W - R, y1: y, y2: y, class: 'wr-hi-grid' }); svgEl(svg, 'text', { x: L - 6, y: y + 4, 'text-anchor': 'end', class: 'wr-hi-y' }, fmtK(v)); }
    for (let v = st; v <= dn; v += st) { const y = zy + v * unit; svgEl(svg, 'line', { x1: L, x2: W - R, y1: y, y2: y, class: 'wr-hi-grid' }); svgEl(svg, 'text', { x: L - 6, y: y + 4, 'text-anchor': 'end', class: 'wr-hi-y' }, '−' + fmtK(v)); }
    svgEl(svg, 'line', { x1: L, x2: W - R, y1: zy, y2: zy, class: 'wr-hi-zero' });
    const slot = pw / n, bw = Math.min(slot * 0.7, 46);
    let clipped = 0;
    items.forEach((it, i) => {
      const cx = L + slot * (i + 0.5);
      if (it.cur) svgEl(svg, 'rect', { x: L + slot * i, y: T - 14, width: slot, height: ph + 14, class: 'wr-hi-curband' });
      if (sh.added && it.added > 0) {
        const h = Math.min(it.added, up) * unit;
        svgEl(svg, 'rect', { x: cx - bw / 2, y: zy - h, width: bw, height: Math.max(h, 1), class: 'wr-hi-add' });
        if (it.added > up) { clipped++; svgEl(svg, 'text', { x: cx, y: zy - h - 4, 'text-anchor': 'middle', class: 'wr-hi-clip' }, '+' + fmtK(it.added)); }
      }
      if (sh.deleted && it.deleted > 0) {
        const h = Math.min(it.deleted, dn) * unit;
        svgEl(svg, 'rect', { x: cx - bw / 2, y: zy, width: bw, height: Math.max(h, 1), class: 'wr-hi-del' });
        if (it.deleted > dn) { clipped++; svgEl(svg, 'text', { x: cx, y: zy + h + 12, 'text-anchor': 'middle', class: 'wr-hi-clip' }, '−' + fmtK(it.deleted)); }
      }
      svgEl(svg, 'text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'wr-hi-x' + (it.cur ? ' is-cur' : '') }, it.label);
      const hov = svgEl(svg, 'rect', { x: L + slot * i, y: T - 14, width: slot, height: ph + 14, class: 'wr-hi-hover' });
      hov.addEventListener('mouseenter', () => this.setInfo(it.title + ' · ' + fmtN(it.added) + ' added · ' + fmtN(it.deleted) + ' deleted · ' + signed(it.net) + ' net'));
    });
    const clampY = (v) => zy - Math.max(-dn, Math.min(up, v)) * unit;
    const live = items.map((it, i) => ({ it, i })).filter((o) => !o.it.future);
    if (sh.net && live.length) svgEl(svg, 'polyline', { points: live.map((o) => (L + slot * (o.i + 0.5)) + ',' + clampY(o.it.net)).join(' '), class: 'wr-hi-net' });
    if (sh.avg) {
      const a = items.filter((i) => i.added + i.deleted > 0);
      if (a.length) { const y = clampY(a.reduce((s, i) => s + i.net, 0) / a.length); svgEl(svg, 'line', { x1: L, x2: W - R, y1: y, y2: y, class: 'wr-hi-avg' }); }
    }
    svg.addEventListener('mouseleave', () => this.setInfo(''));
    if (clipped) parent.createDiv({ cls: 'wr-hi-note', text: 'scale fits ordinary days · ' + clipped + ' clipped' });
    this.legend(parent, [['added', 'Added', 'sw-add'], ['deleted', 'Deleted', 'sw-del'], ['net', 'Net', 'sw-net'], ['avg', 'Average', 'sw-avg']], (k) => this.show[k], (k) => { this.show[k] = !this.show[k]; this.draw(); });
  }
  calendar(parent, data, today) {
    const mode = this.cal, y = this.y;
    const valOf = (r) => (mode === 'added' ? r.added : mode === 'deleted' ? r.deleted : Math.abs(r.net));
    const vs = [];
    for (const [d, r] of data) if (d.startsWith(y + '-')) { const v = valOf(r); if (v > 0) vs.push(v); }
    vs.sort((a, b) => a - b);
    const top = vs.length ? Math.max(1, vs[Math.floor(0.9 * (vs.length - 1))]) : 1;
    this.legend(parent, [['added', 'Added', 'sw-add'], ['deleted', 'Deleted', 'sw-del'], ['net', 'Net', 'sw-net']], (k) => this.cal === k, (k) => { this.cal = k; this.draw(); });
    const grid = parent.createDiv({ cls: 'wr-hi-cal' });
    for (let mo = 0; mo < 12; mo++) {
      const box = grid.createDiv({ cls: 'wr-hi-month' });
      box.createDiv({ cls: 'wr-hi-mname', text: MON[mo] });
      const t = box.createDiv({ cls: 'wr-hi-days' });
      for (const h of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) t.createDiv({ cls: 'wr-hi-dh', text: h });
      const lead = (new Date(y, mo, 1).getDay() + 6) % 7;
      for (let i = 0; i < lead; i++) t.createDiv();
      const dim = new Date(y, mo + 1, 0).getDate();
      for (let d = 1; d <= dim; d++) {
        const date = y + '-' + pad2(mo + 1) + '-' + pad2(d), r = data.get(date);
        const cell = t.createDiv({ cls: 'wr-hi-day' + (date === today ? ' is-today' : ''), text: String(d) });
        if (r) {
          const v = valOf(r);
          if (v > 0) {
            const good = mode === 'added' || (mode === 'net' && r.net > 0);
            cell.style.background = 'color-mix(in srgb, ' + (good ? 'var(--color-green)' : 'var(--color-red)') + ' ' + Math.round(18 + 62 * Math.min(1, v / top)) + '%, transparent)';
          }
        }
        const rr = r || { added: 0, deleted: 0, net: 0 };
        cell.addEventListener('mouseenter', () => this.setInfo(new Date(y, mo, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + fmtN(rr.added) + ' added · ' + fmtN(rr.deleted) + ' deleted · ' + signed(rr.net) + ' net'));
      }
    }
  }
}
// Comments live in the notepad file; the text only gets a highlight, found again by its words.
function passageRegex(p) {
  const w = String(p).trim().split(/\s+/).filter(Boolean);
  if (!w.length) return null;
  try { return new RegExp(w.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'u'); } catch { return null; }
}
class TextModal extends Modal {
  constructor(app, title, quote, value, okText, onSubmit) { super(app); this.t = title; this.q = quote; this.v = value; this.ok = okText; this.onSubmit = onSubmit; }
  onOpen() {
    const c = this.contentEl;
    c.createEl('h3', { text: this.t });
    if (this.q) c.createDiv({ cls: 'wr-np-modal-quote', text: this.q.length > 300 ? this.q.slice(0, 300) + '…' : this.q }).setAttribute('dir', 'auto');
    this.ta = c.createEl('textarea', { cls: 'wr-np-edit-area', attr: { rows: '4', dir: 'auto' } });
    this.ta.value = this.v || '';
    const row = c.createDiv({ cls: 'wr-np-modal-row' });
    row.createEl('span', { cls: 'wr-np-hint', text: 'Cmd+Enter to save, Esc to cancel' });
    row.createEl('button', { text: this.ok, cls: 'mod-cta' }).addEventListener('click', () => this.submit());
    this.ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.submit(); } });
    window.setTimeout(() => this.ta.focus(), 0);
  }
  submit() { const v = this.ta.value.trim(); if (!v) return; this.close(); this.onSubmit(v); }
  onClose() { this.contentEl.empty(); }
}

class HistoryView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.ui = null; }
  getViewType() { return HI_VIEW; }
  getDisplayText() { return 'Writing history'; }
  getIcon() { return 'history'; }
  async onOpen() { this.contentEl.addClass('wr-hi-view'); this.ui = new HistoryUI(this.plugin, this.contentEl); await this.ui.draw(); }
  async onClose() { this.ui = null; }
}

// ---------------------------------------------------------------------------------------------
// Organizer: every note of a project (or the vault) as a table, like Word-Smith's Organizer.
// Words, target, read time are computed live; flag, description, target and any other property live in
// each note's frontmatter, so everything stays plain markdown.
// ---------------------------------------------------------------------------------------------
const OG_VIEW = 'writing-den-organizer';
const FLAGS = { draft: { label: 'Draft', color: 'var(--color-blue)' }, revise: { label: 'Revise', color: 'var(--color-red)' }, done: { label: 'Done', color: 'var(--color-green)' } };
const OG_COLS = {
  flag: { label: 'Flag', w: '110px' },
  words: { label: 'Words', w: '80px' },
  target: { label: 'Target', w: '110px' },
  read: { label: 'Read time', w: '90px' },
  synopsis: { label: 'Description', w: 'minmax(260px, 2fr)' },
  tags: { label: 'Tags', w: '160px' },
  type: { label: 'Type', w: '100px' },
  paras: { label: 'Paras', w: '70px' },
  chars: { label: 'Chars', w: '80px' },
  modified: { label: 'Last modified', w: '130px' },
  created: { label: 'Created', w: '120px' },
};
const OG_DEFAULT_COLS = ['flag', 'words', 'target', 'read', 'synopsis'];
const ogLabel = (id) => (id === 'name' ? 'Name' : OG_COLS[id] ? OG_COLS[id].label : id.slice(3));
const ogWidth = (id) => (OG_COLS[id] ? OG_COLS[id].w : '150px');
const fmtRead = (w) => { const m = Math.round(w / 230); return m < 1 ? '<1 min' : m >= 60 ? Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm' : m + ' min'; };
const emptyAgg = () => ({ words: 0, chars: 0, paras: 0, notes: 0, others: 0, flags: { draft: 0, revise: 0, done: 0 }, tw: 0, tt: 0 });

class OrganizerUI {
  constructor(plugin, el) {
    this.plugin = plugin; this.app = plugin.app; this.contentEl = el;
    this.scope = ''; this.manual = false;
    this.sel = new Set(); this.anchor = null; this.collapsed = new Set();
    this.undo = []; this.redo = []; this.msg = '';
    this.q = ''; this.flagFilter = new Set();
    this.nodes = []; this.rows = []; this.rootFolder = null; this.total = emptyAgg();
  }
  get cols() { const c = this.plugin.settings.orgCols; return Array.isArray(c) && c.length ? c : OG_DEFAULT_COLS; }
  visible(c) { return !c.name.startsWith('_') && !c.name.startsWith('.'); }
  fmOf(f) { const c = this.app.metadataCache.getFileCache(f); return (c && c.frontmatter) || {}; }
  isMd(f) { return f.extension === 'md'; }

  // ---- data ----
  async readOrder(folder) {
    const f = this.app.vault.getAbstractFileByPath((folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_order.md');
    if (!(f instanceof TFile)) return [];
    const t = await this.app.vault.read(f);
    return t.split('\n').map((l) => /^ *- (.+)$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1].trim() }));
  }
  async statOf(f) {
    const cache = this.plugin.orgCache || (this.plugin.orgCache = new Map());
    const hit = cache.get(f.path);
    if (hit && hit.mtime === f.stat.mtime) return hit;
    const t = await this.app.vault.cachedRead(f);
    const body = t.replace(/^---\n[\s\S]*?\n---\n?/, '');
    const o = { mtime: f.stat.mtime, words: this.plugin.countWords(t), chars: body.replace(/\s/g, '').length, paras: body.split(/\n\s*\n/).filter((x) => x.trim()).length };
    cache.set(f.path, o);
    return o;
  }
  // Nodes follow _order.md (manual order, one line per file); numbered chapters follow their `chapter` number.
  async build(folder) {
    const kids = folder.children.filter((c) => this.visible(c));
    const order = await this.readOrder(folder);
    const dmap = await this.plugin.readDescs(folder);
    const idx = new Map(order.map((e, i) => [e.name, i]));
    const pos = (f) => (idx.has(f.name) ? idx.get(f.name) : 1e9);
    const items = this.plugin.byChapterNumber(kids.sort((a, b) => pos(a) - pos(b) || (a.children ? 0 : 1) - (b.children ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
    const top = [];
    for (const c of items) {
      const node = { f: c, isFolder: !!c.children, children: [], desc: c.children || c.extension === 'md' ? '' : String(dmap[c.name] || '') };
      if (node.isFolder) node.children = await this.build(c);
      top.push(node);
    }
    return top;
  }
  async fill(node) {
    const f = node.f, a = emptyAgg();
    if (!node.isFolder) {
      if (this.isMd(f)) {
        const s = await this.statOf(f);
        a.words = s.words; a.chars = s.chars; a.paras = s.paras; a.notes = 1;
        const fm = this.fmOf(f), fl = String(fm.flag || '').toLowerCase();
        if (FLAGS[fl]) a.flags[fl] = 1;
        const tg = Number(fm.target);
        if (tg > 0) { a.tt = tg; a.tw = s.words; }
      } else a.others = 1;
    }
    node.own = a;
    const t = emptyAgg();
    const add = (b) => { t.words += b.words; t.chars += b.chars; t.paras += b.paras; t.notes += b.notes; t.others += b.others; t.tw += b.tw; t.tt += b.tt; for (const k in t.flags) t.flags[k] += b.flags[k]; };
    add(a);
    for (const ch of node.children) { await this.fill(ch); add(ch.tot); }
    node.tot = t;
  }
  async load() {
    const p = this.plugin;
    if (!this.manual) { const pf = p.projectFolder(p.contextFile()); this.scope = pf ? pf.path : ''; }
    const root = this.scope ? this.app.vault.getAbstractFileByPath(this.scope) : this.app.vault.getRoot();
    this.rootFolder = root && root.children ? root : this.app.vault.getRoot();
    this.nodes = await this.build(this.rootFolder);
    const t = emptyAgg();
    for (const n of this.nodes) { await this.fill(n); t.words += n.tot.words; t.notes += n.tot.notes; t.others += n.tot.others; }
    this.total = t;
  }
  async draw() {
    if (this._busy) { this._again = true; return; }
    this._busy = true;
    try {
      do {
        this._again = false;
        const c = this.contentEl;
        const st = (c.querySelector('.wr-og-wrap') || {}).scrollTop || 0;
        await this.load();
        if (!c.isConnected) return;
        this.render();
        const w = c.querySelector('.wr-og-wrap'); if (w) w.scrollTop = st;
      } while (this._again);
    } finally { this._busy = false; }
  }

  // ---- sorting and filtering ----
  tagsOf(f) { const c = this.app.metadataCache.getFileCache(f); const t = c ? (getAllTags(c) || []) : []; return [...new Set(t.map((x) => x.replace(/^#/, '')))]; }
  valOf(n, id) {
    const f = n.f, a = n.isFolder ? n.tot : n.own, fm = this.isMd(f) ? this.fmOf(f) : {};
    switch (id) {
      case 'name': return f.name.toLowerCase();
      case 'flag': return n.isFolder ? 0 : ['draft', 'revise', 'done'].indexOf(String(fm.flag || '').toLowerCase()) + 1;
      case 'words': case 'read': return a.words;
      case 'target': return a.tt ? a.tw / a.tt : -1;
      case 'paras': return a.paras;
      case 'chars': return a.chars;
      case 'modified': return f.stat ? f.stat.mtime : 0;
      case 'created': return f.stat ? f.stat.ctime : 0;
      case 'synopsis': return String(fm.description || '').toLowerCase();
      case 'type': return String(fm.type || '').toLowerCase();
      case 'tags': return this.tagsOf(f).join(' ');
      default: return String(fm[id.slice(3)] === undefined ? '' : fm[id.slice(3)]).toLowerCase();
    }
  }
  sortNodes(nodes) {
    const s = this.plugin.settings.orgSort;
    if (!s || !s.col) return nodes;
    const dir = s.dir === 'desc' ? -1 : 1;
    const out = nodes.slice().sort((a, b) => { const x = this.valOf(a, s.col), y = this.valOf(b, s.col); return (x < y ? -1 : x > y ? 1 : 0) * dir; });
    return out.map((n) => (n.children.length ? Object.assign({}, n, { children: this.sortNodes(n.children) }) : n));
  }
  matches(n) {
    const f = n.f; let ok = true;
    if (this.q) { const q = this.q.toLowerCase(); ok = f.name.toLowerCase().includes(q) || String(this.fmOf(f).description || '').toLowerCase().includes(q); }
    if (ok && this.flagFilter.size) { const fl = String(this.fmOf(f).flag || '').toLowerCase(); ok = this.flagFilter.has(FLAGS[fl] ? fl : 'none'); }
    return ok;
  }
  filtering() { return !!this.q || this.flagFilter.size > 0; }
  passes(n) { if (!this.filtering()) return true; if (!n.isFolder && this.matches(n)) return true; return n.children.some((c) => this.passes(c)); }
  flatten(nodes, depth, out) {
    const filt = this.filtering();
    for (const n of nodes) {
      if (!this.passes(n)) continue;
      out.push({ n, depth });
      if (n.children.length && (filt || !this.collapsed.has(n.f.path))) this.flatten(n.children, depth + 1, out);
    }
  }
  allFolders(nodes, out) { for (const n of nodes) { if (n.children.length) { out.push(n.f.path); this.allFolders(n.children, out); } } return out; }

  // ---- drawing ----
  btn(parent, icon, text, title, cb) {
    const b = parent.createEl('button', { cls: 'wr-og-btn', attr: { 'aria-label': title || text || icon } });
    const i = b.createSpan({ cls: 'wr-og-bi' }); setIcon(i, icon);
    if (text) b.createSpan({ text });
    b.addEventListener('click', cb);
    return b;
  }
  render() {
    const c = this.contentEl, p = this.plugin;
    c.empty(); c.addClass('wr-og-view'); c.tabIndex = 0;
    const head = c.createDiv({ cls: 'wr-og-head' });
    const sel = head.createEl('select', { cls: 'dropdown' });
    for (const pr of p.allProjects()) { const o = sel.createEl('option', { text: pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    const ov = sel.createEl('option', { text: 'Whole vault', value: '' }); if (!this.scope) ov.selected = true;
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.sel.clear(); this.draw(); });
    const t = this.total;
    head.createSpan({ cls: 'wr-og-sub', text: fmtN(t.words) + ' words · ' + t.notes + ' notes · ' + t.others + ' other files' });

    const tb = c.createDiv({ cls: 'wr-og-bar' });
    this.btn(tb, 'chevron-left', this.plugin.backLabel(this.scope), 'Back to the project', () => this.plugin.goProject(this.plugin.leafOf(c), this.scope));
    this.btn(tb, 'arrow-up-down', 'Sort', 'Sort', (e) => this.sortMenu(e));
    const fb = this.btn(tb, 'filter', 'Filter', 'Filter by flag', (e) => this.filterMenu(e)); if (this.flagFilter.size) fb.addClass('is-on');
    this.btn(tb, 'table-properties', 'Properties', 'Choose columns', (e) => this.propsMenu(e));
    const anyOpen = this.allFolders(this.nodes, []).some((x) => !this.collapsed.has(x));
    this.btn(tb, anyOpen ? 'chevrons-down-up' : 'chevrons-up-down', '', anyOpen ? 'Collapse all' : 'Expand all', () => { if (anyOpen) this.allFolders(this.nodes, []).forEach((x) => this.collapsed.add(x)); else this.collapsed.clear(); this.render(); });
    const ub = this.btn(tb, 'undo-2', '', 'Undo (Cmd+Z)', () => this.doUndo()); if (!this.undo.length) ub.disabled = true;
    const rb = this.btn(tb, 'redo-2', '', 'Redo (Shift+Cmd+Z)', () => this.doRedo()); if (!this.redo.length) rb.disabled = true;
    this.statusEl = tb.createSpan({ cls: 'wr-og-status' });
    const q = tb.createEl('input', { cls: 'wr-og-q', attr: { type: 'search', placeholder: 'Find name or description…', dir: 'auto' } });
    q.value = this.q;
    q.addEventListener('input', () => { this.q = q.value.trim(); this.renderRows(); });
    this.updateStatus();

    const wrap = c.createDiv({ cls: 'wr-og-wrap' });
    this.table = wrap.createDiv({ cls: 'wr-og-table' });
    this.table.style.setProperty('--og-cols', ['minmax(240px, 1.3fr)'].concat(this.cols.map(ogWidth)).join(' '));
    const s = p.settings.orgSort;
    const hr = this.table.createDiv({ cls: 'wr-og-row wr-og-hrow' });
    for (const id of ['name'].concat(this.cols)) {
      const h = hr.createDiv({ cls: 'wr-og-cell wr-og-h' });
      h.createSpan({ text: ogLabel(id) });
      if (s && s.col === id) { const ar = h.createSpan({ cls: 'wr-og-arrow' }); setIcon(ar, s.dir === 'desc' ? 'arrow-down' : 'arrow-up'); }
      h.addEventListener('click', () => this.sortBy(id));
      if (id !== 'name') h.addEventListener('contextmenu', (e) => { e.preventDefault(); const m = new Menu(); m.addItem((i) => i.setTitle('Hide column').setIcon('eye-off').onClick(() => this.toggleCol(id))); m.showAtMouseEvent(e); });
    }
    this.bodyEl = this.table.createDiv({ cls: 'wr-og-body' });
    this.renderRows();
  }
  renderRows() {
    const body = this.bodyEl; if (!body) return;
    body.empty();
    const flat = []; this.flatten(this.sortNodes(this.nodes), 0, flat);
    this.rows = [];
    if (!flat.length) body.createDiv({ cls: 'wr-og-empty', text: this.filtering() ? 'Nothing matches.' : 'No notes here yet.' });
    flat.forEach(({ n, depth }, i) => {
      const f = n.f, md = this.isMd(f), collapsed = this.collapsed.has(f.path);
      const row = body.createDiv({ cls: 'wr-og-row' + (n.isFolder ? ' is-folder' : '') + (this.sel.has(f.path) ? ' is-selected' : ''), attr: { 'data-path': f.path } });
      this.rows.push({ n, el: row });
      const nm = row.createDiv({ cls: 'wr-og-cell wr-og-name' });
      nm.style.paddingInlineStart = (6 + depth * 18) + 'px';
      const chev = nm.createSpan({ cls: 'wr-og-chev' });
      if (n.children.length) { setIcon(chev, collapsed ? 'chevron-right' : 'chevron-down'); chev.addEventListener('click', (e) => { e.stopPropagation(); if (collapsed) this.collapsed.delete(f.path); else this.collapsed.add(f.path); this.renderRows(); }); }
      const ic = nm.createSpan({ cls: 'wr-og-ic' });
      setIcon(ic, n.isFolder ? (collapsed ? 'folder' : 'folder-open') : md ? 'file-text' : 'file');
      const col = n.isFolder && this.plugin.settings.shelfColors ? this.plugin.settings.shelfColors[f.path] : null;
      if (col) { ic.style.color = col; const sv = ic.querySelector('svg'); if (sv) { sv.style.stroke = col; } }
      nm.createSpan({ cls: 'wr-og-nm', text: md ? f.basename : f.name, attr: { dir: 'auto' } });
      if (!md && !n.isFolder) nm.createSpan({ cls: 'wr-og-ext', text: (f.extension || '').toUpperCase() });
      for (const id of this.cols) this.cell(row, id, n);
      row.addEventListener('click', (e) => { this.pick(e, i); this.contentEl.focus({ preventScroll: true }); });
      row.addEventListener('dblclick', (e) => {
        if (n.isFolder) { if (collapsed) this.collapsed.delete(f.path); else this.collapsed.add(f.path); this.renderRows(); }
        else this.open(f, e.metaKey || e.ctrlKey);
      });
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.sel.has(f.path)) { this.sel.clear(); this.sel.add(f.path); this.anchor = f.path; this.cursor = i; this.paintSel(); } this.rowMenu(e, n); });
    });
  }
  paintFlag(el, key) { const sv = el.querySelector('svg'); el.style.color = FLAGS[key].color; if (sv) sv.style.fill = FLAGS[key].color; }
  cell(row, id, n) {
    const f = n.f, md = this.isMd(f), a = n.isFolder ? n.tot : n.own, fm = md ? this.fmOf(f) : {};
    const c = row.createDiv({ cls: 'wr-og-cell wr-og-c-' + (OG_COLS[id] ? id : 'fm') });
    const editable = md && (id === 'synopsis' || id === 'target' || id === 'type' || id.startsWith('fm:'));
    switch (id) {
      case 'flag': {
        if (n.isFolder) {
          for (const k of ['draft', 'revise', 'done']) if (a.flags[k]) { const sp = c.createSpan({ cls: 'wr-og-fc' }); sp.createSpan({ text: String(a.flags[k]) }); const ic = sp.createSpan({ cls: 'wr-og-flag' }); setIcon(ic, 'flag'); this.paintFlag(ic, k); }
        } else if (md) {
          const fl = String(fm.flag || '').toLowerCase();
          c.addClass('is-click');
          const ic = c.createSpan({ cls: 'wr-og-flag' }); setIcon(ic, 'flag');
          if (FLAGS[fl]) { this.paintFlag(ic, fl); c.createSpan({ text: FLAGS[fl].label }); } else ic.addClass('is-empty');
          c.addEventListener('click', (e) => { e.stopPropagation(); if (!this.sel.has(f.path)) { this.sel.clear(); this.sel.add(f.path); this.anchor = f.path; this.paintSel(); } this.flagMenu(e, n); });
        }
        break;
      }
      case 'words': if (md || n.isFolder) c.setText(fmtN(a.words)); c.addClass('is-num'); break;
      case 'read': if (md || n.isFolder) c.setText(fmtRead(a.words)); c.addClass('is-num'); break;
      case 'target': {
        if (a.tt) {
          const pct = Math.round(a.tw / a.tt * 100);
          const bar = c.createDiv({ cls: 'wr-og-bar-fill ' + (pct >= 100 ? 'is-high' : pct >= 50 ? 'is-mid' : 'is-low') });
          bar.style.width = Math.min(pct, 100) + '%';
          c.createSpan({ cls: 'wr-og-pct', text: pct + '%' });
          c.setAttr('title', fmtN(a.tw) + ' of ' + fmtN(a.tt) + ' words');
        }
        c.addClass('is-num');
        break;
      }
      case 'synopsis': c.createSpan({ cls: 'wr-og-txt', text: fm.description ? String(fm.description) : '', attr: { dir: 'auto' } }); break;
      case 'tags': c.createSpan({ cls: 'wr-og-txt', text: md ? this.tagsOf(f).map((x) => '#' + x).join(' ') : '' }); break;
      case 'type': c.createSpan({ cls: 'wr-og-txt', text: md ? String(fm.type || '') : '' }); break;
      case 'paras': if (md || n.isFolder) c.setText(fmtN(a.paras)); c.addClass('is-num'); break;
      case 'chars': if (md || n.isFolder) c.setText(fmtN(a.chars)); c.addClass('is-num'); break;
      case 'modified': if (f.stat) c.setText(new Date(f.stat.mtime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })); break;
      case 'created': if (f.stat) c.setText(new Date(f.stat.ctime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })); break;
      default: { const v = fm[id.slice(3)]; c.createSpan({ cls: 'wr-og-txt', text: v === undefined || v === null ? '' : Array.isArray(v) ? v.join(', ') : String(v), attr: { dir: 'auto' } }); }
    }
    if (editable) { c.addClass('is-editable'); c.addEventListener('dblclick', (e) => { e.stopPropagation(); this.editCell(c, n, id); }); }
  }

  // ---- selection and opening ----
  pick(e, i) {
    const path = this.rows[i].n.f.path;
    if (e.shiftKey && this.anchor) {
      const a = Math.max(0, this.rows.findIndex((x) => x.n.f.path === this.anchor));
      const lo = Math.min(a, i), hi = Math.max(a, i);
      if (!(e.metaKey || e.ctrlKey)) this.sel.clear();
      for (let k = lo; k <= hi; k++) this.sel.add(this.rows[k].n.f.path);
    } else if (e.metaKey || e.ctrlKey || e.altKey) { if (this.sel.has(path)) this.sel.delete(path); else this.sel.add(path); this.anchor = path; }
    else { this.sel.clear(); this.sel.add(path); this.anchor = path; }
    this.cursor = i;
    this.paintSel();
  }
  paintSel() { for (const r of this.rows) r.el.toggleClass('is-selected', this.sel.has(r.n.f.path)); this.updateStatus(); }
  updateStatus() { if (this.statusEl) this.statusEl.setText(this.sel.size ? this.sel.size + ' selected' : this.msg); }
  async open(f, newTab) {
    const ws = this.app.workspace;
    let leaf = newTab ? null : ws.getLeavesOfType('markdown')[0];
    if (!leaf) leaf = ws.getLeaf('tab');
    await leaf.openFile(f);
    ws.revealLeaf(leaf);
  }
  targets(n) {
    const paths = this.sel.has(n.f.path) && this.sel.size > 1 ? [...this.sel] : [n.f.path];
    return paths.map((p) => this.app.vault.getAbstractFileByPath(p)).filter((f) => f instanceof TFile && this.isMd(f));
  }

  // ---- menus ----
  async toggleCol(id) {
    const s = this.plugin.settings, list = this.cols.slice(), i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.push(id);
    s.orgCols = list; await this.plugin.saveSettings(); this.render();
  }
  async sortBy(id) {
    const s = this.plugin.settings, cur = s.orgSort;
    if (!cur || cur.col !== id) s.orgSort = { col: id, dir: 'asc' };
    else if (cur.dir === 'asc') s.orgSort = { col: id, dir: 'desc' };
    else s.orgSort = null;
    await this.plugin.saveSettings(); this.render();
  }
  sortMenu(e) {
    const m = new Menu(), cur = this.plugin.settings.orgSort;
    m.addItem((i) => i.setTitle('Manual order').setChecked(!cur).onClick(async () => { this.plugin.settings.orgSort = null; await this.plugin.saveSettings(); this.render(); }));
    m.addSeparator();
    for (const id of ['name'].concat(this.cols)) {
      const on = cur && cur.col === id;
      m.addItem((i) => i.setTitle(ogLabel(id) + (on ? (cur.dir === 'desc' ? '  (high to low)' : '  (low to high)') : '')).setChecked(!!on).onClick(() => this.sortBy(id)));
    }
    m.showAtMouseEvent(e);
  }
  filterMenu(e) {
    const m = new Menu();
    for (const [k, l] of [['none', 'No flag'], ['draft', 'Draft'], ['revise', 'Revise'], ['done', 'Done']]) {
      m.addItem((i) => i.setTitle(l).setChecked(this.flagFilter.has(k)).onClick(() => { if (this.flagFilter.has(k)) this.flagFilter.delete(k); else this.flagFilter.add(k); this.render(); }));
    }
    if (this.flagFilter.size) { m.addSeparator(); m.addItem((i) => i.setTitle('Clear filter').setIcon('x').onClick(() => { this.flagFilter.clear(); this.render(); })); }
    m.showAtMouseEvent(e);
  }
  propsMenu(e) {
    const m = new Menu(), cur = this.cols;
    for (const id of Object.keys(OG_COLS)) m.addItem((i) => i.setTitle(ogLabel(id)).setChecked(cur.includes(id)).onClick(() => this.toggleCol(id)));
    for (const id of cur.filter((x) => x.startsWith('fm:'))) m.addItem((i) => i.setTitle(ogLabel(id)).setChecked(true).onClick(() => this.toggleCol(id)));
    m.addSeparator();
    m.addItem((i) => i.setTitle('Add a property column…').setIcon('plus').onClick(() => new NameModal(this.app, 'Property name (a frontmatter key)', '', (v) => { const id = 'fm:' + v; if (!this.cols.includes(id)) this.toggleCol(id); }).open()));
    m.showAtMouseEvent(e);
  }
  flagMenu(e, n) {
    const files = this.targets(n);
    if (!files.length) return;
    const flags = new Set(files.map((f) => { const v = String(this.fmOf(f).flag || '').toLowerCase(); return FLAGS[v] ? v : ''; }));
    const m = new Menu();
    for (const [k, l] of [['', 'No flag'], ['draft', 'Draft'], ['revise', 'Revise'], ['done', 'Done']]) {
      m.addItem((i) => {
        i.setTitle(l).setIcon('flag').setChecked(flags.size === 1 && flags.has(k)).onClick(() => this.setFlag(files, k));
        if (k && i.dom) { const ic = i.dom.querySelector('.menu-item-icon'); if (ic) { ic.style.color = FLAGS[k].color; const sv = ic.querySelector('svg'); if (sv) sv.style.fill = FLAGS[k].color; } }
      });
    }
    m.showAtMouseEvent(e);
  }
  rowMenu(e, n) {
    const m = new Menu(), f = n.f;
    if (!n.isFolder) {
      m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.open(f, false)));
      m.addItem((i) => i.setTitle('Open in new tab').setIcon('file-plus').onClick(() => this.open(f, true)));
      if (this.isMd(f)) {
        m.addSeparator();
        const files = this.targets(n);
        for (const [k, l] of [['', 'No flag'], ['draft', 'Flag: Draft'], ['revise', 'Flag: Revise'], ['done', 'Flag: Done']]) m.addItem((i) => i.setTitle(l).setIcon('flag').onClick(() => this.setFlag(files, k)));
      }
    } else m.addItem((i) => i.setTitle(this.collapsed.has(f.path) ? 'Expand' : 'Collapse').setIcon('chevrons-up-down').onClick(() => { if (this.collapsed.has(f.path)) this.collapsed.delete(f.path); else this.collapsed.add(f.path); this.renderRows(); }));
    m.showAtMouseEvent(e);
  }

  // ---- changing properties, with undo ----
  async applyChanges(changes, which) {
    for (const c of changes) {
      await this.app.fileManager.processFrontMatter(c.f, (fm) => {
        const v = c[which];
        if (v === undefined || v === null || v === '') { if (c.key in fm) delete fm[c.key]; } else fm[c.key] = v;
      });
    }
    await new Promise((r) => window.setTimeout(r, 150));
  }
  async change(files, key, value, label) {
    const changes = files.map((f) => ({ f, key, before: this.fmOf(f)[key], after: value }));
    await this.applyChanges(changes, 'after');
    this.undo.push({ label, changes }); this.redo = []; this.msg = '';
  }
  async setFlag(files, key) {
    await this.change(files, 'flag', key, 'Flag ' + (key ? FLAGS[key].label : 'none') + ' on ' + files.length + (files.length === 1 ? ' note' : ' notes'));
    this.draw();
  }
  async doUndo() { const a = this.undo.pop(); if (!a) return; await this.applyChanges(a.changes, 'before'); this.redo.push(a); this.msg = 'Undone: ' + a.label; this.draw(); }
  async doRedo() { const a = this.redo.pop(); if (!a) return; await this.applyChanges(a.changes, 'after'); this.undo.push(a); this.msg = 'Redone: ' + a.label; this.draw(); }
  editCell(cell, n, id) {
    const f = n.f, key = id === 'synopsis' ? 'description' : id.startsWith('fm:') ? id.slice(3) : id;
    const cur = this.fmOf(f)[key], curS = cur === undefined || cur === null ? '' : Array.isArray(cur) ? cur.join(', ') : String(cur);
    cell.empty();
    const inp = cell.createEl('input', { cls: 'wr-og-edit', attr: { type: 'text', dir: 'auto' } });
    inp.value = curS; inp.focus(); inp.select();
    let done = false;
    const finish = async (ok) => {
      if (done) return; done = true;
      if (ok) {
        let v = inp.value.trim();
        if (key === 'target') { v = v === '' ? '' : Number(v.replace(/,/g, '')); if (v !== '' && !(v > 0)) v = ''; }
        if (String(v) !== curS) {
          const bulk = key !== 'description' && this.sel.has(f.path) && this.sel.size > 1;
          const files = bulk ? this.targets(n) : [f];
          await this.change(files, key, v, ogLabel(id) + ' on ' + files.length + (files.length === 1 ? ' note' : ' notes'));
        }
      }
      this.draw();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    inp.addEventListener('blur', () => finish(true));
    inp.addEventListener('click', (e) => e.stopPropagation());
  }

  // ---- keyboard ----
  start() {
    this.contentEl.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) this.doRedo(); else this.doUndo(); }
      else if (mod && k === 'y') { e.preventDefault(); this.doRedo(); }
      else if (mod && k === 'a') { e.preventDefault(); for (const r of this.rows) this.sel.add(r.n.f.path); this.paintSel(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!this.rows.length) return;
        const ni = Math.max(0, Math.min(this.rows.length - 1, (this.cursor === undefined ? -1 : this.cursor) + (e.key === 'ArrowDown' ? 1 : -1)));
        this.pick({ shiftKey: e.shiftKey }, ni);
        this.rows[ni].el.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && this.cursor !== undefined && this.rows[this.cursor]) { e.preventDefault(); const n = this.rows[this.cursor].n; if (!n.isFolder) this.open(n.f, mod); }
      else if (e.key === 'Escape') { this.sel.clear(); this.paintSel(); }
    });
  }
}

class OrganizerView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.ui = null; }
  makeUI() { return new OrganizerUI(this.plugin, this.contentEl); }
  getViewType() { return OG_VIEW; }
  getDisplayText() { return 'Organizer'; }
  getIcon() { return 'list-tree'; }
  async onOpen() {
    this.ui = this.makeUI();
    this.ui.start();
    const later = (f) => {
      if (f && f.name && f.name.startsWith('_')) return;
      window.clearTimeout(this._t);
      this._t = window.setTimeout(() => { if (this.ui && !this.contentEl.querySelector('.wr-og-edit')) this.ui.draw(); }, 500);
    };
    this.registerEvent(this.app.vault.on('modify', later));
    this.registerEvent(this.app.vault.on('create', later));
    this.registerEvent(this.app.vault.on('delete', later));
    this.registerEvent(this.app.vault.on('rename', later));
    this.registerEvent(this.app.metadataCache.on('changed', later));
    await this.ui.draw();
  }
  async onClose() { window.clearTimeout(this._t); this.ui = null; }
}

// ---------------------------------------------------------------------------------------------
// Corkboard: the notes of a folder as index cards (title, description, words, flag). Drag cards to
// reorder them (saved to _order.md, the same order the Shelf and Organizer use).
// ---------------------------------------------------------------------------------------------
const CB_VIEW = 'writing-den-corkboard';

class CorkboardUI extends OrganizerUI {
  constructor(plugin, el) { super(plugin, el); this.cwd = null; this.drag = null; }
  cwdPath() { return this.cwd === null ? this.rootFolder.path : this.cwd; }
  topNodes() {
    const p = this.cwdPath();
    if (p === this.rootFolder.path) return this.nodes;
    const find = (list) => { for (const n of list) { if (n.isFolder && n.f.path === p) return n; const r = find(n.children); if (r) return r; } return null; };
    const fn = find(this.nodes);
    return fn ? fn.children : this.nodes;
  }
  collect(list, depth, out) {
    for (const n of list) {
      if (!this.passes(n)) continue;
      out.push({ n, depth });
      if (n.isFolder && n.children.length) this.collect(n.children, depth + 1, out);
    }
  }
  render() {
    const c = this.contentEl, p = this.plugin, s = p.settings;
    c.empty(); c.addClass('wr-og-view'); c.tabIndex = 0;
    if (this.cwd !== null && !(this.cwd + '/').startsWith(this.rootFolder.path === '/' ? '' : this.rootFolder.path + '/')) this.cwd = null;
    const head = c.createDiv({ cls: 'wr-og-head' });
    const sel = head.createEl('select', { cls: 'dropdown' });
    for (const pr of p.allProjects()) { const o = sel.createEl('option', { text: pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    const ov = sel.createEl('option', { text: 'Whole vault', value: '' }); if (!this.scope) ov.selected = true;
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.cwd = null; this.sel.clear(); this.draw(); });
    // breadcrumb
    const root = this.rootFolder, here = this.cwdPath();
    const crumbs = head.createDiv({ cls: 'wr-cb-crumbs' });
    const parts = [{ name: root.path === '/' ? 'Vault' : root.name, path: root.path }];
    if (here !== root.path) { let acc = root.path === '/' ? '' : root.path; for (const q of here.slice(acc ? acc.length + 1 : 0).split('/')) { acc = acc ? acc + '/' + q : q; parts.push({ name: q, path: acc }); } }
    parts.forEach((pt, i) => {
      if (i) crumbs.createSpan({ cls: 'wr-cb-sep', text: '›' });
      const a = crumbs.createSpan({ cls: 'wr-cb-crumb' + (i === parts.length - 1 ? ' is-last' : ''), text: pt.name });
      if (i < parts.length - 1) a.addEventListener('click', () => { this.cwd = pt.path === root.path ? null : pt.path; this.sel.clear(); this.render(); });
    });

    const tb = c.createDiv({ cls: 'wr-og-bar' });
    this.btn(tb, 'chevron-left', this.plugin.backLabel(this.scope), 'Back to the project', () => this.plugin.goProject(this.plugin.leafOf(c), this.scope));
    this.btn(tb, 'plus', 'New note', 'New note in this folder', () => this.newNote());
    this.btn(tb, 'folder-plus', 'New folder', 'New folder in this folder', () => this.newFolder());
    const fb = this.btn(tb, 'filter', 'Filter', 'Filter by flag', (e) => this.filterMenu(e)); if (this.flagFilter.size) fb.addClass('is-on');
    const ub = this.btn(tb, 'undo-2', '', 'Undo (Cmd+Z)', () => this.doUndo()); if (!this.undo.length) ub.disabled = true;
    const rb = this.btn(tb, 'redo-2', '', 'Redo (Shift+Cmd+Z)', () => this.doRedo()); if (!this.redo.length) rb.disabled = true;
    this.statusEl = tb.createSpan({ cls: 'wr-og-status' });
    const zoom = tb.createEl('input', { cls: 'wr-cb-zoom', attr: { type: 'range', min: '150', max: '420', step: '10', 'aria-label': 'Card size' } });
    zoom.value = String(s.cardSize || 240);
    zoom.addEventListener('input', () => { s.cardSize = +zoom.value; this.board && this.board.style.setProperty('--cb-w', s.cardSize + 'px'); window.clearTimeout(this._zt); this._zt = window.setTimeout(() => p.saveSettings(), 600); });
    const q = tb.createEl('input', { cls: 'wr-og-q', attr: { type: 'search', placeholder: 'Find name or description…', dir: 'auto' } });
    q.value = this.q;
    q.addEventListener('input', () => { this.q = q.value.trim(); this.renderRows(); });
    this.updateStatus();

    const wrap = c.createDiv({ cls: 'wr-og-wrap wr-cb-wrap' });
    // files dragged in from Finder or the desktop go into the folder shown (or into the folder card they are dropped on)
    const outside = (e) => !this.drag && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    const folderUnder = (e) => { const card = e.target.closest && e.target.closest('.wr-cb-card.is-folder'); const row = card && this.rows.find((r) => r.el === card); return row ? row.n.f.path : this.cwdPath(); };
    wrap.addEventListener('dragover', (e) => { if (!outside(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; wrap.addClass('is-drop-files'); });
    wrap.addEventListener('dragleave', (e) => { if (!wrap.contains(e.relatedTarget)) wrap.removeClass('is-drop-files'); });
    wrap.addEventListener('drop', async (e) => {
      wrap.removeClass('is-drop-files');
      if (!outside(e)) return;
      e.preventDefault(); e.stopPropagation();
      const dest = folderUnder(e);
      await addFilesToFolder(this.app, Array.from(e.dataTransfer.files || []), dest);
      this.draw();
    });
    this.board = wrap.createDiv({ cls: 'wr-cb-board' });
    this.board.style.setProperty('--cb-w', (s.cardSize || 240) + 'px');
    this.renderRows();
  }
  renderRows() {
    const board = this.board; if (!board) return;
    board.empty();
    const items = []; this.collect(this.topNodes(), 0, items);
    this.items = items; this.rows = [];
    const canDrag = !this.filtering();
    if (!items.length) board.createDiv({ cls: 'wr-og-empty', text: this.filtering() ? 'Nothing matches.' : 'No notes here yet.' });
    items.forEach(({ n, depth }, i) => {
      const f = n.f, md = this.isMd(f), a = n.isFolder ? n.tot : n.own, fm = md ? this.fmOf(f) : {};
      const fl = String(fm.flag || '').toLowerCase();
      const card = board.createDiv({ cls: 'wr-cb-card' + (n.isFolder ? ' is-folder' : '') + (this.sel.has(f.path) ? ' is-selected' : ''), attr: { 'data-path': f.path } });
      this.rows.push({ n, el: card });
      if (FLAGS[fl]) card.style.borderTopColor = FLAGS[fl].color;
      else if (n.isFolder) { const col = (this.plugin.settings.shelfColors || {})[f.path]; if (col) card.style.borderTopColor = col; }
      const top = card.createDiv({ cls: 'wr-cb-top' });
      const ic = top.createSpan({ cls: 'wr-og-ic' }); setIcon(ic, n.isFolder ? 'folder' : md ? 'file-text' : 'file');
      top.createSpan({ cls: 'wr-cb-title', text: md ? f.basename : f.name, attr: { dir: 'auto' } });
      if (md) { const fi = top.createSpan({ cls: 'wr-og-flag wr-cb-flag' }); setIcon(fi, 'pin'); if (FLAGS[fl]) this.paintFlag(fi, fl); else fi.addClass('is-empty'); fi.addEventListener('click', (e) => { e.stopPropagation(); if (!this.sel.has(f.path)) { this.sel.clear(); this.sel.add(f.path); this.anchor = f.path; this.paintSel(); } this.flagMenu(e, n); }); }
      const desc = card.createDiv({ cls: 'wr-cb-desc', attr: { dir: 'auto' } });
      const dt = md ? (fm.description ? String(fm.description) : '') : (n.desc || '');
      if (dt) desc.setText(dt); else if (!n.isFolder) { desc.setText('Double-click to add a description'); desc.addClass('is-empty'); }
      if (!n.isFolder) desc.addEventListener('dblclick', (e) => { e.stopPropagation(); this.editDesc(desc, n); });
      const foot = card.createDiv({ cls: 'wr-cb-foot' });
      if (n.isFolder) foot.createSpan({ text: a.notes + (a.notes === 1 ? ' note' : ' notes') + ' · ' + fmtN(a.words) + ' words' });
      else if (md) {
        foot.createSpan({ text: fmtN(a.words) + ' words' });
        if (a.tt) { const pct = Math.round(a.tw / a.tt * 100); const tg = foot.createSpan({ cls: 'wr-cb-tg ' + (pct >= 100 ? 'is-high' : pct >= 50 ? 'is-mid' : 'is-low'), text: pct + '%' }); tg.setAttr('title', fmtN(a.tw) + ' of ' + fmtN(a.tt) + ' words'); }
      } else foot.createSpan({ text: (f.extension || '').toUpperCase() });
      card.addEventListener('click', (e) => { this.pick(e, i); this.contentEl.focus({ preventScroll: true }); });
      card.addEventListener('dblclick', (e) => { if (n.isFolder) { this.cwd = f.path; this.sel.clear(); this.render(); } else this.open(f, e.metaKey || e.ctrlKey); });
      card.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.sel.has(f.path)) { this.sel.clear(); this.sel.add(f.path); this.anchor = f.path; this.cursor = i; this.paintSel(); } this.cardMenu(e, n); });
      if (canDrag) {
        card.draggable = true;
        card.addEventListener('dragstart', (e) => { const set = this.sel.has(f.path) ? new Set(this.sel) : new Set([f.path]); this.drag = set; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.path); window.setTimeout(() => this.rows.forEach((r) => r.el.toggleClass('is-dragging', set.has(r.n.f.path))), 0); });
        card.addEventListener('dragend', () => { this.drag = null; this.clearDrop(); this.rows.forEach((r) => r.el.removeClass('is-dragging')); });
        card.addEventListener('dragover', (e) => { if (!this.drag || this.drag.has(f.path)) return; e.preventDefault(); const r = card.getBoundingClientRect(); const after = e.clientX > r.left + r.width / 2; this.clearDrop(); card.addClass(after ? 'is-drop-after' : 'is-drop-before'); });
        card.addEventListener('drop', (e) => { if (!this.drag) return; e.preventDefault(); const r = card.getBoundingClientRect(); const after = e.clientX > r.left + r.width / 2; const set = this.drag; this.drag = null; this.clearDrop(); this.moveCards(set, f.path, after); });
      }
    });
  }
  clearDrop() { if (this.board) this.board.querySelectorAll('.is-drop-before, .is-drop-after').forEach((x) => { x.removeClass('is-drop-before'); x.removeClass('is-drop-after'); }); }
  async moveCards(set, targetPath, after) {
    const all = this.items.map((x) => ({ path: x.n.f.path, name: x.n.f.name }));
    const moving = all.filter((x) => set.has(x.path)), rest = all.filter((x) => !set.has(x.path));
    let ti = rest.findIndex((x) => x.path === targetPath);
    if (ti < 0 || !moving.length) return;
    if (after) ti++;
    rest.splice(ti, 0, ...moving);
    const here = this.cwdPath();
    const dir = here && here !== '/' ? here + '/' : '';
    const text = '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + rest.map((e) => '- ' + e.name).join('\n') + '\n';
    const file = this.app.vault.getAbstractFileByPath(dir + '_order.md');
    if (file instanceof TFile) await this.app.vault.process(file, () => text); else await this.app.vault.create(dir + '_order.md', text);
    const fo = here && here !== '/' ? this.app.vault.getAbstractFileByPath(here) : this.app.vault.getRoot();
    if (fo && fo.children) await this.plugin.renumberFromOrder(fo, rest.map((e) => e.name));
    this.msg = 'Moved ' + moving.length + (moving.length === 1 ? ' card' : ' cards');
    this.draw();
  }
  editDesc(el, n) {
    const f = n.f, cur = f.extension === 'md' ? String(this.fmOf(f).description || '') : (n.desc || '');
    el.empty(); el.removeClass('is-empty');
    const ta = el.createEl('textarea', { cls: 'wr-cb-edit', attr: { dir: 'auto' } });
    ta.value = cur; ta.focus();
    let done = false;
    const finish = async (ok) => {
      if (done) return; done = true;
      if (ok && ta.value.trim() !== cur) {
        if (f.extension === 'md') await this.change([f], 'description', ta.value.trim(), 'Description on 1 note');
        else await this.plugin.writeDescFile(f, ta.value.trim());
      }
      this.draw();
    };
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); finish(false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } });
    ta.addEventListener('blur', () => finish(true));
    ta.addEventListener('click', (e) => e.stopPropagation());
    ta.addEventListener('dblclick', (e) => e.stopPropagation());
  }
  cardMenu(e, n) {
    const m = new Menu(), f = n.f;
    if (n.isFolder) m.addItem((i) => i.setTitle('Open folder').setIcon('folder-open').onClick(() => { this.cwd = f.path; this.sel.clear(); this.render(); }));
    else {
      m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.open(f, false)));
      m.addItem((i) => i.setTitle('Open in new tab').setIcon('file-plus').onClick(() => this.open(f, true)));
      if (this.isMd(f)) {
        m.addSeparator();
        const files = this.targets(n);
        for (const [k, l] of [['', 'No flag'], ['draft', 'Flag: Draft'], ['revise', 'Flag: Revise'], ['done', 'Flag: Done']]) m.addItem((i) => i.setTitle(l).setIcon('flag').onClick(() => this.setFlag(files, k)));
      }
    }
    m.showAtMouseEvent(e);
  }
  newFolder() {
    const here = this.cwdPath(), dir = here && here !== '/' ? here + '/' : '';
    new NameModal(this.app, 'New folder', '', async (v) => {
      const path = dir + v;
      if (this.app.vault.getAbstractFileByPath(path)) { new Notice('That name is taken.'); return; }
      await this.app.vault.createFolder(path);
      this.draw();
    }).open();
  }
  newNote() {
    const here = this.cwdPath(), dir = here && here !== '/' ? here + '/' : '';
    new NameModal(this.app, 'New note', '', async (v) => {
      let path = dir + v + '.md', k = 1;
      while (this.app.vault.getAbstractFileByPath(path)) path = dir + v + ' ' + (++k) + '.md';
      const f = await this.app.vault.create(path, '');
      this.open(f, false);
    }).open();
  }
}

class CorkboardView extends OrganizerView {
  makeUI() { return new CorkboardUI(this.plugin, this.contentEl); }
  getViewType() { return CB_VIEW; }
  getDisplayText() { return 'Corkboard'; }
  getIcon() { return 'layout-grid'; }
}

// ---------------------------------------------------------------------------------------------
// Outline: one plain markdown note per project (frontmatter type: outline).
//   # Act            (heading level 1)
//   ## [[Chapter]]   (level 2; with a link = written chapter, without = planned chapter)
//   body lines       (notes to self under the heading above)
// The outline owns the chapter order: whenever it changes, the linked chapters are put in the same
// order in _order.md, which the Shelf, Organizer and Corkboard all follow.
// ---------------------------------------------------------------------------------------------
const OL_VIEW = 'writing-den-outline';
const OL_LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/;
function trimEnd(lines) { const o = lines.slice(); while (o.length && !o[o.length - 1].trim()) o.pop(); return o; }
// A planned chapter (no file yet) keeps its description in the outline as a '> ' line under its heading.
function plannedDesc(ch) { const l = ch.body.find((x) => /^\s*>/.test(x)); return l ? l.replace(/^\s*>\s?/, '').trim() : ''; }
function makeChapter(raw, text) { const m = OL_LINK.exec(text); return { raw, text, link: m ? { target: m[1].trim(), alias: m[2] ? m[2].trim() : '' } : null, body: [] }; }
function parseOutline(text) {
  const lines = String(text).split('\n');
  const model = { pre: [], acts: [] };
  let i = 0;
  if (lines[0] === '---') { let j = 1; while (j < lines.length && lines[j] !== '---') j++; if (j < lines.length) { model.pre = lines.slice(0, j + 1); i = j + 1; } }
  let act = null, ch = null;
  for (; i < lines.length; i++) {
    const ln = lines[i], h = /^(#{1,6})\s+(.*)$/.exec(ln);
    if (h && h[1].length === 1) { act = { raw: ln, title: h[2], notes: [], chapters: [] }; model.acts.push(act); ch = null; }
    else if (h && h[1].length === 2) {
      if (!act) { act = { raw: null, title: '', notes: [], chapters: [], implicit: true }; model.acts.push(act); }
      ch = makeChapter(ln, h[2]); act.chapters.push(ch);
    } else if (ch) ch.body.push(ln);
    else if (act) act.notes.push(ln);
    else model.pre.push(ln);
  }
  for (const a of model.acts) { a.notes = trimEnd(a.notes); for (const c of a.chapters) c.body = trimEnd(c.body); }
  model.pre = trimEnd(model.pre);
  return model;
}
function serializeOutline(model) {
  const blocks = [];
  if (model.pre.length) blocks.push(model.pre.join('\n'));
  for (const a of model.acts) {
    const head = (a.raw !== null ? [a.raw] : []).concat(a.notes);
    if (head.length) blocks.push(head.join('\n'));
    for (const c of a.chapters) blocks.push([c.raw].concat(c.body).join('\n'));
  }
  return blocks.join('\n\n') + '\n';
}
function safeName(s) { return String(s).replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim(); }

class OutlineUI {
  constructor(plugin, el) {
    this.plugin = plugin; this.app = plugin.app; this.contentEl = el;
    this.scope = ''; this.manual = false; this.filePath = null;
    this.collapsed = new Set(); this.details = true; this.drag = null; this.cur = null; this.model = null; this.file = null; this.msg = '';
  }
  fmOf(f) { const c = this.app.metadataCache.getFileCache(f); return (c && c.frontmatter) || {}; }
  async wordsOf(f) {
    const cache = this.plugin.orgCache || (this.plugin.orgCache = new Map());
    const hit = cache.get(f.path);
    if (hit && hit.mtime === f.stat.mtime) return hit.words;
    const t = await this.app.vault.cachedRead(f);
    const body = t.replace(/^---\n[\s\S]*?\n---\n?/, '');
    cache.set(f.path, { mtime: f.stat.mtime, words: this.plugin.countWords(t), chars: body.replace(/\s/g, '').length, paras: body.split(/\n\s*\n/).filter((x) => x.trim()).length });
    return cache.get(f.path).words;
  }
  async draw() {
    if (this._busy) { this._again = true; return; }
    this._busy = true;
    try {
      do {
        this._again = false;
        const c = this.contentEl, p = this.plugin;
        const st = (c.querySelector('.wr-ol-wrap') || {}).scrollTop || 0;
        if (!this.manual) { const pf = p.projectFolder(p.contextFile()); if (pf) this.scope = pf.path; }
        const folder = this.scope ? this.app.vault.getAbstractFileByPath(this.scope) : null;
        this.folder = folder && folder.children ? folder : null;
        this.outlines = this.folder ? p.findOutlines(this.folder) : [];
        this.file = this.outlines.find((f) => f.path === this.filePath) || this.outlines[0] || null;
        this.filePath = this.file ? this.file.path : null;
        this.model = null;
        if (this.file) {
          this.model = parseOutline(await this.app.vault.read(this.file));
          for (const a of this.model.acts) for (const ch of a.chapters) {
            ch.file = null; ch.words = 0;
            if (ch.link) { const d = this.app.metadataCache.getFirstLinkpathDest(ch.link.target, this.file.path); if (d && d.extension === 'md') { ch.file = d; ch.words = await this.wordsOf(d); } }
          }
        }
        if (!c.isConnected) return;
        this.render();
        const w = c.querySelector('.wr-ol-wrap'); if (w) { w.scrollTop = st; if (this.cur && !c.querySelector('input, textarea')) w.focus({ preventScroll: true }); }
      } while (this._again);
    } finally { this._busy = false; }
  }
  render() {
    const c = this.contentEl, p = this.plugin;
    c.empty(); c.addClass('wr-ol-view');
    const head = c.createDiv({ cls: 'wr-og-head' });
    const sel = head.createEl('select', { cls: 'dropdown' });
    const projs = p.allProjects();
    if (!this.scope) sel.createEl('option', { text: 'Choose a project', value: '' });
    for (const pr of projs) { const o = sel.createEl('option', { text: pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.filePath = null; this.draw(); });
    if (this.outlines.length > 1) {
      const os = head.createEl('select', { cls: 'dropdown' });
      for (const f of this.outlines) { const o = os.createEl('option', { text: f.basename, value: f.path }); if (this.file && f.path === this.file.path) o.selected = true; }
      os.addEventListener('change', () => { this.filePath = os.value; this.draw(); });
    }
    if (!this.folder) { c.createDiv({ cls: 'wr-og-empty', text: 'Open a note inside a project (a folder with a _project.md file) to see its outline.' }); return; }
    if (!this.file) {
      const box = c.createDiv({ cls: 'wr-og-empty' });
      box.createDiv({ text: 'This project has no outline yet.' });
      const b = box.createEl('button', { text: 'Create an outline from the current chapters', cls: 'mod-cta' });
      b.addEventListener('click', async () => { const f = await p.createOutline(this.folder); if (f) { this.filePath = f.path; this.draw(); } });
      return;
    }
    const acts = this.model.acts;
    let planned = 0, written = 0, words = 0;
    for (const a of acts) for (const ch of a.chapters) { if (ch.file) { written++; words += ch.words; } else planned++; }
    head.createSpan({ cls: 'wr-og-sub', text: written + ' written · ' + planned + ' planned · ' + fmtN(words) + ' words' });
    const tb = c.createDiv({ cls: 'wr-og-bar' });
    this.btn(tb, 'chevron-left', this.plugin.backLabel((this.folder ? this.folder.path : '')), 'Back to the project', () => this.plugin.goProject(this.plugin.leafOf(c), (this.folder ? this.folder.path : '')));
    this.btn(tb, 'plus', 'Add act', 'Add an act (# heading)', () => this.addAct());
    this.btn(tb, 'undo-2', '', 'Undo (Ctrl/Cmd+Z)', () => this.step(-1));
    this.btn(tb, 'redo-2', '', 'Redo (Ctrl/Cmd+Shift+Z)', () => this.step(1));
    const db = this.btn(tb, 'align-left', 'Details', 'Show or hide the details under each chapter', () => { this.details = !this.details; this.render(); });
    if (this.details) db.addClass('is-on');
    this.btn(tb, 'file-text', 'Edit as text', 'Open the outline note', () => p.openRaw(this.file));
    this.statusEl = tb.createSpan({ cls: 'wr-og-status', text: this.msg });
    tb.createSpan({ cls: 'wr-ol-hint', text: p.settings.outlineOwnsOrder ? 'The outline sets the chapter order.' : 'Chapter order is not synced (turn it on in settings).' });

    const wrap = c.createDiv({ cls: 'wr-ol-wrap' });
    wrap.tabIndex = 0;
    wrap.addEventListener('keydown', (e) => this.onKey(e));
    if (!acts.length) {
      const es = wrap.createDiv({ cls: 'wr-ol-empty' });
      const ic = es.createDiv({ cls: 'wr-ol-empty-ic' }); setIcon(ic, 'list-tree');
      es.createDiv({ cls: 'wr-ol-empty-t', text: 'Start your outline' });
      es.createDiv({ cls: 'wr-ol-empty-s', text: 'Acts hold chapters, and chapters can hold details. Plan first, create the files when you are ready.' });
      const eb = es.createEl('button', { text: 'Add your first act', cls: 'mod-cta' });
      eb.addEventListener('click', () => this.addAct());
      const hints = es.createDiv({ cls: 'wr-ol-empty-h' });
      for (const [k, t] of [['Enter', 'new chapter below'], ['Tab', 'make it a detail of the chapter above'], ['Alt + ↑ ↓', 'move a chapter'], ['Ctrl/Cmd + Z', 'undo']]) { const r = hints.createDiv(); r.createEl('kbd', { text: k }); r.createSpan({ text: ' ' + t }); }
    }
    acts.forEach((a, ai) => this.drawAct(wrap, a, ai));
    const linked = new Set();
    for (const a of acts) for (const ch of a.chapters) if (ch.link) linked.add(ch.link.target.split('/').pop().replace(/\.md$/, ''));
    const skipT = ['wiki', 'outline', 'cards', 'manuscript', 'order', 'project'];
    const unlisted = (p.chapterHome(this.folder).children || []).filter((f) => f.extension === 'md' && !f.name.startsWith('_') && !f.name.startsWith('.') && !linked.has(f.basename) && !skipT.includes(this.fmOf(f).type));
    if (unlisted.length) {
      const box = wrap.createDiv({ cls: 'wr-ol-unlisted' });
      const bh = box.createDiv({ cls: 'wr-ol-unhead' });
      bh.createSpan({ cls: 'wr-ol-empty-s', text: 'Chapter files not in the outline' });
      const all = bh.createEl('button', { text: 'Import all (' + unlisted.length + ')', cls: 'wr-og-btn' });
      all.addEventListener('click', () => this.addUnlisted(unlisted.map((f) => f.basename)));
      for (const f of unlisted) {
        const row = box.createDiv({ cls: 'wr-ol-unrow' });
        row.createSpan({ text: f.basename });
        const add = row.createEl('button', { text: 'Add to outline', cls: 'wr-og-btn' });
        add.addEventListener('click', () => this.addUnlisted([f.basename]));
      }
    }
    if (this.cur && !this.contentEl.querySelector('input, textarea')) { const w0 = this.contentEl.querySelector('.wr-ol-wrap'); if (w0) w0.focus({ preventScroll: true }); }
  }
  addUnlisted(names) {
    return this.mutate((m) => {
      let a = m.acts[m.acts.length - 1];
      if (!a) { a = { raw: null, title: '', notes: [], chapters: [], implicit: true }; m.acts.push(a); }
      for (const name of names) a.chapters.push(makeChapter('## [[' + name + ']]', '[[' + name + ']]'));
    });
  }
  btn(parent, icon, text, title, cb) {
    const b = parent.createEl('button', { cls: 'wr-og-btn', attr: { 'aria-label': title || text } });
    const i = b.createSpan({ cls: 'wr-og-bi' }); setIcon(i, icon);
    if (text) b.createSpan({ text });
    b.addEventListener('click', cb);
    return b;
  }
  drawAct(wrap, a, ai) {
    const key = a.title || '(untitled)', closed = this.collapsed.has(key);
    const box = wrap.createDiv({ cls: 'wr-ol-act', attr: { 'data-a': String(ai) } });
    if (!a.implicit) {
      const h = box.createDiv({ cls: 'wr-ol-ahead' });
      h.draggable = true;
      const chev = h.createSpan({ cls: 'wr-og-chev' }); setIcon(chev, closed ? 'chevron-right' : 'chevron-down');
      chev.addEventListener('click', () => { if (closed) this.collapsed.delete(key); else this.collapsed.add(key); this.render(); });
      h.createSpan({ cls: 'wr-ol-atitle', text: a.title, attr: { dir: 'auto' } });
      const w = a.chapters.reduce((s, ch) => s + ch.words, 0);
      h.createSpan({ cls: 'wr-ol-acount', text: a.chapters.length + (a.chapters.length === 1 ? ' chapter' : ' chapters') + (w ? ' · ' + fmtN(w) + ' words' : '') });
      const add = h.createSpan({ cls: 'wr-ol-iconbtn', attr: { 'aria-label': 'Add chapter' } }); setIcon(add, 'plus');
      add.addEventListener('click', (e) => { e.stopPropagation(); this.addChapter(ai); });
      const more = h.createSpan({ cls: 'wr-ol-iconbtn', attr: { 'aria-label': 'More' } }); setIcon(more, 'more-horizontal');
      more.addEventListener('click', (e) => { e.stopPropagation(); this.actMenu(e, ai); });
      h.addEventListener('contextmenu', (e) => { e.preventDefault(); this.actMenu(e, ai); });
      h.addEventListener('dragstart', (e) => { this.drag = { kind: 'act', a: ai }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', a.title); });
      h.addEventListener('dragend', () => { this.drag = null; this.clearDrop(); });
      h.addEventListener('dragover', (e) => {
        if (!this.drag) return; e.preventDefault(); this.clearDrop();
        if (this.drag.kind === 'act') { if (this.drag.a === ai) return; const r = box.getBoundingClientRect(); h.addClass(e.clientY > r.top + r.height / 2 ? 'is-drop-after' : 'is-drop-before'); }
        else h.addClass('is-drop-into');
      });
      h.addEventListener('drop', (e) => {
        if (!this.drag) return; e.preventDefault();
        const d = this.drag; this.drag = null; this.clearDrop();
        if (d.kind === 'act') { const r = box.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2; this.mutate((m) => { const [x] = m.acts.splice(d.a, 1); let to = ai + (after ? 1 : 0); if (d.a < to) to--; m.acts.splice(to, 0, x); }); }
        else this.moveChapter(d, ai, 0);
      });
      if (a.notes.length) box.createDiv({ cls: 'wr-ol-anotes', text: a.notes.join('\n').trim(), attr: { dir: 'auto' } });
    }
    if (closed) return;
    const list = box.createDiv({ cls: 'wr-ol-chs' });
    a.chapters.forEach((ch, ci) => this.drawChapter(list, a, ai, ch, ci));
    if (!a.chapters.length) list.createDiv({ cls: 'wr-ol-none', text: 'No chapters yet' });
    list.addEventListener('dragover', (e) => { if (this.drag && this.drag.kind === 'chapter' && e.target === list) { e.preventDefault(); this.clearDrop(); list.addClass('is-drop-into'); } });
    list.addEventListener('drop', (e) => { if (this.drag && this.drag.kind === 'chapter' && e.target === list) { e.preventDefault(); const d = this.drag; this.drag = null; this.clearDrop(); this.moveChapter(d, ai, a.chapters.length); } });
  }
  drawChapter(list, a, ai, ch, ci) {
    const planned = !ch.file;
    const fm = ch.file ? this.fmOf(ch.file) : {};
    const fl = String(fm.flag || '').toLowerCase();
    const cur = this.plugin.contextFile();
    const row = list.createDiv({ cls: 'wr-ol-ch' + (planned ? ' is-planned' : '') + (ch.file && cur && cur.path === ch.file.path ? ' is-current' : '') + (this.cur === ai + ':' + ci ? ' is-selected' : '') });
    if (FLAGS[fl]) row.style.borderInlineStartColor = FLAGS[fl].color;
    row.draggable = true;
    const grip = row.createDiv({ cls: 'wr-ol-grip' }); setIcon(grip, 'grip-vertical');
    const main = row.createDiv({ cls: 'wr-ol-main' });
    const tl = main.createDiv({ cls: 'wr-ol-titleline' });
    tl.createSpan({ cls: 'wr-ol-num', text: String(this.chapterNumber(ai, ci)), attr: { 'aria-label': 'Chapter number, from the outline order' } });
    const shown = ch.link ? (ch.link.alias || ch.link.target.split('/').pop()) : ch.text;
    const tt = tl.createSpan({ cls: 'wr-ol-title', text: shown, attr: { dir: 'auto' } });
    tt.addEventListener('click', (e) => { if (this.cur === ai + ':' + ci) { e.stopPropagation(); this.renameChapter(tl, tt, ai, ci, ch, shown); } });
    const extra = ch.link ? ch.text.replace(OL_LINK, '').replace(/^[\s\-–—:]+/, '').trim() : '';
    if (extra) tl.createSpan({ cls: 'wr-ol-sub', text: extra, attr: { dir: 'auto' } });
    if (FLAGS[fl]) { const fi = tl.createSpan({ cls: 'wr-og-flag' }); setIcon(fi, 'flag'); this.paintFlag(fi, fl); }
    if (ch.file) {
      const desc = main.createDiv({ cls: 'wr-ol-desc', attr: { dir: 'auto' } });
      const dt = fm.description ? String(fm.description) : '';
      if (dt) desc.setText(dt); else { desc.setText('No description – double-click to add one'); desc.addClass('is-empty'); }
      desc.addEventListener('dblclick', (e) => { e.stopPropagation(); this.editDesc(desc, ch.file); });
    } else {
      const pd = plannedDesc(ch);
      const desc = main.createDiv({ cls: 'wr-ol-desc', attr: { dir: 'auto' } });
      if (pd) desc.setText(pd); else { desc.setText('No description – double-click to add one'); desc.addClass('is-empty'); }
      desc.addEventListener('dblclick', (e) => { e.stopPropagation(); this.editPlannedDesc(ai, ci, ch); });
    }
    const details = ch.body.filter((x) => !/^\s*>/.test(x));
    if (this.details && details.length) main.createDiv({ cls: 'wr-ol-body', text: details.map((x) => x.replace(/^\s*[-*]\s+/, '• ')).join('\n'), attr: { dir: 'auto' } });
    const side = row.createDiv({ cls: 'wr-ol-side' });
    if (ch.file) side.createSpan({ cls: 'wr-ol-words', text: fmtN(ch.words) });
    else {
      const lb = side.createEl('button', { text: 'Link file' }); lb.addEventListener('click', (e) => { e.stopPropagation(); this.linkFile(ai, ci); });
      const cb = side.createEl('button', { text: 'Create file' }); cb.addEventListener('click', (e) => { e.stopPropagation(); this.createFile(ai, ci); });
    }
    const more = side.createSpan({ cls: 'wr-ol-iconbtn', attr: { 'aria-label': 'More' } }); setIcon(more, 'more-horizontal');
    more.addEventListener('click', (e) => { e.stopPropagation(); this.chapterMenu(e, ai, ci, ch); });
    row.addEventListener('click', () => { this.cur = ai + ':' + ci; this.contentEl.querySelectorAll('.wr-ol-ch.is-selected').forEach((x) => x.removeClass('is-selected')); row.addClass('is-selected'); });
    row.addEventListener('dblclick', (e) => { if (ch.file) this.open(ch.file, e.metaKey || e.ctrlKey); else this.createFile(ai, ci); });
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); this.chapterMenu(e, ai, ci, ch); });
    row.addEventListener('dragstart', (e) => { this.drag = { kind: 'chapter', a: ai, c: ci }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', shown); window.setTimeout(() => row.addClass('is-dragging'), 0); e.stopPropagation(); });
    row.addEventListener('dragend', () => { this.drag = null; this.clearDrop(); row.removeClass('is-dragging'); });
    row.addEventListener('dragover', (e) => { if (!this.drag || this.drag.kind !== 'chapter') return; e.preventDefault(); e.stopPropagation(); const r = row.getBoundingClientRect(); this.clearDrop(); row.addClass(e.clientY > r.top + r.height / 2 ? 'is-drop-after' : 'is-drop-before'); });
    row.addEventListener('drop', (e) => {
      if (!this.drag || this.drag.kind !== 'chapter') return; e.preventDefault(); e.stopPropagation();
      const r = row.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2, d = this.drag; this.drag = null; this.clearDrop();
      this.moveChapter(d, ai, ci + (after ? 1 : 0));
    });
  }
  paintFlag(el, key) { const sv = el.querySelector('svg'); el.style.color = FLAGS[key].color; if (sv) sv.style.fill = FLAGS[key].color; }
  clearDrop() { this.contentEl.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-into').forEach((x) => { x.removeClass('is-drop-before'); x.removeClass('is-drop-after'); x.removeClass('is-drop-into'); }); }

  // ---- changing the outline ----
  async mutate(fn) {
    if (!this.file) return;
    const h = this.hist();
    await this.app.vault.process(this.file, (t) => { const m = parseOutline(t); fn(m); const out = serializeOutline(m); if (out !== t) { h.undo.push(t); if (h.undo.length > 50) h.undo.shift(); h.redo.length = 0; } return out; });
    await this.plugin.syncOutlineOrder(this.file);
    await this.plugin.syncChapterNumbers(this.file);
    this.draw();
  }
  hist() {
    const all = this.plugin.olHist || (this.plugin.olHist = new Map());
    if (!all.has(this.file.path)) all.set(this.file.path, { undo: [], redo: [] });
    return all.get(this.file.path);
  }
  async step(dir) {
    if (!this.file) return;
    const h = this.hist(), from = dir < 0 ? h.undo : h.redo, to = dir < 0 ? h.redo : h.undo;
    if (!from.length) return;
    const t = from.pop();
    await this.app.vault.process(this.file, (cur) => { to.push(cur); return t; });
    await this.plugin.syncOutlineOrder(this.file);
    await this.plugin.syncChapterNumbers(this.file);
    this.draw();
  }
  // keyboard: Enter = new chapter after the selected one, Alt+Up/Down = move, Tab = make it a detail of the chapter above
  onKey(e) {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); this.step(e.shiftKey ? 1 : -1); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.step(1); return; }
    const sel = (this.cur || '').split(':').map(Number);
    if (!this.model || sel.length !== 2 || isNaN(sel[0])) return;
    const [ai, ci] = sel, act = this.model.acts[ai]; if (!act || !act.chapters[ci]) return;
    const pick = (a, c) => { this.cur = a + ':' + c; };
    if (e.key === 'Enter') { e.preventDefault(); pick(ai, ci + 1); this.addChapter(ai, ci + 1); }
    else if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); if (ci > 0) { pick(ai, ci - 1); this.moveChapter({ a: ai, c: ci }, ai, ci - 1); } }
    else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); if (ci < act.chapters.length - 1) { pick(ai, ci + 1); this.moveChapter({ a: ai, c: ci }, ai, ci + 2); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (ci > 0) { pick(ai, ci - 1); this.render(); } }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (ci < act.chapters.length - 1) { pick(ai, ci + 1); this.render(); } }
    else if (e.key === 'Tab' && !e.shiftKey && ci > 0) {
      e.preventDefault(); pick(ai, ci - 1);
      this.mutate((m) => { const [x] = m.acts[ai].chapters.splice(ci, 1); const prev = m.acts[ai].chapters[ci - 1]; prev.body.push('- ' + x.text.replace(/^\[\[|\]\]$/g, '')); x.body.forEach((l) => prev.body.push('  ' + l.trim().replace(/^[-*]\s*/, '- '))); });
    }
  }
  renameChapter(tl, tt, ai, ci, ch, shown) {
    const inp = tl.createEl('input', { cls: 'wr-ol-titleinput', attr: { dir: 'auto', type: 'text' } });
    inp.value = shown; tt.hide(); inp.focus(); inp.select();
    let done = false;
    const finish = async (ok) => {
      if (done) return; done = true;
      const v = inp.value.trim().replace(/[\\/:*?"<>|#^[\]]/g, '').trim();
      if (!ok || !v || v === shown) { this.draw(); return; }
      if (ch.file) {
        const pp = ch.file.parent && ch.file.parent.path && ch.file.parent.path !== '/' ? ch.file.parent.path + '/' : '';
        if (this.app.vault.getAbstractFileByPath(pp + v + '.md')) { new Notice('A file named "' + v + '" already exists.'); this.draw(); return; }
        await this.app.fileManager.renameFile(ch.file, pp + v + '.md');
        this.draw();
        return;
      }
      await this.mutate((m) => { const c = m.acts[ai] && m.acts[ai].chapters[ci]; if (!c) return; c.raw = '## [[' + v + ']]'; c.text = '[[' + v + ']]'; c.link = { target: v, alias: '' }; });
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    inp.addEventListener('click', (e) => e.stopPropagation());
    inp.addEventListener('blur', () => finish(true));
  }
  moveChapter(d, toAct, toIdx) {
    this.mutate((m) => {
      const [x] = m.acts[d.a].chapters.splice(d.c, 1);
      let idx = toIdx; if (d.a === toAct && d.c < idx) idx--;
      m.acts[toAct].chapters.splice(idx, 0, x);
    });
  }
  addAct() {
    new NameModal(this.app, 'New act', '', (v) => this.mutate((m) => { m.acts.push({ raw: '# ' + v, title: v, notes: [], chapters: [] }); })).open();
  }
  addChapter(ai, at) {
    new NameModal(this.app, 'New chapter (planned, no file yet)', '', (v) => this.mutate((m) => { const l = m.acts[ai].chapters; l.splice(at == null ? l.length : at, 0, makeChapter('## ' + v, v)); })).open();
  }
  addDetail(ai, ci) {
    new NameModal(this.app, 'New detail', '', (v) => this.mutate((m) => { m.acts[ai].chapters[ci].body.push('- ' + v); })).open();
  }
  linkFile(ai, ci) {
    const taken = new Set();
    for (const a of this.model.acts) for (const c of a.chapters) if (c.link) taken.add(c.link.target.split('/').pop());
    new ChapterFilePicker(this.app, (this.folder && this.plugin.chaptersFolder(this.folder)) || this.file.parent, taken, (f) => this.mutate((m) => {
      const c = m.acts[ai].chapters[ci]; c.raw = '## [[' + f.basename + ']]'; c.text = '[[' + f.basename + ']]'; c.link = { target: f.basename, alias: '' };
    })).open();
  }
  // Position in the outline, counted across acts; shown in the row, never part of a file name.
  chapterNumber(ai, ci) {
    let n = ci + 1;
    for (let k = 0; k < ai; k++) n += this.model.acts[k].chapters.length;
    return n;
  }
  editPlannedDesc(ai, ci, ch) {
    new NameModal(this.app, 'Description', plannedDesc(ch), (v) => this.mutate((m) => {
      const c = m.acts[ai].chapters[ci];
      c.body = c.body.filter((x) => !/^\s*>/.test(x));
      if (v.trim()) c.body.unshift('> ' + v.trim());
    }), true).open();
  }
  async createFile(ai, ci) {
    const ch = this.model.acts[ai].chapters[ci];
    const base = safeName(ch.link ? ch.link.target.split('/').pop() : ch.text) || 'Chapter';
    const cf = this.folder ? await this.plugin.newChapterFolder(this.folder) : null;
    const home = cf && cf !== this.folder ? cf : this.file.parent;
    const dir = home.path && home.path !== '/' ? home.path + '/' : '';
    let path = dir + base + '.md', k = 1;
    while (this.app.vault.getAbstractFileByPath(path)) path = dir + base + ' ' + (++k) + '.md';
    const f = await this.app.vault.create(path, '');
    const name = f.basename, pd = plannedDesc(ch);
    if (pd) await this.app.fileManager.processFrontMatter(f, (fm) => { fm.description = pd; });
    await this.mutate((m) => { const c = m.acts[ai].chapters[ci]; c.raw = '## [[' + name + ']]'; c.text = '[[' + name + ']]'; c.link = { target: name, alias: '' }; c.body = c.body.filter((x) => !/^\s*>/.test(x)); });
    this.open(f, false);
  }
  async open(f, newTab) {
    const ws = this.app.workspace;
    let leaf = newTab ? null : ws.getLeavesOfType('markdown')[0];
    if (!leaf) leaf = ws.getLeaf('tab');
    await leaf.openFile(f); ws.revealLeaf(leaf);
  }
  editDesc(el, f) {
    const cur = String(this.fmOf(f).description || '');
    el.empty(); el.removeClass('is-empty');
    const ta = el.createEl('textarea', { cls: 'wr-cb-edit', attr: { dir: 'auto' } });
    ta.value = cur; ta.focus();
    let done = false;
    const finish = async (ok) => {
      if (done) return; done = true;
      if (ok && ta.value.trim() !== cur) await this.app.fileManager.processFrontMatter(f, (fm) => { const v = ta.value.trim(); if (v) fm.description = v; else delete fm.description; });
      window.setTimeout(() => this.draw(), 150);
    };
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); finish(false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } });
    ta.addEventListener('blur', () => finish(true));
    ta.addEventListener('click', (e) => e.stopPropagation());
    ta.addEventListener('dblclick', (e) => e.stopPropagation());
  }
  chapterMenu(e, ai, ci, ch) {
    const m = new Menu();
    if (ch.file) {
      m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.open(ch.file, false)));
      m.addItem((i) => i.setTitle('Open in new tab').setIcon('file-plus').onClick(() => this.open(ch.file, true)));
      m.addSeparator();
      for (const [k, l] of [['', 'No flag'], ['draft', 'Flag: Draft'], ['revise', 'Flag: Revise'], ['done', 'Flag: Done']]) m.addItem((i) => i.setTitle(l).setIcon('flag').onClick(async () => { await this.app.fileManager.processFrontMatter(ch.file, (fm) => { if (k) fm.flag = k; else delete fm.flag; }); window.setTimeout(() => this.draw(), 150); }));
    } else {
      m.addItem((i) => i.setTitle('Link existing file').setIcon('link').onClick(() => this.linkFile(ai, ci)));
      m.addItem((i) => i.setTitle('Create file').setIcon('file-plus').onClick(() => this.createFile(ai, ci)));
    }
    m.addSeparator();
    m.addItem((i) => i.setTitle('Add detail').setIcon('list-plus').onClick(() => this.addDetail(ai, ci)));
    if (!ch.file) m.addItem((i) => i.setTitle('Rename').setIcon('pencil').onClick(() => new NameModal(this.app, 'Rename chapter', ch.text, (v) => this.mutate((mm) => { const c = mm.acts[ai].chapters[ci]; c.raw = '## ' + v; c.text = v; c.link = null; })).open()));
    m.addItem((i) => i.setTitle('Move up').setIcon('arrow-up').onClick(() => { if (ci > 0) this.moveChapter({ a: ai, c: ci }, ai, ci - 1); else if (ai > 0) this.moveChapter({ a: ai, c: ci }, ai - 1, this.model.acts[ai - 1].chapters.length); }));
    m.addItem((i) => i.setTitle('Move down').setIcon('arrow-down').onClick(() => { const n = this.model.acts[ai].chapters.length; if (ci < n - 1) this.moveChapter({ a: ai, c: ci }, ai, ci + 2); else if (ai < this.model.acts.length - 1) this.moveChapter({ a: ai, c: ci }, ai + 1, 0); }));
    m.addItem((i) => i.setTitle('Remove from outline').setIcon('trash').onClick(() => this.mutate((mm) => { mm.acts[ai].chapters.splice(ci, 1); })));
    m.showAtMouseEvent(e);
  }
  actMenu(e, ai) {
    const m = new Menu();
    m.addItem((i) => i.setTitle('Add chapter').setIcon('plus').onClick(() => this.addChapter(ai)));
    m.addItem((i) => i.setTitle('Rename act').setIcon('pencil').onClick(() => new NameModal(this.app, 'Rename act', this.model.acts[ai].title, (v) => this.mutate((mm) => { mm.acts[ai].title = v; mm.acts[ai].raw = '# ' + v; })).open()));
    m.addItem((i) => i.setTitle('Move up').setIcon('arrow-up').onClick(() => { if (ai > 0) this.mutate((mm) => { const [x] = mm.acts.splice(ai, 1); mm.acts.splice(ai - 1, 0, x); }); }));
    m.addItem((i) => i.setTitle('Move down').setIcon('arrow-down').onClick(() => { if (ai < this.model.acts.length - 1) this.mutate((mm) => { const [x] = mm.acts.splice(ai, 1); mm.acts.splice(ai + 1, 0, x); }); }));
    m.addSeparator();
    m.addItem((i) => i.setTitle('Remove act and its chapter lines').setIcon('trash').onClick(() => this.mutate((mm) => { mm.acts.splice(ai, 1); })));
    m.showAtMouseEvent(e);
  }
}

// ---------------------------------------------------------------------------------------------
// Cardstack: a note with type: cards.   ## Section   ### Card   card text.
// Optional hidden metadata lines: <!-- wd size=3 --> under a section, <!-- wd color=yellow --> under a card.
// ---------------------------------------------------------------------------------------------
const CS_VIEW = 'writing-den-cardstack';
const CS_COLORS = { yellow: '#f1e3a0', green: '#cde6c9', blue: '#cbdff2', pink: '#f2d0d8', orange: '#f4d9bb' };
const CS_WIDTHS = [150, 190, 240, 300, 370];
const CS_META = /^<!--\s*wd\s+(.*?)\s*-->$/;
function csMeta(ln, into) { const k = CS_META.exec(ln.trim()); if (!k) return false; k[1].split(/\s+/).forEach((kv) => { const [a, b] = kv.split('='); into[a] = b; }); return true; }
function parseCards(text) {
  const lines = String(text).split('\n');
  const m = { pre: [], sections: [] };
  let i = 0;
  if (lines[0] === '---') { let j = 1; while (j < lines.length && lines[j] !== '---') j++; if (j < lines.length) { m.pre = lines.slice(0, j + 1); i = j + 1; } }
  let sec = null, card = null;
  for (; i < lines.length; i++) {
    const ln = lines[i], h = /^(#{1,3})\s+(.*)$/.exec(ln);
    if (h && h[1].length === 1 && !sec) { m.pre.push(ln); continue; }
    if (h && h[1].length <= 2) { sec = { title: h[2].replace(/\u200B/g, ''), lvl: h[1].length, size: 3, notes: [], cards: [] }; m.sections.push(sec); card = null; }
    else if (h && h[1].length === 3 && sec) { card = { title: h[2].replace(/\u200B/g, ''), color: '', lines: [] }; sec.cards.push(card); }
    else if (card) { const o = {}; if (!card.lines.length && csMeta(ln, o)) { if (CS_COLORS[o.color]) card.color = o.color; } else card.lines.push(ln.replace(/^\\(#{1,3}\s)/, '$1')); }
    else if (sec) { const o = {}; if (csMeta(ln, o)) { const n = parseInt(o.size, 10); if (n >= 1 && n <= 5) sec.size = n; } else sec.notes.push(ln); }
    else m.pre.push(ln);
  }
  for (const s of m.sections) { s.notes = trimEnd(s.notes); for (const c of s.cards) { c.body = trimEnd(c.lines).join('\n'); delete c.lines; } }
  m.pre = trimEnd(m.pre);
  return m;
}
function serializeCards(m) {
  const blocks = [];
  if (m.pre.length) blocks.push(m.pre.join('\n'));
  for (const s of m.sections) {
    const head = ['#'.repeat(s.lvl || 2) + ' ' + (s.title || 'Untitled Section')];
    if (s.size !== 3) head.push('<!-- wd size=' + s.size + ' -->');
    blocks.push(head.concat(s.notes).join('\n'));
    for (const c of s.cards) {
      const b = ['### ' + (c.title || '​')];
      if (c.color) b.push('<!-- wd color=' + c.color + ' -->');
      if (c.body) b.push(c.body.split('\n').map((l) => (/^#{1,3}\s/.test(l) ? '\\' + l : l)).join('\n'));
      blocks.push(b.join('\n'));
    }
  }
  return blocks.join('\n\n') + '\n';
}
// Write a file a formatted view owns, but only if it still holds what the view last saw. If it changed elsewhere
// (Sync, another pane) in the meantime, leave it alone instead of overwriting it. Returns false on such a clash.
async function writeIfUnchanged(vault, file, expected, out) {
  let clash = false;
  await vault.process(file, (cur) => { if (cur !== expected) { clash = true; return cur; } return out; });
  return !clash;
}

class CardstackView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.filePath = null; this.file = null; this.model = null; this.last = ''; this.collapsed = new Set(); this.drag = null; }
  getViewType() { return CS_VIEW; }
  getDisplayText() { return this.file ? this.file.basename : 'Cards'; }
  getIcon() { return 'layout-grid'; }
  getState() { return { file: this.filePath }; }
  async setState(state, result) {
    if (state && state.file) { this.filePath = state.file; await this.load(); }
    await super.setState(state, result);
  }
  async onOpen() {
    this.contentEl.addClass('wr-cs-view');
    this.registerEvent(this.app.vault.on('modify', (f) => {
      if (!this.file || f.path !== this.file.path) return;
      window.clearTimeout(this._t);
      this._t = window.setTimeout(async () => {
        const t = await this.app.vault.read(this.file);
        if (t === this.last) return;
        const a = document.activeElement;
        if (a && this.contentEl.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) return;
        this.load();
      }, 400);
    }));
    this.registerEvent(this.app.vault.on('rename', (f) => { if (this.file && f === this.file) { this.filePath = f.path; this.leaf.updateHeader && this.leaf.updateHeader(); } }));
    this.registerEvent(this.app.vault.on('delete', (f) => { if (this.file && f === this.file) this.leaf.detach(); }));
    this.contentEl.addEventListener('keydown', (e) => {
      if (/INPUT|TEXTAREA/.test((e.target || {}).tagName)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); this.step(e.shiftKey ? 1 : -1); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.step(1); }
    });
    if (this.filePath && !this.model) await this.load();
  }
  async onClose() { window.clearTimeout(this._t); window.clearTimeout(this._save); }
  async load() {
    const f = this.app.vault.getAbstractFileByPath(this.filePath || '');
    if (!f || f.children) { this.contentEl.empty(); this.contentEl.createDiv({ cls: 'wr-og-empty', text: 'This card note no longer exists.' }); return; }
    this.file = f;
    this.last = await this.app.vault.read(f);
    this.model = parseCards(this.last);
    if (this.leaf.updateHeader) this.leaf.updateHeader();
    this.render();
  }
  hist() {
    const all = this.plugin.csHist || (this.plugin.csHist = new Map());
    if (!all.has(this.file.path)) all.set(this.file.path, { undo: [], redo: [] });
    return all.get(this.file.path);
  }
  // Commits run one after another, so each one compares against what the previous one wrote.
  commit(redraw, typing) {
    const run = () => this._commit(redraw, typing);
    const p = (this._wq || Promise.resolve()).then(run, run);
    this._wq = p.catch(() => {});
    return p;
  }
  async _commit(redraw, typing) {
    if (!this.file || !this.model) return;
    const prev = this.last, out = serializeCards(this.model);
    if (out === prev) return;
    if (!(await writeIfUnchanged(this.app.vault, this.file, prev, out))) { this.conflict(); return; }
    if (!(typing && Date.now() - (this._ht || 0) < 3000)) { const h = this.hist(); h.undo.push(prev); if (h.undo.length > 50) h.undo.shift(); h.redo.length = 0; }
    if (typing) this._ht = Date.now();
    this.last = out;
    if (redraw) this.render();
  }
  conflict() { new Notice('This note changed elsewhere, so your last edit was not saved. Reloaded from disk.'); return this.load(); }
  later() { window.clearTimeout(this._save); this._save = window.setTimeout(() => this.commit(false, true), 500); }
  async flush() { window.clearTimeout(this._save); await this.commit(false, true); }
  async step(dir) {
    if (!this.file) return;
    await this.flush();
    const h = this.hist(), from = dir < 0 ? h.undo : h.redo, to = dir < 0 ? h.redo : h.undo;
    if (!from.length) return;
    const t = from.pop();
    if (!(await writeIfUnchanged(this.app.vault, this.file, this.last, t))) { from.push(t); this.conflict(); return; }
    to.push(this.last);
    this.last = t; this.model = parseCards(t);
    this.render();
  }
  btn(parent, icon, text, title, cb) {
    const b = parent.createEl('button', { cls: 'wr-og-btn', attr: { 'aria-label': title || text } });
    setIcon(b.createSpan({ cls: 'wr-og-bi' }), icon);
    if (text) b.createSpan({ text });
    b.addEventListener('click', cb);
    return b;
  }
  render() {
    const c = this.contentEl, m = this.model; if (!m) return;
    const st = (c.querySelector('.wr-cs-wrap') || {}).scrollTop || 0;
    c.empty();
    const bar = c.createDiv({ cls: 'wr-og-bar wr-cs-bar' });
    this.btn(bar, 'chevron-left', this.plugin.backLabel(((this.plugin.projectFolder(this.file) || {}).path || '')), 'Back to the project', () => this.plugin.goProject(this.plugin.leafOf(c), ((this.plugin.projectFolder(this.file) || {}).path || '')));
    bar.createDiv({ cls: 'wr-cs-title', text: this.file.basename });
    this.btn(bar, 'undo-2', '', 'Undo (Ctrl/Cmd+Z)', () => this.step(-1));
    this.btn(bar, 'redo-2', '', 'Redo (Ctrl/Cmd+Shift+Z)', () => this.step(1));
    this.btn(bar, 'plus', 'Section', 'Add a section', () => this.addSection());
    this.btn(bar, 'file-text', '', 'Open the note as text', () => this.plugin.openRaw(this.file));
    const wrap = c.createDiv({ cls: 'wr-cs-wrap' });
    if (!m.sections.length) {
      const es = wrap.createDiv({ cls: 'wr-ol-empty' });
      setIcon(es.createDiv({ cls: 'wr-ol-empty-ic' }), 'layout-grid');
      es.createDiv({ cls: 'wr-ol-empty-t', text: 'Start your cardstack' });
      es.createDiv({ cls: 'wr-ol-empty-s', text: 'Sections hold cards: ideas, scenes, quotes, anything you want to arrange.' });
      es.createEl('button', { text: 'Add your first section', cls: 'mod-cta' }).addEventListener('click', () => this.addSection());
    }
    m.sections.forEach((s, si) => this.drawSection(wrap, s, si));
    let words = 0; for (const s of m.sections) for (const k of s.cards) words += this.plugin.countWords(k.title + ' ' + k.body);
    c.createDiv({ cls: 'wr-cs-foot', text: fmtN(words) + ' words' });
    wrap.scrollTop = st;
  }
  addSection() { this.model.sections.push({ title: 'Untitled Section', lvl: 2, size: 3, notes: [], cards: [] }); this.commit(true); }
  async addCard(si, at) {
    const s = this.model.sections[si]; const i = at == null ? s.cards.length : at;
    s.cards.splice(i, 0, { title: '', color: '', body: '' });
    this.collapsed.delete(si);
    await this.commit(true);
    const el = this.contentEl.querySelector('.wr-cs-card[data-s="' + si + '"][data-c="' + i + '"] input'); if (el) el.focus();
  }
  moveCard(d, si, idx) {
    const [x] = this.model.sections[d.s].cards.splice(d.c, 1);
    if (d.s === si && d.c < idx) idx--;
    this.model.sections[si].cards.splice(idx, 0, x);
    this.commit(true);
  }
  clearDrop() { this.contentEl.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-into').forEach((x) => x.removeClasses(['is-drop-before', 'is-drop-after', 'is-drop-into'])); }
  drawSection(wrap, s, si) {
    const m = this.model, closed = this.collapsed.has(si);
    const box = wrap.createDiv({ cls: 'wr-cs-sec' });
    const h = box.createDiv({ cls: 'wr-cs-sech' });
    const chev = h.createSpan({ cls: 'wr-og-chev' }); setIcon(chev, closed ? 'chevron-right' : 'chevron-down');
    chev.addEventListener('click', () => { if (closed) this.collapsed.delete(si); else this.collapsed.add(si); this.render(); });
    const mv = (icon, label, dis, fn) => { const b = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': label } }); setIcon(b, icon); if (dis) b.disabled = true; else b.addEventListener('click', fn); };
    mv('arrow-up', 'Move section up', si === 0, () => { const [x] = m.sections.splice(si, 1); m.sections.splice(si - 1, 0, x); this.commit(true); });
    mv('arrow-down', 'Move section down', si === m.sections.length - 1, () => { const [x] = m.sections.splice(si, 1); m.sections.splice(si + 1, 0, x); this.commit(true); });
    const ti = h.createEl('input', { cls: 'wr-cs-sect', attr: { type: 'text', placeholder: 'Untitled Section', dir: 'auto' } });
    ti.value = s.title;
    ti.addEventListener('input', () => { s.title = ti.value; this.later(); });
    ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ti.blur(); } });
    ti.addEventListener('blur', () => this.flush());
    h.createDiv({ cls: 'wr-cs-sp' });
    const add = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Add a card' } }); setIcon(add, 'copy-plus');
    add.addEventListener('click', () => this.addCard(si));
    const sz = h.createDiv({ cls: 'wr-cs-size' });
    const sb = (icon, label, delta) => { const b = sz.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': label } }); setIcon(b, icon); b.addEventListener('click', () => { const n = Math.max(1, Math.min(5, s.size + delta)); if (n !== s.size) { s.size = n; this.commit(true); } }); };
    sb('minus', 'Smaller cards', -1);
    sz.createSpan({ cls: 'wr-cs-dots', text: '▪'.repeat(s.size) });
    sb('plus', 'Larger cards', 1);
    const del = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Delete section' } }); setIcon(del, 'trash-2');
    del.addEventListener('click', () => { m.sections.splice(si, 1); this.commit(true); });
    if (closed) return;
    const grid = box.createDiv({ cls: 'wr-cs-grid' });
    grid.style.setProperty('--cs-w', CS_WIDTHS[s.size - 1] + 'px');
    s.cards.forEach((k, ci) => this.drawCard(grid, s, si, k, ci));
    if (!s.cards.length) grid.createDiv({ cls: 'wr-cs-hint', text: 'Drag cards here or use the + button to create new cards' });
    box.addEventListener('dragover', (e) => { if (!this.drag) return; e.preventDefault(); this.clearDrop(); grid.addClass('is-drop-into'); });
    box.addEventListener('drop', (e) => { if (!this.drag) return; e.preventDefault(); const d = this.drag; this.drag = null; this.clearDrop(); this.moveCard(d, si, s.cards.length); });
  }
  drawCard(grid, s, si, k, ci) {
    const card = grid.createDiv({ cls: 'wr-cs-card', attr: { 'data-s': String(si), 'data-c': String(ci) } });
    if (k.color) card.style.background = CS_COLORS[k.color];
    const tb = card.createDiv({ cls: 'wr-cs-tools' });
    const tool = (icon, label, fn) => { const b = tb.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': label } }); setIcon(b, icon); b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); }); return b; };
    const pal = tb.createDiv({ cls: 'wr-cs-pal' });
    for (const col of ['', ...Object.keys(CS_COLORS)]) {
      const sw = pal.createEl('button', { cls: 'wr-cs-sw' + (k.color === col ? ' is-on' : ''), attr: { 'aria-label': col || 'No colour' } });
      sw.style.background = col ? CS_COLORS[col] : 'var(--background-primary)';
      sw.addEventListener('click', (e) => { e.stopPropagation(); k.color = col; this.commit(true); });
    }
    tool('palette', 'Colour', () => pal.toggleClass('is-open', !pal.hasClass('is-open')));
    tool('copy-plus', 'Duplicate', () => { s.cards.splice(ci + 1, 0, { title: k.title, color: k.color, body: k.body }); this.commit(true); });
    tool('clipboard', 'Copy text', () => { navigator.clipboard.writeText((k.title ? k.title + '\n\n' : '') + k.body); new Notice('Card copied'); });
    tool('trash-2', 'Delete card', () => { s.cards.splice(ci, 1); this.commit(true); });
    const grip = card.createDiv({ cls: 'wr-cs-grip', attr: { 'aria-label': 'Drag to move' } }); setIcon(grip, 'grip-horizontal');
    grip.addEventListener('mousedown', () => { card.draggable = true; });
    document.addEventListener('mouseup', () => { card.draggable = false; }, { once: true });
    const ti = card.createEl('input', { cls: 'wr-cs-ct', attr: { type: 'text', placeholder: 'Title', dir: 'auto' } }); ti.value = k.title;
    const ta = card.createEl('textarea', { cls: 'wr-cs-cb', attr: { placeholder: 'Content', dir: 'auto' } }); ta.value = k.body;
    ti.addEventListener('input', () => { k.title = ti.value; this.later(); });
    ta.addEventListener('input', () => { k.body = ta.value; this.later(); });
    ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ta.focus(); } });
    ti.addEventListener('blur', () => this.flush()); ta.addEventListener('blur', () => this.flush());
    card.addEventListener('dragstart', (e) => { this.drag = { s: si, c: ci }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k.title); window.setTimeout(() => card.addClass('is-dragging'), 0); });
    card.addEventListener('dragend', () => { this.drag = null; card.draggable = false; card.removeClass('is-dragging'); this.clearDrop(); });
    card.addEventListener('dragover', (e) => { if (!this.drag) return; e.preventDefault(); e.stopPropagation(); const r = card.getBoundingClientRect(); this.clearDrop(); card.addClass(e.clientX > r.left + r.width / 2 ? 'is-drop-after' : 'is-drop-before'); });
    card.addEventListener('drop', (e) => { if (!this.drag) return; e.preventDefault(); e.stopPropagation(); const r = card.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2, d = this.drag; this.drag = null; this.clearDrop(); this.moveCard(d, si, ci + (after ? 1 : 0)); });
  }
}

// ---------------------------------------------------------------------------------------------
// Manuscript: a note with type: manuscript that lists chapter files in order (- [[Chapter]]).
// Its view shows those files as one continuous page you can write in. Comments live in the chapter
// files as ==selected text==%%💬 comment%% (plain Obsidian highlight + comment markup).
// ---------------------------------------------------------------------------------------------
const MS_VIEW = 'writing-den-manuscript';
const MS_LINK = /^\s*[-*]\s*\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]\s*$/;
const MS_FM = /^---\n[\s\S]*?\n---\n?/;
const msCmt = () => /==([^=\n][\s\S]*?)==%%💬 ([\s\S]*?)%%/g;
function parseManuscript(text) {
  const lines = String(text).split('\n');
  const m = { pre: [], items: [], extra: [] };
  let i = 0;
  if (lines[0] === '---') { let j = 1; while (j < lines.length && lines[j] !== '---') j++; if (j < lines.length) { m.pre = lines.slice(0, j + 1); i = j + 1; } }
  for (; i < lines.length; i++) { const k = MS_LINK.exec(lines[i]); if (k) m.items.push(k[1].trim()); else m.extra.push(lines[i]); }
  while (m.extra.length && !m.extra[0].trim()) m.extra.shift();
  m.extra = trimEnd(m.extra);
  return m;
}
function serializeManuscript(m) {
  const blocks = [];
  if (m.pre.length) blocks.push(m.pre.join('\n'));
  if (m.items.length) blocks.push(m.items.map((x) => '- [[' + x + ']]').join('\n'));
  if (m.extra.length) blocks.push(m.extra.join('\n'));
  return blocks.join('\n\n') + '\n';
}
class MsAddModal extends Modal {
  constructor(app, files, onDone) { super(app); this.files = files; this.onDone = onDone; this.picked = new Set(); }
  onOpen() {
    const c = this.contentEl; c.empty(); this.titleEl.setText('Add existing files');
    c.createDiv({ cls: 'wr-ms-sub', text: 'Adding to this manuscript' });
    const q = c.createEl('input', { type: 'text', placeholder: 'Search files to add…', cls: 'wr-ms-q' });
    const saRow = c.createEl('label', { cls: 'wr-ms-prow' });
    const sab = saRow.createEl('input', { type: 'checkbox' });
    saRow.createDiv({ text: 'Select all', cls: 'wr-ms-pn' });
    const list = c.createDiv({ cls: 'wr-ms-pick' });
    const foot = c.createDiv({ cls: 'modal-button-container' });
    const cancel = foot.createEl('button', { text: 'Cancel' }); cancel.addEventListener('click', () => this.close());
    const ok = foot.createEl('button', { text: 'Add files', cls: 'mod-cta' });
    ok.addEventListener('click', () => { const out = this.files.filter((f) => this.picked.has(f.path)); this.close(); if (out.length) this.onDone(out); });
    const setOkLabel = () => ok.setText(this.picked.size ? 'Add ' + this.picked.size + ' file' + (this.picked.size > 1 ? 's' : '') : 'Add files');
    sab.addEventListener('change', () => {
      const t = q.value.trim().toLowerCase();
      for (const f of this.files.filter((x) => !t || x.basename.toLowerCase().includes(t))) { if (sab.checked) this.picked.add(f.path); else this.picked.delete(f.path); }
      setOkLabel(); draw();
    });
    const draw = () => {
      list.empty(); const t = q.value.trim().toLowerCase();
      const shown = this.files.filter((f) => !t || f.basename.toLowerCase().includes(t));
      sab.checked = shown.length > 0 && shown.every((f) => this.picked.has(f.path));
      if (!shown.length) list.createDiv({ cls: 'wr-og-empty', text: this.files.length ? 'No match' : 'No other files in this project.' });
      for (const f of shown) {
        const row = list.createEl('label', { cls: 'wr-ms-prow' });
        const cb = row.createEl('input', { type: 'checkbox' }); cb.checked = this.picked.has(f.path);
        cb.addEventListener('change', () => { if (cb.checked) this.picked.add(f.path); else this.picked.delete(f.path); ok.setText(this.picked.size ? 'Add ' + this.picked.size + ' file' + (this.picked.size > 1 ? 's' : '') : 'Add files'); });
        const tx = row.createDiv(); tx.createDiv({ text: f.basename, cls: 'wr-ms-pn' }); tx.createDiv({ text: f.parent ? f.parent.name : '', cls: 'wr-ms-pf' });
      }
    };
    q.addEventListener('input', draw); draw(); q.focus();
  }
}
class MsCommentModal extends Modal {
  constructor(app, quote, onDone) { super(app); this.quote = quote; this.onDone = onDone; }
  onOpen() {
    const c = this.contentEl; c.empty(); this.titleEl.setText('Add comment');
    c.createDiv({ cls: 'wr-ms-cm-q', text: this.quote.length > 140 ? this.quote.slice(0, 140) + '…' : this.quote });
    const ta = c.createEl('textarea', { cls: 'wr-ms-cm-new', attr: { rows: '7', placeholder: 'Write your comment…', dir: 'auto' } });
    const foot = c.createDiv({ cls: 'modal-button-container' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const ok = foot.createEl('button', { text: 'Comment', cls: 'mod-cta' });
    const go = () => { const v = ta.value; this.close(); this.onDone(v); };
    ok.addEventListener('click', go);
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } });
    window.setTimeout(() => ta.focus(), 30);
  }
}
class ManuscriptView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.filePath = null; this.file = null; this.model = null; this.last = ''; this.chs = []; this.showOutline = true; this.showComments = false; }
  getViewType() { return MS_VIEW; }
  getDisplayText() { return this.file ? this.file.basename : 'Manuscript'; }
  getIcon() { return 'book-open'; }
  getState() { return { file: this.filePath }; }
  async setState(state, result) {
    if (state && state.file) { this.filePath = state.file; await this.load(); }
    await super.setState(state, result);
  }
  async onOpen() {
    this.contentEl.addClass('wr-ms-view');
    this.registerEvent(this.app.vault.on('modify', (f) => {
      window.clearTimeout(this._t);
      this._t = window.setTimeout(() => this.external(f), 400);
    }));
    this.registerEvent(this.app.vault.on('delete', (f) => { if (this.file && f === this.file) this.leaf.detach(); }));
    this.registerEvent(this.app.vault.on('rename', (f) => { if (this.file && f === this.file) { this.filePath = f.path; if (this.leaf.updateHeader) this.leaf.updateHeader(); } }));
    document.addEventListener('mousedown', this._hide = (e) => { if (this.tip && !this.tip.contains(e.target)) this.hideTip(); });
    if (this.filePath && !this.model) await this.load();
  }
  async onClose() { window.clearTimeout(this._t); document.removeEventListener('mousedown', this._hide); this.hideTip(); for (const ch of this.chs) { window.clearTimeout(ch.timer); } }
  async external(f) {
    if (!this.file) return;
    const a = document.activeElement, typing = a && this.contentEl.contains(a) && /INPUT|TEXTAREA/.test(a.tagName);
    { const of = this.outlineFile(); if (of && f === of) { if (!typing) this.load(); return; } }
    if (f === this.file) { const t = await this.app.vault.read(f); if (t !== this.last && !typing) this.load(); return; }
    const ch = this.chs.find((x) => x.file === f); if (!ch) return;
    const t = await this.app.vault.read(f);
    if (t === ch.last || a === ch.ta) return;
    ch.last = t; ch.body = t.replace(MS_FM, ''); ch.ta.value = ch.body; this.fit(ch.ta); this.refreshCounts();
  }
  async load() {
    const f = this.app.vault.getAbstractFileByPath(this.filePath || '');
    if (!f || f.children) { this.contentEl.empty(); this.contentEl.createDiv({ cls: 'wr-og-empty', text: 'This manuscript note no longer exists.' }); return; }
    this.file = f; this.last = await this.app.vault.read(f); this.model = parseManuscript(this.last);
    const olf = this.outlineFile();
    if (olf) this.model.items = this.outlineNames(olf, await this.app.vault.read(olf));
    this.chs = [];
    for (const name of this.model.items) {
      const cf = this.app.metadataCache.getFirstLinkpathDest(name, f.path);
      if (!cf || cf.extension !== 'md') { this.chs.push({ name, file: null, body: '', last: '' }); continue; }
      const t = await this.app.vault.read(cf);
      this.chs.push({ name, file: cf, body: t.replace(MS_FM, ''), last: t });
    }
    if (this.leaf.updateHeader) this.leaf.updateHeader();
    this.render();
  }
  commit(redraw) {
    const run = () => this._commit(redraw);
    const p = (this._wq || Promise.resolve()).then(run, run);
    this._wq = p.catch(() => {});
    return p;
  }
  async _commit(redraw) {
    const prev = this.last, out = serializeManuscript(this.model); if (out === prev) return;
    if (!(await writeIfUnchanged(this.app.vault, this.file, prev, out))) { new Notice('This note changed elsewhere, so your last edit was not saved. Reloaded from disk.'); await this.load(); return; }
    this.last = out;
    if (this.outlineFile()) await this.pushOrderToOutline();
    if (redraw) await this.load();
  }
  // The project's outline (the source of truth for chapter order), or null.
  outlineFile() { const folder = this.plugin.projectFolder(this.file) || this.file.parent; return this.plugin.findOutlines(folder)[0] || null; }
  // Chapter names the outline lists, in outline order.
  outlineNames(ol, text) {
    const names = [];
    for (const a of parseOutline(text).acts) for (const ch of a.chapters) {
      if (!ch.link) continue;
      const f = this.app.metadataCache.getFirstLinkpathDest(ch.link.target, ol.path);
      if (!(f instanceof TFile) || f.extension !== 'md') continue;
      const n = this.linkFor(f); if (!names.includes(n)) names.push(n);
    }
    return names;
  }
  // Put the manuscript's order into the outline: chapters already in the outline keep their slots and
  // take the manuscript's order; chapters the outline does not have yet are added at the end.
  async pushOrderToOutline() {
    const ol = this.outlineFile(); if (!ol) return;
    const members = this.model.items.slice();
    await this.app.vault.process(ol, (t) => {
      const m = parseOutline(t), slots = [], seen = new Set();
      for (const a of m.acts) a.chapters.forEach((ch, ci) => {
        if (!ch.link) return;
        const f = this.app.metadataCache.getFirstLinkpathDest(ch.link.target, ol.path);
        const n = f instanceof TFile ? this.linkFor(f) : ch.link.target;
        if (!members.includes(n) || seen.has(n)) return;
        seen.add(n); slots.push({ a, ci, n, ch });
      });
      const byName = new Map(slots.map((x) => [x.n, x.ch]));
      const seq = members.filter((n) => byName.has(n)).map((n) => byName.get(n));
      slots.forEach((x, k) => { x.a.chapters[x.ci] = seq[k]; });
      const missing = members.filter((n) => !seen.has(n));
      if (missing.length) {
        let last = m.acts[m.acts.length - 1];
        if (!last) { last = { raw: null, title: '', notes: [], chapters: [], implicit: true }; m.acts.push(last); }
        for (const n of missing) last.chapters.push(makeChapter('## [[' + n + ']]', '[[' + n + ']]'));
      }
      return serializeOutline(m);
    });
    await this.plugin.syncOutlineOrder(ol);
  }
  linkFor(f) { const d = this.app.metadataCache.getFirstLinkpathDest(f.basename, ''); return d === f ? f.basename : f.path.replace(/\.md$/, ''); }
  candidates() {
    const folder = this.plugin.projectFolder(this.file) || this.file.parent, out = [], have = new Set(this.chs.filter((c) => c.file).map((c) => c.file.path));
    const skip = new Set(['wiki', 'outline', 'cards', 'manuscript', 'order', 'project']);
    const walk = (fo) => { for (const c of fo.children) { if (c.children) { if (!c.name.startsWith('.')) walk(c); } else if (c.extension === 'md' && !c.name.startsWith('_') && !have.has(c.path)) { const fm = (this.app.metadataCache.getFileCache(c) || {}).frontmatter; if (!(fm && skip.has(fm.type))) out.push(c); } } };
    walk(folder); return out;
  }
  addExisting() { new MsAddModal(this.app, this.candidates(), async (fs) => { for (const f of fs) this.model.items.push(this.linkFor(f)); await this.commit(true); }).open(); }
  async addNew() {
    const proj = this.plugin.projectFolder(this.file), folder = proj ? await this.plugin.newChapterFolder(proj) : this.file.parent;
    new NewFileModal(this.app, folder, async (o) => { const f = await this.plugin.createKindFile(folder, o); if (f) { this.model.items.push(this.linkFor(f)); await this.commit(true); } }, 'text', true).open();
  }
  btn(parent, icon, text, title, cb) {
    const b = parent.createEl('button', { cls: 'wr-og-btn', attr: { 'aria-label': title || text } });
    setIcon(b.createSpan({ cls: 'wr-og-bi' }), icon);
    if (text) b.createSpan({ text });
    b.addEventListener('click', cb); return b;
  }
  fit(ta) { this.paintCites(ta); ta.style.removeProperty('height'); ta.style.height = ta.scrollHeight + 'px'; }
  // Citations in a chapter box: a layer behind the see-through text box draws the text with [@key] tags coloured.
  paintCites(ta) {
    const back = ta._back;
    if (!back) return;
    const v = ta.value, ranges = this.plugin.settings.cite.on ? this.plugin.citeRanges(v) : [];
    ta.toggleClass('wr-ms-ta-painted', ranges.length > 0);
    back.empty();
    if (!ranges.length) return;
    let at = 0;
    for (const r of ranges) {
      if (r.from > at) back.appendText(v.slice(at, r.from));
      const sp = back.createSpan({ cls: r.cls, text: v.slice(r.from, r.to) });
      for (const k of Object.keys(r.attrs)) sp.setAttribute(k, r.attrs[k]);
      at = r.to;
    }
    back.appendText(v.slice(at) + '\n');
  }
  comments() { const out = []; this.chs.forEach((ch, i) => { let m; const re = msCmt(); let n = 0; while ((m = re.exec(ch.body))) out.push({ ch, i, n: n++, sel: m[1], text: m[2] }); }); return out; }
  refreshCounts() {
    let total = 0;
    this.chs.forEach((ch, i) => { const w = ch.file ? this.plugin.countWords(ch.body) : 0; total += w; if (ch.wEl) ch.wEl.setText(fmtN(w) + ' words'); if (ch.oEl) ch.oEl.setText(fmtN(w)); });
    if (this.foot) this.foot.setText(fmtN(total) + ' words');
  }
  render() {
    const c = this.contentEl, m = this.model; if (!m) return;
    this.hideTip();
    const st = (c.querySelector('.wr-ms-wrap') || {}).scrollTop || 0;
    c.empty();
    const bar = c.createDiv({ cls: 'wr-og-bar wr-cs-bar' });
    this.btn(bar, 'chevron-left', this.plugin.backLabel(((this.plugin.projectFolder(this.file) || {}).path || '')), 'Back to the project', () => this.plugin.goProject(this.plugin.leafOf(c), ((this.plugin.projectFolder(this.file) || {}).path || '')));
    const pfold = this.plugin.projectFolder(this.file) || this.file.parent, all = this.plugin.findManuscripts(pfold);
    if (all.length > 1) {
      const sw = bar.createEl('select', { cls: 'dropdown wr-ms-sw' });
      for (const f of all) { const o = sw.createEl('option', { text: f.basename, value: f.path }); if (f === this.file) o.selected = true; }
      sw.addEventListener('change', async () => { this.filePath = sw.value; await this.load(); this.app.workspace.requestSaveLayout(); });
      bar.createDiv({ cls: 'wr-cs-sp' });
    } else bar.createDiv({ cls: 'wr-cs-title', text: this.file.basename });
    this.btn(bar, 'book-plus', 'New manuscript', 'Create another manuscript in this project', () => new NewFileModal(this.app, pfold, async (o) => { const f = await this.plugin.createKindFile(pfold, o); if (f) await this.plugin.openManuscript(f); }, 'manuscript', true).open());
    this.btn(bar, 'list', '', 'Show or hide the outline', () => { this.showOutline = !this.showOutline; this.render(); });
    this.btn(bar, 'file-plus', '', 'Add existing file', () => this.addExisting());
    this.btn(bar, 'plus', 'New file', 'Create a new file in this manuscript', () => this.addNew());
    // Citations: one menu, shown once Zotero has been connected or in an academic project (other writers never see it).
    const pfm0 = (this.app.metadataCache.getFileCache(this.plugin.citeProjectFile(this.file) || this.file) || {}).frontmatter || {};
    if ((this.plugin.zot && this.plugin.zot.loaded) || pfm0.kind === 'academic') {
      const pfile = this.plugin.citeProjectFile(this.file), st = this.plugin.citeStyleFor(this.file);
      const sname = (CITE_STYLES.find((x) => x[0] === st) || [])[1] || st;
      this.btn(bar, 'quote', 'References', 'Citations: insert one, reference style (' + sname + '), reload the sources', (e) => {
        const mn = new Menu();
        if (!this.preview) mn.addItem((it) => it.setTitle('Insert citation…').setIcon('quote').onClick(() => this.plugin.openCite()));
        mn.addItem((it) => it.setTitle('Reference style: ' + sname + '…').setIcon('library').onClick(() => new CiteStyleModal(this.app, this.plugin, pfile, () => window.setTimeout(() => this.render(), 300)).open()));
        mn.addItem((it) => it.setTitle('Reload the sources').setIcon('refresh-cw').onClick(async () => {
          await this.plugin.citeReload();
          if (this.preview) this.render();
        }));
        if (e instanceof MouseEvent) mn.showAtMouseEvent(e); else mn.showAtPosition({ x: 100, y: 100 });
      });
    }
    this.btn(bar, this.preview ? 'pencil' : 'eye', this.preview ? 'Edit' : 'Preview', this.preview ? 'Back to editing' : 'See the manuscript as it will export: citations formatted, reference list at the end', () => { this.preview = !this.preview; this.render(); });
    this.btn(bar, 'download', 'Export', 'Export this manuscript (Word, PDF, ePub, Markdown, text)', async () => {
      for (const ch of this.chs) { window.clearTimeout(ch.timer); await this.saveChapter(ch); }
      await this.plugin.openCompile(pfold, await this.plugin.msCollect(this.file));
    });
    this.btn(bar, 'file-text', '', 'Open the note as text', () => this.plugin.openRaw(this.file));
    if (this.preview) { void this.drawPreview(c); return; }
    const cmts = this.comments();
    if (!this.chs.length) {
      const es = c.createDiv({ cls: 'wr-ol-empty' });
      setIcon(es.createDiv({ cls: 'wr-ol-empty-ic' }), 'book-open');
      es.createDiv({ cls: 'wr-ol-empty-t', text: 'Start your manuscript' });
      es.createDiv({ cls: 'wr-ol-empty-s', text: 'Gather chapters into one continuous page you can read and write in.' });
      const row = es.createDiv({ cls: 'wr-ms-btns' });
      this.btn(row, 'file-plus', 'Add existing file', '', () => this.addExisting());
      this.btn(row, 'plus', 'Create new file', '', () => this.addNew());
      return;
    }
    const lay = c.createDiv({ cls: 'wr-ms-layout' });
    if (this.showOutline) {
      const side = lay.createDiv({ cls: 'wr-ms-outline' });
      const oh = side.createDiv({ cls: 'wr-ms-ch-h' });
      oh.createSpan({ text: 'OUTLINE' }); oh.createSpan({ cls: 'wr-ms-ol-w', text: String(this.chs.length) });
      const ox = oh.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Fold outline' } }); setIcon(ox, 'panel-left-close');
      ox.addEventListener('click', () => { this.showOutline = false; this.render(); });
      this.chs.forEach((ch, i) => {
        const r = side.createDiv({ cls: 'wr-ms-ol-i' + (ch.file ? '' : ' is-missing') });
        r.draggable = true; setIcon(r.createSpan({ cls: 'wr-ms-ol-g' }), 'grip-vertical');
        r.createSpan({ cls: 'wr-ms-ol-t', text: ch.file ? ch.file.basename : ch.name + ' (missing)' });
        r.addEventListener('dragstart', (e) => { this.drag = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.textContent); window.setTimeout(() => r.addClass('is-dragging'), 0); });
        r.addEventListener('dragend', () => { this.drag = null; r.removeClass('is-dragging'); this.contentEl.querySelectorAll('.is-drop-before, .is-drop-after').forEach((x) => x.removeClasses(['is-drop-before', 'is-drop-after'])); });
        r.addEventListener('click', () => { const el = c.querySelector('.wr-ms-ch[data-i="' + i + '"]'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
      });
      const clear = () => side.querySelectorAll('.is-drop-before, .is-drop-after').forEach((x) => x.removeClasses(['is-drop-before', 'is-drop-after']));
      const slot = (y) => { const rows = Array.from(side.querySelectorAll('.wr-ms-ol-i')); let to = 0; rows.forEach((r) => { const b = r.getBoundingClientRect(); if (y > b.top + b.height / 2) to++; }); return { rows, to }; };
      side.addEventListener('dragover', (e) => {
        if (this.drag == null) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; clear();
        const { rows, to } = slot(e.clientY); if (!rows.length) return;
        if (to < rows.length) rows[to].addClass('is-drop-before'); else rows[rows.length - 1].addClass('is-drop-after');
      });
      side.addEventListener('drop', async (e) => {
        if (this.drag == null) return; e.preventDefault(); clear();
        const from = this.drag; this.drag = null;
        let { to } = slot(e.clientY); const a = this.model.items;
        try { const [x] = a.splice(from, 1); if (from < to) to--; a.splice(to, 0, x); await this.commit(true); } catch (err) { console.error(err); new Notice('Could not reorder: ' + err.message); }
      });
    }
    else {
      const ob = lay.createEl('button', { cls: 'wr-ms-obadge', attr: { 'aria-label': 'Show outline' } });
      setIcon(ob.createSpan(), 'list'); ob.createSpan({ text: 'Outline' }); setIcon(ob.createSpan(), 'chevron-right');
      ob.addEventListener('click', () => { this.showOutline = true; this.render(); });
    }
    const wrap = lay.createDiv({ cls: 'wr-ms-wrap' });
    this.chs.forEach((ch, i) => this.drawChapter(wrap, ch, i));
    if (this.showComments) {
      const pn = lay.createDiv({ cls: 'wr-ms-comments' });
      const h = pn.createDiv({ cls: 'wr-ms-ch-h' });
      h.createSpan({ text: 'COMMENTS' }); h.createSpan({ cls: 'wr-ms-ol-w', text: String(cmts.length) });
      const x = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Fold comments' } }); setIcon(x, 'panel-right-close');
      x.addEventListener('click', () => { this.showComments = false; this.render(); });
      if (!cmts.length) pn.createDiv({ cls: 'wr-cs-hint', text: 'Select text in a chapter and choose Comment.' });
      for (const cm of cmts) this.drawComment(pn, cm);
    } else if (cmts.length) {
      const b = lay.createEl('button', { cls: 'wr-ms-badge', attr: { 'aria-label': 'Show comments' } });
      setIcon(b.createSpan(), 'message-square'); b.createSpan({ cls: 'wr-ms-badge-n', text: String(cmts.length) });
      b.addEventListener('click', () => { this.showComments = true; this.render(); });
    }
    this.foot = c.createDiv({ cls: 'wr-cs-foot' });
    this.refreshCounts();
    wrap.scrollTop = st;
    for (const ch of this.chs) if (ch.ta) this.fit(ch.ta);
  }
  drawChapter(wrap, ch, i) {
    const box = wrap.createDiv({ cls: 'wr-ms-ch', attr: { 'data-i': String(i) } });
    const h = box.createDiv({ cls: 'wr-ms-chh' });
    h.createDiv({ cls: 'wr-ms-cht', text: ch.file ? ch.file.basename : ch.name });
    ch.wEl = h.createSpan({ cls: 'wr-ms-ol-w' });
    const more = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'More' } }); setIcon(more, 'more-horizontal');
    more.addEventListener('click', (e) => {
      const mn = new Menu();
      if (ch.file) mn.addItem((it) => it.setTitle('Open note').setIcon('file-text').onClick(() => this.app.workspace.getLeaf('tab').openFile(ch.file)));
      if (i > 0) mn.addItem((it) => it.setTitle('Move up').setIcon('arrow-up').onClick(async () => { const a = this.model.items; [a[i - 1], a[i]] = [a[i], a[i - 1]]; await this.commit(true); }));
      if (i < this.chs.length - 1) mn.addItem((it) => it.setTitle('Move down').setIcon('arrow-down').onClick(async () => { const a = this.model.items; [a[i + 1], a[i]] = [a[i], a[i + 1]]; await this.commit(true); }));
      mn.addItem((it) => it.setTitle('Remove from manuscript').setIcon('trash').onClick(async () => { if (this.outlineFile()) { new Notice('This manuscript follows the outline. Remove the chapter from the outline instead.'); return; } this.model.items.splice(i, 1); await this.commit(true); }));
      mn.showAtMouseEvent(e);
    });
    if (!ch.file) { box.createDiv({ cls: 'wr-cs-hint', text: 'This link has no file.' }); return; }
    const tw = box.createDiv({ cls: 'wr-ms-tawrap' });
    const back = tw.createDiv({ cls: 'wr-ms-back', attr: { dir: 'auto', 'aria-hidden': 'true' } });
    const ta = tw.createEl('textarea', { cls: 'wr-ms-ta', attr: { dir: 'auto', placeholder: 'Start writing…', spellcheck: 'true' } });
    ta.value = ch.body; ch.ta = ta; ta._back = back;
    this.paintCites(ta);
    // The text box sits on top of the coloured layer, so find the citation under the mouse by position.
    ta.addEventListener('mousemove', (e) => {
      if (!ta.hasClass('wr-ms-ta-painted')) return;
      const hit = Array.from(back.querySelectorAll('.wr-cite-key')).find((sp) => Array.from(sp.getClientRects()).some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom));
      this.plugin.citeHoverAt(hit || null);
    });
    ta.addEventListener('mouseleave', () => this.plugin.citeHoverAt(null));
    ta.addEventListener('focus', () => { this.lastTa = ta; });
    ta.addEventListener('input', () => { ch.body = ta.value; this.fit(ta); window.clearTimeout(ch.timer); ch.timer = window.setTimeout(() => this.saveChapter(ch), 600); this.refreshCounts(); });
    ta.addEventListener('blur', () => { window.clearTimeout(ch.timer); this.saveChapter(ch); });
    ta.addEventListener('mouseup', (e) => this.maybeTip(ch, ta, e));
    ta.addEventListener('keyup', (e) => { if (e.shiftKey) this.maybeTip(ch, ta, null); });
  }
  // Preview: the whole manuscript as it will export (citations formatted, reference list at the end), read-only.
  // A click on a chapter goes back to editing it.
  async drawPreview(c) {
    const wrap = c.createDiv({ cls: 'wr-ms-wrap wr-ms-preview' });
    const page = wrap.createDiv({ cls: 'wr-ms-pv-page' });
    page.createDiv({ cls: 'wr-cs-hint', text: 'Preparing the preview…' });
    const chs = this.chs.filter((ch) => ch.file);
    for (const ch of chs) { window.clearTimeout(ch.timer); await this.saveChapter(ch); }
    const style = this.plugin.citeStyleFor(this.file);
    let cb = null;
    const notes = [], bodies = chs.map((ch) => exFootnotes(ch.body, notes));
    try { cb = this.plugin.settings.cite.on !== false ? await this.plugin.citeBook(bodies, style, { notes }) : null; } catch (e) { console.error('Writer’s Den preview', e); }
    if (!this.preview || !page.isConnected) return;
    page.empty();
    const book = exBook(chs.map((ch, i) => ({ name: ch.file.basename, text: cb ? cb.texts[i] : bodies[i] })), { title: this.file.basename, titlePage: false });
    book.notes = notes;
    const fc = exFnCtx(book);
    const refs = this.plugin.citeRefsChapter(cb, style, book.rtl);
    if (refs) book.chapters.push(refs);
    page.setAttribute('dir', book.rtl ? 'rtl' : 'ltr');
    const note = this.plugin.citeBookNote(cb);
    if (note) page.createDiv({ cls: 'wr-ms-pv-note', text: note });
    book.chapters.forEach((bc, i) => {
      const sec = page.createDiv({ cls: 'wr-ms-pv-ch' + (bc.refs ? ' is-refs' : '') });
      sec.createEl('h1', { text: bc.title, attr: { dir: exIsRtl(bc.title) ? 'rtl' : 'ltr' } });
      sec.appendChild(sanitizeHTMLToDom(exBlocksHtml(bc.blocks, fc) + exNotesHtml(fc)));
      if (bc.refs || i >= chs.length) return;
      sec.setAttribute('aria-label', 'Click to edit this chapter');
      sec.addEventListener('click', () => {
        this.preview = false; this.render();
        const idx = this.chs.indexOf(chs[i]);
        const el = this.contentEl.querySelector('.wr-ms-ch[data-i="' + idx + '"]');
        if (el) el.scrollIntoView({ block: 'start' });
      });
    });
    if (!book.chapters.length) page.createDiv({ cls: 'wr-cs-hint', text: 'This manuscript has no chapters yet.' });
  }
  async saveChapter(ch) {
    if (!ch.file) return;
    await this.app.vault.process(ch.file, (t) => { const m = MS_FM.exec(t); const out = (m ? m[0] : '') + ch.body; ch.last = out; return out; });
  }
  hideTip() { if (this.tip) { this.tip.remove(); this.tip = null; } }
  maybeTip(ch, ta, e) {
    window.setTimeout(() => {
      const a = ta.selectionStart, b = ta.selectionEnd;
      if (a === b) { this.hideTip(); return; }
      this.hideTip();
      const tip = document.body.createDiv({ cls: 'wr-ms-tip' }); this.tip = tip;
      const r = ta.getBoundingClientRect();
      tip.style.left = Math.max(8, (e ? e.clientX : r.left + 40) - 90) + 'px';
      tip.style.top = Math.max(8, (e ? e.clientY : r.top + 40) - 52) + 'px';
      tip.addEventListener('mousedown', (ev) => ev.preventDefault());
      const mk = (icon, text, fn) => { const bt = tip.createEl('button', { cls: 'wr-ms-tipb' }); setIcon(bt.createSpan(), icon); bt.createSpan({ text }); bt.addEventListener('click', fn); };
      mk('sticky-note', 'Notepad', () => { const sel = ta.value.slice(a, b); this.hideTip(); this.plugin.sendToNotepad(sel); });
      mk('message-square', 'Comment', () => {
        const sel = ta.value.slice(a, b); this.hideTip();
        new MsCommentModal(this.app, sel, (v) => {
          const text = v.replace(/%%/g, '').replace(/\n+/g, ' ').trim(); if (!text) return;
          ch.body = ta.value.slice(0, a) + '==' + sel.replace(/==/g, '') + '==%%💬 ' + text + '%%' + ta.value.slice(b);
          ta.value = ch.body; this.saveChapter(ch).then(() => { this.showComments = true; this.render(); });
        }).open();
      });
    }, 0);
  }
  editComment(ch, n, fn) {
    let k = 0; ch.body = ch.body.replace(msCmt(), (all, sel, c) => (k++ === n ? fn(sel, c) : all));
    if (ch.ta) { ch.ta.value = ch.body; this.paintCites(ch.ta); }
    return this.saveChapter(ch);
  }
  drawComment(pn, cm) {
    const card = pn.createDiv({ cls: 'wr-ms-cm' });
    card.createDiv({ cls: 'wr-ms-cm-ch', text: cm.ch.file.basename });
    const q = card.createDiv({ cls: 'wr-ms-cm-q', text: cm.sel.length > 90 ? cm.sel.slice(0, 90) + '…' : cm.sel });
    q.addEventListener('click', () => { const el = this.contentEl.querySelector('.wr-ms-ch[data-i="' + cm.i + '"]'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    const ta = card.createEl('textarea', { cls: 'wr-ms-cm-t', attr: { dir: 'auto' } }); ta.value = cm.text; window.setTimeout(() => this.fit(ta), 0);
    ta.addEventListener('input', () => this.fit(ta));
    ta.addEventListener('blur', () => { const v = ta.value.replace(/%%/g, '').replace(/\n+/g, ' ').trim(); if (v !== cm.text) this.editComment(cm.ch, cm.n, (sel) => '==' + sel + '==%%💬 ' + v + '%%'); });
    const del = card.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Delete comment' } }); setIcon(del, 'trash-2');
    del.addEventListener('click', async () => { await this.editComment(cm.ch, cm.n, (sel) => sel); this.render(); });
  }
}

class OutlineView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.ui = null; }
  getViewType() { return OL_VIEW; }
  getDisplayText() { return 'Outline'; }
  getIcon() { return 'list-tree'; }
  async onOpen() {
    this.contentEl.addClass('wr-og-view');
    this.ui = new OutlineUI(this.plugin, this.contentEl);
    const later = (f) => {
      if (f && f.name && f.name.startsWith('_')) return;
      window.clearTimeout(this._t);
      this._t = window.setTimeout(() => { if (this.ui && !this.contentEl.querySelector('textarea')) this.ui.draw(); }, 500);
    };
    this.registerEvent(this.app.vault.on('modify', later));
    this.registerEvent(this.app.vault.on('create', later));
    this.registerEvent(this.app.vault.on('delete', later));
    this.registerEvent(this.app.vault.on('rename', later));
    this.registerEvent(this.app.metadataCache.on('changed', later));
    await this.ui.draw();
  }
  async onClose() { window.clearTimeout(this._t); this.ui = null; }
}

// ---------------------------------------------------------------------------------------------
// Prose check (Hemingway-app style, not the Hemingway lock mode): highlights long sentences, and in
// English also adverbs, passive voice and weak filler words. Doubled words work in any language.
// Hebrew gets long-sentence and doubled-word checks only. Nothing is written into the note.
// ---------------------------------------------------------------------------------------------
const PR_WORD = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
const PR_ABBR = /^(dr|mr|mrs|ms|prof|st|vs|etc|e\.g|i\.e|no|fig|cf|approx)\.?$/i;
const PR_NOT_ADV = new Set(['only', 'family', 'early', 'likely', 'lovely', 'friendly', 'silly', 'ugly', 'holy', 'reply', 'supply', 'apply', 'july', 'italy', 'belly', 'jelly', 'bully', 'fly', 'ally', 'rally', 'lily', 'assembly', 'anomaly', 'monopoly', 'ably', 'lonely', 'lively', 'deadly', 'daily', 'weekly', 'monthly', 'yearly', 'curly', 'chilly', 'jolly', 'wily', 'oily', 'sly', 'rely', 'imply', 'multiply', 'comply', 'butterfly', 'dragonfly', 'bubbly', 'melancholy', 'folly', 'ply', 'underlying', 'hilly', 'surly', 'grisly', 'gnarly', 'smelly', 'scaly', 'prickly']);
const PR_FILLER = new Set(['just', 'really', 'very', 'quite', 'rather', 'actually', 'basically', 'literally', 'somewhat', 'perhaps', 'maybe', 'simply', 'definitely', 'totally', 'certainly', 'probably', 'merely', 'practically', 'virtually', 'seemed', 'seems', 'seem']);
const PR_IRREG = 'done|made|seen|given|taken|written|known|shown|found|held|told|kept|left|lost|set|put|built|sent|thought|brought|bought|caught|taught|begun|chosen|broken|spoken|stolen|driven|eaten|fallen|forgotten|gotten|hidden|ridden|risen|sung|swum|thrown|worn|won|heard|felt|read|said|paid|sold|understood|become|come|run|hit|cut|shut|torn|drawn|grown|flown|blown';
const PR_PASSIVE = new RegExp('\\b(?:am|is|are|was|were|be|been|being)\\s+(?:\\w+ly\\s+)?(?:\\w+ed|' + PR_IRREG + ')\\b', 'gi');
const PR_DUP = /(?<![\p{L}])([\p{L}]{2,})(\s+)\1(?![\p{L}])/giu;

class ProseLegend extends Modal {
  onOpen() {
    const c = this.contentEl;
    c.createEl('h3', { text: 'Prose check: what the colors mean' });
    const g = c.createDiv({ cls: 'wr-pr-legend' });
    const rows = [
      ['wr-pr-long', 'Long sentence', 'Yellow background: 20 or more words. Consider splitting it.'],
      ['wr-pr-vlong', 'Very long sentence', 'Red background: 30 or more words. Hard to follow.'],
      ['wr-pr-adv', 'Adverb', 'Blue: a word ending in -ly (English). Often a stronger verb does the job.'],
      ['wr-pr-pas', 'Passive voice', 'Green: "was written", "is done" (English). Active is usually livelier.'],
      ['wr-pr-fill', 'Filler word', 'Gray with a dotted underline: really, very, quite, just... (English).'],
      ['wr-pr-dup', 'Doubled word', 'Purple wavy underline: the same word twice in a row, like "the the" (any language).'],
    ];
    for (const [cls, name, desc] of rows) { g.createSpan({ cls: 'wr-pr-sw ' + cls, text: name }); g.createSpan({ text: desc }); }
    c.createEl('p', { cls: 'wr-np-hint', text: 'Colors can overlap, for example an adverb inside a long sentence. A red wavy line is Obsidian\'s spellchecker; the purple wavy line is a doubled word. Hebrew gets only long sentences and doubled words. Nothing is saved into your notes.' });
  }
  onClose() { this.contentEl.empty(); }
}

function proseSentences(text) {
  const out = []; let start = 0;
  const re = /[.!?…]+["'”’)\]]*(?=\s|$)/g; let m;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    const tok = (/(\S+)$/.exec(text.slice(start, m.index)) || [])[1] || '';
    if (m[0][0] === '.' && m[0].length === 1 && PR_ABBR.test(tok + '.')) continue;
    const nx = text.slice(end).trimStart()[0];
    if (m[0][0] === '.' && nx && /[a-z]/.test(nx)) continue;
    out.push([start, end]); start = end;
  }
  if (text.slice(start).trim()) out.push([start, text.length]);
  return out;
}
function proseLine(text, off, ps, out) {
  const t = text.trimStart();
  if (!t || /^(#|```|\||>|---|===)/.test(t)) return;
  for (const [a, b] of proseSentences(text)) {
    const s = text.slice(a, b), lead = s.length - s.trimStart().length, body = s.trim();
    if (!body) continue;
    const from = off + a + lead, words = (body.match(PR_WORD) || []).length;
    if (ps.long) { if (words >= ps.vlong) out.push({ from, to: from + body.length, cls: 'wr-pr-vlong' }); else if (words >= ps.longN) out.push({ from, to: from + body.length, cls: 'wr-pr-long' }); }
    let m;
    if (ps.dup) { PR_DUP.lastIndex = 0; while ((m = PR_DUP.exec(body))) out.push({ from: from + m.index, to: from + m.index + m[0].length, cls: 'wr-pr-dup' }); }
    if (/[֐-׿]/.test(body)) continue;
    if (ps.adv) { const re = /\b([a-z]+ly)\b/gi; while ((m = re.exec(body))) if (!PR_NOT_ADV.has(m[1].toLowerCase()) && m[1].length > 4) out.push({ from: from + m.index, to: from + m.index + m[0].length, cls: 'wr-pr-adv' }); }
    if (ps.pas) { PR_PASSIVE.lastIndex = 0; while ((m = PR_PASSIVE.exec(body))) out.push({ from: from + m.index, to: from + m.index + m[0].length, cls: 'wr-pr-pas' }); }
    if (ps.fill) { const re = /\b[a-z]+\b/gi; while ((m = re.exec(body))) if (PR_FILLER.has(m[0].toLowerCase())) out.push({ from: from + m.index, to: from + m.index + m[0].length, cls: 'wr-pr-fill' }); }
  }
}
function syllables(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}
// Reading grade (Flesch-Kincaid) for English text; for Hebrew only the average sentence length.
function proseStats(text, ps) {
  const body = String(text).replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/```[\s\S]*?```/g, ' ').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/[*_`>#]/g, '');
  let sents = 0, words = 0, syl = 0, long = 0, latin = 0, heb = 0;
  for (const line of body.split('\n')) {
    if (!line.trim() || /^\s*\|/.test(line)) continue;
    for (const [a, b] of proseSentences(line)) {
      const ws = line.slice(a, b).match(PR_WORD) || [];
      if (!ws.length) continue;
      sents++; words += ws.length; if (ws.length >= ps.longN) long++;
      for (const w of ws) { if (/[֐-׿]/.test(w)) heb++; else if (/^[a-z'’-]+$/i.test(w)) { latin++; syl += syllables(w); } }
    }
  }
  if (!sents) return null;
  const avg = words / sents;
  const grade = latin > heb && latin ? Math.max(0, 0.39 * avg + 11.8 * (syl / latin) - 15.59) : null;
  return { sents, words, long, avg, grade };
}

// ---------------------------------------------------------------------------------------------
// Wiki underline: names (and aliases) of notes with type: wiki get a soft underline wherever they
// appear in your chapters. Cmd/Ctrl+click opens the wiki page. Hebrew names also match with the
// one- or two-letter prefixes (ו ה ב כ ל מ ש), so "למרה" finds "מרה". Nothing is written into the note.
// ---------------------------------------------------------------------------------------------
const WIKI_PREFIX = '[\\u05D5\\u05D4\\u05D1\\u05DB\\u05DC\\u05DE\\u05E9]{0,2}';
function wikiRegexes(names) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const sorted = names.slice().sort((a, b) => b.length - a.length);
  const heb = sorted.filter((n) => /^[֐-׿]/.test(n)), oth = sorted.filter((n) => !/^[֐-׿]/.test(n));
  const out = [];
  if (oth.length) out.push(new RegExp('(?<![\\p{L}\\p{N}])()(' + oth.map(esc).join('|') + ')(?![\\p{L}\\p{N}])', 'giu'));
  if (heb.length) out.push(new RegExp('(?<![\\p{L}\\p{N}])(' + WIKI_PREFIX + ')(' + heb.map(esc).join('|') + ')(?![\\p{L}\\p{N}])', 'giu'));
  return out;
}
// Every [from, to, matchedText] for the wiki names in a line, skipping [[links]] and `code`.
function wikiMatches(text, regs) {
  const skip = []; let m;
  const sk = /\[\[[^\]]*\]\]|`[^`]*`/g;
  while ((m = sk.exec(text))) skip.push([m.index, m.index + m[0].length]);
  const out = [];
  for (const re of regs) {
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      const from = m.index + m[1].length, to = from + m[2].length;
      if (!skip.some(([a, b]) => from < b && to > a)) out.push([from, to, m[2]]);
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  return out;
}
class WikiMentions extends Modal {
  constructor(app, plugin, file) { super(app); this.plugin = plugin; this.file = file; }
  async onOpen() {
    const c = this.contentEl, p = this.plugin;
    c.createEl('h3', { text: 'Where "' + this.file.basename + '" appears' });
    const names = p.wikiNamesOf(this.file);
    c.createEl('p', { cls: 'wr-np-hint', text: 'Searching for: ' + names.join(', ') });
    const list = c.createDiv({ cls: 'wr-wk-list' });
    list.createDiv({ cls: 'wr-og-empty', text: 'Looking…' });
    const regs = wikiRegexes(names), proj = p.projectFolder(this.file);
    const files = this.app.vault.getMarkdownFiles().filter((f) => f !== this.file && !f.name.startsWith('_') && (!proj || f.path.startsWith(proj.path + '/')));
    const found = [];
    for (const f of files) {
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      if (fm && ['wiki', 'outline', 'cards'].includes(fm.type)) continue;
      const t = (await this.app.vault.cachedRead(f)).replace(/^---\n[\s\S]*?\n---\n?/, '');
      let n = 0, snip = '';
      for (const line of t.split('\n')) for (const [a, b] of wikiMatches(line, regs)) { n++; if (!snip) snip = line.slice(Math.max(0, a - 40), b + 40).trim(); }
      if (n) found.push({ f, n, snip });
    }
    found.sort((a, b) => b.n - a.n);
    list.empty();
    if (!found.length) list.createDiv({ cls: 'wr-og-empty', text: 'No mentions in this project yet.' });
    for (const x of found) {
      const row = list.createDiv({ cls: 'wr-wk-row' });
      row.createDiv({ cls: 'wr-wk-t', text: x.f.basename + ' · ' + x.n + (x.n === 1 ? ' mention' : ' mentions') });
      row.createDiv({ cls: 'wr-wk-s', text: '…' + x.snip + '…', attr: { dir: 'auto' } });
      row.addEventListener('click', () => { this.close(); this.app.workspace.getLeaf('tab').openFile(x.f); });
    }
  }
  onClose() { this.contentEl.empty(); }
}

// ---- Replace in project: find and replace across every chapter of one project ----
// Kept in small pieces (build the search, find, preview text, apply, undo) so other features can reuse them,
// for example renaming a wiki entry and offering to update its mentions in the book.
const RP_WORD = /[\p{L}\p{N}_]/u;
// The search as a regular expression with two groups: a Hebrew prefix letter (kept as it is) and the text to replace.
// Whole word: "Anna" matches "Anna" and "Anna's" but not "Hannah" or "Annabel". A run of spaces in the search matches any run of spaces.
function rpRegex(find, opt) {
  const o = opt || {}, s = String(find || '');
  if (!s.trim()) return null;
  const body = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[^\\S\\n]+');
  let pre = '()', post = '';
  if (o.wholeWord) {
    const first = s.trim()[0], last = s.trim().slice(-1);
    if (RP_WORD.test(first)) pre = '(?<![\\p{L}\\p{N}_])(' + (/[֐-׿]/.test(first) ? WIKI_PREFIX : '') + ')';
    if (RP_WORD.test(last)) post = '(?![\\p{L}\\p{N}_])';
  }
  return new RegExp(pre + '(' + body + ')' + post, 'gu' + (o.matchCase ? '' : 'i'));
}
// Parts of a note that are never changed: the properties at the top, [[links]] (Obsidian keeps those pointing at their notes) and `code`.
function rpSkips(text) {
  const out = [], fm = /^---\n[\s\S]*?\n---(?:\n|$)/.exec(text);
  if (fm) out.push([0, fm[0].length]);
  const re = /!?\[\[[^\]\n]*\]\]|`[^`\n]*`/g; let m;
  while ((m = re.exec(text))) out.push([m.index, m.index + m[0].length]);
  return out;
}
// Every match in a note's text: { from, to, text }, in order.
function rpFind(text, re) {
  const skips = rpSkips(text), out = []; let m;
  re.lastIndex = 0;
  while ((m = re.exec(text))) {
    if (!m[0].length) { re.lastIndex++; continue; }
    const from = m.index + m[1].length, to = from + m[2].length;
    if (!skips.some(([a, b]) => from < b && to > a)) out.push({ from, to, text: m[2] });
  }
  return out;
}
// The words around a match, on its own line, for the preview.
function rpSnippet(text, mt, width) {
  const w = width || 40, ls = text.lastIndexOf('\n', mt.from - 1) + 1;
  let le = text.indexOf('\n', mt.to); if (le < 0) le = text.length;
  const a = Math.max(ls, mt.from - w), b = Math.min(le, mt.to + w);
  return { before: (a > ls ? '…' : '') + text.slice(a, mt.from).trimStart(), after: text.slice(mt.to, b).trimEnd() + (b < le ? '…' : '') };
}
// The note's text with the chosen matches replaced. Stops if the text is not what the matches were found in.
function rpApply(text, matches, replacement) {
  const list = matches.slice().sort((x, y) => x.from - y.from);
  let out = '', at = 0;
  for (const mt of list) {
    if (mt.from < at || text.slice(mt.from, mt.to) !== mt.text) throw new Error('The note changed since the preview.');
    out += text.slice(at, mt.from) + replacement; at = mt.to;
  }
  return out + text.slice(at);
}
// Wiki entries whose name or alias is the text being replaced: [{ file, kind: 'name' | 'alias', alias, part }].
// entries: [{ file, aliases }]. Same letters, ignoring case unless matchCase. part: the text is a whole word inside the
// entry's name ("Scrooge" in "Ebenezer Scrooge"), so only that word of the name changes.
function rpWikiHits(entries, find, matchCase) {
  const norm = (x) => (matchCase ? String(x).trim() : String(x).trim().toLowerCase()), want = norm(find), out = [];
  if (!want) return out;
  const re = rpRegex(String(find).trim(), { wholeWord: true, matchCase });
  for (const e of entries) {
    if (norm(e.file.basename) === want) out.push({ file: e.file, kind: 'name' });
    else if (rpFind(e.file.basename, re).length) out.push({ file: e.file, kind: 'name', part: true, find: String(find).trim(), matchCase: !!matchCase });
    for (const a of e.aliases || []) if (norm(a) === want) out.push({ file: e.file, kind: 'alias', alias: a });
  }
  return out;
}
// The entry's new name: the replacement, or for a part of the name, the name with that word replaced.
function rpWikiTarget(hit, replacement) {
  const to = String(replacement || '').trim(), name = hit.file.basename;
  if (!hit.part) return to;
  return rpApply(name, rpFind(name, rpRegex(hit.find, { wholeWord: true, matchCase: hit.matchCase })), to).replace(/\s+/g, ' ').trim();
}
// Why a wiki entry cannot take the new name ('' if it can).
function rpWikiNameProblem(name) {
  const v = String(name || '').trim();
  if (!v) return 'the new text is empty';
  if (/[\\/:*?"<>|#^[\]]/.test(v)) return 'a file name cannot contain \\ / : * ? " < > | # ^ [ ]';
  return '';
}
// Undo for one note: its text from before the replace, but only if nobody has changed it since (otherwise null).
function rpRestore(current, change) { return current === change.after ? change.before : null; }

// A note was renamed: its old and new names, or null when only its folder changed (moved to another category).
function rpRenamed(oldPath, newPath) {
  const base = (x) => String(x || '').split('/').pop().replace(/\.md$/i, '');
  const from = base(oldPath), to = base(newPath);
  return from && to && from !== to ? { from, to } : null;
}
// Whether to match case for a name: it also appears in all lower case in the book ("Rose" and "a rose"), so the everyday word is left alone.
// found: the text of every match found without matching case.
function rpCaseMatters(name, found) {
  const low = String(name).toLowerCase();
  return low !== String(name) && (found || []).some((t) => t === low);
}

// ---- Close spellings: "Ebenezer Scrooge" in the book, "Ebinezer Scrooge" in the wiki ----
// Typos between two words: letters added, left out, changed, or two neighbours swapped. Stops counting above max.
function rpDist(a, b, max) {
  a = [...a]; b = [...b];
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2 = null, p1 = b.map((_, j) => j + 1); p1.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(p1[j] + 1, row[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      row.push(v); if (v < best) best = v;
    }
    if (best > max) return max + 1;
    p2 = p1; p1 = row;
  }
  return p1[b.length];
}
// How many typos a word of the name may have: none under 5 letters, 1 up to 9 letters, 2 from 10.
function rpTol(w) { const n = [...w].length; return n < 5 ? 0 : n < 10 ? 1 : 2; }
// Whether a name is long enough to look for close spellings of (5 letters or more, ignoring spaces).
function rpNearOk(name) { return [...String(name || '').replace(/[^\p{L}\p{N}]/gu, '')].length >= 5; }
// Close spellings of a name in a note's text, added to counts (a Map of spelling -> how many). Careful, to avoid false alarms:
// the same number of words, each the same or a small typo away (see rpTol), with the same first letter (capital if the name's is),
// at least one word different, and case alone does not count. A word that only adds or drops letters at the end does not count. Properties, [[links]] and `code` are skipped.
function rpNear(text, name, counts) {
  const want = String(name || '').trim().split(/\s+/).filter(Boolean), out = counts || new Map();
  if (!want.length || !rpNearOk(name)) return out;
  const low = want.map((w) => w.toLowerCase()), skips = rpSkips(text), toks = [], re = /[\p{L}\p{N}]+/gu; let m;
  while ((m = re.exec(text))) { const a = m.index, b = a + m[0].length; if (!skips.some(([x, y]) => a < y && b > x)) toks.push({ a, b, w: m[0] }); }
  const k = want.length;
  for (let i = 0; i + k <= toks.length; i++) {
    let ok = true, diff = false;
    for (let j = 0; j < k && ok; j++) {
      const t = toks[i + j], w = t.w, wl = w.toLowerCase();
      if (j && !/^[^\S\n]+$/.test(text.slice(toks[i + j - 1].b, t.a))) { ok = false; break; }
      if (wl === low[j]) continue;
      const f0 = [...want[j]][0], g0 = [...w][0];
      if (f0.toLowerCase() !== g0.toLowerCase() || (f0 !== f0.toLowerCase() && g0 === g0.toLowerCase())) { ok = false; break; }
      // One word the start of the other is another form or word ("Fezziwigs", "Bell" for "Belle"), not a typo.
      if (wl.startsWith(low[j]) || low[j].startsWith(wl) || rpDist(wl, low[j], rpTol(want[j])) > rpTol(want[j])) ok = false; else diff = true;
    }
    if (!ok || !diff) continue;
    const sp = text.slice(toks[i].a, toks[i + k - 1].b).replace(/\s+/g, ' ');
    out.set(sp, (out.get(sp) || 0) + 1);
  }
  return out;
}
// Counts from rpNear as a list, most common first, leaving out the given spellings (any case): [{ text, n }].
function rpNearList(counts, without) {
  const no = new Set((without || []).map((x) => String(x).trim().replace(/\s+/g, ' ').toLowerCase()));
  return [...counts].filter(([t]) => !no.has(t.toLowerCase())).map(([text, n]) => ({ text, n })).sort((x, y) => y.n - x.n || x.text.localeCompare(y.text));
}

// "Update 3 mentions of “Anna” in the book?", asked after a wiki entry is renamed. Yes opens Replace in project, filled in.
class RenameMentionsModal extends Modal {
  // ask: { folder, find, replace, matchCase, n, files }, from rpRenameCheck.
  constructor(plugin, ask) { super(plugin.app); this.plugin = plugin; this.ask = ask; }
  onOpen() {
    const a = this.ask, c = this.contentEl;
    const near = a.near || [], nn = near.reduce((s, x) => s + x.n, 0);
    this.titleEl.setText(a.n ? 'Update ' + a.n + (a.n === 1 ? ' mention' : ' mentions') + ' of “' + a.find + '” in the book?' : 'Update close spellings of “' + a.find + '” in the book?');
    c.createEl('p', { text: 'You renamed the wiki entry “' + a.find + '” to “' + a.replace + '”. Links to it already follow the new name, but ' + (a.n
      ? 'the old name still appears as plain text ' + (a.n === 1 ? 'once' : a.n + ' times') + ' in ' + a.files + (a.files === 1 ? ' note' : ' notes') + ' of ' + a.folder.name + '.'
      : 'the old name does not appear as it is in ' + a.folder.name + '.'), attr: { dir: 'auto' } });
    if (nn) {
      const p = c.createEl('p', { attr: { dir: 'auto' } });
      p.appendText((a.n ? 'Also found ' : 'It found ') + nn + (nn === 1 ? ' close spelling' : ' close spellings') + ', perhaps typos: ');
      near.forEach((x, i) => { if (i) p.appendText(', '); p.createEl('strong', { text: x.text }); p.appendText(' (' + x.n + ')'); });
      p.appendText('. They are in the preview too; untick any that should stay.');
    }
    c.createEl('p', { cls: 'wr-np-hint', text: 'You will see every mention before anything changes, and can undo afterwards.' +
      (a.matchCase ? ' “' + a.find.toLowerCase() + '” in lower case is left alone (Match case is on).' : '') });
    const foot = c.createDiv({ cls: 'modal-button-container' });
    foot.createEl('button', { text: 'No' }).addEventListener('click', () => this.close());
    const yes = foot.createEl('button', { text: 'Yes, show me', cls: 'mod-cta' });
    yes.addEventListener('click', () => {
      this.close();
      new ReplaceModal(this.plugin, a.folder, { find: a.find, also: (a.near || []).map((x) => x.text), replace: a.replace, wholeWord: true, matchCase: a.matchCase, wiki: false, noWiki: true }).open();
    });
    window.setTimeout(() => yes.focus(), 0);
  }
  onClose() { this.contentEl.empty(); }
}

// "Check wiki spellings": wiki entries whose name (or alias) the book spells a little differently, with a way to fix either side.
class WikiSpellingModal extends Modal {
  constructor(plugin, folder) { super(plugin.app); this.plugin = plugin; this.folder = folder; }
  async onOpen() {
    this.titleEl.setText('Wiki spellings in ' + this.folder.name);
    this.contentEl.addClass('wr-ex');
    await this.draw();
  }
  async draw() {
    const c = this.contentEl; c.empty();
    const wait = c.createDiv({ cls: 'wr-og-empty', text: 'Checking…' });
    const rows = await this.plugin.rpSpellCheck(this.folder);
    wait.remove();
    if (!rows.length) { c.createDiv({ cls: 'wr-og-empty', text: 'Every wiki name is spelled the same way in the book (or does not appear in it).' }); return; }
    c.createDiv({ cls: 'wr-np-hint', text: 'Names of wiki entries (and their aliases) that the book also spells a little differently. Check each one: some may be different words.' });
    const list = c.createDiv({ cls: 'wr-ex-list' });
    for (const r of rows) {
      const box = list.createDiv({ cls: 'wr-ex-item wr-sp-item' });
      const t = box.createDiv({ attr: { dir: 'auto' } });
      t.createEl('strong', { text: r.name });
      t.appendText((r.kind === 'alias' ? ' (alias of “' + r.file.basename + '”)' : ' (wiki entry)') + ': ' + (r.exact ? r.exact + ' as written, ' : 'not in the book as written, ') + 'but also ');
      r.near.forEach((x, i) => { if (i) t.appendText(', '); t.createEl('em', { text: x.text }); t.appendText(' (' + x.n + ')'); });
      const btns = box.createDiv({ cls: 'wr-sp-btns' });
      btns.createEl('button', { text: 'Change the book to “' + r.name + '”' }).addEventListener('click', () => {
        this.close();
        new ReplaceModal(this.plugin, this.folder, { find: r.near[0].text, also: r.near.slice(1).map((x) => x.text), replace: r.name, wholeWord: true, matchCase: false, wiki: false, noWiki: true }).open();
      });
      const best = r.near[0].text;
      if (r.kind === 'name' && !this.plugin.rpWikiProblem({ file: r.file, kind: 'name' }, best)) {
        btns.createEl('button', { text: 'Rename the entry to “' + best + '”' }).addEventListener('click', async () => {
          this.plugin.rpOwnRename(normalizePath(r.file.parent.path + '/' + best + '.md'));
          await this.app.fileManager.renameFile(r.file, normalizePath(r.file.parent.path + '/' + best + '.md'));
          new Notice('Renamed the wiki entry to “' + best + '”. Links to it follow.');
          await this.draw();
        });
      }
    }
  }
  onClose() { this.contentEl.empty(); }
}

class ReplaceModal extends Modal {
  // init: { find, replace, wholeWord, matchCase, wiki } to start with something filled in. noWiki: true leaves out "Also rename the wiki entry"
  // (used after a wiki entry was renamed, when the entry already has its new name). also: other spellings to replace too
  // (close spellings, "Ebenezer" for "Ebinezer"), as long as Find is not changed.
  constructor(plugin, folder, init) {
    super(plugin.app);
    this.plugin = plugin; this.folder = folder;
    this.o = Object.assign({ find: '', replace: '', wholeWord: true, matchCase: false, wiki: false }, plugin.rpOpts || {}, init || {});
    this.plan = []; this.expanded = new Set(); this.run = 0; this._t = null;
    this.alsoFor = this.o.find; this.also = (this.o.also || []).filter((x) => x && x !== this.o.find);
  }
  // The other spellings, while Find is still what they were given for.
  extra() { return this.o.find === this.alsoFor ? this.also : []; }
  onOpen() {
    const c = this.contentEl, o = this.o;
    this.titleEl.setText('Replace in ' + this.folder.name);
    c.addClass('wr-ex'); c.addClass('wr-rp');
    const field = (label, key, ph) => {
      const r = c.createDiv({ cls: 'wr-ex-row' }); r.createSpan({ cls: 'wr-ex-lab', text: label });
      const i = r.createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto', placeholder: ph } }); i.value = o[key];
      i.addEventListener('input', () => { o[key] = i.value; if (key === 'find') this.later(); else this.drawList(); });
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.go(); } });
      return i;
    };
    const fi = field('Find', 'find', 'Old text');
    field('Replace', 'replace', 'New text (leave empty to delete)');
    const chk = (label, key) => {
      const l = c.createEl('label', { cls: 'wr-ex-chk' });
      const i = l.createEl('input', { attr: { type: 'checkbox' } }); i.checked = !!o[key];
      l.createSpan({ text: label });
      i.addEventListener('change', () => { o[key] = i.checked; this.remember(); this.scan(); });
    };
    chk('Whole word only (“Anna” also finds “Anna’s”, but not “Hannah”)', 'wholeWord');
    chk('Match case', 'matchCase');
    chk('Include wiki entries, outlines and cards', 'wiki');
    const head = c.createDiv({ cls: 'wr-ex-head' });
    this.count = head.createSpan({ cls: 'wr-ex-count' });
    const all = head.createEl('button', { text: 'All' }), none = head.createEl('button', { text: 'None' });
    all.addEventListener('click', () => { this.plan.forEach((it) => it.matches.forEach((m) => { m.on = true; })); this.drawList(); });
    none.addEventListener('click', () => { this.plan.forEach((it) => it.matches.forEach((m) => { m.on = false; })); this.drawList(); });
    this.list = c.createDiv({ cls: 'wr-ex-list wr-rp-list' });
    this.wikiBox = c.createDiv({ cls: 'wr-rp-wiki' });
    this.alsoBox = c.createDiv({ cls: 'wr-np-hint' });
    c.createDiv({ cls: 'wr-np-hint', text: 'Properties at the top of a note, [[links]] and `code` are left as they are. You can undo the whole replace afterwards.' });
    const foot = c.createDiv({ cls: 'wr-ex-foot' });
    this.status = foot.createSpan({ cls: 'wr-ex-status' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    this.btn = foot.createEl('button', { text: 'Replace', cls: 'mod-cta' });
    this.btn.addEventListener('click', () => this.go());
    this.scan();
    window.setTimeout(() => { fi.focus(); fi.select(); }, 0);
  }
  remember() { this.plugin.rpOpts = { wholeWord: this.o.wholeWord, matchCase: this.o.matchCase, wiki: this.o.wiki }; }
  later() { window.clearTimeout(this._t); this._t = window.setTimeout(() => this.scan(), 250); }
  async scan() {
    const run = ++this.run;
    const plan = await this.plugin.rpScan(this.folder, this.o.find, Object.assign({}, this.o, { also: this.extra() }));
    if (this.alsoBox) this.alsoBox.setText(this.extra().length ? 'Also finds the close spellings ' + this.extra().map((x) => '“' + x + '”').join(', ') + '.' : '');
    if (run !== this.run) return;
    for (const it of plan) for (const m of it.matches) m.on = true;
    const hits = this.o.noWiki ? [] : this.plugin.rpWikiFind(this.folder, this.o.find, this.o.matchCase), was = new Map((this.wiki || []).map((h) => [h.file.path + '|' + (h.alias || ''), h.on]));
    for (const h of hits) { const k = h.file.path + '|' + (h.alias || ''); h.on = was.has(k) ? was.get(k) : true; }
    this.wiki = hits;
    this.plan = plan; this.expanded = new Set(plan.length <= 3 ? plan.map((it) => it.file.path) : []);
    this.drawList();
  }
  chosen() { return this.plan.map((it) => ({ file: it.file, text: it.text, matches: it.matches.filter((m) => m.on) })).filter((it) => it.matches.length); }
  drawList() {
    const l = this.list; if (!l) return;
    l.empty();
    const total = this.plan.reduce((n, it) => n + it.matches.length, 0), picked = this.chosen(), np = picked.reduce((n, it) => n + it.matches.length, 0);
    if (!this.o.find.trim()) l.createDiv({ cls: 'wr-og-empty', text: 'Type the text to find.' });
    else if (!this.plan.length) l.createDiv({ cls: 'wr-og-empty', text: 'Not found in this project.' });
    for (const it of this.plan) {
      const on = it.matches.filter((m) => m.on).length, shown = this.expanded.has(it.file.path);
      const row = l.createDiv({ cls: 'wr-ex-item wr-rp-file' });
      const tw = row.createSpan({ cls: 'wr-rp-tw' }); setIcon(tw, shown ? 'chevron-down' : 'chevron-right');
      const i = row.createEl('input', { attr: { type: 'checkbox', 'aria-label': 'Replace in ' + it.file.basename } });
      i.checked = on > 0; i.indeterminate = on > 0 && on < it.matches.length;
      i.addEventListener('click', (e) => e.stopPropagation());
      i.addEventListener('change', () => { it.matches.forEach((m) => { m.on = i.checked; }); this.drawList(); });
      row.createSpan({ cls: 'wr-ex-name', text: it.file.path.slice(this.folder.path.length + 1).replace(/\.md$/, ''), attr: { dir: 'auto' } });
      row.createSpan({ cls: 'wr-ex-words', text: (on === it.matches.length ? '' : on + ' of ') + it.matches.length + (it.matches.length === 1 ? ' match' : ' matches') });
      row.addEventListener('click', () => { if (shown) this.expanded.delete(it.file.path); else this.expanded.add(it.file.path); this.drawList(); });
      if (!shown) continue;
      for (const m of it.matches) {
        const r = l.createEl('label', { cls: 'wr-ex-item wr-rp-hit' + (m.on ? '' : ' is-off') });
        const ci = r.createEl('input', { attr: { type: 'checkbox' } }); ci.checked = m.on;
        ci.addEventListener('change', () => { m.on = ci.checked; this.drawList(); });
        const sn = rpSnippet(it.text, m), t = r.createSpan({ cls: 'wr-rp-snip', attr: { dir: 'auto' } });
        t.createSpan({ text: sn.before });
        t.createEl('del', { text: m.text });
        if (m.on && this.o.replace) t.createEl('ins', { text: this.o.replace });
        t.createSpan({ text: sn.after });
      }
    }
    this.count.setText(total ? np + ' of ' + total + (total === 1 ? ' match' : ' matches') + ' in ' + picked.length + (picked.length === 1 ? ' file' : ' files') : '');
    const same = this.o.find === this.o.replace, nw = this.drawWiki();
    this.btn.disabled = (!np && !nw) || same;
    this.btn.setText(np ? 'Replace ' + np : nw ? 'Rename' : 'Replace');
    this.status.setText(same && (np || nw) ? 'The new text is the same as the old.' : '');
  }
  // "Also rename the wiki entry", one line per entry whose name or alias is the Find text. Returns how many are ticked and possible.
  drawWiki() {
    const box = this.wikiBox; if (!box) return 0;
    box.empty();
    let n = 0;
    for (const h of this.wiki || []) {
      const why = this.plugin.rpWikiProblem(h, this.o.replace), ok = !why && this.o.find.trim() !== this.o.replace.trim();
      const l = box.createEl('label', { cls: 'wr-ex-chk' + (ok ? '' : ' is-off') });
      const i = l.createEl('input', { attr: { type: 'checkbox' } }); i.checked = ok && h.on; i.disabled = !ok;
      i.addEventListener('change', () => { h.on = i.checked; this.drawList(); });
      const to = this.o.replace.trim();
      l.createSpan({ text: h.kind === 'name'
        ? 'Also rename the wiki entry “' + h.file.basename + '”' + (ok ? ' to “' + rpWikiTarget(h, to) + '” (links to it follow)' : '')
        : 'Also change the alias “' + h.alias + '”' + (ok ? ' to “' + to + '”' : '') + ' in the wiki entry “' + h.file.basename + '”' });
      if (why) l.createSpan({ cls: 'wr-np-hint', text: '(' + why + ')' });
      if (ok && h.on) n++;
    }
    return n;
  }
  chosenWiki() { return (this.wiki || []).filter((h) => h.on && !this.plugin.rpWikiProblem(h, this.o.replace)); }
  async go() {
    const picked = this.chosen(), wiki = this.o.find.trim() === this.o.replace.trim() ? [] : this.chosenWiki();
    if ((!picked.length && !wiki.length) || this.o.find === this.o.replace || this.btn.disabled) return;
    this.btn.disabled = true; this.status.setText('Replacing…');
    try {
      const res = await this.plugin.rpReplace(picked, this.o.replace, this.o.find, wiki);
      this.close();
      this.plugin.rpNotice(res);
    } catch (e) { console.error(e); this.status.setText('Failed: ' + (e && e.message ? e.message : e)); this.btn.disabled = false; }
  }
  onClose() { window.clearTimeout(this._t); this.run++; this.contentEl.empty(); }
}

// ---------------------------------------------------------------------------------------------
// Timeline data and dates (pure functions; the file I/O is in the plugin class).
// All of a project's story-time data lives in _timeline.json beside _project.md. Every event date
// is a year, a month, a full day, or relative to another event, and resolves to a span
// [s, e) in UTC milliseconds on one shared day axis. A full day is a point, a month or year a span.
// ---------------------------------------------------------------------------------------------
const TL_FILE = '_timeline.json';
const TL_VERSION = 1;
const TL_DAY = 864e5;
const TL_UNITS = ['days', 'weeks', 'months', 'years'];
const TL_KINDS = ['friend', 'family', 'romance', 'colleague', 'rival', 'enemy', 'ally', 'other'];
const TL_COLOR_BY = ['theme', 'char', 'arc', 'location', 'own'];
const TL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TL_RANK = { day: 0, month: 1, year: 2 };   // sorting: day before month before year

// Midnight UTC of a date; m is a 0-based month. Overflowing months and days roll over, and years below 100 stay themselves.
function tlUTC(y, m, d) { const t = new Date(0); t.setUTCFullYear(y, m, d == null ? 1 : d); return t.getTime(); }
function tlIsInt(n) { return typeof n === 'number' && Number.isInteger(n); }
function tlDaysIn(y, m1) { return Math.round((tlUTC(y, m1, 1) - tlUTC(y, m1 - 1, 1)) / TL_DAY); }

// Is this a well-formed date object? Returns '' or the problem.
function tlDateProblem(d) {
  if (!d || typeof d !== 'object') return 'no date';
  if ((d.type === 'year' || d.type === 'month' || d.type === 'day') && d.y == null) return 'it has no year yet';
  if (d.type === 'year') return tlIsInt(d.y) ? '' : 'the year is not a number';
  if (d.type === 'month') return !tlIsInt(d.y) ? 'the year is not a number' : !tlIsInt(d.m) || d.m < 1 || d.m > 12 ? 'the month must be 1 to 12' : '';
  if (d.type === 'day') {
    if (!tlIsInt(d.y)) return 'the year is not a number';
    if (!tlIsInt(d.m) || d.m < 1 || d.m > 12) return 'the month must be 1 to 12';
    return !tlIsInt(d.d) || d.d < 1 || d.d > tlDaysIn(d.y, d.m) ? 'there is no day ' + d.d + ' in that month' : '';
  }
  if (d.type === 'rel') {
    if (typeof d.anchor !== 'string' || !d.anchor) return 'no anchor event';
    if (!tlIsInt(d.n)) return 'the offset is not a whole number';
    return TL_UNITS.includes(d.unit) ? '' : 'the unit must be days, weeks, months or years';
  }
  return 'unknown date type';
}

// The span for a precision containing the instant t.
function tlSpanAt(t, prec) {
  const x = new Date(t), y = x.getUTCFullYear(), m = x.getUTCMonth();
  if (prec === 'year') return { s: tlUTC(y, 0, 1), e: tlUTC(y + 1, 0, 1) };
  if (prec === 'month') return { s: tlUTC(y, m, 1), e: tlUTC(y, m + 1, 1) };
  const s = Math.floor(t / TL_DAY) * TL_DAY;
  return { s, e: s + TL_DAY };
}

// How a date is written for people: "14 Jul 2017" for a day, "March 2018" for a month, "2016" for a year.
// An event with an end date reads "March 2022 – June 2022".
function tlFormat(r) {
  if (r.until != null && r.endS != null) return tlFormat({ s: r.s, prec: r.prec }) + ' – ' + tlFormat({ s: r.endS, prec: r.endPrec });
  const x = new Date(r.s), y = x.getUTCFullYear();
  if (r.prec === 'year') return String(y);
  if (r.prec === 'month') return TL_MONTHS[x.getUTCMonth()] + ' ' + y;
  return x.getUTCDate() + ' ' + TL_MONTHS[x.getUTCMonth()].slice(0, 3) + ' ' + y;
}

// Resolves events' dates, remembering each answer. Relative dates resolve their anchor first.
// update(event) and remove(id) forget only that event and the events that depend on it.
// resolve(id) is { placed: true, s, e, prec, how } or { placed: false, reason }.
class TlResolver {
  constructor(events) { this.by = new Map(); this.cache = new Map(); for (const ev of events || []) this.by.set(ev.id, ev); }
  update(ev) { this.forget(ev.id); this.by.set(ev.id, ev); }
  remove(id) { this.forget(id); this.by.delete(id); }
  forget(id) {   // the event and everything that is, directly or not, relative to it
    const todo = [id], seen = new Set();
    while (todo.length) {
      const cur = todo.pop();
      if (seen.has(cur)) continue;
      seen.add(cur); this.cache.delete(cur);
      for (const ev of this.by.values()) if (ev.date && ev.date.type === 'rel' && ev.date.anchor === cur) todo.push(ev.id);
    }
  }
  title(id) { const ev = this.by.get(id); return ev && ev.title ? ev.title : id; }
  // The chain of anchors from id, if it comes back to id: [id, b, c, id]. Otherwise null.
  cycle(id) {
    const chain = [id], seen = new Set([id]);
    let cur = this.by.get(id);
    while (cur && cur.date && cur.date.type === 'rel') {
      const next = cur.date.anchor;
      chain.push(next);
      if (next === id) return chain;
      if (seen.has(next)) return null;   // loops further along, not through this event
      seen.add(next); cur = this.by.get(next);
    }
    return null;
  }
  resolve(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const out = this.compute(id);
    this.cache.set(id, out);
    return out;
  }
  // An event's place, then its end date if it has one: { until, endS, endPrec } (until: where the end's own span
  // ends) widen it into a stretch of time. An end that is broken or before the start is left off and named in endIssue.
  // With no start date at all, an event with an end is placed at its end (onlyEnd).
  compute(id) {
    const ev = this.by.get(id);
    if (ev && !ev.date && ev.end) {
      const e = tlEndSpan(ev.end);
      if (!e.problem) return Object.assign(e.r, { onlyEnd: true, how: 'ends ' + tlFormat(e.r) + ' (no start date yet, so it is shown at its end)' });
    }
    const r = this.computeStart(id);
    if (!r.placed || !ev.end) return r;
    const e = tlEndSpan(ev.end);
    if (e.problem) { r.endIssue = 'the end date is left off: ' + e.problem; return r; }
    if (e.r.s < r.s) { r.endIssue = 'the end (' + tlFormat(e.r) + ') is before the start, so it is left off'; return r; }
    if (e.r.e <= r.e) return r;   // ends within the day, month or year it starts: nothing to stretch
    Object.assign(r, { until: Math.max(r.e, e.r.e), endS: e.r.s, endPrec: e.r.prec });
    r.how += ', until ' + tlFormat(e.r);
    return r;
  }
  computeStart(id) {
    const ev = this.by.get(id), no = (reason) => ({ placed: false, reason });
    if (!ev) return no('no such event');
    const d = ev.date, bad = tlDateProblem(d);
    if (bad) return no(bad);
    if (d.type !== 'rel') {
      const prec = d.type, s = prec === 'year' ? tlUTC(d.y, 0, 1) : prec === 'month' ? tlUTC(d.y, d.m - 1, 1) : tlUTC(d.y, d.m - 1, d.d);
      const r = Object.assign({ placed: true, prec }, tlSpanAt(s, prec));
      return Object.assign(r, { how: tlFormat(r) });
    }
    const cyc = this.cycle(id);
    if (cyc) return no('it is part of a cycle: ' + cyc.map((c) => '“' + this.title(c) + '”').join(' after '));
    if (!this.by.has(d.anchor)) return no('its anchor event “' + d.anchor + '” does not exist');
    const a = this.resolve(d.anchor);
    if (!a.placed) return no('its anchor “' + this.title(d.anchor) + '” is not placed');
    let prec, span;
    if (d.unit === 'months' || d.unit === 'years') {
      const x = new Date(a.s), y = x.getUTCFullYear(), m = x.getUTCMonth();
      prec = d.unit === 'months' ? 'month' : 'year';
      span = prec === 'month' ? tlSpanAt(tlUTC(y, m + d.n, 1), 'month') : tlSpanAt(tlUTC(y + d.n, 0, 1), 'year');
    } else {
      prec = a.prec;   // a day offset from a month-only anchor stays month precision
      span = tlSpanAt(a.s + d.n * (d.unit === 'weeks' ? 7 : 1) * TL_DAY, prec);
    }
    const r = Object.assign({ placed: true, prec }, span);
    const q = Math.abs(d.n) + ' ' + (Math.abs(d.n) === 1 ? d.unit.slice(0, -1) : d.unit) + (d.n < 0 ? ' before ' : ' after ');
    r.how = q + this.title(d.anchor) + ' (' + tlFormat(a) + '), so ' + tlFormat(r);
    return r;
  }
}

// The span of an end date (a year, a month or a day; never relative): { r } or { problem }.
function tlEndSpan(end) {
  const bad = !end || typeof end !== 'object' ? 'no date' : end.type === 'rel' ? 'an end date cannot be relative' : tlDateProblem(end);
  if (bad) return { problem: bad };
  const prec = end.type, s = prec === 'year' ? tlUTC(end.y, 0, 1) : prec === 'month' ? tlUTC(end.y, end.m - 1, 1) : tlUTC(end.y, end.m - 1, end.d);
  return { r: Object.assign({ placed: true, prec }, tlSpanAt(s, prec)) };
}
// Where an event's time ends: the end of its end date when it has one, else of its own span.
const tlUntil = (r) => (r.until != null ? r.until : r.e);
// Whether an end date can go with a start date, both as written in the boxes or saved. Gives '' or the problem.
// A relative start (whose place depends on other events) is checked by the timeline when it is drawn instead.
function tlEndProblem(start, end) {
  if (!end) return '';
  if (end.type === 'rel') return 'an end date cannot be relative';
  if (end.y == null) return 'the end needs a year';
  const bad = tlDateProblem(end);
  if (bad) return bad;
  if (!start || start.type === 'rel' || start.y == null || tlDateProblem(start)) return '';
  const a = new TlResolver([{ id: 's', date: start }]).resolve('s'), b = tlEndSpan(end).r;
  return b.s < a.s ? 'the end is before the start' : '';
}
// Events still going at an instant t: started before it and end after it (only events with an end date).
function tlOngoing(placed, t) { return placed.filter((x) => x.r.until != null && x.r.s < t && t < x.r.until); }

// Every event resolved and ordered: { placed: [{ ev, r }] by start, then precision, then title; unplaced: [{ ev, reason }] }.
function tlResolveAll(events) {
  const rs = new TlResolver(events), placed = [], unplaced = [];
  for (const ev of events) { const r = rs.resolve(ev.id); if (r.placed) placed.push({ ev, r }); else unplaced.push({ ev, reason: r.reason }); }
  placed.sort((a, b) => a.r.s - b.r.s || TL_RANK[a.r.prec] - TL_RANK[b.r.prec] || String(a.ev.title).localeCompare(String(b.ev.title), undefined, { numeric: true, sensitivity: 'base' }));
  return { placed, unplaced };
}

// A short stable id from a title that no existing id uses ("The bank robbery" -> "the-bank-robbery", then "-2").
function tlSlug(title, taken) {
  const base = String(title || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'event';
  const has = taken instanceof Set ? taken : new Set(taken || []);
  let id = base, i = 2;
  while (has.has(id)) id = base + '-' + i++;
  return id;
}

const tlStr = (v) => (typeof v === 'string' ? v : '');
const tlStrOrNull = (v) => (typeof v === 'string' && v ? v : null);
const tlIds = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x))] : []);

// What a fresh, empty _timeline.json holds.
function tlEmpty() {
  return { version: TL_VERSION, events: [], arcs: [], characters: [], locations: [], relationships: [], colors: { colorBy: 'char', items: {} }, view: { tab: 'main', orient: 'h', res: 'years', chars: [], arcs: [], arcSpacing: 'even' } };
}

// Reads the text of a _timeline.json. Gives { data, error, readOnly }.
// Anything missing is filled in; fields this version does not know are kept so a newer file is not damaged.
// error (not valid JSON, or not an object): data is null and the file must not be overwritten.
// readOnly: the file comes from a newer version of the plugin; show it, but do not write it.
function tlParse(text) {
  if (text == null || !String(text).trim()) return { data: tlEmpty(), error: '', readOnly: false };
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return { data: null, error: 'not valid JSON (' + e.message + ')', readOnly: false }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { data: null, error: 'not a JSON object', readOnly: false };
  const base = tlEmpty(), data = Object.assign({}, raw);
  data.version = tlIsInt(raw.version) ? raw.version : TL_VERSION;
  if (raw.kinds !== undefined) data.kinds = tlCleanKinds(raw.kinds);
  const ids = new Set();
  data.events = (Array.isArray(raw.events) ? raw.events : []).filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && e.id && !ids.has(e.id) && ids.add(e.id)).map((e) => Object.assign({}, e, {
    id: e.id, title: tlStr(e.title), date: e.date && typeof e.date === 'object' ? e.date : null, end: e.end && typeof e.end === 'object' && !Array.isArray(e.end) ? e.end : undefined, characters: tlIds(e.characters), location: tlStrOrNull(e.location), arcs: tlIds(e.arcs),
    summary: tlStr(e.summary), note: tlStrOrNull(e.note), chapter: tlStrOrNull(e.chapter),
  }));
  data.arcs = (Array.isArray(raw.arcs) ? raw.arcs : []).filter((a) => a && typeof a.id === 'string' && a.id).map((a) => Object.assign({}, a, { name: tlStr(a.name), order: tlIds(a.order), description: tlStr(a.description) }));
  for (const k of ['characters', 'locations']) data[k] = (Array.isArray(raw[k]) ? raw[k] : []).filter((c) => c && typeof c.id === 'string' && c.id).map((c) => Object.assign({}, c, { name: tlStr(c.name), note: tlStrOrNull(c.note) }));
  data.relationships = (Array.isArray(raw.relationships) ? raw.relationships : []).filter((r) => r && typeof r.a === 'string' && typeof r.b === 'string').map((r) => Object.assign({}, r, {
    phases: (Array.isArray(r.phases) ? r.phases : []).filter((p) => p && typeof p.from === 'string').map((p) => Object.assign({}, p, { kind: tlKindsOf(data).includes(p.kind) ? p.kind : 'other', label: tlStr(p.label) })),
  }));
  const col = raw.colors && typeof raw.colors === 'object' ? raw.colors : {};
  data.colors = Object.assign({}, col, { colorBy: TL_COLOR_BY.includes(col.colorBy) ? col.colorBy : base.colors.colorBy, items: col.items && typeof col.items === 'object' && !Array.isArray(col.items) ? col.items : {} });
  const vw = raw.view && typeof raw.view === 'object' ? raw.view : {};
  data.view = Object.assign({}, base.view, vw, { chars: tlIds(vw.chars), arcs: tlIds(vw.arcs) });
  return { data, error: '', readOnly: data.version > TL_VERSION };
}

// The writer's own kinds of relationship, kept in _timeline.json as kinds: [{ name, dashed }] (dashed: drawn as a broken
// line, like rival and enemy). They come after the built-in kinds in every list.
function tlCleanKinds(v) {
  const out = [], seen = new Set(TL_KINDS);
  for (const k of Array.isArray(v) ? v : []) {
    const name = k && typeof k.name === 'string' ? k.name.trim().slice(0, 40) : '';
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase()); out.push(Object.assign({}, k, { name, dashed: !!k.dashed }));
  }
  return out;
}
// Every kind a relationship in this project can be: the built-in ones, then the writer's own.
function tlKindsOf(data) { return TL_KINDS.concat(((data && data.kinds) || []).map((k) => k.name)); }
// Whether a kind is drawn as a broken line.
function tlIsDashed(data, kind) {
  if (TL_DASHED_KINDS.has(kind)) return true;
  const own = ((data && data.kinds) || []).find((k) => k.name === kind);
  return !!(own && own.dashed);
}
// Adds a kind of the writer's own; one already there (in any letter case) is used instead. Gives the kind's name, or '' if blank.
function tlAddKind(data, name, dashed) {
  const n = String(name || '').trim().slice(0, 40);
  if (!n) return '';
  const have = tlKindsOf(data).find((k) => k.toLowerCase() === n.toLowerCase());
  if (have) return have;
  data.kinds = (data.kinds || []).concat({ name: n, dashed: !!dashed });
  return n;
}
// A dropdown of the kinds of relationship, ending with "Add new…", which asks for a name and keeps the new kind on the
// dropdown until it is saved: callers read the choice with tlKindOfSelect(data, select), which also saves a new kind.
const TL_NEW_KIND = '\u0000new';
function tlKindSelect(app, parent, data, value, attrs) {
  const sel = parent.createEl('select', { cls: 'dropdown', attr: attrs || {} });
  const fill = () => {
    sel.empty();
    const kinds = tlKindsOf(data); if (sel.wrNew && !kinds.includes(sel.wrNew.name)) kinds.push(sel.wrNew.name);
    for (const k of kinds) sel.createEl('option', { value: k, text: k });
    sel.createEl('option', { value: TL_NEW_KIND, text: 'Add new…' });
  };
  fill(); sel.value = tlKindsOf(data).includes(value) ? value : 'other';
  let last = sel.value;
  sel.addEventListener('change', (e) => {
    if (sel.value !== TL_NEW_KIND) { last = sel.value; return; }
    e.stopImmediatePropagation(); sel.value = last;
    new KindModal(app, (name, dashed) => {
      const have = tlKindsOf(data).find((k) => k.toLowerCase() === name.toLowerCase());
      if (!have) { sel.wrNew = { name, dashed }; fill(); }
      sel.value = last = have || name;
      sel.dispatchEvent(new Event('change'));
    }).open();
  });
  return sel;
}
function tlKindOfSelect(data, sel) {
  if (sel.wrNew && sel.value === sel.wrNew.name) return tlAddKind(data, sel.wrNew.name, sel.wrNew.dashed);
  return sel.value;
}

// The text to write for a timeline: two-space JSON and a final newline, so a diff shows only what changed.
function tlSerialize(data) { return JSON.stringify(data, null, 2) + '\n'; }

// ---- Timeline layout and editing helpers (pure) ----
const TL_RES = ['years', 'months', 'weeks', 'days'];
const TL_MON3 = TL_MONTHS.map((m) => m.slice(0, 3));
const tlClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A length of time in words: "3 days", "5 weeks", "8 months", "2 years", with "about" when asked.
function tlHuman(days, fuzzy) {
  let t;
  if (days < 14) t = days + (days === 1 ? ' day' : ' days');
  else if (days < 70) t = Math.round(days / 7) + ' weeks';
  else if (days < 700) { const m = Math.round(days / 30.44); t = m + (m === 1 ? ' month' : ' months'); }
  else { const y = Math.round(days / 365); t = y + (y === 1 ? ' year' : ' years'); }
  return (fuzzy ? 'about ' : '') + t;
}

// The horizontal axis for a resolution. placed: tlResolveAll(...).placed. sel: the selected event's resolution, or null.
// Years and Months show the whole book (padded to whole years); Weeks and Days are centred on the selected event.
function tlScale(res, placed, sel, now) {
  let s, e, ppd;
  if (res === 'weeks' || res === 'days') {
    const c0 = sel || (placed[0] && placed[0].r), c = c0 ? (c0.s + c0.e) / 2 : (now == null ? Date.now() : now), half = res === 'weeks' ? 84 : 24;
    s = Math.floor(c / TL_DAY - half) * TL_DAY; e = s + half * 2 * TL_DAY; ppd = res === 'weeks' ? 8 : 30;
  } else {
    const t = now == null ? Date.now() : now;
    const lo = placed.length ? Math.min(...placed.map((p) => p.r.s)) : t, hi = placed.length ? Math.max(...placed.map((p) => tlUntil(p.r))) : t;
    s = tlUTC(new Date(lo).getUTCFullYear(), 0, 1); e = tlUTC(new Date(hi - 1).getUTCFullYear() + 1, 0, 1);
    ppd = res === 'months' ? 2.7 : 1;
  }
  return { s, e, ppd, W: Math.round((e - s) / TL_DAY * ppd), x: (t) => Math.round((t - s) / TL_DAY * ppd) };
}

// Tick marks for a scale: [{ t, left, label, major }]. weekStart: 0 Sunday, 1 Monday.
function tlTicks(sc, res, weekStart) {
  const out = [], push = (t, label, major) => out.push({ t, left: sc.x(t), label, major });
  const d0 = new Date(sc.s), ws = weekStart == null ? 1 : weekStart;
  if (res === 'years') {
    for (let y = d0.getUTCFullYear(); y <= new Date(sc.e).getUTCFullYear(); y++) for (let q = 0; q < 12; q += 3) { const t = tlUTC(y, q, 1); if (t >= sc.s && t <= sc.e) push(t, q === 0 ? String(y) : '', q === 0); }
  } else if (res === 'months') {
    let y = d0.getUTCFullYear(), m = d0.getUTCMonth();
    for (;;) { const t = tlUTC(y, m, 1); if (t > sc.e) break; if (t >= sc.s) push(t, m === 0 ? 'Jan ' + y : TL_MON3[m], m === 0); if (++m > 11) { m = 0; y++; } }
  } else if (res === 'weeks') {
    let t = Math.ceil(sc.s / TL_DAY) * TL_DAY;
    while (new Date(t).getUTCDay() !== ws) t += TL_DAY;
    for (; t <= sc.e; t += 7 * TL_DAY) { const d = new Date(t); push(t, d.getUTCDate() + ' ' + TL_MON3[d.getUTCMonth()], d.getUTCDate() <= 7); }
  } else {
    for (let t = Math.ceil(sc.s / TL_DAY) * TL_DAY; t < sc.e; t += TL_DAY) { const d = new Date(t), first = d.getUTCDate() === 1; push(t + TL_DAY / 2, first ? TL_MON3[d.getUTCMonth()] + ' 1' : String(d.getUTCDate()), first || d.getUTCDay() === ws); }
  }
  return out;
}

// Packs cards into lanes so none overlap: items sorted by left get .lane; returns the number of lanes.
// An item may carry its own width (a.w), as an event with an end date does for its bar.
function tlPack(items, w, gap) {
  const lanes = [];
  for (const a of items) { let i = 0; while (lanes[i] != null && lanes[i] > a.left - gap) i++; lanes[i] = a.left + Math.max(w, a.w || 0); a.lane = i; }
  return Math.max(1, lanes.length);
}

// Vertical Main: the height of the gap between two events grows with the log of the days between them.
function tlGapHeight(days) { return days < 1 ? 0 : Math.round(Math.min(120, 8 + 16 * Math.log(1 + days))); }

// True when the text is mostly Hebrew, so the horizontal axis runs right to left.
function tlIsRtl(texts) {
  let heb = 0, lat = 0;
  for (const ch of (texts || []).join(' ')) { if (/[֐-׿]/.test(ch)) heb++; else if (/[A-Za-z]/.test(ch)) lat++; }
  return heb > lat;
}

// A date of the given type, starting from where the event is now (r, its resolution) so switching type keeps the day or year.
// others: ids of the other events, for the anchor of a relative date.
function tlConvertDate(cur, r, type, others, now) {
  const t = new Date(r ? r.s : now == null ? Date.now() : now), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, d = t.getUTCDate();
  if (type === 'year') return { type, y };
  if (type === 'month') return { type, y, m };
  if (type === 'day') return { type, y, m, d };
  if (cur && cur.type === 'rel') return cur;
  return { type: 'rel', anchor: (others || [])[0] || '', n: 1, unit: 'weeks' };
}

// The date a new event starts with: the selected event's date at its own precision, else today.
function tlDefaultDate(r, now) {
  const t = new Date(r ? r.s : now == null ? Date.now() : now), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, d = t.getUTCDate();
  return r && r.prec === 'year' ? { type: 'year', y } : r && r.prec === 'month' ? { type: 'month', y, m } : { type: 'day', y, m, d };
}

// A date from the optional Day, Month and Year boxes of a wiki event ({ d, m, y }: whole numbers, or anything else for an
// empty box). All empty gives null (no date yet). Whatever is filled in is kept, so a date without a year is saved too;
// the timeline places it once it has a year.
function tlDateFromParts(p) {
  const v = (x) => (tlIsInt(x) ? x : null), d = v(p && p.d), m = v(p && p.m), y = v(p && p.y);
  if (d == null && m == null && y == null) return null;
  const type = d != null ? 'day' : m != null ? 'month' : 'year', out = { type };
  if (y != null) out.y = y;
  if (m != null && type !== 'year') out.m = m;
  if (d != null) out.d = d;
  return out;
}
// What is wrong with a date from the boxes, or ''. Without a year, the day only has to fit the month in some year (29 February is fine).
function tlPartsProblem(date) {
  if (!date) return '';
  return tlDateProblem(date.y == null ? Object.assign({}, date, { y: 2000 }) : date);
}
// The other way: the boxes for a date ({ d, m, y }, null for empty), or null for a relative date (the boxes cannot show it).
function tlPartsOfDate(date) {
  if (!date || typeof date !== 'object') return { d: null, m: null, y: null };
  if (date.type === 'rel') return null;
  const v = (x) => (tlIsInt(x) ? x : null);
  return { d: date.type === 'day' ? v(date.d) : null, m: date.type === 'day' || date.type === 'month' ? v(date.m) : null, y: v(date.y) };
}

function tlAddEvent(data, o) {
  const ev = { id: tlSlug(o.title, data.events.map((e) => e.id)), title: o.title, date: o.date, characters: [], location: null, arcs: [], summary: '', note: null, chapter: null };
  data.events.push(ev);
  return ev;
}

// Removes an event, and it from arc orders and relationship phases. Returns what tlRestoreEvent needs to put it back.
function tlDeleteEvent(data, id) {
  const index = data.events.findIndex((e) => e.id === id);
  if (index < 0) return null;
  const rec = { ev: data.events[index], index, orders: [], phases: [], dependents: data.events.filter((e) => e.date && e.date.type === 'rel' && e.date.anchor === id).length };
  data.events.splice(index, 1);
  for (const a of data.arcs) { const i = a.order.indexOf(id); if (i >= 0) { a.order.splice(i, 1); rec.orders.push({ arc: a.id, index: i }); } }
  for (const r of data.relationships) for (let i = r.phases.length - 1; i >= 0; i--) if (r.phases[i].from === id) { rec.phases.push({ a: r.a, b: r.b, index: i, phase: r.phases[i] }); r.phases.splice(i, 1); }
  return rec;
}
function tlRestoreEvent(data, rec) {
  if (!rec || data.events.some((e) => e.id === rec.ev.id)) return false;
  data.events.splice(Math.min(rec.index, data.events.length), 0, rec.ev);
  for (const o of rec.orders) { const a = data.arcs.find((x) => x.id === o.arc); if (a && !a.order.includes(rec.ev.id)) a.order.splice(Math.min(o.index, a.order.length), 0, rec.ev.id); }
  for (const p of rec.phases.slice().reverse()) { const r = data.relationships.find((x) => x.a === p.a && x.b === p.b); if (r) r.phases.splice(Math.min(p.index, r.phases.length), 0, p.phase); }
  return true;
}

// ---- Timeline and the wiki: note names, and following renamed or deleted files ----
// A file name for an event's note: the title without the characters a file name or a [[link]] cannot hold.
function tlNoteName(title) {
  const n = String(title == null ? '' : title).replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').trim();
  return n || 'Untitled event';
}
const tlBase = (path) => String(path).split('/').pop().replace(/\.md$/i, '');
// Every place the data keeps a vault path: [{ o, k }] (the object and its key).
function tlPathSlots(data) {
  const out = [];
  for (const e of data.events) { if (e.note) out.push({ o: e, k: 'note', ev: true }); if (e.chapter) out.push({ o: e, k: 'chapter' }); }
  for (const l of ['characters', 'locations']) for (const c of data[l]) if (c.note) out.push({ o: c, k: 'note', ent: true });
  return out;
}
// A file or folder was renamed or moved: paths follow it. A note that got a new name gives its new name to its event
// (or person or location), unless that name already is the title. Returns true when anything changed.
function tlRemapPath(data, from, to, isFile) {
  let changed = false;
  const renamed = isFile && tlBase(from) !== tlBase(to);
  for (const { o, k, ev, ent } of tlPathSlots(data)) {
    const p = o[k];
    if (p !== from && !p.startsWith(from + '/')) continue;
    o[k] = to + p.slice(from.length); changed = true;
    if (renamed && p === from && ev && tlNoteName(o.title) !== tlBase(to)) o.title = tlBase(to);
    if (renamed && p === from && ent && o.name === tlBase(from)) o.name = tlBase(to);
  }
  return changed;
}
// A file or folder was deleted: events, people and locations that pointed at it keep going, with no note or chapter.
function tlForgetPath(data, path) {
  let changed = false;
  for (const { o, k } of tlPathSlots(data)) if (o[k] === path || o[k].startsWith(path + '/')) { o[k] = null; changed = true; }
  return changed;
}
// The chapters events are linked to: Map of path to event id (the first event wins).
function tlChapterLinks(data) {
  const m = new Map();
  for (const e of data.events) if (e.chapter && !m.has(e.chapter)) m.set(e.chapter, e.id);
  return m;
}

// Deleting an event that has a wiki note: delete the note too, or keep it?
class TlDeleteModal extends Modal {
  constructor(app, title, noteName, done) { super(app); this.title = title; this.noteName = noteName; this.done = done; }
  onOpen() {
    const c = this.contentEl;
    c.createEl('h3', { text: 'Delete “' + this.title + '”?' });
    c.createDiv({ cls: 'wr-hm-sub', text: 'This event has a wiki note, “' + this.noteName + '”. You can keep the note (it stays in the wiki, no longer linked to the timeline) or move it to the trash too.' });
    const row = c.createDiv({ cls: 'wr-np-modal-row' });
    const pick = (v) => { this.picked = true; this.close(); this.done(v); };
    row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => { this.close(); });
    row.createEl('button', { text: 'Delete event, keep note' }).addEventListener('click', () => pick('event'));
    row.createEl('button', { text: 'Delete event and note', cls: 'mod-warning' }).addEventListener('click', () => pick('both'));
  }
  onClose() { this.contentEl.empty(); }
}

// ---- Timeline: characters and arcs ----
// The ten story colors (the pane itself always follows the theme). A character, arc or location with no color of its own
// takes one by its place in its list.
const TL_PALETTE = [['Amber', '#e0a04f'], ['Blue', '#6aa6e8'], ['Purple', '#b08ae0'], ['Green', '#5fbf7f'], ['Coral', '#e07a78'], ['Teal', '#4fc1c0'], ['Pink', '#e58ac0'], ['Olive', '#c2b84f'], ['Sand', '#c9a27a'], ['Grey', '#a3abb6']];
const TL_KIND_LIST = { char: 'characters', arc: 'arcs', location: 'locations' };
function tlColorOf(data, kind, id) {
  const own = data.colors && data.colors.items && data.colors.items[kind + ':' + id];
  if (typeof own === 'string' && /^#[0-9a-f]{3,8}$/i.test(own)) return own;
  const i = (data[TL_KIND_LIST[kind]] || []).findIndex((x) => x.id === id);
  return TL_PALETTE[(i < 0 ? 0 : i) % TL_PALETTE.length][1];
}
// Where an event sits on a scale: the middle of a day, the start of a month or year.
function tlTrackX(r, sc) {
  return r.prec === 'day' ? tlClamp(Math.round((sc.x(r.s) + sc.x(r.e)) / 2), 0, sc.W) : tlClamp(sc.x(r.s), 0, sc.W);
}
// Tick kind for a stretch of days.
const tlTickMode = (days) => (days > 700 ? 'years' : days > 80 ? 'months' : 'weeks');
// A scale fitted to some spans, with a little room either side: several arcs on one axis.
function tlSpanFit(rs) {
  let s = Math.min(...rs.map((r) => r.s)), e = Math.max(...rs.map((r) => tlUntil(r)));
  const span = e - s; s -= span * 0.06 + 20 * TL_DAY; e += span * 0.06 + 20 * TL_DAY;
  const days = (e - s) / TL_DAY, W = Math.max(960, Math.round(days * 1.6)), ppd = W / days;
  return { s, e, ppd, W, days, x: (t) => Math.round((t - s) / TL_DAY * ppd) };
}
// An arc's events in beat order: those in the arc's own order first, then the rest by time. placed: tlResolveAll's list.
function tlArcBeats(data, arcId, placed) {
  const arc = data.arcs.find((a) => a.id === arcId);
  if (!arc) return [];
  const mine = placed.filter((x) => x.ev.arcs.includes(arcId)), pos = new Map((arc.order || []).map((id, i) => [id, i]));
  return mine.filter((x) => pos.has(x.ev.id)).sort((a, b) => pos.get(a.ev.id) - pos.get(b.ev.id)).concat(mine.filter((x) => !pos.has(x.ev.id)));
}
// One arc's beats along an axis: 'even' spaces them evenly, 'scale' by their dates. rs: the beats' spans in beat order.
function tlArcFit(rs, spacing) {
  const n = rs.length;
  if (spacing !== 'scale' || n < 2) {
    const W = Math.max(720, n * 200), pad = 100, step = (W - 2 * pad) / Math.max(1, n - 1);
    return { W, xs: rs.map((_, i) => (n === 1 ? Math.round(W / 2) : Math.round(pad + i * step))), sc: null };
  }
  let s = Math.min(...rs.map((r) => r.s)), e = Math.max(...rs.map((r) => tlUntil(r)));
  const span = e - s; s -= span * 0.08 + 20 * TL_DAY; e += span * 0.08 + 20 * TL_DAY;
  const days = (e - s) / TL_DAY, W = 960, ppd = W / days, sc = { s, e, ppd, W, days, x: (t) => Math.round((t - s) / TL_DAY * ppd) };
  return { W, xs: rs.map((r) => tlTrackX(r, sc)), sc };
}
// The characters to show first: up to n of those with the most events.
function tlDefaultTracks(data, n) {
  const count = new Map(data.characters.map((c) => [c.id, 0]));
  for (const e of data.events) for (const id of e.characters) if (count.has(id)) count.set(id, count.get(id) + 1);
  return data.characters.filter((c) => count.get(c.id) > 0).sort((a, b) => count.get(b.id) - count.get(a.id)).slice(0, n).map((c) => c.id);
}
// The arc to show first: the one with the most events.
function tlDefaultArc(data) {
  const n = (a) => data.events.filter((e) => e.arcs.includes(a.id)).length;
  const best = data.arcs.slice().sort((a, b) => n(b) - n(a))[0];
  return best && n(best) ? best.id : (data.arcs[0] && data.arcs[0].id) || null;
}

// ---- Timeline: event colors and the calendar ----
const tlHex = (v) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : null);
// The color an event is drawn in, by the "Color events by" choice; null means the theme accent.
function tlEventColor(data, ev) {
  const by = data.colors && data.colors.colorBy;
  if (by === 'char') return ev.characters.length ? tlColorOf(data, 'char', ev.characters[0]) : null;
  if (by === 'arc') return ev.arcs.length ? tlColorOf(data, 'arc', ev.arcs[0]) : null;
  if (by === 'location') return ev.location ? tlColorOf(data, 'location', ev.location) : null;
  if (by === 'own') return tlHex(data.colors.items && data.colors.items['event:' + ev.id]);
  return null;
}
// The small dots on a card for the others beyond the first (the first sets the card's color): [{ color, name }].
function tlEventDots(data, ev) {
  const by = data.colors && data.colors.colorBy;
  if (by === 'char') return ev.characters.slice(1).map((id) => { const x = data.characters.find((c) => c.id === id); return { color: tlColorOf(data, 'char', id), name: x && x.name ? x.name : id }; });
  if (by === 'arc') return ev.arcs.slice(1).map((id) => { const x = data.arcs.find((a) => a.id === id); return { color: tlColorOf(data, 'arc', id), name: x && x.name ? x.name : id }; });
  return [];
}
const TL_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const tlMonthKey = (t) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
// The Calendar tab is offered only when some event has a full date.
const tlHasFullDates = (placed) => placed.some((x) => x.r.prec === 'day');
// The months that have an event with a day or a month, as sorted keys (year * 12 + month).
function tlCalKeys(placed) {
  return [...new Set(placed.filter((x) => x.r.prec === 'day' || x.r.prec === 'month').map((x) => tlMonthKey(x.r.s)))].sort((a, b) => a - b);
}
// One month of the calendar. ws: 0 Sunday, 1 Monday. cells hold null (outside the month) or { day, t, items }.
function tlCalMonth(placed, key, ws) {
  const cy = Math.floor(key / 12), cm = key % 12, w = ws === 0 ? 0 : 1;
  const lead = (new Date(tlUTC(cy, cm, 1)).getUTCDay() - w + 7) % 7, dim = new Date(tlUTC(cy, cm + 1, 0)).getUTCDate();
  const byDay = new Map();
  for (const x of placed) if (x.r.prec === 'day') { if (!byDay.has(x.r.s)) byDay.set(x.r.s, []); byDay.get(x.r.s).push(x); }
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= dim; d++) { const t = tlUTC(cy, cm, d); cells.push({ day: d, t, items: byDay.get(t) || [] }); }
  while (cells.length % 7) cells.push(null);
  return {
    year: cy, month: cm, title: TL_MONTHS[cm] + ' ' + cy,
    dows: Array.from({ length: 7 }, (_, i) => TL_DOW[(i + w) % 7]),
    cells,
    monthOnly: placed.filter((x) => x.r.prec === 'month' && tlMonthKey(x.r.s) === key),
    yearOnly: placed.filter((x) => x.r.prec === 'year' && new Date(x.r.s).getUTCFullYear() === cy)
  };
}
// Underline colors for wiki names in the text: by category (the same six hues as the timeline palette), or by the timeline's colors.
const WK_CAT_COLORS = { character: '#e0a04f', location: '#6aa6e8', event: '#b08ae0', object: '#5fbf7f', group: '#e07a78', term: '#4fc1c0' };
function wkCatColor(key) {
  if (!key) return null;
  if (WK_CAT_COLORS[key]) return WK_CAT_COLORS[key];
  const spare = ['#e58ac0', '#c2b84f', '#c9a27a', '#a3abb6'];
  let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return spare[h % spare.length];
}

// ---- Timeline: relationships ----
// A relationship joins two characters and has phases; a phase starts at an event and lasts until the next phase starts.
// "Now" is a point in the story, an event: the phase in force there is the latest one that started at or before it.
const TL_DASHED_KINDS = new Set(['rival', 'enemy']);
// The edges to draw as of event number asOf in time order (order: event ids in time order): [{ a, b, kind, label, dashed, changed, prev, from }].
// changed: this phase starts at that very event. prev: the phase it replaced, if any.
// A phase whose from is '' was set by hand on a character's wiki page: it holds from the start of the story, before any event.
const TL_START = '';
const tlPhaseAt = (p, idx) => (p.from === TL_START ? -1 : idx.get(p.from));
function tlRelEdges(data, order, asOf) {
  const idx = new Map(order.map((id, i) => [id, i])), known = new Set(data.characters.map((c) => c.id)), out = [];
  for (const r of data.relationships) {
    if (!known.has(r.a) || !known.has(r.b) || r.a === r.b) continue;
    const act = r.phases.map((p) => ({ p, i: tlPhaseAt(p, idx) })).filter((x) => x.i != null && x.i <= asOf).sort((x, y) => x.i - y.i);
    if (!act.length) continue;
    const cur = act[act.length - 1];
    out.push({ a: r.a, b: r.b, kind: cur.p.kind, label: cur.p.label || cur.p.kind, dashed: tlIsDashed(data, cur.p.kind), changed: cur.i === asOf, prev: act.length > 1 ? act[act.length - 2].p : null, from: cur.p.from });
  }
  return out;
}
// The short list under the graph: what turns at this event.
function tlRelChanges(data, edges) {
  const nm = (id) => { const c = data.characters.find((x) => x.id === id); return c && c.name ? c.name : id; };
  return edges.filter((e) => e.changed).map((e) => nm(e.a) + ' and ' + nm(e.b) + ': ' + (e.prev ? (e.prev.label || e.prev.kind) + ' → ' + e.label : 'now ' + e.label));
}
// Fixed positions for n characters on an ellipse inside w by h, starting at the top and going clockwise, so nodes never move.
function tlCirclePos(n, w, h, margin) {
  const cx = w / 2, cy = h / 2, rx = w / 2 - margin, ry = h / 2 - margin;
  return Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n); return { x: Math.round(cx + rx * Math.cos(a)), y: Math.round(cy + ry * Math.sin(a)) }; });
}
// Starts a phase at an event for a pair (either order); one that already starts at that event is changed instead.
function tlAddPhase(data, a, b, from, kind, label) {
  let r = data.relationships.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (!r) { r = { a, b, phases: [] }; data.relationships.push(r); }
  const k = tlKindsOf(data).includes(kind) ? kind : 'other', cur = r.phases.find((p) => p.from === from);
  if (cur) { cur.kind = k; cur.label = String(label || ''); } else r.phases.push({ from, kind: k, label: String(label || '') });
  return r;
}
// Takes away the phase that starts at an event; a pair left with no phase is dropped.
function tlRemovePhase(data, a, b, from) {
  const r = data.relationships.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (!r) return false;
  const n = r.phases.length; r.phases = r.phases.filter((p) => p.from !== from);
  if (!r.phases.length) data.relationships = data.relationships.filter((x) => x !== r);
  return r.phases.length !== n;
}
// The phases that start at an event: [{ rel, phase }].
function tlPhasesAt(data, evId) {
  const out = [];
  for (const rel of data.relationships) for (const phase of rel.phases) if (phase.from === evId) out.push({ rel, phase });
  return out;
}

// ---- Relationships on a character's wiki page ----
// The timeline character a wiki note stands for: the one linked to the note, else one with no note yet named like it
// (names: the note's name and aliases). Gives the id, or null.
function tlCharOfNote(data, path, names) {
  const byNote = data.characters.find((c) => c.note === path);
  if (byNote) return byNote.id;
  const keys = new Set((names || []).map((n) => String(n).trim().toLowerCase()).filter(Boolean));
  const byName = data.characters.find((c) => !c.note && c.name && keys.has(String(c.name).trim().toLowerCase()));
  return byName ? byName.id : null;
}
// Makes sure a wiki character is on the timeline's list of characters (linking a same-named one that has no note yet). Gives the id.
function tlEnsureChar(data, name, path) {
  const id = tlCharOfNote(data, path, [name]);
  if (id) { const c = data.characters.find((x) => x.id === id); if (!c.note && path) c.note = path; return id; }
  const nid = tlSlug(name, data.characters.map((c) => c.id));
  data.characters.push({ id: nid, name: String(name || nid), note: path || null });
  return nid;
}
// One character's relationships as they stand at the end of the story, by the other character's name:
// [{ other, kind, label, dashed, start, steps: [{ from, kind, label }] }]. order: event ids in time order.
// start: the phase set by hand that holds from the start, or null. steps: every phase in story order.
function tlCharRels(data, id, order) {
  const idx = new Map(order.map((x, i) => [x, i])), byId = new Map(data.characters.map((c) => [c.id, c])), out = [];
  for (const r of data.relationships) {
    if (r.a === r.b || (r.a !== id && r.b !== id)) continue;
    const other = r.a === id ? r.b : r.a;
    if (!byId.has(other)) continue;
    const steps = r.phases.map((p) => ({ p, i: tlPhaseAt(p, idx) })).filter((x) => x.i != null).sort((x, y) => x.i - y.i).map((x) => x.p);
    if (!steps.length) continue;
    const cur = steps[steps.length - 1];
    out.push({ other, kind: cur.kind, label: cur.label || cur.kind, dashed: tlIsDashed(data, cur.kind), start: r.phases.find((p) => p.from === TL_START) || null, steps: steps.map((p) => ({ from: p.from, kind: p.kind, label: p.label || p.kind, own: p.label || '' })) });
  }
  const nm = (x) => String((byId.get(x.other) || {}).name || x.other);
  return out.sort((x, y) => nm(x).localeCompare(nm(y)));
}
// When a phase starts, in words, for the list on a character page: i is its place among the tie's phases.
function tlStepWhen(from, i, evTitle) {
  if (from === TL_START) return 'from the start';
  return (i ? 'at “' : 'from “') + evTitle(from) + '”';
}
// ---- Relationship graphs you can play with ----
// One step of a small force layout, like Obsidian's graph: linked nodes pull towards a set distance, all nodes push each
// other apart, and a light pull keeps them near the middle (the anchor, if any, firmly in it). Nodes with fixed set
// (being dragged) stay put. Moves nodes inside the box and gives the motion left, to know when it has settled.
// nodes: [{ x, y, vx, vy, fixed }]; links: [[i, j]]; o: { w, h, margin, len, anchor }.
function tlForceStep(nodes, links, o) {
  const n = nodes.length, fx = new Array(n).fill(0), fy = new Array(n).fill(0), len = o.len || 90, m = o.margin || 30;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y, d2 = dx * dx + dy * dy;
    if (d2 < 0.01) { dx = (i % 2 ? 1 : -1) * 0.5; dy = 0.5; d2 = 0.5; }   // two nodes on the same spot: nudge them apart
    const d = Math.sqrt(d2), f = 2200 / Math.max(d2, 100);
    fx[i] -= (dx / d) * f; fy[i] -= (dy / d) * f; fx[j] += (dx / d) * f; fy[j] += (dy / d) * f;
  }
  for (const [i, j] of links) {
    const dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y, d = Math.max(1, Math.hypot(dx, dy)), f = (d - len) * 0.03;
    fx[i] += (dx / d) * f; fy[i] += (dy / d) * f; fx[j] -= (dx / d) * f; fy[j] -= (dy / d) * f;
  }
  let moving = 0;
  nodes.forEach((nd, i) => {
    if (nd.fixed) { nd.vx = 0; nd.vy = 0; return; }
    const g = i === o.anchor ? 0.06 : 0.006;
    fx[i] += (o.w / 2 - nd.x) * g; fy[i] += (o.h / 2 - nd.y) * g;
    nd.vx = ((nd.vx || 0) + fx[i]) * 0.8; nd.vy = ((nd.vy || 0) + fy[i]) * 0.8;
    const sp = Math.hypot(nd.vx, nd.vy); if (sp > 12) { nd.vx *= 12 / sp; nd.vy *= 12 / sp; }
    nd.x = tlClamp(nd.x + nd.vx, m, o.w - m); nd.y = tlClamp(nd.y + nd.vy, m, o.h - m);
    moving += Math.abs(nd.vx) + Math.abs(nd.vy);
  });
  return moving;
}
// Makes a drawn relationship graph playable: drag a circle and the others follow and settle, as in Obsidian's graph.
// A press that doesn't move is a click (onTap). nodes: [{ x, y, r, g, ring, dot, text }] with g the circle's <g>;
// edges: [{ a, b, line, text, t }] with a and b node indexes and t where along the line its label sits (default the middle). o: { w, h, margin, len, anchor, auto (settle at once), onTap(i), onMove() after each step }.
// A character's name under a circle in a graph: whole unless very long, then cut with an ellipsis.
function tlShortName(name, max) {
  const s = String(name).trim(), n = max || 24;
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}
// Where to centre a name of width tw under a circle at x, so the whole name stays inside a graph w wide.
function tlLabelX(x, tw, w) {
  const half = (tw || 0) / 2 + 4;
  return half * 2 >= w ? w / 2 : tlClamp(x, half, w - half);
}
function tlPlayGraph(svg, nodes, edges, o) {
  const links = edges.map((e) => [e.a, e.b]), win = svg.ownerDocument.defaultView;
  const place = () => {
    for (const [i, nd] of nodes.entries()) {
      for (const c of [nd.ring, nd.dot]) { c.setAttribute('cx', String(Math.round(nd.x))); c.setAttribute('cy', String(Math.round(nd.y))); }
      // the name goes above a circle in the top half and below one in the bottom half, away from the lines to the middle
      if (nd.up == null || (nd.up && nd.y > o.h / 2 + 8) || (!nd.up && nd.y < o.h / 2 - 8)) nd.up = i !== o.anchor && nd.y < o.h / 2;
      const ty = nd.up ? nd.y - nd.r - 8 : nd.y + nd.r + 15;
      if (!nd.tw) { try { nd.tw = nd.text.getBBox().width; } catch { nd.tw = 0; } }
      const tx = tlLabelX(nd.x, nd.tw, o.w);   // a long name near the edge slides inwards rather than running off the graph
      nd.text.setAttribute('x', String(Math.round(tx))); nd.text.setAttribute('y', String(Math.round(ty)));
      if (nd.bg) {   // a backing behind the name, so a line passing under it doesn't show between the words
        nd.bg.setAttribute('x', String(Math.round(tx - nd.tw / 2 - 3))); nd.bg.setAttribute('y', String(Math.round(ty - 11))); nd.bg.setAttribute('width', String(Math.round(nd.tw + 6))); nd.bg.setAttribute('height', '15');
      }
    }
    for (const e of edges) {
      const P = nodes[e.a], Q = nodes[e.b];
      e.line.setAttribute('x1', String(Math.round(P.x))); e.line.setAttribute('y1', String(Math.round(P.y)));
      e.line.setAttribute('x2', String(Math.round(Q.x))); e.line.setAttribute('y2', String(Math.round(Q.y)));
      if (e.text) { const t = e.t || 0.5; e.text.setAttribute('x', String(Math.round(P.x + (Q.x - P.x) * t))); e.text.setAttribute('y', String(Math.round(P.y + (Q.y - P.y) * t) + 4)); }
    }
  };
  const still = win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, frames = 0, drag = null;
  const tick = () => {
    raf = 0;
    if (!svg.isConnected) return;
    const left = tlForceStep(nodes, links, o); place(); frames++; if (o.onMove) o.onMove();
    if (drag || (left > 0.05 * nodes.length && frames < 400)) raf = win.requestAnimationFrame(tick);
  };
  const run = () => {
    frames = 0;
    if (still && !drag) { for (let i = 0; i < 300; i++) if (tlForceStep(nodes, links, o) < 0.01) break; place(); if (o.onMove) o.onMove(); return; }
    if (!raf) raf = win.requestAnimationFrame(tick);
  };
  const at = (e) => { const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const ctm = svg.getScreenCTM(); return ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 }; };
  nodes.forEach((nd, i) => {
    nd.g.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); nd.g.setPointerCapture(e.pointerId);
      const p = at(e); drag = { i, sx: p.x, sy: p.y, ox: nd.x, oy: nd.y, moved: false }; nd.fixed = true; nd.g.classList.add('is-drag');
    });
    nd.g.addEventListener('pointermove', (e) => {
      if (!drag || drag.i !== i) return;
      const p = at(e), dx = p.x - drag.sx, dy = p.y - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      if (!drag.moved) { drag.moved = true; run(); }
      nd.x = tlClamp(drag.ox + dx, o.margin || 30, o.w - (o.margin || 30)); nd.y = tlClamp(drag.oy + dy, o.margin || 30, o.h - (o.margin || 30));
      if (still) { place(); if (o.onMove) o.onMove(); }
    });
    const up = (e, cancel) => {
      if (!drag || drag.i !== i) return;
      const moved = drag.moved; drag = null; nd.fixed = false; nd.g.classList.remove('is-drag');
      if (nd.g.hasPointerCapture(e.pointerId)) nd.g.releasePointerCapture(e.pointerId);
      if (moved) run(); else if (!cancel && o.onTap) o.onTap(i);
    };
    nd.g.addEventListener('pointerup', (e) => up(e, false));
    nd.g.addEventListener('pointercancel', (e) => up(e, true));
  });
  place();
  if (o.auto) run();
  return { place, run };
}
// Where the other characters sit around the one in the middle: n points on a circle, starting at the top, going clockwise.
// With an even number, the circle is turned half a step so that no one sits straight below the middle, over its name.
function tlStarPos(n, w, h, margin) {
  if (n === 1) return [{ x: Math.round(w / 2), y: margin }];
  const cx = w / 2, cy = h / 2, rx = w / 2 - margin, ry = h / 2 - margin, turn = n % 2 ? 0 : Math.PI / n;
  return Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + turn + (2 * Math.PI * i) / n; return { x: Math.round(cx + rx * Math.cos(a)), y: Math.round(cy + ry * Math.sin(a)) }; });
}

// ---------------------------------------------------------------------------------------------
// Timeline tab: one project's story time. The Main view (horizontal or vertical) and the details
// panel for the selected event. Everything is saved to the project's _timeline.json at once.
// ---------------------------------------------------------------------------------------------
const TL_VIEW = 'writing-den-timeline';
const TL_CARD_W = 178, TL_LANE = 76, TL_TOP = 70;
const TL_TABS = [['main', 'Main timeline'], ['chars', 'Characters'], ['arcs', 'Arcs'], ['cal', 'Calendar']];
const TL_TYPES = [['year', 'Year'], ['month', 'Month'], ['day', 'Full date'], ['rel', 'Relative']];
const TL_BADGE = { year: 'Year only', month: 'Month', day: 'Full date', rel: 'Relative' };
class TimelineView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf); this.plugin = plugin; this.projectPath = null; this.data = null; this.error = ''; this.readOnly = false;
    this.sel = null; this._save = null; this._text = null; this._reveal = false; this._focus = null;
  }
  getViewType() { return TL_VIEW; }
  getDisplayText() { return this.projectPath ? 'Timeline · ' + this.projectPath.split('/').pop() : 'Timeline'; }
  getIcon() { return 'clock'; }
  getState() { return { project: this.projectPath, sel: this.sel }; }
  async setState(state, result) {
    await this.flush();
    this.projectPath = state && state.project ? state.project : null;
    this.sel = state && state.sel ? state.sel : null;
    await super.setState(state, result);
    await this.load();
  }
  async onOpen() {
    this.contentEl.addClass('wr-tl');
    this.registerEvent(this.app.vault.on('modify', (f) => { if (this.projectPath && f.path === this.plugin.timelinePath({ path: this.projectPath })) this.external(); }));
    this.registerDomEvent(this.contentEl, 'keydown', (e) => this.key(e));
    await this.load();
  }
  async onClose() { await this.flush(); }

  // ---- data ----
  get folder() { const f = this.projectPath && this.app.vault.getAbstractFileByPath(this.projectPath); return f && f.children ? f : null; }
  async load() {
    const fo = this.folder;
    if (!fo) { this.data = null; this.error = ''; this.draw(); return; }
    const r = await this.plugin.readTimeline(fo);
    this.data = r.data; this.error = r.error; this.readOnly = r.readOnly;
    this._text = r.data ? tlSerialize(r.data) : null;
    // an event whose note is gone from its path (moved while Writer's Den was not watching) finds it again by its timeline-id
    let fixed = false;
    if (r.data && !r.error && !r.readOnly && r.data.events.some((e) => e.note)) {
      const ids = this.plugin.tlNoteIds(this.projectPath);
      for (const e of r.data.events) if (e.note && !this.app.vault.getAbstractFileByPath(e.note) && ids.has(e.id)) { e.note = ids.get(e.id); fixed = true; }
    }
    if (fixed) this.changed(); else this.draw();
  }
  // The file changed on disk: show it, unless that was our own write or we have unsaved edits.
  async external() {
    if (this._save != null || !this.folder) return;
    const r = await this.plugin.readTimeline(this.folder);
    if (this._save != null || (r.data ? tlSerialize(r.data) : null) === this._text) return;
    this.data = r.data; this.error = r.error; this.readOnly = r.readOnly; this._text = r.data ? tlSerialize(r.data) : null;
    this.draw();
  }
  changed() { this.draw(); window.clearTimeout(this._save); this._save = window.setTimeout(() => this.flush(), 300); }
  async flush() {
    if (this._save == null) return;
    window.clearTimeout(this._save); this._save = null;
    const fo = this.folder;
    if (!fo || !this.data || this.error || this.readOnly) return;
    this._text = tlSerialize(this.data);
    await this.plugin.writeTimeline(fo, this.data);
  }
  results() { return tlResolveAll(this.data.events); }
  evOf(id) { return this.data.events.find((e) => e.id === id) || null; }
  rtl() { return tlIsRtl([this.projectPath || ''].concat(this.data.events.map((e) => e.title))); }

  // ---- drawing ----
  seg(parent, opts, cur, fn, label) {
    const box = parent.createDiv({ cls: 'wr-tl-seg', attr: { role: 'group', 'aria-label': label || '' } });
    for (const [k, l] of opts) { const b = box.createEl('button', { text: l, attr: { 'aria-pressed': String(cur === k) } }); b.disabled = this.readOnly; b.addEventListener('click', () => { if (cur !== k) fn(k); }); }
    return box;
  }
  draw() {
    const c = this.contentEl, p = this.plugin, old = c.querySelector('.wr-tl-scroll'), sl = old ? old.scrollLeft : 0;
    c.empty();
    if (!this.projectPath || !this.folder) { c.createDiv({ cls: 'wr-hm-empty', text: 'Open the timeline from a project (Writing Projects, then a project, then Timeline).' }); return; }
    const top = c.createDiv({ cls: 'wr-hm-top' });
    const back = top.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Back to the project' } });
    setIcon(back.createSpan({ cls: 'wr-hm-btn-icon' }), 'chevron-left'); back.createSpan({ text: p.backLabel(this.projectPath) });
    back.addEventListener('click', () => p.goProject(p.leafOf(c), this.projectPath));
    const h = top.createEl('h2'); const hl = h.createSpan({ cls: 'wr-hm-crumb is-link', text: this.projectPath.split('/').pop() + ' / ' }); hl.addEventListener('click', () => p.goProject(p.leafOf(c), this.projectPath)); h.createSpan({ text: 'Timeline' });
    if (this.error || !this.data) {
      const m = c.createDiv({ cls: 'wr-tl-problem' });
      m.createEl('h3', { text: 'The timeline file can’t be used' });
      m.createDiv({ text: '_timeline.json in this project is ' + (this.error || 'missing') + '. Writer’s Den will not change it. Fix or remove the file, then reopen the timeline.' });
      return;
    }
    const d = this.data, all = this.results(), vw = d.view;
    if (this.sel && !this.evOf(this.sel)) this.sel = null;
    const hasCal = tlHasFullDates(all.placed), fullN = all.placed.filter((x) => x.r.prec === 'day').length;
    const tab = TL_TABS.some((t) => t[0] === vw.tab) && (vw.tab !== 'cal' || hasCal) ? vw.tab : 'main';   // Calendar is hidden, not greyed, with no full date
    const cal = tab === 'cal' ? this.calState(all) : null;
    const tabs = c.createDiv({ cls: 'wr-tl-tabs', attr: { role: 'tablist', 'aria-label': 'Timeline views' } });
    for (const [k, l] of TL_TABS.filter((t) => t[0] !== 'cal' || hasCal)) {
      const b = tabs.createEl('button', { cls: 'wr-tl-tab', text: l, attr: { role: 'tab', 'aria-selected': String(tab === k) } });
      b.addEventListener('click', () => { if (tab === k) return; vw.tab = k; this.ensurePicks(); this._reveal = true; this.changed(); });
    }
    const bar = c.createDiv({ cls: 'wr-tl-bar' });
    const add = bar.createEl('button', { cls: 'mod-cta', text: '+ Add event' }); add.disabled = this.readOnly; add.addEventListener('click', () => this.addEvent());
    const setView = (k, v) => { vw[k] = v; this._reveal = true; this.changed(); };
    const resSeg = () => this.seg(bar, TL_RES.map((r) => [r, r[0].toUpperCase() + r.slice(1)]), vw.res, (v) => setView('res', v), 'Scale');
    const toggle = (key, id) => { vw[key] = vw[key].includes(id) ? vw[key].filter((x) => x !== id) : vw[key].concat(id); this.changed(); };
    const chosenArcs = d.arcs.filter((a) => vw.arcs.includes(a.id));
    if (tab === 'main') {
      this.seg(bar, [['h', 'Horizontal'], ['v', 'Vertical']], vw.orient, (v) => setView('orient', v), 'Layout');
      if (vw.orient !== 'v') resSeg();
    } else if (tab === 'chars') {
      this.picks(bar, 'Tracks', d.characters, vw.chars, 'char', (id) => toggle('chars', id));
      resSeg();
    } else if (tab === 'cal') {
      const go = (k) => { this.calKey = k; this.draw(); };
      const prev = bar.createEl('button', { cls: 'wr-tl-pick', text: '‹', attr: { 'aria-label': 'Previous month with events' } }); prev.disabled = cal.prev == null; prev.addEventListener('click', () => go(cal.prev));
      bar.createSpan({ cls: 'wr-tl-caltitle', text: cal.m ? cal.m.title : '' });
      const next = bar.createEl('button', { cls: 'wr-tl-pick', text: '›', attr: { 'aria-label': 'Next month with events' } }); next.disabled = cal.next == null; next.addEventListener('click', () => go(cal.next));
    } else {
      this.picks(bar, 'Arcs', d.arcs, vw.arcs, 'arc', (id) => toggle('arcs', id));
      if (chosenArcs.length === 1) this.seg(bar, [['even', 'Even beats'], ['scale', 'To scale']], vw.arcSpacing, (v) => setView('arcSpacing', v), 'Beat spacing');
    }
    const selEv = this.sel && this.evOf(this.sel);
    const note = bar.createSpan({ cls: 'wr-hm-sub wr-tl-note' });
    const windowed = (tab === 'main' && vw.orient !== 'v' || tab === 'chars') && (vw.res === 'weeks' || vw.res === 'days');
    if (this.readOnly) note.setText('Made by a newer Writer’s Den: read only.');
    else if (tab === 'cal') note.setText('Shown because ' + fullN + (fullN === 1 ? ' event has' : ' events have') + ' a full date.');
    else if (windowed) note.setText((vw.res === 'weeks' ? '12 weeks' : '24 days') + ' either side of ' + (selEv ? '“' + selEv.title + '”' : 'the first event') + '.');
    else note.setText(all.placed.length + (all.placed.length === 1 ? ' event' : ' events') + (all.unplaced.length ? ', ' + all.unplaced.length + ' not placed' : ''));
    const body = c.createDiv({ cls: 'wr-tl-body' }), main = body.createDiv({ cls: 'wr-tl-main' }), side = body.createDiv({ cls: 'wr-tl-side' });
    if (all.unplaced.length) {
      const tray = main.createDiv({ cls: 'wr-tl-tray' });
      tray.createDiv({ cls: 'wr-tl-tray-h', text: 'Not placed (' + all.unplaced.length + ')' });
      for (const u of all.unplaced) {
        const b = tray.createEl('button', { cls: 'wr-tl-tray-row' + (u.ev.id === this.sel ? ' is-sel' : '') });
        b.createSpan({ cls: 'wr-tl-tray-t', text: u.ev.title }).setAttribute('dir', 'auto'); b.createSpan({ cls: 'wr-hm-sub', text: u.reason });
        b.addEventListener('click', () => this.select(u.ev.id));
      }
    }
    if (!d.events.length) {
      const box = main.createDiv({ cls: 'wr-tl-empty' });
      box.createEl('h3', { text: 'Your story in time' });
      box.createDiv({ cls: 'wr-hm-sub', text: 'Add events with a year, a month, a full date, or “8 months after the robbery”. You only need to be as exact as you know.' });
      const b = box.createEl('button', { cls: 'mod-cta', text: '+ Add the first event' }); b.disabled = this.readOnly; b.addEventListener('click', () => this.addEvent());
    } else if (tab === 'chars') this.drawChars(main, all, sl);
    else if (tab === 'arcs') this.drawArcs(main, all, sl);
    else if (tab === 'cal') this.drawCal(main, cal);
    else if (vw.orient === 'v') this.drawV(main, all);
    else this.drawH(main, all, sl);
    this.drawDetails(side, all);
    this.drawColors(side);
    this.drawRelations(side, all);
    if (this._focus) {
      const t = this._focus; this._focus = null;
      const el = c.querySelector(t === 'title' ? '.wr-tl-title' : '.wr-tl-card.is-sel, .wr-tl-vcard.is-sel, .wr-tl-pill.is-sel, .wr-tl-beat.is-sel, .wr-tl-calev.is-sel');
      if (el) { el.focus({ preventScroll: true }); if (t === 'title') el.select(); }
    }
  }
  // Gives an element the event's story color (--tl-c); with no color the theme accent shows through.
  // Gives an element a story color (--tl-c); the stylesheet shows it darker on a light theme so it stays visible.
  paint(el, color) { if (color) el.style.setProperty('--tl-c', color); }
  tint(el, ev) { const col = tlEventColor(this.data, ev); if (col) el.style.setProperty('--tl-c', col); }
  cardInner(b, ev, r, line, noBadge) {
    this.tint(b, ev);
    const t = b.createSpan({ cls: 'wr-tl-card-t' });
    t.createSpan({ cls: 'wr-tl-sw' }); t.createSpan({ cls: 'wr-tl-card-name', text: ev.title }).setAttribute('dir', 'auto');
    const dots = tlEventDots(this.data, ev);
    if (dots.length) { const st = t.createSpan({ cls: 'wr-tl-dots wr-tl-dotstack' }); for (const x of dots) { const dt = st.createSpan({ cls: 'wr-tl-dot', attr: { title: x.name } }); this.paint(dt, x.color); } }
    const m = b.createSpan({ cls: 'wr-tl-card-m' });
    if (!noBadge) m.createSpan({ cls: 'wr-tl-badge', text: r && r.until != null ? 'Period' : TL_BADGE[ev.date && ev.date.type] || '' });   // an event with an end date
    if (line) m.createSpan({ cls: 'wr-tl-card-d', text: line });
  }
  relLine(ev, r) { return ev.date && ev.date.type === 'rel' ? '↳ ' + Math.abs(ev.date.n) + ' ' + ev.date.unit + (ev.date.n < 0 ? ' before ' : ' after ') + this.evTitle(ev.date.anchor) : tlFormat(r); }
  evTitle(id) { const e = this.evOf(id); return e ? e.title : id; }
  hook(b, ev) {
    b.dataset.id = ev.id;
    b.setAttribute('title', ev.title || '');   // the full title on hover, since a long one is cut short on the card
    b.addEventListener('click', () => this.select(ev.id));
    b.addEventListener('dblclick', () => this.openEvent(ev));
  }
  drawH(main, all, sl) {
    const d = this.data, res = d.view.res, rtl = this.rtl();
    const sel = this.sel ? all.placed.find((x) => x.ev.id === this.sel) : null, selEv = sel ? sel.ev : null;
    const anchor = selEv && selEv.date && selEv.date.type === 'rel' ? selEv.date.anchor : null;
    const sc = tlScale(res, all.placed, sel ? sel.r : null), ticks = tlTicks(sc, res, this.plugin.settings.timelineWeekStart === 0 ? 0 : 1);
    const mx = (x, w) => (rtl ? sc.W - x - (w || 0) : x);
    const items = all.placed.filter((x) => tlUntil(x.r) > sc.s && x.r.s < sc.e).map((x) => {
      const range = x.r.until != null, pt = x.r.prec === 'day' && !range, x0 = tlClamp(sc.x(x.r.s), 0, sc.W), x1 = tlClamp(sc.x(tlUntil(x.r)), 0, sc.W), px = pt ? tlClamp(Math.round((x0 + x1) / 2), 0, sc.W) : x0;
      const left = tlClamp(px - 8, 0, Math.max(0, sc.W - TL_CARD_W));
      return { x: x, pt, range, px, x0, x1, left, w: range ? x1 - left : 0 };   // a bar keeps its lane to itself out to its end
    }).sort((a, b) => a.left - b.left);
    const lanes = tlPack(items, TL_CARD_W, 10), H = TL_TOP + lanes * TL_LANE + 6;
    const wrap = main.createDiv({ cls: 'wr-tl-scroll', attr: { dir: 'ltr' } });
    const plane = wrap.createDiv({ cls: 'wr-tl-plane' }); plane.style.width = sc.W + 'px'; plane.style.height = H + 'px';
    for (const k of ticks) {
      const lab = plane.createDiv({ cls: 'wr-tl-tick' + (k.major ? ' is-major' : ''), text: k.label }); lab.style.left = mx(k.left) + 'px';
      const ln = plane.createDiv({ cls: 'wr-tl-grid' + (k.major ? ' is-major' : '') }); ln.style.left = mx(k.left) + 'px';
    }
    plane.createDiv({ cls: 'wr-tl-axis' });
    for (const it of items) {
      const top = TL_TOP + it.lane * TL_LANE;
      const st = plane.createDiv({ cls: 'wr-tl-stem' }); st.style.left = mx(it.px) + 'px'; st.style.height = (top - 51) + 'px';
      const mk = plane.createDiv({ cls: 'wr-tl-mk ' + (it.pt ? 'is-point' : it.range ? 'is-range' : 'is-span') }); this.tint(mk, it.x.ev);   // an event with an end date: a solid bar from start to end
      const w = it.pt ? 12 : Math.max(10, it.x1 - it.x0);
      mk.style.left = mx(it.pt ? it.px - 6 : it.x0, w) + 'px'; mk.style.width = w + 'px';
      if (it.range) { const bar = plane.createDiv({ cls: 'wr-tl-rangebar' }); this.tint(bar, it.x.ev); bar.style.left = mx(it.x0, w) + 'px'; bar.style.width = w + 'px'; bar.style.top = (top + 67) + 'px'; }
    }
    let selBtn = null;
    for (const it of items) {
      const ev = it.x.ev, on = ev.id === this.sel;
      const b = plane.createEl('button', { cls: 'wr-tl-card' + (on ? ' is-sel' : '') + (ev.id === anchor ? ' is-anchor' : ''), attr: { 'aria-pressed': String(on), 'aria-label': ev.title + ', ' + tlFormat(it.x.r), title: it.x.r.how } });
      b.style.left = mx(it.left, TL_CARD_W) + 'px'; b.style.top = (TL_TOP + it.lane * TL_LANE) + 'px';
      this.cardInner(b, ev, it.x.r, this.relLine(ev, it.x.r)); this.hook(b, ev);
      if (on) selBtn = b;
    }
    if (!items.length) wrap.createDiv({ cls: 'wr-tl-none', text: 'No events in this stretch of time. Pick another event, or a wider scale.' });
    const lg = main.createDiv({ cls: 'wr-tl-legend' });
    lg.createSpan({ text: '● Full date: a point' }); lg.createSpan({ text: '▭ Year or month only: a span, drawn dashed' }); if (items.some((it) => it.range)) lg.createSpan({ text: '▬ With an end date: a solid bar from start to end' }); lg.createSpan({ text: '↳ Relative: placed from its anchor, which gets a dashed outline' });
    window.requestAnimationFrame(() => {
      if (this._reveal || res === 'weeks' || res === 'days') { this._reveal = false; if (selBtn) selBtn.scrollIntoView({ inline: 'center', block: 'nearest' }); else wrap.scrollLeft = rtl ? wrap.scrollWidth : 0; }
      else wrap.scrollLeft = sl || (rtl ? wrap.scrollWidth : 0);
    });
  }
  // What to show on a tab that has nothing picked yet.
  ensurePicks() {
    const d = this.data, vw = d.view;
    vw.chars = vw.chars.filter((id) => d.characters.some((c) => c.id === id));
    vw.arcs = vw.arcs.filter((id) => d.arcs.some((a) => a.id === id));
    if (vw.tab === 'chars' && !vw.chars.length) vw.chars = tlDefaultTracks(d, 3);
    if (vw.tab === 'arcs' && !vw.arcs.length) { const a = tlDefaultArc(d); vw.arcs = a ? [a] : []; }
  }
  // A row of toggle chips: which characters or arcs to show.
  picks(bar, label, list, chosen, kind, toggle) {
    const box = bar.createDiv({ cls: 'wr-tl-picks' });
    box.createSpan({ cls: 'wr-hm-sub', text: label });
    for (const x of list) {
      const on = chosen.includes(x.id), b = box.createEl('button', { cls: 'wr-tl-pick', attr: { 'aria-pressed': String(on) } });
      const sw = b.createSpan({ cls: 'wr-tl-pick-sw' + (kind === 'char' ? ' is-dot' : '') }); this.paint(sw, tlColorOf(this.data, kind, x.id));
      b.createSpan({ text: x.name || x.id }).setAttribute('dir', 'auto');
      b.addEventListener('click', () => toggle(x.id));
    }
    if (!list.length) box.createSpan({ cls: 'wr-hm-sub', text: kind === 'char' ? 'No characters yet.' : 'No arcs yet.' });
  }
  hint(main, text) { main.createDiv({ cls: 'wr-tl-hint', text }); }
  weekStart() { return this.plugin.settings.timelineWeekStart === 0 ? 0 : 1; }
  // Characters: one track each, all on one time scale. The selected event is joined across the tracks by a dashed line.
  drawChars(main, all, sl) {
    const d = this.data, vw = d.view, res = vw.res;
    const chosen = d.characters.filter((c) => vw.chars.includes(c.id));
    if (!d.characters.length) { this.hint(main, 'No characters yet. Add some to an event (Characters, in the panel on the right) and they will appear here.'); return; }
    if (!chosen.length) { this.hint(main, 'Pick one or more characters above to see their tracks.'); return; }
    const sel = this.sel ? all.placed.find((x) => x.ev.id === this.sel) : null;
    const sc = tlScale(res, all.placed, sel ? sel.r : null);
    const rows = chosen.map((c) => ({ id: c.id, name: c.name || c.id, color: tlColorOf(d, 'char', c.id), items: all.placed.filter((x) => x.ev.characters.includes(c.id) && tlUntil(x.r) > sc.s && x.r.s < sc.e).map((x) => ({ ev: x.ev, r: x.r })) }));
    this.drawTracks(main, sc, res, rows, { pw: 140, ph: 26, step: 32, minH: 48, pad: 14, off: 10, join: 'selected' }, sl);
    main.createDiv({ cls: 'wr-hm-sub', text: 'Every track shares one time scale. Pick an event to see the dashed line join the characters who were there.' });
  }
  // Tracks on one scale: one row per character or arc, an event as a pill in each row it belongs to.
  // rows: [{ id, name, sub, color, items: [{ ev, r, n }] }]. o.join: 'selected' joins the selected event across rows, 'shared' every event that sits in several.
  drawTracks(main, sc, tickRes, rows, o, sl) {
    const rtl = this.rtl(), mx = (x, w) => (rtl ? sc.W - x - (w || 0) : x), HEAD = 52;
    const box = main.createDiv({ cls: 'wr-tl-tracks' });
    const labels = box.createDiv({ cls: 'wr-tl-tlabels' }); labels.createDiv({ cls: 'wr-tl-thead' });
    const wrap = box.createDiv({ cls: 'wr-tl-scroll wr-tl-tscroll', attr: { dir: 'ltr' } });
    const plane = wrap.createDiv({ cls: 'wr-tl-plane' });
    let top = HEAD; const pills = [];
    for (const row of rows) {
      const its = row.items.map((it) => {
        const px = it.r.until != null ? tlClamp(sc.x(it.r.s), 0, sc.W) : tlTrackX(it.r, sc), left = tlClamp(px - o.off, 0, Math.max(0, sc.W - o.pw));
        return { it, px, left, row, w: it.r.until != null ? tlClamp(sc.x(it.r.until), 0, sc.W) - left : 0 };
      }).sort((a, b) => a.left - b.left);
      const lanes = tlPack(its, o.pw, 8);
      row.top = top; row.h = Math.max(o.minH, o.pad + lanes * o.step); row.px = its.map((a) => a.px);
      for (const a of its) { a.top = top + 10 + a.lane * o.step; pills.push(a); }
      top += row.h;
    }
    const H = top + 14; plane.style.width = sc.W + 'px'; plane.style.height = H + 'px';
    for (const k of tlTicks(sc, tickRes, this.weekStart())) {
      const lab = plane.createDiv({ cls: 'wr-tl-tick' + (k.major ? ' is-major' : ''), text: k.label }); lab.style.left = mx(k.left) + 'px';
      const ln = plane.createDiv({ cls: 'wr-tl-grid wr-tl-tgrid' + (k.major ? ' is-major' : '') }); ln.style.left = mx(k.left) + 'px'; ln.style.height = (k.major ? top - 30 : 8) + 'px';
    }
    for (const row of rows) {
      const sep = plane.createDiv({ cls: 'wr-tl-rowline' }); sep.style.top = row.top + 'px';
      if (o.rowLine && row.px.length) { const lo = Math.min(...row.px), hi = Math.max(...row.px), w = Math.max(3, hi - lo), ln = plane.createDiv({ cls: 'wr-tl-trackline' }); ln.style.left = mx(lo, w) + 'px'; ln.style.width = w + 'px'; ln.style.top = (row.top + 25) + 'px'; this.paint(ln, row.color); }
    }
    // dashed lines joining the same event in several rows
    const byEv = new Map();
    for (const a of pills) { if (!byEv.has(a.it.ev.id)) byEv.set(a.it.ev.id, []); byEv.get(a.it.ev.id).push(a); }
    for (const [id, list] of byEv) {
      if (list.length < 2 || (o.join === 'selected' && id !== this.sel)) continue;
      list.sort((a, b) => a.top - b.top);
      const cx = list[0].left + (o.numbered ? 13 : 10), ln = plane.createDiv({ cls: 'wr-tl-join' + (id === this.sel ? ' is-sel' : '') });
      ln.style.left = mx(cx) + 'px'; ln.style.top = (list[0].top + o.ph / 2) + 'px'; ln.style.height = (list[list.length - 1].top - list[0].top) + 'px';
    }
    let selBtn = null;
    for (const a of pills) {
      const ev = a.it.ev, on = ev.id === this.sel;
      const b = plane.createEl('button', { cls: 'wr-tl-pill' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), 'aria-label': ev.title + ', ' + a.row.name + ', ' + tlFormat(a.it.r), title: ev.title + ' · ' + tlFormat(a.it.r) } });
      b.style.left = mx(a.left, o.pw) + 'px'; b.style.top = a.top + 'px'; b.style.width = o.pw + 'px'; b.style.height = o.ph + 'px';
      if (o.numbered) { const n = b.createSpan({ cls: 'wr-tl-pill-n', text: String(a.it.n) }); this.paint(n, a.row.color); }
      else { const sw = b.createSpan({ cls: 'wr-tl-pill-sw' + (a.it.r.prec === 'day' ? ' is-pt' : '') }); this.paint(sw, a.row.color); }
      b.createSpan({ cls: 'wr-tl-pill-t', text: ev.title }).setAttribute('dir', 'auto');
      this.hook(b, ev);
      if (a.it.r.until != null) {   // an event with an end date: a bar under its pill out to the end
        const x1 = tlClamp(sc.x(a.it.r.until), 0, sc.W), w = Math.max(4, x1 - a.px), bar = plane.createDiv({ cls: 'wr-tl-pillbar' });
        bar.style.left = mx(a.px, w) + 'px'; bar.style.width = w + 'px'; bar.style.top = (a.top + o.ph + 2) + 'px'; this.paint(bar, a.row.color);
      }
      if (on && !selBtn) selBtn = b;
    }
    for (const row of rows) {
      const c = labels.createDiv({ cls: 'wr-tl-tlabel' }); c.style.height = row.h + 'px';
      const t = c.createDiv({ cls: 'wr-tl-tlabel-t' }); const sw = t.createSpan({ cls: 'wr-tl-pick-sw' + (o.numbered ? '' : ' is-dot') }); this.paint(sw, row.color); t.createSpan({ text: row.name }).setAttribute('dir', 'auto');
      if (row.sub) c.createDiv({ cls: 'wr-hm-sub', text: row.sub });
    }
    window.requestAnimationFrame(() => {
      if (this._reveal || tickRes === 'weeks' || tickRes === 'days') { this._reveal = false; if (selBtn) selBtn.scrollIntoView({ inline: 'center', block: 'nearest' }); else wrap.scrollLeft = rtl ? wrap.scrollWidth : 0; }
      else wrap.scrollLeft = sl || (rtl ? wrap.scrollWidth : 0);
    });
  }
  drawArcs(main, all, sl) {
    const d = this.data, vw = d.view, chosen = d.arcs.filter((a) => vw.arcs.includes(a.id));
    if (!d.arcs.length) { this.hint(main, 'No arcs yet. Add one to an event (Arcs, in the panel on the right) and it will appear here.'); return; }
    if (!chosen.length) { this.hint(main, 'Pick an arc above to see its beats, or several to compare them.'); return; }
    if (chosen.length === 1) { this.drawArcOne(main, all, sl, chosen[0]); return; }
    // several arcs: one track each on a shared axis fitted to them, shared events joined by dashed lines
    const lists = chosen.map((a) => ({ a, beats: tlArcBeats(d, a.id, all.placed) }));
    const every = [...new Map(lists.flatMap((l) => l.beats).map((x) => [x.ev.id, x])).values()];
    if (!every.length) { this.hint(main, 'None of these arcs has a placed event yet.'); return; }
    const sc = tlSpanFit(every.map((x) => x.r));
    const rows = lists.map((l) => ({ id: l.a.id, name: l.a.name || l.a.id, color: tlColorOf(d, 'arc', l.a.id), sub: l.beats.length + (l.beats.length === 1 ? ' beat' : ' beats'), items: l.beats.map((x, i) => ({ ev: x.ev, r: x.r, n: i + 1 })) }));
    this.drawTracks(main, sc, tlTickMode(sc.days), rows, { pw: 156, ph: 28, step: 34, minH: 58, pad: 18, off: 12, join: 'shared', numbered: true, rowLine: true }, sl);
    const shared = every.filter((x) => lists.filter((l) => l.beats.some((b) => b.ev.id === x.ev.id)).length > 1);
    const beat = (l, id) => l.beats.findIndex((b) => b.ev.id === id) + 1;
    main.createDiv({ cls: 'wr-hm-sub wr-tl-meet', text: shared.length
      ? 'Where they meet: ' + shared.map((x) => x.ev.title + ' (' + lists.filter((l) => beat(l, x.ev.id)).map((l) => (l.a.name || l.a.id) + ' beat ' + beat(l, x.ev.id)).join(', ') + ')').join('; ') + '. Dashed lines join shared events.'
      : 'These arcs share no events. The line in each track shows how far it runs, so you can see how they overlap in time.' });
  }
  // One arc: its events as numbered beats along an axis, with the beat list below (drag a beat to change the order).
  drawArcOne(main, all, sl, arc) {
    const d = this.data, vw = d.view, rtl = this.rtl(), color = tlColorOf(d, 'arc', arc.id);
    const beats = tlArcBeats(d, arc.id, all.placed);
    if (!beats.length) { this.hint(main, '“' + (arc.name || arc.id) + '” has no placed events yet. Add it to an event under Arcs in the panel on the right.'); return; }
    const fit = tlArcFit(beats.map((b) => b.r), vw.arcSpacing), W = fit.W, mx = (x, w) => (rtl ? W - x - (w || 0) : x);
    const items = beats.map((b, i) => ({ b, i, x: fit.xs[i], left: tlClamp(fit.xs[i] - 20, 0, Math.max(0, W - 172)) }));
    const lanes = tlPack(items.slice().sort((a, b) => a.left - b.left), 172, 10), H = 104 + lanes * 72 + 14;
    const wrap = main.createDiv({ cls: 'wr-tl-scroll', attr: { dir: 'ltr' } }), plane = wrap.createDiv({ cls: 'wr-tl-plane' });
    plane.style.width = W + 'px'; plane.style.height = H + 'px';
    if (fit.sc) for (const k of tlTicks(fit.sc, tlTickMode(fit.sc.days), this.weekStart())) {
      const lab = plane.createDiv({ cls: 'wr-tl-tick' + (k.major ? ' is-major' : ''), text: k.label }); lab.style.left = mx(k.left) + 'px';
      const ln = plane.createDiv({ cls: 'wr-tl-grid wr-tl-tgrid' + (k.major ? ' is-major' : '') }); ln.style.left = mx(k.left) + 'px'; ln.style.height = (k.major ? H - 30 : 8) + 'px';
    }
    const xs = items.map((it) => it.x), lo = Math.min(...xs), hi = Math.max(...xs);
    const line = plane.createDiv({ cls: 'wr-tl-arcline' }); line.style.left = mx(lo, hi - lo) + 'px'; line.style.width = Math.max(3, hi - lo) + 'px'; this.paint(line, color);
    for (let i = 1; i < items.length; i++) {   // how long between neighbouring beats, where there is room to say it
      const a = items[i - 1], b = items[i];
      if (Math.abs(b.x - a.x) < 64) continue;
      const days = Math.abs(Math.round((b.b.r.s - a.b.r.s) / TL_DAY)), g = plane.createDiv({ cls: 'wr-tl-arcgap', text: tlHuman(days, a.b.r.prec !== 'day' || b.b.r.prec !== 'day') + (b.b.r.s >= a.b.r.s ? ' later' : ' earlier') });
      g.style.left = mx((a.x + b.x) / 2) + 'px';
    }
    let selBtn = null;
    for (const it of items) {
      const ev = it.b.ev, on = ev.id === this.sel, cT = 104 + it.lane * 72;
      const st = plane.createDiv({ cls: 'wr-tl-stem wr-tl-beatstem' }); st.style.left = mx(it.x) + 'px'; st.style.height = (cT - 84) + 'px';
      const n = plane.createDiv({ cls: 'wr-tl-beatn', text: String(it.i + 1) }); n.style.left = mx(it.x - 12, 25) + 'px'; this.paint(n, color);
      const b = plane.createEl('button', { cls: 'wr-tl-card wr-tl-beat' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), 'aria-label': 'Beat ' + (it.i + 1) + ', ' + ev.title + ', ' + tlFormat(it.b.r), title: it.b.r.how } });
      b.style.left = mx(it.left, 172) + 'px'; b.style.top = cT + 'px';
      this.cardInner(b, ev, it.b.r, tlFormat(it.b.r)); this.hook(b, ev);
      if (on) selBtn = b;
    }
    window.requestAnimationFrame(() => {
      if (this._reveal) { this._reveal = false; if (selBtn) selBtn.scrollIntoView({ inline: 'center', block: 'nearest' }); else wrap.scrollLeft = rtl ? wrap.scrollWidth : 0; }
      else wrap.scrollLeft = sl || (rtl ? wrap.scrollWidth : 0);
    });
    // the beat list: the same beats in order, and the place to change that order
    const head = main.createDiv({ cls: 'wr-tl-beats-h' });
    head.createSpan({ cls: 'wr-hm-sub', text: (arc.name || arc.id) + ': ' + beats.length + (beats.length === 1 ? ' beat' : ' beats') + (this.readOnly ? '' : '. Drag to change the order.') });
    if ((arc.order || []).length) { const r = head.createEl('button', { cls: 'wr-hm-btn', text: 'Back to time order' }); r.disabled = this.readOnly; r.addEventListener('click', () => { arc.order = []; this.changed(); }); }
    const ol = main.createEl('ol', { cls: 'wr-tl-beats' });
    let drag = null;
    beats.forEach((bt, i) => {
      const ev = bt.ev, on = ev.id === this.sel, li = ol.createEl('li'), b = li.createEl('button', { cls: 'wr-tl-vcard wr-tl-beatrow' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), draggable: String(!this.readOnly) } });
      const n = b.createSpan({ cls: 'wr-tl-beatn is-small', text: String(i + 1) }); this.paint(n, color);
      b.createSpan({ cls: 'wr-tl-beatrow-t', text: ev.title }).setAttribute('dir', 'auto');
      const dots = b.createSpan({ cls: 'wr-tl-dots' });
      for (const id of ev.characters) { const c = d.characters.find((x) => x.id === id); const dot = dots.createSpan({ cls: 'wr-tl-dot', attr: { title: c ? c.name : id } }); this.paint(dot, tlColorOf(d, 'char', id)); }
      b.createSpan({ cls: 'wr-hm-sub', text: tlFormat(bt.r) });
      this.hook(b, ev);
      if (this.readOnly) return;
      b.addEventListener('dragstart', (e) => { drag = i; e.dataTransfer.setData('text/plain', ev.id); });
      b.addEventListener('dragend', () => { drag = null; ol.querySelectorAll('.is-drop').forEach((x) => x.removeClass('is-drop')); });
      li.addEventListener('dragover', (e) => { if (drag != null) { e.preventDefault(); li.addClass('is-drop'); } });
      li.addEventListener('dragleave', () => li.removeClass('is-drop'));
      li.addEventListener('drop', (e) => {
        e.preventDefault();
        if (drag == null || drag === i) return;
        const ids = beats.map((x) => x.ev.id), [m] = ids.splice(drag, 1); ids.splice(i, 0, m);
        arc.order = ids; drag = null; this.changed();
      });
    });
  }
  drawV(main, all) {
    const list = main.createDiv({ cls: 'wr-tl-vlist' });
    let prev = null;
    for (const x of all.placed) {
      const ev = x.ev, on = ev.id === this.sel;
      if (prev) {
        const days = Math.round((x.r.s - prev.r.s) / TL_DAY), gh = tlGapHeight(days);
        if (gh) { const g = list.createDiv({ cls: 'wr-tl-vrow is-gap' }); g.style.height = gh + 'px'; g.createDiv(); g.createDiv({ cls: 'wr-tl-vline' }).createDiv(); g.createDiv({ cls: 'wr-tl-gap-l', text: tlHuman(days, true) + ' later' }); }
      }
      const row = list.createDiv({ cls: 'wr-tl-vrow' });
      const when = row.createDiv({ cls: 'wr-tl-vwhen' }); when.createSpan({ text: tlFormat(x.r) }); when.createSpan({ cls: 'wr-tl-badge', text: TL_BADGE[ev.date && ev.date.type] || '' });
      this.tint(row.createDiv({ cls: 'wr-tl-vline' }).createDiv({ cls: 'wr-tl-mk ' + (x.r.until != null ? 'is-range' : x.r.prec === 'day' ? 'is-point' : 'is-span') }), x.ev);
      const b = row.createEl('button', { cls: 'wr-tl-vcard' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), 'aria-label': ev.title + ', ' + tlFormat(x.r) } });
      this.cardInner(b, ev, x.r, ev.date && ev.date.type === 'rel' ? this.relLine(ev, x.r) + ' · lands on ' + tlFormat(x.r) : ev.summary.slice(0, 90), true);   // the date column already says how exact it is
      this.hook(b, ev);
      prev = x;
    }
  }
  // Which month the Calendar shows, and the months either side that have events.
  calState(all) {
    const keys = tlCalKeys(all.placed), sel = this.sel ? all.placed.find((x) => x.ev.id === this.sel) : null;
    let k = this.calKey;
    if (k == null) k = sel && (sel.r.prec === 'day' || sel.r.prec === 'month') ? tlMonthKey(sel.r.s) : keys.length ? keys[0] : null;
    if (k == null) return { keys, k, m: null, prev: null, next: null, placed: all.placed };
    return { keys, k, m: tlCalMonth(all.placed, k, this.weekStart()), prev: keys.filter((x) => x < k).pop() ?? null, next: keys.find((x) => x > k) ?? null, placed: all.placed };
  }
  // The Calendar: a month grid with the full-date events on their day, the month-only ones in a strip above, year-only ones named below.
  drawCal(main, cal) {
    const m = cal.m;
    if (!m) { this.hint(main, 'No event has a day or a month yet.'); return; }
    const box = main.createDiv({ cls: 'wr-tl-cal' });
    const chip = (parent, ev) => {
      const on = ev.id === this.sel, b = parent.createEl('button', { cls: 'wr-tl-calev' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), 'aria-label': ev.title } });
      this.tint(b, ev); b.createSpan({ cls: 'wr-tl-sw' }); b.createSpan({ cls: 'wr-tl-calev-t', text: ev.title }).setAttribute('dir', 'auto');
      this.hook(b, ev);
    };
    if (m.monthOnly.length) {
      const strip = box.createDiv({ cls: 'wr-tl-calstrip' }); strip.createSpan({ cls: 'wr-hm-sub', text: 'This month, no exact day:' });
      for (const x of m.monthOnly) chip(strip, x.ev);
    }
    const grid = box.createDiv({ cls: 'wr-tl-calgrid', attr: { role: 'grid', 'aria-label': m.title } });
    for (const l of m.dows) grid.createDiv({ cls: 'wr-tl-caldow', text: l });
    for (const cell of m.cells) {
      const c = grid.createDiv({ cls: 'wr-tl-calcell' + (cell && cell.items.some((x) => x.ev.id === this.sel) ? ' is-sel' : '') + (cell ? '' : ' is-out') });
      if (!cell) continue;
      c.createSpan({ cls: 'wr-tl-calnum', text: String(cell.day) });
      for (const x of cell.items) chip(c, x.ev);
    }
    // Footer: events known only to the year can't sit on a month grid, so they are listed here, a row per year.
    const yo = this.results().placed.filter((x) => x.r.prec === 'year'), foot = box.createDiv({ cls: 'wr-tl-calfoot' });
    foot.createDiv({ cls: 'wr-hm-sub', text: yo.length ? 'Only the year is known:' : 'No event is dated by year only.' });
    const years = [...new Set(yo.map((x) => new Date(x.r.s).getUTCFullYear()))].sort((a, b) => (a === m.year ? -1 : b === m.year ? 1 : a - b));
    for (const y of years) { const row = foot.createDiv({ cls: 'wr-tl-calstrip' }); row.createSpan({ cls: 'wr-tl-calyear', text: String(y) }); for (const x of yo.filter((q) => new Date(q.r.s).getUTCFullYear() === y)) chip(row, x.ev); }
    box.createDiv({ cls: 'wr-hm-sub', text: 'The arrows jump between months that have events.' });
  }
  // Relationships: the characters in a fixed circle, the phase in force at one event drawn between them, a slider to step through the story.
  drawRelations(side, all) {
    const d = this.data, vw = d.view, ro = this.readOnly, order = all.placed.map((x) => x.ev.id), sec = side.createDiv({ cls: 'wr-tl-rel' });
    sec.createDiv({ cls: 'wr-tl-lbl', text: 'Relationships' });
    if (d.characters.length < 2) { sec.createDiv({ cls: 'wr-hm-sub', text: 'Add two or more characters to events to see how they stand with each other.' }); return; }
    if (!order.length) { sec.createDiv({ cls: 'wr-hm-sub', text: 'Place an event first: relationships change at events.' }); return; }
    const selIdx = this.sel ? order.indexOf(this.sel) : -1;
    let asOf = this.asOfId != null && this.asOfSel === this.sel ? order.indexOf(this.asOfId) : -1;   // follows the selected event until the slider is moved
    if (asOf < 0) asOf = selIdx >= 0 ? selIdx : order.length - 1;
    this.relPick = (this.relPick || []).filter((id) => d.characters.some((c) => c.id === id));
    const gbox = sec.createDiv({ cls: 'wr-tl-gbox' }), info = sec.createDiv({ cls: 'wr-tl-ginfo' });
    const lab = sec.createEl('label', { cls: 'wr-hm-sub', attr: { for: 'wd-tl-asof' } });
    const slider = sec.createEl('input', { cls: 'wr-tl-asof', attr: { id: 'wd-tl-asof', type: 'range', min: '0', max: String(order.length - 1), step: '1', 'aria-label': 'Step through the story' } });
    slider.value = String(asOf);
    const note = sec.createDiv({ cls: 'wr-hm-sub wr-tl-gnote' }), form = sec.createDiv({ cls: 'wr-tl-gform' });
    const SVGNS = 'http://www.w3.org/2000/svg', mk = (parent, tag, attrs) => { const e = sec.ownerDocument.createElementNS(SVGNS, tag); for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
    const nm = (id) => { const c = d.characters.find((x) => x.id === id); return c && c.name ? c.name : id; };
    const pos = tlCirclePos(d.characters.length, 280, 236, 46);
    const draw = () => {
      gbox.empty(); form.empty();
      const ev = this.evOf(order[asOf]), edges = tlRelEdges(d, order, asOf), changes = tlRelChanges(d, edges);
      const seen = new Set(); for (let i = 0; i <= asOf; i++) { const e = this.evOf(order[i]); if (e) for (const c of e.characters) seen.add(c); }
      for (const e of edges) { seen.add(e.a); seen.add(e.b); }
      const svg = mk(gbox, 'svg', { viewBox: '0 0 280 236', width: '100%', role: 'img', 'aria-label': 'Relationship graph as of ' + (ev ? ev.title : 'the chosen event') + '. Drag the circles to move them.' });
      const lineG = mk(svg, 'g', {}), labG = mk(svg, 'g', {}), ix = new Map(d.characters.map((c, i) => [c.id, i]));
      this.relPos = this.relPos || new Map();   // where the writer dragged the circles to; kept while the tab is open
      const edgeEls = edges.map((e) => {
        const t = mk(labG, 'text', { class: 'wr-tl-edgel' + (e.changed ? ' is-changed' : ''), 'text-anchor': 'middle' }); t.textContent = e.label;
        return { a: ix.get(e.a), b: ix.get(e.b), line: mk(lineG, 'line', { class: 'wr-tl-edge' + (e.dashed ? ' is-dashed' : '') + (e.changed ? ' is-changed' : '') }), text: t };
      });
      const nodes = d.characters.map((c, i) => {
        const big = vw.chars.includes(c.id), picked = this.relPick.includes(c.id), r0 = big ? 14 : 10, at = this.relPos.get(c.id) || pos[i];
        const g = mk(svg, 'g', { class: 'wr-tl-node' + (picked ? ' is-pick' : '') + (seen.has(c.id) ? '' : ' is-dim'), tabindex: '0', role: 'button', 'aria-pressed': String(picked), 'aria-label': (c.name || c.id) + (ro ? '' : ', click two characters to add a relationship phase') });
        const ring = mk(g, 'circle', { class: 'wr-tl-nodering', r: r0 + 3 });
        const dot = mk(g, 'circle', { class: 'wr-tl-nodedot', r: r0 }); this.paint(dot, tlColorOf(d, 'char', c.id));
        const bg = mk(g, 'rect', { class: 'wr-tl-nodebg', rx: 4 }), text = mk(g, 'text', { class: 'wr-tl-nodel', 'text-anchor': 'middle' }); text.textContent = tlShortName(c.name || c.id);
        const pick = () => { if (ro) return; this.relPick = picked ? this.relPick.filter((x) => x !== c.id) : this.relPick.length >= 2 ? [c.id] : this.relPick.concat(c.id); draw(); };
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(); } });
        return { x: at.x, y: at.y, r: r0, g, ring, dot, text, bg, pick };
      });
      // the circles stay where they are as the slider moves; dragging one lets the others follow and settle
      tlPlayGraph(svg, nodes, edgeEls, { w: 280, h: 236, margin: 24, len: 90, auto: false, onTap: (i) => nodes[i].pick(), onMove: () => d.characters.forEach((c, i) => this.relPos.set(c.id, { x: nodes[i].x, y: nodes[i].y })) });
      lab.empty(); lab.appendText('As of '); lab.createEl('strong', { text: ev ? ev.title : '' }); lab.appendText(' · ' + (all.placed[asOf] ? tlFormat(all.placed[asOf].r) : ''));
      const here = all.placed[asOf], going = here ? tlOngoing(all.placed, here.r.s).filter((x) => x.ev.id !== here.ev.id) : [];   // events with an end date that are still under way here
      info.setText((changes.length ? 'Changes here: ' + changes.join('; ') + '.' : 'Drag the slider through the story. Lines change at the event where a relationship starts or turns.')
        + (going.length ? ' Still going: ' + going.map((x) => x.ev.title + ' (until ' + tlFormat({ s: x.r.endS, prec: x.r.endPrec }) + ')').join('; ') + '.' : ''));
      note.setText(ro ? '' : this.relPick.length === 1 ? 'Now click a second character to give them a relationship.' : this.relPick.length === 0 ? 'Click two characters to start a relationship phase at this event.' : '');
      if (this.relPick.length === 2) this.relForm(form, this.relPick[0], this.relPick[1], order[asOf], edges, nm, () => { this.asOfId = order[asOf]; this.asOfSel = this.sel; this.relPick = []; this.changed(); }, () => { this.relPick = []; draw(); });
    };
    slider.addEventListener('input', () => { asOf = Number(slider.value); this.asOfId = order[asOf]; this.asOfSel = this.sel; draw(); });
    draw();
  }
  // The small form under the graph: the kind of relationship the two characters have from this event on.
  relForm(form, a, b, evId, edges, nm, done, cancel) {
    const cur = edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a)), here = cur && cur.from === evId ? cur : null, ev = this.evOf(evId);
    form.createDiv({ cls: 'wr-tl-gform-h', text: nm(a) + ' and ' + nm(b) });
    form.createDiv({ cls: 'wr-hm-sub', text: cur ? 'Now: ' + cur.label + (here ? ' (starts at this event)' : '') : 'No relationship yet.' });
    const row = form.createDiv({ cls: 'wr-tl-gform-row' });
    const sel = tlKindSelect(this.app, row, this.data, cur ? cur.kind : 'friend', { 'aria-label': 'Kind of relationship' });
    const lab = row.createEl('input', { cls: 'wr-tl-gform-lab', attr: { type: 'text', placeholder: 'Label (optional)', 'aria-label': 'Label', dir: 'auto' } }); lab.value = here ? (here.label === here.kind ? '' : here.label) : '';
    const btns = form.createDiv({ cls: 'wr-tl-gform-row' });
    const go = btns.createEl('button', { cls: 'mod-cta', text: (here ? 'Change the phase at “' : 'Start the phase at “') + (ev ? ev.title : '') + '”' });
    go.addEventListener('click', () => { tlAddPhase(this.data, a, b, evId, tlKindOfSelect(this.data, sel), lab.value.trim()); done(); });
    const no = btns.createEl('button', { text: 'Cancel' }); no.addEventListener('click', cancel);
  }
  // Color coding: what events are colored by, and a row per item to change its color from the ten-color palette.
  drawColors(side) {
    const d = this.data, ro = this.readOnly, by = d.colors.colorBy, sec = side.createDiv({ cls: 'wr-tl-colors' });
    sec.createDiv({ cls: 'wr-tl-lbl', text: 'Color coding' });
    this.seg(sec, [['theme', 'Theme'], ['char', 'Character'], ['arc', 'Arc'], ['location', 'Location'], ['own', 'Own']], by, (v) => { d.colors.colorBy = v; this.colorEdit = null; this.changed(); }, 'Color events by');
    sec.createDiv({ cls: 'wr-hm-sub', text: { theme: 'Every event uses the theme accent.', char: 'Events take their first character’s color. Click a name to change it.', arc: 'Events take their first arc’s color. Arcs keep these colors in every view.', location: 'Events take their location’s color. Click a location to change it.', own: 'You choose each event’s color yourself, one event at a time, instead of taking it from a character, arc or location. Click an event, then click its row below.' }[by] });
    const ev = this.sel && this.evOf(this.sel);
    const rows = by === 'char' ? d.characters.map((x) => ({ key: 'char:' + x.id, name: x.name || x.id, color: tlColorOf(d, 'char', x.id) }))
      : by === 'arc' ? d.arcs.map((x) => ({ key: 'arc:' + x.id, name: x.name || x.id, color: tlColorOf(d, 'arc', x.id) }))
      : by === 'location' ? d.locations.map((x) => ({ key: 'location:' + x.id, name: x.name || x.id, color: tlColorOf(d, 'location', x.id) }))
      : by === 'own' && ev ? [{ key: 'event:' + ev.id, name: ev.title, color: tlHex(d.colors.items['event:' + ev.id]), own: true }] : [];
    for (const r of rows) {
      const open = this.colorEdit === r.key, row = sec.createEl('button', { cls: 'wr-tl-crow' + (open ? ' is-open' : ''), attr: { 'aria-expanded': String(open) } });
      row.disabled = ro; const sw = row.createSpan({ cls: 'wr-tl-pick-sw' + (by === 'char' ? ' is-dot' : '') }); if (r.color) this.paint(sw, r.color); else sw.addClass('is-theme');
      row.createSpan({ cls: 'wr-tl-crow-t', text: r.name }).setAttribute('dir', 'auto');
      row.addEventListener('click', () => { this.colorEdit = open ? null : r.key; this.draw(); });
      if (!open) continue;
      const pal = sec.createDiv({ cls: 'wr-tl-pal', attr: { role: 'group', 'aria-label': 'Colors for ' + r.name } });
      const put = (name, hex) => {
        const b = pal.createEl('button', { cls: 'wr-tl-palsw' + (hex === r.color || (!hex && !r.color) ? ' is-on' : ''), attr: { 'aria-label': name, title: name, 'aria-pressed': String(hex === r.color || (!hex && !r.color)) } });
        if (hex) this.paint(b, hex); else b.addClass('is-theme');
        b.addEventListener('click', () => { if (hex) d.colors.items[r.key] = hex; else delete d.colors.items[r.key]; this.changed(); });
      };
      if (r.own) put('Theme accent', null);
      for (const [n, h] of TL_PALETTE) put(n, h);
    }
    if (by === 'own' && !ev) sec.createDiv({ cls: 'wr-hm-sub', text: 'Pick an event to give it its own color.' });
  }
  drawDetails(side, all) {
    const d = this.data, ro = this.readOnly, ev = this.sel && this.evOf(this.sel);
    side.createDiv({ cls: 'wr-tl-lbl', text: 'Event' });
    if (!ev) { side.createDiv({ cls: 'wr-hm-sub', text: d.events.length ? 'Pick an event to edit it. The arrow keys move between events in time order.' : 'Add an event to begin.' }); return; }
    const title = side.createEl('input', { cls: 'wr-tl-title', attr: { type: 'text', 'aria-label': 'Event title', dir: 'auto' } });
    title.value = ev.title; title.disabled = ro;
    title.addEventListener('change', () => { ev.title = title.value.trim() || 'Untitled event'; this.changed(); this.syncNoteName(ev); });
    const sum = side.createEl('textarea', { cls: 'wr-tl-sum', attr: { rows: '3', placeholder: 'Summary', 'aria-label': 'Summary', dir: 'auto' } });
    sum.value = ev.summary; sum.disabled = ro;
    sum.addEventListener('change', () => { ev.summary = sum.value; this.changed(); });
    // when
    const px = all.placed.find((x) => x.ev.id === ev.id), un = all.unplaced.find((x) => x.ev.id === ev.id), others = d.events.filter((e) => e.id !== ev.id);
    side.createDiv({ cls: 'wr-tl-fl', text: 'When' });
    const date = ev.date || { type: 'year', y: new Date().getUTCFullYear() };
    this.seg(side, TL_TYPES, date.type, (t) => { ev.date = tlConvertDate(ev.date, px ? px.r : null, t, others.map((e) => e.id)); this.changed(); }, 'Date type');
    const row = side.createDiv({ cls: 'wr-tl-fields' }), warn = side.createDiv({ cls: 'wr-tl-warn', attr: { role: 'status' } });
    const cur = Object.assign({}, date);
    const apply = () => { const bad = tlDateProblem(cur); if (bad) { warn.setText('Not saved: ' + bad + '.'); return; } ev.date = Object.assign({}, cur); this.changed(); };
    const num = (label, val, w, fn) => { const l = row.createEl('label', { cls: 'wr-tl-f' }); l.createSpan({ text: label }); const i = l.createEl('input', { attr: { type: 'number' } }); i.value = val; i.style.width = w; i.disabled = ro; i.addEventListener('change', () => { fn(i.value === '' ? NaN : Number(i.value)); apply(); }); };
    const pick = (label, opts, val, fn, w) => { const l = row.createEl('label', { cls: 'wr-tl-f' }); l.createSpan({ text: label }); const s = l.createEl('select'); if (w) s.style.maxWidth = w; for (const [k, t] of opts) { const o = s.createEl('option', { text: t, value: String(k) }); if (String(k) === String(val)) o.selected = true; } s.disabled = ro; s.addEventListener('change', () => { fn(s.value); apply(); }); };
    const MON = TL_MONTHS.map((m, i) => [i + 1, m]);
    if (cur.type === 'year') num('Year', cur.y, '86px', (v) => { cur.y = v; });
    else if (cur.type === 'month') { pick('Month', MON, cur.m, (v) => { cur.m = Number(v); }); num('Year', cur.y, '86px', (v) => { cur.y = v; }); }
    else if (cur.type === 'day') { num('Day', cur.d, '60px', (v) => { cur.d = v; }); pick('Month', MON, cur.m, (v) => { cur.m = Number(v); }); num('Year', cur.y, '86px', (v) => { cur.y = v; }); }
    else {
      num('Amount', Math.abs(cur.n), '64px', (v) => { cur.n = (cur.n < 0 ? -1 : 1) * v; });
      pick('Unit', TL_UNITS.map((u) => [u, u]), cur.unit, (v) => { cur.unit = v; });
      pick('', [['after', 'after'], ['before', 'before']], cur.n < 0 ? 'before' : 'after', (v) => { cur.n = (v === 'before' ? -1 : 1) * Math.abs(cur.n); });
      const opts = [['', '(choose an event)']].concat(others.map((e) => [e.id, e.title]));
      if (cur.anchor && !others.some((e) => e.id === cur.anchor)) opts.push([cur.anchor, cur.anchor + ' (missing)']);
      pick('Event', opts, cur.anchor, (v) => { cur.anchor = v; }, '170px');
    }
    // the optional end, for an event that lasts a while: drawn as a bar from its start to its end
    side.createDiv({ cls: 'wr-tl-fl', text: 'Ends (optional)' });
    const endCheck = (end) => {
      const p = tlEndProblem(ev.date, end);
      if (p || !end || !px || !ev.date || ev.date.type !== 'rel') return p;
      const e = tlEndSpan(end); return e.r && e.r.s < px.r.s ? 'the end is before the start (' + tlFormat({ s: px.r.s, prec: px.r.prec }) + ')' : '';
    };
    const endB = tlDateBoxes(side, tlPartsOfDate(ev.end || null) || {}, (end, problem) => { if (problem) return; if (end) ev.end = end; else delete ev.end; this.changed(); }, ro, { end: true, check: endCheck });
    if (ev.end) endB.recheck();
    side.createDiv({ cls: 'wr-tl-placed', text: px ? 'Placed: ' + px.r.how + (px.r.endIssue ? '. Note: ' + px.r.endIssue + '.' : '') : 'Not placed: ' + (un ? un.reason : 'no date') + '.' });
    // who, where, which arcs
    const nameOf = (list, id) => { const x = list.find((y) => y.id === id); return x && x.name ? x.name : id; };
    this.chips(side, 'Characters', ev.characters.map((id) => ({ name: nameOf(d.characters, id), drop: () => { ev.characters = ev.characters.filter((x) => x !== id); this.changed(); } })), (e) => this.pickEntity(e, ev, 'characters'));
    this.chips(side, 'Location', ev.location ? [{ name: nameOf(d.locations, ev.location), drop: () => { ev.location = null; this.changed(); } }] : [], (e) => this.pickEntity(e, ev, 'locations'));
    this.chips(side, 'Arcs', ev.arcs.map((id) => ({ name: nameOf(d.arcs, id), drop: () => { ev.arcs = ev.arcs.filter((x) => x !== id); this.changed(); } })), (e) => this.pickArc(e, ev));
    this.chips(side, 'Chapter', ev.chapter ? [{ name: (tlBase(ev.chapter) || ev.chapter) + (this.app.vault.getAbstractFileByPath(ev.chapter) ? '' : ' (missing)'), drop: () => { ev.chapter = null; this.changed(); } }] : [], (e) => this.pickChapter(e, ev));
    const phs = tlPhasesAt(d, ev.id);
    if (phs.length) {
      side.createDiv({ cls: 'wr-tl-fl', text: 'Relationships starting here' });
      for (const { rel, phase } of phs) {
        const row = side.createDiv({ cls: 'wr-tl-phrow' }), who = (id) => nameOf(d.characters, id);
        row.createSpan({ cls: 'wr-tl-phwho', text: who(rel.a) + ' – ' + who(rel.b) }).setAttribute('dir', 'auto');
        const k = tlKindSelect(this.app, row, d, phase.kind, { 'aria-label': 'Kind for ' + who(rel.a) + ' and ' + who(rel.b) }); k.disabled = ro;
        const l = row.createEl('input', { cls: 'wr-tl-phlab', attr: { type: 'text', placeholder: 'Label', 'aria-label': 'Label', dir: 'auto' } }); l.value = phase.label; l.disabled = ro;
        k.addEventListener('change', () => { phase.kind = tlKindOfSelect(d, k); this.changed(); });
        l.addEventListener('change', () => { phase.label = l.value.trim(); this.changed(); });
        const x = row.createEl('button', { text: '×', attr: { 'aria-label': 'Remove this phase' } }); x.disabled = ro; x.addEventListener('click', () => { tlRemovePhase(d, rel.a, rel.b, ev.id); this.changed(); });
      }
    }
    const nf = ev.note && this.app.vault.getAbstractFileByPath(ev.note), has = nf instanceof TFile;
    side.createDiv({ cls: 'wr-tl-fl', text: 'Wiki note' });
    const nrow = side.createDiv({ cls: 'wr-tl-chips' });
    if (has) {
      const ob = nrow.createEl('button', { cls: 'wr-hm-btn', text: 'Open note' }); ob.addEventListener('click', () => this.plugin.openWikiNote(nf));
      nrow.createSpan({ cls: 'wr-hm-sub', text: nf.basename }).setAttribute('dir', 'auto');
    } else {
      const mb = nrow.createEl('button', { cls: 'wr-hm-btn', text: 'Make wiki note' }); mb.disabled = ro; mb.addEventListener('click', () => this.makeNote(ev));
      if (ev.note) nrow.createSpan({ cls: 'wr-hm-sub', text: 'The old note is missing.' });
    }
    const del = side.createEl('button', { cls: 'mod-warning wr-tl-del', text: 'Delete event' }); del.disabled = ro; del.addEventListener('click', () => this.deleteEvent(ev.id));
  }
  chips(side, label, items, onAdd) {
    side.createDiv({ cls: 'wr-tl-fl', text: label });
    const box = side.createDiv({ cls: 'wr-tl-chips' });
    for (const it of items) {
      const ch = box.createSpan({ cls: 'wr-tl-chip' }); ch.createSpan({ text: it.name }).setAttribute('dir', 'auto');
      const x = ch.createEl('button', { text: '×', attr: { 'aria-label': 'Remove ' + it.name } }); x.disabled = this.readOnly; x.addEventListener('click', it.drop);
    }
    const add = box.createEl('button', { cls: 'wr-tl-chip is-add', text: '+ Add', attr: { 'aria-label': 'Add to ' + label.toLowerCase() } }); add.disabled = this.readOnly; add.addEventListener('click', onAdd);
  }
  // Characters and locations: the project's wiki entries of that category, plus what the timeline already knows.
  // kind is the timeline's list ('characters' or 'locations'); the wiki category is the same word in the singular.
  pickEntity(e, ev, kind) {
    const one = kind === 'characters' ? 'character' : 'location';
    const d = this.data, list = d[kind], m = new Menu(), wiki = this.plugin.tlWikiEntries(this.projectPath, one);
    const key = (n) => String(n || '').trim().toLowerCase(), known = new Set(list.map((x) => x.note).filter(Boolean));
    const chosen = kind === 'characters' ? new Set(ev.characters) : new Set([ev.location]);
    const use = (id) => { if (kind === 'characters') { if (!ev.characters.includes(id)) ev.characters.push(id); } else ev.location = id; this.changed(); };
    // someone the timeline already has, with no note yet, whose name matches a wiki entry: that entry is their note
    const noteFor = (x) => (x.note ? null : wiki.find((w) => key(w.name) === key(x.name) && !known.has(w.path)));
    for (const x of list) if (!chosen.has(x.id)) m.addItem((i) => i.setTitle(x.name || x.id).onClick(() => { const w = noteFor(x); if (w) x.note = w.path; use(x.id); }));
    const names = new Set(list.map((x) => key(x.name)));
    for (const w of wiki) {
      if (known.has(w.path) || names.has(key(w.name))) continue;
      m.addItem((i) => i.setTitle(w.name).setIcon('users').onClick(() => { const id = tlSlug(w.name, list.map((x) => x.id)); list.push({ id, name: w.name, note: w.path }); use(id); }));
    }
    m.addSeparator();
    m.addItem((i) => i.setTitle('New ' + one + '…').setIcon('plus').onClick(() => new NameModal(this.app, 'New ' + one, '', async (v) => {
      const f = await this.plugin.createWikiNote(this.projectPath, { cat: one, name: tlNoteName(v) });   // a wiki note in the right category, as the Wiki's own add button makes
      const id = tlSlug(v, list.map((x) => x.id)); list.push({ id, name: v, note: f ? f.path : null }); use(id);
    }).open()));
    m.showAtMouseEvent(e);
  }
  pickArc(e, ev) {
    const d = this.data, m = new Menu();
    for (const a of d.arcs) if (!ev.arcs.includes(a.id)) m.addItem((i) => i.setTitle(a.name || a.id).onClick(() => { ev.arcs.push(a.id); this.changed(); }));
    m.addSeparator();
    m.addItem((i) => i.setTitle('New arc…').setIcon('plus').onClick(() => new NameModal(this.app, 'New arc', '', (v) => { const id = tlSlug(v, d.arcs.map((x) => x.id)); d.arcs.push({ id, name: v, order: [], description: '' }); ev.arcs.push(id); this.changed(); }).open()));
    m.showAtMouseEvent(e);
  }

  // ---- actions ----
  select(id) { this.sel = id; this.calKey = null; this.relPick = []; this._focus = 'card'; this.draw(); }   // the redraw gives the keyboard back to the chosen card, so the arrow keys move between events
  openEvent(ev) { const f = (ev.note || ev.chapter) && this.app.vault.getAbstractFileByPath(ev.note || ev.chapter); if (f instanceof TFile) this.app.workspace.getLeaf('tab').openFile(f); }
  addEvent() {
    if (!this.data || this.error || this.readOnly) return;
    const px = this.sel ? this.results().placed.find((x) => x.ev.id === this.sel) : null;
    const ev = tlAddEvent(this.data, { title: 'New event', date: tlDefaultDate(px ? px.r : null) });
    this.sel = ev.id; this._reveal = true; this._focus = 'title'; this.changed();
  }
  deleteEvent(id) {
    const ev = this.evOf(id), f = ev && ev.note && this.app.vault.getAbstractFileByPath(ev.note);
    if (f instanceof TFile) { new TlDeleteModal(this.app, ev.title, f.basename, (c) => this.doDelete(id, c === 'both')).open(); return; }
    this.doDelete(id, false);
  }
  async doDelete(id, withNote) {
    const ev = this.evOf(id), order = this.results().placed.map((x) => x.ev.id), i = order.indexOf(id);
    const nf = ev && ev.note && this.app.vault.getAbstractFileByPath(ev.note), had = nf instanceof TFile;
    const rec = tlDeleteEvent(this.data, id);
    if (!rec) return;
    this.sel = order[i + 1] && order[i + 1] !== id ? order[i + 1] : order[i - 1] || null; this.changed();
    // the note: trashed with the event, or kept and let go of (its timeline-id would point at nothing)
    if (had && withNote) { ev.note = null; await this.app.fileManager.trashFile(nf); }
    else if (had) await this.app.fileManager.processFrontMatter(nf, (fm) => { delete fm['timeline-id']; });
    const frag = activeDocument.createDocumentFragment(), box = frag.createDiv({ cls: 'wr-rp-notice' });
    box.createDiv({ text: 'Deleted “' + ev.title + '”.' + (had ? (withNote ? ' Its note went to the trash.' : ' Its note was kept.') : '') + (rec.dependents ? ' ' + rec.dependents + (rec.dependents === 1 ? ' event was' : ' events were') + ' set relative to it and now ' + (rec.dependents === 1 ? 'is' : 'are') + ' not placed.' : '') });
    let note = null;
    box.createEl('button', { text: 'Undo' }).addEventListener('click', async (e) => {
      e.stopPropagation(); if (note) note.hide();
      if (!tlRestoreEvent(this.data, rec)) return;
      if (had && !withNote) await this.app.fileManager.processFrontMatter(nf, (fm) => { fm['timeline-id'] = id; });
      this.sel = id; this.changed();
    });
    note = new Notice(frag, 60000);   // a minute to change your mind (was 15 seconds)
  }
  // Makes the event's wiki note: prose only, the date and the rest stay in the timeline.
  async makeNote(ev) {
    if (this.readOnly) return;
    const f = await this.plugin.createWikiNote(this.projectPath, { cat: 'event', name: tlNoteName(ev.title), desc: ev.summary || '', fm: ['timeline-id: ' + wkYamlValue(ev.id)] });
    if (!f) return;
    ev.note = f.path; this.changed();
    await this.plugin.openWikiNote(f);
  }
  // The title changed: the note takes the new name, unless another note has it.
  async syncNoteName(ev) {
    const f = ev.note && this.app.vault.getAbstractFileByPath(ev.note);
    if (!(f instanceof TFile)) return;
    const name = tlNoteName(ev.title);
    if (name === f.basename) return;
    const to = (f.parent && f.parent.path !== '/' ? f.parent.path + '/' : '') + name + '.md';
    if (this.app.vault.getAbstractFileByPath(to)) { new Notice('A note called “' + name + '” already exists, so this event’s note keeps the name “' + f.basename + '”.'); return; }
    await this.app.fileManager.renameFile(f, to);
    ev.note = to;
  }
  pickChapter(e, ev) {
    const m = new Menu(), list = this.plugin.projectChapters(this.projectPath);
    for (const f of list) if (f.path !== ev.chapter) m.addItem((i) => i.setTitle(f.basename).onClick(() => { ev.chapter = f.path; this.changed(); }));
    if (!list.length) m.addItem((i) => i.setTitle('No chapters in this project yet').setDisabled(true));
    m.showAtMouseEvent(e);
  }
  // From the command "add event at cursor": a new event linked to this chapter (or the one that already is).
  addEventForChapter(chapterPath, title) {
    if (!this.data || this.error || this.readOnly) { new Notice('The timeline can’t be edited right now.'); return; }
    const have = this.data.events.find((x) => x.chapter === chapterPath);
    if (have) { this.sel = have.id; this._reveal = true; this.draw(); new Notice('This chapter is already linked to “' + have.title + '”.'); return; }
    const ev = tlAddEvent(this.data, { title: title || 'New event', date: tlDefaultDate(null) });
    ev.chapter = chapterPath;
    this.sel = ev.id; this._reveal = true; this._focus = 'title'; this.changed();
  }
  key(e) {
    const t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !this.data || this.error) return;
    if (e.key === 'Escape') { if (this.sel) { this.sel = null; this.draw(); } return; }
    const card = t && t.classList && ['wr-tl-card', 'wr-tl-vcard', 'wr-tl-pill', 'wr-tl-beat', 'wr-tl-calev'].some((k) => t.classList.contains(k));
    if (e.key === 'Enter' && card && this.sel) { const i = this.contentEl.querySelector('.wr-tl-title'); if (i) { e.preventDefault(); i.focus(); i.select(); } return; }
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const order = this.results().placed.map((x) => x.ev.id);
    if (!order.length) return;
    let dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    if ((this.data.view.tab !== 'main' || this.data.view.orient !== 'v') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && this.rtl()) dir = -dir;   // later is to the left in Hebrew
    const i = order.indexOf(this.sel);
    e.preventDefault();
    this.sel = order[i < 0 ? (dir > 0 ? 0 : order.length - 1) : tlClamp(i + dir, 0, order.length - 1)];
    this.calKey = null; this._reveal = true; this._focus = 'card'; this.draw();
  }
}

module.exports = class WritersDen extends Plugin {
  async onload() {
    // A document with "PDF" on it, for PDF files on the Shelf (Obsidian's icon set has none).
    addIcon('wd-pdf', '<g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M26 10 H60 L80 30 V88 Q80 92 76 92 H30 Q26 92 26 88 Z"/><path d="M60 10 V30 H80"/><path d="M34 76 V55 H40 A5.5 5.5 0 0 1 40 66 H34"/><path d="M48 55 V76 M48 55 H51 A10.5 10.5 0 0 1 51 76 H48"/><path d="M64 76 V55 H73 M64 65.5 H71"/></g>');
    addIcon('wd-doc', '<g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M26 10 H60 L80 30 V88 Q80 92 76 92 H30 Q26 92 26 88 Z"/><path d="M60 10 V30 H80"/><path d="M32 55 V76 M32 55 H35 A6 10.5 0 0 1 35 76 H32"/><path d="M46 65.5 A5 10.5 0 1 0 56 65.5 A5 10.5 0 1 0 46 65.5"/><path d="M72 57 H68 A4.5 9 0 0 0 68 74 H72"/></g>');
    addIcon('wd-rtf', '<g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M26 10 H60 L80 30 V88 Q80 92 76 92 H30 Q26 92 26 88 Z"/><path d="M60 10 V30 H80"/><path d="M33 76 V55 H39 A5 5.5 0 0 1 39 66 H33 M39 66 L44 76"/><path d="M47 55 H59 M53 55 V76"/><path d="M63 76 V55 H73 M63 65.5 H71"/></g>');
    const saved = (await this.loadData()) || {};
    this.settings = Object.assign({}, DEFAULTS, saved);
    // names used before Drawer became Shelf and Scratchpad became Notepad
    for (const [o, n] of [['drawerView', 'shelfView'], ['drawerColors', 'shelfColors'], ['drawerEdge', 'shelfEdge'], ['drawerSide', 'shelfSide'], ['drawerSort', 'shelfSort'], ['scratchPath', 'notepadPath']]) {
      if (saved[o] !== undefined && saved[n] === undefined) this.settings[n] = saved[o];
      delete this.settings[o];
    }
    { const mig = { paper: 'parchment', sepia: 'parchment', night: 'lamplight' }; if (mig[this.settings.paper]) this.settings.paper = mig[this.settings.paper]; }
    this.settings.hem = Object.assign({}, DEFAULTS.hem, saved.hem || {});
    this.settings.prose = Object.assign({}, DEFAULTS.prose, saved.prose || {});
    this.settings.wiki = Object.assign({}, DEFAULTS.wiki, saved.wiki || {});
    this.settings.cite = Object.assign({}, DEFAULTS.cite, saved.cite || {});
    this.settings.glow = Object.assign({}, DEFAULTS.glow, saved.glow || {});
    this.proseVersion = 0;
    this.active = false;
    this.zen = false;
    this.hemingway = false;
    this.pinnedLeaf = null;
    this.pinnedSet = new Set();
    this.parts = new Map();           // leaf -> { top, bottom, ro }
    this._raf = null;
    this._sidebarsWereOpen = null;

    // Typewriter scrolling: keep the caret's line in the middle of the pane.
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- CodeMirror view classes need the plugin
    const plugin = this;
    this.registerEditorExtension(this.proseExtension());
    this.registerEditorExtension(this.wikiExtension());
    this.registerEditorExtension(EditorView.updateListener.of((update) => {
      if (!plugin.active || !plugin.settings.typewriter) return;
      if (!(update.docChanged || update.selectionSet)) return;
      if (!update.view.hasFocus) return;
      const host = update.view.dom.closest('.workspace-leaf-content');
      if (!host || !host.classList.contains('wr-tw')) return;
      // A mouse click should not yank the page; typing and arrow keys should.
      if (update.transactions.some((t) => t.isUserEvent('select.pointer'))) return;
      const head = update.state.selection.main.head;
      const view = update.view;
      window.requestAnimationFrame(() => {
        try { view.dispatch({ effects: EditorView.scrollIntoView(head, { y: 'center' }) }); } catch { /* view gone */ }
      });
    }));

    // Hemingway: lock the keys that let you go back and fiddle, so a first draft only goes forward.
    this.registerDomEvent(document, 'keydown', (e) => {
      if (!plugin.hemingway) return;
      const t = e.target;
      const dom = t && t.closest ? t.closest('.cm-editor') : null;
      const view = dom ? EditorView.findFromDOM(dom) : null;
      if (view && plugin.hemKey(e, view)) e.stopImmediatePropagation();
    }, true);
    // Obsidian closes a dialog on Escape BEFORE our handler runs, so "is a dialog open?" is already false by then.
    // Remember when one was last removed instead (directly under <body>, which is where Obsidian puts them).
    this._modalClosedAt = 0;
    const MODAL = '.modal-container, .menu, .suggestion-container, .prompt';
    const mo = new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.removedNodes) {
        if (n.nodeType === 1 && ((n.matches && n.matches(MODAL)) || (n.querySelector && n.querySelector(MODAL)))) plugin._modalClosedAt = Date.now();
      }
    });
    mo.observe(document.body, { childList: true });
    this.register(() => mo.disconnect());
    // Escape leaves Zen (unless a menu, dialog or the command palette is open: Escape closes those first).
    this.registerDomEvent(document, 'keydown', (e) => {
      if (e.key !== 'Escape' || !plugin.zen) return;
      if (plugin.spOverlay && plugin.spOverlay.panel.classList.contains('is-open')) { plugin.spOverlay.forceClose(); return; }
      if (plugin.drOverlay && plugin.drOverlay.panel.classList.contains('is-open')) { plugin.drOverlay.forceClose(); return; }
      if (document.querySelector(MODAL) || Date.now() - plugin._modalClosedAt < 400) return;
      plugin.toggleZen();
    }, true);
    // Leaving full screen with Escape (macOS does that itself, without a key event) leaves Zen too.
    this.registerDomEvent(document, 'fullscreenchange', () => {
      if (plugin.zen && plugin._zenFullscreen && !document.fullscreenElement) { plugin._zenFullscreen = false; plugin.toggleZen(); }
    });
    this.registerEditorExtension(Prec.highest(EditorView.domEventHandlers({
      mousedown: (e, view) => plugin.hemMouse(e, view),
      paste: (e, view) => plugin.hemBlock(view, e, plugin.settings.hem.paste),
      cut: (e, view) => plugin.hemBlock(view, e, plugin.settings.hem.cut),
      beforeinput: (e, view) => {
        const t = e.inputType || '';
        const h = plugin.settings.hem;
        const bad = (h.backspace && t.startsWith('delete') && t !== 'deleteByCut')
          || (h.cut && t === 'deleteByCut')
          || (h.undo && (t === 'historyUndo' || t === 'historyRedo'))
          || (h.paste && t === 'insertFromPaste');
        return plugin.hemBlock(view, e, bad);
      },
    })));

    this.applyDenTheme();
    this.registerEvent(this.app.workspace.on('css-change', () => this.scheduleRefresh()));
    // Switching between reading and editing changes the text column, so re-measure the band, glow and grips.
    this.registerEvent(this.app.workspace.on('layout-change', () => { for (const lf of [...this.parts.keys()]) { if (lf.view && lf.view.contentEl && lf.view.contentEl.isConnected) this.measure(lf); else this.parts.delete(lf); } }));   // a Map, so closed tabs can be forgotten
    this.statusEl = this.addStatusBarItem();
    this.statusEl.addClass('wr-status');
    this.updateStatus();

    addIcon('wd-quill', '<g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M83 17C50 17 29 38 29 67l-13 17"/><path d="M83 17c0 33-21 54-50 54"/><path d="M37 62h25"/></g>');

    this.addCommand({ id: 'toggle-room', name: 'Writer’s Den on/off', callback: () => this.toggleRoom() });
    // Right-click a tab: switch the Den on or off for that tab.
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file, source, leaf) => {
      if (file instanceof TFile && file.extension === 'md' && !file.name.startsWith('_')) {
        menu.addItem((it) => it.setTitle('Use as research note (Writer’s Den)').setIcon('book-open').onClick(() => this.setResearch(file)));
      }
      if (source !== 'tab-header' || !leaf || !(leaf.view instanceof MarkdownView)) return;
      const on = this.active && this.targetLeaves().includes(leaf);
      menu.addItem((it) => it.setTitle(on ? 'Remove from Writer’s Den' : 'Add to Writer’s Den').setIcon('wd-quill').onClick(() => this.toggleTab(leaf)));
    }));
    this.registerEvent(this.app.vault.on('modify', (f) => { if (f && f.path && Object.values(this.settings.research || {}).includes(f.path)) { window.clearTimeout(this._rsT); this._rsT = window.setTimeout(() => this.notepadUIs().forEach((u) => u.render()), 600); } }));
    this.addCommand({ id: 'canvas-add-chapters', name: 'Canvas: add chapters or project files', checkCallback: (checking) => {
      const f = this.app.workspace.getActiveFile();
      if (!f || f.extension !== 'canvas') return false;
      if (!checking) this.openCanvasChapters(f);
      return true;
    } });
    // A button in the canvas header that opens the picker for chapters, wiki entries and other files.
    const addCanvasButton = (leaf) => {
      const v = leaf && leaf.view;
      if (!v || !v.file || v.getViewType() !== 'canvas' || v._wrAdd || typeof v.addAction !== 'function') return;
      v._wrAdd = v.addAction('file-plus', 'Add chapters or project files to this canvas', () => this.openCanvasChapters(v.file));
    };
    this.app.workspace.onLayoutReady(() => this.app.workspace.iterateAllLeaves(addCanvasButton));
    this.registerEvent(this.app.workspace.on('active-leaf-change', addCanvasButton));
    this.registerEvent(this.app.workspace.on('layout-change', () => this.app.workspace.iterateAllLeaves(addCanvasButton)));
    this.addCommand({ id: 'research-set', name: 'Use the current note as the research note', callback: () => { const f = this.app.workspace.getActiveFile(); if (f) this.setResearch(f); else new Notice('Open a note first.'); } });
    this.addCommand({ id: 'research-split', name: 'Research note: split / own tab', callback: () => { this.settings.researchSplit = !this.settings.researchSplit; this.saveSettings(); this.notepadUIs().forEach((u) => u.render()); } });
    this.addCommand({ id: 'pin-pane', name: 'Add this tab to the Den', callback: () => { const l = this.app.workspace.getMostRecentLeaf && this.app.workspace.getMostRecentLeaf(); if (l && this.noteLeaves().includes(l)) this.addToDen(l); else new Notice('Click into a note first.'); } });
    this.addCommand({ id: 'replace-in-project', name: 'Replace in project (find and replace in every chapter)', callback: () => this.openReplace() });
    this.addCommand({ id: 'wiki-spellings', name: 'Check wiki spellings in the project (names the book spells differently)', callback: () => { const folder = this.projectFolder(this.contextFile()); if (folder) new WikiSpellingModal(this, folder).open(); else new Notice('Open a note inside a project first.'); } });
    this.addCommand({ id: 'replace-undo', name: 'Undo the last replace in project', callback: () => this.rpUndoNow() });
    this.addCommand({ id: 'compile-export', name: 'Compile / export the project (Word, PDF, ePub, Markdown, text)', callback: () => this.openCompile() });
    this.addCommand({ id: 'toggle-focus', name: 'Focus view on/off (paper in the middle, rest dimmed)', callback: () => this.toggleFocus() });
    this.addCommand({ id: 'toggle-zen', name: 'Zen on/off (hide window chrome)', callback: () => this.toggleZen() });
    this.addCommand({ id: 'toggle-frame', name: 'Focus band on/off', callback: () => this.flip('frame') });
    this.addCommand({ id: 'toggle-typewriter', name: 'Typewriter scrolling on/off', callback: () => this.flip('typewriter') });
    this.addCommand({ id: 'toggle-hemingway', name: 'Hemingway on/off (draft only goes forward)', callback: () => this.toggleHemingway() });
    this.addCommand({ id: 'toggle-page', name: 'Page look on/off (outlined page on a darker ground)', callback: () => this.flip('pageLook') });
    this.addCommand({ id: 'cycle-paper', name: 'Cycle paper look (off, paper, sepia, night)', callback: () => this.cyclePaper() });

    // Notepad
    this.lastMdLeaf = null;
    this.app.workspace.onLayoutReady(() => this.migrateRenames());
    this.tlLinks = new Map();
    this.registerEvent(this.app.vault.on('rename', (f, oldPath) => this.tlOnRename(f, oldPath)));
    this.registerEvent(this.app.vault.on('delete', (f) => this.tlOnDelete(f)));
    this.registerEvent(this.app.vault.on('rename', (f, oldPath) => this.wikiOnRename(f, oldPath)));
    this.app.workspace.onLayoutReady(() => this.tlScanLinks().catch((e) => console.error('Writer’s Den timeline links', e)));
    this.registerEvent(this.app.vault.on('rename', (f, oldPath) => this.rpOnRename(f, oldPath)));
    this.registerEvent(this.app.vault.on('rename', (f, oldPath) => { if (f instanceof TFile && f.extension !== 'md' && !f.name.startsWith('_')) this.followDescFile(oldPath, f).catch((e) => console.error('Writer\u2019s Den description move', e)); }));
    this.registerView(NP_VIEW, (leaf) => new NotepadView(leaf, this));
    this.registerView(LG_VIEW, (leaf) => new WritingLogView(leaf, this));
    this.registerView(HI_VIEW, (leaf) => new HistoryView(leaf, this));
    this.registerView(OG_VIEW, (leaf) => new OrganizerView(leaf, this));
    this.registerView(CB_VIEW, (leaf) => new CorkboardView(leaf, this));
    this.registerView(OL_VIEW, (leaf) => new OutlineView(leaf, this));
    this.registerView(CS_VIEW, (leaf) => new CardstackView(leaf, this));
    this.registerView(MS_VIEW, (leaf) => new ManuscriptView(leaf, this));
    this.allowRaw = new Set();
    this.registerEvent(this.app.workspace.on('file-open', (file) => { if (file && file.extension === 'md') window.setTimeout(() => this.routeFormatted(file), 0); }));
    this.registerView(SH_VIEW, (leaf) => new ShelfView(leaf, this));
    this.registerView(HM_VIEW, (leaf) => new HomeView(leaf, this));
    this.registerView(WK_VIEW, (leaf) => new WikiView(leaf, this));
    this.registerView(TL_VIEW, (leaf) => new TimelineView(leaf, this));
    // Writer’s Den ribbon group: Home, then the Den switch, under a separator (styles.css).
    this.homeRibbonEl = this.addRibbonIcon('home', 'Writing Projects', () => this.openHome(null));
    this.homeRibbonEl.addClass('wr-ribbon-start');
    this.ribbonEl = this.addRibbonIcon('wd-quill', 'Writer’s Den: on/off', () => this.toggleRoom());
    this.addCommand({ id: 'project-home', name: 'Project Home', callback: () => this.openHome() });
    this.addCommand({ id: 'wiki-open', name: 'Wiki', callback: () => this.openWiki() });
    this.addCommand({ id: 'wiki-name-aliases', name: 'Wiki: add first and last names of characters as aliases', callback: () => { const pf = this.projectFolder(this.contextFile()), path = pf ? pf.path : (this.allProjects()[0] || {}).path || null; if (path) this.wikiAddNameAliasesAll(path); else new Notice('Open a note inside a project first.'); } });
    this.addCommand({ id: 'wiki-categories-from-folders', name: 'Wiki: set categories from folders (for wikis made with category folders)', callback: () => this.wikiCategoriesFromFolders() });
    this.addCommand({ id: 'timeline-add-event-at-cursor', name: 'Timeline: add event at cursor (links the current chapter)', callback: () => this.tlAddAtCursor() });
    this.addCommand({ id: 'timeline-show-note', name: 'Timeline: show selected event’s note', callback: () => {
      const v = this.app.workspace.getLeavesOfType(TL_VIEW).map((l) => l.view).find((x) => x instanceof TimelineView && x.data);
      const ev = v && v.sel && v.evOf(v.sel), f = ev && ev.note && this.app.vault.getAbstractFileByPath(ev.note);
      if (f instanceof TFile) this.openWikiNote(f); else new Notice(ev ? '“' + ev.title + '” has no wiki note yet. Use Make wiki note in the timeline.' : 'Open the timeline and pick an event first.');
    } });
    this.addCommand({ id: 'timeline-open', name: 'Timeline: open', callback: () => this.openTimeline() });
    this.addCommand({ id: 'timeline-add-event', name: 'Timeline: add event', callback: async () => { const v = await this.openTimeline(); if (v) v.addEvent(); } });
    this.addCommand({ id: 'projects-list', name: 'Writing Projects', callback: () => this.openHome(null) });
    this.initSessions();
    this.initOutline();
    this.initWiki();
    this.initCite();
    this.initComments();
    this.addCommand({ id: 'prose-legend', name: 'Prose check: what the colors mean', callback: () => new ProseLegend(this.app).open() });
    this.addCommand({ id: 'prose-toggle', name: 'Prose check: on/off', callback: () => this.toggleProse() });
    this.registerEvent(this.app.workspace.on('editor-change', () => this.scheduleProseStats()));
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.scheduleProseStats(300)));
    this.registerEvent(this.app.workspace.on('file-open', () => this.scheduleProseStats(300)));
    this.app.workspace.onLayoutReady(() => this.scheduleProseStats(500));
    this.addCommand({ id: 'shelf-focus', name: 'Shelf: jump to the file list (keyboard)', callback: () => this.focusShelfList() });
    this.registerEvent(this.app.vault.on('rename', (f, old) => {
      const c = this.settings.shelfColors;
      if (!c) return;
      let changed = false;
      for (const k of Object.keys(c)) {
        if (k === old || k.startsWith(old + '/')) { c[f.path + k.slice(old.length)] = c[k]; delete c[k]; changed = true; }
      }
      if (changed) this.saveSettings();
    }));
    // Keep stored paths in step when files or folders are renamed or deleted (a folder takes everything under it along).
    const under = (p, base) => p === base || p.startsWith(base + '/');
    this.registerEvent(this.app.vault.on('rename', (f, old) => {
      const st = this.settings; let changed = false;
      const mv = (p) => (typeof p === 'string' && under(p, old) ? (changed = true, f.path + p.slice(old.length)) : p);
      for (const m of [st.research]) {
        if (!m) continue;
        for (const k of Object.keys(m)) { const nk = mv(k), nv = mv(m[k]); if (nk !== k) delete m[k]; m[nk] = nv; }
      }
      if (changed) this.saveSettings();
    }));
    this.registerEvent(this.app.vault.on('delete', (f) => {
      const st = this.settings; let changed = false;
      for (const m of [st.research, st.shelfColors]) {
        if (!m) continue;
        const pathValues = m !== st.shelfColors;   // shelfColors values are colours, not paths
        for (const k of Object.keys(m)) if (under(k, f.path) || (pathValues && typeof m[k] === 'string' && under(m[k], f.path))) { delete m[k]; changed = true; }
      }
      if (changed) this.saveSettings();
    }));
    this.addCommand({ id: 'shelf-slide', name: 'Shelf: slide in/out', callback: () => this.slideShelf() });
    this.addCommand({ id: 'toggle-shelf', name: 'Shelf show/hide', callback: () => this.toggleShelf() });
    // Put the Writer’s Den ribbon icons in order, even if Obsidian placed them differently.
    this.orderRibbon();
    this.app.workspace.onLayoutReady(() => this.orderRibbon());
    this.addCommand({ id: 'toggle-notepad', name: 'Notepad show/hide', callback: () => this.toggleNotepad() });
    this.addCommand({ id: 'notepad-add-task', name: 'Notepad: add a task', callback: () => this.openNotepad('tasks', true) });
    this.addCommand({
      id: 'notepad-send', name: 'Notepad: send selection to notes',
      editorCallback: (ed) => {
        const t = ed.getSelection();
        if (!t.trim()) { new Notice('Select some text first.'); return; }
        this.sendToNotepad(t);
      },
    });
    this.addCommand({ id: 'font-bigger', name: 'Text size: bigger (writing pane only)', callback: () => this.bumpFont(1) });
    this.addCommand({ id: 'font-smaller', name: 'Text size: smaller (writing pane only)', callback: () => this.bumpFont(-1) });
    this.addCommand({ id: 'font-reset', name: 'Text size: reset', callback: () => this.bumpFont(0) });
    this.addCommand({ id: 'toggle-sounds', name: 'Typing sounds on/off', callback: async () => {
      if (this.settings.keySound === 'off') this.settings.keySound = this.settings.keyLast || 'soft'; else { this.settings.keyLast = this.settings.keySound; this.settings.keySound = 'off'; }
      await this.saveSettings();
      new Notice('Typing sounds: ' + (this.settings.keySound === 'off' ? 'off' : this.settings.keySound));
    } });
    this.registerDomEvent(document, 'keydown', (e) => this.onKeySound(e), true);
    this.addCommand({ id: 'notepad-slide', name: 'Notepad: slide in/out', callback: () => this.slideNotepad() });
    this.app.workspace.onLayoutReady(() => { if (this.settings.slideEdge) this.makeOverlay(); if (this.settings.shelfEdge) this.makeShelfOverlay(); this.ensurePanels(); });
    this.addCommand({ id: 'new-project', name: 'New Project', callback: () => new NewProjectModal(this).open() });
    this.addCommand({ id: 'make-project', name: 'Make this note\'s folder a project (own notepad)', callback: () => this.makeProject() });
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor) => {
      const t = editor.getSelection();
      if (t && t.trim()) menu.addItem((it) => it.setTitle('Send to Notepad').setIcon('clipboard-list').onClick(() => this.sendToNotepad(t)));
    }));
    this.registerEvent(this.app.vault.on('modify', (f) => { if (f.path === this.notepadPath()) this.reloadNotepadViews(); }));
    this.ctxFile = null;
    this._spPath = null;
    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
      if (leaf && leaf.view instanceof MarkdownView) { this.lastMdLeaf = leaf; this.mdAt = Date.now(); if (leaf.view.file) this.ctxFile = leaf.view.file; this.checkNotepadContext(); }
      else if (this.isProjectView(leaf)) { this.projectLeaf = leaf; this.projectAt = Date.now(); this.checkNotepadContext(); this.followShelf(); }
    }));
    this.registerEvent(this.app.workspace.on('file-open', (f) => { if (f) { this.ctxFile = f; this.mdAt = Date.now(); this.checkNotepadContext(); this.followShelf(); } }));

    this.addSettingTab(new WritersDenSettings(this.app, this));

    const refresh = () => this.scheduleRefresh();
    this.registerEvent(this.app.workspace.on('layout-change', () => { refresh(); this.paintSidePanes(); }));
    this.registerEvent(this.app.workspace.on('active-leaf-change', refresh));
    this.registerEvent(this.app.workspace.on('file-open', refresh));
  }

  onunload() {
    try { this.unloadAll(); } catch (e) { console.error('Writer’s Den unload', e); }
    // Always remove our status-bar items, even if the cleanup above failed part-way (otherwise a copy piles up on every reload).
    for (const el of [this.sessionEl, this.statusEl]) { try { if (el) el.remove(); } catch { /* ignore */ } }
    document.querySelectorAll('.wr-session-chip').forEach((n) => n.remove());
  }
  unloadAll() {
    this.endFocus();
    document.body.classList.remove('wd-library');
    this.destroyOverlay();
    this.destroyShelfOverlay();
    this.closeSessionPanel();
    this.hideWikiCard();
    this.hideCiteCard();
    this.flushLog();
    if (this._ac) { try { this._ac.close(); } catch { /* ignore */ } this._ac = null; }
    this.active = false;
    this.refresh();
    document.body.classList.remove('wr-zen');
    if (this.zenCountEl) this.zenCountEl.remove();
    document.body.classList.remove('wr-hp-lamplight', 'wr-hp-parchment', 'wr-hp-library');
    try { this.placeSession(null); } catch { /* ignore */ }
    document.querySelectorAll('.wr-denbar, .wr-fbackdrop, .wr-fbar').forEach(n => n.remove());
  }

  async saveSettings() { await this.saveData(this.settings); }

  // ---- which panes are targeted ----
  noteLeaves() {
    const ws = this.app.workspace;
    return ws.getLeavesOfType('markdown').filter((l) => l.getRoot() === ws.rootSplit);
  }

  targetLeaves() {
    const all = this.noteLeaves();
    const picked = all.filter((l) => this.pinnedSet.has(l));
    if (picked.length) return picked;
    if (!this.pinnedLeaf || !all.includes(this.pinnedLeaf)) {
      const recent = this.app.workspace.getMostRecentLeaf && this.app.workspace.getMostRecentLeaf();
      this.pinnedLeaf = all.includes(recent) ? recent : (all[0] || null);
    }
    return this.pinnedLeaf ? [this.pinnedLeaf] : [];
  }

  // ---- actions ----
  toggleRoom() {
    this.active = !this.active;
    if (this.active) this.pinCurrent(true);
    this.refresh();
    new Notice('Writer’s Den ' + (this.active ? 'on' : 'off'));
  }

  // The Shelf lives in the left sidebar and the Notepad in the right sidebar while the plugin is on. The Den does not move them.
  async ensurePanels() {
    if (this.zen) return;
    const ws = this.app.workspace;
    if (!ws.getLeavesOfType(SH_VIEW).length) {
      const l = ws.getLeftLeaf(false);
      if (l) await l.setViewState({ type: SH_VIEW, active: false });
    }
    if (!ws.getLeavesOfType(NP_VIEW).length) {
      const r = ws.getRightLeaf(false);
      if (r) await r.setViewState({ type: NP_VIEW, active: false });
    }
    this.updateStatus();
  }



  // The Den is on in the tabs you add: turning it on adds the tab you're in; "Add to Writer’s Den" (tab right-click, the + Pane chip, or the command) adds more.
  toggleTab(leaf) { if (this.active && this.targetLeaves().includes(leaf)) this.removeFromDen(leaf); else this.addToDen(leaf); }
  addToDen(leaf) {
    if (!(leaf && leaf.view instanceof MarkdownView)) return;
    if (this.active) this.targetLeaves().forEach((l) => this.pinnedSet.add(l));
    this.pinnedSet.add(leaf); this.pinnedLeaf = leaf; this.active = true;
    this.refresh();
    new Notice('Added to Writer’s Den: ' + leaf.getDisplayText());
  }
  removeFromDen(leaf) {
    this.targetLeaves().forEach((l) => this.pinnedSet.add(l));
    this.pinnedSet.delete(leaf);
    if (!this.pinnedSet.size) { this.pinnedLeaf = null; this.active = false; }
    this.refresh();
    new Notice('Removed from Writer’s Den: ' + leaf.getDisplayText());
  }
  addPaneMenu(e) {
    const m = new Menu(), targets = this.targetLeaves();
    const leaves = this.noteLeaves();
    if (leaves.length < 2) m.addItem((i) => i.setTitle('Open another note in a pane first').setDisabled(true));
    for (const l of leaves) {
      const on = targets.includes(l);
      m.addItem((i) => i.setTitle(l.getDisplayText()).setChecked(on).onClick(() => (on ? (targets.length > 1 ? this.removeFromDen(l) : new Notice('That is the only pane in the Den.')) : this.addToDen(l))));
    }
    m.showAtMouseEvent(e);
  }

  pinCurrent(quiet) {
    const all = this.noteLeaves();
    const recent = this.app.workspace.getMostRecentLeaf && this.app.workspace.getMostRecentLeaf();
    if (all.includes(recent)) {
      this.pinnedLeaf = recent; this.pinnedSet.clear();
      this.refresh();
      if (!quiet) new Notice('Writer’s Den is in this pane');
    } else if (!quiet) {
      new Notice('Click into a note first.');
    }
  }

  orderRibbon() {
    const group = [this.homeRibbonEl, this.ribbonEl].filter(Boolean);
    for (const el of group) if (el.parentElement) el.parentElement.appendChild(el);
  }

  flip(key) {
    this.settings[key] = !this.settings[key];
    this.saveSettings(); this.refresh();
    new Notice(key + ' ' + (this.settings[key] ? 'on' : 'off'));
  }

  toggleHemingway() {
    this.hemingway = !this.hemingway;
    if (this.hemingway && !this.active) { this.active = true; this.pinCurrent(true); }
    this.refresh();
    if (this.hemingway) window.setTimeout(() => this.focusEnd(), 60);
    new Notice('Hemingway ' + (this.hemingway ? 'on: forward only' : 'off'));
  }

  // Put the caret at the end of the targeted note, so you can carry on writing where you left off.
  focusEnd() {
    const leaf = this.targetLeaves()[0];
    const view = leaf && leaf.view;
    if (!(view instanceof MarkdownView) || !view.editor) return;
    const ed = view.editor, last = ed.lastLine();
    const pos = { line: last, ch: ed.getLine(last).length };
    ed.focus();
    ed.setCursor(pos);
    try { ed.scrollIntoView({ from: pos, to: pos }, true); } catch { /* ignore */ }
  }

  // Is this editor one that Hemingway applies to (a targeted pane)?
  hemApplies(view) {
    if (!this.hemingway || !this.active) return false;
    const host = view.dom.closest('.workspace-leaf-content');
    return !!(host && host.classList.contains('wr-on'));
  }

  hemBlock(view, e, locked) {
    if (!locked || !this.hemApplies(view)) return false;
    e.preventDefault();
    this.hemFlashPane(view);
    return true;
  }

  hemFlashPane(view) {
    if (!this.settings.hemFlash) return;
    const host = view.dom.closest('.workspace-leaf-content');
    if (!host) return;
    host.classList.add('wr-flash');
    window.setTimeout(() => host.classList.remove('wr-flash'), 160);
  }

  hemMouse(e, view) {
    if (!this.settings.hem.mouse || !this.hemApplies(view)) return false;
    e.preventDefault();
    if (!view.hasFocus) {
      const end = view.state.doc.length;
      view.focus();
      view.dispatch({ selection: { anchor: end }, scrollIntoView: true });
      return true;
    }
    this.hemFlashPane(view);
    return true;
  }

  hemKey(e, view) {
    if (!this.hemApplies(view)) return false;
    const h = this.settings.hem, k = e.key, mod = e.metaKey || e.ctrlKey, ctrlOnly = e.ctrlKey && !e.metaKey;
    const lk = (k || '').toLowerCase();
    let locked = false;
    if (h.backspace && (k === 'Backspace' || k === 'Delete' || (ctrlOnly && (lk === 'h' || lk === 'd' || lk === 'k')))) locked = true;
    else if (h.undo && mod && (lk === 'z' || lk === 'y')) locked = true;
    else if (h.cut && mod && lk === 'x') locked = true;
    else if (h.paste && mod && lk === 'v') locked = true;
    else if (h.selectAll && mod && lk === 'a' && !ctrlOnly) locked = true;
    else if (h.nav && (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(k)
      || (ctrlOnly && ['a', 'e', 'b', 'f', 'n', 'p'].includes(lk)))) locked = true;
    if (!locked) return false;
    e.preventDefault();
    this.hemFlashPane(view);
    return true;
  }

  // The Shelf, Notepad and the other side panes (and their slide-in versions) follow Obsidian's own theme.
  // This only clears the classes that older versions put on them.
  paintSidePanes() {
    for (const p of ['lamplight', 'parchment', 'library']) document.body.classList.remove('wr-hp-' + p);
    for (const t of [NP_VIEW, SH_VIEW, LG_VIEW, HI_VIEW, OG_VIEW, CB_VIEW, OL_VIEW, CS_VIEW, MS_VIEW]) for (const leaf of this.app.workspace.getLeavesOfType(t)) {
      const el = leaf.view && leaf.view.containerEl; if (!el) continue;
      el.classList.remove('wr-side', 'wr-paper-lamplight', 'wr-paper-parchment', 'wr-paper-library');
    }
  }
  applyDenTheme() { document.body.classList.toggle('wd-library', this.settings.denDark === 'library'); }
  lookNow() { const p = this.settings.paper; return p === 'auto' ? (document.body.classList.contains('theme-dark') ? (this.settings.denDark === 'library' ? 'library' : 'lamplight') : 'parchment') : p; }
  cyclePaper() {
    const order = ['auto', 'lamplight', 'parchment', 'library', 'off'];
    this.settings.paper = order[(order.indexOf(this.settings.paper) + 1) % order.length];
    this.saveSettings(); this.refresh();
    new Notice('Den look: ' + this.settings.paper);
  }

  // ---- Focus view: the note you write in sits on a "paper" in the middle of the window, the rest is dimmed ----
  toggleFocus() {
    if (this.focus) { this.endFocus(); return; }
    if (!this.active) { this.active = true; this.pinCurrent(true); }
    const targets = this.targetLeaves();
    const recent = this.app.workspace.getMostRecentLeaf && this.app.workspace.getMostRecentLeaf();
    const leaf = targets.includes(recent) ? recent : targets[0];
    if (!leaf) { new Notice('Open a note first.'); return; }
    const s = this.settings;
    const back = document.body.createDiv({ cls: 'wr-fbackdrop' });
    const masks = ['t', 'b', 'l', 'r'].map(() => back.createDiv({ cls: 'wr-fm' }));
    const bar = document.body.createDiv({ cls: 'wr-fbar' });
    const slider = (label, min, max, step, get, set) => {
      const w = bar.createDiv({ cls: 'wr-fbar-item' });
      const inp = w.createEl('input', { type: 'range' });
      inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(get());
      inp.addEventListener('input', () => { set(Number(inp.value)); this.applyFocus(); });
      inp.addEventListener('change', () => this.saveSettings());
      w.createDiv({ cls: 'wr-fbar-label', text: label });
    };
    slider('Text size', 12, 40, 1, () => s.focusSize, (v) => { s.focusSize = v; });
    slider('Paper width', 420, 1400, 20, () => s.focusWidth, (v) => { s.focusWidth = v; });
    slider('Background dim', 0, 100, 5, () => Math.round(s.focusDim * 100), (v) => { s.focusDim = v / 100; });
    const count = bar.createDiv({ cls: 'wr-fbar-count' });
    const exit = bar.createEl('button', { cls: 'wr-fbar-exit', text: 'Exit focus', attr: { title: 'Esc' } });
    exit.addEventListener('click', () => this.endFocus());
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.modal-container, .suggestion-container, .menu, .prompt')) return;
      this.endFocus();
    };
    document.addEventListener('keydown', onKey, true);
    // React to changes instead of polling: pane size, layout changes and typing.
    const ws = this.app.workspace;
    const ro = new ResizeObserver(() => this.placeFocus());
    if (leaf.view && leaf.view.contentEl) ro.observe(leaf.view.contentEl);
    let countT = null;
    const refs = [
      ws.on('layout-change', () => this.placeFocus()),
      ws.on('editor-change', () => { window.clearTimeout(countT); countT = window.setTimeout(() => this.updateFocusCount(), 300); }),
    ];
    this.focus = { leaf, back, masks, bar, count, onKey, ro, refs, onResize: () => this.placeFocus(), stopCount: () => window.clearTimeout(countT) };
    window.addEventListener('resize', this.focus.onResize);
    document.body.classList.add('wr-focus-on');
    this.applyFocus();
    this.refresh();
    window.setTimeout(() => { try { this.app.workspace.setActiveLeaf(leaf, { focus: true }); } catch { /* ignore */ } }, 50);
  }

  applyFocus() {
    const f = this.focus; if (!f) return;
    f.back.style.setProperty('--wr-fdim', String(this.settings.focusDim));
    this.refresh();
    this.placeFocus();
    this.updateFocusCount();
  }

  // The dimmed layer leaves a "paper" hole: the text column of the writing pane, full height.
  placeFocus() {
    const f = this.focus; if (!f) return;
    const v = f.leaf.view;
    if (!(v instanceof MarkdownView)) return;
    const r = v.contentEl.getBoundingClientRect();
    if (!r.width) return;
    const W = window.innerWidth, H = window.innerHeight;
    const pw = Math.min(this.settings.focusWidth, r.width);
    const x1 = Math.round(r.left + (r.width - pw) / 2), x2 = x1 + Math.round(pw);
    const y1 = Math.round(r.top), y2 = Math.round(Math.min(r.bottom, H - 44));
    const set = (el, l, t, w, h) => { el.style.left = l + 'px'; el.style.top = t + 'px'; el.style.width = Math.max(0, w) + 'px'; el.style.height = Math.max(0, h) + 'px'; };
    set(f.masks[0], 0, 0, W, y1);
    set(f.masks[1], 0, y2, W, H - y2);
    set(f.masks[2], 0, y1, x1, y2 - y1);
    set(f.masks[3], x2, y1, W - x2, y2 - y1);
  }

  updateFocusCount() {
    const f = this.focus; if (!f) return;
    const v = f.leaf.view;
    f.count.setText(v instanceof MarkdownView && v.editor ? this.countWords(v.editor.getValue()).toLocaleString() + ' words' : '');
  }

  endFocus() {
    const f = this.focus; if (!f) return;
    this.focus = null;
    document.removeEventListener('keydown', f.onKey, true);
    f.ro.disconnect(); f.stopCount();
    for (const r of f.refs) this.app.workspace.offref(r);
    window.removeEventListener('resize', f.onResize);
    f.back.remove(); f.bar.remove();
    document.body.classList.remove('wr-focus-on');
    this.refresh();
  }

  toggleZen() {
    const ws = this.app.workspace;
    this.zen = !this.zen;
    this.applyZenBar();
    document.body.classList.toggle('wr-zen', this.zen);
    if (this.zen) {
      this.makeOverlay();
      if (!this.active) { this.active = true; this.pinCurrent(true); }
      window.setTimeout(() => this.updateZenCount(), 50);
      if (this.settings.zenHidesSidebars) {
        this._sidebarsWereOpen = { left: !ws.leftSplit.collapsed, right: !ws.rightSplit.collapsed };
        ws.leftSplit.collapse(); ws.rightSplit.collapse();
      }
      if (this.settings.zenFullscreen && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().then(() => { this._zenFullscreen = true; }).catch(() => {});
      }
    } else {
      if (!this.settings.slideEdge) this.destroyOverlay();
      if (this._sidebarsWereOpen) {
        if (this._sidebarsWereOpen.left) ws.leftSplit.expand();
        if (this._sidebarsWereOpen.right) ws.rightSplit.expand();
        this._sidebarsWereOpen = null;
      }
      this.updateZenCount();
      this._zenFullscreen = false;
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }
    this.refresh();
  }

  // ---- notepad: which file, which project ----
  // The nearest folder (from the current note upwards) that contains a _project.md file.
  projectFolder(file) {
    let f = file && file.parent;
    while (f && !(f.isRoot && f.isRoot())) {
      if (this.app.vault.getAbstractFileByPath(normalizePath(f.path + '/_project.md'))) return f;
      f = f.parent;
    }
    return null;
  }
  // A project's chapters folder (see CH_DIR_PROP), or null when its chapters sit at the top of the project folder.
  chaptersFolder(proj) {
    if (!proj || !proj.children) return null;
    const v = this.app.vault, base = proj.path && proj.path !== '/' ? proj.path + '/' : '';
    const marker = v.getAbstractFileByPath(normalizePath(base + '_project.md'));
    const fm = marker ? ((this.app.metadataCache.getFileCache(marker) || {}).frontmatter || null) : null;
    const isDir = (n) => { const f = v.getAbstractFileByPath(normalizePath(base + n)); return !!(f && f.children); };
    const name = chDirName(fm, isDir);
    return name && isDir(name) ? v.getAbstractFileByPath(normalizePath(base + name)) : null;
  }
  // Where a project's chapters are: its chapters folder, else the project folder itself.
  chapterHome(proj) { return this.chaptersFolder(proj) || proj; }
  // Where a new chapter goes. Makes the chapters folder again if the project names one that is missing.
  async newChapterFolder(proj) {
    const cf = this.chaptersFolder(proj);
    if (cf || !proj || !proj.children) return cf || proj;
    const marker = this.app.vault.getAbstractFileByPath(normalizePath(proj.path + '/_project.md'));
    const fm = marker ? ((this.app.metadataCache.getFileCache(marker) || {}).frontmatter || null) : null;
    const name = chDirName(fm, () => false);
    if (!name) return proj;
    const path = normalizePath(proj.path + '/' + name);
    try { await this.app.vault.createFolder(path); } catch { /* made meanwhile */ }
    const f = this.app.vault.getAbstractFileByPath(path);
    return f && f.children ? f : proj;
  }
  // Notes at the top of an older project that look like chapters, in the Shelf's order, each ticked or not (see chMovePlan).
  chapterMoveCandidates(proj) {
    if (!proj || !proj.children) return [];
    const mc = this.app.metadataCache, linked = new Set();
    const note = (link, from) => { const d = mc.getFirstLinkpathDest(link, from); if (d) linked.add(d.path); };
    for (const ol of this.findOutlines(proj)) { const c = mc.getFileCache(ol); for (const l of (c && c.links) || []) note(l.link, ol.path); }
    for (const ms of this.findManuscripts(proj)) { const c = mc.getFileCache(ms); for (const l of (c && c.links) || []) note(l.link, ms.path); }
    const files = proj.children.filter((f) => !f.children && f.extension === 'md').map((f) => {
      const fm = (mc.getFileCache(f) || {}).frontmatter || {};
      return { name: f.name, type: fm.type ? String(fm.type) : '', linked: linked.has(f.path) || fm.chapter != null };
    });
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    return chMovePlan(files, linked.size > 0 || files.some((f) => f.linked));
  }
  // Move the named notes from the top of the project into its chapters folder (made if needed), keep their order,
  // and note the folder in _project.md. Obsidian's rename updates every link. Returns { moved, skipped }.
  async moveChaptersToFolder(proj, dirName, names) {
    const v = this.app.vault, base = proj.path && proj.path !== '/' ? proj.path + '/' : '';
    const target = normalizePath(base + dirName);
    if (!v.getAbstractFileByPath(target)) await v.createFolder(target);
    const order = (await this.folderOrder(proj)).map((e) => e.name).filter((n) => names.includes(n));
    for (const n of names) if (!order.includes(n)) order.push(n);
    const moved = [], skipped = [];
    for (const n of order) {
      const f = v.getAbstractFileByPath(normalizePath(base + n));
      if (!(f instanceof TFile)) continue;
      const to = normalizePath(target + '/' + n);
      if (v.getAbstractFileByPath(to)) { skipped.push(f.basename); continue; }
      await this.app.fileManager.renameFile(f, to);
      moved.push(n);
    }
    // the chapters folder keeps their order, and takes their first place in the project's own order
    const cur = (await this.folderOrder(v.getAbstractFileByPath(target))).map((e) => e.name);
    const inside = moved.concat(cur.filter((n) => !moved.includes(n)));
    await this.writeOrderFile(target, inside);
    const top = (await this.folderOrder(proj)).map((e) => e.name).filter((n) => n !== dirName);
    top.unshift(dirName);
    await this.writeOrderFile(proj.path, top);
    const marker = v.getAbstractFileByPath(normalizePath(base + '_project.md'));
    if (marker instanceof TFile) await this.app.fileManager.processFrontMatter(marker, (fm) => { fm[CH_DIR_PROP] = dirName; });
    return { moved: moved.length, skipped };
  }
  // A note's `chapter` number (null for folders, other files and notes without one).
  chapterNum(f) { return f && !f.children && f.extension === 'md' ? chNumber((this.app.metadataCache.getFileCache(f) || {}).frontmatter) : null; }
  // Vault items already in the Shelf's order, with numbered chapters put in number order (see chSortByNumber).
  byChapterNumber(items) { return chSortByNumber(items.map((f) => ({ f, num: this.chapterNum(f) }))).map((e) => e.f); }
  // After a drag in a folder: the dragged chapters take the numbers of the places they moved to.
  async renumberFromOrder(folder, names) {
    const dir = folder.path && folder.path !== '/' ? folder.path + '/' : '';
    const files = names.map((n) => this.app.vault.getAbstractFileByPath(dir + n)).filter((f) => f instanceof TFile);
    const byName = new Map(files.map((f) => [f.name, f]));
    for (const c of chRenumber(files.map((f) => ({ name: f.name, num: this.chapterNum(f) })))) {
      await this.app.fileManager.processFrontMatter(byName.get(c.name), (fm) => { fm.chapter = c.to; });
    }
  }
  async writeOrderFile(folderPath, names) {
    const dir = folderPath && folderPath !== '/' ? folderPath + '/' : '';
    const text = '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + names.map((n) => '- ' + n).join('\n') + '\n';
    const of = this.app.vault.getAbstractFileByPath(dir + '_order.md');
    if (of instanceof TFile) await this.app.vault.process(of, () => text); else await this.app.vault.create(dir + '_order.md', text);
  }
  // Which note or project the Shelf, Notepad and project views follow. A Corkboard or Organizer tab counts if it was the last thing you switched to.
  contextFile() {
    const pl = this.projectLeaf;
    if (this.isProjectView(pl) && (this.projectAt || 0) > (this.mdAt || 0)) return this.projectMarkerFor(pl.view.ui.rootFolder);
    return this.ctxFile || this.app.workspace.getActiveFile();
  }
  isProjectView(leaf) { return !!(leaf && leaf.view && leaf.view.ui && leaf.view.ui.rootFolder); }
  // The _project.md of the project a folder belongs to (or the folder itself is), so a Corkboard or Organizer tab sets the project for the Shelf and Notepad.
  projectMarkerFor(folder) {
    let f = folder;
    while (f && !(f.isRoot && f.isRoot())) {
      const m = this.app.vault.getAbstractFileByPath(normalizePath(f.path + '/_project.md'));
      if (m) return m;
      f = f.parent;
    }
    return null;
  }
  // Open panes and hotkeys saved under the old Drawer / Scratchpad names carry over to the Shelf and the Notepad.
  // Descriptions of files that cannot hold frontmatter (PDFs, images, ...) live in _descriptions.json in their folder, keyed by file name.
  descFilePath(folder) { return (folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_descriptions.json'; }
  async readDescs(folder) {
    const f = this.app.vault.getAbstractFileByPath(this.descFilePath(folder));
    if (!(f instanceof TFile)) return {};
    try { return JSON.parse(await this.app.vault.read(f)) || {}; } catch { return {}; }
  }
  async writeDescs(folder, map) {
    const p = this.descFilePath(folder), out = JSON.stringify(map, null, 2) + '\n';
    const ex = this.app.vault.getAbstractFileByPath(p);
    if (ex instanceof TFile) await this.app.vault.process(ex, () => out); else await this.app.vault.create(p, out);
  }
  // The project's _timeline.json: { data, error, readOnly, exists }. A file that cannot be read or comes from a newer version is never overwritten.
  timelinePath(folder) { return normalizePath((folder.path && folder.path !== '/' ? folder.path + '/' : '') + TL_FILE); }
  // The project (folder with a _timeline.json) that holds this path, or null.
  tlProjectOf(path) {
    let p = String(path);
    for (;;) {
      if (this.app.vault.getAbstractFileByPath(normalizePath(p + '/' + TL_FILE))) return p;
      const i = p.lastIndexOf('/');
      if (i <= 0) return null;
      p = p.slice(0, i);
    }
  }
  // Runs an edit (fn returns true when it changed something) on a project's timeline wherever it lives: in an open
  // Timeline tab, so its unsaved edits are not lost, or else in the file.
  async tlEdit(projectPath, fn, create) {   // create: make _timeline.json if the project has none yet
    for (const leaf of this.app.workspace.getLeavesOfType(TL_VIEW)) {
      const v = leaf.view;
      if (v instanceof TimelineView && v.projectPath === projectPath && v.data && !v.error && !v.readOnly) { if (fn(v.data)) v.changed(); return true; }
    }
    const fo = this.app.vault.getAbstractFileByPath(projectPath);
    if (!fo || !fo.children) return false;
    const r = await this.readTimeline(fo);
    if ((!r.exists && !create) || !r.data || r.error || r.readOnly) return false;
    if (fn(r.data)) return this.writeTimeline(fo, r.data);
    return true;
  }
  // A project's timeline as it is now: an open Timeline tab's data (with its unsaved edits) or the file. Same shape as readTimeline.
  async tlDataFor(projectPath) {
    for (const leaf of this.app.workspace.getLeavesOfType(TL_VIEW)) { const v = leaf.view; if (v instanceof TimelineView && v.projectPath === projectPath && v.data) return { data: v.data, error: v.error || '', readOnly: !!v.readOnly, exists: true }; }
    const fo = this.app.vault.getAbstractFileByPath(projectPath);
    if (!fo || !fo.children) return { data: null, error: 'missing', readOnly: true, exists: false };
    return this.readTimeline(fo);
  }
  // The timeline event a wiki note is linked to by its timeline-id, or null. Reads an open Timeline tab first, so unsaved edits count.
  async wikiEventOf(f) {
    const pf = this.projectFolder(f), fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
    const id = fm && fm['timeline-id'] != null ? String(fm['timeline-id']) : '';
    if (!pf || !id) return null;
    for (const leaf of this.app.workspace.getLeavesOfType(TL_VIEW)) { const v = leaf.view; if (v instanceof TimelineView && v.projectPath === pf.path && v.data) return v.data.events.find((e) => e.id === id) || null; }
    const r = await this.readTimeline(pf);
    return r.data ? r.data.events.find((e) => e.id === id) || null : null;
  }
  // Links a wiki event note to the project's timeline: sets the date of its event, or (no event yet) adds one named
  // after the note and writes its timeline-id into the note. o: { date (undefined leaves it), end (the same; null removes it), summary, id (the
  // timeline-id when the cache may not have it yet) }. Returns the event id, or '' when the timeline can't be changed.
  async wikiLinkEvent(f, o) {
    const pf = this.projectFolder(f);
    if (!pf) return '';
    const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
    let id = o.id || (fm && fm['timeline-id'] != null ? String(fm['timeline-id']) : ''), made = false;
    const ok = await this.tlEdit(pf.path, (d) => {
      const ev = id && d.events.find((e) => e.id === id);
      if (ev) {
        let ch = false;
        if (o.date !== undefined && JSON.stringify(ev.date) !== JSON.stringify(o.date)) { ev.date = o.date; ch = true; }
        if (o.end !== undefined && JSON.stringify(ev.end || null) !== JSON.stringify(o.end)) { if (o.end) ev.end = o.end; else delete ev.end; ch = true; }
        return ch;
      }
      const nev = tlAddEvent(d, { title: f.basename, date: o.date === undefined ? null : o.date });
      if (o.end) nev.end = o.end;
      nev.summary = o.summary || ''; nev.note = f.path; id = nev.id; made = true;
      return true;
    }, true);
    if (!ok) { new Notice('“' + f.basename + '” could not be added to the timeline: its _timeline.json can’t be changed right now.'); return ''; }
    if (made) await this.app.fileManager.processFrontMatter(f, (x) => { x['timeline-id'] = id; });
    return id;
  }
  tlOnRename(f, oldPath) {
    const proj = this.tlProjectOf(f.path);
    if (proj) this.tlEdit(proj, (d) => tlRemapPath(d, oldPath, f.path, f instanceof TFile)).catch((e) => console.error('Writer’s Den timeline rename', e));
  }
  tlOnDelete(f) {
    const proj = this.tlProjectOf(f.path);
    if (proj) this.tlEdit(proj, (d) => tlForgetPath(d, f.path)).catch((e) => console.error('Writer’s Den timeline delete', e));
  }
  // Chapters that events are linked to, for the Shelf's clock mark: Map of project to (Map of chapter path to event id).
  tlSetLinks(projectPath, data) {
    // the timeline's colors, for underlines that follow them
    if (!this._tlData) { this._tlData = new Map(); this._tlSig = new Map(); }
    if (data) {
      const sig = JSON.stringify([data.colors, data.characters.map((c) => [c.id, c.name, c.note]), data.locations.map((c) => [c.id, c.name, c.note]), data.arcs.length]);
      this._tlData.set(projectPath, data);
      if (this._tlSig.get(projectPath) !== sig) { this._tlSig.set(projectPath, sig); if (this.settings.wiki.underline === 'timeline') { this._wk = null; this.refreshWiki(); } }
    }
    if (!this.tlLinks) this.tlLinks = new Map();
    const key = (m) => JSON.stringify([...(m || [])]), next = data ? tlChapterLinks(data) : new Map();
    if (key(this.tlLinks.get(projectPath)) === key(next)) return false;
    this.tlLinks.set(projectPath, next);
    return true;
  }
  tlLinkOf(path) { if (this.tlLinks) for (const [project, m] of this.tlLinks) if (m.has(path)) return { project, id: m.get(path) }; return null; }
  tlRedrawShelves() { for (const l of this.app.workspace.getLeavesOfType(SH_VIEW)) if (l.view && l.view.ui && l.view.ui.render) l.view.ui.render(); }
  async tlScanLinks() {
    let any = false;
    for (const pr of this.allProjects()) {
      const fo = this.app.vault.getAbstractFileByPath(pr.path);
      if (!fo || !fo.children || !fo.children.some((c) => c.name === TL_FILE)) continue;
      const r = await this.readTimeline(fo);
      if (this.tlSetLinks(pr.path, r.data)) any = true;
    }
    if (any) this.tlRedrawShelves();
  }
  // Event notes by the timeline-id in their properties: Map of event id to note path.
  tlNoteIds(projectPath) {
    const out = new Map(), p = projectPath + '/';
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (!f.path.startsWith(p)) continue;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      if (fm && fm.type === 'wiki' && fm['timeline-id'] != null && !out.has(String(fm['timeline-id']))) out.set(String(fm['timeline-id']), f.path);
    }
    return out;
  }
  // The notes of a project that count as chapters, in name order: [TFile].
  projectChapters(projectPath) {
    const p = projectPath + '/';
    return this.app.vault.getMarkdownFiles().filter((f) => {
      if (!f.path.startsWith(p) || f.path.slice(p.length).split('/').some((x) => x.startsWith('_') || x.startsWith('.'))) return false;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      return ['', 'chapter', 'scene'].includes(fm && fm.type ? String(fm.type) : '');
    }).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));
  }
  // Timeline: add event at cursor. The new event links the chapter you are in; selected text becomes its title.
  async tlAddAtCursor() {
    const f = this.contextFile(), ed = this.app.workspace.activeEditor && this.app.workspace.activeEditor.editor;
    const pf = f && this.projectFolder(f);
    if (!f || !pf) { new Notice('Open a chapter of a project first.'); return; }
    const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter, ty = fm && fm.type ? String(fm.type) : '';
    if (f.extension !== 'md' || !['', 'chapter', 'scene'].includes(ty)) { new Notice('This note is not a chapter, so there is nothing to link.'); return; }
    const sel = ed && ed.getSelection ? ed.getSelection().replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    const view = await this.openTimeline(pf.path);
    if (view) view.addEventForChapter(f.path, sel);
  }
  async readTimeline(folder) {
    const f = this.app.vault.getAbstractFileByPath(this.timelinePath(folder));
    if (!(f instanceof TFile)) { const r = tlParse(''), st = this.settings; Object.assign(r.data.view, { orient: st.timelineOrient === 'v' ? 'v' : 'h', res: TL_RES.includes(st.timelineRes) ? st.timelineRes : 'years', arcSpacing: st.timelineArcSpacing === 'scale' ? 'scale' : 'even' }); return Object.assign(r, { exists: false }); }   // a new timeline starts the way the settings say
    let text = '';
    try { text = await this.app.vault.read(f); } catch (e) { return { data: null, error: 'could not be read (' + (e && e.message ? e.message : e) + ')', readOnly: false, exists: true }; }
    return Object.assign(tlParse(text), { exists: true });
  }
  // Saves the data read by readTimeline. Returns false (and says why) when the file must be left alone.
  async writeTimeline(folder, data) {
    const cur = await this.readTimeline(folder);
    if (cur.error) { new Notice('Timeline not saved: _timeline.json is ' + cur.error + '. Fix or remove the file first.'); return false; }
    if (cur.readOnly) { new Notice('Timeline not saved: _timeline.json was made by a newer Writer’s Den. Update the plugin.'); return false; }
    const path = this.timelinePath(folder), out = tlSerialize(data), ex = this.app.vault.getAbstractFileByPath(path);
    if (ex instanceof TFile) await this.app.vault.process(ex, () => out); else await this.app.vault.create(path, out);
    if (this.tlSetLinks(folder.path, data)) this.tlRedrawShelves();
    return true;
  }
  async writeDescFile(f, text) {
    const folder = f.parent || this.app.vault.getRoot();
    const map = await this.readDescs(folder);
    if (text) map[f.name] = text; else delete map[f.name];
    await this.writeDescs(folder, map);
  }
  // A renamed or moved file keeps its description.
  async followDescFile(oldPath, newFile) {
    const oi = oldPath.lastIndexOf('/');
    const oldDir = oi < 0 ? '' : oldPath.slice(0, oi), oldName = oldPath.slice(oi + 1);
    const od = oldDir ? this.app.vault.getAbstractFileByPath(oldDir) : this.app.vault.getRoot();
    if (!od || !od.children) return;
    const om = await this.readDescs(od);
    if (om[oldName] === undefined) return;
    const text = om[oldName]; delete om[oldName];
    await this.writeDescs(od, om);
    const nf = newFile.parent || this.app.vault.getRoot();
    const nm = await this.readDescs(nf); nm[newFile.name] = text;
    await this.writeDescs(nf, nm);
  }
  migrateRenames() {
    const views = { 'writing-den-drawer': SH_VIEW, 'writing-den-scratchpad': NP_VIEW };
    try {
      this.app.workspace.iterateAllLeaves((leaf) => { const vs = leaf.getViewState(); if (vs && views[vs.type]) leaf.setViewState(Object.assign({}, vs, { type: views[vs.type] })); });
    } catch (e) { console.error('Writer’s Den view migration', e); }
    const keys = { 'toggle-drawer': 'toggle-shelf', 'drawer-focus': 'shelf-focus', 'drawer-slide': 'shelf-slide', 'toggle-scratchpad': 'toggle-notepad', 'scratch-add-task': 'notepad-add-task', 'scratch-send': 'notepad-send', 'scratch-slide': 'notepad-slide' };
    try {
      const hm = this.app.hotkeyManager;
      if (hm && hm.customKeys) {
        let changed = false;
        for (const [o, n] of Object.entries(keys)) {
          const ok = 'writing-den:' + o, nk = 'writing-den:' + n;
          if (hm.customKeys[ok] && !hm.customKeys[nk]) { hm.customKeys[nk] = hm.customKeys[ok]; delete hm.customKeys[ok]; changed = true; }
        }
        if (changed) { if (hm.save) hm.save(); if (hm.bake) hm.bake(); }
      }
    } catch (e) { console.error('Writer’s Den hotkey migration', e); }
  }
  // A project's notepad is _notepad.md; projects made before the rename keep their existing _scratchpad.md.
  projectNotepadPath(folderPath) {
    const np = normalizePath(folderPath + '/_notepad.md');
    if (this.app.vault.getAbstractFileByPath(np)) return np;
    const old = normalizePath(folderPath + '/_scratchpad.md');
    return this.app.vault.getAbstractFileByPath(old) ? old : np;
  }
  notepadPath() {
    const proj = this.projectFolder(this.contextFile());
    return proj ? this.projectNotepadPath(proj.path) : normalizePath(this.settings.notepadPath || 'Notepad.md');
  }
  notepadLabel() {
    const proj = this.projectFolder(this.contextFile());
    return proj ? proj.name : 'General (no project)';
  }
  // The notepad follows the note you are in: when that moves to another project, the panel switches too.
  checkNotepadContext() {
    const p = this.notepadPath();
    if (p !== this._spPath) { this._spPath = p; this.reloadNotepadViews(true); }
  }
  async createProject(o) {
    const v = this.app.vault;
    const base = normalizePath((o.location || '').trim() || '/').replace(/^\/+|\/+$/g, '');
    const folder = base ? base + '/' + o.name : o.name;
    if (v.getAbstractFileByPath(folder)) { new Notice('"' + folder + '" already exists. Pick another name or location.'); return false; }
    let dir = '';
    for (const part of folder.split('/')) { dir = dir ? dir + '/' + part : part; if (!v.getAbstractFileByPath(dir)) await v.createFolder(dir); }
    const he = o.lang === 'he';
    const word = he ? 'פרק' : 'Chapter';
    const actNames = he ? ['מערכה ראשונה', 'מערכה שנייה', 'מערכה שלישית'] : ['Act One', 'Act Two', 'Act Three'];
    const n = o.structure === 'blank' ? 0 : Math.max(0, Math.min(60, o.count || 0));
    const chap = (i) => word + ' ' + i;
    // Outline: planned chapters as ## [[links]]; only the first becomes a file now.
    const link = (i) => '## [[' + chap(i) + ']]';
    let body;
    if (o.structure === 'acts' && n >= 3) {
      const c1 = Math.max(1, Math.round(n / 4)), c2 = Math.max(1, Math.min(Math.round(n / 2), n - c1 - 1)), c3 = n - c1 - c2;
      const spans = [[1, c1], [c1 + 1, c1 + c2], [c1 + c2 + 1, c1 + c2 + c3]];
      body = spans.map(([a, b], k) => '# ' + actNames[k] + '\n\n' + Array.from({ length: b - a + 1 }, (_, j) => link(a + j)).join('\n\n')).join('\n\n');
    } else body = Array.from({ length: n }, (_, i) => link(i + 1)).join('\n\n');
    const today = new Date().toISOString().slice(0, 10);
    if (o.kind === 'academic') return this.createAcademicProject(o, folder, base, today);
    const pfm = ['type: project', 'title: "' + o.name.replace(/"/g, '\\"') + '"', 'language: ' + (o.lang === 'auto' ? 'auto' : o.lang), 'direction: ' + (he ? 'rtl' : o.lang === 'auto' ? 'auto' : 'ltr')];
    if (o.target) pfm.push('target: ' + o.target);
    pfm.push('created: ' + today);
    const chDir = chDefaultName('book', o.lang);
    pfm.push(CH_DIR_PROP + ': ' + wkYamlValue(chDir));
    await v.create(folder + '/_project.md', '---\n' + pfm.join('\n') + '\n---\n\nThis file marks the folder as a project. Its notepad is _notepad.md. The chapters are in the ' + chDir + ' folder.\n');
    await v.createFolder(folder + '/' + chDir);
    await v.create(folder + '/Outline.md', '---\ntype: outline\n---\n\n' + body + '\n');
    const cfm = ['flag: draft'];
    if (o.target) cfm.push('target: ' + Math.max(100, Math.round(o.target / Math.max(1, n) / 100) * 100));
    if (he) cfm.push('cssclasses:\n  - wr-rtl');
    const first = o.chapter1 ? await v.create(folder + '/' + chDir + '/' + chap(1) + '.md', '---\n' + cfm.join('\n') + '\n---\n') : null;
    if (first) await v.create(folder + '/' + chDir + '/_order.md', '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n- ' + chap(1) + '.md\n');
    const order = [chDir, 'Outline.md'];
    const ex = o.extras || {};
    if (ex.wiki) { await v.createFolder(folder + '/Wiki'); await v.create(folder + '/Wiki/Main character.md', '---\ntype: wiki\nwiki-category: character\n---\n\n' + this.wikiTemplate('character')); }
    await v.create(folder + '/_order.md', '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + order.map((x) => '- ' + x).join('\n') + '\n');
    if (first) { const fl = this.app.workspace.getLeaf(false); await fl.openFile(first); if (o.den !== false) this.addToDen(fl); } else { await this.openHome(folder); }
    this.checkNotepadContext();
    new Notice('Project "' + o.name + '" created in ' + (base || 'the vault root') + '.');
    return true;
  }
  // An academic project: one file per section (e.g. Abstract, Introduction, Method, Results, Discussion), an outline and a
  // manuscript that list them, and the reference style in _project.md. The reference list is made when you export.
  async createAcademicProject(o, folder, base, today) {
    const v = this.app.vault, he = o.lang === 'he';
    const t = ACADEMIC_TEMPLATES[o.template] || ACADEMIC_TEMPLATES.paper;
    const names = he ? t.he : t.en;
    const pfm = ['type: project', 'kind: academic', 'title: "' + o.name.replace(/"/g, '\\"') + '"', 'language: ' + (o.lang === 'auto' ? 'auto' : o.lang), 'direction: ' + (he ? 'rtl' : o.lang === 'auto' ? 'auto' : 'ltr'), 'citation-style: ' + o.style];
    if (o.target) pfm.push('target: ' + o.target);
    pfm.push('created: ' + today);
    const chDir = chDefaultName('academic', o.lang);
    pfm.push(CH_DIR_PROP + ': ' + wkYamlValue(chDir));
    await v.createFolder(folder + '/' + chDir);
    await v.create(folder + '/_project.md', '---\n' + pfm.join('\n') + '\n---\n\nThis file marks the folder as a project. Its notepad is _notepad.md. The sections are in the ' + chDir + ' folder. The reference list is made from your citations when you export.\n');
    const hints = he ? t.heHints : t.enHints;
    await v.create(folder + '/Outline.md', '---\ntype: outline\n---\n\n' + names.map((n) => '## [[' + n + ']]').join('\n\n') + '\n');
    for (const [i, n] of names.entries()) {
      const fm = ['flag: draft'];
      if (hints[i]) fm.push('description: "' + hints[i].replace(/"/g, '\\"') + '"');
      if (o.target && t.share && t.share[i]) fm.push('target: ' + Math.max(100, Math.round(o.target * t.share[i] / 10000) * 100));
      if (he) fm.push('cssclasses:\n  - wr-rtl');
      await v.create(folder + '/' + chDir + '/' + n + '.md', '---\n' + fm.join('\n') + '\n---\n');
    }
    const msName = he ? 'כתב היד' : 'Manuscript';
    const ms = await v.create(folder + '/' + msName + '.md', '---\ntype: manuscript\n---\n\n' + names.map((n) => '- [[' + n + ']]').join('\n') + '\n');
    await v.create(folder + '/' + chDir + '/_order.md', '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + names.map((n) => '- ' + n + '.md').join('\n') + '\n');
    const order = [chDir, 'Outline.md', msName + '.md'];
    await v.create(folder + '/_order.md', '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + order.map((x) => '- ' + x).join('\n') + '\n');
    if (o.chapter1) await this.openManuscript(ms); else await this.openHome(folder);
    this.checkNotepadContext();
    new Notice('Project "' + o.name + '" created in ' + (base || 'the vault root') + '. Reference style: ' + ((CITE_STYLES.find((x) => x[0] === o.style) || [])[1] || o.style) + '.');
    return true;
  }
  async makeProject() {
    const f = this.contextFile();
    if (!f || !f.parent || (f.parent.isRoot && f.parent.isRoot())) { new Notice('Open a note that is inside a folder first.'); return; }
    const path = normalizePath(f.parent.path + '/_project.md');
    if (this.app.vault.getAbstractFileByPath(path)) { new Notice(f.parent.name + ' is already a project.'); return; }
    await this.app.vault.create(path, '---\ntype: project\n---\n\nThis file marks the folder as a project. Its notepad is _notepad.md.\n');
    new Notice(f.parent.name + ' is now a project with its own notepad.');
    this.checkNotepadContext();
  }

  // ---- notepad: the file ----
  async notepadFile() {
    const path = this.notepadPath();
    const found = this.app.vault.getAbstractFileByPath(path);
    if (found instanceof TFile) return found;
    const parts = path.split('/'); parts.pop();
    let dir = '';
    for (const p of parts) {
      dir = dir ? dir + '/' + p : p;
      if (!this.app.vault.getAbstractFileByPath(dir)) { try { await this.app.vault.createFolder(dir); } catch { /* exists */ } }
    }
    return await this.app.vault.create(path, serializeNotepad(parseNotepad('# Notepad\n')));
  }
  async notepadRead() { return await this.app.vault.read(await this.notepadFile()); }
  async notepadUpdate(fn) {
    const f = await this.notepadFile();
    await this.app.vault.process(f, (text) => { const m = parseNotepad(text); fn(m); return serializeNotepad(m); });
  }
  async notepadAddNote(text, comment) {
    await this.notepadUpdate((m) => { m.notes.unshift({ text, comment: comment || '', pinned: false }); });
    new Notice('Sent to Notepad (' + this.notepadLabel() + ')');
  }
  sendToNotepad(text) {
    if (this.settings.askComment) new CommentModal(this.app, text, (c) => this.notepadAddNote(text, c)).open();
    else this.notepadAddNote(text, '');
  }
  researchKey() { const pf = this.projectFolder(this.contextFile()); return pf ? pf.path : ''; }
  researchFile() {
    const path = (this.settings.research || {})[this.researchKey()];
    const f = path && this.app.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? f : null;
  }
  setResearch(f) {
    if (!this.settings.research) this.settings.research = {};
    this.settings.research[this.researchKey()] = f.path;
    this.saveSettings();
    this.notepadUIs().forEach((u) => { if (!this.settings.researchSplit) u.tab = 'note'; u.render(); });
    new Notice('Research note: ' + f.basename + '. Hover the right edge to read it.');
  }
  notepadUIs() {
    const out = [];
    for (const l of this.app.workspace.getLeavesOfType(NP_VIEW)) if (l.view && l.view.ui) out.push(l.view.ui);
    if (this.spOverlay) out.push(this.spOverlay.ui);
    return out;
  }
  reloadNotepadViews(force) { for (const ui of this.notepadUIs()) ui.reload(!!force); }

  // ---- notepad: showing it ----
  // ---- writing log ----
  logScopeFor(file) {
    const proj = this.projectFolder(file);
    return proj ? { path: normalizePath(proj.path + '/_writing-log.md'), name: proj.name } : { path: normalizePath(this.settings.logPath || 'Writing Log.md'), name: 'General' };
  }
  logTick(file, d) {
    if (!this.settings.logEnabled) return;
    if (!this.logBuf) this.logBuf = new Map();
    const now = Date.now();
    const gap = this._lastEdit ? now - this._lastEdit : 0;
    this._lastEdit = now;
    const secs = gap > 0 && gap < 60000 ? gap / 1000 : 0;   // time between edits counts, unless you paused for a minute
    const sc = this.logScopeFor(file), date = this.today(), name = String(file.basename || '').replace(/[|\n]/g, ' '), key = sc.path + '|' + date + '|' + name;
    const e = this.logBuf.get(key) || { path: sc.path, date, name, words: 0, added: 0, deleted: 0, secs: 0 };
    e.words += d; if (d > 0) e.added += d; else e.deleted -= d; e.secs += secs;
    this.logBuf.set(key, e);
    if (!this._lt) this._lt = window.setTimeout(() => { this._lt = null; this.flushLog(); }, 3000);   // saves (and refreshes the log tab) every few seconds while you type
  }
  async flushLog() {
    window.clearTimeout(this._lt); this._lt = null;
    if (!this.logBuf || !this.logBuf.size) return;
    const buf = [...this.logBuf.values()];
    this.logBuf = new Map();
    const byPath = new Map();
    for (const e of buf) { if (!byPath.has(e.path)) byPath.set(e.path, []); byPath.get(e.path).push(e); }
    for (const [path, es] of byPath) {
      try {
        const apply = (text) => {
          const rows = parseLog(text), files = parseLogFiles(text);
          for (const e of es) { const r = rows.get(e.date) || { words: 0, mins: 0, added: 0, deleted: 0 }; r.words += e.words; r.added += e.added; r.deleted += e.deleted; r.mins = Math.round((r.mins + e.secs / 60) * 10) / 10; rows.set(e.date, r); if (e.name) { const fk = e.date + '\t' + e.name, fr = files.get(fk) || { words: 0, mins: 0 }; fr.words += e.words; fr.mins = Math.round((fr.mins + e.secs / 60) * 10) / 10; files.set(fk, fr); } }
          return serializeLog(rows, files);
        };
        const f = this.app.vault.getAbstractFileByPath(path);
        if (f instanceof TFile) await this.app.vault.process(f, apply);
        else {
          const parts = path.split('/'); parts.pop();
          let dir = '';
          for (const q of parts) { dir = dir ? dir + '/' + q : q; if (!this.app.vault.getAbstractFileByPath(dir)) { try { await this.app.vault.createFolder(dir); } catch { /* exists */ } } }
          await this.app.vault.create(path, apply(''));
        }
      } catch (err) {
        console.error('Writer’s Den log', err);
        for (const e of es) { const k = e.path + '|' + e.date + '|' + (e.name || ''); const cur = this.logBuf.get(k); if (cur) { cur.words += e.words; cur.added += e.added; cur.deleted += e.deleted; cur.secs += e.secs; } else this.logBuf.set(k, e); }
      }
    }
    this.refreshLogViews();
  }
  refreshLogViews() { for (const t of [LG_VIEW, HI_VIEW]) for (const l of this.app.workspace.getLeavesOfType(t)) if (l.view && l.view.ui) l.view.ui.draw(); }
  // ---- outline owns the chapter order ----
  findOutlines(folder) {
    const out = [];
    const walk = (fo) => { for (const c of fo.children) { if (c.children) { if (!c.name.startsWith('.')) walk(c); } else if (c.extension === 'md') { const fm = (this.app.metadataCache.getFileCache(c) || {}).frontmatter; if (fm && fm.type === 'outline') out.push(c); } } };
    walk(folder);
    return out;
  }
  // The folder's order as the Shelf sees it: _order.md first, anything unlisted after.
  async folderOrder(folder) {
    const vf = (c) => !c.name.startsWith('_') && !c.name.startsWith('.') && (c.children || c.extension === 'md' || c.extension === 'canvas');
    const dir = folder.path && folder.path !== '/' ? folder.path + '/' : '';
    const of = this.app.vault.getAbstractFileByPath(dir + '_order.md');
    let order = [];
    if (of instanceof TFile) order = (await this.app.vault.read(of)).split('\n').map((l) => /^ *- (.+)$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1].trim() }));
    const idx = new Map(order.map((e, i) => [e.name, i]));
    const pos = (f) => (idx.has(f.name) ? idx.get(f.name) : 1e9);
    const items = folder.children.filter(vf).sort((a, b) => pos(a) - pos(b) || (a.children ? 0 : 1) - (b.children ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    return items.map((f) => ({ name: f.name }));
  }
  // Put the chapters the outline links to into the outline's order. Everything else keeps its place.
  // Chapter number = position in the outline, written to each linked chapter's frontmatter as `chapter`.
  async syncChapterNumbers(file) {
    if (!file) return;
    const model = parseOutline(await this.app.vault.read(file));
    const want = new Map();
    let n = 0;
    for (const a of model.acts) for (const ch of a.chapters) {
      n++;
      if (!ch.link) continue;
      const d = this.app.metadataCache.getFirstLinkpathDest(ch.link.target, file.path);
      if (d instanceof TFile && d.extension === 'md' && !want.has(d.path)) want.set(d.path, n);
    }
    for (const [path, num] of want) {
      const f = this.app.vault.getAbstractFileByPath(path);
      if (!(f instanceof TFile)) continue;
      const cur = (this.app.metadataCache.getFileCache(f) || {}).frontmatter || {};
      if (cur.chapter === num) continue;
      await this.app.fileManager.processFrontMatter(f, (fm) => { fm.chapter = num; });
    }
  }
  async syncOutlineOrder(file, force) {
    if (!file || !file.parent || (!force && !this.settings.outlineOwnsOrder)) return false;
    const model = parseOutline(await this.app.vault.read(file));
    const home = this.chaptersFolder(this.projectFolder(file)) || file.parent;
    const names = [];
    for (const a of model.acts) for (const ch of a.chapters) {
      if (!ch.link) continue;
      const d = this.app.metadataCache.getFirstLinkpathDest(ch.link.target, file.path);
      if (d && d !== file && d.parent === home && d.extension === 'md' && !names.includes(d.name)) names.push(d.name);
    }
    if (names.length < 2) return false;
    const cur = await this.folderOrder(home);
    const have = new Set(cur.map((e) => e.name));
    const fill = names.filter((n) => have.has(n)), set = new Set(fill);
    const next = cur.map((e) => ({ name: e.name }));
    let k = 0;
    next.forEach((e, i) => { if (set.has(e.name)) next[i] = { name: fill[k++] }; });
    if (JSON.stringify(next) === JSON.stringify(cur)) return false;
    const dir = home.path && home.path !== '/' ? home.path + '/' : '';
    const text = '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + next.map((e) => '- ' + e.name).join('\n') + '\n';
    const of = this.app.vault.getAbstractFileByPath(dir + '_order.md');
    if (of instanceof TFile) await this.app.vault.process(of, () => text); else await this.app.vault.create(dir + '_order.md', text);
    return true;
  }
  async createOutline(folder) {
    const home = this.chapterHome(folder);
    const order = await this.folderOrder(home);
    const dir = folder.path && folder.path !== '/' ? folder.path + '/' : '';
    const hdir = home.path && home.path !== '/' ? home.path + '/' : '';
    const names = order.map((e) => this.app.vault.getAbstractFileByPath(hdir + e.name)).filter((f) => {
      if (!(f instanceof TFile) || f.extension !== 'md') return false;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      return !(fm && ['outline', 'wiki', 'cards'].includes(fm.type));
    }).map((f) => f.basename);
    let path = dir + 'Outline.md', k = 1;
    while (this.app.vault.getAbstractFileByPath(path)) path = dir + 'Outline ' + (++k) + '.md';
    const text = '---\ntype: outline\n---\n\n# Act One\n\n' + (names.length ? names.map((n) => '## [[' + n + ']]').join('\n\n') : '## First chapter') + '\n';
    return await this.app.vault.create(path, text);
  }
  initOutline() {
    this._olT = new Map();
    this.registerEvent(this.app.vault.on('modify', (f) => {
      if (!this.settings.outlineOwnsOrder || !(f instanceof TFile) || f.extension !== 'md' || f.name.startsWith('_')) return;
      window.clearTimeout(this._olT.get(f.path));
      this._olT.set(f.path, window.setTimeout(() => {
        this._olT.delete(f.path);
        const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
        if (fm && fm.type === 'outline') this.syncOutlineOrder(f);
      }, 1200));
    }));
    this.addCommand({ id: 'outline-open', name: 'Outline: open in a tab', callback: () => this.openOutline() });
    this.addCommand({ id: 'chapters-into-folder', name: 'Move this project’s chapters into a Chapters folder', callback: () => {
      const pf = this.projectFolder(this.contextFile());
      if (!pf) { new Notice('Open a note inside a project first.'); return; }
      const cf = this.chaptersFolder(pf);
      if (cf) { new Notice('This project already keeps its chapters in ' + cf.name + '.'); return; }
      if (!this.chapterMoveCandidates(pf).length) { new Notice('No chapters at the top of this project to move.'); return; }
      new ChapterMoveModal(this, pf, null).open();
    } });
    this.addCommand({ id: 'outline-apply-order', name: 'Outline: apply its order to the chapters now', callback: async () => {
      const pf = this.projectFolder(this.contextFile());
      const o = pf ? this.findOutlines(pf)[0] : null;
      if (!o) { new Notice('No outline in this project.'); return; }
      const changed = await this.syncOutlineOrder(o, true);
      new Notice(changed ? 'Chapter order updated from the outline.' : 'The chapters already follow the outline.');
    } });
  }
  // Create a file of a New file kind (text, outline, wiki, cards, canvases) in a folder; returns it.
  async createKindFile(folder, o) {
    const v = this.app.vault;
    const dir = folder.path && folder.path !== '/' ? folder.path + '/' : '';
    const ext = o.kind === 'grid' ? 'canvas' : 'md';
    let path = dir + o.name + '.' + ext, n = 1;
    while (v.getAbstractFileByPath(path)) path = dir + o.name + ' ' + (++n) + '.' + ext;
    let f;
    if (o.kind === 'grid') f = await v.create(path, '{"nodes":[],"edges":[]}');
    else {
      const kind = KINDS.find((x) => x[0] === o.kind);
      const fm = [];
      if (o.kind !== 'text') fm.push('type: ' + o.kind);
      if (o.kind === 'wiki' && o.cat) fm.push(WK_CAT_PROP + ': ' + wkYamlValue(o.cat));
      if (o.fm) fm.push(...o.fm);
      if (o.desc) fm.push('description: "' + o.desc.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n') + '"');
      if (o.tags.length) fm.push('tags:\n' + o.tags.map((t) => '  - ' + t).join('\n'));
      const body = o.body != null ? o.body : o.kind === 'wiki' ? this.wikiTemplate(o.cat) : kind ? kind[3] : '';
      const text = (fm.length ? '---\n' + fm.join('\n') + '\n---\n\n' : '') + body;
      f = await v.create(path, text);
      // a new event entry goes on the project's timeline at once, with its date, and the note gets its timeline-id
      const linked = (o.fm || []).some((l) => /^timeline-id:/.test(l));
      if (f && o.kind === 'wiki' && o.cat === 'event' && !linked) await this.wikiLinkEvent(f, { date: o.date || null, end: o.end || undefined, summary: o.desc || '' });
    }
    return f;
  }
  // The leaf (tab) that shows this element, or null.
  leafOf(el) { let out = null; this.app.workspace.iterateAllLeaves((l) => { if (!out && l.view && l.view.containerEl && l.view.containerEl.contains(el)) out = l; }); return out; }
  // Back to the Writing Projects list: this tab becomes the list, or, if the list is already open elsewhere, go there and close this tool tab.
  backLabel(path) { return path && path !== 'all' ? path.split('/').pop() : 'Writing Projects'; }
  async goProject(leaf, path) {
    if (!path || path === 'all') return this.goProjects(leaf);
    const ws = this.app.workspace, ex = ws.getLeavesOfType(HM_VIEW)[0];
    if (ex && ex !== leaf) { await this.openHome(path); if (leaf && leaf.getRoot && leaf.getRoot() === ws.rootSplit) leaf.detach(); return; }
    const l = leaf || ws.getLeaf('tab');
    await l.setViewState({ type: HM_VIEW, active: true, state: { project: path } });
    ws.revealLeaf(l);
  }
  findManuscripts(folder) {
    const out = [];
    const walk = (fo) => { for (const c of fo.children) { if (c.children) { if (!c.name.startsWith('.')) walk(c); } else if (c.extension === 'md') { const fm = (this.app.metadataCache.getFileCache(c) || {}).frontmatter; if (fm && fm.type === 'manuscript') out.push(c); } } };
    if (folder && folder.children) walk(folder);
    return out.sort((a, b) => b.stat.mtime - a.stat.mtime);
  }
  async goProjects(leaf) {
    const ws = this.app.workspace;
    const ex = ws.getLeavesOfType(HM_VIEW)[0];
    if (ex && ex !== leaf) { await this.openHome(null); if (leaf && leaf.getRoot && leaf.getRoot() === ws.rootSplit) leaf.detach(); return; }
    const l = leaf || ws.getLeaf('tab');
    await l.setViewState({ type: HM_VIEW, active: true, state: { project: null } });
    ws.revealLeaf(l);
  }
  async openWiki(projectPath, sel) {
    const ws = this.app.workspace;
    if (!projectPath) { const pf = this.projectFolder(this.contextFile()); projectPath = pf ? pf.path : (this.allProjects()[0] || {}).path || null; }
    if (!projectPath) { new Notice('Create a project first (Writing Projects, then +).'); return; }
    let leaf = ws.getLeavesOfType(WK_VIEW)[0];
    if (!leaf) leaf = ws.getLeaf('tab');
    await leaf.setViewState({ type: WK_VIEW, active: true, state: { project: projectPath, sel: sel || null } });
    ws.revealLeaf(leaf);
  }
  // The timeline tab of a project (the current one if none is given). Returns its view.
  async openTimeline(projectPath, sel) {
    const ws = this.app.workspace;
    if (!projectPath) { const pf = this.projectFolder(this.contextFile()); projectPath = pf ? pf.path : (this.allProjects()[0] || {}).path || null; }
    if (!projectPath) { new Notice('Create a project first (Writing Projects, then +).'); return null; }
    let leaf = ws.getLeavesOfType(TL_VIEW)[0];
    if (!leaf) leaf = ws.getLeaf('tab');
    await leaf.setViewState({ type: TL_VIEW, active: true, state: { project: projectPath, sel: sel || null } });
    ws.revealLeaf(leaf);
    return leaf.view instanceof TimelineView ? leaf.view : null;
  }
  // Redraw the open Timeline tabs (after a setting changed).
  refreshTimelines() { for (const leaf of this.app.workspace.getLeavesOfType(TL_VIEW)) if (leaf.view instanceof TimelineView && leaf.view.data) leaf.view.draw(); }
  // The project's wiki entries (notes with type: wiki) with their category: [{ file, key, source }].
  wikiEntryList(projectPath) {
    const p = projectPath + '/', out = [];
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (!f.path.startsWith(p) || f.name.startsWith('_')) continue;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      if (!fm || fm.type !== 'wiki') continue;
      out.push(Object.assign({ file: f }, wkCategoryOf(fm, projectPath, f.path)));
    }
    return out;
  }
  // Wiki entries of one category (character, location, ...): [{ name, path }].
  tlWikiEntries(projectPath, cat) {
    return this.wikiEntryList(projectPath).filter((x) => x.key === cat).map((x) => ({ name: x.file.basename, path: x.file.path })).sort((a, b) => a.name.localeCompare(b.name));
  }
  // The text a new wiki note of this category starts with: the template set in the settings for it, or nothing.
  wikiTemplate(cat) { return wkTemplateText((this.settings.wiki.templates || {})[wkKey(cat || '')]); }
  wikiExtraCats(projectPath) { return ((this.settings.wiki.cats || {})[projectPath] || []).slice(); }   // categories the writer made that no entry uses yet
  async wikiAddCat(projectPath, key) { const w = this.settings.wiki; w.cats = w.cats || {}; const l = w.cats[projectPath] = w.cats[projectPath] || []; if (!l.includes(key)) l.push(key); await this.saveSettings(); }
  async wikiDropCat(projectPath, key) { const w = this.settings.wiki; if (w.cats && w.cats[projectPath]) { w.cats[projectPath] = w.cats[projectPath].filter((k) => k !== key); await this.saveSettings(); } }
  wikiCatOptions(projectPath) { return wkOptions(this.wikiEntryList(projectPath).map((x) => x.key).concat(this.wikiExtraCats(projectPath))); }
  wikiMigrationPlan(projectPath) { return wkPlan(this.wikiEntryList(projectPath)); }
  // Writes the category of each planned entry into its properties (never over one that has it). Returns what undo needs.
  async wikiApplyPlan(plan) {
    const done = [];
    for (const { file, key } of plan) {
      let wrote = false;
      await this.app.fileManager.processFrontMatter(file, (fm) => { if (!Object.prototype.hasOwnProperty.call(fm, WK_CAT_PROP)) { fm[WK_CAT_PROP] = key; wrote = true; } });
      if (wrote) done.push({ path: file.path, key });
    }
    return done;
  }
  async wikiUndoPlan(done) {
    let n = 0;
    for (const { path, key } of done) {
      const f = this.app.vault.getAbstractFileByPath(path);
      if (!(f instanceof TFile)) continue;
      await this.app.fileManager.processFrontMatter(f, (fm) => { if (fm[WK_CAT_PROP] === key) { delete fm[WK_CAT_PROP]; n++; } });
    }
    return n;
  }
  // A new wiki entry: asks for its name and category, then makes the note in the project's Wiki folder (or the folder an older wiki kept that category in).
  newWikiEntry(projectPath, cat, done) {
    const v = this.app.vault, root = projectPath + '/Wiki';
    const place = (key) => this.wikiFolderFor(projectPath, key);
    new NewFileModal(this.app, { path: root }, async (o) => {
      if (!v.getAbstractFileByPath(root)) await v.createFolder(root);
      const f = await this.createKindFile(v.getAbstractFileByPath(place(o.cat)), o);
      if (f && o.kind === 'wiki' && o.cat === 'character') await this.wikiAddNameAliases(f, 'character');
      if (done) await done(f);
    }, 'wiki', true, { cats: this.wikiCatOptions(projectPath), cat: cat || '', where: place }).open();
  }
  // Names and aliases (lower case) of the project's wiki entries other than this one.
  wikiTakenNames(projectPath, exceptPath) {
    const out = new Set();
    for (const x of this.wikiEntryList(projectPath)) if (x.file.path !== exceptPath) for (const n of this.wikiNamesOf(x.file)) out.add(n.toLowerCase());
    return out;
  }
  // A character's first and last names go into its aliases (kept apart from other entries' names). cat: the category when the
  // note was only just made and the cache has not caught up. Returns the aliases added.
  async wikiAddNameAliases(f, cat) {
    if (this.settings.wiki.nameAliases === false || !(f instanceof TFile) || f.extension !== 'md') return [];
    const pf = this.projectFolder(f);
    if (!pf) return [];
    const fm0 = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
    if (!cat && (!fm0 || fm0.type !== 'wiki')) return [];
    const taken = this.wikiTakenNames(pf.path, f.path), added = [];
    await this.app.fileManager.processFrontMatter(f, (fm) => {
      if (cat ? false : fm.type !== 'wiki') return;
      if ((cat || wkCategoryOf(fm, pf.path, f.path).key) !== 'character') return;
      let have = fm.aliases || fm.alias || [];
      if (typeof have === 'string') have = have.split(',');
      have = have.map((x) => String(x).trim()).filter(Boolean);
      const add = wkAliasesToAdd(f.basename, have, taken);
      if (!add.length) return;
      fm.aliases = have.concat(add); delete fm.alias; added.push(...add);
    });
    return added;
  }
  // A wiki note renamed anywhere (the Wiki tab, the file explorer): a character's new name gives new aliases.
  wikiOnRename(f, oldPath) {
    if (!(f instanceof TFile) || f.extension !== 'md' || this.settings.wiki.nameAliases === false || f.basename === oldPath.split('/').pop().replace(/\.md$/, '')) return;
    const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
    if (fm && fm.type === 'wiki') this.wikiAddNameAliases(f).catch((e) => console.error('Writer’s Den name aliases', e));
  }
  // The command and the Wiki tab's menu: every character of the project gets its name parts as aliases.
  async wikiAddNameAliasesAll(projectPath) {
    let notes = 0, aliases = 0;
    for (const x of this.wikiEntryList(projectPath)) {
      if (x.key !== 'character') continue;
      const added = await this.wikiAddNameAliases(x.file, 'character');
      if (added.length) { notes++; aliases += added.length; }
    }
    new Notice(aliases ? 'Added ' + aliases + (aliases === 1 ? ' alias' : ' aliases') + ' to ' + notes + (notes === 1 ? ' character.' : ' characters.') : 'Every character already has its name parts as aliases (or they would clash with another entry).');
    return aliases;
  }
  // The folder a new entry of this category goes in: a folder an older wiki kept that category in, else the project's Wiki folder.
  wikiFolderFor(projectPath, key) {
    const root = projectPath + '/Wiki', rf = this.app.vault.getAbstractFileByPath(root);
    if (key && rf && rf.children) for (const ch of rf.children) if (ch.children && !ch.name.startsWith('_') && !ch.name.startsWith('.') && wkKey(ch.name) === key) return ch.path;
    return root;
  }
  // Makes a wiki note: o = { cat, name, desc, fm: [extra property lines], body }. Returns the file.
  // What the Wiki tab suggests: names the chapters use that have no entry, and the timeline's characters and locations with none.
  // { text: [{ name, count }], timeline: { character: [{ id, name }], location: [{ id, name }] } }; the hidden ones are left out.
  async wikiHints(projectPath) {
    const none = { text: [], timeline: { character: [], location: [] } };
    if (this.settings.wiki.hints === false) return none;
    const entries = this.wikiEntryList(projectPath), names = new Set();
    for (const x of entries) for (const n of this.wikiNamesOf(x.file)) names.add(n.toLowerCase());
    const hidden = new Set(((this.settings.wiki.ignored || {})[projectPath] || []).map((x) => String(x).toLowerCase()));
    const chapters = this.projectChapters(projectPath).filter((f) => f.stat && f.stat.size < 3e6);
    const sig = chapters.map((f) => f.path + ':' + f.stat.mtime + ':' + f.stat.size).join('|') + '#' + [...names].sort().join(',') + '#' + [...hidden].sort().join(',');
    this._hints = this._hints || new Map();
    let hit = this._hints.get(projectPath);
    if (!hit || hit.sig !== sig) {
      const texts = [];
      for (const f of chapters) { try { texts.push((await this.app.vault.cachedRead(f)).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')); } catch { /* skip */ } }
      hit = { sig, text: wkFindNames(texts, names).filter((x) => !hidden.has(x.name.toLowerCase())) };
      this._hints.set(projectPath, hit);
    }
    const res = { text: hit.text.slice(), timeline: { character: [], location: [] } };
    const fo = this.app.vault.getAbstractFileByPath(projectPath);
    if (fo && fo.children && fo.children.some((c) => c.name === TL_FILE)) {
      const r = await this.readTimeline(fo);
      if (r.data && !r.error) {
        const open = (x) => x.name && !names.has(String(x.name).toLowerCase()) && !hidden.has(String(x.name).toLowerCase()) && !(x.note && this.app.vault.getAbstractFileByPath(x.note));
        res.timeline.character = r.data.characters.filter(open).map((x) => ({ id: x.id, name: x.name }));
        res.timeline.location = r.data.locations.filter(open).map((x) => ({ id: x.id, name: x.name }));
        const tl = new Set([...res.timeline.character, ...res.timeline.location].map((x) => x.name.toLowerCase()));
        res.text = res.text.filter((x) => !tl.has(x.name.toLowerCase()));
      }
    }
    return res;
  }
  async wikiHideHint(projectPath, name) {
    const w = this.settings.wiki; w.ignored = w.ignored || {};
    const list = w.ignored[projectPath] = w.ignored[projectPath] || [];
    if (!list.some((x) => x.toLowerCase() === name.toLowerCase())) list.push(name);
    await this.saveSettings();
  }
  // Links a timeline character or location to the wiki note just made for it.
  async tlAttachNote(projectPath, kind, id, path) {
    return this.tlEdit(projectPath, (d) => { const x = (kind === 'location' ? d.locations : d.characters).find((y) => y.id === id); if (!x || x.note === path) return false; x.note = path; return true; });
  }
  async createWikiNote(projectPath, o) {
    const v = this.app.vault, root = projectPath + '/Wiki';
    if (!v.getAbstractFileByPath(root)) await v.createFolder(root);
    const f = await this.createKindFile(v.getAbstractFileByPath(this.wikiFolderFor(projectPath, o.cat)), Object.assign({ kind: 'wiki', desc: '', tags: [] }, o));
    if (f && o.cat === 'character') await this.wikiAddNameAliases(f, 'character');
    return f;
  }
  async openWikiNote(f) {
    const leaf = this.app.workspace.getLeaf('tab');
    await leaf.openFile(f);
    if (leaf.view instanceof MarkdownView) this.addToDen(leaf);
  }
  async wikiCategoriesFromFolders() {
    const pf = this.projectFolder(this.contextFile()), path = pf ? pf.path : (this.allProjects()[0] || {}).path || null;
    if (!path) { new Notice('Open a note inside a project first.'); return; }
    new WikiCategoryModal(this, path, () => { for (const l of this.app.workspace.getLeavesOfType(WK_VIEW)) if (l.view instanceof WikiView) l.view.draw(); }).open();
  }
  async openHome(projectPath) {
    const ws = this.app.workspace;
    if (projectPath === undefined) { const pf = this.projectFolder(this.contextFile()); projectPath = pf ? pf.path : null; }
    let leaf = ws.getLeavesOfType(HM_VIEW)[0];
    if (!leaf) leaf = ws.getLeaf('tab');
    await leaf.setViewState({ type: HM_VIEW, active: true, state: { project: projectPath } });
    ws.revealLeaf(leaf);
  }
  // Notes of type outline / cards / manuscript always open in their formatted view, whichever way they are opened
  async openRaw(file) {
    this.allowRaw.add(file.path);
    await this.app.workspace.getLeaf('tab').openFile(file);
    window.setTimeout(() => this.allowRaw.delete(file.path), 2000);
  }
  async routeFormatted(file) {
    if (this.allowRaw.has(file.path)) return;
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || view.file !== file) return;
    const text = await this.app.vault.cachedRead(file);
    const m = /^---\n([\s\S]*?)\n---/.exec(text), t = m && /^type:\s*["']?(\w+)/m.exec(m[1]);
    const type = t && t[1], leaf = view.leaf;
    if (type === 'cards') await leaf.setViewState({ type: CS_VIEW, state: { file: file.path }, active: true });
    else if (type === 'manuscript' && text.replace(MS_FM, '').split('\n').every((l) => !l.trim() || MS_LINK.test(l))) await leaf.setViewState({ type: MS_VIEW, state: { file: file.path }, active: true });
    else if (type === 'outline') {
      await leaf.setViewState({ type: OL_VIEW, active: true });
      const ui = leaf.view && leaf.view.ui;
      if (ui) { ui.manual = true; ui.scope = file.parent.path; ui.filePath = file.path; await ui.draw(); }
    }
  }
  async openManuscript(file) {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(MS_VIEW).find((l) => l.view && l.view.filePath === file.path);
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.setViewState({ type: MS_VIEW, state: { file: file.path }, active: true }); }
    ws.revealLeaf(leaf);
  }
  async openCardstack(file) {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(CS_VIEW).find((l) => l.view && l.view.filePath === file.path);
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.setViewState({ type: CS_VIEW, state: { file: file.path }, active: true }); }
    ws.revealLeaf(leaf);
  }
  async openOutline(file) {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(OL_VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.setViewState({ type: OL_VIEW, active: true }); }
    ws.revealLeaf(leaf);
    const ui = leaf.view && leaf.view.ui;
    if (file && ui) { ui.manual = true; ui.scope = file.parent.path; ui.filePath = file.path; await ui.draw(); }
  }
  // ---- prose check ----
  proseExtension() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- CodeMirror view classes need the plugin
    const plugin = this;
    return ViewPlugin.fromClass(class {
      constructor(view) { this.v = -1; this.decorations = this.build(view); }
      update(u) { if (u.docChanged || u.viewportChanged || this.v !== plugin.proseVersion) this.decorations = this.build(u.view); }
      build(view) {
        this.v = plugin.proseVersion;
        const ps = plugin.settings.prose;
        if (!ps || !ps.on) return Decoration.none;
        const doc = view.state.doc, out = [];
        let fmEnd = 0;
        if (doc.line(1).text === '---') for (let i = 2; i <= Math.min(doc.lines, 80); i++) if (doc.line(i).text === '---') { fmEnd = i; break; }
        for (const { from, to } of view.visibleRanges) {
          let pos = from;
          while (pos <= to) {
            const line = doc.lineAt(pos);
            if (line.number > fmEnd && line.length) proseLine(line.text, line.from, ps, out);
            pos = line.to + 1;
          }
        }
        return Decoration.set(out.filter((r) => r.to > r.from).map((r) => Decoration.mark({ class: r.cls }).range(r.from, r.to)), true);
      }
    }, { decorations: (v) => v.decorations });
  }
  refreshProse() {
    this.proseVersion = (this.proseVersion || 0) + 1;
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      const cm = leaf.view && leaf.view.editor && leaf.view.editor.cm;
      if (cm) { try { cm.dispatch({}); } catch { /* ignore */ } }
    }
    this.scheduleProseStats(0);
    this.updateStatus();
  }
  async toggleProse() {
    this.settings.prose.on = !this.settings.prose.on;
    const first = this.settings.prose.on && !this.settings.prose.seen;
    if (first) this.settings.prose.seen = true;
    await this.saveSettings();
    this.refreshProse();
    if (first) new ProseLegend(this.app).open();
  }
  scheduleProseStats(ms) {
    window.clearTimeout(this._prT);
    this._prT = window.setTimeout(() => {
      const ps = this.settings.prose;
      if (!ps.on) { this.proseInfo = null; this.updateStatus(); return; }
      const v = this.app.workspace.getActiveViewOfType(MarkdownView);
      this.proseInfo = v && v.editor ? proseStats(v.editor.getValue(), ps) : null;
      this.updateStatus();
    }, ms === undefined ? 700 : ms);
  }
  proseChipText() {
    const ps = this.settings.prose;
    if (!ps.on) return 'Prose';
    const i = this.proseInfo;
    if (!i) return 'Prose';
    const g = i.grade === null ? Math.round(i.avg) + ' w/sentence' : 'grade ' + Math.round(i.grade);
    return 'Prose · ' + g + (i.long ? ' · ' + i.long + ' long' : '');
  }
  // ---- wiki underline ----
  wikiNamesOf(file) {
    const fm = (this.app.metadataCache.getFileCache(file) || {}).frontmatter || {};
    let al = fm.aliases || fm.alias || [];
    if (typeof al === 'string') al = al.split(',');
    return [file.basename].concat(al.map((x) => String(x).trim())).filter((x) => x.length >= 2);
  }
  // The wiki pages that apply to a note: those in its project, or in the whole vault if it has none.
  wikiFor(file) {
    const proj = file ? this.projectFolder(file) : null, key = proj ? proj.path : '';
    this._wk = this._wk || new Map();
    const hit = this._wk.get(key);
    if (hit && hit.ver === this.wikiVer) return hit;
    const byName = new Map(), names = [];
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (proj && !f.path.startsWith(proj.path + '/')) continue;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      if (!fm || fm.type !== 'wiki' || fm.detect === false) continue;
      for (const n of this.wikiNamesOf(f)) { if (!byName.has(n.toLowerCase())) { byName.set(n.toLowerCase(), f); names.push(n); } }
    }
    const memo = new Map(), val = { ver: this.wikiVer, byName, regs: names.length ? wikiRegexes(names) : [], colorOf: (f) => { if (!memo.has(f.path)) memo.set(f.path, this.wikiColorOf(f, proj ? proj.path : '')); return memo.get(f.path); } };
    this._wk.set(key, val);
    return val;
  }
  // The color a wiki name is underlined in, or null for the usual accent. Setting "Underline color": one / category / timeline.
  wikiColorOf(f, projectPath) {
    const mode = this.settings.wiki.underline;
    if (mode !== 'category' && mode !== 'timeline') return null;
    const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter || {}, cat = wkCategoryOf(fm, projectPath, f.path).key;
    if (mode === 'category') return wkCatColor(cat);
    const data = this._tlData && this._tlData.get(projectPath), kind = cat === 'character' ? 'char' : cat === 'location' ? 'location' : null;
    if (!data || !kind) return null;
    const list = kind === 'char' ? data.characters : data.locations, names = new Set(this.wikiNamesOf(f).map((n) => n.toLowerCase()));
    const hit = list.find((x) => x.note === f.path) || list.find((x) => x.name && names.has(String(x.name).toLowerCase()));
    return hit ? tlColorOf(data, kind, hit.id) : null;
  }
  // ---- hover preview: rest the mouse on an underlined wiki name to see its entry in a small card ----
  initWikiHover() {
    const over = (e) => {
      if (this.settings.wiki.hover === false) return;
      const t = e.target, el = t && t.closest ? t.closest('.wr-wiki') : null;
      if (el) {
        window.clearTimeout(this._whHide);
        if (this._whFor === el) return;
        window.clearTimeout(this._whT);
        this._whT = window.setTimeout(() => this.showWikiCard(el), 350);
        return;
      }
      if (t && t.closest && t.closest('.wr-wiki-card')) { window.clearTimeout(this._whHide); return; }
      window.clearTimeout(this._whT);
      if (this._whCard) { window.clearTimeout(this._whHide); this._whHide = window.setTimeout(() => this.hideWikiCard(), 250); }
    };
    this.registerDomEvent(document, 'mouseover', over);
    this.registerDomEvent(document, 'keydown', (e) => { if (e.key === 'Escape') this.hideWikiCard(); });
    this.registerDomEvent(document, 'scroll', (e) => { if (!(e.target && e.target.closest && e.target.closest('.wr-wiki-card'))) this.hideWikiCard(); }, true);
    this.addCommand({ id: 'wiki-hover-toggle', name: 'Wiki hover preview: on/off', callback: async () => {
      this.settings.wiki.hover = this.settings.wiki.hover === false;
      await this.saveSettings();
      if (this.settings.wiki.hover === false) this.hideWikiCard();
      new Notice('Wiki hover preview ' + (this.settings.wiki.hover === false ? 'off' : 'on'));
    } });
  }
  async showWikiCard(el) {
    const f = this.app.vault.getAbstractFileByPath(el.getAttribute('data-wiki'));
    if (!(f instanceof TFile) || !el.isConnected) return;
    this.hideWikiCard();
    this._whFor = el;
    const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter || {};
    const card = document.body.createDiv({ cls: 'wr-wiki-card' });
    this._whCard = card;
    const head = card.createDiv({ cls: 'wr-wiki-card-head' });
    const title = head.createDiv({ cls: 'wr-wiki-card-title', text: f.basename }); title.setAttribute('dir', 'auto');
    title.addEventListener('click', () => { this.hideWikiCard(); this.app.workspace.getLeaf('tab').openFile(f); });
    let al = fm.aliases || fm.alias || []; if (typeof al === 'string') al = al.split(',');
    al = al.map((x) => String(x).trim()).filter(Boolean);
    if (al.length) card.createDiv({ cls: 'wr-wiki-card-sub', text: 'Also: ' + al.join(', ') }).setAttribute('dir', 'auto');
    if (fm.description) card.createDiv({ cls: 'wr-wiki-card-desc', text: String(fm.description) }).setAttribute('dir', 'auto');
    const skip = new Set(['type', 'aliases', 'alias', 'tags', 'description', 'cssclasses', 'detect', 'flag', 'target', 'favorite', 'created']);
    const facts = Object.keys(fm).filter((k) => !skip.has(k) && ['string', 'number', 'boolean'].includes(typeof fm[k]));
    if (facts.length) {
      const fb = card.createDiv({ cls: 'wr-wiki-card-facts' });
      for (const k of facts) { const r = fb.createDiv(); r.createSpan({ cls: 'wr-wiki-card-k', text: k + ': ' }); r.createSpan({ text: String(fm[k]) }).setAttribute('dir', 'auto'); }
    }
    let raw = '';
    try { raw = await this.app.vault.cachedRead(f); } catch { /* ignore */ }
    if (this._whCard !== card) return;
    const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    if (body) {
      const box = card.createDiv({ cls: 'wr-wiki-card-body markdown-rendered' });
      this._whComp = new Component(); this._whComp.load();
      try { await MarkdownRenderer.render(this.app, body.slice(0, 1500), box, f.path, this._whComp); } catch { box.setText(body.slice(0, 600)); }
      if (this._whCard !== card) return;
    }
    card.createDiv({ cls: 'wr-wiki-card-foot', text: 'Cmd/Ctrl+click the name to open' });
    const r = el.getBoundingClientRect(), cw = Math.min(card.offsetWidth || 380, window.innerWidth - 16), ch = card.offsetHeight;
    let left = Math.max(8, Math.min(r.left, window.innerWidth - cw - 8));
    let top = r.bottom + 6;
    if (top + ch > window.innerHeight - 8) top = Math.max(8, r.top - ch - 6);
    card.style.left = left + 'px'; card.style.top = top + 'px';
    card.addClass('is-shown');
  }
  hideWikiCard() {
    window.clearTimeout(this._whT); window.clearTimeout(this._whHide);
    this._whFor = null;
    if (this._whCard) { this._whCard.remove(); this._whCard = null; }
    if (this._whComp) { try { this._whComp.unload(); } catch { /* ignore */ } this._whComp = null; }
  }
  wikiExtension() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- CodeMirror view classes need the plugin
    const plugin = this;
    const fileOf = (view) => { try { const i = view.state.field(editorInfoField, false); if (i && i.file) return i.file; } catch { /* fall through */ } return plugin.app.workspace.getActiveFile(); };
    const pl = ViewPlugin.fromClass(class {
      constructor(view) { this.v = -1; this.decorations = this.build(view); }
      update(u) { if (u.docChanged || u.viewportChanged || this.v !== plugin.wikiVersionSeen()) this.decorations = this.build(u.view); }
      build(view) {
        this.v = plugin.wikiVersionSeen();
        if (!plugin.settings.wiki.on) return Decoration.none;
        const file = fileOf(view);
        if (!file) return Decoration.none;
        const w = plugin.wikiFor(file);
        if (!w.regs.length) return Decoration.none;
        const doc = view.state.doc, out = [];
        let fmEnd = 0;
        if (doc.line(1).text === '---') for (let i = 2; i <= Math.min(doc.lines, 80); i++) if (doc.line(i).text === '---') { fmEnd = i; break; }
        for (const { from, to } of view.visibleRanges) {
          let pos = from;
          while (pos <= to) {
            const line = doc.lineAt(pos);
            if (line.number > fmEnd && line.length) {
              for (const [a, b, txt] of wikiMatches(line.text, w.regs)) {
                const target = w.byName.get(txt.toLowerCase());
                if (!target || target === file) continue;
                const col = w.colorOf(target);
                out.push(Decoration.mark(col ? { class: 'wr-wiki is-colored', attributes: { 'data-wiki': target.path, style: '--wr-wiki-c: ' + col } } : { class: 'wr-wiki', attributes: { 'data-wiki': target.path } }).range(line.from + a, line.from + b));
              }
            }
            pos = line.to + 1;
          }
        }
        return Decoration.set(out, true);
      }
    }, { decorations: (v) => v.decorations });
    const click = EditorView.domEventHandlers({
      mousedown(e) {
        if (!(e.metaKey || e.ctrlKey)) return false;
        const el = e.target && e.target.closest ? e.target.closest('.wr-wiki') : null;
        if (!el) return false;
        const f = plugin.app.vault.getAbstractFileByPath(el.getAttribute('data-wiki'));
        if (!(f instanceof TFile)) return false;
        e.preventDefault();
        plugin.app.workspace.getLeaf('tab').openFile(f);
        return true;
      },
    });
    return [pl, click];
  }
  wikiVersionSeen() { return (this.wikiVer || 0) * 1000 + (this.settings.wiki.on ? 1 : 0) + (this._wikiTick || 0) * 2; }
  refreshWiki() {
    this._wikiTick = (this._wikiTick || 0) + 1;
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      const cm = leaf.view && leaf.view.editor && leaf.view.editor.cm;
      if (cm) { try { cm.dispatch({}); } catch { /* ignore */ } }
    }
  }
  initWiki() {
    this.initWikiHover();
    this.wikiVer = 0;
    let t = null;
    const bump = () => { window.clearTimeout(t); t = window.setTimeout(() => { this.wikiVer++; this.refreshWiki(); }, 600); };
    this.registerEvent(this.app.metadataCache.on('changed', (f) => { const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter; if ((fm && fm.type === 'wiki') || (this._wkTypes && this._wkTypes.has(f.path))) bump(); this._wkTypes = this._wkTypes || new Set(); if (fm && fm.type === 'wiki') this._wkTypes.add(f.path); else this._wkTypes.delete(f.path); }));
    this.registerEvent(this.app.vault.on('rename', bump));
    this.registerEvent(this.app.vault.on('delete', bump));
    this.registerEvent(this.app.metadataCache.on('resolved', () => { if (!this._wkFirst) { this._wkFirst = true; bump(); } }));
    this.addCommand({ id: 'wiki-toggle', name: 'Wiki underline: on/off', callback: async () => { this.settings.wiki.on = !this.settings.wiki.on; await this.saveSettings(); this.refreshWiki(); new Notice('Wiki underline ' + (this.settings.wiki.on ? 'on' : 'off')); } });
    this.addCommand({ id: 'wiki-mentions', name: 'Wiki: where does this page appear?', callback: () => {
      const f = this.app.workspace.getActiveFile();
      const fm = f ? (this.app.metadataCache.getFileCache(f) || {}).frontmatter : null;
      if (!f || !fm || fm.type !== 'wiki') { new Notice('Open a wiki page (a note with type: wiki) first.'); return; }
      new WikiMentions(this.app, this, f).open();
    } });
  }
  // ---- citations (Zotero): pick a source, insert [@key], colour the tags, show a card on hover ----
  initCite() {
    this.zot = { items: [], file: [], byKey: new Map(), ver: {}, when: 0, loaded: false, fmt: new Map() };
    this._citeTick = 0;
    this.registerEditorExtension(this.citeExtension());
    this.registerMarkdownPostProcessor((el, ctx) => this.citeReadingView(el, ctx));
    this.initCiteHover();
    this.addCommand({ id: 'cite-insert', name: 'Insert citation', callback: () => this.openCite() });
    this.addCommand({ id: 'cite-insert-narrative', name: 'Insert citation with the author in the sentence: Smith (2020)', callback: () => this.openCite(null, true) });
    this.addCommand({ id: 'cite-style', name: 'Citations: reference style for this project (APA, MLA, Chicago…)', callback: () => this.citeAskStyle(this.app.workspace.getActiveFile()) });
    this.addCommand({ id: 'cite-refresh', name: 'Citations: reload the sources', callback: () => this.citeReload() });
    this.addCommand({ id: 'cite-colour-toggle', name: 'Citations: colour and hover card on/off', callback: async () => {
      this.settings.cite.on = !this.settings.cite.on; await this.saveSettings(); this.refreshCite(); this.updateStatus();
      new Notice('Citations ' + (this.settings.cite.on ? 'on' : 'off'));
    } });
    // The reference file is read again whenever it changes (e.g. Mendeley or JabRef exporting it again).
    this.registerEvent(this.app.vault.on('modify', (f) => {
      if (!this.settings.cite.file || f.path !== normalizePath(this.settings.cite.file)) return;
      window.clearTimeout(this._rfT);
      this._rfT = window.setTimeout(() => { void this.refLoad(); }, 800);
    }));
    this.app.workspace.onLayoutReady(() => { void this.zotLoadCache().then(() => this.refLoad()); });
  }
  // Where sources come from (Settings, Citations): 'zotero', 'file' or 'both'. Before it was chosen: the file if one is set.
  citeSrc() { const c = this.settings.cite; return ['zotero', 'file', 'both'].includes(c.source) ? c.source : c.file ? 'file' : 'zotero'; }
  citeUsesZotero() { return this.citeSrc() !== 'file'; }
  citeUsesFile() { return this.citeSrc() !== 'zotero'; }
  // Every source in use: Zotero's first, then the reference file's.
  citeAll() { return (this.citeUsesZotero() ? this.zot.items : []).concat(this.citeUsesFile() ? this.zot.file : []); }
  // Read the sources again (Zotero, the reference file, or both) and say how many there are.
  async citeReload(quiet) {
    const bits = [];
    let ok = true;
    if (this.citeUsesZotero()) {
      if (!quiet) new Notice('Reading your Zotero library…');
      const r = await this.zotSync(true);
      if (r.ok) bits.push('Zotero library: ' + this.zot.items.length + ' sources.'); else { ok = false; bits.push(this.zotErrorText(r.error)); }
    }
    if (this.citeUsesFile()) {
      const r = await this.refLoad();
      if (!r.ok) { ok = false; bits.push(r.error); }
      else bits.push(r.n ? 'Reference file: ' + r.n + ' sources.' : 'No reference file is chosen yet (Settings, Citations).');
    }
    this.zotIndex();
    if (!quiet) new Notice(bits.join(' '), ok ? 5000 : 10000);
    return { ok, text: bits.join(' ') };
  }
  // Read the reference file set in Settings (in the vault). Returns { ok, n } or { ok: false, error }.
  async refLoad() {
    const path = String(this.settings.cite.file || '').trim();
    let res;
    if (!path) { this.zot.file = []; res = { ok: true, n: 0 }; }
    else {
      try {
        const ad = this.app.vault.adapter, p = normalizePath(path);
        if (!(await ad.exists(p))) throw new Error('The reference file was not found: ' + p);
        this.zot.file = refParse(p, await ad.read(p));
        res = { ok: true, n: this.zot.file.length };
      } catch (e) {
        this.zot.file = [];
        res = { ok: false, error: /^(The reference|Not a )/.test(String(e.message)) ? e.message : 'The reference file could not be read (' + String(e.message || e) + ').' };
      }
    }
    this.zotIndex();
    return res;
  }
  zotCachePath() { return normalizePath((this.manifest.dir || this.app.vault.configDir + '/plugins/' + this.manifest.id) + '/zotero-library.json'); }
  async zotLoadCache() {
    try {
      const ad = this.app.vault.adapter, p = this.zotCachePath();
      if (await ad.exists(p)) { const j = JSON.parse(await ad.read(p)); this.zot.items = j.items || []; this.zot.ver = j.ver || {}; this.zot.when = j.when || 0; this.zot.fmt = new Map(Object.entries(j.fmt || {})); }
    } catch (e) { console.warn('Writer’s Den: Zotero cache unreadable', e); }
    this.zotIndex();
  }
  async zotSaveCache() {
    try { await this.app.vault.adapter.write(this.zotCachePath(), JSON.stringify({ when: this.zot.when, ver: this.zot.ver, items: this.zot.items, fmt: Object.fromEntries(this.zot.fmt) })); } catch (e) { console.warn('Writer’s Den: Zotero cache not saved', e); }
  }
  zotIndex() {
    const by = new Map();
    const all = this.citeAll();
    for (const it of all) if (it.ck && !by.has(it.ck)) by.set(it.ck, it);
    const own = this.settings.cite.keys || {};
    for (const key of Object.keys(own)) {
      if (by.has(key)) continue;
      const it = this.zot.items.find((x) => x.lib + ':' + x.k === own[key]);
      if (it) by.set(key, it);
    }
    this.zot.byKey = by;
    this.zot.loaded = all.length > 0;
    this.refreshCite();
  }
  citeItem(key) { return this.zot.byKey.get(key) || null; }
  citeKeyOf(it) {
    if (it.ck) return it.ck;
    const own = this.settings.cite.keys || {}, id = it.lib + ':' + it.k;
    return Object.keys(own).find((k) => own[k] === id) || '';
  }
  zotBase() { return String(this.settings.cite.url || 'http://127.0.0.1:23119').trim().replace(/\/+$/, '') + '/api/'; }
  async zotGet(path) {
    let r;
    try { r = await requestUrl({ url: this.zotBase() + path, method: 'GET', headers: { 'Zotero-API-Version': '3', 'Zotero-Allowed-Request': '1' }, throw: false }); } catch { throw new Error('offline'); }
    if (r.status === 403) throw new Error('blocked');
    if (r.status === 404 && /^users\/0\/items/.test(path)) throw new Error('no-api');
    if (r.status !== 200) throw new Error('HTTP ' + r.status);
    const hd = {}; for (const k of Object.keys(r.headers || {})) hd[k.toLowerCase()] = r.headers[k];
    return { json: () => r.json, text: r.text, h: hd };
  }
  zotErrorText(err) {
    const m = String(err && err.message || err);
    if (m === 'offline') return 'Could not reach Zotero. Is Zotero open? (Zotero 7 or later.)';
    if (m === 'blocked' || m === 'no-api') return 'Zotero is open but does not share its library yet. In Zotero: Settings, Advanced, tick “Allow other applications on this computer to communicate with Zotero”.';
    return 'Zotero: ' + m;
  }
  // Read the library (only what changed since last time, unless full). Personal library and group libraries.
  zotSync(full) {
    if (this._zs) return this._zs;
    this._zs = (async () => {
      try {
        const libs = ['users/0'];
        try { const g = (await this.zotGet('users/0/groups?format=json&limit=100')).json(); for (const x of g || []) if (x && x.id) libs.push('groups/' + x.id); } catch (e) { if (String(e.message) === 'offline') throw e; }
        const map = new Map();
        for (const it of this.zot.items) if (!full && libs.includes(it.lib)) map.set(it.lib + ':' + it.k, it);
        const ver = {};
        for (const lib of libs) {
          const since = full ? 0 : (this.zot.ver[lib] || 0);
          for (let start = 0; ; start += 100) {
            const r = await this.zotGet(lib + '/items/top?format=json&limit=100&start=' + start + (since ? '&since=' + since : ''));
            const arr = r.json() || [];
            if (r.h['last-modified-version']) ver[lib] = Number(r.h['last-modified-version']) || 0;
            for (const raw of arr) {
              const it = zotCompact(raw);
              if (!it.k || ['attachment', 'note', 'annotation'].includes(it.ty)) continue;
              if (raw.data && raw.data.deleted) { map.delete(lib + ':' + it.k); continue; }
              map.set(lib + ':' + it.k, it);
            }
            const total = Number(r.h['total-results']);
            if (arr.length < 100 || (total && start + 100 >= total)) break;
          }
          if (since) {
            try { const d = (await this.zotGet(lib + '/deleted?since=' + since)).json(); for (const k of (d && d.items) || []) map.delete(lib + ':' + k); } catch { /* older Zotero: deletions show on a full reload */ }
          }
        }
        if (full) this.zot.fmt = new Map();
        else for (const it of map.values()) if (!this.zot.items.includes(it)) for (const k of Array.from(this.zot.fmt.keys())) if (k.endsWith('|' + it.lib + ':' + it.k)) this.zot.fmt.delete(k);
        if (this._cfFail) this._cfFail.clear();
        this.zot.items = Array.from(map.values());
        this.zot.ver = ver; this.zot.when = Date.now();
        this.zotIndex();
        await this.zotSaveCache();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e };
      } finally { this._zs = null; }
    })();
    return this._zs;
  }
  // Where the citation goes: the editor of the note you are in, or the chapter box you last typed in on a Manuscript page.
  citeTarget(editor) {
    if (editor) return { editor };
    const ms = this.app.workspace.getActiveViewOfType(ManuscriptView);
    if (ms && ms.lastTa && ms.lastTa.isConnected) return { ta: ms.lastTa };
    const v = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (v && v.editor) return { editor: v.editor };
    return null;
  }
  async openCite(editor, narrative) {
    const target = this.citeTarget(editor);
    if (!target) { new Notice('Put the cursor in a note first, where the citation should go.'); return; }
    if (!this.zot.loaded) {
      if (!this.citeUsesZotero()) { new Notice('No sources yet. Choose your reference file (.bib, .json or .ris) in Settings, Citations.', 10000); return; }
      new Notice('Reading your Zotero library…');
      const r = await this.zotSync(true);
      if (!r.ok) { new Notice(this.zotErrorText(r.error) + ' (No Zotero? In Settings, Citations, set “Sources” to a reference file from Mendeley, EndNote or JabRef.)', 12000); return; }
      if (!this.citeAll().length) { new Notice('Your Zotero library is empty.'); return; }
    } else if (this.citeUsesZotero() && this.zot.items.length && Date.now() - this.zot.when > 60 * 1000) {
      void this.zotSync(false);
    }
    const msv = target.ta ? this.app.workspace.getActiveViewOfType(ManuscriptView) : null;
    const file = msv && msv.file ? msv.file : this.app.workspace.getActiveFile(), pf = this.citeProjectFile(file);
    const fm = pf ? (this.app.metadataCache.getFileCache(pf) || {}).frontmatter : null;
    if (pf && !(fm && fm['citation-style'])) {
      new CiteStyleModal(this.app, this, pf, () => new CiteModal(this.app, this, target, !!narrative).open()).open();
      return;
    }
    new CiteModal(this.app, this, target, !!narrative).open();
  }
  // Put [@key] (or @key) at the cursor. Inside an existing [@a] it becomes [@a; @key].
  async insertCite(target, list, narrative, locs) {
    if (!Array.isArray(list)) list = [list];
    locs = locs || [];
    const keys = [], made = [];
    for (const it of list) {
      let key = this.citeKeyOf(it);
      if (!key) {
        key = citeMakeKey(it, (k) => this.zot.byKey.has(k));
        this.settings.cite.keys = Object.assign({}, this.settings.cite.keys, { [key]: it.lib + ':' + it.k });
        this.zotIndex();
        made.push(key);
      }
      keys.push(key);
    }
    if (made.length) new Notice((made.length === 1 ? 'This source has no citation key in Zotero, so Writer’s Den made one: ' : 'These sources have no citation key in Zotero, so Writer’s Den made them: ') + made.join(', ') + '. (The Better BibTeX add-on for Zotero gives every source a key.)', 8000);
    const ids = list.map((it) => it.lib + ':' + it.k);
    this.settings.cite.recent = ids.concat((this.settings.cite.recent || []).filter((x) => !ids.includes(x))).slice(0, 20);
    await this.saveSettings();
    const loc = (i) => locs[i] ? ', ' + citeLocator(locs[i]) : '';
    const ats = keys.map((k, i) => '@' + k + loc(i)).join('; ');
    const ins = (text, pos) => {
      if (narrative) return { at: pos, text: keys.map((k, i) => '@' + k + (locs[i] ? ' [' + citeLocator(locs[i]) + ']' : '')).join(', ') };
      const c = citeMatches(text).find((x) => x.bracket && pos > x.from && pos < x.to);
      if (c) return { at: c.to - 1, text: '; ' + ats, after: c.to };
      return { at: pos, text: '[' + ats + ']' };
    };
    if (target.editor) {
      const ed = target.editor, cur = ed.getCursor(), line = ed.getLine(cur.line), r = ins(line, cur.ch);
      ed.replaceRange(r.text, { line: cur.line, ch: r.at });
      ed.setCursor({ line: cur.line, ch: r.after !== undefined ? r.after + r.text.length : r.at + r.text.length });
      ed.focus();
    } else if (target.ta) {
      const ta = target.ta, pos = ta.selectionEnd, v = ta.value;
      const ls = v.lastIndexOf('\n', pos - 1) + 1, le = v.indexOf('\n', pos) < 0 ? v.length : v.indexOf('\n', pos);
      const r = ins(v.slice(ls, le), pos - ls), at = ls + r.at;
      ta.value = v.slice(0, at) + r.text + v.slice(at);
      const end = (r.after !== undefined ? ls + r.after : at) + r.text.length;
      ta.focus(); ta.setSelectionRange(end, end);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  refreshCite() {
    this._citeTick = (this._citeTick || 0) + 1;
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      const cm = leaf.view && leaf.view.editor && leaf.view.editor.cm;
      if (cm) { try { cm.dispatch({}); } catch { /* ignore */ } }
    }
    for (const leaf of this.app.workspace.getLeavesOfType(MS_VIEW)) {
      const v = leaf.view;
      if (v && v.chs) for (const ch of v.chs) if (ch.ta) v.paintCites(ch.ta);
    }
    activeDocument.querySelectorAll('.wr-cite-rd').forEach((sp) => this.citePaintRd(sp));
  }
  // Pieces of a plain text to colour: [{ from, to, cls, attrs }], in order and not overlapping.
  citeRanges(text) {
    const out = [], known = this.zot.loaded, col = this.settings.cite.color;
    const look = col && /^#[0-9a-f]{3,8}$/i.test(col) ? { style: '--wr-cite-color: ' + col } : {};
    let off = 0, fence = false;
    for (const line of text.split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      else if (!fence && line.includes('@')) {
        for (const c of citeMatches(line)) {
          if (!c.bracket && !this.citeItem(c.keys[0].key)) continue;
          let at = c.from;
          for (const k of c.keys) {
            if (k.from > at) out.push({ from: off + at, to: off + k.from, cls: 'wr-cite', attrs: look });
            const miss = known && !this.citeItem(k.key);
            out.push({ from: off + k.from, to: off + k.to, cls: 'wr-cite wr-cite-key' + (miss ? ' is-missing' : ''), attrs: Object.assign({ 'data-cite': k.key }, look) });
            at = k.to;
          }
          if (c.to > at) out.push({ from: off + at, to: off + c.to, cls: 'wr-cite', attrs: look });
        }
      }
      off += line.length + 1;
    }
    return out;
  }
  // Colour [@key] tags; keys that are not in the Zotero library get a red wavy underline. In Live Preview a citation
  // whose sources are all known shows formatted, e.g. (Katz et al., 2026), unless the cursor is in it; a click edits it.
  citeExtension() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- CodeMirror view classes need the plugin
    const plugin = this;
    const fileOf = (view) => { try { const i = view.state.field(editorInfoField, false); if (i && i.file) return i.file; } catch { /* fall through */ } return null; };
    const live = (view) => { try { return !!view.state.field(editorLivePreviewField, false); } catch { return false; } };
    return ViewPlugin.fromClass(class {
      constructor(view) { this.t = -1; this.decorations = this.build(view); }
      update(u) { if (u.docChanged || u.viewportChanged || u.selectionSet || this.t !== plugin._citeTick || this.lp !== live(u.view)) this.decorations = this.build(u.view); }
      build(view) {
        this.t = plugin._citeTick; this.lp = live(view);
        if (!plugin.settings.cite.on) return Decoration.none;
        const doc = view.state.doc, out = [], known = plugin.zot.loaded, col = plugin.settings.cite.color;
        const look = col && /^#[0-9a-f]{3,8}$/i.test(col) ? { style: '--wr-cite-color: ' + col } : {};
        const fmtOn = this.lp && known && plugin.settings.cite.formatted !== false;
        const style = fmtOn ? plugin.citeStyleFor(fileOf(view)) : '';
        const sel = view.state.selection.ranges, need = [];
        let fmEnd = 0, fence = false;
        if (doc.line(1).text === '---') for (let i = 2; i <= Math.min(doc.lines, 80); i++) if (doc.line(i).text === '---') { fmEnd = i; break; }
        for (const { from, to } of view.visibleRanges) {
          let pos = from;
          while (pos <= to) {
            const line = doc.lineAt(pos);
            if (/^\s*(```|~~~)/.test(line.text)) fence = !fence;
            else if (!fence && line.number > fmEnd && line.text.includes('@')) {
              for (const c of citeMatches(line.text)) {
                if (!c.bracket && !plugin.citeItem(c.keys[0].key)) continue;
                const a = line.from + c.from, b = line.from + c.to;
                if (fmtOn && c.keys.every((k) => plugin.citeItem(k.key)) && !sel.some((r) => (r.empty ? r.head > a && r.head < b : r.from < b && r.to > a))) {
                  const f = plugin.citeFormat(line.text.slice(c.from, c.to), !c.bracket, style, need);
                  if (f) { out.push(Decoration.replace({ widget: new CiteWidget(plugin, f.text, f.tip, c.keys.length === 1 ? c.keys[0].key : '') }).range(a, b)); continue; }
                }
                if (c.bracket) out.push(Decoration.mark({ class: 'wr-cite', attributes: look }).range(a, b));
                for (const k of c.keys) {
                  const miss = known && !plugin.citeItem(k.key);
                  out.push(Decoration.mark({ class: 'wr-cite-key' + (c.bracket ? '' : ' wr-cite') + (miss ? ' is-missing' : ''), attributes: Object.assign({ 'data-cite': k.key }, look) }).range(line.from + k.from, line.from + k.to));
                }
              }
            }
            pos = line.to + 1;
          }
        }
        if (need.length) plugin.citeFmtQueue(style, need);
        return Decoration.set(out, true);
      }
    }, { decorations: (v) => v.decorations });
  }
  // The text to show for a citation in a style. Sources not yet formatted by Zotero are added to need, and shown
  // meanwhile (or when Zotero is closed) in a plain author-date form.
  citeFormat(src, narrative, style, need) {
    const parts = narrative ? [{ prefix: '', suppress: false, key: src.slice(1), loc: '' }] : citeParse(src.slice(1, -1));
    if (!parts.length) return null;
    const tip = [];
    for (const p of parts) {
      const it = this.citeItem(p.key);
      if (!it) return null;
      const id = it.lib + ':' + it.k, f = it.lib === 'file' ? refPlain(refFormat(it, style).cit) : this.zot.fmt.get(style + '|' + id);
      if (f === undefined && need && !need.includes(id)) need.push(id);
      p.single = f || '(' + citeShort(it) + ')';
      if (citeIsNoteStyle(style)) [p.single, p.loc] = citeNotePage(p.single, p.loc);
      tip.push(citeShort(it) + (it.t ? ': ' + it.t : ''));
    }
    return { text: citeJoin(parts, narrative, style), tip: tip.join('\n') + '\nClick to edit' };
  }
  citeFmtQueue(style, ids) {
    this._cfq = this._cfq || new Map(); this._cfFail = this._cfFail || new Set();
    let set = this._cfq.get(style);
    if (!set) this._cfq.set(style, (set = new Set()));
    for (const id of ids) if (!this._cfFail.has(style + '|' + id)) set.add(id);
    if (!set.size) return;
    window.clearTimeout(this._cfT);
    this._cfT = window.setTimeout(() => { void this.citeFmtFetch(); }, 200);
  }
  // Ask Zotero for the citation of each source in the style (50 at a time); kept with the library copy.
  async citeFmtFetch() {
    const q = this._cfq || new Map(); this._cfq = new Map();
    let got = false;
    for (const [style, set] of q) {
      const byLib = new Map();
      for (const id of set) {
        if (this.zot.fmt.has(style + '|' + id)) continue;
        const i = id.lastIndexOf(':'), lib = id.slice(0, i);
        if (!byLib.has(lib)) byLib.set(lib, []);
        byLib.get(lib).push(id.slice(i + 1));
      }
      for (const [lib, keys] of byLib) for (let i = 0; i < keys.length; i += 50) {
        const part = keys.slice(i, i + 50);
        try {
          const r = await this.zotGet(lib + '/items?itemKey=' + part.join(',') + '&include=citation&style=' + encodeURIComponent(style) + '&limit=50');
          for (const it of r.json() || []) if (it && it.citation) { this.zot.fmt.set(style + '|' + lib + ':' + it.key, citeText(it.citation)); got = true; }
          for (const k of part) if (!this.zot.fmt.has(style + '|' + lib + ':' + k)) this._cfFail.add(style + '|' + lib + ':' + k);
        } catch {
          for (const k of part) this._cfFail.add(style + '|' + lib + ':' + k);
          window.clearTimeout(this._cfRetry);
          this._cfRetry = window.setTimeout(() => { this._cfFail.clear(); }, 60 * 1000);   // try again in a minute (Zotero may be closed)
        }
      }
    }
    if (got) { this.refreshCite(); window.clearTimeout(this._csT); this._csT = window.setTimeout(() => { void this.zotSaveCache(); }, 2000); }
  }
  // Reading view: citations shown formatted, in the citation colour, with the hover card for a single source.
  citeReadingView(el, ctx) {
    if (!this.settings.cite.on || !el.textContent.includes('@')) return;
    const file = ctx && ctx.sourcePath ? this.app.vault.getAbstractFileByPath(ctx.sourcePath) : null;
    const style = this.citeStyleFor(file instanceof TFile ? file : null);
    const walker = activeDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement && n.parentElement.closest('code, pre, a, .wr-cite') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.includes('@')) nodes.push(n);
    for (const node of nodes) {
      const text = node.nodeValue, found = citeMatches(text).filter((c) => c.bracket || this.citeItem(c.keys[0].key));
      if (!found.length) continue;
      const frag = activeDocument.createDocumentFragment();
      let at = 0;
      for (const c of found) {
        if (c.from > at) frag.appendChild(activeDocument.createTextNode(text.slice(at, c.from)));
        const sp = createSpan({ cls: 'wr-cite wr-cite-rd', text: text.slice(c.from, c.to) });
        sp.setAttribute('data-src', text.slice(c.from, c.to)); sp.setAttribute('data-style', style);
        if (!c.bracket) sp.setAttribute('data-narr', '1');
        if (c.keys.length === 1) { sp.addClass('wr-cite-key'); sp.setAttribute('data-cite', c.keys[0].key); }
        this.citePaintRd(sp);
        frag.appendChild(sp);
        at = c.to;
      }
      if (at < text.length) frag.appendChild(activeDocument.createTextNode(text.slice(at)));
      node.replaceWith(frag);
    }
  }
  citePaintRd(sp) {
    const src = sp.getAttribute('data-src'), style = sp.getAttribute('data-style'), narr = sp.getAttribute('data-narr') === '1';
    const col = this.settings.cite.color;
    if (col && /^#[0-9a-f]{3,8}$/i.test(col)) sp.style.setProperty('--wr-cite-color', col); else sp.style.removeProperty('--wr-cite-color');
    const keys = narr ? [src.slice(1)] : citeParse(src.slice(1, -1)).map((p) => p.key);
    const missing = this.zot.loaded && keys.some((k) => !this.citeItem(k));
    sp.toggleClass('is-missing', missing);
    const need = [];
    const f = this.zot.loaded && !missing && this.settings.cite.formatted !== false ? this.citeFormat(src, narr, style, need) : null;
    sp.setText(f ? f.text : src);
    sp.toggleClass('wr-cite-fmt', !!f);
    if (f) sp.setAttribute('aria-label', f.tip.replace(/\nClick to edit$/, '')); else sp.removeAttribute('aria-label');
    if (need.length) this.citeFmtQueue(style, need);
  }
  // Citations for a whole book: each [@key] turned into the formatted citation, and the reference list, in the style.
  // Returns null when the texts cite nothing. Numbered styles (IEEE, Nature…) are numbered in order of first use.
  async citeBook(texts, style, opt) {
    opt = opt || {};
    if (!this.zot.loaded && this.citeUsesZotero()) await this.zotSync(true);
    const byId = new Map(this.citeAll().map((x) => [x.lib + ':' + x.k, x]));
    const order = [], seen = new Set(), missing = new Set();
    for (const t of texts.concat((opt.notes || []).map((n) => n.md))) for (const [src, narr] of citeScan(exStrip(t))) {
      const keys = narr ? [src.slice(1)] : citeParse(src.slice(1, -1)).map((p) => p.key);
      for (const k of keys) {
        const it = this.citeItem(k);
        if (!it) { if (!narr) missing.add(k); continue; }
        const id = it.lib + ':' + it.k;
        if (!seen.has(id)) { seen.add(id); order.push(id); }
      }
    }
    if (!order.length && !missing.size) return null;
    const data = new Map();
    let offline = false;
    const byLib = new Map();
    for (const id of order) {
      const i = id.lastIndexOf(':'), lib = id.slice(0, i);
      // A source from the reference file is formatted here; Zotero formats its own.
      if (lib === 'file') { const f = refFormat(byId.get(id), style); data.set(id, { cit: refPlain(f.cit), citMd: f.cit, bib: '', bibMd: f.bib, csl: null }); continue; }
      if (!byLib.has(lib)) byLib.set(lib, []);
      byLib.get(lib).push(id.slice(i + 1));
    }
    for (const [lib, keys] of byLib) for (let i = 0; i < keys.length; i += 50) {
      const part = keys.slice(i, i + 50);
      try {
        const r = await this.zotGet(lib + '/items?itemKey=' + part.join(',') + '&include=citation,bib' + (opt.fields ? ',csljson' : '') + '&style=' + encodeURIComponent(style) + '&limit=50');
        for (const x of r.json() || []) if (x && x.key) data.set(lib + ':' + x.key, { cit: citeText(x.citation), citMd: citeBibMd(x.citation), bib: x.bib || '', csl: citeCslOf(x.csljson) });
      } catch { offline = true; }
    }
    const numeric = order.length > 0 && order.every((id) => data.has(id) && /^[([]?\s*\d+\s*[)\]]?$/.test(data.get(id).cit));
    const num = new Map(order.map((id, i) => [id, i + 1]));
    const single = (it) => {
      const id = it.lib + ':' + it.k, d = data.get(id);
      if (!d || !d.cit) return '(' + citeShort(it) + ')';
      return numeric ? d.cit.replace(/\d+/, String(num.get(id))) : d.cit;
    };
    // For Word: live Zotero citations (fields Zotero's Word add-on picks up on Refresh), when Zotero gave us every source.
    const live = !!opt.fields && !offline && order.length > 0 && order.every((id) => data.has(id) && data.get(id).csl);
    const fields = [];
    const esc = (t) => t.replace(/([*_])/g, '\\$1');
    const field = (parts, text) => {
      const items = parts.map((p) => {
        const it = this.citeItem(p.key), id = it.lib + ':' + it.k;
        const x = { id: num.get(id), uris: [(it.lib === 'users/0' ? 'http://zotero.org/users/local/writersden' : 'http://zotero.org/' + it.lib) + '/items/' + it.k], itemData: data.get(id).csl };
        const lp = citeLocParts(p.loc);
        if (lp.locator) { x.locator = lp.locator; x.label = lp.label; }
        if (lp.suffix) x.suffix = lp.suffix;
        if (p.prefix && p.prefix.trim()) x.prefix = p.prefix.trim();
        if (p.suppress) x['suppress-author'] = true;
        return x;
      });
      const json = { citationID: Math.random().toString(36).slice(2, 10), properties: { formattedCitation: text, plainCitation: text, noteIndex: 0 }, citationItems: items, schema: 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json' };
      fields.push({ json, text });
      return '\uE120' + (fields.length - 1) + '\uE121';
    };
    // Footnote styles (Chicago notes…): a citation in the text becomes a footnote; inside a footnote it stays in the text.
    const notes = opt.notes || [], noteStyle = citeIsNoteStyle(style), citeNotes = new Set();
    const namesOf = (it) => { const a = it.a || []; return a.length === 1 ? a[0].l : a.length === 2 ? a[0].l + ' and ' + a[1].l : a.length ? a[0].l + ' et al.' : it.t; };
    const look = (src, narr, inNote) => {
      const parts = narr ? [{ prefix: '', suppress: false, key: src.slice(1), loc: '' }] : citeParse(src.slice(1, -1));
      if (!parts.length || parts.some((p) => !this.citeItem(p.key))) return null;
      for (const p of parts) { p.single = single(this.citeItem(p.key)); if (/^\s*[\d–-]+\s*$/.test(p.loc)) p.loc = citeLocator(p.loc); }
      if (noteStyle) {
        // In a note the citation keeps its italics (titles); inside a footnote the writer's own full stop follows it.
        // A cited page replaces the page range in the note (left to Zotero for live Word citations).
        const pageIn = (p) => { [p.single, p.loc] = citeNotePage(p.single, p.loc); return p; };
        let text = citeCluster(parts, false);
        if (!live) {
          const mdParts = parts.map((p) => { const it = this.citeItem(p.key), d = data.get(it.lib + ':' + it.k); return pageIn(Object.assign({}, p, { single: d && d.citMd ? d.citMd : esc(p.single) })); });
          text = citeCluster(mdParts, false);
        }
        if (inNote) text = text.replace(/\.$/, '');
        const body = live ? field(parts, inNote ? citeCluster(parts, false).replace(/\.$/, '') : text) : text;
        if (inNote) return body;
        notes.push({ md: body }); citeNotes.add(notes.length - 1);
        return (narr ? esc(namesOf(this.citeItem(parts[0].key))) : '') + '' + (notes.length - 1) + '';
      }
      if (live) {
        if (!narr) return field(parts, citeCluster(parts, false));
        // Author in the sentence: the name as plain text, then a citation without the author, e.g. Katz et al. (2026).
        const one = Object.assign({}, parts[0], { suppress: !numeric });
        return esc(namesOf(this.citeItem(parts[0].key))) + ' ' + field([one], numeric ? one.single : citeCluster([one], false));
      }
      if (narr && numeric) return esc(namesOf(this.citeItem(parts[0].key)) + ' ' + parts[0].single);
      return esc(citeJoin(parts, narr, style));
    };
    const mdNotes = notes.length;
    for (let i = 0; i < mdNotes; i++) notes[i].md = citeReplaceText(notes[i].md, (a, n) => look(a, n, true));
    // A citation footnote goes after the punctuation that follows it, with no space before it ("…true.¹").
    const out = texts.map((t) => citeReplaceText(t, (a, n) => look(a, n, false))
      .replace(/[ \t]+((\d+))/g, (m0, tok, id) => (citeNotes.has(+id) ? tok : m0))
      .replace(/((\d+))([.,;:!?]+)/g, (m0, tok, id, punct) => (citeNotes.has(+id) ? punct + tok : m0)));
    let refs = order.map((id) => { const d = data.get(id), it = byId.get(id); return { n: num.get(id), md: d && d.bibMd ? d.bibMd : d && d.bib ? citeBibMd(d.bib) : citeFallbackBib(it || {}) }; }).filter((r) => r.md);
    if (numeric) refs = refs.map((r) => ({ n: r.n, md: '[' + r.n + '] ' + r.md }));
    else refs.sort((a, b) => a.md.replace(/[*\\]/g, '').localeCompare(b.md.replace(/[*\\]/g, ''), undefined, { sensitivity: 'base' }));
    const fromFile = order.some((id) => id.startsWith('file:')), fromZotero = order.some((id) => !id.startsWith('file:'));
    return { texts: out, refs: refs.map((r) => r.md), missing: Array.from(missing), offline, fields: live ? fields : null, style, noteStyle, mixed: !!opt.fields && fromFile && fromZotero };
  }
  // The reference list as a last chapter of a compiled book.
  citeRefsChapter(cb, style, rtl) {
    if (!cb || !cb.refs.length) return null;
    const title = citeRefTitle(style, rtl);
    return { title, refs: true, rtl, blocks: cb.refs.map((md) => ({ t: 'p', runs: exInline(md), rtl: exIsRtl(md), ref: true })) };
  }
  // Where sources are looked up, in words: "your Zotero library", "your reference file (refs.bib)" or both.
  citeSourcesName() {
    const fileName = String(this.settings.cite.file || '').split('/').pop();
    const file = 'your reference file' + (fileName ? ' (' + fileName + ')' : '');
    const src = this.citeSrc();
    return src === 'zotero' ? 'your Zotero library' : src === 'file' ? file : 'your Zotero library or ' + file;
  }
  // Keys that look like a mistyped one: a small spelling difference, or the same name and year with another letter.
  citeSuggest(key, max) {
    const k = String(key).toLowerCase(), out = [];
    const dist = (a, b) => {
      if (Math.abs(a.length - b.length) > 3) return 99;
      let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
      }
      return prev[b.length];
    };
    const stem = k.replace(/[a-z]$/, '');
    for (const c of this.zot.byKey.keys()) {
      const lc = c.toLowerCase(), d = lc === k ? 0 : dist(k, lc);
      const near = d <= Math.max(2, Math.floor(k.length / 5)) || (stem.length > 4 && lc.startsWith(stem));
      if (near) out.push([d, c]);
    }
    return out.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, max || 3).map((x) => x[1]);
  }
  citeBookNote(cb) {
    if (!cb) return '';
    const bits = [];
    if (cb.missing.length) {
      const list = cb.missing.map((k) => { const s = this.citeSuggest(k, 1); return '@' + k + (s.length ? ' (did you mean @' + s[0] + '?)' : ''); });
      bits.push((cb.missing.length === 1 ? 'One citation has no matching source in ' : cb.missing.length + ' citations have no matching source in ') + this.citeSourcesName() + ', so ' + (cb.missing.length === 1 ? 'it is' : 'they are') + ' left as tags in the text: ' + list.join(', ') + '. Fix the key, or add the source and run “Citations: reload the sources”, then export again.');
    }
    if (cb.mixed) bits.push('Some sources come from your reference file, so the citations in Word are plain text, not live Zotero citations.');
    if (cb.offline) bits.push('Zotero could not be reached, so citations and references use a plain author-date form. Open Zotero and export again.');
    return bits.join(' ');
  }
  // A click on a formatted citation: open it for editing.
  editCiteAt(view, pos) {
    const line = view.state.doc.lineAt(pos);
    const c = citeMatches(line.text).find((x) => pos >= line.from + x.from && pos <= line.from + x.to);
    if (!c) return;
    new CiteEditModal(this.app, this, view, line.from + c.from, line.from + c.to, !c.bracket).open();
  }
  // ---- reference style: per project (citation-style in _project.md), else the default in settings ----
  citeProjectFile(file) {
    const proj = file ? this.projectFolder(file) : null;
    const pf = proj ? this.app.vault.getAbstractFileByPath(normalizePath(proj.path + '/_project.md')) : null;
    return pf instanceof TFile ? pf : null;
  }
  citeStyleFor(file) {
    const pf = file && file.name === '_project.md' ? file : this.citeProjectFile(file);
    const fm = pf ? (this.app.metadataCache.getFileCache(pf) || {}).frontmatter : null;
    return String((fm && fm['citation-style']) || this.settings.cite.style || 'apa').trim();
  }
  async setCiteStyle(pf, id) {
    if (pf) await this.app.fileManager.processFrontMatter(pf, (fm) => { fm['citation-style'] = id; });
    else { this.settings.cite.style = id; await this.saveSettings(); }
    window.setTimeout(() => this.refreshCite(), 300);
    new Notice('Reference style: ' + ((CITE_STYLES.find((x) => x[0] === id) || [])[1] || id));
  }
  citeAskStyle(file) {
    const pf = this.citeProjectFile(file);
    new CiteStyleModal(this.app, this, pf, null).open();
  }
  // ---- hover card for a citation ----
  initCiteHover() {
    const over = (e) => {
      const t = e.target;
      if (t && t.closest && t.closest('.wr-ms-ta')) return;   // chapter boxes on a Manuscript page report their own hits
      if (t && t.closest && t.closest('.wr-cite-card')) { this.citeKeepCard(); return; }
      this.citeHoverAt(t && t.closest ? t.closest('.wr-cite-key') : null);
    };
    this.registerDomEvent(activeDocument, 'mouseover', over);
    this.registerDomEvent(activeDocument, 'keydown', (e) => { if (e.key === 'Escape') this.hideCiteCard(); });
    this.registerDomEvent(activeDocument, 'scroll', (e) => { if (!(e.target && e.target.closest && e.target.closest('.wr-cite-card'))) this.hideCiteCard(); }, true);
  }
  citeKeepCard() { window.clearTimeout(this._chHide); this._chHide = null; }
  // The mouse is on this citation (or on none): show its card after a short rest, or let the card go.
  citeHoverAt(el) {
    if (el && (!this.settings.cite.on || this.settings.cite.hover === false)) el = null;
    if (el) {
      this.citeKeepCard();
      if (this._chFor === el) return;
      window.clearTimeout(this._chT);
      this._chT = window.setTimeout(() => this.showCiteCard(el), 350);
      return;
    }
    window.clearTimeout(this._chT); this._chFor = this._chCard ? this._chFor : null;
    if (this._chCard && !this._chHide) this._chHide = window.setTimeout(() => this.hideCiteCard(), 250);
  }
  showCiteCard(el) {
    if (!el.isConnected) return;
    this.hideCiteCard();
    this._chFor = el;
    const key = el.getAttribute('data-cite'), it = this.citeItem(key);
    const card = (el.ownerDocument || activeDocument).body.createDiv({ cls: 'wr-wiki-card wr-cite-card' });
    this._chCard = card;
    if (!it) {
      card.addClass('is-missing');
      card.createDiv({ cls: 'wr-wiki-card-title', text: '@' + key + ': source not found' });
      if (!this.zot.loaded) {
        card.createDiv({ cls: 'wr-wiki-card-desc', text: 'Your sources have not been read yet. ' + (this.citeUsesZotero() ? 'Open Zotero, then run “Citations: reload the sources”.' : 'Choose your reference file in Settings, Citations.') });
      } else {
        card.createDiv({ cls: 'wr-wiki-card-desc', text: 'There is no source with the key “' + key + '” in ' + this.citeSourcesName() + '.' });
        const sug = this.citeSuggest(key);
        // In the editor, a suggestion replaces the key when clicked.
        const view = EditorView && EditorView.findFromDOM ? EditorView.findFromDOM(el) : null;
        if (sug.length) {
          const row = card.createDiv({ cls: 'wr-wiki-card-desc wr-cite-sug-row' });
          row.appendText('Did you mean ');
          sug.forEach((k2, i) => {
            if (i) row.appendText(i === sug.length - 1 ? ' or ' : ', ');
            const s2 = this.citeItem(k2), label = '@' + k2 + (s2 ? ' (' + citeShort(s2) + ')' : '');
            if (!view) { row.createEl('b', { text: label }); return; }
            const a = row.createEl('a', { text: label, href: '#' });
            a.addEventListener('click', (e) => {
              e.preventDefault(); this.hideCiteCard();
              let pos; try { pos = view.posAtDOM(el); } catch { return; }
              const line = view.state.doc.lineAt(pos), rel = pos - line.from;
              let at = line.text.indexOf('@' + key, Math.max(0, rel - 2));
              if (at < 0) at = line.text.indexOf('@' + key);
              if (at < 0) return;
              view.dispatch({ changes: { from: line.from + at + 1, to: line.from + at + 1 + key.length, insert: k2 } });
              view.focus();
            });
          });
          row.appendText('?');
        }
        card.createDiv({ cls: 'wr-wiki-card-desc', text: sug.length ? 'Or, if the source is new, add it and run “Citations: reload the sources”.' : 'Check the spelling of the key. If the source is new, add it and run “Citations: reload the sources”.' });
      }
    } else {
      const title = card.createDiv({ cls: 'wr-wiki-card-title', text: it.t || citeShort(it) }); title.setAttribute('dir', 'auto');
      const names = (it.a || []).map((a) => a.f ? a.l + ', ' + a.f : a.l);
      card.createDiv({ cls: 'wr-wiki-card-sub', text: (names.length ? names.join('; ') + (it.ed ? ' (ed.)' : '') + ' · ' : '') + (it.y || 'n.d.') }).setAttribute('dir', 'auto');
      if (it.pub) card.createDiv({ cls: 'wr-wiki-card-desc', text: it.pub }).setAttribute('dir', 'auto');
      const bib = card.createDiv({ cls: 'wr-wiki-card-body wr-cite-bib' });
      const style = this.citeStyleFor(this.app.workspace.getActiveFile());
      if (it.lib === 'file') {
        // From the reference file: the entry as it will appear in the reference list (titles in italics).
        const md = refFormat(it, style).bib, re = /\\([*_\\[\]])|\*|[^*\\]+|\\/g;
        let em = false, m;
        while ((m = re.exec(md))) { if (m[0] === '*') em = !em; else (em ? bib.createEl('i') : bib.createSpan()).appendText(m[1] || m[0]); }
        const foot = card.createDiv({ cls: 'wr-wiki-card-foot' });
        foot.createSpan({ text: '@' + key + ' · from ' + String(this.settings.cite.file).split('/').pop() });
      } else {
        this.zotGet(it.lib + '/items/' + it.k + '?format=bib&style=' + encodeURIComponent(style)).then((r) => {
          if (this._chCard !== card || !r.text) return;
          bib.empty(); bib.appendChild(sanitizeHTMLToDom(r.text));
        }).catch(() => { /* Zotero closed: the plain details above are enough */ });
        const foot = card.createDiv({ cls: 'wr-wiki-card-foot' });
        foot.createSpan({ text: '@' + key + ' · ' });
        const open = foot.createEl('a', { text: 'Show in Zotero', href: '#' });
        open.addEventListener('click', (e) => {
          e.preventDefault(); this.hideCiteCard();
          window.open(it.lib === 'users/0' ? 'zotero://select/library/items/' + it.k : 'zotero://select/groups/' + it.lib.split('/')[1] + '/items/' + it.k);
        });
      }
    }
    const r = el.getBoundingClientRect(), cw = Math.min(card.offsetWidth || 380, window.innerWidth - 16), ch = card.offsetHeight;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - cw - 8));
    let top = r.bottom + 6;
    if (top + ch > window.innerHeight - 8) top = Math.max(8, r.top - ch - 6);
    card.style.left = left + 'px'; card.style.top = top + 'px';
    card.addClass('is-shown');
  }
  hideCiteCard() {
    window.clearTimeout(this._chT); this.citeKeepCard();
    this._chFor = null;
    if (this._chCard) { this._chCard.remove(); this._chCard = null; }
  }
  async openCorkboard() {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(CB_VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.setViewState({ type: CB_VIEW, active: true }); }
    ws.revealLeaf(leaf);
  }
  async openOrganizer() {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(OG_VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.setViewState({ type: OG_VIEW, active: true }); }
    ws.revealLeaf(leaf);
  }
  // ---- comments (kept in the notepad, highlighted in the text) and the selection bubble ----
  initComments() {
    this.cmList = []; this.cmVer = 0;
    this.registerEditorExtension(this.commentExtension());
    this.registerEditorExtension(this.bubbleExtension());
    this.addCommand({ id: 'comment-add', name: 'Comment on selection', editorCallback: (ed) => this.addCommentTo(ed, 'comment') });
    this.addCommand({ id: 'comment-task', name: 'Add a task about the selection', editorCallback: (ed) => this.addCommentTo(ed, 'task') });
    const load = () => this.cmLoad();
    this.registerEvent(this.app.workspace.on('active-leaf-change', load));
    this.registerEvent(this.app.workspace.on('file-open', load));
    this.registerEvent(this.app.vault.on('modify', (f) => { if (f.path === this.notepadPath()) load(); }));
    window.setTimeout(load, 800);
  }
  async cmLoad() {
    const f = this.app.vault.getAbstractFileByPath(this.notepadPath());
    let list = [];
    if (f && f instanceof TFile) { try { list = parseNotepad(await this.app.vault.cachedRead(f)).comments; } catch { list = []; } }
    this.cmList = list; this.cmVer++;
    this.app.workspace.iterateAllLeaves((l) => { if (l.view instanceof MarkdownView && l.view.editor && l.view.editor.cm) { try { l.view.editor.cm.dispatch({}); } catch { /* ignore */ } } });
  }
  commentExtension() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- CodeMirror view classes need the plugin
    const plugin = this;
    const fileOf = (view) => { try { const i = view.state.field(editorInfoField, false); if (i && i.file) return i.file; } catch { /* fall through */ } return plugin.app.workspace.getActiveFile(); };
    const pl = ViewPlugin.fromClass(class {
      constructor(view) { this.v = -1; this.decorations = this.build(view); }
      update(u) { if (u.docChanged || this.v !== plugin.cmVer) this.decorations = this.build(u.view); }
      build(view) {
        this.v = plugin.cmVer;
        const file = fileOf(view);
        if (!file) return Decoration.none;
        const mine = plugin.cmList.filter((c) => c.path === file.path && c.kind !== 'done');
        if (!mine.length) return Decoration.none;
        const text = view.state.doc.toString(), out = [];
        for (const c of mine) {
          const re = passageRegex(c.passage);
          const m = re ? re.exec(text) : null;
          if (m && m[0].length) out.push(Decoration.mark({ class: 'wr-cm-hl wr-cm-hl-' + c.kind, attributes: { title: (c.kind === 'comment' ? '💬 ' : '☑ ') + (c.text || '') } }).range(m.index, m.index + m[0].length));
        }
        return Decoration.set(out, true);
      }
    }, { decorations: (v) => v.decorations });
    return [pl];
  }
  async jumpToPassage(c) {
    const f = this.app.vault.getAbstractFileByPath(c.path);
    if (!(f instanceof TFile)) { new Notice('That note no longer exists'); return; }
    const ws = this.app.workspace;
    let leaf = null;
    ws.iterateAllLeaves((l) => { if (!leaf && l.view instanceof MarkdownView && l.view.file === f) leaf = l; });
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.openFile(f); }
    ws.revealLeaf(leaf);
    const ed = leaf.view.editor;
    if (!ed) return;
    const re = passageRegex(c.passage), m = re ? re.exec(ed.getValue()) : null;
    if (!m) { new Notice('The passage was edited, so it can no longer be found'); return; }
    const a = ed.offsetToPos(m.index), b = ed.offsetToPos(m.index + m[0].length);
    ed.setSelection(a, b);
    ed.scrollIntoView({ from: a, to: b }, true);
    ed.focus();
  }
  addCommentTo(ed, kind) {
    const sel = ed.getSelection();
    const f = this.contextFile();
    if (!sel || !sel.trim()) { new Notice('Select some text first'); return; }
    if (!f) return;
    const passage = sel.replace(/\s+/g, ' ').trim();
    const task = kind === 'task';
    new TextModal(this.app, task ? 'Add a task' : 'Comment', sel, '', task ? 'Add task' : 'Add comment', (v) => {
      this.notepadUpdate((m) => { m.comments.unshift({ path: f.path, date: this.today(), kind: task ? 'task' : 'comment', passage, text: v.replace(/\n/g, '\n') }); })
        .then(() => new Notice((task ? 'Task added (Notepad > Tasks)' : 'Comment added (Notepad > Comments)')));
    }).open();
  }
  bubbleExtension() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- CodeMirror view classes need the plugin
    const plugin = this;
    const pl = ViewPlugin.fromClass(class {
      constructor(view) {
        this.view = view; this.el = null; this.t = null; this.down = false;
        this.onUp = () => { if (this.down) { this.down = false; this.sched(); } };
        this.onDown = (e) => { this.down = true; this.hide(); };
        view.dom.addEventListener('mousedown', this.onDown);
        document.addEventListener('mouseup', this.onUp);
      }
      update(u) { if (u.selectionSet && !this.down) this.sched(); if (u.docChanged) this.hide(); }
      sched() { window.clearTimeout(this.t); this.t = window.setTimeout(() => this.show(), 180); }
      hide() { if (this.el) { this.el.remove(); this.el = null; } }
      show() {
        const view = this.view;
        if (!plugin.settings.bubble || !view.hasFocus) { this.hide(); return; }
        const r = view.state.selection.main;
        if (r.empty || view.state.sliceDoc(r.from, r.to).trim().length < 2) { this.hide(); return; }
        const a = view.coordsAtPos(r.from);
        if (!a) { this.hide(); return; }
        this.hide();
        const el = document.body.createDiv({ cls: 'wr-bubble' });
        const mk = (icon, tip, fn) => { const b = el.createEl('button', { cls: 'wr-bubble-btn clickable-icon', attr: { 'aria-label': tip } }); setIcon(b, icon); b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', (e) => { e.preventDefault(); fn(); }); };
        const txt = () => view.state.sliceDoc(r.from, r.to);
        const wrap = (l, rr) => view.dispatch({ changes: [{ from: r.from, insert: l }, { from: r.to, insert: rr }], selection: { anchor: r.from + l.length, head: r.to + l.length } });
        mk('message-square', 'Comment', () => { this.hide(); const ed = plugin.editorOf(view); if (ed) plugin.addCommentTo(ed, 'comment'); });
        mk('list-checks', 'Add a task about this', () => { this.hide(); const ed = plugin.editorOf(view); if (ed) plugin.addCommentTo(ed, 'task'); });
        mk('clipboard-list', 'Send to Notepad', () => { const t = txt(); this.hide(); plugin.sendToNotepad(t); });
        mk('link', 'Make a [[link]]', () => { wrap('[[', ']]'); this.hide(); });
        mk('highlighter', 'Highlight', () => { wrap('==', '=='); this.hide(); });
        const w = 5 * 30 + 12;
        el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, a.left)) + 'px';
        el.style.top = Math.max(8, a.top - 40) + 'px';
        this.el = el;
      }
      destroy() { window.clearTimeout(this.t); this.hide(); this.view.dom.removeEventListener('mousedown', this.onDown); document.removeEventListener('mouseup', this.onUp); }
    });
    return [pl];
  }
  editorOf(cmView) {
    let ed = null;
    this.app.workspace.iterateAllLeaves((l) => { if (!ed && l.view instanceof MarkdownView && l.view.editor && l.view.editor.cm === cmView) ed = l.view.editor; });
    return ed;
  }
  async openHistory() {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(HI_VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.setViewState({ type: HI_VIEW, active: true }); }
    ws.revealLeaf(leaf);
  }
  async toggleLogSidebar(forceOpen) {
    const ws = this.app.workspace;
    const ex = ws.getLeavesOfType(LG_VIEW);
    if (ex.length && !forceOpen) { ex.forEach((l) => l.detach()); return; }
    let leaf = ex[0];
    if (!leaf) {
      leaf = ws.getRightLeaf(false);
      if (!leaf) { new Notice('No right sidebar to open the log in.'); return; }
      await leaf.setViewState({ type: LG_VIEW, active: true });
    }
    ws.revealLeaf(leaf);
  }
  // Every folder that contains a _project.md file.
  allProjects() {
    const out = [];
    for (const f of this.app.vault.getFiles()) if (f.name === '_project.md' && f.parent && f.parent.path !== '/') out.push({ path: f.parent.path, name: f.parent.name });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  // Every log file: the general one and one per project, each with its own rows.
  async logSources() {
    await this.flushLog();
    const v = this.app.vault, out = [];
    const read = async (path, key, name) => { const f = v.getAbstractFileByPath(path); if (f instanceof TFile) { const tx = await v.read(f); out.push({ key, name, rows: parseLog(tx), files: parseLogFiles(tx) }); } };
    await read(normalizePath(this.settings.logPath || 'Writing Log.md'), 'general', 'General (no project)');
    for (const f of v.getFiles()) if (f.name === '_writing-log.md' && f.parent) await read(f.path, f.parent.path, f.parent.name);
    return out;
  }

  // ---- writing sessions: a timer and a word-count goal ----
  countWords(text) {
    const t = String(text).replace(/^---\n[\s\S]*?\n---\n?/, '');
    const m = t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
    return m ? m.length : 0;
  }
  today() { return new Date().toLocaleDateString('en-CA'); }
  initSessions() {
    this.ss = { words: 0, last: new Map(), goalHit: false, timer: { running: false, startedAt: 0, elapsed: 0, duration: (this.settings.timerMinutes || 0) * 60000 } };
    document.querySelectorAll('.wr-session-chip').forEach((n) => n.remove());   // leftovers from earlier loads
    this.sessionEl = this.addStatusBarItem();
    this.sessionEl.addClass('wr-session-chip');
    this.sessionEl.addEventListener('click', () => this.toggleSessionPanel());
    this.registerEvent(this.app.workspace.on('editor-change', (ed, info) => this.onWords(ed, info)));
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => window.setTimeout(() => { this.seedWords(); this.refreshLogViews(); }, 250)));
    this.registerEvent(this.app.workspace.on('file-open', () => window.setTimeout(() => { this.seedWords(); this.refreshLogViews(); }, 250)));
    this.registerEvent(this.app.vault.on('rename', (f, old) => { if (this.ss.last.has(old)) { this.ss.last.set(f.path, this.ss.last.get(old)); this.ss.last.delete(old); } }));
    this.registerInterval(window.setInterval(() => this.tickSession(), 1000));
    this.app.workspace.onLayoutReady(() => { this.seedWords(); this.updateSessionUI(); });
    this.addCommand({ id: 'corkboard-open', name: 'Corkboard: open in a tab', callback: () => this.openCorkboard() });
    this.addCommand({ id: 'organizer-open', name: 'Organizer: open in a tab', callback: () => this.openOrganizer() });
    this.addCommand({ id: 'session-history', name: 'Writing history: open in a tab', callback: () => this.openHistory() });
    this.addCommand({ id: 'session-log-sidebar', name: 'Writing log: show/hide in the sidebar', callback: () => this.toggleLogSidebar() });
    this.addCommand({ id: 'session-log', name: 'Writing log: show', callback: () => new WritingLogModal(this.app, this).open() });
    this.addCommand({ id: 'session-panel', name: 'Writing session: show/hide panel', callback: () => this.toggleSessionPanel() });
    this.addCommand({ id: 'session-startpause', name: 'Writing session: start/pause timer', callback: () => { this.timerToggle(); } });
    this.addCommand({ id: 'session-reset', name: 'Writing session: new session (reset timer and words)', callback: () => this.newSession() });
  }
  seedWords() {
    const v = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (v && v.file && v.editor && !this.ss.last.has(v.file.path)) this.ss.last.set(v.file.path, this.countWords(v.editor.getValue()));
  }
  onWords(ed, info) {
    const f = info && info.file;
    if (!f || !this.projectFolder(f)) return;   // only notes inside a Writer’s Den project are counted or logged
    this._ew = { ed, f };
    window.clearTimeout(this._wt);
    this._wt = window.setTimeout(() => {
      const { ed: e, f: file } = this._ew;
      const n = this.countWords(e.getValue());
      const prev = this.ss.last.get(file.path);
      this.ss.last.set(file.path, n);
      if (prev === undefined) return;
      const d = n - prev;
      this.logTick(file, d);
      if (!d) return;
      this.ss.words += d;
      this.addDay(d);
      this.updateSessionUI();
      this.checkGoal();
    }, 250);
  }
  addDay(d) {
    const s = this.settings;
    if (!s.daily || s.daily.date !== this.today()) s.daily = { date: this.today(), words: 0 };
    s.daily.words = Math.max(0, s.daily.words + d);
    window.clearTimeout(this._sv);
    this._sv = window.setTimeout(() => this.saveSettings(), 3000);
  }
  dayWords() { const d = this.settings.daily; return d && d.date === this.today() ? d.words : 0; }
  goalValue() { return this.settings.goalScope === 'session' ? this.ss.words : this.dayWords(); }
  checkGoal() {
    const g = this.settings.goalWords;
    if (!g) { this.ss.goalHit = false; return; }
    const v = this.goalValue();
    if (v >= g && !this.ss.goalHit) { this.ss.goalHit = true; new Notice('Word goal reached: ' + g + ' words'); this.chime(); }
    else if (v < g) this.ss.goalHit = false;
  }
  timerMs() { const t = this.ss.timer; return t.elapsed + (t.running ? Date.now() - t.startedAt : 0); }
  timerText() {
    const t = this.ss.timer;
    let ms = t.duration ? Math.max(0, t.duration - this.timerMs()) : this.timerMs();
    const sec = Math.floor(ms / 1000), h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const p = (n) => String(n).padStart(2, '0');
    return h ? h + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
  }
  timerToggle() {
    const t = this.ss.timer;
    if (t.running) { t.elapsed += Date.now() - t.startedAt; t.running = false; }
    else {
      if (t.duration && t.elapsed >= t.duration) t.elapsed = 0;
      t.running = true; t.startedAt = Date.now();
      this.audio();   // wake the sound engine now (you just clicked), so the chime can play later
    }
    this.updateSessionUI();
  }
  newSession() {
    const t = this.ss.timer;
    t.running = false; t.elapsed = 0;
    this.ss.words = 0; this.ss.goalHit = false;
    this.updateSessionUI();
    new Notice('New writing session');
  }
  tickSession() {
    const t = this.ss.timer;
    if (t.running && t.duration && this.timerMs() >= t.duration) {
      t.elapsed = t.duration; t.running = false;
      new Notice('Timer finished');
      this.chime();
    }
    if (t.running || t.elapsed === t.duration) this.updateSessionUI();
  }
  chime() {
    const ac = this.audio();
    if (!ac) return;
    const now = ac.currentTime;
    [[880, 0], [1320, 0.18]].forEach(([f, at]) => {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, now + at);
      g.gain.exponentialRampToValueAtTime(0.25, now + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.9);
      o.connect(g); g.connect(ac.destination);
      o.start(now + at); o.stop(now + at + 0.95);
    });
  }
  // ---- compile / export ----
  // Everything in the canvas's project that can go on it, grouped: chapters, wiki entries, other files.
  async canvasItems(canvasFile) {
    const folder = this.projectFolder(canvasFile) || canvasFile.parent;
    let on = new Set();
    try { const d = JSON.parse((await this.app.vault.read(canvasFile)) || '{}'); on = new Set((d.nodes || []).filter((n) => n.type === 'file').map((n) => n.file)); } catch { /* unreadable canvas: treat as empty */ }
    const mk = (f, name) => ({ file: f, name, onCanvas: on.has(f.path) });
    const chapters = (await this.exCollect(folder)).map((c) => mk(c.file, c.name));
    const inChapters = new Set(chapters.map((c) => c.file.path));
    const prefix = folder.path && folder.path !== '/' ? folder.path + '/' : '';
    const files = this.app.vault.getFiles()
      .filter((f) => f.path.startsWith(prefix) && f.path !== canvasFile.path && !f.path.slice(prefix.length).split('/').some((x) => x.startsWith('_') || x.startsWith('.')))
      .sort((a, b) => a.path.localeCompare(b.path));
    const wiki = [], other = [];
    for (const f of files) {
      if (inChapters.has(f.path)) continue;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter || {};
      if (f.extension === 'md' && String(fm.type || '').toLowerCase() === 'wiki') wiki.push(mk(f, f.basename));
      else other.push(mk(f, f.name));
    }
    return [{ label: 'Chapters', items: chapters }, { label: 'Wiki entries', items: wiki }, { label: 'Other files', items: other }].filter((g) => g.items.length);
  }
  // Adds a card for each chosen chapter below the cards already there; nothing that is there moves.
  async addChaptersToCanvas(canvasFile, paths) {
    let added = 0;
    await this.app.vault.process(canvasFile, (text) => {
      let d; try { d = JSON.parse(text || '{}'); } catch { return text; }
      d.nodes = d.nodes || []; d.edges = d.edges || [];
      const have = new Set(d.nodes.filter((n) => n.type === 'file').map((n) => n.file));
      const todo = paths.filter((p) => !have.has(p));
      if (!todo.length) return text;
      const W = 320, H = 260, G = 40, per = 4;
      const y0 = d.nodes.length ? Math.max(...d.nodes.map((n) => (n.y || 0) + (n.height || 0))) + 60 : 0;
      const x0 = d.nodes.length ? Math.min(...d.nodes.map((n) => n.x || 0)) : 0;
      todo.forEach((p, i) => d.nodes.push({ id: Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10), type: 'file', file: p, x: x0 + (i % per) * (W + G), y: y0 + Math.floor(i / per) * (H + G), width: W, height: H }));
      added = todo.length;
      return JSON.stringify(d, null, 2);
    });
    return added;
  }
  async openCanvasChapters(file) {
    const groups = await this.canvasItems(file);
    if (!groups.length) { new Notice('Nothing in this project to add yet.'); return; }
    new CanvasChaptersModal(this.app, this, file, groups).open();
  }
  // The chapters listed in a manuscript note, in its order
  async msCollect(msFile) {
    const m = parseManuscript(await this.app.vault.read(msFile)), out = [];
    for (const name of m.items) {
      const f = this.app.metadataCache.getFirstLinkpathDest(name, msFile.path);
      if (!(f instanceof TFile) || f.extension !== 'md') continue;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter || {};
      out.push({ file: f, name: f.basename, words: this.countWords(exStrip(await this.app.vault.cachedRead(f))), flag: String(fm.flag || '').toLowerCase() });
    }
    return out;
  }
  async exCollect(folder) {
    folder = this.chapterHome(folder);
    const order = await this.folderOrder(folder), out = [], okType = new Set(['', 'chapter', 'scene']);
    for (const e of order) {
      const f = folder.children.find((x) => x.name === e.name);
      if (!(f instanceof TFile) || f.extension !== 'md') continue;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter || {};
      if (!okType.has(String(fm.type || '').toLowerCase())) continue;
      const text = await this.app.vault.cachedRead(f);
      out.push({ file: f, name: f.basename, words: this.countWords(exStrip(text)), flag: String(fm.flag || '').toLowerCase() });
    }
    return out;
  }
  // ---- Replace in project ----
  openReplace(init) {
    const folder = this.projectFolder(this.contextFile());
    if (!folder) { new Notice('Open a note inside a project first.'); return; }
    new ReplaceModal(this, folder, init).open();
  }
  // The notes a replace looks in: every note in the project, in subfolders too, except files and folders whose names start with _
  // (the project's own files and exports) and manuscripts (lists of links). Wiki entries, outlines and cards only when asked.
  rpFiles(folder, opt) {
    const p = folder.path + '/', extra = new Set(['wiki', 'outline', 'cards']);
    return this.app.vault.getMarkdownFiles().filter((f) => {
      if (!f.path.startsWith(p) || f.path.slice(p.length).split('/').some((x) => x.startsWith('_') || x.startsWith('.'))) return false;
      const t = String(((this.app.metadataCache.getFileCache(f) || {}).frontmatter || {}).type || '').toLowerCase();
      if (t === 'manuscript') return false;
      return extra.has(t) ? !!(opt && opt.wiki) : true;
    }).sort((a, b) => a.path.localeCompare(b.path));
  }
  // What a replace would change: [{ file, text, matches }] for each note with at least one match. Nothing is written.
  // opt.also: other spellings to find too (each one the same way as find); a match that overlaps an earlier one is left out.
  async rpScan(folder, find, opt) {
    const re = rpRegex(find, opt), out = [];
    if (!re) return out;
    const res = [re, ...((opt && opt.also) || []).map((x) => rpRegex(x, opt)).filter(Boolean)];
    for (const f of this.rpFiles(folder, opt)) {
      const text = await this.app.vault.read(f);
      let matches = rpFind(text, re);
      if (res.length > 1) {
        const all = res.flatMap((r) => rpFind(text, r)).sort((x, y) => x.from - y.from || y.to - x.to);
        matches = []; for (const mt of all) if (!matches.length || mt.from >= matches[matches.length - 1].to) matches.push(mt);
      }
      if (matches.length) out.push({ file: f, text, matches });
    }
    return out;
  }
  // For "Check wiki spellings": every wiki name or alias that the book (chapters only) also spells a little differently.
  // [{ file, name, kind: 'name' | 'alias', exact, near: [{ text, n }] }]. Other entries' names are never counted as a close spelling.
  async rpSpellCheck(folder) {
    const entries = this.rpWikiEntries(folder), texts = [];
    for (const f of this.rpFiles(folder, {})) texts.push(await this.app.vault.read(f));
    const every = entries.flatMap((e) => [e.file.basename, ...e.aliases]), out = [];
    for (const e of entries) {
      for (const [kind, name] of [['name', e.file.basename], ...e.aliases.map((a) => ['alias', a])]) {
        if (!rpNearOk(name)) continue;
        const counts = new Map(); texts.forEach((t) => rpNear(t, name, counts));
        const near = rpNearList(counts, every);
        if (!near.length) continue;
        const re = rpRegex(name, { wholeWord: true });
        out.push({ file: e.file, name, kind, exact: texts.reduce((s, t) => s + rpFind(t, re).length, 0), near });
      }
    }
    return out;
  }
  // Close spellings of a name in the book (chapters only): [{ text, n }], leaving out the spellings in without.
  async rpNearScan(folder, name, without) {
    const counts = new Map();
    if (!rpNearOk(name)) return [];
    for (const f of this.rpFiles(folder, {})) rpNear(await this.app.vault.read(f), name, counts);
    return rpNearList(counts, [name, ...(without || [])]);
  }
  // The project's wiki entries whose file name or alias is the text being replaced.
  // The project's wiki entries: [{ file, aliases }].
  rpWikiEntries(folder) {
    const p = folder.path + '/', entries = [];
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (!f.path.startsWith(p) || f.name.startsWith('_')) continue;
      const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
      if (!fm || fm.type !== 'wiki') continue;
      let al = fm.aliases || fm.alias || [];
      if (typeof al === 'string') al = al.split(',');
      entries.push({ file: f, aliases: al.map((x) => String(x).trim()).filter(Boolean) });
    }
    return entries;
  }
  rpWikiFind(folder, find, matchCase) {
    return rpWikiHits(this.rpWikiEntries(folder), find, matchCase);
  }
  // Why this wiki entry cannot be renamed to the new text ('' if it can).
  rpWikiProblem(hit, replacement) {
    const why = rpWikiNameProblem(replacement);
    if (why || hit.kind !== 'name') return why;
    const name = rpWikiTarget(hit, replacement);
    if (!name) return 'the new name would be empty';
    const ex = this.app.vault.getAbstractFileByPath(normalizePath(hit.file.parent.path + '/' + name + '.md'));
    return ex && ex !== hit.file ? 'a note called “' + name + '” is already there' : '';
  }
  // Replace the given matches ([{ file, text, matches }], as from rpScan). A note changed since the scan is left alone and listed in skipped.
  // wiki (optional): entries from rpWikiFind to rename too. A name is changed with Obsidian's own rename, so [[links]] to it follow; an alias is changed in the entry's properties.
  // Returns { rec, skipped }; rec is what rpUndo needs, and is also kept as the last replace for the undo command.
  async rpReplace(plan, replacement, find, wiki) {
    const changes = [], skipped = [], renames = [], aliases = [];
    for (const it of plan) {
      if (!it.matches.length) continue;
      let after = null;
      await this.app.vault.process(it.file, (cur) => { if (cur !== it.text) return cur; after = rpApply(cur, it.matches, replacement); return after; });
      if (after === null) skipped.push(it.file.path);
      else changes.push({ path: it.file.path, before: it.text, after, n: it.matches.length });
    }
    const to = String(replacement).trim();
    // Aliases first: the change to the entry's text is undone like any other.
    for (const h of (wiki || []).filter((x) => x.kind === 'alias')) {
      const before = await this.app.vault.read(h.file);
      await this.app.fileManager.processFrontMatter(h.file, (fm) => {
        const key = fm.aliases !== undefined ? 'aliases' : 'alias';
        const list = typeof fm[key] === 'string' ? fm[key].split(',').map((x) => x.trim()) : (fm[key] || []).slice();
        fm[key] = list.map((a) => (String(a).trim() === h.alias ? to : a));
      });
      const after = await this.app.vault.read(h.file), ch = changes.find((c) => c.path === h.file.path);
      if (ch) ch.after = after; else changes.push({ path: h.file.path, before, after, n: 0 });
      aliases.push({ entry: h.file.basename, from: h.alias, to });
    }
    for (const h of (wiki || []).filter((x) => x.kind === 'name')) {
      if (this.rpWikiProblem(h, replacement)) continue;
      const from = h.file.path, dest = normalizePath(h.file.parent.path + '/' + rpWikiTarget(h, replacement) + '.md');
      if (dest === from) continue;
      this.rpOwnRename(dest);
      await this.app.fileManager.renameFile(h.file, dest);
      renames.push({ from, to: dest });
      for (const c of changes) if (c.path === from) c.path = dest;
    }
    // Renaming updates [[links]] in other notes, so what "after" looks like is read again.
    if (renames.length) for (const c of changes) { const f = this.app.vault.getAbstractFileByPath(c.path); if (f instanceof TFile) c.after = await this.app.vault.read(f); }
    const rec = { find: find || '', replacement, changes, renames, aliases, n: changes.reduce((s, c) => s + c.n, 0) };
    if (changes.length || renames.length) this.rpLast = rec;
    return { rec, skipped };
  }
  // Put every note a replace changed back as it was, then give renamed wiki entries their old names back (their [[links]] follow).
  // A note edited since then is left as it is and listed in kept.
  async rpUndo(rec) {
    const restored = [], kept = [];
    for (const ch of rec.changes) {
      const f = this.app.vault.getAbstractFileByPath(ch.path);
      let ok = false;
      if (f instanceof TFile) await this.app.vault.process(f, (cur) => { const b = rpRestore(cur, ch); if (b === null) return cur; ok = true; return b; });
      (ok ? restored : kept).push(ch.path);
    }
    for (const r of (rec.renames || []).slice().reverse()) {
      const f = this.app.vault.getAbstractFileByPath(r.to);
      if (f instanceof TFile && !this.app.vault.getAbstractFileByPath(r.from)) { this.rpOwnRename(r.from); await this.app.fileManager.renameFile(f, r.from); }
      else kept.push(r.to);
    }
    if (this.rpLast === rec) this.rpLast = null;
    return { restored, kept };
  }
  rpNotice(res) {
    const { rec, skipped } = res, files = rec.changes.filter((c) => c.n).length, any = rec.changes.length || (rec.renames || []).length;
    const frag = activeDocument.createDocumentFragment(), box = frag.createDiv({ cls: 'wr-rp-notice' });
    box.createDiv({ text: files ? 'Replaced ' + rec.n + (rec.n === 1 ? ' match' : ' matches') + ' in ' + files + (files === 1 ? ' note.' : ' notes.') : any ? '' : 'Nothing was replaced.' });
    for (const r of rec.renames || []) box.createDiv({ text: 'Renamed the wiki entry “' + r.from.split('/').pop().replace(/\.md$/, '') + '” to “' + r.to.split('/').pop().replace(/\.md$/, '') + '”.' });
    for (const a of rec.aliases || []) box.createDiv({ text: 'Changed the alias “' + a.from + '” to “' + a.to + '” in “' + a.entry + '”.' });
    if (skipped.length) box.createDiv({ text: 'Not changed, because they were edited after the preview: ' + skipped.map((p) => p.split('/').pop().replace(/\.md$/, '')).join(', ') + '.' });
    let note = null;
    if (any) box.createEl('button', { text: 'Undo' }).addEventListener('click', (e) => { e.stopPropagation(); if (note) note.hide(); this.rpUndoNow(rec); });
    note = new Notice(frag, any ? 20000 : 8000);
  }
  async rpUndoNow(rec) {
    rec = rec || this.rpLast;
    if (!rec) { new Notice('There is no replace to undo.'); return; }
    const { restored, kept } = await this.rpUndo(rec);
    let msg = 'Undone: ' + restored.length + (restored.length === 1 ? ' note' : ' notes') + ' put back as they were.';
    const rn = (rec.renames || []).filter((r) => !kept.includes(r.to)).length;
    if (rn) msg += rn === 1 ? ' The wiki entry has its old name again.' : ' The wiki entries have their old names again.';
    if (kept.length) msg += ' Left as they are, because they were edited after the replace: ' + kept.map((p) => p.split('/').pop().replace(/\.md$/, '')).join(', ') + '.';
    new Notice(msg, kept.length ? 15000 : 6000);
  }
  // ---- After a wiki entry is renamed: offer to update the mentions of its old name in the book ----
  // Replace in project renames entries itself (and undo renames them back); those renames are noted here so they do not ask again.
  rpOwnRename(path) { if (!this.rpOwn) this.rpOwn = new Set(); this.rpOwn.add(path); }
  // Any rename in Obsidian (the Wiki view, the file list, a note's title). Waits a moment, so Obsidian has finished updating [[links]].
  // Renamed twice in that moment ("Rose" to "Lily" to "Iris"): one question, about the first name.
  rpOnRename(f, oldPath) {
    if (!(f instanceof TFile) || f.extension !== 'md') return;
    if (this.rpOwn && this.rpOwn.delete(f.path)) return;
    if (!this.rpPending) this.rpPending = new Map();
    const prev = this.rpPending.get(oldPath), origin = prev ? prev.origin : oldPath, path = f.path;
    if (prev) { window.clearTimeout(prev.timer); this.rpPending.delete(oldPath); }
    if (!rpRenamed(origin, path)) return;
    const timer = window.setTimeout(() => {
      this.rpPending.delete(path);
      this.rpRenameCheck(f, origin, path).then((ask) => { if (ask) new RenameMentionsModal(this, ask).open(); })
        .catch((e) => console.error('Writer\u2019s Den rename mentions', e));
    }, 800);
    this.rpPending.set(path, { origin, timer });
  }
  // What to ask after a rename: { folder, find, replace, matchCase, n, files, near }, or null when there is nothing to ask:
  // not a wiki entry, only moved to another folder, not inside a project, renamed again since, or the old name is not in the book,
  // not even in a close spelling (near: [{ text, n }], see rpNear).
  // Only the old file name is looked for (whole word); mentions by an alias stay as they are. Match case is on when the
  // name also appears in lower case in the book ("Rose" the person and "a rose").
  // path: where the rename put the note; if it has moved again since, there is nothing to ask (the later rename asks).
  async rpRenameCheck(f, oldPath, path) {
    const names = rpRenamed(oldPath, f.path);
    if (!names || (path && f.path !== path) || this.app.vault.getAbstractFileByPath(f.path) !== f) return null;
    const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter;
    if (!fm || fm.type !== 'wiki') return null;
    const folder = this.projectFolder(f);
    if (!folder) return null;
    const loose = await this.rpScan(folder, names.from, { wholeWord: true });
    const matchCase = rpCaseMatters(names.from, loose.flatMap((it) => it.matches.map((m) => m.text)));
    const plan = matchCase ? await this.rpScan(folder, names.from, { wholeWord: true, matchCase: true }) : loose;
    const n = plan.reduce((s, it) => s + it.matches.length, 0);
    // Close spellings of the old name ("Ebenezer" when the entry was "Ebinezer"), but not the new name itself.
    const near = await this.rpNearScan(folder, names.from, [names.to]);
    return n || near.length ? { folder, find: names.from, replace: names.to, matchCase, n, files: plan.length, near } : null;
  }
  async openCompile(folder, only) {
    if (!folder) {
      folder = this.projectFolder(this.contextFile());
      if (!folder) { const ps = this.allProjects(); if (ps.length) folder = this.app.vault.getAbstractFileByPath(ps[0].path); }
      if (!folder) { const f = this.contextFile(); folder = f && f.parent; }
    }
    if (!folder) { new Notice('Open a note inside a project first.'); return; }
    const chapters = only || await this.exCollect(folder);
    if (!chapters.length) { new Notice(only ? 'This manuscript has no chapters yet.' : 'No chapters found in ' + folder.name + '. Chapters are the notes in the project’s chapters folder, or directly in the project folder in older projects (not outlines, wiki notes or files starting with _).'); return; }
    new CompileModal(this, folder, chapters).open();
  }
  // PDF: print the page with Obsidian's own Chromium. If that is not available, the HTML file is kept so it can be printed to PDF by hand.
  async exPdf(htmlPath, pageNumbers) {
    let remote = null;
    try { remote = window.require('electron').remote; } catch { /* not desktop */ }
    if (!remote || !remote.BrowserWindow || !this.app.vault.adapter.getFullPath) return null;
    const win = new remote.BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    try {
      await win.loadFile(this.app.vault.adapter.getFullPath(htmlPath));
      await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(function () { return 1; }) : 1');
      const buf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: false, preferCSSPageSize: true, displayHeaderFooter: !!pageNumbers, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;text-align:center;font-size:9px;font-family:serif;color:#444"><span class="pageNumber"></span></div>' });
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    } finally { try { win.destroy(); } catch { /* already gone */ } }
  }
  async compileBook(folder, chosen, o) {
    const ad = this.app.vault.adapter;
    let notepad = null;
    if (o.comments || o.tasks) {
      const sf = this.app.vault.getAbstractFileByPath(this.projectNotepadPath(folder.path));
      if (sf instanceof TFile) notepad = parseNotepad(await this.app.vault.read(sf));
    }
    const chapters = [];
    const pf = this.app.vault.getAbstractFileByPath(normalizePath(folder.path + '/_project.md'));
    const style = this.citeStyleFor(pf instanceof TFile ? pf : null);
    const raw = [];
    const notes = [];
    for (const ch of chosen) raw.push(exFootnotes(await this.app.vault.read(ch.file), notes));
    const cb = this.settings.cite.on !== false ? await this.citeBook(raw, style, { fields: o.format === 'docx', notes }) : null;
    for (const [ci, ch] of chosen.entries()) {
      const text = cb ? cb.texts[ci] : raw[ci];
      const entries = notepad ? notepad.comments.filter((c) => c.path === ch.file.path) : [];
      chapters.push({ name: ch.name, text, notes: exNotes(entries, o) });
    }
    const book = exBook(chapters, o);
    if (o.tasks && notepad && notepad.tasks.length) {
      const blocks = notepad.tasks.map((t) => ({ t: 'p', runs: [{ text: (t.done ? '☑ ' : '☐ ') + t.text, b: false, i: false }], rtl: exIsRtl(t.text), note: true }));
      book.chapters.push({ title: 'Open tasks', blocks, rtl: false });
    }
    const refs = this.citeRefsChapter(cb, style, book.rtl);
    if (refs) book.chapters.push(refs);
    book.notes = notes;
    if (cb && cb.fields) { book.fields = cb.fields; book.zoteroStyle = style; book.noteStyle = cb.noteStyle; if (refs) refs.bibField = true; }
    const cnote = this.citeBookNote(cb);
    const done = (r) => { if (cnote) r.note = (r.note ? r.note + ' ' : 'Exported to ' + r.path + '. ') + cnote; return r; };
    const dir = normalizePath(folder.path + '/_export');
    if (!(await ad.exists(dir))) await ad.mkdir(dir);
    const base = (o.title.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Book');
    const path = (ext) => dir + '/' + base + '.' + ext;
    const f = o.format;
    if (f === 'docx') { const p = path('docx'); await ad.writeBinary(p, exDocx(book).buffer); return done({ path: p }); }
    if (f === 'epub') { const p = path('epub'); await ad.writeBinary(p, exEpub(book).buffer); return done({ path: p }); }
    if (f === 'md') { const p = path('md'); await ad.write(p, exMarkdown(book)); return done({ path: p }); }
    if (f === 'txt') { const p = path('txt'); await ad.write(p, exPlain(book)); return done({ path: p }); }
    const hp = path('html'); await ad.write(hp, exHtmlDoc(book));
    let pdf = null; try { pdf = await this.exPdf(hp, o.pageNumbers); } catch (e) { console.error('PDF', e); }
    if (pdf) { const p = path('pdf'); await ad.writeBinary(p, pdf); try { await ad.remove(hp); } catch { /* keep it */ } return done({ path: p }); }
    return done({ path: hp, note: 'Could not make the PDF directly here, so I saved a web page instead: ' + hp + '. Open it in a browser and print to PDF.' });
  }
  applyZenBar() { for (const m of ['hover', 'show', 'hide']) document.body.classList.toggle('wr-zenbar-' + m, this.settings.zenBar === m); }
  updateZenCount() {
    let el = this.zenCountEl;
    if (!this.zen || !this.settings.zenCount) { if (el) { el.remove(); this.zenCountEl = null; } return; }
    if (!el || !el.isConnected) { el = document.body.createDiv({ cls: 'wr-zen-count' }); this.zenCountEl = el; }
    const v = this.app.workspace.getActiveViewOfType(MarkdownView), m = this.settings.zenCountMode, parts = [];
    if (v && v.editor && m !== 'session') parts.push(this.countWords(v.editor.getValue()).toLocaleString() + ' words');
    if (m !== 'chapter') { const w = this.ss ? this.ss.words : 0; parts.push((w >= 0 ? '+' : '') + w + ' today'); }
    el.setText(parts.join('  ·  '));
    // The count lives on <body>, outside the pane, so take its color from the pane (Parchment, Lamplight, or the plain theme when the look is off).
    if (v) { const c = getComputedStyle(v.containerEl).getPropertyValue('--text-muted').trim(); if (c) el.style.color = c; }
  }
  updateSessionUI() {
    this.updateZenCount();
    const s = this.settings, t = this.ss.timer, el = this.sessionEl;
    if (el) {
      el.style.display = s.sessionChip ? '' : 'none';
      const parts = [];
      if (t.running || t.elapsed > 0) parts.push(this.timerText());
      if (s.goalWords) parts.push(this.goalValue() + '/' + s.goalWords);
      else if (this.ss.words) parts.push((this.ss.words > 0 ? '+' : '') + this.ss.words + ' words');
      el.setText(parts.length ? parts.join(' · ') : 'Session');
      el.toggleClass('is-on', t.running);
      el.setAttribute('aria-label', 'Writing session: timer and word goal');
    }
    this.refreshSessionPanel();
  }
  toggleSessionPanel() {
    if (this.sp) { this.closeSessionPanel(); return; }
    const s = this.settings, ss = this.ss;
    const el = document.body.createDiv({ cls: 'wr-sess-panel' });
    const head = el.createDiv({ cls: 'wr-sess-head' });
    head.createSpan({ text: 'Writing session', cls: 'wr-sess-title' });
    const x = head.createDiv({ cls: 'clickable-icon' });
    setIcon(x, 'x');
    x.addEventListener('click', () => this.closeSessionPanel());

    const time = el.createDiv({ cls: 'wr-sess-time' });
    const row = el.createDiv({ cls: 'wr-sess-row' });
    const start = row.createEl('button', { cls: 'mod-cta' });
    start.addEventListener('click', () => this.timerToggle());
    const reset = row.createEl('button', { text: 'Reset timer' });
    reset.addEventListener('click', () => { ss.timer.running = false; ss.timer.elapsed = 0; this.updateSessionUI(); });

    const presets = el.createDiv({ cls: 'wr-sess-row' });
    presets.createSpan({ cls: 'wr-sess-label', text: 'Countdown' });
    const setMin = async (m) => { s.timerMinutes = m; ss.timer.duration = m * 60000; ss.timer.elapsed = 0; ss.timer.running = false; await this.saveSettings(); this.updateSessionUI(); };
    const pb = [];
    for (const m of [0, 15, 25, 45, 60]) {
      const b = presets.createEl('button', { cls: 'wr-sess-chip-btn', text: m ? String(m) : 'Off' });
      b.addEventListener('click', () => setMin(m));
      pb.push([m, b]);
    }
    const custom = presets.createEl('input', { cls: 'wr-sess-num', attr: { type: 'number', min: '0', placeholder: 'min' } });
    custom.addEventListener('change', () => setMin(Math.max(0, parseInt(custom.value, 10) || 0)));

    el.createDiv({ cls: 'wr-sess-sep' });
    const words = el.createDiv({ cls: 'wr-sess-words' });
    const goalRow = el.createDiv({ cls: 'wr-sess-row' });
    goalRow.createSpan({ cls: 'wr-sess-label', text: 'Word goal' });
    const goalIn = goalRow.createEl('input', { cls: 'wr-sess-num', attr: { type: 'number', min: '0', placeholder: '0 = none' } });
    goalIn.value = s.goalWords ? String(s.goalWords) : '';
    goalIn.addEventListener('change', async () => { s.goalWords = Math.max(0, parseInt(goalIn.value, 10) || 0); this.ss.goalHit = false; await this.saveSettings(); this.updateSessionUI(); this.checkGoal(); });
    const scope = goalRow.createEl('select', { cls: 'dropdown' });
    for (const [k, l] of [['day', 'per day'], ['session', 'this session']]) { const o = scope.createEl('option', { text: l, value: k }); if (s.goalScope === k) o.selected = true; }
    scope.addEventListener('change', async () => { s.goalScope = scope.value; this.ss.goalHit = false; await this.saveSettings(); this.updateSessionUI(); });
    const bar = el.createDiv({ cls: 'wr-sess-bar' });
    const fill = bar.createDiv({ cls: 'wr-sess-fill' });
    const ns = el.createEl('button', { text: 'New session', cls: 'wr-sess-new' });
    ns.addEventListener('click', () => this.newSession());
    const lg = el.createEl('button', { text: 'Writing log', cls: 'wr-sess-new' });
    lg.addEventListener('click', () => { this.closeSessionPanel(); new WritingLogModal(this.app, this).open(); });

    this.sp = { el, time, start, words, fill, pb, custom };
    this._spOut = (e) => { if (this.sp && !el.contains(e.target) && !(this.sessionEl && this.sessionEl.contains(e.target))) this.closeSessionPanel(); };
    this._spKey = (e) => { if (e.key === 'Escape' && this.sp) this.closeSessionPanel(); };
    window.setTimeout(() => { document.addEventListener('mousedown', this._spOut, true); document.addEventListener('keydown', this._spKey, true); }, 0);
    this.refreshSessionPanel();
  }
  closeSessionPanel() {
    if (!this.sp) return;
    this.sp.el.remove(); this.sp = null;
    document.removeEventListener('mousedown', this._spOut, true);
    document.removeEventListener('keydown', this._spKey, true);
  }
  refreshSessionPanel() {
    const p = this.sp;
    if (!p) return;
    const s = this.settings, t = this.ss.timer;
    p.time.setText(this.timerText());
    p.start.setText(t.running ? 'Pause' : (t.elapsed > 0 && !(t.duration && t.elapsed >= t.duration) ? 'Resume' : 'Start'));
    for (const [m, b] of p.pb) b.toggleClass('is-active', (s.timerMinutes || 0) === m);
    const w = this.ss.words;
    p.words.setText('Written: ' + (w > 0 ? '+' : '') + w + ' this session · ' + this.dayWords() + ' today');
    const g = s.goalWords;
    p.fill.style.width = g ? Math.min(100, Math.round(this.goalValue() / g * 100)) + '%' : '0%';
  }

  // Text size for the writing pane only (Cmd +/- in Obsidian scales the whole interface).
  async bumpFont(dir) {
    const s = this.settings;
    if (dir === 0) s.fontSize = 0;
    else {
      let cur = s.fontSize;
      if (!cur) cur = parseFloat(getComputedStyle(document.body).getPropertyValue('--font-text-size')) || 16;
      s.fontSize = Math.max(10, Math.min(48, Math.round(cur) + dir));
    }
    await this.saveSettings();
    this.refresh();
    new Notice(s.fontSize ? 'Text size: ' + s.fontSize + ' px' : 'Text size: default');
  }

  // ---- typing sounds: made on the fly with the Web Audio API, so no sound files are needed ----
  audio() {
    if (!this._ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this._ac = new AC();
      const len = Math.floor(this._ac.sampleRate * 0.08);
      const buf = this._ac.createBuffer(1, len, this._ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
    }
    if (this._ac.state === 'suspended') this._ac.resume();
    return this._ac;
  }
  onKeySound(e) {
    const mode = this.settings.keySound;
    if (mode === 'off' || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (!t || !t.closest || !t.closest('.cm-content')) return;
    const host = t.closest('.workspace-leaf-content');
    if (!host || !host.classList.contains('wr-on')) return;
    let kind = null;
    if (e.key === ' ') kind = 'space';
    else if (e.key === 'Enter') kind = 'enter';
    else if (e.key === 'Backspace' || e.key === 'Delete') {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (view && this.hemApplies(view) && this.settings.hem.backspace) return;   // Hemingway blocks it: stay silent
      kind = 'back';
    } else if (e.key.length === 1) kind = 'key';
    if (kind) this.playKey(kind, mode);
  }
  // The Typewriter sound plays recordings from a vault folder. Files are sorted by name: "return"/"carriage" = Enter, "space" = space bar,
  // "back"/"delete" = Backspace, long typing sequences and bells are skipped, any other short clip is a key strike.
  async loadSoundPack(quiet) {
    const ad = this.app.vault.adapter, root = normalizePath(this.settings.soundFolder || 'Typewriter sounds');
    const pack = { key: [], space: [], back: [], enter: [] }, paths = [];
    const walk = async (dir, depth) => {
      let l; try { l = await ad.list(dir); } catch { return; }
      for (const p of l.files) if (/\.(mp3|wav|ogg|m4a|flac)$/i.test(p)) paths.push(p);
      if (depth < 2) for (const f of l.folders) await walk(f, depth + 1);
    };
    await walk(root, 0);
    const ac = this.audio();
    if (ac) for (const p of paths) {
      const base = p.split('/').pop().toLowerCase();
      const ret = /return|carriage|enter|newline/.test(base);
      if (!ret && /typing|fast|slow|sequence|multiple|loop|ambien|roll|paper|rapid|series|long|bell|ding/.test(base)) continue;
      let kind = ret ? 'enter' : /space/.test(base) ? 'space' : /back|delete/.test(base) ? 'back' : 'key';
      try {
        const buf = await ac.decodeAudioData(await ad.readBinary(p));
        if (kind === 'enter' ? buf.duration > 8 : buf.duration > 1.5) continue;
        pack[kind].push(buf);
      } catch (e) { console.warn('Writer’s Den: could not read sound', p, e); }
    }
    this._pack = pack; this._packFor = root;
    const n = pack.key.length + pack.space.length + pack.back.length + pack.enter.length;
    if (!quiet || !n) new Notice(n ? 'Typewriter sounds: ' + pack.key.length + ' keys, ' + pack.space.length + ' space, ' + pack.enter.length + ' return, ' + pack.back.length + ' backspace' : 'No sounds found in "' + root + '". Put the sound files in that folder (the soft sound plays meanwhile).');
    return pack;
  }
  playPack(kind) {
    const pk = this._pack, ac = this.audio();
    if (!pk || !ac) return false;
    let list = pk[kind], rate = 1, gain = 1;
    if (!list || !list.length) { list = pk.key; if (kind === 'back') { rate = 1.12; gain = 0.7; } }
    if (!list.length) return false;
    const src = ac.createBufferSource(); src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
    const g = ac.createGain(); g.gain.value = Math.max(0, Math.min(1, this.settings.keyVolume)) * gain;
    src.connect(g); g.connect(ac.destination); src.start();
    return true;
  }
  playKey(kind, mode) {
    const ac = this.audio();
    if (!ac) return;
    if (mode === 'typewriter') {
      if (this._packFor === normalizePath(this.settings.soundFolder || 'Typewriter sounds') && this._pack) { if (this.playPack(kind)) return; }
      else if (!this._packLoading) { this._packLoading = this.loadSoundPack(true).catch((e) => console.error(e)).finally(() => { this._packLoading = null; }); }
    }
    const now = ac.currentTime, vol = Math.max(0, Math.min(1, this.settings.keyVolume));
    const out = ac.createGain();
    out.gain.value = vol;
    out.connect(ac.destination);
    const jitter = 0.85 + Math.random() * 0.3;
    const burst = (freq, q, peak, dur, type) => {
      const src = ac.createBufferSource(); src.buffer = this._noise;
      const f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq * jitter; f.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(peak, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(f); f.connect(g); g.connect(out);
      src.start(now); src.stop(now + dur + 0.02);
    };
    const thump = (freq, peak, dur) => {
      const o = ac.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(freq * jitter, now);
      o.frequency.exponentialRampToValueAtTime(freq * 0.5, now + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(peak, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(g); g.connect(out);
      o.start(now); o.stop(now + dur + 0.02);
    };
    if (kind === 'key') { burst(900, 0.8, 0.5, 0.035, 'lowpass'); thump(140, 0.5, 0.05); }
    else if (kind === 'space') { burst(600, 0.7, 0.55, 0.05, 'lowpass'); thump(100, 0.7, 0.07); }
    else if (kind === 'back') burst(700, 0.8, 0.4, 0.03, 'lowpass');
    else if (kind === 'enter') { burst(800, 0.7, 0.6, 0.12, 'lowpass'); thump(80, 1, 0.12); }
  }

  followShelf() {
    for (const l of this.app.workspace.getLeavesOfType(SH_VIEW)) if (l.view && l.view.ui) l.view.ui.followContext();
    if (this.drOverlay) this.drOverlay.ui.followContext();
  }
  async toggleShelf() {
    const ws = this.app.workspace;
    const ex = ws.getLeavesOfType(SH_VIEW);
    if (ex.length) { ex.forEach((l) => l.detach()); this.updateStatus(); return; }
    const leaf = ws.getLeftLeaf(false);
    if (!leaf) { new Notice('No left sidebar to open the Shelf in.'); return; }
    await leaf.setViewState({ type: SH_VIEW, active: true });
    ws.revealLeaf(leaf);
    this.updateStatus();
  }

  slideNotepad() {
    this.makeOverlay();
    const o = this.spOverlay;
    if (o.panel.classList.contains('is-open')) o.forceClose(); else { o.open(); window.setTimeout(() => o.ui.focusAdd && 0, 0); }
  }
  async toggleNotepad() {
    if (this.zen) {
      this.makeOverlay();
      const o = this.spOverlay;
      if (o.panel.classList.contains('is-open')) o.forceClose(); else o.open();
      return;
    }
    const ex = this.app.workspace.getLeavesOfType(NP_VIEW);
    if (ex.length) { ex.forEach((l) => l.detach()); this.updateStatus(); return; }
    await this.openNotepad();
  }

  async openNotepad(tab, focusAdd, quiet) {
    if (this.zen) {
      this.makeOverlay();
      const o = this.spOverlay;
      if (tab) o.ui.tab = tab;
      o.open();
      if (focusAdd) window.setTimeout(() => o.ui.focusAdd(), 80);
      return;
    }
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(NP_VIEW)[0];
    if (!leaf) {
      leaf = ws.getRightLeaf(false);
      if (!leaf) { if (!quiet) new Notice('No right sidebar to open the Notepad in.'); return; }
      await leaf.setViewState({ type: NP_VIEW, active: true });
    }
    ws.revealLeaf(leaf);
    const ui = leaf.view && leaf.view.ui;
    if (ui) {
      if (tab) ui.tab = tab;
      await ui.reload(true);
      if (focusAdd) ui.focusAdd();
    }
    this.updateStatus();
  }

  // In Zen the sidebars are gone, so the notepad slides in from the right edge when the mouse rests there.
  makeOverlay() {
    if (this.spOverlay) return;
    const zone = document.body.createDiv({ cls: 'wr-np-zone' });
    const panel = document.body.createDiv({ cls: 'wr-np-overlay wr-np' });
    const side = this.settings.slideSide || 'right';
    zone.addClass('wr-side-' + side); panel.addClass('wr-side-' + side);
    const ui = new NotepadUI(this, panel);
    let tIn = null, tOut = null;
    const open = () => { window.clearTimeout(tOut); panel.classList.add('is-open'); ui.reload(true); };
    const forceClose = () => { window.clearTimeout(tIn); window.clearTimeout(tOut); ui.editing = false; if (this.spOverlay) this.spOverlay.pinned = false; panel.classList.remove('is-open'); };
    const softClose = () => {
      if (this.spOverlay && this.spOverlay.pinned) return;
      const a = document.activeElement;
      if (ui.editing || (a && panel.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName))) return;
      panel.classList.remove('is-open');
    };
    zone.addEventListener('mouseenter', () => { window.clearTimeout(tOut); tIn = window.setTimeout(open, 250); });
    zone.addEventListener('mouseleave', () => window.clearTimeout(tIn));
    zone.addEventListener('dragenter', () => { if (ui.dragNote({})) open(); });
    panel.addEventListener('mouseenter', () => window.clearTimeout(tOut));
    panel.addEventListener('mouseleave', () => { tOut = window.setTimeout(softClose, 500); });
    // While a note is being dragged, widen the edge strip so the panel opens before Obsidian offers a new split.
    const dragOn = (e) => {
      const t = e.target && e.target.closest ? e.target.closest('.workspace-tab-header, .nav-file-title, .wr-sh-tile') : null;
      if (!t) return;
      let path = null;
      if (t.classList.contains('nav-file-title')) path = t.getAttribute('data-path');
      else if (t.classList.contains('workspace-tab-header')) { const lf = this.app.workspace.getLeavesOfType('markdown').find((l) => l.tabHeaderEl === t); path = lf && lf.view && lf.view.file ? lf.view.file.path : null; }
      if (path) { if (!/\.md$/.test(path)) return; this.dragFile = path; zone.addClass('is-drag'); }
      else window.setTimeout(() => { if (this.dragFile) zone.addClass('is-drag'); }, 0);
    };
    const dragOff = () => { zone.removeClass('is-drag'); window.setTimeout(() => { this.dragFile = null; }, 50); };
    document.addEventListener('dragstart', dragOn, true);
    document.addEventListener('dragend', dragOff, true);
    document.addEventListener('drop', dragOff, true);
    zone.addEventListener('dragover', (e) => { if (ui.dragNote({})) { e.preventDefault(); e.stopPropagation(); open(); } });
    this._dragCleanup = () => { document.removeEventListener('dragstart', dragOn, true); document.removeEventListener('dragend', dragOff, true); document.removeEventListener('drop', dragOff, true); };
    this.spOverlay = { zone, panel, ui, open, forceClose };
    ui.reload(true);
  }
  // The Shelf also slides in from the left edge.
  makeShelfOverlay() {
    if (this.drOverlay) return;
    const zone = document.body.createDiv({ cls: 'wr-sh-zone' });
    const panel = document.body.createDiv({ cls: 'wr-sh-overlay wr-sh' });
    const dside = this.settings.shelfSide || 'left';
    zone.addClass('wr-side-' + dside); panel.addClass('wr-side-' + dside);
    const ui = new ShelfUI(this, panel);
    let tIn = null, tOut = null;
    const open = () => { window.clearTimeout(tOut); panel.classList.add('is-open'); ui.followContext(); };
    const forceClose = () => { window.clearTimeout(tIn); window.clearTimeout(tOut); panel.classList.remove('is-open'); };
    const softClose = () => {
      const a = document.activeElement;
      if (a && panel.contains(a) && (a === panel || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
      if (document.querySelector('.modal-container, .menu')) return;
      panel.classList.remove('is-open');
    };
    zone.addEventListener('mouseenter', () => { window.clearTimeout(tOut); tIn = window.setTimeout(open, 250); });
    zone.addEventListener('mouseleave', () => window.clearTimeout(tIn));
    panel.addEventListener('mouseenter', () => window.clearTimeout(tOut));
    panel.addEventListener('mouseleave', () => { tOut = window.setTimeout(softClose, 500); });
    ui.onPicked = forceClose;
    ui.onEscape = forceClose;
    this.drOverlay = { zone, panel, ui, open, forceClose };
    ui.start();
  }
  destroyShelfOverlay() {
    if (!this.drOverlay) return;
    this.drOverlay.zone.remove(); this.drOverlay.panel.remove();
    this.drOverlay = null;
  }
  async focusShelfList() {
    const ws = this.app.workspace;
    const leaf = ws.getLeavesOfType(SH_VIEW)[0];
    if (leaf) { ws.revealLeaf(leaf); window.setTimeout(() => { if (leaf.view && leaf.view.ui) leaf.view.ui.focusList(); }, 60); return; }
    this.makeShelfOverlay();
    const o = this.drOverlay;
    o.open();
    window.setTimeout(() => o.ui.focusList(), 140);
  }
  slideShelf() {
    this.makeShelfOverlay();
    const o = this.drOverlay;
    if (o.panel.classList.contains('is-open')) o.forceClose(); else o.open();
  }
  destroyOverlay() {
    if (!this.spOverlay) return;
    if (this._dragCleanup) { this._dragCleanup(); this._dragCleanup = null; }
    this.spOverlay.zone.remove(); this.spOverlay.panel.remove();
    this.spOverlay = null;
  }

  // Put text into the note you were writing in, at the cursor.
  insertIntoNote(text) {
    const all = this.noteLeaves();
    const leaf = all.includes(this.lastMdLeaf) ? this.lastMdLeaf : (this.pinnedLeaf && all.includes(this.pinnedLeaf) ? this.pinnedLeaf : all[0]);
    const view = leaf && leaf.view;
    if (view instanceof MarkdownView && view.editor) { view.editor.replaceSelection(text); new Notice('Inserted'); }
    else new Notice('Open a note first.');
  }

  // ---- drawing ----
  scheduleRefresh() {
    if (this._raf) return;
    this._raf = window.requestAnimationFrame(() => { this._raf = null; this.refresh(); });
  }

  refresh() {
    const targets = new Set(this.active ? this.targetLeaves() : []);
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      if (targets.has(leaf)) this.decorate(leaf); else this.undecorate(leaf);
    }
    this.updateStatus();
  }

  // ---- chips: the status bar keeps the window-level ones; the Den bar (inside each writing pane) holds the writing ones ----
  makeChip(el, label, lit, tip, fn) {
    const c = el.createSpan({ cls: 'wr-chip' + (lit ? ' is-on' : ''), text: label });
    c.setAttr('title', tip);
    c.addEventListener('click', fn);
    return c;
  }
  updateStatus() {
    this.paintSidePanes();
    if (this.ribbonEl) this.ribbonEl.classList.toggle('wr-ribbon-lit', !!this.active);
    // Our own status-bar item stays empty (Obsidian's bar keeps only Obsidian's items); the Den bar in the pane holds all the chips.
    if (this.statusEl) { this.statusEl.empty(); this.statusEl.hide(); }
    this.renderDenBars();
  }
  placeSession(parent) {
    const el = this.sessionEl; if (!el) return;
    if (!this._sessHome) this._sessHome = el.parentElement;
    const home = parent || this._sessHome;
    if (home && el.parentElement !== home) home.appendChild(el);
  }
  // One bar, in the writing pane, always there: [Den | writing aids] on the left, [Shelf Pad Focus Zen | session] on the right.
  renderDenBars() {
    const s = this.settings, ws = this.app.workspace;
    const target = this.targetLeaves()[0] || this.noteLeaves()[0] || null;
    const keep = target && target.view instanceof MarkdownView ? target : null;
    for (const leaf of ws.getLeavesOfType('markdown')) {
      const view = leaf.view;
      if (!(view instanceof MarkdownView) || leaf === keep) continue;
      const b = view.containerEl.querySelector(':scope > .wr-denbar'); if (b) b.remove();
    }
    if (!keep) { this.placeSession(null); return; }
    const view = keep.view, on = this.active && view.containerEl.classList.contains('wr-on');
    let bar = view.containerEl.querySelector(':scope > .wr-denbar');
    if (!bar) bar = view.containerEl.createDiv({ cls: 'wr-denbar' });
    if (this.sessionEl && bar.contains(this.sessionEl)) this.placeSession(null);
    bar.empty();
    const chip = (...a) => this.makeChip(bar, ...a);
    const sep = () => bar.createSpan({ cls: 'wr-bar-sep' });
    chip('\u270E Den ' + (this.active ? 'on' : 'off'), this.active, 'Writer\u2019s Den on/off', () => this.toggleRoom());
    if (on) {
      sep();
      chip('Band', s.frame, 'Focus band on/off', () => this.flip('frame'));
      chip('Glow', s.glow.on, 'Lamp glow on/off (strength and size are in settings)', () => { s.glow.on = !s.glow.on; this.saveSettings(); this.refresh(); });
      chip('Type', s.typewriter, 'Typewriter scrolling on/off', () => this.flip('typewriter'));
      sep();
      chip('Look: ' + s.paper, s.paper !== 'off', 'Cycle the look: auto, Lamplight, Parchment, Library, off', () => this.cyclePaper());
      chip('Page', s.pageLook, 'Page look on/off', () => this.flip('pageLook'));
      sep();
      chip('+ Pane', false, 'Add another tab to Writer’s Den (or remove one)', (e) => this.addPaneMenu(e));
      sep();
      chip('Hemingway', this.hemingway, 'Hemingway on/off', () => this.toggleHemingway());
      if (s.cite.on && this.zot && this.zot.loaded) chip('Cite', false, 'Insert a citation at the cursor', () => this.openCite(view.editor));
      chip(this.proseChipText(), s.prose.on, 'Prose check on/off (right-click: what the colors mean)', () => this.toggleProse()).addEventListener('contextmenu', (e) => { e.preventDefault(); new ProseLegend(this.app).open(); });
    }
    if (on) {
      sep();
      chip('Focus', !!this.focus, 'Focus view: this note on a paper in the middle, everything else dimmed', () => this.toggleFocus());
      chip('Zen', this.zen, 'Zen on/off', () => this.toggleZen());
    }
    if (on) sep();
    this.placeSession(bar);
  }

  decorate(leaf) {
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) return;
    const el = view.containerEl, s = this.settings;
    el.classList.add('wr-on');
    el.classList.toggle('wr-tw', !!s.typewriter);
    el.classList.toggle('wr-tw-top', !!(s.twTopSpace || s.typewriter));
    el.classList.toggle('wr-noframe', !s.frame);
    el.classList.toggle('wr-noglow', !s.glow.on);
    el.classList.toggle('wr-novig', !s.glow.vignette);
    el.style.setProperty('--wr-glow', String(s.glow.strength / 100));
    el.classList.toggle('wr-page', !!s.pageLook);
    el.classList.toggle('wr-just', !!(s.pageLook && s.pageJustify));
    el.classList.toggle('wr-grips-hover', s.grips === 'hover');
    el.classList.toggle('wr-grips-off', s.grips === 'off');
    { const now = this.lookNow(); for (const p of ['lamplight', 'parchment', 'library']) el.classList.toggle('wr-paper-' + p, now === p); }
    const foc = !!(this.focus && this.focus.leaf === leaf);
    el.classList.toggle('wr-focus', foc);
    el.style.setProperty('--file-line-width', (foc ? Math.max(300, s.focusWidth - 120) : s.textWidth) + 'px');
    el.style.setProperty('--line-height-normal', String(s.lineHeight));
    el.style.setProperty('--wr-dim', String(s.dim));
    const fsz = foc ? s.focusSize : s.fontSize;
    if (fsz) { el.style.setProperty('--font-text-size', fsz + 'px'); el.style.setProperty('--wr-fs', fsz + 'px'); } else { el.style.removeProperty('--font-text-size'); el.style.removeProperty('--wr-fs'); }
    if (s.font && s.font.trim()) el.style.setProperty('--font-text', s.font); else el.style.removeProperty('--font-text');

    // Small icons in the pane's tab, like Obsidian's pin icon: a pen = Writer’s Den is on here,
    // a keyboard = typewriter scrolling, a lock = Hemingway (forward only).
    const tab = leaf.tabHeaderEl;
    if (tab) {
      tab.querySelectorAll('.wr-tab-icon').forEach((n) => n.remove());
      const box = tab.querySelector('.workspace-tab-header-status-container') || tab.querySelector('.workspace-tab-header-inner');
      if (box) {
        const icons = [['pen-tool', true, 'Writer’s Den is on in this pane'],
          ['keyboard', !!s.typewriter, 'Typewriter scrolling is on'],
          ['lock', this.hemingway, 'Hemingway is on: forward only']].filter((x) => x[1]);
        for (const [name, , tip] of icons.reverse()) {
          const ic = document.createElement('div');
          ic.className = 'workspace-tab-header-status-icon wr-tab-icon';
          box.prepend(ic);
          setIcon(ic, name);
          ic.setAttribute('aria-label', tip);
        }
      }
    }

    let parts = this.parts.get(leaf);
    if (!parts) {
      const c = view.contentEl;
      parts = {
        top: c.createDiv({ cls: 'wr-mask wr-mask-top' }),
        bottom: c.createDiv({ cls: 'wr-mask wr-mask-bottom' }),
        gt: c.createDiv({ cls: 'wr-grip wr-grip-v wr-grip-top', attr: { title: 'Drag to resize the focus band' } }),
        gb: c.createDiv({ cls: 'wr-grip wr-grip-v wr-grip-bottom', attr: { title: 'Drag to resize the focus band' } }),
        gl: c.createDiv({ cls: 'wr-grip wr-grip-h', attr: { title: 'Drag to change the text width' } }),
        gr: c.createDiv({ cls: 'wr-grip wr-grip-h', attr: { title: 'Drag to change the text width' } }),
        glow: c.createDiv({ cls: 'wr-glow' }),
        vig: c.createDiv({ cls: 'wr-vig' }),
        ro: new ResizeObserver(() => this.measure(leaf)),
      };
      parts.ro.observe(c);
      for (const [g, ch] of [[parts.gt, '\u25B2'], [parts.gb, '\u25BC']]) {
        const row = g.createDiv({ cls: 'wr-arrows' });
        for (let i = 0; i < 5; i++) row.createSpan({ text: ch });
      }
      for (const g of [parts.gt, parts.gb]) g.addEventListener('pointerdown', (e) => this.startDrag(leaf, 'v', e));
      for (const g of [parts.gl, parts.gr]) g.addEventListener('pointerdown', (e) => this.startDrag(leaf, 'h', e));
      this.parts.set(leaf, parts);
    }
    this.measure(leaf);
  }

  undecorate(leaf) {
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) return;
    const el = view.containerEl;
    el.classList.remove('wr-on', 'wr-just', 'wr-focus', 'wr-tw', 'wr-tw-top', 'wr-page', 'wr-noframe', 'wr-grips-hover', 'wr-grips-off', 'wr-noglow', 'wr-novig', 'wr-paper-lamplight', 'wr-paper-parchment', 'wr-paper-library');
    el.querySelectorAll(':scope > .wr-denbar').forEach((n) => n.remove());
    if (leaf.tabHeaderEl) leaf.tabHeaderEl.querySelectorAll('.wr-tab-icon').forEach((n) => n.remove());
    for (const v of ['--wr-glow', '--file-line-width', '--line-height-normal', '--wr-dim', '--wr-pad', '--font-text', '--font-text-size', '--wr-fs']) el.style.removeProperty(v);
    this.dropParts(leaf);
  }

  dropParts(leaf) {
    const parts = this.parts.get(leaf);
    if (!parts) return;
    parts.ro.disconnect();
    for (const k of ['top', 'bottom', 'gt', 'gb', 'gl', 'gr', 'glow', 'vig']) parts[k].remove();
    this.parts.delete(leaf);
  }

  lineHeightPx(view) {
    const line = view.contentEl.querySelector('.cm-line');
    if (line) {
      const cs = getComputedStyle(line);
      const lh = parseFloat(cs.lineHeight);
      if (isFinite(lh)) return lh;
      const fs = parseFloat(cs.fontSize);
      if (isFinite(fs)) return fs * this.settings.lineHeight;
    }
    return 28;
  }

  // Horizontal center of the text column, in the pane's own coordinates (the scrollbar is not part of it).
  columnCenter(view) {
    const c = view.contentEl, sc = [...c.querySelectorAll('.cm-scroller, .markdown-preview-view')].find((e) => e.clientWidth > 0) || c;
    const cr = c.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    return { cx: sr.left - cr.left + sc.clientWidth / 2, width: sc.clientWidth };
  }

  measure(leaf) {
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) return;
    const h = view.contentEl.clientHeight;
    if (!h) return;
    const s = this.settings;
    const line = this.lineHeightPx(view);
    view.containerEl.style.setProperty('--wr-pad', Math.max(0, h / 2 - line / 2) + 'px');
    const parts = this.parts.get(leaf);
    if (!parts) return;
    const band = s.frame ? Math.min(h, line * s.bandLines) : h;
    const mh = s.frame ? Math.max(0, (h - band) / 2) : 0;
    parts.top.style.height = mh + 'px';
    parts.bottom.style.height = mh + 'px';

    const col = this.columnCenter(view);
    const tw = Math.min(s.textWidth, col.width);
    const left = col.cx - tw / 2;
    // Edge grips for the band: just outside the band, as wide as the text column.
    for (const g of [parts.gt, parts.gb]) { g.style.left = left + 'px'; g.style.width = tw + 'px'; }
    parts.gt.style.top = Math.max(0, mh - 28) + 'px';
    parts.gb.style.top = (mh + band - 2) + 'px';
    // Side grips for the text width: just outside the text column, as tall as the band.
    for (const g of [parts.gl, parts.gr]) { g.style.top = mh + 'px'; g.style.height = band + 'px'; }
    { const gh = Math.min(h, line * (s.bandLines + 1.5 + s.glow.size / 25)); parts.glow.style.height = gh + 'px'; parts.glow.style.top = ((h - gh) / 2) + 'px'; parts.glow.style.width = tw + 'px'; parts.glow.style.left = left + 'px'; }
    parts.gl.style.left = Math.max(0, left - 10) + 'px';
    parts.gr.style.left = (left + tw) + 'px';
  }

  // Drag an edge grip with the mouse: vertical = band height, horizontal = text width.
  startDrag(leaf, kind, ev) {
    ev.preventDefault();
    const grip = ev.currentTarget, view = leaf.view;
    if (!(view instanceof MarkdownView)) return;
    try { grip.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    grip.classList.add('is-dragging');
    const cr = view.contentEl.getBoundingClientRect();
    const onMove = (e) => {
      if (kind === 'v') {
        const line = this.lineHeightPx(view);
        const half = Math.abs((e.clientY - cr.top) - cr.height / 2);
        const lines = Math.max(2, Math.min(cr.height / line, (half * 2) / line));
        this.settings.bandLines = Math.round(lines * 4) / 4;
      } else {
        const col = this.columnCenter(view);
        const half = Math.abs(e.clientX - (cr.left + col.cx));
        this.settings.textWidth = Math.round(Math.max(300, Math.min(col.width, half * 2)));
      }
      this.refresh();
    };
    const onUp = () => {
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', onUp);
      grip.removeEventListener('pointercancel', onUp);
      grip.classList.remove('is-dragging');
      this.saveSettings();
    };
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', onUp);
    grip.addEventListener('pointercancel', onUp);
  }
};

class WritersDenSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    const search = containerEl.createEl('input', { cls: 'wr-set-search', attr: { type: 'search', placeholder: 'Search settings', 'aria-label': 'Search settings' } });
    this.build();
    // Filter: show a setting when its name or description matches; hide headings with nothing left under them.
    const items = [...containerEl.querySelectorAll('.setting-item')];
    const st = this.plugin.settings;
    const restore = () => { for (const el of items) { if (!el.classList.contains('setting-item-heading') || el.classList.contains('wr-set-group')) continue; const key = (el.querySelector('.setting-item-name') || {}).textContent || ''; const open = !!(st.openSections || {})[key]; el.classList.toggle('is-open', open); if (el.nextElementSibling) el.nextElementSibling.classList.toggle('is-open', open); } };
    const apply = () => {
      const q = search.value.trim().toLowerCase();
      let sub = null, subItems = [], grp = null, grpAny = false;
      const flushSub = () => { if (!sub) return; const any = subItems.some((x) => x.style.display !== 'none'); sub.style.display = (!q || any) ? '' : 'none'; if (any) grpAny = true; if (q && sub.nextElementSibling) { sub.classList.toggle('is-open', any); sub.nextElementSibling.classList.toggle('is-open', any); } };
      const flushGrp = () => { if (grp) grp.style.display = (!q || grpAny) ? '' : 'none'; };
      for (const el of items) {
        if (el.classList.contains('wr-set-group')) { flushSub(); sub = null; subItems = []; flushGrp(); grp = el; grpAny = false; continue; }
        if (el.classList.contains('setting-item-heading')) { flushSub(); sub = el; subItems = []; continue; }
        const vis = !q || el.textContent.toLowerCase().includes(q);
        el.style.display = vis ? '' : 'none';
        subItems.push(el);
        if (vis && !sub) grpAny = true;
      }
      flushSub(); flushGrp();
      if (!q) restore();
    };
    search.addEventListener('input', apply);
  }

  build() {
    const { containerEl } = this;
    const p = this.plugin, s = p.settings;
    const save = async () => { await p.saveSettings(); p.refresh(); };

    { const g = new Setting(containerEl).setName('Writing room').setDesc('How the page looks and feels while you write.').setHeading(); g.settingEl.addClass('wr-set-group'); }
    new Setting(containerEl).setName('Focus band and typewriter scrolling').setHeading();
    new Setting(containerEl).setName('Focus band').setDesc('Cover the text above and below a band in the middle of the pane.')
      .addToggle((t) => t.setValue(s.frame).onChange(async (v) => { s.frame = v; await save(); }));
    new Setting(containerEl).setName('Band height (lines)')
      .addSlider((sl) => sl.setLimits(3, 25, 1).setValue(s.bandLines).setDynamicTooltip().onChange(async (v) => { s.bandLines = v; await save(); }));
    new Setting(containerEl).setName('Transparency of the covered text')
      .setDesc('0% = the text outside the band is fully hidden (like Word-Smith). Higher = it shows through, dimmed.')
      .addSlider((sl) => sl.setLimits(0, 0.95, 0.05).setValue(Math.round((1 - s.dim) * 100) / 100).setDynamicTooltip()
        .onChange(async (v) => { s.dim = Math.round((1 - v) * 100) / 100; await save(); }));
    new Setting(containerEl).setName('Resize handles')
      .setDesc('The arrows and lines you drag with the mouse to size the band and the text width.')
      .addDropdown((d) => d.addOption('visible', 'Always visible').addOption('hover', 'Only when the mouse is near').addOption('off', 'Off (no dragging)')
        .setValue(s.grips).onChange(async (v) => { s.grips = v; await save(); }));

    new Setting(containerEl).setName('Typewriter scrolling').setDesc('Keep the line you are typing in the middle of the pane.')
      .addToggle((t) => t.setValue(s.typewriter).onChange(async (v) => { s.typewriter = v; await save(); }));

    new Setting(containerEl).setName('Typewriter: room above the first line')
      .setDesc('Off = the note starts right under its title. On = empty space above, so even the first lines can reach the middle.')
      .addToggle((t) => t.setValue(s.twTopSpace).onChange(async (v) => { s.twTopSpace = v; await save(); }));

    new Setting(containerEl).setName('Looks and lamp glow').setHeading();
    new Setting(containerEl).setName('Lamp glow').setDesc('A soft pool of warm light around the line you are writing. Colors follow the Den look.')
      .addToggle((t) => t.setValue(s.glow.on).onChange(async (v) => { s.glow.on = v; await save(); }));
    new Setting(containerEl).setName('Glow strength').addSlider((sl) => sl.setLimits(0, 100, 5).setValue(s.glow.strength).setDynamicTooltip().onChange(async (v) => { s.glow.strength = v; await save(); }));
    new Setting(containerEl).setName('Glow size').addSlider((sl) => sl.setLimits(0, 100, 5).setValue(s.glow.size).setDynamicTooltip().onChange(async (v) => { s.glow.size = v; await save(); }));
    new Setting(containerEl).setName('Edge shadow').setDesc('The edges of the writing pane fall softly into shadow.')
      .addToggle((t) => t.setValue(s.glow.vignette).onChange(async (v) => { s.glow.vignette = v; await save(); }));
    new Setting(containerEl).setName('Den paper: dark look').setDesc('The dark paper for the Den pane: Lamplight (walnut and amber) or Library (deep green and brass). Text colours come from your theme.')
      .addDropdown((d) => d.addOption('lamplight', 'Lamplight (walnut and amber)').addOption('library', 'Library (deep green and brass)').setValue(s.denDark).onChange(async (v) => { s.denDark = v; await save(); p.applyDenTheme(); }));
    new Setting(containerEl).setName('Den look').setDesc('Colors for the writing pane only, whatever Obsidian\u2019s own light or dark mode is. Auto follows it: Lamplight when Obsidian is dark, Parchment when light. Your theme stays everywhere else.')
      .addDropdown((d) => d.addOption('auto', 'Auto: Lamplight in dark mode, Parchment in light mode').addOption('lamplight', 'Lamplight (dark, amber)').addOption('parchment', 'Parchment (light, cream)').addOption('library', 'Library (dark green, brass)').addOption('off', 'Off (use my theme)')
        .setValue(s.paper).onChange(async (v) => { s.paper = v; await save(); }));
    new Setting(containerEl).setName('Page look').setDesc('Draw the text as an outlined page on a darker background (like Word-Smith\'s Page mode). Works with any paper look.')
      .addToggle((t) => t.setValue(s.pageLook).onChange(async (v) => { s.pageLook = v; await save(); }));
    new Setting(containerEl).setName('Justify text on the page').setDesc('Page look only: even left and right edges, like a printed page.')
      .addToggle((t) => t.setValue(s.pageJustify).onChange(async (v) => { s.pageJustify = v; await save(); }));
    new Setting(containerEl).setName('Text and font').setHeading();
    new Setting(containerEl).setName('Text size (px)').setDesc('Only the writing pane, not the interface. 0 = Obsidian\'s own size. Commands: "Text size: bigger / smaller / reset" (give them hotkeys in Settings > Hotkeys).')
      .addSlider((sl) => sl.setLimits(0, 40, 1).setValue(s.fontSize).setDynamicTooltip().onChange(async (v) => { s.fontSize = v < 10 ? 0 : v; await save(); }));
    new Setting(containerEl).setName('Text width (px)')
      .addSlider((sl) => sl.setLimits(360, 1100, 10).setValue(s.textWidth).setDynamicTooltip().onChange(async (v) => { s.textWidth = v; await save(); }));
    new Setting(containerEl).setName('Line spacing')
      .addSlider((sl) => sl.setLimits(1.2, 2.6, 0.05).setValue(s.lineHeight).setDynamicTooltip().onChange(async (v) => { s.lineHeight = v; await save(); }));
    new Setting(containerEl).setName('Writing font').setDesc('Any font installed on your Mac, e.g. Georgia, Palatino, American Typewriter, Menlo, Arial Hebrew. Empty = your theme\'s font.')
      .addText((t) => t.setPlaceholder('Georgia, serif').setValue(s.font).onChange(async (v) => { s.font = v; await save(); }));

    new Setting(containerEl).setName('Zen').setHeading();
    new Setting(containerEl).setName('Zen hides the sidebars')
      .addToggle((t) => t.setValue(s.zenHidesSidebars).onChange(async (v) => { s.zenHidesSidebars = v; await p.saveSettings(); }));
    new Setting(containerEl).setName('Den bar in Zen').setDesc('The row of Den controls (Band, Glow, Type, Look...). Hover: it appears when the mouse goes to the bottom edge.')
      .addDropdown((dd) => dd.addOption('hover', 'Show on hover').addOption('show', 'Always show').addOption('hide', 'Hide').setValue(s.zenBar).onChange(async (v) => { s.zenBar = v; await p.saveSettings(); p.applyZenBar(); }));
    new Setting(containerEl).setName('Word count in Zen').setDesc('A faint count in the bottom corner while in Zen.')
      .addToggle((t) => t.setValue(s.zenCount).onChange(async (v) => { s.zenCount = v; await p.saveSettings(); p.updateZenCount(); }));
    new Setting(containerEl).setName('Word count shows')
      .addDropdown((dd) => dd.addOption('chapter', 'This chapter').addOption('session', 'Words written today in this session').addOption('both', 'Both').setValue(s.zenCountMode).onChange(async (v) => { s.zenCountMode = v; await p.saveSettings(); p.updateZenCount(); }));
    new Setting(containerEl).setName('Zen also goes full screen')
      .addToggle((t) => t.setValue(s.zenFullscreen).onChange(async (v) => { s.zenFullscreen = v; await p.saveSettings(); }));
    { const g = new Setting(containerEl).setName('Writing tools').setDesc('Checks, goals and sounds that help while you draft.').setHeading(); g.settingEl.addClass('wr-set-group'); }
    new Setting(containerEl).setName('Hemingway mode').setHeading();
    new Setting(containerEl).setName('Hemingway on').setDesc('Locks the keys below in the targeted pane(s), so a first draft only goes forward. Turn it off from the status bar or the command palette.')
      .addToggle((t) => t.setValue(p.hemingway).onChange(async (v) => { if (v !== p.hemingway) p.toggleHemingway(); }));
    const lock = (key, name, desc) => new Setting(containerEl).setName(name).setDesc(desc)
      .addToggle((t) => t.setValue(s.hem[key]).onChange(async (v) => { s.hem[key] = v; await p.saveSettings(); }));
    lock('backspace', 'Lock backspace and delete', 'Includes delete word and delete line.');
    lock('undo', 'Lock undo and redo', '');
    lock('cut', 'Lock cut', '');
    lock('paste', 'Lock paste', 'Off by default: pasting research notes is often fine.');
    lock('nav', 'Lock arrows and jump keys', 'Arrows, Home, End, Page Up/Down.');
    lock('selectAll', 'Lock select all', '');
    lock('mouse', 'Lock mouse clicks in the text', 'Scrolling still works.');
    new Setting(containerEl).setName('Flash when a key is blocked').setDesc('A brief flash around the pane.')
      .addToggle((t) => t.setValue(s.hemFlash).onChange(async (v) => { s.hemFlash = v; await p.saveSettings(); }));

    new Setting(containerEl).setName('Prose check').setHeading();
    new Setting(containerEl).setName('What the colors mean').addButton((b) => b.setButtonText('Show legend').onClick(() => new ProseLegend(this.app).open()));
    new Setting(containerEl).setName('Highlight prose problems').setDesc('Like the Hemingway app. English gets all checks; Hebrew gets long sentences and doubled words. Nothing is written into the note.')
      .addToggle((t) => t.setValue(s.prose.on).onChange(async (v) => { s.prose.on = v; await p.saveSettings(); p.refreshProse(); }));
    const proseToggle = (key, name) => new Setting(containerEl).setName(name).addToggle((t) => t.setValue(s.prose[key]).onChange(async (v) => { s.prose[key] = v; await p.saveSettings(); p.refreshProse(); }));
    proseToggle('long', 'Long sentences'); proseToggle('adv', 'Adverbs (English)'); proseToggle('pas', 'Passive voice (English)'); proseToggle('fill', 'Filler words (English)'); proseToggle('dup', 'Doubled words');
    new Setting(containerEl).setName('Long sentence from (words)').addSlider((sl) => sl.setLimits(10, 40, 1).setValue(s.prose.longN).setDynamicTooltip().onChange(async (v) => { s.prose.longN = v; await p.saveSettings(); p.refreshProse(); }));
    new Setting(containerEl).setName('Very long sentence from (words)').addSlider((sl) => sl.setLimits(20, 60, 1).setValue(s.prose.vlong).setDynamicTooltip().onChange(async (v) => { s.prose.vlong = v; await p.saveSettings(); p.refreshProse(); }));
    new Setting(containerEl).setName('Selection bubble').setHeading();
    new Setting(containerEl).setName('Show the bubble when text is selected').setDesc('Buttons: comment, task, send to Notepad, make a [[link]], highlight. Comments and tasks are kept in the Notepad (Comments tab); the passage is highlighted in the text and nothing extra is written into the note.')
      .addToggle((t) => t.setValue(s.bubble).onChange(async (v) => { s.bubble = v; await p.saveSettings(); }));
    new Setting(containerEl).setName('Writing session').setHeading();
    new Setting(containerEl).setName('Show the session timer and word count in the status bar').setDesc('Click it to open the panel (timer, countdown, word goal). Also: commands "Writing session: ...".')
      .addToggle((t) => t.setValue(s.sessionChip).onChange(async (v) => { s.sessionChip = v; await p.saveSettings(); p.updateSessionUI(); }));
    new Setting(containerEl).setName('Daily or session word goal').setDesc('0 = no goal. Counts words added to your notes (deleted words count against it).')
      .addText((t) => t.setPlaceholder('0').setValue(s.goalWords ? String(s.goalWords) : '').onChange(async (v) => { s.goalWords = Math.max(0, parseInt(v, 10) || 0); await p.saveSettings(); p.updateSessionUI(); }));
    new Setting(containerEl).setName('Goal counts')
      .addDropdown((d) => d.addOption('day', 'Words today').addOption('session', 'Words this session').setValue(s.goalScope).onChange(async (v) => { s.goalScope = v; await p.saveSettings(); p.updateSessionUI(); }));

    new Setting(containerEl).setName('Keep a writing log').setDesc('Words and minutes per day, saved as a markdown table: _writing-log.md in each project folder, and the file below for notes outside a project. Open it with the command "Writing log: show".')
      .addToggle((t) => t.setValue(s.logEnabled).onChange(async (v) => { s.logEnabled = v; await p.saveSettings(); }));
    new Setting(containerEl).setName('Log file outside projects')
      .addText((t) => t.setPlaceholder('Writing Log.md').setValue(s.logPath).onChange(async (v) => { s.logPath = v.trim() || 'Writing Log.md'; await p.saveSettings(); }));

    new Setting(containerEl).setName('Typing sounds').setHeading();
    new Setting(containerEl).setName('Sound').setDesc('Plays while you type in a Writer’s Den pane. Soft: muted keyboard (a typewriter pack may come later). Quick toggle: command "Typing sounds on/off".')
      .addDropdown((d) => d.addOption('off', 'Off').addOption('soft', 'Soft').addOption('typewriter', 'Typewriter (from your sound folder)').setValue(s.keySound)
        .onChange(async (v) => { s.keySound = v; if (v !== 'off') s.keyLast = v; await p.saveSettings(); if (v !== 'off') p.playKey('key', v); }));
    new Setting(containerEl).setName('Typewriter sound folder').setDesc('A folder in this vault with typewriter recordings (mp3, wav, ogg, m4a). Names decide the job: return or carriage = Enter, space = space bar, back or delete = Backspace, anything short = a key strike. Long typing clips and bells are skipped.')
      .addText((t) => { t.setPlaceholder('Typewriter sounds').setValue(s.soundFolder).onChange(async (v) => { s.soundFolder = v.trim() || 'Typewriter sounds'; await p.saveSettings(); }); if (FolderSuggest) new FolderSuggest(p.app, t.inputEl); })
      .addButton((b) => b.setButtonText('Load sounds').onClick(async () => { await p.loadSoundPack(false); }));
    new Setting(containerEl).setName('Volume')
      .addSlider((sl) => sl.setLimits(0.05, 1, 0.05).setValue(s.keyVolume).setDynamicTooltip()
        .onChange(async (v) => { s.keyVolume = v; await p.saveSettings(); }));
    { const g = new Setting(containerEl).setName('Book and project').setDesc('New projects, the outline and the wiki.').setHeading(); g.settingEl.addClass('wr-set-group'); }
    new Setting(containerEl).setName('New projects').setHeading();
    new Setting(containerEl).setName('Default folder for new projects').setDesc('"New project" creates the project folder here. Leave empty for the vault root. You can pick another location each time.')
      .addText((t) => { t.setPlaceholder('(vault root)').setValue(s.projectFolder).onChange(async (v) => { s.projectFolder = v.trim(); await p.saveSettings(); }); if (FolderSuggest) new FolderSuggest(p.app, t.inputEl); });
    new Setting(containerEl).setName('Outline').setHeading();
    new Setting(containerEl).setName('The outline sets the chapter order').setDesc('A note with type: outline lists chapters as ## [[links]]. When it changes, those chapters are put in the same order in _order.md, so the Shelf, Organizer and Corkboard follow. Other files keep their place.')
      .addToggle((t) => t.setValue(s.outlineOwnsOrder).onChange(async (v) => { s.outlineOwnsOrder = v; await p.saveSettings(); }));
    new Setting(containerEl).setName('Wiki').setHeading();
    new Setting(containerEl).setName('Underline wiki names in chapters').setDesc('Notes with type: wiki (name and aliases) get a soft underline wherever they appear in a project. Cmd/Ctrl+click opens the page. Hebrew prefixes are handled. Run "Wiki: where does this page appear?" on a wiki page to list the chapters that mention it.')
      .addToggle((t) => t.setValue(s.wiki.on).onChange(async (v) => { s.wiki.on = v; await p.saveSettings(); p.refreshWiki(); }));
    new Setting(containerEl).setName('Names of characters become aliases').setDesc('When a character is made or renamed, each word of its name (“Momo Kiki” gives Momo and Kiki) is added to its aliases, so it is underlined on its own. A name that another entry already uses is left out. Turn off to manage aliases by hand.')
      .addToggle((t) => t.setValue(s.wiki.nameAliases !== false).onChange(async (v) => { s.wiki.nameAliases = v; await p.saveSettings(); }));
    new Setting(containerEl).setName('Suggest missing wiki entries').setDesc('In the Wiki tab, names that your chapters use again and again but that have no entry are listed, greyed out, under Characters. The timeline’s own characters and locations with no entry are listed too. Click one to make its note.')
      .addToggle((t) => t.setValue(s.wiki.hints !== false).onChange(async (v) => { s.wiki.hints = v; await p.saveSettings(); for (const l of p.app.workspace.getLeavesOfType(WK_VIEW)) if (l.view instanceof WikiView) l.view.draw(); }));
    new Setting(containerEl).setName('Underline color').setDesc('One color: every wiki name gets the accent underline. By category: characters, locations, events and the rest each get their own color. Like the timeline: a character or location takes the color it has in the Timeline.')
      .addDropdown((dd) => dd.addOption('one', 'One color').addOption('category', 'By category').addOption('timeline', 'Like the timeline').setValue(['category', 'timeline'].includes(s.wiki.underline) ? s.wiki.underline : 'one').onChange(async (v) => { s.wiki.underline = v; await p.saveSettings(); p._wk = null; p.refreshWiki(); }));
    new Setting(containerEl).setName('Templates for new wiki notes').setDesc('What a new wiki note starts with, by category: headings, a checklist, anything. It goes below the note’s properties. Leave a box empty for an empty note.').setHeading();
    s.wiki.templates = s.wiki.templates && typeof s.wiki.templates === 'object' ? s.wiki.templates : {};
    const extra = Object.values(s.wiki.cats || {}).flat().concat(Object.keys(s.wiki.templates), p.allProjects().flatMap((pr) => p.wikiEntryList(pr.path).map((x) => x.key)));   // every category in use, in any project
    for (const [k, label] of wkTemplateCats(extra)) {
      new Setting(containerEl).setName(label).setClass('wr-set-template')
        .addTextArea((ta) => { ta.setPlaceholder('(empty)').setValue(s.wiki.templates[k] || '').onChange(async (v) => { if (v.trim()) s.wiki.templates[k] = v; else delete s.wiki.templates[k]; await p.saveSettings(); }); ta.inputEl.rows = 4; ta.inputEl.setAttribute('dir', 'auto'); });
    }
    { let name = ''; new Setting(containerEl).setName('Template for another category').setDesc('A category of your own that is not listed above.')
      .addText((t) => t.setPlaceholder('Category name').onChange((v) => { name = v; }))
      .addButton((b) => b.setButtonText('Add').onClick(async () => { const k = wkKey(name); if (!k) return; if (!(k in s.wiki.templates)) s.wiki.templates[k] = ''; await p.saveSettings(); this.display(); })); }
    new Setting(containerEl).setName('Timeline').setHeading();
    new Setting(containerEl).setName('New timelines open as').setDesc('How a project’s timeline looks the first time it is opened. After that it reopens the way you left it.')
      .addDropdown((dd) => dd.addOption('h', 'Horizontal').addOption('v', 'Vertical').setValue(s.timelineOrient === 'v' ? 'v' : 'h').onChange(async (v) => { s.timelineOrient = v; await p.saveSettings(); }))
      .addDropdown((dd) => dd.addOption('years', 'Years').addOption('months', 'Months').addOption('weeks', 'Weeks').addOption('days', 'Days').setValue(TL_RES.includes(s.timelineRes) ? s.timelineRes : 'years').onChange(async (v) => { s.timelineRes = v; await p.saveSettings(); }));
    new Setting(containerEl).setName('Arc beats are spaced').setDesc('For a single arc: evenly, or in proportion to the time between events. Applies to new timelines.')
      .addDropdown((dd) => dd.addOption('even', 'Evenly').addOption('scale', 'To scale').setValue(s.timelineArcSpacing === 'scale' ? 'scale' : 'even').onChange(async (v) => { s.timelineArcSpacing = v; await p.saveSettings(); }));
    new Setting(containerEl).setName('Weeks start on Monday').setDesc('On: weeks begin on Monday. Off: they begin on Sunday. This sets where the week marks fall in the Timeline’s Weeks scale.')
      .addToggle((t) => t.setValue(s.timelineWeekStart !== 0).onChange(async (v) => { s.timelineWeekStart = v ? 1 : 0; await p.saveSettings(); p.refreshTimelines(); }));
    new Setting(containerEl).setName('Citations').setHeading();
    const src = p.citeSrc();
    const counts = () => [p.citeUsesZotero() ? 'Zotero: ' + p.zot.items.length : '', p.citeUsesFile() ? 'reference file: ' + p.zot.file.length : ''].filter(Boolean).join(', ');
    new Setting(containerEl).setName('Sources').setDesc('Where the citation picker finds your sources. Zotero: your Zotero library (a copy is kept, so citations still work while Zotero is closed). Reference file: a library exported from Mendeley, EndNote, JabRef or another reference manager. Both: the two together. Now in use: ' + counts() + '.')
      .addDropdown((d) => d.addOption('zotero', 'Zotero').addOption('file', 'Reference file').addOption('both', 'Zotero and a reference file').setValue(src)
        .onChange(async (v) => { s.cite.source = v; await p.saveSettings(); p.zotIndex(); p.updateStatus(); this.display(); }));
    if (src !== 'file') new Setting(containerEl).setName('Connect to Zotero').setDesc('Zotero 7 or later must be open, with Settings, Advanced, “Allow other applications on this computer to communicate with Zotero” ticked. Then use the command “Insert citation” (or the Cite button) to put a tag like [@smith2020] in your text. Add a page by typing it inside the brackets: [@smith2020, p. 12]. Writer’s Den only talks to Zotero on this computer; nothing goes online.')
      .addButton((b) => b.setButtonText('Test and read library').onClick(async () => {
        b.setDisabled(true); b.setButtonText('Reading…');
        const r = await p.zotSync(true);
        b.setDisabled(false); b.setButtonText('Test and read library');
        new Notice(r.ok ? 'Connected. Your Zotero library has ' + p.zot.items.length + ' sources.' : p.zotErrorText(r.error), r.ok ? 5000 : 10000);
        p.updateStatus();
      }));
    if (src !== 'zotero') {
      const load = async () => {
        const r = await p.refLoad();
        new Notice(r.ok ? (r.n ? 'Reference file: ' + r.n + ' sources.' : 'No reference file is chosen.') : r.error, r.ok ? 5000 : 10000);
        p.updateStatus();
      };
      new Setting(containerEl).setName('Reference file').setDesc('Export your library into this vault as BibTeX (.bib), CSL JSON (.json) or RIS (.ris), then start typing its name here and pick it. Writer’s Den formats these sources itself in the project’s style (APA, MLA, Chicago, Harvard, IEEE, AMA…). The file is read again whenever it changes, so just export again after adding sources. Then use the command “Insert citation” (or the Cite button).')
        .addText((t) => {
          t.setPlaceholder('References/library.bib').setValue(s.cite.file || '').onChange(async (v) => { s.cite.file = v.trim(); await p.saveSettings(); });
          if (RefFileSuggest) new RefFileSuggest(p.app, t.inputEl, async (path) => { s.cite.file = path; await p.saveSettings(); await load(); });
        })
        .addButton((b) => b.setButtonText('Load').onClick(() => load()));
    }
    new Setting(containerEl).setName('Colour citations in the text').setDesc('Tags like [@smith2020] get their own colour; a key that is not in your library gets a red wavy underline. Rest the mouse on a tag to see the source.')
      .addToggle((t) => t.setValue(s.cite.on).onChange(async (v) => { s.cite.on = v; await p.saveSettings(); p.refreshCite(); p.updateStatus(); }));
    new Setting(containerEl).setName('Citation colour').setDesc('Empty = your theme’s accent colour.')
      .addColorPicker((c) => c.setValue(s.cite.color || '#3b82f6').onChange(async (v) => { s.cite.color = v; await p.saveSettings(); p.refreshCite(); }))
      .addExtraButton((b) => b.setIcon('rotate-ccw').setTooltip('Use the theme colour').onClick(async () => { s.cite.color = ''; await p.saveSettings(); p.refreshCite(); this.display(); }));
    new Setting(containerEl).setName('Show the source on hover')
      .addToggle((t) => t.setValue(s.cite.hover !== false).onChange(async (v) => { s.cite.hover = v; await p.saveSettings(); if (!v) p.hideCiteCard(); }));
    new Setting(containerEl).setName('Show citations formatted').setDesc('In Live Preview, [@katz2026] shows as (Katz et al., 2026) in the project’s reference style; click it to change the page, add or remove a source, or delete it (or press Show as text there to see the tag). Source mode and the Manuscript page always show the tags.')
      .addToggle((t) => t.setValue(s.cite.formatted !== false).onChange(async (v) => { s.cite.formatted = v; await p.saveSettings(); p.refreshCite(); }));
    new Setting(containerEl).setName('Default reference style').setDesc('Each project picks its own style the first time you cite in it (kept as citation-style in its _project.md; command “Citations: reference style for this project”). This one is for notes outside projects. Now: ' + ((CITE_STYLES.find((x) => x[0] === s.cite.style) || [])[1] || s.cite.style) + '.')
      .addButton((b) => b.setButtonText('Change').onClick(() => new CiteStyleModal(this.app, p, null, () => this.display()).open()));
    { const g = new Setting(containerEl).setName('Panes').setDesc('The Notepad and Shelf, and the edges they slide in from.').setHeading(); g.settingEl.addClass('wr-set-group'); }
    new Setting(containerEl).setName('Notepad and Shelf').setHeading();
    new Setting(containerEl).setName('Slide the shelf in from its edge').setDesc('Rest the mouse on the edge chosen below to slide the Shelf in, in any mode. Command: "Shelf: slide in/out".')
      .addToggle((t) => t.setValue(s.shelfEdge).onChange(async (v) => { s.shelfEdge = v; await p.saveSettings(); if (v) p.makeShelfOverlay(); else p.destroyShelfOverlay(); }));
    new Setting(containerEl).setName('Shelf opens from').setDesc('The screen edge the Shelf slides in from.')
      .addDropdown((d) => d.addOption('left', 'Left').addOption('right', 'Right').addOption('top', 'Top').addOption('bottom', 'Bottom').setValue(s.shelfSide).onChange(async (v) => { s.shelfSide = v; await p.saveSettings(); p.destroyShelfOverlay(); if (s.shelfEdge) p.makeShelfOverlay(); }));
    new Setting(containerEl).setName('Slide the notepad in from its edge').setDesc('Rest the mouse on the edge chosen below to slide it in, in any mode. The command "Notepad: slide in/out" does the same; give it a hotkey in Settings > Hotkeys.')
      .addToggle((t) => t.setValue(s.slideEdge).onChange(async (v) => { s.slideEdge = v; await p.saveSettings(); if (v) p.makeOverlay(); else if (!p.zen) p.destroyOverlay(); }));
    new Setting(containerEl).setName('Notepad opens from').setDesc('The screen edge the Notepad slides in from. Put it on a different edge from the Shelf, or the two will overlap.')
      .addDropdown((d) => d.addOption('left', 'Left').addOption('right', 'Right').addOption('top', 'Top').addOption('bottom', 'Bottom').setValue(s.slideSide).onChange(async (v) => { s.slideSide = v; await p.saveSettings(); if (!p.zen) p.destroyOverlay(); if (s.slideEdge) p.makeOverlay(); }));
    new Setting(containerEl).setName('Ask for a comment when sending a selection').setDesc('A small box to say why you are keeping it. You can skip it.')
      .addToggle((t) => t.setValue(s.askComment).onChange(async (v) => { s.askComment = v; await p.saveSettings(); }));
    new Setting(containerEl).setName('General notepad file').setDesc('Used when the note you are in is not inside a project. A project is a folder containing a _project.md file (command: "Make this note\'s folder a project"); it gets its own _notepad.md.')
      .addText((t) => t.setPlaceholder('Notepad.md').setValue(s.notepadPath).onChange(async (v) => { s.notepadPath = v.trim() || 'Notepad.md'; await p.saveSettings(); p.reloadNotepadViews(); }));

    this.foldSections(containerEl);
    // Support link (Ko-fi) at the bottom of the settings page
    const kofi = containerEl.createDiv({ cls: 'wr-set-support' });
    const kofiLink = kofi.createEl('a', { attr: { href: 'https://ko-fi.com/A1R52BO6HW', target: '_blank', rel: 'noopener' } });
    kofiLink.createEl('img', { attr: { src: 'https://storage.ko-fi.com/cdn/kofi6.png?v=6', alt: 'Buy Me a Coffee at ko-fi.com', height: '36' } });

  }
  // Each heading folds the settings under it. Which sections are open is remembered.
  foldSections(root) {
    const p = this.plugin, st = p.settings;
    if (!st.openSections) st.openSections = {};
    const heads = [];
    let body = null;
    for (const el of Array.from(root.children)) {
      if (el.classList.contains('wr-set-group')) { body = null; continue; }
      if (el.classList.contains('setting-item-heading')) {
        const key = (el.querySelector('.setting-item-name') || {}).textContent || '';
        body = createDiv({ cls: 'wr-sec-body' });
        el.after(body);
        el.addClass('wr-sec-head');
        const chev = createSpan({ cls: 'wr-sec-chev' }); setIcon(chev, 'chevron-right');
        const nm = el.querySelector('.setting-item-name'); if (nm) nm.prepend(chev);
        const set = (open) => { el.classList.toggle('is-open', open); body.classList.toggle('is-open', open); };
        set(!!st.openSections[key]);
        const b = body;
        el.addEventListener('click', async () => { const open = !el.classList.contains('is-open'); el.classList.toggle('is-open', open); b.classList.toggle('is-open', open); st.openSections[key] = open; await p.saveSettings(); });
        heads.push({ el, body, key });
      } else if (body) body.appendChild(el);
    }
    const bar = createDiv({ cls: 'wr-sec-bar' });
    const all = (open) => async () => { for (const h of heads) { h.el.classList.toggle('is-open', open); h.body.classList.toggle('is-open', open); st.openSections[h.key] = open; } await p.saveSettings(); };
    bar.createEl('button', { text: 'Expand all' }).addEventListener('click', all(true));
    bar.createEl('button', { text: 'Collapse all' }).addEventListener('click', all(false));
    root.prepend(bar);
  }
}
