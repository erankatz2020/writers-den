# Writing Room

A writing environment for [Obsidian](https://obsidian.md), built on plain markdown: one file per chapter, English and Hebrew (right-to-left) side by side. It aims for the feel of a book-writing app such as Scrivener while every note stays an ordinary `.md` file you can open anywhere.

Plain JavaScript, no build step, no dependencies, no network access. Desktop only. Work in progress (v0.1).

## What it does

**Writing**
- Focus band, typewriter scrolling, paper / sepia / night looks and an outlined "page" look, scoped to the writing pane.
- Zen mode (hides the window chrome), per-pane text size, optional soft typing sounds.
- Hemingway lock mode (draft only goes forward), with separate locks per key.
- Prose check: highlights long sentences, adverbs, passive voice, filler words and doubled words (English); long sentences and doubled words (Hebrew). Reading grade in the status bar.
- Wiki underline: names and aliases of notes with `type: wiki` are underlined in your chapters; Cmd/Ctrl+click opens the page. Hebrew prefixes are handled.

**Project tools**
- Drawer: a file browser (grid, list, details) with manual order, nesting, colors, tags, favorites and descriptions. Docks in the sidebar or slides in from the left.
- Organizer tab: a table of notes with live words, target %, read time, flag, description and any frontmatter property; sort, filter, bulk edit, undo.
- Corkboard tab: notes as index cards; drag to reorder.
- Outline tab: one markdown note (`# Act`, `## [[Chapter]]`) that owns the chapter order; planned chapters become files with one click.
- Scratchpad: per-project tasks and notes with comments, slide-in from the right.
- Writing sessions (timer, word goal), writing log and History tab (daily / monthly / yearly / calendar, words added and deleted).

## Conventions

- A **project** is a folder containing `_project.md`.
- Files whose names start with `_` or `.` are plugin bookkeeping and hidden from the Drawer: `_order.md` (manual order), `_scratchpad.md`, `_writing-log.md`.
- Metadata lives in frontmatter: `type` (`manuscript`, `outline`, `wiki`, `cards`), `description`, `tags`, `favorite`, `flag` (`draft` / `revise` / `done`), `target` (words), `aliases`.

## Install (manual)

1. Create `<your vault>/.obsidian/plugins/writing-room/`.
2. Copy `main.js`, `manifest.json` and `styles.css` into it.
3. Reload Obsidian and enable **Writing Room** under Settings, Community plugins.

Commands are in the command palette under their feature names (for example "Organizer: open in a tab", "Prose check: on/off").

## Known limits

- Tested by hand in a single test vault; no automated tests yet.
- Added/deleted word counts are the net change per short interval, not an exact diff.
- The outline sets chapter order one way (outline to `_order.md`); reordering in the Drawer does not update the outline.
- Export is not part of this plugin.

## License

MIT, see `LICENSE`.
