'use strict';
// What the formatting keys and buttons do to Markdown. Pure rules over the note's text and a selected range: each returns
// { changes: [{ from, to, insert }], selection: { anchor, head } } for the host's editor to apply.

const KINDS = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  underline: ['<u>', '</u>'],
  strike: ['~~', '~~'],
  highlight: ['==', '=='],
  link: ['[[', ']]'],
};
// Fountain has its own underline. It stays out of the list above, where a _ in a note means something else.
const SCRIPT_UNDERLINE = ['_', '_'];
// What a line starts with that formatting must not wrap: quote marks, a heading, a list mark, a task box.
const PREFIX = /^\s*(?:>\s?)*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/;
const WORD = /[\p{L}\p{M}\p{N}_'’]/u;

const runBefore = (text, at, ch) => { let n = 0; while (text[at - n - 1] === ch) n++; return n; };
const runAfter = (text, at, ch) => { let n = 0; while (text[at + n] === ch) n++; return n; };

// Is [from, to] directly inside this pair of marks? One star means italic, two bold, three both.
function wrapped(text, from, to, open, close) {
  if (text.slice(from - open.length, from) !== open || text.slice(to, to + close.length) !== close) return false;
  if (open[0] !== '*') return true;
  const stars = Math.min(runBefore(text, from, '*'), runAfter(text, to, '*'));
  return open === '*' ? stars % 2 === 1 : stars >= 2;
}

// The parts of a selection that can each be wrapped: one per line, without the line's prefix and outer spaces.
function parts(text, from, to) {
  const out = [];
  let start = text.lastIndexOf('\n', from - 1) + 1;
  if (from === 0) start = 0;
  while (start <= to) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    let a = Math.max(from, start + PREFIX.exec(text.slice(start, end))[0].length);
    let b = Math.min(to, end);
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    if (a < b) out.push([a, b]);
    start = end + 1;
  }
  return out;
}

// Where this pair sits around [from, to], looking out through any other marks: [x, y] just inside it, or null.
function around(text, from, to, open, close) {
  for (;;) {
    if (wrapped(text, from, to, open, close)) return [from, to];
    const stars = Math.min(runBefore(text, from, '*'), runAfter(text, to, '*'));
    const other = stars ? null : Object.values(KINDS).find(([o, c]) => o !== open && o[0] !== '*' && wrapped(text, from, to, o, c));
    if (!stars && !other) return null;
    from -= stars || other[0].length;
    to += stars || other[1].length;
  }
}

// The words of a part without any marks the selection took in at its ends.
function bare(text, a, b, open, close) {
  if (open[0] === '*') return [Math.min(b, a + runAfter(text, a, '*')), Math.max(a, b - runBefore(text, b, '*'))];
  if (text.startsWith(open, a)) a += open.length;
  if (b - close.length >= a && text.startsWith(close, b - close.length)) b -= close.length;
  return [a, b];
}

/** Put the marks on the selection, or take them off when they are already there. */
function toggleInline(text, from, to, kind) {
  const [open, close] = kind === 'script-underline' ? SCRIPT_UNDERLINE : KINDS[kind];
  if (from === to) {
    if (wrapped(text, from, to, open, close)) return { changes: [{ from: from - open.length, to: from + close.length, insert: '' }], selection: { anchor: from - open.length, head: from - open.length } };
    let a = from, b = from;
    while (a > 0 && WORD.test(text[a - 1])) a--;
    while (b < text.length && WORD.test(text[b])) b++;
    if (open === '_') { while (a < from && text[a] === '_') a++; while (b > from && text[b - 1] === '_') b--; }   // the marks are not part of the word
    if (a === from || b === from) return { changes: [{ from, to, insert: open + close }], selection: { anchor: from + open.length, head: from + open.length } };
    // In the middle of a word: the whole word, with the caret staying where it was in it.
    const off = wrapped(text, a, b, open, close);
    const at = from + (off ? -open.length : open.length);
    return { changes: marks(a, b, open, close, off), selection: { anchor: at, head: at } };
  }
  const list = parts(text, from, to);
  if (!list.length) return { changes: [], selection: { anchor: from, head: to } };
  const words = list.map(([a, b]) => bare(text, a, b, open, close));
  const on = words.map(([a, b]) => (a < b ? around(text, a, b, open, close) : null));
  const off = on.every(Boolean);
  const changes = [];
  let shift = 0, anchor = null, head = null;
  list.forEach(([a, b], i) => {
    if (off) {
      changes.push(...marks(on[i][0], on[i][1], open, close, true));
      if (anchor === null) anchor = words[i][0] + shift - open.length;
      head = words[i][1] + shift - open.length;
      shift -= open.length + close.length;
    } else if (!on[i]) {
      changes.push(...marks(a, b, open, close, false));
      if (anchor === null) anchor = a + shift + open.length;
      head = b + shift + open.length;
      shift += open.length + close.length;
    }
  });
  return { changes, selection: { anchor, head } };
}

function marks(a, b, open, close, off) {
  return off
    ? [{ from: a - open.length, to: a, insert: '' }, { from: b, to: b + close.length, insert: '' }]
    : [{ from: a, to: a, insert: open }, { from: b, to: b, insert: close }];
}

// The lines a selection touches, as [start, textOfLine].
function lines(text, from, to) {
  const out = [];
  let start = from ? text.lastIndexOf('\n', from - 1) + 1 : 0;
  do {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    out.push([start, text.slice(start, end)]);
    start = end + 1;
  } while (start < to && start <= text.length);
  return out;
}

// Changes at line starts, and where the selection lands after them.
function atLineStarts(changes, from, to) {
  const move = (pos) => {
    let shift = 0;
    for (const c of changes) {
      if (c.to <= pos) shift += c.insert.length - (c.to - c.from);
      else if (c.from <= pos) return c.from + shift + c.insert.length;
    }
    return pos + shift;
  };
  return { changes, selection: { anchor: move(from), head: move(to) } };
}

/** Plain line → # → ## → ### → plain, the same level for every line selected. */
function cycleHeading(text, from, to) {
  const list = lines(text, from, to);
  const level = (/^(#{1,6})\s/.exec(list[0][1]) || ['', ''])[1].length;
  const next = level >= 3 ? '' : '#'.repeat(level + 1) + ' ';
  return atLineStarts(list.map(([at, line]) => ({ from: at, to: at + /^(?:#{1,6}\s+)?/.exec(line)[0].length, insert: next })), from, to);
}

/** Quote every line selected, or unquote them when all are quoted. */
function toggleQuote(text, from, to) {
  const list = lines(text, from, to);
  const off = list.every(([, line]) => line.startsWith('>'));
  const changes = off
    ? list.map(([at, line]) => ({ from: at, to: at + /^>\s?/.exec(line)[0].length, insert: '' }))
    : list.filter(([, line]) => !line.startsWith('>')).map(([at]) => ({ from: at, to: at, insert: '> ' }));
  return atLineStarts(changes, from, to);
}

module.exports = { toggleInline, cycleHeading, toggleQuote };
