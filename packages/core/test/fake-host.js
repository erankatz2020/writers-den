'use strict';
// A Host (see packages/core/src/host.js) that needs no Obsidian, for tests. Every method can be replaced.
// Keep it in step with the contract: a method added to host.js is added here too.
// `calls` records what the screens asked for; `notepadText` is the notepad file's text, kept in memory.
const { parseNotepad, serializeNotepad } = require('../src/logic/notepad');
const { fakeVault } = require('./fake-vault');
const { tlParse } = require('../src/logic/timeline');

function fakeHost(over = {}) {
  const calls = [];
  const state = { notepadText: '# Notepad\n', settings: {}, scroll: {}, files: new Map(), vault: fakeVault({}), orgCache: new Map(), descs: {}, opened: [], research: null, overlay: null, uis: [] };
  const host = {
    calls, state,
    today: () => '2026-03-15',
    currentProjectPath: () => null,
    allProjects: () => [],
    logSources: async () => [],
    openHistory: () => { calls.push('openHistory'); },
    backLabel: (path) => (path && path !== 'all' ? path.split('/').pop() : 'Writing Projects'),
    goProject: (el, path) => { calls.push('goProject:' + path); },
    ui: {
      icon: (el, name) => { calls.push('icon:' + name); },
      notice: (text, ms) => { calls.push('notice:' + (typeof text === 'string' ? text : '[fragment]')); const n = { hide() { calls.push('notice.hide'); }, text, ms }; state.lastNotice = n; return n; },
      pickNote: (onChoose, onDone) => { calls.push('pickNote'); state.picker = { onChoose, onDone }; },
      pickChapterFile: (folder, taken, onChoose) => { calls.push('pickChapterFile'); state.chapterPicker = { folder, taken, onChoose }; },
      askKind: (onSubmit) => { calls.push('askKind'); state.kindAsker = { onSubmit }; },
      askDeleteEvent: (title, noteName, done) => { calls.push('askDeleteEvent:' + title + ':' + noteName); state.deleteAsker = { title, noteName, done }; },
      askName: (title, value, onSubmit, allowEmpty) => { calls.push('askName:' + title); state.asker = { title, value, onSubmit, allowEmpty }; },
      menu: (e, items) => { calls.push('menu'); state.menu = items; },
      editText: (title, quote, value, okText, onSubmit) => { calls.push('editText:' + title); state.editor = { title, quote, value, okText, onSubmit }; },
    },
    render: {
      session: () => ({ markdown: (md, el) => { calls.push('markdown'); el.createDiv({ text: md }); }, dispose: () => {} }),
    },
    files: {
      get: (path) => state.vault.get(path),
      root: () => state.vault.root,
      read: (f) => state.vault.read(f),
      cachedRead: async (file) => state.files.get(file.path) || state.vault.text(file.path) || '',
      frontmatter: (f) => state.vault.frontmatter(f),
      tags: (f) => state.vault.tags(f),
      processFrontMatter: (f, fn) => state.vault.processFrontMatter(f, fn),
      process: (f, fn) => state.vault.process(f, fn),
      create: (path, text) => state.vault.create(path, text),
      createFolder: (path) => state.vault.createFolder(path),
      resolveLink: (target, source) => state.vault.resolveLink(target, source),
      trash: async (f) => { calls.push('trash:' + f.path); state.vault.remove(f); },
      move: (f, newPath) => { calls.push('move:' + f.path + ':' + newPath); return state.vault.move(f, newPath); },
      addDropped: async (files, dest) => { calls.push('addDropped:' + files.map((x) => x.name).join(',') + ':' + dest); },
    },
    project: {
      readDescs: async () => state.descs,
      byChapterNumber: (items) => items,
      countWords: (text) => (String(text).replace(/^---\n[\s\S]*?\n---\n?/, '').match(/\S+/g) || []).length,
      statCache: () => state.orgCache,
      renumberFromOrder: async (folder, names) => { calls.push('renumber:' + folder.path + ':' + names.join(',')); },
      writeDescFile: async (f, text) => { calls.push('writeDesc:' + f.path + ':' + text); },
    },
    workspace: {
      currentFile: () => null,
      openFile: (file) => { calls.push('openFile:' + file.path); },
      openInEditor: async (file, newTab) => { calls.push('openInEditor:' + file.path + ':' + !!newTab); },
      openLink: (link, source, newTab) => { calls.push('openLink:' + link + ':' + source + ':' + !!newTab); },
      noteFromDrag: () => null,
    },
    settings: {
      get: () => state.settings,
      save: () => { calls.push('saveSettings'); },
    },
    timeline: {
      path: (folder) => (folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_timeline.json',
      read: async (folder) => { const f = state.vault.get((folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_timeline.json'); const r = tlParse(f ? state.vault.text(f.path) : ''); return Object.assign(r, { exists: !!f }); },
      write: async (folder, data) => { calls.push('timeline.write:' + folder.path); state.timelineWritten = data; return true; },
      noteIds: (projectPath) => { const m = new Map(); for (const [id, path] of Object.entries(state.noteIds || {})) if (path.startsWith(projectPath + '/')) m.set(id, path); return m; },
      wikiEntries: (projectPath, cat) => (state.wikiEntries || []).filter((w) => w.cat === cat),
      createWikiNote: async (projectPath, o) => { calls.push('createWikiNote:' + o.cat + ':' + o.name); return state.vault.create(projectPath + '/' + o.name + '.md', '---\ntype: wiki\n' + (o.fm || []).join('\n') + '\n---\n' + (o.desc || '')); },
      openWikiNote: async (f) => { calls.push('openWikiNote:' + f.path); },
      projectChapters: (projectPath) => state.vault.root.children.filter(() => false),
    },
    outline: {
      find: (folder) => folder.children.filter((c) => !c.children && state.vault.frontmatter(c) && state.vault.frontmatter(c).type === 'outline'),
      create: async (folder) => { calls.push('outline.create:' + folder.path); return state.vault.create(folder.path + '/Outline.md', '---\ntype: outline\n---\n'); },
      openRaw: async (f) => { calls.push('openRaw:' + f.path); },
      syncOrder: async (f) => { calls.push('syncOrder:' + f.path); },
      syncNumbers: async (f) => { calls.push('syncNumbers:' + f.path); },
      chapterHome: (folder) => folder,
      chaptersFolder: () => null,
      newChapterFolder: async (folder) => folder,
      histories: () => state.olHist || (state.olHist = new Map()),
    },
    notepad: {
      read: async () => state.notepadText,
      update: async (fn) => { const m = parseNotepad(state.notepadText); fn(m); state.notepadText = serializeNotepad(m); },
      file: async () => ({ path: '_notepad.md', name: '_notepad.md', basename: '_notepad', extension: 'md' }),
      label: () => 'Test project',
      researchFile: () => state.research,
      setResearch: (f) => { calls.push('setResearch:' + f.path); state.research = f; },
      jumpToPassage: (c) => { calls.push('jump:' + c.passage); },
      insertIntoNote: (text) => { calls.push('insert:' + text); },
      overlay: () => state.overlay,
      renderAll: () => { calls.push('renderAll'); state.uis.forEach((u) => u.render()); },
      scrollMemory: () => state.scroll,
    },
  };
  // a replacement may be a whole group or just some of its methods
  for (const k of Object.keys(over)) host[k] = (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && typeof host[k] === 'object') ? { ...host[k], ...over[k] } : over[k];
  return host;
}
module.exports = { fakeHost };
