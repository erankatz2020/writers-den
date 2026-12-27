'use strict';
// The core's screens draw with the helpers Obsidian adds to the page (createDiv, addClass, setText and so on).
// A plain browser window has none of them, so the desktop app adds its own before any screen draws.

const classList = (c) => (Array.isArray(c) ? c : String(c).split(/\s+/)).filter(Boolean);

function installDomHelpers(win) {
  const doc = win.document;
  // Obsidian's helpers never replace something the browser already has.
  const add = (target, methods) => {
    for (const name of Object.keys(methods)) {
      if (!(name in target)) Object.defineProperty(target, name, { value: methods[name], writable: true, configurable: true });
    }
  };

  // o: a class string, or { cls, text, attr, type, value, title, placeholder, href, parent, prepend }
  const make = (parent, tag, o, callback) => {
    const info = typeof o === 'string' ? { cls: o } : (o || {});
    const el = doc.createElement(tag);
    if (info.cls) el.classList.add(...classList(info.cls));
    if (info.text !== undefined) el.setText(info.text);
    if (info.attr) el.setAttrs(info.attr);
    for (const key of ['type', 'value', 'title', 'placeholder', 'href']) {
      if (info[key] !== undefined) el.setAttribute(key, String(info[key]));
    }
    const into = info.parent || parent;
    if (into) {
      if (info.prepend) into.insertBefore(el, into.firstChild);
      else into.appendChild(el);
    }
    if (callback) callback(el);
    return el;
  };

  // Elements and fragments can both make children.
  const makers = {
    createEl(tag, o, callback) { return make(this, tag, o, callback); },
    createDiv(o, callback) { return make(this, 'div', o, callback); },
    createSpan(o, callback) { return make(this, 'span', o, callback); },
  };
  add(win.Node.prototype, {
    ...makers,
    empty() { while (this.firstChild) this.removeChild(this.firstChild); },
    detach() { if (this.parentNode) this.parentNode.removeChild(this); },
    appendText(text) { this.appendChild(doc.createTextNode(text)); },
    instanceOf(type) { return this instanceof type; },
  });

  // Element, not HTMLElement: drawings (SVG) need the class helpers too.
  add(win.Element.prototype, {
    setText(text) {
      if (text && typeof text === 'object') { this.empty(); this.appendChild(text); }
      else this.textContent = text;
    },
    addClass(...c) { this.classList.add(...c.flatMap(classList)); },
    addClasses(c) { this.classList.add(...classList(c)); },
    removeClass(...c) { this.classList.remove(...c.flatMap(classList)); },
    removeClasses(c) { this.classList.remove(...classList(c)); },
    toggleClass(c, on) { for (const name of classList(c)) this.classList.toggle(name, !!on); },
    hasClass(c) { return this.classList.contains(c); },
    setAttr(name, value) {
      if (value === null || value === undefined || value === false) this.removeAttribute(name);
      else this.setAttribute(name, value === true ? '' : String(value));
    },
    setAttrs(attrs) { for (const name of Object.keys(attrs)) this.setAttr(name, attrs[name]); },
    getAttr(name) { return this.getAttribute(name); },
    toggle(show) { this.style.display = show ? '' : 'none'; },
    show() { this.style.display = ''; },
    hide() { this.style.display = 'none'; },
    setCssStyles(styles) { Object.assign(this.style, styles); },
    setCssProps(props) { for (const name of Object.keys(props)) this.style.setProperty(name, props[name]); },
  });

  add(win, {
    createEl: (tag, o, callback) => make(null, tag, o, callback),
    createDiv: (o, callback) => make(null, 'div', o, callback),
    createSpan: (o, callback) => make(null, 'span', o, callback),
    createFragment: (callback) => { const f = doc.createDocumentFragment(); if (callback) callback(f); return f; },
  });
  // Obsidian's names for the window and page the writer is in. The desktop app has one of each per window.
  add(win, { activeWindow: win, activeDocument: doc });
}

module.exports = { installDomHelpers };
