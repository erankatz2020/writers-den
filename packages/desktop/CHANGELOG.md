# Changelog of the desktop app

The release workflow puts a version's part of this file at the top of its release notes.

## 0.6.1

- **A new icon:** a desk lamp over an open book.
- **Scripts in Hebrew.** Screenplays, stage plays and comic scripts in Hebrew export right to left, in PDF and Word: the wide margin and the indents on the right, page numbers on the left, and (עוד) and (המשך) where a speech runs over the page. An Arabic or other right-to-left script gets the same page, with the English words. The project's *Text direction* can ask for either side.
- Hebrew scene headings (פנים. and חוץ.), acts and scenes (מערכה, תמונה), and comic pages and panels (עמוד, פאנל) are understood as they are, without a mark in front. Tab, the suggestions and a new script project give you the Hebrew words.
- A name typed on a Character line in a language without capitals stays in its place while you type. In a script you paste, put @ before each character's name (@דני); there are no capitals to tell it by.
- In a Fountain file, Hebrew scene headings get the full stop in front that other script apps look for.

## 0.5.1

- A script named *Page 1.fountain* is shown as *Page 1*, in the sidebar, the tabs, the book's pages and the export. The file keeps its name.
- Deleting a note closes its tab, and a deleted chapter no longer stays in the book's contents, the Outline, the Manuscript page and the export when the outline names it. Undo, or the Trash on the Shelf, brings the note back.
- In a comic script, speeches, captions and sound effects start at the same edge as the panels.

## 0.5.0

- **Notes from a PDF.** Open a PDF and choose *Make an editable note*: a note with its text appears beside it, and the PDF is kept. Word and RTF files have it too, with a right-click in Materials. A scan, which is only pictures of pages, has no text to take.
- **Documents in Materials.** A project's Materials page lists its PDF, Word and RTF files, and *+ Add* copies files from your computer into the project's Documents folder.
- **Everyday words are left alone.** A Wiki name with a capital is no longer found in the same word in small letters: "the cheapest place" is not the entry *Place*. This counts for the underline, the hover card and the list of where a name appears. To find a name in small letters too, add it that way as an alias.
- **A plain White paper.** Right-click the moon and choose White, or Settings > Appearance. For a page that is white to the edges, turn off Settings > Lamp glow > Edge shadow.
- **Search your sources from the sidebar.** *Sources* in the left sidebar opens the list of all your sources, with a search by author, year, title or key. Each one can be inserted from the list, and the window says which chapter it goes into. *Where they come from* (Zotero or a reference file) is a button in it.
- **Replace shows what to check.** Matches written differently from what you searched for ("rose" when you look for "Rose") are pointed out, and one click leaves them out. Each chapter says how many of its matches will change.

## 0.4.0

- **Scripts.** Screenplays, stage plays and comics are laid out as you write: scene headings, names, dialogue and so on, each in its place. Tab changes what a line is, Return goes on to the next thing, and the line under the page says where you are. Make a script project in New project; the files stay plain text (Fountain).
- **Names, places and times to pick from.** On a name line the app offers the characters of the Wiki and who already speaks in the scene, with a guess at who answers; on a scene heading, the places of the Wiki and the time of day. A new name can go into the Wiki from the same list.
- **A Script menu.** New scene, import a script (Final Draft or Fountain), dialogue focus (dims everything but one character's speeches), a character report, and one character's dialogue as a note. Settings > Scripts turns the layout, the keys or the lists off.
- **The Manuscript page writes like a chapter.** Its chapters now have the formatting shortcuts and the small menu over selected text, underlined Wiki names with their cards, pictures, tables, links with `[[`, the right-click menu, and a proper Undo for each chapter.
- **Paste or drag pictures into the page.** A picture you paste, or picture files you drop on the text, are copied into the book's Pictures folder and show in the page. Edit > Insert Picture (also in the right-click menu) lets you choose files. Settings > Pictures and tables has the folder's name.
- **Paste cells from a spreadsheet.** Cells copied from Excel, Numbers or Google Sheets become a table in the page. Pasted into a table, they fill its cells from the one you are in, and the table grows if it has to.
- **Drag rows and columns.** Hold the small dots beside a row or over a column and drag it to its new place. A click on the dots still opens the menu.
- **The dark look is one click away.** The moon at the top of the window changes between dark and light (Shift+Cmd+L, or Shift+Ctrl+L on Windows; also in the View menu). Right-click it for all the papers. The app also opens in the paper you last used.
- **A sidebar button that says so.** *Hide sidebar* and *Show sidebar* are now written on the left sidebar's button, and a closed sidebar leaves a handle with an arrow at the edge. On the Library screen, which has no sidebars, the buttons are grey.
- **Sources at @.** Type @ in a chapter, or on the Manuscript page, to list your sources.
- **Page breaks are your choice.** The export window has *Start each chapter on a new page* (Word and PDF): on for books, off for academic papers. New project now offers *Academic paper* and *Non-fiction or academic book*.

## 0.3.0

- **Pictures, tables and embedded notes in the page.** A picture (`![[map.png]]`), a table and another note (`![[Mira]]`, or one part of it with `![[Mira#Early life]]`) show in the text while you write. Click a picture or a note to change its Markdown; click elsewhere and it shows again. After `![[` the list offers your pictures too. Settings > Pictures and tables turns this off.
- **Easy tables.** Right-click in the page and choose Insert table (or Edit > Insert Table; Shift+Cmd+T, or Shift+Ctrl+T on Windows). It asks for a size and puts an empty table in the text. Click a cell and write; Tab goes to the next one, and past the last cell it adds a row. The small buttons round the table add, move and delete rows and columns and align a column; a right-click has all of it. Each change is one step of undo, and the note stays plain Markdown.
- **A right-click menu in the page.** Cut, copy, paste, comment on the selected text, insert a table or a citation.
- **Choose the buttons on the bottom bar.** Settings > Bottom bar has a switch for each one. A Table button is there too, off until you want it.
- **The book's name in the window's title.**
- **The Cardstack.** A cards note opens as cards in sections, as in Obsidian: write on them, drag them, colour them, change their size, undo and redo. The button at the top right opens the note as text.

## 0.2.0

- **The Manuscript page.** A manuscript opens as one page with all its chapters. You can write in it, move chapters, add comments and citations, see a preview, and export.
- **Wiki names in the text.** Names from the book's Wiki are underlined in your chapters. Rest the mouse on one to see its card; Cmd+click (Ctrl+click on Windows) opens the entry. The Wiki button under the page turns this off.
- **Comments and tasks on your text.** Select text and add a comment or a task, or send it to the Notepad. The words you picked are highlighted, and a click in the Notepad goes back to them.
- **Tables and pictures in exported books.** They are no longer lost in Word, PDF and ePub. If something cannot be included, the export window says what and why.
- **Selected text shows again.** With Page frame on, selected text had no highlight.

## 0.1.0

The first version.
