'use strict';
// Html that came from outside (a reference list entry from Zotero), added as plain formatting only: the listed tags,
// with no attribute but the class. Anything else keeps its text and loses the tag; scripts and styles go entirely.
const KEEP = new Set(['DIV', 'SPAN', 'P', 'BR', 'I', 'B', 'EM', 'STRONG', 'SUP', 'SUB']);
const DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT']);

function addSafeHtml(el, html) {
  const doc = el.ownerDocument;
  const parsed = new doc.defaultView.DOMParser().parseFromString(String(html || ''), 'text/html');
  const copy = (from, to) => {
    for (const node of from.childNodes) {
      if (node.nodeType === 3) to.appendChild(doc.createTextNode(node.nodeValue));
      else if (node.nodeType === 1 && !DROP.has(node.tagName)) {
        if (!KEEP.has(node.tagName)) { copy(node, to); continue; }
        const out = to.appendChild(doc.createElement(node.tagName.toLowerCase()));
        if (node.getAttribute('class')) out.setAttribute('class', node.getAttribute('class'));
        copy(node, out);
      }
    }
  };
  copy(parsed.body, el);
}

module.exports = { addSafeHtml };
