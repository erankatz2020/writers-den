'use strict';
// The desktop side of the Host contract (core/src/host.js), as far as the screens built so far need it:
// the Library screen and the book view, with their dialogs. Each later step adds the groups its screens use.
const { createProjectFiles } = require('../../core/src/ui/project');
const { createNoteTrash } = require('../../core/src/ui/note-trash');
const { createProjectCreate } = require('../../core/src/ui/project-create');
const { createSharedWikis } = require('../../core/src/ui/shared-wikis');
const { ProjectBookkeeping } = require('../../core/src/ui/project-bookkeeping');
const { WikiTools } = require('../../core/src/ui/wiki-tools');
const { newFileDialog, newProjectDialog } = require('../../core/src/ui/dialogs-project');
const { countWords } = require('../../core/src/logic/words');
const { parseLog, parseLogFiles } = require('../../core/src/logic/log');
const { setIcon } = require('./icons');
const { createPopups } = require('./popups');
const { renderMarkdown } = require('./markdown-view');

const today = () => new Date().toLocaleDateString('en-CA');

/**
 * @param {object} o vault (createVault), settings (loadSettings), doc (the page), and `app`, what only the window can do:
 *   openNote(file), showBook(projectPath), currentProject(), closeUnder(inside).
 */
function createDesktopHost({ vault, settings, doc, app }) {
  const files = vault.files;
  const popups = createPopups(doc, { setIcon });
  const later = (what) => popups.notice(what + ' comes in a later version of the desktop app.');
  const host = {};
  const isFile = (f) => !!f && !f.children;

  // The nearest folder above a note that holds a _project.md.
  const folderOf = (file) => {
    for (let f = file && file.parent; f && !f.isRoot(); f = f.parent) if (files.get(f.path + '/_project.md')) return f;
    return null;
  };
  const current = () => files.get(app.currentProject() || '');
  const open = (file) => {
    if (!isFile(file)) return undefined;
    if (file.extension === 'md') return app.openNote(file);
    later(file.extension === 'canvas' ? 'The canvas board' : 'Opening this kind of file');
    return undefined;
  };

  async function logSources() {
    const out = [];
    const read = async (file, key, name) => {
      if (!isFile(file)) return;
      const text = await files.read(file);
      out.push({ key, name, rows: parseLog(text), files: parseLogFiles(text) });
    };
    await read(files.get(settings.get().logPath || 'Writing Log.md'), 'general', 'General (no project)');
    for (const f of files.markdown()) if (f.name === '_writing-log.md' && f.parent) await read(f, f.parent.path, f.parent.name);
    return out;
  }

  Object.assign(host, {
    today,
    raw: vault.raw,
    files,
    settings,
    currentProjectPath: () => app.currentProject() || null,
    allProjects: () => vault.books(),
    logSources,
    openHistory: () => later('The Writing history screen'),

    ui: {
      icon: setIcon,
      notice: popups.notice,
      dialog: popups.dialog,
      menu: popups.menu,
      pick: popups.pick,
      folderSuggest: (input) => {
        const id = 'wd-folders';
        const old = doc.getElementById(id);
        if (old) old.detach();
        const list = doc.body.createEl('datalist', { attr: { id } });
        for (const f of files.all()) if (f.children && !f.isRoot()) list.createEl('option', { attr: { value: f.path } });
        input.setAttribute('list', id);
      },
      askNewProject: () => newProjectDialog(host),
      askNewFile: (folder, onCreate, opts) => newFileDialog(host, folder, onCreate, undefined, false, opts),
    },

    render: {
      session: () => ({ markdown: (md, el) => renderMarkdown(md, el), dispose: () => {} }),
    },

    project: {
      folderOf,
      countWords,
      byChapterNumber: (items) => host.pf.byChapterNumber(items),
      chapterMoveCandidates: (folder) => host.pf.chapterMoveCandidates(folder),
      moveChaptersToFolder: (folder, dir, names) => host.pf.moveChaptersToFolder(folder, dir, names),
      // What opens afterwards: the first chapter (or an academic project's manuscript), else the book.
      create: (o) => host.pc.createProject(o, async (r) => {
        const note = r.kind === 'academic' ? (r.o.chapter1 ? r.ms : null) : r.first;
        app.showBook(r.folder);
        if (note) await app.openNote(note);
      }),
    },

    workspace: {
      openFile: open,
      openRaw: open,
      showInFolder: () => {},
    },

    outline: {
      find: (folder) => host.pf.findOutlines(folder),
      chaptersFolder: (folder) => host.pf.chaptersFolder(folder),
      chapterHome: (folder) => host.pf.chapterHome(folder),
      newChapterFolder: (folder) => host.pf.newChapterFolder(folder),
      create: (folder) => host.wk.createOutline(folder),
      openRaw: open,
    },

    // The planning screens are step 9. Until then their notes open as plain text.
    shelf: {
      createKindFile: (folder, o) => host.wk.createKindFile(folder, o),
      openOutline: open,
      openCardstack: open,
      openManuscript: open,
    },

    home: {
      setContext: () => {},
      openOutline: async () => {
        const folder = current();
        if (folder) await open(host.pf.findOutlines(folder)[0] || await host.wk.createOutline(folder));
      },
      openOrganizer: () => later('The Organizer'),
      openCorkboard: () => later('The Corkboard'),
      openWiki: (projectPath, sel) => (sel ? open(files.get(sel)) : later('The Wiki screen')),
      askDeleteProject: (path) => host.pbk.askDeleteProject(path),
      flushLog: async () => {},   // the desktop app does not keep a writing log yet
    },

    timeline: {
      open: () => later('The Timeline'),
      edit: (projectPath, fn, create) => host.pbk.tlEdit(projectPath, fn, create),
      noteIds: (projectPath) => host.pbk.tlNoteIds(projectPath),
    },

    wiki: {
      newEntry: (projectPath, cat, done) => host.wk.newWikiEntry(projectPath, cat, done),
      namesOf: (file) => host.wk.namesOf(file),
    },

    // Citations are step 11. New project only shows where the sources come from.
    cite: {
      config: () => ({ source: 'zotero', file: '', zotero: 0, fileCount: 0 }),
    },
  });

  host.sw = createSharedWikis(host);
  host.pf = createProjectFiles(host);
  host.nt = createNoteTrash(host);
  host.pc = createProjectCreate(host);
  host.wk = new WikiTools(host);
  host.pbk = new ProjectBookkeeping(host, {
    closeViews: (inside) => app.closeUnder(inside),
    openHome: (path) => app.showBook(path),
  });
  return host;
}

module.exports = { createDesktopHost };
