'use strict';
// Shared wikis: one wiki that several projects use, beside the wiki each project keeps for itself. Plain rules, no host.
//
// A shared wiki is a folder with a _wiki.md in it, anywhere outside a project. Its entries are ordinary wiki notes.
//   _wiki.md     type: shared-wiki, wiki-id: (its lasting name), projects: all | chosen
//   _project.md  shared-wikis: [ids]   (the shared wikis this project joined; not needed for one with projects: all)
// Joining and leaving only changes _project.md: no entry is moved or copied, so a project can come and go freely. The id
// stays when the folder is renamed or moved, and the project's side is in its own file, so renaming a project is safe too.
const SW_FILE = '_wiki.md';
const SW_TYPE = 'shared-wiki';
const SW_PROP = 'shared-wikis';
const SW_DIR = 'Shared wikis';

// The ids in a project's shared-wikis property: a list, or text with commas.
function swIds(fm) {
  const v = fm ? fm[SW_PROP] : null;
  const list = Array.isArray(v) ? v : v == null ? [] : String(v).replace(/^\[|\]$/g, '').split(',');
  return [...new Set(list.map((x) => String(x == null ? '' : x).trim()).filter(Boolean))];
}
// Whether a _wiki.md's properties give the wiki to every project.
const swIsAll = (fm) => String((fm && fm.projects) || '').trim().toLowerCase() === 'all';
// A new wiki's id: its name (without commas and brackets, which the list above could not hold), made different from those taken.
function swNewId(name, taken) {
  const base = String(name).replace(/[,[\]]+/g, ' ').replace(/\s+/g, ' ').trim() || 'wiki', have = new Set([...taken].map((x) => String(x).toLowerCase()));
  let id = base, n = 1;
  while (have.has(id.toLowerCase())) id = base + ' ' + (++n);
  return id;
}

module.exports = { SW_DIR, SW_FILE, SW_PROP, SW_TYPE, swIds, swIsAll, swNewId };
