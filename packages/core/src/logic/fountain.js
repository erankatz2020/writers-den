'use strict';
// Fountain, the plain-text screenplay syntax (fountain.io), read line by line: which element each line of a note is. A script stays
// an ordinary markdown file; Highland, Final Draft and other script apps open the same text. No editor, no Obsidian.
// Characters are never guessed from a language's letters: a line is a character name only when it has CAPITAL letters (a language
// without capitals needs the forced "@" mark), and nothing here tests for one language.

const { reads } = require('./script-words');

const HEADING = /^(?:INT|EXT|EST|INT\.?\s?\/\s?EXT|I\s?\/\s?E)(?:\.|\s)/i;
const isCapital = (s) => s === s.toUpperCase() && s !== s.toLowerCase();   // has letters with case, and none of them lower case
// A scene heading as it is, with no mark in front: INT. and EXT., or their words in another language (script-words.js).
const isHeading = (t) => HEADING.test(t) || reads('heading', t);
// A script file: .fountain.md or .fountain, or the property den-type: script (so prose and script files can share a project).
function isScript(path, fm) {
  const p = String(path || '').toLowerCase();
  return p.endsWith('.fountain.md') || p.endsWith('.fountain') || !!(fm && String(fm['den-type'] || '').toLowerCase() === 'script');
}

// A note's name as the screens show it: the .fountain of a script's file name is left out. Links and renaming use the real name.
const shownName = (file) => file.basename.replace(/(.)\.fountain$/i, '$1');

// Element sets. A screenplay is Fountain as it is; a stage play reads ACT / SCENE lines as headings (no INT./EXT.), and a comic script
// is lines of PAGE, PANEL, description, NAME: speech, CAPTION: and SFX:. A note's set comes from its property den-script
// (screenplay, stage or comic), else from its project's kind (stageplay, comic), else it is a screenplay.
const STAGE_HEAD = /^(?:(?:ACT|SCENE)\s+\S[^\n]{0,58}|PROLOGUE|EPILOGUE|INTERMISSION)$/i;
const KIND_MODE = { stageplay: 'stage', comic: 'comic', screenplay: 'screenplay' };
function scriptMode(fm, projectFm) {
  const m = String((fm && fm['den-script']) || '').toLowerCase();
  if (m === 'stage' || m === 'comic' || m === 'screenplay') return m;
  return KIND_MODE[String((projectFm && projectFm.kind) || '').toLowerCase()] || 'screenplay';
}

// The element of every line: 'meta' (the properties), 'blank', 'heading', 'action', 'character', 'parenthetical', 'dialogue',
// 'transition', 'centered', 'section', 'synopsis', 'note', 'pagebreak', 'lyrics', 'boneyard'.
// open: the number (from 0) of the line being typed on, so a name still waiting for its dialogue already shows as a character.
function lineTypes(lines, open, mode) {
  if (mode === 'comic') return comicTypes(lines);
  const isHead = mode === 'stage' ? (t) => (isCapital(t) && STAGE_HEAD.test(t)) || reads('stage', t) : isHeading;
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
    if (prevBlank && isHead(t)) { out[i] = 'heading'; continue; }
    if (prevBlank && isCapital(t) && /TO:$/.test(t) && blankAt(i + 1)) { out[i] = 'transition'; continue; }
    const name = t.replace(/\s*\^$/, '').replace(/\s*\([^)]*\)\s*$/, '');
    if (prevBlank && name && isCapital(name) && (!blankAt(i + 1) || i === open)) { out[i] = 'character'; inDialogue = !blankAt(i + 1); continue; }
    out[i] = 'action';
  }
  return out;
}

// A comic script, line by line: 'page', 'panel', 'speech' (NAME: words), 'caption', 'sfx', 'description' (anything else), plus the
// same properties, blank, section, synopsis, note and boneyard lines as Fountain.
function comicTypes(lines) {
  const out = new Array(lines.length).fill('description');
  let i = 0, inBone = false;
  if (lines.length && lines[0].trim() === '---') {
    for (let j = 1; j < Math.min(lines.length, 200); j++) if (lines[j].trim() === '---') { for (let k = 0; k <= j; k++) out[k] = 'meta'; i = j + 1; break; }
  }
  for (; i < lines.length; i++) {
    const t = lines[i].trim();
    if (inBone) { out[i] = 'boneyard'; if (t.includes('*/')) inBone = false; continue; }
    if (t.startsWith('/*') && !t.includes('*/')) { out[i] = 'boneyard'; inBone = true; continue; }
    if (!t) { out[i] = 'blank'; continue; }
    if (t.startsWith('#')) { out[i] = 'section'; continue; }
    if (/^=(?!==)/.test(t)) { out[i] = 'synopsis'; continue; }
    if (/^\[\[.*\]\]$/.test(t)) { out[i] = 'note'; continue; }
    if (/^PAGE\s+\S[^\n]{0,38}$/i.test(t) || reads('page', t)) { out[i] = 'page'; continue; }
    if ((/^PANEL\s+\S/i.test(t) && t.length < 60) || reads('panel', t)) { out[i] = 'panel'; continue; }
    if (/^SFX\s*:/i.test(t) || reads('sfx', t)) { out[i] = 'sfx'; continue; }
    if (/^(?:CAPTION|NARRATION)\s*:/i.test(t) || reads('caption', t)) { out[i] = 'caption'; continue; }
    const m = /^([^:]{1,40}?)\s*:\s*\S/.exec(t);
    if (m && (t.startsWith('@') || isCapital(m[1].replace(/^@/, '').replace(/\s*\([^)]*\)\s*$/, '').trim() || '-'))) { out[i] = 'speech'; continue; }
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

module.exports = { HEADING, shownName, isScript, isCapital, isHeading, lineTypes, scenes, scriptMode, STAGE_HEAD };
