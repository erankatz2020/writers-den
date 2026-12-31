'use strict';
// Wiki names underlined in the text: the core's names and marks, read again when an entry, a book or a timeline changes.
const { WikiNames } = require('../../core/src/ui/wiki-names');
const { wikiExtension } = require('../../core/src/editor/wiki-extension');
const { TL_FILE } = require('../../core/src/logic/timeline');
const { SW_TYPE } = require('../../core/src/logic/shared-wiki');

/** @param {object} o win, settings, host, files (the vault's), tabs() (the tabs, once made), openNote(file). */
function createWikiNames({ win, settings, host, files, tabs, openNote }) {
  let timer = null, on = true;
  const entries = new Set(), timelines = new Map();
  const names = new WikiNames(host, { timeline: (book) => {
    if (!timelines.has(book)) {
      timelines.set(book, null);
      host.timeline.dataFor(book).then((r) => { if (on && r.data) { timelines.set(book, r.data); refresh(); } }).catch((e) => console.error(e));
    }
    return timelines.get(book);
  } });
  function refresh() { names.forget(); if (tabs()) tabs().repaint(); }

  files.onChange((type, file) => {
    if (!on) return;
    const kind = (!file.children && files.frontmatter(file) || {}).type;
    const wiki = kind === 'wiki' || kind === SW_TYPE, was = entries.has(file.path);
    if (wiki) entries.add(file.path); else entries.delete(file.path);
    if (file.name === TL_FILE) timelines.clear();
    if (type === 'modify' && !wiki && !was && file.name !== '_project.md' && !(file.name === TL_FILE && settings.get().wiki.underline === 'timeline')) return;
    win.clearTimeout(timer);
    timer = win.setTimeout(refresh, 600);
  });
  for (const f of files.markdown()) if ((files.frontmatter(f) || {}).type === 'wiki') entries.add(f.path);

  return {
    extension: wikiExtension(host, {
      version: () => names.version, wikiFor: (file) => names.for(file), homeOf: (f, book) => names.homeOf(f, book),
      openWiki: (book, path) => host.home.openWiki(book, path), openWikiNote: openNote,
    }),
    refresh,
    toggle() {
      const wiki = settings.get().wiki;
      wiki.on = !wiki.on;
      settings.save().catch((e) => console.error(e));
      refresh();
    },
    destroy() { on = false; win.clearTimeout(timer); },
  };
}

module.exports = { createWikiNames };
