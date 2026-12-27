'use strict';
// The writing session's little window: the timer and countdown, the words written and the word goal. The counting is
// ui/sessions.js; this draws it and closes on Esc or a click elsewhere. Moved out of src/plugin.js.

class SessionPanel {
  /** @param {object} hooks anchor(): the button that opens it (a click there is not "elsewhere"). openLog(). */
  constructor(host, sessions, hooks) { this.host = host; this.sessions = sessions; this.hooks = hooks; this.parts = null; }
  get open() { return !!this.parts; }
  toggle() { if (this.parts) this.close(); else this.show(); }

  show() {
    this.close();
    const sessions = this.sessions, ss = sessions.ss, s = this.host.settings.get();
    const changed = () => sessions.hooks.changed();
    const el = activeDocument.body.createDiv({ cls: 'wr-sess-panel' });
    const head = el.createDiv({ cls: 'wr-sess-head' });
    head.createSpan({ text: 'Writing session', cls: 'wr-sess-title' });
    const x = head.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': 'Close' } });
    this.host.ui.icon(x, 'x');
    x.addEventListener('click', () => this.close());

    const time = el.createDiv({ cls: 'wr-sess-time' });
    const row = el.createDiv({ cls: 'wr-sess-row' });
    const start = row.createEl('button', { cls: 'mod-cta' });
    start.addEventListener('click', () => sessions.timerToggle());
    const reset = row.createEl('button', { text: 'Reset timer' });
    reset.addEventListener('click', () => { ss.timer.running = false; ss.timer.elapsed = 0; changed(); });

    const presets = el.createDiv({ cls: 'wr-sess-row' });
    presets.createSpan({ cls: 'wr-sess-label', text: 'Countdown' });
    const setMinutes = async (m) => { s.timerMinutes = m; ss.timer.duration = m * 60000; ss.timer.elapsed = 0; ss.timer.running = false; await this.host.settings.save(); changed(); };
    const buttons = [];
    for (const m of [0, 15, 25, 45, 60]) {
      const b = presets.createEl('button', { cls: 'wr-sess-chip-btn', text: m ? String(m) : 'Off' });
      b.addEventListener('click', () => setMinutes(m));
      buttons.push([m, b]);
    }
    const custom = presets.createEl('input', { cls: 'wr-sess-num', attr: { type: 'number', min: '0', placeholder: 'min' } });
    custom.addEventListener('change', () => setMinutes(Math.max(0, parseInt(custom.value, 10) || 0)));

    el.createDiv({ cls: 'wr-sess-sep' });
    const words = el.createDiv({ cls: 'wr-sess-words' });
    const goalRow = el.createDiv({ cls: 'wr-sess-row' });
    goalRow.createSpan({ cls: 'wr-sess-label', text: 'Word goal' });
    const goal = goalRow.createEl('input', { cls: 'wr-sess-num', attr: { type: 'number', min: '0', placeholder: '0 = none' } });
    goal.value = s.goalWords ? String(s.goalWords) : '';
    goal.addEventListener('change', async () => { s.goalWords = Math.max(0, parseInt(goal.value, 10) || 0); ss.goalHit = false; await this.host.settings.save(); changed(); sessions.checkGoal(); });
    const scope = goalRow.createEl('select', { cls: 'dropdown' });
    for (const [k, l] of [['day', 'per day'], ['session', 'this session']]) { const o = scope.createEl('option', { text: l, value: k }); if (s.goalScope === k) o.selected = true; }
    scope.addEventListener('change', async () => { s.goalScope = scope.value; ss.goalHit = false; await this.host.settings.save(); changed(); });
    const bar = el.createDiv({ cls: 'wr-sess-bar' });
    const fill = bar.createDiv({ cls: 'wr-sess-fill' });
    const fresh = el.createEl('button', { text: 'New session', cls: 'wr-sess-new' });
    fresh.addEventListener('click', () => sessions.newSession());
    const log = el.createEl('button', { text: 'Writing log', cls: 'wr-sess-new' });
    log.addEventListener('click', () => { this.close(); this.hooks.openLog(); });

    const outside = (e) => { const anchor = this.hooks.anchor(); if (this.parts && !el.contains(e.target) && !(anchor && anchor.contains(e.target))) this.close(); };
    const escape = (e) => { if (e.key === 'Escape' && this.parts) { e.preventDefault(); this.close(); } };
    const doc = activeDocument;
    // Not on the click that opened it.
    const wait = window.setTimeout(() => { doc.addEventListener('mousedown', outside, true); doc.addEventListener('keydown', escape, true); }, 0);
    this.parts = { el, time, start, words, fill, buttons, off: () => { window.clearTimeout(wait); doc.removeEventListener('mousedown', outside, true); doc.removeEventListener('keydown', escape, true); } };
    this.refresh();
  }

  close() {
    if (!this.parts) return;
    this.parts.off();
    this.parts.el.remove();
    this.parts = null;
  }

  // The time and the words, again.
  refresh() {
    const p = this.parts;
    if (!p) return;
    const sessions = this.sessions, s = this.host.settings.get(), t = sessions.ss.timer;
    p.time.setText(sessions.timerText());
    p.start.setText(t.running ? 'Pause' : (t.elapsed > 0 && !(t.duration && t.elapsed >= t.duration) ? 'Resume' : 'Start'));
    for (const [m, b] of p.buttons) b.toggleClass('is-active', (s.timerMinutes || 0) === m);
    const w = sessions.ss.words;
    p.words.setText('Written: ' + (w > 0 ? '+' : '') + w + ' this session · ' + sessions.dayWords() + ' today');
    p.fill.style.width = s.goalWords ? Math.min(100, Math.round(sessions.goalValue() / s.goalWords * 100)) + '%' : '0%';
  }

  // What the button that opens it says: the time while it counts, the words toward the goal, or how many written.
  static label(sessions, settings) {
    const t = sessions.ss.timer, words = sessions.ss.words, parts = [];
    if (t.running || t.elapsed > 0) parts.push(sessions.timerText());
    if (settings.goalWords) parts.push(sessions.goalValue() + '/' + settings.goalWords);
    else if (words) parts.push((words > 0 ? '+' : '') + words + ' words');
    return parts.length ? parts.join(' · ') : 'Session';
  }
}

module.exports = { SessionPanel };
