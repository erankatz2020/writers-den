'use strict';
// The small dialogs and pickers, built in the core. Moved out of src/plugin.js (phase 4 of the shared core split):
// each one asks the Host for a window (host.ui.dialog) or a search list (host.ui.pick) and fills it. The plugin only
// wraps the window in an Obsidian modal. Nothing looks or works differently.

// Run fn after the window is drawn (to focus a box); the Host's window may be a popped-out one, so use the element's own.
const later = (el, fn) => el.ownerDocument.defaultView.setTimeout(fn, 0);

// A small box that asks for a name. allowEmpty lets an empty name through.
function askName(host, title, value, onSubmit, allowEmpty) {
  host.ui.dialog({
    build(c, ctl) {
      c.createEl('h3', { text: title });
      const inp = c.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', dir: 'auto' } });
      inp.value = value || '';
      const row = c.createDiv({ cls: 'wr-np-modal-row' });
      row.createEl('span', { cls: 'wr-np-hint', text: 'Enter to confirm, Esc to cancel' });
      const b = row.createEl('button', { text: 'OK', cls: 'mod-cta' });
      const go = () => { const v = inp.value.trim(); ctl.close(); if (v || allowEmpty) onSubmit(v); };
      b.addEventListener('click', go);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      later(c, () => { inp.focus(); inp.select(); });
    },
  });
}

// A box for a longer text (a comment or a task), with the passage it is about shown above it.
function editText(host, title, quote, value, okText, onSubmit) {
  host.ui.dialog({
    build(c, ctl) {
      c.createEl('h3', { text: title });
      if (quote) c.createDiv({ cls: 'wr-np-modal-quote', text: quote.length > 300 ? quote.slice(0, 300) + '…' : quote }).setAttribute('dir', 'auto');
      const ta = c.createEl('textarea', { cls: 'wr-np-edit-area', attr: { rows: '4', dir: 'auto' } });
      ta.value = value || '';
      const submit = () => { const v = ta.value.trim(); if (!v) return; ctl.close(); onSubmit(v); };
      const row = c.createDiv({ cls: 'wr-np-modal-row' });
      row.createEl('span', { cls: 'wr-np-hint', text: 'Cmd+Enter to save, Esc to cancel' });
      row.createEl('button', { text: okText, cls: 'mod-cta' }).addEventListener('click', submit);
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } });
      later(c, () => ta.focus());
    },
  });
}

// A new kind of relationship: its name, and whether it is drawn as a dashed line.
function askKind(host, onSubmit) {
  host.ui.dialog({
    build(c, ctl) {
      c.createEl('h3', { text: 'New kind of relationship' });
      const inp = c.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', placeholder: 'For example mentor, neighbour, ex', maxlength: '40', dir: 'auto', 'aria-label': 'Name of the new kind' } });
      const dl = c.createEl('label', { cls: 'wr-kind-dashed' });
      const dash = dl.createEl('input', { attr: { type: 'checkbox' } });
      dl.createSpan({ text: ' Draw it as a dashed line, like rival and enemy (for ties with tension)' });
      c.createDiv({ cls: 'wr-hm-sub', text: 'It is kept with this project and shows in every list of kinds, here and on the Timeline.' });
      const submit = () => { const n = inp.value.trim(); if (!n) { inp.focus(); return; } ctl.close(); onSubmit(n, dash.checked); };
      const row = c.createDiv({ cls: 'wr-np-modal-row' });
      row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      row.createEl('button', { text: 'Add', cls: 'mod-cta' }).addEventListener('click', submit);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      later(c, () => inp.focus());
    },
  });
}

// Deleting an event that has a wiki note: keep the note, or take it too. done gets 'event' or 'both'.
function askDeleteEvent(host, title, noteName, done) {
  host.ui.dialog({
    build(c, ctl) {
      c.createEl('h3', { text: 'Delete “' + title + '”?' });
      c.createDiv({ cls: 'wr-hm-sub', text: 'This event has a wiki note, “' + noteName + '”. You can keep the note (it stays in the wiki, no longer linked to the timeline) or move it to the trash too.' });
      const row = c.createDiv({ cls: 'wr-np-modal-row' });
      const pick = (v) => { ctl.close(); done(v); };
      row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      row.createEl('button', { text: 'Delete event, keep note' }).addEventListener('click', () => pick('event'));
      row.createEl('button', { text: 'Delete event and note', cls: 'mod-warning' }).addEventListener('click', () => pick('both'));
    },
  });
}

// ---- the pickers: a search box over a list ----
// Search the research notes (the ones whose names do not start with an underscore). onDone runs after the list closes.
function pickNote(host, onChoose, onDone) {
  host.ui.pick({
    placeholder: 'Choose the research note',
    items: () => host.files.markdown().filter((f) => !f.name.startsWith('_')),
    text: (f) => f.path.replace(/\.md$/, ''),
    onChoose,
    onDone,
  });
}

// Search every folder to move something into.
function askFolder(host, onPick) {
  host.ui.pick({
    placeholder: 'Move to which folder?',
    items: () => host.files.all().filter((f) => f.children && !f.path.startsWith('.')),
    text: (f) => (f.path === '/' ? '/ (vault root)' : f.path),
    onChoose: onPick,
  });
}

// Search the plain notes of a folder that are not yet linked to a chapter (taken holds the names already used).
function pickChapterFile(host, folder, taken, onChoose) {
  host.ui.pick({
    placeholder: 'Link which file to this chapter?',
    items: () => host.files.markdown().filter((f) => {
      if (f.name.startsWith('_') || f.parent !== folder || taken.has(f.basename)) return false;
      const fm = host.files.frontmatter(f);
      return !(fm && ['outline', 'wiki', 'cards'].includes(fm.type));
    }),
    text: (f) => f.basename,
    onChoose,
  });
}

module.exports = { askName, editText, askKind, askDeleteEvent, pickNote, askFolder, pickChapterFile };
