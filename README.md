# Writers Den

A writing room for [Obsidian](https://obsidian.md), built on plain markdown. One file per chapter, any language, left-to-right and right-to-left side by side, and every note stays an ordinary `.md` file you can open anywhere. It aims for the feel of a book-writing app such as Scrivener, without leaving your vault.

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
- **Prose check:** highlights long sentences, adverbs, passive voice, filler and doubled words (English); long sentences and doubled words in other languages. Right-click the chip for what the colours mean.
- **Wiki underline:** names and aliases of notes with `type: wiki` are underlined in your chapters; Cmd/Ctrl+click opens the page. A name with a capital is not underlined where the same word is in small letters (*a rose* is not *Rose*), unless the entry has an alias in small letters. Hebrew and Arabic prefixes and vowel marks, French and Italian elisions (*d'Anna*) and accents are handled. Rest the mouse on an underlined name for a small card with its aliases, description, quick facts and text (command *Wiki hover preview: on/off*).

**Project tools**
- **Project Home** (ribbon icon or command): a tab with two levels. *Writing Projects* lists every project with a *Continue writing* card; below them is a writing log for all projects together (days and words written, writing time, current and longest streak, and a 16-week calendar); opening a project shows its dashboard with progress toward the project's `target` words, a tile for each kind of file you can create, Recent files, the writing log summary and shortcuts to the Outline, Corkboard, Organizer, Wiki, Shelf and Notepad. Opening a chapter from here turns the Den on.
- **Wiki tab** (Project Home, then Wiki; or the command *Wiki*): the project's story bible. An index with search and drag-and-drop categories on the left (a note's category is its `wiki-category` property: character, location, event, object, group, term, or your own; older wikis can set it from folders with one command), plus greyed-out suggestions for names that have no entry yet; an Event entry has optional Day, Month and Year boxes that set its date on the Timeline; a Character entry shows a small relationship graph (this character in the middle, the people they're tied to around them, as things stand at the end of the story) where you can add a relationship by hand; drag the circles around and the others follow and settle, as in Obsidian's graph (the Timeline's relationship graph can be dragged too); it shares its relationships with the Timeline; a new entry starts with its category's template from the settings (empty if none); the selected entry on the right with its aliases, optional quick facts (frontmatter properties), a plain-text body, *Linked from*, *Mentioned in* and a switch to turn off underlining for that entry (`detect: false`).
- **Shared wikis** (the Wiki tab's *Shared wikis* button; or the command *Wiki: shared wikis*): one wiki for several projects, either every project in the vault or the ones you choose. Each project keeps its own wiki beside it. A shared wiki is a plain folder of notes with a `_wiki.md` in it; joining or leaving one only changes the `shared-wikis` property in the project's `_project.md`.
- **Timeline** (Project Home, then Timeline; or the command *Timeline: open*): every event placed in story time, from a known day, month or year or a relative date ("8 months after the robbery"). Main view (horizontal or vertical, Years to Days), a track per character, one arc as beats or several side by side, a Calendar once an event has a full date, color coding that reads in light and dark, and a relationship graph you can step through the story. Each event can become a wiki note. Saved in `_timeline.json` in the project folder.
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
- **Compile / export:** export the project to Word, PDF, ePub, Markdown or plain text.
- **Replace in project:** find and replace across every chapter of the current project (not the rest of the vault). Whole word only ("Anna" also finds "Anna's", but not "Hannah"), match case, and optionally wiki entries, outlines and cards. A preview lists each note with its matches, so you can untick a note or a single match first; afterwards one click on **Undo** puts every changed note back. If the text is a wiki entry's name or alias, it offers to rename the entry too (links to it follow). It works the other way round as well: rename a wiki entry anywhere in Obsidian and it asks "Update 3 mentions of 'Anna' in the book?", then opens the same preview, including close spellings that may be typos ("Ebenezer" for "Ebinezer"). The command **Check wiki spellings in the project** lists wiki names the book spells a little differently. Properties, `[[links]]` and `code` are never changed.
- **New project:** a wizard whose location starts as the default folder set in settings (New projects; vault root if empty). It creates the project folder with `_project.md` (title, language, direction, target words), an Outline with your planned chapters (chapters, three acts, or blank), a **Chapters** folder for the chapter files (named in the project's language, for example *פרקים* in Hebrew, *Sections* in academic ones), `_order.md` and the extras you tick (wiki starter page). Working notes go at the top of the project, so they never mix with the chapters on the Shelf or the project home. Projects made before 0.7.0 keep their chapters where they are; their project home offers *Move the chapters into a Chapters folder* (also a command), which lists the notes and ticks the ones the outline or manuscript links to. Links keep working and nothing is deleted. It opens the project home, or Chapter 1 with the Den on if you tick *Create Chapter 1 now*. For a paper or thesis, choose **Kind: Academic paper**, and for a non-fiction or academic book, **Kind: Non-fiction or academic book** (see *Academic writing* below).

**Academic writing**

For papers, thesis chapters and non-fiction: cite your sources while you write, and get the citations and the reference list formatted in the style you need when you export.

- **Any language, any direction.** Each paragraph, title and table cell goes by its own first letter, so Arabic, Hebrew, Persian and English can share a page. A project whose names are mostly right-to-left gets mirrored screens, Timeline and relationship graph included. To decide yourself, use the **Text direction** button on the project's Home: Automatic, Always left to right, or Always right to left (saved as `text-direction` in `_project.md`).
- **Starting names you can edit.** *New project* offers the chapter word, act names and academic section names in English, Hebrew, Arabic, Persian, Urdu, French, German and Spanish. Change any of them before you create the project; your version is remembered for next time. For any other language, type your own.
- **Non-fiction and academic books.** **Kind: Non-fiction or academic book** is a book with chapters that also has a reference style and sources. In a Manuscript chapter, type @ to list your sources.
- **Page breaks.** In the export window, *Start each chapter on a new page* is on for books and off for academic papers (Word and PDF).
- **Academic papers.** In *New project*, choose **Kind: Academic paper**. Pick the sections and the reference style:
  - a research paper (Abstract, Introduction, Method, Results, Discussion);
  - a book chapter or essay;
  - a thesis;
  - or blank.

  You get one file per section, each with a short hint of what goes in it, plus an Outline and a Manuscript. You don't need a References file: the reference list is built from your citations.
- **Where your sources come from.** Choose this in *Settings → Citations → Sources*:
  - **Zotero.** Zotero 7 or later must be open, with *Settings → Advanced → Allow other applications on this computer to communicate with Zotero* ticked. Writer's Den keeps a copy of the library (`zotero-library.json` in the plugin folder), so your citations still work when Zotero is closed. It only talks to Zotero on your own computer, never to the internet.
  - **A reference file,** for Mendeley, EndNote, JabRef or any other reference manager. Export your library into the vault as BibTeX (`.bib`), CSL JSON (`.json`) or RIS (`.ris`), then pick that file in settings. When the file changes (you export again), Writer's Den reads it again.
  - **Both.** In the picker, each source is marked *Zotero* or *file*.
- **Inserting a citation.** Use the command *Insert citation*, the **Cite** chip in the Den bar, or **References → Insert citation** on the Manuscript page. A picker opens, like Zotero's picker in Word:
  - type an author, a year or words from a title, then press Enter to add that source;
  - search again to add more;
  - click a source to add a page number;
  - press Enter on an empty search to insert them all.

  The text gets a tag such as `[@smith2020, p. 12; @lee2019]`. This is Pandoc's citation format, so other tools can read it too. Shift+Enter puts the author in the sentence instead: *Smith (2020)*.
- **Reading and editing citations.** In Live Preview and Reading view, a citation shows as the reader will see it, for example *(Smith et al., 2020, p. 12)*. Click it to change the page, add or remove a source, or delete it. Rest the mouse on it to see the full reference. Citations are coloured (you can change the colour in settings), and a key that isn't in your sources gets a red wavy underline. Source mode and the Manuscript page show the tags themselves.
- **Reference style.** Each project asks for its style the first time you cite in it: APA, MLA, Chicago, Harvard, IEEE and others. With Zotero you can use any style from zotero.org/styles. Change it later with **References → Reference style** on the Manuscript page. The style is saved as `citation-style` in `_project.md`.
  - Zotero formats its own sources.
  - Writer's Den formats sources from a reference file itself. It covers APA, Harvard, Chicago (author-date and notes), ASA, MLA, IEEE and AMA / Vancouver / Nature, for articles, books, chapters, theses, reports and web pages.
- **Footnotes.** Write them the Markdown way: `^[the note]` right in the text, or `[^1]` with a line `[^1]: the note`. With a footnote style such as Chicago notes and bibliography, each citation becomes a footnote on its own, placed after the punctuation that follows it.
- **Preview and export.** The Manuscript page's **Preview** button shows the whole text as it will export: citations formatted, footnotes at the end of each chapter, and the reference list at the end. The list is called *References*, *Works Cited* or *Bibliography*, depending on the style. Numbered styles such as IEEE are numbered in order of first use. Export works the same way:
  - **Word** gets real footnotes.
  - **Zotero citations in Word stay live.** Open the file in Word and press *Refresh* in Zotero's Word add-on, and Zotero takes them over as if you had inserted them in Word. If Zotero was closed during the export, or some sources come from a reference file, the citations are plain text.
  - **PDF and ePub** put the footnotes at the end of each chapter.
  - **Markdown** keeps the footnotes as Markdown footnotes.

## The theme

The **Writer’s Nook theme** (with its Blue Writer variant) is a separate folder (`Writer's Nook/`) and works without this plugin. It owns all text formatting: colours of text, headings, bold, italic, links, callouts, tags, properties and the other interface parts. The plugin owns the paper, focus, the writing tools and its own panes (the cards, outline, shelf and notepad colours). Changing theme changes how text looks in the Den.

## Conventions

- A **project** is a folder containing `_project.md`.
- Files whose names start with `_` or `.` are plugin bookkeeping and hidden from the Shelf: `_order.md` (manual order), `_notepad.md` (older projects: `_scratchpad.md`), `_writing-log.md`.
- Metadata lives in frontmatter: `type` (`manuscript`, `outline`, `wiki`, `cards`), `description`, `tags`, `favorite`, `flag` (`draft` / `revise` / `done`), `target` (words), `aliases`. In `_project.md`, academic projects also have `kind: academic` and `citation-style` (a Zotero style ID such as `apa`).

## Install

Writer’s Den is not in Obsidian’s Community plugins list yet. Until it is, install it by hand:

1. Create `<your vault>/.obsidian/plugins/writing-den/`.
2. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/erankatz2020/writers-den/releases/latest) into it.
3. Reload Obsidian and enable **Writer’s Den** under Settings, Community plugins.

## Developing

The plugin's code is `src/plugin.js` and its styles are the files in `packages/core/styles/` (and `src/obsidian-vars.css`), written by hand in plain JavaScript and CSS (no TypeScript). `npm run build` bundles the code into `main.js` with esbuild (not minified, so it stays readable) and joins the style files into `styles.css`, the files Obsidian loads, after checking `manifest.json`. Those two files are not stored in the repo; they are in every release. Edit the files in `src/`, then run `npm run build`. With the Hot-Reload plugin and an empty `.hotreload` file in the plugin folder, changes reload on save. Use a test vault, not your working vault.

**Lint.** `npm install`, then `npm run lint`. It runs Obsidian’s own ESLint rules ([eslint-plugin-obsidianmd](https://github.com/obsidianmd/eslint-plugin)), the checks Obsidian publishes for testing a plugin before its automated review (the Community directory reviews every release). Node is only needed for this; the plugin itself has no dependencies. The *Lint* check runs it on every pull request.

**Tests.** `npm test` runs the automatic tests in `test/` with Node’s built-in test runner (no extra packages). They cover the citation code: finding `[@key]` citations, reading `.bib`, `.ris` and `.json` reference files (samples in `test/fixtures`), formatting in each citation style including footnotes, and the “did you mean…?” suggestions for a key with no source. The tests load `src/plugin.js` as it is, with stand-ins for Obsidian, so nothing in the plugin changes for them. The *Lint and tests* check runs them on every pull request.

**Release.**
1. Bump `version` in `manifest.json` and add the same version to `versions.json` (version → `minAppVersion`).
2. Add a short entry to `CHANGELOG.md`. Merge to `main`, then push a tag with exactly that version, no `v`: `git tag 0.6.0 && git push origin 0.6.0`.
3. The *Release* workflow checks the tag against both files and runs `npm run build` and publishes a GitHub release with `main.js`, `manifest.json` and `styles.css`.

## Known limits

- Tested by hand in a single test vault; no automated tests yet.
- Added/deleted word counts are the net change per short interval, not an exact diff.
- Writer's Den formats sources from a reference file itself, in the common styles only. Unusual styles fall back to the nearest family (for example, an unknown author-date style is formatted like APA). For exact formatting in any style, use Zotero.
- The outline sets chapter order one way (outline to `_order.md`); reordering in the Shelf does not update the outline.

## Built with Claude

Writer’s Den was built with Claude, an AI assistant made by Anthropic, working from the author’s instructions and reviewed by hand. It is provided as is, with no warranty. The author takes no responsibility for any problems it causes in your vault, your files, your system or your work. Back up your vault before you use it, and read the license below.

## License

AGPL-3.0, see `LICENSE`.
