'use strict';
const { makeNotes } = require('../../core/src/ui/make-notes');

// A PDF in a tab, shown by the viewer built into the app's browser (zoom, search and print come with it).
class PdfUI {
  constructor(host, el) { this.host = host; this.contentEl = el; this.file = null; this._url = ''; this._key = ''; this._turn = 0; }

  // Drawn again only for another file or a changed one, so the page being read stays where it is.
  async draw() {
    const turn = ++this._turn, c = this.contentEl, f = this.file;
    if (!f || this.host.files.get(f.path) !== f) { this.dispose(); c.empty(); c.createDiv({ cls: 'wr-hm-empty', text: 'This file is gone.' }); return; }
    const key = f.path + ':' + f.stat.mtime + ':' + f.stat.size;
    if (key === this._key) return;
    let data;
    try { data = await this.host.files.readBinary(f); } catch (e) { console.error(e); data = null; }
    if (turn !== this._turn) return;
    this.dispose();
    this._key = key;
    c.empty();
    const bar = c.createDiv({ cls: 'wd-pdf-bar' });
    bar.createEl('h2', { text: f.name, attr: { dir: 'auto' } });
    const make = bar.createEl('button', { cls: 'wr-hm-btn', text: 'Make an editable note', attr: { 'aria-label': 'A note beside the PDF with its text. The PDF is kept.' } });
    make.addEventListener('click', async () => {
      make.disabled = true; make.setText('Reading…');
      try { const made = await makeNotes(this.host, [f]); if (made.length) await this.host.workspace.openFile(made[0]); }
      finally { make.disabled = false; make.setText('Make an editable note'); }
    });
    const open = bar.createEl('button', { cls: 'wr-hm-btn', text: 'Open in default app' });
    open.addEventListener('click', () => this.host.openPdf(f).catch((e) => this.host.ui.notice('The file could not be opened: ' + e.message)));
    if (!data) { c.createDiv({ cls: 'wr-hm-empty', text: 'This file could not be read.' }); return; }
    this._url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
    c.createEl('iframe', { cls: 'wd-pdf-page', attr: { src: this._url + '#navpanes=0', title: f.name } });
  }

  dispose() {
    if (this._url) URL.revokeObjectURL(this._url);
    this._url = ''; this._key = '';
  }
}

module.exports = { PdfUI };
