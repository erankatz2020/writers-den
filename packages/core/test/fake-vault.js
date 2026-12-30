'use strict';
// A small in-memory vault for tests, Obsidian-shaped: a folder has `children`; a note has path, name, basename,
// extension and stat. Give it { 'Book/Ch1.md': 'text', ... }. Front matter is read from a leading --- block.
function parseFm(text) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!m) return null;
  const fm = {};
  for (const ln of m[1].split('\n')) {
    const k = /^([\w-]+):\s*(.*)$/.exec(ln);
    if (!k) continue;
    const v = k[2].trim();
    fm[k[1]] = v !== '' && !isNaN(Number(v)) ? Number(v) : v;
  }
  return fm;
}
function writeFm(text, fm) {
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '');
  const keys = Object.keys(fm);
  return keys.length ? '---\n' + keys.map((k) => k + ': ' + fm[k]).join('\n') + '\n---\n' + body : body;
}

function fakeVault(files) {
  const nodes = new Map();
  const texts = new Map();
  const root = { path: '/', name: '', children: [], isRoot: true };
  nodes.set('/', root);
  let clock = 1700000000000;
  const folder = (path) => {
    if (nodes.has(path)) return nodes.get(path);
    const parts = path.split('/'); const name = parts.pop();
    const f = { path, name, children: [] };
    nodes.set(path, f);
    f.parent = parts.length ? folder(parts.join('/')) : root;
    f.parent.children.push(f);
    return f;
  };
  const add = (path, text) => {
    const parts = path.split('/'); const name = parts.pop();
    const dot = name.lastIndexOf('.');
    const f = { path, name, basename: dot > 0 ? name.slice(0, dot) : name, extension: dot > 0 ? name.slice(dot + 1) : '', stat: { mtime: clock, ctime: clock } };
    clock += 1000;
    nodes.set(path, f); texts.set(path, text);
    f.parent = parts.length ? folder(parts.join('/')) : root;
    f.parent.children.push(f);
    return f;
  };
  for (const [p, t] of Object.entries(files)) add(p, t);
  return {
    root, add,
    get: (path) => nodes.get(path) || null,
    resolveLink: (target, source) => { const n = target.replace(/\.md$/, ''); for (const [p, f] of nodes) if (!f.children && f.extension === 'md' && (f.basename === n.split('/').pop() && (p === n + '.md' || p.endsWith('/' + n + '.md') || n === f.basename))) return f; for (const [p, f] of nodes) if (!f.children && f.extension !== 'md' && (p === target || p.endsWith('/' + target))) return f; return null; },
    text: (path) => texts.get(path),
    links: (f) => [...String(texts.get(f.path) || '').matchAll(/\[\[([^\]|#]+)/g)].map((m) => ({ link: m[1] })),
    read: async (f) => texts.get(f.path),
    frontmatter: (f) => (f.extension === 'md' ? parseFm(texts.get(f.path) || '') : null),
    tags: () => [],
    create: async (path, text) => { if (nodes.has(path)) throw new Error('File already exists'); return add(path, text); },
    createFolder: async (path) => folder(path),
    set: (path, text) => { texts.set(path, text); },
    remove: (f) => { nodes.delete(f.path); texts.delete(f.path); if (f.parent) f.parent.children = f.parent.children.filter((c) => c !== f); },
    move: async (f, newPath) => {
      const parentOf = (p) => { const i = p.lastIndexOf('/'); return i < 0 ? root : folder(p.slice(0, i)); };
      const re = (n, from, to) => {
        const old = n.path; n.path = to + n.path.slice(from.length);
        nodes.delete(old); nodes.set(n.path, n);
        if (texts.has(old)) { texts.set(n.path, texts.get(old)); texts.delete(old); }
        for (const c of n.children || []) re(c, from, to);
      };
      const oldParent = parentOf(f.path), newParent = parentOf(newPath), from = f.path;
      oldParent.children = oldParent.children.filter((c) => c !== f);
      re(f, from, newPath); f.name = newPath.split('/').pop();
      if (f.basename !== undefined) { const dot = f.name.lastIndexOf('.'); f.basename = dot > 0 ? f.name.slice(0, dot) : f.name; }
      f.parent = newParent; newParent.children.push(f);
    },
    process: async (f, fn) => { texts.set(f.path, fn(texts.get(f.path))); f.stat.mtime = ++clock; },
    processFrontMatter: async (f, fn) => { const fm = parseFm(texts.get(f.path)) || {}; fn(fm); texts.set(f.path, writeFm(texts.get(f.path), fm)); f.stat.mtime = ++clock; },
  };
}
module.exports = { fakeVault };
