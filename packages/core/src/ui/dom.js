'use strict';
// Small drawing helpers shared by core screens. Moved out of src/plugin.js unchanged (phase 3).
function svgEl(parent, name, attrs, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}

module.exports = { svgEl };
