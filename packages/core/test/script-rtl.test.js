'use strict';
// Scripts in Hebrew (and other right-to-left languages): what each line is, the words Tab and the suggestions offer, and the pages.
const test = require('node:test');
const assert = require('node:assert');
const { lineTypes } = require('../src/logic/fountain');
const { convert } = require('../src/logic/script-flow');
const { compileFountain, charLen } = require('../src/logic/script-compile');
const { projectLang, scriptWords, wordsFor } = require('../src/logic/script-words');
const { suggestContext, suggestions } = require('../src/logic/script-suggest');
const { scriptPages } = require('../src/logic/script-layout');
const { scriptHtml, scriptDocx } = require('../src/logic/script-export');
const { scriptFdx, fdxToFountain } = require('../src/logic/script-fdx');
const he = wordsFor('he');
const types = (t, mode) => lineTypes(t.split('\n'), -1, mode).filter((x) => x !== 'blank');
const SCENE = 'פנים. בית קפה - יום\n\nאנה יושבת ליד החלון.\n\n@אנה\n(בשקט)\nאיפה היית?\n\n> חיתוך ל:\n';
const docText = (d) => Buffer.from(d).toString('utf8');

test('Hebrew scene headings read as headings, and a sentence that starts with the word does not', () => {
  assert.deepStrictEqual(types(SCENE), ['heading', 'action', 'character', 'parenthetical', 'dialogue', 'transition']);
  assert.deepStrictEqual(types('חוץ. רחוב - לילה\n\nפנים/חוץ. מכונית - יום\n\nפנים חדשות נכנסות לחדר.\n\nחוץ ממנו, כולם שותקים.'), ['heading', 'heading', 'action', 'action']);
});
test('Hebrew acts, scenes, pages and panels', () => {
  assert.deepStrictEqual(types('מערכה ראשונה\n\nתמונה 2\n\nתמונה ישנה תלויה על הקיר.', 'stage'), ['heading', 'heading', 'action']);
  assert.deepStrictEqual(types('עמוד 1\n\nפאנל 1. הנמל בלילה.\n\nכיתוב: שלושה ימים קודם.\n\nאפקט: בום!\n\nעמוד ישן ליד הדרך.', 'comic'), types('PAGE 1\n\nPANEL 1. The harbour.\n\nCAPTION: Three days.\n\nSFX: BOOM!\n\nAn old pole.', 'comic'));
});
test('Tab gives the words of the script’s language, and takes them back', () => {
  assert.strictEqual(convert('', 'heading', 'screenplay', he), 'פנים. ');
  assert.strictEqual(convert('', 'heading', 'stage', he), 'מערכה ');
  assert.strictEqual(convert('פנים. ', 'action', 'screenplay', he), '');
  assert.strictEqual(convert('בית קפה', 'heading', 'screenplay', he), '.בית קפה');       // no capitals to show it is a heading
  assert.strictEqual(convert('פנים. בית קפה', 'heading', 'screenplay', he), 'פנים. בית קפה');
  const cut = convert('', 'transition', 'screenplay', he);
  assert.deepStrictEqual(types('א.\n\n' + cut + '\n'), ['action', 'transition']);
  assert.strictEqual(convert(cut, 'action', 'screenplay', he), '');
  assert.strictEqual(convert('', 'heading', 'screenplay'), 'INT. ');
});
test('the words follow the letters, and the project’s language while there are none', () => {
  assert.strictEqual(scriptWords('---\nden-type: script\n---\n', 'he'), he);
  assert.strictEqual(scriptWords(SCENE, 'en'), he);
  assert.strictEqual(scriptWords('INT. CAFE - DAY', 'he'), wordsFor('en'));
  assert.strictEqual(projectLang({ language: 'en' }, 'שלוש שעות'), 'he');
  assert.strictEqual(projectLang({ language: 'he' }, 'Cafe'), 'he');
});
test('suggestions in a Hebrew script: the place after the heading words, and the time of day', () => {
  assert.deepStrictEqual(suggestContext('heading', 'פנים. בית'), { kind: 'place', query: 'בית', from: 6 });
  const lines = SCENE.split('\n');
  assert.deepStrictEqual(suggestions('time', { query: 'לי', lines, line: 0 }).map((x) => x.text), ['לילה']);
  assert.ok(suggestions('prefix', { query: '', lines: [''], line: 0, lang: 'he' }).some((x) => x.text === 'חוץ.'));
  assert.deepStrictEqual(suggestions('place', { query: 'בית', locs: [], lines: lines.concat('פנים. בית'), line: lines.length }).map((x) => x.text), ['בית קפה']);
});
test('a vowel point takes no room on the page', () => {
  assert.strictEqual(charLen('אַנָּה'), 3);
  const word = 'שָׁלוֹם', line = scriptPages(Array(40).fill(word).join(' '))[0].lines[0];
  assert.strictEqual(charLen(line.segs.map((s) => s.text).join('')), 59);   // ten words of five letters, as without the points
});
test('a Hebrew script is laid out right to left; the project can ask for a direction', () => {
  const pages = scriptPages(SCENE), lines = pages[0].lines.filter((l) => !l.blank);
  assert.ok(lines.every((l) => l.rtl));
  const html = scriptHtml(SCENE, { titlePage: true, title: 'א', author: 'ב' });
  assert.match(html, /class="pg rtl"/); assert.match(html, />מאת</);
  assert.doesNotMatch(scriptHtml(SCENE, { dir: 'ltr' }), /class="pg rtl"/);
  assert.match(scriptHtml('INT. CAFE - DAY', { dir: 'rtl' }), /class="pg rtl"/);
  assert.doesNotMatch(scriptHtml('INT. CAFE - DAY\n\nAnna waits.', {}), /class="pg rtl"|class="tx"/);
});
test('a speech that runs over the page says so in Hebrew', () => {
  const pages = scriptPages('@אנה\n' + 'אני מחכה לך כאן כבר שלוש שעות. '.repeat(90));
  const t = (p) => p.lines.map((l) => (l.segs || []).map((s) => s.text).join('')).join('\n');
  assert.ok(t(pages[0]).endsWith('(עוד)')); assert.ok(t(pages[1]).startsWith('אנה (המשך)'));
});
test('the Word file: right-to-left paragraphs, text and margins', () => {
  const d = docText(scriptDocx(SCENE, {}));
  assert.match(d, /<w:bidi\/><w:spacing/); assert.match(d, /<w:rtl\/>/); assert.match(d, /<w:bCs\/>/); assert.match(d, /w:right="2160"/);
  const e = docText(scriptDocx('INT. CAFE - DAY\n\nAnna waits by the window.\n\n@אנה\nבוקר טוב.\n', {}));
  assert.match(e, /w:left="2160"/); assert.strictEqual(e.match(/<w:bidi\/>/g).length, 1);   // only what Anna says
});
test('Fountain for other apps marks Hebrew headings, and Final Draft gives them back', () => {
  assert.match(compileFountain([{ text: SCENE }], { portable: true }), /^\.פנים\. בית קפה/m);
  assert.match(compileFountain([{ text: SCENE }], {}), /^פנים\. בית קפה/m);
  assert.match(compileFountain([{ text: 'INT. CAFE - DAY\n' }], { portable: true }), /^INT\. CAFE/m);
  const back = fdxToFountain(scriptFdx(SCENE, { title: 'א', author: 'ב', titlePage: true }));
  assert.match(back.text, /^פנים\. בית קפה/m); assert.strictEqual(back.author, 'ב');
});
