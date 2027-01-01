'use strict';
// The library folder as the core's screens see it: a tree of files and folders, what each note links to,
// and the changes. It is the desktop's `files` and `raw` groups of the Host contract (core/src/host.js).
// The disk itself is behind `io` (library-fs.js, reached over IPC), so this file runs anywhere.
// Paths are relative to the library folder, with "/" between parts; the folder itself is "/".
const meta = require('./note-meta');

const key = (path) => String(path).normalize('NFC');
const fold = (path) => key(path).toLowerCase();
const normalize = (path) => String(path).replace(/\\/g, '/').replace(/\u00a0/g, ' ').replace(/\/+/g, '/').replace(/^\/|\/$/g, '') || '/';
const parentPath = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '/');
const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
const hidden = (path) => path.split('/').some((part) => part.startsWith('.'));

function setName(node) {
  node.name = nameOf(node.path);
  if (node.children) return;
  const dot = node.name.lastIndexOf('.');
  node.basename = dot > 0 ? node.name.slice(0, dot) : node.name;
  node.extension = dot > 0 ? node.name.slice(dot + 1).toLowerCase() : '';
}

function createVault(io) {
  const root = { path: '/', name: '', parent: null, children: [], isRoot: () => true };
  const nodes = new Map([['/', root]]);
  let byName = null;          // lower-case file name -> files, built when first needed
  const notes = new Map();    // file node -> { text, frontmatter, links, tags }
  const listeners = [];
  let queue = Promise.resolve();

  // One change at a time, so a read and the write after it are never split by another change.
  const inTurn = (work) => { const done = queue.then(work); queue = done.catch(() => {}); return done; };
  const get = (path) => nodes.get(key(normalize(path))) || null;
  const emit = (type, file, oldPath) => { for (const fn of listeners) { try { fn(type, file, oldPath); } catch (e) { console.error(e); } } };

  function folderAt(path) {
    const found = get(path);
    if (found) return found;
    const node = { path, parent: folderAt(parentPath(path)), children: [], isRoot: () => false };
    setName(node);
    node.parent.children.push(node);
    nodes.set(key(path), node);
    emit('create', node);
    return node;
  }

  function setNote(file, text) {
    notes.set(file, { text, frontmatter: meta.frontmatter(text), links: meta.findLinks(text), tags: meta.findTags(text) });
  }

  /** Bring one file up to date with what the disk says about it. */
  async function takeFile(path, stat) {
    let file = get(path);
    if (file && file.children) { drop(file); file = null; }
    if (file && file.stat.mtime === stat.mtime && file.stat.size === stat.size) return;
    const isNew = !file;
    const next = file || { path, parent: null, stat };
    if (isNew) setName(next);
    let text = null;
    if (next.extension === 'md') {
      try { text = await io.read(path); } catch { return; }   // gone or locked: the next change brings it
    }
    next.stat = stat;
    if (isNew) {
      next.parent = folderAt(parentPath(path));
      next.parent.children.push(next);
      nodes.set(key(path), next);
      byName = null;
    }
    if (text !== null) setNote(next, text);
    emit(isNew ? 'create' : 'modify', next);
  }

  function drop(node) {
    for (const child of (node.children || []).slice()) drop(child);
    nodes.delete(key(node.path));
    notes.delete(node);
    byName = null;
    if (node.parent) node.parent.children = node.parent.children.filter((c) => c !== node);
    emit('delete', node);
  }

  async function takeTree(path) {
    for (const entry of await io.scan(path)) {
      if (entry.folder) {
        const found = get(entry.path);
        if (found && !found.children) drop(found);
        folderAt(entry.path);
      } else await takeFile(entry.path, entry.stat);
    }
  }

  // A disk that ignores capital letters still finds "a.md" after it was renamed to "A.md": ask for the real name.
  async function statExact(path) {
    const stat = await io.stat(path);
    if (!stat || path === '/') return stat;
    const there = await io.list(parentPath(path));
    return [...there.files, ...there.folders].some((p) => key(p) === key(path)) ? stat : null;
  }

  /** The disk says these paths changed (from the watcher, or after a write of our own). */
  async function update(paths) {
    for (const path of [...new Set(paths.map(normalize))].sort()) {
      if (path !== '/' && hidden(path)) continue;
      const stat = await statExact(path);
      const node = get(path);
      if (!stat) { if (node && node !== root) drop(node); continue; }
      if (!stat.folder) { await takeFile(path, stat); continue; }
      if (node && !node.children) drop(node);
      const folder = folderAt(path);
      // A folder that changed: take what is in it now, and let go of what is not.
      const entries = await io.scan(path);
      const there = new Set(entries.map((e) => key(e.path)));
      const gone = (n) => { for (const c of (n.children || []).slice()) { if (!there.has(key(c.path))) drop(c); else gone(c); } };
      gone(folder);
      for (const e of entries) { if (e.folder) folderAt(e.path); else await takeFile(e.path, e.stat); }
    }
  }

  // ----- links -----

  function namesIndex() {
    if (byName) return byName;
    byName = new Map();
    for (const node of nodes.values()) {
      if (node.children) continue;
      const k = fold(node.name);
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(node);
    }
    return byName;
  }

  /** The file a link written in the note at sourcePath points to, or null. The rules are Obsidian's. */
  function resolveLink(target, sourcePath) {
    let want = String(target).split('#')[0].trim().replace(/\\/g, '/');
    const source = sourcePath ? get(sourcePath) : null;
    if (!want) return source && !source.children ? source : null;
    const dir = sourcePath && normalize(sourcePath).includes('/') ? parentPath(normalize(sourcePath)) : '';
    if (/^\.\.?\//.test(want)) {
      const parts = dir ? dir.split('/') : [];
      for (const part of want.split('/')) { if (part === '..') parts.pop(); else if (part !== '.') parts.push(part); }
      want = parts.join('/');
    }
    want = want.replace(/^\//, '');
    const index = namesIndex();
    // "Chapter 1.5" is a note, so try the name as written and with .md added.
    for (const full of [want, want + '.md']) {
      const found = index.get(fold(nameOf(full)));
      if (!found) continue;
      const wanted = fold(full), suffix = '/' + wanted;
      const fits = found.filter((f) => fold(f.path) === wanted || fold(f.path).endsWith(suffix));
      if (!fits.length) continue;
      const rank = (f) => (fold(f.path) === wanted ? 0 : dir && fold(f.path) === fold(dir + '/' + full) ? 1 : parentPath(f.path) === (dir || '/') ? 2 : 3);
      return fits.sort((a, b) => rank(a) - rank(b) || a.path.length - b.path.length || a.path.localeCompare(b.path))[0];
    }
    return null;
  }

  function resolvedLinks() {
    const out = {};
    for (const [file, note] of notes) {
      const found = (out[file.path] = {});
      for (const l of note.links) {
        if (l.inFront) continue;
        const to = resolveLink(l.link, file.path);
        if (to) found[to.path] = (found[to.path] || 0) + 1;
      }
    }
    return out;
  }

  // The shortest way to write a link to a file: its name alone when no other file has it.
  function shortest(file) {
    const unique = (namesIndex().get(fold(file.name)) || []).length === 1;
    const path = unique ? file.name : file.path;
    return file.extension === 'md' ? path.replace(/\.md$/i, '') : path;
  }

  // After a move: the new text of a link that pointed at `to`, in the same style it was written in.
  function rewritten(l, to, sourcePath) {
    const hash = l.link.indexOf('#'), heading = hash < 0 ? '' : l.link.slice(hash);
    const written = hash < 0 ? l.link : l.link.slice(0, hash);
    const withExt = /\.md$/i.test(written) || to.extension !== 'md';
    if (l.kind === 'wiki') {
      let target = shortest(to);
      if (written.includes('/')) target = to.extension === 'md' ? to.path.replace(/\.md$/i, '') : to.path;
      if (withExt && to.extension === 'md') target += '.md';
      return target + heading;
    }
    const from = parentPath(sourcePath) === '/' ? [] : parentPath(sourcePath).split('/');
    const dest = to.path.split('/');
    let same = 0;
    while (same < from.length && same < dest.length - 1 && from[same] === dest[same]) same++;
    const path = [...from.slice(same).map(() => '..'), ...dest.slice(same)].join('/');
    return encodeURI(path).replace(/\(/g, '%28').replace(/\)/g, '%29') + heading;
  }

  // ----- changes of our own -----

  async function writeText(path, text, createOnly) {
    if (createOnly) await io.create(path, text); else await io.write(path, text);
    await update([path]);
    const file = get(path);
    if (!file) return null;
    if (file.extension === 'md' && notes.get(file).text !== text) { setNote(file, text); emit('modify', file); }
    return file;
  }

  async function createFile(path, data) {
    path = normalize(path);
    if (get(path)) throw new Error('File already exists');
    if (typeof data === 'string') return writeText(path, data, true);
    await io.create(path, data);
    await update([path]);
    return get(path);
  }

  // Read from the disk, not the cache, so a change made outside the app is never written over.
  async function changeText(file, fn) {
    const text = await io.read(file.path);
    const next = fn(text);
    if (next !== text) await writeText(file.path, next);
    return next;
  }

  async function move(file, newPath) {
    newPath = normalize(newPath);
    const oldPath = file.path;
    if (newPath === oldPath) return;
    const there = get(newPath);
    // Changing only capital letters is a rename of the same file.
    if ((there && there !== file) || (fold(newPath) !== fold(oldPath) && await io.stat(newPath))) throw new Error('Destination file already exists!');
    if (file.children && fold(newPath).startsWith(fold(oldPath) + '/')) throw new Error('A folder cannot be moved into itself');

    // What every link points to now, to compare with what it points to after the move.
    const before = [];
    for (const [source, note] of notes) {
      note.links.forEach((l, i) => { const to = resolveLink(l.link, source.path); if (to) before.push({ source, i, to }); });
    }

    await io.rename(oldPath, newPath);
    const parent = folderAt(parentPath(newPath));
    file.parent.children = file.parent.children.filter((c) => c !== file);
    file.parent = parent;
    parent.children.push(file);
    const renamed = [];
    const repath = (node, path) => {
      const was = node.path;
      nodes.delete(key(was));
      node.path = path;
      setName(node);
      nodes.set(key(path), node);
      renamed.push([node, was]);
      for (const c of node.children || []) repath(c, path + '/' + c.name);
    };
    repath(file, newPath);
    byName = null;

    const changes = new Map();   // note -> Map(link number -> the file it should still reach)
    for (const { source, i, to } of before) {
      const l = notes.get(source).links[i];
      if (resolveLink(l.link, source.path) === to) continue;
      if (!changes.has(source)) changes.set(source, new Map());
      changes.get(source).set(i, to);
    }
    for (const [source, wanted] of changes) {
      await changeText(source, (text) => {
        const links = meta.findLinks(text), cached = notes.get(source).links;
        let out = text;
        for (let i = links.length - 1; i >= 0; i--) {
          // Only a link that still reads as it did; a note changed outside meanwhile is left alone.
          if (!wanted.has(i) || !cached[i] || cached[i].link !== links[i].link) continue;
          out = out.slice(0, links[i].from) + rewritten(links[i], wanted.get(i), source.path) + out.slice(links[i].to);
        }
        return out;
      });
    }
    await moveCanvasRefs(renamed);
    for (const [node, was] of renamed) emit('rename', node, was);
  }

  // Canvas boards name their files by path.
  async function moveCanvasRefs(renamed) {
    const moved = new Map(renamed.map(([node, was]) => [was, node.path]));
    for (const node of [...nodes.values()]) {
      if (node.children || node.extension !== 'canvas') continue;
      try {
        const board = JSON.parse(await io.read(node.path));
        let changed = false;
        for (const card of board.nodes || []) {
          if (card.type === 'file' && moved.has(card.file)) { card.file = moved.get(card.file); changed = true; }
        }
        if (changed) await writeText(node.path, JSON.stringify(board, null, '\t'));
      } catch { /* not a board we can read: leave it */ }
    }
  }

  async function trash(file) {
    await io.trash(file.path);
    // Thrown away here, by the writer: what shows it can close. A file that vanished from the disk has no such mark.
    const mark = (n) => { n.trashed = true; (n.children || []).forEach(mark); };
    mark(file);
    drop(file);
  }

  const noteOf = (file) => notes.get(file) || null;

  const files = {
    get,
    root: () => root,
    read: (file) => io.read(file.path),
    cachedRead: async (file) => (noteOf(file) ? noteOf(file).text : io.read(file.path)),
    resolveLink,
    links: (file) => (noteOf(file) ? noteOf(file).links.filter((l) => !l.embed && !l.inFront).map((l) => ({ link: l.link })) : []),
    frontmatter: (file) => (noteOf(file) ? noteOf(file).frontmatter : null),
    tags: (file) => (noteOf(file) ? noteOf(file).tags : []),
    processFrontMatter: (file, fn) => inTurn(async () => { await changeText(file, (text) => meta.editFrontmatter(text, fn)); }),
    process: (file, fn) => inTurn(() => changeText(file, fn)),
    create: (path, text) => inTurn(() => createFile(path, text)),
    createFolder: (path) => inTurn(async () => {
      path = normalize(path);
      if (get(path)) throw new Error('Folder already exists');
      await io.mkdir(path);
      return folderAt(path);
    }),
    trash: (file) => inTurn(() => trash(file)),
    markdown: () => [...notes.keys()],
    normalizePath: normalize,
    all: () => [...nodes.values()],
    readBinary: (file) => io.readBinary(file.path),
    copy: (file, path) => inTurn(async () => createFile(path, file.extension === 'md' ? await io.read(file.path) : await io.readBinary(file.path))),
    link: (file) => '[[' + shortest(file) + ']]',
    onChange: (fn) => { listeners.push(fn); },
    resolvedLinks,
    move: (file, newPath) => inTurn(() => move(file, newPath)),
    createBinary: (path, data) => inTurn(() => createFile(path, data)),
    // pdfToMarkdown and addDropped are added by src/host.js.
  };

  // Files by path, hidden ones too (the app's own folder).
  const raw = {
    normalize,
    exists: async (p) => !!(await io.stat(normalize(p))),
    read: (p) => io.read(normalize(p)),
    write: (p, text) => inTurn(async () => { await io.write(normalize(p), text); await update([p]); }),
    mkdir: (p) => inTurn(async () => { await io.mkdir(normalize(p)); await update([p]); }),
    writeBinary: (p, data) => inTurn(async () => { await io.write(normalize(p), data); await update([p]); }),
    remove: (p) => inTurn(async () => { await io.remove(normalize(p)); await update([p]); }),
    list: (p) => io.list(normalize(p)),
    readBinary: (p) => io.readBinary(normalize(p)),
  };

  return {
    files,
    raw,
    load: () => inTurn(() => takeTree('/')),
    refresh: (paths) => inTurn(() => update(paths)),
    // A book is a folder with a _project.md in it.
    books: () => [...notes.keys()].filter((f) => f.name === '_project.md' && f.parent !== root)
      .map((f) => ({ name: f.parent.name, path: f.parent.path })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

module.exports = { createVault };
