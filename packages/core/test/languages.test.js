'use strict';
// Any language, left to right or right to left: directions, words, names in running text, starting names, exported headings.
const test = require('node:test');
const assert = require('node:assert/strict');
const { firstDir, langOf, mostlyRtl, projectDir } = require('../src/logic/direction');
const { countWords } = require('../src/logic/words');
const { nameKey } = require('../src/logic/name-match');
const { wikiMatches, wikiRegexes, wkFindNames, wkNameParts } = require('../src/logic/wiki');
const { NAMES, fileSafe, nameList, sectionNames } = require('../src/logic/names');
const { ACADEMIC_TEMPLATES } = require('../src/logic/project');
const { proseLine, proseSentences, proseStats } = require('../src/editor/prose');
const { rpFind, rpRegex } = require('../src/logic/replace');
const { exBook, exHtmlDoc, exPlain } = require('../src/logic/export');
const { citeRefTitle } = require('../src/logic/cite');
const { tlIsRtl } = require('../src/logic/timeline');
const { applyDir, projectDirection, setProjectDirection } = require('../src/ui/direction');
const { createProjectCreate } = require('../src/ui/project-create');
const D = require('../src/ui/dialogs-project');
const { FakeEl } = require('./fake-dom');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

test('the first letter decides a text’s direction, in any script', () => {
  for (const t of ['שלום', 'مرحبا', 'سلام دنیا', 'یہ کتاب', '12. فصل', '«سلام» he said', 'ދިވެހި']) assert.equal(firstDir(t), 'rtl', t);
  for (const t of ['Hello', 'Été', 'Привет', 'Ωμέγα', '3) Chapitre', '日本語']) assert.equal(firstDir(t), 'ltr', t);
  assert.equal(firstDir('123 … ؟'), '', 'digits and punctuation say nothing');
  assert.equal(mostlyRtl('WHO הוא ארגון בינלאומי גדול'), true, 'one foreign word at the start does not turn a paragraph');
  assert.equal(tlIsRtl(['سرقة البنك', 'ليلى']), true, 'the timeline runs right to left in Arabic too');
});

test('a project’s direction: its own setting, else its names, else the older property', () => {
  assert.equal(projectDir({ 'text-direction': 'ltr' }, 'ספר', ['פרק 1']), 'ltr');
  assert.equal(projectDir({}, 'My Book', ['الفصل 1', 'الفصل 2']), 'rtl');
  assert.equal(projectDir({ direction: 'rtl', language: 'he' }, 'Book', ['פרק 1']), 'rtl', 'a tie goes to the older property');
  assert.equal(projectDir({ direction: 'ltr' }, 'ספר', ['פרק 1']), 'rtl', 'which does not outvote the names');
  assert.equal(projectDir(null, '', []), 'ltr');
});

test('the language of a book is read from its letters, with the project’s language as a hint', () => {
  assert.equal(langOf('هذا كتاب عربي'), 'ar'); assert.equal(langOf('این یک کتاب است'), 'fa'); assert.equal(langOf('یہ ایک کتاب ہے'), 'ur');
  assert.equal(langOf('זה ספר'), 'he'); assert.equal(langOf('Un livre', 'fr'), 'fr');
  assert.equal(langOf('A book', 'he'), 'en', 'a hint in the wrong script is ignored');
});

test('words: vowel marks, half-spaces and abbreviations stay inside a word', () => {
  assert.equal(countWords('שָׁלוֹם עוֹלָם'), 2);
  assert.equal(countWords('مُحَمَّدٌ كَتَبَ'), 2);
  assert.equal(countWords('من می‌خواهم کتاب‌ها را'), 4);
  assert.equal(countWords('צה"ל וד״ר "כהן"'), 3);
  assert.equal(countWords('L’été d’une Élodie re\u0301elle'), 4);
  assert.equal(countWords('日本語'), 3);
  assert.equal(countWords('---\na: b\n---\nSomeone’s well-known word'), 3);
});

const found = (names, text) => wikiMatches(text, wikiRegexes(names)).map((m) => m[2]);

test('a name with capitals is not found in everyday words in small letters', () => {
  assert.deepEqual(found(['Place'], 'the cheapest place to sit, near the Place.'), ['Place']);
  assert.deepEqual(found(['Rose'], 'a rose for Rose, and ROSE again'), ['Rose', 'ROSE']);
  assert.deepEqual(found(['The Place'], 'The place was empty. We met at the Place, or the place.'), ['the Place']);
  assert.deepEqual(found(['House of Usher'], 'a house of usher; the House of Usher'), ['House of Usher']);
  assert.deepEqual(found(['The'], 'the The'), ['The']);
  assert.deepEqual(found(['Élan'], 'son élan, Élan'), ['Élan']);
});
test('a name or alias in small letters is found either way, and names without capitals as before', () => {
  assert.deepEqual(found(['dragonglass'], 'Dragonglass and dragonglass'), ['Dragonglass', 'dragonglass']);
  assert.deepEqual(found(['Mira', 'mira'], 'mira and Mira'), ['mira', 'Mira']);
  assert.deepEqual(found(['mira', 'Mira'], 'mira and Mira'), ['mira', 'Mira']);
  assert.deepEqual(found(['מרה'], 'למרה'), ['מרה']);
});
test('wiki names are found with Arabic prefixes, vowel marks and spelling variants', () => {
  assert.deepEqual(found(['ليلى', 'محمد'], 'ذهبت وليلى مع مُحَمَّد'), ['ليلى', 'مُحَمَّد']);
  assert.deepEqual(found(['محمد'], 'المحمدية'), [], 'not inside a longer word');
  assert.deepEqual(found(['أحمد'], 'جاء احمد'), ['احمد']);
  assert.equal(nameKey('مُحَمَّد'), nameKey('محمد')); assert.equal(nameKey('علی'), nameKey('علي'));
  assert.deepEqual(found(['علی'], 'علی گفت که وعلی'), ['علی'], 'Persian writes its small words apart');
  assert.deepEqual(found(['מרה'], 'נתן למרה את מָרָה'), ['מרה', 'מָרָה']);
  assert.deepEqual(found(['رؤى', 'José'], 'رؤى Jose\u0301'.normalize('NFC')), ['José', 'رؤى']);
});

test('names without an entry: accents and French or Italian elisions', () => {
  const hits = wkFindNames(['Il parle d’Élodie. Puis il voit Élodie, et l’homme suit Élodie.'], []);
  assert.deepEqual(hits.map((h) => [h.name, h.count]), [['Élodie', 3]]);
  const o = wkFindNames(['We met D’Angelo. Then D’Angelo left, and D’Angelo slept.'], []);
  assert.deepEqual(o.map((h) => h.name), ['D’Angelo'], 'a capital D is part of the name');
  assert.deepEqual(wkNameParts('محمد بن سلمان'), ['محمد', 'سلمان']);
});

test('Replace keeps an Arabic prefix and leaves longer words alone', () => {
  const text = 'جاء محمد ومحمد والمحمدية', re = rpRegex('محمد', { wholeWord: true });
  assert.deepEqual(rpFind(text, re).map((m) => m.from), [4, 10]);
});

test('sentences end with Arabic, Urdu and Chinese marks; the reading grade is for English only', () => {
  assert.equal(proseSentences('هل جاء؟ نعم. جاء').length, 3);
  assert.equal(proseSentences('وہ آیا۔ وہ گیا۔').length, 2);
  assert.equal(proseSentences('他来了。他走了。').length, 2);
  const ps = { on: true, long: true, longN: 20, vlong: 30, adv: true, pas: true, fill: true, dup: true };
  const fr = 'Le vieux capitaine regardait la mer depuis longtemps sans dire un mot. Les vagues frappaient les rochers noirs et le vent portait une odeur de sel. Personne ne savait pourquoi il restait encore ici chaque soir.';
  const en = 'The old captain had been looking at the sea for a long time and he did not say a word. The waves hit the black rocks and the wind had the smell of salt in it. No one knew why he was still there.';
  assert.equal(proseStats(fr, ps).grade, null); assert.ok(proseStats(en, ps).grade > 0);
  const out = []; proseLine('Он сказал сказал really', 0, ps, out);
  assert.deepEqual(out.map((x) => x.cls), ['wr-pr-dup']);
});

test('every language has a full set of names, safe as file names and different from each other', () => {
  for (const [k, n] of Object.entries(NAMES)) {
    for (const f of ['label', 'chapter', 'chapters', 'sections', 'manuscript', 'hero', 'notes', 'contents', 'refs', 'works', 'bib']) assert.ok(n[f], k + '.' + f);
    assert.equal(new Set(n.acts).size, 3, k);
    for (const t of Object.keys(ACADEMIC_TEMPLATES)) {
      const s = sectionNames(ACADEMIC_TEMPLATES[t].keys, k);
      assert.deepEqual(nameList(s), s, k + ' ' + t);
      assert.equal(ACADEMIC_TEMPLATES[t].share.length, s.length); assert.equal(ACADEMIC_TEMPLATES[t].enHints.length, s.length);
    }
  }
  assert.equal(fileSafe(' a/b: [c]? '), 'a b c');
  assert.deepEqual(nameList('Intro\n\nintro\nEnd'), ['Intro', 'intro 2', 'End']);
});

function setup(files) { const h = fakeHost(); h.state.vault = fakeVault(files || {}); h.state.settings = { cite: { style: 'apa' }, wiki: {} }; return { h, v: h.state.vault, pc: createProjectCreate(h) }; }

test('a new Arabic book: its names, its direction, and nothing right-to-left written into the chapter', async () => {
  const { h, v, pc } = setup();
  await pc.createProject({ name: 'كتابي', location: '', lang: 'ar', dir: 'auto', structure: 'acts', count: 4, chapter1: true, extras: { wiki: true } });
  assert.match(v.text('كتابي/Outline.md'), /# الجزء الأول\n\n## \[\[الفصل 1\]\]/);
  assert.ok(v.get('كتابي/الفصول/الفصل 1.md')); assert.ok(v.get('كتابي/Wiki/الشخصية الرئيسية.md'));
  assert.doesNotMatch(v.text('كتابي/الفصول/الفصل 1.md'), /wr-rtl/);
  assert.match(v.text('كتابي/_project.md'), /\nlanguage: ar\ntext-direction: auto\n/);
  assert.deepEqual(projectDirection(h, 'كتابي'), { mode: 'auto', dir: 'rtl' });
});

test('the writer’s own chapter, act and section names are used', async () => {
  const { v, pc } = setup();
  await pc.createProject({ name: 'B', location: '', lang: 'en', dir: 'rtl', structure: 'acts', count: 3, chapterWord: 'Part', actNames: ['Dawn'], extras: {} });
  assert.match(v.text('B/Outline.md'), /# Dawn\n\n## \[\[Part 1\]\][\s\S]*# Act Two/);
  assert.match(v.text('B/_project.md'), /text-direction: rtl/);
  await pc.createProject({ name: 'P', location: '', lang: 'en', kind: 'academic', template: 'paper', style: 'apa', target: 1000, sections: ['Abstract', 'Why: this?', 'Results'], extras: {} });
  assert.deepEqual(v.get('P/Sections').children.map((f) => f.name).sort(), ['Abstract.md', 'Results.md', 'Why this.md', '_order.md']);
  assert.match(v.text('P/Sections/Results.md'), /What you found, without interpretation/, 'an untouched section keeps its own hint');
  assert.doesNotMatch(v.text('P/Sections/Why this.md'), /description/);
  assert.match(v.text('P/Sections/Results.md'), /target: 300/);
});

test('Hebrew academic sections', async () => {
  const { v, pc } = setup();
  await pc.createProject({ name: 'מאמר', location: '', lang: 'he', kind: 'academic', template: 'thesis', style: 'apa', extras: {} });
  assert.ok(v.get('מאמר/חלקים/סקירת ספרות.md')); assert.match(v.text('מאמר/חלקים/מבוא.md'), /description: "השאלה/);
  assert.match(v.text('מאמר/כתב היד.md'), /- \[\[תקציר\]\]\n- \[\[מבוא\]\]/);
});

test('screens take the project’s direction, and the setting wins over the names', async () => {
  const { h } = setup({ 'Novel/_project.md': '---\ntype: project\n---\n', 'Novel/פרק 1.md': '', 'Novel/פרק 2.md': '' });
  const el = new FakeEl();
  applyDir(h, el, 'Novel'); assert.equal(el.getAttribute('dir'), 'rtl'); assert.ok(!el.cls.includes('wr-dir-set'));
  await setProjectDirection(h, 'Novel', 'ltr');
  applyDir(h, el, 'Novel'); assert.equal(el.getAttribute('dir'), 'ltr'); assert.ok(el.cls.includes('wr-dir-set'));
  applyDir(h, el, null); assert.equal(el.getAttribute('dir'), null); assert.equal(el.cls, '');
});

test('an exported book’s own headings are in its language, and a set direction holds for every paragraph', () => {
  const ar = exBook([{ name: 'الفصل 1', text: 'ذهب الرجل.' }], { title: 'كتاب' });
  assert.equal(ar.lang, 'ar'); assert.equal(ar.rtl, true); assert.equal(citeRefTitle('apa', ar.rtl, ar.lang), 'المراجع');
  const fr = exBook([{ name: 'Un', text: 'Bonjour.\uE1300\uE131' }], { title: 'Livre', lang: 'fr' }); fr.notes = [{ md: 'Une note' }];
  assert.match(exHtmlDoc(fr), /lang="fr" dir="ltr"/); assert.match(exPlain(fr), /\nNotes\n1\. Une note/);
  const set = exBook([{ name: 'One', text: 'WHO said שלום' }], { title: 'T', dir: 'rtl' });
  assert.match(exHtmlDoc(set), /<p dir="rtl"/); assert.equal(set.chapters[0].rtl, true);
});

test('New Project: names follow the language, can be edited, and are remembered', async () => {
  const { h } = setup(); h.state.settings.projectFolder = '';
  const open = () => { D.newProjectDialog(h); const el = h.state.dialog.el, by = (t) => el.all().filter((e) => e.tag === t); return { el, sel: by('select'), areas: by('textarea'), box: (l) => el.byClass('wr-ex-row').find((r) => r.children[0].text === l).children[1], create: () => el.all().find((e) => e.text === 'Create' && e.tag === 'button').click() }; };
  let d = open();
  d.box('Name').value = 'كتاب جديد'; d.box('Name').dispatchEvent({ type: 'input' });
  assert.equal(d.box('Names in').value, 'ar', 'an Arabic name picks the Arabic names'); assert.equal(d.box('Chapter name').value, 'الفصل');
  d.box('Names in').value = 'fr'; d.box('Names in').dispatchEvent({ type: 'change' });
  assert.equal(d.box('Chapter name').value, 'Chapitre'); assert.match(d.box('Section names').value, /^Résumé\nIntroduction/);
  d.box('Chapter name').value = 'Partie'; d.box('Text direction').value = 'ltr';
  d.create(); await new Promise((r) => setImmediate(r));
  assert.equal(h.state.created.chapterWord, 'Partie'); assert.equal(h.state.created.lang, 'fr'); assert.equal(h.state.created.dir, 'ltr');
  d = open();
  assert.equal(d.box('Names in').value, 'fr'); assert.equal(d.box('Chapter name').value, 'Partie');
});
