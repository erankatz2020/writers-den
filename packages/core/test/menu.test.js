'use strict';
// The core's context menu list: it only collects items; the host draws them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Menu } = require('../src/ui/menu');
const { fakeHost } = require('./fake-host');

test('items, separators, checked and disabled are handed to the host at the mouse', () => {
  const h = fakeHost(); let hit = 0;
  const m = new Menu(h);
  m.addItem((i) => i.setTitle('Open').setIcon('file').onClick(() => hit++));
  m.addSeparator();
  m.addItem((i) => i.setTitle('Pane').setChecked(true));
  m.addItem((i) => i.setTitle('Nothing yet').setDisabled(true));
  m.showAtMouseEvent({ clientX: 1 });
  const items = h.state.menu;
  assert.equal(items.length, 4);
  assert.deepEqual([items[0].title, items[0].icon], ['Open', 'file']);
  assert.equal(items[1].separator, true);
  assert.equal(items[2].checked, true);
  assert.equal(items[3].disabled, true);
  items[0].onClick(); assert.equal(hit, 1);
});

test('with no mouse, a menu can open at a place on the screen', () => {
  const h = fakeHost();
  new Menu(h).addItem((i) => i.setTitle('A')).showAtPosition({ x: 5, y: 9 });
  assert.equal(h.state.menu.length, 1);
  assert.deepEqual(h.state.menuAt, { x: 5, y: 9 });
});
