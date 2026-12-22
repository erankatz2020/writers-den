'use strict';
// Words, the same way everywhere (notes, the writing log, the Organizer, the prose check), in any language.
// A word starts with a letter or a digit and goes on through letters, digits, vowel marks (Hebrew niqqud, Arabic harakat,
// accents typed as separate marks), apostrophes, hyphens, the Hebrew geresh and gershayim, and the zero-width (non-)joiner
// that Persian writes inside one word. A straight quote between two Hebrew letters is an abbreviation (צה"ל), not a quotation.
// Chinese and Japanese put no spaces between words, so each of their characters counts as one, as in Word.
const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}';
const WORD_SRC = '[' + CJK + ']|(?![' + CJK + '])[\\p{L}\\p{N}](?:(?![' + CJK + '])[\\p{L}\\p{N}\\p{M}\\u200C\\u200D\'’\\u05F3\\u05F4-]|(?<=\\p{Script=Hebrew})"(?=\\p{Script=Hebrew}))*';
// eslint-disable-next-line no-misleading-character-class -- marks and joiners are meant one by one
const WORD = new RegExp(WORD_SRC, 'gu');
function wordsOf(text) { return String(text).match(WORD) || []; }
function countWords(text) { return wordsOf(String(text).replace(/^---\n[\s\S]*?\n---\n?/, '')).length; }
module.exports = { countWords, wordsOf };
