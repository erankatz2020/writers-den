'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { toggleInline, cycleHeading, toggleQuote } = require('../src/editor/formatting');

// "a [b] c" marks the selection with brackets, "a | c" a caret.
function parse(s) {
  if (s.includes('|')) { const at = s.indexOf('|'); return [s.replace('|', ''), at, at]; }
  const from = s.indexOf('{'), to = s.indexOf('}') - 1;
  return [s.replace('{', '').replace('}', ''), from, to];
}
function run(input, fn) {
  const [text, from, to] = parse(input);
  const r = fn(text, from, to);
  let out = text;
  for (const c of [...r.changes].sort((a, b) => b.from - a.from)) out = out.slice(0, c.from) + c.insert + out.slice(c.to);
  const { anchor, head } = r.selection;
  return anchor === head ? out.slice(0, anchor) + '|' + out.slice(anchor) : out.slice(0, anchor) + '{' + out.slice(anchor, head) + '}' + out.slice(head);
}
const inline = (kind) => (text, from, to) => toggleInline(text, from, to, kind);

test('bold goes on and comes off', () => {
  assert.equal(run('a {word} b', inline('bold')), 'a **{word}** b');
  assert.equal(run('a **{word}** b', inline('bold')), 'a {word} b');
  assert.equal(run('a {**word**} b', inline('bold')), 'a {word} b');
});

test('italic and bold do not take each other off', () => {
  assert.equal(run('**{word}**', inline('italic')), '***{word}***');
  assert.equal(run('***{word}***', inline('italic')), '**{word}**');
  assert.equal(run('{**word**}', inline('italic')), '*{**word**}*');
});

test('a mark is found and removed from around other marks', () => {
  assert.equal(run('***<u>{word}</u>***', inline('bold')), '*<u>{word}</u>*');
  assert.equal(run('**==<u>{word}</u>==**', inline('highlight')), '**<u>{word}</u>**');
  assert.equal(run('**<u>{word}</u>**', inline('italic')), '**<u>*{word}*</u>**');
});

test('outer spaces and line prefixes stay outside the marks', () => {
  assert.equal(run('a{ word }b', inline('bold')), 'a **{word}** b');
  assert.equal(run('{- one\n## two}', inline('italic')), '- *{one*\n## *two}*');
  assert.equal(run('- *{one*\n## *two}*', inline('italic')), '- {one\n## two}');
});

test('a caret formats the word it is in, or waits between the marks', () => {
  assert.equal(run('a wo|rd', inline('bold')), 'a **wo|rd**');
  assert.equal(run('a **wo|rd**', inline('bold')), 'a wo|rd');
  assert.equal(run('a |', inline('bold')), 'a **|**');
  assert.equal(run('a **|**', inline('bold')), 'a |');
});

test('underline, highlight and links, in any writing', () => {
  assert.equal(run('{שלום}', inline('underline')), '<u>{שלום}</u>');
  assert.equal(run('<u>{שלום}</u>', inline('underline')), '{שלום}');
  assert.equal(run('של|ום', inline('highlight')), '==של|ום==');
  assert.equal(run('see {Dana}', inline('link')), 'see [[{Dana}]]');
});

test('heading steps through three levels and back', () => {
  assert.equal(run('ti|tle', cycleHeading), '# ti|tle');
  assert.equal(run('## ti|tle', cycleHeading), '### ti|tle');
  assert.equal(run('### ti|tle', cycleHeading), 'ti|tle');
});

test('quote covers every line selected', () => {
  assert.equal(run('x\n{one\ntwo}', toggleQuote), 'x\n> {one\n> two}');
  assert.equal(run('> {one\n> two}', toggleQuote), '{one\ntwo}');
});

test("a script's underline is Fountain's", () => {
  const under = inline('script-underline');
  assert.equal(run('a {word} b', under), 'a _{word}_ b');
  assert.equal(run('a _{word}_ b', under), 'a {word} b');
  assert.equal(run('a wo|rd b', under), 'a _wo|rd_ b');
  assert.equal(run('a _wo|rd_ b', under), 'a wo|rd b');
});
