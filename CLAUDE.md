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
import (Word and RTF to markdown, the PDF text layout guess).
Phase 2 is done: all plain logic is in packages/core/src/logic/. What it left in src/plugin.js on purpose: exEpub and
pdfToMarkdown (they need window.crypto and Obsidian's pdf.js, so they wait for the Host contract in phase 3), plus
the views, dialogs, editor extensions and the plugin class (phases 3 to 5).
The older tests in test/ get the core with CORE from test/core.js (plus fixture() and fakeCites(), a stand-in citation service). The stand-in plugin loader is gone (loader cleanup, part 3): citeBook, citeBookNote, citeSuggest and citeSourcesName are in ui/cite-book.js (createCiteBook(host), the Host's `cb`). New tests go in packages/core/test with fake-host.js.
The core is linted: no obsidian, electron, fs or path under packages/core/src (eslint.config.mjs).
Phase 3 started, one screen per pull request. Done: the Writing log, Writing history, Notepad, Organizer, Corkboard, Outline, Timeline, Wiki and Shelf screens (packages/core/src/ui/writing-log.js, history.js, notepad.js, organizer.js, corkboard.js, outline.js, timeline.js, wiki.js and shelf.js, taking (host, el); timeline-widgets.js holds the date boxes and the relationship-kind dropdown the Wiki shares),
the Host contract (packages/core/src/host.js, with src/host-obsidian.js and packages/core/test/fake-host.js beside it) and the log file maths
(packages/core/src/logic/log.js). packages/core/test/fake-dom.js is a tiny stand-in DOM for testing screens; number formatting is in logic/format.js and svgEl in ui/dom.js. The Host now has groups (ui, render, files, project, workspace, settings, notepad, outline, timeline, wiki, shelf); core menus are built with ui/menu.js and shown by host.ui.menu; the notepad file's reading and writing is in logic/notepad.js, the outline note's in logic/outline.js. The Notepad's dialogs (pick a note, edit a comment) are still plugin classes the Host opens, until phase 4. The Timeline tab (TimelineView) stays a thin plugin view that keeps the tab state and file watching; the plugin's own code (tlEdit, tlDataFor, openTimeline) still reads the open view through it. The Wiki tab (WikiView) is the same kind of thin view; the wiki name finder (wikiRegexes, wikiMatches) is now in logic/wiki.js. The Shelf (ShelfUI, also the slide-in drawer) takes (host, el); its constants are in logic/shelf.js. Phase 3 screens are all moved. exEpub (logic/export.js, takes the book id from its caller) and pdfToMarkdown (logic/import.js, takes the pdf.js loader from its caller; the Host's files.pdfToMarkdown supplies it) are in the core now. DESK_RAIL (logic/desk.js) and addFilesToFolder (ui/add-files.js, takes a Host) are in the core too. The stand-in loader (test/load-plugin.js) now serves only the tests that call plugin methods (chapters-folder, replace-in-project, citation-styles, source-not-found, timeline-end-dates, wiki-event-date, plugin-loads); it goes when those methods move (phase 4). The repo is an npm workspace now (packages/core is `@writers-den/core`, linked into node_modules; the plugin still reaches it by relative path, so the release is unchanged). Phase 3 is finished apart from the loader, which goes in phase 4.

Phase 4 (dialogs and menus) has begun. A dialog is built in the core and asks the Host for its window: `host.ui.dialog({ build(el, ctl) })` for a window the core fills, `host.ui.pick({ placeholder, items, text, onChoose })` for a search list. The plugin wraps them in `CoreDialog` and `CorePicker` (src/plugin.js). Done: the small ones in packages/core/src/ui/dialogs.js (name, text, new kind, delete event, note/folder/chapter-file pickers). Part 2: the project and file dialogs in ui/dialogs-project.js (New file, New Project, Compile, Move chapters into a folder, Add to this canvas); their constants KINDS and ACADEMIC_TEMPLATES are in logic/project.js; the Host gained project.create/compile/chapterMoveCandidates/moveChaptersToFolder/addChaptersToCanvas, ui.folderSuggest and workspace.showInFolder. Part 3: the wiki dialogs in ui/dialogs-wiki.js (Set wiki categories from folders, Where does this page appear, the rename-mentions question, Wiki spellings); the Host gained wiki.applyPlan/undoPlan, project.folderOf, files.normalizePath and a replace group (open, spellCheck, wikiProblem, ownRename) that stays until Replace in project itself moves. Part 4: the citation dialogs in ui/dialogs-cite.js (the source picker, Edit citation, the reference style choice); the Host gained ui.suggest (a search window the core drives: suggestions, render, choose, keys, mount) and a cite group (all, keyOf, item, source, insert, openFromActive, styleFor, setStyle). Edit citation does not touch CodeMirror: the plugin hands it a small editor object (slice, change, caret). The style dialog draws Obsidian's own settings markup by hand (setting-item rows). Part 5: Replace in project in ui/replace.js: the window (replaceDialog) and the work behind it (createReplace(host): files, scan, replace, undo, notice, wikiEntries/wikiFind/wikiProblem, spellCheck, nearScan, and the rename question: onRename/renameCheck/ownRename). It is the Host's `replace` group (host-obsidian builds it with createReplace(host) at the end of createHost), and it keeps what it remembers (last replace, own renames, window choices) itself. Its tests are packages/core/test/replace.test.js and replace-dialog.test.js; the old test/replace-in-project.test.js is gone. Part 6: the last small dialogs in ui/dialogs-misc.js: msAddDialog (Add existing files to a manuscript), msCommentDialog (Add comment), commentDialog (Send to Notepad), proseLegendDialog, writingLogDialog (the log in a window; its Pin button uses the new host.openLogSidebar). Tests: packages/core/test/dialogs-misc.test.js. Part 7: the last four right-click menus (Home's New, the manuscript References and chapter More, the Den's + Pane) use the core Menu list (ui/menu.js, now with setDisabled and showAtPosition) through host.ui.menu; the plugin no longer builds an Obsidian Menu itself. Loader cleanup 1: a project's files (chapters folder, the Shelf's order via folderOrder/writeOrderFile, chapter numbers, moving older chapters, syncOutlineOrder, exCollect, findOutlines/findManuscripts) are in ui/project.js (createProjectFiles(host), the Host's `pf`); the plugin's methods of the same names just call it. countWords is in logic/words.js. Tests: packages/core/test/project-files.test.js. Loader cleanup 2: making a new project (createProject, academic too), wikiTemplate and wikiLinkEvent are in ui/project-create.js (createProjectCreate(host), the Host's `pc`); the plugin's createProject only opens the result. Tests: packages/core/test/project-create.test.js. Still on the old loader (test/load-plugin.js): only the citation book helpers (citation-styles, source-not-found).
Not yet set up: npm workspaces (waiting for phase 3, when the plugin becomes its own package).
Plugin version 0.9.5.

Phase 5 (editor extensions) has begun: the rules go in packages/core/src/editor/ (taking a document shaped like CodeMirror's Text, so no CodeMirror or Obsidian), and src/plugin.js keeps only the part that turns the result into CodeMirror decorations. Done: the wiki underline (editor/wiki-marks.js: frontmatterEnd, wikiMarks) and the prose check (editor/prose.js: proseMarks, proseStats, proseSentences, proseLine, syllables) and citations in the text (editor/cite-marks.js: citeMarks) and comment highlights (editor/comment-marks.js: commentMarks, passageRegex) and the writing modes' decisions (editor/writing-modes.js: shouldCenter for typewriter scrolling, hemKeyLocked and hemInputLocked for Hemingway). Phase 5 is complete. Requirement from the user for the desktop app's editor (phase 8): files stay Markdown; the editor accepts Markdown syntax and shows it like Obsidian's Live Preview (the default); it takes the usual shortcuts (Ctrl/Cmd+B bold, I italic, U underline, and so on) and shows a small formatting menu (B, I, U, ...) when text is selected. The desktop editor is likely CodeMirror 6 too (the library Obsidian uses), which would let the core's editor extensions be shared as they are.
