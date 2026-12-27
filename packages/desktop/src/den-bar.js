'use strict';
// The Den bar under the page: a button for each writing-room feature, lit while it is on. The look is the core's
// (.wr-denbar, .wr-chip); in Zen it follows the "Den bar in Zen" setting.

/** @param {HTMLElement} el The column the editor is in. @param {object} o settings, modes, prose, run(command), citing(). */
function createDenBar(el, { settings, modes, prose, run, citing }) {
  const bar = el.createDiv({ cls: 'wr-denbar', attr: { role: 'toolbar', 'aria-label': 'Writing room' } });
  bar.hide();

  function chip(label, on, title, command) {
    const button = bar.createEl('button', { cls: 'wr-chip' + (on ? ' is-on' : ''), text: label, attr: { title, 'aria-pressed': String(!!on) } });
    button.addEventListener('mousedown', (e) => e.preventDefault());   // the caret stays in the text
    button.addEventListener('click', () => run(command));
    return button;
  }
  const sep = () => bar.createSpan({ cls: 'wr-bar-sep' });

  function draw() {
    const s = settings.get(), paper = s.paper || 'auto';
    for (const mode of ['hover', 'show', 'hide']) bar.ownerDocument.body.classList.toggle('wr-zenbar-' + mode, (s.zenBar || 'hover') === mode);
    bar.empty();
    chip('Band', s.frame, 'Focus band on or off', 'toggle-band');
    chip('Glow', s.glow.on, 'Lamp glow on or off', 'toggle-glow');
    chip('Type', s.typewriter, 'Typewriter scrolling on or off', 'toggle-typewriter');
    sep();
    chip('Paper: ' + paper, paper !== 'auto', 'Change the paper: auto, Lamplight, Parchment, Library', 'next-paper');
    chip('Page', s.pageLook, 'Page frame on or off', 'toggle-page');
    sep();
    chip('Hemingway', modes.forward, 'Hemingway on or off: the draft only goes forward', 'toggle-hemingway');
    chip(prose.label(), s.prose.on, 'Prose check on or off (right-click: what the colours mean)', 'toggle-prose')
      .addEventListener('contextmenu', (e) => { e.preventDefault(); run('prose-legend'); });
    if (citing()) chip('Cite', false, 'Insert a citation at the cursor', 'cite');
    sep();
    chip('Zen', modes.zen, 'Zen on or off: only the page', 'toggle-zen');
  }

  return {
    draw,
    // Only under a note: the other screens have no page to dress.
    show(on) { bar.toggle(on); if (on) draw(); },
    destroy() { bar.remove(); },
  };
}

module.exports = { createDenBar };
