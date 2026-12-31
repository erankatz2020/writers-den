'use strict';
// The Host contract: everything the core screens need from the outside world.
//
// A Host is a plain object. The Obsidian plugin builds one in src/host-obsidian.js; the desktop app
// will build its own; tests use fakeHost() from packages/core/test/fake-host.js. A screen in
// packages/core/src/ui/ takes (host, el) and only calls what is listed here.
// Rule: add a method here, in host-obsidian.js and in fake-host.js together, never one without the others.
//
// This file grows one screen at a time during phase 3. So far: the Writing log, the Writing history, the Notepad, the Organizer and the Corkboard.

/**
 * One writing log file's figures: the project it belongs to, and its rows.
 * @typedef {object} LogSource
 * @property {string} key    The project folder's path, or 'general' for writing outside any project.
 * @property {string} name   What to call it on screen.
 * @property {Map<string, {words:number, mins:number, added:number, deleted:number}>} rows   Per day ('YYYY-MM-DD').
 * @property {Map<string, {words:number, mins:number}>} files   Per chapter per day (key 'YYYY-MM-DD\tChapter name').
 */

/**
 * @typedef {object} Host
 * @property {() => string} today                        Today's date as 'YYYY-MM-DD', in the writer's own time zone.
 * @property {{normalize:(p:string)=>string, exists:(p:string)=>Promise<boolean>, read:(p:string)=>Promise<string>, write:(p:string, text:string)=>Promise<void>, mkdir:(p:string)=>Promise<void>, writeBinary:(p:string, data:ArrayBuffer)=>Promise<void>, remove:(p:string)=>Promise<void>, list:(dir:string)=>Promise<{files:string[], folders:string[]}>, readBinary:(p:string)=>Promise<ArrayBuffer>}} raw   A file by its path inside the vault folder, even a hidden one (the plugin's own folder).
 * @property {() => string} pluginDir                    The folder the app keeps its own files in (the Zotero copy lives there).
 * @property {{get:(url:string, headers?:object)=>Promise<{status:number, json:any, text:string, headers:object}>}} http   A web request; rejects when the address cannot be reached.
 * @property {() => (string|null)} currentProjectPath   The folder path of the project the open note belongs to, or null.
 * @property {() => Array<{name:string, path:string}>} allProjects   Every writing project.
 * @property {() => Promise<LogSource[]>} logSources     The writing log figures, one entry per log file.
 * @property {() => (void|Promise<void>)} openHistory    Open the Writing history screen.
 * @property {() => (void|Promise<void>)} [openLogSidebar]   Show the Writing log in the sidebar; left out where there is none.
 * @property {HostUi} ui
 * @property {HostRender} render
 * @property {HostFiles} files
 * @property {HostProject} project
 * @property {HostWorkspace} workspace
 * @property {HostSettings} settings
 * @property {HostEditor} editor
 * @property {HostNotepad} notepad
 * @property {HostOutline} outline
 * @property {HostTimeline} timeline
 * @property {HostWiki} wiki
 * @property {HostSharedWikis} sw   Wikis that several projects use (packages/core/src/ui/shared-wikis.js).
 * @property {HostShelf} shelf
 * @property {HostCiteBook} cb   Citations for a whole book (packages/core/src/ui/cite-book.js).
 * @property {HostProjectCreate} pc   Making a new project, the template for a new wiki note, and linking a wiki event to the timeline (packages/core/src/ui/project-create.js).
 * @property {HostNoteTrash} nt   Deleting notes with a question, the project's trash and an Undo (packages/core/src/ui/note-trash.js).
 * @property {HostProjectFiles} pf   A project's files: its chapters folder, the Shelf's order, chapter numbers (packages/core/src/ui/project.js).
 * @property {{histories:() => Map<string, {undo:string[], redo:string[]}>}} cards   The cardstack's undo and redo lists per note, kept for the session.
 * @property {HostHome} home   What the Writing Projects screen needs from the plugin (packages/core/src/ui/home.js).
 * @property {HostReplace} replace
 * @property {HostCite} cite
 * @property {(path:string) => string} backLabel         The words on a "back to the project" button for a project folder path.
 * @property {(el:HTMLElement, path:string) => (void|Promise<void>)} goProject   Take the tab that holds el back to that project's screen.
 */

/**
 * A file or folder as the screens see it: Obsidian's shape (paths are relative to the vault or project root).
 * @typedef {object} FileRef
 * @property {string} path
 * @property {string} name
 * @property {string} basename
 * @property {string} extension
 * @property {FileRef} [parent]   The folder it is in.
 */

/**
 * Groups added as screens need them. Each group gets an Obsidian version first and a desktop version later.
 * @typedef {object} HostUi
 * @property {(el:HTMLElement, name:string) => void} icon       Draw the named icon into an element.
 * @property {(el:HTMLElement, html:string) => void} html       Add html (cleaned of anything unsafe) to an element.
 * @property {(text:(string|DocumentFragment), ms?:number) => {hide:()=>void}} notice   A short message that fades by itself (after ms, if given). Returns the notice, so it can be hidden early.
 * @property {(input:HTMLInputElement) => void} folderSuggest   Make a text box suggest the vault's folders as you type.
 * @property {(spec:{title?:string, cls?:string, build:(el:HTMLElement, ctl:{close:()=>void, setTitle:(t:string)=>void, modalEl:HTMLElement})=>void, onClose?:()=>void}) => void} dialog   Open a window; the core fills el. cls is a class for the window itself.
 * @property {(spec:{placeholder:string, items:()=>any[], text:(item:any)=>string, onChoose:(item:any)=>void, onDone?:()=>void}) => void} pick   Open a search list over items.
 * @property {(spec:object) => void} suggest   Open a search window the core drives: spec has placeholder, instructions, keys ({modifiers, key, run}), mount(ctl), suggestions(q), render(item, el) and choose(item). ctl has close(), inputEl, selected(), reset() and addAbove(cls).
 * @property {(onChoose:(f:FileRef)=>void, onDone?:()=>void) => void} pickNote   Search the notes and pick one.
 * @property {(title:string, quote:string, value:string, okText:string, onSubmit:(v:string)=>void) => void} editText   A small box to edit some text.
 * @property {(title:string, value:string, onSubmit:(v:string)=>void, allowEmpty?:boolean) => void} askName   A small box that asks for a name.
 * @property {(folder:FileRef, taken:Set<string>, onChoose:(f:FileRef)=>void) => void} pickChapterFile   Search a folder's notes (leaving out the names in `taken`) and pick one.
 * @property {(projectPath:string, done:()=>void) => void} askWikiCategories   The box that sets wiki categories from folders (done runs after it changed something).
 * @property {(onPick:(folder:FileRef)=>void) => void} askFolder   A box that picks a folder.
 * @property {(folder:FileRef, onCreate:(o:object)=>void, opts?:object) => void} askNewFile   The New file box (kinds of file; wiki entries may pick a category).
 * @property {() => void} askNewProject   The New project box.
 * @property {(onSubmit:(name:string, dashed:boolean)=>void) => void} askKind   A box that asks for a new kind of relationship: its name, and whether it is drawn dashed.
 * @property {(title:string, noteName:string, done:(choice:string)=>void) => void} askDeleteEvent   Ask whether to delete an event only, or its wiki note too (done gets 'event' or 'both'; closing it chooses nothing).
 * @property {(e:MouseEvent|{x:number,y:number}, items:MenuItemSpec[]) => void} menu   Show a context menu at the mouse, or at a place {x, y} when there is no mouse.
 *
 * @typedef {{separator:true} | {title:string, icon?:string, checked?:boolean, disabled?:boolean, onClick?:()=>void, iconColor?:string, iconFill?:boolean}} MenuItemSpec
 *
 * @typedef {object} HostRender
 * @property {() => {markdown:(md:string, el:HTMLElement, sourcePath:string)=>(void|Promise<void>), dispose:()=>void}} session   Render markdown like reading view.
 *
 * @typedef {object} HostFiles
 * @property {(path:string) => (FileRef|null)} get              The file or folder at a vault path. A folder has `children`.
 * @property {() => FileRef} root                              The top folder.
 * @property {(file:FileRef) => Promise<string>} read           A file's text.
 * @property {(file:FileRef) => Promise<string>} cachedRead    A file's text (may be a moment old; fine for showing).
 * @property {(file:FileRef) => (Object<string, any>|null)} frontmatter   The note's properties, if it has any.
 * @property {(file:FileRef) => string[]} tags                 The note's tags (with or without #).
 * @property {(file:FileRef, fn:(fm:any)=>void) => Promise<void>} processFrontMatter   Change the note's properties in place.
 * @property {(file:FileRef, fn:(text:string)=>string) => Promise<any>} process   Change a file's text in place (fn gets the text, returns the new text).
 * @property {(path:string, text:string) => Promise<FileRef>} create   Make a new file.
 * @property {(path:string) => Promise<any>} createFolder   Make a new folder.
 * @property {(target:string, sourcePath:string) => (FileRef|null)} resolveLink   The note a [[link]] points to, seen from the note that holds the link.
 * @property {(file:FileRef) => Promise<any>} trash   Move a file to the trash.
 * @property {() => FileRef[]} markdown   Every note in the vault.
 * @property {() => FileRef[]} all   Every file and folder the vault has loaded.
 * @property {(file:FileRef) => Promise<ArrayBuffer>} readBinary   Read a file's bytes.
 * @property {(file:FileRef, path:string) => Promise<FileRef>} copy   Copy a file to a new path.
 * @property {(file:FileRef, sourcePath:string) => string} link   A link to a file, as Obsidian writes it from the note at sourcePath.
 * @property {(fn:()=>void) => void} onChange   Call fn after a file was created, deleted, renamed or its properties changed.
 * @property {(buf:ArrayBuffer) => Promise<string>} pdfToMarkdown   The text of a PDF as markdown.
 * @property {() => Object<string, Object<string, number>>} resolvedLinks   Which notes link to which: source path, then target path, then how many links.
 * @property {(file:FileRef, newPath:string) => Promise<any>} move   Move or rename a file or folder, keeping links to it up to date.
 * @property {(files:File[], destPath:string) => Promise<any>} addDropped   Add files dragged in from outside to a folder.
 * @property {(path:string, data:ArrayBuffer) => Promise<any>} createBinary   Make a file from bytes (a kept PDF, Word file or image).
 *
 * @typedef {object} HostProject
 * @property {(folder:FileRef) => Promise<Object<string,string>>} readDescs   File descriptions kept for a folder.
 * @property {(items:FileRef[]) => FileRef[]} byChapterNumber   Numbered chapters in their number order.
 * @property {(text:string) => number} countWords
 * @property {(folder:FileRef, names:string[]) => Promise<void>} renumberFromOrder   Renumber a folder's chapters after a manual reorder.
 * @property {(o:any) => Promise<boolean>} create   Make a new project from what the New Project box collected.
 * @property {(folderPath:string) => string} notepadPath   The path of a project's notepad file (_notepad.md, or an older _scratchpad.md that is already there).
 * @property {(folder:FileRef) => {name:string, tick:boolean}[]} chapterMoveCandidates   The notes at the top of a project that could move into a chapters folder.
 * @property {(folder:FileRef, dir:string, names:string[]) => Promise<{moved:number, skipped:string[]}>} moveChaptersToFolder   Move those notes into a folder of that name.
 * @property {(file:FileRef) => (FileRef|null)} folderOf   The project a note belongs to.
 * @property {(folder:FileRef, chosen:any[], o:any) => Promise<{path:string, note?:string}>} compile   Build the book file; resolves with where it was written.
 * @property {(file:FileRef, paths:string[]) => Promise<number>} addChaptersToCanvas   Put these notes on a canvas; resolves with how many were added.
 * @property {(file:FileRef, text:string) => Promise<void>} writeDescFile   Keep a description for a file that has no properties (a PDF, an image).
 * @property {() => Map<string, any>} statCache             Words, characters and paragraphs per note, remembered between draws.
 *
 * @typedef {object} HostWorkspace
 * @property {() => (FileRef|null)} currentFile                  The note the writer is on.
 * @property {(file:FileRef) => (void|Promise<void>)} openFile   Open a file in a new tab.
 * @property {(file:FileRef) => Promise<any>} openRaw   Open a note as plain text, even a cards, manuscript or outline note.
 * @property {(path:string) => void} showInFolder   Show a file in the computer's file manager, where that is possible.
 * @property {() => boolean} canOpenExternal   Can a file open in the computer's own app?
 * @property {(path:string) => Promise<any>} openExternal   Open a file in the computer's own app.
 * @property {(file:FileRef) => void} openOrFocus   Bring a file's tab forward if it is open, else open it in a new tab.
 * @property {(file:FileRef) => Promise<any>} openInDen   Open a note in a new tab and add the tab to Writer's Den.
 * @property {(file:FileRef, newTab?:boolean) => Promise<void>} openInEditor   Open a note in an editor, reusing an open one unless a new tab is wanted.
 * @property {(link:string, sourcePath:string, newTab?:boolean) => (void|Promise<void>)} openLink   Open a [[link]] as written in sourcePath.
 * @property {(e:DragEvent) => (FileRef|null)} noteFromDrag      Which note is being dragged, if any.
 *
 * @typedef {object} HostHome   The Writing Projects screen: the other screens it opens, and a few things it asks the plugin to do.
 * @property {(marker:(FileRef|null)) => void} setContext   The project the screen shows is now the one the Notepad and the Shelf follow (marker: its _project.md).
 * @property {() => any} openOutline   Open the project's Outline tab.
 * @property {() => any} openOrganizer   Open the project's Organizer tab.
 * @property {() => any} openCorkboard   Open the project's Corkboard tab.
 * @property {(projectPath:string, sel?:string) => any} openWiki   Open the project's Wiki tab (with an entry selected if given).
 * @property {(projectPath:string) => void} askDeleteProject   Ask whether to delete a project (with an Undo afterwards).
 * @property {() => Promise<any>} flushLog   Write the writing log of the open session to its file now.
 *
 * @typedef {object} HostEditor   The editor an extension (core/src/editor/) is running in; `view` is CodeMirror's.
 * @property {(view:any) => (FileRef|null)} fileOf        The note the editor shows.
 * @property {() => (FileRef|null)} activeFile            The note in front, for an editor that does not say.
 * @property {(view:any) => boolean} livePreview          Is the editor showing formatted text rather than the source?
 * @property {(view:any) => (HTMLElement|null)} pane      The pane the editor is in (writing modes mark it with classes).
 * @property {(parent:HTMLElement, o:{file:() => FileRef, text:string, onInput:() => void, onFocus:() => void, onBlur:() => void}) => any} [chapterBox]   An editor for one chapter
 *   of the Manuscript page, where the host has one; without it the page uses a plain text box. It has a text box's value, selectionStart, selectionEnd, setSelectionRange and focus, and
 *   el, sync(text) (the file changed elsewhere), insert(text), reveal({from, to}|null), repaint() and close().
 *
 * @typedef {object} HostSettings
 * @property {() => any} get    The live settings object.
 * @property {() => (void|Promise<void>)} save
 *
 * @typedef {object} HostOutline   The project's outline note and what it drives.
 * @property {(folder:FileRef) => FileRef[]} find   The outline notes of a project folder.
 * @property {(folder:FileRef) => Promise<(FileRef|null)>} create   Make an outline from the current chapters.
 * @property {(file:FileRef) => Promise<any>} openRaw   Open the outline note as text.
 * @property {(file:FileRef) => Promise<any>} syncOrder   Put the linked chapters in the outline's order (in _order.md).
 * @property {(file:FileRef) => Promise<any>} syncNumbers   Give the linked chapters their numbers from the outline order.
 * @property {(folder:FileRef) => FileRef} chapterHome   The folder that holds the project's chapters.
 * @property {(folder:FileRef) => (FileRef|null)} chaptersFolder   The project's Chapters folder, if it has one.
 * @property {(folder:FileRef) => Promise<FileRef>} newChapterFolder   The folder a new chapter file goes into (made if needed).
 * @property {() => Map<string, {undo:string[], redo:string[]}>} histories   Undo and redo lists per outline note.
 *
 * @typedef {object} HostTimeline   The project's timeline file and the wiki notes its events can have.
 * @property {(folder:{path:string}) => string} path   Where the project's _timeline.json is.
 * @property {(folder:FileRef) => Promise<{data:any, error:string, readOnly:boolean, exists:boolean}>} read   Read and check the timeline file.
 * @property {(folder:FileRef, data:any) => Promise<boolean>} write   Save timeline data (false when the file has to be left alone).
 * @property {(projectPath:string) => Map<string, string>} noteIds   The wiki notes that carry a timeline-id: id to path.
 * @property {(projectPath:string, category:string) => {name:string, path:string}[]} wikiEntries   The project's wiki entries of one category.
 * @property {(projectPath:string, opts:{cat:string, name:string, desc?:string, fm?:string[]}) => Promise<(FileRef|null)>} createWikiNote   Make a wiki note in the right category.
 * @property {(file:FileRef, projectPath?:string) => Promise<any>} openWikiNote   Open a wiki note, in this project's Wiki when it is a shared one.
 * @property {(projectPath:string) => FileRef[]} projectChapters   The project's chapter notes.
 * @property {(projectPath:string, kind:string, id:string, path:string) => Promise<any>} attachNote   Link a wiki note to a character or location on the timeline.
 * @property {(projectPath:string, sel?:string) => Promise<any>} open   Open the project's Timeline tab (with an event selected if given).
 * @property {(projectPath:string, fn:(data:any)=>boolean, create?:boolean) => Promise<boolean>} edit   Change the project's timeline wherever it lives (an open tab or the file).
 * @property {(projectPath:string) => Promise<{data:any, error:string, readOnly:boolean, exists:boolean}>} dataFor   The timeline as it is now, with unsaved edits of an open tab.
 *
 * @typedef {object} HostWiki   A project's wiki: categories, name hints, aliases, and the link between an entry and a timeline event.
 * @property {(projectPath:string) => string[]} extraCats   Categories the writer made that no entry uses yet.
 * @property {(projectPath:string) => any[]} migrationPlan   Entries that only have a folder as their category.
 * @property {(projectPath:string) => Promise<any[]>} hints   Names in the chapters that have no entry yet.
 * @property {(projectPath:string, name:string) => Promise<any>} hideHint   Stop suggesting a name.
 * @property {(projectPath:string, cat:string, done:(file:(FileRef|null))=>void) => void} newEntry   Ask for a name and make a new entry.
 * @property {(projectPath:string, key:string) => Promise<any>} addCat   Add an empty category.
 * @property {(projectPath:string, key:string) => Promise<any>} dropCat   Remove an empty category.
 * @property {(file:FileRef, cat:string) => Promise<any>} addNameAliases   Add the first and last names of a character as aliases.
 * @property {(projectPath:string) => Promise<any>} addNameAliasesAll   The same for every character.
 * @property {(file:FileRef, patch:object, projectPath?:string) => Promise<any>} linkEvent   Put an entry on the timeline as an event, or change its date. projectPath says whose timeline; needed for an entry of a shared wiki.
 * @property {(file:FileRef, projectPath?:string) => Promise<any>} eventOf   The timeline event an entry is linked to (on that project's timeline), or null.
 * @property {(file:FileRef) => string[]} namesOf   The entry's name and aliases.
 * @property {(plan:any[]) => Promise<any[]>} applyPlan   Write the planned categories into the entries; resolves with what undo needs.
 * @property {(done:any[]) => Promise<number>} undoPlan   Take those categories out again; resolves with how many entries went back.
 *
 * @typedef {{id:string, name:string, path:string, all:boolean}} SharedWiki   all: every project uses it.
 * @typedef {object} HostSharedWikis   One wiki for several projects. Its files are described in logic/shared-wiki.js.
 * @property {(path:string) => (SharedWiki|null)} at   The shared wiki whose folder is exactly this path.
 * @property {(path:string) => (SharedWiki|null)} ofPath   The shared wiki that holds a file.
 * @property {() => SharedWiki[]} list   Every shared wiki.
 * @property {(projectPath:string) => SharedWiki[]} of   The ones a project uses.
 * @property {(w:SharedWiki) => {name:string, path:string}[]} projects   The projects that use one.
 * @property {(path:string) => {file:FileRef, shared:(SharedWiki|null)}[]} entries   The wiki entries a project sees: its own, then the shared ones.
 * @property {(file:FileRef, projectPath:string) => {key:string, source:string}} category   An entry's category.
 * @property {(file:FileRef) => (string[]|null)} bookPaths   The project folders an entry's name is looked for in; null: the whole vault.
 * @property {(name:string, o:{all?:boolean, projects?:string[]}) => Promise<SharedWiki>} create   Make one.
 * @property {(w:SharedWiki, name:string) => Promise<SharedWiki>} rename   Rename its folder.
 * @property {(w:SharedWiki, all:boolean) => Promise<void>} setAll   For every project, or for chosen ones.
 * @property {(w:SharedWiki, projectPath:string, on:boolean) => Promise<void>} setProject   Let a project use it, or not.
 * @property {(files:FileRef[], w:(SharedWiki|null), projectPath:string) => Promise<{moved:string[], skipped:string[]}>} move   Move entries into it, or (null) into the project's own wiki.
 * @property {(r:object, where:string) => string} moveText   What to say after a move.
 * @property {(projectPath:string) => string} newIn   Where the project's new entries go: a shared wiki's id, or ''.
 * @property {(projectPath:string, id:string) => Promise<void>} setNewIn   Remember that.
 *
 * @typedef {object} HostCite   Citations: the library of sources, and putting a citation in the text.
 * @property {() => any[]} all   Every source the writer can cite.
 * @property {() => boolean} loaded   Whether Zotero's items have been read.
 * @property {() => boolean} usesZotero   Whether Zotero is one of the sources.
 * @property {(full?:boolean) => Promise<any>} sync   Read Zotero again.
 * @property {(path:string) => Promise<any>} zotGet   A request to Zotero's local API.
 * @property {() => Iterable<string>} keys   Every source key known.
 * @property {(it:any) => string} keyOf   The citation key of a source ('' if it has none yet).
 * @property {(key:string) => (any|null)} item   The source with this key.
 * @property {() => string} source   Where the sources come from: 'zotero', 'file' or 'both'.
 * @property {(target:any, list:any[], narrative:boolean, locs:string[]) => Promise<any>} insert   Put a citation of these sources in the text.
 * @property {() => Promise<any>} openFromActive   Open the source picker for the editor the writer is in.
 * @property {(pf:(FileRef|null)) => string} styleFor   The reference style of a project (or the default).
 * @property {(pf:(FileRef|null), id:string) => Promise<any>} setStyle   Change that style.
 * @property {(quiet?:boolean) => Promise<any>} reload   Read the sources again.
 * @property {() => {source:string, file:string, zotero:number, fileCount:number}} config   Where the sources come from ('zotero', 'file' or 'both'), the reference file's path, and how many sources each has.
 * @property {(v:string) => Promise<any>} setSource   Choose 'zotero', 'file' or 'both'.
 * @property {(path:string) => Promise<any>} setFile   Choose the reference file.
 * @property {() => Promise<{ok:boolean, n?:number, error?:string}>} loadFile   Read the reference file.
 * @property {(err:any) => string} errorText   Words for a Zotero problem.
 * @property {() => (any|null)} target   Where a citation goes: the note being edited, or the chapter box last typed in on a Manuscript page.
 * @property {(file:FileRef) => (FileRef|null)} projectFile   The project note (_project.md) that holds a file's reference style.
 * @property {(text:string) => {from:number, to:number, cls:string, attrs:object}[]} ranges   The pieces of a plain text to colour as citations.
 * @property {(el:HTMLElement) => (((key:string, newKey:string) => void)|null)} keyFixer   For a citation shown in the editor: a function that swaps a misspelt key for a suggested one; null elsewhere.
 * @property {(el:(HTMLElement|null)) => void} hoverAt   The mouse is on this citation (or on none): show its card, or let it go.
 *
 * @typedef {object} HostCiteBook   citeBook(texts, style, opt), citeBookNote(cb), citeRefsChapter(cb, style, book), citeSuggest(key, max), citeSourcesName().
 *
 * @typedef {object} HostProjectCreate   wikiTemplate(cat), wikiLinkEvent(file, patch), createProject(options, open): open({kind, o, folder, first|ms}) shows the new project.
 *
 * @typedef {object} HostNoteTrash   askDelete(files, opts), usedBy(project, files), toTrash(project, files), putBack(project, moved).
 *
 * @typedef {object} HostProjectFiles   A project's files, in the core: chaptersFolder, chapterHome, newChapterFolder, chapterMoveCandidates, moveChaptersToFolder, chapterNum, byChapterNumber, renumberFromOrder, folderOrder, writeOrderFile, findOutlines, findManuscripts, syncOutlineOrder, exCollect, countWords.
 *
 * @typedef {object} HostReplace   Replace in project, which lives in the core (packages/core/src/ui/replace.js) and works through the rest of the host.
 * @property {() => (object|null)} opts   What the window starts with: what the writer chose last time.
 * @property {(o:object) => void} setOpts   Remember that choice.
 * @property {() => (object|null)} last   The last replace, for the undo command.
 * @property {(folder:FileRef, init?:object) => void} open   Open the window for a project, with the boxes filled in if init is given.
 * @property {(init?:object) => void} openFromContext   The command: open it for the project the open note is in.
 * @property {(folder:FileRef, opt?:object) => FileRef[]} files   The notes a replace looks in.
 * @property {(folder:FileRef, find:string, opt?:object) => Promise<any[]>} scan   What a replace would change; nothing is written.
 * @property {(folder:FileRef) => Promise<any[]>} spellCheck   Wiki names the book also spells a little differently.
 * @property {(folder:FileRef, name:string, without?:string[]) => Promise<any[]>} nearScan   Close spellings of a name in the book.
 * @property {(folder:FileRef) => any[]} wikiEntries   The project's wiki entries and their aliases.
 * @property {(folder:FileRef, find:string, matchCase?:boolean) => any[]} wikiFind   The entries whose name or alias is the text.
 * @property {(hit:any, name:string) => string} wikiProblem   Why an entry cannot take this name (empty if it can).
 * @property {(plan:any[], replacement:string, find?:string, wiki?:any[]) => Promise<{rec:any, skipped:string[]}>} replace   Replace the ticked matches (and rename entries).
 * @property {(rec:any) => Promise<{restored:string[], kept:string[]}>} undo   Put a replace back.
 * @property {(res:any) => void} notice   The message after a replace, with its Undo.
 * @property {(rec?:any) => Promise<void>} undoNow   The undo command.
 * @property {(path:string) => void} ownRename   Tell it the next rename is its own, so it does not ask about it.
 * @property {(file:any, oldPath:string) => void} onRename   A note was renamed: maybe ask about the mentions of its old name.
 * @property {(file:any, oldPath:string, path?:string) => Promise<any>} renameCheck   What to ask after a rename, or null.
 */

module.exports = {};
