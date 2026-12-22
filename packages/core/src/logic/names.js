'use strict';
// The names a new project starts with, and the headings an exported book gets, in several languages. They are only a starting
// point: the New Project window shows the chapter, act and section names in boxes the writer can change, in any language.
// Each: label, chapter (the word before the number), chapters and sections (the folder), acts, manuscript, hero (the wiki
// starter page), sec (the academic sections by key), and what an export writes: notes, contents, refs, works, bib.
// Sections listed by key so every language gives the same templates (ACADEMIC_TEMPLATES in project.js).
const SEC_KEYS = ['abstract', 'intro', 'review', 'method', 'results', 'discussion', 'conclusion', 'section', 'draft'];
const mk = (label, chapter, chapters, sections, acts, manuscript, hero, sec, out) => {
  const o = { label, chapter, chapters, sections, acts, manuscript, hero, sec: {} };
  SEC_KEYS.forEach((k, i) => { o.sec[k] = sec[i]; });
  [o.notes, o.contents, o.refs, o.works, o.bib] = out;
  return o;
};
const NAMES = {
  en: mk('English', 'Chapter', 'Chapters', 'Sections', ['Act One', 'Act Two', 'Act Three'], 'Manuscript', 'Main character',
    ['Abstract', 'Introduction', 'Literature Review', 'Method', 'Results', 'Discussion', 'Conclusion', 'Section', 'Draft'],
    ['Notes', 'Contents', 'References', 'Works Cited', 'Bibliography']),
  he: mk('עברית (Hebrew)', 'פרק', 'פרקים', 'חלקים', ['מערכה ראשונה', 'מערכה שנייה', 'מערכה שלישית'], 'כתב היד', 'דמות ראשית',
    ['תקציר', 'מבוא', 'סקירת ספרות', 'שיטה', 'תוצאות', 'דיון', 'סיכום', 'חלק', 'טיוטה'],
    ['הערות', 'תוכן עניינים', 'רשימת מקורות', 'רשימת מקורות', 'רשימת מקורות']),
  ar: mk('العربية (Arabic)', 'الفصل', 'الفصول', 'الأقسام', ['الجزء الأول', 'الجزء الثاني', 'الجزء الثالث'], 'المخطوطة', 'الشخصية الرئيسية',
    ['الملخص', 'المقدمة', 'مراجعة الأدبيات', 'المنهج', 'النتائج', 'المناقشة', 'الخاتمة', 'القسم', 'مسودة'],
    ['الهوامش', 'المحتويات', 'المراجع', 'المراجع', 'المراجع']),
  fa: mk('فارسی (Persian)', 'فصل', 'فصل‌ها', 'بخش‌ها', ['پرده اول', 'پرده دوم', 'پرده سوم'], 'دست‌نوشته', 'شخصیت اصلی',
    ['چکیده', 'مقدمه', 'مرور ادبیات', 'روش', 'نتایج', 'بحث', 'نتیجه‌گیری', 'بخش', 'پیش‌نویس'],
    ['یادداشت‌ها', 'فهرست', 'منابع', 'منابع', 'کتاب‌نامه']),
  ur: mk('اردو (Urdu)', 'باب', 'ابواب', 'حصے', ['پہلا ایکٹ', 'دوسرا ایکٹ', 'تیسرا ایکٹ'], 'مسودہ', 'مرکزی کردار',
    ['خلاصہ', 'تعارف', 'ادبی جائزہ', 'طریقہ کار', 'نتائج', 'بحث', 'اختتام', 'حصہ', 'ابتدائی مسودہ'],
    ['حواشی', 'فہرست', 'حوالہ جات', 'حوالہ جات', 'کتابیات']),
  fr: mk('Français (French)', 'Chapitre', 'Chapitres', 'Sections', ['Acte I', 'Acte II', 'Acte III'], 'Manuscrit', 'Personnage principal',
    ['Résumé', 'Introduction', 'Revue de la littérature', 'Méthode', 'Résultats', 'Discussion', 'Conclusion', 'Section', 'Brouillon'],
    ['Notes', 'Table des matières', 'Références', 'Ouvrages cités', 'Bibliographie']),
  de: mk('Deutsch (German)', 'Kapitel', 'Kapitel', 'Abschnitte', ['Erster Akt', 'Zweiter Akt', 'Dritter Akt'], 'Manuskript', 'Hauptfigur',
    ['Zusammenfassung', 'Einleitung', 'Forschungsstand', 'Methode', 'Ergebnisse', 'Diskussion', 'Fazit', 'Abschnitt', 'Entwurf'],
    ['Anmerkungen', 'Inhalt', 'Literaturverzeichnis', 'Literaturverzeichnis', 'Literaturverzeichnis']),
  es: mk('Español (Spanish)', 'Capítulo', 'Capítulos', 'Secciones', ['Primer acto', 'Segundo acto', 'Tercer acto'], 'Manuscrito', 'Personaje principal',
    ['Resumen', 'Introducción', 'Revisión de la literatura', 'Método', 'Resultados', 'Discusión', 'Conclusión', 'Sección', 'Borrador'],
    ['Notas', 'Índice', 'Referencias', 'Obras citadas', 'Bibliografía']),
};
// The set for a language code ('fr-CA' is French); English when there is none.
function namesFor(lang) { return NAMES[String(lang || '').toLowerCase().split('-')[0]] || NAMES.en; }
// The section names of an academic template (its keys; 'section' more than once is numbered: Section 1, Section 2).
function sectionNames(keys, lang) {
  const n = namesFor(lang), many = keys.filter((k) => k === 'section').length > 1; let i = 0;
  return keys.map((k) => (k === 'section' && many ? n.sec.section + ' ' + (++i) : n.sec[k]));
}
// A name typed by the writer, as a file name that links can point to: '' when nothing is left of it.
function fileSafe(name) { return String(name == null ? '' : name).replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[._]+|\.+$/g, ''); }
// A list typed one per line, cleaned for file names; a name that repeats gets a number.
function nameList(lines) {
  const out = [], seen = new Set();
  for (const l of Array.isArray(lines) ? lines : String(lines || '').split('\n')) {
    const base = fileSafe(l); if (!base) continue;
    let n = base, i = 2; while (seen.has(n.toLowerCase())) n = base + ' ' + i++;
    seen.add(n.toLowerCase()); out.push(n);
  }
  return out;
}

module.exports = { NAMES, fileSafe, nameList, namesFor, sectionNames };
