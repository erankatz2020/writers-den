'use strict';
// Loads src/plugin.js in Node for the tests, without changing it.
// Obsidian and CodeMirror only exist inside the Obsidian app, so they are replaced by empty
// stand-ins here. main.js keeps its helper functions to itself, so one line is added at the end
// of the copy that is loaded (never to the file itself) to hand them to the tests.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

// Any name asked for (Plugin, Modal, EditorView…) is an empty class that can be extended or called.
const stub = new Proxy({}, {
  get(target, name) {
    if (!(name in target)) target[name] = class { static define() { return {}; } };
    return target[name];
  },
});
stub.normalizePath = (p) => p.replace(/\/+/g, '/');   // enough of Obsidian's for the tests
const FAKE = { obsidian: stub, '@codemirror/view': stub, '@codemirror/state': stub };

// The helpers the tests use. A name missing from main.js fails loudly here, not in a test.
const NAMES = [
  'citeMatches', 'citeShort', 'citeLocator', 'citeText', 'citeParse', 'citeRebuild', 'citeCluster', 'citeMakeKey',
  'citeJoin', 'citeNotePage', 'citeScan', 'citeReplaceText', 'citeLocParts', 'citeIsNoteStyle', 'citeRefTitle', 'citeFallbackBib', 'citeBibMd',
  'refTex', 'refBibName', 'refParseBib', 'refParseCsl', 'refParseRis', 'refParse', 'refFamily', 'refFormat', 'refPlain',
  'exFootnotes', 'FN_RE', 'chNumber', 'chSortByNumber', 'chRenumber', 'chDirName', 'chMovePlan', 'chDefaultName', 'CH_DIR_PROP',
  'TlResolver', 'tlResolveAll', 'tlDateProblem', 'tlFormat', 'tlSlug', 'tlParse', 'tlEmpty', 'tlSerialize', 'tlUTC', 'TL_FILE',
  'tlHuman', 'tlScale', 'tlTicks', 'tlPack', 'tlGapHeight', 'tlIsRtl', 'tlConvertDate', 'tlDefaultDate', 'tlDateFromParts', 'tlPartsOfDate', 'tlPartsProblem', 'wkTemplateText', 'wkTemplateCats', 'tlAddEvent', 'tlDeleteEvent', 'tlRestoreEvent', 'WK_CATS', 'WK_CAT_PROP', 'wkKey', 'wkIsBuiltin', 'wkLabel', 'wkCategoryOf', 'wkGroups', 'wkOptions', 'wkPlan', 'wkYamlValue', 'WK_RESERVED', 'tlNoteName', 'tlRemapPath', 'tlForgetPath', 'tlChapterLinks', 'wkNameParts', 'wkAliasesToAdd', 'TL_PALETTE', 'tlColorOf', 'tlTrackX', 'tlTickMode', 'tlSpanFit', 'tlArcBeats', 'tlArcFit', 'tlDefaultTracks', 'tlDefaultArc', 'tlHex', 'tlEventColor', 'tlEventDots', 'tlHasFullDates', 'tlCalKeys', 'tlCalMonth', 'tlMonthKey', 'wkCatColor', 'WK_CAT_COLORS', 'tlRelEdges', 'tlRelChanges', 'tlCirclePos', 'tlAddPhase', 'tlRemovePhase', 'tlPhasesAt', 'TL_KINDS', 'TL_START', 'tlCharOfNote', 'tlEnsureChar', 'tlCharRels', 'tlStarPos', 'tlStepWhen', 'tlKindsOf', 'tlIsDashed', 'tlAddKind', 'tlCleanKinds', 'tlShortName', 'tlLabelX', 'tlForceStep', 'wkFindNames', 'tlEndSpan', 'tlUntil', 'tlEndProblem', 'tlOngoing',
];

// Functions that moved into packages/core/src/logic/ are required straight from there.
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

function loadPlugin() {
  const file = path.join(__dirname, '..', 'src', 'plugin.js');
  const src = fs.readFileSync(file, 'utf8') +
    '\nmodule.exports.__test = { ' + NAMES.filter((n) => !(n in CORE)).join(', ') + ' };\n';
  const m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  const realRequire = m.require.bind(m);
  // src/host-obsidian.js needs obsidian too, so it is loaded the same way, with the stand-ins.
  const hostFile = path.join(__dirname, '..', 'src', 'host-obsidian.js');
  m.require = (id) => {
    if (id in FAKE) return FAKE[id];
    if (id === './host-obsidian') {
      const h = new Module(hostFile, m);
      h.filename = hostFile; h.paths = Module._nodeModulePaths(path.dirname(hostFile));
      h.require = (x) => (x in FAKE ? FAKE[x] : Module.prototype.require.call(h, x));
      h._compile(fs.readFileSync(hostFile, 'utf8'), hostFile);
      return h.exports;
    }
    return realRequire(id);
  };
  m._compile(src, file);
  const WritersDen = m.exports;
  return { WritersDen, ...WritersDen.__test, ...CORE };
}

// A stand-in for the plugin with only the parts the citation code reads: the settings and the sources.
function fakePlugin(WritersDen, items, cite) {
  const p = Object.create(WritersDen.prototype);
  p.settings = { cite: Object.assign({ source: 'file', file: 'References/library.bib', style: 'apa' }, cite) };
  p.zot = { loaded: true, items: [], file: items, byKey: new Map(items.map((it) => [it.ck, it])), fmt: new Map() };
  return p;
}

module.exports = { loadPlugin, fakePlugin, CORE, obsidian: stub, fixture: (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8') };
