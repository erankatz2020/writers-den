'use strict';
// The Obsidian side of the Host contract (packages/core/src/host.js).
// It wraps the plugin object, so the core screens never touch the plugin class or Obsidian directly.
// Phase 3 of the shared core split: this grows one screen at a time.
const { Component, MarkdownRenderer, Notice, TFile, setIcon } = require('obsidian');

/** @param {any} plugin The Writer's Den plugin. @returns {import('../packages/core/src/host').Host} */
function createHost(plugin) {
  const app = plugin.app;
  return {
    today: () => plugin.today(),
    currentProjectPath: () => {
      const pf = plugin.projectFolder(plugin.contextFile());
      return pf ? pf.path : null;
    },
    allProjects: () => plugin.allProjects(),
    logSources: () => plugin.logSources(),
    openHistory: () => plugin.openHistory(),
    backLabel: (path) => plugin.backLabel(path),
    goProject: (el, path) => plugin.goProject(plugin.leafOf(el), path),

    ui: {
      icon: (el, name) => setIcon(el, name),
      notice: (text) => { new Notice(text); },
      pickNote: (onChoose, onDone) => plugin.pickNote(onChoose, onDone),
      editText: (title, quote, value, okText, onSubmit) => plugin.editText(title, quote, value, okText, onSubmit),
    },

    render: {
      // Markdown to HTML for previews. One session keeps what it rendered alive until dispose().
      session: () => {
        const comp = new Component();
        comp.load();
        return {
          markdown: (md, el, sourcePath) => MarkdownRenderer.render(app, md, el, sourcePath, comp),
          dispose: () => comp.unload(),
        };
      },
    },

    files: {
      cachedRead: (file) => app.vault.cachedRead(file),
    },

    workspace: {
      currentFile: () => plugin.contextFile(),
      openFile: (file) => app.workspace.getLeaf('tab').openFile(file),
      openLink: (link, sourcePath, newTab) => app.workspace.openLinkText(link, sourcePath, newTab),
      // Which note is being dragged? From the Shelf, the file explorer or a tab; or a [[link]] dropped as text.
      noteFromDrag: (e) => {
        let f = plugin.dragFile ? app.vault.getAbstractFileByPath(plugin.dragFile) : null;
        const dm = app.dragManager && app.dragManager.draggable;
        if (!f && dm) f = dm.file || (dm.files && dm.files[0]) || (dm.leaf && dm.leaf.view && dm.leaf.view.file) || (dm.view && dm.view.file) || null;
        if (!f && e.dataTransfer) {
          const t = (e.dataTransfer.getData('text/plain') || '').trim();
          const m = t.match(/^!?\[\[([^\]|#]+)/);
          if (m) f = app.metadataCache.getFirstLinkpathDest(m[1], '');
        }
        return f instanceof TFile && f.extension === 'md' ? f : null;
      },
    },

    settings: {
      get: () => plugin.settings,
      save: () => plugin.saveSettings(),
    },

    notepad: {
      read: () => plugin.notepadRead(),
      update: (fn) => plugin.notepadUpdate(fn),
      file: () => plugin.notepadFile(),
      label: () => plugin.notepadLabel(),
      researchFile: () => plugin.researchFile(),
      setResearch: (f) => plugin.setResearch(f),
      jumpToPassage: (c) => plugin.jumpToPassage(c),
      insertIntoNote: (text) => plugin.insertIntoNote(text),
      overlay: () => plugin.spOverlay,
      renderAll: () => plugin.notepadUIs().forEach((u) => u.render()),
      scrollMemory: () => { if (!plugin.rsScroll) plugin.rsScroll = {}; return plugin.rsScroll; },
    },
  };
}

module.exports = { createHost };
