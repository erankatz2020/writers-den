'use strict';
// The list of notes that opens after [[ (with the pictures too, after ![[) and narrows as the writer types.
const { autocompletion } = require('@codemirror/autocomplete');

const { PICTURE } = require('./embeds');

const OPEN = /\[\[[^[\]|#\n]*/;
const book = (path) => (path.includes('/') ? path.slice(0, path.indexOf('/')) : '');

/** Every note that can be linked from `source`, by name and by each alias: { label, detail, insert, boost }. */
function linkOptions(files, source, pictures = false) {
  const out = [];
  for (const file of files.markdown()) {
    if (source && file.path === source.path) continue;
    const path = file.path;
    const target = files.link(file).slice(2, -2);
    const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    const boost = source && book(path) === book(source.path) ? 1 : 0;   // the same book's notes first
    out.push({ label: file.basename, detail: folder, insert: target, boost });
    const aliases = (files.frontmatter(file) || {}).aliases;
    for (const alias of [].concat(aliases || [])) {
      const name = String(alias || '').trim();
      if (name && !/[[\]|\n]/.test(name)) out.push({ label: name, detail: '→ ' + file.basename, insert: target + '|' + name, boost });
    }
  }
  if (pictures) for (const file of files.all()) {
    if (file.children || !PICTURE.test(file.extension)) continue;
    out.push({ label: file.name, detail: file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '', insert: files.link(file).slice(2, -2), boost: source && book(file.path) === book(source.path) ? 3 : 2 });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

// Put the link in, with its closing brackets, using any that are already there.
const accept = (insert) => (view, completion, from, to) => {
  const end = view.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to;
  view.dispatch({ changes: { from, to: end, insert: insert + ']]' }, selection: { anchor: from + insert.length + 2 }, userEvent: 'input.complete' });
};

/** A completion source over getOptions(), which is asked afresh each time the list opens. */
const linkSource = (getOptions) => (context) => {
  const open = context.matchBefore(OPEN);
  if (!open) return null;
  return {
    from: open.from + 2,
    options: getOptions(context.state.sliceDoc(Math.max(0, open.from - 1), open.from) === '!').map((o) => ({ label: o.label, detail: o.detail || undefined, boost: o.boost, apply: accept(o.insert) })),
    validFor: /^[^[\]|#\n]*$/,
  };
};

const linkSuggest = (getOptions, ...more) => autocompletion({ override: [linkSource(getOptions), ...more], icons: false });   // more: other sources ([@ citations)

module.exports = { linkSuggest, linkSource, linkOptions };
