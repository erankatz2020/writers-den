'use strict';
// Final Draft (.fdx) and Fountain files in and out: a script text to an FDX file, an FDX file back to Fountain text, and a
// Fountain text split into its scenes (one file each). Pure text rules (no Obsidian, no DOM parser: FDX is read with patterns).
// Nothing here tests for one language's letters; a name is forced with "@" when it has no capitals to show it is a name.
const { exEsc } = require('./export');
const { isCapital, isHeading, lineTypes } = require('./fountain');
const { scriptWords } = require('./script-words');
const { parseScript } = require('./script-layout');
const { stripFrontmatter } = require('./script-compile');

// ---------------------------------------------------------------- export

const style = (r) => [r.b && 'Bold', r.i && 'Italic', r.u && 'Underline'].filter(Boolean).join('+');
const textXml = (runs) => runs.filter((r) => r.text !== '').map((r) => '<Text' + (style(r) ? ' Style="' + style(r) + '"' : '') + '>' + exEsc(r.text) + '</Text>').join('');
const linesRuns = (lines) => lines.reduce((a, l, n) => a.concat(n ? [{ text: '\n', b: false, i: false, u: false }] : [], l), []);
const para = (type, runs, attrs) => '    <Paragraph Type="' + type + '"' + (attrs || '') + '>' + textXml(runs) + '</Paragraph>\n';

// A script (the notes joined) as a Final Draft file. o: { title, author, titlePage, sceneNumbers }.
function scriptFdx(text, o) {
  o = o || {};
  let body = '', newPage = false;
  const np = () => { const a = newPage ? ' StartsNewPage="Yes"' : ''; newPage = false; return a; };
  for (const e of parseScript(text, { sceneNumbers: !!o.sceneNumbers })) {
    if (e.t === 'break') { newPage = true; continue; }
    if (e.t === 'heading') body += para('Scene Heading', e.runs, np() + (e.sn ? ' Number="' + exEsc(e.sn) + '"' : ''));
    else if (e.t === 'action') body += para('Action', linesRuns(e.lines), np());
    else if (e.t === 'centered') body += para('Action', linesRuns(e.lines), np() + ' Alignment="Center"');
    else if (e.t === 'transition') body += para('Transition', e.runs, np());
    else if (e.t === 'dialogue') {
      body += para('Character', e.name, np());
      for (const p of e.parts) {
        if (p.t === 'parenthetical') body += para('Parenthetical', p.runs);
        else body += para('Dialogue', linesRuns(p.lines));
      }
    }
  }
  let tp = '';
  if (o.titlePage) {
    tp = '  <TitlePage>\n    <Content>\n' + '      <Paragraph Alignment="Center"><Text></Text></Paragraph>\n'.repeat(8)
      + '      <Paragraph Alignment="Center"><Text Style="Underline">' + exEsc(o.title || '') + '</Text></Paragraph>\n'
      + (o.author ? '      <Paragraph Alignment="Center"><Text></Text></Paragraph>\n      <Paragraph Alignment="Center"><Text>' + scriptWords(text).by + '</Text></Paragraph>\n      <Paragraph Alignment="Center"><Text>' + exEsc(o.author) + '</Text></Paragraph>\n' : '')
      + '    </Content>\n  </TitlePage>\n';
  }
  return '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>\n' + body + '  </Content>\n' + tp + '</FinalDraft>\n';
}

// ---------------------------------------------------------------- import

function unesc(s) {
  return String(s).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
const attr = (s, name) => { const m = new RegExp('\\b' + name + '="([^"]*)"').exec(s); return m ? unesc(m[1]) : ''; };

// The text of a paragraph's runs as Fountain: *italic*, **bold**, _underline_; the characters * and _ are escaped.
function runsToFountain(inner) {
  let out = '';
  const re = /<Text\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Text>)/g; let m;
  while ((m = re.exec(inner))) {
    let t = unesc(m[2] || '').replace(/\r\n?/g, '\n');
    if (!t) continue;
    const st = attr(m[1], 'Style').split('+').map((x) => x.trim().toLowerCase());
    t = t.replace(/([*_\\])/g, '\\$1');
    const b = st.includes('bold'), i = st.includes('italic'), u = st.includes('underline');
    if (!b && !i && !u) { out += t; continue; }
    const lead = /^\s*/.exec(t)[0], trail = /\s*$/.exec(t.slice(lead.length))[0], core = t.slice(lead.length, t.length - trail.length);
    if (!core) { out += t; continue; }
    let w = core;
    if (b && i) w = '***' + w + '***'; else if (b) w = '**' + w + '**'; else if (i) w = '*' + w + '*';
    if (u) w = '_' + w + '_';
    out += lead + w + trail;
  }
  return out;
}

// A Final Draft file as Fountain text. o.keepNumbers keeps the file's scene numbers as #n#.
// Returns { text, title, author } (the title page is returned, not put in the text).
function fdxToFountain(xml, o) {
  o = o || {};
  xml = String(xml || '');
  const tpm = /<TitlePage\b[^>]*>([\s\S]*?)<\/TitlePage>/.exec(xml);
  const rest = tpm ? xml.replace(tpm[0], '') : xml;
  const cm = /<Content\b[^>]*>([\s\S]*?)<\/Content>/.exec(rest);
  if (!cm) throw new Error('This does not look like a Final Draft file.');
  const blocks = [];   // { kind: 'dialogue' | 'other', text }
  let dual = 0, chars = 0;
  const re = /<(\/?)DualDialogue\b[^>]*>|<Paragraph\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Paragraph>)/g; let m;
  while ((m = re.exec(cm[1]))) {
    if (m[0].startsWith('<DualDialogue')) { dual = 1; chars = 0; continue; }
    if (m[0].startsWith('</DualDialogue')) { dual = 0; continue; }
    const type = attr(m[2], 'Type') || 'Action', raw = runsToFountain(m[3] || '');
    const text = raw.replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '');
    if (!text.trim()) continue;
    if (attr(m[2], 'StartsNewPage').toLowerCase() === 'yes') blocks.push({ kind: 'other', text: '===' });
    const first = text.split('\n')[0];
    if (type === 'Scene Heading') {
      const n = o.keepNumbers ? attr(m[2], 'Number') : '';
      const one = text.replace(/\n/g, ' ').trim();
      blocks.push({ kind: 'other', text: (isHeading(one) ? one : '.' + one) + (n ? ' #' + n + '#' : '') });
    } else if (type === 'Character') {
      const base = text.replace(/\s*\([^)]*\)\s*$/, '').trim(), one = text.replace(/\n/g, ' ').trim();
      if (dual) chars++;
      blocks.push({ kind: 'dialogue', text: (isCapital(base) ? one : '@' + one) + (dual && chars === 2 ? ' ^' : '') });
    } else if (type === 'Parenthetical' || type === 'Dialogue') {
      const t = type === 'Parenthetical' ? (/^\(.*\)$/s.test(text.trim()) ? text.trim() : '(' + text.trim().replace(/^\(|\)$/g, '') + ')') : text.replace(/^$/gm, '  ');
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'dialogue') last.text += '\n' + t; else blocks.push({ kind: 'other', text: t });
    } else if (type === 'Transition') {
      const one = text.replace(/\n/g, ' ').trim();
      blocks.push({ kind: 'other', text: isCapital(one) && /TO:$/.test(one) ? one : '> ' + one });
    } else {
      // Action, General, Shot and anything else: action. Lines that would read as something else are forced with "!".
      if (attr(m[2], 'Alignment').toLowerCase() === 'center') { blocks.push({ kind: 'other', text: '> ' + text.replace(/\n/g, ' ').trim() + ' <' }); continue; }
      const lines = text.split('\n'), risky = /^[@.!>#=~]/.test(first) || /^\[\[/.test(first) || isHeading(first) || (isCapital(first) && (lines.length > 1 || /TO:$/.test(first)));
      blocks.push({ kind: 'other', text: (risky ? '!' : '') + text });
    }
  }
  let title = '', author = '';
  if (tpm) {
    const ps = []; const pr = /<Paragraph\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Paragraph>)/g; let p;
    while ((p = pr.exec(tpm[1]))) { const t = unesc((p[2] || '').replace(/<[^>]+>/g, '')).trim(); if (t) ps.push(t); }
    title = ps[0] || '';
    const k = ps.findIndex((t) => /^(?:written\s+)?by$/i.test(t) || t === scriptWords(t).by);
    author = k >= 0 && ps[k + 1] ? ps[k + 1] : '';
  }
  return { text: blocks.map((b) => b.text).join('\n\n') + '\n', title, author };
}

// ---------------------------------------------------------------- splitting

const TITLE_KEY = /^(title|credit|authors?|source|draft date|date|contact|copyright|notes|revision|font|watermark|header|footer|tl|tc|tr|cc|bl|br)\s*:/i;
// The title page at the top of a Fountain text, if any: { meta: { title, author, ... }, rest }.
function takeTitlePage(text) {
  const lines = String(text).split('\n');
  if (!lines.length || !TITLE_KEY.test(lines[0].trim())) return { meta: {}, rest: text };
  const meta = {}; let key = '', i = 0;
  for (; i < lines.length && lines[i].trim(); i++) {
    const km = /^([A-Za-z][A-Za-z ]*?)\s*:\s*(.*)$/.exec(lines[i]);
    if (km && !/^\s/.test(lines[i])) { key = km[1].toLowerCase(); meta[key] = km[2].trim(); } else if (key) meta[key] = (meta[key] ? meta[key] + '\n' : '') + lines[i].trim();
  }
  return { meta, rest: lines.slice(i).join('\n').replace(/^\n+/, '') };
}

// A heading as a short file name: no scene number, force mark, emphasis or characters a file name cannot have.
function sceneFileName(heading, n) {
  const h = String(heading || '').replace(/\s*#[^#\s]+#\s*$/, '').replace(/^\./, '').replace(/\*{1,3}|_/g, '').replace(/[\\/:*?"<>|#^[\]]/g, (c) => (c === '/' ? '-' : ' ')).replace(/\s+/g, ' ').trim().slice(0, 50).trim();
  return 'Scene ' + n + (h ? ' - ' + h : '');
}

// A Fountain text split at its scene headings: { meta, scenes: [{ heading, text }] }. What comes before the first heading (FADE IN:)
// stays with the first scene, and a # section line just above a heading goes with that heading. A text with no heading is one scene.
function splitScript(text) {
  const src = stripFrontmatter(String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
  const { meta, rest } = takeTitlePage(src);
  const lines = rest.split('\n'), ty = lineTypes(lines);
  const cuts = [];
  ty.forEach((t, i) => {
    if (t !== 'heading') return;
    let at = i;
    for (;;) { let j = at - 1; while (j >= 0 && ty[j] === 'blank') j--; if (j >= 0 && ty[j] === 'section') at = j; else break; }
    cuts.push({ at, line: i });
  });
  const make = (from, to, head) => ({ heading: head >= 0 ? lines[head].trim() : '', text: lines.slice(from, to).join('\n').replace(/^\n+|\s+$/g, '') + '\n' });
  if (!cuts.length) return { meta, scenes: rest.trim() ? [make(0, lines.length, -1)] : [] };
  const scenes = cuts.map((c, k) => make(k === 0 ? 0 : c.at, k + 1 < cuts.length ? cuts[k + 1].at : lines.length, c.line));
  return { meta, scenes };
}

module.exports = { scriptFdx, fdxToFountain, splitScript, takeTitlePage, sceneFileName };
