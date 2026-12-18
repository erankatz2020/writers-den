'use strict';
// Write a file a formatted view owns, but only if it still holds what the view last saw. `files` is anything with
// process(file, fn) (the Host's `files`, or Obsidian's vault). If it changed elsewhere
// (Sync, another pane) in the meantime, leave it alone instead of overwriting it. Returns false on such a clash.
async function writeIfUnchanged(files, file, expected, out) {
  let clash = false;
  await files.process(file, (cur) => { if (cur !== expected) { clash = true; return cur; } return out; });
  return !clash;
}

module.exports = { writeIfUnchanged };
