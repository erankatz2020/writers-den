'use strict';
// The kinds of file the New file box offers, and the section lists a new academic project starts with. Plain values;
// moved out of src/plugin.js unchanged (phase 4 of the shared core split).
// [key, label, icon, starting text]
const KINDS = [
  ['text', 'Text', 'file-text', ''],
  ['manuscript', 'Manuscript', 'book-open', ''],
  ['outline', 'Outline', 'list-tree', '# Act One\n\n## Chapter one\n'],
  ['wiki', 'Wiki', 'users', ''],   // a wiki note starts with its category's template from the settings (empty if none)
  ['script', 'Script scene', 'clapperboard', 'INT. LOCATION - DAY\n\n'],   // Fountain; marked den-type: script rather than type
  ['cards', 'Cards', 'layout-grid', '## Section 1\n'],
  ['grid', 'Blank canvas', 'layout-dashboard', ''],
];

// keys: the sections, named in the writer's language by names.js. Hints (a section's description) exist in English and Hebrew.
const ACADEMIC_TEMPLATES = {
  paper: {
    label: 'Research paper (Abstract, Introduction, Method, Results, Discussion)',
    keys: ['abstract', 'intro', 'method', 'results', 'discussion'],
    enHints: ['The study in about 250 words: aim, method, main findings, meaning.', 'The question, what is known, the gap, and your hypotheses.', 'Participants, measures, procedure and analysis.', 'What you found, without interpretation.', 'What the findings mean, limits, and future research.'],
    heHints: ['המחקר בכ־250 מילים: מטרה, שיטה, ממצאים עיקריים, משמעות.', 'השאלה, מה ידוע, הפער וההשערות.', 'משתתפים, כלים, הליך וניתוח.', 'מה נמצא, בלי פרשנות.', 'משמעות הממצאים, מגבלות ומחקר המשך.'],
    share: [3, 25, 20, 20, 32],
  },
  chapter: {
    label: 'Book chapter or essay (Introduction, three sections, Conclusion)',
    keys: ['intro', 'section', 'section', 'section', 'conclusion'],
    enHints: ['The question and why it matters; the road map.', 'Rename to the first part of your argument.', 'Rename to the second part.', 'Rename to the third part.', 'What the reader should take away.'],
    heHints: ['השאלה ולמה היא חשובה; מפת הדרכים.', 'שנו את השם לחלק הראשון של הטיעון.', 'שנו את השם לחלק השני.', 'שנו את השם לחלק השלישי.', 'מה הקורא צריך לקחת מכאן.'],
    share: [12, 25, 25, 25, 13],
  },
  thesis: {
    label: 'Thesis (Abstract, Introduction, Literature Review, Method, Results, Discussion, Conclusion)',
    keys: ['abstract', 'intro', 'review', 'method', 'results', 'discussion', 'conclusion'],
    enHints: ['The whole thesis in brief.', 'The question, its context and the plan of the thesis.', 'What has been studied, and the gap you address.', 'Design, participants, measures, procedure and analysis.', 'What you found.', 'What it means, and its limits.', 'Contributions and future research.'],
    heHints: ['התזה כולה בקצרה.', 'השאלה, ההקשר ומבנה העבודה.', 'מה נחקר, והפער שהעבודה עוסקת בו.', 'מערך, משתתפים, כלים, הליך וניתוח.', 'מה נמצא.', 'מה זה אומר, ומגבלות.', 'תרומות ומחקר המשך.'],
    share: [2, 10, 25, 15, 18, 22, 8],
  },
  blank: {
    label: 'Blank (one section)', keys: ['draft'], enHints: [''], heHints: [''], share: [100],
  },
};

// The kinds of script project: how each reads (element set, see fountain.js scriptMode), what a part is called, and the folder it
// is kept in. `kind` in _project.md.
const SCRIPT_KINDS = {
  screenplay: { mode: 'screenplay', unit: 'scene', folder: 'Scenes', first: 'INT. LOCATION - DAY\n\n', next: 'INT. LOCATION - DAY\n\n' },
  stageplay: { mode: 'stage', unit: 'scene', folder: 'Scenes', first: 'ACT ONE\n\nSCENE ONE\n\n', next: 'SCENE ' },
  comic: { mode: 'comic', unit: 'page', folder: 'Pages', first: 'PAGE ONE\n\nPANEL 1\n', next: 'PAGE ' },
};
const scriptKindOf = (fm) => SCRIPT_KINDS[String((fm && fm.kind) || '').toLowerCase()] || null;

module.exports = { KINDS, ACADEMIC_TEMPLATES, SCRIPT_KINDS, scriptKindOf };
