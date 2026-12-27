'use strict';
// The two sidebars around the page: open or closed (remembered for each book), their buttons, the thin tab left at
// the edge of a closed one, and floating over the page when the window is too narrow for all three.
// As in Obsidian, a button stays in its corner of the window: at the top of its sidebar while that is open, at the
// end of the tab bar while it is closed.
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

function createLayout(page, main, { win }) {
  const sides = {};
  let book = '', available = { left: false, right: false }, open = { left: true, right: true };
  const key = () => 'wd-sidebars:' + book;

  for (const [side, width, label, shortcut] of [['left', LEFT, 'Sidebar', '\\'], ['right', RIGHT, 'Right sidebar', 'Shift+\\']]) {
    const el = createEl('aside', { cls: 'wd-sidebar wd-' + side, attr: { 'aria-label': label } });
    const title = label + ' (' + (win.navigator.platform.startsWith('Mac') ? 'Cmd+' : 'Ctrl+') + shortcut + ')';
    const button = createEl('button', { cls: 'wd-toggle wd-toggle-' + side, attr: { 'aria-label': title, title } });
    button.appendChild(toggleIcon(win.document, side));
    const head = el.createDiv({ cls: 'wd-side-head' });
    const slot = createSpan({ cls: 'wd-slot wd-slot-' + side });
    const edge = createEl('button', { cls: 'wd-edge wd-edge-' + side, attr: { 'aria-label': title, title } });
    for (const b of [button, edge]) b.addEventListener('click', () => toggle(side));
    sides[side] = { el, head, slot, button, edge, width };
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
      s.slot.toggle(available[side] && !shown);
      s.button.toggle(available[side]);
      s.button.toggleClass('is-off', !open[side]);
      s.button.setAttribute('aria-pressed', String(open[side]));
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
