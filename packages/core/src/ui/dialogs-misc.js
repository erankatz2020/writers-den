'use strict';
// The last small dialogs, built in the core: "Add existing files" (to a manuscript), "Add comment" (on text in a manuscript),
// "Send to Notepad" (the comment box), the prose check legend, and the Writing log window. Moved out of src/plugin.js
// (phase 4 of the shared core split): each asks the Host for its window (host.ui.dialog). Nothing looks or works differently.
const { WritingLogUI } = require('./writing-log');

// "Cmd+Enter" on a Mac, "Ctrl+Enter" elsewhere: the key that sends a comment box.
function sendKey(el) {
  const w = el.ownerDocument && el.ownerDocument.defaultView, nav = w && w.navigator;
  return /Mac|iPhone|iPad/i.test((nav && (nav.platform || nav.userAgent)) || '') ? 'Cmd+Enter' : 'Ctrl+Enter';
}

// A new manuscript in a project with an outline: follow the outline (the usual way) or pick just some chapters.
// done(true) = pick chapters, done(false) = follow the outline. Closing the window follows the outline.
function manuscriptSourceDialog(host, done) {
  let answered = false;
  const answer = (v) => { if (!answered) { answered = true; done(v); } };
  host.ui.dialog({
    title: 'Which chapters go in?',
    onClose() { answer(false); },
    build(c, ctl) {
      c.createDiv({ cls: 'wr-ms-sub', text: 'This project has an outline.' });
      const mk = (title, desc, cta, v) => {
        const row = c.createDiv({ cls: 'wr-ms-prow' });
        const tx = row.createDiv(); tx.createDiv({ text: title, cls: 'wr-ms-pn' }); tx.createDiv({ text: desc, cls: 'wr-ms-pf' });
        const b = row.createEl('button', { text: cta, cls: v ? '' : 'mod-cta' });
        b.addEventListener('click', () => { answer(v); ctl.close(); });
      };
      mk('Follow the outline', 'Every chapter in the outline, in its order. Changes in the outline show here.', 'Follow the outline', false);
      mk('Pick chapters', 'Choose just some chapters. This manuscript keeps its own list and order.', 'Pick chapters', true);
    },
  });
}

// Ask before deleting a manuscript. It only holds the list of chapters, so the chapters stay. onDelete runs after "Delete".
function deleteManuscriptDialog(host, name, onDelete) {
  host.ui.dialog({
    title: 'Delete this manuscript?',
    build(c, ctl) {
      c.createDiv({ cls: 'wr-ms-sub', text: '“' + name + '” will be moved to the trash.' });
      c.createDiv({ cls: 'wr-og-empty is-warn', text: 'Your chapters are not deleted: a manuscript only holds the list and order of its chapters.' });
      const foot = c.createDiv({ cls: 'modal-button-container' });
      foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      const ok = foot.createEl('button', { text: 'Delete manuscript', cls: 'mod-warning' });
      ok.addEventListener('click', () => { ctl.close(); onDelete(); });
    },
  });
}

// A chapter changed on disk while it had unsaved text here: the writer takes the disk's version, losing their own.
function askTakeOther(host, name, onTake) {
  host.ui.dialog({
    title: 'Use the other version?',
    build(c, ctl) {
      c.createDiv({ cls: 'wr-ms-sub', text: 'What you typed in “' + name + '” since it was last saved will be lost.' });
      const foot = c.createDiv({ cls: 'modal-button-container' });
      foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      foot.createEl('button', { text: 'Use the other version', cls: 'mod-warning' }).addEventListener('click', () => { ctl.close(); onTake(); });
    },
  });
}

// Delete notes: names them, says what links to them, and where they go. info: { names, used (what links to them), inProject,
// extra (the label of a second red button, or none) }. onDelete(withExtra) runs on a red button. Cancel is the default.
function deleteNotesDialog(host, info, onDelete) {
  const one = info.names.length === 1;
  host.ui.dialog({
    title: one ? 'Delete this note?' : 'Delete ' + info.names.length + ' notes?',
    build(c, ctl) {
      c.createDiv({ cls: 'wr-ms-sub', text: one ? '“' + info.names[0] + '”' : info.names.slice(0, 6).map((n) => '“' + n + '”').join(', ') + (info.names.length > 6 ? ' and ' + (info.names.length - 6) + ' more' : '') });
      if (info.used.length) c.createDiv({ cls: 'wr-og-empty is-warn', text: (one ? 'It is' : 'They are') + ' linked from ' + info.used.join(', ') + '. The link stays there; it will point at nothing until you bring the note back.' });
      c.createDiv({ cls: 'wr-ms-sub', text: info.inProject ? 'It goes to the project’s trash. You can undo for a minute, and Shelf > Show > Trash restores it later.' : 'It goes to Obsidian’s trash.' });
      const foot = c.createDiv({ cls: 'modal-button-container' });
      foot.createEl('button', { text: 'Cancel', cls: 'mod-cta' }).addEventListener('click', () => ctl.close());
      foot.createEl('button', { text: one ? 'Delete note' : 'Delete notes', cls: 'mod-warning' }).addEventListener('click', () => { ctl.close(); onDelete(false); });
      if (info.extra) foot.createEl('button', { text: info.extra, cls: 'mod-warning' }).addEventListener('click', () => { ctl.close(); onDelete(true); });
    },
  });
}

// Delete a whole project: the folder goes to the trash. counts: { notes, folders } of what is inside (shown, so it is no surprise).
function deleteProjectDialog(host, name, counts, onDelete) {
  host.ui.dialog({
    title: 'Delete this project?',
    build(c, ctl) {
      c.createDiv({ cls: 'wr-ms-sub', text: '“' + name + '” and everything in it will be moved to the trash.' });
      const n = counts.notes, w = counts.wiki;
      c.createDiv({ cls: 'wr-og-empty is-warn', text: 'That is ' + n + (n === 1 ? ' note' : ' notes') + (w ? ' (' + w + ' of them in the wiki)' : '') + ', with the outline, manuscripts, timeline and notepad. It is the whole folder, not only the chapters.' });
      c.createDiv({ cls: 'wr-ms-sub', text: 'You can get it back from the trash while it is still there (Obsidian’s “Deleted files” setting decides where it goes).' });
      const foot = c.createDiv({ cls: 'modal-button-container' });
      const cancel = foot.createEl('button', { text: 'Cancel', cls: 'mod-cta' }); cancel.addEventListener('click', () => ctl.close());
      const ok = foot.createEl('button', { text: 'Delete project', cls: 'mod-warning' });
      ok.addEventListener('click', () => { ctl.close(); onDelete(); });
    },
  });
}

// Pick files to add to a manuscript. files: the notes that can be added; onDone gets the ones picked.
function msAddDialog(host, files, onDone) {
  host.ui.dialog({
    title: 'Add existing files',
    build(c, ctl) {
      const picked = new Set();
      c.empty();
      c.createDiv({ cls: 'wr-ms-sub', text: 'Adding to this manuscript' });
      const q = c.createEl('input', { cls: 'wr-ms-q', attr: { type: 'text', placeholder: 'Search files to add…' } });
      const saRow = c.createEl('label', { cls: 'wr-ms-prow' });
      const sab = saRow.createEl('input', { attr: { type: 'checkbox' } });
      saRow.createDiv({ text: 'Select all', cls: 'wr-ms-pn' });
      const list = c.createDiv({ cls: 'wr-ms-pick' });
      const foot = c.createDiv({ cls: 'modal-button-container' });
      const cancel = foot.createEl('button', { text: 'Cancel' }); cancel.addEventListener('click', () => ctl.close());
      const ok = foot.createEl('button', { text: 'Add files', cls: 'mod-cta' });
      ok.addEventListener('click', () => { const out = files.filter((f) => picked.has(f.path)); ctl.close(); if (out.length) onDone(out); });
      const setOkLabel = () => ok.setText(picked.size ? 'Add ' + picked.size + ' file' + (picked.size > 1 ? 's' : '') : 'Add files');
      const draw = () => {
        list.empty(); const t = q.value.trim().toLowerCase();
        const shown = files.filter((f) => !t || f.basename.toLowerCase().includes(t));
        sab.checked = shown.length > 0 && shown.every((f) => picked.has(f.path));
        if (!shown.length) list.createDiv({ cls: 'wr-og-empty', text: files.length ? 'No match' : 'No other files in this project.' });
        for (const f of shown) {
          const row = list.createEl('label', { cls: 'wr-ms-prow' });
          const cb = row.createEl('input', { attr: { type: 'checkbox' } }); cb.checked = picked.has(f.path);
          cb.addEventListener('change', () => { if (cb.checked) picked.add(f.path); else picked.delete(f.path); setOkLabel(); });
          const tx = row.createDiv(); tx.createDiv({ text: f.basename, cls: 'wr-ms-pn' }); tx.createDiv({ text: f.parent ? f.parent.name : '', cls: 'wr-ms-pf' });
        }
      };
      sab.addEventListener('change', () => {
        const t = q.value.trim().toLowerCase();
        for (const f of files.filter((x) => !t || x.basename.toLowerCase().includes(t))) { if (sab.checked) picked.add(f.path); else picked.delete(f.path); }
        setOkLabel(); draw();
      });
      q.addEventListener('input', draw); draw(); q.focus();
    },
  });
}

// Write a comment on a quote in a manuscript. onDone gets the comment text.
function msCommentDialog(host, quote, onDone, kind) {
  const task = kind === 'task';
  host.ui.dialog({
    title: task ? 'Add task' : 'Add comment',
    build(c, ctl) {
      c.empty();
      c.createDiv({ cls: 'wr-ms-cm-q', text: quote.length > 140 ? quote.slice(0, 140) + '…' : quote });
      const ta = c.createEl('textarea', { cls: 'wr-ms-cm-new', attr: { rows: '7', placeholder: task ? 'What needs doing?' : 'Write your comment…', dir: 'auto' } });
      const foot = c.createDiv({ cls: 'modal-button-container' });
      foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      const ok = foot.createEl('button', { text: (task ? 'Add task (' : 'Comment (') + sendKey(c) + ')', cls: 'mod-cta' });
      const go = () => { const v = ta.value; ctl.close(); onDone(v); };
      ok.addEventListener('click', go);
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } });
      c.ownerDocument.defaultView.setTimeout(() => ta.focus(), 30);
    },
  });
}

// "Send to Notepad": the text being kept, and an optional comment about why. onSubmit gets the comment.
function commentDialog(host, text, onSubmit) {
  host.ui.dialog({
    build(c, ctl) {
      c.createEl('h3', { text: 'Send to Notepad' });
      const quote = c.createDiv({ cls: 'wr-np-modal-quote', text: text.length > 300 ? text.slice(0, 300) + '…' : text });
      quote.setAttribute('dir', 'auto');
      const ta = c.createEl('textarea', { cls: 'wr-np-edit-area', attr: { rows: '3', placeholder: 'Comment (optional): why you are keeping this', dir: 'auto' } });
      const row = c.createDiv({ cls: 'wr-np-modal-row' });
      row.createEl('span', { cls: 'wr-np-hint', text: sendKey(c) + ' to send, Esc to cancel' });
      const btn = row.createEl('button', { text: 'Send (' + sendKey(c) + ')', cls: 'mod-cta' });
      const submit = () => { const v = ta.value.replace(/\s+$/, ''); ctl.close(); onSubmit(v); };
      btn.addEventListener('click', submit);
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } });
      c.ownerDocument.defaultView.setTimeout(() => ta.focus(), 0);
    },
  });
}

// What the prose check colors mean.
function proseLegendDialog(host) {
  host.ui.dialog({
    build(c) {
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
      c.createEl('p', { cls: 'wr-np-hint', text: 'Colors can overlap, for example an adverb inside a long sentence. A red wavy line is the spellchecker; the purple wavy line is a doubled word. Hebrew gets only long sentences and doubled words. Nothing is saved into your notes.' });
    },
  });
}

// The Writing log in a window (the same screen as the tab and the sidebar), with buttons to pin it (where the host has
// a sidebar for it) or open the History tab. scope: the book it starts with, else the host's current one.
function writingLogDialog(host, scope) {
  host.ui.dialog({
    cls: 'wr-log-modal',
    build(c, ctl) {
      const ui = new WritingLogUI(host, c);
      if (scope) { ui.scope = scope; ui.manual = true; }
      if (host.openLogSidebar) ui.onPin = () => { ctl.close(); host.openLogSidebar(); };
      ui.onHistory = () => { ctl.close(); host.openHistory(); };
      ui.draw();
    },
  });
}

module.exports = { askTakeOther, deleteNotesDialog, deleteProjectDialog, deleteManuscriptDialog, manuscriptSourceDialog, msAddDialog, msCommentDialog, commentDialog, proseLegendDialog, writingLogDialog };
