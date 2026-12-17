'use strict';
// A Host (see packages/core/src/host.js) that needs no Obsidian, for tests. Every method can be replaced.
// Keep it in step with the contract: a method added to host.js is added here too.
function fakeHost(over = {}) {
  const calls = [];
  const host = {
    calls,
    today: () => '2026-03-15',
    currentProjectPath: () => null,
    allProjects: () => [],
    logSources: async () => [],
    openHistory: () => { calls.push('openHistory'); },
    ...over,
  };
  return host;
}
module.exports = { fakeHost };
