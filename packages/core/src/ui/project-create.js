'use strict';
// Making a new project, and the wiki's two services, in the core: the folders and notes of a new book or academic project,
// the template for a new wiki note, and linking a wiki event note to the project's timeline. Moved out of src/plugin.js
// (loader cleanup, part 2). The plugin keeps methods of the same names that call these and does the opening of the new
// project in a pane. Nothing looks or works differently.
const { wordsFor } = require('../logic/script-words');
const { CH_DIR_PROP, chDefaultName } = require('../logic/chapters');
const { ACADEMIC_TEMPLATES, SCRIPT_KINDS } = require('../logic/project');
const { DIR_PROP } = require('../logic/direction');
const { fileSafe, nameList, namesFor, sectionNames } = require('../logic/names');
const { CITE_STYLES } = require('../logic/cite');
const { tlAddEvent } = require('../logic/timeline');
const { wkKey, wkTemplateText, wkYamlValue } = require('../logic/wiki');

function createProjectCreate(host) {
  // The template for a new wiki note of this category (the user's own from the settings, or the built-in one).
  function wikiTemplate(cat) { return wkTemplateText(((host.settings.get().wiki || {}).templates || {})[wkKey(cat || '')]); }

  // project: the project whose timeline is meant. An entry in a shared wiki can be an event on several timelines, so there the
  // event is found by its note, and no timeline-id is written.
  async function wikiLinkEvent(f, o, project) {
    const shared = host.sw.ofPath(f.path), pf = shared ? (project ? { path: project } : null) : host.project.folderOf(f);
    if (!pf) return '';
    const fm = host.files.frontmatter(f);
    let id = shared ? '' : o.id || (fm && fm['timeline-id'] != null ? String(fm['timeline-id']) : ''), made = false;
    const ok = await host.timeline.edit(pf.path, (d) => {
      const ev = (id && d.events.find((e) => e.id === id)) || d.events.find((e) => e.note === f.path);
      if (ev) {
        if (id !== ev.id) { id = ev.id; made = true; }   // found by its note: the note gets its timeline-id back
        let ch = false;
        if (o.date !== undefined && JSON.stringify(ev.date) !== JSON.stringify(o.date)) { ev.date = o.date; ch = true; }
        if (o.end !== undefined && JSON.stringify(ev.end || null) !== JSON.stringify(o.end)) { if (o.end) ev.end = o.end; else delete ev.end; ch = true; }
        return ch;
      }
      const nev = tlAddEvent(d, { title: f.basename, date: o.date === undefined ? null : o.date });
      if (o.end) nev.end = o.end;
      nev.summary = o.summary || ''; nev.note = f.path; id = nev.id; made = true;
      return true;
    }, true);
    if (!ok) { host.ui.notice('“' + f.basename + '” could not be added to the timeline: its _timeline.json can’t be changed right now.'); return ''; }
    if (made && !shared) await host.files.processFrontMatter(f, (x) => { x['timeline-id'] = id; });
    return id;
  }

  // o.lang: the language of the starting names; o.dir: 'auto' (each text decides), 'ltr' or 'rtl'. o.chapterWord, o.actNames
  // and o.sections are the names as the writer left them in the window; without them the language's own are used.
  const props = (o, kind) => ['type: project'].concat(kind || [], 'title: "' + o.name.replace(/"/g, '\\"') + '"', 'language: ' + (o.lang || 'en'), DIR_PROP + ': ' + (o.dir === 'ltr' || o.dir === 'rtl' ? o.dir : 'auto'));
  async function createProject(o, open) {
    const v = host.files;
    const base = v.normalizePath((o.location || '').trim() || '/').replace(/^\/+|\/+$/g, '');
    const folder = base ? base + '/' + o.name : o.name;
    if (v.get(folder)) { host.ui.notice('"' + folder + '" already exists. Pick another name or location.'); return false; }
    let dir = '';
    for (const part of folder.split('/')) { dir = dir ? dir + '/' + part : part; if (!v.get(dir)) await v.createFolder(dir); }
    const sk = SCRIPT_KINDS[o.kind], script = !!sk, words = wordsFor(o.lang);
    const names = namesFor(o.lang), word = fileSafe(o.chapterWord) || (script ? words.names[sk.unit][0] : names.chapter);
    const actNames = names.acts.map((a, i) => String((o.actNames || [])[i] || '').trim() || a);
    const n = o.structure === 'blank' ? 0 : Math.max(0, Math.min(60, o.count || 0));
    const chap = (i) => word + ' ' + i;
    // Outline: planned chapters as ## [[links]]; only the first becomes a file now.
    const link = (i) => '## [[' + chap(i) + ']]';
    let body;
    if (o.structure === 'acts' && n >= 3) {
      const c1 = Math.max(1, Math.round(n / 4)), c2 = Math.max(1, Math.min(Math.round(n / 2), n - c1 - 1)), c3 = n - c1 - c2;
      const spans = [[1, c1], [c1 + 1, c1 + c2], [c1 + c2 + 1, c1 + c2 + c3]];
      body = spans.map(([a, b], k) => '# ' + actNames[k] + '\n\n' + Array.from({ length: b - a + 1 }, (_, j) => link(a + j)).join('\n\n')).join('\n\n');
    } else body = Array.from({ length: n }, (_, i) => link(i + 1)).join('\n\n');
    const today = new Date().toISOString().slice(0, 10);
    if (o.kind === 'academic') return createAcademicProject(o, folder, base, today, open);
    const pfm = props(o, script || o.kind === 'nonfiction' ? 'kind: ' + o.kind : null);
    if (o.kind === 'nonfiction') pfm.push('citation-style: ' + o.style);
    if (o.target) pfm.push('target: ' + o.target);
    pfm.push('created: ' + today);
    const chDir = script ? words.names[sk.unit][1] : chDefaultName('book', o.lang);
    pfm.push(CH_DIR_PROP + ': ' + wkYamlValue(chDir));
    await v.create(folder + '/_project.md', '---\n' + pfm.join('\n') + '\n---\n\nThis file marks the folder as a project. Its notepad is _notepad.md. The chapters are in the ' + chDir + ' folder.\n');
    await v.createFolder(folder + '/' + chDir);
    await v.create(folder + '/Outline.md', '---\ntype: outline\n---\n\n' + body + '\n');
    const cfm = script ? ['den-type: script', 'flag: draft'] : ['flag: draft'];
    if (o.target) cfm.push('target: ' + Math.max(100, Math.round(o.target / Math.max(1, n) / 100) * 100));
    const first = o.chapter1 ? await v.create(folder + '/' + chDir + '/' + chap(1) + '.md', '---\n' + cfm.join('\n') + '\n---\n' + (script ? words.first[o.kind] : '')) : null;
    if (first) await v.create(folder + '/' + chDir + '/_order.md', '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n- ' + chap(1) + '.md\n');
    const order = [chDir, 'Outline.md'];
    const ex = o.extras || {};
    if (ex.wiki) { await v.createFolder(folder + '/Wiki'); await v.create(folder + '/Wiki/' + names.hero + '.md', '---\ntype: wiki\nwiki-category: character\n---\n\n' + wikiTemplate('character')); }
    await v.create(folder + '/_order.md', '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + order.map((x) => '- ' + x).join('\n') + '\n');
    if (open) await open({ kind: 'book', o, folder, first });
    host.ui.notice('Project "' + o.name + '" created in ' + (base || 'the vault root') + '.');
    return true;
  }
  // An academic project: one file per section (e.g. Abstract, Introduction, Method, Results, Discussion), an outline and a
  // manuscript that list them, and the reference style in _project.md. The reference list is made when you export.
  async function createAcademicProject(o, folder, base, today, open) {
    const v = host.files, lang = namesFor(o.lang);
    const t = ACADEMIC_TEMPLATES[o.template] || ACADEMIC_TEMPLATES.paper;
    const std = sectionNames(t.keys, o.lang), own = nameList(o.sections || []), names = own.length ? own : nameList(std);
    const pfm = props(o, 'kind: academic').concat('citation-style: ' + o.style);
    if (o.target) pfm.push('target: ' + o.target);
    pfm.push('created: ' + today);
    const chDir = chDefaultName('academic', o.lang);
    pfm.push(CH_DIR_PROP + ': ' + wkYamlValue(chDir));
    await v.createFolder(folder + '/' + chDir);
    await v.create(folder + '/_project.md', '---\n' + pfm.join('\n') + '\n---\n\nThis file marks the folder as a project. Its notepad is _notepad.md. The sections are in the ' + chDir + ' folder. The reference list is made from your citations when you export.\n');
    // A section whose name the writer changed has no hint. With as many sections as the template has, each gets the template's
    // share of the words; otherwise they are shared out evenly.
    const hints = lang === namesFor('he') ? t.heHints : lang === namesFor('en') ? t.enHints : [], same = names.length === std.length;
    const hintOf = (n, i) => (names === own ? hints[std.indexOf(n)] : hints[i]) || '';
    const share = (i) => (same ? t.share[i] : 100 / names.length);
    await v.create(folder + '/Outline.md', '---\ntype: outline\n---\n\n' + names.map((n) => '## [[' + n + ']]').join('\n\n') + '\n');
    for (const [i, n] of names.entries()) {
      const fm = ['flag: draft'];
      if (hintOf(n, i)) fm.push('description: "' + hintOf(n, i).replace(/"/g, '\\"') + '"');
      if (o.target) fm.push('target: ' + Math.max(100, Math.round(o.target * share(i) / 10000) * 100));
      await v.create(folder + '/' + chDir + '/' + n + '.md', '---\n' + fm.join('\n') + '\n---\n');
    }
    const msName = names.some((n) => n.toLowerCase() === lang.manuscript.toLowerCase()) ? lang.manuscript + ' 2' : lang.manuscript;
    const ms = await v.create(folder + '/' + msName + '.md', '---\ntype: manuscript\n---\n\n' + names.map((n) => '- [[' + n + ']]').join('\n') + '\n');
    await v.create(folder + '/' + chDir + '/_order.md', '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + names.map((n) => '- ' + n + '.md').join('\n') + '\n');
    const order = [chDir, 'Outline.md', msName + '.md'];
    await v.create(folder + '/_order.md', '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + order.map((x) => '- ' + x).join('\n') + '\n');
    if (open) await open({ kind: 'academic', o, folder, ms });
    host.ui.notice('Project "' + o.name + '" created in ' + (base || 'the vault root') + '. Reference style: ' + ((CITE_STYLES.find((x) => x[0] === o.style) || [])[1] || o.style) + '.');
    return true;
  }

  return { wikiTemplate, wikiLinkEvent, createProject };
}

module.exports = { createProjectCreate };
