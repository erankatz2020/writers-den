'use strict';
// The words a script is written with, in the languages that have their own: INT. and EXT., ACT and SCENE, PAGE and PANEL, the times of
// day, (MORE) and (CONT'D). To add a language, add its words and its patterns here; nothing else knows one language from another.
// A language that is not here uses the English words, and Fountain's marks (. heading, @ character, > transition) work in any.
const { langOf } = require('./direction');

const EN = {
  prefixes: ['INT.', 'EXT.', 'INT./EXT.', 'I/E', 'EST.'],
  times: ['DAY', 'NIGHT', 'MORNING', 'AFTERNOON', 'EVENING', 'DAWN', 'DUSK', 'LATER', 'CONTINUOUS', 'MOMENTS LATER', 'SAME'],
  cut: 'CUT TO:', act: 'ACT', page: 'PAGE', panel: 'PANEL', caption: 'CAPTION', sfx: 'SFX',
  more: '(MORE)', contd: "(CONT'D)", by: 'Written by',
  first: { screenplay: 'INT. LOCATION - DAY\n\n', stageplay: 'ACT ONE\n\nSCENE ONE\n\n', comic: 'PAGE ONE\n\nPANEL 1\n' },
  next: { screenplay: 'INT. LOCATION - DAY\n\n', stageplay: 'SCENE ', comic: 'PAGE ' },
  names: { scene: ['Scene', 'Scenes'], page: ['Page', 'Pages'] },   // what a new project calls a part, and the folder of the parts
};
const WORDS = {
  en: EN,
  he: {
    prefixes: ['פנים.', 'חוץ.', 'פנים/חוץ.'],
    times: ['יום', 'לילה', 'בוקר', 'צהריים', 'אחר הצהריים', 'ערב', 'זריחה', 'שקיעה', 'מאוחר יותר', 'המשך', 'רגע אחר כך'],
    cut: 'חיתוך ל:', act: 'מערכה', page: 'עמוד', panel: 'פאנל', caption: 'כיתוב', sfx: 'אפקט',
    more: '(עוד)', contd: '(המשך)', by: 'מאת',
    first: { screenplay: 'פנים. לוקיישן - יום\n\n', stageplay: 'מערכה ראשונה\n\nתמונה ראשונה\n\n', comic: 'עמוד 1\n\nפאנל 1\n' },
    next: { screenplay: 'פנים. לוקיישן - יום\n\n', stageplay: 'תמונה ', comic: 'עמוד ' },
    names: { scene: ['סצנה', 'סצנות'], page: ['עמוד', 'עמודים'] },
  },
};
// How a line reads in those languages. They have no capitals to tell "SCENE TWO" from a sentence that starts with the word, so a
// heading there needs its full stop, and an act, scene or page its number.
const ORD = "(?:\\d+|[א-ת]{1,2}['׳]|ראשונה|שניי?ה|שלישית|רביעית|חמישית|שי?שית|שביעית|שמינית|תשיעית|עשירית|אחרונה|אחת|שתיים)";
const NUM = "(?:\\d+|[א-ת]{1,2}['׳]|אחד|אחת|שניי?ם|שתיים|שלושה|שלוש|ארבעה|ארבע|חמישה|חמש|ראשון|ראשונה|שני|שנייה|שלישי|שלישית)";
const PATTERNS = [{
  heading: /^(?:פנים|חוץ)(?:\s*\/\s*(?:פנים|חוץ))?\s*\.(?:\s|$)/,
  stage: new RegExp('^(?:(?:מערכה|תמונה|סצי?נה)\\s+' + ORD + '(?:\\s*[:,.–—-].{0,50})?|פרולוג|אפילוג|הפסקה)$'),
  page: new RegExp('^עמוד\\s+' + NUM + '(?:\\s*[:,.–—-].{0,38})?$'),
  panel: new RegExp('^(?:פאנל|משבצת)\\s+' + NUM + '(?:[\\s:,.–—-].{0,50})?$'),
  caption: /^(?:כיתוב|קריינות)\s*:/, sfx: /^(?:אפקט|סאונד)\s*:/,
}];
/** Does a line read as this (heading, stage, page, panel, caption, sfx) in a language other than English? */
const reads = (what, line) => PATTERNS.some((p) => p[what].test(line));
/** The place part of a scene heading starts after this, in those languages: the match of its start, or null. */
const headStart = (line) => { for (const p of PATTERNS) { const m = p.heading.exec(line); if (m) return m; } return null; };

const wordsFor = (lang) => WORDS[String(lang || '').toLowerCase().split('-')[0]] || EN;
/** The words for a script: by its letters, or while it has none by the language its project was made in. */
function scriptWords(text, hint) {
  const body = String(text || '').replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '');
  return wordsFor(/\p{L}/u.test(body) ? langOf(body, hint) : hint);
}
/** The language a project's scripts start in: its own, or what its name is written in. fm: the properties of its _project.md. */
function projectLang(fm, name) {
  const l = String((fm && fm.language) || '');
  return wordsFor(l) !== EN ? l : langOf(name, l);
}
/** Words a Tab puts on an empty line, alone: nothing the writer typed. */
const isStarter = (t) => Object.values(WORDS).some((w) => w.prefixes.includes(t) || t === w.cut || t === w.act);
/** A comic line without the label in front of its words, in any of the languages. */
function unlabel(t) {
  for (const w of Object.values(WORDS)) {
    if (w === EN) continue;
    for (const k of [w.page, w.panel]) if (t === k || t.startsWith(k + ' ')) return t.slice(k.length).trim();
    for (const k of [w.caption, w.sfx]) if (t.startsWith(k + ':')) return t.slice(k.length + 1).trim();
  }
  return t;
}

module.exports = { WORDS, reads, headStart, wordsFor, projectLang, scriptWords, isStarter, unlabel };
