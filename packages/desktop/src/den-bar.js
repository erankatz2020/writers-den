'use strict';
// The Den bar under the page: a button for each writing-room feature, lit while it is on. The look is the core's
// (.wr-denbar, .wr-chip); in Zen it follows the "Den bar in Zen" setting.

/** @param {HTMLElement} el The column the editor is in. @param {object} o settings, modes, prose, session, run(command), citing(). */
function createDenBar(el, { settings, modes, prose, session, run, citing }) {
  const bar = el.createDiv({ cls: 'wr-denbar', attr: { role: 'toolbar', 'aria-label': 'Writing room' } });
  bar.hide();
  // Kept between drawings: the timer changes its words every second.
  const sessionButton = createEl('button', { cls: 'wr-chip wr-session-chip', attr: { title: 'Writing session: timer and word goal' } });
  sessionButton.addEventListener('mousedown', (e) => e.preventDefault());
  sessionButton.addEventListener('click', () => run('toggle-session'));
  function tick() {
    sessionButton.setText(session.label());
    sessionButton.toggleClass('is-on', session.running);
    sessionButton.toggle(settings.get().sessionChip !== false);
  }

  function chip(label, on, title, command) {
    const button = bar.createEl('button', { cls: 'wr-chip' + (on ? ' is-on' : ''), text: label, attr: { title, 'data-run': command, 'aria-pressed': String(!!on) } });
    button.addEventListener('mousedown', (e) => e.preventDefault());   // the caret stays in the text
    button.addEventListener('click', () => run(command));
    return button;
  }
  const sep = () => bar.createSpan({ cls: 'wr-bar-sep' });

  function draw() {
    const s = settings.get(), paper = s.paper || 'auto';
    for (const mode of ['hover', 'show', 'hide']) bar.ownerDocument.body.classList.toggle('wr-zenbar-' + mode, (s.zenBar || 'hover') === mode);
    bar.empty();
    // The writer chooses the buttons (Settings > Bottom bar); a line stands between the groups that are left.
    let first = true;
    for (const group of [
      [['band', 'Band', s.frame, 'Focus band on or off', 'toggle-band'],
        ['glow', 'Glow', s.glow.on, 'Lamp glow on or off', 'toggle-glow'],
        ['type', 'Type', s.typewriter, 'Typewriter scrolling on or off', 'toggle-typewriter']],
      [['paper', 'Paper: ' + paper, paper !== 'auto', 'Change the paper: auto, Lamplight, Parchment, White, Library', 'next-paper'],
        ['page', 'Page', s.pageLook, 'Page frame on or off', 'toggle-page']],
      [['hemingway', 'Hemingway', modes.forward, 'Hemingway on or off: the draft only goes forward', 'toggle-hemingway'],
        ['prose', prose.label(), s.prose.on, 'Prose check on or off (right-click: what the colours mean)', 'toggle-prose'],
        ['wiki', 'Wiki', s.wiki.on, 'Underline the names of wiki entries, on or off', 'toggle-wiki'],
        ['table', 'Table', false, 'Insert a table under this paragraph', 'insert-table'],
        citing() && ['cite', 'Cite', false, 'Insert a citation at the cursor', 'cite']],
      [['zen', 'Zen', modes.zen, 'Zen on or off: only the page', 'toggle-zen']],
    ]) {
      const shown = group.filter((c) => c && s.bar[c[0]] !== false);
      if (shown.length && !first) sep();
      for (const [id, ...rest] of shown) {
        first = false;
        const button = chip(...rest);
        if (id === 'prose') button.addEventListener('contextmenu', (e) => { e.preventDefault(); run('prose-legend'); });
      }
    }
    bar.createSpan({ cls: 'wr-bar-right' }).appendChild(sessionButton);
    tick();
  }

  return {
    chipFor: (command) => bar.querySelector('[data-run="' + command + '"]'),
    draw, tick, sessionButton,
    // Only under a note: the other screens have no page to dress.
    show(on) { bar.toggle(on); if (on) draw(); },
    destroy() { bar.remove(); },
  };
}

module.exports = { createDenBar };
