'use strict';
const { setIcon } = require('obsidian');
// The Obsidian side of the Host contract (packages/core/src/host.js).
// It wraps the plugin object, so the core screens never touch the plugin class or Obsidian directly.
// Phase 3 of the shared core split: this grows one screen at a time.

/** @param {any} plugin The Writer's Den plugin. @returns {import('../packages/core/src/host').Host} */
function createHost(plugin) {
  return {
    today: () => plugin.today(),
    currentProjectPath: () => {
      const pf = plugin.projectFolder(plugin.contextFile());
      return pf ? pf.path : null;
    },
    allProjects: () => plugin.allProjects(),
    logSources: () => plugin.logSources(),
    openHistory: () => plugin.openHistory(),
    setIcon: (el, name) => setIcon(el, name),
    backLabel: (path) => plugin.backLabel(path),
    goProject: (el, path) => plugin.goProject(plugin.leafOf(el), path),
  };
}

module.exports = { createHost };
