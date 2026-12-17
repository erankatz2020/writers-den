# Writer's Den

A long-form writing tool on plain markdown files. One repo, three packages:

- packages/core: everything that works without a host. Logic, UI classes, CodeMirror 6
  editor extensions, styles. Never import obsidian, electron, or Node's fs/path here.
- packages/obsidian: the Obsidian plugin. The Plugin class, ItemView and Modal wrappers,
  the settings tab, and host-obsidian.js. Only this package imports obsidian.
- packages/desktop: the Electron app (not started). Only this package imports electron,
  except the PDF export call in host-obsidian.js.

## Where code goes
- Pure functions (citations, reference files, timeline maths, chapters, wiki names,
  replace, import/export) -> core/src/logic/, with a test in core/test/.
- Anything that draws a view -> core/src/ui/ as a class taking (host, el).
  The Obsidian ItemView only creates it in onOpen and cleans up in onClose.
- Dialog and menu bodies -> core, returning a promise. The Modal/Menu wrapper -> plugin.
- Editor features -> core/src/editor/ as CodeMirror 6 extensions. Ask the host which
  file an editor shows; never read Obsidian editor fields from core.
- Commands, ribbon, settings tab, registerView, vault events -> packages/obsidian.
- Any new need from the outside world -> add it to the Host contract in core/src/host.js,
  implement it in host-obsidian.js and in the fake host used by tests.

## Rules
- Plain JavaScript (CommonJS), no TypeScript. JSDoc types for the Host contract.
- No runtime dependencies in core or the plugin. obsidian, electron and @codemirror/*
  stay external in the plugin bundle.
- CSS uses --wd-* variables; styles/obsidian-vars.css maps them to Obsidian's.
- The plugin must work after every change: npm test, npm run lint, npm run build,
  then docs/manual-check.md in a test vault before a release.
- Release files stay main.js, styles.css and manifest.json. manifest.json and
  versions.json stay at the repo root.
- The split moves code only. No new features or behaviour changes in a split pull request.
- UI text: English; the plugin also supports Hebrew (right-to-left), so keep dir="auto"
  and per-paragraph direction handling intact.

## Where the split stands
Phase 0 done: test/plugin-loads.test.js, docs/manual-check.md and this file are in.
Phase 1 done: esbuild bundles src/plugin.js into main.js; styles.css is still a copy. Released in: not yet.
Phase 2 started, one area per pull request. Moved into packages/core/src/logic/: chapters, replace (find and replace across a project), hebrew (the shared prefix pattern), timeline (dates, events, tracks, relationships, calendar, story player), wiki (categories, names, aliases, templates, finding names without an entry), cite (finding @keys, locators, clusters, styles, bibliography text; refFamily stays there because it and the citation code need each other), refs (reading BibTeX, CSL JSON and RIS files; formatting a source in a style).
export (building a Word, ePub, HTML, Markdown or plain-text book from chapters; the zip writer; footnotes).
Still in src/plugin.js: import (Word, RTF, PDF text), and exEpub (it makes the book's id with window.crypto, which the core can't use until the Host contract in phase 3).
The tests that still need test/load-plugin.js stay there; the loader goes when the last area has moved.
The core is linted: no obsidian, electron, fs or path under packages/core/src (eslint.config.mjs).
Not yet set up: npm workspaces (waiting for phase 3, when the plugin becomes its own package).
Plugin version 0.9.2.
