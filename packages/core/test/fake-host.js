'use strict';
// A Host (see packages/core/src/host.js) that needs no Obsidian, for tests. Every method can be replaced.
// Keep it in step with the contract: a method added to host.js is added here too.
// `calls` records what the screens asked for; `notepadText` is the notepad file's text, kept in memory.
const { parseNotepad, serializeNotepad } = require('../src/logic/notepad');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');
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
    openLogSidebar: () => { calls.push('openLogSidebar'); },
    openHistory: () => { calls.push('openHistory'); },
    backLabel: (path) => (path && path !== 'all' ? path.split('/').pop() : 'Writing Projects'),
    goProject: (el, path) => { calls.push('goProject:' + path); },
    ui: {
      icon: (el, name) => { calls.push('icon:' + name); },
      notice: (text, ms) => { calls.push('notice:' + (typeof text === 'string' ? text : '[fragment]')); const n = { hide() { calls.push('notice.hide'); }, text, ms }; state.lastNotice = n; return n; },
      // The core's own dialogs run for real against a fake element; the test reads state.dialog and clicks in it.
      folderSuggest: (input) => { calls.push('folderSuggest'); },
      dialog: (spec) => { calls.push('dialog'); const el = new FakeEl(); let closed = 0; const ctl = { close() { closed++; calls.push('dialog.close'); }, setTitle(x) { state.dialogTitle = x; }, modalEl: new FakeEl() }; state.dialogTitle = spec.title || ''; spec.build(el, ctl); state.dialog = { el, ctl, spec, closed: () => closed }; },
      suggest: (spec) => {
        calls.push('suggest');
        const inputEl = new FakeEl(), above = [];
        const ctl = { close() { calls.push('suggest.close'); state.suggest.closed = true; }, inputEl, selected: () => state.suggestSelected || null, reset() { calls.push('suggest.reset'); inputEl.value = ''; }, addAbove: (cls) => { const e = new FakeEl('div', { cls }); above.push(e); return e; } };
        state.suggest = { spec, ctl, above, closed: false };
        if (spec.mount) spec.mount(ctl);
      },
      pick: (spec) => { calls.push('pick:' + spec.placeholder); state.pick = { spec, items: spec.items(), texts: spec.items().map(spec.text) }; },
      pickNote: (onChoose, onDone) => { calls.push('pickNote'); state.picker = { onChoose, onDone }; },
      pickChapterFile: (folder, taken, onChoose) => { calls.push('pickChapterFile'); state.chapterPicker = { folder, taken, onChoose }; },
      askWikiCategories: (projectPath, done) => { calls.push('askWikiCategories:' + projectPath); state.wikiCatsDone = done; },
      askFolder: (onPick) => { calls.push('askFolder'); state.folderAsker = { onPick }; },
      askNewFile: (folder, onCreate, opts) => { calls.push('askNewFile:' + folder.path); state.newFileAsker = { folder, onCreate, opts }; },
      askNewProject: () => { calls.push('askNewProject'); },
      askKind: (onSubmit) => { calls.push('askKind'); state.kindAsker = { onSubmit }; },
      askDeleteEvent: (title, noteName, done) => { calls.push('askDeleteEvent:' + title + ':' + noteName); state.deleteAsker = { title, noteName, done }; },
      askName: (title, value, onSubmit, allowEmpty) => { calls.push('askName:' + title); state.asker = { title, value, onSubmit, allowEmpty }; },
      menu: (e, items) => { calls.push('menu'); state.menu = items; state.menuAt = e; },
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
      links: (f) => state.vault.links(f),
      readBinary: async (f) => new TextEncoder().encode(state.vault.text(f.path) || '').buffer,
      copy: async (f, path) => { calls.push('copy:' + f.path + ':' + path); return state.vault.create(path, state.vault.text(f.path) || ''); },
      link: (f, sourcePath) => '[[' + f.basename + ']]',
      onChange: (fn) => { calls.push('onChange'); state.changed = fn; },
      pdfToMarkdown: async () => 'pdf text',
      normalizePath: (p) => p.replace(/\/+/g, '/').replace(/^\//, ''),
      markdown: () => { const out = []; const walk = (n) => { for (const c of n.children || []) { if (c.children) walk(c); else if (c.extension === 'md') out.push(c); } }; walk(state.vault.root); return out; },
      all: () => { const out = [state.vault.root]; const walk = (n) => { for (const c of n.children || []) { out.push(c); if (c.children) walk(c); } }; walk(state.vault.root); return out; },
      resolvedLinks: () => state.resolvedLinks || {},
      trash: async (f) => { calls.push('trash:' + f.path); state.vault.remove(f); },
      move: (f, newPath) => { calls.push('move:' + f.path + ':' + newPath); return state.vault.move(f, newPath); },
      createBinary: async (path, data) => { calls.push("createBinary:" + path); return state.vault.create(path, data); },
      addDropped: async (files, dest) => { calls.push('addDropped:' + files.map((x) => x.name).join(',') + ':' + dest); },
    },
    project: {
      folderOf: () => state.projectFolder || null,
      create: async (o) => { calls.push('project.create:' + o.name); state.created = o; return true; },
      chapterMoveCandidates: (folder) => state.moveCandidates || [],
      moveChaptersToFolder: async (folder, dir, names) => { calls.push('moveChapters:' + dir + ':' + names.join(',')); return { moved: names.length, skipped: [] }; },
      compile: async (folder, chosen, o) => { calls.push('compile:' + chosen.length + ':' + o.format); state.compiled = o; return { path: folder.path + '/_export/' + o.title + '.' + o.format }; },
      addChaptersToCanvas: async (file, paths) => { calls.push('canvas:' + paths.length); return paths.length; },
      readDescs: async () => state.descs,
      byChapterNumber: (items) => items,
      countWords: (text) => (String(text).replace(/^---\n[\s\S]*?\n---\n?/, '').match(/\S+/g) || []).length,
      statCache: () => state.orgCache,
      renumberFromOrder: async (folder, names) => { calls.push('renumber:' + folder.path + ':' + names.join(',')); },
      writeDescFile: async (f, text) => { calls.push('writeDesc:' + f.path + ':' + text); },
    },
    workspace: {
      currentFile: () => null,
      showInFolder: (path) => { calls.push('showInFolder:' + path); },
      canOpenExternal: () => !!state.canOpenExternal,
      openExternal: async (path) => { calls.push('openExternal:' + path); },
      openOrFocus: (f) => { calls.push('openOrFocus:' + f.path); },
      openInDen: async (f) => { calls.push('openInDen:' + f.path); },
      openFile: (file) => { calls.push('openFile:' + file.path); },
      openInEditor: async (file, newTab) => { calls.push('openInEditor:' + file.path + ':' + !!newTab); },
      openLink: (link, source, newTab) => { calls.push('openLink:' + link + ':' + source + ':' + !!newTab); },
      noteFromDrag: () => null,
    },
    settings: {
      get: () => state.settings,
      save: () => { calls.push('saveSettings'); },
    },
    shelf: {
      clip: () => state.clip || null,
      setClip: (c) => { state.clip = c; calls.push('setClip:' + (c ? c.mode : 'null')); },
      setDragFile: (p) => { state.dragFile = p; },
      projectFolder: () => state.projectFolder || null,
      wikiCatOptions: () => [],
      createKindFile: async (folder, o) => { calls.push('createKindFile:' + o.kind + ':' + o.name); return state.vault.create((folder.path && folder.path !== '/' ? folder.path + '/' : '') + o.name + '.md', ''); },
      tlLink: (path) => (state.tlLinks || {})[path] || null,
      openOutline: (f) => { calls.push('openOutline:' + f.path); },
      openCardstack: (f) => { calls.push('openCardstack:' + f.path); },
      openManuscript: (f) => { calls.push('openManuscript:' + f.path); },
      openCompile: () => { calls.push('openCompile'); },
    },
    wiki: {
      extraCats: () => state.extraCats || [],
      migrationPlan: () => state.migrationPlan || [],
      hints: async () => state.hints || { timeline: { character: [], location: [] }, text: [] },
      hideHint: async (pp, name) => { calls.push('hideHint:' + name); },
      newEntry: (pp, cat, done) => { calls.push('newEntry:' + cat); state.entryDone = done; },
      addCat: async (pp, key) => { calls.push('addCat:' + key); (state.extraCats = state.extraCats || []).push(key); },
      dropCat: async (pp, key) => { calls.push('dropCat:' + key); state.extraCats = (state.extraCats || []).filter((k) => k !== key); },
      addNameAliases: async (f, cat) => { calls.push('addNameAliases:' + f.path + ':' + cat); },
      addNameAliasesAll: async (pp) => { calls.push('addNameAliasesAll'); },
      linkEvent: async (f, patch) => { calls.push('linkEvent:' + f.path + ':' + JSON.stringify(patch)); },
      eventOf: async () => state.eventOf || null,
      namesOf: (f) => state.names ? state.names(f) : [f.basename],
      applyPlan: async (plan) => { calls.push('applyPlan:' + plan.length); return plan.map((x) => ({ path: x.file.path, key: x.key })); },
      undoPlan: async (done) => { calls.push('undoPlan:' + done.length); return done.length; },
    },
    cite: {
      all: () => state.cite || [],
      keyOf: (it) => it.key || '',
      item: (key) => (state.cite || []).find((x) => x.key === key) || null,
      source: () => state.citeSource || 'zotero',
      insert: async (target, list, narrative, locs) => { calls.push('cite.insert:' + list.map((x) => x.key).join(',') + ':' + (narrative ? 'narrative' : 'bracket') + ':' + locs.join('|')); state.inserted = { target, list, narrative, locs }; },
      openFromActive: async () => { calls.push('cite.openFromActive'); },
      styleFor: () => state.citeStyle || 'apa',
      setStyle: async (pf, id) => { calls.push('cite.setStyle:' + (pf ? pf.path : 'default') + ':' + id); },
    },
    replace: {
      open: (folder, init) => { calls.push('replace.open:' + init.find + '>' + init.replace); state.replaceInit = init; },
      spellCheck: async () => state.spellRows || [],
      wikiProblem: () => state.wikiProblem || '',
      ownRename: (path) => { calls.push('ownRename:' + path); },
    },
    timeline: {
      path: (folder) => (folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_timeline.json',
      read: async (folder) => { const f = state.vault.get((folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_timeline.json'); const r = tlParse(f ? state.vault.text(f.path) : ''); return Object.assign(r, { exists: !!f }); },
      write: async (folder, data) => { calls.push('timeline.write:' + folder.path); state.timelineWritten = data; return true; },
      noteIds: (projectPath) => { const m = new Map(); for (const [id, path] of Object.entries(state.noteIds || {})) if (path.startsWith(projectPath + '/')) m.set(id, path); return m; },
      wikiEntries: (projectPath, cat) => (state.wikiEntries || []).filter((w) => w.cat === cat),
      createWikiNote: async (projectPath, o) => { calls.push('createWikiNote:' + o.cat + ':' + o.name); return state.vault.create(projectPath + '/' + o.name + '.md', '---\ntype: wiki\n' + (o.fm || []).join('\n') + '\n---\n' + (o.desc || '')); },
      openWikiNote: async (f) => { calls.push('openWikiNote:' + f.path); },
      attachNote: async (projectPath, kind, id, path) => { calls.push('attachNote:' + kind + ':' + id + ':' + path); },
      open: async (projectPath, sel) => { calls.push('timeline.open:' + projectPath + ':' + (sel || '')); },
      edit: async (projectPath, fn, create) => { calls.push('timeline.edit:' + projectPath); const d = state.timelineData || tlParse('').data; const changed = fn(d); state.timelineData = d; return changed !== undefined; },
      dataFor: async () => ({ data: state.timelineData || tlParse('').data, error: '', readOnly: false, exists: true }),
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
    cards: {
      histories: () => state.csHist || (state.csHist = new Map()),
    },
    home: {
      setContext: (marker) => { calls.push('home.setContext:' + (marker ? marker.path : 'null')); },
      openOutline: () => { calls.push('home.openOutline'); },
      openOrganizer: () => { calls.push('home.openOrganizer'); },
      openCorkboard: () => { calls.push('home.openCorkboard'); },
      openWiki: (pp, sel) => { calls.push('home.openWiki:' + pp + ':' + (sel || '')); },
      askDeleteProject: (path) => { calls.push('home.askDeleteProject:' + path); },
      flushLog: async () => { calls.push('home.flushLog'); },
    },
    pf: {
      findManuscripts: (folder) => folder.children.filter((c) => !c.children && state.vault.frontmatter(c) && state.vault.frontmatter(c).type === 'manuscript'),
    },
    nt: {
      askDelete: (files) => { calls.push('nt.askDelete:' + files.map((f) => f.path).join(',')); },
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
