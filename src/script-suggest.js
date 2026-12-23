'use strict';
// Suggestions while writing a script (Settings > Scripts > Wiki suggestions): the speaker on a Character line, and the place and time
// on a scene heading, taken from the project's Wiki. The rules are in the core (logic/script-suggest.js); this only shows the list.
const { EditorSuggest, Notice } = require('obsidian');
const S = require('../packages/core/src/logic/script-suggest');

const SOURCE = { wiki: 'Wiki', script: 'In this script', common: '' };

class ScriptSuggest extends EditorSuggest {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.navigated = false; this.kind = null; this.items = []; }

  // The project's Wiki characters and locations as [{ name, aliases, path }].
  wikiLists(file) {
    const p = this.plugin, pf = file ? p.projectFolder(file) : null;
    if (!pf) return { path: null, chars: [], locs: [] };
    const es = p.wikiEntryList(pf.path), conv = (x) => ({ name: x.file.basename, aliases: p.wikiNamesOf(x.file).slice(1), path: x.file.path });
    return { path: pf.path, chars: es.filter((x) => x.key === 'character').map(conv), locs: es.filter((x) => x.key === 'location').map(conv) };
  }

  onTrigger(cursor, editor, file) {
    const p = this.plugin, s = p.settings.script;
    if (!file || !s || !s.on || !s.suggest || !editor.cm || !p.scriptHere) return null;
    const h = p.scriptHere(editor.cm); if (!h) return null;
    const line = editor.getLine(cursor.line), ctx = S.suggestContext(h.type, line.slice(0, cursor.ch));
    if (!ctx || cursor.ch !== line.length) return null;
    this.kind = ctx.kind;
    if (!this.isOpen) this.navigated = false;
    return { start: { line: cursor.line, ch: ctx.from }, end: cursor, query: ctx.query };
  }

  getSuggestions(ctx) {
    const lines = ctx.editor.getValue().split('\n'), line = ctx.start.line, q = ctx.query, w = this.wikiLists(ctx.file);
    let items = [];
    if (this.kind === 'character') {
      items = S.characterChoices({ query: q, wiki: w.chars, lines, line });
      if (q.trim().length >= 2 && w.path && !S.inWiki(q, w.chars)) items.push({ text: S.baseName(q), source: 'add', add: true });
    } else if (this.kind === 'place') items = S.placeChoices({ query: q, wiki: w.locs, lines, line });
    else if (this.kind === 'time') items = S.timeChoices(q);
    else if (this.kind === 'prefix') items = S.prefixChoices(q);
    const typed = q.trim().toUpperCase();
    if (items.length === 1 && items[0].text === typed && !items[0].add) items = [];   // already complete: nothing to offer
    this.items = items.slice(0, 12);
    return this.items;
  }

  renderSuggestion(it, el) {
    el.addClass('wd-sc-sug');
    if (it.add) { el.createDiv({ cls: 'wd-sc-sug-name', text: 'Add ' + it.text + ' to the Wiki as a character' }).setAttribute('dir', 'auto'); return; }
    el.createDiv({ cls: 'wd-sc-sug-name', text: it.text }).setAttribute('dir', 'auto');
    const note = it.guess ? 'next to speak?' : it.alias ? 'also called ' + it.alias : (SOURCE[it.source] || '');
    if (note) el.createDiv({ cls: 'wd-sc-sug-note', text: note }).setAttribute('dir', 'auto');
  }

  async selectSuggestion(it) {
    const ctx = this.context; if (!ctx) return;
    const ed = ctx.editor, put = (text) => { ed.replaceRange(text, ctx.start, ctx.end); ed.setCursor({ line: ctx.start.line, ch: ctx.start.ch + text.length }); };
    if (it.add) {
      put(it.text);
      await this.addToWiki(ctx.file, it.text);
      return;
    }
    if (this.kind === 'prefix') put(it.text + ' ');
    else if (this.kind === 'place') { put(it.text + ' - '); this.retrigger(); }
    else put(it.text);
  }

  async addToWiki(file, name) {
    const p = this.plugin, pf = p.projectFolder(file); if (!pf) return;
    const title = name.split(/(\s+)/).map((w) => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w).join('');
    try {
      await p.wk.createWikiNote(pf.path, { cat: 'character', name: title });
      new Notice(title + ' is in the Wiki now (Character). Open the Wiki to add details.');
    } catch (e) { console.error(e); new Notice('Could not add ' + title + ' to the Wiki.'); }
  }

  // Show the list again without a keystroke: after Tab put an element on an empty line, and after a place is chosen.
  retrigger() {
    window.setTimeout(() => {
      const ws = this.app.workspace, ae = ws.activeEditor, ed = ae && ae.editor;
      if (!ed || !ae.file) return;
      try { this.trigger(ed, ae.file, true); } catch { /* the list stays closed */ }
    }, 30);
  }

  // Enter picks the highlighted row when it completes what is typed or the writer moved to a row with the arrow keys; otherwise Enter
  // goes on to the next element as usual (a finished name does not need picking).
  wantsEnter() {
    if (!this.isOpen || !this.items.length) return false;
    if (this.navigated) return true;
    const first = this.items[0], ctx = this.context;
    return !!ctx && !first.add && first.text.length > ctx.query.trim().length && first.text.startsWith(ctx.query.trim().toUpperCase());
  }
  noteKey(key) { if (key === 'ArrowDown' || key === 'ArrowUp') this.navigated = true; }
}

module.exports = { ScriptSuggest };
