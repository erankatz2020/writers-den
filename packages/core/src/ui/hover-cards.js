'use strict';
// The hover cards: a wiki entry when the pointer rests on an underlined name, and a source (or a "not found" with
// suggestions) when it rests on a citation. They draw into the page's body and ask a Host for everything else.
// Moved out of src/plugin.js (phase 6). start() listens on the page; dispose() lets go.
const { refFormat } = require('../logic/refs');
const { citeShort } = require('../logic/cite');

class HoverCards {
  constructor(host) { this.host = host; this._off = []; }
  start() {
    const doc = activeDocument, on = (type, fn, cap) => { doc.addEventListener(type, fn, cap); this._off.push(() => doc.removeEventListener(type, fn, cap)); };
    on('mouseover', (e) => {
      const t = e.target;
      this.wikiOver(e);
      if (t && t.closest && t.closest('.wr-ms-ta')) return;   // chapter boxes on a Manuscript page report their own hits
      if (t && t.closest && t.closest('.wr-cite-card')) { this.citeKeepCard(); return; }
      this.citeHoverAt(t && t.closest ? t.closest('.wr-cite-key') : null);
    });
    on('keydown', (e) => { if (e.key === 'Escape') { this.hideWikiCard(); this.hideCiteCard(); } });
    on('scroll', (e) => {
      const inCard = (sel) => e.target && e.target.closest && e.target.closest(sel);
      if (!inCard('.wr-wiki-card')) this.hideWikiCard();
      if (!inCard('.wr-cite-card')) this.hideCiteCard();
    }, true);
  }
  dispose() { for (const f of this._off) f(); this._off = []; this.hideWikiCard(); this.hideCiteCard(); }
  wikiOver(e) {
    if (this.host.settings.get().wiki.hover === false) return;
    const t = e.target, el = t && t.closest ? t.closest('.wr-wiki') : null;
    if (el) {
      window.clearTimeout(this._whHide);
      if (this._whFor === el) return;
      window.clearTimeout(this._whT);
      this._whT = window.setTimeout(() => this.showWikiCard(el), 350);
      return;
    }
    if (t && t.closest && t.closest('.wr-wiki-card')) { window.clearTimeout(this._whHide); return; }
    window.clearTimeout(this._whT);
    if (this._whCard) { window.clearTimeout(this._whHide); this._whHide = window.setTimeout(() => this.hideWikiCard(), 250); }
  }
  async showWikiCard(el) {
    const host = this.host, f = host.files.get(el.getAttribute('data-wiki'));
    if (!f || f.children || !el.isConnected) return;
    this.hideWikiCard();
    this._whFor = el;
    const fm = host.files.frontmatter(f) || {};
    const card = activeDocument.body.createDiv({ cls: 'wr-wiki-card' });
    this._whCard = card;
    const head = card.createDiv({ cls: 'wr-wiki-card-head' });
    const title = head.createDiv({ cls: 'wr-wiki-card-title', text: f.basename }); title.setAttribute('dir', 'auto');
    title.addEventListener('click', () => { this.hideWikiCard(); host.workspace.openFile(f); });
    let al = fm.aliases || fm.alias || []; if (typeof al === 'string') al = al.split(',');
    al = al.map((x) => String(x).trim()).filter(Boolean);
    if (al.length) card.createDiv({ cls: 'wr-wiki-card-sub', text: 'Also: ' + al.join(', ') }).setAttribute('dir', 'auto');
    if (fm.description) card.createDiv({ cls: 'wr-wiki-card-desc', text: String(fm.description) }).setAttribute('dir', 'auto');
    const skip = new Set(['type', 'aliases', 'alias', 'tags', 'description', 'cssclasses', 'detect', 'flag', 'target', 'favorite', 'created']);
    const facts = Object.keys(fm).filter((k) => !skip.has(k) && ['string', 'number', 'boolean'].includes(typeof fm[k]));
    if (facts.length) {
      const fb = card.createDiv({ cls: 'wr-wiki-card-facts' });
      for (const k of facts) { const r = fb.createDiv(); r.createSpan({ cls: 'wr-wiki-card-k', text: k + ': ' }); r.createSpan({ text: String(fm[k]) }).setAttribute('dir', 'auto'); }
    }
    let raw = '';
    try { raw = await host.files.cachedRead(f); } catch { /* ignore */ }
    if (this._whCard !== card) return;
    const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    if (body) {
      const box = card.createDiv({ cls: 'wr-wiki-card-body markdown-rendered' });
      this._whComp = host.render.session();
      try { await this._whComp.markdown(body.slice(0, 1500), box, f.path); } catch { box.setText(body.slice(0, 600)); }
      if (this._whCard !== card) return;
    }
    const shared = host.sw.ofPath(f.path);
    card.createDiv({ cls: 'wr-wiki-card-foot', text: (shared ? 'From the shared wiki “' + shared.name + '” · ' : '') + 'Cmd/Ctrl+click the name to open in the Wiki' });
    const r = el.getBoundingClientRect(), cw = Math.min(card.offsetWidth || 380, window.innerWidth - 16), ch = card.offsetHeight;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - cw - 8));
    let top = r.bottom + 6;
    if (top + ch > window.innerHeight - 8) top = Math.max(8, r.top - ch - 6);
    card.style.left = left + 'px'; card.style.top = top + 'px';
    card.addClass('is-shown');
  }
  hideWikiCard() {
    window.clearTimeout(this._whT); window.clearTimeout(this._whHide);
    this._whFor = null;
    if (this._whCard) { this._whCard.remove(); this._whCard = null; }
    if (this._whComp) { try { this._whComp.dispose(); } catch { /* ignore */ } this._whComp = null; }
  }
  citeKeepCard() { window.clearTimeout(this._chHide); this._chHide = null; }
  // The mouse is on this citation (or on none): show its card after a short rest, or let the card go.
  citeHoverAt(el) {
    if (el && (!this.host.settings.get().cite.on || this.host.settings.get().cite.hover === false)) el = null;
    if (el) {
      this.citeKeepCard();
      if (this._chFor === el) return;
      window.clearTimeout(this._chT);
      this._chT = window.setTimeout(() => this.showCiteCard(el), 350);
      return;
    }
    window.clearTimeout(this._chT); this._chFor = this._chCard ? this._chFor : null;
    if (this._chCard && !this._chHide) this._chHide = window.setTimeout(() => this.hideCiteCard(), 250);
  }
  showCiteCard(el) {
    if (!el.isConnected) return;
    this.hideCiteCard();
    this._chFor = el;
    const key = el.getAttribute('data-cite'), it = this.host.cite.item(key);
    const card = (el.ownerDocument || activeDocument).body.createDiv({ cls: 'wr-wiki-card wr-cite-card' });
    this._chCard = card;
    if (!it) {
      card.addClass('is-missing');
      card.createDiv({ cls: 'wr-wiki-card-title', text: '@' + key + ': source not found' });
      if (!this.host.cite.loaded()) {
        card.createDiv({ cls: 'wr-wiki-card-desc', text: 'Your sources have not been read yet. ' + (this.host.cite.usesZotero() ? 'Open Zotero, then run “Citations: reload the sources”.' : 'Choose your reference file in Settings, Citations.') });
      } else {
        card.createDiv({ cls: 'wr-wiki-card-desc', text: 'There is no source with the key “' + key + '” in ' + this.host.cb.citeSourcesName() + '.' });
        const sug = this.host.cb.citeSuggest(key);
        // In the editor, a suggestion replaces the key when clicked.
        const fix = this.host.cite.keyFixer(el);
        if (sug.length) {
          const row = card.createDiv({ cls: 'wr-wiki-card-desc wr-cite-sug-row' });
          row.appendText('Did you mean ');
          sug.forEach((k2, i) => {
            if (i) row.appendText(i === sug.length - 1 ? ' or ' : ', ');
            const s2 = this.host.cite.item(k2), label = '@' + k2 + (s2 ? ' (' + citeShort(s2) + ')' : '');
            if (!fix) { row.createEl('b', { text: label }); return; }
            const a = row.createEl('a', { text: label, href: '#' });
            a.addEventListener('click', (e) => {
              e.preventDefault(); this.hideCiteCard();
              fix(key, k2);
            });
          });
          row.appendText('?');
        }
        card.createDiv({ cls: 'wr-wiki-card-desc', text: sug.length ? 'Or, if the source is new, add it and run “Citations: reload the sources”.' : 'Check the spelling of the key. If the source is new, add it and run “Citations: reload the sources”.' });
      }
    } else {
      const title = card.createDiv({ cls: 'wr-wiki-card-title', text: it.t || citeShort(it) }); title.setAttribute('dir', 'auto');
      const names = (it.a || []).map((a) => a.f ? a.l + ', ' + a.f : a.l);
      card.createDiv({ cls: 'wr-wiki-card-sub', text: (names.length ? names.join('; ') + (it.ed ? ' (ed.)' : '') + ' · ' : '') + (it.y || 'n.d.') }).setAttribute('dir', 'auto');
      if (it.pub) card.createDiv({ cls: 'wr-wiki-card-desc', text: it.pub }).setAttribute('dir', 'auto');
      const bib = card.createDiv({ cls: 'wr-wiki-card-body wr-cite-bib' });
      const style = this.host.cite.styleFor(this.host.workspace.currentFile());
      if (it.lib === 'file') {
        // From the reference file: the entry as it will appear in the reference list (titles in italics).
        const md = refFormat(it, style).bib, re = /\\([*_\\[\]])|\*|[^*\\]+|\\/g;
        let em = false, m;
        while ((m = re.exec(md))) { if (m[0] === '*') em = !em; else (em ? bib.createEl('i') : bib.createSpan()).appendText(m[1] || m[0]); }
        const foot = card.createDiv({ cls: 'wr-wiki-card-foot' });
        foot.createSpan({ text: '@' + key + ' · from ' + String(this.host.settings.get().cite.file).split('/').pop() });
      } else {
        this.host.cite.zotGet(it.lib + '/items/' + it.k + '?format=bib&style=' + encodeURIComponent(style)).then((r) => {
          if (this._chCard !== card || !r.text) return;
          bib.empty(); this.host.ui.html(bib, r.text);
        }).catch(() => { /* Zotero closed: the plain details above are enough */ });
        const foot = card.createDiv({ cls: 'wr-wiki-card-foot' });
        foot.createSpan({ text: '@' + key + ' · ' });
        const open = foot.createEl('a', { text: 'Show in Zotero', href: '#' });
        open.addEventListener('click', (e) => {
          e.preventDefault(); this.hideCiteCard();
          activeWindow.open(it.lib === 'users/0' ? 'zotero://select/library/items/' + it.k : 'zotero://select/groups/' + it.lib.split('/')[1] + '/items/' + it.k);
        });
      }
    }
    const r = el.getBoundingClientRect(), cw = Math.min(card.offsetWidth || 380, window.innerWidth - 16), ch = card.offsetHeight;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - cw - 8));
    let top = r.bottom + 6;
    if (top + ch > window.innerHeight - 8) top = Math.max(8, r.top - ch - 6);
    card.style.left = left + 'px'; card.style.top = top + 'px';
    card.addClass('is-shown');
  }
  hideCiteCard() {
    window.clearTimeout(this._chT); this.citeKeepCard();
    this._chFor = null;
    if (this._chCard) { this._chCard.remove(); this._chCard = null; }
  }
}

module.exports = { HoverCards };
