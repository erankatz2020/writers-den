'use strict';
// Fountain, the plain-text screenplay syntax (fountain.io), read line by line: which element each line of a note is. A script stays
// an ordinary markdown file; Highland, Final Draft and other script apps open the same text. No editor, no Obsidian.
// Characters are never guessed from a language's letters: a line is a character name only when it has CAPITAL letters (a language
// without capitals needs the forced "@" mark), and nothing here tests for one language.

const HEADING = /^(?:INT|EXT|EST|INT\.?\s?\/\s?EXT|I\s?\/\s?E)(?:\.|\s)/i;
const isCapital = (s) => s === s.toUpperCase() && s !== s.toLowerCase();   // has letters with case, and none of them lower case
// A script file: .fountain.md or .fountain, or the property den-type: script (so prose and script files can share a project).
function isScript(path, fm) {
  const p = String(path || '').toLowerCase();
  return p.endsWith('.fountain.md') || p.endsWith('.fountain') || !!(fm && String(fm['den-type'] || '').toLowerCase() === 'script');
}

// The element of every line: 'meta' (the properties), 'blank', 'heading', 'action', 'character', 'parenthetical', 'dialogue',
// 'transition', 'centered', 'section', 'synopsis', 'note', 'pagebreak', 'lyrics', 'boneyard'.
// open: the number (from 0) of the line being typed on, so a name still waiting for its dialogue already shows as a character.
function lineTypes(lines, open) {
  const out = new Array(lines.length).fill('action');
  let i = 0;
  if (lines.length && lines[0].trim() === '---') {
    for (let j = 1; j < Math.min(lines.length, 200); j++) if (lines[j].trim() === '---') { for (let k = 0; k <= j; k++) out[k] = 'meta'; i = j + 1; break; }
  }
  let inBone = false, inDialogue = false;
  const blankAt = (n) => n < 0 || n >= lines.length || !lines[n].trim();
  for (; i < lines.length; i++) {
    const raw = lines[i], t = raw.trim();
    if (inBone) { out[i] = 'boneyard'; if (t.includes('*/')) inBone = false; continue; }
    if (t.startsWith('/*') && !t.includes('*/')) { out[i] = 'boneyard'; inBone = true; continue; }
    if (!t) { out[i] = 'blank'; inDialogue = false; continue; }
    const prevBlank = i === 0 || out[i - 1] === 'blank' || out[i - 1] === 'meta';
    if (/^={3,}$/.test(t)) { out[i] = 'pagebreak'; inDialogue = false; continue; }
    if (inDialogue) { out[i] = /^\(.*\)$/.test(t) ? 'parenthetical' : 'dialogue'; continue; }
    if (t.startsWith('#')) { out[i] = 'section'; continue; }
    if (/^=(?!==)/.test(t)) { out[i] = 'synopsis'; continue; }
    if (/^\[\[.*\]\]$/.test(t)) { out[i] = 'note'; continue; }
    if (t.startsWith('~')) { out[i] = 'lyrics'; continue; }
    if (t.startsWith('!')) { out[i] = 'action'; continue; }
    if (prevBlank && t.startsWith('@')) { out[i] = 'character'; inDialogue = !blankAt(i + 1) || i === open; continue; }
    if (prevBlank && /^\.(?!\.)/.test(t)) { out[i] = 'heading'; continue; }
    if (t.startsWith('>')) { out[i] = t.endsWith('<') ? 'centered' : 'transition'; continue; }
    if (prevBlank && HEADING.test(t)) { out[i] = 'heading'; continue; }
    if (prevBlank && isCapital(t) && /TO:$/.test(t) && blankAt(i + 1)) { out[i] = 'transition'; continue; }
    const name = t.replace(/\s*\^$/, '').replace(/\s*\([^)]*\)\s*$/, '');
    if (prevBlank && name && isCapital(name) && (!blankAt(i + 1) || i === open)) { out[i] = 'character'; inDialogue = !blankAt(i + 1); continue; }
    out[i] = 'action';
  }
  return out;
}

// The scenes of a script: each heading line, with the synopsis line (= ...) that follows it, if any.
function scenes(lines) {
  const ty = lineTypes(lines), out = [];
  ty.forEach((t, i) => {
    if (t !== 'heading') return;
    let syn = ''; for (let j = i + 1; j < lines.length && ty[j] !== 'blank'; j++) if (ty[j] === 'synopsis') { syn = lines[j].trim().replace(/^=\s*/, ''); break; }
    out.push({ line: i, heading: lines[i].trim().replace(/^\./, ''), synopsis: syn });
  });
  return out;
}

module.exports = { isScript, isCapital, lineTypes, scenes };
