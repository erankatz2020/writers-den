'use strict';
// A very small stand-in for the DOM, with the helpers Obsidian adds (createDiv, createEl, createSpan, empty, setText).
// It is enough to draw a core screen in a test and read back what it wrote. Not a browser.
class FakeEl {
  constructor(tag = 'div', opts = {}, parent = null) {
    this.dataset = {};
    this.tag = tag; this.parent = parent; this.children = []; this.listeners = {};
    this.cls = opts.cls || ''; this.text = opts.text || ''; this.attr = opts.attr || {};
    for (const k of Object.keys(this.attr)) if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = this.attr[k];
    this.value = opts.value !== undefined ? opts.value : ''; this.selected = false; this.style = { setProperty() {}, removeProperty() {} }; this.tabIndex = 0; this.disabled = false;
  }
  get isConnected() { return true; }
  createEl(tag, opts = {}) { const e = new FakeEl(tag, opts, this); this.children.push(e); if (tag === 'option' && this.tag === 'select' && this.children.length === 1) this.value = e.value; return e; }
  createDiv(opts = {}) { return this.createEl('div', opts); }
  createSpan(opts = {}) { return this.createEl('span', opts); }
  empty() { this.children = []; }
  appendChild(c) { this.children.push(c); return c; }
  setText(t) { this.text = t; }
  appendText(t) { this.children.push({ textContent: t, cls: '' }); }
  addClass(c) { if (!this.cls.split(/\s+/).includes(c)) this.cls = (this.cls + ' ' + c).trim(); }
  removeClass(c) { this.cls = this.cls.split(/\s+/).filter((x) => x && x !== c).join(' '); }
  setAttribute(k, v) { this.attr[k] = v; }
  removeAttribute(k) { delete this.attr[k]; }
  setAttr(k, v) { this.attr[k] = v; }
  getAttribute(k) { return this.attr[k] === undefined ? null : this.attr[k]; }
  contains(e) { return e === this || this.all().includes(e); }
  get ownerDocument() { return { body: new FakeEl('body'), createElementNS: (ns, tag) => new FakeEl(tag), defaultView: { setTimeout: (fn) => { fn(); return 0; } }, addEventListener() {}, removeEventListener() {}, activeElement: null }; }
  after(n) { if (!this.parent) return; if (n.parent) n.parent.children = n.parent.children.filter((c) => c !== n); const i = this.parent.children.indexOf(this); this.parent.children.splice(i + 1, 0, n); n.parent = this.parent; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  replaceWith(n) { if (!this.parent) return; const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children[i] = n; n.parent = this.parent; }
  querySelector(sel) { if (!sel.startsWith('.')) return this.all().find((e) => e.tag === sel) || null; const c = sel.replace(/^\./, ''); return this.all().find((e) => e.cls.split(/\s+/).includes(c)) || null; }
  get parentElement() { return this.parent; }
  closest(sel) { const c = sel.replace(/^\./, ''); if (this.cls.split(/\s+/).includes(c)) return this; return this.parent ? this.parent.closest(sel) : null; }
  toggle(show) { this.hidden = !show; }
  querySelectorAll(sel) { const cs = sel.split(',').map((x) => x.trim().split('.').pop()); return this.all().filter((e) => cs.some((c) => e.cls.split(/\s+/).includes(c))); }
  focus() {}
  hide() { this.hidden = true; }
  show() { this.hidden = false; }
  getBoundingClientRect() { return { left: 0, width: 0, top: 0, height: 0 }; }
  toggleClass(c, on) { if (on) this.addClass(c); else this.removeClass(c); }
  scrollIntoView() {}
  setCssProps() {}
  select() {}
  setSelectionRange() {}
  addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); }
  dispatchEvent(ev) { for (const fn of this.listeners[ev && ev.type || 'change'] || []) fn(ev || {}); }
  click() { for (const fn of this.listeners.click || []) fn({ stopPropagation() {}, preventDefault() {}, metaKey: false, ctrlKey: false }); }
  // everything under this element, in order
  all() { const out = []; const walk = (e) => { for (const c of e.children) { out.push(c); if (c.children) walk(c); } }; walk(this); return out; }
  byClass(c) { return this.all().filter((e) => e.cls.split(/\s+/).includes(c)); }
  // the text of this element and everything inside it
  textAll() { return [this.text, ...this.children.map((c) => (c.textAll ? c.textAll() : c.textContent || ''))].filter(Boolean).join(' '); }
}
// the screens use window for timers
if (!global.window) global.window = { setTimeout, clearTimeout, requestAnimationFrame: (f) => setTimeout(f, 0) };
if (!global.activeDocument) global.activeDocument = { createDocumentFragment: () => new FakeEl() };
if (!global.Event) global.Event = class { constructor(type) { this.type = type; } };

module.exports = { FakeEl };
