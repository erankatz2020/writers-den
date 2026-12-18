'use strict';
// The Writing history screen: a full-tab view in the style of Word-Smith's History (daily / monthly / yearly /
// calendar, words added and deleted). It reads the same writing-log files as the log pane.
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host (see ../host.js) instead of the plugin class.
const { MON, pad2, fmtN, fmtK, signed, niceStep } = require('../logic/format');
const { dateAdd } = require('../logic/log');
const { svgEl } = require('./dom');

class HistoryUI {
  constructor(host, el) {
    this.host = host; this.contentEl = el; this.manual = false; this.scope = 'all'; this.tab = 'daily';
    const t = host.today(); this.y = +t.slice(0, 4); this.m = +t.slice(5, 7);
    this.show = { added: true, deleted: true, net: false, avg: false }; this.cal = 'net';
  }
  setInfo(t) { if (this.info) this.info.setText(t || ' '); }
  async draw() {
    const host = this.host, c = this.contentEl;
    if (!this.manual) this.scope = host.currentProjectPath() || 'all';
    const sources = await host.logSources();
    if (!c.isConnected) return;
    const chosen = this.scope === 'all' ? sources : sources.filter((x) => x.key === this.scope);
    const data = new Map();
    for (const sr of chosen) for (const [d, r] of sr.rows) {
      const o = data.get(d) || { added: 0, deleted: 0, net: 0, mins: 0 };
      o.added += r.added; o.deleted += r.deleted; o.net += r.words; o.mins += r.mins; data.set(d, o);
    }
    const today = host.today();
    const first = [...data.keys()].sort()[0];
    const st = c.scrollTop;
    c.empty();

    // header: which project, and the totals
    const head = c.createDiv({ cls: 'wr-hi-head' });
    const sel = head.createEl('select', { cls: 'dropdown' });
    for (const pr of host.allProjects()) { const o = sel.createEl('option', { text: pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    const oa = sel.createEl('option', { text: 'All writing', value: 'all' }); if (this.scope === 'all') oa.selected = true;
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.draw(); });
    const totalNet = [...data.values()].reduce((a, r) => a + r.net, 0);
    head.createSpan({ cls: 'wr-hi-sub', text: signed(totalNet) + ' words net logged' });

    // tabs and navigation
    const bar = c.createDiv({ cls: 'wr-hi-bar' });
    const hp = this.scope && this.scope !== 'all' ? this.scope : '';
    const back = bar.createEl('button', { attr: { 'aria-label': 'Back to the project' } }); host.ui.icon(back.createSpan(), 'chevron-left'); back.createSpan({ text: ' ' + host.backLabel(hp) });
    back.addEventListener('click', () => host.goProject(c, hp));
    const seg = bar.createDiv({ cls: 'wr-log-seg' });
    for (const [k, l] of [['daily', 'Daily'], ['monthly', 'Monthly'], ['yearly', 'Yearly'], ['calendar', 'Calendar']]) {
      const b = seg.createEl('button', { text: l, cls: this.tab === k ? 'is-active' : '' });
      b.addEventListener('click', () => { this.tab = k; this.draw(); });
    }
    const step = (n) => { if (this.tab === 'daily') { const d = new Date(this.y, this.m - 1 + n, 1); this.y = d.getFullYear(); this.m = d.getMonth() + 1; } else this.y += n; this.draw(); };
    let from, to, label = '';
    if (this.tab === 'daily') { from = this.y + '-' + pad2(this.m) + '-01'; to = this.y + '-' + pad2(this.m) + '-' + pad2(new Date(this.y, this.m, 0).getDate()); label = MON[this.m - 1] + ' ' + this.y; }
    else if (this.tab === 'yearly') { from = first || today; to = today; }
    else { from = this.y + '-01-01'; to = this.y + '-12-31'; label = String(this.y); }
    if (this.tab !== 'yearly') {
      const nv = bar.createDiv({ cls: 'wr-hi-nav' });
      const pb = nv.createEl('button', { text: '‹' }); pb.addEventListener('click', () => step(-1));
      const nb = nv.createEl('button', { text: '›' }); nb.addEventListener('click', () => step(1));
      nv.createSpan({ cls: 'wr-hi-period', text: label });
    }

    // the five numbers
    const inRange = [...data.entries()].filter(([d]) => d >= from && d <= to);
    const net = inRange.reduce((a, [, r]) => a + r.net, 0);
    const act = inRange.filter(([, r]) => r.added + r.deleted > 0);
    const avg = act.length ? net / act.length : 0;
    let best = 0; for (const [, r] of inRange) if (r.net > best) best = r.net;
    const endD = to < today ? to : today;
    const span = endD >= from ? Math.round((new Date(endD) - new Date(from)) / 864e5) + 1 : 0;
    const wrote = (d) => data.has(d) && data.get(d).added > 0;
    let streak = 0, dd = wrote(today) ? today : dateAdd(today, -1);
    while (wrote(dd)) { streak++; dd = dateAdd(dd, -1); }
    const cards = c.createDiv({ cls: 'wr-hi-cards' });
    for (const [v, l] of [[signed(net), 'Words, net'], [fmtN(avg), 'Daily average'], [fmtN(best), 'Best day'], [act.length + ' of ' + span, 'Active days'], [streak + (streak === 1 ? ' day' : ' days'), 'Streak']]) {
      const k = cards.createDiv({ cls: 'wr-hi-card' });
      k.createDiv({ cls: 'wr-hi-num', text: v });
      k.createDiv({ cls: 'wr-hi-lab', text: l });
    }
    this.info = c.createDiv({ cls: 'wr-hi-info', text: ' ' });

    if (this.tab === 'calendar') this.calendar(c, data, today);
    else {
      const items = [];
      const zero = { added: 0, deleted: 0, net: 0 };
      const sumOf = (pre) => { const o = { added: 0, deleted: 0, net: 0 }; for (const [d, r] of data) if (d.startsWith(pre)) { o.added += r.added; o.deleted += r.deleted; o.net += r.net; } return o; };
      if (this.tab === 'daily') {
        const last = new Date(this.y, this.m, 0).getDate();
        for (let d = 1; d <= last; d++) {
          const date = this.y + '-' + pad2(this.m) + '-' + pad2(d);
          items.push(Object.assign({ label: String(d), title: new Date(this.y, this.m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), cur: date === today, future: date > today }, data.get(date) || zero));
        }
      } else if (this.tab === 'monthly') {
        for (let mo = 1; mo <= 12; mo++) { const pre = this.y + '-' + pad2(mo); items.push(Object.assign({ label: MON[mo - 1].slice(0, 3), title: MON[mo - 1] + ' ' + this.y, cur: today.startsWith(pre), future: pre > today.slice(0, 7) }, sumOf(pre))); }
      } else {
        const ty = +today.slice(0, 4), y0 = first ? +first.slice(0, 4) : ty;
        for (let y = y0; y <= ty; y++) items.push(Object.assign({ label: String(y), title: String(y), cur: y === ty, future: false }, sumOf(String(y))));
      }
      this.chart(c, items);
    }
    if (first) c.createDiv({ cls: 'wr-hi-note', text: '* Counting since ' + new Date(first + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '. Words added and deleted are counted from the moment Writer’s Den began logging them.' });
    else c.createDiv({ cls: 'wr-hi-note', text: 'Nothing logged yet. Start writing in a note and it will appear here.' });
    c.scrollTop = st;
  }
  legend(parent, defs, isOn, toggle) {
    const lg = parent.createDiv({ cls: 'wr-hi-legend' });
    for (const [k, l, cls] of defs) {
      const b = lg.createEl('button', { cls: 'wr-hi-leg' + (isOn(k) ? '' : ' is-off') });
      b.createSpan({ cls: 'wr-hi-sw ' + cls });
      b.createSpan({ text: l });
      b.addEventListener('click', () => toggle(k));
    }
  }
  chart(parent, items) {
    const W = 900, H = 290, L = 44, R = 8, T = 24, B = 26, pw = W - L - R, ph = H - T - B;
    const sh = this.show, n = items.length;
    const vals = [];
    for (const it of items) { if (it.added > 0) vals.push(it.added); if (it.deleted > 0) vals.push(it.deleted); }
    vals.sort((a, b) => a - b);
    const max = vals.length ? vals[vals.length - 1] : 1;
    const p90 = vals.length ? vals[Math.floor(0.9 * (vals.length - 1))] : 1;
    const cap = vals.length >= 5 && max > p90 * 1.6 ? Math.max(1, Math.ceil(p90 * 1.3)) : max;
    let up = sh.added ? Math.min(cap, Math.max(1, ...items.map((i) => i.added))) : 0;
    let dn = sh.deleted ? Math.min(cap, Math.max(1, ...items.map((i) => i.deleted))) : 0;
    if (sh.net) { up = Math.max(up, Math.min(cap, Math.max(0, ...items.map((i) => i.net)))); dn = Math.max(dn, Math.min(cap, Math.max(0, ...items.map((i) => -i.net)))); }
    if (!up && !dn) up = 1;
    const unit = ph / (up + dn), zy = T + up * unit;
    const svg = svgEl(parent, 'svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'wr-hi-svg' });
    const st = niceStep(Math.max(up, dn) / 3);
    for (let v = st; v <= up; v += st) { const y = zy - v * unit; svgEl(svg, 'line', { x1: L, x2: W - R, y1: y, y2: y, class: 'wr-hi-grid' }); svgEl(svg, 'text', { x: L - 6, y: y + 4, 'text-anchor': 'end', class: 'wr-hi-y' }, fmtK(v)); }
    for (let v = st; v <= dn; v += st) { const y = zy + v * unit; svgEl(svg, 'line', { x1: L, x2: W - R, y1: y, y2: y, class: 'wr-hi-grid' }); svgEl(svg, 'text', { x: L - 6, y: y + 4, 'text-anchor': 'end', class: 'wr-hi-y' }, '−' + fmtK(v)); }
    svgEl(svg, 'line', { x1: L, x2: W - R, y1: zy, y2: zy, class: 'wr-hi-zero' });
    const slot = pw / n, bw = Math.min(slot * 0.7, 46);
    let clipped = 0;
    items.forEach((it, i) => {
      const cx = L + slot * (i + 0.5);
      if (it.cur) svgEl(svg, 'rect', { x: L + slot * i, y: T - 14, width: slot, height: ph + 14, class: 'wr-hi-curband' });
      if (sh.added && it.added > 0) {
        const h = Math.min(it.added, up) * unit;
        svgEl(svg, 'rect', { x: cx - bw / 2, y: zy - h, width: bw, height: Math.max(h, 1), class: 'wr-hi-add' });
        if (it.added > up) { clipped++; svgEl(svg, 'text', { x: cx, y: zy - h - 4, 'text-anchor': 'middle', class: 'wr-hi-clip' }, '+' + fmtK(it.added)); }
      }
      if (sh.deleted && it.deleted > 0) {
        const h = Math.min(it.deleted, dn) * unit;
        svgEl(svg, 'rect', { x: cx - bw / 2, y: zy, width: bw, height: Math.max(h, 1), class: 'wr-hi-del' });
        if (it.deleted > dn) { clipped++; svgEl(svg, 'text', { x: cx, y: zy + h + 12, 'text-anchor': 'middle', class: 'wr-hi-clip' }, '−' + fmtK(it.deleted)); }
      }
      svgEl(svg, 'text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'wr-hi-x' + (it.cur ? ' is-cur' : '') }, it.label);
      const hov = svgEl(svg, 'rect', { x: L + slot * i, y: T - 14, width: slot, height: ph + 14, class: 'wr-hi-hover' });
      hov.addEventListener('mouseenter', () => this.setInfo(it.title + ' · ' + fmtN(it.added) + ' added · ' + fmtN(it.deleted) + ' deleted · ' + signed(it.net) + ' net'));
    });
    const clampY = (v) => zy - Math.max(-dn, Math.min(up, v)) * unit;
    const live = items.map((it, i) => ({ it, i })).filter((o) => !o.it.future);
    if (sh.net && live.length) svgEl(svg, 'polyline', { points: live.map((o) => (L + slot * (o.i + 0.5)) + ',' + clampY(o.it.net)).join(' '), class: 'wr-hi-net' });
    if (sh.avg) {
      const a = items.filter((i) => i.added + i.deleted > 0);
      if (a.length) { const y = clampY(a.reduce((s, i) => s + i.net, 0) / a.length); svgEl(svg, 'line', { x1: L, x2: W - R, y1: y, y2: y, class: 'wr-hi-avg' }); }
    }
    svg.addEventListener('mouseleave', () => this.setInfo(''));
    if (clipped) parent.createDiv({ cls: 'wr-hi-note', text: 'scale fits ordinary days · ' + clipped + ' clipped' });
    this.legend(parent, [['added', 'Added', 'sw-add'], ['deleted', 'Deleted', 'sw-del'], ['net', 'Net', 'sw-net'], ['avg', 'Average', 'sw-avg']], (k) => this.show[k], (k) => { this.show[k] = !this.show[k]; this.draw(); });
  }
  calendar(parent, data, today) {
    const mode = this.cal, y = this.y;
    const valOf = (r) => (mode === 'added' ? r.added : mode === 'deleted' ? r.deleted : Math.abs(r.net));
    const vs = [];
    for (const [d, r] of data) if (d.startsWith(y + '-')) { const v = valOf(r); if (v > 0) vs.push(v); }
    vs.sort((a, b) => a - b);
    const top = vs.length ? Math.max(1, vs[Math.floor(0.9 * (vs.length - 1))]) : 1;
    this.legend(parent, [['added', 'Added', 'sw-add'], ['deleted', 'Deleted', 'sw-del'], ['net', 'Net', 'sw-net']], (k) => this.cal === k, (k) => { this.cal = k; this.draw(); });
    const grid = parent.createDiv({ cls: 'wr-hi-cal' });
    for (let mo = 0; mo < 12; mo++) {
      const box = grid.createDiv({ cls: 'wr-hi-month' });
      box.createDiv({ cls: 'wr-hi-mname', text: MON[mo] });
      const t = box.createDiv({ cls: 'wr-hi-days' });
      for (const h of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) t.createDiv({ cls: 'wr-hi-dh', text: h });
      const lead = (new Date(y, mo, 1).getDay() + 6) % 7;
      for (let i = 0; i < lead; i++) t.createDiv();
      const dim = new Date(y, mo + 1, 0).getDate();
      for (let d = 1; d <= dim; d++) {
        const date = y + '-' + pad2(mo + 1) + '-' + pad2(d), r = data.get(date);
        const cell = t.createDiv({ cls: 'wr-hi-day' + (date === today ? ' is-today' : ''), text: String(d) });
        if (r) {
          const v = valOf(r);
          if (v > 0) {
            const good = mode === 'added' || (mode === 'net' && r.net > 0);
            cell.style.background = 'color-mix(in srgb, ' + (good ? 'var(--wd-color-green)' : 'var(--wd-color-red)') + ' ' + Math.round(18 + 62 * Math.min(1, v / top)) + '%, transparent)';
          }
        }
        const rr = r || { added: 0, deleted: 0, net: 0 };
        cell.addEventListener('mouseenter', () => this.setInfo(new Date(y, mo, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + fmtN(rr.added) + ' added · ' + fmtN(rr.deleted) + ' deleted · ' + signed(rr.net) + ' net'));
      }
    }
  }
}

module.exports = { HistoryUI };
