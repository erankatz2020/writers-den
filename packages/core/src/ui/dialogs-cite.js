'use strict';
// The citation dialogs, built in the core: the source picker (with its basket of chosen sources), "Edit citation" and the
// reference-style choice. Moved out of src/plugin.js (phase 4 of the shared core split): each asks the Host for its window
// (host.ui.dialog, host.ui.suggest) and for everything else it needs (host.cite). Nothing looks or works differently.
const { CITE_STYLES, citeSearch, citeShort, citeLocator, citeParse, citeRebuild } = require('../logic/cite');
const { REF_EXTS } = require('../logic/refs');

const CITE_GO = { go: true };   // the "Insert" row that appears once something is picked

// The source picker. target: where the citation goes (the plugin knows what it is); narrative: Smith (2020) instead of (Smith, 2020).
// Picking a source keeps the window open: it becomes a bubble above the search box.
function citeDialog(host, target, narrative) {
  const picked = [];   // [{ it, loc }]
  const limit = 60;
  let basket = null, ctl = null;
  const has = (it) => picked.some((p) => p.it === it);
  const finish = (asNarrative) => {
    if (!picked.length) return;
    const list = picked.slice();
    ctl.close();
    void host.cite.insert(target, list.map((p) => p.it), asNarrative, list.map((p) => p.loc));
  };
  const drawBasket = () => {
    const el = basket;
    el.empty();
    el.toggleClass('is-empty', !picked.length);
    for (const p of picked) {
      const c = el.createSpan({ cls: 'wr-cite-chip', attr: { 'aria-label': 'Click to add a page' } });
      const label = c.createSpan({ cls: 'wr-cite-chip-t', text: citeShort(p.it) + (p.loc ? ', ' + citeLocator(p.loc) : '') }); label.setAttribute('dir', 'auto');
      label.addEventListener('click', () => {
        label.empty();
        const inp = label.createEl('input', { cls: 'wr-cite-chip-in', attr: { type: 'text', placeholder: 'page, e.g. 12 or 12-15' } });
        inp.value = p.loc;
        const done = (keep) => { if (keep) p.loc = inp.value.trim(); drawBasket(); ctl.inputEl.focus(); };
        inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); done(false); } });
        inp.addEventListener('blur', () => done(true));
        inp.focus();
      });
      const x = c.createSpan({ cls: 'wr-cite-chip-x', attr: { 'aria-label': 'Remove' } }); host.ui.icon(x, 'x');
      x.addEventListener('click', () => { const i = picked.indexOf(p); if (i >= 0) picked.splice(i, 1); drawBasket(); ctl.reset(); });
    }
  };
  host.ui.suggest({
    placeholder: 'Search your sources: author, year or title…',
    instructions: [
      { command: '↵ / click', purpose: 'add the source' },
      { command: '↵ on an empty search', purpose: 'insert' },
      { command: 'click a bubble', purpose: 'add a page' },
      { command: 'shift ↵', purpose: narrative ? 'insert as (Smith, 2020)' : 'insert as Smith (2020)' },
      { command: 'esc', purpose: 'close' },
    ],
    mount(c) {
      ctl = c;
      basket = c.addAbove('wr-cite-basket is-empty');
      c.inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !c.inputEl.value && picked.length) { picked.pop(); drawBasket(); c.reset(); }
      });
    },
    keys: [{
      modifiers: ['Shift'], key: 'Enter',
      run() {
        const sel = ctl.selected();
        if (sel && sel !== CITE_GO && !has(sel)) picked.push({ it: sel, loc: '' });
        finish(!narrative);
      },
    }],
    suggestions(q) {
      const all = citeSearch(host.cite.all(), q, (it) => host.cite.keyOf(it), host.settings.get().cite.recent, limit);
      // Once something is picked the Insert row comes first, and the other sources stay below it to pick more (picked ones show a tick).
      return picked.length && !String(q || '').trim() ? [CITE_GO].concat(all) : all;
    },
    render(it, el) {
      if (it === CITE_GO) {
        el.addClass('wr-cite-go');
        el.setText(picked.length === 1 ? 'Insert the citation' : 'Insert ' + picked.length + ' sources as one citation');
        el.createSpan({ cls: 'wr-cite-sug-key', text: '  ↵  or search for another source' });
        return;
      }
      el.addClass('wr-cite-sug');
      const on = has(it);
      if (on) el.addClass('is-picked');
      const top = el.createDiv({ cls: 'wr-cite-sug-top' });
      top.createSpan({ cls: 'wr-cite-sug-who', text: (on ? '✓ ' : '') + citeShort(it) }).setAttribute('dir', 'auto');
      const key = host.cite.keyOf(it);
      top.createSpan({ cls: 'wr-cite-sug-key', text: (key ? '@' + key : 'no key yet') + (host.cite.source() === 'both' ? (it.lib === 'file' ? ' · file' : ' · Zotero') : '') });
      el.createDiv({ cls: 'wr-cite-sug-t', text: it.t || '(no title)' }).setAttribute('dir', 'auto');
      if (it.pub) el.createDiv({ cls: 'wr-cite-sug-pub', text: it.pub }).setAttribute('dir', 'auto');
    },
    choose(it) {
      if (it === CITE_GO) { finish(narrative); return; }
      if (has(it)) { const i = picked.findIndex((p) => p.it === it); picked.splice(i, 1); } else picked.push({ it, loc: '' });
      drawBasket();
      ctl.reset();
    },
  });
}

// "Edit citation": the sources of one citation in the text, with a page box each. ed is the text being edited:
// { slice(from, to), change(from, to, insert), caret(pos) }. from and to: where the citation is.
function citeEditDialog(host, ed, from, to, narrative) {
  const orig0 = ed.slice(from, to);
  let parts = narrative ? [{ prefix: '', suppress: false, key: orig0.slice(1), loc: '' }] : citeParse(orig0.slice(1, -1));
  let orig = orig0;
  const text = () => {
    if (!parts.length) return '';
    if (narrative) return '@' + parts[0].key;
    return citeRebuild(parts.map((p) => Object.assign({}, p, { loc: /^\s*[\d–-]+\s*$/.test(p.loc) ? citeLocator(p.loc) : p.loc.trim() })));
  };
  // Write the change, if the citation is still where it was.
  const apply = () => {
    const now = ed.slice(from, to);
    if (now !== orig) { host.ui.notice('The text changed meanwhile, so the citation was not updated.'); return false; }
    let f = from, insert = text();
    if (!insert) { if (ed.slice(f - 1, f) === ' ' && /^[\s.,;:!?)]?$/.test(ed.slice(to, to + 1))) f--; }
    ed.change(f, to, insert);
    to = f + insert.length; from = f; orig = insert;
    return true;
  };
  host.ui.dialog({
    title: 'Edit citation',
    cls: 'wr-cite-edit',
    build(c, ctl) {
      const save = () => { const ok = apply(); ctl.close(); if (ok) ed.caret(to); };
      const addSource = () => {
        if (!apply() || !parts.length) { ctl.close(); return; }
        ctl.close();
        ed.caret(to - 1);
        void host.cite.openFromActive();
      };
      const draw = () => {
        c.empty();
        for (const p of parts) {
          const it = host.cite.item(p.key);
          const row = c.createDiv({ cls: 'wr-cite-edit-row' });
          const info = row.createDiv({ cls: 'wr-cite-edit-info' });
          info.createDiv({ cls: 'wr-cite-sug-who', text: it ? citeShort(it) : '@' + p.key + ' (source not found)' }).setAttribute('dir', 'auto');
          if (it && it.t) info.createDiv({ cls: 'wr-cite-sug-t', text: it.t }).setAttribute('dir', 'auto');
          if (!narrative) {
            const page = row.createEl('input', { cls: 'wr-cite-edit-page', attr: { type: 'text', placeholder: 'page' } });
            page.value = p.loc;
            page.addEventListener('input', () => { p.loc = page.value; });
            page.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
          }
          const x = row.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Remove this source' } }); host.ui.icon(x, 'x');
          x.addEventListener('click', () => { parts = parts.filter((q) => q !== p); draw(); });
        }
        if (!parts.length) c.createDiv({ cls: 'wr-cite-sug-pub', text: 'No sources left: Done deletes the citation.' });
        const bar = c.createDiv({ cls: 'modal-button-container' });
        if (!narrative) bar.createEl('button', { text: 'Add a source…' }).addEventListener('click', () => addSource());
        bar.createEl('button', { text: 'Show as text' }).addEventListener('click', () => { ctl.close(); ed.caret(from + 1); });
        bar.createEl('button', { cls: 'mod-warning', text: 'Delete citation' }).addEventListener('click', () => { parts = []; save(); });
        bar.createEl('button', { cls: 'mod-cta', text: 'Done' }).addEventListener('click', () => save());
      };
      draw();
    },
  });
}

// One row of the settings look (name, description, control), the same markup Obsidian's own settings use.
function settingRow(parent, name, desc) {
  const row = parent.createDiv({ cls: 'setting-item' });
  const info = row.createDiv({ cls: 'setting-item-info' });
  if (name) info.createDiv({ cls: 'setting-item-name', text: name });
  if (desc) info.createDiv({ cls: 'setting-item-description', text: desc });
  return { row, control: row.createDiv({ cls: 'setting-item-control' }) };
}

// The reference style of a project (pf: its _project.md), or the default one when pf is null. onDone runs after a style is chosen.
function citeStyleDialog(host, pf, onDone) {
  host.ui.dialog({
    title: pf ? 'Reference style for ' + (pf.parent ? pf.parent.name : 'this project') : 'Default reference style',
    build(c, ctl) {
      const cur = host.cite.styleFor(pf);
      c.createEl('p', { cls: 'setting-item-description', text: 'How citations and the reference list look: in your notes, in the Preview and when you export. You can change it any time (command: “Citations: reference style for this project”).' });
      const known = CITE_STYLES.some(([id]) => id === cur);
      let choice = known ? cur : 'other', other = known ? '' : cur;
      const sel = settingRow(c, 'Style');
      const otherRow = settingRow(c, 'Style ID', 'Any style from zotero.org/styles: the last part of its link, e.g. american-political-science-association.');
      const inp = otherRow.control.createEl('input', { attr: { type: 'text', placeholder: 'style-id', spellcheck: 'false' } });
      inp.value = other;
      inp.addEventListener('input', () => { other = inp.value.trim(); });
      const dd = sel.control.createEl('select', { cls: 'dropdown' });
      for (const [id, name] of CITE_STYLES) dd.createEl('option', { text: name, attr: { value: id } });
      dd.createEl('option', { text: 'Another style…', attr: { value: 'other' } });
      dd.value = choice;
      dd.addEventListener('change', () => { choice = dd.value; otherRow.row.toggle(choice === 'other'); });
      c.appendChild(otherRow.row);   // the style box sits below the dropdown
      otherRow.row.toggle(choice === 'other');
      const go = settingRow(c).control.createEl('button', { cls: 'mod-cta', text: 'Use this style' });
      go.addEventListener('click', async () => {
        const id = choice === 'other' ? other : choice;
        if (!id) { host.ui.notice('Type a style ID, or pick a style from the list.'); return; }
        await host.cite.setStyle(pf, id);
        ctl.close();
        if (onDone) onDone();
      });
    },
  });
}

// Where the writer's sources come from. They belong to the whole vault, not to one project: Zotero, a reference file in the
// vault (BibTeX, CSL JSON or RIS), or both. One window chooses, reads and updates them. onDone runs when it closes.
function sourcesDialog(host, onDone) {
  host.ui.dialog({
    title: 'Sources',
    onClose: () => { if (onDone) onDone(); },
    build(c, ctl) {
      let busy = false;
      const draw = () => {
        c.empty();
        const cfg = host.cite.config();
        const useZ = cfg.source !== 'file', useF = cfg.source !== 'zotero';
        c.createEl('p', { cls: 'setting-item-description', text: 'Your sources are shared by every project in this vault. Use your Zotero library, a reference file exported from Mendeley, EndNote or JabRef, or both.' });
        const tick = (parent, label, on, fn) => {
          const lb = parent.createEl('label', { cls: 'wr-src-use' });
          const box = lb.createEl('input', { attr: { type: 'checkbox' } }); box.checked = on;
          lb.createSpan({ text: ' ' + label });
          box.addEventListener('change', () => fn(box.checked));
          return box;
        };
        const choose = async (z, f) => {
          if (!z && !f) { host.ui.notice('Keep at least one of the two on.'); draw(); return; }
          await host.cite.setSource(z && f ? 'both' : z ? 'zotero' : 'file');
          draw();
        };
        const run = async (fn) => { if (busy) return; busy = true; try { await fn(); } finally { busy = false; draw(); } };
        // Zotero
        const z = settingRow(c, 'Zotero', useZ ? (cfg.zotero ? 'Read: ' + cfg.zotero + ' sources. A copy is kept, so citations still work while Zotero is closed.' : 'Not read yet. Open Zotero (version 7 or later, with “Allow other applications on this computer to communicate with Zotero” ticked in its Advanced settings), then press Read now.') : 'Off.');
        tick(z.control, 'Use', useZ, (on) => choose(on, useF));
        if (useZ) {
          const b = z.control.createEl('button', { text: 'Read now' });
          b.addEventListener('click', () => run(async () => {
            const r = await host.cite.sync(true);
            host.ui.notice(r.ok ? 'Connected. Your Zotero library has ' + host.cite.config().zotero + ' sources.' : host.cite.errorText(r.error), r.ok ? 5000 : 10000);
          }));
        }
        // Reference file
        const fileDesc = !useF ? 'Off.' : cfg.file ? cfg.file + (cfg.fileCount ? ' · ' + cfg.fileCount + ' sources' : ' · no sources read yet') : 'No file chosen. Export your library from your reference manager into this vault, then choose it here.';
        const f = settingRow(c, 'Reference file', fileDesc);
        tick(f.control, 'Use', useF, (on) => choose(useZ, on));
        if (useF) {
          const pick = f.control.createEl('button', { text: cfg.file ? 'Change…' : 'Choose…' });
          pick.addEventListener('click', () => host.ui.pick({
            placeholder: 'Pick a .bib, .json or .ris file from this vault',
            items: () => host.files.all().filter((x) => !x.children && REF_EXTS.includes(x.extension) && !x.path.startsWith('.')).sort((a, b) => a.path.localeCompare(b.path)),
            text: (x) => x.path,
            onChoose: (x) => run(async () => {
              await host.cite.setFile(x.path);
              const r = await host.cite.loadFile();
              host.ui.notice(r.ok ? (r.n ? 'Reference file: ' + r.n + ' sources.' : 'No sources found in that file.') : r.error, r.ok ? 5000 : 10000);
            }),
          }));
          if (cfg.file) {
            const re = f.control.createEl('button', { text: 'Reload' });
            re.addEventListener('click', () => run(async () => {
              const r = await host.cite.loadFile();
              host.ui.notice(r.ok ? 'Reference file: ' + r.n + ' sources.' : r.error, r.ok ? 5000 : 10000);
            }));
          }
        }
        // A reference file that sits inside one project looks like that project's own: offer to move it out.
        const file = useF && cfg.file ? host.files.get(cfg.file) : null;
        const proj = file ? host.project.folderOf(file) : null;
        if (file && proj) {
          const m = settingRow(c, 'This file is inside the project “' + proj.name + '”', 'Sources belong to the whole vault, so it is clearer to keep the file outside any project. Writer’s Den can move it to a References folder at the top of the vault and keep using it from there.');
          const go = m.control.createEl('button', { text: 'Move to References' });
          go.addEventListener('click', () => run(async () => {
            const dest = 'References/' + file.name;
            if (host.files.get(dest)) { host.ui.notice('There is already a file called ' + dest + '. Rename one of them first.', 10000); return; }
            if (!host.files.get('References')) await host.files.createFolder('References');
            await host.files.move(file, dest);
            await host.cite.setFile(dest);
            host.ui.notice('Moved to ' + dest + '.');
          }));
        }
        const foot = settingRow(c).control;
        const upd = foot.createEl('button', { text: 'Update all sources' });
        upd.addEventListener('click', () => run(async () => { await host.cite.reload(false); }));
        const done = foot.createEl('button', { cls: 'mod-cta', text: 'Done' });
        done.addEventListener('click', () => ctl.close());
      };
      draw();
    },
  });
}

// "Show library": every source the writer can cite, with a search box. Click a source to see its details (and, when
// onInsert is given, an Insert button that puts it in the text as a citation). o.where: the name of the note it goes into.
// o.more: shows the Sources window (Zotero, the reference file); it comes back here when that closes.
// Sources with an author come first, by name; then those without one, by title; those with neither are last.
const LIB_SHOW = 200;
const libRank = (it) => ((it.a || []).length ? 0 : it.t ? 1 : 2);
const libWho = (it) => (libRank(it) ? 'No author, ' + (it.y || 'n.d.') : citeShort(it));
// "journalArticle" as "Journal article".
const typeName = (ty) => { const s = String(ty || '').replace(/[-_]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };

function libraryDialog(host, onInsert, o = {}) {
  host.ui.dialog({
    title: 'Reference library',
    cls: 'wr-cite-lib',
    build(c, ctl) {
      const items = host.cite.all().slice().sort((a, b) => libRank(a) - libRank(b) || (libRank(a) ? a.t : citeShort(a)).localeCompare(libRank(b) ? b.t : citeShort(b)));
      const hay = (it) => it._h || (it._h = [(it.a || []).map((a) => a.l + ' ' + (a.f || '')).join(' '), it.y, it.t, it.pub, host.cite.keyOf(it)].join(' ').toLowerCase());
      let q = null, list = null, count = null;
      const root = c.createDiv();
      const names = (it) => (it.a || []).map((a) => (a.l || '') + (a.f ? ', ' + a.f : '')).join('; ');
      const list0 = () => {
        root.empty();
        q = root.createEl('input', { cls: 'wr-ms-q', attr: { type: 'text', placeholder: 'Search the library: author, year, title or key…' } });
        const sub = root.createDiv({ cls: 'wr-cite-lib-from' });
        count = sub.createSpan({ cls: 'wr-ms-sub' });
        if (o.more) sub.createEl('button', { text: items.length ? 'Where they come from…' : 'Add your sources…' }).addEventListener('click', () => { ctl.close(); o.more(); });
        if (items.length && o.more) {
          const to = root.createDiv({ cls: 'wr-np-hint' });
          if (onInsert) { to.createSpan({ text: 'Insert puts the citation in ' }); to.createEl('b', { text: o.where || 'your text', attr: { dir: 'auto' } }); to.createSpan({ text: ', where the cursor is.' }); } else to.setText('To cite one, open a chapter, click where the citation should go, and come back here.');
        }
        list = root.createDiv({ cls: 'wr-ms-pick wr-cite-lib-list' });
        q.addEventListener('input', draw);
        q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const first = found()[0]; if (first) detail(first); } });
        draw(); q.focus();
      };
      const from = () => {
        const cfg = host.cite.config(), file = cfg.file ? cfg.file.split('/').pop() : '';
        return [cfg.source !== 'file' && 'Zotero', cfg.source !== 'zotero' && file].filter(Boolean).join(' and ');
      };
      const insert = (it) => { ctl.close(); onInsert(it); };
      const found = () => {
        const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
        return items.filter((it) => words.every((w) => hay(it).includes(w)));
      };
      const draw = () => {
        list.empty();
        const hits = found();
        count.setText(hits.length === items.length ? items.length + (items.length === 1 ? ' source' : ' sources') + (items.length && from() ? ' from ' + from() : '') : hits.length + ' of ' + items.length + ' sources');
        if (!hits.length) list.createDiv({ cls: 'wr-og-empty', text: items.length ? 'No match' : 'No sources yet.' });
        for (const it of hits.slice(0, LIB_SHOW)) {
          const row = list.createDiv({ cls: 'wr-cite-sug wr-cite-lib-row' });
          const top = row.createDiv({ cls: 'wr-cite-sug-top' });
          top.createSpan({ cls: 'wr-cite-sug-who', text: libWho(it) }).setAttribute('dir', 'auto');
          const key = host.cite.keyOf(it);
          top.createSpan({ cls: 'wr-cite-sug-key', text: key ? '@' + key : 'no key yet', attr: key ? { title: '@' + key } : {} });
          if (onInsert) top.createEl('button', { cls: 'wr-cite-lib-in', text: 'Insert', attr: { 'aria-label': 'Insert ' + citeShort(it) } }).addEventListener('click', (e) => { e.stopPropagation(); insert(it); });
          row.createDiv({ cls: 'wr-cite-sug-t', text: it.t || '(no title)' }).setAttribute('dir', 'auto');
          if (it.pub) row.createDiv({ cls: 'wr-cite-sug-pub', text: it.pub }).setAttribute('dir', 'auto');
          row.addEventListener('click', () => detail(it));
        }
        if (hits.length > LIB_SHOW) list.createDiv({ cls: 'wr-np-hint wr-cite-lib-rest', text: 'These are the first ' + LIB_SHOW + '. Search to find the other ' + (hits.length - LIB_SHOW) + '.' });
      };
      const detail = (it) => {
        root.empty();
        const x = it.x || {}, key = host.cite.keyOf(it);
        root.createEl('h3', { text: it.t || '(no title)' }).setAttribute('dir', 'auto');
        const rows = [
          ['Authors', names(it)], ['Year', it.y], ['Published in', it.pub], ['Type', typeName(it.ty)],
          ['Volume', x.vol], ['Issue', x.no], ['Pages', x.pp], ['Publisher', [x.publisher, x.place].filter(Boolean).join(', ')],
          ['DOI', x.doi], ['Link', x.url], ['Citation key', key ? '@' + key : 'no key yet'],
        ];
        const g = root.createDiv({ cls: 'wr-pr-legend wr-cite-lib-d' });
        for (const [k, v] of rows) { if (!v) continue; g.createSpan({ cls: 'wr-cite-lib-k', text: k }); g.createSpan({ text: String(v) }).setAttribute('dir', 'auto'); }
        // What the citation will lack is missing in Zotero (or the reference file), which is where it can be added.
        const lacks = [!(it.a || []).length && 'author', !it.y && 'year', !it.t && 'title'].filter(Boolean);
        if (lacks.length) root.createDiv({ cls: 'wr-np-hint', text: 'This source has no ' + lacks.join(', ').replace(/, ([^,]*)$/, ' or $1') + ' in ' + (it.lib === 'file' ? 'the reference file' : 'Zotero') + '. Add what is missing there, then update your sources.' });
        const foot = root.createDiv({ cls: 'modal-button-container' });
        foot.createEl('button', { text: 'Back to the list' }).addEventListener('click', list0);
        if (onInsert) foot.createEl('button', { text: 'Insert', cls: 'mod-cta' }).addEventListener('click', () => insert(it));
      };
      list0();
    },
  });
}

module.exports = { citeDialog, citeEditDialog, citeStyleDialog, libraryDialog, sourcesDialog };
