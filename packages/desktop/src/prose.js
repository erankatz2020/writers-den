'use strict';
// The prose check: the core's marks in the editor and its card saying why, the count on the Den bar's button,
// and the switch. The first time it is turned on, the legend says what the colours mean.
const { EditorView } = require('@codemirror/view');
const { proseStats } = require('../../core/src/editor/prose');
const { proseExtension, proseTip } = require('../../core/src/editor/prose-extension');
const { proseLegendDialog } = require('../../core/src/ui/dialogs-misc');

/** @param {object} o win, settings, host, tabs() (the tabs, once made), onChange() when the button's words change. */
function createProse({ win, settings, host, tabs, onChange }) {
  const off = [];
  let version = 0, info = null, timer = null;
  proseTip({
    listen: (type, fn, capture) => { win.document.addEventListener(type, fn, capture); off.push(() => win.document.removeEventListener(type, fn, capture)); },
    register: (fn) => off.push(fn),
  });

  // Counted a moment after the typing stops.
  function count(wait = 700) {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      const options = settings.get().prose;
      info = options.on && tabs() && tabs().activeFile() ? proseStats(tabs().activeText(), options) : null;
      onChange();
    }, wait);
  }

  return {
    extensions: [proseExtension(host, { version: () => version }), EditorView.updateListener.of((u) => { if (u.docChanged && settings.get().prose.on) count(); })],
    count,
    // The settings changed: draw the marks again.
    refresh() {
      version++;
      if (tabs()) tabs().repaint();
      count(0);
    },
    toggle() {
      const options = settings.get().prose, first = !options.on && !options.seen;
      options.on = !options.on;
      if (first) options.seen = true;
      settings.save().catch((e) => console.error(e));
      this.refresh();
      onChange();
      if (first) proseLegendDialog(host);
    },
    legend: () => proseLegendDialog(host),
    label() {
      if (!settings.get().prose.on || !info) return 'Prose';
      const level = info.grade === null ? Math.round(info.avg) + ' w/sentence' : 'grade ' + Math.round(info.grade);
      return 'Prose · ' + level + (info.long ? ' · ' + info.long + ' long' : '');
    },
    destroy() { win.clearTimeout(timer); for (const fn of off.splice(0)) fn(); },
  };
}

module.exports = { createProse };
