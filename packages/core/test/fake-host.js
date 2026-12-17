'use strict';
// A Host (see packages/core/src/host.js) that needs no Obsidian, for tests. Every method can be replaced.
// Keep it in step with the contract: a method added to host.js is added here too.
// `calls` records what the screens asked for; `notepadText` is the notepad file's text, kept in memory.
const { parseNotepad, serializeNotepad } = require('../src/logic/notepad');

function fakeHost(over = {}) {
  const calls = [];
  const state = { notepadText: '# Notepad\n', settings: {}, scroll: {}, files: new Map(), research: null, overlay: null, uis: [] };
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
      notice: (text) => { calls.push('notice:' + text); },
      pickNote: (onChoose, onDone) => { calls.push('pickNote'); state.picker = { onChoose, onDone }; },
      editText: (title, quote, value, okText, onSubmit) => { calls.push('editText:' + title); state.editor = { title, quote, value, okText, onSubmit }; },
    },
    render: {
      session: () => ({ markdown: (md, el) => { calls.push('markdown'); el.createDiv({ text: md }); }, dispose: () => {} }),
    },
    files: {
      cachedRead: async (file) => state.files.get(file.path) || '',
    },
    workspace: {
      currentFile: () => null,
      openFile: (file) => { calls.push('openFile:' + file.path); },
      openLink: (link, source, newTab) => { calls.push('openLink:' + link + ':' + source + ':' + !!newTab); },
      noteFromDrag: () => null,
    },
    settings: {
      get: () => state.settings,
      save: () => { calls.push('saveSettings'); },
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
