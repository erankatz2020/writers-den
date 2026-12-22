'use strict';
// The Shared wikis window: make a wiki that several projects use, choose the projects (every one, or a chosen few), and
// change that later. Changes to an existing one are saved as they are made. projectPath: the project it was opened from, or null.
// done() runs after anything changed; open(path) shows a shared wiki on its own.
function sharedWikisDialog(host, projectPath, done, open) {
  const sw = host.sw, plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  host.ui.dialog({
    title: 'Shared wikis',
    build(c, ctl) {
      c.addClass('wr-ex'); c.addClass('wr-sw');
      const changed = () => { if (done) done(); };
      const modeSelect = (row, all) => {
        const s = row.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Which projects use it' } });
        for (const [v, l] of [['chosen', 'Projects I choose'], ['all', 'Every project, new ones too']]) { const o = s.createEl('option', { text: l, value: v }); if ((v === 'all') === all) o.selected = true; }
        s.value = all ? 'all' : 'chosen';
        return s;
      };
      const tick = (box, label, on, fn) => {
        const l = box.createEl('label', { cls: 'wr-ex-chk' }), i = l.createEl('input', { attr: { type: 'checkbox' } }); i.checked = on;
        l.createSpan({ text: label, attr: { dir: 'auto' } });
        if (fn) i.addEventListener('change', () => fn(i));
        return i;
      };
      const fail = (e) => { console.error('Writer’s Den shared wikis', e); host.ui.notice(e && e.message ? e.message : String(e)); };
      const draw = () => {
        c.empty();
        c.createDiv({ cls: 'wr-hm-sub', text: 'A shared wiki is one wiki that several projects use, like the books of a series or all your papers. Every project also keeps its own wiki, for entries only it needs.' });
        const all = host.allProjects(), wikis = sw.list();
        for (const w of wikis) drawWiki(w, all);
        drawNew(all, wikis.length > 0);
      };
      const drawWiki = (w, all) => {
        const box = c.createDiv({ cls: 'wr-sw-box' }), head = box.createDiv({ cls: 'wr-sw-head' }), n = sw.entries(w.path).length;
        head.createSpan({ cls: 'wr-sw-name', text: w.name }).setAttribute('dir', 'auto');
        head.createSpan({ cls: 'wr-hm-sub', text: plural(n, 'entry', 'entries') });
        if (open) head.createEl('button', { text: 'Open' }).addEventListener('click', () => { ctl.close(); open(w.path); });
        head.createEl('button', { text: 'Rename' }).addEventListener('click', () => host.ui.askName('Rename shared wiki', w.name, async (v) => {
          if (!v.trim() || v.trim() === w.name) return;
          try { await sw.rename(w, v); } catch (e) { fail(e); }
          draw(); changed();
        }));
        const row = box.createDiv({ cls: 'wr-ex-row' }); row.createSpan({ cls: 'wr-ex-lab', text: 'Used by' });
        const s = modeSelect(row, w.all);
        s.addEventListener('change', async () => { s.disabled = true; try { await sw.setAll(w, s.value === 'all'); } catch (e) { fail(e); } draw(); changed(); });
        if (w.all) return;
        const lst = box.createDiv({ cls: 'wr-sw-projects' }), using = new Set(sw.projects(w).map((p) => p.path));
        for (const p of all) tick(lst, p.name, using.has(p.path), async (i) => { i.disabled = true; try { await sw.setProject(w, p.path, i.checked); } catch (e) { fail(e); } i.disabled = false; changed(); });
        box.createDiv({ cls: 'wr-np-hint', text: 'Taking a project out leaves every entry in the shared wiki. You can add it back at any time.' });
      };
      const drawNew = (all, more) => {
        const box = c.createDiv({ cls: 'wr-sw-box' });
        box.createDiv({ cls: 'wr-sw-name', text: more ? 'New shared wiki' : 'Make your first shared wiki' });
        const r1 = box.createDiv({ cls: 'wr-ex-row' }); r1.createSpan({ cls: 'wr-ex-lab', text: 'Name' });
        const name = r1.createEl('input', { cls: 'wr-ex-in', attr: { type: 'text', dir: 'auto', placeholder: 'The series, the field, the world…', 'aria-label': 'Name' } });
        const r2 = box.createDiv({ cls: 'wr-ex-row' }); r2.createSpan({ cls: 'wr-ex-lab', text: 'Used by' });
        const s = modeSelect(r2, false), lst = box.createDiv({ cls: 'wr-sw-projects' });
        const ticks = all.map((p) => [p.path, tick(lst, p.name, p.path === projectPath)]);
        s.addEventListener('change', () => lst.toggleClass('wr-hidden', s.value === 'all'));
        const own = projectPath ? sw.entries(projectPath).filter((x) => !x.shared).map((x) => x.file) : [];
        const mv = own.length ? tick(box, 'Move the ' + plural(own.length, 'entry', 'entries') + ' of “' + projectPath.split('/').pop() + '” into it', false) : null;
        const foot = box.createDiv({ cls: 'wr-ex-foot' }), msg = foot.createSpan({ cls: 'wr-ex-status' });
        const b = foot.createEl('button', { text: 'Create', cls: 'mod-cta' });
        const go = async () => {
          if (b.disabled) return;
          const picked = ticks.filter((x) => x[1].checked).map((x) => x[0]);
          // entries moved out of a project that does not use the wiki would vanish from its own Wiki tab
          if (mv && mv.checked && s.value !== 'all' && !picked.includes(projectPath)) { msg.setText('Tick “' + projectPath.split('/').pop() + '” too, or its entries would leave its wiki.'); return; }
          b.disabled = true; msg.setText('');
          let w;
          try { w = await sw.create(name.value, { all: s.value === 'all', projects: picked }); } catch (e) { msg.setText(e && e.message ? e.message : String(e)); b.disabled = false; return; }
          try {
            if (mv && mv.checked) host.ui.notice(sw.moveText(await sw.move(own, w, projectPath), '“' + w.name + '”'), 8000);
            else host.ui.notice('Shared wiki “' + w.name + '” is ready.');
          } catch (e) { fail(e); }
          draw(); changed();
        };
        b.addEventListener('click', go);
        name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } });
      };
      draw();
    },
  });
}

module.exports = { sharedWikisDialog };
