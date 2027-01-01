# Manual check (about 15 minutes)

Run this in a test vault before a release, and after any phase of the shared core split (see CLAUDE.md). Tick each line; write down anything that differs from the baseline run on 0.9.0.

**Set up first**

1. `npm test`, `npm run lint` and `npm run build` pass.
2. Copy `main.js`, `styles.css` and `manifest.json` into `<test vault>/.obsidian/plugins/writing-den/`, then reload Obsidian.
3. Open the Console (Cmd+Opt+I on macOS, Ctrl+Shift+I on Windows). Keep it open. **Nothing red at any point** is part of every step below.
4. Use a vault with one project: a few chapters, a Wiki with a character and a location, a `References/library.bib` file, and `test/fixtures/timeline-sample.json` copied in as `_timeline.json`.

Baseline: run on 0.9.0 first, on the same vault, and keep the notes. Later runs are compared to that.

## 1. Start and Home
- [x] Settings → Community plugins: turn Writer's Den off and on. No error, no red in the Console.
- [x] Command `Project Home` opens Home. Project name, word count and the buttons show.
- [x] Command `Writing Projects` lists the project. `New Project` makes a second one (delete it after).

## 2. Shelf and Notepad
- [x] `Shelf show/hide` and `Shelf: slide in/out` work. Files are listed; sorting and the colour options work.
- [x] A PDF on the Shelf opens. `Canvas: add chapters or project files` adds chapters to a canvas.
- [x] `Notepad show/hide`. Type a note; it survives a reload. `Notepad: add a task` adds a task.
- [ ] Notepad, all four tabs, in the sidebar and in the Zen slide-in panel: Tasks (add, tick, click to edit, drag to reorder, delete); Notes (the + button, click to edit, pin, drag into a note, Insert at the cursor, Copy, delete); Comments (This note / All, click jumps to the passage, Edit, resolve); the research note (Choose a note, drag a note onto the panel, links open, it comes back to where you scrolled, the split button, Open it in a pane).

## 3. Organizer, Corkboard, Outline, Manuscript
- [x] `Organizer: open in a tab` shows the chapters. (It has no drag and drop; reordering is in the Outline and the Corkboard.)
- [ ] Organizer in full: the project menu and Whole vault; folders expand and collapse (chevron, double-click, Collapse all); Sort (menu and column heads, three clicks cycle up, down, manual), Filter by flag, Properties (turn columns on and off, add a property column, right-click a head to hide it; drag a column head onto another to move it before or after, the order stays after a reload); click, Shift-click and Cmd-click select, arrow keys move, Cmd+A selects all, Enter opens; Right opens the folder the cursor is on and Left closes it; double-click opens a note (Cmd for a new tab); the flag cell opens a flag menu (colours show) and right-click gives Open, Open in new tab and the flags; double-click Description, Target, Type or a property cell to edit it (with several rows selected it changes them all, except Description); a long description wraps to at most four lines, the tooltip has all of it, and its edit box is as tall as the text; Undo and Redo (buttons and Cmd+Z); the back button returns to the project; edits made elsewhere appear after a moment.
- [x] `Corkboard: open in a tab` shows a card per chapter. Edit a synopsis; it saves.
- [ ] Corkboard in full: cards show title, description, words, target % and the flag colour; cards are one flat list: a folder card holds its own files and they show only after you double-click it (a search looks inside folders); double-click a folder card to go in and use the crumbs to come back; New note (name box, the note opens, a taken name gets a number) and New folder (a taken name says so); double-click a description to edit it (Enter saves, Esc cancels; also on a PDF or image card); click the flag to set it; right-click a card for the menu; drag a card onto the middle of a folder card (it gets an outline) to move it into that folder, with both folders' order lists staying tidy, and a name already there is refused with a message; drag a card before or after another (a blue bar shows where, in light and dark themes) and the order survives a reload and shows in the Shelf, also in a project whose chapters have numbers; with a find or flag filter on, cards don't drag; drop files from Finder onto the board, or onto a folder card (the card gets an outline and the files go into that folder; the notice names it); the card size slider; Undo and Redo; the back button; Left/Right/arrow keys and selection work as in the Organizer.
- [x] `Outline: open in a tab` shows the order. Reorder, then `Outline: apply its order to the chapters now`.
- [ ] Outline in full: acts and chapters with the written and planned counts and words; Add act (name box); Enter adds a chapter below the selected one, Alt+Up/Down moves it, Tab makes it a detail, arrows move the selection; drag a chapter or an act (a line shows where) and the Shelf, Organizer and Corkboard follow, chapter numbers follow; Undo and Redo (also Cmd+Z); double-click a description (in the note for a written chapter, in the outline for a planned one); Create file on a planned chapter (the file opens, keeps the description); Link file (only unlinked chapter files are offered); click a selected title to rename it (a taken name is refused); right-click a chapter or an act for the menu; Chapter files not in the outline: add one or all; Details on/off; Edit as text; fold an act; the project picker.
- [ ] Timeline in full: open it from a project (Timeline button) and from the command; the tabs (Main, Characters, Arcs, Calendar once an event has a full date); Add event, edit title, date boxes (day, month, year, end date), summary, characters, location, arcs, chapter link; Make wiki note (appears in the Wiki, opens) and Open note; delete an event that has a note (the box asks keep or trash) and Undo from the message (it stays about a minute); relationships: pick two characters, add a phase, add a new kind (Add new…, with dashed option); arrow keys move between events; horizontal and vertical, years/months/weeks/days; edit _timeline.json outside Obsidian and the open tab follows; Back goes to the project.
- [ ] Wiki in full: open it from a project; entries grouped by category with counts, a flat list when there are no categories; search by name and alias; click an entry (name, description, aliases, facts, body saving as you type, Linked from, Mentioned in); rename an entry (a taken name or one with / is refused); change its category from the menu or by dragging it onto a category; a character gets first and last names as aliases, an event gets a date row (day, month, year, end) that edits the timeline, and the Timeline button opens it; a character shows relationships (add one with a kind, remove with the two-click ×, new kind); New entry; New category (stays as an empty group); right-click an entry (Open in editor, Delete) and a category (rename, delete empty, remove from entries, add name aliases, new entry); greyed name suggestions from the timeline and the text (click to make the note, right-click to hide); Set categories from folders (older wikis); the settings switch for suggestions; Underline this name in chapters.
- [ ] Shelf in full: the left-sidebar Shelf and the slide-in from the edge; it follows the project of the note you are in; grid, list and details (the view button); sort Manual, Name, Date modified; search; Show: All, Favorites, Tagged (pick tags), Recent, Trash; click a folder to go in and the breadcrumb to come out; click a note (opens in its own tab, or brings the open tab forward), an outline, cards or manuscript note (opens in its own screen), a Word or RTF file (opens in the computer's own app), a PDF (opens in Obsidian); a timeline-linked note shows the clock and clicking it shows the event; select with click, Shift and Cmd/Ctrl, arrow keys, type to jump, Enter, Delete, Escape; drag to reorder (Manual sort only, a line shows where), drag onto a folder or the breadcrumb to move, drag to the empty space to move to the top level, drag a note into a chapter to make a link; files dragged in from Finder land in the folder under the pointer; right-click a note (Open, Open in a new tab, Make an editable note for PDF, Word and RTF, Favorite, Copy, Cut, Paste, Duplicate, Rename, Tags, Description, Folder color, Move to folder, Delete) and empty space (New file, New folder, Paste, Sort); Delete goes to the project trash, Restore and Delete forever from the Trash view; New file box (kinds), New folder, Import, New Project, Compile.
- [x] Make a Manuscript from the Shelf (or open an existing one). It shows the chapters in one scroll.

## 4. Timeline
- [x] `Timeline: open` shows the sample events. Switch tabs, orientation and zoom.
- [ ] `Timeline: add event` and `Timeline: add event at cursor` add events. Delete one and undo.
**timeline: add event** ads an event on today's day in the calendar, but i can't click to edit it. all in all, in the calendar i should be able to edit events by clicking at them.

**timeline: add event at cursor** does the same as add event, but then i can click on the event in the calendar and it brings me to the linked chapter, not the event.

- [x] Relationships tab: drag the circles, step the slider, see the lines change.
- [x] `Timeline: show selected event’s note` opens its wiki page.

## 5. Wiki
- [ ] `Wiki` opens. Entries are grouped by category. Change a category on one entry.
      **dragging from category only works if i place the item on the category title, not in the "group" itself, which is annoying if you have many items**
- [x] Open a character. Description, aliases and quick facts edit and save.
- [x] The character's Relationships graph shows (on 0.9.0 above the text; below it once the layout change ships). Drag a node. Change a kind or label; check it on the Timeline.
- [x] Names in a chapter are underlined (`Wiki underline: on/off`), but not the same word in small letters ("a rose" when the entry is Rose), unless the entry has an alias in small letters. Hover shows a preview (`Wiki hover preview: on/off`).
- [x] `Wiki: where does this page appear?` lists chapters. `Wiki: add first and last names of characters as aliases` runs.

## 6. Writing room (editor)
- [x] `Writer’s Den on/off` turns the room on in a chapter.
- [x] Focus band (`Focus band on/off`) dims the lines around the caret.
- [x] Typewriter scrolling keeps the caret line in the middle while typing.
- [x] Hemingway: backspace, cut, paste and undo are blocked; turn it off and they work.
- [x] `Prose check: on/off` colours words; `Prose check: what the colors mean` opens.
- [x] `Comment on selection` and `Add a task about the selection` work.
- [x] Paper look: `Cycle paper look` goes through the looks. `Page look on/off`, `Focus view on/off`, `Zen on/off` work, and Escape leaves Zen.
- [x] Text size bigger, smaller and reset change the writing pane only.
- [x] Check the editor features in **both live preview and source mode**.

## 7. Writing log
- [x] `Writing session: start/pause timer` counts; `new session` resets.
- [x] `Writing log: show/hide in the sidebar` and `Writing history: open in a tab` show today's words.
- [ ] The Writing log pop-up (ribbon or command) and the sidebar tab show the same figures: the cards, the chart, the By project and By chapter lists and the table. The Project and Chapter menus and the Day/Week/Month/Year buttons change them; the History tab button opens the history, and Pin to sidebar pins the log.
- [ ] The Writing history tab (command `Writing history: open in a tab`): the Daily, Monthly, Yearly and Calendar buttons and the ‹ › arrows work; the numbers, the charts and the calendar colours show; hovering a day shows its figures; the project menu changes them; the back button returns to the project.

## 8. Citations
- [x] `Insert citation` finds an entry from `library.bib` and inserts it. The chip is coloured and hover shows a card.
- [x] `Insert citation with the author in the sentence` gives Smith (2020).
- [x] `Citations: reference style for this project` switches APA, MLA, Chicago; the bibliography follows.
- [x] `Citations: reload the sources` picks up an edit to the .bib file.

## 9. Export and import
- [x] `Compile / export the project` → Word: the .docx opens in Word with footnotes and the bibliography.
- [x] Export → PDF: the PDF has the right pages and fonts.
- [x] Export → ePub, Markdown and text each write a file.
- [ ] A chapter with a table and a picture (`![[picture.png]]`): Word, PDF and ePub show both; Markdown keeps both as typed; a picture whose file is missing is named in the export window, which stays open with *Show the file* and *Done*; Finder does not open by itself then.
- [ ] Shelf import button and dragging files onto the Shelf work the same way: a .txt or .md arrives as a note; a .pdf, .docx and .rtf arrive as the original file.
- [ ] In the Shelf a PDF, a Word file and an RTF file each show an icon of their own kind (PDF, DOC, RTF), in grid, list and details views.
- [ ] Right-click a PDF, Word or RTF file in the Shelf, choose "Make an editable note": a note with its text appears beside it and the original stays. The same from a right-click on a document in a project's Materials; + Add there copies files into the Documents folder.
- [x] `Replace in project` replaces in several chapters; `Undo the last replace in project` restores them.

## 10. Finish
- [ ] Console has no red lines from the whole run.
      this:
      4app.js:245 Uncaught TypeError: o.isShown is not a function
    at bt (app.js:245:11028)
    at Ite (app.js:245:10805)
    at app.js:245:10387
    at app.js:245:9816
2app.js:11 Measure loop restarted more than 5 times
measure @ app.js:11

- [x] Restart Obsidian. The room, Shelf and Notepad come back as you left them.
- [x] Narrow the window to about 1100 px (a MacBook Air M2 is 1470): Home, Wiki and Timeline still fit and scroll. The plugin is desktop only.

## Small dialogs (phase 4)

- [ ] Each opens, looks as before and submits with the button and the keyboard: a name box (Rename a note, New folder, Rename a wiki entry), the comment or task box in the editor right-click menu, New kind of relationship, Delete event with a wiki note (Cancel, keep note, delete both), the research-note picker, the Move-to-folder picker, Link a file to a chapter.

- [ ] Select text in a chapter and right-click: Comment on this, Add a task about this, and Send to Notepad are all there. In the slide-in Shelf, Rename, Description, Tags and Move to folder close the drawer first so the box is fully visible. In the Organizer, hover the empty flag cell: a tooltip says how to set a flag.

## Project and file dialogs (phase 4, part 2)

- [ ] New file (Shelf right-click, the Outline's New, the Manuscript's New manuscript): the kind buttons, a wiki entry's category and, for an Event, its date and end date; Enter creates; an empty name does nothing.
- [ ] New Project (the plus in the project list, the Shelf's New Project button, the command): Book, Academic paper and Non-fiction book, Another style needs a style ID, a bad character in the name is refused, Create makes the project.
- [ ] Compile / export: the chapter list with All and None, Skip Draft, each format; the file appears in _export and shown in the file manager.
- [ ] Move chapters into a folder (on a project page and the command): a bad folder name is refused; the ticked notes move.
- [ ] Add to this canvas: ones already on the canvas are greyed; Add missing and Add selected.

## Wiki dialogs (phase 4, part 3)

- [ ] Set wiki categories from folders (the wiki's banner and its command): the plan by category, Set categories writes them, the notice's Undo takes them back, and the Wiki tab refreshes.
- [ ] "Wiki: where does this page appear?" on a wiki page: the notes that name it or an alias, sorted by count; clicking one opens it.
- [ ] Rename a wiki entry whose name is in the chapters: the "Update N mentions?" question; Yes opens Replace in project filled in; No closes.
- [ ] In the Wiki tab, an entry has a "Where it appears" button (and the right-click menu has "Where does it appear?"): the same list as the command.
- [ ] Spelling check: a typo in the short word of a full name is caught ("Erab Flotzi" for "Eran Flotzi", "David boggo" for "David bogo"); a different first letter is not.
- [ ] "Check wiki spellings in the project": each name with its near spellings; "Change the book to…" opens Replace; "Rename the entry to…" renames and checks again.

## Citation dialogs (phase 4, part 4)

- [ ] Insert citation (command): the first time in a project it asks for the reference style (the box for a style ID shows only for "Another style…"), then the picker.
- [ ] The picker: recent sources first; typing filters; picking makes a bubble and keeps the window open; click a bubble to add a page; Backspace on an empty search removes the last; the Insert row, Enter on an empty search, and Shift+Enter (the other form, Smith (2020)).
- [ ] After picking one source, the other sources stay in the list below the Insert row (the picked one has a tick) so you can pick more; picking a ticked one takes it back out.
- [ ] Click a formatted citation in the text: Edit citation: a page box each, remove a source, Add a source…, Show as text, Delete citation, Done.
- [ ] Reference style from the command, the project page's menu and Settings, Citations (the default style).

## Replace in project (phase 4, part 5)

- [ ] Command "Replace in project": type Find and Replace; the preview lists each note with its matches (struck old text, new text after it); untick single matches or whole notes; All and None; the button says how many ("Replace 3").
- [ ] Whole word, Match case, Include wiki entries: change the count; the choice is kept for next time.
- [ ] A wiki entry named like Find: "Also rename the wiki entry…" (links follow); a taken name shows the reason.
- [ ] Replace: the window closes, the message has Undo; "Undo the last replace in project" (command) does the same.
- [ ] Rename a wiki entry whose old name is in the chapters: the question, Yes opens this window filled in; replacing and undoing it does not ask again.

## The last small dialogs (phase 4, part 6)

- [ ] Manuscript, "Add existing files": search, Select all, tick some; the button says "Add 2 files"; Add puts them in the manuscript.
- [ ] Manuscript, select text, Comment: the window shows the quote; Cmd+Enter or Comment adds it; Cancel does not.
- [ ] Select text in a note, "Send to Notepad": the window shows the text; Cmd+Enter sends; Esc cancels.
- [ ] "Prose check: what the colors mean" (command, settings button, right-click on the status chip): six rows.
- [ ] "Writing log: show" opens it in a window; "Pin to sidebar" and "History tab" close it and go there.

## After testing part 6

- [ ] Settings, Prose check, "Show legend" opens the colour list.
- [ ] Manuscript, type in a chapter while the same file changes elsewhere (another app, or sync): a line over the chapter says it is not saved; Keep my text and Use the other version do what they say; nothing is overwritten before that.
- [ ] Manuscript, make the pane narrower and wider: no chapter's text is cut off; typing at the end of a long chapter does not move the page.
- [ ] Cardstack: click a card, then right on the icons over it (colour, duplicate, copy, delete): each works. In a dark theme a card without a colour can be read.
- [ ] Comment on a name at its second or third use in a chapter, in a note and on the Manuscript page: that one is highlighted, and clicking the comment in the Notepad goes to it, also after writing more text above.
- [ ] Manuscript toolbar, trash button: asks first; Cancel keeps it; Delete manuscript moves it to the trash, closes the tab, chapters stay.
- [ ] A manuscript in a project WITH an outline: "New manuscript" asks "Which chapters go in?"; Follow the outline = every outline chapter as before; Pick chapters = its own list (Add existing files opens), and outline changes no longer move it.
- [ ] A manuscript in a project without an outline: "New manuscript", give it a name, then pick the files that go in.
- [ ] Typing in a wiki entry, the notepad or another helper note does not change today's words, the goal or the writing log; typing in a chapter does.

## Menus (phase 4, part 7)

- [ ] Home, "New" button: Chapter, Cards, Wiki entry, Blank canvas.
- [ ] Manuscript, a chapter's "...": Open note, Move up/down, Remove from manuscript.
- [ ] Manuscript, "References" (academic project or Zotero): Insert citation, Reference style, Reload the sources.
- [ ] "+ Pane" chip: lists the open notes, ticks the ones in the Den; with fewer than two shows the grey hint.

## Reference library (new)

- [ ] Manuscript, References menu (academic project or Zotero), "Show library...": every source listed (A to Z by author), search by author, year, title or key; the count line says how many match.
- [ ] Click a source: its details (authors, year, published in, type, pages, DOI, link, citation key); Back to the list; Insert puts [@key] in the text where you last clicked and closes the window. In Preview there is no Insert.
- [ ] With no sources at all it says so and points to Settings, Citations.

Write the date, version and anything that failed at the bottom of each run:

| Date   | Version          | Result      | Notes |
| ------ | ---------------- | ----------- | ----- |
| dec 17 | 0.9.0 (baseline) | see in text |       |

## Languages and direction

- [ ] New Project with an Arabic (or Hebrew) name: Names in follows the name, the chapter word is in that language; change it, create the project, and open New Project again: your word is remembered.
- [ ] New Project, Academic: the section names are in the chosen language, can be edited, and the files get your names.
- [ ] In that project, Home, Outline, Organizer, Corkboard, Wiki, Timeline (all three tabs), Notepad, Cardstack and Shelf are mirrored. Dragging a card or a column to either side drops it where the line shows. An English description still reads left to right.
- [ ] A chapter with one Arabic and one English paragraph: each goes its own way, in the editor, the reading view, the Manuscript and Home's preview.
- [ ] Home > Text direction: Always left to right turns everything, Automatic turns it back. An English project looks as before.
- [ ] Export that project to Word and ePub: right-to-left paragraphs, headings in its language.

## Shared wikis

- [ ] Wiki tab, Shared wikis: make one for two chosen projects, with "Move the N entries" ticked. The entries show in both projects' Wiki tabs with a mark, and links and timelines still open them.
- [ ] A chapter of each project underlines the shared names; Cmd/Ctrl+click opens the entry in that project's Wiki; the hover card names the shared wiki.
- [ ] Untick a project: the names are no longer underlined there. Tick it again: they are back.
- [ ] Switch to "Every project, new ones too", then make a new project: it sees the entries at once.
- [ ] New entry asks "Belongs to" and remembers it. "Belongs to" on an entry, and right-click on an entry or category, move entries both ways.
- [ ] A shared Event: its date is set per project, on each project's timeline.
- [ ] Rename a shared character that both projects mention: the question covers both; Replace lists the notes of both.
- [ ] Open (in the window) shows the shared wiki by itself; Rename keeps its projects.

## Scripts (Fountain)
- [ ] New project > Screenplay: a Scenes folder with Scene 1 (properties show den-type: script) that starts with INT. LOCATION - DAY. It opens; the Outline, Corkboard and Organizer list the scenes.
- [ ] In a script note, a scene heading is bold capitals, a character name is indented, dialogue under it is indented less, a "CUT TO:" line sits at the right. An ordinary chapter note looks as before.
- [ ] Return at the end of a scene heading: a blank line and a new Action line. Return after a character: Dialogue on the next line.
- [ ] Tab on an empty line: Character, then Scene heading (INT. is added), then Transition (CUT TO:), then Action. Shift+Tab goes back. Typing on these lines gives capitals. The bar under the text names the element and what Tab gives.
- [ ] In a script, Tab after a character line toggles Dialogue and Parenthetical, and a parenthetical is put in round brackets.
- [ ] Settings > Scripts: turn the flow off, Tab and Return behave as usual; turn styling off, the script note looks plain.
- [ ] A Hebrew line is not turned into a character by capitals: Tab makes it one, and Return puts "@" in front for you. The "@" (and "." ! > on forced lines) is faded unless the caret is on that line.

### Scripts: Wiki suggestions
- Project with a Wiki character (with an alias) and a Wiki location. In a scene, Tab on an empty line to Character: a list shows the first row "next to speak?" when two people have spoken, then Wiki characters, then aliases ("also called …").
- Type the start of a name: the list narrows. Enter picks the top row when it finishes the name; Down arrow then Enter picks another row.
- Type a full name that is already complete, press Enter: goes to Dialogue (no extra pick).
- Type a new name: the last row says "Add … to the Wiki as a character"; pick it: the Wiki has a new Character note.
- Scene heading: Tab to INT. : Wiki locations and places used in this script are listed; pick one, " - " is added and the times of day follow.
- Settings > Scripts > Wiki suggestions off: no lists. A normal chapter note never shows the list.


## Scripts: compile and length
- [ ] In a Screenplay project, Compile / export lists scenes (not chapters), with pages next to each, and the one format is Fountain script. Export writes `_export/<title>.fountain`; open it: no properties, a title page when ticked, blank line between scenes.
- [ ] Scene numbers on: each heading ends in `#1#`, `#2#`… and exporting again does not double them.
- [ ] The project's Home shows pages per scene, and under the book "N pages · about M min".
- [ ] A book project's Compile window is unchanged.
- [ ] Screenplay PDF (Letter and A4): Courier, heading/action at the left margin, character, dialogue and parentheticals in their columns, page numbers top right from page 2, no number on page 1, scene numbers in both margins when ticked, title page when ticked.
- [ ] A long speech that crosses a page ends with (MORE) and the next page starts with the name and (CONT'D); a scene heading is never alone at the foot of a page.
- [ ] Screenplay Word file opens in Word with the same columns and page numbers from page 2; the title page has no number.
- [ ] Screenplay Compile / export has Final Draft (.fdx); the file opens in Final Draft (or Highland, Fade In, WriterDuet) with scene headings, characters, dialogue and styles right.
- [ ] Command "Import a script (Final Draft or Fountain)" (and Home's New > Import a script): a .fdx or .fountain file becomes one note per scene after the existing ones; the scenes read the same as the file.
- [ ] Script: dialogue focus dims everything except the chosen character's speeches (name, parentheticals, dialogue) in every open script; the badge shows Focus; "Show everything again" restores it.
- [ ] Script: character report and one character's dialogue write a note in the project folder (and replace it the next time); links go to the scenes and to Wiki characters.
- [ ] New Project > Stage play and Comic script: the first note opens with ACT ONE / SCENE ONE (stage) or PAGE ONE / PANEL 1 (comic); Home says scenes or pages; the editor styles each element (centred headings and names, indented italic directions; bold PAGE/PANEL, hanging dialogue lines); the badge names the element and Tab's next.
- [ ] A stage play and a comic script export to PDF, Word and plain text in their own layout; Home shows pages and minutes, or comic pages and panels.
