'use strict';
// The paper (the app's colours) and the writing text: what the Appearance settings change.
// theme-light / theme-dark are the class names the core's styles look for.
const DARK = ['lamplight', 'library'];
// [setting, its name in menus]
const PAPERS = [['auto', 'Auto (follow the computer)'], ['parchment', 'Parchment (light)'], ['white', 'White (light, plain)'], ['lamplight', 'Lamplight (dark, amber)'], ['library', 'Library (dark, green)']];
const START = 'wd-paper';   // the last paper, so the window opens in it before the library's settings are read

const isDark = (paper) => DARK.includes(paper);
/** The paper a setting stands for. night: the computer itself is dark. */
function paperFor(setting, denDark, night) {
  if (setting !== 'auto' && PAPERS.some(([id]) => id === setting)) return setting;
  return night ? (isDark(denDark) ? denDark : 'lamplight') : 'parchment';
}

/** Light to dark or back: { paper, paperWas }. It goes back to what the writer had (Auto too), if that is the other look. */
function otherLook({ paper, paperWas, denDark }, night) {
  const dark = isDark(paperFor(paper, denDark, night));
  const back = paperWas && isDark(paperFor(paperWas, denDark, night)) !== dark ? paperWas : '';
  return { paper: back || (dark ? 'parchment' : paperFor('auto', denDark, true)), paperWas: paper };
}

function createPaper(win, onChange = () => {}) {
  const dark = win.matchMedia('(prefers-color-scheme: dark)');
  let settings = {};
  try { settings = JSON.parse(win.localStorage.getItem(START)) || {}; } catch { /* Auto */ }
  const apply = () => {
    const body = win.document.body;
    const paper = paperFor(settings.paper, settings.denDark, dark.matches);
    body.dataset.paper = paper;
    body.classList.toggle('theme-dark', isDark(paper));
    body.classList.toggle('theme-light', !isDark(paper));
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
  return {
    use(next) {
      settings = next || {};
      try { win.localStorage.setItem(START, JSON.stringify({ paper: settings.paper, denDark: settings.denDark })); } catch { /* opens in Auto */ }
      apply();
    },
    get dark() { return isDark(win.document.body.dataset.paper); },
    other: () => otherLook(settings, dark.matches),
  };
}

module.exports = { createPaper, paperFor, otherLook, PAPERS };
