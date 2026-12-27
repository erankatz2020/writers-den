'use strict';
// The paper (the app's colours). For now it follows the computer: Lamplight when it is dark, Parchment when it is light.
// theme-light / theme-dark are the class names the core's styles look for.
function followSystemPaper(win) {
  const dark = win.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const body = win.document.body;
    body.dataset.paper = dark.matches ? 'lamplight' : 'parchment';
    body.classList.toggle('theme-dark', dark.matches);
    body.classList.toggle('theme-light', !dark.matches);
  };
  dark.addEventListener('change', apply);
  apply();
}

module.exports = { followSystemPaper };
