'use strict';
// The two sidebars around the page: open or closed (remembered for each book), their buttons, the thin tab left at
// the edge of a closed one, and floating over the page when the window is too narrow for all three.
const LEFT = 236, RIGHT = 288, PAGE = 620;

function createLayout(page, main, { win, setIcon }) {
  const sides = {};
  let book = '', available = { left: false, right: false }, open = { left: true, right: true };
  const key = () => 'wd-sidebars:' + book;

  for (const [side, width, icon, label, shortcut] of [['left', LEFT, 'panel-left', 'Sidebar', '\\'], ['right', RIGHT, 'panel-right', 'Right sidebar', 'Shift+\\']]) {
    const el = createEl('aside', { cls: 'wd-sidebar wd-' + side, attr: { 'aria-label': label } });
    const title = label + ' (' + (win.navigator.platform.startsWith('Mac') ? 'Cmd+' : 'Ctrl+') + shortcut + ')';
    const button = createEl('button', { cls: 'wd-toggle wd-toggle-' + side, attr: { 'aria-label': title, title } });
    setIcon(button, icon);
    const edge = createEl('button', { cls: 'wd-edge wd-edge-' + side, attr: { 'aria-label': title, title } });
    for (const b of [button, edge]) b.addEventListener('click', () => toggle(side));
    sides[side] = { el, button, edge, width };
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
    buttons: { left: sides.left.button, right: sides.right.button },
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
