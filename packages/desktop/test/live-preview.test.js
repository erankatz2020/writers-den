'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EditorState } = require('@codemirror/state');
const { ensureSyntaxTree } = require('@codemirror/language');
const { markdown, markdownLanguage } = require('@codemirror/lang-markdown');
const { previewRanges } = require('../src/live-preview');
const { createEmbeds, createPictures } = require('../src/embeds');
const { language } = require('../src/script-note');
const { tablesOf } = require('../src/tables');
const { exFindImages } = require('../../core/src/logic/export');

// A new editor reads the text for 20 ms at most, so a slow computer may not have read all of it. Read to the end, and take
// the state that knows it.
const parsed = (s) => { ensureSyntaxTree(s, s.doc.length, 5000); return s.update({}).state; };
function state(doc, caret) {
  return parsed(EditorState.create({ doc, selection: { anchor: caret === undefined ? doc.length : caret }, extensions: [markdown({ base: markdownLanguage })] }));
}
// The note as it reads once the hidden marks are gone.
function seen(doc, caret, focused = true) {
  let out = doc;
  const gone = previewRanges(state(doc, caret), 0, doc.length, focused).filter((r) => r.type === 'hide').sort((a, b) => b.from - a.from);
  for (const r of gone) out = out.slice(0, r.from) + out.slice(r.to);
  return out;
}

test('marks are hidden away from the caret', () => {
  assert.equal(seen('# Title\n**bold** *it* ~~no~~ `c` ==hi== <u>un</u>\nend'), 'Title\nbold it no c hi un\nend');
  assert.equal(seen('see [[Dana|her]] and [[Bank]] and [site](https://example.com)\nend'), 'see her and Bank and site\nend');
  assert.equal(seen('> quoted\n\nend'), 'quoted\n\nend');
});

test('the source shows where the caret is, and only there', () => {
  assert.equal(seen('**one** and **two**', 3), '**one** and two');
  assert.equal(seen('# Title\nx', 2), '# Title\nx');
  assert.equal(seen('[[Bank]] x', 3), '[[Bank]] x');
  assert.equal(seen('**one**', 3, false), 'one');
});

test('links carry their target only when shown as links', () => {
  const link = previewRanges(state('[[Notes/Dana|her]]\nx'), 0).find((r) => r.cls === 'wd-link');
  assert.equal(link.link, 'Notes/Dana');
});

test('code, embeds and properties are left as written', () => {
  const doc = '---\ntitle: **x**\n---\n`[[a]] **b**`\n![[pic.png]]\n```\n==c==\n```\nend';
  assert.equal(seen(doc), '---\ntitle: **x**\n---\n[[a]] **b**\n![[pic.png]]\n```\n==c==\n```\nend');
});

test('lists, tasks and rules are drawn', () => {
  const types = previewRanges(state('- a\n- [x] b\n\n***\n\n1. c\nend'), 0).filter((r) => ['bullet', 'task', 'rule'].includes(r.type));
  assert.deepEqual(types.map((r) => r.type), ['bullet', 'task', 'rule']);
  assert.equal(types[1].done, true);
});

test('pictures and embeds are found, with their Markdown where the caret is', () => {
  const find = (doc, caret) => previewRanges(state(doc, caret), 0).filter((r) => r.type === 'embed').map((r) => [doc.slice(r.from, r.to), r.img.target, r.shown]);
  assert.deepEqual(find('![[pic.png|200]]\n![a](b.png) `![[no.png]]`\nend'), [['![[pic.png|200]]', 'pic.png', false], ['![a](b.png)', 'b.png', false]]);
  assert.deepEqual(find('![[pic.png]]\nend', 4), [['![[pic.png]]', 'pic.png', true]]);
});

test('tables are found with their places, not in the properties or in code', () => {
  const doc = '---\nx: a | b\n---\ntext\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```\n| A | B |\n|---|---|\n```\n';
  const [t, ...more] = tablesOf(state(doc).doc);
  assert.equal(more.length, 0);
  assert.equal(doc.slice(t.from, t.to), '| A | B |\n|---|---|\n| 1 | 2 |');
});

test('what an embed names: a picture, a note, or why it is not shown', () => {
  const files = { 'a.png': { path: 'a.png', extension: 'png' }, Mira: { path: 'Mira.md', extension: 'md' }, 'x.pdf': { path: 'x.pdf', extension: 'pdf' }, Me: { path: 'Me.md', extension: 'md' } };
  const embeds = createEmbeds({ files: { resolveLink: (n) => files[n] || null }, pictures: null, source: () => 'Me.md' });
  const find = (text) => embeds.find(exFindImages(text)[0].img);
  assert.deepEqual(find('![[a.png|100]]'), { kind: 'picture', file: files['a.png'] });
  assert.deepEqual(find('![[Mira#Early life]]'), { kind: 'note', file: files.Mira, sub: 'Early life' });
  assert.equal(find('![[x.pdf]]'), null);
  for (const text of ['![[gone.png]]', '![[Me]]', '![](https://example.com/a.png)']) assert.ok(find(text).why, text);
});

test('a picture file is read once, and again when it changes', async () => {
  let reads = 0;
  const png = new Uint8Array(32); png.set([0x89, 0x50, 0x4E, 0x47]); png[19] = 40; png[23] = 20;
  const gone = [], win = { Blob, URL: { createObjectURL: () => 'blob:' + ++reads, revokeObjectURL: (u) => gone.push(u) } };
  const pictures = createPictures({ readBinary: async (f) => (f.path === 'bad.png' ? new Uint8Array(4) : png).buffer }, win);
  const file = { path: 'a.png', stat: { mtime: 1, size: 32 } };
  const [a, b] = await Promise.all([pictures.load(file), pictures.load(file)]);
  assert.deepEqual([a, b], [{ url: 'blob:1', w: 40, h: 20 }, a]);
  file.stat.mtime = 2;
  assert.equal((await pictures.load(file)).url, 'blob:2');
  assert.deepEqual(gone, ['blob:1']);
  await assert.rejects(pictures.load({ path: 'bad.png', stat: { mtime: 1, size: 4 } }), /cannot be shown/);
});

test('in a script only the marks inside a line are Markdown', () => {
  const doc = '# ACT ONE\n\nMira *runs* _fast_.\n===\n\n> FADE OUT.\n\n[[check the date]]\n\n- a list\n\nend';
  const s = parsed(EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [language(true)] }));
  const got = previewRanges(s, 0, doc.length);
  assert.deepEqual(got.filter((r) => r.type !== 'hide').map((r) => [doc.slice(r.from, r.to), r.cls]), [['*runs*', 'wd-em'], ['_fast_', 'wd-underline']]);
  assert.equal(got.filter((r) => r.type === 'hide').length, 4);
});
