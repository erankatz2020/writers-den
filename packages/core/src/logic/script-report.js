'use strict';
// Who says what in a script: the speeches of each character, counted (reports) and found (dialogue focus, a character's lines on
// their own). Pure text rules (no Obsidian). Names are compared as written, in capitals where the language has them; nothing here
// tests for one language's letters.
const { lineTypes } = require('./fountain');
const { baseName } = require('./script-suggest');
const { inlineRuns, runsText } = require('./script-layout');

const plain = (s) => runsText(inlineRuns(s)).trim();
const words = (s) => (s.match(/\S+/g) || []).length;

// Every speech in a script text: [{ name, line, end, parts: [{ t: 'parenthetical'|'dialogue', text }], words }]. line and end are the
// 0-based lines of the character name and of the speech's last line.
function speeches(text, mode) {
  const lines = String(text || '').split(/\r?\n/), ty = lineTypes(lines, undefined, mode), out = [];
  if (mode === 'comic') {   // NAME: words, one line each (a caption or sound effect is nobody's)
    lines.forEach((l, i) => {
      if (ty[i] !== 'speech') return;
      const m = /^@?([^:]+?)\s*:\s*([\s\S]*)$/.exec(l.trim()), t = m ? plain(m[2]) : '';
      if (m && baseName(m[1])) out.push({ name: baseName(m[1]), line: i, end: i, parts: [{ t: 'dialogue', text: t }], words: words(t) });
    });
    return out;
  }
  for (let i = 0; i < lines.length; i++) {
    if (ty[i] !== 'character') continue;
    const name = baseName(lines[i]), parts = []; let j = i + 1, w = 0;
    for (; j < lines.length && (ty[j] === 'dialogue' || ty[j] === 'parenthetical'); j++) {
      const t = plain(lines[j]); if (!t) continue;
      if (ty[j] === 'parenthetical') parts.push({ t: 'parenthetical', text: t });
      else { parts.push({ t: 'dialogue', text: t }); w += words(t); }
    }
    if (name) out.push({ name, line: i, end: j - 1, parts, words: w });
    i = j - 1;
  }
  return out;
}

// The lines (0-based) of one character's speeches, name line to last line, as a Set. For the dialogue focus: everything else dims.
function focusLines(lines, name, mode) {
  const want = baseName(name), set = new Set();
  if (!want) return set;
  const ty = lineTypes(lines, undefined, mode);
  if (mode === 'comic') { lines.forEach((l, i) => { const m = ty[i] === 'speech' && /^@?([^:]+?)\s*:/.exec(l.trim()); if (m && baseName(m[1]) === want) set.add(i); }); return set; }
  for (let i = 0; i < lines.length; i++) {
    if (ty[i] !== 'character' || baseName(lines[i]) !== want) continue;
    set.add(i);
    for (let j = i + 1; j < lines.length && (ty[j] === 'dialogue' || ty[j] === 'parenthetical'); j++) set.add(j);
  }
  return set;
}

// Counts per character over scenes [{ name, text }]: [{ name, speeches, words, scenes: [scene names], first }], most words first.
function characterStats(scenes, mode) {
  const by = new Map();
  for (const sc of scenes) for (const sp of speeches(sc.text, mode)) {
    let c = by.get(sp.name); if (!c) { c = { name: sp.name, speeches: 0, words: 0, scenes: [], first: sc.name }; by.set(sp.name, c); }
    c.speeches++; c.words += sp.words; if (!c.scenes.includes(sc.name)) c.scenes.push(sc.name);
  }
  return [...by.values()].sort((a, b) => b.words - a.words || b.speeches - a.speeches || a.name.localeCompare(b.name));
}

const link = (n) => '[[' + n + ']]';
// The character report as a note: one row per character. wikiNames: the names (as written) of the project's character entries; a
// speaker with an entry of the same name (in capitals) links to it.
function characterReport(scenes, o) {
  o = o || {};
  const stats = characterStats(scenes, o.mode), wiki = new Map((o.wikiNames || []).map((n) => [n.toUpperCase(), n]));
  const rows = stats.map((c) => '| ' + (wiki.has(c.name) ? link(wiki.get(c.name)) : c.name) + ' | ' + c.speeches + ' | ' + c.words + ' | ' + c.scenes.length + ' | ' + c.scenes.map(link).join(', ') + ' |');
  const total = stats.reduce((a, c) => a + c.words, 0);
  return '---\ntype: report\n---\n\n# Character report' + (o.title ? ': ' + o.title : '') + '\n\nWho speaks, how much, and where, from ' + scenes.length + (scenes.length === 1 ? ' scene' : ' scenes') + '. Made by Writer\u2019s Den; making it again replaces this note.\n\n'
    + (stats.length ? '| Character | Speeches | Words | Scenes | Where |\n|---|---:|---:|---:|---|\n' + rows.join('\n') + '\n\nIn all ' + total + ' words of dialogue.\n' : 'Nobody speaks yet.\n');
}

// One character's lines, scene by scene, as a note (for a read-through).
function dialogueNote(scenes, name, o) {
  const want = baseName(name); let n = 0, w = 0, body = '';
  for (const sc of scenes) {
    const mine = speeches(sc.text, o && o.mode).filter((s) => s.name === want);
    if (!mine.length) continue;
    body += '## ' + link(sc.name) + '\n\n';
    for (const s of mine) { n++; w += s.words; body += s.parts.map((p) => (p.t === 'parenthetical' ? '*' + p.text.replace(/\*/g, '') + '*' : p.text)).join('\n') + '\n\n'; }
  }
  return '---\ntype: report\n---\n\n# Dialogue: ' + want + ((o && o.title) ? ' (' + o.title + ')' : '') + '\n\n' + (n ? n + (n === 1 ? ' speech, ' : ' speeches, ') + w + ' words. Made by Writer\u2019s Den; making it again replaces this note.\n\n' + body.replace(/\n+$/, '\n') : 'No speeches by ' + want + ' yet.\n');
}

module.exports = { speeches, focusLines, characterStats, characterReport, dialogueNote };
