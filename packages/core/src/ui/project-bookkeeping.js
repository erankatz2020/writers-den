'use strict';
// The files a project keeps beside its chapters: _timeline.json (read, write, edit, find its notes), _descriptions.json (for
// files that cannot hold properties), the notepad file, the _project.md marker, and deleting a whole project with an Undo.
// Moved out of src/plugin.js (phase 6). The plugin keeps thin delegates with the same names.
//
// hooks (what only the Obsidian side knows):
//   timelineTab(projectPath)  the open Timeline tab of that project (an object with data, error, readOnly, changed()), or null
//   timelineSaved(path, data) called after _timeline.json was written
//   closeViews(inside)        close every tab that shows something inside this project (inside(path) says whether it does)
//   contextChanged()          the notepad may now belong to another project
//   openHome(path)            show the project's Home
const { TL_FILE, TL_RES, tlParse, tlSerialize } = require('../logic/timeline');
const { parseNotepad, serializeNotepad } = require('../logic/notepad');
const { deleteProjectDialog } = require('./dialogs-misc');

const isFile = (f) => !!f && !f.children;

class ProjectBookkeeping {
  constructor(host, hooks) { this.host = host; this.hooks = hooks || {}; }
  get np() { return this.host.files.normalizePath; }

  // The timeline event a wiki note is linked to by its timeline-id, or null. Reads an open Timeline tab first, so unsaved edits count.
  // An entry of a shared wiki can be on several timelines: projectPath says which, and the event is found by its note.
  async wikiEventOf(f, projectPath) {
    const host = this.host, shared = host.sw.ofPath(f.path), pf = shared ? (projectPath ? host.files.get(projectPath) : null) : host.project.folderOf(f), fm = host.files.frontmatter(f);
    const id = !shared && fm && fm['timeline-id'] != null ? String(fm['timeline-id']) : '';
    if (!pf) return null;
    const r = await this.tlDataFor(pf.path);
    return r.data ? (id && r.data.events.find((e) => e.id === id)) || r.data.events.find((e) => e.note === f.path) || null : null;
  }

  // ---- descriptions of files that cannot hold properties ----
  descFilePath(folder) { return (folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_descriptions.json'; }
  async readDescs(folder) {
    const f = this.host.files.get(this.descFilePath(folder));
    if (!isFile(f)) return {};
    try { return JSON.parse(await this.host.files.read(f)) || {}; } catch { return {}; }
  }
  async writeDescs(folder, map) {
    const p = this.descFilePath(folder), out = JSON.stringify(map, null, 2) + '\n';
    const ex = this.host.files.get(p);
    if (isFile(ex)) await this.host.files.process(ex, () => out); else await this.host.files.create(p, out);
  }
  async writeDescFile(f, text) {
    const folder = f.parent || this.host.files.root();
    const map = await this.readDescs(folder);
    if (text) map[f.name] = text; else delete map[f.name];
    await this.writeDescs(folder, map);
  }
  // A renamed or moved file keeps its description.
  async followDescFile(oldPath, newFile) {
    const oi = oldPath.lastIndexOf('/');
    const oldDir = oi < 0 ? '' : oldPath.slice(0, oi), oldName = oldPath.slice(oi + 1);
    const od = oldDir ? this.host.files.get(oldDir) : this.host.files.root();
    if (!od || !od.children) return;
    const om = await this.readDescs(od);
    if (om[oldName] === undefined) return;
    const text = om[oldName]; delete om[oldName];
    await this.writeDescs(od, om);
    const nf = newFile.parent || this.host.files.root();
    const nm = await this.readDescs(nf); nm[newFile.name] = text;
    await this.writeDescs(nf, nm);
  }

  // ---- the project's _timeline.json ----
  timelinePath(folder) { return this.np((folder.path && folder.path !== '/' ? folder.path + '/' : '') + TL_FILE); }
  // The project (folder with a _timeline.json) that holds this path, or null.
  tlProjectOf(path) {
    let p = String(path);
    for (;;) {
      if (this.host.files.get(this.np(p + '/' + TL_FILE))) return p;
      const i = p.lastIndexOf('/');
      if (i <= 0) return null;
      p = p.slice(0, i);
    }
  }
  // { data, error, readOnly, exists }. A file that cannot be read or comes from a newer version is never overwritten.
  async readTimeline(folder) {
    const f = this.host.files.get(this.timelinePath(folder));
    if (!isFile(f)) {
      const r = tlParse(''), st = this.host.settings.get();
      Object.assign(r.data.view, { orient: st.timelineOrient === 'v' ? 'v' : 'h', res: TL_RES.includes(st.timelineRes) ? st.timelineRes : 'years', arcSpacing: st.timelineArcSpacing === 'scale' ? 'scale' : 'even' });   // a new timeline starts the way the settings say
      return Object.assign(r, { exists: false });
    }
    let text = '';
    try { text = await this.host.files.read(f); } catch (e) { return { data: null, error: 'could not be read (' + (e && e.message ? e.message : e) + ')', readOnly: false, exists: true }; }
    return Object.assign(tlParse(text), { exists: true });
  }
  // Saves the data read by readTimeline. Returns false (and says why) when the file must be left alone.
  async writeTimeline(folder, data) {
    const cur = await this.readTimeline(folder);
    if (cur.error) { this.host.ui.notice('Timeline not saved: _timeline.json is ' + cur.error + '. Fix or remove the file first.'); return false; }
    if (cur.readOnly) { this.host.ui.notice('Timeline not saved: _timeline.json was made by a newer Writer’s Den. Update the plugin.'); return false; }
    const path = this.timelinePath(folder), out = tlSerialize(data), ex = this.host.files.get(path);
    if (isFile(ex)) await this.host.files.process(ex, () => out); else await this.host.files.create(path, out);
    if (this.hooks.timelineSaved) this.hooks.timelineSaved(folder.path, data);
    return true;
  }
  // Runs an edit (fn returns true when it changed something) on a project's timeline wherever it lives: in an open
  // Timeline tab, so its unsaved edits are not lost, or else in the file. create: make _timeline.json if the project has none yet.
  async tlEdit(projectPath, fn, create) {
    const tab = this.hooks.timelineTab && this.hooks.timelineTab(projectPath);
    if (tab && tab.data && !tab.error && !tab.readOnly) { if (fn(tab.data)) tab.changed(); return true; }
    const fo = this.host.files.get(projectPath);
    if (!fo || !fo.children) return false;
    const r = await this.readTimeline(fo);
    if ((!r.exists && !create) || !r.data || r.error || r.readOnly) return false;
    if (fn(r.data)) return this.writeTimeline(fo, r.data);
    return true;
  }
  // A project's timeline as it is now: an open Timeline tab's data (with its unsaved edits) or the file. Same shape as readTimeline.
  async tlDataFor(projectPath) {
    const tab = this.hooks.timelineTab && this.hooks.timelineTab(projectPath);
    if (tab && tab.data) return { data: tab.data, error: tab.error || '', readOnly: !!tab.readOnly, exists: true };
    const fo = this.host.files.get(projectPath);
    if (!fo || !fo.children) return { data: null, error: 'missing', readOnly: true, exists: false };
    return this.readTimeline(fo);
  }
  // The timelines that may point at a file: its project's; every project's for an entry of a shared wiki, and for a folder
  // (it may hold one, or be one).
  tlFollowers(f, oldPath) {
    const sw = this.host.sw, own = this.tlProjectOf(f.path);
    if (isFile(f) && !sw.ofPath(f.path) && !(oldPath && sw.ofPath(oldPath))) return own ? [own] : [];
    return [...new Set(this.host.allProjects().map((p) => p.path).concat(own || []))];
  }
  // Runs an edit on each of them after a file was renamed, moved (oldPath) or deleted; one that changes nothing writes nothing.
  // One at a time: a renamed folder brings an event for each note in it, and two edits at once could lose one.
  tlFollow(f, oldPath, fn) {
    for (const p of this.tlFollowers(f, oldPath)) this._tlQ = (this._tlQ || Promise.resolve()).then(() => this.tlEdit(p, fn)).catch((e) => console.error('Writer’s Den timeline follow', e));
    return this._tlQ || Promise.resolve();
  }
  // Event notes by the timeline-id in their properties: Map of event id to note path.
  tlNoteIds(projectPath) {
    const out = new Map(), p = projectPath + '/';
    for (const f of this.host.files.markdown()) {
      if (!f.path.startsWith(p)) continue;
      const fm = this.host.files.frontmatter(f);
      if (fm && fm.type === 'wiki' && fm['timeline-id'] != null && !out.has(String(fm['timeline-id']))) out.set(String(fm['timeline-id']), f.path);
    }
    return out;
  }

  // ---- the notepad file ----
  // A project's notepad is _notepad.md; projects made before the rename keep their existing _scratchpad.md.
  projectNotepadPath(folderPath) {
    const np = this.np(folderPath + '/_notepad.md');
    if (this.host.files.get(np)) return np;
    const old = this.np(folderPath + '/_scratchpad.md');
    return this.host.files.get(old) ? old : np;
  }
  // The notepad file at this path, made (with its folders) if it is not there yet.
  async notepadFileAt(path) {
    const found = this.host.files.get(path);
    if (isFile(found)) return found;
    const parts = path.split('/'); parts.pop();
    let dir = '';
    for (const p of parts) {
      dir = dir ? dir + '/' + p : p;
      if (!this.host.files.get(dir)) { try { await this.host.files.createFolder(dir); } catch { /* exists */ } }
    }
    return await this.host.files.create(path, serializeNotepad(parseNotepad('# Notepad\n')));
  }
  async notepadReadAt(path) { return await this.host.files.read(await this.notepadFileAt(path)); }
  async notepadUpdateAt(path, fn) {
    const f = await this.notepadFileAt(path);
    await this.host.files.process(f, (text) => { const m = parseNotepad(text); fn(m); return serializeNotepad(m); });
  }

  // ---- the project marker, and deleting a project ----
  // Makes the folder of this note a project (a _project.md marker; its notepad is _notepad.md).
  async makeProject(f) {
    if (!f || !f.parent || (f.parent.isRoot && f.parent.isRoot())) { this.host.ui.notice('Open a note that is inside a folder first.'); return false; }
    const path = this.np(f.parent.path + '/_project.md');
    if (this.host.files.get(path)) { this.host.ui.notice(f.parent.name + ' is already a project.'); return false; }
    await this.host.files.create(path, '---\ntype: project\n---\n\nThis file marks the folder as a project. Its notepad is _notepad.md.\n');
    this.host.ui.notice(f.parent.name + ' is now a project with its own notepad.');
    if (this.hooks.contextChanged) this.hooks.contextChanged();
    return true;
  }
  isProjectFolder(path) {
    const folder = this.host.files.get(path);
    return !!folder && !!folder.children && !!path && path !== '/' && isFile(this.host.files.get(this.np(path + '/_project.md')));
  }
  // Asks first, then deletes: the whole folder to the trash. Refuses the vault root and any folder that is not a project.
  askDeleteProject(path) {
    if (!this.isProjectFolder(path)) { this.host.ui.notice('That is not a project folder, so it was not deleted.'); return; }
    const folder = this.host.files.get(path);
    const notes = this.host.files.markdown().filter((f) => f.path.startsWith(path + '/'));
    const wiki = notes.filter((f) => { const fm = this.host.files.frontmatter(f); return fm && fm.type === 'wiki'; }).length;
    deleteProjectDialog(this.host, folder.name, { notes: notes.length, wiki }, () => this.deleteProject(path));
  }
  async deleteProject(path) {
    if (!this.isProjectFolder(path)) return;
    const files = this.host.files, folder = files.get(path);
    const inside = (s) => typeof s === 'string' && (s === path || s.startsWith(path + '/'));
    if (this.hooks.closeViews) this.hooks.closeViews(inside);   // what is open on this project goes first
    // Keep a copy in memory for a minute, so Undo can put it back exactly (a trashed folder can't be restored from here).
    const keep = [];
    const walk = async (fo) => {
      keep.push({ path: fo.path, folder: true });
      for (const c of fo.children.slice()) {
        if (c.children) await walk(c);
        else { try { keep.push({ path: c.path, data: await files.readBinary(c) }); } catch { /* unreadable: left out */ } }
      }
    };
    await walk(folder);
    const name = folder.name;
    await files.trash(folder);
    if (this.hooks.contextChanged) this.hooks.contextChanged();
    const frag = activeDocument.createDocumentFragment();
    const row = frag.createDiv({ cls: 'wr-undo-note' });
    row.createSpan({ text: 'Project “' + name + '” moved to the trash. ' });
    const undo = row.createEl('button', { cls: 'mod-cta', text: 'Undo' });
    const n = this.host.ui.notice(frag, 60000);
    undo.addEventListener('click', async () => {
      n.hide();
      if (files.get(path)) { this.host.ui.notice('A folder named “' + path + '” exists now, so the project was not brought back.'); return; }
      for (const e of keep) {
        if (e.folder) { if (!files.get(e.path)) await files.createFolder(e.path); } else await files.createBinary(e.path, e.data);
      }
      this.host.ui.notice('Project “' + name + '” is back.');
      if (this.hooks.openHome) await this.hooks.openHome(path);
    });
  }
}

module.exports = { ProjectBookkeeping };
