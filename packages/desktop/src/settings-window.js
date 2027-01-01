'use strict';
// The Settings window: the sections on one side, their rows on the other, and a search over all of them.
// It holds only what the app already does; a row's value is read and written through the live settings.
const { SHORTCUTS, keysFor, fromEvent, refusal, pretty } = require('./shortcuts');
const { CITE_STYLES } = require('../../core/src/logic/cite');

const toggle = (name, desc, path) => ({ type: 'toggle', name, desc, path });
const choice = (name, desc, path, options) => ({ type: 'choice', name, desc, path, options });
// more: show(value) and keep(number), where what is shown is not what is stored.
const slider = (name, desc, path, min, max, step, more) => Object.assign({ type: 'slider', name, desc, path, min, max, step }, more);
const input = (name, desc, path, placeholder) => ({ type: 'input', name, desc, path, placeholder });
const number = (name, desc, path, placeholder) => ({ type: 'number', name, desc, path, placeholder });
const button = (name, desc, label, run) => ({ type: 'button', name, desc, label, run });

/** @param {object} actions folderName, changeFolder(), sources(), proseLegend(), checkUpdates() */
function sections(actions) {
  return [
    ['App', 'General', 'Where your books live, and new versions.', [
      button('Library folder', 'Now: ' + actions.folderName + '. Each book is a folder of Markdown files in it.', 'Change…', actions.changeFolder),
      toggle('Look for a new version when the app opens', 'Asks GitHub which version is the newest. Nothing about you or your books is sent.', 'checkUpdates'),
      button('New version', 'The app does not update itself: it opens the download page.', 'Check now', actions.checkUpdates),
    ]],
    ['App', 'Appearance', 'The paper and the text of the writing area.', [
      choice('Paper', 'Auto follows your computer: a dark paper when it is dark, Parchment when it is light. The moon at the top of the window switches between dark and light.', 'paper', [['auto', 'Auto'], ['parchment', 'Parchment (light, cream)'], ['white', 'White (light, plain)'], ['lamplight', 'Lamplight (dark, amber)'], ['library', 'Library (dark, green and brass)']]),
      choice('Dark paper', 'For Auto, and for the moon at the top of the window.', 'denDark', [['lamplight', 'Lamplight (walnut and amber)'], ['library', 'Library (deep green and brass)']]),
      slider('Text size (px)', '', 'fontSize', 12, 32, 1),
      slider('Text width (px)', '', 'textWidth', 400, 1000, 20),
      slider('Line spacing', '', 'lineHeight', 1, 2.4, 0.1),
      input('Writing font', 'Any font installed on your computer, e.g. Palatino, Menlo or Arial Hebrew. Empty = the default.', 'font', 'Georgia'),
    ]],
    ['App', 'Pictures and tables', 'How a note shows what is not plain text. The note itself stays Markdown.', [
      toggle('Show pictures, tables and embedded notes', 'Click a picture or an embedded note to change its Markdown, and a cell of a table to write in it. Off: they stay as written.', 'embeds'),
      input('Folder for new pictures', 'A picture you paste, drop on the page or insert is copied into this folder of the book. Empty = the book’s own folder.', 'pictureFolder', 'Pictures'),
    ]],
    ['App', 'Keyboard shortcuts', 'Click a shortcut, then press the new keys. Esc cancels, Backspace leaves it with none.',
      SHORTCUTS.map((s) => ({ type: 'keys', name: s.name, desc: '', id: s.id, group: s.group }))],
    ['Writing room', 'Focus and typewriter', 'How the page behaves while you write.', [
      toggle('Focus band', 'Cover the text above and below a band in the middle of the page.', 'frame'),
      slider('Band height (lines)', '', 'bandLines', 3, 25, 1),
      slider('Transparency of the covered text (%)', '', 'dim', 0, 100, 5, { show: (dim) => Math.round((1 - dim) * 100), keep: (v) => (100 - v) / 100 }),
      choice('Resize handles', 'Drag them to change the band and the text width.', 'grips', [['visible', 'Always show'], ['hover', 'Show on hover'], ['off', 'Hide']]),
      toggle('Typewriter scrolling', 'Keep the line you are typing in the middle of the page.', 'typewriter'),
      toggle('Typewriter: room above the first line', '', 'twTopSpace'),
    ]],
    ['Writing room', 'Lamp glow', 'A soft pool of warm light around the line you are writing. Its colour follows the paper.', [
      toggle('Lamp glow', '', 'glow.on'),
      slider('Glow strength', '', 'glow.strength', 0, 100, 5),
      slider('Glow size', '', 'glow.size', 0, 100, 5),
      toggle('Edge shadow', 'The edges of the writing page fall softly into shadow.', 'glow.vignette'),
    ]],
    ['Writing room', 'Page frame', 'The text as a sheet on a darker background. Works with any paper.', [
      toggle('Page frame', '', 'pageLook'),
      toggle('Justify text on the page', 'Page frame only: even left and right edges, like a printed page.', 'pageJustify'),
    ]],
    ['Writing room', 'Bottom bar', 'The buttons on the bar under the page. What you leave out is still in the menus.', [
      toggle('Band', 'Focus band on or off.', 'bar.band'),
      toggle('Glow', 'Lamp glow on or off.', 'bar.glow'),
      toggle('Type', 'Typewriter scrolling on or off.', 'bar.type'),
      toggle('Paper', 'Change the paper. It is also in Settings > Appearance.', 'bar.paper'),
      toggle('Page', 'Page frame on or off.', 'bar.page'),
      toggle('Hemingway', 'Hemingway mode on or off.', 'bar.hemingway'),
      toggle('Prose', 'Prose check on or off.', 'bar.prose'),
      toggle('Wiki', 'Underlined wiki names on or off.', 'bar.wiki'),
      toggle('Table', 'Insert a table. It is also in the Edit menu, and in the right-click menu of the page.', 'bar.table'),
      toggle('Cite', 'Insert a citation. It shows only once you have sources.', 'bar.cite'),
      toggle('Zen', 'Zen on or off.', 'bar.zen'),
      toggle('Session', 'The writing session: its timer and word count.', 'sessionChip'),
    ]],
    ['Writing room', 'Zen', 'Hide everything but the page. Turn it on from the View menu; Esc comes back.', [
      toggle('Zen hides the sidebars', '', 'zenHidesSidebars'),
      choice('Den bar in Zen', 'The row of writing buttons under the page. On hover: it appears when the mouse goes to the bottom edge.', 'zenBar', [['hover', 'Show on hover'], ['show', 'Always show'], ['hide', 'Hide']]),
      toggle('Word count in Zen', 'A faint count of this chapter in the bottom corner.', 'zenCount'),
      choice('Zen count shows', '', 'zenCountMode', [['chapter', 'This chapter'], ['session', 'Words written this session'], ['both', 'Both']]),
      toggle('Zen also goes full screen', '', 'zenFullscreen'),
    ]],
    ['Writing tools', 'Hemingway mode', 'Locks the keys below, so a first draft only goes forward. Turn it on from the View menu.', [
      toggle('Lock backspace and delete', 'Includes delete word and delete line.', 'hem.backspace'),
      toggle('Lock undo and redo', '', 'hem.undo'),
      toggle('Lock cut', '', 'hem.cut'),
      toggle('Lock paste', 'Off by default: pasting research notes is often fine.', 'hem.paste'),
      toggle('Lock arrows and jump keys', 'Arrows, Home, End, Page Up and Down.', 'hem.nav'),
      toggle('Lock select all', '', 'hem.selectAll'),
      toggle('Lock mouse clicks in the text', 'Scrolling still works.', 'hem.mouse'),
      toggle('Flash when a key is blocked', 'A brief flash around the page.', 'hemFlash'),
    ]],
    ['Writing tools', 'Prose check', 'Marks long sentences and weak spots as you write, like the Hemingway app. English gets all the checks; other letters get long sentences and doubled words. Nothing is written into your notes.', [
      toggle('Highlight prose problems', '', 'prose.on'),
      button('What the colours mean', '', 'Show', actions.proseLegend),
      toggle('Long sentences', '', 'prose.long'),
      slider('Long sentence from (words)', '', 'prose.longN', 10, 40, 1),
      slider('Very long sentence from (words)', '', 'prose.vlong', 20, 60, 1),
      toggle('Adverbs (English)', '', 'prose.adv'),
      toggle('Passive voice (English)', '', 'prose.pas'),
      toggle('Filler words (English)', '', 'prose.fill'),
      toggle('Doubled words', '', 'prose.dup'),
    ]],
    ['Writing tools', 'Scripts', 'For screenplays, stage plays and comics: scenes made in a script project, and any note named .fountain.md or with the property den-type: script. The files stay plain text (Fountain).', [
      toggle('Show scripts in script layout', 'Scene headings, names, dialogue and so on, each in its place.', 'script.on'),
      toggle('Tab and Return move between elements', 'Return after a scene heading gives action, after a name gives dialogue. Tab turns the line into the next element; the line under the page says what it is.', 'script.flow'),
      toggle('Suggest names, places and times', 'On a name line: the characters of the Wiki and who already speaks in the scene. On a scene heading: the places of the Wiki and the time of day.', 'script.suggest'),
    ]],
    ['Writing tools', 'Session and word goal', 'The timer and countdown are in the session panel: click Session on the bar under the page, or View > Writing Session.', [
      number('Word goal', '0 = no goal. Counts words added to your chapters; deleted words count against it.', 'goalWords', '0'),
      choice('Goal counts', '', 'goalScope', [['day', 'Words today'], ['session', 'Words this session']]),
      toggle('Keep a writing log', 'Words and minutes per day, saved in each book as _writing-log.md.', 'logEnabled'),
      input('Log file outside books', '', 'logPath', 'Writing Log.md'),
    ]],
    ['Writing tools', 'Selection menu', 'What appears when you select text.', [
      toggle('Show the menu when text is selected', 'Formatting, comment, task and Send to Notepad.', 'bubble'),
    ]],
    ['Book and project', 'New projects', '', [
      input('Default folder for new projects', 'Where “New project” creates the book folder. Empty = the library folder.', 'projectFolder', ''),
    ]],
    ['Book and project', 'Outline', '', [
      toggle('The outline sets the chapter order', 'A note with type: outline lists chapters as ## [[links]]. When it changes, those chapters are renumbered.', 'outlineOwnsOrder'),
    ]],
    ['Book and project', 'Wiki', 'Hold Cmd (Ctrl on Windows) and click an underlined name to open its entry.', [
      toggle('Underline wiki names in the text', 'Names and aliases of the book’s entries. “a rose” is not “Rose”, unless you add the alias in small letters. Nothing is written into your notes.', 'wiki.on'),
      choice('Underline colour', '', 'wiki.underline', [['one', 'One colour'], ['category', 'By category'], ['timeline', 'Like the timeline']]),
      toggle('Show the entry on hover', 'Rest the mouse on an underlined name to see its entry in a small card.', 'wiki.hover'),
      toggle('Names of characters become aliases', 'When a character is made or renamed, each word of its name becomes an alias.', 'wiki.nameAliases'),
      toggle('Suggest missing wiki entries', 'The Wiki lists names your chapters use again and again that have no entry.', 'wiki.hints'),
    ]],
    ['Book and project', 'Timeline', 'How a timeline looks the first time it is opened.', [
      choice('Direction', '', 'timelineOrient', [['h', 'Horizontal'], ['v', 'Vertical']]),
      choice('Scale', '', 'timelineRes', [['years', 'Years'], ['months', 'Months'], ['weeks', 'Weeks'], ['days', 'Days']]),
      choice('Arc beats are spaced', '', 'timelineArcSpacing', [['even', 'Evenly'], ['scale', 'In proportion to the time between events']]),
      choice('Weeks start on', '', 'timelineWeekStart', [[1, 'Monday'], [0, 'Sunday']]),
    ]],
    ['Book and project', 'Citations', 'Where the citation picker finds your sources, for every book.', [
      button('Sources', 'Zotero, a reference file, or both.', 'Choose and update…', actions.sources),
      toggle('Colour citations in the text', 'An unknown key gets a red wavy underline.', 'cite.on'),
      input('Citation colour', 'Like #8a4b2a. Empty = the accent colour.', 'cite.color', ''),
      toggle('Show the source on hover', '', 'cite.hover'),
      toggle('Show citations formatted', '[@katz2026] shows as (Katz et al., 2026) in the book’s reference style.', 'cite.formatted'),
      choice('Default reference style', 'Each book picks its own style the first time you cite in it.', 'cite.style', CITE_STYLES.map((s) => [s[0], s[1]])),
    ]],
    ['Notepad', 'Notepad', 'Comments, tasks and passages you keep.', [
      input('General notepad file', 'Used when the note you are in is not inside a book.', 'notepadPath', 'Notepad.md'),
    ]],
  ].map(([group, name, about, rows]) => ({ group, name, about, rows }));
}

const read = (s, path) => path.split('.').reduce((o, k) => (o ? o[k] : undefined), s);
const write = (s, path, value) => {
  const keys = path.split('.'), last = keys.pop();
  let o = s;
  for (const k of keys) o = o[k] || (o[k] = {});
  o[last] = value;
};

/** @param {object} o dialog (popups), settings, changed(path), recording(on), mac, and the actions of sections(). */
function openSettings({ dialog, settings, changed, recording, mac, actions }) {
  const all = sections(actions);
  let current = all[0].name, query = '', stopKeys = null;
  const set = (path, value) => {
    write(settings.get(), path, value);
    settings.save().catch((e) => console.error(e));
    changed(path);
  };

  dialog({
    cls: 'wd-settings',
    onClose: () => { if (stopKeys) stopKeys(); },
    build(el, ctl) {
      const side = el.createDiv({ cls: 'wd-settings-side' });
      const search = side.createEl('input', { cls: 'wd-settings-search', attr: { type: 'search', placeholder: 'Search settings' } });
      const nav = side.createDiv();
      const main = el.createDiv({ cls: 'wd-settings-main' });

      function row(r, note) {
        const item = main.createDiv({ cls: 'setting-item' }), info = item.createDiv({ cls: 'setting-item-info' });
        info.createDiv({ cls: 'setting-item-name', text: r.name });
        const desc = info.createDiv({ cls: 'setting-item-description', text: r.desc || '' });
        const control = item.createDiv({ cls: 'setting-item-control' });
        const value = r.path ? read(settings.get(), r.path) : undefined;
        if (r.type === 'toggle') {
          const box = control.createEl('input', { attr: { type: 'checkbox', 'aria-label': r.name } });
          box.checked = value !== false;
          box.addEventListener('change', () => set(r.path, box.checked));
        } else if (r.type === 'choice') {
          const select = control.createEl('select', { attr: { 'aria-label': r.name } });
          for (const [v, label] of r.options) select.createEl('option', { text: label, attr: { value: String(v) } });
          select.value = String(value === undefined ? r.options[0][0] : value);
          select.addEventListener('change', () => set(r.path, r.options.find((x) => String(x[0]) === select.value)[0]));
        } else if (r.type === 'slider') {
          const stored = value === undefined ? r.min : Number(value);
          const now = r.show ? r.show(stored) : r.path === 'fontSize' && !stored ? 18 : stored;
          const range = control.createEl('input', { attr: { type: 'range', min: r.min, max: r.max, step: r.step, 'aria-label': r.name } });
          const shown = control.createSpan({ cls: 'wd-settings-value', text: String(now) });
          range.value = String(now);
          range.addEventListener('input', () => { shown.setText(range.value); set(r.path, r.keep ? r.keep(Number(range.value)) : Number(range.value)); });
        } else if (r.type === 'input') {
          const box = control.createEl('input', { attr: { type: 'text', placeholder: r.placeholder || '', dir: 'auto', 'aria-label': r.name } });
          box.value = String(value || '');
          box.addEventListener('change', () => set(r.path, box.value.trim()));
        } else if (r.type === 'number') {
          const box = control.createEl('input', { attr: { type: 'number', min: '0', placeholder: r.placeholder || '', 'aria-label': r.name } });
          box.value = value ? String(value) : '';
          box.addEventListener('change', () => set(r.path, Math.max(0, parseInt(box.value, 10) || 0)));
        } else if (r.type === 'button') {
          control.createEl('button', { text: r.label }).addEventListener('click', () => { ctl.close(); r.run(); });
        } else if (r.type === 'keys') keysRow(r, control, desc);
        if (note) desc.setText(note + (r.desc ? ' · ' + r.desc : ''));
      }

      function keysRow(r, control, desc) {
        const keys = keysFor(settings.get().keys)[r.id];
        const b = control.createEl('button', { cls: 'wd-settings-keys', text: pretty(keys, mac) || 'None', attr: { 'aria-label': 'Shortcut for ' + r.name } });
        const own = settings.get().keys && typeof settings.get().keys[r.id] === 'string';
        if (own) control.createEl('button', { text: 'Reset' }).addEventListener('click', () => {
          const rest = Object.assign({}, settings.get().keys);
          delete rest[r.id];
          const start = SHORTCUTS.find((s) => s.id === r.id).keys, no = start && refusal(start, r.id, rest);
          if (no) desc.setText(no);
          else { set('keys', rest); draw(); }
        });
        b.addEventListener('click', () => {
          if (stopKeys) stopKeys();
          b.setText('Press the keys…');
          recording(true);   // the menu must not act on them
          const doc = el.ownerDocument;
          const onKey = (e) => {
            e.preventDefault(); e.stopPropagation();
            if (e.key === 'Escape') { stopKeys(); draw(); return; }
            const next = e.key === 'Backspace' && !e.metaKey && !e.ctrlKey ? '' : fromEvent(e, mac);
            if (!next && e.key !== 'Backspace') return;   // a modifier alone, or plain typing
            const no = next && refusal(next, r.id, settings.get().keys);
            if (no) { desc.setText(no); return; }
            stopKeys();
            set('keys', Object.assign({}, settings.get().keys, { [r.id]: next }));
            draw();
          };
          doc.addEventListener('keydown', onKey, true);
          stopKeys = () => { stopKeys = null; doc.removeEventListener('keydown', onKey, true); recording(false); };
        });
      }

      function draw() {
        if (stopKeys) stopKeys();
        nav.empty(); main.empty();
        let group = '';
        for (const s of all) {
          if (s.group !== group) { group = s.group; nav.createEl('h4', { text: group }); }
          const item = nav.createEl('button', { cls: 'wd-settings-nav' + (!query && s.name === current ? ' is-selected' : ''), text: s.name });
          item.addEventListener('click', () => { current = s.name; query = ''; search.value = ''; draw(); });
        }
        if (!query) {
          const s = all.find((x) => x.name === current);
          main.createEl('h2', { text: s.name });
          if (s.about) main.createDiv({ cls: 'setting-item-description', text: s.about });
          let part = '';
          for (const r of s.rows) {
            if (r.group && r.group !== part) { part = r.group; main.createEl('h4', { text: part }); }
            row(r);
          }
          return;
        }
        let found = 0;
        for (const s of all) for (const r of s.rows) {
          if (!(r.name + ' ' + r.desc + ' ' + s.name).toLowerCase().includes(query)) continue;
          found++;
          row(r, s.name);
        }
        if (!found) main.createDiv({ cls: 'setting-item-description', text: 'No setting matches.' });
      }

      search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); draw(); });
      draw();
    },
  });
}

module.exports = { openSettings, sections };
