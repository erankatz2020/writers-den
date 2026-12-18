'use strict';
// What the older tests in test/ share: every pure function of the core in one object (CORE), a reader for the fixture files,
// and a stand-in citation service over a list of sources (no plugin and no Obsidian).
const fs = require('node:fs');
const path = require('node:path');
const { createCiteBook } = require('../packages/core/src/ui/cite-book');

const CORE = Object.assign({},
  require('../packages/core/src/logic/chapters'),
  require('../packages/core/src/logic/replace'),
  require('../packages/core/src/logic/timeline'),
  require('../packages/core/src/logic/wiki'),
  require('../packages/core/src/logic/cite'),
  require('../packages/core/src/logic/refs'),
  require('../packages/core/src/logic/export'),
  require('../packages/core/src/logic/import'),
  require('../packages/core/src/logic/shelf'),
  require('../packages/core/src/logic/desk'),
  require('../packages/core/src/ui/add-files'),
  require('../packages/core/src/ui/shelf'));

// The citation service over a list of sources from a reference file (items), with the given cite settings.
function fakeCites(items, cite) {
  const c = Object.assign({ source: 'file', file: 'References/library.bib', style: 'apa' }, cite);
  const byKey = new Map(items.map((it) => [it.ck, it]));
  const src = ['zotero', 'file', 'both'].includes(c.source) ? c.source : c.file ? 'file' : 'zotero';
  const host = {
    settings: { get: () => ({ cite: c }) },
    cite: {
      all: () => items.map((it) => Object.assign({ lib: 'file', k: it.ck }, it)),
      item: (key) => { const it = byKey.get(key); return it ? Object.assign({ lib: 'file', k: it.ck }, it) : null; },
      source: () => src, loaded: () => true, usesZotero: () => src !== 'file', sync: async () => {}, zotGet: async () => ({ json: () => [] }),
      keys: () => byKey.keys(),
    },
  };
  return createCiteBook(host);
}

module.exports = { CORE, fakeCites, fixture: (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8') };
