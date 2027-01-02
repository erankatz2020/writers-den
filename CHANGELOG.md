# Changelog

## 1.5.0

Scripts in Hebrew, from the first scene to the finished pages.

- **Scripts in Hebrew.** Screenplays, stage plays and comic scripts in Hebrew export right to left, in PDF and Word: the wide margin and the indents on the right, page numbers on the left, and (עוד) and (המשך) where a speech runs over the page. An Arabic or other right-to-left script gets the same page, with the English words. The project's *Text direction* can ask for either side.
- Hebrew scene headings (פנים. and חוץ.), acts and scenes (מערכה, תמונה), and comic pages and panels (עמוד, פאנל) are understood as they are, without a mark in front. Tab, the suggestions and a new script project give you the Hebrew words.
- A name typed on a Character line in a language without capitals stays in its place while you type.
- In a Fountain file, Hebrew scene headings get the full stop in front that other script apps look for.

## 1.4.3

Deleting a chapter really takes it out of the book, and chapters open in tabs of their own.

- A script named *Page 1.fountain* is shown as *Page 1* in the project's pages, the Shelf, the Organizer, the Corkboard, the Outline, the Manuscript and the export. The file keeps its name.
- A deleted chapter no longer stays in the project's contents, the Outline, the Manuscript and the export when the outline names it. In the outline its heading stays, as a planned chapter.
- Deleting a note closes its tab. What you typed is saved first, and Undo brings it back.
- A chapter opened from the project's Home opens in a tab of its own, and Home stays open. If the chapter already has a tab, that one comes forward.

## 1.4.2

Safer replacing, a handier list of sources, and fewer false Wiki names.

- **Documents in Materials.** A project's Materials page lists its PDF, Word and RTF files, and *+ Add* copies files from your computer into the project's Documents folder. Right-click one for *Make an editable note*.
- *Make an editable note* keeps the order of the words in Hebrew and Arabic PDFs where a line has numbers, brackets or foreign words, and says why when a file gives no text (a scan, or a password).
- **Everyday words are left alone.** A Wiki name with a capital is no longer found in the same word in small letters: "the cheapest place" is not the entry *Place*. This counts for the underline, the hover card and the list of where a name appears. To find a name in small letters too, add it that way as an alias.
- **Replace shows what to check.** Matches written differently from what you searched for ("rose" when you look for "Rose") are pointed out, and one click leaves them out. Each chapter says how many of its matches will change, and a long list opens on the chapters with something to check. Chapter 2 now comes before chapter 10 in it.
- The reference library has an Insert button on every source, and Enter opens the first one found. Sources without an author come after the others, and a source's details say what is missing in Zotero.

## 1.4.1

Three fixes for writing scripts.

- Scripts: Return in the middle of a script now keeps the element it chose for the new line. Before, that worked only at the end of the note, so a name typed there was not put in capitals and Tab started over.
- Scripts: an empty line already sits where its text will go (a name line in the middle, dialogue indented).
- Scripts: a click low in a long script lands on the line you clicked.

## 1.4.0

Two requests from writers: an export whose sections follow each other, and your sources at @ in the Manuscript.

- **Sections can follow each other in an export.** The export window has a new switch, *Start each chapter on a new page* (Word and PDF). It is on for books and off for academic papers, and each project remembers your choice. The reference list still starts on a new page. ([#167](https://github.com/erankatz2020/writers-den/issues/167))
- **Two kinds instead of one.** *New project* now offers *Academic paper* and *Non-fiction or academic book*. The book has chapters, and the same reference styles and sources.
- **Sources at @ in the Manuscript.** Type @ in a chapter on the Manuscript page and your sources are listed, with the same keys as in a note. ([#168](https://github.com/erankatz2020/writers-den/issues/168))
- **Cardstack fixes.** Cards without a colour can be read in a dark theme, a click right on the icon of a card's buttons counts, and a cards note made on Windows opens with its cards.

## 1.3.2

Comments stay where you put them, and the Manuscript never overwrites a newer chapter.

- **The Manuscript never writes over a newer chapter.** If a chapter was changed somewhere else (sync, another app) while you had unsaved text in its box, a line over the chapter now asks which version to keep. Before, your next save replaced the other version without a word.
- **A comment stays on the words you picked.** A comment or task on words that come up often, such as a name, was highlighted at their first use in the chapter, and clicking it in the Notepad went there. It now remembers its place. Comments made before this version did not keep it: those on repeated words still go to the first one, and need to be added again.
- **Manuscript fixes.** Chapters keep their full height when the pane changes width, the page stays in place while you type, and the Comments button appears with the first comment.

## 1.3.1

Tables and pictures are no longer lost when you export a book.

- **Tables and pictures in exported books.** A Markdown table comes out as a real table in Word, PDF and ePub (in columns in plain text), and pictures (`![[map.png]]` and `![alt](map.png)`, with a width such as `|300`) are included in Word, PDF and ePub and in the Manuscript preview. The Markdown export keeps both as you typed them. Before, a table became one line of text and pictures were left out without a word. When something cannot be included (a file that is missing, a picture on the web, a note shown inside another), the export window stays open and lists what and why. ([#158](https://github.com/erankatz2020/writers-den/issues/158))

## 1.3.0

Screenwriting: write a script in Fountain, the plain-text screenplay format, and take it out as a PDF, Word, Final Draft or plain text. Also stage plays and comic scripts.

- **Screenwriting, part 4b: stage play and comic script.** New Project > **Stage play** (one note per scene) and **Comic script** (one note per page). A note reads by its project's kind, or by the property `den-script: stage` / `comic` / `screenplay`. A stage play: `ACT ONE` and `SCENE 2 - THE KITCHEN` lines (in capitals) are centred headings, stage directions are indented in italics, names are centred; Tab cycles stage direction, character, act / scene. A comic script: `PAGE ONE`, `PANEL 1`, description, `NAME (OS): words`, `CAPTION: …`, `SFX: …`; Tab cycles description, dialogue, caption, sound effect, panel, page, and Return goes to the next likely line. Compile / export writes PDF, Word or plain text in that layout (no Final Draft for these). Home shows pages and minutes for a stage play and comic pages and panels for a comic script; dialogue focus and the reports work for comic dialogue too.
- **Screenwriting, part 4a: dialogue focus and character reports.** Command "Script: dialogue focus": pick a character (the list shows words and speeches, most first) and everything in the scripts except that character's speeches dims; the badge at the foot says "Focus: NAME"; run it again and pick "Show everything again". "Script: character report" writes a **Character report** note in the project (a table: speeches, words, scenes and links to the scenes, and to the Wiki entry when there is one). "Script: one character's dialogue as a note" writes **Dialogue - NAME**, that character's lines scene by scene, for a read-through. In a report, a link to a Wiki character opens that entry in the Wiki view (a Cmd/Ctrl click in the editor), not the note's file. Making a report again replaces its note.
- **Screenwriting, part 3b-2: Final Draft and importing a script.** In a Screenplay project, Compile / export can also write a Final Draft file (`.fdx`: scene headings, action, characters, parentheticals, dialogue and transitions, bold, italic and underline, scene numbers, page breaks, the title page). New command "Import a script (Final Draft or Fountain)", also in Home's New menu: pick a `.fdx` or Fountain file and each scene becomes its own note (`Scene 5 - INT. KITCHEN - DAY`), added after the scenes you already have; a title page's author fills the Compile window's Author when that is empty. Lines Fountain would misread are forced (`@name`, `.heading`, `!action`).
- **Screenwriting, part 3b-1: PDF and Word in screenplay layout.** In a Screenplay project, Compile / export also makes a PDF or a Word file laid out like a screenplay: Courier 12pt, the usual columns for scene headings, action, character, dialogue, parentheticals and transitions, 55 lines a page, page numbers top right from page 2, optional title page, optional scene numbers in both margins, US Letter or A4. In the PDF a heading is never left at the foot of a page and a long speech breaks with (MORE) and comes back as the character (CONT'D). The Word file keeps the same indents but Word breaks the pages itself, so it has no (MORE)/(CONT'D). Hebrew and other right-to-left scripts print but are not laid out right to left yet.
- **Screenwriting, part 3a: compile and length.** In a Screenplay project, Compile / export makes one `.fountain` file from the scenes you choose (in the project's `_export` folder): the properties of each note are left out, with an optional title page (Title, Credit, Author) and optional scene numbers (`#1#` on each scene heading). The project's Home shows each scene's length in pages, and under the book the whole script's pages and about how many minutes it runs (a page is about a minute; the estimate follows the usual Courier layout and works in any alphabet).
- **Screenwriting, part 2: Wiki suggestions.** On a Character line a list offers the project's Wiki characters (their other names too), then who already speaks in the scene; with nothing typed yet the first row is a guess at who answers. A name that is not in the Wiki gets an "Add … to the Wiki as a character" row. On a scene heading, INT./EXT. completes, then the Wiki locations and places already used, then the time of day (after " - "). Enter picks the row when it completes what you typed; a finished name goes on to the next element as before. Settings > Scripts > Wiki suggestions turns it off. Works in any alphabet; a line that has no capital letters (Hebrew, for example) is a Character line after Tab. Like Highland, Beat and Fade In, the marks that force an element (`@` character, `.` heading, `!` action, `>` transition) are faded except on the line being edited, and a name with no capitals gets its `@` for you when you press Return or Tab, so other Fountain apps read it as a character too.
- **Screenplay projects say "scene".** Project Home, its New menu, the project list and the New Project box, and the Outline use "scene" instead of "chapter"; a new scene there is a script scene. New command: "New script scene (Fountain)".
- **Scripts stay plain text.** A note is a script when its name ends in `.fountain.md` or it has the property `den-type: script`, so prose and script notes can share a project. Highland, Final Draft and other script apps read the same text.
- **Screenplay layout as you type.** Scene headings, action, characters, parentheticals, dialogue, transitions, centred text, sections and notes each get their own look (Courier, indents). A line in capital letters is a character only in a language that has capitals; use `@` to force a character name in any other.
- **Tab and Return flow.** Return after a scene heading gives Action, after a character gives Dialogue, after dialogue gives Action. Tab turns the line into the next element (Action, Character, Scene heading, Transition; after a character: Parenthetical). A small bar under the text says which element you are on and what Tab gives. Switch both off in Settings > Scripts.
- **Screenplay project.** *New project* > *Screenplay* makes a Scenes folder with one note per scene; *New file* > *Script scene* adds one. Scenes appear in the Outline, Corkboard and Organizer like chapters.

## 1.2.0

One wiki for a whole series, or for everything you write.

- **Shared wikis.** One wiki for several projects: every project in the vault, or the ones you choose, like the books of a series. Open a project's Wiki and click *Shared wikis* (or run the command, or use Settings, Wiki). Projects can join and leave at any time; no entry is lost when one does.
- **Each project keeps its own wiki too.** Shared entries sit beside it with a small mark, are underlined in every project that uses them, and show on each project's own timeline. *Belongs to* on an entry (or right-click) moves it between the two.
- **Renaming or moving a folder** no longer risks a timeline losing track of some of the notes in it.

## 1.1.0

Write in any language, left-to-right or right-to-left.

- **Any language, left-to-right or right-to-left.** Writer's Den no longer checks only for Hebrew. Each paragraph, title and cell goes by its own first letter, and a project in Arabic, Hebrew, Persian or Urdu gets mirrored screens, Timeline and relationship graph included.
- **Text direction of a project.** A new button on a project's Home: Automatic, Always left to right, or Always right to left. Also in New Project.
- **Starting names you can edit.** New Project offers the chapter word, act names and academic section names in eight languages, and you can change them before you create the project. Your changes are remembered.
- **Names are found in more languages.** Arabic prefixes and vowel marks, spelling variants of Arabic letters, and French and Italian forms such as *d'Anna*.
- **Word counts** are right for text with vowel marks, for Persian half-spaces, and for Chinese and Japanese (counted by character).
- **Prose check.** Sentence ends in Arabic, Urdu, Hindi, Chinese and Japanese are recognised. The English-only checks skip text in other scripts.
- **Export.** Headings such as Contents and References, and the language and direction of the book, follow the project's language.
- **Organizer: long descriptions wrap.** The table fits the window, a description shows up to four lines (hover to read it all), and double-clicking it opens a box as tall as the text.

## 1.0.0

The first full release. The plugin's inner workings now live in a shared core, ready for a desktop app, and the Manuscript gets better tools for comments and sources. Most of this is under the hood; what you will notice is listed first.

- **Manuscript chapter buttons.** Up, Down, Open and Remove on each chapter.
- **Comments and tasks live in the Notepad.** In the Manuscript they are highlighted in the chapter, and a Comments panel and the Notepad show the same list. A saved passage in the Notepad jumps to its place in the Manuscript.
- **Sources window.** One place to choose and update your sources.
- **Typing `[@`** lists your sources as you type, like `[[` does for notes.
- **Project book tabs.** Contents, Materials and Progress.
- **Wiki.** Cmd/Ctrl+click on an underlined name opens the entry in the Wiki view. A wiki note inside a project opens in the Wiki view too.
- **Prose check.** Tooltips say why a word is marked.
- **Comments.** A larger hover card, and tasks in light red.
- **Cardstack.** Cmd+Z works after a click, and Home opens cards as cards.
- **New canvases** and other files made from Home open in a new tab.
- **Export fix.** A manuscript that follows the project's outline no longer says "no chapters yet".
- **Typing sounds are hidden** for now, until a good set of sounds is found.
- Under the hood: the editor, screens, styles, writing log, wiki and outline tools, project bookkeeping, compiling and sounds moved into the shared core. The plugin file is much smaller and everything is covered by automatic tests.

## 0.9.5

You can now delete a project, and delete notes from more places. Plus a library view for your sources, and many small fixes to dialogs and menus.

- **Delete a project.** A trash button on a project's Home, and Delete project… when you right-click a project in the list. A window names the project and how many notes are in it (Cancel is the default); the whole folder goes to the trash, and an Undo stays on screen for a minute.
- **Delete notes from the lists.** Right-click a chapter on Home, in the Outline, the Organizer or the Corkboard and choose Delete… (or press Delete on selected notes). The window says if the outline, a manuscript or the timeline links to the note. It goes to the project's trash, with an Undo for a minute; Shelf > Show > Trash restores it later. In the Outline the chapter's heading stays unless you choose "Delete note and remove from outline".
- **Show library.** In the References menu of a manuscript: a searchable list of every source, with details and an Insert button.
- **Delete a manuscript.** A trash button in the manuscript's toolbar (the chapters stay).
- **New manuscript in a project with an outline** asks whether to follow the outline or pick the chapters, and lets you pick files for a new manuscript.
- **The writing log counts only chapters.** Wiki notes, the notepad and other notes no longer add to your words.
- **Comment boxes show their shortcut** (Cmd+Enter on Mac, Ctrl+Enter elsewhere) on the Send button.
- **Right-click on selected text** offers Comment and Add a task.
- **Citation picker:** after picking a source the others stay in the list, so you can choose several.
- **Wiki:** "Where it appears" in the Wiki tab, and the spelling check catches typos in the short word of a full name.
- **Dialog warnings stand out** (red, bold, with a bar) in New Project, Compile and Move chapters.
- Fixes: Show legend in the settings did nothing; the slide-in Shelf now closes before Rename, Move, Description and Tags.
- Under the hood: the dialogs, menus and project files moved into the shared core of the planned desktop app. Nothing else should look different.

## 0.9.4

Dragging works in the Corkboard, and the Organizer gets keys and movable columns.

- **Corkboard: drag to reorder.** Dragging a card now works, with a line showing where it will land. The order is kept after a reload and shows in the Shelf. Cards no longer jump when chapters in different folders share a name.
- **Corkboard: drag a card onto a folder.** Drop a card on a folder card to move the file into that folder. A folder is also outlined while you drag files in from outside, so you can see where they will land.
- **Organizer: arrow keys for folders.** Press Right to open a folder and Left to close it, as in the Mac Finder.
- **Organizer: reorder columns.** Drag a column heading to move that column.

## 0.9.3

Bringing files into the Shelf is clearer.

- **One way in.** Dragging files onto the Shelf and the Import button now do the same thing. Notes and text files (.md, .txt) arrive as notes. PDF, Word and RTF files are kept as the original file.
- **Make an editable note.** Right-click a PDF, Word or RTF file in the Shelf to make a note with its text beside it. The original stays.
- **Word and RTF files in the Shelf.** They are listed, with icons of their own like the PDF, and open in your computer's own app.

## 0.9.2

One small fix.

- **Timeline: Undo stays longer.** After you delete an event, the Undo message now stays for a minute instead of 15 seconds.

## 0.9.1

Small fixes.

- **Shelf slide-in closes for dialogs.** Clicking New file, New folder or New Project in the slide-in Shelf now closes it first, so the dialog is no longer hidden behind it.
- **Wiki: drop anywhere on a category.** Dragging an entry to another category works on the whole group (its title, its entries and its suggestions), not only on the title.
- **Character page order.** The description and text come first, with the Relationships graph below them.

## 0.9.0

Events can last a while.

- **Optional end date for events.** An event such as "David works in Singapore, March 2022 to June 2022" can now have an end as well as a start. Like the start, the end's day, month and year are all optional (a year is enough). Set it in the New wiki window when the category is Event, on the event's wiki page (the new Ends row under Date), or in the Timeline's event panel (Ends).
- **Drawn as a bar.** On the Timeline, an event with an end shows a solid bar from its start to its end, both on the time line and under its card, and its card reads "March 2022 – June 2022" with a Period badge. The Characters and Arcs tracks show a thin bar under the event too.
- **Still going.** In the relationship graph, the line under the graph names the events that are still under way at the point you are looking at, with when they end.
- **Checked as you type.** An end before the start is refused with a message, and an end needs a year. If the start is changed later so the end comes first, the Timeline keeps the event and leaves the end off, and says so. An event with only an end date is shown at its end.
- Events without an end date work exactly as before, and older timeline files need no change.

## 0.8.1

Relationships can be edited from either side.

- **Edit any relationship on a character page.** Ties that start at a Timeline event can now be changed on the character's wiki page too: kind, label, or remove. A tie that changes during the story shows one line per change, in story order. Removing a change made at an event asks for a second click, since it also leaves the Timeline.
- **New kinds of relationship.** "colleague" is in the list, and every kind list (character page and Timeline) ends with "Add new…" to make your own, drawn solid or dashed. Your kinds are kept with the project.
- **Full names in the graphs.** Names are no longer cut short in the relationship graphs, and a long name near the edge moves inwards to fit.

## 0.8.0

Characters show who they're tied to.

- **Relationship graph on character pages.** In the Wiki tab, each character entry has a Relationships box with a small graph: the character in the middle, the people they're tied to around them, each line labelled. A list below shows how each tie changed through the story. Add a relationship by hand (a character, a kind, an optional label). It counts from the start of the story and shows on the Timeline graph too, because both use the same relationships.
- **Graphs you can play with.** Drag a circle in the character graph or the Timeline's relationship graph, and the others follow and settle, as in Obsidian's graph. A click without dragging still opens the page (or picks the character on the Timeline).
- **Side menu order.** The project page's side menu now follows the order a book is made: Outline, Organizer, Wiki, Timeline, Corkboard, Manuscript, then New.

## 0.7.1

Chapters follow their chapter number.

- **Chapter order.** The contents page of a project, the Shelf (manual sort), the Organizer and the Corkboard now put chapters in the order of their `chapter` property, whatever their file names. The number shown on the contents page is that property. Folders, canvases and notes without a number stay where they were.
- **Dragging a chapter** in the Shelf or Corkboard gives the chapters new numbers in their new order, counting up from the smallest. Nothing is renumbered while the chapters are already in number order.

## 0.7.0

Chapters get a folder of their own.

- **Chapters folder.** A new project keeps its chapters in a *Chapters* folder (*פרקים* in Hebrew projects, *Sections* for academic ones). The top of the project holds the outline, the manuscript, the wiki and your working notes, so the Shelf is easier to browse and a working note no longer shows up as a chapter on the project home. The folder's name is kept in `_project.md` as `chapters-folder`.
- **Everything follows the folder.** New chapters (project home, outline, manuscript) are made in it; the outline orders the chapters inside it; *Chapter files not in the outline* and export look there.
- **Older projects.** Projects made before this keep working as they are. Their project home shows *Move the chapters into a Chapters folder…* (also the command *Move this project’s chapters into a Chapters folder*): it lists the notes at the top of the project and ticks the ones the outline or a manuscript links to, so working notes stay put unless you tick them. Files are moved with Obsidian's own rename, so links keep working, and nothing is deleted.

## 0.6.2

Cleaner wiki name suggestions.

- **Suggested wiki entries.** A name with *'s* (Gloria's) now counts as the name itself (Gloria), so it is no longer suggested twice. Contractions such as *I'd*, *I've*, *I'll*, *I'm* and *Don't* are no longer suggested as names.

## 0.6.1

Wiki events have a date, and wiki notes start from your own templates.

- **Event date.** When a new wiki entry's category is Event, the New wiki window shows Day, Month and Year boxes, all optional. The event goes on the project's timeline at once (a `_timeline.json` is made if the project has none), and the note gets a `timeline-id` property that links the two. With no year, the event waits under Not placed until it has one.
- **Date on the entry.** A wiki event entry shows the same boxes under its Category, and changing them changes the date on the timeline. A date set relative to another event is shown with a button that opens the timeline. Changing an entry's category to Event links it to the timeline too.
- **Templates for wiki notes, per category.** The built-in starting text (*Role* and *Notes*) is gone: a new wiki note starts empty unless you set a template for its category in Settings, Wiki, *Templates for new wiki notes*. There is a box for each built-in category, each of your own, and No category, and *Template for another category* adds one. Every way of making a wiki note uses it (the Wiki tab, the Shelf's New file, the timeline, suggested entries, the new-project example).

## 0.6.0

A Timeline for your story, and wiki categories that are a property instead of folders.

- **Timeline.** A new tab (Project Home, then Timeline, or the command *Timeline: open*) that places every event in story time. Dates can be a day, a month, a year, or relative (“8 months after the robbery”); events that cannot be placed wait in an Unplaced tray. Views: Main (horizontal or vertical, at Years, Months, Weeks or Days), Characters (a track per character), Arcs (one arc as numbered beats you can reorder by dragging, or several arcs side by side with the events they share), and a Calendar that appears once an event has a full date. A details panel edits the selected event, with Undo for deletes. Everything is saved in `_timeline.json` in the project folder.
- **Color coding.** Color events by theme, character, arc, location or one by one, from a 10-color palette. Colors are shifted to stay readable in both light and dark themes.
- **Relationships.** A small graph shows how characters stand with each other at any event (friends, enemies, family and so on); a slider steps through the story, and a phase can be started from the graph or the event's details.
- **Events and the wiki.** *Make wiki note* turns an event into a wiki note (and keeps the two in step when either is renamed or deleted). *Timeline: add event at cursor* links the chapter you are in; linked chapters show a small clock in the Shelf. Characters and locations come from your wiki, and new ones made in the timeline create wiki notes.
- **Wiki categories are a property.** A wiki note's category is now its `wiki-category` property (character, location, event, object, group, term, or your own). Folders still work for older wikis, and *Set categories from folders* writes the property for them (with Undo). “Place” is now “Location”. The Shelf's New file window has a category choice, the entry's Category dropdown changes it, and a new category appears at once as an empty group.
- **Names become aliases.** A character called “Momo Kiki” also gets the aliases Momo and Kiki, so each is underlined on its own (setting: *Names of characters become aliases*).
- **Missing wiki entries are suggested.** In the Wiki tab, greyed-out names under Characters and Locations: timeline characters and locations with no note, and names your chapters use again and again with no note (English-style capitals only). Click one to make its note, right-click to choose another category or hide it. Setting: *Suggest missing wiki entries*.
- **Underline color.** New setting: wiki underlines in one color, by category, or like the timeline.
- **Settings.** New timelines open as Horizontal or Vertical at a chosen scale, single-arc beats spaced evenly or to scale, and weeks start on Monday (or Sunday).
- **Fixed:** an error on reloading Obsidian (“this.parts.forEach is not a function”) from the focus band.

## 0.5.0

Find and replace across a project, and wiki entries that keep the book in step when they are renamed.

- **Replace in project.** A new command finds and replaces text in every chapter of the current project, and nowhere else in the vault. Options: whole word only ("Anna" also finds "Anna's" and, in Hebrew, "ודני", but not "Hannah"), match case, and include wiki entries, outlines and cards. A preview lists each note with how many matches it has and the words around each one; untick a note or a single match to leave it alone. After replacing, **Undo** (in the message that appears, or the command "Undo the last replace in project") puts every changed note back. Properties at the top of a note, `[[links]]` and `code` are never changed, and a note edited in the meantime is left alone rather than overwritten.
- **Replace in project renames the matching wiki entry.** When the text you are replacing is a wiki entry's name (or one of its aliases), the window offers "Also rename the wiki entry “Anna” to “Lena”", ticked by default. The entry is renamed the way Obsidian renames a note, so `[[links]]` to it follow; an alias is changed in the entry's properties. Undo gives the entry its old name back too. If the text is one word of the entry's name (a surname, say “Scrooge” in “Ebenezer Scrooge”), it offers to rename just that word (“Ebenezer Marley”), and separately to change a matching alias.
- **Renaming a wiki entry offers to update the book.** Rename a wiki entry (in the Wiki view, the file list, or the note's title) and Writer's Den asks “Update 3 mentions of “Anna” in the book?”. **Yes, show me** opens Replace in project with the old and new names filled in and whole word on, so you see every mention before anything changes, and can undo afterwards. Only the old name is looked for: mentions by an alias (“Annie”) stay as they are, and `[[links]]` are left to Obsidian, which already updates them. If the old name is also an everyday word in the book (“Rose” and “a rose”), Match case is turned on so the flower stays. Nothing is asked when the entry was only moved to another category, is not inside a project, or its old name does not appear in the book, nor when the rename came from Replace in project itself or its undo.
- **Close spellings of wiki names.** The rename question also looks for close spellings of the old name in the book, perhaps typos (“Ebenezer Scrooge” when the entry was “Ebinezer Scrooge”), and includes them in the preview, where you can untick any that should stay. A new command, **Check wiki spellings in the project**, lists wiki names and aliases that the book also spells a little differently, with a button to change the book to the wiki's spelling or to rename the entry to the book's. It is careful to avoid false alarms: names under 5 letters are not checked; each word may have one typo (two from 10 letters), must start with the same letter, and keep its capital; plurals and other words that only add or drop letters at the end (“Fezziwigs”, “Bell” for “Belle”), and other wiki entries' names, never count.

## 0.4.6

For Obsidian's automated review, whose build check removes every file named main.js before building (0.4.5's build looked for src/main.js and so failed). Nothing looks or works differently; main.js and styles.css are the same files as in 0.4.5.

- **The sources are now `src/plugin.js` and `src/plugin.css`.** `npm run build` makes `main.js` and `styles.css` from them as exact, byte-for-byte copies. Neither of those two files is stored in the repo any more; both are in every release, as before.
- The tests, lint and release workflow use the new names.

## 0.4.5

For Obsidian's automated review, whose build check starts without main.js and expects the build to make it. Nothing looks or works differently, and the released main.js is the same code as before.

- **The plugin's code is now `src/main.js`.** `npm run build` makes `main.js` from it as an exact, byte-for-byte copy (there is still nothing to compile) and checks manifest.json and styles.css. `main.js` is no longer stored in the repo; it is in every release, as before.
- The tests and lint read `src/main.js`. The release workflow builds `main.js` and checks it matches `src/main.js` before attaching it.

## 0.4.4

For Obsidian's automated review, which could not check the build because there was no build script. Nothing looks or works differently.

- **`npm run build`.** Writers Den has nothing to compile: main.js, manifest.json and styles.css are released exactly as they are in the repo. The new build script only checks them (main.js is valid JavaScript, manifest.json and versions.json agree, styles.css is well formed) and prints each file's size and fingerprint (SHA-256) so they can be compared with the release. It never changes the files.
- The checks on every change and the release workflow run this build too, and stop if it changed anything.

## 0.4.3

Clean-up for Obsidian's automated review. Nothing should look or work differently.

- **Release files.** A release now carries only main.js, manifest.json and styles.css, the three files Obsidian installs. If a release is first made by hand on GitHub, the release workflow replaces its files and removes any extra ones (0.4.2 had versions.json attached).
- **styles.css without `!important`.** The rules that need to win over Obsidian's or a theme's styles now do it with a heavier selector instead. A check against Obsidian 1.10's own styles found no change in any computed style.
- **New Project ribbon.** The small bookmark ribbon in the New Project window is drawn with borders instead of `clip-path`; the shape is the same.
- Left as they are, because they are fully supported in Obsidian's desktop app and have no equivalent that looks the same: wavy underlines (`text-decoration`), the lamp glow's fade (`mask-image`) and hanging indents in reference lists and manuscript paragraphs (`text-indent`).

## 0.4.2

- Renamed to Writers Den.
## 0.4.1

- **Clearer "source not found".** When a citation's key matches no source, the hover card says so, names where Writer's Den looked (Zotero, your reference file, or both) and suggests close keys ("did you mean @smith2020?"). In the editor, a click on a suggestion fixes the key. The export message lists the missing keys the same way.
- **New Project window.** The Sections dropdown stays inside the window instead of spilling past its edge.
- **Chicago footnotes.** A cited page replaces the source's page range in the note: "(2020): 12." instead of "(2020): 455–470, p. 12."
- **IEEE.** Several sources in one citation are written "[2], [1]" instead of "[2; 1]".
- **.bib files.** A space after a special letter such as ø (`{\o}`) is no longer lost.
- **Automatic tests** for the citation code run on every change (`npm test`).

## 0.4.0

- Academic writing: an Academic project type, citations from Zotero or a reference file (.bib, .json, .ris), citation styles, footnotes and a reference list in the Manuscript Preview and export.
