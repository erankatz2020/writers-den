'use strict';
// Scripts (screenplay, stage play, comic) in the page: the core's elements and its Tab and Return keys, the list of speakers,
// places and times, and the Script menu (dialogue focus, reports, a new scene, import).
const { startCompletion, completionStatus, currentCompletions, selectedCompletionIndex } = require('@codemirror/autocomplete');
const { scriptExtensions } = require('../../core/src/editor/script-extension');
const { isScript } = require('../../core/src/logic/fountain');
const { suggestContext, suggestions, completes, rowNote, entryName } = require('../../core/src/logic/script-suggest');
const { makeReport, projectSpeakers } = require('../../core/src/ui/script-report');
const { importScriptDialog } = require('../../core/src/ui/script-import');
const { newFileDialog } = require('../../core/src/ui/dialogs-project');

/** @param {object} o settings, host, tabs() (the tabs, once made), book() (the folder of the book in front, or null), flush() (save what is open), openAtEnd(file). */
function createScripts({ settings, host, tabs, book, flush, openAtEnd }) {
  const prefs = () => settings.get().script;
  let focus = '', here = () => null;

  const suggest = {
    noteKey() {},
    // Enter picks a row that completes what is typed, or one the writer moved to; otherwise it goes on to the next element.
    wantsEnter(view) {
      if (completionStatus(view.state) !== 'active') return false;
      const first = currentCompletions(view.state)[0];
      return !first || !first.row || selectedCompletionIndex(view.state) > 0 || completes(first.row, first.query);   // no row: another list, such as [[
    },
    retrigger(view) { startCompletion(view); },
  };

  async function addToWiki(path, name) {
    const title = entryName(name);
    try {
      await host.wk.createWikiNote(path, { cat: 'character', name: title });
      host.ui.notice(title + ' is in the Wiki now (Character). Open the Wiki to add details.');
    } catch (e) { console.error(e); host.ui.notice('Could not add ' + title + ' to the Wiki.'); }
  }

  /** The completion source: who speaks, INT. or EXT., the place and the time of day. */
  function complete(context) {
    if (!prefs().on || !prefs().suggest || !context.view) return null;
    const at = here(context.view), line = context.state.doc.lineAt(context.pos);
    if (!at || context.pos !== line.to || at.line.from !== line.from) return null;
    const ctx = suggestContext(at.type, line.text);
    if (!ctx) return null;
    const folder = host.project.folderOf(host.editor.fileOf(context.view)), path = folder ? folder.path : null;
    const entries = (key) => (path ? host.wk.wikiEntryList(path) : []).filter((x) => x.key === key).map((x) => ({ name: x.file.basename, aliases: host.wiki.namesOf(x.file).slice(1), path: x.file.path }));
    const { kind, query } = ctx;
    const rows = suggestions(kind, { query, chars: kind === 'character' ? entries('character') : [], locs: kind === 'place' ? entries('location') : [], lines: context.state.doc.toString().split('\n'), line: line.number - 1, canAdd: !!path, lang: at.lang });
    if (!rows.length) return null;
    return {
      from: line.from + ctx.from, filter: false,   // the core has matched them already
      options: rows.map((row) => ({
        row, query,
        label: row.add ? 'Add ' + row.text + ' to the Wiki as a character' : row.text,
        detail: rowNote(row) || undefined,
        apply: (view, completion, from, to) => {
          const text = row.text + (kind === 'prefix' ? ' ' : kind === 'place' ? ' - ' : '');
          view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.complete' });
          if (row.add) addToWiki(path, row.text);
          else if (kind === 'prefix' || kind === 'place') startCompletion(view);   // the place comes next, then the time
        },
      })),
    };
  }

  const inBook = (fn) => async () => {
    const folder = book();
    if (!folder) { host.ui.notice('Open a book or a scene first.'); return; }
    await flush();   // the reports read the files
    await fn(folder);
  };
  const pickSpeaker = async (folder, extra, onChoose) => {
    const people = await projectSpeakers(host, folder);
    if (!people.length && !extra.length) { host.ui.notice('Nobody speaks in this book yet.'); return; }
    host.ui.pick({ placeholder: 'Whose dialogue?', items: () => extra.concat(people), text: (p) => (p.off ? p.name : p.name + '  (' + p.words + ' words, ' + p.speeches + ' speeches)'), onChoose });
  };
  const run = {
    'script-scene': inBook(async (folder) => {
      const scenes = await host.outline.newChapterFolder(folder);
      newFileDialog(host, scenes, async (o) => { const f = await host.shelf.createKindFile(scenes, o); if (f) await openAtEnd(f); }, 'script', true);
    }),
    'script-focus': inBook((folder) => pickSpeaker(folder, focus ? [{ name: 'Show everything again', off: true }] : [], (p) => {
      focus = p.off ? '' : p.name;
      if (tabs()) tabs().repaint();
      host.ui.notice(focus ? 'Dialogue focus: ' + focus : 'Dialogue focus off.');
    })),
    'script-report': inBook((folder) => makeReport(host, folder, 'characters')),
    'script-dialogue': inBook((folder) => pickSpeaker(folder, [], (p) => { makeReport(host, folder, 'dialogue', p.name).catch((e) => console.error(e)); })),
    'script-import': inBook(async (folder) => importScriptDialog(host, await host.outline.newChapterFolder(folder))),
  };

  return {
    extensions: scriptExtensions(host, { focus: () => focus, suggest: () => (prefs().suggest ? suggest : null), expose: (x) => { here = x.here; } }),
    complete,
    run,
    isScript: (file) => !!file && prefs().on && isScript(file.path, host.files.frontmatter(file)),
  };
}

module.exports = { createScripts };
