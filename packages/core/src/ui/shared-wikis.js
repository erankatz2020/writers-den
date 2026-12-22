'use strict';
// Shared wikis at work: finding them, which projects use them, the entries a project sees (its own and the shared ones),
// joining and leaving, and moving entries between a project's own wiki and a shared one. The Host's `sw`.
// The files behind it are described in logic/shared-wiki.js.
const { SW_DIR, SW_FILE, SW_PROP, SW_TYPE, swIds, swIsAll, swNewId } = require('../logic/shared-wiki');
const { WK_CAT_PROP, wkCategoryOf, wkYamlValue } = require('../logic/wiki');

const isFile = (f) => !!f && !f.children;

function createSharedWikis(host) {
  const files = () => host.files, np = (p) => host.files.normalizePath(p);
  // The shared wiki whose folder is exactly this path: { id, name, path, all }, or null.
  function at(path) {
    const m = path && path !== '/' ? files().get(path + '/' + SW_FILE) : null;
    if (!isFile(m)) return null;
    const fm = files().frontmatter(m);
    if (fm && fm.type !== SW_TYPE) return null;
    const name = path.split('/').pop();
    return { id: String((fm && fm['wiki-id']) || name).trim(), name, path, all: swIsAll(fm) };
  }
  // Every shared wiki, by name.
  function list() {
    const out = [];
    for (const f of files().markdown()) if (f.name === SW_FILE && f.parent) { const w = at(f.parent.path); if (w) out.push(w); }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  // The shared wiki that holds this file or folder, or null. The nearest folder decides.
  function ofPath(path) {
    let p = String(path || '');
    while (p && p !== '/') {
      const w = at(p);
      if (w) return w;
      if (files().get(p + '/_project.md')) return null;
      const i = p.lastIndexOf('/');
      p = i < 0 ? '' : p.slice(0, i);
    }
    return null;
  }
  const marker = (projectPath) => files().get(np(projectPath + '/_project.md'));
  const joined = (projectPath) => { const m = marker(projectPath); return isFile(m) ? swIds(files().frontmatter(m)) : []; };
  const uses = (projectPath, w) => w.all || joined(projectPath).includes(w.id);
  // The shared wikis a project uses.
  function of(projectPath) {
    if (!isFile(marker(projectPath))) return [];
    const ids = joined(projectPath);
    return list().filter((w) => w.all || ids.includes(w.id));
  }
  // The projects that use a shared wiki: [{ name, path }].
  const projects = (w) => host.allProjects().filter((p) => uses(p.path, w));
  // The wiki entries a project sees: its own first, then the shared ones: [{ file, shared }] (shared: the wiki, or null).
  // Given a shared wiki's folder instead of a project's, only that wiki's entries.
  function entries(path) {
    const self = at(path), wikis = self ? [self] : of(path), own = [], shared = [];
    for (const f of files().markdown()) {
      if (f.name.startsWith('_')) continue;
      const mine = !self && f.path.startsWith(path + '/'), w = wikis.find((x) => f.path.startsWith(x.path + '/'));
      if (!mine && !w) continue;
      const fm = files().frontmatter(f);
      if (!fm || fm.type !== 'wiki') continue;
      const home = ofPath(f.path);
      if (home) { if (wikis.some((x) => x.path === home.path)) shared.push({ file: f, shared: home }); } else if (mine) own.push({ file: f, shared: null });
    }
    return own.concat(shared);
  }
  // An entry's category: { key, source }, see wkCategoryOf. projectPath is used when the entry is not in a shared wiki.
  function category(f, projectPath) {
    const w = ofPath(f.path);
    return wkCategoryOf(files().frontmatter(f), w ? w.path : projectPath, f.path);
  }
  // The project folders where an entry's name can turn up: every project that uses its shared wiki, else its own project.
  // null when it belongs to neither (then the whole vault counts, as before).
  function bookPaths(f) {
    const w = ofPath(f.path);
    if (w) return projects(w).map((p) => p.path);
    const pf = host.project.folderOf(f);
    return pf ? [pf.path] : null;
  }
  // Waits until the app has read a note's changed properties, so what is drawn next is right (at most two seconds).
  async function settled(ok) { for (let i = 0; i < 25 && !ok(); i++) await new Promise((r) => window.setTimeout(r, 80)); }

  async function setProject(w, projectPath, on) {
    const m = marker(projectPath);
    if (!isFile(m)) return;
    await files().processFrontMatter(m, (fm) => {
      const ids = swIds(fm).filter((x) => x !== w.id);
      if (on) ids.push(w.id);
      if (ids.length) fm[SW_PROP] = ids; else delete fm[SW_PROP];
    });
    await settled(() => joined(projectPath).includes(w.id) === !!on);
  }
  // Every project, or chosen ones. Going from every project to chosen ones starts with all of them chosen, so nothing disappears.
  async function setAll(w, all) {
    if (!all) for (const p of host.allProjects()) if (!joined(p.path).includes(w.id)) await setProject(w, p.path, true);
    const m = files().get(w.path + '/' + SW_FILE);
    await files().processFrontMatter(m, (fm) => { fm.projects = all ? 'all' : 'chosen'; });
    await settled(() => { const x = at(w.path); return !!x && x.all === !!all; });
  }
  // Why a shared wiki cannot have this name ('' if it can). dir: the folder it would be in.
  function nameProblem(name, dir) {
    const n = String(name || '').trim();
    if (!n) return 'Give the shared wiki a name.';
    if (/[\\/:*?"<>|#^[\]]/.test(n) || /^[._]/.test(n) || /\.$/.test(n)) return 'The name cannot contain \\ / : * ? " < > | # ^ [ ], start with a dot or _, or end with a dot.';
    return files().get(np(dir + '/' + n)) ? 'A folder with that name is already there.' : '';
  }
  // The folder new shared wikis go in: beside the projects.
  const home = () => { const base = String(host.settings.get().projectFolder || '').replace(/^\/+|\/+$/g, ''); return np((base ? base + '/' : '') + SW_DIR); };
  // Makes a shared wiki. o: { all, projects: [paths] }. Returns it, or throws with the reason.
  async function create(name, o) {
    const dir = home(), why = nameProblem(name, dir);
    if (why) throw new Error(why);
    const n = String(name).trim(), path = dir + '/' + n, id = swNewId(n, list().map((w) => w.id));
    let d = '';
    for (const part of path.split('/')) { d = d ? d + '/' + part : part; if (!files().get(d)) await files().createFolder(d); }
    await files().create(path + '/' + SW_FILE, '---\ntype: ' + SW_TYPE + '\nwiki-id: ' + wkYamlValue(id) + '\nprojects: ' + (o && o.all ? 'all' : 'chosen') + '\n---\n\nThis file marks the folder as a wiki shared by several projects. Choose the projects in Writer’s Den: open a project’s Wiki, then Shared wikis.\n');
    await settled(() => !!files().frontmatter(files().get(path + '/' + SW_FILE)));
    const w = { id, name: n, path, all: !!(o && o.all) };
    if (!w.all) for (const p of (o && o.projects) || []) await setProject(w, p, true);
    return w;
  }
  async function rename(w, name) {
    const dir = w.path.split('/').slice(0, -1).join('/'), why = nameProblem(name, dir);
    if (why) throw new Error(why);
    const to = np((dir ? dir + '/' : '') + String(name).trim());
    await files().move(files().get(w.path), to);
    return Object.assign({}, w, { name: String(name).trim(), path: to });
  }
  // Moves entries into a shared wiki, or (wiki null) into a project's own Wiki folder. Links follow. An entry whose category
  // was only the folder it sat in gets it as a property first. One whose name is taken there stays.
  // Returns { moved: [paths], skipped: [names] }.
  async function move(list0, wiki, projectPath) {
    const root = wiki ? wiki.path : projectPath + '/Wiki', moved = [], skipped = [];
    if (!files().get(root)) await files().createFolder(root);
    for (const f of list0) {
      const to = root + '/' + f.name, from = ofPath(f.path);
      if ((from ? from.path : '') === (wiki ? wiki.path : '')) continue;
      if (files().get(to)) { skipped.push(f.basename); continue; }
      const c = category(f, projectPath);
      if (c.source === 'folder') await files().processFrontMatter(f, (fm) => { if (!Object.prototype.hasOwnProperty.call(fm, WK_CAT_PROP)) fm[WK_CAT_PROP] = c.key; });
      await files().move(f, to);
      moved.push(to);
    }
    return { moved, skipped };
  }
  // The message after a move.
  function moveText(r, where) {
    const n = r.moved.length, k = r.skipped.length;
    return (n ? 'Moved ' + n + (n === 1 ? ' entry' : ' entries') + ' to ' + where + '.' : 'Nothing was moved.') + (k ? ' Not moved, because the name is taken there: ' + r.skipped.join(', ') + '.' : '');
  }
  // Where a project's new entries go: the id of a shared wiki it uses, or '' for its own. The last choice is kept.
  function newIn(projectPath) {
    const id = ((host.settings.get().wiki || {}).newIn || {})[projectPath] || '';
    return id && of(projectPath).some((w) => w.id === id) ? id : '';
  }
  async function setNewIn(projectPath, id) {
    const w = host.settings.get().wiki, was = (w.newIn || {})[projectPath] || '';
    if (was === (id || '')) return;
    w.newIn = Object.assign({}, w.newIn);
    if (id) w.newIn[projectPath] = id; else delete w.newIn[projectPath];
    await host.settings.save();
  }

  return { at, bookPaths, category, create, entries, list, move, moveText, nameProblem, newIn, of, ofPath, projects, rename, setAll, setNewIn, setProject };
}

module.exports = { createSharedWikis };
