'use strict';
// Writing direction, for any language. Nothing here knows one language from another: a letter belongs to a script, and a
// script runs left to right (Latin, Greek, Cyrillic, ...) or right to left (Hebrew, Arabic, Syriac, Thaana, N'Ko, ...).
// A project can also say its direction itself: `text-direction: auto | ltr | rtl` in _project.md. Projects made before that
// property have `direction` and `language`, written by the New Project window; `direction` only settles a tie for them.
const RTL_SCRIPTS = ['Hebrew', 'Arabic', 'Syriac', 'Thaana', 'Nko', 'Samaritan', 'Mandaic', 'Adlam', 'Hanifi_Rohingya'];
const RTL_CH = new RegExp('(?=\\p{L})[' + RTL_SCRIPTS.map((s) => '\\p{Script=' + s + '}').join('') + ']', 'u');
const LETTER = /\p{L}/u;
const DIR_PROP = 'text-direction';

// The direction of the first letter in a text: 'rtl', 'ltr', or '' when it has no letters (digits and punctuation say nothing).
function firstDir(text) {
  const m = LETTER.exec(String(text == null ? '' : text));
  return m ? (RTL_CH.test(m[0]) ? 'rtl' : 'ltr') : '';
}
// Whether most letters of a text run right to left. Used for a whole paragraph in a book, where one foreign word at the
// start must not turn the paragraph round.
function mostlyRtl(text) {
  let r = 0, l = 0;
  for (const ch of String(text == null ? '' : text)) { if (!LETTER.test(ch)) continue; if (RTL_CH.test(ch)) r++; else l++; }
  return r > l;
}
// What a project asks for: 'ltr', 'rtl', or 'auto'.
function dirMode(fm) {
  const v = String((fm && fm[DIR_PROP]) || '').trim().toLowerCase();
  return v === 'ltr' || v === 'rtl' ? v : 'auto';
}
// The direction of a project's screens. fm: the properties of _project.md; name: the project's name; names: its files and
// folders. Each name has one vote, by its first letter; a tie goes to the older `direction` property, then the project's name.
function projectDir(fm, name, names) {
  const mode = dirMode(fm);
  if (mode !== 'auto') return mode;
  let r = 0, l = 0;
  for (const n of [name].concat(names || [])) { const d = firstDir(n); if (d === 'rtl') r++; else if (d === 'ltr') l++; }
  if (r !== l) return r > l ? 'rtl' : 'ltr';
  const old = fm && String(fm.direction || '').toLowerCase();
  return old === 'rtl' || old === 'ltr' ? old : firstDir(name) || 'ltr';
}

// The language code of a text, as far as its letters tell: the script gives the language where it can (Hebrew; Persian and
// Urdu by the letters Arabic does not have). hint: the project's `language`, believed when it is written in that script.
const ARABIC_SCRIPT = ['ar', 'fa', 'ur', 'ps', 'ckb', 'sd', 'ug'], HEBREW_SCRIPT = ['he', 'yi'];
function langOf(text, hint) {
  const t = String(text == null ? '' : text), h = String(hint || '').trim().toLowerCase(), base = h.split('-')[0];
  if (mostlyRtl(t)) {
    const he = (t.match(/\p{Script=Hebrew}/gu) || []).length, ar = (t.match(/\p{Script=Arabic}/gu) || []).length;
    if (he >= ar) return HEBREW_SCRIPT.includes(base) ? h : 'he';
    if (ARABIC_SCRIPT.includes(base)) return h;
    if (/[ٹڈڑےں]/.test(t)) return 'ur';
    return /[پچژگک]|ی(?=\P{L}|$)/u.test(t) ? 'fa' : 'ar';
  }
  return /^[a-z]{2,3}(-[a-z0-9]+)*$/.test(h) && h !== 'auto' && !ARABIC_SCRIPT.includes(base) && !HEBREW_SCRIPT.includes(base) ? h : 'en';
}

module.exports = { DIR_PROP, RTL_CH, dirMode, firstDir, langOf, mostlyRtl, projectDir };
