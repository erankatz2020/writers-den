'use strict';
// Finding a name in running text, for the languages that write small words onto the front of it or leave its vowels out.
// Hebrew: up to two of the one-letter words and, the, in, like, to, from, that (ו ה ב כ ל מ ש): "למרה" is "מרה".
// Arabic: up to two of and, so, in, like, to (و ف ب ك ل): "وليلى" is "ليلى". Persian and Urdu use the same script but write
// those words apart, so a line with letters Arabic does not have gets no prefixes (prefixOk).
const HE_PREFIX = '[\\u05D5\\u05D4\\u05D1\\u05DB\\u05DC\\u05DE\\u05E9]{0,2}';
const AR_PREFIX = '[\\u0648\\u0641\\u0628\\u0643\\u0644]{0,2}';
const isHebrew = (s) => /^\p{Script=Hebrew}/u.test(s), isArabic = (s) => /^\p{Script=Arabic}/u.test(s);

// The pattern for the prefix a name or search word can carry ('' when its script has none).
function prefixFor(s) { return isHebrew(s) ? HE_PREFIX : isArabic(s) ? AR_PREFIX : ''; }
// Whether a prefix found in front of a match is real in this text.
function prefixOk(prefix, text) { return !prefix || !isArabic(prefix) || !/[پچژگکیٹڈڑےںہھ]/.test(text); }

// One key for the spellings of a name that are the same name: upper and lower case, composed and separate accents, and in
// Hebrew and Arabic letters also vowel marks, the stretching line, and the alef, yeh and kaf variants of different keyboards.
function nameKey(s) {
  const t = String(s == null ? '' : s).normalize('NFC').toLowerCase();
  if (!/[\p{Script=Hebrew}\p{Script=Arabic}]/u.test(t)) return t;
  return t.normalize('NFD').replace(/[\p{M}\u0640]/gu, '').replace(/\u0671/g, 'ا').replace(/[یى]/g, 'ي').replace(/ک/g, 'ك').normalize('NFC');
}
// The pattern for a name that finds all of those spellings. Spaces match any run of spaces.
const SAME = { 'ا': '[اأإآٱ]', 'و': '[وؤ]', 'ي': '[يیىئ]', 'ك': '[كک]', 'ہ': '[ہۂ]', 'ے': '[ےۓ]', 'ە': '[ەۀ]' };
function namePattern(name) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!prefixFor(name)) return esc(String(name).normalize('NFC')).replace(/\s+/g, '\\s+');
  return [...nameKey(name)].map((ch) => (/\s/.test(ch) ? '\\s' : SAME[ch] || esc(ch)) + (/\p{L}/u.test(ch) ? '[\\p{M}\\u0640]*' : '')).join('').replace(/(\\s)+/g, '\\s+');
}

module.exports = { nameKey, namePattern, prefixFor, prefixOk };
