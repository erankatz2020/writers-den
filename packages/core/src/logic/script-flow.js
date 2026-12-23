'use strict';
// The Tab and Return flow of a script, like Scrivener and Final Draft: which element comes next, and the edit that makes a line
// into another element. Pure text rules; the editor only applies the result. An element is one of fountain.js's line types.

const NAMES = { heading: 'Scene heading', action: 'Action', character: 'Character', parenthetical: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition', centered: 'Centered', section: 'Section', synopsis: 'Synopsis', note: 'Note', pagebreak: 'Page break', lyrics: 'Lyrics', boneyard: 'Boneyard', blank: 'Action', meta: '' };
// A stage play says stage direction and act / scene; a comic script has its own elements (see fountain.js, scriptMode).
const MODE_NAMES = {
  stage: { heading: 'Act / scene', action: 'Stage direction', blank: 'Stage direction' },
  comic: { page: 'Page', panel: 'Panel', description: 'Description', blank: 'Description', speech: 'Dialogue', caption: 'Caption', sfx: 'Sound effect' },
};
const label = (type, mode) => (MODE_NAMES[mode] && MODE_NAMES[mode][type]) || NAMES[type] || '';

// What a new line is after Return, and whether a blank line goes between (Fountain needs one before a heading, a character and
// a transition). Same as Final Draft: heading to action, character to dialogue, dialogue to action, transition to heading.
const AFTER_RETURN = { heading: ['action', true], action: ['action', true], character: ['dialogue', false], parenthetical: ['dialogue', false], dialogue: ['action', true], transition: ['heading', true], centered: ['action', true] };
const COMIC_RETURN = { page: ['panel', true], panel: ['description', false], description: ['speech', false], speech: ['speech', false], caption: ['speech', false], sfx: ['speech', false] };
function onReturn(type, mode) { return (mode === 'comic' ? COMIC_RETURN : AFTER_RETURN)[type] || null; }   // [next element, blank line between] or null (leave Return alone)

// Tab: the order of the elements a line turns into. A line after a character is dialogue or a parenthetical.
const CYCLE = ['action', 'character', 'heading', 'transition'], STAGE_CYCLE = ['action', 'character', 'heading'];
const COMIC_CYCLE = ['description', 'speech', 'caption', 'sfx', 'panel', 'page'];
function nextOnTab(type, afterCharacter, mode) {
  if (mode === 'comic') { const i = COMIC_CYCLE.indexOf(type === 'blank' ? 'description' : type); return COMIC_CYCLE[(i + 1) % COMIC_CYCLE.length]; }
  if (afterCharacter) return type === 'parenthetical' ? 'dialogue' : 'parenthetical';
  if (type === 'dialogue' || type === 'parenthetical') return 'action';
  const cycle = mode === 'stage' ? STAGE_CYCLE : CYCLE, i = cycle.indexOf(type === 'blank' ? 'action' : type);
  return cycle[(i + 1) % cycle.length];
}

// A name with no capitals to tell it apart (letters with no upper and lower case) is a character only with Fountain's "@", so the
// mark is put there for the writer, as other script software does; it is faded in the editor (editor/script-marks.js).
const needsMark = (t) => !!t && /\S/.test(t) && !t.startsWith('@') && t.toLowerCase() === t.toUpperCase();

// The text of a line once it becomes `to`. Capitals for heading, character and transition; the starting words of a heading and
// a transition when the line is empty; round brackets for a parenthetical.
function convert(text, to, mode) {
  if (mode === 'comic') {
    const c = String(text).trim().replace(/^(?:PAGE|PANEL)\b\s*/i, '').replace(/^(?:CAPTION|NARRATION|SFX)\s*:\s*/i, '');
    if (to === 'page') return 'PAGE ' + c.toUpperCase();
    if (to === 'panel') return 'PANEL ' + c;
    if (to === 'caption') return 'CAPTION: ' + c;
    if (to === 'sfx') return 'SFX: ' + c.toUpperCase();
    return c;
  }
  let t = String(text).trim().replace(/^[.@!>]/, '').replace(/<$/, '').replace(/^\((.*)\)$/, '$1').trim();
  if (/^(?:INT|EXT|EST|INT\.?\s?\/\s?EXT|I\s?\/\s?E)\.?$|^CUT TO:$|^(?:ACT|SCENE)$/i.test(t)) t = '';   // only the starting words a Tab put there
  if (to === 'heading') return (t ? t.toUpperCase() : mode === 'stage' ? 'ACT ' : 'INT. ');
  if (to === 'character') return needsMark(t) ? '@' + t : t.toUpperCase();
  if (to === 'transition') return !t ? 'CUT TO:' : /TO:$/i.test(t) ? t.toUpperCase() : '> ' + t.toUpperCase();   // "> " forces one that does not end in TO:
  if (to === 'parenthetical') return '(' + t + ')';
  if (to === 'centered') return '>' + t + '<';
  return t;
}
// The elements whose typing is shown in capitals as it is typed.
const CAPITALS = new Set(['heading', 'character', 'transition']);
const COMIC_CAPITALS = new Set(['page']);
const capitalsFor = (mode) => (mode === 'comic' ? COMIC_CAPITALS : CAPITALS);

module.exports = { label, onReturn, nextOnTab, convert, needsMark, CAPITALS, capitalsFor };
