'use strict';
// Citations in the desktop app: the Host's `cite` group, over the core's CiteStore (Zotero and the reference file),
// and what the plugin does around it: the source picker, the reference style, and the list that opens after [@.
const { CiteStore } = require('../../core/src/ui/cite-store');
const { citeDialog, citeStyleDialog, sourcesDialog, libraryDialog } = require('../../core/src/ui/dialogs-cite');
const { citeKeyFixer } = require('../../core/src/editor/cite-extension');
const { CITE_STYLES, citeSearch, citeShort, citeTrigger } = require('../../core/src/logic/cite');

/** @param {object} host The desktop host. @param {object} app The window's part: activeFile(), citingFile() (the note or manuscript in front), editorTarget(), targetName() (the note that is in), repaint(), hoverAt(el). */
function createCite(host, app) {
  let tick = 0;
  const repaint = () => { tick++; if (app.repaint) app.repaint(); };
  const store = new CiteStore(host, repaint);
  const prefs = () => host.settings.get().cite;
  const notice = (text, ms) => host.ui.notice(text, ms);

  const projectFile = (file) => {
    if (file && file.name === '_project.md') return file;
    const folder = file && host.project.folderOf(file);
    return folder ? host.files.get(folder.path + '/_project.md') || null : null;
  };
  const inFront = () => (app.citingFile ? app.citingFile() : app.activeFile());
  const styleFor = (file) => {
    const pf = projectFile(file), fm = pf ? host.files.frontmatter(pf) : null;
    return String((fm && fm['citation-style']) || prefs().style || 'apa').trim();
  };
  const target = () => (app.editorTarget ? app.editorTarget() : null);

  // The source picker for the note in front; narrative: Smith (2020).
  async function open(narrative) {
    const where = target();
    if (!where) { notice('Put the cursor in a note first, where the citation should go.'); return; }
    if (!store.zot.loaded) {
      if (!store.citeUsesZotero()) { notice('No sources yet. Choose where they come from.'); sourcesDialog(host); return; }
      notice('Reading your Zotero library…');
      const r = await store.zotSync(true);
      if (!r.ok) { notice(store.zotErrorText(r.error) + ' (No Zotero? Use a reference file from Mendeley, EndNote or JabRef instead.)', 12000); sourcesDialog(host); return; }
      if (!store.citeAll().length) { notice('Your Zotero library is empty.'); return; }
    } else if (store.citeUsesZotero() && store.zot.items.length && Date.now() - store.zot.when > 60 * 1000) {
      void store.zotSync(false);
    }
    const pf = projectFile(inFront()), fm = pf ? host.files.frontmatter(pf) : null;
    if (pf && !(fm && fm['citation-style'])) { citeStyleDialog(host, pf, () => citeDialog(host, where, !!narrative)); return; }
    citeDialog(host, where, !!narrative);
  }

  const cite = {
    all: () => store.citeAll(),
    loaded: () => store.zot.loaded,
    usesZotero: () => store.citeUsesZotero(),
    sync: (full) => store.zotSync(full),
    zotGet: (path) => store.zotGet(path),
    keys: () => store.zot.byKey.keys(),
    keyOf: (it) => store.citeKeyOf(it),
    item: (key) => store.citeItem(key),
    source: () => store.citeSrc(),
    insert: (where, list, narrative, locs) => store.insertCite(where, list, narrative, locs),
    openFromActive: () => open(false),
    styleFor,
    setStyle: async (pf, id) => {
      if (pf) await host.files.processFrontMatter(pf, (fm) => { fm['citation-style'] = id; });
      else { prefs().style = id; await host.settings.save(); }
      repaint();
      notice('Reference style: ' + ((CITE_STYLES.find((x) => x[0] === id) || [])[1] || id));
    },
    reload: (quiet) => store.citeReload(quiet),
    config: () => ({ source: store.citeSrc(), file: String(prefs().file || ''), zotero: store.zot.items.length, fileCount: store.zot.file.length }),
    setSource: async (v) => { prefs().source = v; await host.settings.save(); store.zotIndex(); },
    setFile: async (path) => { prefs().file = path; await host.settings.save(); },
    loadFile: () => store.refLoad(),
    errorText: (err) => store.zotErrorText(err),
    target,
    projectFile,
    ranges: (text) => store.citeRanges(text),
    hoverAt: (el) => { if (app.hoverAt) app.hoverAt(el); },
    keyFixer: (el) => citeKeyFixer(el),
  };

  // What the core's editor extension asks for.
  const editorHooks = {
    version: () => tick,
    known: () => store.zot.loaded,
    item: (key) => store.citeItem(key),
    styleFor,
    format: (src, narrative, style, need) => store.citeFormat(src, narrative, style, need),
    queue: (style, need) => store.citeFmtQueue(style, need),
  };

  // The sources that match what is typed after @: [@, ;@ inside the brackets, or an @ that starts a word.
  function complete(context) {
    if (!prefs().on || !store.zot.loaded) return null;
    const line = context.state.doc.lineAt(context.pos), at = citeTrigger(line.text.slice(0, context.pos - line.from));
    if (!at) return null;
    const { query } = at, from = context.pos - query.length;
    const found = citeSearch(store.citeAll(), query, (it) => store.citeKeyOf(it), prefs().recent, 12);
    return {
      from, filter: false,   // the search has already matched author, year and title
      options: found.map((it) => ({
        label: citeShort(it), detail: it.t || undefined,
        apply: (view, completion, start, end) => {
          let key = store.citeKeyOf(it);
          // The closing bracket comes with it, when there is none yet.
          const close = at.bracket && !/^[^[\n]*\]/.test(view.state.sliceDoc(end, view.state.doc.lineAt(end).to)) ? ']' : '';
          const put = () => { if (key) view.dispatch({ changes: { from: start, to: end, insert: key + close }, selection: { anchor: start + key.length }, userEvent: 'input.complete' }); };
          if (key) { put(); return; }
          // A source Zotero gave no key: make one, as Insert citation does.
          const nowhere = { editor: { getCursor: () => ({ line: 0, ch: 0 }), getLine: () => '', replaceRange() {}, setCursor() {}, focus() {} } };
          store.insertCite(nowhere, [it], false, []).then(() => { key = store.citeKeyOf(it); put(); }).catch((e) => console.error(e));
        },
      })),
    };
  }

  // The copy of the Zotero library kept from last time, and the reference file; then again whenever that file changes.
  async function load() {
    await store.zotLoadCache();
    if (store.citeUsesFile()) await store.refLoad();
  }
  host.files.onChange((type, file) => {
    if (prefs().file && file && file.path === host.files.normalizePath(prefs().file)) store.refLoad().catch((e) => console.error(e));
  });

  // The list of sources with its search. The place is kept from when it opens: the windows over the text do not move it.
  function library() {
    const where = target(), name = where && app.targetName ? app.targetName() : '';
    libraryDialog(host, where ? (it) => store.insertCite(where, [it], false, []).catch((e) => console.error(e)) : undefined, { where: name ? '“' + name + '”' : '', more: () => sourcesDialog(host, library) });
  }

  return {
    cite, editorHooks, complete, load, open, repaint,
    sources: () => sourcesDialog(host),
    library,
    style: () => citeStyleDialog(host, projectFile(inFront()), null),
  };
}

module.exports = { createCite };
