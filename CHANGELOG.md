# Changelog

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
