'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EditorState } = require('@codemirror/state');
const { ensureSyntaxTree } = require('@codemirror/language');
const { markdown, markdownLanguage } = require('@codemirror/lang-markdown');
const { previewRanges } = require('../src/live-preview');

function state(doc, caret) {
  const s = EditorState.create({ doc, selection: { anchor: caret === undefined ? doc.length : caret }, extensions: [markdown({ base: markdownLanguage })] });
  ensureSyntaxTree(s, doc.length, 5000);
  return s;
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
