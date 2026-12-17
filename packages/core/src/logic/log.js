'use strict';
// Writing log: words and minutes per day, kept in a plain markdown table. One file per project
// (_writing-log.md in the project folder), or "Writing Log.md" for notes outside any project.
// ---------------------------------------------------------------------------------------------
// Moved out of src/plugin.js unchanged (phase 3 of the shared core split).

const LOG_FILES = '## By chapter';
// Per-chapter words and minutes live in a second table at the end of the log file; the day table above it is unchanged.
function parseLogFiles(text) {
  const files = new Map();
  const i = String(text).indexOf('\n' + LOG_FILES);
  if (i < 0) return files;
  for (const ln of String(text).slice(i).split('\n')) {
    const m = /^\|\s*(.+?)\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(-?\d+)\s*\|\s*(-?[\d.]+)\s*\|\s*$/.exec(ln);
    if (m) files.set(m[2] + '\t' + m[1], { words: parseInt(m[3], 10), mins: parseFloat(m[4]) });
  }
  return files;
}
function parseLog(text) {
  const rows = new Map();
  const cut = String(text).indexOf('\n' + LOG_FILES);
  if (cut >= 0) text = String(text).slice(0, cut);
  for (const ln of String(text).split('\n')) {
    const m = /^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(-?\d+)\s*\|\s*(-?[\d.]+)\s*\|(?:\s*(\d+)\s*\|\s*(\d+)\s*\|)?/.exec(ln);
    if (!m) continue;
    const words = parseInt(m[2], 10);
    rows.set(m[1], { words, mins: parseFloat(m[3]), added: m[4] !== undefined ? parseInt(m[4], 10) : Math.max(words, 0), deleted: m[5] !== undefined ? parseInt(m[5], 10) : Math.max(-words, 0) });
  }
  return rows;
}
function serializeLog(rows, files) {
  const dates = [...rows.keys()].sort().reverse();
  const body = dates.map((d) => { const r = rows.get(d); return '| ' + d + ' | ' + r.words + ' | ' + r.mins + ' | ' + r.added + ' | ' + r.deleted + ' |'; });
  return '---\ntype: writing-log\n---\n\n# Writing log\n\nWords (net), minutes of active writing, and words added and deleted per day. Kept up to date by Writer’s Den.\n\n| Date | Words | Minutes | Added | Deleted |\n|---|---|---|---|---|\n' + body.join('\n') + '\n' + chapterSection(files);
}
function chapterSection(files) {
  if (!files || !files.size) return '';
  const keys = [...files.keys()].sort().reverse();
  const body = keys.map((k) => { const [d, n] = k.split('\t'); const r = files.get(k); return '| ' + n + ' | ' + d + ' | ' + r.words + ' | ' + r.mins + ' |'; });
  return '\n' + LOG_FILES + '\n\nWords (net) and minutes per chapter per day.\n\n| Chapter | Date | Words | Minutes |\n|---|---|---|---|\n' + body.join('\n') + '\n';
}
function dateAdd(str, n) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d + n).toLocaleDateString('en-CA');
}


function mondayOf(str) {
  const [y, m, d] = str.split('-').map(Number);
  return dateAdd(str, -((new Date(y, m - 1, d).getDay() + 6) % 7));
}
function bucketOf(date, period) {
  if (period === 'day') return date;
  if (period === 'week') return mondayOf(date);
  if (period === 'month') return date.slice(0, 7);
  return date.slice(0, 4);
}
function bucketsFor(period, today) {
  const out = [];
  if (period === 'day') for (let i = 29; i >= 0; i--) out.push(dateAdd(today, -i));
  else if (period === 'week') { const m = mondayOf(today); for (let i = 11; i >= 0; i--) out.push(dateAdd(m, -7 * i)); }
  else if (period === 'month') { const [y, mo] = today.split('-').map(Number); for (let i = 11; i >= 0; i--) out.push(new Date(y, mo - 1 - i, 1).toLocaleDateString('en-CA').slice(0, 7)); }
  else { const y = +today.slice(0, 4); for (let i = 4; i >= 0; i--) out.push(String(y - i)); }
  return out;
}
function bucketStart(b) { return b.length === 4 ? b + '-01-01' : b.length === 7 ? b + '-01' : b; }

module.exports = { LOG_FILES, parseLogFiles, parseLog, serializeLog, chapterSection, dateAdd, mondayOf, bucketOf, bucketsFor, bucketStart };
