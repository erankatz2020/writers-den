'use strict';
// Replace in project, in the core: the window (find, replace, a preview of every match, tick what to change) and the work
// behind it (which notes to look in, what a replace would change, replacing, undoing, the wiki spelling check and the question
// after a wiki entry is renamed). Moved out of src/plugin.js (phase 4 of the shared core split). The Host gets this as host.replace.
// Nothing looks or works differently.
const { rpApply, rpCaseMatters, rpFind, rpNear, rpNearList, rpNearOk, rpRegex, rpRenamed, rpRestore, rpDiffers, rpSnippet, rpWikiHits, rpWikiNameProblem, rpWikiTarget } = require('../logic/replace');
const { renameMentionsDialog } = require('./dialogs-wiki');

const isFile = (f) => !!f && f.children === undefined && f.extension !== undefined;   // a note or file, not a folder

// The window. host.replace does the finding and replacing; o starts from what the writer chose last time, then init:
// { find, replace, wholeWord, matchCase, wiki } to start with something filled in. noWiki: true leaves out "Also rename the wiki entry"
// (used after a wiki entry was renamed, when the entry already has its new name). also: other spellings to replace too
// (close spellings, "Ebenezer" for "Ebinezer"), as long as Find is not changed.
function replaceDialog(host, folder, init) {
  const rp = host.replace;
  let cleanup = null;
  host.ui.dialog({
    title: 'Replace in ' + folder.name,
    onClose() { if (cleanup) cleanup(); },
    build(c, ctl) {
      const o = Object.assign({ find: '', replace: '', wholeWord: true, matchCase: false, wiki: false }, rp.opts() || {}, init || {});
      let plan = [], expanded = new Set(), run = 0, timer = null, wiki = null;
      const alsoFor = o.find, also = (o.also || []).filter((x) => x && x !== o.find);
      let list, how, oddBox, wikiBox, alsoBox, count, status, btn;
      // The other spellings, while Find is still what they were given for.
      const extra = () => (o.find === alsoFor ? also : []);
      const chosen = () => plan.map((it) => ({ file: it.file, text: it.text, matches: it.matches.filter((m) => m.on) })).filter((it) => it.matches.length);
      const odd = (m) => rpDiffers(m, o.find);
      const chosenWiki = () => (wiki || []).filter((h) => h.on && !rp.wikiProblem(h, o.replace));
      const remember = () => rp.setOpts({ wholeWord: o.wholeWord, matchCase: o.matchCase, wiki: o.wiki });
      // An entry of a shared wiki changes for every project that uses it, but the replace only reads this one.
      const sharedNote = (h) => (host.sw.ofPath(h.file.path) ? 'shared: other projects see the change, their text stays as it is' : '');
      const later = () => { window.clearTimeout(timer); timer = window.setTimeout(() => scan(), 250); };
      async function scan() {
        const my = ++run;
        const found = await rp.scan(folder, o.find, Object.assign({}, o, { also: extra() }));
        if (alsoBox) alsoBox.setText(extra().length ? 'Also finds the close spellings ' + extra().map((x) => '“' + x + '”').join(', ') + '.' : '');
        if (my !== run) return;
        for (const it of found) for (const m of it.matches) m.on = true;
        const hits = o.noWiki ? [] : rp.wikiFind(folder, o.find, o.matchCase), was = new Map((wiki || []).map((h) => [h.file.path + '|' + (h.alias || ''), h.on]));
        for (const h of hits) { const k = h.file.path + '|' + (h.alias || ''); h.on = was.has(k) ? was.get(k) : true; }
        wiki = hits;
        plan = found; 
        // A short result is shown in full; in a long one the notes with something to check are open.
        const few = plan.length <= 3 || plan.reduce((n, it) => n + it.matches.length, 0) <= 20;
        expanded = new Set(plan.filter((it) => few || it.matches.some(odd)).map((it) => it.file.path));
        drawList();
      }
      // "Also rename the wiki entry", one line per entry whose name or alias is the Find text. Returns how many are ticked and possible.
      function drawWiki() {
        const box = wikiBox; if (!box) return 0;
        box.empty();
        let n = 0;
        for (const h of wiki || []) {
          const why = rp.wikiProblem(h, o.replace), ok = !why && o.find.trim() !== o.replace.trim();
          const l = box.createEl('label', { cls: 'wr-ex-chk' + (ok ? '' : ' is-off') });
          const i = l.createEl('input', { attr: { type: 'checkbox' } }); i.checked = ok && h.on; i.disabled = !ok;
          i.addEventListener('change', () => { h.on = i.checked; drawList(); });
          const to = o.replace.trim();
          l.createSpan({ text: h.kind === 'name'
            ? 'Also rename the wiki entry “' + h.file.basename + '”' + (ok ? ' to “' + rpWikiTarget(h, to) + '” (links to it follow' + (sharedNote(h) ? '; ' + sharedNote(h) : '') + ')' : '')
            : 'Also change the alias “' + h.alias + '”' + (ok ? ' to “' + to + '”' : '') + ' in the wiki entry “' + h.file.basename + '”' + (sharedNote(h) ? ' (' + sharedNote(h) + ')' : '') });
          if (why) l.createSpan({ cls: 'wr-np-hint', text: '(' + why + ')' });
          if (ok && h.on) n++;
        }
        return n;
      }
      // The matches that are not written like the Find text may be another word: say how many, and offer to leave them out.
      function drawOdd() {
        const all = plan.flatMap((it) => it.matches.filter(odd));
        oddBox.empty();
        oddBox.toggle(all.length > 0);
        if (!all.length) return;
        const ways = [...new Set(all.map((m) => m.text))], on = all.some((m) => m.on);
        oddBox.createSpan({ text: (all.length === 1 ? '1 match is' : all.length + ' matches are') + ' written differently from “' + o.find.trim() + '”: ' + ways.slice(0, 3).map((w) => '“' + w + '”').join(', ') + (ways.length > 3 ? ' and others' : '') + '. Check ' + (all.length === 1 ? 'it' : 'them') + ' first.', attr: { dir: 'auto' } });
        const b = oddBox.createEl('button', { text: (on ? 'Untick ' : 'Tick ') + (all.length === 1 ? 'it' : 'them') });
        b.addEventListener('click', () => { all.forEach((m) => { m.on = !on; }); drawList(); });
      }
      function drawList() {
        const l = list; if (!l) return;
        l.empty();
        how.toggle(plan.length > 0);
        drawOdd();
        const total = plan.reduce((n, it) => n + it.matches.length, 0), picked = chosen(), np = picked.reduce((n, it) => n + it.matches.length, 0);
        if (!o.find.trim()) l.createDiv({ cls: 'wr-og-empty', text: 'Type the text to find.' });
        else if (!plan.length) l.createDiv({ cls: 'wr-og-empty', text: 'Not found in this project.' });
        for (const it of plan) {
          const on = it.matches.filter((m) => m.on).length, shown = expanded.has(it.file.path);
          const row = l.createDiv({ cls: 'wr-ex-item wr-rp-file' });
          const tw = row.createSpan({ cls: 'wr-rp-tw' }); host.ui.icon(tw, shown ? 'chevron-down' : 'chevron-right');
          const i = row.createEl('input', { attr: { type: 'checkbox', 'aria-label': 'Replace in ' + it.file.basename } });
          i.checked = on > 0; i.indeterminate = on > 0 && on < it.matches.length;
          i.addEventListener('click', (e) => e.stopPropagation());
          i.addEventListener('change', () => { it.matches.forEach((m) => { m.on = i.checked; }); drawList(); });
          row.createSpan({ cls: 'wr-ex-name', text: (folder.folders ? it.file.path : it.file.path.slice(folder.path.length + 1)).replace(/\.md$/, ''), attr: { dir: 'auto' } });
          const n = it.matches.length;
          if (!on) row.createSpan({ cls: 'wr-rp-left', text: 'left as it is' });
          row.createSpan({ cls: 'wr-ex-words', text: !on ? n + (n === 1 ? ' match' : ' matches') : on < n ? on + ' of ' + n + ' will change' : n === 1 ? '1 will change' : 'all ' + n + ' will change' });
          row.addEventListener('click', () => { if (shown) expanded.delete(it.file.path); else expanded.add(it.file.path); drawList(); });
          if (!shown) continue;
          for (const m of it.matches) {
            const r = l.createEl('label', { cls: 'wr-ex-item wr-rp-hit' + (m.on ? '' : ' is-off') });
            const ci = r.createEl('input', { attr: { type: 'checkbox' } }); ci.checked = m.on;
            ci.addEventListener('change', () => { m.on = ci.checked; drawList(); });
            const sn = rpSnippet(it.text, m), t = r.createSpan({ cls: 'wr-rp-snip', attr: { dir: 'auto' } });
            t.createSpan({ text: sn.before });
            t.createEl('del', { text: m.text });
            if (m.on && o.replace) t.createEl('ins', { text: o.replace });
            t.createSpan({ text: sn.after });
            if (odd(m)) r.createSpan({ cls: 'wr-ex-flag', text: 'check' });
          }
        }
        count.setText(total ? np + ' of ' + total + (total === 1 ? ' match' : ' matches') + ' in ' + picked.length + (picked.length === 1 ? ' file' : ' files') : '');
        const same = o.find === o.replace, nw = drawWiki();
        btn.disabled = (!np && !nw) || same;
        btn.setText(np ? 'Replace ' + np : nw ? 'Rename' : 'Replace');
        status.setText(same && (np || nw) ? 'The new text is the same as the old.' : '');
      }
      async function go() {
        const picked = chosen(), wk = o.find.trim() === o.replace.trim() ? [] : chosenWiki();
        if ((!picked.length && !wk.length) || o.find === o.replace || btn.disabled) return;
        btn.disabled = true; status.setText('Replacing…');
        try {
          const res = await rp.replace(picked, o.replace, o.find, wk);
          ctl.close();
          rp.notice(res);
        } catch (e) { console.error(e); status.setText('Failed: ' + (e && e.message ? e.message : e)); btn.disabled = false; }
      }
      c.addClass('wr-ex'); c.addClass('wr-rp');
      const field = (label, key, ph) => {
        const r = c.createDiv({ cls: 'wr-ex-row' }); r.createSpan({ cls: 'wr-ex-lab', text: label });
        const i = r.createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto', placeholder: ph } }); i.value = o[key];
        i.addEventListener('input', () => { o[key] = i.value; if (key === 'find') later(); else drawList(); });
        i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } });
        return i;
      };
      const fi = field('Find', 'find', 'Old text');
      field('Replace', 'replace', 'New text (leave empty to delete)');
      const chk = (label, key) => {
        const l = c.createEl('label', { cls: 'wr-ex-chk' });
        const i = l.createEl('input', { attr: { type: 'checkbox' } }); i.checked = !!o[key];
        l.createSpan({ text: label });
        i.addEventListener('change', () => { o[key] = i.checked; remember(); scan(); });
      };
      chk('Whole word only (“Anna” also finds “Anna’s”, but not “Hannah”)', 'wholeWord');
      chk('Match case', 'matchCase');
      chk('Include wiki entries, outlines and cards', 'wiki');
      const head = c.createDiv({ cls: 'wr-ex-head' });
      count = head.createSpan({ cls: 'wr-ex-count' });
      const all = head.createEl('button', { text: 'Tick all' }), none = head.createEl('button', { text: 'Untick all' });
      all.addEventListener('click', () => { plan.forEach((it) => it.matches.forEach((m) => { m.on = true; })); drawList(); });
      none.addEventListener('click', () => { plan.forEach((it) => it.matches.forEach((m) => { m.on = false; })); drawList(); });
      how = c.createDiv({ cls: 'wr-np-hint', text: 'Everything ticked will change. Untick a chapter or a match to leave it as it is, for example where the same word means something else.' });
      how.toggle(false);
      oddBox = c.createDiv({ cls: 'wr-rp-odd' });
      oddBox.toggle(false);
      list = c.createDiv({ cls: 'wr-ex-list wr-rp-list' });
      wikiBox = c.createDiv({ cls: 'wr-rp-wiki' });
      alsoBox = c.createDiv({ cls: 'wr-np-hint' });
      c.createDiv({ cls: 'wr-np-hint', text: 'Properties at the top of a note, [[links]] and `code` are left as they are. You can undo the whole replace afterwards.' });
      const foot = c.createDiv({ cls: 'wr-ex-foot' });
      status = foot.createSpan({ cls: 'wr-ex-status' });
      foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      btn = foot.createEl('button', { text: 'Replace', cls: 'mod-cta' });
      btn.addEventListener('click', () => go());
      scan();
      window.setTimeout(() => { fi.focus(); fi.select(); }, 0);
      cleanup = () => { window.clearTimeout(timer); run++; };
    },
  });
}

// The work behind the window, and what the plugin asks of it. Keeps what Replace in project remembers between uses.
function createReplace(host) {
  const f = host.files;
  let opts = null, last = null;
  const own = new Set(), pending = new Map();
  const base = (p) => p.split('/').pop().replace(/\.md$/, '');
  const api = {
    // What the window starts with: what the writer chose last time (whole word, match case, wiki).
    opts: () => opts,
    setOpts: (o) => { opts = o; },
    last: () => last,
    open: (folder, init) => replaceDialog(host, folder, init),
    // The command: Replace in the project the open note belongs to.
    openFromContext: (init) => {
      const folder = host.project.folderOf(host.workspace.currentFile());
      if (!folder) { host.ui.notice('Open a note inside a project first.'); return; }
      replaceDialog(host, folder, init);
    },
    // The notes a replace looks in: every note in the project, in subfolders too, except files and folders whose names start with _
    // (the project's own files and exports) and manuscripts (lists of links). Wiki entries, outlines and cards only when asked.
    // A folder can also stand for several projects (after a shared wiki entry is renamed): { name, path: '', folders: [paths] }.
    files(folder, opt) {
      const roots = (folder.folders || [folder.path]).map((r) => r + '/'), extra = new Set(['wiki', 'outline', 'cards']);
      return f.markdown().filter((x) => {
        const p = roots.find((r) => x.path.startsWith(r));
        if (!p || x.path.slice(p.length).split('/').some((y) => y.startsWith('_') || y.startsWith('.'))) return false;
        const t = String((f.frontmatter(x) || {}).type || '').toLowerCase();
        if (t === 'manuscript') return false;
        return extra.has(t) ? !!(opt && opt.wiki) : true;
      }).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
    },
    // What a replace would change: [{ file, text, matches }] for each note with at least one match. Nothing is written.
    // opt.also: other spellings to find too (each one the same way as find); a match that overlaps an earlier one is left out.
    async scan(folder, find, opt) {
      const re = rpRegex(find, opt), out = [];
      if (!re) return out;
      const res = [re, ...((opt && opt.also) || []).map((x) => rpRegex(x, opt)).filter(Boolean)];
      for (const x of api.files(folder, opt)) {
        const text = await f.read(x);
        let matches = rpFind(text, re);
        if (res.length > 1) {
          const all = res.flatMap((r) => rpFind(text, r)).sort((a, b) => a.from - b.from || b.to - a.to);
          matches = []; for (const mt of all) if (!matches.length || mt.from >= matches[matches.length - 1].to) matches.push(mt);
        }
        if (matches.length) out.push({ file: x, text, matches });
      }
      return out;
    },
    // For "Check wiki spellings": every wiki name or alias that the book (chapters only) also spells a little differently.
    // [{ file, name, kind: 'name' | 'alias', exact, near: [{ text, n }] }]. Other entries' names are never counted as a close spelling.
    async spellCheck(folder) {
      const entries = api.wikiEntries(folder), texts = [];
      for (const x of api.files(folder, {})) texts.push(await f.read(x));
      const every = entries.flatMap((e) => [e.file.basename, ...e.aliases]), out = [];
      for (const e of entries) {
        for (const [kind, name] of [['name', e.file.basename], ...e.aliases.map((a) => ['alias', a])]) {
          if (!rpNearOk(name)) continue;
          const counts = new Map(); texts.forEach((t) => rpNear(t, name, counts));
          const near = rpNearList(counts, every);
          if (!near.length) continue;
          const re = rpRegex(name, { wholeWord: true });
          out.push({ file: e.file, name, kind, exact: texts.reduce((s, t) => s + rpFind(t, re).length, 0), near });
        }
      }
      return out;
    },
    // Close spellings of a name in the book (chapters only): [{ text, n }], leaving out the spellings in without.
    async nearScan(folder, name, without) {
      const counts = new Map();
      if (!rpNearOk(name)) return [];
      for (const x of api.files(folder, {})) rpNear(await f.read(x), name, counts);
      return rpNearList(counts, [name, ...(without || [])]);
    },
    // The wiki entries the project sees, shared ones too: [{ file, aliases }].
    wikiEntries(folder) {
      const entries = [];
      for (const { file: x } of host.sw.entries(folder.path)) {
        const fm = f.frontmatter(x) || {};
        let al = fm.aliases || fm.alias || [];
        if (typeof al === 'string') al = al.split(',');
        entries.push({ file: x, aliases: al.map((y) => String(y).trim()).filter(Boolean) });
      }
      return entries;
    },
    // The project's wiki entries whose file name or alias is the text being replaced.
    wikiFind(folder, find, matchCase) { return rpWikiHits(api.wikiEntries(folder), find, matchCase); },
    // Why this wiki entry cannot be renamed to the new text ('' if it can).
    wikiProblem(hit, replacement) {
      const why = rpWikiNameProblem(replacement);
      if (why || hit.kind !== 'name') return why;
      const name = rpWikiTarget(hit, replacement);
      if (!name) return 'the new name would be empty';
      const ex = f.get(f.normalizePath(hit.file.parent.path + '/' + name + '.md'));
      return ex && ex !== hit.file ? 'a note called “' + name + '” is already there' : '';
    },
    // Replace the given matches ([{ file, text, matches }], as from scan). A note changed since the scan is left alone and listed in skipped.
    // wiki (optional): entries from wikiFind to rename too. A name is changed with Obsidian's own rename, so [[links]] to it follow; an alias is changed in the entry's properties.
    // Returns { rec, skipped }; rec is what undo needs, and is also kept as the last replace for the undo command.
    async replace(plan, replacement, find, wiki) {
      const changes = [], skipped = [], renames = [], aliases = [];
      for (const it of plan) {
        if (!it.matches.length) continue;
        let after = null;
        await f.process(it.file, (cur) => { if (cur !== it.text) return cur; after = rpApply(cur, it.matches, replacement); return after; });
        if (after === null) skipped.push(it.file.path);
        else changes.push({ path: it.file.path, before: it.text, after, n: it.matches.length });
      }
      const to = String(replacement).trim();
      // Aliases first: the change to the entry's text is undone like any other.
      for (const h of (wiki || []).filter((x) => x.kind === 'alias')) {
        const before = await f.read(h.file);
        await f.processFrontMatter(h.file, (fm) => {
          const key = fm.aliases !== undefined ? 'aliases' : 'alias';
          const list = typeof fm[key] === 'string' ? fm[key].split(',').map((x) => x.trim()) : (fm[key] || []).slice();
          fm[key] = list.map((a) => (String(a).trim() === h.alias ? to : a));
        });
        const after = await f.read(h.file), ch = changes.find((c) => c.path === h.file.path);
        if (ch) ch.after = after; else changes.push({ path: h.file.path, before, after, n: 0 });
        aliases.push({ entry: h.file.basename, from: h.alias, to });
      }
      for (const h of (wiki || []).filter((x) => x.kind === 'name')) {
        if (api.wikiProblem(h, replacement)) continue;
        const from = h.file.path, dest = f.normalizePath(h.file.parent.path + '/' + rpWikiTarget(h, replacement) + '.md');
        if (dest === from) continue;
        api.ownRename(dest);
        await f.move(h.file, dest);
        renames.push({ from, to: dest });
        for (const c of changes) if (c.path === from) c.path = dest;
      }
      // Renaming updates [[links]] in other notes, so what "after" looks like is read again.
      if (renames.length) for (const c of changes) { const x = f.get(c.path); if (isFile(x)) c.after = await f.read(x); }
      const rec = { find: find || '', replacement, changes, renames, aliases, n: changes.reduce((s, c) => s + c.n, 0) };
      if (changes.length || renames.length) last = rec;
      return { rec, skipped };
    },
    // Put every note a replace changed back as it was, then give renamed wiki entries their old names back (their [[links]] follow).
    // A note edited since then is left as it is and listed in kept.
    async undo(rec) {
      const restored = [], kept = [];
      for (const ch of rec.changes) {
        const x = f.get(ch.path);
        let ok = false;
        if (isFile(x)) await f.process(x, (cur) => { const b = rpRestore(cur, ch); if (b === null) return cur; ok = true; return b; });
        (ok ? restored : kept).push(ch.path);
      }
      for (const r of (rec.renames || []).slice().reverse()) {
        const x = f.get(r.to);
        if (isFile(x) && !f.get(r.from)) { api.ownRename(r.from); await f.move(x, r.from); }
        else kept.push(r.to);
      }
      if (last === rec) last = null;
      return { restored, kept };
    },
    notice(res) {
      const { rec, skipped } = res, files = rec.changes.filter((c) => c.n).length, any = rec.changes.length || (rec.renames || []).length;
      const frag = activeDocument.createDocumentFragment(), box = frag.createDiv({ cls: 'wr-rp-notice' });
      box.createDiv({ text: files ? 'Replaced ' + rec.n + (rec.n === 1 ? ' match' : ' matches') + ' in ' + files + (files === 1 ? ' note.' : ' notes.') : any ? '' : 'Nothing was replaced.' });
      for (const r of rec.renames || []) box.createDiv({ text: 'Renamed the wiki entry “' + base(r.from) + '” to “' + base(r.to) + '”.' });
      for (const a of rec.aliases || []) box.createDiv({ text: 'Changed the alias “' + a.from + '” to “' + a.to + '” in “' + a.entry + '”.' });
      if (skipped.length) box.createDiv({ text: 'Not changed, because they were edited after the preview: ' + skipped.map(base).join(', ') + '.' });
      let note = null;
      if (any) box.createEl('button', { text: 'Undo' }).addEventListener('click', (e) => { e.stopPropagation(); if (note) note.hide(); api.undoNow(rec); });
      note = host.ui.notice(frag, any ? 20000 : 8000);
    },
    async undoNow(rec) {
      rec = rec || last;
      if (!rec) { host.ui.notice('There is no replace to undo.'); return; }
      const { restored, kept } = await api.undo(rec);
      let msg = 'Undone: ' + restored.length + (restored.length === 1 ? ' note' : ' notes') + ' put back as they were.';
      const rn = (rec.renames || []).filter((r) => !kept.includes(r.to)).length;
      if (rn) msg += rn === 1 ? ' The wiki entry has its old name again.' : ' The wiki entries have their old names again.';
      if (kept.length) msg += ' Left as they are, because they were edited after the replace: ' + kept.map(base).join(', ') + '.';
      host.ui.notice(msg, kept.length ? 15000 : 6000);
    },
    // ---- After a wiki entry is renamed: offer to update the mentions of its old name in the book ----
    // Replace in project renames entries itself (and undo renames them back); those renames are noted here so they do not ask again.
    ownRename: (path) => { own.add(path); },
    // Any rename in Obsidian (the Wiki view, the file list, a note's title). Waits a moment, so Obsidian has finished updating [[links]].
    // Renamed twice in that moment ("Rose" to "Lily" to "Iris"): one question, about the first name.
    onRename(x, oldPath) {
      if (!isFile(x) || x.extension !== 'md') return;
      if (own.delete(x.path)) return;
      const prev = pending.get(oldPath), origin = prev ? prev.origin : oldPath, path = x.path;
      if (prev) { window.clearTimeout(prev.timer); pending.delete(oldPath); }
      if (!rpRenamed(origin, path)) return;
      const timer = window.setTimeout(() => {
        pending.delete(path);
        api.renameCheck(x, origin, path).then((ask) => { if (ask) renameMentionsDialog(host, ask); })
          .catch((e) => console.error('Writer’s Den rename mentions', e));
      }, 800);
      pending.set(path, { origin, timer });
    },
    // What to ask after a rename: { folder, find, replace, matchCase, n, files, near }, or null when there is nothing to ask:
    // not a wiki entry, only moved to another folder, not inside a project, renamed again since, or the old name is not in the book,
    // not even in a close spelling (near: [{ text, n }], see rpNear).
    // Only the old file name is looked for (whole word); mentions by an alias stay as they are. Match case is on when the
    // name also appears in lower case in the book ("Rose" the person and "a rose").
    // path: where the rename put the note; if it has moved again since, there is nothing to ask (the later rename asks).
    async renameCheck(x, oldPath, path) {
      const names = rpRenamed(oldPath, x.path);
      if (!names || (path && x.path !== path) || f.get(x.path) !== x) return null;
      const fm = f.frontmatter(x);
      if (!fm || fm.type !== 'wiki') return null;
      const shared = host.sw.ofPath(x.path), users = shared ? host.sw.projects(shared) : [];
      const folder = !shared ? host.project.folderOf(x) : users.length === 1 ? f.get(users[0].path) : users.length ? { name: 'the ' + users.length + ' projects that share this wiki', path: '', folders: users.map((p) => p.path) } : null;
      if (!folder) return null;
      const loose = await api.scan(folder, names.from, { wholeWord: true });
      const matchCase = rpCaseMatters(names.from, loose.flatMap((it) => it.matches.map((m) => m.text)));
      const plan = matchCase ? await api.scan(folder, names.from, { wholeWord: true, matchCase: true }) : loose;
      const n = plan.reduce((s, it) => s + it.matches.length, 0);
      // Close spellings of the old name ("Ebenezer" when the entry was "Ebinezer"), but not the new name itself.
      const near = await api.nearScan(folder, names.from, [names.to]);
      return n || near.length ? { folder, find: names.from, replace: names.to, matchCase, n, files: plan.length, near } : null;
    },
  };
  return api;
}

module.exports = { createReplace, replaceDialog };
