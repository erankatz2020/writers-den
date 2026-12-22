'use strict';
// The Notepad screen (tasks, notes, comments, and the research note). It draws into any element, so the sidebar view
// and the Zen slide-in panel share it.
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host (see ../host.js) instead of the plugin
// class and Obsidian. The DOM helpers it calls (createDiv, createEl, empty, addClass) are Obsidian's; the desktop app supplies the same.
const { applyDir } = require('./direction');
const { parseNotepad } = require('../logic/notepad');

class NotepadUI {
  constructor(host, contentEl) {
    this.host = host;
    this.contentEl = contentEl;
    this.tab = 'tasks';
    this.cmScope = 'note';
    this.model = null;
    this.editing = false;
    this.composing = false;
    this.dragIdx = null;
    this.dragKind = null;
    this._refocusAdd = false;
    this.md = host.render.session();
    // Drop a note anywhere on the panel to make it the research note.
    const el = this.contentEl;
    el.addEventListener('dragover', (e) => { if (this.dragIdx == null && this.dragNote(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; el.addClass('wr-rs-drop'); } });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.removeClass('wr-rs-drop'); });
    el.addEventListener('drop', (e) => { el.removeClass('wr-rs-drop'); if (this.dragIdx != null) return; const f = this.dragNote(e); if (f) { e.preventDefault(); e.stopPropagation(); this.host.notepad.setResearch(f); } });
  }

  // Which note is being dragged? From the Shelf, the file explorer or a tab; or a [[link]] dropped as text.
  dragNote(e) { return this.host.workspace.noteFromDrag(e); }

  async reload(force) {
    if (this.editing && !force) return;
    try { this.model = parseNotepad(await this.host.notepad.read()); }
    catch { this.contentEl.setText('Could not read the notepad file.'); return; }
    this.render();
  }
  async mutate(fn) { await this.host.notepad.update(fn); await this.reload(true); }
  focusAdd() { const i = this.contentEl.querySelector('.wr-np-add'); if (i) i.focus(); }

  iconBtn(parent, icon, label, fn, extra) {
    const b = parent.createDiv({ cls: 'clickable-icon wr-np-btn' + (extra ? ' ' + extra : ''), attr: { 'aria-label': label } });
    this.host.ui.icon(b, icon);
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  }

  async openFile() {
    const f = await this.host.notepad.file();
    await this.host.workspace.openFile(f);
  }

  render() {
    const m = this.model, host = this.host, split = !!host.settings.get().researchSplit;
    this.contentEl.empty(); applyDir(host, this.contentEl, host.currentProjectPath());
    const c = this.contentEl.createDiv({ cls: 'wr-np-shell' });
    if (split && this.tab === 'note') this.tab = 'tasks';
    const head = c.createDiv({ cls: 'wr-np-head' });
    const left = head.createDiv({ cls: 'wr-np-headtext' });
    left.createSpan({ cls: 'wr-np-title', text: 'Notepad' });
    left.createSpan({ cls: 'wr-np-proj', text: host.notepad.label() });
    const btns = head.createDiv({ cls: 'wr-np-btns' });
    if (this.tab !== 'note') this.iconBtn(btns, 'plus', this.tab === 'tasks' ? 'Add a task' : 'Add a note', () => {
      if (this.tab === 'tasks') this.focusAdd(); else if (this.tab === 'comments') host.ui.notice('Select text in a note and use the bubble'); else { this.composing = true; this.render(); }
    });
    this.iconBtn(btns, split ? 'panel-top' : 'rows-2', split ? 'Research note: back to its own tab' : 'Research note: show it under the tabs (split)', () => { host.settings.get().researchSplit = !split; host.settings.save(); host.notepad.renderAll(); });
    this.iconBtn(btns, 'file-text', 'Open the notepad file as a note', () => this.openFile());
    const ov = host.notepad.overlay();
    if (ov && ov.ui === this) {
      const pb = this.iconBtn(btns, ov.pinned ? 'pin-off' : 'pin', ov.pinned ? 'Unpin: let the panel slide away again' : 'Pin: keep the panel open', () => { ov.pinned = !ov.pinned; host.notepad.renderAll(); });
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
    const host = this.host, f = host.notepad.researchFile();
    const bar = c.createDiv({ cls: 'wr-rs-bar' });
    bar.createSpan({ cls: 'wr-rs-title', text: f ? f.basename : 'Research note' });
    const bb = bar.createDiv({ cls: 'wr-np-btns' });
    this.iconBtn(bb, 'search', f ? 'Choose another note' : 'Choose a note', () => this.pickResearch());
    if (f) this.iconBtn(bb, 'external-link', 'Open it in a pane to edit', () => host.workspace.openFile(f));
    const box = c.createDiv({ cls: 'wr-rs-body markdown-rendered' });
    if (!f) {
      box.createDiv({ cls: 'wr-np-empty', text: 'No research note for this project yet.' });
      const b = box.createEl('button', { cls: 'mod-cta', text: 'Choose a note', attr: { 'aria-label': 'Search your notes and pick the research note (or drag a note here)' } });
      b.addEventListener('click', () => this.pickResearch());
      return;
    }
    // Remember where you scrolled to, per note, so the panel comes back to the same spot.
    const scroll = host.notepad.scrollMemory();
    let ready = false;
    box.addEventListener('scroll', () => { if (ready) scroll[f.path] = box.scrollTop; });
    host.files.cachedRead(f).then((txt) => {
      box.empty();
      const md = txt.replace(/^---\n[\s\S]*?\n---\n?/, '');
      this.md.markdown(md, box, f.path);
      box.querySelectorAll('a.internal-link').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); host.workspace.openLink(a.getAttribute('data-href') || a.getAttribute('href'), f.path, e.metaKey || e.ctrlKey); }));
      const y = scroll[f.path] || 0;
      const put = () => { if (y) box.scrollTop = y; };
      put(); window.requestAnimationFrame(put); window.setTimeout(put, 120); window.setTimeout(() => { put(); ready = true; }, 300);
    });
  }
  pickResearch() {
    this.editing = true;
    this.host.ui.pickNote((f) => this.host.notepad.setResearch(f), () => { this.editing = false; });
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
      box.addEventListener('click', () => this.host.notepad.jumpToPassage(cm));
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
    const m = this.model, host = this.host;
    const cur = host.workspace.currentFile();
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
      main.addEventListener('click', () => host.notepad.jumpToPassage(cm));
      const act = card.createDiv({ cls: 'wr-np-card-bar' });
      if (cm.kind !== 'comment') this.iconBtn(act, cm.kind === 'done' ? 'square' : 'check-square', cm.kind === 'done' ? 'Mark open again' : 'Mark done', () => this.mutate((mm) => { const x = mm.comments[i]; if (x) x.kind = x.kind === 'done' ? 'task' : 'done'; }));
      this.iconBtn(act, 'pencil', 'Edit', () => host.ui.editText(cm.kind === 'comment' ? 'Edit comment' : 'Edit task', cm.passage, cm.text, 'Save', (v) => this.mutate((mm) => { if (mm.comments[i]) mm.comments[i].text = v; })));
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
      this.iconBtn(bar, 'corner-down-left', 'Insert at the cursor in your note', () => this.host.notepad.insertIntoNote(n.text));
      this.iconBtn(bar, 'copy', 'Copy', () => { navigator.clipboard.writeText(n.text); this.host.ui.notice('Copied'); });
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

module.exports = { NotepadUI };
