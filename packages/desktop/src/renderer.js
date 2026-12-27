'use strict';
// The window's own script, bundled by scripts/build-desktop.js. For now an empty room: the screens come in later steps.
const { installDomHelpers } = require('./dom-helpers');
const { followSystemPaper } = require('./paper');

installDomHelpers(window);
followSystemPaper(window);
document.body.createDiv({ cls: 'wd-empty', text: "Writer's Den" });
