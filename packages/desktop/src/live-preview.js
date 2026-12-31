'use strict';
// Live Preview: the Markdown marks are hidden and the text takes their look, except around the caret, where the source
// shows again. previewRanges() decides (and is what the tests read); the plugin below only draws it.
const { ViewPlugin, Decoration, WidgetType, EditorView } = require('@codemirror/view');
const { syntaxTree } = require('@codemirror/language');
const { exFindImages } = require('../../core/src/logic/export');
const { embedWidget, refreshEmbeds, widgetClicks } = require('./embeds');
const { tables } = require('./tables');
const { scriptNote } = require('./script-note');

const WIKI = /(!?)\[\[([^[\]\n]+)\]\]/g;
const PAIRS = [[/==(?=\S)([^\n]*?[^\s=])==/g, 2, 2, 'wd-highlight'], [/<u>([^\n]*?)<\/u>/g, 3, 4, 'wd-underline']];

// The last line of the properties block at the top of the note, or 0.
function frontmatterEnd(doc) {
  if (doc.lines < 2 || doc.line(1).text !== '---') return 0;
  for (let n = 2; n <= doc.lines; n++) if (doc.line(n).text === '---') return n;
  return 0;
}

/**
 * What to draw between `from` and `to`: { type: 'line', from, cls }, { type: 'mark', from, to, cls, link? },
 * { type: 'hide', from, to }, { type: 'embed', from, to, img, shown } (a picture or an embedded note; shown: its Markdown shows), { type: 'bullet', from, to }, { type: 'task', from, to, done }, { type: 'rule', from, to }.
 * Nothing is revealed while the editor does not have the focus.
 */
function previewRanges(state, from = 0, to = state.doc.length, focused = true) {
  const doc = state.doc, out = [], script = state.facet(scriptNote);
  const touches = (a, b) => focused && state.selection.ranges.some((r) => r.from <= b && r.to >= a);
  const onLine = (pos) => { const l = doc.lineAt(pos); return touches(l.from, l.to); };
  const hide = (a, b) => { if (b > a) out.push({ type: 'hide', from: a, to: b }); };
  const mark = (a, b, cls, link) => { if (b > a) out.push({ type: 'mark', from: a, to: b, cls, ...(link ? { link } : {}) }); };
  const eachLine = (a, b, cls) => { for (let pos = Math.max(a, from); pos <= Math.min(b, to);) { const l = doc.lineAt(pos); out.push({ type: 'line', from: l.from, cls }); pos = l.to + 1; } };

  const front = frontmatterEnd(doc);
  const frontTo = front ? doc.line(front).to : -1;
  if (front) eachLine(0, frontTo, 'wd-front');

  const code = [];
  syntaxTree(state).iterate({ from, to, enter: (n) => { if (/^(InlineCode|FencedCode|CodeBlock)$/.test(n.name)) code.push([n.from, n.to]); } });
  const inCode = (a, b) => code.some(([x, y]) => a < y && b > x);

  // [[links]], ==highlight== and <u> are not in the Markdown grammar, so they are found in the lines.
  const wiki = [];
  for (let pos = from; pos <= to;) {
    const line = doc.lineAt(pos);
    pos = line.to + 1;
    if (line.from <= frontTo) continue;
    let m;
    WIKI.lastIndex = 0;
    while ((m = WIKI.exec(line.text))) {
      const a = line.from + m.index, b = a + m[0].length;
      if (inCode(a, b)) continue;
      wiki.push([a, b]);
      if (script && line.text.trim() === m[0]) continue;   // a script's own [[note]], not a link
      if (m[1]) continue;   // a picture or an embed, below
      const bar = m[2].indexOf('|');
      const target = bar < 0 ? m[2] : m[2].slice(0, bar);
      const shown = touches(a, b);
      const textFrom = shown ? a + 2 : a + 2 + (bar < 0 ? 0 : bar + 1);
      mark(textFrom, b - 2, 'wd-link', shown ? null : target);
      if (!shown) { hide(a, textFrom); hide(b - 2, b); }
    }
    if (line.text.includes('![')) for (const x of exFindImages(line.text)) {
      const a = line.from + x.from, b = line.from + x.to;
      if (!inCode(a, b)) out.push({ type: 'embed', from: a, to: b, img: x.img, shown: touches(a, b) });
    }
    for (const [re, open, close, cls] of PAIRS) {
      re.lastIndex = 0;
      while ((m = re.exec(line.text))) {
        const a = line.from + m.index, b = a + m[0].length;
        if (inCode(a, b)) continue;
        mark(a + open, b - close, cls);
        if (!touches(a, b)) { hide(a, a + open); hide(b - close, b); }
      }
    }
  }
  const inWiki = (a, b) => wiki.some(([x, y]) => a < y && b > x);

  syntaxTree(state).iterate({
    from, to,
    enter: (n) => {
      if (n.name === 'Document') return;
      if (n.from <= frontTo) return n.to <= frontTo ? false : undefined;
      let m;
      if ((m = /^(?:ATX|Setext)Heading(\d)$/.exec(n.name))) { eachLine(n.from, n.to, 'wd-h' + m[1]); return; }
      switch (n.name) {
        case 'HeaderMark': {
          const line = doc.lineAt(n.from);
          if (!/^#/.test(doc.sliceString(n.from, n.to)) || onLine(n.from)) return;
          if (n.from === line.from || !line.text.slice(0, n.from - line.from).replace(/[>\s]/g, '')) hide(n.from, Math.min(line.to, n.to + 1));
          else hide(n.from - 1, n.to);   // closing marks
          return;
        }
        case 'Emphasis': case 'StrongEmphasis': case 'Strikethrough': case 'InlineCode': {
          if (inWiki(n.from, n.to) && !wiki.every(([x, y]) => x >= n.from && y <= n.to)) return false;
          const under = script && n.name === 'Emphasis' && doc.sliceString(n.from, n.from + 1) === '_';   // Fountain's underline
          const cls = under ? 'wd-underline' : { Emphasis: 'wd-em', StrongEmphasis: 'wd-strong', Strikethrough: 'wd-strike', InlineCode: 'wd-code' }[n.name];
          mark(n.from, n.to, cls);
          if (touches(n.from, n.to)) return;
          for (let c = n.node.firstChild; c; c = c.nextSibling) if (/Mark$/.test(c.name)) hide(c.from, c.to);
          return;
        }
        case 'Link': {
          if (inWiki(n.from, n.to)) return false;
          const marks = [];
          for (let c = n.node.firstChild; c; c = c.nextSibling) if (c.name === 'LinkMark') marks.push(c);
          if (marks.length < 3 || !n.node.getChild('URL')) return;   // a lone [word] is just brackets
          mark(marks[0].to, marks[1].from, 'wd-link');
          if (!touches(n.from, n.to)) { hide(n.from, marks[0].to); hide(marks[1].from, n.to); }
          return;
        }
        case 'Escape': if (!touches(n.from, n.to)) hide(n.from, n.from + 1); return;
        case 'Blockquote': eachLine(n.from, n.to, 'wd-quote'); return;
        case 'QuoteMark': if (!onLine(n.from)) hide(n.from, Math.min(doc.lineAt(n.from).to, n.to + (doc.sliceString(n.to, n.to + 1) === ' ' ? 1 : 0))); return;
        case 'ListMark': {
          const item = n.node.parent, list = item && item.parent;
          const task = item && item.getChild('Task');
          if (task) {
            const box = task.getChild('TaskMarker');
            if (box && !touches(n.from, box.to)) out.push({ type: 'task', from: n.from, to: box.to, done: /x/i.test(doc.sliceString(box.from, box.to)) });
          } else if (list && list.name === 'BulletList' && !touches(n.from, n.to)) out.push({ type: 'bullet', from: n.from, to: n.to });
          return;
        }
        case 'HorizontalRule': if (!onLine(n.from)) out.push({ type: 'rule', from: n.from, to: n.to }); return;
        case 'FencedCode': case 'CodeBlock': eachLine(n.from, n.to, 'wd-codeblock'); return false;
        case 'Table': eachLine(n.from, n.to, 'wd-table'); return;
      }
    },
  });
  return out;
}

class Bullet extends WidgetType {
  eq() { return true; }
  toDOM() { const el = document.createElement('span'); el.className = 'wd-bullet'; el.textContent = '•'; return el; }
}
class Rule extends WidgetType {
  eq() { return true; }
  toDOM() { const el = document.createElement('span'); el.className = 'wd-rule'; return el; }
}
class Task extends WidgetType {
  constructor(done) { super(); this.done = done; }
  eq(other) { return other.done === this.done; }
  toDOM(view) {
    const el = document.createElement('input');
    el.type = 'checkbox';
    el.className = 'wd-task';
    el.checked = this.done;
    el.setAttribute('aria-label', 'Done');
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(el));
      const box = /\[[ xX]\]/.exec(line.text);
      if (box) view.dispatch({ changes: { from: line.from + box.index + 1, to: line.from + box.index + 2, insert: this.done ? ' ' : 'x' } });
    });
    return el;
  }
  ignoreEvent() { return true; }
}

function build(view, embeds) {
  const list = [];
  for (const { from, to } of view.visibleRanges) {
    for (const r of previewRanges(view.state, from, to, view.hasFocus)) {
      if (r.type === 'line') list.push(Decoration.line({ class: r.cls }).range(r.from));
      else if (r.type === 'mark') list.push(Decoration.mark({ class: r.cls, attributes: r.link ? { 'data-link': r.link } : undefined }).range(r.from, r.to));
      else if (r.type === 'embed') {
        const got = embeds && embeds.on() ? embedWidget(embeds, r.img) : null;
        if (!got) continue;
        if (got.why) { list.push(Decoration.mark({ class: 'wd-embed-missing', attributes: { title: got.why } }).range(r.from, r.to)); continue; }
        // One widget after the Markdown, which hides away from the caret: the picture is not drawn again when it shows.
        if (!r.shown) list.push(Decoration.replace({}).range(r.from, r.to));
        list.push(Decoration.widget({ widget: got.widget, side: 1 }).range(r.to));
      } else {
        const widget = r.type === 'bullet' ? new Bullet() : r.type === 'rule' ? new Rule() : r.type === 'task' ? new Task(r.done) : undefined;
        list.push(Decoration.replace({ widget }).range(r.from, r.to));
      }
    }
  }
  return Decoration.set(list, true);
}

const plugin = (embeds) => ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = build(view, embeds); }
  update(u) {
    if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state) || u.transactions.some((t) => t.effects.some((e) => e.is(refreshEmbeds)))) this.decorations = build(u.view, embeds);
  }
}, { decorations: (v) => v.decorations });

/** onLink(target) opens the note a [[link]] names: a click on the shown link, or Cmd/Ctrl+click while it is source.
 * embeds (embeds.js): shows the note's pictures, tables and embedded notes. */
function livePreview({ onLink = () => {}, embeds = null } = {}) {
  return [plugin(embeds), embeds ? [tables(embeds), widgetClicks] : [], EditorView.domEventHandlers({
    mousedown(e, view) {
      if (e.button !== 0 || !e.target.closest) return false;
      const el = e.target.closest('.wd-link');
      if (!el || !view.contentDOM.contains(el)) return false;
      let target = el.getAttribute('data-link');
      if (!target) {
        if (!(e.metaKey || e.ctrlKey)) return false;
        const pos = view.posAtDOM(el), line = view.state.doc.lineAt(pos);
        WIKI.lastIndex = 0;
        let m;
        while ((m = WIKI.exec(line.text))) if (pos >= line.from + m.index && pos <= line.from + m.index + m[0].length) target = m[2].split('|')[0];
        if (!target) return false;
      }
      e.preventDefault();
      onLink(target);
      return true;
    },
  })];
}

module.exports = { livePreview, previewRanges };
