'use strict';
// The prose check, as rules: which stretches of a note are long sentences, adverbs, passive voice, weak filler words or
// doubled words (marks over the text on screen), and the reading statistics (sentences, words, grade). It takes the document
// as an object shaped like CodeMirror's Text, so it needs neither CodeMirror nor Obsidian; the editor extension only turns the
// marks into the editor's own decorations. Hemingway-app style (not the Hemingway lock mode). Text in letters other than Latin
// (Hebrew, Arabic, Russian, ...) gets the long-sentence and doubled-word checks only. Moved out of src/plugin.js (phase 5 of the shared core split).
const { frontmatterEnd } = require('./wiki-marks');

const { wordsOf } = require('../logic/words');

const PR_ABBR = /^(dr|mr|mrs|ms|prof|st|vs|etc|e\.g|i\.e|no|fig|cf|approx)\.?$/i;
const PR_NOT_ADV = new Set(['only', 'family', 'early', 'likely', 'lovely', 'friendly', 'silly', 'ugly', 'holy', 'reply', 'supply', 'apply', 'july', 'italy', 'belly', 'jelly', 'bully', 'fly', 'ally', 'rally', 'lily', 'assembly', 'anomaly', 'monopoly', 'ably', 'lonely', 'lively', 'deadly', 'daily', 'weekly', 'monthly', 'yearly', 'curly', 'chilly', 'jolly', 'wily', 'oily', 'sly', 'rely', 'imply', 'multiply', 'comply', 'butterfly', 'dragonfly', 'bubbly', 'melancholy', 'folly', 'ply', 'underlying', 'hilly', 'surly', 'grisly', 'gnarly', 'smelly', 'scaly', 'prickly']);
const PR_FILLER = new Set(['just', 'really', 'very', 'quite', 'rather', 'actually', 'basically', 'literally', 'somewhat', 'perhaps', 'maybe', 'simply', 'definitely', 'totally', 'certainly', 'probably', 'merely', 'practically', 'virtually', 'seemed', 'seems', 'seem']);
const PR_IRREG = 'done|made|seen|given|taken|written|known|shown|found|held|told|kept|left|lost|set|put|built|sent|thought|brought|bought|caught|taught|begun|chosen|broken|spoken|stolen|driven|eaten|fallen|forgotten|gotten|hidden|ridden|risen|sung|swum|thrown|worn|won|heard|felt|read|said|paid|sold|understood|become|come|run|hit|cut|shut|torn|drawn|grown|flown|blown';
const PR_PASSIVE = new RegExp('\\b(?:am|is|are|was|were|be|been|being)\\s+(?:\\w+ly\\s+)?(?:\\w+ed|' + PR_IRREG + ')\\b', 'gi');
const PR_DUP = /(?<![\p{L}\p{M}\u200C])([\p{L}\p{M}]{2,})(\s+)\1(?![\p{L}\p{M}\u200C])/giu;
const NOT_LATIN = /(?!\p{Script=Latin})\p{L}/u;


function proseSentences(text) {
  const out = []; let start = 0;
  const re = /[.!?…؟۔।]+["'”’»)\]]*(?=\s|$)|[。！？]+[”’」』）]*/g; let m;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    const tok = (/(\S+)$/.exec(text.slice(start, m.index)) || [])[1] || '';
    if (m[0][0] === '.' && m[0].length === 1 && PR_ABBR.test(tok + '.')) continue;
    const nx = text.slice(end).trimStart()[0];
    if (m[0][0] === '.' && nx && /\p{Ll}/u.test(nx)) continue;
    out.push([start, end]); start = end;
  }
  if (text.slice(start).trim()) out.push([start, text.length]);
  return out;
}
// Why a mark is there, in words, for the tooltip when the pointer rests on it.
const TIP = {
  long: (n, lim) => 'Long sentence: ' + n + ' words (your limit is ' + lim + '). Consider shortening it or splitting it in two.',
  vlong: (n, lim) => 'Very long sentence: ' + n + ' words (marked from ' + lim + '). It is hard to follow; split it.',
  adv: (w) => 'Adverb: “' + w + '”. Often a stronger verb says the same thing.',
  pas: (w) => 'Passive voice: “' + w + '”. Active voice is usually clearer: say who does the action.',
  fill: (w) => 'Filler word: “' + w + '”. It adds little; try cutting it.',
  dup: (w) => 'Doubled word: “' + w + '”. Probably a typo.',
};
function proseLine(text, off, ps, out) {
  const t = text.trimStart();
  if (!t || /^(#|```|\||>|---|===)/.test(t)) return;
  for (const [a, b] of proseSentences(text)) {
    const s = text.slice(a, b), lead = s.length - s.trimStart().length, body = s.trim();
    if (!body) continue;
    const from = off + a + lead, words = wordsOf(body).length;
    const add = (i, len, cls, tip) => out.push({ from: from + i, to: from + i + len, cls, tip });
    if (ps.long) { if (words >= ps.vlong) add(0, body.length, 'wr-pr-vlong', TIP.vlong(words, ps.vlong)); else if (words >= ps.longN) add(0, body.length, 'wr-pr-long', TIP.long(words, ps.longN)); }
    let m;
    if (ps.dup) { PR_DUP.lastIndex = 0; while ((m = PR_DUP.exec(body))) add(m.index, m[0].length, 'wr-pr-dup', TIP.dup(m[0])); }
    if (NOT_LATIN.test(body)) continue;   // the checks below are for English
    if (ps.adv) { const re = /\b([a-z]+ly)\b/gi; while ((m = re.exec(body))) if (!PR_NOT_ADV.has(m[1].toLowerCase()) && m[1].length > 4) add(m.index, m[0].length, 'wr-pr-adv', TIP.adv(m[0])); }
    if (ps.pas) { PR_PASSIVE.lastIndex = 0; while ((m = PR_PASSIVE.exec(body))) add(m.index, m[0].length, 'wr-pr-pas', TIP.pas(m[0])); }
    if (ps.fill) { const re = /\b[a-z]+\b/gi; while ((m = re.exec(body))) if (PR_FILLER.has(m[0].toLowerCase())) add(m.index, m[0].length, 'wr-pr-fill', TIP.fill(m[0])); }
  }
}
function syllables(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}
// The commonest English words. Real English is a quarter or more of these; other languages in Latin letters hardly have any.
const EN_COMMON = new Set('the and of to in was he she it that his her they with you had for on at is not be as but i we my him from this have by there were said what so out up when all one them if no'.split(' '));
// Reading grade (Flesch-Kincaid) for English text; for other languages only the average sentence length.
function proseStats(text, ps) {
  const body = String(text).replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/```[\s\S]*?```/g, ' ').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/[*_`>#]/g, '');
  let sents = 0, words = 0, syl = 0, long = 0, latin = 0, other = 0, english = 0;
  for (const line of body.split('\n')) {
    if (!line.trim() || /^\s*\|/.test(line)) continue;
    for (const [a, b] of proseSentences(line)) {
      const ws = wordsOf(line.slice(a, b));
      if (!ws.length) continue;
      sents++; words += ws.length; if (ws.length >= ps.longN) long++;
      for (const w of ws) { if (/^[a-z'’-]+$/i.test(w)) { latin++; syl += syllables(w); if (EN_COMMON.has(w.toLowerCase())) english++; } else if (/^\p{L}/u.test(w)) other++; }
    }
  }
  if (!sents) return null;
  const avg = words / sents;
  const isEnglish = latin > other && (latin < 25 || english / latin >= 0.15);   // a short text gets the benefit of the doubt
  const grade = isEnglish ? Math.max(0, 0.39 * avg + 11.8 * (syl / latin) - 15.59) : null;
  return { sents, words, long, avg, grade };
}

// The marks for the prose check in the visible ranges: [{ from, to, cls, tip }] (tip says why; cls is wr-pr-long, wr-pr-vlong, wr-pr-adv, ...).
// ps: the prose settings (on, long, longN, vlong, dup, adv, pas, fill).
function proseMarks(doc, visibleRanges, ps) {
  const out = [];
  if (!ps || !ps.on) return out;
  const fmEnd = frontmatterEnd(doc);
  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (line.number > fmEnd && line.text.length) proseLine(line.text, line.from, ps, out);
      pos = line.to + 1;
    }
  }
  return out.filter((r) => r.to > r.from);
}

module.exports = { proseSentences, proseLine, proseStats, proseMarks, syllables };
