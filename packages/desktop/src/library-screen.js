'use strict';
// A plain summary of the open library, until the Library screen arrives (step 6).
function showLibrary(el, { folder, vault, choose }) {
  el.empty();
  el.createDiv({ text: folder ? folder.name : "Writer's Den" });
  if (vault) {
    const books = vault.books(), notes = vault.files.markdown().length;
    el.createDiv({ cls: 'wd-sub', text: books.length + (books.length === 1 ? ' book · ' : ' books · ') + notes + (notes === 1 ? ' note' : ' notes') });
    for (const b of books) el.createDiv({ cls: 'wd-book', text: b.name, attr: { dir: 'auto' } });
  }
  const button = el.createEl('button', { cls: 'wd-open', text: folder ? 'Open another folder…' : 'Open library folder…' });
  button.addEventListener('click', choose);
}

module.exports = { showLibrary };
