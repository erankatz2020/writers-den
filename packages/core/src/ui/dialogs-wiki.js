'use strict';
// The wiki dialogs, built in the core: "Set wiki categories from folders", "Where does this page appear?", the
// "Update mentions after a rename?" question, and the wiki spelling check. Moved out of src/plugin.js (phase 4 of the
// shared core split): each asks the Host for its window (host.ui.dialog) and for everything else it needs.
// Nothing looks or works differently.
const { wkGroups, wikiRegexes, wikiMatches } = require('../logic/wiki');

// Set wiki categories from folders: shows what would be written, then writes it, with an Undo that stays a while.
function wikiCategoryDialog(host, projectPath, done) {
  host.ui.dialog({
    build(c, ctl) {
      const plan = host.wiki.migrationPlan(projectPath);
      c.createEl('h3', { text: 'Set wiki categories from folders' });
      if (!plan.length) { c.createDiv({ cls: 'wr-hm-sub', text: 'Nothing to do: every wiki entry either has a category already or is not in a category folder.' }); return; }
      c.createDiv({ cls: 'wr-hm-sub', text: plan.length + (plan.length === 1 ? ' entry sits' : ' entries sit') + ' in a folder that works as its category, but ' + (plan.length === 1 ? 'has' : 'have') + ' no wiki-category property yet. This writes the category into each note’s properties. The notes stay where they are, and nothing else in them changes.' });
      const box = c.createDiv({ cls: 'wr-wk-plan' });
      for (const g of wkGroups(plan.map((x) => ({ key: x.key, name: x.file.basename })))) {
        box.createDiv({ cls: 'wr-wk-plan-h', text: g.label + ' (' + g.items.length + ')' });
        box.createDiv({ cls: 'wr-hm-sub', text: g.items.map((x) => x.name).join(', ') }).setAttribute('dir', 'auto');
      }
      const row = c.createDiv({ cls: 'wr-np-modal-row' });
      row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      const go = row.createEl('button', { text: 'Set categories', cls: 'mod-cta' });
      go.addEventListener('click', async () => {
        go.disabled = true;
        try {
          const written = await host.wiki.applyPlan(plan);
          ctl.close();
          const frag = activeDocument.createDocumentFragment(), nb = frag.createDiv({ cls: 'wr-rp-notice' });
          nb.createDiv({ text: 'Set the category of ' + written.length + (written.length === 1 ? ' wiki entry.' : ' wiki entries.') });
          let note = null;
          if (written.length) nb.createEl('button', { text: 'Undo' }).addEventListener('click', async (e) => { e.stopPropagation(); if (note) note.hide(); const n = await host.wiki.undoPlan(written); host.ui.notice('Undone: ' + n + (n === 1 ? ' entry' : ' entries') + ' back as before.'); if (done) done(); });
          note = host.ui.notice(frag, 20000);
          if (done) done();
        } catch (e) { console.error(e); host.ui.notice('Could not set the categories: ' + (e && e.message ? e.message : e)); go.disabled = false; }
      });
    },
  });
}

// Where does this wiki page appear in the book: each note that mentions its name or an alias, with a snippet.
function wikiMentionsDialog(host, file) {
  host.ui.dialog({
    build(c, ctl) {
      c.createEl('h3', { text: 'Where "' + file.basename + '" appears' });
      const names = host.wiki.namesOf(file);
      c.createEl('p', { cls: 'wr-np-hint', text: 'Searching for: ' + names.join(', ') });
      const list = c.createDiv({ cls: 'wr-wk-list' });
      list.createDiv({ cls: 'wr-og-empty', text: 'Looking…' });
      const regs = wikiRegexes(names), paths = host.sw.bookPaths(file), many = !!paths && paths.length > 1;   // a shared entry is looked for in every project that uses it
      const files = host.files.markdown().filter((f) => f !== file && !f.name.startsWith('_') && (!paths || paths.some((p) => f.path.startsWith(p + '/'))));
      (async () => {
        const found = [];
        for (const f of files) {
          const fm = host.files.frontmatter(f);
          if (fm && ['wiki', 'outline', 'cards'].includes(fm.type)) continue;
          const t = (await host.files.cachedRead(f)).replace(/^---\n[\s\S]*?\n---\n?/, '');
          let n = 0, snip = '';
          for (const line of t.split('\n')) for (const [a, b] of wikiMatches(line, regs)) { n++; if (!snip) snip = line.slice(Math.max(0, a - 40), b + 40).trim(); }
          if (n) found.push({ f, n, snip });
        }
        found.sort((a, b) => b.n - a.n);
        list.empty();
        if (!found.length) list.createDiv({ cls: 'wr-og-empty', text: host.sw.ofPath(file.path) ? 'No mentions yet in the projects that use this wiki.' : 'No mentions in this project yet.' });
        for (const x of found) {
          const row = list.createDiv({ cls: 'wr-wk-row' });
          row.createDiv({ cls: 'wr-wk-t', text: (many ? paths.find((p) => x.f.path.startsWith(p + '/')).split('/').pop() + ' / ' : '') + x.f.basename + ' · ' + x.n + (x.n === 1 ? ' mention' : ' mentions') });
          row.createDiv({ cls: 'wr-wk-s', text: '…' + x.snip + '…', attr: { dir: 'auto' } });
          row.addEventListener('click', () => { ctl.close(); host.workspace.openFile(x.f); });
        }
      })();
    },
  });
}

// After a wiki entry is renamed: offer to look for the old name in the book (opens Replace in project with it filled in).
// ask: { folder, find, replace, matchCase, n, files, near }, from the plugin's rename check.
function renameMentionsDialog(host, ask) {
  host.ui.dialog({
    build(c, ctl) {
      const a = ask;
      const near = a.near || [], nn = near.reduce((s, x) => s + x.n, 0);
      ctl.setTitle(a.n ? 'Update ' + a.n + (a.n === 1 ? ' mention' : ' mentions') + ' of “' + a.find + '” in the book?' : 'Update close spellings of “' + a.find + '” in the book?');
      c.createEl('p', { text: 'You renamed the wiki entry “' + a.find + '” to “' + a.replace + '”. Links to it already follow the new name, but ' + (a.n
        ? 'the old name still appears as plain text ' + (a.n === 1 ? 'once' : a.n + ' times') + ' in ' + a.files + (a.files === 1 ? ' note' : ' notes') + ' of ' + a.folder.name + '.'
        : 'the old name does not appear as it is in ' + a.folder.name + '.'), attr: { dir: 'auto' } });
      if (nn) {
        const p = c.createEl('p', { attr: { dir: 'auto' } });
        p.appendText((a.n ? 'Also found ' : 'It found ') + nn + (nn === 1 ? ' close spelling' : ' close spellings') + ', perhaps typos: ');
        near.forEach((x, i) => { if (i) p.appendText(', '); p.createEl('strong', { text: x.text }); p.appendText(' (' + x.n + ')'); });
        p.appendText('. They are in the preview too; untick any that should stay.');
      }
      c.createEl('p', { cls: 'wr-np-hint', text: 'You will see every mention before anything changes, and can undo afterwards.' +
        (a.matchCase ? ' “' + a.find.toLowerCase() + '” in lower case is left alone (Match case is on).' : '') });
      const foot = c.createDiv({ cls: 'modal-button-container' });
      foot.createEl('button', { text: 'No' }).addEventListener('click', () => ctl.close());
      const yes = foot.createEl('button', { text: 'Yes, show me', cls: 'mod-cta' });
      yes.addEventListener('click', () => {
        ctl.close();
        host.replace.open(a.folder, { find: a.find, also: (a.near || []).map((x) => x.text), replace: a.replace, wholeWord: true, matchCase: a.matchCase, wiki: false, noWiki: true });
      });
      c.ownerDocument.defaultView.setTimeout(() => yes.focus(), 0);
    },
  });
}

// The wiki spelling check: names of wiki entries (and aliases) that the book also spells a little differently.
function wikiSpellingDialog(host, folder) {
  host.ui.dialog({
    title: 'Wiki spellings in ' + folder.name,
    build(c, ctl) {
      c.addClass('wr-ex');
      const draw = async () => {
        c.empty();
        const wait = c.createDiv({ cls: 'wr-og-empty', text: 'Checking…' });
        const rows = await host.replace.spellCheck(folder);
        wait.remove();
        if (!rows.length) { c.createDiv({ cls: 'wr-og-empty', text: 'Every wiki name is spelled the same way in the book (or does not appear in it).' }); return; }
        c.createDiv({ cls: 'wr-np-hint', text: 'Names of wiki entries (and their aliases) that the book also spells a little differently. Check each one: some may be different words.' });
        const list = c.createDiv({ cls: 'wr-ex-list' });
        for (const r of rows) {
          const box = list.createDiv({ cls: 'wr-ex-item wr-sp-item' });
          const t = box.createDiv({ attr: { dir: 'auto' } });
          t.createEl('strong', { text: r.name });
          t.appendText((r.kind === 'alias' ? ' (alias of “' + r.file.basename + '”)' : ' (wiki entry)') + ': ' + (r.exact ? r.exact + ' as written, ' : 'not in the book as written, ') + 'but also ');
          r.near.forEach((x, i) => { if (i) t.appendText(', '); t.createEl('em', { text: x.text }); t.appendText(' (' + x.n + ')'); });
          const btns = box.createDiv({ cls: 'wr-sp-btns' });
          btns.createEl('button', { text: 'Change the book to “' + r.name + '”' }).addEventListener('click', () => {
            ctl.close();
            host.replace.open(folder, { find: r.near[0].text, also: r.near.slice(1).map((x) => x.text), replace: r.name, wholeWord: true, matchCase: false, wiki: false, noWiki: true });
          });
          const best = r.near[0].text;
          if (r.kind === 'name' && !host.replace.wikiProblem({ file: r.file, kind: 'name' }, best)) {
            btns.createEl('button', { text: 'Rename the entry to “' + best + '”' }).addEventListener('click', async () => {
              const to = host.files.normalizePath(r.file.parent.path + '/' + best + '.md');
              host.replace.ownRename(to);
              await host.files.move(r.file, to);
              host.ui.notice('Renamed the wiki entry to “' + best + '”. Links to it follow.');
              await draw();
            });
          }
        }
      };
      draw();
    },
  });
}

module.exports = { wikiCategoryDialog, wikiMentionsDialog, renameMentionsDialog, wikiSpellingDialog };
