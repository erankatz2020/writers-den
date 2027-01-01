'use strict';
// The Timeline screen: one project's story time. The Main view (horizontal or vertical) and the details
// panel for the selected event. Everything is saved to the project's _timeline.json at once.
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host (see ../host.js) instead of the plugin
// class and Obsidian. The tab itself (its state and the file watching) stays a thin view in the plugin.
const { applyDir, projectDirection } = require('./direction');
const { shownName } = require('../logic/fountain');
const { TL_DAY, TL_MONTHS, TL_PALETTE, TL_RES, TL_UNITS, tlAddEvent, tlAddPhase, tlArcBeats, tlArcFit, tlBase, tlCalKeys, tlCalMonth, tlCirclePos, tlClamp, tlColorOf, tlConvertDate, tlDateProblem, tlDefaultArc, tlDefaultDate, tlDefaultTracks, tlDeleteEvent, tlEndProblem, tlEndSpan, tlEventColor, tlEventDots, tlFormat, tlGapHeight, tlHasFullDates, tlHex, tlHuman, tlIsRtl, tlKindOfSelect, tlMonthKey, tlNoteName, tlOngoing, tlPack, tlPartsOfDate, tlPhasesAt, tlPlayGraph, tlRelChanges, tlRelEdges, tlRemovePhase, tlResolveAll, tlRestoreEvent, tlScale, tlSerialize, tlShortName, tlSlug, tlSpanFit, tlTickMode, tlTicks, tlTrackX, tlUntil } = require('../logic/timeline');
const { wkYamlValue } = require('../logic/wiki');
const { Menu } = require('./menu');
const { tlDateBoxes, tlKindSelect } = require('./timeline-widgets');

const TL_CARD_W = 178, TL_LANE = 76, TL_TOP = 70;
const TL_TABS = [['main', 'Main timeline'], ['chars', 'Characters'], ['arcs', 'Arcs'], ['cal', 'Calendar']];
const TL_TYPES = [['year', 'Year'], ['month', 'Month'], ['day', 'Full date'], ['rel', 'Relative']];
const TL_BADGE = { year: 'Year only', month: 'Month', day: 'Full date', rel: 'Relative' };
// A note, not a folder (a folder has children).
const isFile = (f) => !!f && !f.children;

class TimelineUI {
  constructor(host, el) {
    this.host = host; this.contentEl = el; this.projectPath = null; this.data = null; this.error = ''; this.readOnly = false;
    this.sel = null; this._save = null; this._text = null; this._reveal = false; this._focus = null;
  }
  start() { this.contentEl.addEventListener('keydown', (e) => this.key(e)); }
  // Called when a vault file was changed: our own timeline file means someone else wrote it.
  onFileModified(f) { if (this.projectPath && f.path === this.host.timeline.path({ path: this.projectPath })) this.external(); }

  // ---- data ----
  get folder() { const f = this.projectPath && this.host.files.get(this.projectPath); return f && f.children ? f : null; }
  async load() {
    const fo = this.folder;
    if (!fo) { this.data = null; this.error = ''; this.draw(); return; }
    const r = await this.host.timeline.read(fo);
    this.data = r.data; this.error = r.error; this.readOnly = r.readOnly;
    this._text = r.data ? tlSerialize(r.data) : null;
    // an event whose note is gone from its path (moved while Writer's Den was not watching) finds it again by its timeline-id
    let fixed = false;
    if (r.data && !r.error && !r.readOnly && r.data.events.some((e) => e.note)) {
      const ids = this.host.timeline.noteIds(this.projectPath);
      for (const e of r.data.events) if (e.note && !this.host.files.get(e.note) && ids.has(e.id)) { e.note = ids.get(e.id); fixed = true; }
    }
    if (fixed) this.changed(); else this.draw();
  }
  // The file changed on disk: show it, unless that was our own write or we have unsaved edits.
  async external() {
    if (this._save != null || !this.folder) return;
    const r = await this.host.timeline.read(this.folder);
    if (this._save != null || (r.data ? tlSerialize(r.data) : null) === this._text) return;
    this.data = r.data; this.error = r.error; this.readOnly = r.readOnly; this._text = r.data ? tlSerialize(r.data) : null;
    this.draw();
  }
  changed() { this.draw(); window.clearTimeout(this._save); this._save = window.setTimeout(() => this.flush(), 300); }
  async flush() {
    if (this._save == null) return;
    window.clearTimeout(this._save); this._save = null;
    const fo = this.folder;
    if (!fo || !this.data || this.error || this.readOnly) return;
    this._text = tlSerialize(this.data);
    await this.host.timeline.write(fo, this.data);
  }
  results() { return tlResolveAll(this.data.events); }
  evOf(id) { return this.data.events.find((e) => e.id === id) || null; }
  // The time axis: the project's own setting, else the letters of the event titles.
  rtl() { const d = projectDirection(this.host, this.projectPath); return d && d.mode !== 'auto' ? d.dir === 'rtl' : tlIsRtl([this.projectPath || ''].concat(this.data.events.map((e) => e.title))); }

  // ---- drawing ----
  seg(parent, opts, cur, fn, label) {
    const box = parent.createDiv({ cls: 'wr-tl-seg', attr: { role: 'group', 'aria-label': label || '' } });
    for (const [k, l] of opts) { const b = box.createEl('button', { text: l, attr: { 'aria-pressed': String(cur === k) } }); b.disabled = this.readOnly; b.addEventListener('click', () => { if (cur !== k) fn(k); }); }
    return box;
  }
  draw() {
    const c = this.contentEl, host = this.host, old = c.querySelector('.wr-tl-scroll'), sl = old ? old.scrollLeft : 0;
    c.empty(); applyDir(host, c, this.projectPath);
    if (!this.projectPath || !this.folder) { c.createDiv({ cls: 'wr-hm-empty', text: 'Open the timeline from a project (Writing Projects, then a project, then Timeline).' }); return; }
    const top = c.createDiv({ cls: 'wr-hm-top' });
    const back = top.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Back to the project' } });
    host.ui.icon(back.createSpan({ cls: 'wr-hm-btn-icon' }), 'chevron-left'); back.createSpan({ text: host.backLabel(this.projectPath) });
    back.addEventListener('click', () => host.goProject(c, this.projectPath));
    const h = top.createEl('h2'); const hl = h.createSpan({ cls: 'wr-hm-crumb is-link', text: this.projectPath.split('/').pop() + ' / ' }); hl.addEventListener('click', () => host.goProject(c, this.projectPath)); h.createSpan({ text: 'Timeline' });
    if (this.error || !this.data) {
      const m = c.createDiv({ cls: 'wr-tl-problem' });
      m.createEl('h3', { text: 'The timeline file can’t be used' });
      m.createDiv({ text: '_timeline.json in this project is ' + (this.error || 'missing') + '. Writer’s Den will not change it. Fix or remove the file, then reopen the timeline.' });
      return;
    }
    const d = this.data, all = this.results(), vw = d.view;
    if (this.sel && !this.evOf(this.sel)) this.sel = null;
    const hasCal = tlHasFullDates(all.placed), fullN = all.placed.filter((x) => x.r.prec === 'day').length;
    const tab = TL_TABS.some((t) => t[0] === vw.tab) && (vw.tab !== 'cal' || hasCal) ? vw.tab : 'main';   // Calendar is hidden, not greyed, with no full date
    const cal = tab === 'cal' ? this.calState(all) : null;
    const tabs = c.createDiv({ cls: 'wr-tl-tabs', attr: { role: 'tablist', 'aria-label': 'Timeline views' } });
    for (const [k, l] of TL_TABS.filter((t) => t[0] !== 'cal' || hasCal)) {
      const b = tabs.createEl('button', { cls: 'wr-tl-tab', text: l, attr: { role: 'tab', 'aria-selected': String(tab === k) } });
      b.addEventListener('click', () => { if (tab === k) return; vw.tab = k; this.ensurePicks(); this._reveal = true; this.changed(); });
    }
    const bar = c.createDiv({ cls: 'wr-tl-bar' });
    const add = bar.createEl('button', { cls: 'mod-cta', text: '+ Add event' }); add.disabled = this.readOnly; add.addEventListener('click', () => this.addEvent());
    const setView = (k, v) => { vw[k] = v; this._reveal = true; this.changed(); };
    const resSeg = () => this.seg(bar, TL_RES.map((r) => [r, r[0].toUpperCase() + r.slice(1)]), vw.res, (v) => setView('res', v), 'Scale');
    const toggle = (key, id) => { vw[key] = vw[key].includes(id) ? vw[key].filter((x) => x !== id) : vw[key].concat(id); this.changed(); };
    const chosenArcs = d.arcs.filter((a) => vw.arcs.includes(a.id));
    if (tab === 'main') {
      this.seg(bar, [['h', 'Horizontal'], ['v', 'Vertical']], vw.orient, (v) => setView('orient', v), 'Layout');
      if (vw.orient !== 'v') resSeg();
    } else if (tab === 'chars') {
      this.picks(bar, 'Tracks', d.characters, vw.chars, 'char', (id) => toggle('chars', id));
      resSeg();
    } else if (tab === 'cal') {
      const go = (k) => { this.calKey = k; this.draw(); };
      const prev = bar.createEl('button', { cls: 'wr-tl-pick', text: '‹', attr: { 'aria-label': 'Previous month with events' } }); prev.disabled = cal.prev == null; prev.addEventListener('click', () => go(cal.prev));
      bar.createSpan({ cls: 'wr-tl-caltitle', text: cal.m ? cal.m.title : '' });
      const next = bar.createEl('button', { cls: 'wr-tl-pick', text: '›', attr: { 'aria-label': 'Next month with events' } }); next.disabled = cal.next == null; next.addEventListener('click', () => go(cal.next));
    } else {
      this.picks(bar, 'Arcs', d.arcs, vw.arcs, 'arc', (id) => toggle('arcs', id));
      if (chosenArcs.length === 1) this.seg(bar, [['even', 'Even beats'], ['scale', 'To scale']], vw.arcSpacing, (v) => setView('arcSpacing', v), 'Beat spacing');
    }
    const selEv = this.sel && this.evOf(this.sel);
    const note = bar.createSpan({ cls: 'wr-hm-sub wr-tl-note' });
    const windowed = (tab === 'main' && vw.orient !== 'v' || tab === 'chars') && (vw.res === 'weeks' || vw.res === 'days');
    if (this.readOnly) note.setText('Made by a newer Writer’s Den: read only.');
    else if (tab === 'cal') note.setText('Shown because ' + fullN + (fullN === 1 ? ' event has' : ' events have') + ' a full date.');
    else if (windowed) note.setText((vw.res === 'weeks' ? '12 weeks' : '24 days') + ' either side of ' + (selEv ? '“' + selEv.title + '”' : 'the first event') + '.');
    else note.setText(all.placed.length + (all.placed.length === 1 ? ' event' : ' events') + (all.unplaced.length ? ', ' + all.unplaced.length + ' not placed' : ''));
    const body = c.createDiv({ cls: 'wr-tl-body' }), main = body.createDiv({ cls: 'wr-tl-main' }), side = body.createDiv({ cls: 'wr-tl-side' });
    if (all.unplaced.length) {
      const tray = main.createDiv({ cls: 'wr-tl-tray' });
      tray.createDiv({ cls: 'wr-tl-tray-h', text: 'Not placed (' + all.unplaced.length + ')' });
      for (const u of all.unplaced) {
        const b = tray.createEl('button', { cls: 'wr-tl-tray-row' + (u.ev.id === this.sel ? ' is-sel' : '') });
        b.createSpan({ cls: 'wr-tl-tray-t', text: u.ev.title }).setAttribute('dir', 'auto'); b.createSpan({ cls: 'wr-hm-sub', text: u.reason });
        b.addEventListener('click', () => this.select(u.ev.id));
      }
    }
    if (!d.events.length) {
      const box = main.createDiv({ cls: 'wr-tl-empty' });
      box.createEl('h3', { text: 'Your story in time' });
      box.createDiv({ cls: 'wr-hm-sub', text: 'Add events with a year, a month, a full date, or “8 months after the robbery”. You only need to be as exact as you know.' });
      const b = box.createEl('button', { cls: 'mod-cta', text: '+ Add the first event' }); b.disabled = this.readOnly; b.addEventListener('click', () => this.addEvent());
    } else if (tab === 'chars') this.drawChars(main, all, sl);
    else if (tab === 'arcs') this.drawArcs(main, all, sl);
    else if (tab === 'cal') this.drawCal(main, cal);
    else if (vw.orient === 'v') this.drawV(main, all);
    else this.drawH(main, all, sl);
    this.drawDetails(side, all);
    this.drawColors(side);
    this.drawRelations(side, all);
    if (this._focus) {
      const t = this._focus; this._focus = null;
      const el = c.querySelector(t === 'title' ? '.wr-tl-title' : '.wr-tl-card.is-sel, .wr-tl-vcard.is-sel, .wr-tl-pill.is-sel, .wr-tl-beat.is-sel, .wr-tl-calev.is-sel');
      if (el) { el.focus({ preventScroll: true }); if (t === 'title') el.select(); }
    }
  }
  // Gives an element the event's story color (--tl-c); with no color the theme accent shows through.
  // Gives an element a story color (--tl-c); the stylesheet shows it darker on a light theme so it stays visible.
  paint(el, color) { if (color) el.style.setProperty('--tl-c', color); }
  tint(el, ev) { const col = tlEventColor(this.data, ev); if (col) el.style.setProperty('--tl-c', col); }
  cardInner(b, ev, r, line, noBadge) {
    this.tint(b, ev);
    const t = b.createSpan({ cls: 'wr-tl-card-t' });
    t.createSpan({ cls: 'wr-tl-sw' }); t.createSpan({ cls: 'wr-tl-card-name', text: ev.title }).setAttribute('dir', 'auto');
    const dots = tlEventDots(this.data, ev);
    if (dots.length) { const st = t.createSpan({ cls: 'wr-tl-dots wr-tl-dotstack' }); for (const x of dots) { const dt = st.createSpan({ cls: 'wr-tl-dot', attr: { title: x.name } }); this.paint(dt, x.color); } }
    const m = b.createSpan({ cls: 'wr-tl-card-m' });
    if (!noBadge) m.createSpan({ cls: 'wr-tl-badge', text: r && r.until != null ? 'Period' : TL_BADGE[ev.date && ev.date.type] || '' });   // an event with an end date
    if (line) m.createSpan({ cls: 'wr-tl-card-d', text: line });
  }
  relLine(ev, r) { return ev.date && ev.date.type === 'rel' ? '↳ ' + Math.abs(ev.date.n) + ' ' + ev.date.unit + (ev.date.n < 0 ? ' before ' : ' after ') + this.evTitle(ev.date.anchor) : tlFormat(r); }
  evTitle(id) { const e = this.evOf(id); return e ? e.title : id; }
  hook(b, ev) {
    b.dataset.id = ev.id;
    b.setAttribute('title', ev.title || '');   // the full title on hover, since a long one is cut short on the card
    b.addEventListener('click', () => this.select(ev.id));
    b.addEventListener('dblclick', () => this.openEvent(ev));
  }
  drawH(main, all, sl) {
    const d = this.data, res = d.view.res, rtl = this.rtl();
    const sel = this.sel ? all.placed.find((x) => x.ev.id === this.sel) : null, selEv = sel ? sel.ev : null;
    const anchor = selEv && selEv.date && selEv.date.type === 'rel' ? selEv.date.anchor : null;
    const sc = tlScale(res, all.placed, sel ? sel.r : null), ticks = tlTicks(sc, res, this.host.settings.get().timelineWeekStart === 0 ? 0 : 1);
    const mx = (x, w) => (rtl ? sc.W - x - (w || 0) : x);
    const items = all.placed.filter((x) => tlUntil(x.r) > sc.s && x.r.s < sc.e).map((x) => {
      const range = x.r.until != null, pt = x.r.prec === 'day' && !range, x0 = tlClamp(sc.x(x.r.s), 0, sc.W), x1 = tlClamp(sc.x(tlUntil(x.r)), 0, sc.W), px = pt ? tlClamp(Math.round((x0 + x1) / 2), 0, sc.W) : x0;
      const left = tlClamp(px - 8, 0, Math.max(0, sc.W - TL_CARD_W));
      return { x: x, pt, range, px, x0, x1, left, w: range ? x1 - left : 0 };   // a bar keeps its lane to itself out to its end
    }).sort((a, b) => a.left - b.left);
    const lanes = tlPack(items, TL_CARD_W, 10), H = TL_TOP + lanes * TL_LANE + 6;
    const wrap = main.createDiv({ cls: 'wr-tl-scroll', attr: { dir: 'ltr' } });
    const plane = wrap.createDiv({ cls: 'wr-tl-plane' }); plane.style.width = sc.W + 'px'; plane.style.height = H + 'px';
    for (const k of ticks) {
      const lab = plane.createDiv({ cls: 'wr-tl-tick' + (k.major ? ' is-major' : ''), text: k.label }); lab.style.left = mx(k.left) + 'px';
      const ln = plane.createDiv({ cls: 'wr-tl-grid' + (k.major ? ' is-major' : '') }); ln.style.left = mx(k.left) + 'px';
    }
    plane.createDiv({ cls: 'wr-tl-axis' });
    for (const it of items) {
      const top = TL_TOP + it.lane * TL_LANE;
      const st = plane.createDiv({ cls: 'wr-tl-stem' }); st.style.left = mx(it.px) + 'px'; st.style.height = (top - 51) + 'px';
      const mk = plane.createDiv({ cls: 'wr-tl-mk ' + (it.pt ? 'is-point' : it.range ? 'is-range' : 'is-span') }); this.tint(mk, it.x.ev);   // an event with an end date: a solid bar from start to end
      const w = it.pt ? 12 : Math.max(10, it.x1 - it.x0);
      mk.style.left = mx(it.pt ? it.px - 6 : it.x0, w) + 'px'; mk.style.width = w + 'px';
      if (it.range) { const bar = plane.createDiv({ cls: 'wr-tl-rangebar' }); this.tint(bar, it.x.ev); bar.style.left = mx(it.x0, w) + 'px'; bar.style.width = w + 'px'; bar.style.top = (top + 67) + 'px'; }
    }
    let selBtn = null;
    for (const it of items) {
      const ev = it.x.ev, on = ev.id === this.sel;
      const b = plane.createEl('button', { cls: 'wr-tl-card' + (on ? ' is-sel' : '') + (ev.id === anchor ? ' is-anchor' : ''), attr: { 'aria-pressed': String(on), 'aria-label': ev.title + ', ' + tlFormat(it.x.r), title: it.x.r.how } });
      b.style.left = mx(it.left, TL_CARD_W) + 'px'; b.style.top = (TL_TOP + it.lane * TL_LANE) + 'px';
      this.cardInner(b, ev, it.x.r, this.relLine(ev, it.x.r)); this.hook(b, ev);
      if (on) selBtn = b;
    }
    if (!items.length) wrap.createDiv({ cls: 'wr-tl-none', text: 'No events in this stretch of time. Pick another event, or a wider scale.' });
    const lg = main.createDiv({ cls: 'wr-tl-legend' });
    lg.createSpan({ text: '● Full date: a point' }); lg.createSpan({ text: '▭ Year or month only: a span, drawn dashed' }); if (items.some((it) => it.range)) lg.createSpan({ text: '▬ With an end date: a solid bar from start to end' }); lg.createSpan({ text: '↳ Relative: placed from its anchor, which gets a dashed outline' });
    window.requestAnimationFrame(() => {
      if (this._reveal || res === 'weeks' || res === 'days') { this._reveal = false; if (selBtn) selBtn.scrollIntoView({ inline: 'center', block: 'nearest' }); else wrap.scrollLeft = rtl ? wrap.scrollWidth : 0; }
      else wrap.scrollLeft = sl || (rtl ? wrap.scrollWidth : 0);
    });
  }
  // What to show on a tab that has nothing picked yet.
  ensurePicks() {
    const d = this.data, vw = d.view;
    vw.chars = vw.chars.filter((id) => d.characters.some((c) => c.id === id));
    vw.arcs = vw.arcs.filter((id) => d.arcs.some((a) => a.id === id));
    if (vw.tab === 'chars' && !vw.chars.length) vw.chars = tlDefaultTracks(d, 3);
    if (vw.tab === 'arcs' && !vw.arcs.length) { const a = tlDefaultArc(d); vw.arcs = a ? [a] : []; }
  }
  // A row of toggle chips: which characters or arcs to show.
  picks(bar, label, list, chosen, kind, toggle) {
    const box = bar.createDiv({ cls: 'wr-tl-picks' });
    box.createSpan({ cls: 'wr-hm-sub', text: label });
    for (const x of list) {
      const on = chosen.includes(x.id), b = box.createEl('button', { cls: 'wr-tl-pick', attr: { 'aria-pressed': String(on) } });
      const sw = b.createSpan({ cls: 'wr-tl-pick-sw' + (kind === 'char' ? ' is-dot' : '') }); this.paint(sw, tlColorOf(this.data, kind, x.id));
      b.createSpan({ text: x.name || x.id }).setAttribute('dir', 'auto');
      b.addEventListener('click', () => toggle(x.id));
    }
    if (!list.length) box.createSpan({ cls: 'wr-hm-sub', text: kind === 'char' ? 'No characters yet.' : 'No arcs yet.' });
  }
  hint(main, text) { main.createDiv({ cls: 'wr-tl-hint', text }); }
  weekStart() { return this.host.settings.get().timelineWeekStart === 0 ? 0 : 1; }
  // Characters: one track each, all on one time scale. The selected event is joined across the tracks by a dashed line.
  drawChars(main, all, sl) {
    const d = this.data, vw = d.view, res = vw.res;
    const chosen = d.characters.filter((c) => vw.chars.includes(c.id));
    if (!d.characters.length) { this.hint(main, 'No characters yet. Add some to an event (Characters, in the event panel) and they will appear here.'); return; }
    if (!chosen.length) { this.hint(main, 'Pick one or more characters above to see their tracks.'); return; }
    const sel = this.sel ? all.placed.find((x) => x.ev.id === this.sel) : null;
    const sc = tlScale(res, all.placed, sel ? sel.r : null);
    const rows = chosen.map((c) => ({ id: c.id, name: c.name || c.id, color: tlColorOf(d, 'char', c.id), items: all.placed.filter((x) => x.ev.characters.includes(c.id) && tlUntil(x.r) > sc.s && x.r.s < sc.e).map((x) => ({ ev: x.ev, r: x.r })) }));
    this.drawTracks(main, sc, res, rows, { pw: 140, ph: 26, step: 32, minH: 48, pad: 14, off: 10, join: 'selected' }, sl);
    main.createDiv({ cls: 'wr-hm-sub', text: 'Every track shares one time scale. Pick an event to see the dashed line join the characters who were there.' });
  }
  // Tracks on one scale: one row per character or arc, an event as a pill in each row it belongs to.
  // rows: [{ id, name, sub, color, items: [{ ev, r, n }] }]. o.join: 'selected' joins the selected event across rows, 'shared' every event that sits in several.
  drawTracks(main, sc, tickRes, rows, o, sl) {
    const rtl = this.rtl(), mx = (x, w) => (rtl ? sc.W - x - (w || 0) : x), HEAD = 52;
    const box = main.createDiv({ cls: 'wr-tl-tracks' });
    const labels = box.createDiv({ cls: 'wr-tl-tlabels' }); labels.createDiv({ cls: 'wr-tl-thead' });
    const wrap = box.createDiv({ cls: 'wr-tl-scroll wr-tl-tscroll', attr: { dir: 'ltr' } });
    const plane = wrap.createDiv({ cls: 'wr-tl-plane' });
    let top = HEAD; const pills = [];
    for (const row of rows) {
      const its = row.items.map((it) => {
        const px = it.r.until != null ? tlClamp(sc.x(it.r.s), 0, sc.W) : tlTrackX(it.r, sc), left = tlClamp(px - o.off, 0, Math.max(0, sc.W - o.pw));
        return { it, px, left, row, w: it.r.until != null ? tlClamp(sc.x(it.r.until), 0, sc.W) - left : 0 };
      }).sort((a, b) => a.left - b.left);
      const lanes = tlPack(its, o.pw, 8);
      row.top = top; row.h = Math.max(o.minH, o.pad + lanes * o.step); row.px = its.map((a) => a.px);
      for (const a of its) { a.top = top + 10 + a.lane * o.step; pills.push(a); }
      top += row.h;
    }
    const H = top + 14; plane.style.width = sc.W + 'px'; plane.style.height = H + 'px';
    for (const k of tlTicks(sc, tickRes, this.weekStart())) {
      const lab = plane.createDiv({ cls: 'wr-tl-tick' + (k.major ? ' is-major' : ''), text: k.label }); lab.style.left = mx(k.left) + 'px';
      const ln = plane.createDiv({ cls: 'wr-tl-grid wr-tl-tgrid' + (k.major ? ' is-major' : '') }); ln.style.left = mx(k.left) + 'px'; ln.style.height = (k.major ? top - 30 : 8) + 'px';
    }
    for (const row of rows) {
      const sep = plane.createDiv({ cls: 'wr-tl-rowline' }); sep.style.top = row.top + 'px';
      if (o.rowLine && row.px.length) { const lo = Math.min(...row.px), hi = Math.max(...row.px), w = Math.max(3, hi - lo), ln = plane.createDiv({ cls: 'wr-tl-trackline' }); ln.style.left = mx(lo, w) + 'px'; ln.style.width = w + 'px'; ln.style.top = (row.top + 25) + 'px'; this.paint(ln, row.color); }
    }
    // dashed lines joining the same event in several rows
    const byEv = new Map();
    for (const a of pills) { if (!byEv.has(a.it.ev.id)) byEv.set(a.it.ev.id, []); byEv.get(a.it.ev.id).push(a); }
    for (const [id, list] of byEv) {
      if (list.length < 2 || (o.join === 'selected' && id !== this.sel)) continue;
      list.sort((a, b) => a.top - b.top);
      const cx = list[0].left + (o.numbered ? 13 : 10), ln = plane.createDiv({ cls: 'wr-tl-join' + (id === this.sel ? ' is-sel' : '') });
      ln.style.left = mx(cx) + 'px'; ln.style.top = (list[0].top + o.ph / 2) + 'px'; ln.style.height = (list[list.length - 1].top - list[0].top) + 'px';
    }
    let selBtn = null;
    for (const a of pills) {
      const ev = a.it.ev, on = ev.id === this.sel;
      const b = plane.createEl('button', { cls: 'wr-tl-pill' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), 'aria-label': ev.title + ', ' + a.row.name + ', ' + tlFormat(a.it.r), title: ev.title + ' · ' + tlFormat(a.it.r) } });
      b.style.left = mx(a.left, o.pw) + 'px'; b.style.top = a.top + 'px'; b.style.width = o.pw + 'px'; b.style.height = o.ph + 'px';
      if (o.numbered) { const n = b.createSpan({ cls: 'wr-tl-pill-n', text: String(a.it.n) }); this.paint(n, a.row.color); }
      else { const sw = b.createSpan({ cls: 'wr-tl-pill-sw' + (a.it.r.prec === 'day' ? ' is-pt' : '') }); this.paint(sw, a.row.color); }
      b.createSpan({ cls: 'wr-tl-pill-t', text: ev.title }).setAttribute('dir', 'auto');
      this.hook(b, ev);
      if (a.it.r.until != null) {   // an event with an end date: a bar under its pill out to the end
        const x1 = tlClamp(sc.x(a.it.r.until), 0, sc.W), w = Math.max(4, x1 - a.px), bar = plane.createDiv({ cls: 'wr-tl-pillbar' });
        bar.style.left = mx(a.px, w) + 'px'; bar.style.width = w + 'px'; bar.style.top = (a.top + o.ph + 2) + 'px'; this.paint(bar, a.row.color);
      }
      if (on && !selBtn) selBtn = b;
    }
    for (const row of rows) {
      const c = labels.createDiv({ cls: 'wr-tl-tlabel' }); c.style.height = row.h + 'px';
      const t = c.createDiv({ cls: 'wr-tl-tlabel-t' }); const sw = t.createSpan({ cls: 'wr-tl-pick-sw' + (o.numbered ? '' : ' is-dot') }); this.paint(sw, row.color); t.createSpan({ text: row.name }).setAttribute('dir', 'auto');
      if (row.sub) c.createDiv({ cls: 'wr-hm-sub', text: row.sub });
    }
    window.requestAnimationFrame(() => {
      if (this._reveal || tickRes === 'weeks' || tickRes === 'days') { this._reveal = false; if (selBtn) selBtn.scrollIntoView({ inline: 'center', block: 'nearest' }); else wrap.scrollLeft = rtl ? wrap.scrollWidth : 0; }
      else wrap.scrollLeft = sl || (rtl ? wrap.scrollWidth : 0);
    });
  }
  drawArcs(main, all, sl) {
    const d = this.data, vw = d.view, chosen = d.arcs.filter((a) => vw.arcs.includes(a.id));
    if (!d.arcs.length) { this.hint(main, 'No arcs yet. Add one to an event (Arcs, in the event panel) and it will appear here.'); return; }
    if (!chosen.length) { this.hint(main, 'Pick an arc above to see its beats, or several to compare them.'); return; }
    if (chosen.length === 1) { this.drawArcOne(main, all, sl, chosen[0]); return; }
    // several arcs: one track each on a shared axis fitted to them, shared events joined by dashed lines
    const lists = chosen.map((a) => ({ a, beats: tlArcBeats(d, a.id, all.placed) }));
    const every = [...new Map(lists.flatMap((l) => l.beats).map((x) => [x.ev.id, x])).values()];
    if (!every.length) { this.hint(main, 'None of these arcs has a placed event yet.'); return; }
    const sc = tlSpanFit(every.map((x) => x.r));
    const rows = lists.map((l) => ({ id: l.a.id, name: l.a.name || l.a.id, color: tlColorOf(d, 'arc', l.a.id), sub: l.beats.length + (l.beats.length === 1 ? ' beat' : ' beats'), items: l.beats.map((x, i) => ({ ev: x.ev, r: x.r, n: i + 1 })) }));
    this.drawTracks(main, sc, tlTickMode(sc.days), rows, { pw: 156, ph: 28, step: 34, minH: 58, pad: 18, off: 12, join: 'shared', numbered: true, rowLine: true }, sl);
    const shared = every.filter((x) => lists.filter((l) => l.beats.some((b) => b.ev.id === x.ev.id)).length > 1);
    const beat = (l, id) => l.beats.findIndex((b) => b.ev.id === id) + 1;
    main.createDiv({ cls: 'wr-hm-sub wr-tl-meet', text: shared.length
      ? 'Where they meet: ' + shared.map((x) => x.ev.title + ' (' + lists.filter((l) => beat(l, x.ev.id)).map((l) => (l.a.name || l.a.id) + ' beat ' + beat(l, x.ev.id)).join(', ') + ')').join('; ') + '. Dashed lines join shared events.'
      : 'These arcs share no events. The line in each track shows how far it runs, so you can see how they overlap in time.' });
  }
  // One arc: its events as numbered beats along an axis, with the beat list below (drag a beat to change the order).
  drawArcOne(main, all, sl, arc) {
    const d = this.data, vw = d.view, rtl = this.rtl(), color = tlColorOf(d, 'arc', arc.id);
    const beats = tlArcBeats(d, arc.id, all.placed);
    if (!beats.length) { this.hint(main, '“' + (arc.name || arc.id) + '” has no placed events yet. Add it to an event under Arcs in the event panel.'); return; }
    const fit = tlArcFit(beats.map((b) => b.r), vw.arcSpacing), W = fit.W, mx = (x, w) => (rtl ? W - x - (w || 0) : x);
    const items = beats.map((b, i) => ({ b, i, x: fit.xs[i], left: tlClamp(fit.xs[i] - 20, 0, Math.max(0, W - 172)) }));
    const lanes = tlPack(items.slice().sort((a, b) => a.left - b.left), 172, 10), H = 104 + lanes * 72 + 14;
    const wrap = main.createDiv({ cls: 'wr-tl-scroll', attr: { dir: 'ltr' } }), plane = wrap.createDiv({ cls: 'wr-tl-plane' });
    plane.style.width = W + 'px'; plane.style.height = H + 'px';
    if (fit.sc) for (const k of tlTicks(fit.sc, tlTickMode(fit.sc.days), this.weekStart())) {
      const lab = plane.createDiv({ cls: 'wr-tl-tick' + (k.major ? ' is-major' : ''), text: k.label }); lab.style.left = mx(k.left) + 'px';
      const ln = plane.createDiv({ cls: 'wr-tl-grid wr-tl-tgrid' + (k.major ? ' is-major' : '') }); ln.style.left = mx(k.left) + 'px'; ln.style.height = (k.major ? H - 30 : 8) + 'px';
    }
    const xs = items.map((it) => it.x), lo = Math.min(...xs), hi = Math.max(...xs);
    const line = plane.createDiv({ cls: 'wr-tl-arcline' }); line.style.left = mx(lo, hi - lo) + 'px'; line.style.width = Math.max(3, hi - lo) + 'px'; this.paint(line, color);
    for (let i = 1; i < items.length; i++) {   // how long between neighbouring beats, where there is room to say it
      const a = items[i - 1], b = items[i];
      if (Math.abs(b.x - a.x) < 64) continue;
      const days = Math.abs(Math.round((b.b.r.s - a.b.r.s) / TL_DAY)), g = plane.createDiv({ cls: 'wr-tl-arcgap', text: tlHuman(days, a.b.r.prec !== 'day' || b.b.r.prec !== 'day') + (b.b.r.s >= a.b.r.s ? ' later' : ' earlier') });
      g.style.left = mx((a.x + b.x) / 2) + 'px';
    }
    let selBtn = null;
    for (const it of items) {
      const ev = it.b.ev, on = ev.id === this.sel, cT = 104 + it.lane * 72;
      const st = plane.createDiv({ cls: 'wr-tl-stem wr-tl-beatstem' }); st.style.left = mx(it.x) + 'px'; st.style.height = (cT - 84) + 'px';
      const n = plane.createDiv({ cls: 'wr-tl-beatn', text: String(it.i + 1) }); n.style.left = mx(it.x - 12, 25) + 'px'; this.paint(n, color);
      const b = plane.createEl('button', { cls: 'wr-tl-card wr-tl-beat' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), 'aria-label': 'Beat ' + (it.i + 1) + ', ' + ev.title + ', ' + tlFormat(it.b.r), title: it.b.r.how } });
      b.style.left = mx(it.left, 172) + 'px'; b.style.top = cT + 'px';
      this.cardInner(b, ev, it.b.r, tlFormat(it.b.r)); this.hook(b, ev);
      if (on) selBtn = b;
    }
    window.requestAnimationFrame(() => {
      if (this._reveal) { this._reveal = false; if (selBtn) selBtn.scrollIntoView({ inline: 'center', block: 'nearest' }); else wrap.scrollLeft = rtl ? wrap.scrollWidth : 0; }
      else wrap.scrollLeft = sl || (rtl ? wrap.scrollWidth : 0);
    });
    // the beat list: the same beats in order, and the place to change that order
    const head = main.createDiv({ cls: 'wr-tl-beats-h' });
    head.createSpan({ cls: 'wr-hm-sub', text: (arc.name || arc.id) + ': ' + beats.length + (beats.length === 1 ? ' beat' : ' beats') + (this.readOnly ? '' : '. Drag to change the order.') });
    if ((arc.order || []).length) { const r = head.createEl('button', { cls: 'wr-hm-btn', text: 'Back to time order' }); r.disabled = this.readOnly; r.addEventListener('click', () => { arc.order = []; this.changed(); }); }
    const ol = main.createEl('ol', { cls: 'wr-tl-beats' });
    let drag = null;
    beats.forEach((bt, i) => {
      const ev = bt.ev, on = ev.id === this.sel, li = ol.createEl('li'), b = li.createEl('button', { cls: 'wr-tl-vcard wr-tl-beatrow' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), draggable: String(!this.readOnly) } });
      const n = b.createSpan({ cls: 'wr-tl-beatn is-small', text: String(i + 1) }); this.paint(n, color);
      b.createSpan({ cls: 'wr-tl-beatrow-t', text: ev.title }).setAttribute('dir', 'auto');
      const dots = b.createSpan({ cls: 'wr-tl-dots' });
      for (const id of ev.characters) { const c = d.characters.find((x) => x.id === id); const dot = dots.createSpan({ cls: 'wr-tl-dot', attr: { title: c ? c.name : id } }); this.paint(dot, tlColorOf(d, 'char', id)); }
      b.createSpan({ cls: 'wr-hm-sub', text: tlFormat(bt.r) });
      this.hook(b, ev);
      if (this.readOnly) return;
      b.addEventListener('dragstart', (e) => { drag = i; e.dataTransfer.setData('text/plain', ev.id); });
      b.addEventListener('dragend', () => { drag = null; ol.querySelectorAll('.is-drop').forEach((x) => x.removeClass('is-drop')); });
      li.addEventListener('dragover', (e) => { if (drag != null) { e.preventDefault(); li.addClass('is-drop'); } });
      li.addEventListener('dragleave', () => li.removeClass('is-drop'));
      li.addEventListener('drop', (e) => {
        e.preventDefault();
        if (drag == null || drag === i) return;
        const ids = beats.map((x) => x.ev.id), [m] = ids.splice(drag, 1); ids.splice(i, 0, m);
        arc.order = ids; drag = null; this.changed();
      });
    });
  }
  drawV(main, all) {
    const list = main.createDiv({ cls: 'wr-tl-vlist' });
    let prev = null;
    for (const x of all.placed) {
      const ev = x.ev, on = ev.id === this.sel;
      if (prev) {
        const days = Math.round((x.r.s - prev.r.s) / TL_DAY), gh = tlGapHeight(days);
        if (gh) { const g = list.createDiv({ cls: 'wr-tl-vrow is-gap' }); g.style.height = gh + 'px'; g.createDiv(); g.createDiv({ cls: 'wr-tl-vline' }).createDiv(); g.createDiv({ cls: 'wr-tl-gap-l', text: tlHuman(days, true) + ' later' }); }
      }
      const row = list.createDiv({ cls: 'wr-tl-vrow' });
      const when = row.createDiv({ cls: 'wr-tl-vwhen' }); when.createSpan({ text: tlFormat(x.r) }); when.createSpan({ cls: 'wr-tl-badge', text: TL_BADGE[ev.date && ev.date.type] || '' });
      this.tint(row.createDiv({ cls: 'wr-tl-vline' }).createDiv({ cls: 'wr-tl-mk ' + (x.r.until != null ? 'is-range' : x.r.prec === 'day' ? 'is-point' : 'is-span') }), x.ev);
      const b = row.createEl('button', { cls: 'wr-tl-vcard' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), 'aria-label': ev.title + ', ' + tlFormat(x.r) } });
      this.cardInner(b, ev, x.r, ev.date && ev.date.type === 'rel' ? this.relLine(ev, x.r) + ' · lands on ' + tlFormat(x.r) : ev.summary.slice(0, 90), true);   // the date column already says how exact it is
      this.hook(b, ev);
      prev = x;
    }
  }
  // Which month the Calendar shows, and the months either side that have events.
  calState(all) {
    const keys = tlCalKeys(all.placed), sel = this.sel ? all.placed.find((x) => x.ev.id === this.sel) : null;
    let k = this.calKey;
    if (k == null) k = sel && (sel.r.prec === 'day' || sel.r.prec === 'month') ? tlMonthKey(sel.r.s) : keys.length ? keys[0] : null;
    if (k == null) return { keys, k, m: null, prev: null, next: null, placed: all.placed };
    return { keys, k, m: tlCalMonth(all.placed, k, this.weekStart()), prev: keys.filter((x) => x < k).pop() ?? null, next: keys.find((x) => x > k) ?? null, placed: all.placed };
  }
  // The Calendar: a month grid with the full-date events on their day, the month-only ones in a strip above, year-only ones named below.
  drawCal(main, cal) {
    const m = cal.m;
    if (!m) { this.hint(main, 'No event has a day or a month yet.'); return; }
    const box = main.createDiv({ cls: 'wr-tl-cal' });
    const chip = (parent, ev) => {
      const on = ev.id === this.sel, b = parent.createEl('button', { cls: 'wr-tl-calev' + (on ? ' is-sel' : ''), attr: { 'aria-pressed': String(on), 'aria-label': ev.title } });
      this.tint(b, ev); b.createSpan({ cls: 'wr-tl-sw' }); b.createSpan({ cls: 'wr-tl-calev-t', text: ev.title }).setAttribute('dir', 'auto');
      this.hook(b, ev);
    };
    if (m.monthOnly.length) {
      const strip = box.createDiv({ cls: 'wr-tl-calstrip' }); strip.createSpan({ cls: 'wr-hm-sub', text: 'This month, no exact day:' });
      for (const x of m.monthOnly) chip(strip, x.ev);
    }
    const grid = box.createDiv({ cls: 'wr-tl-calgrid', attr: { role: 'grid', 'aria-label': m.title } });
    for (const l of m.dows) grid.createDiv({ cls: 'wr-tl-caldow', text: l });
    for (const cell of m.cells) {
      const c = grid.createDiv({ cls: 'wr-tl-calcell' + (cell && cell.items.some((x) => x.ev.id === this.sel) ? ' is-sel' : '') + (cell ? '' : ' is-out') });
      if (!cell) continue;
      c.createSpan({ cls: 'wr-tl-calnum', text: String(cell.day) });
      for (const x of cell.items) chip(c, x.ev);
    }
    // Footer: events known only to the year can't sit on a month grid, so they are listed here, a row per year.
    const yo = this.results().placed.filter((x) => x.r.prec === 'year'), foot = box.createDiv({ cls: 'wr-tl-calfoot' });
    foot.createDiv({ cls: 'wr-hm-sub', text: yo.length ? 'Only the year is known:' : 'No event is dated by year only.' });
    const years = [...new Set(yo.map((x) => new Date(x.r.s).getUTCFullYear()))].sort((a, b) => (a === m.year ? -1 : b === m.year ? 1 : a - b));
    for (const y of years) { const row = foot.createDiv({ cls: 'wr-tl-calstrip' }); row.createSpan({ cls: 'wr-tl-calyear', text: String(y) }); for (const x of yo.filter((q) => new Date(q.r.s).getUTCFullYear() === y)) chip(row, x.ev); }
    box.createDiv({ cls: 'wr-hm-sub', text: 'The arrows jump between months that have events.' });
  }
  // Relationships: the characters in a fixed circle, the phase in force at one event drawn between them, a slider to step through the story.
  drawRelations(side, all) {
    const d = this.data, vw = d.view, ro = this.readOnly, order = all.placed.map((x) => x.ev.id), sec = side.createDiv({ cls: 'wr-tl-rel' });
    sec.createDiv({ cls: 'wr-tl-lbl', text: 'Relationships' });
    if (d.characters.length < 2) { sec.createDiv({ cls: 'wr-hm-sub', text: 'Add two or more characters to events to see how they stand with each other.' }); return; }
    if (!order.length) { sec.createDiv({ cls: 'wr-hm-sub', text: 'Place an event first: relationships change at events.' }); return; }
    const selIdx = this.sel ? order.indexOf(this.sel) : -1;
    let asOf = this.asOfId != null && this.asOfSel === this.sel ? order.indexOf(this.asOfId) : -1;   // follows the selected event until the slider is moved
    if (asOf < 0) asOf = selIdx >= 0 ? selIdx : order.length - 1;
    this.relPick = (this.relPick || []).filter((id) => d.characters.some((c) => c.id === id));
    const gbox = sec.createDiv({ cls: 'wr-tl-gbox' }), info = sec.createDiv({ cls: 'wr-tl-ginfo' });
    const lab = sec.createEl('label', { cls: 'wr-hm-sub', attr: { for: 'wd-tl-asof' } });
    const slider = sec.createEl('input', { cls: 'wr-tl-asof', attr: { id: 'wd-tl-asof', type: 'range', min: '0', max: String(order.length - 1), step: '1', 'aria-label': 'Step through the story' } });
    slider.value = String(asOf);
    const note = sec.createDiv({ cls: 'wr-hm-sub wr-tl-gnote' }), form = sec.createDiv({ cls: 'wr-tl-gform' });
    const SVGNS = 'http://www.w3.org/2000/svg', mk = (parent, tag, attrs) => { const e = sec.ownerDocument.createElementNS(SVGNS, tag); for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
    const nm = (id) => { const c = d.characters.find((x) => x.id === id); return c && c.name ? c.name : id; };
    const pos = tlCirclePos(d.characters.length, 280, 236, 46);
    const draw = () => {
      gbox.empty(); form.empty();
      const ev = this.evOf(order[asOf]), edges = tlRelEdges(d, order, asOf), changes = tlRelChanges(d, edges);
      const seen = new Set(); for (let i = 0; i <= asOf; i++) { const e = this.evOf(order[i]); if (e) for (const c of e.characters) seen.add(c); }
      for (const e of edges) { seen.add(e.a); seen.add(e.b); }
      const svg = mk(gbox, 'svg', { viewBox: '0 0 280 236', width: '100%', role: 'img', 'aria-label': 'Relationship graph as of ' + (ev ? ev.title : 'the chosen event') + '. Drag the circles to move them.' });
      const lineG = mk(svg, 'g', {}), labG = mk(svg, 'g', {}), ix = new Map(d.characters.map((c, i) => [c.id, i]));
      this.relPos = this.relPos || new Map();   // where the writer dragged the circles to; kept while the tab is open
      const edgeEls = edges.map((e) => {
        const t = mk(labG, 'text', { class: 'wr-tl-edgel' + (e.changed ? ' is-changed' : ''), 'text-anchor': 'middle' }); t.textContent = e.label;
        return { a: ix.get(e.a), b: ix.get(e.b), line: mk(lineG, 'line', { class: 'wr-tl-edge' + (e.dashed ? ' is-dashed' : '') + (e.changed ? ' is-changed' : '') }), text: t };
      });
      const nodes = d.characters.map((c, i) => {
        const big = vw.chars.includes(c.id), picked = this.relPick.includes(c.id), r0 = big ? 14 : 10, at = this.relPos.get(c.id) || pos[i];
        const g = mk(svg, 'g', { class: 'wr-tl-node' + (picked ? ' is-pick' : '') + (seen.has(c.id) ? '' : ' is-dim'), tabindex: '0', role: 'button', 'aria-pressed': String(picked), 'aria-label': (c.name || c.id) + (ro ? '' : ', click two characters to add a relationship phase') });
        const ring = mk(g, 'circle', { class: 'wr-tl-nodering', r: r0 + 3 });
        const dot = mk(g, 'circle', { class: 'wr-tl-nodedot', r: r0 }); this.paint(dot, tlColorOf(d, 'char', c.id));
        const bg = mk(g, 'rect', { class: 'wr-tl-nodebg', rx: 4 }), text = mk(g, 'text', { class: 'wr-tl-nodel', 'text-anchor': 'middle' }); text.textContent = tlShortName(c.name || c.id);
        const pick = () => { if (ro) return; this.relPick = picked ? this.relPick.filter((x) => x !== c.id) : this.relPick.length >= 2 ? [c.id] : this.relPick.concat(c.id); draw(); };
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(); } });
        return { x: at.x, y: at.y, r: r0, g, ring, dot, text, bg, pick };
      });
      // the circles stay where they are as the slider moves; dragging one lets the others follow and settle
      tlPlayGraph(svg, nodes, edgeEls, { w: 280, h: 236, margin: 24, len: 90, auto: false, onTap: (i) => nodes[i].pick(), onMove: () => d.characters.forEach((c, i) => this.relPos.set(c.id, { x: nodes[i].x, y: nodes[i].y })) });
      lab.empty(); lab.appendText('As of '); lab.createEl('strong', { text: ev ? ev.title : '' }); lab.appendText(' · ' + (all.placed[asOf] ? tlFormat(all.placed[asOf].r) : ''));
      const here = all.placed[asOf], going = here ? tlOngoing(all.placed, here.r.s).filter((x) => x.ev.id !== here.ev.id) : [];   // events with an end date that are still under way here
      info.setText((changes.length ? 'Changes here: ' + changes.join('; ') + '.' : 'Drag the slider through the story. Lines change at the event where a relationship starts or turns.')
        + (going.length ? ' Still going: ' + going.map((x) => x.ev.title + ' (until ' + tlFormat({ s: x.r.endS, prec: x.r.endPrec }) + ')').join('; ') + '.' : ''));
      note.setText(ro ? '' : this.relPick.length === 1 ? 'Now click a second character to give them a relationship.' : this.relPick.length === 0 ? 'Click two characters to start a relationship phase at this event.' : '');
      if (this.relPick.length === 2) this.relForm(form, this.relPick[0], this.relPick[1], order[asOf], edges, nm, () => { this.asOfId = order[asOf]; this.asOfSel = this.sel; this.relPick = []; this.changed(); }, () => { this.relPick = []; draw(); });
    };
    slider.addEventListener('input', () => { asOf = Number(slider.value); this.asOfId = order[asOf]; this.asOfSel = this.sel; draw(); });
    draw();
  }
  // The small form under the graph: the kind of relationship the two characters have from this event on.
  relForm(form, a, b, evId, edges, nm, done, cancel) {
    const cur = edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a)), here = cur && cur.from === evId ? cur : null, ev = this.evOf(evId);
    form.createDiv({ cls: 'wr-tl-gform-h', text: nm(a) + ' and ' + nm(b) });
    form.createDiv({ cls: 'wr-hm-sub', text: cur ? 'Now: ' + cur.label + (here ? ' (starts at this event)' : '') : 'No relationship yet.' });
    const row = form.createDiv({ cls: 'wr-tl-gform-row' });
    const sel = tlKindSelect(this.host, row, this.data, cur ? cur.kind : 'friend', { 'aria-label': 'Kind of relationship' });
    const lab = row.createEl('input', { cls: 'wr-tl-gform-lab', attr: { type: 'text', placeholder: 'Label (optional)', 'aria-label': 'Label', dir: 'auto' } }); lab.value = here ? (here.label === here.kind ? '' : here.label) : '';
    const btns = form.createDiv({ cls: 'wr-tl-gform-row' });
    const go = btns.createEl('button', { cls: 'mod-cta', text: (here ? 'Change the phase at “' : 'Start the phase at “') + (ev ? ev.title : '') + '”' });
    go.addEventListener('click', () => { tlAddPhase(this.data, a, b, evId, tlKindOfSelect(this.data, sel), lab.value.trim()); done(); });
    const no = btns.createEl('button', { text: 'Cancel' }); no.addEventListener('click', cancel);
  }
  // Color coding: what events are colored by, and a row per item to change its color from the ten-color palette.
  drawColors(side) {
    const d = this.data, ro = this.readOnly, by = d.colors.colorBy, sec = side.createDiv({ cls: 'wr-tl-colors' });
    sec.createDiv({ cls: 'wr-tl-lbl', text: 'Color coding' });
    this.seg(sec, [['theme', 'Theme'], ['char', 'Character'], ['arc', 'Arc'], ['location', 'Location'], ['own', 'Own']], by, (v) => { d.colors.colorBy = v; this.colorEdit = null; this.changed(); }, 'Color events by');
    sec.createDiv({ cls: 'wr-hm-sub', text: { theme: 'Every event uses the theme accent.', char: 'Events take their first character’s color. Click a name to change it.', arc: 'Events take their first arc’s color. Arcs keep these colors in every view.', location: 'Events take their location’s color. Click a location to change it.', own: 'You choose each event’s color yourself, one event at a time, instead of taking it from a character, arc or location. Click an event, then click its row below.' }[by] });
    const ev = this.sel && this.evOf(this.sel);
    const rows = by === 'char' ? d.characters.map((x) => ({ key: 'char:' + x.id, name: x.name || x.id, color: tlColorOf(d, 'char', x.id) }))
      : by === 'arc' ? d.arcs.map((x) => ({ key: 'arc:' + x.id, name: x.name || x.id, color: tlColorOf(d, 'arc', x.id) }))
      : by === 'location' ? d.locations.map((x) => ({ key: 'location:' + x.id, name: x.name || x.id, color: tlColorOf(d, 'location', x.id) }))
      : by === 'own' && ev ? [{ key: 'event:' + ev.id, name: ev.title, color: tlHex(d.colors.items['event:' + ev.id]), own: true }] : [];
    for (const r of rows) {
      const open = this.colorEdit === r.key, row = sec.createEl('button', { cls: 'wr-tl-crow' + (open ? ' is-open' : ''), attr: { 'aria-expanded': String(open) } });
      row.disabled = ro; const sw = row.createSpan({ cls: 'wr-tl-pick-sw' + (by === 'char' ? ' is-dot' : '') }); if (r.color) this.paint(sw, r.color); else sw.addClass('is-theme');
      row.createSpan({ cls: 'wr-tl-crow-t', text: r.name }).setAttribute('dir', 'auto');
      row.addEventListener('click', () => { this.colorEdit = open ? null : r.key; this.draw(); });
      if (!open) continue;
      const pal = sec.createDiv({ cls: 'wr-tl-pal', attr: { role: 'group', 'aria-label': 'Colors for ' + r.name } });
      const put = (name, hex) => {
        const b = pal.createEl('button', { cls: 'wr-tl-palsw' + (hex === r.color || (!hex && !r.color) ? ' is-on' : ''), attr: { 'aria-label': name, title: name, 'aria-pressed': String(hex === r.color || (!hex && !r.color)) } });
        if (hex) this.paint(b, hex); else b.addClass('is-theme');
        b.addEventListener('click', () => { if (hex) d.colors.items[r.key] = hex; else delete d.colors.items[r.key]; this.changed(); });
      };
      if (r.own) put('Theme accent', null);
      for (const [n, h] of TL_PALETTE) put(n, h);
    }
    if (by === 'own' && !ev) sec.createDiv({ cls: 'wr-hm-sub', text: 'Pick an event to give it its own color.' });
  }
  drawDetails(side, all) {
    const d = this.data, ro = this.readOnly, ev = this.sel && this.evOf(this.sel);
    side.createDiv({ cls: 'wr-tl-lbl', text: 'Event' });
    if (!ev) { side.createDiv({ cls: 'wr-hm-sub', text: d.events.length ? 'Pick an event to edit it. The arrow keys move between events in time order.' : 'Add an event to begin.' }); return; }
    const title = side.createEl('input', { cls: 'wr-tl-title', attr: { type: 'text', 'aria-label': 'Event title', dir: 'auto' } });
    title.value = ev.title; title.disabled = ro;
    title.addEventListener('change', () => { ev.title = title.value.trim() || 'Untitled event'; this.changed(); this.syncNoteName(ev); });
    const sum = side.createEl('textarea', { cls: 'wr-tl-sum', attr: { rows: '3', placeholder: 'Summary', 'aria-label': 'Summary', dir: 'auto' } });
    sum.value = ev.summary; sum.disabled = ro;
    sum.addEventListener('change', () => { ev.summary = sum.value; this.changed(); });
    // when
    const px = all.placed.find((x) => x.ev.id === ev.id), un = all.unplaced.find((x) => x.ev.id === ev.id), others = d.events.filter((e) => e.id !== ev.id);
    side.createDiv({ cls: 'wr-tl-fl', text: 'When' });
    const date = ev.date || { type: 'year', y: new Date().getUTCFullYear() };
    this.seg(side, TL_TYPES, date.type, (t) => { ev.date = tlConvertDate(ev.date, px ? px.r : null, t, others.map((e) => e.id)); this.changed(); }, 'Date type');
    const row = side.createDiv({ cls: 'wr-tl-fields' }), warn = side.createDiv({ cls: 'wr-tl-warn', attr: { role: 'status' } });
    const cur = Object.assign({}, date);
    const apply = () => { const bad = tlDateProblem(cur); if (bad) { warn.setText('Not saved: ' + bad + '.'); return; } ev.date = Object.assign({}, cur); this.changed(); };
    const num = (label, val, w, fn) => { const l = row.createEl('label', { cls: 'wr-tl-f' }); l.createSpan({ text: label }); const i = l.createEl('input', { attr: { type: 'number' } }); i.value = val; i.style.width = w; i.disabled = ro; i.addEventListener('change', () => { fn(i.value === '' ? NaN : Number(i.value)); apply(); }); };
    const pick = (label, opts, val, fn, w) => { const l = row.createEl('label', { cls: 'wr-tl-f' }); l.createSpan({ text: label }); const s = l.createEl('select'); if (w) s.style.maxWidth = w; for (const [k, t] of opts) { const o = s.createEl('option', { text: t, value: String(k) }); if (String(k) === String(val)) o.selected = true; } s.disabled = ro; s.addEventListener('change', () => { fn(s.value); apply(); }); };
    const MON = TL_MONTHS.map((m, i) => [i + 1, m]);
    if (cur.type === 'year') num('Year', cur.y, '86px', (v) => { cur.y = v; });
    else if (cur.type === 'month') { pick('Month', MON, cur.m, (v) => { cur.m = Number(v); }); num('Year', cur.y, '86px', (v) => { cur.y = v; }); }
    else if (cur.type === 'day') { num('Day', cur.d, '60px', (v) => { cur.d = v; }); pick('Month', MON, cur.m, (v) => { cur.m = Number(v); }); num('Year', cur.y, '86px', (v) => { cur.y = v; }); }
    else {
      num('Amount', Math.abs(cur.n), '64px', (v) => { cur.n = (cur.n < 0 ? -1 : 1) * v; });
      pick('Unit', TL_UNITS.map((u) => [u, u]), cur.unit, (v) => { cur.unit = v; });
      pick('', [['after', 'after'], ['before', 'before']], cur.n < 0 ? 'before' : 'after', (v) => { cur.n = (v === 'before' ? -1 : 1) * Math.abs(cur.n); });
      const opts = [['', '(choose an event)']].concat(others.map((e) => [e.id, e.title]));
      if (cur.anchor && !others.some((e) => e.id === cur.anchor)) opts.push([cur.anchor, cur.anchor + ' (missing)']);
      pick('Event', opts, cur.anchor, (v) => { cur.anchor = v; }, '170px');
    }
    // the optional end, for an event that lasts a while: drawn as a bar from its start to its end
    side.createDiv({ cls: 'wr-tl-fl', text: 'Ends (optional)' });
    const endCheck = (end) => {
      const p = tlEndProblem(ev.date, end);
      if (p || !end || !px || !ev.date || ev.date.type !== 'rel') return p;
      const e = tlEndSpan(end); return e.r && e.r.s < px.r.s ? 'the end is before the start (' + tlFormat({ s: px.r.s, prec: px.r.prec }) + ')' : '';
    };
    const endB = tlDateBoxes(side, tlPartsOfDate(ev.end || null) || {}, (end, problem) => { if (problem) return; if (end) ev.end = end; else delete ev.end; this.changed(); }, ro, { end: true, check: endCheck });
    if (ev.end) endB.recheck();
    side.createDiv({ cls: 'wr-tl-placed', text: px ? 'Placed: ' + px.r.how + (px.r.endIssue ? '. Note: ' + px.r.endIssue + '.' : '') : 'Not placed: ' + (un ? un.reason : 'no date') + '.' });
    // who, where, which arcs
    const nameOf = (list, id) => { const x = list.find((y) => y.id === id); return x && x.name ? x.name : id; };
    this.chips(side, 'Characters', ev.characters.map((id) => ({ name: nameOf(d.characters, id), drop: () => { ev.characters = ev.characters.filter((x) => x !== id); this.changed(); } })), (e) => this.pickEntity(e, ev, 'characters'));
    this.chips(side, 'Location', ev.location ? [{ name: nameOf(d.locations, ev.location), drop: () => { ev.location = null; this.changed(); } }] : [], (e) => this.pickEntity(e, ev, 'locations'));
    this.chips(side, 'Arcs', ev.arcs.map((id) => ({ name: nameOf(d.arcs, id), drop: () => { ev.arcs = ev.arcs.filter((x) => x !== id); this.changed(); } })), (e) => this.pickArc(e, ev));
    this.chips(side, 'Chapter', ev.chapter ? [{ name: (tlBase(ev.chapter) || ev.chapter) + (this.host.files.get(ev.chapter) ? '' : ' (missing)'), drop: () => { ev.chapter = null; this.changed(); } }] : [], (e) => this.pickChapter(e, ev));
    const phs = tlPhasesAt(d, ev.id);
    if (phs.length) {
      side.createDiv({ cls: 'wr-tl-fl', text: 'Relationships starting here' });
      for (const { rel, phase } of phs) {
        const row = side.createDiv({ cls: 'wr-tl-phrow' }), who = (id) => nameOf(d.characters, id);
        row.createSpan({ cls: 'wr-tl-phwho', text: who(rel.a) + ' – ' + who(rel.b) }).setAttribute('dir', 'auto');
        const k = tlKindSelect(this.host, row, d, phase.kind, { 'aria-label': 'Kind for ' + who(rel.a) + ' and ' + who(rel.b) }); k.disabled = ro;
        const l = row.createEl('input', { cls: 'wr-tl-phlab', attr: { type: 'text', placeholder: 'Label', 'aria-label': 'Label', dir: 'auto' } }); l.value = phase.label; l.disabled = ro;
        k.addEventListener('change', () => { phase.kind = tlKindOfSelect(d, k); this.changed(); });
        l.addEventListener('change', () => { phase.label = l.value.trim(); this.changed(); });
        const x = row.createEl('button', { text: '×', attr: { 'aria-label': 'Remove this phase' } }); x.disabled = ro; x.addEventListener('click', () => { tlRemovePhase(d, rel.a, rel.b, ev.id); this.changed(); });
      }
    }
    const nf = ev.note && this.host.files.get(ev.note), has = isFile(nf);
    side.createDiv({ cls: 'wr-tl-fl', text: 'Wiki note' });
    const nrow = side.createDiv({ cls: 'wr-tl-chips' });
    if (has) {
      const ob = nrow.createEl('button', { cls: 'wr-hm-btn', text: 'Open note' }); ob.addEventListener('click', () => this.host.timeline.openWikiNote(nf, this.projectPath));
      nrow.createSpan({ cls: 'wr-hm-sub', text: nf.basename }).setAttribute('dir', 'auto');
    } else {
      const mb = nrow.createEl('button', { cls: 'wr-hm-btn', text: 'Make wiki note' }); mb.disabled = ro; mb.addEventListener('click', () => this.makeNote(ev));
      if (ev.note) nrow.createSpan({ cls: 'wr-hm-sub', text: 'The old note is missing.' });
    }
    const del = side.createEl('button', { cls: 'mod-warning wr-tl-del', text: 'Delete event' }); del.disabled = ro; del.addEventListener('click', () => this.deleteEvent(ev.id));
  }
  chips(side, label, items, onAdd) {
    side.createDiv({ cls: 'wr-tl-fl', text: label });
    const box = side.createDiv({ cls: 'wr-tl-chips' });
    for (const it of items) {
      const ch = box.createSpan({ cls: 'wr-tl-chip' }); ch.createSpan({ text: it.name }).setAttribute('dir', 'auto');
      const x = ch.createEl('button', { text: '×', attr: { 'aria-label': 'Remove ' + it.name } }); x.disabled = this.readOnly; x.addEventListener('click', it.drop);
    }
    const add = box.createEl('button', { cls: 'wr-tl-chip is-add', text: '+ Add', attr: { 'aria-label': 'Add to ' + label.toLowerCase() } }); add.disabled = this.readOnly; add.addEventListener('click', onAdd);
  }
  // Characters and locations: the project's wiki entries of that category, plus what the timeline already knows.
  // kind is the timeline's list ('characters' or 'locations'); the wiki category is the same word in the singular.
  pickEntity(e, ev, kind) {
    const one = kind === 'characters' ? 'character' : 'location';
    const d = this.data, list = d[kind], m = new Menu(this.host), wiki = this.host.timeline.wikiEntries(this.projectPath, one);
    const key = (n) => String(n || '').trim().toLowerCase(), known = new Set(list.map((x) => x.note).filter(Boolean));
    const chosen = kind === 'characters' ? new Set(ev.characters) : new Set([ev.location]);
    const use = (id) => { if (kind === 'characters') { if (!ev.characters.includes(id)) ev.characters.push(id); } else ev.location = id; this.changed(); };
    // someone the timeline already has, with no note yet, whose name matches a wiki entry: that entry is their note
    const noteFor = (x) => (x.note ? null : wiki.find((w) => key(w.name) === key(x.name) && !known.has(w.path)));
    for (const x of list) if (!chosen.has(x.id)) m.addItem((i) => i.setTitle(x.name || x.id).onClick(() => { const w = noteFor(x); if (w) x.note = w.path; use(x.id); }));
    const names = new Set(list.map((x) => key(x.name)));
    for (const w of wiki) {
      if (known.has(w.path) || names.has(key(w.name))) continue;
      m.addItem((i) => i.setTitle(w.name).setIcon('users').onClick(() => { const id = tlSlug(w.name, list.map((x) => x.id)); list.push({ id, name: w.name, note: w.path }); use(id); }));
    }
    m.addSeparator();
    m.addItem((i) => i.setTitle('New ' + one + '…').setIcon('plus').onClick(() => this.host.ui.askName('New ' + one, '', async (v) => {
      const f = await this.host.timeline.createWikiNote(this.projectPath, { cat: one, name: tlNoteName(v) });   // a wiki note in the right category, as the Wiki's own add button makes
      const id = tlSlug(v, list.map((x) => x.id)); list.push({ id, name: v, note: f ? f.path : null }); use(id);
    })));
    m.showAtMouseEvent(e);
  }
  pickArc(e, ev) {
    const d = this.data, m = new Menu(this.host);
    for (const a of d.arcs) if (!ev.arcs.includes(a.id)) m.addItem((i) => i.setTitle(a.name || a.id).onClick(() => { ev.arcs.push(a.id); this.changed(); }));
    m.addSeparator();
    m.addItem((i) => i.setTitle('New arc…').setIcon('plus').onClick(() => this.host.ui.askName('New arc', '', (v) => { const id = tlSlug(v, d.arcs.map((x) => x.id)); d.arcs.push({ id, name: v, order: [], description: '' }); ev.arcs.push(id); this.changed(); })));
    m.showAtMouseEvent(e);
  }

  // ---- actions ----
  select(id) { this.sel = id; this.calKey = null; this.relPick = []; this._focus = 'card'; this.draw(); }   // the redraw gives the keyboard back to the chosen card, so the arrow keys move between events
  openEvent(ev) { const f = (ev.note || ev.chapter) && this.host.files.get(ev.note || ev.chapter); if (isFile(f)) this.host.workspace.openFile(f); }
  addEvent() {
    if (!this.data || this.error || this.readOnly) return;
    const px = this.sel ? this.results().placed.find((x) => x.ev.id === this.sel) : null;
    const ev = tlAddEvent(this.data, { title: 'New event', date: tlDefaultDate(px ? px.r : null) });
    this.sel = ev.id; this._reveal = true; this._focus = 'title'; this.changed();
  }
  deleteEvent(id) {
    const ev = this.evOf(id), f = ev && ev.note && this.host.files.get(ev.note);
    if (isFile(f)) { this.host.ui.askDeleteEvent(ev.title, f.basename, (c) => this.doDelete(id, c === 'both')); return; }
    this.doDelete(id, false);
  }
  async doDelete(id, withNote) {
    const ev = this.evOf(id), order = this.results().placed.map((x) => x.ev.id), i = order.indexOf(id);
    const nf = ev && ev.note && this.host.files.get(ev.note), had = isFile(nf);
    const rec = tlDeleteEvent(this.data, id);
    if (!rec) return;
    this.sel = order[i + 1] && order[i + 1] !== id ? order[i + 1] : order[i - 1] || null; this.changed();
    // the note: trashed with the event, or kept and let go of (its timeline-id would point at nothing)
    if (had && withNote) { ev.note = null; await this.host.files.trash(nf); }
    else if (had) await this.host.files.processFrontMatter(nf, (fm) => { delete fm['timeline-id']; });
    const frag = activeDocument.createDocumentFragment(), box = frag.createDiv({ cls: 'wr-rp-notice' });
    box.createDiv({ text: 'Deleted “' + ev.title + '”.' + (had ? (withNote ? ' Its note went to the trash.' : ' Its note was kept.') : '') + (rec.dependents ? ' ' + rec.dependents + (rec.dependents === 1 ? ' event was' : ' events were') + ' set relative to it and now ' + (rec.dependents === 1 ? 'is' : 'are') + ' not placed.' : '') });
    let note = null;
    box.createEl('button', { text: 'Undo' }).addEventListener('click', async (e) => {
      e.stopPropagation(); if (note) note.hide();
      if (!tlRestoreEvent(this.data, rec)) return;
      if (had && !withNote) await this.host.files.processFrontMatter(nf, (fm) => { fm['timeline-id'] = id; });
      this.sel = id; this.changed();
    });
    note = this.host.ui.notice(frag, 60000);   // a minute to change your mind (was 15 seconds)
  }
  // Makes the event's wiki note: prose only, the date and the rest stay in the timeline.
  async makeNote(ev) {
    if (this.readOnly) return;
    const f = await this.host.timeline.createWikiNote(this.projectPath, { cat: 'event', name: tlNoteName(ev.title), desc: ev.summary || '', fm: ['timeline-id: ' + wkYamlValue(ev.id)] });
    if (!f) return;
    ev.note = f.path; this.changed();
    await this.host.timeline.openWikiNote(f, this.projectPath);
  }
  // The title changed: the note takes the new name, unless another note has it.
  async syncNoteName(ev) {
    const f = ev.note && this.host.files.get(ev.note);
    if (!isFile(f)) return;
    const name = tlNoteName(ev.title);
    if (name === f.basename) return;
    const to = (f.parent && f.parent.path !== '/' ? f.parent.path + '/' : '') + name + '.md';
    if (this.host.files.get(to)) { this.host.ui.notice('A note called “' + name + '” already exists, so this event’s note keeps the name “' + f.basename + '”.'); return; }
    await this.host.files.move(f, to);
    ev.note = to;
  }
  pickChapter(e, ev) {
    const m = new Menu(this.host), list = this.host.timeline.projectChapters(this.projectPath);
    for (const f of list) if (f.path !== ev.chapter) m.addItem((i) => i.setTitle(shownName(f)).onClick(() => { ev.chapter = f.path; this.changed(); }));
    if (!list.length) m.addItem((i) => i.setTitle('No chapters in this project yet').setDisabled(true));
    m.showAtMouseEvent(e);
  }
  // From the command "add event at cursor": a new event linked to this chapter (or the one that already is).
  addEventForChapter(chapterPath, title) {
    if (!this.data || this.error || this.readOnly) { this.host.ui.notice('The timeline can’t be edited right now.'); return; }
    const have = this.data.events.find((x) => x.chapter === chapterPath);
    if (have) { this.sel = have.id; this._reveal = true; this.draw(); this.host.ui.notice('This chapter is already linked to “' + have.title + '”.'); return; }
    const ev = tlAddEvent(this.data, { title: title || 'New event', date: tlDefaultDate(null) });
    ev.chapter = chapterPath;
    this.sel = ev.id; this._reveal = true; this._focus = 'title'; this.changed();
  }
  key(e) {
    const t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !this.data || this.error) return;
    if (e.key === 'Escape') { if (this.sel) { this.sel = null; this.draw(); } return; }
    const card = t && t.classList && ['wr-tl-card', 'wr-tl-vcard', 'wr-tl-pill', 'wr-tl-beat', 'wr-tl-calev'].some((k) => t.classList.contains(k));
    if (e.key === 'Enter' && card && this.sel) { const i = this.contentEl.querySelector('.wr-tl-title'); if (i) { e.preventDefault(); i.focus(); i.select(); } return; }
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const order = this.results().placed.map((x) => x.ev.id);
    if (!order.length) return;
    let dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    if ((this.data.view.tab !== 'main' || this.data.view.orient !== 'v') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && this.rtl()) dir = -dir;   // later is to the left in a right-to-left project
    const i = order.indexOf(this.sel);
    e.preventDefault();
    this.sel = order[i < 0 ? (dir > 0 ? 0 : order.length - 1) : tlClamp(i + dir, 0, order.length - 1)];
    this.calKey = null; this._reveal = true; this._focus = 'card'; this.draw();
  }
}

module.exports = { TimelineUI, TL_TABS, TL_TYPES, TL_BADGE };
