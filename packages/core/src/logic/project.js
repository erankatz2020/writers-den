'use strict';
// The kinds of file the New file box offers, and the section lists a new academic project starts with. Plain values;
// moved out of src/plugin.js unchanged (phase 4 of the shared core split).
// [key, label, icon, starting text]
const KINDS = [
  ['text', 'Text', 'file-text', ''],
  ['manuscript', 'Manuscript', 'book-open', ''],
  ['outline', 'Outline', 'list-tree', '# Act One\n\n## Chapter one\n'],
  ['wiki', 'Wiki', 'users', ''],   // a wiki note starts with its category's template from the settings (empty if none)
  ['cards', 'Cards', 'layout-grid', '## Section 1\n'],
  ['grid', 'Blank canvas', 'layout-dashboard', ''],
];

const ACADEMIC_TEMPLATES = {
  paper: {
    label: 'Research paper (Abstract, Introduction, Method, Results, Discussion)',
    en: ['Abstract', 'Introduction', 'Method', 'Results', 'Discussion'],
    he: ['תקציר', 'מבוא', 'שיטה', 'תוצאות', 'דיון'],
    enHints: ['The study in about 250 words: aim, method, main findings, meaning.', 'The question, what is known, the gap, and your hypotheses.', 'Participants, measures, procedure and analysis.', 'What you found, without interpretation.', 'What the findings mean, limits, and future research.'],
    heHints: ['המחקר בכ־250 מילים: מטרה, שיטה, ממצאים עיקריים, משמעות.', 'השאלה, מה ידוע, הפער וההשערות.', 'משתתפים, כלים, הליך וניתוח.', 'מה נמצא, בלי פרשנות.', 'משמעות הממצאים, מגבלות ומחקר המשך.'],
    share: [3, 25, 20, 20, 32],
  },
  chapter: {
    label: 'Book chapter or essay (Introduction, three sections, Conclusion)',
    en: ['Introduction', 'Section 1', 'Section 2', 'Section 3', 'Conclusion'],
    he: ['מבוא', 'חלק 1', 'חלק 2', 'חלק 3', 'סיכום'],
    enHints: ['The question and why it matters; the road map.', 'Rename to the first part of your argument.', 'Rename to the second part.', 'Rename to the third part.', 'What the reader should take away.'],
    heHints: ['השאלה ולמה היא חשובה; מפת הדרכים.', 'שנו את השם לחלק הראשון של הטיעון.', 'שנו את השם לחלק השני.', 'שנו את השם לחלק השלישי.', 'מה הקורא צריך לקחת מכאן.'],
    share: [12, 25, 25, 25, 13],
  },
  thesis: {
    label: 'Thesis (Abstract, Introduction, Literature Review, Method, Results, Discussion, Conclusion)',
    en: ['Abstract', 'Introduction', 'Literature Review', 'Method', 'Results', 'Discussion', 'Conclusion'],
    he: ['תקציר', 'מבוא', 'סקירת ספרות', 'שיטה', 'תוצאות', 'דיון', 'סיכום'],
    enHints: ['The whole thesis in brief.', 'The question, its context and the plan of the thesis.', 'What has been studied, and the gap you address.', 'Design, participants, measures, procedure and analysis.', 'What you found.', 'What it means, and its limits.', 'Contributions and future research.'],
    heHints: ['התזה כולה בקצרה.', 'השאלה, ההקשר ומבנה העבודה.', 'מה נחקר, והפער שהעבודה עוסקת בו.', 'מערך, משתתפים, כלים, הליך וניתוח.', 'מה נמצא.', 'מה זה אומר, ומגבלות.', 'תרומות ומחקר המשך.'],
    share: [2, 10, 25, 15, 18, 22, 8],
  },
  blank: {
    label: 'Blank (one section)', en: ['Draft'], he: ['טיוטה'], enHints: [''], heHints: [''], share: [100],
  },
};

module.exports = { KINDS, ACADEMIC_TEMPLATES };
