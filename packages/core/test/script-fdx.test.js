'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { scriptFdx, fdxToFountain, splitScript, takeTitlePage, sceneFileName } = require('../src/logic/script-fdx');

const SCRIPT = 'INT. KITCHEN - DAY\n\nAnna **stirs** a *pot* and _waits_.\n\nANNA\n(quietly)\nIt is *ready*.\n\nCUT TO:\n\n===\n\nEXT. GARDEN - NIGHT\n\n>THE END<\n';

test('export: elements, styles, scene numbers and the title page', () => {
  const x = scriptFdx(SCRIPT, { sceneNumbers: true, titlePage: true, title: 'My & Film', author: 'Dana' });
  assert.match(x, /<FinalDraft DocumentType="Script"/);
  assert.match(x, /<Paragraph Type="Scene Heading" Number="1"><Text>INT\. KITCHEN - DAY<\/Text>/);
  assert.match(x, /<Text Style="Bold">stirs<\/Text>/);
  assert.match(x, /<Text Style="Italic">pot<\/Text>/);
  assert.match(x, /<Text Style="Underline">waits<\/Text>/);
  assert.match(x, /<Paragraph Type="Character"><Text>ANNA<\/Text>/);
  assert.match(x, /<Paragraph Type="Parenthetical"><Text>\(quietly\)<\/Text>/);
  assert.match(x, /<Paragraph Type="Transition"><Text>CUT TO:<\/Text>/);
  assert.match(x, /StartsNewPage="Yes" Number="2"/);
  assert.match(x, /Alignment="Center"/);
  assert.match(x, /<TitlePage>[\s\S]*My &amp; Film[\s\S]*Dana/);
  assert.doesNotMatch(scriptFdx(SCRIPT, {}), /TitlePage|Number=/);
});

test('import: an exported file comes back as the same script', () => {
  const back = fdxToFountain(scriptFdx(SCRIPT, { titlePage: true, title: 'T', author: 'Dana' }));
  assert.strictEqual(back.title, 'T');
  assert.strictEqual(back.author, 'Dana');
  assert.match(back.text, /^INT\. KITCHEN - DAY\n\nAnna \*\*stirs\*\* a \*pot\* and _waits_\./);
  assert.match(back.text, /\nANNA\n\(quietly\)\nIt is \*ready\*\.\n/);
  assert.match(back.text, /\n\nCUT TO:\n/);
  assert.match(back.text, /\n===\n\nEXT\. GARDEN - NIGHT/);
  assert.match(back.text, /> THE END </);
});

test('import: odd paragraphs are forced so Fountain reads them the same way', () => {
  const xml = '<FinalDraft><Content>'
    + '<Paragraph Type="Scene Heading" Number="7"><Text>Kitchen</Text></Paragraph>'
    + '<Paragraph Type="Action"><Text>SUDDENLY\nA door.</Text></Paragraph>'
    + '<Paragraph Type="Character"><Text>דנה</Text></Paragraph>'
    + '<Paragraph Type="Dialogue"><Text>שלום &amp; hi</Text></Paragraph>'
    + '<Paragraph Type="Character"><Text>Bob</Text></Paragraph><Paragraph Type="Dialogue"><Text>ok</Text></Paragraph>'
    + '</Content></FinalDraft>';
  const t = fdxToFountain(xml).text;
  assert.match(t, /^\.Kitchen\n/);
  assert.match(t, /\n!SUDDENLY\nA door\.\n/);
  assert.match(t, /\n@דנה\nשלום & hi\n/);
  assert.match(t, /\n@Bob\nok\n/);
  assert.match(fdxToFountain(xml, { keepNumbers: true }).text, /^\.Kitchen #7#\n/);
  assert.throws(() => fdxToFountain('<html></html>'), /Final Draft/);
});

test('import: dual dialogue marks the second speaker', () => {
  const xml = '<FinalDraft><Content><DualDialogue>'
    + '<Paragraph Type="Character"><Text>A</Text></Paragraph><Paragraph Type="Dialogue"><Text>one</Text></Paragraph>'
    + '<Paragraph Type="Character"><Text>B</Text></Paragraph><Paragraph Type="Dialogue"><Text>two</Text></Paragraph>'
    + '</DualDialogue></Content></FinalDraft>';
  assert.match(fdxToFountain(xml).text, /^A\none\n\nB \^\ntwo\n$/);
});

test('split: one scene per heading; the lead-in and sections go with their scene', () => {
  const t = 'Title: Big Film\nAuthor: Dana\n\nFADE IN:\n\nINT. A - DAY\n\nText one.\n\n# Act Two\n\nEXT. B - NIGHT #4#\n\nText two.\n\n.THE DOCK\n\nText three.\n';
  const r = splitScript(t);
  assert.strictEqual(r.meta.title, 'Big Film');
  assert.strictEqual(r.meta.author, 'Dana');
  assert.strictEqual(r.scenes.length, 3);
  assert.match(r.scenes[0].text, /^FADE IN:\n\nINT\. A - DAY\n\nText one\.\n$/);
  assert.match(r.scenes[1].text, /^# Act Two\n\nEXT\. B - NIGHT #4#/);
  assert.strictEqual(r.scenes[2].heading, '.THE DOCK');
  assert.strictEqual(r.scenes.map((s) => s.text).join('').includes('Act Two'), true);
});

test('split: no heading is one scene; a first line "FADE IN:" is not a title page', () => {
  assert.strictEqual(splitScript('Just some action.\n').scenes.length, 1);
  assert.deepStrictEqual(takeTitlePage('FADE IN:\n\nINT. X - DAY\n').meta, {});
  assert.strictEqual(splitScript('').scenes.length, 0);
  assert.strictEqual(splitScript('---\nden-type: script\n---\nINT. X - DAY\n\nHi.\n').scenes.length, 1);
});

test('file names: numbered, with the heading, safe characters only', () => {
  assert.strictEqual(sceneFileName('INT./EXT. CAR: "NIGHT" #3#', 12), 'Scene 12 - INT.-EXT. CAR NIGHT');
  assert.strictEqual(sceneFileName('', 2), 'Scene 2');
  assert.strictEqual(sceneFileName('.לילה', 3), 'Scene 3 - לילה');
});

test('import into a folder: scene notes after the ones already there', async () => {
  const { importScriptText } = require('../src/ui/script-import');
  const made = [];
  const have = new Set(['Scenes/Scene 1.md']);
  const host = { files: { get: (p) => (have.has(p) ? { path: p } : null), create: async (p, t) => { have.add(p); made.push([p, t]); } } };
  const folder = { path: 'Scenes', children: [{ basename: 'Scene 1', name: 'Scene 1.md', extension: 'md' }, { name: '_order.md', basename: '_order', extension: 'md' }] };
  const r = await importScriptText(host, folder, 'film.fountain', 'Title: X\nAuthor: Dana\n\nINT. A - DAY\n\nHi.\n\nEXT. B - DAY\n\nBye.\n');
  assert.strictEqual(r.count, 2); assert.strictEqual(r.author, 'Dana');
  assert.deepStrictEqual(made.map((m) => m[0]), ['Scenes/Scene 2 - INT. A - DAY.md', 'Scenes/Scene 3 - EXT. B - DAY.md']);
  assert.match(made[0][1], /^---\nden-type: script\nflag: draft\n---\n\nINT\. A - DAY\n\nHi\.\n$/);
  await assert.rejects(() => importScriptText(host, folder, 'pic.png', 'x'), /Choose a Final Draft/);
  await assert.rejects(() => importScriptText(host, folder, 'e.fountain', '  \n'), /nothing to import/);
});
