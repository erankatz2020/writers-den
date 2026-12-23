'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { lineTypes, scriptMode } = require('../src/logic/fountain');
const flow = require('../src/logic/script-flow');
const { scriptPages, parseScript } = require('../src/logic/script-layout');
const { scriptLength, fmtLength } = require('../src/logic/script-compile');
const { speeches, focusLines, characterReport } = require('../src/logic/script-report');
const { scriptKindOf } = require('../src/logic/project');
const { scriptDocx } = require('../src/logic/script-export');

const STAGE = 'ACT ONE\n\nSCENE 2 - A KITCHEN\n\nAct normally.\n\nANNA\n(softly)\nIt is late.\n';
const COMIC = 'PAGE ONE\n\nPANEL 1\nWide shot of a town.\nZARA (OS): Hello!\n@דנה: שלום\nCAPTION: Later.\nSFX: BOOM\nNote: not caps\n';

test('the element set comes from the note, then the project', () => {
  assert.strictEqual(scriptMode({ 'den-script': 'comic' }, { kind: 'stageplay' }), 'comic');
  assert.strictEqual(scriptMode({}, { kind: 'stageplay' }), 'stage');
  assert.strictEqual(scriptMode({}, { kind: 'comic' }), 'comic');
  assert.strictEqual(scriptMode({}, { kind: 'book' }), 'screenplay');
  assert.strictEqual(scriptMode(null, null), 'screenplay');
  assert.deepStrictEqual([scriptKindOf({ kind: 'comic' }).unit, scriptKindOf({ kind: 'stageplay' }).unit, scriptKindOf({ kind: 'book' })], ['page', 'scene', null]);
});

test('stage play: ACT and SCENE in capitals are headings, nothing else is', () => {
  assert.deepStrictEqual(lineTypes(STAGE.split('\n'), -1, 'stage').filter((t) => t !== 'blank'), ['heading', 'heading', 'action', 'character', 'parenthetical', 'dialogue']);
  assert.strictEqual(lineTypes(['INT. KITCHEN - DAY'], -1, 'stage')[0], 'action');   // no INT./EXT. in a stage play
  assert.strictEqual(lineTypes(['INT. KITCHEN - DAY'], -1)[0], 'heading');
});

test('comic script: page, panel, speech, caption, sound effect, description', () => {
  assert.deepStrictEqual(lineTypes(COMIC.split('\n'), -1, 'comic').filter((t) => t !== 'blank'), ['page', 'panel', 'description', 'speech', 'speech', 'caption', 'sfx', 'description']);
});

test('Tab, Return and conversions follow the set', () => {
  assert.strictEqual(flow.label('action', 'stage'), 'Stage direction');
  assert.strictEqual(flow.label('speech', 'comic'), 'Dialogue');
  assert.strictEqual(flow.label('action'), 'Action');
  assert.deepStrictEqual(['action', 'character', 'heading'].map((t) => flow.nextOnTab(t, false, 'stage')), ['character', 'heading', 'action']);   // no transition in a stage play
  assert.strictEqual(flow.nextOnTab('action', false), 'character');
  assert.strictEqual(flow.nextOnTab('description', false, 'comic'), 'speech');
  assert.strictEqual(flow.nextOnTab('page', false, 'comic'), 'description');
  assert.deepStrictEqual(flow.onReturn('page', 'comic'), ['panel', true]);
  assert.strictEqual(flow.convert('', 'heading', 'stage'), 'ACT ');
  assert.strictEqual(flow.convert('PAGE ONE', 'panel', 'comic'), 'PANEL ONE');
  assert.strictEqual(flow.convert('boom', 'sfx', 'comic'), 'SFX: BOOM');
  assert.strictEqual(flow.convert('x', 'caption', 'comic'), 'CAPTION: x');
  assert.strictEqual(flow.convert('', 'heading'), 'INT. ');
});

test('layout: a stage play centres names and headings; a comic hangs its speeches', () => {
  const st = scriptPages(STAGE, { mode: 'stage' })[0].lines.filter((l) => !l.blank).map((l) => [l.ind, l.segs.map((s) => s.text).join('')]);
  assert.deepStrictEqual(st[0], [26, 'ACT ONE']);
  assert.deepStrictEqual(st[3], [28, 'ANNA']);
  assert.strictEqual(st[2][0], 12);   // the stage direction is indented
  assert.ok(parseScript(STAGE, { mode: 'stage' })[2].lines[0].every((r) => r.i));   // and in italics
  const co = scriptPages('PAGE ONE\n\nPANEL 1\nZARA (OS): ' + 'word '.repeat(30) + '\n', { mode: 'comic' })[0].lines.filter((l) => !l.blank);
  assert.strictEqual(co[2].ind, 0); assert.strictEqual(co[3].ind, 4);
  assert.strictEqual(co[2].segs[0].b, true);
});

test('Word: the same sets come out as paragraphs', () => {
  const d = scriptDocx(COMIC, { mode: 'comic' });
  assert.ok(d.length > 500);
  assert.doesNotThrow(() => scriptDocx(STAGE, { mode: 'stage' }));
});

test('length: comic pages and panels; a stage play in pages', () => {
  assert.strictEqual(fmtLength(scriptLength('PAGE ONE\n\nPANEL 1\nx\n\nPANEL 2\ny\n\nPAGE TWO\n\nPANEL 1\nz', 'comic'), 'comic'), '2 comic pages · 3 panels');
  assert.strictEqual(fmtLength(scriptLength('', 'comic'), 'comic'), 'No pages yet');
  assert.match(fmtLength(scriptLength(STAGE, 'stage'), 'stage'), /pages? · about \d+ min/);
});

test('reports and focus work for a comic script', () => {
  const s = speeches(COMIC, 'comic');
  assert.deepStrictEqual(s.map((x) => [x.name, x.words]), [['ZARA', 1], ['דנה', 1]]);
  assert.deepStrictEqual([...focusLines(COMIC.split('\n'), 'zara', 'comic')], [4]);
  assert.match(characterReport([{ name: 'Page 1', text: COMIC }], { mode: 'comic' }), /\| ZARA \| 1 \| 1 \| 1 \| \[\[Page 1\]\] \|/);
});
