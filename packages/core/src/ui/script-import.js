'use strict';
// Bringing a script in: a Final Draft (.fdx) or Fountain file becomes one note per scene in a screenplay project's scenes folder,
// after the scenes already there. Asks the Host for the window (host.ui.dialog) and the files (host.files); no Obsidian here.
const { fdxToFountain, splitScript, sceneFileName } = require('../logic/script-fdx');

const FM = '---\nden-type: script\nflag: draft\n---\n\n';

// Reads the file's text and makes the scene notes in `folder` (a folder object). Returns { count, author } or throws.
async function importScriptText(host, folder, name, text, o) {
  o = o || {};
  if (!/\.(fdx|fountain|txt|md|markdown)$/i.test(name)) throw new Error('Choose a Final Draft file (.fdx) or a Fountain file (.fountain, .txt or .md).');
  const isFdx = /\.fdx$/i.test(name) || /^\s*(?:<\?xml[^>]*>\s*)?<FinalDraft\b/.test(text);
  let title = '', author = '', fountain = text;
  if (isFdx) { const r = fdxToFountain(text, { keepNumbers: !!o.keepNumbers }); fountain = r.text; title = r.title; author = r.author; }
  const split = splitScript(fountain);
  if (!split.scenes.length) throw new Error('There is nothing to import in this file.');
  title = title || split.meta.title || ''; author = author || split.meta.author || split.meta.authors || '';
  const dir = folder.path && folder.path !== '/' ? folder.path + '/' : '';
  let n = 0;
  for (const c of folder.children || []) { if (c.children) continue; const m = /^Scene (\d+)\b/i.exec(c.basename || ''); n = Math.max(n, m ? +m[1] : 0); }
  n = Math.max(n, (folder.children || []).filter((c) => !c.children && c.extension === 'md' && !c.name.startsWith('_')).length);
  let count = 0;
  for (const sc of split.scenes) {
    n++;
    const base = sceneFileName(sc.heading, n);
    let path = dir + base + '.md', k = 1;
    while (host.files.get(path)) path = dir + base + ' ' + (++k) + '.md';
    await host.files.create(path, FM + sc.text);
    count++;
  }
  return { count, title, author };
}

// The window: pick a file, say what to do with the scene numbers, Import.
function importScriptDialog(host, folder, onDone) {
  host.ui.dialog({
    build(c, ctl) {
      c.createEl('h3', { text: 'Import a script' });
      c.createEl('p', { cls: 'wr-np-hint', text: 'Choose a Final Draft file (.fdx) or a Fountain file (.fountain, .txt or .md). Each scene becomes its own note, added after the scenes you already have. Nothing you have is changed.' });
      const inp = c.createEl('input', { attr: { type: 'file', accept: '.fdx,.fountain,.txt,.md,.markdown' } });
      const lab = c.createEl('label', { cls: 'wr-ex-check' });
      const keep = lab.createEl('input', { attr: { type: 'checkbox' } });
      lab.createSpan({ text: ' Keep the scene numbers from a Final Draft file (as #1# next to the heading)' });
      const msg = c.createDiv({ cls: 'wr-np-hint' });
      const row = c.createDiv({ cls: 'wr-np-modal-row' });
      row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => ctl.close());
      const go = row.createEl('button', { text: 'Import', cls: 'mod-cta' });
      go.addEventListener('click', async () => {
        const f = inp.files && inp.files[0];
        if (!f) { msg.setText('Choose a file first.'); return; }
        go.disabled = true; msg.setText('Importing…');
        try {
          const r = await importScriptText(host, folder, f.name, await f.text(), { keepNumbers: keep.checked });
          const s = host.settings.get();
          let extra = '';
          if (r.author && !s.exportAuthor) { s.exportAuthor = r.author; await host.settings.save(); extra = ' The writer\u2019s name (' + r.author + ') is now in the Compile window.'; }
          ctl.close();
          host.ui.notice('Imported ' + r.count + (r.count === 1 ? ' scene' : ' scenes') + ' from ' + f.name + '.' + extra);
          if (onDone) onDone(r);
        } catch (e) { console.error('Script import', e); msg.setText(e && e.message ? e.message : 'Could not read this file.'); go.disabled = false; }
      });
    },
  });
}

module.exports = { importScriptText, importScriptDialog };
