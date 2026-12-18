'use strict';
// A context menu the core screens can build the way they built Obsidian's: m.addItem((i) => i.setTitle(..).setIcon(..)
// .setChecked(..).onClick(..)), m.addSeparator(), m.showAtMouseEvent(e). It only collects the items; the host
// (host.ui.menu) draws them. Phase 3 of the shared core split; phase 4 turns the other menus into lists the same way.
class MenuItem {
  constructor() { this.spec = {}; }
  setTitle(t) { this.spec.title = t; return this; }
  setIcon(i) { this.spec.icon = i; return this; }
  setDisabled(d) { this.spec.disabled = !!d; return this; }
  setChecked(c) { this.spec.checked = !!c; return this; }
  onClick(fn) { this.spec.onClick = fn; return this; }
  // Colour the item's icon; 'fill' also fills the icon's shape (used for flags).
  setIconColor(color, mode) { this.spec.iconColor = color; this.spec.iconFill = mode === 'fill'; return this; }
}

class Menu {
  constructor(host) { this.host = host; this.items = []; }
  addItem(cb) { const it = new MenuItem(); cb(it); this.items.push(it.spec); return this; }
  addSeparator() { this.items.push({ separator: true }); return this; }
  showAtMouseEvent(e) { this.host.ui.menu(e, this.items); }
  // Where there is no mouse (a key press): at a place on the screen, {x, y}.
  showAtPosition(pos) { this.host.ui.menu(pos, this.items); }
}

module.exports = { Menu, MenuItem };
