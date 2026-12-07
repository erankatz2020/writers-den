# Changelog

## 0.4.1

- **Clearer "source not found".** When a citation's key matches no source, the hover card says so, names where Writer's Den looked (Zotero, your reference file, or both) and suggests close keys ("did you mean @smith2020?"). In the editor, a click on a suggestion fixes the key. The export message lists the missing keys the same way.
- **New Project window.** The Sections dropdown stays inside the window instead of spilling past its edge.
- **Chicago footnotes.** A cited page replaces the source's page range in the note: "(2020): 12." instead of "(2020): 455–470, p. 12."
- **IEEE.** Several sources in one citation are written "[2], [1]" instead of "[2; 1]".
- **.bib files.** A space after a special letter such as ø (`{\o}`) is no longer lost.
- **Automatic tests** for the citation code run on every change (`npm test`).

## 0.4.0

- Academic writing: an Academic project type, citations from Zotero or a reference file (.bib, .json, .ris), citation styles, footnotes and a reference list in the Manuscript Preview and export.
