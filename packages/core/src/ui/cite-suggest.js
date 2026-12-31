'use strict';
// The list of sources that opens at @ in a plain text box (the Manuscript's chapters), where the editor's own list cannot
// reach. Same search, same rows and same keys as in a note: arrows, Enter or a click, Escape.
const { citeSearch, citeShort, citeTrigger } = require('../logic/cite');

// Where the character at `at` is drawn, in window coordinates: a hidden copy of the box, filled up to there.
function caretPoint(ta, at) {
  const doc = ta.ownerDocument, win = doc.defaultView, style = win.getComputedStyle(ta), box = ta.getBoundingClientRect();
  const copy = doc.body.createDiv();
  for (const k of ['boxSizing', 'width', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'textAlign', 'textIndent', 'direction', 'tabSize']) copy.style[k] = style[k];
  Object.assign(copy.style, { position: 'fixed', top: box.top + 'px', left: box.left + 'px', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
  copy.setAttribute('dir', ta.getAttribute('dir') || 'auto');
  copy.appendText(ta.value.slice(0, at));
  const mark = copy.createSpan({ text: ta.value.slice(at) || '.' });
  const r = mark.getClientRects()[0] || mark.getBoundingClientRect();
  copy.remove();
  return { x: r.left, top: r.top, bottom: r.bottom };
}

// onChange(): the box's text was changed by picking a source. Returns { close() }.
function citeSuggestBox(host, ta, onChange) {
  let list = null, found = [], rows = [], on = 0, from = 0, bracket = false, picking = false;
  const close = () => { if (list) list.remove(); list = null; found = []; rows = []; };
  const select = (i) => {
    on = (i + rows.length) % rows.length;
    rows.forEach((r, k) => r.toggleClass('is-selected', k === on));
    if (rows[on].scrollIntoView) rows[on].scrollIntoView({ block: 'nearest' });
  };
  const place = () => {
    const win = ta.ownerDocument.defaultView;
    if (!win || !win.getComputedStyle) return;
    const p = caretPoint(ta, from - 1), h = list.offsetHeight, w = list.offsetWidth;
    const below = p.bottom + 4 + h <= win.innerHeight || p.top - 4 - h < 0;
    list.style.top = (below ? p.bottom + 4 : p.top - 4 - h) + 'px';
    list.style.left = Math.max(8, Math.min(p.x, win.innerWidth - w - 8)) + 'px';
  };
  const pick = async (it) => {
    const start = from, end = ta.selectionStart, inBracket = bracket;
    close();
    let key = host.cite.keyOf(it);
    if (!key) {   // a source Zotero gave no key: make one, as Insert citation does
      const nowhere = { editor: { getCursor: () => ({ line: 0, ch: 0 }), getLine: () => '', replaceRange() {}, setCursor() {}, focus() {} } };
      try { await host.cite.insert(nowhere, [it], false, []); } catch (e) { console.error(e); }
      key = host.cite.keyOf(it);
    }
    if (!key) return;
    // A note's editor closes the bracket by itself; here it is added with the key, and the caret stays inside it.
    const close1 = inBracket && !/^[^[\n]*\]/.test(ta.value.slice(end)) ? ']' : '';
    picking = true;
    ta.focus(); ta.setSelectionRange(start, end);
    const doc = ta.ownerDocument;
    if (!(doc.execCommand && doc.execCommand('insertText', false, key + close1))) {   // execCommand keeps Undo working
      ta.value = ta.value.slice(0, start) + key + close1 + ta.value.slice(end);
      onChange();
    }
    ta.setSelectionRange(start + key.length, start + key.length);
    picking = false;
    const s = host.settings.get().cite, id = it.lib + ':' + it.k;
    s.recent = [id].concat((s.recent || []).filter((x) => x !== id)).slice(0, 20);
    await host.settings.save();
  };
  const update = () => {
    const prefs = host.settings.get().cite, caret = ta.selectionStart;
    const t = prefs.on && host.cite.loaded() && caret === ta.selectionEnd ? citeTrigger(ta.value.slice(0, caret)) : null;
    const hits = t ? citeSearch(host.cite.all(), t.query, (it) => host.cite.keyOf(it), prefs.recent, 12) : [];
    close();
    if (!hits.length) return;
    found = hits; from = caret - t.query.length; bracket = t.bracket;
    list = ta.ownerDocument.body.createDiv({ cls: 'wr-ms-sug', attr: { role: 'listbox' } });
    rows = found.map((it, i) => {
      const row = list.createDiv({ cls: 'wr-ms-sug-row wr-cite-sug', attr: { role: 'option' } }), key = host.cite.keyOf(it);
      row.createDiv({ cls: 'wr-cite-sug-who', text: citeShort(it), attr: { dir: 'auto' } });
      if (it.t) row.createDiv({ cls: 'wr-cite-sug-title', text: it.t, attr: { dir: 'auto' } });
      if (key) row.createDiv({ cls: 'wr-cite-sug-key', text: '@' + key });
      row.addEventListener('mousedown', (e) => { e.preventDefault(); void pick(it); });   // before the box loses the caret
      row.addEventListener('mousemove', () => select(i));
      return row;
    });
    select(0);
    place();
  };
  ta.addEventListener('input', () => { if (!picking) update(); });
  ta.addEventListener('keydown', (e) => {
    if (!list || e.isComposing) return;
    if (e.key === 'ArrowDown') select(on + 1);
    else if (e.key === 'ArrowUp') select(on - 1);
    else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) void pick(found[on]);
    else if (e.key === 'Escape') close();
    else { if (/^(ArrowLeft|ArrowRight|Home|End|PageUp|PageDown)$/.test(e.key)) close(); return; }
    e.preventDefault(); e.stopPropagation();
  });
  ta.addEventListener('mousedown', close);
  ta.addEventListener('blur', close);
  ta.addEventListener('wheel', close);   // the page moves under the list
  return { close };
}

module.exports = { citeSuggestBox };
