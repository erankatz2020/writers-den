'use strict';
// The paper (the app's colours) and the writing text: what the Appearance settings change.
// theme-light / theme-dark are the class names the core's styles look for.
const DARK = ['lamplight', 'library'];
const NAMED = ['parchment', ...DARK];

function createPaper(win, onChange = () => {}) {
  const dark = win.matchMedia('(prefers-color-scheme: dark)');
  let settings = {};
  const apply = () => {
    const body = win.document.body;
    const auto = dark.matches ? (DARK.includes(settings.denDark) ? settings.denDark : 'lamplight') : 'parchment';
    const paper = NAMED.includes(settings.paper) ? settings.paper : auto;
    body.dataset.paper = paper;
    body.classList.toggle('theme-dark', DARK.includes(paper));
    body.classList.toggle('theme-light', !DARK.includes(paper));
    // An empty value leaves the stylesheet's own.
    const put = (name, value) => (value ? body.style.setProperty(name, value) : body.style.removeProperty(name));
    put('--wd-writing-size', settings.fontSize > 0 ? settings.fontSize + 'px' : '');
    put('--wd-writing-width', settings.textWidth > 0 ? settings.textWidth + 'px' : '');
    put('--wd-writing-line', settings.lineHeight > 0 ? String(settings.lineHeight) : '');
    put('--wd-writing-font', String(settings.font || '').trim());
    onChange();
  };
  dark.addEventListener('change', apply);
  apply();
  return { use: (next) => { settings = next || {}; apply(); } };
}

module.exports = { createPaper };
