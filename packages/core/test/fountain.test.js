'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isScript, lineTypes, scenes } = require('../src/logic/fountain');
const { onReturn, nextOnTab, convert, label } = require('../src/logic/script-flow');
const { scriptLineMarks } = require('../src/editor/script-marks');

const types = (text, open) => lineTypes(text.split('\n'), open);

test('isScript: .fountain.md, .fountain, or den-type: script', () => {
  assert.equal(isScript('A/Scene 1.fountain.md'), true);
  assert.equal(isScript('A/Scene 1.FOUNTAIN'), true);
  assert.equal(isScript('A/Scene 1.md', { 'den-type': 'script' }), true);
  assert.equal(isScript('A/Chapter 1.md', { type: 'chapter' }), false);
  assert.equal(isScript('A/Chapter 1.md'), false);
});

test('a scene: heading, action, character, parenthetical, dialogue, transition', () => {
  const t = types('INT. KITCHEN - DAY\n\nDanny waits.\n\nANNA\n(quietly)\nYou came.\n\nCUT TO:\n\nEXT. STREET - NIGHT');
  assert.deepEqual(t, ['heading', 'blank', 'action', 'blank', 'character', 'parenthetical', 'dialogue', 'blank', 'transition', 'blank', 'heading']);
});

test('the properties at the top are meta, and the text after them starts a block', () => {
  assert.deepEqual(types('---\nden-type: script\n---\nINT. ROOM - DAY'), ['meta', 'meta', 'meta', 'heading']);
});

test('forced elements: . heading, @ character, ! action, > transition, >centered<', () => {
  assert.deepEqual(types('.SNIPER SCOPE\n\n@McCLANE\nHi.\n\n!SCREAM\n\n> FADE OUT.\n\n>THE END<'),
    ['heading', 'blank', 'character', 'dialogue', 'blank', 'action', 'blank', 'transition', 'blank', 'centered']);
});

test('a line of capitals is an action when nothing follows it, unless it is the line being typed', () => {
  assert.equal(types('\nBOOM')[1], 'action');
  assert.equal(types('\nANNA', 1)[1], 'character');
});

test('character extensions and dual dialogue marks still make a character', () => {
  assert.equal(types('\nANNA (V.O.)\nHello.')[1], 'character');
  assert.equal(types('\nBRICK ^\nHello.')[1], 'character');
});

test('no language is guessed: a line with no capitals is never a character, only @ forces it', () => {
  assert.deepEqual(types('\nדני\nשלום.')[1], 'action');
  assert.deepEqual(types('\n@דני\nשלום.').slice(1), ['character', 'dialogue']);
  assert.equal(types('\nמשפט בעברית\nעוד שורה')[1], 'action');
});

test('sections, synopsis, notes, lyrics, page breaks and boneyard', () => {
  assert.deepEqual(types('# Act One\n= Danny arrives\n[[check this]]\n~la la\n===\n/* gone\nstill gone */\nBack.'),
    ['section', 'synopsis', 'note', 'lyrics', 'pagebreak', 'boneyard', 'boneyard', 'action']);
});

test('dialogue goes on until a blank line; a heading in the middle of a paragraph is only action', () => {
  assert.deepEqual(types('ANNA\nOne.\nTwo.\n\nBack.'), ['character', 'dialogue', 'dialogue', 'blank', 'action']);
  assert.equal(types('He walks.\nINT. ROOM - DAY')[1], 'action');
});

test('scenes lists the headings with their synopsis', () => {
  const s = scenes('INT. A - DAY\n= first\n\nHi.\n\nEXT. B - NIGHT'.split('\n'));
  assert.deepEqual(s, [{ line: 0, heading: 'INT. A - DAY', synopsis: 'first' }, { line: 5, heading: 'EXT. B - NIGHT', synopsis: '' }]);
});

test('Return: what a new line becomes, and whether a blank line goes between', () => {
  assert.deepEqual(onReturn('heading'), ['action', true]);
  assert.deepEqual(onReturn('character'), ['dialogue', false]);
  assert.deepEqual(onReturn('dialogue'), ['action', true]);
  assert.deepEqual(onReturn('transition'), ['heading', true]);
  assert.equal(onReturn('section'), null);
});

test('Tab cycles action, character, heading, transition; after a character it swaps dialogue and parenthetical', () => {
  assert.equal(nextOnTab('action'), 'character');
  assert.equal(nextOnTab('character'), 'heading');
  assert.equal(nextOnTab('heading'), 'transition');
  assert.equal(nextOnTab('transition'), 'action');
  assert.equal(nextOnTab('blank'), 'character');
  assert.equal(nextOnTab('dialogue', true), 'parenthetical');
  assert.equal(nextOnTab('parenthetical', true), 'dialogue');
  assert.equal(nextOnTab('dialogue'), 'action');
});

test('convert: capitals, starting words for an empty line, brackets, forced transition', () => {
  assert.equal(convert('', 'heading'), 'INT. ');
  assert.equal(convert('kitchen - day', 'heading'), 'KITCHEN - DAY');
  assert.equal(convert('anna', 'character'), 'ANNA');
  assert.equal(convert('', 'transition'), 'CUT TO:');
  assert.equal(convert('fade out.', 'transition'), '> FADE OUT.');
  assert.equal(convert('dissolve to:', 'transition'), 'DISSOLVE TO:');
  assert.equal(convert('quietly', 'parenthetical'), '(quietly)');
  assert.equal(convert('(quietly)', 'dialogue'), 'quietly');
  assert.equal(convert('@ANNA', 'action'), 'ANNA');
});

test('convert drops the starting words a Tab put on an empty line', () => {
  assert.equal(convert('INT. ', 'transition'), 'CUT TO:');
  assert.equal(convert('CUT TO:', 'character'), '');
  assert.equal(convert('INT. KITCHEN', 'character'), 'INT. KITCHEN');
});

test('label names the element for the status badge', () => {
  assert.equal(label('heading'), 'Scene heading');
  assert.equal(label('blank'), 'Action');
});

test('scriptLineMarks gives a class per visible line and leaves properties and blank lines alone', () => {
  const text = '---\nden-type: script\n---\nINT. A - DAY\n\nHi.';
  const lines = []; let from = 0; text.split('\n').forEach((t, i) => { lines.push({ number: i + 1, from, to: from + t.length, text: t }); from += t.length + 1; });
  const doc = { lines: lines.length, line: (n) => lines[n - 1], lineAt: (p) => lines.find((l) => p >= l.from && p <= l.to) || lines[lines.length - 1] };
  const m = scriptLineMarks(doc, [{ from: 0, to: text.length }], 0);
  assert.deepEqual(m.map((x) => x.cls), ['wd-sc wd-sc-heading', 'wd-sc wd-sc-action']);
  assert.equal(m[0].from, lines[3].from);
});

test('forced marks are found for fading, not on the open line', () => {
  const { forceMarks, forceLen } = require('../src/editor/script-marks');
  assert.equal(forceLen('@Danny', 'character'), 1);
  assert.equal(forceLen('.OPENING', 'heading'), 1);
  assert.equal(forceLen('..', 'heading'), 0);
  assert.equal(forceLen('Danny', 'character'), 0);
  const lines = ['', '@Danny', 'Hi.'];
  const doc = { lines: 3, line: (n) => ({ text: lines[n - 1], number: n, from: lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0), to: 0 }), lineAt: () => null };
  doc.line = (n) => { const from = lines.slice(0, n - 1).reduce((a, l) => a + l.length + 1, 0); return { text: lines[n - 1], number: n, from, to: from + lines[n - 1].length }; };
  doc.lineAt = (pos) => { for (let n = 1; n <= 3; n++) { const l = doc.line(n); if (pos <= l.to) return l; } return doc.line(3); };
  assert.deepEqual(forceMarks(doc, [{ from: 0, to: 11 }], 0), [{ from: 1, to: 2 }]);
  assert.deepEqual(forceMarks(doc, [{ from: 0, to: 11 }], 2), []);
});

test('a name with no capitals gets @ when it becomes a character', () => {
  const { convert, needsMark } = require('../src/logic/script-flow');
  assert.equal(convert('Danny', 'character'), 'DANNY');
  assert.equal(needsMark('דני'), true);
  assert.equal(needsMark('DANNY'), false);
  assert.equal(convert('דני', 'character'), '@דני');
  assert.equal(convert('@דני', 'action'), 'דני');
});

test('a screen shows a script without the .fountain of its file name', () => {
  const { shownName } = require('../src/logic/fountain');
  assert.equal(shownName({ basename: 'Page 1.fountain' }), 'Page 1');
  assert.equal(shownName({ basename: 'The fountain' }), 'The fountain');
  assert.equal(shownName({ basename: '.fountain' }), '.fountain');
});
