'use strict';
// Which way a project's screens run. The project says so (text-direction in _project.md), or its own names do: see
// logic/direction.js. applyDir puts it on a screen's element; the styles (20-direction.css) do the rest.
const { DIR_PROP, dirMode, projectDir } = require('../logic/direction');
const { SW_FILE } = require('../logic/shared-wiki');
// Names the plugin gives itself, in English, in every project: they say nothing about the writer's language.
const OWN_NAMES = new Set(['outline', 'wiki', 'references', 'manuscript', 'notepad', 'chapters', 'sections', 'main character']);

function projectNames(folder) {
  const out = [];
  const walk = (f) => {
    for (const k of f.children || []) {
      if (out.length >= 200) return;
      if (/^[._]/.test(k.name) || !(k.children || k.extension === 'md')) continue;
      const n = k.children ? k.name : k.basename;
      if (!OWN_NAMES.has(n.toLowerCase())) out.push(n);
      if (k.children) walk(k);
    }
  };
  walk(folder);
  return out;
}
// { mode: 'auto' | 'ltr' | 'rtl' (what the project asks for), dir: 'ltr' | 'rtl' (how its screens run) }, or null for no project.
function projectDirection(host, path) {
  const folder = path ? host.files.get(path) : null, marker = folder && folder.children ? host.files.get(host.files.normalizePath(path + '/_project.md')) || host.files.get(host.files.normalizePath(path + '/' + SW_FILE)) : null;   // a shared wiki on its own goes by its names too
  if (!marker) return null;
  const fm = host.files.frontmatter(marker);
  return { mode: dirMode(fm), dir: projectDir(fm, folder.name, projectNames(folder)) };
}
async function setProjectDirection(host, path, mode) {
  const marker = host.files.get(host.files.normalizePath(path + '/_project.md'));
  if (marker) await host.files.processFrontMatter(marker, (fm) => { fm[DIR_PROP] = mode; });
}
// Turn a screen (or give it back to the app's own direction when it shows no project). wr-dir-set: the writer chose, so
// texts that would decide for themselves follow too.
function applyDir(host, el, path) {
  const d = projectDirection(host, path);
  el.toggleClass('wr-dir', !!d); el.toggleClass('wr-dir-set', !!d && d.mode !== 'auto');
  if (d) { el.setAttribute('dir', d.dir); el.setAttribute('data-wr-project', path); } else { el.removeAttribute('dir'); el.removeAttribute('data-wr-project'); }
  return d;
}
// After a _project.md changed: turn the screens inside root that are open, without drawing them again (someone may be typing).
function refreshDir(host, root) { root.querySelectorAll('.wr-dir[data-wr-project]').forEach((el) => applyDir(host, el, el.getAttribute('data-wr-project'))); }
// Whether this element is laid out right to left, for telling "before" from "after" by where the mouse is.
function isRtlEl(el) { return typeof window.getComputedStyle === 'function' && window.getComputedStyle(el).direction === 'rtl'; }

module.exports = { applyDir, isRtlEl, projectDirection, refreshDir, setProjectDirection };
