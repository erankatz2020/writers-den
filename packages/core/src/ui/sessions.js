'use strict';
// A writing session: the word count of each chapter as you type (a pause of a moment, then the change is counted), the
// day's words, the word goal, the timer, and the writing log (words, minutes, added and deleted per day, saved to the
// project's _writing-log.md a few seconds at a time). The status chip, the session panel and the editor events stay in the
// plugin, which feeds this edited(file, text) and listens through hooks: changed() when something to show changed,
// logSaved() after the log file was written, chime() and wake() for the sound.
// Moved out of src/plugin.js (phase 6).
const { parseLog, parseLogFiles, serializeLog } = require('../logic/log');

class WritingSessions {
  constructor(host, hooks) {
    this.host = host; this.hooks = Object.assign({ changed() {}, logSaved() {}, chime() {}, wake() {} }, hooks);
    this.ss = { words: 0, last: new Map(), goalHit: false, timer: { running: false, startedAt: 0, elapsed: 0, duration: (host.settings.get().timerMinutes || 0) * 60000 } };
  }
  // Words count (session, daily goal, writing log) only in real chapters: not wiki entries, the notepad, outlines and other helper notes.
  countsAsWriting(f) {
    if (f.extension !== 'md' || f.name.startsWith('_')) return false;
    const fm = this.host.files.frontmatter(f), t = fm && fm.type ? String(fm.type) : '';
    return ['', 'chapter', 'scene'].includes(t);
  }
  // The note in front: remember its count, so the next edit is measured against it.
  seed(file, text) { if (file && !this.ss.last.has(file.path)) this.ss.last.set(file.path, this.host.project.countWords(text)); }
  renamed(f, old) { if (this.ss.last.has(old)) { this.ss.last.set(f.path, this.ss.last.get(old)); this.ss.last.delete(old); } }
  // A note was edited. getText() is read after a short pause, so a burst of typing counts once.
  edited(file, getText) {
    if (!file || !this.host.project.folderOf(file) || !this.countsAsWriting(file)) return;   // only chapters inside a Writer’s Den project are counted or logged
    this._ew = { file, getText };
    window.clearTimeout(this._wt);
    this._wt = window.setTimeout(() => {
      const { file: f, getText: get } = this._ew;
      const n = this.host.project.countWords(get());
      const prev = this.ss.last.get(f.path);
      this.ss.last.set(f.path, n);
      if (prev === undefined) return;
      const d = n - prev;
      this.logTick(f, d);
      if (!d) return;
      this.ss.words += d;
      this.addDay(d);
      this.hooks.changed();
      this.checkGoal();
    }, 250);
  }
  addDay(d) {
    const s = this.host.settings.get();
    if (!s.daily || s.daily.date !== this.host.today()) s.daily = { date: this.host.today(), words: 0 };
    s.daily.words = Math.max(0, s.daily.words + d);
    window.clearTimeout(this._sv);
    this._sv = window.setTimeout(() => this.host.settings.save(), 3000);
  }
  dayWords() { const d = this.host.settings.get().daily; return d && d.date === this.host.today() ? d.words : 0; }
  goalValue() { return this.host.settings.get().goalScope === 'session' ? this.ss.words : this.dayWords(); }
  checkGoal() {
    const g = this.host.settings.get().goalWords;
    if (!g) { this.ss.goalHit = false; return; }
    const v = this.goalValue();
    if (v >= g && !this.ss.goalHit) { this.ss.goalHit = true; this.host.ui.notice('Word goal reached: ' + g + ' words'); this.hooks.chime(); }
    else if (v < g) this.ss.goalHit = false;
  }
  timerMs() { const t = this.ss.timer; return t.elapsed + (t.running ? Date.now() - t.startedAt : 0); }
  timerText() {
    const t = this.ss.timer;
    let ms = t.duration ? Math.max(0, t.duration - this.timerMs()) : this.timerMs();
    const sec = Math.floor(ms / 1000), h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const p = (n) => String(n).padStart(2, '0');
    return h ? h + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
  }
  timerToggle() {
    const t = this.ss.timer;
    if (t.running) { t.elapsed += Date.now() - t.startedAt; t.running = false; }
    else {
      if (t.duration && t.elapsed >= t.duration) t.elapsed = 0;
      t.running = true; t.startedAt = Date.now();
      this.hooks.wake();   // wake the sound engine now (you just clicked), so the chime can play later
    }
    this.hooks.changed();
  }
  newSession() {
    const t = this.ss.timer;
    t.running = false; t.elapsed = 0;
    this.ss.words = 0; this.ss.goalHit = false;
    this.hooks.changed();
    this.host.ui.notice('New writing session');
  }
  tickSession() {
    const t = this.ss.timer;
    if (t.running && t.duration && this.timerMs() >= t.duration) {
      t.elapsed = t.duration; t.running = false;
      this.host.ui.notice('Timer finished');
      this.hooks.chime();
    }
    if (t.running || t.elapsed === t.duration) this.hooks.changed();
  }
  logScopeFor(file) {
    const proj = this.host.project.folderOf(file), n = this.host.files.normalizePath;
    return proj ? { path: n(proj.path + '/_writing-log.md'), name: proj.name } : { path: n(this.host.settings.get().logPath || 'Writing Log.md'), name: 'General' };
  }
  logTick(file, d) {
    if (!this.host.settings.get().logEnabled) return;
    if (!this.logBuf) this.logBuf = new Map();
    const now = Date.now();
    const gap = this._lastEdit ? now - this._lastEdit : 0;
    this._lastEdit = now;
    const secs = gap > 0 && gap < 60000 ? gap / 1000 : 0;   // time between edits counts, unless you paused for a minute
    const sc = this.logScopeFor(file), date = this.host.today(), name = String(file.basename || '').replace(/[|\n]/g, ' '), key = sc.path + '|' + date + '|' + name;
    const e = this.logBuf.get(key) || { path: sc.path, date, name, words: 0, added: 0, deleted: 0, secs: 0 };
    e.words += d; if (d > 0) e.added += d; else e.deleted -= d; e.secs += secs;
    this.logBuf.set(key, e);
    if (!this._lt) this._lt = window.setTimeout(() => { this._lt = null; this.flushLog(); }, 3000);   // saves (and refreshes the log tab) every few seconds while you type
  }
  async flushLog() {
    window.clearTimeout(this._lt); this._lt = null;
    if (!this.logBuf || !this.logBuf.size) return;
    const buf = [...this.logBuf.values()];
    this.logBuf = new Map();
    const byPath = new Map();
    for (const e of buf) { if (!byPath.has(e.path)) byPath.set(e.path, []); byPath.get(e.path).push(e); }
    for (const [path, es] of byPath) {
      try {
        const apply = (text) => {
          const rows = parseLog(text), files = parseLogFiles(text);
          for (const e of es) { const r = rows.get(e.date) || { words: 0, mins: 0, added: 0, deleted: 0 }; r.words += e.words; r.added += e.added; r.deleted += e.deleted; r.mins = Math.round((r.mins + e.secs / 60) * 10) / 10; rows.set(e.date, r); if (e.name) { const fk = e.date + '\t' + e.name, fr = files.get(fk) || { words: 0, mins: 0 }; fr.words += e.words; fr.mins = Math.round((fr.mins + e.secs / 60) * 10) / 10; files.set(fk, fr); } }
          return serializeLog(rows, files);
        };
        const f = this.host.files.get(path);
        if (f && !f.children) await this.host.files.process(f, apply);
        else {
          const parts = path.split('/'); parts.pop();
          let dir = '';
          for (const q of parts) { dir = dir ? dir + '/' + q : q; if (!this.host.files.get(dir)) { try { await this.host.files.createFolder(dir); } catch { /* exists */ } } }
          await this.host.files.create(path, apply(''));
        }
      } catch (err) {
        console.error('Writer’s Den log', err);
        for (const e of es) { const k = e.path + '|' + e.date + '|' + (e.name || ''); const cur = this.logBuf.get(k); if (cur) { cur.words += e.words; cur.added += e.added; cur.deleted += e.deleted; cur.secs += e.secs; } else this.logBuf.set(k, e); }
      }
    }
    this.hooks.logSaved();
  }
}

module.exports = { WritingSessions };
