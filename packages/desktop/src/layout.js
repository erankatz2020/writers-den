'use strict';
// The two sidebars around the page: open or closed (remembered for each book), their buttons, the thin tab left at
// the edge of a closed one, and floating over the page when the window is too narrow for all three.
// A button stays in its corner of the window: at the top of its sidebar while that is open, at the end of the tab bar
// while it is closed. The left one says what it does in words; the right one shares its row with that sidebar's tabs.
const { setIcon } = require('./icons');

const LEFT = 236, RIGHT = 288, PAGE = 620;

// A window with its side column drawn in, filled while that sidebar is open.
function toggleIcon(doc, side) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  for (const [name, attrs] of [['frame', { x: 3, y: 3, width: 18, height: 18, rx: 3 }], ['strip', { x: side === 'left' ? 6.5 : 13.5, y: 7, width: 4, height: 10, rx: 1 }]]) {
    const rect = doc.createElementNS(NS, 'rect');
    rect.setAttribute('class', name);
    for (const [k, v] of Object.entries(attrs)) rect.setAttribute(k, String(v));
    svg.appendChild(rect);
  }
  return svg;
}

// keysOf(command): its shortcut in words, or ''.
function createLayout(page, main, { win, keysOf = () => '' }) {
  const sides = {};
  let book = '', available = { left: false, right: false }, open = { left: true, right: true };
  const key = () => 'wd-sidebars:' + book;

  for (const [side, width, label] of [['left', LEFT, 'sidebar'], ['right', RIGHT, 'right sidebar']]) {
    const el = createEl('aside', { cls: 'wd-sidebar wd-' + side, attr: { 'aria-label': side === 'left' ? 'Left sidebar' : 'Right sidebar' } });
    const button = createEl('button', { cls: 'wd-toggle wd-toggle-' + side });
    button.appendChild(toggleIcon(win.document, side));
    const words = side === 'left' ? button.createSpan({ cls: 'wd-toggle-words' }) : null;
    const head = el.createDiv({ cls: 'wd-side-head' });
    const slot = createSpan({ cls: 'wd-slot wd-slot-' + side });
    const edge = createEl('button', { cls: 'wd-edge wd-edge-' + side });
    setIcon(edge, side === 'left' ? 'chevron-right' : 'chevron-left');
    for (const b of [button, edge]) b.addEventListener('click', () => toggle(side));
    sides[side] = { el, head, slot, button, words, label, edge, width };
  }
  page.appendChild(sides.left.edge);
  page.appendChild(sides.left.el);
  page.appendChild(main);
  page.appendChild(sides.right.el);
  page.appendChild(sides.right.edge);

  function apply() {
    let need = 0;
    for (const side of ['left', 'right']) {
      const s = sides[side], shown = available[side] && open[side];
      s.el.toggle(shown);
      const home = shown ? s.head : s.slot;
      if (s.button.parentNode !== home) home.appendChild(s.button);
      s.slot.toggle(!shown);
      s.button.disabled = !available[side];   // the Library has no sidebars: the button keeps its place, grey
      s.button.toggleClass('is-off', !shown);
      const does = (shown ? 'Hide ' : 'Show ') + s.label, keys = keysOf(side + '-sidebar');
      if (s.words) s.words.setText(does);
      for (const b of [s.button, s.edge]) { b.setAttribute('aria-label', does); b.title = !available[side] ? 'Open a book to see its sidebars' : keys ? does + ' (' + keys + ')' : does; }
      s.edge.toggle(available[side] && !open[side]);
      if (shown) need += s.width;
    }
    page.toggleClass('is-tight', need > 0 && page.clientWidth > 0 && page.clientWidth - need < PAGE);
  }

  function toggle(side) {
    if (!available[side]) return;
    open[side] = !open[side];
    try { win.localStorage.setItem(key(), JSON.stringify(open)); } catch { /* not remembered */ }
    apply();
  }

  const resized = () => apply();
  win.addEventListener('resize', resized);

  return {
    left: sides.left.el,
    right: sides.right.el,
    slots: { left: sides.left.slot, right: sides.right.slot },
    heads: { left: sides.left.head, right: sides.right.head },
    toggle,
    // name: whose choice to use. left, right: whether there is anything to show on that side here.
    show(name, left, right) {
      if (name !== book) {
        book = name;
        open = { left: true, right: true };
        try { Object.assign(open, JSON.parse(win.localStorage.getItem(key()) || '{}')); } catch { /* both open */ }
      }
      available = { left, right };
      apply();
    },
    destroy() { win.removeEventListener('resize', resized); },
  };
}

module.exports = { createLayout };
