'use strict';
// The library folder on disk. Runs in the main process; every path is relative to the folder and cannot leave it.
const fs = require('fs');
const path = require('path');

/** @param {string} root The library folder. @param {(full:string)=>Promise<any>} trashItem Move to the computer's trash. */
function createLibraryFs(root, trashItem) {
  const full = (rel) => {
    const out = path.resolve(root, '.' + path.sep + (rel === '/' ? '' : String(rel)));
    const back = path.relative(root, out);
    if (back === '..' || back.startsWith('..' + path.sep) || path.isAbsolute(back)) throw new Error('Outside the library folder: ' + rel);
    return out;
  };
  // The folder itself is never moved or removed.
  const inside = (rel) => { const out = full(rel); if (out === path.resolve(root)) throw new Error('Not the library folder itself'); return out; };
  const statOf = (s) => (s.isDirectory() ? { folder: true } : { folder: false, mtime: Math.round(s.mtimeMs), ctime: Math.round(s.birthtimeMs || s.ctimeMs), size: s.size });
  const makeRoom = (file) => fs.promises.mkdir(path.dirname(file), { recursive: true });
  const bytes = (data) => (typeof data === 'string' ? data : new Uint8Array(data));

  async function stat(rel) {
    try { return statOf(await fs.promises.stat(full(rel))); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; }
  }

  // Everything under a folder, folders before what is in them. Hidden names are left out.
  async function scan(rel) {
    const out = [], seen = new Set();
    async function walk(dir) {
      let entries;
      try {
        const real = await fs.promises.realpath(full(dir));
        if (seen.has(real)) return;   // a link back to a folder already read
        seen.add(real);
        entries = await fs.promises.readdir(full(dir), { withFileTypes: true });
      } catch { return; }
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const child = dir === '/' ? entry.name : dir + '/' + entry.name;
        let info;
        try { info = statOf(await fs.promises.stat(full(child))); } catch { continue; }
        out.push(info.folder ? { path: child, folder: true } : { path: child, folder: false, stat: info });
        if (info.folder) await walk(child);
      }
    }
    await walk(rel);
    return out;
  }

  return {
    stat,
    scan,
    itemPath: (rel) => inside(rel),
    htmlPath(rel) { const file = inside(rel); if (path.extname(file).toLowerCase() !== '.html') throw new Error('Not a web page: ' + rel); return file; },
    pdfPath(rel) { const file = inside(rel); if (path.extname(file).toLowerCase() !== '.pdf') throw new Error('Not a PDF: ' + rel); return file; },
    read: async (rel) => fs.promises.readFile(full(rel), 'utf8'),
    readBinary: async (rel) => { const b = await fs.promises.readFile(full(rel)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
    // Written beside the file and renamed over it, so a crash never leaves half a chapter.
    async write(rel, data) {
      const file = inside(rel);
      await makeRoom(file);
      const real = await fs.promises.realpath(file).catch(() => file);   // write through a link, not over it
      const temp = path.join(path.dirname(real), '.' + process.pid + '-' + Date.now() + '.tmp');
      try {
        await fs.promises.writeFile(temp, bytes(data));
        const old = await fs.promises.stat(real).catch(() => null);
        if (old) await fs.promises.chmod(temp, old.mode);
        await fs.promises.rename(temp, real);
      } finally { await fs.promises.rm(temp, { force: true }); }
    },
    async create(rel, data) { const file = inside(rel); await makeRoom(file); await fs.promises.writeFile(file, bytes(data), { flag: 'wx' }); },
    mkdir: async (rel) => { await fs.promises.mkdir(full(rel), { recursive: true }); },
    async rename(from, to) { const target = inside(to); await makeRoom(target); await fs.promises.rename(inside(from), target); },
    async remove(rel) { await fs.promises.rm(inside(rel), { force: true }); },
    trash: async (rel) => { await trashItem(inside(rel)); },
    async list(rel) {
      const out = { files: [], folders: [] };
      for (const e of await fs.promises.readdir(full(rel), { withFileTypes: true })) {
        (e.isDirectory() ? out.folders : out.files).push(rel === '/' ? e.name : rel + '/' + e.name);
      }
      return out;
    },
    /** Call onPaths with the paths that changed, a moment after they stop changing. Returns a function that stops. */
    watch(onPaths, wait = 200) {
      let changed = new Set(), timer = null;
      const watcher = fs.watch(root, { recursive: true }, (event, name) => {
        const rel = name ? String(name).split(path.sep).join('/') : '/';
        if (rel.split('/').some((part) => part.startsWith('.'))) return;
        changed.add(rel);
        clearTimeout(timer);
        timer = setTimeout(() => { const paths = [...changed]; changed = new Set(); onPaths(paths); }, wait);
      });
      watcher.on('error', (e) => console.error('Watching the library stopped:', e.message));
      return () => { clearTimeout(timer); watcher.close(); };
    },
  };
}

module.exports = { createLibraryFs };
