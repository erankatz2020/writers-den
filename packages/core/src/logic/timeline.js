'use strict';
// Timeline: dates, events, resolving "after" dates, tracks, relationships, the calendar and the story player.
// Plain functions with no host. Moved out of src/plugin.js unchanged (phase 2 of the shared core split).

// ---------------------------------------------------------------------------------------------
// Timeline data and dates (pure functions; the file I/O is in the plugin class).
// All of a project's story-time data lives in _timeline.json beside _project.md. Every event date
// is a year, a month, a full day, or relative to another event, and resolves to a span
// [s, e) in UTC milliseconds on one shared day axis. A full day is a point, a month or year a span.
// ---------------------------------------------------------------------------------------------
const TL_FILE = '_timeline.json';
const TL_VERSION = 1;
const TL_DAY = 864e5;
const TL_UNITS = ['days', 'weeks', 'months', 'years'];
const TL_KINDS = ['friend', 'family', 'romance', 'colleague', 'rival', 'enemy', 'ally', 'other'];
const TL_COLOR_BY = ['theme', 'char', 'arc', 'location', 'own'];
const TL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TL_RANK = { day: 0, month: 1, year: 2 };   // sorting: day before month before year

// Midnight UTC of a date; m is a 0-based month. Overflowing months and days roll over, and years below 100 stay themselves.
function tlUTC(y, m, d) { const t = new Date(0); t.setUTCFullYear(y, m, d == null ? 1 : d); return t.getTime(); }
function tlIsInt(n) { return typeof n === 'number' && Number.isInteger(n); }
function tlDaysIn(y, m1) { return Math.round((tlUTC(y, m1, 1) - tlUTC(y, m1 - 1, 1)) / TL_DAY); }

// Is this a well-formed date object? Returns '' or the problem.
function tlDateProblem(d) {
  if (!d || typeof d !== 'object') return 'no date';
  if ((d.type === 'year' || d.type === 'month' || d.type === 'day') && d.y == null) return 'it has no year yet';
  if (d.type === 'year') return tlIsInt(d.y) ? '' : 'the year is not a number';
  if (d.type === 'month') return !tlIsInt(d.y) ? 'the year is not a number' : !tlIsInt(d.m) || d.m < 1 || d.m > 12 ? 'the month must be 1 to 12' : '';
  if (d.type === 'day') {
    if (!tlIsInt(d.y)) return 'the year is not a number';
    if (!tlIsInt(d.m) || d.m < 1 || d.m > 12) return 'the month must be 1 to 12';
    return !tlIsInt(d.d) || d.d < 1 || d.d > tlDaysIn(d.y, d.m) ? 'there is no day ' + d.d + ' in that month' : '';
  }
  if (d.type === 'rel') {
    if (typeof d.anchor !== 'string' || !d.anchor) return 'no anchor event';
    if (!tlIsInt(d.n)) return 'the offset is not a whole number';
    return TL_UNITS.includes(d.unit) ? '' : 'the unit must be days, weeks, months or years';
  }
  return 'unknown date type';
}

// The span for a precision containing the instant t.
function tlSpanAt(t, prec) {
  const x = new Date(t), y = x.getUTCFullYear(), m = x.getUTCMonth();
  if (prec === 'year') return { s: tlUTC(y, 0, 1), e: tlUTC(y + 1, 0, 1) };
  if (prec === 'month') return { s: tlUTC(y, m, 1), e: tlUTC(y, m + 1, 1) };
  const s = Math.floor(t / TL_DAY) * TL_DAY;
  return { s, e: s + TL_DAY };
}

// How a date is written for people: "14 Jul 2017" for a day, "March 2018" for a month, "2016" for a year.
// An event with an end date reads "March 2022 – June 2022".
function tlFormat(r) {
  if (r.until != null && r.endS != null) return tlFormat({ s: r.s, prec: r.prec }) + ' – ' + tlFormat({ s: r.endS, prec: r.endPrec });
  const x = new Date(r.s), y = x.getUTCFullYear();
  if (r.prec === 'year') return String(y);
  if (r.prec === 'month') return TL_MONTHS[x.getUTCMonth()] + ' ' + y;
  return x.getUTCDate() + ' ' + TL_MONTHS[x.getUTCMonth()].slice(0, 3) + ' ' + y;
}

// Resolves events' dates, remembering each answer. Relative dates resolve their anchor first.
// update(event) and remove(id) forget only that event and the events that depend on it.
// resolve(id) is { placed: true, s, e, prec, how } or { placed: false, reason }.
class TlResolver {
  constructor(events) { this.by = new Map(); this.cache = new Map(); for (const ev of events || []) this.by.set(ev.id, ev); }
  update(ev) { this.forget(ev.id); this.by.set(ev.id, ev); }
  remove(id) { this.forget(id); this.by.delete(id); }
  forget(id) {   // the event and everything that is, directly or not, relative to it
    const todo = [id], seen = new Set();
    while (todo.length) {
      const cur = todo.pop();
      if (seen.has(cur)) continue;
      seen.add(cur); this.cache.delete(cur);
      for (const ev of this.by.values()) if (ev.date && ev.date.type === 'rel' && ev.date.anchor === cur) todo.push(ev.id);
    }
  }
  title(id) { const ev = this.by.get(id); return ev && ev.title ? ev.title : id; }
  // The chain of anchors from id, if it comes back to id: [id, b, c, id]. Otherwise null.
  cycle(id) {
    const chain = [id], seen = new Set([id]);
    let cur = this.by.get(id);
    while (cur && cur.date && cur.date.type === 'rel') {
      const next = cur.date.anchor;
      chain.push(next);
      if (next === id) return chain;
      if (seen.has(next)) return null;   // loops further along, not through this event
      seen.add(next); cur = this.by.get(next);
    }
    return null;
  }
  resolve(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const out = this.compute(id);
    this.cache.set(id, out);
    return out;
  }
  // An event's place, then its end date if it has one: { until, endS, endPrec } (until: where the end's own span
  // ends) widen it into a stretch of time. An end that is broken or before the start is left off and named in endIssue.
  // With no start date at all, an event with an end is placed at its end (onlyEnd).
  compute(id) {
    const ev = this.by.get(id);
    if (ev && !ev.date && ev.end) {
      const e = tlEndSpan(ev.end);
      if (!e.problem) return Object.assign(e.r, { onlyEnd: true, how: 'ends ' + tlFormat(e.r) + ' (no start date yet, so it is shown at its end)' });
    }
    const r = this.computeStart(id);
    if (!r.placed || !ev.end) return r;
    const e = tlEndSpan(ev.end);
    if (e.problem) { r.endIssue = 'the end date is left off: ' + e.problem; return r; }
    if (e.r.s < r.s) { r.endIssue = 'the end (' + tlFormat(e.r) + ') is before the start, so it is left off'; return r; }
    if (e.r.e <= r.e) return r;   // ends within the day, month or year it starts: nothing to stretch
    Object.assign(r, { until: Math.max(r.e, e.r.e), endS: e.r.s, endPrec: e.r.prec });
    r.how += ', until ' + tlFormat(e.r);
    return r;
  }
  computeStart(id) {
    const ev = this.by.get(id), no = (reason) => ({ placed: false, reason });
    if (!ev) return no('no such event');
    const d = ev.date, bad = tlDateProblem(d);
    if (bad) return no(bad);
    if (d.type !== 'rel') {
      const prec = d.type, s = prec === 'year' ? tlUTC(d.y, 0, 1) : prec === 'month' ? tlUTC(d.y, d.m - 1, 1) : tlUTC(d.y, d.m - 1, d.d);
      const r = Object.assign({ placed: true, prec }, tlSpanAt(s, prec));
      return Object.assign(r, { how: tlFormat(r) });
    }
    const cyc = this.cycle(id);
    if (cyc) return no('it is part of a cycle: ' + cyc.map((c) => '“' + this.title(c) + '”').join(' after '));
    if (!this.by.has(d.anchor)) return no('its anchor event “' + d.anchor + '” does not exist');
    const a = this.resolve(d.anchor);
    if (!a.placed) return no('its anchor “' + this.title(d.anchor) + '” is not placed');
    let prec, span;
    if (d.unit === 'months' || d.unit === 'years') {
      const x = new Date(a.s), y = x.getUTCFullYear(), m = x.getUTCMonth();
      prec = d.unit === 'months' ? 'month' : 'year';
      span = prec === 'month' ? tlSpanAt(tlUTC(y, m + d.n, 1), 'month') : tlSpanAt(tlUTC(y + d.n, 0, 1), 'year');
    } else {
      prec = a.prec;   // a day offset from a month-only anchor stays month precision
      span = tlSpanAt(a.s + d.n * (d.unit === 'weeks' ? 7 : 1) * TL_DAY, prec);
    }
    const r = Object.assign({ placed: true, prec }, span);
    const q = Math.abs(d.n) + ' ' + (Math.abs(d.n) === 1 ? d.unit.slice(0, -1) : d.unit) + (d.n < 0 ? ' before ' : ' after ');
    r.how = q + this.title(d.anchor) + ' (' + tlFormat(a) + '), so ' + tlFormat(r);
    return r;
  }
}

// The span of an end date (a year, a month or a day; never relative): { r } or { problem }.
function tlEndSpan(end) {
  const bad = !end || typeof end !== 'object' ? 'no date' : end.type === 'rel' ? 'an end date cannot be relative' : tlDateProblem(end);
  if (bad) return { problem: bad };
  const prec = end.type, s = prec === 'year' ? tlUTC(end.y, 0, 1) : prec === 'month' ? tlUTC(end.y, end.m - 1, 1) : tlUTC(end.y, end.m - 1, end.d);
  return { r: Object.assign({ placed: true, prec }, tlSpanAt(s, prec)) };
}
// Where an event's time ends: the end of its end date when it has one, else of its own span.
const tlUntil = (r) => (r.until != null ? r.until : r.e);
// Whether an end date can go with a start date, both as written in the boxes or saved. Gives '' or the problem.
// A relative start (whose place depends on other events) is checked by the timeline when it is drawn instead.
function tlEndProblem(start, end) {
  if (!end) return '';
  if (end.type === 'rel') return 'an end date cannot be relative';
  if (end.y == null) return 'the end needs a year';
  const bad = tlDateProblem(end);
  if (bad) return bad;
  if (!start || start.type === 'rel' || start.y == null || tlDateProblem(start)) return '';
  const a = new TlResolver([{ id: 's', date: start }]).resolve('s'), b = tlEndSpan(end).r;
  return b.s < a.s ? 'the end is before the start' : '';
}
// Events still going at an instant t: started before it and end after it (only events with an end date).
function tlOngoing(placed, t) { return placed.filter((x) => x.r.until != null && x.r.s < t && t < x.r.until); }

// Every event resolved and ordered: { placed: [{ ev, r }] by start, then precision, then title; unplaced: [{ ev, reason }] }.
function tlResolveAll(events) {
  const rs = new TlResolver(events), placed = [], unplaced = [];
  for (const ev of events) { const r = rs.resolve(ev.id); if (r.placed) placed.push({ ev, r }); else unplaced.push({ ev, reason: r.reason }); }
  placed.sort((a, b) => a.r.s - b.r.s || TL_RANK[a.r.prec] - TL_RANK[b.r.prec] || String(a.ev.title).localeCompare(String(b.ev.title), undefined, { numeric: true, sensitivity: 'base' }));
  return { placed, unplaced };
}

// A short stable id from a title that no existing id uses ("The bank robbery" -> "the-bank-robbery", then "-2").
function tlSlug(title, taken) {
  const base = String(title || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'event';
  const has = taken instanceof Set ? taken : new Set(taken || []);
  let id = base, i = 2;
  while (has.has(id)) id = base + '-' + i++;
  return id;
}

const tlStr = (v) => (typeof v === 'string' ? v : '');
const tlStrOrNull = (v) => (typeof v === 'string' && v ? v : null);
const tlIds = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x))] : []);

// What a fresh, empty _timeline.json holds.
function tlEmpty() {
  return { version: TL_VERSION, events: [], arcs: [], characters: [], locations: [], relationships: [], colors: { colorBy: 'char', items: {} }, view: { tab: 'main', orient: 'h', res: 'years', chars: [], arcs: [], arcSpacing: 'even' } };
}

// Reads the text of a _timeline.json. Gives { data, error, readOnly }.
// Anything missing is filled in; fields this version does not know are kept so a newer file is not damaged.
// error (not valid JSON, or not an object): data is null and the file must not be overwritten.
// readOnly: the file comes from a newer version of the plugin; show it, but do not write it.
function tlParse(text) {
  if (text == null || !String(text).trim()) return { data: tlEmpty(), error: '', readOnly: false };
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return { data: null, error: 'not valid JSON (' + e.message + ')', readOnly: false }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { data: null, error: 'not a JSON object', readOnly: false };
  const base = tlEmpty(), data = Object.assign({}, raw);
  data.version = tlIsInt(raw.version) ? raw.version : TL_VERSION;
  if (raw.kinds !== undefined) data.kinds = tlCleanKinds(raw.kinds);
  const ids = new Set();
  data.events = (Array.isArray(raw.events) ? raw.events : []).filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && e.id && !ids.has(e.id) && ids.add(e.id)).map((e) => Object.assign({}, e, {
    id: e.id, title: tlStr(e.title), date: e.date && typeof e.date === 'object' ? e.date : null, end: e.end && typeof e.end === 'object' && !Array.isArray(e.end) ? e.end : undefined, characters: tlIds(e.characters), location: tlStrOrNull(e.location), arcs: tlIds(e.arcs),
    summary: tlStr(e.summary), note: tlStrOrNull(e.note), chapter: tlStrOrNull(e.chapter),
  }));
  data.arcs = (Array.isArray(raw.arcs) ? raw.arcs : []).filter((a) => a && typeof a.id === 'string' && a.id).map((a) => Object.assign({}, a, { name: tlStr(a.name), order: tlIds(a.order), description: tlStr(a.description) }));
  for (const k of ['characters', 'locations']) data[k] = (Array.isArray(raw[k]) ? raw[k] : []).filter((c) => c && typeof c.id === 'string' && c.id).map((c) => Object.assign({}, c, { name: tlStr(c.name), note: tlStrOrNull(c.note) }));
  data.relationships = (Array.isArray(raw.relationships) ? raw.relationships : []).filter((r) => r && typeof r.a === 'string' && typeof r.b === 'string').map((r) => Object.assign({}, r, {
    phases: (Array.isArray(r.phases) ? r.phases : []).filter((p) => p && typeof p.from === 'string').map((p) => Object.assign({}, p, { kind: tlKindsOf(data).includes(p.kind) ? p.kind : 'other', label: tlStr(p.label) })),
  }));
  const col = raw.colors && typeof raw.colors === 'object' ? raw.colors : {};
  data.colors = Object.assign({}, col, { colorBy: TL_COLOR_BY.includes(col.colorBy) ? col.colorBy : base.colors.colorBy, items: col.items && typeof col.items === 'object' && !Array.isArray(col.items) ? col.items : {} });
  const vw = raw.view && typeof raw.view === 'object' ? raw.view : {};
  data.view = Object.assign({}, base.view, vw, { chars: tlIds(vw.chars), arcs: tlIds(vw.arcs) });
  return { data, error: '', readOnly: data.version > TL_VERSION };
}

// The writer's own kinds of relationship, kept in _timeline.json as kinds: [{ name, dashed }] (dashed: drawn as a broken
// line, like rival and enemy). They come after the built-in kinds in every list.
function tlCleanKinds(v) {
  const out = [], seen = new Set(TL_KINDS);
  for (const k of Array.isArray(v) ? v : []) {
    const name = k && typeof k.name === 'string' ? k.name.trim().slice(0, 40) : '';
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase()); out.push(Object.assign({}, k, { name, dashed: !!k.dashed }));
  }
  return out;
}
// Every kind a relationship in this project can be: the built-in ones, then the writer's own.
function tlKindsOf(data) { return TL_KINDS.concat(((data && data.kinds) || []).map((k) => k.name)); }
// Whether a kind is drawn as a broken line.
function tlIsDashed(data, kind) {
  if (TL_DASHED_KINDS.has(kind)) return true;
  const own = ((data && data.kinds) || []).find((k) => k.name === kind);
  return !!(own && own.dashed);
}
// Adds a kind of the writer's own; one already there (in any letter case) is used instead. Gives the kind's name, or '' if blank.
function tlAddKind(data, name, dashed) {
  const n = String(name || '').trim().slice(0, 40);
  if (!n) return '';
  const have = tlKindsOf(data).find((k) => k.toLowerCase() === n.toLowerCase());
  if (have) return have;
  data.kinds = (data.kinds || []).concat({ name: n, dashed: !!dashed });
  return n;
}

function tlKindOfSelect(data, sel) {
  if (sel.wrNew && sel.value === sel.wrNew.name) return tlAddKind(data, sel.wrNew.name, sel.wrNew.dashed);
  return sel.value;
}

// The text to write for a timeline: two-space JSON and a final newline, so a diff shows only what changed.
function tlSerialize(data) { return JSON.stringify(data, null, 2) + '\n'; }

// ---- Timeline layout and editing helpers (pure) ----
const TL_RES = ['years', 'months', 'weeks', 'days'];
const TL_MON3 = TL_MONTHS.map((m) => m.slice(0, 3));
const tlClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A length of time in words: "3 days", "5 weeks", "8 months", "2 years", with "about" when asked.
function tlHuman(days, fuzzy) {
  let t;
  if (days < 14) t = days + (days === 1 ? ' day' : ' days');
  else if (days < 70) t = Math.round(days / 7) + ' weeks';
  else if (days < 700) { const m = Math.round(days / 30.44); t = m + (m === 1 ? ' month' : ' months'); }
  else { const y = Math.round(days / 365); t = y + (y === 1 ? ' year' : ' years'); }
  return (fuzzy ? 'about ' : '') + t;
}

// The horizontal axis for a resolution. placed: tlResolveAll(...).placed. sel: the selected event's resolution, or null.
// Years and Months show the whole book (padded to whole years); Weeks and Days are centred on the selected event.
function tlScale(res, placed, sel, now) {
  let s, e, ppd;
  if (res === 'weeks' || res === 'days') {
    const c0 = sel || (placed[0] && placed[0].r), c = c0 ? (c0.s + c0.e) / 2 : (now == null ? Date.now() : now), half = res === 'weeks' ? 84 : 24;
    s = Math.floor(c / TL_DAY - half) * TL_DAY; e = s + half * 2 * TL_DAY; ppd = res === 'weeks' ? 8 : 30;
  } else {
    const t = now == null ? Date.now() : now;
    const lo = placed.length ? Math.min(...placed.map((p) => p.r.s)) : t, hi = placed.length ? Math.max(...placed.map((p) => tlUntil(p.r))) : t;
    s = tlUTC(new Date(lo).getUTCFullYear(), 0, 1); e = tlUTC(new Date(hi - 1).getUTCFullYear() + 1, 0, 1);
    ppd = res === 'months' ? 2.7 : 1;
  }
  return { s, e, ppd, W: Math.round((e - s) / TL_DAY * ppd), x: (t) => Math.round((t - s) / TL_DAY * ppd) };
}

// Tick marks for a scale: [{ t, left, label, major }]. weekStart: 0 Sunday, 1 Monday.
function tlTicks(sc, res, weekStart) {
  const out = [], push = (t, label, major) => out.push({ t, left: sc.x(t), label, major });
  const d0 = new Date(sc.s), ws = weekStart == null ? 1 : weekStart;
  if (res === 'years') {
    for (let y = d0.getUTCFullYear(); y <= new Date(sc.e).getUTCFullYear(); y++) for (let q = 0; q < 12; q += 3) { const t = tlUTC(y, q, 1); if (t >= sc.s && t <= sc.e) push(t, q === 0 ? String(y) : '', q === 0); }
  } else if (res === 'months') {
    let y = d0.getUTCFullYear(), m = d0.getUTCMonth();
    for (;;) { const t = tlUTC(y, m, 1); if (t > sc.e) break; if (t >= sc.s) push(t, m === 0 ? 'Jan ' + y : TL_MON3[m], m === 0); if (++m > 11) { m = 0; y++; } }
  } else if (res === 'weeks') {
    let t = Math.ceil(sc.s / TL_DAY) * TL_DAY;
    while (new Date(t).getUTCDay() !== ws) t += TL_DAY;
    for (; t <= sc.e; t += 7 * TL_DAY) { const d = new Date(t); push(t, d.getUTCDate() + ' ' + TL_MON3[d.getUTCMonth()], d.getUTCDate() <= 7); }
  } else {
    for (let t = Math.ceil(sc.s / TL_DAY) * TL_DAY; t < sc.e; t += TL_DAY) { const d = new Date(t), first = d.getUTCDate() === 1; push(t + TL_DAY / 2, first ? TL_MON3[d.getUTCMonth()] + ' 1' : String(d.getUTCDate()), first || d.getUTCDay() === ws); }
  }
  return out;
}

// Packs cards into lanes so none overlap: items sorted by left get .lane; returns the number of lanes.
// An item may carry its own width (a.w), as an event with an end date does for its bar.
function tlPack(items, w, gap) {
  const lanes = [];
  for (const a of items) { let i = 0; while (lanes[i] != null && lanes[i] > a.left - gap) i++; lanes[i] = a.left + Math.max(w, a.w || 0); a.lane = i; }
  return Math.max(1, lanes.length);
}

// Vertical Main: the height of the gap between two events grows with the log of the days between them.
function tlGapHeight(days) { return days < 1 ? 0 : Math.round(Math.min(120, 8 + 16 * Math.log(1 + days))); }

// True when the text is mostly Hebrew, so the horizontal axis runs right to left.
function tlIsRtl(texts) {
  let heb = 0, lat = 0;
  for (const ch of (texts || []).join(' ')) { if (/[֐-׿]/.test(ch)) heb++; else if (/[A-Za-z]/.test(ch)) lat++; }
  return heb > lat;
}

// A date of the given type, starting from where the event is now (r, its resolution) so switching type keeps the day or year.
// others: ids of the other events, for the anchor of a relative date.
function tlConvertDate(cur, r, type, others, now) {
  const t = new Date(r ? r.s : now == null ? Date.now() : now), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, d = t.getUTCDate();
  if (type === 'year') return { type, y };
  if (type === 'month') return { type, y, m };
  if (type === 'day') return { type, y, m, d };
  if (cur && cur.type === 'rel') return cur;
  return { type: 'rel', anchor: (others || [])[0] || '', n: 1, unit: 'weeks' };
}

// The date a new event starts with: the selected event's date at its own precision, else today.
function tlDefaultDate(r, now) {
  const t = new Date(r ? r.s : now == null ? Date.now() : now), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, d = t.getUTCDate();
  return r && r.prec === 'year' ? { type: 'year', y } : r && r.prec === 'month' ? { type: 'month', y, m } : { type: 'day', y, m, d };
}

// A date from the optional Day, Month and Year boxes of a wiki event ({ d, m, y }: whole numbers, or anything else for an
// empty box). All empty gives null (no date yet). Whatever is filled in is kept, so a date without a year is saved too;
// the timeline places it once it has a year.
function tlDateFromParts(p) {
  const v = (x) => (tlIsInt(x) ? x : null), d = v(p && p.d), m = v(p && p.m), y = v(p && p.y);
  if (d == null && m == null && y == null) return null;
  const type = d != null ? 'day' : m != null ? 'month' : 'year', out = { type };
  if (y != null) out.y = y;
  if (m != null && type !== 'year') out.m = m;
  if (d != null) out.d = d;
  return out;
}
// What is wrong with a date from the boxes, or ''. Without a year, the day only has to fit the month in some year (29 February is fine).
function tlPartsProblem(date) {
  if (!date) return '';
  return tlDateProblem(date.y == null ? Object.assign({}, date, { y: 2000 }) : date);
}
// The other way: the boxes for a date ({ d, m, y }, null for empty), or null for a relative date (the boxes cannot show it).
function tlPartsOfDate(date) {
  if (!date || typeof date !== 'object') return { d: null, m: null, y: null };
  if (date.type === 'rel') return null;
  const v = (x) => (tlIsInt(x) ? x : null);
  return { d: date.type === 'day' ? v(date.d) : null, m: date.type === 'day' || date.type === 'month' ? v(date.m) : null, y: v(date.y) };
}

function tlAddEvent(data, o) {
  const ev = { id: tlSlug(o.title, data.events.map((e) => e.id)), title: o.title, date: o.date, characters: [], location: null, arcs: [], summary: '', note: null, chapter: null };
  data.events.push(ev);
  return ev;
}

// Removes an event, and it from arc orders and relationship phases. Returns what tlRestoreEvent needs to put it back.
function tlDeleteEvent(data, id) {
  const index = data.events.findIndex((e) => e.id === id);
  if (index < 0) return null;
  const rec = { ev: data.events[index], index, orders: [], phases: [], dependents: data.events.filter((e) => e.date && e.date.type === 'rel' && e.date.anchor === id).length };
  data.events.splice(index, 1);
  for (const a of data.arcs) { const i = a.order.indexOf(id); if (i >= 0) { a.order.splice(i, 1); rec.orders.push({ arc: a.id, index: i }); } }
  for (const r of data.relationships) for (let i = r.phases.length - 1; i >= 0; i--) if (r.phases[i].from === id) { rec.phases.push({ a: r.a, b: r.b, index: i, phase: r.phases[i] }); r.phases.splice(i, 1); }
  return rec;
}
function tlRestoreEvent(data, rec) {
  if (!rec || data.events.some((e) => e.id === rec.ev.id)) return false;
  data.events.splice(Math.min(rec.index, data.events.length), 0, rec.ev);
  for (const o of rec.orders) { const a = data.arcs.find((x) => x.id === o.arc); if (a && !a.order.includes(rec.ev.id)) a.order.splice(Math.min(o.index, a.order.length), 0, rec.ev.id); }
  for (const p of rec.phases.slice().reverse()) { const r = data.relationships.find((x) => x.a === p.a && x.b === p.b); if (r) r.phases.splice(Math.min(p.index, r.phases.length), 0, p.phase); }
  return true;
}

// ---- Timeline and the wiki: note names, and following renamed or deleted files ----
// A file name for an event's note: the title without the characters a file name or a [[link]] cannot hold.
function tlNoteName(title) {
  const n = String(title == null ? '' : title).replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').trim();
  return n || 'Untitled event';
}
const tlBase = (path) => String(path).split('/').pop().replace(/\.md$/i, '');
// Every place the data keeps a vault path: [{ o, k }] (the object and its key).
function tlPathSlots(data) {
  const out = [];
  for (const e of data.events) { if (e.note) out.push({ o: e, k: 'note', ev: true }); if (e.chapter) out.push({ o: e, k: 'chapter' }); }
  for (const l of ['characters', 'locations']) for (const c of data[l]) if (c.note) out.push({ o: c, k: 'note', ent: true });
  return out;
}
// A file or folder was renamed or moved: paths follow it. A note that got a new name gives its new name to its event
// (or person or location), unless that name already is the title. Returns true when anything changed.
function tlRemapPath(data, from, to, isFile) {
  let changed = false;
  const renamed = isFile && tlBase(from) !== tlBase(to);
  for (const { o, k, ev, ent } of tlPathSlots(data)) {
    const p = o[k];
    if (p !== from && !p.startsWith(from + '/')) continue;
    o[k] = to + p.slice(from.length); changed = true;
    if (renamed && p === from && ev && tlNoteName(o.title) !== tlBase(to)) o.title = tlBase(to);
    if (renamed && p === from && ent && o.name === tlBase(from)) o.name = tlBase(to);
  }
  return changed;
}
// A file or folder was deleted: events, people and locations that pointed at it keep going, with no note or chapter.
function tlForgetPath(data, path) {
  let changed = false;
  for (const { o, k } of tlPathSlots(data)) if (o[k] === path || o[k].startsWith(path + '/')) { o[k] = null; changed = true; }
  return changed;
}
// The chapters events are linked to: Map of path to event id (the first event wins).
function tlChapterLinks(data) {
  const m = new Map();
  for (const e of data.events) if (e.chapter && !m.has(e.chapter)) m.set(e.chapter, e.id);
  return m;
}

// ---- Timeline: characters and arcs ----
// The ten story colors (the pane itself always follows the theme). A character, arc or location with no color of its own
// takes one by its place in its list.
const TL_PALETTE = [['Amber', '#e0a04f'], ['Blue', '#6aa6e8'], ['Purple', '#b08ae0'], ['Green', '#5fbf7f'], ['Coral', '#e07a78'], ['Teal', '#4fc1c0'], ['Pink', '#e58ac0'], ['Olive', '#c2b84f'], ['Sand', '#c9a27a'], ['Grey', '#a3abb6']];
const TL_KIND_LIST = { char: 'characters', arc: 'arcs', location: 'locations' };
function tlColorOf(data, kind, id) {
  const own = data.colors && data.colors.items && data.colors.items[kind + ':' + id];
  if (typeof own === 'string' && /^#[0-9a-f]{3,8}$/i.test(own)) return own;
  const i = (data[TL_KIND_LIST[kind]] || []).findIndex((x) => x.id === id);
  return TL_PALETTE[(i < 0 ? 0 : i) % TL_PALETTE.length][1];
}
// Where an event sits on a scale: the middle of a day, the start of a month or year.
function tlTrackX(r, sc) {
  return r.prec === 'day' ? tlClamp(Math.round((sc.x(r.s) + sc.x(r.e)) / 2), 0, sc.W) : tlClamp(sc.x(r.s), 0, sc.W);
}
// Tick kind for a stretch of days.
const tlTickMode = (days) => (days > 700 ? 'years' : days > 80 ? 'months' : 'weeks');
// A scale fitted to some spans, with a little room either side: several arcs on one axis.
function tlSpanFit(rs) {
  let s = Math.min(...rs.map((r) => r.s)), e = Math.max(...rs.map((r) => tlUntil(r)));
  const span = e - s; s -= span * 0.06 + 20 * TL_DAY; e += span * 0.06 + 20 * TL_DAY;
  const days = (e - s) / TL_DAY, W = Math.max(960, Math.round(days * 1.6)), ppd = W / days;
  return { s, e, ppd, W, days, x: (t) => Math.round((t - s) / TL_DAY * ppd) };
}
// An arc's events in beat order: those in the arc's own order first, then the rest by time. placed: tlResolveAll's list.
function tlArcBeats(data, arcId, placed) {
  const arc = data.arcs.find((a) => a.id === arcId);
  if (!arc) return [];
  const mine = placed.filter((x) => x.ev.arcs.includes(arcId)), pos = new Map((arc.order || []).map((id, i) => [id, i]));
  return mine.filter((x) => pos.has(x.ev.id)).sort((a, b) => pos.get(a.ev.id) - pos.get(b.ev.id)).concat(mine.filter((x) => !pos.has(x.ev.id)));
}
// One arc's beats along an axis: 'even' spaces them evenly, 'scale' by their dates. rs: the beats' spans in beat order.
function tlArcFit(rs, spacing) {
  const n = rs.length;
  if (spacing !== 'scale' || n < 2) {
    const W = Math.max(720, n * 200), pad = 100, step = (W - 2 * pad) / Math.max(1, n - 1);
    return { W, xs: rs.map((_, i) => (n === 1 ? Math.round(W / 2) : Math.round(pad + i * step))), sc: null };
  }
  let s = Math.min(...rs.map((r) => r.s)), e = Math.max(...rs.map((r) => tlUntil(r)));
  const span = e - s; s -= span * 0.08 + 20 * TL_DAY; e += span * 0.08 + 20 * TL_DAY;
  const days = (e - s) / TL_DAY, W = 960, ppd = W / days, sc = { s, e, ppd, W, days, x: (t) => Math.round((t - s) / TL_DAY * ppd) };
  return { W, xs: rs.map((r) => tlTrackX(r, sc)), sc };
}
// The characters to show first: up to n of those with the most events.
function tlDefaultTracks(data, n) {
  const count = new Map(data.characters.map((c) => [c.id, 0]));
  for (const e of data.events) for (const id of e.characters) if (count.has(id)) count.set(id, count.get(id) + 1);
  return data.characters.filter((c) => count.get(c.id) > 0).sort((a, b) => count.get(b.id) - count.get(a.id)).slice(0, n).map((c) => c.id);
}
// The arc to show first: the one with the most events.
function tlDefaultArc(data) {
  const n = (a) => data.events.filter((e) => e.arcs.includes(a.id)).length;
  const best = data.arcs.slice().sort((a, b) => n(b) - n(a))[0];
  return best && n(best) ? best.id : (data.arcs[0] && data.arcs[0].id) || null;
}

// ---- Timeline: event colors and the calendar ----
const tlHex = (v) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : null);
// The color an event is drawn in, by the "Color events by" choice; null means the theme accent.
function tlEventColor(data, ev) {
  const by = data.colors && data.colors.colorBy;
  if (by === 'char') return ev.characters.length ? tlColorOf(data, 'char', ev.characters[0]) : null;
  if (by === 'arc') return ev.arcs.length ? tlColorOf(data, 'arc', ev.arcs[0]) : null;
  if (by === 'location') return ev.location ? tlColorOf(data, 'location', ev.location) : null;
  if (by === 'own') return tlHex(data.colors.items && data.colors.items['event:' + ev.id]);
  return null;
}
// The small dots on a card for the others beyond the first (the first sets the card's color): [{ color, name }].
function tlEventDots(data, ev) {
  const by = data.colors && data.colors.colorBy;
  if (by === 'char') return ev.characters.slice(1).map((id) => { const x = data.characters.find((c) => c.id === id); return { color: tlColorOf(data, 'char', id), name: x && x.name ? x.name : id }; });
  if (by === 'arc') return ev.arcs.slice(1).map((id) => { const x = data.arcs.find((a) => a.id === id); return { color: tlColorOf(data, 'arc', id), name: x && x.name ? x.name : id }; });
  return [];
}
const TL_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const tlMonthKey = (t) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
// The Calendar tab is offered only when some event has a full date.
const tlHasFullDates = (placed) => placed.some((x) => x.r.prec === 'day');
// The months that have an event with a day or a month, as sorted keys (year * 12 + month).
function tlCalKeys(placed) {
  return [...new Set(placed.filter((x) => x.r.prec === 'day' || x.r.prec === 'month').map((x) => tlMonthKey(x.r.s)))].sort((a, b) => a - b);
}
// One month of the calendar. ws: 0 Sunday, 1 Monday. cells hold null (outside the month) or { day, t, items }.
function tlCalMonth(placed, key, ws) {
  const cy = Math.floor(key / 12), cm = key % 12, w = ws === 0 ? 0 : 1;
  const lead = (new Date(tlUTC(cy, cm, 1)).getUTCDay() - w + 7) % 7, dim = new Date(tlUTC(cy, cm + 1, 0)).getUTCDate();
  const byDay = new Map();
  for (const x of placed) if (x.r.prec === 'day') { if (!byDay.has(x.r.s)) byDay.set(x.r.s, []); byDay.get(x.r.s).push(x); }
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= dim; d++) { const t = tlUTC(cy, cm, d); cells.push({ day: d, t, items: byDay.get(t) || [] }); }
  while (cells.length % 7) cells.push(null);
  return {
    year: cy, month: cm, title: TL_MONTHS[cm] + ' ' + cy,
    dows: Array.from({ length: 7 }, (_, i) => TL_DOW[(i + w) % 7]),
    cells,
    monthOnly: placed.filter((x) => x.r.prec === 'month' && tlMonthKey(x.r.s) === key),
    yearOnly: placed.filter((x) => x.r.prec === 'year' && new Date(x.r.s).getUTCFullYear() === cy)
  };
}

// ---- Timeline: relationships ----
// A relationship joins two characters and has phases; a phase starts at an event and lasts until the next phase starts.
// "Now" is a point in the story, an event: the phase in force there is the latest one that started at or before it.
const TL_DASHED_KINDS = new Set(['rival', 'enemy']);
// The edges to draw as of event number asOf in time order (order: event ids in time order): [{ a, b, kind, label, dashed, changed, prev, from }].
// changed: this phase starts at that very event. prev: the phase it replaced, if any.
// A phase whose from is '' was set by hand on a character's wiki page: it holds from the start of the story, before any event.
const TL_START = '';
const tlPhaseAt = (p, idx) => (p.from === TL_START ? -1 : idx.get(p.from));
function tlRelEdges(data, order, asOf) {
  const idx = new Map(order.map((id, i) => [id, i])), known = new Set(data.characters.map((c) => c.id)), out = [];
  for (const r of data.relationships) {
    if (!known.has(r.a) || !known.has(r.b) || r.a === r.b) continue;
    const act = r.phases.map((p) => ({ p, i: tlPhaseAt(p, idx) })).filter((x) => x.i != null && x.i <= asOf).sort((x, y) => x.i - y.i);
    if (!act.length) continue;
    const cur = act[act.length - 1];
    out.push({ a: r.a, b: r.b, kind: cur.p.kind, label: cur.p.label || cur.p.kind, dashed: tlIsDashed(data, cur.p.kind), changed: cur.i === asOf, prev: act.length > 1 ? act[act.length - 2].p : null, from: cur.p.from });
  }
  return out;
}
// The short list under the graph: what turns at this event.
function tlRelChanges(data, edges) {
  const nm = (id) => { const c = data.characters.find((x) => x.id === id); return c && c.name ? c.name : id; };
  return edges.filter((e) => e.changed).map((e) => nm(e.a) + ' and ' + nm(e.b) + ': ' + (e.prev ? (e.prev.label || e.prev.kind) + ' → ' + e.label : 'now ' + e.label));
}
// Fixed positions for n characters on an ellipse inside w by h, starting at the top and going clockwise, so nodes never move.
function tlCirclePos(n, w, h, margin) {
  const cx = w / 2, cy = h / 2, rx = w / 2 - margin, ry = h / 2 - margin;
  return Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n); return { x: Math.round(cx + rx * Math.cos(a)), y: Math.round(cy + ry * Math.sin(a)) }; });
}
// Starts a phase at an event for a pair (either order); one that already starts at that event is changed instead.
function tlAddPhase(data, a, b, from, kind, label) {
  let r = data.relationships.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (!r) { r = { a, b, phases: [] }; data.relationships.push(r); }
  const k = tlKindsOf(data).includes(kind) ? kind : 'other', cur = r.phases.find((p) => p.from === from);
  if (cur) { cur.kind = k; cur.label = String(label || ''); } else r.phases.push({ from, kind: k, label: String(label || '') });
  return r;
}
// Takes away the phase that starts at an event; a pair left with no phase is dropped.
function tlRemovePhase(data, a, b, from) {
  const r = data.relationships.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (!r) return false;
  const n = r.phases.length; r.phases = r.phases.filter((p) => p.from !== from);
  if (!r.phases.length) data.relationships = data.relationships.filter((x) => x !== r);
  return r.phases.length !== n;
}
// The phases that start at an event: [{ rel, phase }].
function tlPhasesAt(data, evId) {
  const out = [];
  for (const rel of data.relationships) for (const phase of rel.phases) if (phase.from === evId) out.push({ rel, phase });
  return out;
}

// ---- Relationships on a character's wiki page ----
// The timeline character a wiki note stands for: the one linked to the note, else one with no note yet named like it
// (names: the note's name and aliases). Gives the id, or null.
function tlCharOfNote(data, path, names) {
  const byNote = data.characters.find((c) => c.note === path);
  if (byNote) return byNote.id;
  const keys = new Set((names || []).map((n) => String(n).trim().toLowerCase()).filter(Boolean));
  const byName = data.characters.find((c) => !c.note && c.name && keys.has(String(c.name).trim().toLowerCase()));
  return byName ? byName.id : null;
}
// Makes sure a wiki character is on the timeline's list of characters (linking a same-named one that has no note yet). Gives the id.
function tlEnsureChar(data, name, path) {
  const id = tlCharOfNote(data, path, [name]);
  if (id) { const c = data.characters.find((x) => x.id === id); if (!c.note && path) c.note = path; return id; }
  const nid = tlSlug(name, data.characters.map((c) => c.id));
  data.characters.push({ id: nid, name: String(name || nid), note: path || null });
  return nid;
}
// One character's relationships as they stand at the end of the story, by the other character's name:
// [{ other, kind, label, dashed, start, steps: [{ from, kind, label }] }]. order: event ids in time order.
// start: the phase set by hand that holds from the start, or null. steps: every phase in story order.
function tlCharRels(data, id, order) {
  const idx = new Map(order.map((x, i) => [x, i])), byId = new Map(data.characters.map((c) => [c.id, c])), out = [];
  for (const r of data.relationships) {
    if (r.a === r.b || (r.a !== id && r.b !== id)) continue;
    const other = r.a === id ? r.b : r.a;
    if (!byId.has(other)) continue;
    const steps = r.phases.map((p) => ({ p, i: tlPhaseAt(p, idx) })).filter((x) => x.i != null).sort((x, y) => x.i - y.i).map((x) => x.p);
    if (!steps.length) continue;
    const cur = steps[steps.length - 1];
    out.push({ other, kind: cur.kind, label: cur.label || cur.kind, dashed: tlIsDashed(data, cur.kind), start: r.phases.find((p) => p.from === TL_START) || null, steps: steps.map((p) => ({ from: p.from, kind: p.kind, label: p.label || p.kind, own: p.label || '' })) });
  }
  const nm = (x) => String((byId.get(x.other) || {}).name || x.other);
  return out.sort((x, y) => nm(x).localeCompare(nm(y)));
}
// When a phase starts, in words, for the list on a character page: i is its place among the tie's phases.
function tlStepWhen(from, i, evTitle) {
  if (from === TL_START) return 'from the start';
  return (i ? 'at “' : 'from “') + evTitle(from) + '”';
}
// ---- Relationship graphs you can play with ----
// One step of a small force layout, like Obsidian's graph: linked nodes pull towards a set distance, all nodes push each
// other apart, and a light pull keeps them near the middle (the anchor, if any, firmly in it). Nodes with fixed set
// (being dragged) stay put. Moves nodes inside the box and gives the motion left, to know when it has settled.
// nodes: [{ x, y, vx, vy, fixed }]; links: [[i, j]]; o: { w, h, margin, len, anchor }.
function tlForceStep(nodes, links, o) {
  const n = nodes.length, fx = new Array(n).fill(0), fy = new Array(n).fill(0), len = o.len || 90, m = o.margin || 30;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y, d2 = dx * dx + dy * dy;
    if (d2 < 0.01) { dx = (i % 2 ? 1 : -1) * 0.5; dy = 0.5; d2 = 0.5; }   // two nodes on the same spot: nudge them apart
    const d = Math.sqrt(d2), f = 2200 / Math.max(d2, 100);
    fx[i] -= (dx / d) * f; fy[i] -= (dy / d) * f; fx[j] += (dx / d) * f; fy[j] += (dy / d) * f;
  }
  for (const [i, j] of links) {
    const dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y, d = Math.max(1, Math.hypot(dx, dy)), f = (d - len) * 0.03;
    fx[i] += (dx / d) * f; fy[i] += (dy / d) * f; fx[j] -= (dx / d) * f; fy[j] -= (dy / d) * f;
  }
  let moving = 0;
  nodes.forEach((nd, i) => {
    if (nd.fixed) { nd.vx = 0; nd.vy = 0; return; }
    const g = i === o.anchor ? 0.06 : 0.006;
    fx[i] += (o.w / 2 - nd.x) * g; fy[i] += (o.h / 2 - nd.y) * g;
    nd.vx = ((nd.vx || 0) + fx[i]) * 0.8; nd.vy = ((nd.vy || 0) + fy[i]) * 0.8;
    const sp = Math.hypot(nd.vx, nd.vy); if (sp > 12) { nd.vx *= 12 / sp; nd.vy *= 12 / sp; }
    nd.x = tlClamp(nd.x + nd.vx, m, o.w - m); nd.y = tlClamp(nd.y + nd.vy, m, o.h - m);
    moving += Math.abs(nd.vx) + Math.abs(nd.vy);
  });
  return moving;
}
// Makes a drawn relationship graph playable: drag a circle and the others follow and settle, as in Obsidian's graph.
// A press that doesn't move is a click (onTap). nodes: [{ x, y, r, g, ring, dot, text }] with g the circle's <g>;
// edges: [{ a, b, line, text, t }] with a and b node indexes and t where along the line its label sits (default the middle). o: { w, h, margin, len, anchor, auto (settle at once), onTap(i), onMove() after each step }.
// A character's name under a circle in a graph: whole unless very long, then cut with an ellipsis.
function tlShortName(name, max) {
  const s = String(name).trim(), n = max || 24;
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}
// Where to centre a name of width tw under a circle at x, so the whole name stays inside a graph w wide.
function tlLabelX(x, tw, w) {
  const half = (tw || 0) / 2 + 4;
  return half * 2 >= w ? w / 2 : tlClamp(x, half, w - half);
}
function tlPlayGraph(svg, nodes, edges, o) {
  const links = edges.map((e) => [e.a, e.b]), win = svg.ownerDocument.defaultView;
  const place = () => {
    for (const [i, nd] of nodes.entries()) {
      for (const c of [nd.ring, nd.dot]) { c.setAttribute('cx', String(Math.round(nd.x))); c.setAttribute('cy', String(Math.round(nd.y))); }
      // the name goes above a circle in the top half and below one in the bottom half, away from the lines to the middle
      if (nd.up == null || (nd.up && nd.y > o.h / 2 + 8) || (!nd.up && nd.y < o.h / 2 - 8)) nd.up = i !== o.anchor && nd.y < o.h / 2;
      const ty = nd.up ? nd.y - nd.r - 8 : nd.y + nd.r + 15;
      if (!nd.tw) { try { nd.tw = nd.text.getBBox().width; } catch { nd.tw = 0; } }
      const tx = tlLabelX(nd.x, nd.tw, o.w);   // a long name near the edge slides inwards rather than running off the graph
      nd.text.setAttribute('x', String(Math.round(tx))); nd.text.setAttribute('y', String(Math.round(ty)));
      if (nd.bg) {   // a backing behind the name, so a line passing under it doesn't show between the words
        nd.bg.setAttribute('x', String(Math.round(tx - nd.tw / 2 - 3))); nd.bg.setAttribute('y', String(Math.round(ty - 11))); nd.bg.setAttribute('width', String(Math.round(nd.tw + 6))); nd.bg.setAttribute('height', '15');
      }
    }
    for (const e of edges) {
      const P = nodes[e.a], Q = nodes[e.b];
      e.line.setAttribute('x1', String(Math.round(P.x))); e.line.setAttribute('y1', String(Math.round(P.y)));
      e.line.setAttribute('x2', String(Math.round(Q.x))); e.line.setAttribute('y2', String(Math.round(Q.y)));
      if (e.text) { const t = e.t || 0.5; e.text.setAttribute('x', String(Math.round(P.x + (Q.x - P.x) * t))); e.text.setAttribute('y', String(Math.round(P.y + (Q.y - P.y) * t) + 4)); }
    }
  };
  const still = win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, frames = 0, drag = null;
  const tick = () => {
    raf = 0;
    if (!svg.isConnected) return;
    const left = tlForceStep(nodes, links, o); place(); frames++; if (o.onMove) o.onMove();
    if (drag || (left > 0.05 * nodes.length && frames < 400)) raf = win.requestAnimationFrame(tick);
  };
  const run = () => {
    frames = 0;
    if (still && !drag) { for (let i = 0; i < 300; i++) if (tlForceStep(nodes, links, o) < 0.01) break; place(); if (o.onMove) o.onMove(); return; }
    if (!raf) raf = win.requestAnimationFrame(tick);
  };
  const at = (e) => { const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const ctm = svg.getScreenCTM(); return ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 }; };
  nodes.forEach((nd, i) => {
    nd.g.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); nd.g.setPointerCapture(e.pointerId);
      const p = at(e); drag = { i, sx: p.x, sy: p.y, ox: nd.x, oy: nd.y, moved: false }; nd.fixed = true; nd.g.classList.add('is-drag');
    });
    nd.g.addEventListener('pointermove', (e) => {
      if (!drag || drag.i !== i) return;
      const p = at(e), dx = p.x - drag.sx, dy = p.y - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      if (!drag.moved) { drag.moved = true; run(); }
      nd.x = tlClamp(drag.ox + dx, o.margin || 30, o.w - (o.margin || 30)); nd.y = tlClamp(drag.oy + dy, o.margin || 30, o.h - (o.margin || 30));
      if (still) { place(); if (o.onMove) o.onMove(); }
    });
    const up = (e, cancel) => {
      if (!drag || drag.i !== i) return;
      const moved = drag.moved; drag = null; nd.fixed = false; nd.g.classList.remove('is-drag');
      if (nd.g.hasPointerCapture(e.pointerId)) nd.g.releasePointerCapture(e.pointerId);
      if (moved) run(); else if (!cancel && o.onTap) o.onTap(i);
    };
    nd.g.addEventListener('pointerup', (e) => up(e, false));
    nd.g.addEventListener('pointercancel', (e) => up(e, true));
  });
  place();
  if (o.auto) run();
  return { place, run };
}
// Where the other characters sit around the one in the middle: n points on a circle, starting at the top, going clockwise.
// With an even number, the circle is turned half a step so that no one sits straight below the middle, over its name.
function tlStarPos(n, w, h, margin) {
  if (n === 1) return [{ x: Math.round(w / 2), y: margin }];
  const cx = w / 2, cy = h / 2, rx = w / 2 - margin, ry = h / 2 - margin, turn = n % 2 ? 0 : Math.PI / n;
  return Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + turn + (2 * Math.PI * i) / n; return { x: Math.round(cx + rx * Math.cos(a)), y: Math.round(cy + ry * Math.sin(a)) }; });
}

module.exports = { TL_COLOR_BY, TL_DASHED_KINDS, TL_DAY, TL_DOW, TL_FILE, TL_KINDS, TL_KIND_LIST, TL_MON3, TL_MONTHS, TL_PALETTE, TL_RANK, TL_RES, TL_START, TL_UNITS, TL_VERSION, TlResolver, tlAddEvent, tlAddKind, tlAddPhase, tlArcBeats, tlArcFit, tlBase, tlCalKeys, tlCalMonth, tlChapterLinks, tlCharOfNote, tlCharRels, tlCirclePos, tlClamp, tlCleanKinds, tlColorOf, tlConvertDate, tlDateFromParts, tlDateProblem, tlDaysIn, tlDefaultArc, tlDefaultDate, tlDefaultTracks, tlDeleteEvent, tlEmpty, tlEndProblem, tlEndSpan, tlEnsureChar, tlEventColor, tlEventDots, tlForceStep, tlForgetPath, tlFormat, tlGapHeight, tlHasFullDates, tlHex, tlHuman, tlIds, tlIsDashed, tlIsInt, tlIsRtl, tlKindOfSelect, tlKindsOf, tlLabelX, tlMonthKey, tlNoteName, tlOngoing, tlPack, tlParse, tlPartsOfDate, tlPartsProblem, tlPathSlots, tlPhaseAt, tlPhasesAt, tlPlayGraph, tlRelChanges, tlRelEdges, tlRemapPath, tlRemovePhase, tlResolveAll, tlRestoreEvent, tlScale, tlSerialize, tlShortName, tlSlug, tlSpanAt, tlSpanFit, tlStarPos, tlStepWhen, tlStr, tlStrOrNull, tlTickMode, tlTicks, tlTrackX, tlUTC, tlUntil };
