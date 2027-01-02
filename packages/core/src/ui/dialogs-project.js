'use strict';
// The project and file dialogs, built in the core: New file, New Project, Compile / export, "Move chapters into a folder"
// and "Add to this canvas". Moved out of src/plugin.js (phase 4 of the shared core split): each asks the Host for its window
// (host.ui.dialog) and for everything else it needs. Nothing looks or works differently.
const { wordsFor } = require('../logic/script-words');
const { firstDir, langOf } = require('../logic/direction');
const { NAMES, nameList, sectionNames } = require('../logic/names');
const { KINDS, ACADEMIC_TEMPLATES, SCRIPT_KINDS, scriptKindOf } = require('../logic/project');
const { CITE_STYLES } = require('../logic/cite');
const { EX_FORMATS } = require('../logic/export');
const { leftOutList } = require('./export-pictures');
const { scriptLength, fmtPages, fmtLength } = require('../logic/script-compile');
const { FLAGS } = require('../logic/organizer');
const { tlEndProblem } = require('../logic/timeline');
const { wkKey } = require('../logic/wiki');
const { tlDateBoxes } = require('./timeline-widgets');
const { sourcesDialog } = require('./dialogs-cite');

// A message under a dialog: a warning stands out (red, bold, boxed); an ordinary message ('Working…') does not.
const warn = (el, text) => { el.setText(text); el.addClass('is-warn'); };
const say = (el, text) => { el.setText(text); el.removeClass('is-warn'); };
const later = (el, fn, ms) => el.ownerDocument.defaultView.setTimeout(fn, ms || 0);

// New file: choose a kind, name it, add a description and tags. Kinds other than "Text" get a frontmatter type.
// opts (for wiki entries): { cats: [[key, label]], cat: the one chosen to start with, where(key, wiki): the folder path an entry of that category goes in,
// wikis: [[id, label]] when the project uses shared wikis ('' is its own), wiki: the one chosen to start with, noDate: no timeline to date an event on }
function newFileDialog(host, folder, onCreate, kind0, locked0, opts) {
  host.ui.dialog({
    build(c, ctl) {
      let kind = kind0 || 'text';
      const locked = !!locked0, o = opts || null;
      const kdef = KINDS.find((x) => x[0] === kind);
      c.createEl('h3', { text: locked && kdef ? 'New ' + (kind === 'text' ? 'chapter' : kdef[1].toLowerCase()) : 'New file' });
      let showCat = null;
      const kinds = locked ? null : c.createDiv({ cls: 'wr-sh-kinds' });
      const draw = () => {
        if (!kinds) return;
        kinds.empty();
        for (const [k, label, icon] of KINDS) {
          const b = kinds.createDiv({ cls: 'wr-sh-kind' + (kind === k ? ' is-active' : '') });
          host.ui.icon(b.createDiv({ cls: 'wr-sh-kind-icon' }), icon);
          b.createDiv({ text: label });
          b.addEventListener('click', () => { kind = k; draw(); if (showCat) showCat(); });
        }
      };
      draw();
      const where = c.createDiv({ cls: 'wr-np-hint', text: 'Creating in: ' + (folder.path === '/' ? 'Main' : folder.path) });
      let wikiSel = null, catSel = null, catNew = null, dateBoxes = null, endBoxes = null, dateWrap = null;
      const chosen = () => (catSel ? (catSel.value === '__new__' ? wkKey(catNew.value) : catSel.value) : '');
      if (o && o.cats) {
        const catWrap = c.createDiv();
        showCat = () => catWrap.toggleClass('wr-hidden', kind !== 'wiki');
        if (o.wikis) {
          catWrap.createDiv({ cls: 'wr-np-hint', text: 'Belongs to' });
          wikiSel = catWrap.createEl('select', { cls: 'wr-sh-name', attr: { 'aria-label': 'Which wiki it belongs to' } });
          for (const [k, l] of o.wikis) { const op = wikiSel.createEl('option', { text: l, value: k }); if (k === (o.wiki || '')) op.selected = true; }
          wikiSel.value = o.wiki || '';
        }
        catWrap.createDiv({ cls: 'wr-np-hint', text: 'Category' });
        catSel = catWrap.createEl('select', { cls: 'wr-sh-name', attr: { 'aria-label': 'Category' } });
        for (const [k, l] of [['', 'None']].concat(o.cats, [['__new__', 'New category…']])) { const op = catSel.createEl('option', { text: l, value: k }); if (k === (o.cat || '')) op.selected = true; }
        catNew = catWrap.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', placeholder: 'Name of the new category', dir: 'auto' } });
        // an event has a date (all of it optional); it goes to the project's timeline, which the note is linked to
        dateWrap = catWrap.createDiv({ cls: 'wr-date-wrap' });
        dateWrap.createDiv({ cls: 'wr-np-hint', text: 'Date (optional)' });
        dateBoxes = tlDateBoxes(dateWrap, null, () => { if (endBoxes) endBoxes.recheck(); });
        // an event that lasts a while ("works in Singapore, March 2022 to June 2022") also has an end; the timeline draws it as a bar
        dateWrap.createDiv({ cls: 'wr-np-hint', text: 'Ends (optional, for an event that lasts a while)' });
        endBoxes = tlDateBoxes(dateWrap, null, null, false, { end: true, check: (end) => tlEndProblem(dateBoxes.date(), end) });
        const sync = () => { catNew.toggleClass('wr-hidden', catSel.value !== '__new__'); dateWrap.toggleClass('wr-hidden', chosen() !== 'event' || !!o.noDate); if (o.where) where.setText('Creating in: ' + o.where(chosen(), wikiSel ? wikiSel.value : '')); };
        if (wikiSel) wikiSel.addEventListener('change', sync);
        catSel.addEventListener('change', sync); catNew.addEventListener('input', sync); sync(); showCat();
      }
      const name = c.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', placeholder: 'Name', dir: 'auto' } });
      const desc = c.createEl('textarea', { cls: 'wr-sh-name wr-sh-desc', attr: { rows: '4', maxlength: '200', placeholder: 'Description (optional)', dir: 'auto' } });
      const count = c.createDiv({ cls: 'wr-np-hint wr-sh-desc-count', text: '0 / 200' });
      desc.addEventListener('input', () => count.setText(desc.value.length + ' / 200'));
      const tags = c.createEl('input', { cls: 'wr-sh-name', attr: { type: 'text', placeholder: 'Tags, separated by commas (optional)', dir: 'auto' } });
      const row = c.createDiv({ cls: 'wr-np-modal-row' });
      row.createEl('span', { cls: 'wr-np-hint', text: 'Enter to create (Cmd/Ctrl+Enter in the description)' });
      const b = row.createEl('button', { text: 'Create', cls: 'mod-cta' });
      const go = () => {
        const n = name.value.trim();
        if (!n) { name.focus(); return; }
        const cat = kind === 'wiki' ? chosen() : '', isEvent = cat === 'event' && dateBoxes && !(o && o.noDate);
        if (isEvent && dateBoxes.problem()) { host.ui.notice('Check the date: ' + dateBoxes.problem() + '.'); dateBoxes.els[0].focus(); return; }
        if (isEvent && endBoxes.problem()) { host.ui.notice('Check the end date: ' + endBoxes.problem() + '.'); endBoxes.els[0].focus(); return; }
        ctl.close();
        onCreate(Object.assign({ kind, cat, date: isEvent ? dateBoxes.date() : undefined, end: isEvent ? endBoxes.date() || undefined : undefined, name: n, desc: desc.value.trim(), tags: tags.value.split(/[,\s]+/).map((x) => x.replace(/^#/, '').trim()).filter(Boolean) }, wikiSel ? { wiki: wikiSel.value } : {}));
      };
      b.addEventListener('click', go);
      for (const i of [name, desc, tags].concat(dateBoxes ? [dateBoxes.els[0], dateBoxes.els[2], endBoxes.els[0], endBoxes.els[2]] : [])) i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (i !== desc || e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } });
      later(c, () => name.focus());
    },
  });
}

// New Project: a name, where it goes, and how it starts.
function newProjectDialog(host) {
  host.ui.dialog({
    title: 'New Project',
    build(c, ctl) {
      const s = host.settings.get();
      c.addClass('wr-ex');
      c.addClass('wr-ex-new');
      const row = (l) => { const r = c.createDiv({ cls: 'wr-ex-row' }); r.createSpan({ cls: 'wr-ex-lab', text: l }); return r; };
      const name = row('Name').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto', placeholder: 'My Book' } });
      const loc = row('Location').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', placeholder: '(vault root)' } });
      host.ui.folderSuggest(loc);
      loc.value = s.projectFolder || '';
      const sel = (l, opts) => { const x = row(l).createEl('select', { cls: 'dropdown' }); for (const [v, t] of opts) x.createEl('option', { value: v, text: t }); return x; };
      const kind = sel('Kind', [['book', 'Book or story'], ['academic', 'Academic paper (with citations)'], ['nonfiction', 'Non-fiction or academic book (with citations)'], ['screenplay', 'Screenplay (Fountain, one file per scene)'], ['stageplay', 'Stage play (one file per scene)'], ['comic', 'Comic script (one file per page)']]);
      // The starting names, in any language: a ready-made set to begin from, then the names themselves, which the writer can change.
      // What was changed is remembered per language (settings.newNames) and offered again next time.
      const mem = s.newNames || (s.newNames = {});
      const lang = sel('Names in', Object.keys(NAMES).map((k) => [k, NAMES[k].label]));
      lang.value = NAMES[mem.lang] ? mem.lang : 'en';
      const dirSel = sel('Text direction', [['auto', 'Automatic (each paragraph by its own letters)'], ['ltr', 'Always left to right'], ['rtl', 'Always right to left']]);
      dirSel.value = ['ltr', 'rtl'].includes(mem.dir) ? mem.dir : 'auto';
      const structure = sel('Structure', [['chapters', 'Chapters'], ['acts', 'Three acts, with chapters'], ['blank', 'Blank (one chapter)']]);
      const template = sel('Sections', Object.keys(ACADEMIC_TEMPLATES).map((k) => [k, ACADEMIC_TEMPLATES[k].label]));
      const style = sel('Reference style', CITE_STYLES.map(([id, n]) => [id, n]).concat([['other', 'Another style…']]));
      style.value = CITE_STYLES.some(([id]) => id === s.cite.style) ? s.cite.style : 'apa';
      const styleId = row('Style ID').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', placeholder: 'from zotero.org/styles, e.g. american-political-science-association' } });
      // Sources are shared by the whole vault: show where they come from, and let the writer change that.
      const srcRow = row('Sources');
      const srcText = srcRow.createSpan({ cls: 'setting-item-description' });
      const srcShow = () => { const cf = host.cite.config(); srcText.setText((cf.source !== 'file' ? 'Zotero: ' + cf.zotero : '') + (cf.source === 'both' ? ' · ' : '') + (cf.source !== 'zotero' ? 'reference file: ' + (cf.file ? cf.fileCount : 'none chosen') : '') + '  '); };
      srcShow();
      srcRow.createEl('button', { text: 'Sources…' }).addEventListener('click', () => sourcesDialog(host, srcShow));
      const word = row('Chapter name').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto' } });
      const acts = row('Act names').createEl('textarea', { cls: 'wr-ex-in wr-ex-names', attr: { rows: '3', dir: 'auto' } });
      const secs = row('Section names').createEl('textarea', { cls: 'wr-ex-in wr-ex-names', attr: { rows: '7', dir: 'auto' } });
      // the ready-made names for what is chosen now, and the writer's own where there are some
      const std = () => { const n = NAMES[lang.value]; return { word: SCRIPT_KINDS[kind.value] ? wordsFor(lang.value).names[SCRIPT_KINDS[kind.value].unit][0] : n.chapter, acts: n.acts.join('\n'), secs: sectionNames(ACADEMIC_TEMPLATES[template.value].keys, lang.value).join('\n') }; };
      const keyOf = { word: () => 'word:' + (kind.value === 'screenplay' ? 'script:' : SCRIPT_KINDS[kind.value] ? kind.value + ':' : '') + lang.value, acts: () => 'acts:' + lang.value, secs: () => 'secs:' + template.value + ':' + lang.value };
      const boxes = { word, acts, secs };
      const fill = () => { const d = std(); for (const k of Object.keys(boxes)) boxes[k].value = (mem.own || {})[keyOf[k]()] || d[k]; };
      let langPicked = false;
      fill();
      lang.addEventListener('change', () => { langPicked = true; fill(); });
      template.addEventListener('change', fill);
      const edited = () => { const d = std(); return Object.keys(boxes).some((k) => boxes[k].value !== ((mem.own || {})[keyOf[k]()] || d[k])); };
      // A project name in Hebrew, Arabic, ... picks that language's names, until the writer picks one or edits a name.
      name.addEventListener('input', () => {
        if (langPicked || firstDir(name.value) !== 'rtl' || edited()) return;
        const l = langOf(name.value, lang.value);
        if (NAMES[l] && l !== lang.value) { lang.value = l; fill(); }
      });
      const count = row('Planned chapters').createEl('input', { cls: 'wr-ex-in', attr: { type: 'number', min: '1', max: '60' } });
      count.value = '';
      count.placeholder = 'none (optional)';
      const target = row('Target words').createEl('input', { cls: 'wr-ex-in', attr: { type: 'number', min: '0', step: '1000', placeholder: 'optional, e.g. 80000' } });
      structure.addEventListener('change', () => { count.disabled = structure.value === 'blank'; academicFields(); });
      const rowOf = (el) => el.closest('.wr-ex-row');
      let ex = null, ch1Label = null;
      const academicFields = () => {
        const ac = kind.value === 'academic', cites = ac || kind.value === 'nonfiction';
        for (const el of [structure, count, word]) rowOf(el).toggle(!ac);
        rowOf(acts).toggle(!ac && structure.value === 'acts');
        for (const el of [template, secs]) rowOf(el).toggle(ac);
        rowOf(style).toggle(cites);
        srcRow.toggle(cites);
        rowOf(styleId).toggle(cites && style.value === 'other');
        if (ex && ex.wiki) rowOf(ex.wiki).toggle(!ac);
        if (ch1Label) ch1Label.setText(ac ? ' Open the manuscript when it is ready' : SCRIPT_KINDS[kind.value] ? ' Create the first ' + SCRIPT_KINDS[kind.value].unit + ' now and open it' : ' Create the first chapter now and open it');
        name.placeholder = ac ? 'My Paper' : 'My Book';
        const su = SCRIPT_KINDS[kind.value] ? SCRIPT_KINDS[kind.value].unit : '';
        rowOf(word).querySelector('.wr-ex-lab').setText(su === 'page' ? 'Page name' : su ? 'Scene name' : 'Chapter name');
        rowOf(count).querySelector('.wr-ex-lab').setText(su === 'page' ? 'Planned pages' : su ? 'Planned scenes' : 'Planned chapters');
      };
      kind.addEventListener('change', () => { fill(); academicFields(); });
      style.addEventListener('change', academicFields);
      const chk = (l, on) => { const r = c.createDiv({ cls: 'wr-ex-row' }); const lb = r.createEl('label'); const i = lb.createEl('input', { attr: { type: 'checkbox' } }); i.checked = !!on; lb.createSpan({ text: ' ' + l }); return i; };
      c.createDiv({ cls: 'wr-ex-status', text: 'Extras' });
      ex = {
        wiki: chk('Wiki starter page (rename it to your main character)', false),
      };
      const ch1 = chk('Create the first chapter now and open it', false);
      ch1Label = ch1.parentElement.querySelector('span');
      academicFields();
      const den = chk('Turn the Den on in the first chapter', true);
      c.createDiv({ cls: 'wr-ex-status', text: 'The project is a new folder inside the location. Start typing to pick an existing folder, or enter a new path (it will be created). Chapters go in a folder of their own inside it, so working notes at the top never mix with them. Planned chapters appear in the Outline. The names above are only a start: change them here (one per line), in any language, or rename the files later. Changes are remembered for the next project; empty a box to get the ready-made names back. Chapter files that are not in the outline are listed there, with a button to add them.' });
      const foot = c.createDiv({ cls: 'wr-ex-foot' });
      const status = foot.createSpan({ cls: 'wr-ex-status' });
      const cancel = foot.createEl('button', { text: 'Cancel' }), go = foot.createEl('button', { text: 'Create', cls: 'mod-cta' });
      cancel.addEventListener('click', () => ctl.close());
      const remember = () => {
        const d = std(), own = Object.assign({}, mem.own);
        const shown = kind.value === 'academic' ? ['secs'] : structure.value === 'acts' ? ['word', 'acts'] : ['word'];
        for (const k of shown) { const v = boxes[k].value.trim(); if (v && v !== d[k]) own[keyOf[k]()] = v; else delete own[keyOf[k]()]; }
        Object.assign(mem, { lang: lang.value, dir: dirSel.value, own });
        void host.settings.save();
      };
      const run = async () => {
        const n = name.value.trim();
        if (!n) { warn(status, 'Give the project a name.'); return; }
        if (/[\\/:*?"<>|]/.test(n)) { host.ui.notice('That name has a character that is not allowed in a file name.'); warn(status, 'The name cannot contain \\ / : * ? " < > |'); return; }
        go.disabled = true;
        const o = {
          name: n, location: loc.value, lang: lang.value, dir: dirSel.value, chapterWord: word.value.trim(), actNames: acts.value.split('\n').map((x) => x.trim()).filter(Boolean), sections: nameList(secs.value), structure: structure.value,
          count: parseInt(count.value, 10) || 0, target: parseInt(target.value, 10) || 0, den: den.checked, chapter1: ch1.checked,
          extras: { wiki: ex.wiki.checked },
          kind: kind.value, template: template.value, style: style.value === 'other' ? styleId.value.trim() : style.value,
        };
        if ((o.kind === 'academic' || o.kind === 'nonfiction') && !o.style) { warn(status, 'Type a style ID, or pick a style from the list.'); go.disabled = false; return; }
        try { const ok = await host.project.create(o); if (ok) { remember(); ctl.close(); } else go.disabled = false; }
        catch (e) { console.error(e); warn(status, 'Failed: ' + (e && e.message ? e.message : e)); go.disabled = false; }
      };
      go.addEventListener('click', run);
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
      later(c, () => name.focus(), 30);
    },
  });
}

// Compile / export: the title, author, format, what to include, and which chapters.
function compileDialog(host, folder, chapters) {
  host.ui.dialog({
    title: 'Compile / export',
    build(c, ctl) {
      const s = host.settings.get();
      const sel = new Set(chapters.map((ch) => ch.file.path));
      const pfile = host.files.get(host.files.normalizePath(folder.path + '/_project.md'));
      const sk = pfile && !pfile.children ? scriptKindOf(host.files.frontmatter(pfile)) : null, script = !!sk, screenplay = !!sk && sk.mode === 'screenplay';   // a script: scenes (or pages), one file
      const unit = sk ? sk.unit : 'chapter';
      const FORMATS = script && !screenplay ? { pdf: 'PDF (script layout)', docx: 'Word (.docx, script layout)', txt: 'Plain text (.txt)' } : script ? { pdf: 'PDF (screenplay layout)', docx: 'Word (.docx, screenplay layout)', fdx: 'Final Draft (.fdx)', fountain: 'Fountain script (.fountain)' } : EX_FORMATS;
      c.addClass('wr-ex');
      const field = (label) => { const r = c.createDiv({ cls: 'wr-ex-row' }); r.createSpan({ cls: 'wr-ex-lab', text: label }); return r; };
      const t = field('Title').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto' } }); t.value = folder.name;
      const a = field('Author').createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto' } }); a.value = s.exportAuthor || '';
      a.addEventListener('change', async () => { s.exportAuthor = a.value.trim(); await host.settings.save(); });
      const f = field('Format').createEl('select', { cls: 'dropdown' });
      for (const [k, l] of Object.entries(FORMATS)) f.createEl('option', { text: l, attr: { value: k } });
      f.value = script ? (FORMATS[s.exportScriptFormat] ? s.exportScriptFormat : 'pdf') : (FORMATS[s.exportFormat] ? s.exportFormat : 'docx');
      f.addEventListener('change', async () => { if (script) s.exportScriptFormat = f.value; else s.exportFormat = f.value; await host.settings.save(); });
      let paperSel = null;
      if (script) {
        paperSel = field('Paper').createEl('select', { cls: 'dropdown' });
        paperSel.createEl('option', { text: 'US Letter', attr: { value: 'letter' } }); paperSel.createEl('option', { text: 'A4', attr: { value: 'a4' } });
        paperSel.value = s.exportPaper === 'a4' ? 'a4' : 'letter';
        paperSel.addEventListener('change', async () => { s.exportPaper = paperSel.value; await host.settings.save(); });
      }
      let list = null, count = null;
      const drawList = () => {
        list.empty();
        let n = 0;
        for (const ch of chapters) {
          const skipped = s.exportSkipDrafts && ch.flag === 'draft';
          const on = sel.has(ch.file.path) && !skipped; if (on) n++;
          const row = list.createEl('label', { cls: 'wr-ex-item' + (skipped ? ' is-skipped' : '') });
          const i = row.createEl('input', { attr: { type: 'checkbox' } }); i.checked = on; i.disabled = !!skipped;
          i.addEventListener('change', () => { if (i.checked) sel.add(ch.file.path); else sel.delete(ch.file.path); drawList(); });
          row.createSpan({ cls: 'wr-ex-name', text: ch.name, attr: { dir: 'auto' } });
          if (FLAGS[ch.flag]) row.createSpan({ cls: 'wr-ex-flag', text: FLAGS[ch.flag].label });
          row.createSpan({ cls: 'wr-ex-words', text: script ? (ch.pages || '') : ch.words.toLocaleString() + ' words' });
        }
        count.setText(n + ' of ' + chapters.length + ' ' + unit + 's');
      };
      const chk = (label, key, onChange) => {
        const l = c.createEl('label', { cls: 'wr-ex-chk' });
        const i = l.createEl('input', { attr: { type: 'checkbox' } }); i.checked = !!s[key];
        l.createSpan({ text: label });
        i.addEventListener('change', async () => { s[key] = i.checked; await host.settings.save(); if (onChange) onChange(); });
      };
      chk('Title page', 'exportTitlePage');
      if (screenplay) chk('Scene numbers (in the margins of the PDF and Word file, as #1# in Fountain)', 'exportSceneNumbers');
      else chk('Page numbers (Word and PDF)', 'exportPageNumbers');
      // Page breaks: on for books, off for an academic paper; what the writer chooses is kept with the project.
      const project = pfile && !pfile.children ? pfile : null, pfm = (project && host.files.frontmatter(project)) || {};
      let pageBreaks = typeof pfm['page-breaks'] === 'boolean' ? pfm['page-breaks'] : pfm.kind !== 'academic';
      if (!script) {
        const l = c.createEl('label', { cls: 'wr-ex-chk' });
        const i = l.createEl('input', { attr: { type: 'checkbox' } }); i.checked = pageBreaks;
        l.createSpan({ text: 'Start each ' + (pfm.kind === 'academic' ? 'section' : 'chapter') + ' on a new page (Word and PDF)' });
        i.addEventListener('change', async () => { pageBreaks = i.checked; if (project) await host.files.processFrontMatter(project, (fm) => { fm['page-breaks'] = i.checked; }); });
      }
      chk('Skip ' + unit + 's flagged Draft', 'exportSkipDrafts', () => drawList());
      if (!script) {
        chk('Add my comments (as notes at the end of each chapter)', 'exportComments');
        chk('Add my tasks (as notes at the end of each chapter, plus open Notepad tasks)', 'exportTasks');
      }

      const head = c.createDiv({ cls: 'wr-ex-head' });
      count = head.createSpan({ cls: 'wr-ex-count' });
      const all = head.createEl('button', { text: 'All' }), none = head.createEl('button', { text: 'None' });
      all.addEventListener('click', () => { chapters.forEach((ch) => sel.add(ch.file.path)); drawList(); });
      none.addEventListener('click', () => { sel.clear(); drawList(); });
      list = c.createDiv({ cls: 'wr-ex-list' });
      if (script) Promise.all(chapters.map(async (ch) => { try { const L = scriptLength(await host.files.cachedRead(ch.file), sk.mode); ch.pages = sk.mode === 'comic' ? fmtLength(L, 'comic') : fmtPages(L.pages); } catch { /* none */ } })).then(drawList);
      drawList();

      const foot = c.createDiv({ cls: 'wr-ex-foot' });
      const status = foot.createSpan({ cls: 'wr-ex-status' });
      const cancel = foot.createEl('button', { text: 'Cancel' });
      const go = foot.createEl('button', { text: 'Export', cls: 'mod-cta' });
      cancel.addEventListener('click', () => ctl.close());
      // The book is written, but there is something to know. It is said in this window, and the file manager is not opened by
      // itself: it would cover the message.
      const told = (out) => {
        const left = leftOutList(out.left || []);
        c.empty(); ctl.setTitle(left.length ? 'Exported, with something left out' : 'Exported');
        c.createEl('p', { text: out.note || 'Exported to ' + out.path + '.', attr: { dir: 'auto' } });
        if (left.length) {
          c.createEl('p', { text: 'Not in the exported book:' });
          const ul = c.createEl('ul', { cls: 'wr-ex-left' });
          for (const t of left) ul.createEl('li', { text: t, attr: { dir: 'auto' } });
        }
        const f2 = c.createDiv({ cls: 'wr-ex-foot' });
        f2.createSpan({ cls: 'wr-ex-status' });
        f2.createEl('button', { text: 'Show the file' }).addEventListener('click', () => { ctl.close(); host.workspace.showInFolder(out.path); });
        f2.createEl('button', { text: 'Done', cls: 'mod-cta' }).addEventListener('click', () => ctl.close());
      };
      go.addEventListener('click', async () => {
        const chosen = chapters.filter((ch) => sel.has(ch.file.path) && !(s.exportSkipDrafts && ch.flag === 'draft'));
        if (!chosen.length) { warn(status, 'Pick at least one ' + unit + '.'); return; }
        go.disabled = true; say(status, 'Working…');
        try {
          const out = await host.project.compile(folder, chosen, { title: t.value.trim() || folder.name, author: a.value.trim(), format: f.value, titlePage: !!s.exportTitlePage, sceneNumbers: screenplay && !!s.exportSceneNumbers, script, mode: sk ? sk.mode : '', paper: paperSel ? paperSel.value : '', pageNumbers: !!s.exportPageNumbers, pageBreaks, comments: !!s.exportComments, tasks: !!s.exportTasks });
          if (out.note || (out.left && out.left.length)) { told(out); return; }
          host.ui.notice('Exported ' + chosen.length + ' ' + unit + (chosen.length === 1 ? '' : 's') + ' to ' + out.path, 8000);
          ctl.close();
          host.workspace.showInFolder(out.path);
        } catch (e) { console.error(e); warn(status, 'Failed: ' + (e && e.message ? e.message : e)); go.disabled = false; }
      });
    },
  });
}

// Move the chapter notes at the top of a project into a folder of their own. done runs after the move.
function chapterMoveDialog(host, folder, done) {
  host.ui.dialog({
    title: 'Move chapters into a folder',
    build(c, ctl) {
      c.addClass('wr-ex');
      const plan = host.project.chapterMoveCandidates(folder);
      c.createEl('p', { text: 'Ticked notes move into the folder below. Links to them keep working, and nothing is deleted. Notes you leave unticked stay where they are, as working notes.' });
      const r = c.createDiv({ cls: 'wr-ex-row' });
      r.createSpan({ cls: 'wr-ex-lab', text: 'Folder' });
      const name = r.createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto' } });
      name.value = 'Chapters';
      const list = c.createDiv({ cls: 'wr-cc-list' });
      const boxes = [];
      for (const it of plan) {
        const row = list.createEl('label', { cls: 'wr-cc-row' });
        const box = row.createEl('input', { attr: { type: 'checkbox' } });
        box.checked = it.tick;
        row.createSpan({ text: ' ' + it.name.replace(/\.md$/i, '') + (it.tick ? '' : '  (not in the outline or manuscript)') }).setAttribute('dir', 'auto');
        boxes.push({ it, box });
      }
      const foot = c.createDiv({ cls: 'wr-cc-foot' });
      const status = foot.createSpan({ cls: 'wr-ex-status' });
      foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      const go = foot.createEl('button', { text: 'Move', cls: 'mod-cta' });
      go.addEventListener('click', async () => {
        const dir = name.value.trim();
        if (!dir || /[\\/:*?"<>|]/.test(dir) || dir.startsWith('_') || dir.startsWith('.')) { warn(status, 'Pick a plain folder name, for example Chapters.'); return; }
        const names = boxes.filter((b) => b.box.checked).map((b) => b.it.name);
        if (!names.length) { warn(status, 'Tick at least one chapter.'); return; }
        go.disabled = true;
        try {
          const res = await host.project.moveChaptersToFolder(folder, dir, names);
          host.ui.notice('Moved ' + res.moved + (res.moved === 1 ? ' chapter' : ' chapters') + ' into ' + dir + '.' + (res.skipped.length ? ' Left in place (a file with that name is already in ' + dir + '): ' + res.skipped.join(', ') + '.' : ''));
          ctl.close();
          if (done) done();
        } catch (e) { console.error(e); warn(status, 'Failed: ' + (e && e.message ? e.message : e)); go.disabled = false; }
      });
    },
  });
}

// Add chapters, outlines and so on to a canvas. groups: [{ label, items: [{ name, file, onCanvas }] }]
function canvasChaptersDialog(host, canvasFile, groups, onAdded) {
  host.ui.dialog({
    build(c, ctl) {
      const picked = new Set(), boxes = [];
      c.createEl('h3', { text: 'Add to this canvas' });
      const all = groups.flatMap((g) => g.items);
      const missing = all.filter((i) => !i.onCanvas);
      if (!missing.length) c.createEl('p', { text: 'Everything in this project is already on the canvas.' });
      const list = c.createDiv({ cls: 'wr-cc-list' });
      for (const g of groups) {
        list.createDiv({ cls: 'wr-cc-head', text: g.label });
        for (const it of g.items) {
          const row = list.createEl('label', { cls: 'wr-cc-row' + (it.onCanvas ? ' wr-cc-on' : '') });
          const box = row.createEl('input', { attr: { type: 'checkbox' } });
          box.checked = false; box.disabled = it.onCanvas;
          if (it.onCanvas) box.addClass('wr-cc-placeholder');   // keeps the text aligned, but nothing to tick
          row.createSpan({ text: ' ' + it.name + (it.onCanvas ? '  (already on the canvas)' : '') });
          box.addEventListener('change', () => { if (box.checked) picked.add(it.file.path); else picked.delete(it.file.path); });
          if (!it.onCanvas) boxes.push({ it, box });
        }
      }
      const run = async (paths) => {
        if (!paths.length) { host.ui.notice('Nothing to add.'); return; }
        const n = await host.project.addChaptersToCanvas(canvasFile, paths);
        host.ui.notice('Added ' + n + ' item' + (n === 1 ? '' : 's') + ' to the canvas.');
        ctl.close();
        if (onAdded) onAdded();
      };
      const foot = c.createDiv({ cls: 'wr-cc-foot' });
      const btn = (t, cb, cta) => foot.createEl('button', { text: t, cls: cta ? 'mod-cta' : '' }).addEventListener('click', cb);
      btn('Select all', () => { for (const { it, box } of boxes) if (!it.onCanvas) { box.checked = true; picked.add(it.file.path); } });
      btn('Deselect all', () => { for (const { it, box } of boxes) if (!it.onCanvas) { box.checked = false; picked.delete(it.file.path); } });
      btn('Add missing', () => run(missing.map((i) => i.file.path)));
      btn('Add selected', () => run([...picked]), true);
      btn('Cancel', () => ctl.close());
    },
  });
}

module.exports = { newFileDialog, newProjectDialog, compileDialog, chapterMoveDialog, canvasChaptersDialog };
