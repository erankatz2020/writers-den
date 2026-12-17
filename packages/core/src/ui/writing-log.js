'use strict';
// The Writing log screen. It draws into any element, so a popup and a sidebar tab share it.
// Moved out of src/plugin.js (phase 3 of the shared core split): it now asks a Host (see ../host.js)
// instead of the plugin class. The DOM helpers it calls (createDiv, createEl, empty) are Obsidian's;
// the desktop app supplies the same ones.
const { dateAdd, bucketOf, bucketsFor, bucketStart } = require('../logic/log');

class WritingLogUI {
  constructor(host, contentEl) { this.host = host; this.contentEl = contentEl; this.manual = false; this.scope = 'all'; this.chapter = 'all'; this.period = 'day'; this.onPin = null; }
  async draw() {
    const host = this.host, c = this.contentEl;
    if (!this.manual) this.scope = host.currentProjectPath() || 'all';
    const sources = await host.logSources();
    if (!c.isConnected) return;
    const chosen = this.scope === 'all' ? sources : sources.filter((x) => x.key === this.scope);
    const names = new Map();
    for (const sr of chosen) for (const k of sr.files.keys()) { const [dd, n] = k.split('\t'); if (!names.has(n) || names.get(n) < dd) names.set(n, dd); }
    if (this.chapter !== 'all' && !names.has(this.chapter)) this.chapter = 'all';
    const data = new Map();
    const addTo = (d, r) => { const o = data.get(d) || { words: 0, mins: 0 }; o.words += r.words; o.mins += r.mins; data.set(d, o); };
    if (this.chapter === 'all') { for (const sr of chosen) for (const [d, r] of sr.rows) addTo(d, r); }
    else for (const sr of chosen) for (const [k, r] of sr.files) { const [dd, n] = k.split('\t'); if (n === this.chapter) addTo(dd, r); }

    c.empty();
    const top = c.createDiv({ cls: 'wr-log-top' });
    top.createEl('h3', { text: 'Writing log' });
    const btns = top.createDiv({ cls: 'wr-log-btns' });
    const hb = btns.createEl('button', { text: 'History tab' }); hb.addEventListener('click', () => (this.onHistory ? this.onHistory() : host.openHistory()));
    if (this.onPin) { const pin = btns.createEl('button', { text: 'Pin to sidebar' }); pin.addEventListener('click', () => this.onPin()); }

    const bar = c.createDiv({ cls: 'wr-log-controls' });
    const sel = bar.createEl('select', { cls: 'dropdown' });
    for (const pr of host.allProjects()) { const o = sel.createEl('option', { text: 'Project: ' + pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    const oa = sel.createEl('option', { text: 'All writing', value: 'all' }); if (this.scope === 'all') oa.selected = true;
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.chapter = 'all'; this.draw(); });
    if (names.size) {
      const cs = bar.createEl('select', { cls: 'dropdown' });
      cs.createEl('option', { text: 'All chapters', value: 'all' });
      for (const n of [...names.keys()].sort((a, b) => a.localeCompare(b))) { const o = cs.createEl('option', { text: n, value: n }); if (this.chapter === n) o.selected = true; }
      cs.addEventListener('change', () => { this.chapter = cs.value; this.draw(); });
    }
    const seg = bar.createDiv({ cls: 'wr-log-seg' });
    for (const [k, l] of [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']]) {
      const b = seg.createEl('button', { text: l, cls: this.period === k ? 'is-active' : '' });
      b.addEventListener('click', () => { this.period = k; this.draw(); });
    }

    const today = host.today();
    const val = (d) => (data.get(d) ? data.get(d).words : 0);
    let week = 0; for (let i = 0; i < 7; i++) week += val(dateAdd(today, -i));
    const month = [...data.entries()].filter(([d]) => d.slice(0, 7) === today.slice(0, 7)).reduce((a, [, r]) => a + r.words, 0);
    const total = [...data.values()].reduce((a, r) => a + r.words, 0);
    const mins = [...data.values()].reduce((a, r) => a + r.mins, 0);
    let best = null; for (const [d, r] of data) if (!best || r.words > best.words) best = { d, words: r.words };
    let streak = 0, dd = val(today) > 0 ? today : dateAdd(today, -1);
    while (val(dd) > 0) { streak++; dd = dateAdd(dd, -1); }
    const cards = c.createDiv({ cls: 'wr-log-cards' });
    for (const [label, v] of [['Today', val(today)], ['Last 7 days', week], ['This month', month], ['Total', total], ['Streak', streak + (streak === 1 ? ' day' : ' days')], ['Best day', best ? best.words : 0], ['Time written', Math.round(mins) + ' min']]) {
      const k = cards.createDiv({ cls: 'wr-log-card' });
      k.createDiv({ cls: 'wr-log-num', text: String(v) });
      k.createDiv({ cls: 'wr-log-label', text: label });
    }

    // totals per bucket (day / week / month / year)
    const sums = new Map();
    for (const [d, r] of data) { const b = bucketOf(d, this.period); const o = sums.get(b) || { words: 0, mins: 0, days: 0 }; o.words += r.words; o.mins += r.mins; if (r.words > 0) o.days++; sums.set(b, o); }
    const buckets = bucketsFor(this.period, today);
    const cur = bucketOf(today, this.period);
    const bval = (b) => (sums.get(b) ? Math.max(0, sums.get(b).words) : 0);
    const max = Math.max(1, ...buckets.map(bval));
    const chart = c.createDiv({ cls: 'wr-log-chart' });
    const every = { day: 5, week: 2, month: 1, year: 1 }[this.period];
    buckets.forEach((b, i) => {
      const col = chart.createDiv({ cls: 'wr-log-col', attr: { title: b + ': ' + bval(b) + ' words' } });
      const br = col.createDiv({ cls: 'wr-log-bar' + (b === cur ? ' is-today' : '') });
      br.style.height = Math.round(bval(b) / max * 100) + '%';
      const lab = this.period === 'day' ? b.slice(8) : this.period === 'week' ? b.slice(5) : this.period === 'month' ? b.slice(2) : b;
      col.createDiv({ cls: 'wr-log-day', text: (buckets.length - 1 - i) % every === 0 ? lab : '' });
    });

    // which project the words came from, over the range the chart shows
    if (this.scope === 'all') {
      const from = bucketStart(buckets[0]);
      const per = sources.map((sr) => { let w = 0, m = 0; for (const [d, r] of sr.rows) if (d >= from) { w += r.words; m += r.mins; } return { name: sr.name, words: w, mins: Math.round(m * 10) / 10 }; }).filter((x) => x.words !== 0 || x.mins > 0).sort((a, b) => b.words - a.words);
      if (per.length) {
        c.createEl('h4', { text: 'By project (' + { day: 'last 30 days', week: 'last 12 weeks', month: 'last 12 months', year: 'last 5 years' }[this.period] + ')' });
        const pm = Math.max(1, ...per.map((x) => Math.max(0, x.words)));
        const list = c.createDiv({ cls: 'wr-log-proj' });
        for (const x of per) {
          const row = list.createDiv({ cls: 'wr-log-proj-row' });
          row.createSpan({ cls: 'wr-log-proj-name', text: x.name });
          const bw = row.createDiv({ cls: 'wr-log-proj-bar' });
          bw.createDiv({ cls: 'wr-log-proj-fill' }).style.width = Math.round(Math.max(0, x.words) / pm * 100) + '%';
          row.createSpan({ cls: 'wr-log-proj-num', text: x.words + ' words · ' + x.mins + ' min' });
        }
      }
    }

    if (this.chapter !== 'all') c.createDiv({ cls: 'wr-hi-note', text: 'Chapter figures are counted from the day this feature was added, so earlier writing is not included.' });
    // which chapter the words went into, over the range the chart shows
    if (this.chapter === 'all' && names.size) {
      const from = bucketStart(buckets[0]), perc = new Map();
      for (const sr of chosen) for (const [k, r] of sr.files) { const [dd, n] = k.split('\t'); if (dd < from) continue; const o = perc.get(n) || { words: 0, mins: 0 }; o.words += r.words; o.mins += r.mins; perc.set(n, o); }
      const per = [...perc.entries()].map(([n, o]) => ({ name: n, words: o.words, mins: Math.round(o.mins * 10) / 10 })).filter((x) => x.words || x.mins).sort((a, b) => b.words - a.words);
      if (per.length) {
        c.createEl('h4', { text: 'By chapter (' + { day: 'last 30 days', week: 'last 12 weeks', month: 'last 12 months', year: 'last 5 years' }[this.period] + ')' });
        const pm = Math.max(1, ...per.map((x) => Math.max(0, x.words)));
        const list = c.createDiv({ cls: 'wr-log-proj' });
        for (const x of per) {
          const row = list.createDiv({ cls: 'wr-log-proj-row' });
          row.createSpan({ cls: 'wr-log-proj-name', text: x.name });
          const bw = row.createDiv({ cls: 'wr-log-proj-bar' });
          bw.createDiv({ cls: 'wr-log-proj-fill' }).style.width = Math.round(Math.max(0, x.words) / pm * 100) + '%';
          row.createSpan({ cls: 'wr-log-proj-num', text: x.words + ' words \u00b7 ' + x.mins + ' min' });
        }
      }
    }

    const rows = [...sums.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 90);
    const wrap = c.createDiv({ cls: 'wr-log-table' });
    const tbl = wrap.createEl('table');
    const hr = tbl.createEl('thead').createEl('tr');
    for (const h of [{ day: 'Date', week: 'Week of', month: 'Month', year: 'Year' }[this.period], 'Words', 'Minutes', this.period === 'day' ? '' : 'Days written']) hr.createEl('th', { text: h });
    const tb = tbl.createEl('tbody');
    for (const [b, r] of rows) { const tr = tb.createEl('tr'); tr.createEl('td', { text: b }); tr.createEl('td', { text: String(r.words) }); tr.createEl('td', { text: String(Math.round(r.mins * 10) / 10) }); tr.createEl('td', { text: this.period === 'day' ? '' : String(r.days) }); }
    if (!rows.length) c.createDiv({ cls: 'wr-np-empty', text: 'Nothing logged yet. Start writing in a note and it will appear here.' });
  }
}

module.exports = { WritingLogUI };
