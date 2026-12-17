'use strict';
// A very small stand-in for the DOM, with the helpers Obsidian adds (createDiv, createEl, createSpan, empty, setText).
// It is enough to draw a core screen in a test and read back what it wrote. Not a browser.
class FakeEl {
  constructor(tag = 'div', opts = {}, parent = null) {
    this.tag = tag; this.parent = parent; this.children = []; this.listeners = {};
    this.cls = opts.cls || ''; this.text = opts.text || ''; this.attr = opts.attr || {};
    this.value = opts.value !== undefined ? opts.value : ''; this.selected = false; this.style = {};
  }
  get isConnected() { return true; }
  createEl(tag, opts = {}) { const e = new FakeEl(tag, opts, this); this.children.push(e); return e; }
  createDiv(opts = {}) { return this.createEl('div', opts); }
  createSpan(opts = {}) { return this.createEl('span', opts); }
  empty() { this.children = []; }
  appendChild(c) { this.children.push(c); return c; }
  setText(t) { this.text = t; }
  addClass(c) { this.cls = (this.cls + ' ' + c).trim(); }
  addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn(); }
  // everything under this element, in order
  all() { const out = []; const walk = (e) => { for (const c of e.children) { out.push(c); if (c.children) walk(c); } }; walk(this); return out; }
  byClass(c) { return this.all().filter((e) => e.cls.split(/\s+/).includes(c)); }
  // the text of this element and everything inside it
  textAll() { return [this.text, ...this.children.map((c) => (c.textAll ? c.textAll() : c.textContent || ''))].filter(Boolean).join(' '); }
}
module.exports = { FakeEl };
