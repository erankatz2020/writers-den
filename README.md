# Writer’s Den

A writing room for [Obsidian](https://obsidian.md), built on plain markdown. One file per chapter, English and Hebrew (right-to-left) side by side, and every note stays an ordinary `.md` file you can open anywhere. It aims for the feel of a book-writing app such as Scrivener, without leaving your vault.

Plain JavaScript, no build step, no dependencies. The only internet request is the Ko-fi button at the bottom of the settings page, which loads an image from ko-fi.com. Citations talk to the Zotero app on your own computer (`127.0.0.1`), never to the internet. Desktop only. Still in active development, so back up your vault (see *Built with Claude* below).

## The idea

Writing a book in Obsidian means a lot of files and a lot of distraction. Writer’s Den does two jobs:

1. **A quiet room for the page.** Turn the Den on and the tab you are writing in becomes a writing room: a pool of light on the line you are on, the line kept mid-screen, the rest of the app out of the way.
2. **A book’s worth of structure.** A project shelf, outline, corkboard, notepad and research note keep the whole manuscript within reach, without a database or a proprietary format.

## Screenshots

![The writing projects homebase](screenshots/home.png)

![The Project Home view of a project](screenshots/project-home.png)

## How it works

- **Ribbon group:** under a separator, Writing Projects (Home) at the top, then Den on/off.
- **Den on/off** (ribbon icon, command, or the chip in the Den bar). The Shelf stays in the left sidebar and the Notepad in the right sidebar while the plugin is on; the Den does not move them. Writer’s Den only touches the tabs you add to it: the active tab when you switch it on, and any others via right-click on a tab, the `+ Pane` chip, or the command *Add this tab to Writer’s Den*.
- **The Den bar** sits at the bottom of the writing pane. Left: Den on/off, then (when on) Band, Glow, Type, Look, Page, `+ Pane`, Hemingway, Prose, Focus, Zen and the Session chip.
- **Everything is a toggle** with a tooltip, and every feature has a command in the palette.

## What it does

**Writing aids**
- **Band and glow:** a focus band and a soft lamp glow follow the line you are writing. The glow spans the full text width (so it follows the Page width) and fades out above and below; *Glow size* sets how far it spreads.
- **Typewriter scrolling:** the active line stays mid-screen.
- **Looks:** the paper for the writing pane: Lamplight, Parchment or Library (or auto / off), plus an outlined **Page** look with adjustable width and optional justification. Setting *Den paper: dark look* picks the dark paper (Lamplight or Library).
- **Text formatting** (colours of text, headings, links, bold, italic, callouts) comes from your theme. When a look is set (not auto), the plugin also sets the body text, title and Properties colours so they stay readable in light and dark mode. The plugin otherwise sets only the paper (background, caret, selection) and its own features. With the Writer’s Nook theme, Style Settings controls the text colours and the theme’s *Color the markdown* switch.
- **Focus view:** your note on a paper in the middle of the window, everything else dimmed, with your research pane still open beside it.
- **Zen:** hides Obsidian’s window chrome. Per-pane text size and optional soft typing sounds.
- **Hemingway:** draft-only-forward mode.
- **Prose check:** highlights long sentences, adverbs, passive voice, filler and doubled words (English); long sentences and doubled words (Hebrew). Right-click the chip for what the colours mean.
- **Wiki underline:** names and aliases of notes with `type: wiki` are underlined in your chapters; Cmd/Ctrl+click opens the page. Hebrew prefixes are handled. Rest the mouse on an underlined name for a small card with its aliases, description, quick facts and text (command *Wiki hover preview: on/off*).

**Project tools**
- **Project Home** (ribbon icon or command): a tab with two levels. *Writing Projects* lists every project with a *Continue writing* card; below them is a writing log for all projects together (days and words written, writing time, current and longest streak, and a 16-week calendar); opening a project shows its dashboard with progress toward the project's `target` words, a tile for each kind of file you can create, Recent files, the writing log summary and shortcuts to the Outline, Corkboard, Organizer, Wiki, Shelf and Notepad. Opening a chapter from here turns the Den on.
- **Wiki tab** (Project Home, then Wiki; or the command *Wiki*): the project's story bible. An index with search and drag-and-drop categories (subfolders of the project's `Wiki` folder) on the left; the selected entry on the right with its aliases, optional quick facts (frontmatter properties), a plain-text body, *Linked from*, *Mentioned in* and a switch to turn off underlining for that entry (`detect: false`).
- **Blank canvas:** an Obsidian canvas. Its header button (or the command *Canvas: add chapters or project files*) opens a picker for chapters, wiki entries and other project files, with Select all, Deselect all, Add missing and Add selected. Items already on the canvas are greyed out, and cards you have arranged never move.
- **Shelf:** a file browser (grid, list, details) with manual order, colours, tags, favourites and descriptions. Docks in the sidebar or slides in from the left. *New file* can create text, manuscript, outline, wiki, cards or blank canvas. It also holds reference files: drag PDFs, images, audio or video in from Finder (or the desktop) and they are copied into the project and shown as tiles. Drop them on a folder tile to file them there, or anywhere else to add them to the folder you are in. Word, RTF, text and Markdown files dropped in become notes.
- **Organizer:** a table of notes with live words, target %, read time, flag, description and any frontmatter property; sort, filter, bulk edit, undo.
- **Corkboard:** notes and files as index cards; drag to reorder, double-click a card to add or edit its description (for PDFs and images the description is kept in `_descriptions.json` in the folder), and drag files in from Finder to add them to the folder you are in.
- **Manuscript** (`type: manuscript`): a note that lists chapters (`- [[Chapter]]`), shown as one continuous page you write in directly (each chapter auto-saves to its own file). A collapsible outline sidebar lists the chapters; drag them there to reorder. Select text for **Notepad** (send it there) or **Comment**: comments are stored in the chapter as `==text==%%💬 comment%%` and appear in a collapsible Comments panel. **Preview** shows the whole manuscript as it will export (citations formatted, reference list at the end); click a chapter to go back to editing it. **Export** compiles exactly the manuscript's chapters, in its order, with comments removed. A project usually has one: the project's Manuscript tile opens it; **New manuscript** and a switcher appear if you make more.
- **Cardstack** (`type: cards`): a board of sections (`## Section`) holding cards (`### Card`). Type a title and text right on the card; colour, duplicate, copy or delete from the card's toolbar; drag cards (by the grip) between sections; resize a section's cards with −/+; undo/redo. Colour and size are kept in hidden comments, so the note stays plain markdown.
- **Outline:** one markdown note (`# Act`, `## [[Chapter]]`) that owns the chapter order; planned chapters have a description line you can double-click to write while you brainstorm, and it moves into the file when you create it; planned chapters become files with one click. Lines under a chapter are its *details* (toggle with **Details**, add via the chapter menu). Select a chapter and press **Enter** (new chapter below), **Tab** (make it a detail of the chapter above), **Alt+↑/↓** (move) or **↑/↓** (select); **Ctrl/Cmd+Z** undoes and **Shift+Z** redoes (also toolbar buttons). An empty outline shows a start screen with these hints.
- **Formatted views:** outline, cards and manuscript notes always open in their formatted view, however you open them (Shelf, Home, links, Quick Switcher). Each view's *Open as text* button shows the plain note. The back button in every tool returns to its project's home; the breadcrumb on the project home is clickable.
- **Notepad:** per-project tasks and notes with comments, sliding in from the right, pinnable open, with tooltips on every control.
- **Research note:** keep any note open beside your draft in the hover panel (or its own tab); it remembers where you scrolled, and you can drag a note in.
- **Writing sessions:** timer and word goal, a writing log and a History tab (daily / monthly / yearly / calendar, words added and deleted).
- **Citations (Zotero):** the command *Insert citation* (or the **Cite** chip in the Den bar, or **References → Insert citation** on the Manuscript page; that menu also sets the project's reference style and appears once Zotero is connected) opens a picker over your Zotero library, like Zotero's own picker in Word: type an author, a year or words from a title, and Enter (or a click) turns the source into a bubble; search again for the next one; click a bubble to add a page; Enter on an empty search inserts them all as one citation, `[@smith2020, p. 12; @lee2019]`. Shift+Enter inserts them with the author in the sentence (`@smith2020`). Inside an existing tag the new sources are added to it. Works in notes and in the chapters of a Manuscript page. This is Pandoc's citation format, so the text stays readable by other tools. Tags are coloured (pick the colour in settings), a key that is not in your library gets a red wavy underline, and resting the mouse on a tag shows the source, formatted in your chosen citation style. Needs Zotero 7 or later, open, with *Settings → Advanced → Allow other applications on this computer to communicate with Zotero* ticked. A copy of the library is kept in the plugin folder (`zotero-library.json`), so tags still resolve when Zotero is closed. Sources with no citation key in Zotero get one made for them (the Better BibTeX add-on gives every source a key). In Live Preview a citation shows as the reader will see it, e.g. *(Katz et al., 2026, p. 12)*, formatted by Zotero in the project's reference style; click it to change the page, add or remove a source or delete it (*Show as text* there shows the tag). Each project asks for its reference style (APA, MLA, Chicago, Harvard, IEEE or any style from zotero.org/styles) the first time you cite in it and keeps it as `citation-style` in `_project.md`. Reading view shows them formatted too (rest the mouse on one for the source). Source mode and the Manuscript page show the tags, coloured. When you compile or export, citations become formatted text and a reference list (*References*, *Works Cited* or *Bibliography*, as the style calls it) is added at the end, formatted by Zotero; numbered styles such as IEEE are numbered in order of first use. The Manuscript page's **Preview** button shows the same result before you export. In a Word export the citations and the reference list are *live Zotero citations*: open the file in Word and press *Refresh* in Zotero's Word add-on, and Zotero takes them over, in the project's style, as if you had inserted them in Word (if Zotero was closed during the export, they are plain text). With a footnote style (such as Chicago notes and bibliography), each citation becomes a footnote, placed after the punctuation that follows it; a citation you write inside a footnote stays in that footnote.
- **Citations from a reference file (no Zotero needed):** use Mendeley, EndNote, JabRef or another reference manager? Export your library into the vault as BibTeX (`.bib`), CSL JSON (`.json`) or RIS (`.ris`) then in *Settings → Citations* set *Sources* to *Reference file* (or *Zotero and a reference file*) and pick the file. Its sources appear in the same picker (marked *file* or *Zotero* when you use both), with the file's citation keys (sources without a key get one, last name + year). Writer's Den formats these sources itself in the project's style: APA, Harvard, Chicago (author-date or notes), ASA, MLA, IEEE and AMA / Vancouver / Nature, for journal articles, books, book chapters, theses, reports and web pages. Other styles fall back to the nearest of these. The file is read again whenever it changes, so after adding sources just export again from your reference manager. Word exports with sources from the file have plain-text citations (live Zotero citations need every source to be in Zotero).
- **Footnotes:** write them the Markdown way, `^[the note]` right in the text, or `[^1]` with a line `[^1]: the note`. Word exports get real footnotes; PDF, ePub and the Manuscript Preview put the notes at the end of each chapter; Markdown keeps them as footnotes.
- **Compile / export:** export the project to Word, PDF, ePub, Markdown or plain text.
- **New project:** a wizard whose location starts as the default folder set in settings (New projects; vault root if empty). It creates the project folder with `_project.md` (title, language, direction, target words), an Outline with your planned chapters (chapters, three acts, or blank), `_order.md` and the extras you tick (wiki starter page). It opens the project home, or Chapter 1 with the Den on if you tick *Create Chapter 1 now*. Hebrew projects get right-to-left chapters. Choose **Kind: Academic or non-fiction** for a paper, chapter or thesis: you pick the sections (research paper: Abstract, Introduction, Method, Results, Discussion; book chapter or essay; thesis; or blank) and the reference style (APA, MLA, Chicago…). It creates one file per section with a short hint of what goes in it, an Outline and a Manuscript listing them, and sets `kind: academic` and `citation-style` in `_project.md`. There is no References file: the reference list is made from your citations when you preview or export.

## The theme

The **Writer’s Nook theme** (with its Blue Writer variant) is a separate folder (`Writer's Nook/`) and works without this plugin. It owns all text formatting: colours of text, headings, bold, italic, links, callouts, tags, properties and the other interface parts. The plugin owns the paper, focus, the writing tools and its own panes (the cards, outline, shelf and notepad colours). Changing theme changes how text looks in the Den.

## Conventions

- A **project** is a folder containing `_project.md`.
- Files whose names start with `_` or `.` are plugin bookkeeping and hidden from the Shelf: `_order.md` (manual order), `_notepad.md` (older projects: `_scratchpad.md`), `_writing-log.md`.
- Metadata lives in frontmatter: `type` (`manuscript`, `outline`, `wiki`, `cards`), `description`, `tags`, `favorite`, `flag` (`draft` / `revise` / `done`), `target` (words), `aliases`.

## Install

Writer’s Den is not in Obsidian’s Community plugins list yet. Until it is, install it by hand:

1. Create `<your vault>/.obsidian/plugins/writing-den/`.
2. Copy `main.js`, `manifest.json` and `styles.css` into it.
3. Reload Obsidian and enable **Writer’s Den** under Settings, Community plugins.

## Developing

Edit `main.js` / `styles.css` directly. With the Hot-Reload plugin and an empty `.hotreload` file in the plugin folder, changes reload on save. Use a test vault, not your working vault.

**Lint.** `npm install`, then `npm run lint`. It runs Obsidian’s own ESLint rules ([eslint-plugin-obsidianmd](https://github.com/obsidianmd/eslint-plugin)), the checks Obsidian publishes for testing a plugin before its automated review (the Community directory reviews every release). Node is only needed for this; the plugin itself has no dependencies. The *Lint* check runs it on every pull request.

**Release.**
1. Bump `version` in `manifest.json` and add the same version to `versions.json` (version → `minAppVersion`).
2. Merge to `main`, then push a tag with exactly that version, no `v`: `git tag 0.3.2 && git push origin 0.3.2`.
3. The *Release* workflow checks the tag against both files and publishes a GitHub release with `main.js`, `manifest.json` and `styles.css`.

## Known limits

- Tested by hand in a single test vault; no automated tests yet.
- Added/deleted word counts are the net change per short interval, not an exact diff.
- The outline sets chapter order one way (outline to `_order.md`); reordering in the Shelf does not update the outline.

## Built with Claude

Writer’s Den was built with Claude, an AI assistant made by Anthropic, working from the author’s instructions and reviewed by hand. It is provided as is, with no warranty. The author takes no responsibility for any problems it causes in your vault, your files, your system or your work. Back up your vault before you use it, and read the license below.

## License

AGPL-3.0, see `LICENSE`.
