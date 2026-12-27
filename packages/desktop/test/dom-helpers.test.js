'use strict';
// A stand-in window with just enough of Node and Element for the helpers to sit on.
const test = require('node:test');
const assert = require('node:assert');
const { installDomHelpers } = require('../src/dom-helpers');

function standInWindow() {
  class Node {
    constructor() { this.childNodes = []; this.parentNode = null; }
    get firstChild() { return this.childNodes[0] || null; }
    appendChild(c) { return this.insertBefore(c, null); }
    insertBefore(c, ref) { c.parentNode = this; this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, c); return c; }
    removeChild(c) { this.childNodes.splice(this.childNodes.indexOf(c), 1); c.parentNode = null; return c; }
    set textContent(t) { this.childNodes = []; this.text = String(t); }
    get textContent() { return this.text || ''; }
  }
  class Element extends Node {
    constructor(tag) {
      super();
      this.tag = tag; this.attrs = {}; this.style = {};
      const set = new Set();
      this.classList = {
        set, add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)),
        contains: (c) => set.has(c), toggle: (c, on) => (on ? set.add(c) : set.delete(c)),
      };
    }
    setAttribute(k, v) { this.attrs[k] = v; }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
  }
  const document = {
    createElement: (tag) => new Element(tag),
    createDocumentFragment: () => new Node(),
    createTextNode: (t) => { const n = new Node(); n.text = t; return n; },
  };
  const win = { Node, Element, document };
  installDomHelpers(win);
  return win;
}

test('createDiv and createEl make a child with class, text and attributes', () => {
  const win = standInWindow(), root = win.document.createElement('div');
  const box = root.createDiv({ cls: 'a b', text: 'Hello', attr: { dir: 'auto', 'data-x': 1, hidden: false } });
  assert.strictEqual(root.childNodes[0], box);
  assert.deepStrictEqual([...box.classList.set], ['a', 'b']);
  assert.strictEqual(box.textContent, 'Hello');
  assert.deepStrictEqual(box.attrs, { dir: 'auto', 'data-x': '1' });
  const input = root.createEl('input', { type: 'text', value: 'v', prepend: true });
  assert.strictEqual(root.firstChild, input);
  assert.deepStrictEqual(input.attrs, { type: 'text', value: 'v' });
  assert.ok(root.createSpan('only-a-class').hasClass('only-a-class'));
});

test('class, show and empty helpers', () => {
  const win = standInWindow(), el = win.document.createElement('div');
  el.addClass('one two');
  el.toggleClass('two', false);
  assert.deepStrictEqual([...el.classList.set], ['one']);
  el.hide();
  assert.strictEqual(el.style.display, 'none');
  el.toggle(true);
  assert.strictEqual(el.style.display, '');
  el.createDiv();
  el.empty();
  assert.strictEqual(el.childNodes.length, 0);
});

test('the window gets fragments, free-standing elements and the active page', () => {
  const win = standInWindow();
  assert.strictEqual(win.activeWindow, win);
  assert.strictEqual(win.activeDocument, win.document);
  assert.strictEqual(win.createDiv({ cls: 'x' }).parentNode, null);
  const frag = win.createFragment();
  frag.createDiv({ text: 'in a fragment' });
  assert.strictEqual(frag.childNodes.length, 1);
});
