'use strict';
// A project's files, in the core: where its chapters are (the chapters folder), the Shelf's order, the notes that look like
// chapters, chapter numbers, moving older chapters into a folder, keeping the Shelf's order in step with the outline, and the
// chapters a compile or export takes. Moved out of src/plugin.js (phase 4 of the shared core split). The plugin still has
// methods of the same names that call these. Nothing looks or works differently.
const { chapterFile } = require('../logic/trash');
const { CH_DIR_PROP, chDirName, chMovePlan, chNumber, chSortByNumber, chRenumber } = require('../logic/chapters');
const { shownName } = require('../logic/fountain');
const { exStrip } = require('../logic/export');
const { parseOutline } = require('../logic/outline');
const { countWords } = require('../logic/words');

const isFile = (f) => !!f && f.children === undefined && f.extension !== undefined;   // a note or file, not a folder
const dirOf = (folder) => (folder && folder.path && folder.path !== '/' ? folder.path + '/' : '');

function createProjectFiles(host) {
  // A project's chapters and scenes, by path: what the timeline can link to and the wiki looks for names in.
  function projectChapters(projectPath) {
    const p = projectPath + '/';
    return host.files.markdown().filter((f) => {
      if (!f.path.startsWith(p) || f.path.slice(p.length).split('/').some((x) => x.startsWith('_') || x.startsWith('.'))) return false;
      const fm = host.files.frontmatter(f);
      return ['', 'chapter', 'scene'].includes(fm && fm.type ? String(fm.type) : '');
    }).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));
  }

  const files = host.files, np = (p) => files.normalizePath(p);
  const api = {
    // Every outline / manuscript note in a folder and below (skipping the project's _trash and folders that start with a dot).
    findOutlines(folder) {
      const out = [];
      const walk = (fo) => { for (const c of fo.children) { if (c.children) { if (!c.name.startsWith('.') && c.name !== '_trash') walk(c); } else if (c.extension === 'md') { const fm = files.frontmatter(c); if (fm && fm.type === 'outline') out.push(c); } } };
      walk(folder);
      return out;
    },
    findManuscripts(folder) {
      const out = [];
      const walk = (fo) => { for (const c of fo.children) { if (c.children) { if (!c.name.startsWith('.') && c.name !== '_trash') walk(c); } else if (c.extension === 'md') { const fm = files.frontmatter(c); if (fm && fm.type === 'manuscript') out.push(c); } } };
      if (folder && folder.children) walk(folder);
      return out.sort((a, b) => b.stat.mtime - a.stat.mtime);
    },

    // The folder's order as the Shelf sees it: _order.md first, anything unlisted after.
    async folderOrder(folder) {
      const vf = (c) => !c.name.startsWith('_') && !c.name.startsWith('.') && (c.children || c.extension === 'md' || c.extension === 'canvas');
      const of = files.get(dirOf(folder) + '_order.md');
      let order = [];
      if (isFile(of)) order = (await files.read(of)).split('\n').map((l) => /^ *- (.+)$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1].trim() }));
      const idx = new Map(order.map((e, i) => [e.name, i]));
      const pos = (f) => (idx.has(f.name) ? idx.get(f.name) : 1e9);
      const items = folder.children.filter(vf).sort((a, b) => pos(a) - pos(b) || (a.children ? 0 : 1) - (b.children ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      return items.map((f) => ({ name: f.name }));
    },
    async writeOrderFile(folderPath, names) {
      const dir = folderPath && folderPath !== '/' ? folderPath + '/' : '';
      const text = '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + names.map((n) => '- ' + n).join('\n') + '\n';
      const of = files.get(dir + '_order.md');
      if (isFile(of)) await files.process(of, () => text); else await files.create(dir + '_order.md', text);
    },

    // A project's chapters folder (see CH_DIR_PROP), or null when its chapters sit at the top of the project folder.
    chaptersFolder(proj) {
      if (!proj || !proj.children) return null;
      const base = dirOf(proj);
      const marker = files.get(np(base + '_project.md'));
      const fm = marker ? files.frontmatter(marker) : null;
      const isDir = (n) => { const f = files.get(np(base + n)); return !!(f && f.children); };
      const name = chDirName(fm, isDir);
      return name && isDir(name) ? files.get(np(base + name)) : null;
    },
    // Where a project's chapters are: its chapters folder, else the project folder itself.
    chapterHome(proj) { return api.chaptersFolder(proj) || proj; },
    // Where a new chapter goes. Makes the chapters folder again if the project names one that is missing.
    async newChapterFolder(proj) {
      const cf = api.chaptersFolder(proj);
      if (cf || !proj || !proj.children) return cf || proj;
      const marker = files.get(np(proj.path + '/_project.md'));
      const fm = marker ? files.frontmatter(marker) : null;
      const name = chDirName(fm, () => false);
      if (!name) return proj;
      const path = np(proj.path + '/' + name);
      try { await files.createFolder(path); } catch { /* made meanwhile */ }
      const f = files.get(path);
      return f && f.children ? f : proj;
    },
    // Notes at the top of an older project that look like chapters, in the Shelf's order, each ticked or not (see chMovePlan).
    chapterMoveCandidates(proj) {
      if (!proj || !proj.children) return [];
      const linked = new Set();
      const note = (link, from) => { const d = chapterFile(files, link, from); if (d) linked.add(d.path); };
      for (const ol of api.findOutlines(proj)) for (const l of files.links(ol)) note(l.link, ol.path);
      for (const ms of api.findManuscripts(proj)) for (const l of files.links(ms)) note(l.link, ms.path);
      const list = proj.children.filter((f) => !f.children && f.extension === 'md').map((f) => {
        const fm = files.frontmatter(f) || {};
        return { name: f.name, type: fm.type ? String(fm.type) : '', linked: linked.has(f.path) || fm.chapter != null };
      });
      list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      return chMovePlan(list, linked.size > 0 || list.some((f) => f.linked));
    },
    // Move the named notes from the top of the project into its chapters folder (made if needed), keep their order,
    // and note the folder in _project.md. Obsidian's rename updates every link. Returns { moved, skipped }.
    async moveChaptersToFolder(proj, dirName, names) {
      const base = dirOf(proj);
      const target = np(base + dirName);
      if (!files.get(target)) await files.createFolder(target);
      const order = (await api.folderOrder(proj)).map((e) => e.name).filter((n) => names.includes(n));
      for (const n of names) if (!order.includes(n)) order.push(n);
      const moved = [], skipped = [];
      for (const n of order) {
        const f = files.get(np(base + n));
        if (!isFile(f)) continue;
        const to = np(target + '/' + n);
        if (files.get(to)) { skipped.push(f.basename); continue; }
        await files.move(f, to);
        moved.push(n);
      }
      // the chapters folder keeps their order, and takes their first place in the project's own order
      const cur = (await api.folderOrder(files.get(target))).map((e) => e.name);
      const inside = moved.concat(cur.filter((n) => !moved.includes(n)));
      await api.writeOrderFile(target, inside);
      const top = (await api.folderOrder(proj)).map((e) => e.name).filter((n) => n !== dirName);
      top.unshift(dirName);
      await api.writeOrderFile(proj.path, top);
      const marker = files.get(np(base + '_project.md'));
      if (isFile(marker)) await files.processFrontMatter(marker, (fm) => { fm[CH_DIR_PROP] = dirName; });
      return { moved: moved.length, skipped };
    },

    // A note's `chapter` number (null for folders, other files and notes without one).
    chapterNum(f) { return f && !f.children && f.extension === 'md' ? chNumber(files.frontmatter(f)) : null; },
    // Vault items already in the Shelf's order, with numbered chapters put in number order (see chSortByNumber).
    byChapterNumber(items) { return chSortByNumber(items.map((f) => ({ f, num: api.chapterNum(f) }))).map((e) => e.f); },
    // After a drag in a folder: the dragged chapters take the numbers of the places they moved to.
    async renumberFromOrder(folder, names) {
      const dir = dirOf(folder);
      const list = names.map((n) => files.get(dir + n)).filter(isFile);
      const byName = new Map(list.map((f) => [f.name, f]));
      for (const c of chRenumber(list.map((f) => ({ name: f.name, num: api.chapterNum(f) })))) {
        await files.processFrontMatter(byName.get(c.name), (fm) => { fm.chapter = c.to; });
      }
    },

    // Put the chapters the outline links to into the outline's order in the Shelf. Everything else keeps its place.
    async syncOutlineOrder(file, force) {
      if (!file || !file.parent || (!force && !host.settings.get().outlineOwnsOrder)) return false;
      const model = parseOutline(await files.read(file));
      const home = api.chaptersFolder(host.project.folderOf(file)) || file.parent;
      const names = [];
      for (const a of model.acts) for (const ch of a.chapters) {
        if (!ch.link) continue;
        const d = chapterFile(files, ch.link.target, file.path);
        if (d && d !== file && d.parent === home && d.extension === 'md' && !names.includes(d.name)) names.push(d.name);
      }
      if (names.length < 2) return false;
      const cur = await api.folderOrder(home);
      const have = new Set(cur.map((e) => e.name));
      const fill = names.filter((n) => have.has(n)), set = new Set(fill);
      const next = cur.map((e) => ({ name: e.name }));
      let k = 0;
      next.forEach((e, i) => { if (set.has(e.name)) next[i] = { name: fill[k++] }; });
      if (JSON.stringify(next) === JSON.stringify(cur)) return false;
      await api.writeOrderFile(home.path, next.map((e) => e.name));
      return true;
    },

    // The chapters of a project in the Shelf's order, with their word counts and flags (what Compile and Export list).
    async exCollect(folder) {
      folder = api.chapterHome(folder);
      const order = await api.folderOrder(folder), out = [], okType = new Set(['', 'chapter', 'scene']);
      for (const e of order) {
        const f = folder.children.find((x) => x.name === e.name);
        if (!isFile(f) || f.extension !== 'md') continue;
        const fm = files.frontmatter(f) || {};
        if (!okType.has(String(fm.type || '').toLowerCase())) continue;
        const text = await files.cachedRead(f);
        out.push({ file: f, name: shownName(f), words: countWords(exStrip(text)), flag: String(fm.flag || '').toLowerCase() });
      }
      return out;
    },
    countWords,
    projectChapters,
  };
  return api;
}

module.exports = { createProjectFiles };
