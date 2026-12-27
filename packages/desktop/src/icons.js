'use strict';
// The icons the core asks for by name (the Lucide names Obsidian uses), drawn from the lucide package.
const { icons, createElement } = require('lucide');

const pascal = (name) => String(name).replace(/(^|-)([a-z0-9])/g, (m, dash, c) => c.toUpperCase());

function setIcon(el, name) {
  while (el.firstChild) el.removeChild(el.firstChild);
  const node = icons[pascal(name)];
  if (node) el.appendChild(createElement(node, { class: 'svg-icon', 'aria-hidden': 'true' }));
}

module.exports = { setIcon };
