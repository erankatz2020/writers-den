'use strict';
// Export: turning the chapters into a Word, PDF-page, ePub-part, Markdown or plain-text book (blocks, inline runs, notes,
// footnotes, the store-only zip, HTML). Plain functions with no host. Moved out of src/plugin.js unchanged (phase 2 of the
// shared core split). exEpub takes the book's id from its caller (a random uuid), so it needs nothing from the window.

// ---------------------------------------------------------------------------------------------
// Compile / export: chapters -> Word, PDF, ePub, Markdown, plain text. No libraries: a small zip writer,
// hand-written .docx / .epub parts, and one HTML page for PDF. Direction is decided per paragraph
// (by its letters, in any language), unless the project sets one direction for everything.
// ---------------------------------------------------------------------------------------------
const { langOf, mostlyRtl } = require('./direction');
const { namesFor } = require('./names');
const EX_FORMATS = { docx: 'Word (.docx)', pdf: 'PDF', epub: 'ePub', md: 'Markdown (.md)', txt: 'Plain text (.txt)' };
// eslint-disable-next-line no-control-regex -- strips characters that are invalid in XML
const exEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
// A whole paragraph goes by most of its letters. dir: the project's own direction ('ltr' or 'rtl'), which wins when it is set.
function exIsRtl(s, dir) { return dir === 'rtl' || (dir !== 'ltr' && mostlyRtl(s)); }
const exRunsText = (runs) => runs.map((r) => r.text).join('');

// Links, images, highlights and the like are flattened to their text; bold and italic are kept as runs.
function exFlatten(s) {
  return String(s)
    .replace(/!\[\[[^\]]*\]\]/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]#|]*)(?:#[^\]]*)?\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/==([^=]+)==/g, '$1').replace(/~~([^~]+)~~/g, '$1').replace(/`([^`]+)`/g, '$1')
    .replace(/\^\[[^\]]*\]/g, '').replace(/ \^[A-Za-z0-9-]+$/, '');
}
// A picture in the text is a run with no text of its own and an `img`: { target, alt, w, h, web, raw }. Whoever writes the book
// file loads it (ui/export-pictures.js puts the bytes in img.pic); one that could not be loaded is left out, and reported.
const EX_IMG = /!\[\[([^\]]*)\]\]|!\[((?:[^[\]]|\[[^\]]*\])*)\]\(((?:[^()]|\([^()]*\))*)\)/g;
const exNoMarks = (s) => s.replace(/[\uE120\uE130]\d+[\uE121\uE131]/g, '');
function exImage(raw, wiki, alt, url) {
  const img = { target: '', alt: '', w: 0, h: 0, web: false, raw };
  const parts = (wiki === undefined ? alt : wiki).split(/\\?\|/).map((x) => x.trim());
  if (wiki !== undefined) img.target = parts.shift();
  const size = parts.length && (wiki !== undefined || parts.length > 1 || /^\d+(x\d+)?$/.test(parts[0])) ? /^(\d+)(?:x(\d+))?$/.exec(parts[parts.length - 1]) : null;
  if (size) { img.w = +size[1]; img.h = +(size[2] || 0); parts.pop(); }
  img.alt = exNoMarks(parts.join(' ')).trim();
  if (wiki === undefined) {
    const u = url.trim(), m = /^<([^>]*)>/.exec(u) || /^(.*?)(?:\s+(?:"[^"]*"|'[^']*'))?$/.exec(u);
    img.target = m[1].trim();
    img.web = /^[a-z][a-z0-9+.-]+:/i.test(img.target);
    if (!img.web) try { img.target = decodeURIComponent(img.target); } catch { /* a bare % in the name */ }
  }
  return img;
}
// The pictures and embeds written in a line: [{ from, to, img }].
const exFindImages = (line) => [...String(line).matchAll(EX_IMG)].map((m) => ({ from: m.index, to: m.index + m[0].length, img: exImage(m[0], m[1], m[2], m[3]) }));
const exImgName = (img) => { const n = img.web ? img.target : img.target.split('/').pop(); return n.length > 60 ? n.slice(0, 57) + '…' : n; };
// Text -> runs of { text, b, i }, and { text: '', img } for a picture.
function exInline(src) {
  const imgs = [];
  const text = String(src).replace(EX_IMG, (raw, wiki, alt, url) => { imgs.push(exImage(raw, wiki, alt, url)); return '\uE140' + (imgs.length - 1) + '\uE141'; });
  const runs = exTextRuns(text);
  if (!imgs.length) return runs;
  return runs.flatMap((r) => r.text.split(/(\uE140\d+\uE141)/).filter(Boolean).map((seg) => { const m = /^\uE140(\d+)\uE141$/.exec(seg); return Object.assign({}, r, m ? { text: '', img: imgs[+m[1]] } : { text: seg }); }));
}
function exTextRuns(src) {
  const s = exFlatten(src).replace(/\\\*/g, '').replace(/\\_/g, '');
  const runs = [], isW = (c) => /[\p{L}\p{N}]/u.test(c);
  let b = false, i = false, buf = '';
  const flush = () => { if (buf) { runs.push({ text: buf.replace(//g, '*').replace(//g, '_'), b, i }); buf = ''; } };
  for (let k = 0; k < s.length;) {
    const ch = s[k];
    if (ch === '*' || ch === '_') {
      let n = 1; while (s[k + n] === ch && n < 3) n++;
      const prev = s[k - 1] || ' ', next = s[k + n] || ' ';
      const active = n >= 3 ? (b && i) : n === 2 ? b : i;
      const opening = !active && !/\s/.test(next) && (ch === '*' || !isW(prev));
      const closing = active && !/\s/.test(prev) && (ch === '*' || !isW(next));
      if (opening || closing) { flush(); if (n >= 2) b = !b; if (n === 1 || n === 3) i = !i; k += n; continue; }
      buf += s.slice(k, k + n); k += n; continue;
    }
    buf += ch; k++;
  }
  flush();
  return runs;
}
// Front matter and %%comments%% never reach the book.
function exStrip(text) {
  return String(text).replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/==([^=\n][\s\S]*?)==%%💬[\s\S]*?%%/g, '$1').replace(/^[ \t]*%%[\s\S]*?%%[ \t]*\n/gm, '').replace(/%%[\s\S]*?%%/g, '').replace(/<!--[\s\S]*?-->/g, '');
}
// ---- tables ----
// One row's cells: split at each | that is not written \|, without the outer ones.
function exCells(ln) {
  const s = ln.trim(), cells = [];
  let cur = '';
  for (let k = s[0] === '|' ? 1 : 0; k < s.length; k++) {
    if (s[k] === '\\' && s[k + 1] === '|') { cur += '|'; k++; } else if (s[k] === '|') { cells.push(cur.trim()); cur = ''; } else cur += s[k];
  }
  if (cur.trim()) cells.push(cur.trim());
  return cells;
}
const EX_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
// Markdown -> blocks: {t:'h'|'p'|'quote'|'li'|'hr', runs, rtl}. Lines of one paragraph are joined with a space.
// A line of pictures alone is a 'p' with fig. A table is {t:'table', align:[], rows:[[{runs, rtl}]], raw:[lines], runs:[]}; its first row is the heading.
function exBlocks(md) {
  const out = [];
  let para = [], quote = [], inCode = false;
  const mk = (t, text, extra) => Object.assign({ t, runs: exInline(text), rtl: exIsRtl(text) }, extra || {});
  const flush = () => {
    if (para.length) { const t = para.join(' ').trim(); if (t) out.push(mk('p', t)); para = []; }
    if (quote.length) { const t = quote.join(' ').trim(); if (t) out.push(mk('quote', t)); quote = []; }
  };
  const figure = (text) => { if (!text.includes('![')) return null; const runs = exInline(text); return runs.some((r) => r.img) && runs.every((r) => r.img || !r.text.trim()) ? { t: 'p', runs: runs.filter((r) => r.img), rtl: false, fig: true } : null; };
  // The table that starts at line k (q: inside a quote), or null. Every row has as many cells as the heading; what is over goes into the last one.
  const lines = exStrip(md).split('\n').map((x) => x.replace(/\s+$/, ''));
  const tableAt = (k, q) => {
    const at = (n) => { const ln = lines[n] || ''; return q ? (/^>\s?(.*)$/.exec(ln) || ['', ''])[1] : ln; };
    if (!at(k).includes('|') || !at(k + 1).includes('|') || !EX_RULE.test(at(k + 1))) return null;
    const rule = exCells(at(k + 1)), head = exCells(at(k));
    if (rule.length !== head.length) return null;
    const src = [at(k), at(k + 1)], rows = [head];
    let n = k + 2;
    for (; at(n).includes('|') && !/^(```|#{1,6}\s|>)/.test(at(n)); n++) { src.push(at(n)); rows.push(exCells(at(n))); }
    const rtl = exIsRtl(rows.flat().join(' '));
    const cell = (text) => ({ runs: exInline(text || ''), rtl: text && /\p{L}/u.test(text) ? exIsRtl(text) : rtl });
    return { next: n, block: { t: 'table', runs: [], rtl, raw: src.map((x) => x.trim()), align: rule.map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : /^:/.test(c) ? 'left' : '')), rows: rows.map((r) => head.map((_, c) => cell(c === head.length - 1 ? r.slice(c).join(' | ') : r[c]))) } };
  };
  for (let k = 0; k < lines.length; k++) {
    const ln = lines[k];
    if (/^```/.test(ln)) { flush(); inCode = !inCode; continue; }
    if (inCode) { if (ln.trim()) out.push({ t: 'p', runs: [{ text: ln, b: false, i: false }], rtl: exIsRtl(ln) }); continue; }
    if (!ln.trim()) { flush(); continue; }
    let m;
    const quoted = /^>\s?(.*)$/.exec(ln), tb = tableAt(k, !!quoted);
    if (tb) { flush(); out.push(tb.block); k = tb.next - 1; continue; }
    const fig = figure(quoted ? quoted[1] : ln);
    if (fig) { flush(); out.push(fig); continue; }
    if ((m = /^(#{1,6})\s+(.*?)(?:\s+#+)?$/.exec(ln))) { flush(); out.push(mk('h', m[2], { level: m[1].length })); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(ln)) { flush(); out.push({ t: 'hr' }); continue; }
    if (quoted) { if (para.length) flush(); quote.push(quoted[1]); continue; }
    if ((m = /^\s*(?:([-*+])|(\d+)[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(ln))) { flush(); out.push(mk('li', m[3], { ordered: !!m[2], n: m[2] ? parseInt(m[2], 10) : 0 })); continue; }
    if (quote.length) flush();
    para.push(ln.trim());
  }
  flush();
  return out;
}
const exBlockText = (b) => (b.t === 'table' ? b.rows.map((r) => r.map((c) => exRunsText(c.runs)).join(' ')).join(' ') : b.runs ? exRunsText(b.runs) : '');
// Every picture in the book's chapters, in order: [{ img, chapter }].
function exPictures(book) {
  const out = [];
  book.chapters.forEach((ch, chapter) => { for (const b of ch.blocks) for (const runs of b.t === 'table' ? b.rows.flat().map((c) => c.runs) : [b.runs || []]) for (const r of runs) if (r.img) out.push({ img: r.img, chapter }); });
  return out;
}
// What a picture file is, by its first bytes: { mime, ext, w, h, turned } in pixels (0 when unknown), or null. turned: a photo
// stored on its side, with a note that says how to turn it, which Word does not read.
function exPicInfo(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = u8.length, tag = (o, k) => String.fromCharCode(...u8.subarray(o, o + k));
  if (n > 24 && dv.getUint32(0) === 0x89504E47) return { mime: 'image/png', ext: 'png', w: dv.getUint32(16), h: dv.getUint32(20), turned: false };
  if (n > 10 && tag(0, 4) === 'GIF8') return { mime: 'image/gif', ext: 'gif', w: dv.getUint16(6, true), h: dv.getUint16(8, true), turned: false };
  if (n > 4 && u8[0] === 0xFF && u8[1] === 0xD8) {
    const out = { mime: 'image/jpeg', ext: 'jpg', w: 0, h: 0, turned: false };
    for (let o = 2; o + 9 < n && u8[o] === 0xFF;) {
      const m = u8[o + 1];
      if (m === 0xFF) { o++; continue; }
      const len = dv.getUint16(o + 2);
      if (m === 0xE1 && tag(o + 4, 4) === 'Exif' && o + 18 < n) {
        const t = o + 10, le = u8[t] === 0x49, dir = t + dv.getUint32(t + 4, le);
        if (dir + 2 < n) for (let e = 0, c = dv.getUint16(dir, le); e < c && dir + 14 + e * 12 <= n; e++) if (dv.getUint16(dir + 2 + e * 12, le) === 0x0112) out.turned = dv.getUint16(dir + 10 + e * 12, le) > 1;
      }
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) { out.h = dv.getUint16(o + 5); out.w = dv.getUint16(o + 7); break; }
      if (m === 0xDA) break;
      o += 2 + len;
    }
    return out;
  }
  if (n > 12 && tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP') return { mime: 'image/webp', ext: 'webp', w: 0, h: 0, turned: false };
  if (n > 12 && tag(4, 4) === 'ftyp' && /^avi[fs]$/.test(tag(8, 4))) return { mime: 'image/avif', ext: 'avif', w: 0, h: 0, turned: false };
  if (n > 26 && tag(0, 2) === 'BM') return { mime: 'image/bmp', ext: 'bmp', w: 0, h: 0, turned: false };
  if (/<svg[\s>]/i.test(new TextDecoder().decode(u8.subarray(0, 4096)))) return { mime: 'image/svg+xml', ext: 'svg', w: 0, h: 0, turned: false };
  return null;
}
function exDataUri(pic) {
  let s = '';
  for (let o = 0; o < pic.data.length; o += 0x8000) s += String.fromCharCode(...pic.data.subarray(o, o + 0x8000));
  return 'data:' + pic.mime + ';base64,' + btoa(s);
}
// One chapter: the first level-1 heading is its title (otherwise the file name); other level-1 headings become level 2.
function exChapter(name, text) {
  const blocks = exBlocks(text);
  let title = name;
  const first = blocks.findIndex((b) => b.t !== 'hr');
  if (first >= 0 && blocks[first].t === 'h' && blocks[first].level === 1) { title = exRunsText(blocks[first].runs).trim() || name; const pics = blocks[first].runs.filter((r) => r.img); blocks.splice(first, 1, ...(pics.length ? [{ t: 'p', runs: pics, rtl: false, fig: true }] : [])); }
  for (const b of blocks) if (b.t === 'h') b.level = Math.min(4, Math.max(2, b.level));
  return { title, blocks, rtl: exIsRtl(title + ' ' + blocks.map(exBlockText).join(' ').slice(0, 4000)) };
}
// Notepad comments and tasks for one chapter, as small paragraphs at the end of it.
function exNotes(entries, opt) {
  const cut = (s) => { const w = String(s).trim().split(/\s+/); return w.length > 14 ? w.slice(0, 14).join(' ') + '…' : w.join(' '); };
  const rows = entries.filter((e) => (e.kind === 'comment' ? opt.comments : opt.tasks));
  if (!rows.length) return [];
  const out = [{ t: 'h', level: 2, runs: [{ text: 'Notes', b: false, i: false }], rtl: false, note: true }];
  for (const e of rows) {
    const mark = e.kind === 'task' ? '☐ ' : e.kind === 'done' ? '☑ ' : '• ';
    const body = (e.text || '').replace(/\n+/g, ' ').trim();
    const text = mark + '“' + cut(e.passage) + '”' + (body ? ' — ' + body : '');
    out.push({ t: 'p', runs: [{ text, b: false, i: false }], rtl: exIsRtl(e.passage + ' ' + body), note: true });
  }
  return out;
}

// ---- zip (store only) ----
const EX_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function exCrc(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = EX_CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function exZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = exCrc(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

// ---- Word (.docx) ----
// Whether a chapter follows the one before it on the same page (Word and PDF). The first one after a title page, and the
// reference list, always start a new page.
function exFlows(book, ch, ci) { return book.pageBreaks === false && !ch.refs && (ci > 0 || !book.titlePage); }

function exDocx(book) {
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const FONT = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>';
  // Live Zotero citations: a Word field whose code Zotero's add-on reads (ADDIN ZOTERO_ITEM ...), showing the formatted text.
  const fieldRuns = (instr, inner) => '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ' + exEsc(instr) + ' </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' + inner + '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
  // Footnotes: a reference in the text, the note itself in word/footnotes.xml (ids from 1; Word numbers them).
  const fnXml = [];
  let noteIndex = 0;   // while writing a footnote: its number (Zotero's noteIndex for a citation inside it)
  const footRef = (id) => {
    const nt = book.notes && book.notes[id];
    if (!nt) return '';
    const wid = fnXml.length + 1, outer = noteIndex;
    noteIndex = wid;
    const b = { runs: exInline(exNoFn(nt.md)), rtl: exIsRtl(nt.md, book.dir) };
    fnXml.push('<w:footnote w:id="' + wid + '"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/>' + (b.rtl ? '<w:bidi/>' : '') + '</w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>' + b.runs.map((r) => run(r, b.rtl, false)).join('') + '</w:p></w:footnote>');
    noteIndex = outer;
    return '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="' + wid + '"/></w:r>';
  };
  // Pictures: each file once in word/media, sized in EMU (9525 to a pixel), never wider than the text (or its table cell) or taller than a page.
  const media = [], PAGE_W = 9026 * 635, PAGE_H = 13000 * 635;
  let maxW = PAGE_W, picId = 0;
  const picture = (img) => {
    const p = img.pic;
    if (!p || noteIndex) return '';
    if (!media.includes(p)) media.push(p);
    const k = media.indexOf(p) + 1, id = ++picId, pw = p.w || 400, ph = p.h || 300;
    let w = (img.w || pw) * 9525, h = (img.w ? img.h || img.w * ph / pw : ph) * 9525;
    const fit = Math.min(1, maxW / w, PAGE_H / h);
    w = Math.max(1, Math.round(w * fit)); h = Math.max(1, Math.round(h * fit));
    const pr = 'id="' + id + '" name="Picture ' + id + '" descr="' + exEsc(img.alt) + '"', A = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
    return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + w + '" cy="' + h + '"/><wp:docPr ' + pr + '/><a:graphic><a:graphicData uri="' + A + '"><pic:pic><pic:nvPicPr><pic:cNvPr ' + pr + '/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPic' + k + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + w + '" cy="' + h + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  };
  const run = (r, rtl, small) => {
    if (r.img) return picture(r.img);
    if (!/[\uE120\uE130]/.test(r.text)) return run1(r, rtl, small);
    return r.text.split(/(\uE120\d+\uE121|\uE130\d+\uE131)/).map((seg) => {
      let m = /^\uE130(\d+)\uE131$/.exec(seg);
      if (m) return footRef(+m[1]);
      m = /^\uE120(\d+)\uE121$/.exec(seg);
      const fd = m && book.fields ? book.fields[+m[1]] : null;
      if (fd) {
        const json = Object.assign({}, fd.json, { properties: Object.assign({}, fd.json.properties, { noteIndex }) });
        return fieldRuns('ADDIN ZOTERO_ITEM CSL_CITATION ' + JSON.stringify(json), run1(Object.assign({}, r, { text: fd.text }), rtl, small));
      }
      return seg && !m ? run1(Object.assign({}, r, { text: seg }), rtl, small) : '';
    }).join('');
  };
  const run1 = (r, rtl, small) => {
    const pr = (r.b ? '<w:b/><w:bCs/>' : '') + (r.i ? '<w:i/><w:iCs/>' : '') + (small ? '<w:color w:val="666666"/><w:sz w:val="20"/><w:szCs w:val="20"/>' : '') + (rtl ? '<w:rtl/>' : '');
    return '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + exEsc(r.text) + '</w:t></w:r>';
  };
  const para = (b, o) => {
    o = o || {};
    const ppr = (o.style ? '<w:pStyle w:val="' + o.style + '"/>' : '') + (o.keepNext ? '<w:keepNext/>' : '') + (o.pageBreak ? '<w:pageBreakBefore/>' : '') + (b.rtl ? '<w:bidi/>' : '') +
      (o.spacing || '') + (o.ind || '') + (o.jc ? '<w:jc w:val="' + o.jc + '"/>' : '');
    return '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + (o.pre || '') + (o.prefix ? run({ text: o.prefix }, b.rtl, b.note) : '') + b.runs.map((r) => run(r, b.rtl, b.note)).join('') + (o.post || '') + '</w:p>';
  };
  const table = (b) => {
    const n = b.align.length, w = Math.floor(9026 / n), side = (x) => '<w:' + x + ' w:val="single" w:sz="4" w:space="0" w:color="auto"/>';
    maxW = Math.max(1, w - 216) * 635;
    // In a right-to-left paragraph Word reads left and right the other way round.
    const jc = (a, rtl) => (!a ? '' : a === 'center' ? a : (a === 'right') === rtl ? 'left' : 'right');
    const rows = b.rows.map((row, i) => '<w:tr><w:trPr><w:cantSplit/>' + (i ? '' : '<w:tblHeader/>') + '</w:trPr>' + row.map((c, k) => '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/></w:tcPr>' +
      para({ rtl: c.rtl, runs: i ? c.runs : c.runs.map((r) => Object.assign({}, r, { b: true })) }, { spacing: '<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/>', jc: jc(b.align[k], c.rtl) }) + '</w:tc>').join('') + '</w:tr>').join('');
    maxW = PAGE_W;
    return '<w:tbl><w:tblPr>' + (b.rtl ? '<w:bidiVisual/>' : '') + '<w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('') + '</w:tblBorders><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + ('<w:gridCol w:w="' + w + '"/>').repeat(n) + '</w:tblGrid>' + rows + '</w:tbl><w:p><w:pPr><w:spacing w:after="120" w:line="240" w:lineRule="auto"/></w:pPr></w:p>';
  };
  const body = [];
  const plain = (text, o) => para({ runs: [{ text, b: false, i: false }], rtl: exIsRtl(text, book.dir) }, o);
  if (book.titlePage) {
    body.push(plain(book.title, { style: 'Title', jc: 'center', spacing: '<w:spacing w:before="3600" w:after="240"/>' }));
    if (book.author) body.push(plain(book.author, { jc: 'center' }));
  }
  book.chapters.forEach((ch, ci) => {
    body.push(para({ runs: [{ text: ch.title, b: false, i: false }], rtl: exIsRtl(ch.title, book.dir) }, { style: 'Heading1', pageBreak: !exFlows(book, ch, ci), jc: 'center' }));
    let first = true;
    for (const b of ch.blocks) {
      if (b.t === 'h') { body.push(para(b, { style: 'Heading' + Math.min(3, b.level), keepNext: true })); first = true; }
      else if (b.t === 'hr') { body.push(plain('* * *', { jc: 'center', spacing: '<w:spacing w:before="240" w:after="240"/>' })); first = true; }
      else if (b.t === 'table') { body.push(table(b)); first = false; }
      else if (b.fig) { if (b.runs.some((r) => r.img.pic)) body.push(para(b, { jc: 'center', spacing: '<w:spacing w:before="160" w:after="160" w:line="240" w:lineRule="auto"/>' })); first = false; }
      else if (b.t === 'quote') { body.push(para(b, { ind: '<w:ind w:start="720" w:end="720"/>', spacing: '<w:spacing w:after="160" w:line="360" w:lineRule="auto"/>' })); first = false; }
      else if (b.t === 'li') { body.push(para(b, { prefix: b.ordered ? b.n + '. ' : '• ', ind: '<w:ind w:start="720" w:hanging="360"/>', spacing: '<w:spacing w:after="60" w:line="360" w:lineRule="auto"/>' })); first = false; }
      else if (b.ref && ch.bibField) {
        const bi = ch.blocks.indexOf(b), last = ch.blocks.length - 1;
        body.push(para(b, { ind: '<w:ind w:start="720" w:hanging="720"/>', spacing: '<w:spacing w:after="120" w:line="360" w:lineRule="auto"/>',
          pre: bi === 0 ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ADDIN ZOTERO_BIBL {"uncited":[],"omitted":[],"custom":[]} CSL_BIBLIOGRAPHY </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : '',
          post: bi === last ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : '' }));
      }
      else if (b.ref) { body.push(para(b, { ind: '<w:ind w:start="720" w:hanging="720"/>', spacing: '<w:spacing w:after="120" w:line="360" w:lineRule="auto"/>' })); }
      else if (b.note) { body.push(para(b, { spacing: '<w:spacing w:after="80"/>' })); }
      else { body.push(para(b, { spacing: '<w:spacing w:after="0" w:line="360" w:lineRule="auto"/>', ind: first ? '' : '<w:ind w:firstLine="360"/>' })); first = false; }
    }
  });
  const pn = book.pageNumbers;
  const sect = '<w:sectPr>' + (pn ? '<w:footerReference w:type="default" r:id="rId2"/>' : '') + '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>' + (pn && book.titlePage ? '<w:titlePg/>' : '') + '</w:sectPr>';
  // Zotero's document preferences (style, fields), kept where its Word add-on looks: custom properties ZOTERO_PREF_1, _2, … (255 characters each).
  let zprefs = null;
  if (book.fields) {
    const sid = /^https?:/.test(book.zoteroStyle) ? book.zoteroStyle : 'http://www.zotero.org/styles/' + book.zoteroStyle;
    const data = '<data data-version="3" zotero-version="7.0"><session id="' + Math.random().toString(36).slice(2, 10) + '"/><style id="' + exEsc(sid) + '" hasBibliography="1" bibliographyStyleHasBeenSet="0"/><prefs><pref name="fieldType" value="Field"/>' + (book.noteStyle ? '<pref name="noteType" value="1"/>' : '') + '</prefs></data>';
    const chunks = data.match(/[\s\S]{1,255}/g);
    zprefs = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
      chunks.map((c, i) => '<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="' + (i + 2) + '" name="ZOTERO_PREF_' + (i + 1) + '"><vt:lpwstr>' + exEsc(c) + '</vt:lpwstr></property>').join('') + '</Properties>';
  }
  const footer = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ' + NS + '><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>';
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + body.join('') + sect + '</w:body></w:document>';
  const st = (id, name, ppr, rpr, extra) => '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' + (extra || '') + '<w:qFormat/><w:pPr>' + ppr + '</w:pPr><w:rPr>' + rpr + '</w:rPr></w:style>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + NS + '><w:docDefaults><w:rPrDefault><w:rPr>' + FONT + '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="' + book.lang + '" w:bidi="' + (book.rtl ? book.lang : 'he') + '"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    st('Title', 'Title', '<w:spacing w:before="0" w:after="240"/><w:jc w:val="center"/>', '<w:b/><w:bCs/><w:sz w:val="56"/><w:szCs w:val="56"/>') +
    st('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="480" w:after="360"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>', '<w:b/><w:bCs/><w:sz w:val="36"/><w:szCs w:val="36"/>') +
    st('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="360" w:after="160"/><w:outlineLvl w:val="1"/>', '<w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/>') +
    st('Heading3', 'heading 3', '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="2"/>', '<w:b/><w:bCs/><w:i/><w:iCs/><w:sz w:val="24"/><w:szCs w:val="24"/>') +
    st('FootnoteText', 'footnote text', '<w:spacing w:after="40" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="20"/><w:szCs w:val="20"/>') +
    '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>' +
    '</w:styles>';
  return exZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + [...new Map(media.map((p) => [p.ext, p.mime]))].map(([ext, mime]) => '<Default Extension="' + ext + '" ContentType="' + mime + '"/>').join('') + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' + (pn ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' + (fnXml.length ? '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>' : '') + (zprefs ? '<Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/>' : '') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' + (zprefs ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/>' : '') + '</Relationships>' },
    { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + exEsc(book.title) + '</dc:title><dc:creator>' + exEsc(book.author || '') + '</dc:creator></cp:coreProperties>' },
    { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' + (pn ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : '') + (fnXml.length ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>' : '') + media.map((p, i) => '<Relationship Id="rIdPic' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image' + (i + 1) + '.' + p.ext + '"/>').join('') + '</Relationships>' },
    ...media.map((p, i) => ({ name: 'word/media/image' + (i + 1) + '.' + p.ext, data: p.data })),
    { name: 'word/document.xml', data: doc },
    { name: 'word/styles.xml', data: styles },
    ...(pn ? [{ name: 'word/footer1.xml', data: footer }] : []),
    ...(zprefs ? [{ name: 'docProps/custom.xml', data: zprefs }] : []),
    ...(fnXml.length ? [{ name: 'word/footnotes.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes ' + NS + '><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>' + fnXml.join('') + '</w:footnotes>' }] : []),
  ]);
}

// ---- footnotes ----
// A footnote in the compiled text is a marker U+E130 id U+E131; its text is book.notes[id].md (markdown).
const FN_RE = /(\d+)/g;
const exNoFn = (s) => String(s).replace(FN_RE, '');
// Markdown footnotes (^[inline] and [^id] with "[^id]: text" lines) turned into markers; their texts go into notes.
function exFootnotes(md, notes) {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n'), defs = new Map(), keep = [];
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (/^\s*(```|~~~)/.test(ln)) { fence = !fence; keep.push(ln); continue; }
    const m = fence ? null : /^\[\^([^\]\s]+)\]:\s?(.*)$/.exec(ln);
    if (m) { let body = m[2]; while (i + 1 < lines.length && /^( {2,}|\t)\S/.test(lines[i + 1])) body += ' ' + lines[++i].trim(); defs.set(m[1], body.trim()); continue; }
    keep.push(ln);
  }
  const mark = (t) => { notes.push({ md: t }); return '' + (notes.length - 1) + ''; };
  return keep.join('\n')
    .replace(/\^\[((?:[^[\]\n]|\[[^\]\n]*\])*)\]/g, (_, t) => mark(t.trim()))
    .replace(/\[\^([^\]\s]+)\](?!:)/g, (m0, id) => (defs.has(id) ? mark(defs.get(id)) : m0));
}
// Numbers footnote markers in reading order and remembers which ones a chapter used (for notes at its end).
function exFnCtx(book) { return { book, n: 0, list: [] }; }
function exFnTake(ctx, id) { ctx.n++; ctx.list.push({ n: ctx.n, id }); return ctx.n; }
function exNotesHtml(ctx) {
  if (!ctx || !ctx.list.length) return '';
  const items = ctx.list.map((x) => { const nt = ctx.book.notes[x.id]; return '<li value="' + x.n + '">' + exRunsHtml(exInline(exNoFn(nt ? nt.md : ''))) + '</li>'; }).join('');
  ctx.list = [];
  return '<div class="notes"><p class="notes-h">' + exEsc(namesFor(ctx.book.lang).notes) + '</p><ol>' + items + '</ol></div>';
}

// ---- HTML (for PDF and ePub) ----
// Where a picture's file is comes from ctx.src(pic); without it the picture is written into the page itself.
function exImgHtml(img, ctx) {
  if (!img.pic || !ctx) return '';
  const size = (img.w ? 'width: ' + img.w + 'px; ' : '') + (img.w && img.h ? 'height: ' + img.h + 'px; ' : '');
  return '<img src="' + (ctx.src ? ctx.src(img.pic) : exDataUri(img.pic)) + '" alt="' + exEsc(img.alt) + '"' + (size ? ' style="' + size.trim() + '"' : '') + '/>';
}
function exTableHtml(b, ctx) {
  const row = (r, tag) => '<tr>' + r.map((c, k) => '<' + tag + ' dir="' + (c.rtl ? 'rtl' : 'ltr') + '"' + (b.align[k] ? ' style="text-align: ' + b.align[k] + '"' : '') + '>' + exRunsHtml(c.runs, ctx) + '</' + tag + '>').join('') + '</tr>';
  return '<table dir="' + (b.rtl ? 'rtl' : 'ltr') + '"><thead>' + row(b.rows[0], 'th') + '</thead>' + (b.rows.length > 1 ? '<tbody>' + b.rows.slice(1).map((r) => row(r, 'td')).join('') + '</tbody>' : '') + '</table>';
}
const exRunsHtml = (runs, ctx) => runs.map((r) => { if (r.img) return exImgHtml(r.img, ctx); let t = exEsc(r.text).replace(FN_RE, (_, id) => (ctx ? '<sup class="fnref">' + exFnTake(ctx, +id) + '</sup>' : '')); if (r.b) t = '<strong>' + t + '</strong>'; if (r.i) t = '<em>' + t + '</em>'; return t; }).join('');
function exBlocksHtml(blocks, ctx) {
  let h = '', list = null, first = true;
  const close = () => { if (list) { h += '</' + list + '>'; list = null; } };
  for (const b of blocks) {
    const dir = b.rtl ? 'rtl' : 'ltr';
    if (b.t === 'li') { const tag = b.ordered ? 'ol' : 'ul'; if (list !== tag) { close(); h += '<' + tag + ' dir="' + dir + '">'; list = tag; } h += '<li>' + exRunsHtml(b.runs, ctx) + '</li>'; first = false; continue; }
    close();
    if (b.t === 'h') { const lv = Math.min(6, Math.max(2, b.level)); h += '<h' + lv + ' dir="' + dir + '">' + exRunsHtml(b.runs, ctx) + '</h' + lv + '>'; first = true; }
    else if (b.t === 'hr') { h += '<p class="scene">* * *</p>'; first = true; }
    else if (b.t === 'table') { h += exTableHtml(b, ctx); first = false; }
    else if (b.fig) { const pics = exRunsHtml(b.runs, ctx); if (pics) h += '<p class="figure">' + pics + '</p>'; first = false; }
    else if (b.t === 'quote') { h += '<blockquote dir="' + dir + '"><p>' + exRunsHtml(b.runs, ctx) + '</p></blockquote>'; first = false; }
    else if (b.ref) h += '<p dir="' + dir + '" class="ref">' + exRunsHtml(b.runs, ctx) + '</p>';
    else { const cls = b.note ? 'note' : first ? 'first' : ''; h += '<p dir="' + dir + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + exRunsHtml(b.runs, ctx) + '</p>'; if (!b.note) first = false; }
  }
  close();
  return h;
}
const EX_CSS = 'body { font-family: "Frank Ruhl Libre", "Literata", Georgia, "Times New Roman", serif; font-size: 12pt; line-height: 1.55; color: #111; }\n' +
  'p { margin: 0; text-indent: 1.4em; text-align: justify; }\n' +
  'p.first, p.scene, p.note, p.author { text-indent: 0; }\n' +
  'p.scene { text-align: center; margin: 1.2em 0; }\n' +
  'p.note { font-size: 10pt; color: #555; margin: 0.3em 0; text-align: start; }\n' +
  'h1 { text-align: center; font-size: 1.7em; margin: 2.2em 0 1.4em; }\n' +
  'h2 { font-size: 1.3em; margin: 1.6em 0 0.6em; } h3 { font-size: 1.1em; font-style: italic; margin: 1.2em 0 0.5em; }\n' +
  'blockquote { margin: 0.8em 2em; font-style: italic; } blockquote p { text-indent: 0; }\n' +
  'ul, ol { margin: 0.6em 0; } li { margin: 0.15em 0; }\n' +
  'p.author { text-align: center; }\n' +
  'img { max-width: 100%; max-height: 22cm; object-fit: contain; }\n' +
  'p.figure { text-indent: 0; text-align: center; margin: 1em 0; page-break-inside: avoid; break-inside: avoid; }\n' +
  'table { border-collapse: collapse; width: 100%; margin: 1em 0; font-size: 0.9em; line-height: 1.35; }\n' +
  'th, td { border: 1px solid #888; padding: 0.3em 0.5em; text-align: start; vertical-align: top; } tr { page-break-inside: avoid; break-inside: avoid; }\n' +
  'sup.fnref { font-size: 0.7em; line-height: 0; } .notes { margin-top: 2em; font-size: 0.85em; border-top: 1px solid #999; padding-top: 0.5em; } .notes-h { font-weight: bold; text-indent: 0; } .notes li { margin: 0.2em 0; }\n' +
  'p.ref { text-indent: -2em; padding-inline-start: 2em; text-align: start; margin: 0 0 0.6em; }\n' +
  '.titlepage { text-align: center; padding-top: 28%; } .titlepage h1 { font-size: 2.6em; margin: 0 0 0.5em; }\n' +
  '.chapter { page-break-before: always; break-before: page; }\n' +
  '.chapter.flow { page-break-before: auto; break-before: auto; }\n' +
  '@page { size: A4; margin: 2.5cm; }\n';
function exHtmlDoc(book, forEpub) {
  const title = '<div class="titlepage" dir="' + (exIsRtl(book.title, book.dir) ? 'rtl' : 'ltr') + '"><h1>' + exEsc(book.title) + '</h1>' + (book.author ? '<p class="author">' + exEsc(book.author) + '</p>' : '') + '</div>';
  const fc = exFnCtx(book);
  const chapters = book.chapters.map((ch, ci) => '<section class="chapter' + (exFlows(book, ch, ci) ? ' flow' : '') + '"><h1 dir="' + (exIsRtl(ch.title, book.dir) ? 'rtl' : 'ltr') + '">' + exEsc(ch.title) + '</h1>' + exBlocksHtml(ch.blocks, fc) + exNotesHtml(fc) + '</section>').join('\n');
  return '<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" lang="' + book.lang + '" dir="' + (book.rtl ? 'rtl' : 'ltr') + '"><head><meta charset="utf-8"/><title>' + exEsc(book.title) + '</title><style>' + EX_CSS + '</style></head><body>' + (book.titlePage ? title : '') + chapters + '</body></html>';
}

// ---- Markdown and plain text ----
function exMarkdown(book) {
  let s = '', fn = 0;
  const fnList = [];
  const fnMark = (t) => t.replace(FN_RE, (_, id) => { fn++; fnList.push([fn, +id]); return '[^' + fn + ']'; });
  if (book.titlePage) s += '# ' + book.title + '\n\n' + (book.author ? '*' + book.author + '*\n\n' : '');
  for (const ch of book.chapters) {
    s += (s ? '\n\n' : '') + '## ' + ch.title + '\n\n';
    const parts = [];
    for (const b of ch.blocks) {
      const t = fnMark(b.runs ? b.runs.map((r) => (r.img ? r.img.raw : r.b && r.i ? '***' + r.text + '***' : r.b ? '**' + r.text + '**' : r.i ? '*' + r.text + '*' : r.text)).join('') : '');
      if (b.t === 'h') parts.push('#'.repeat(Math.min(6, b.level + 1)) + ' ' + t);
      else if (b.t === 'hr') parts.push('* * *');
      // A table stays as it was typed; only the links to notes become plain text, as everywhere else.
      else if (b.t === 'table') parts.push(b.raw.map((ln) => fnMark(ln.replace(/(!?)\[\[([^\]]*)\]\]/g, (m0, pic, t2) => (pic ? m0 : t2.split(/\\?\|/).pop().replace(/#.*$/, ''))))).join('\n'));
      else if (b.t === 'quote') parts.push('> ' + t);
      else if (b.t === 'li') parts.push((b.ordered ? b.n + '. ' : '- ') + t);
      else parts.push(b.note ? '<sub>' + t + '</sub>' : t);
    }
    s += parts.map((p, i) => (i && /^(- |\d+\. )/.test(p) && /^(- |\d+\. )/.test(parts[i - 1]) ? '\n' : (i ? '\n\n' : '')) + p).join('');
    if (fnList.length) { s += '\n\n' + fnList.map(([n, id]) => '[^' + n + ']: ' + exNoFn((book.notes[id] || {}).md || '')).join('\n'); fnList.length = 0; }
  }
  return s.replace(/\n{3,}/g, '\n\n') + '\n';
}
function exPlain(book) {
  const words = (runs) => runs.map((r) => (r.img ? '[' + (r.img.alt || exImgName(r.img)) + ']' : r.text)).join('');
  // A table in columns, with a line under the heading.
  const table = (b) => {
    const rows = b.rows.map((r) => r.map((c) => fnMark(words(c.runs)))), wide = b.align.map((_, k) => Math.max(3, ...rows.map((r) => r[k].length)));
    const line = (r) => r.map((t, k) => (b.align[k] === 'right' ? t.padStart(wide[k]) : t.padEnd(wide[k]))).join('  ').trimEnd();
    return [line(rows[0]), wide.map((w) => '-'.repeat(w)).join('  '), ...rows.slice(1).map(line)].join('\n');
  };
  let s = '', fn = 0;
  const fnList = [];
  const fnMark = (t) => t.replace(FN_RE, (_, id) => { fn++; fnList.push([fn, +id]); return '[' + fn + ']'; });
  if (book.titlePage) s += book.title + '\n' + (book.author ? book.author + '\n' : '') + '\n\n';
  for (const ch of book.chapters) {
    s += ch.title + '\n\n';
    s += ch.blocks.map((b, i, a) => (i ? (b.t === 'li' && a[i - 1].t === 'li' ? '\n' : '\n\n') : '') + (b.t === 'hr' ? '* * *' : b.t === 'table' ? table(b) : (b.t === 'li' ? (b.ordered ? b.n + '. ' : '- ') : '') + fnMark(words(b.runs)))).join('') + '\n\n\n';
    if (fnList.length) { s += namesFor(book.lang).notes + '\n' + fnList.map(([n, id]) => n + '. ' + exRunsText(exInline(exNoFn((book.notes[id] || {}).md || '')))).join('\n') + '\n\n\n'; fnList.length = 0; }
  }
  return s.replace(/\n{4,}/g, '\n\n\n').trimEnd() + '\n';
}
// Whole-book assembly from [{name, text, notes}].
function exBook(chapters, opt) {
  const dir = opt.dir === 'ltr' || opt.dir === 'rtl' ? opt.dir : '';
  const chs = chapters.map((c) => { const ch = exChapter(c.name, c.text); if (c.notes && c.notes.length) ch.blocks.push(...c.notes); if (dir) { ch.rtl = dir === 'rtl'; for (const b of ch.blocks) { b.rtl = ch.rtl; if (b.rows) for (const c of b.rows.flat()) c.rtl = ch.rtl; } } return ch; });
  const score = chs.reduce((a, c) => a + (c.rtl ? 1 : -1), 0);
  const rtl = chs.length ? (chs.filter((c) => c.rtl).length * 2 > chs.length || (score === 0 && chs[0].rtl)) : false;
  // the language, for hyphenation, spelling and the headings the export writes itself
  const sample = chs.map((c) => c.title + ' ' + c.blocks.slice(0, 40).map(exBlockText).join(' ')).join(' ').slice(0, 20000);
  return { dir, title: opt.title, author: opt.author, titlePage: opt.titlePage !== false, pageNumbers: opt.pageNumbers !== false, pageBreaks: opt.pageBreaks !== false, chapters: chs, rtl, lang: langOf(sample, opt.lang) };
}

// ---- ePub 3 ----
// uuid: a fresh random id for the book (the caller makes it; an empty one falls back to the time).
function exEpub(book, uuid) {
  const efc = exFnCtx(book), pics = [];
  const picName = (p) => 'images/image' + (pics.indexOf(p) + 1) + '.' + p.ext;
  efc.src = (p) => { if (!pics.includes(p)) pics.push(p); return picName(p); };
  const id = 'urn:uuid:' + (uuid || 'wd-' + Date.now());
  const x = (title, inner, dir) => '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="' + book.lang + '" xml:lang="' + book.lang + '" dir="' + dir + '"><head><meta charset="utf-8"/><title>' + exEsc(title) + '</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>' + inner + '</body></html>';
  const files = [];
  const chap = book.chapters.map((ch, i) => ({ href: 'ch' + String(i + 1).padStart(3, '0') + '.xhtml', id: 'ch' + (i + 1), title: ch.title, ch }));
  if (book.titlePage) files.push({ name: 'OEBPS/title.xhtml', data: x(book.title, '<div class="titlepage"><h1 dir="' + (exIsRtl(book.title, book.dir) ? 'rtl' : 'ltr') + '">' + exEsc(book.title) + '</h1>' + (book.author ? '<p class="author">' + exEsc(book.author) + '</p>' : '') + '</div>', book.rtl ? 'rtl' : 'ltr') });
  for (const c of chap) files.push({ name: 'OEBPS/' + c.href, data: x(c.title, '<h1 dir="' + (exIsRtl(c.title, book.dir) ? 'rtl' : 'ltr') + '">' + exEsc(c.title) + '</h1>' + exBlocksHtml(c.ch.blocks, efc) + exNotesHtml(efc), book.rtl ? 'rtl' : 'ltr') });
  const nav = x(namesFor(book.lang).contents, '<nav epub:type="toc" id="toc"><h1>' + exEsc(namesFor(book.lang).contents) + '</h1><ol>' + chap.map((c) => '<li><a href="' + c.href + '">' + exEsc(c.title) + '</a></li>').join('') + '</ol></nav>', book.rtl ? 'rtl' : 'ltr');
  const ncx = '<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="' + exEsc(id) + '"/></head><docTitle><text>' + exEsc(book.title) + '</text></docTitle><navMap>' + chap.map((c, i) => '<navPoint id="n' + (i + 1) + '" playOrder="' + (i + 1) + '"><navLabel><text>' + exEsc(c.title) + '</text></navLabel><content src="' + c.href + '"/></navPoint>').join('') + '</navMap></ncx>';
  const manifest = (book.titlePage ? '<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>' : '') + '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>' + pics.map((p, i) => '<item id="img' + (i + 1) + '" href="' + picName(p) + '" media-type="' + p.mime + '"/>').join('') + chap.map((c) => '<item id="' + c.id + '" href="' + c.href + '" media-type="application/xhtml+xml"/>').join('');
  const spine = (book.titlePage ? '<itemref idref="title"/>' : '') + chap.map((c) => '<itemref idref="' + c.id + '"/>').join('');
  const opf = '<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">' + exEsc(id) + '</dc:identifier><dc:title>' + exEsc(book.title) + '</dc:title>' + (book.author ? '<dc:creator>' + exEsc(book.author) + '</dc:creator>' : '') + '<dc:language>' + book.lang + '</dc:language><meta property="dcterms:modified">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</meta></metadata><manifest>' + manifest + '</manifest><spine toc="ncx"' + (book.rtl ? ' page-progression-direction="rtl"' : '') + '>' + spine + '</spine></package>';
  const css = EX_CSS.replace(/@page[^\n]*\n/, '').replace(/body \{[^}]*\}\n/, 'body { font-family: serif; line-height: 1.5; }\n').replace('.titlepage { text-align: center; padding-top: 28%; }', '.titlepage { text-align: center; margin-top: 30%; }');
  return exZip([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OEBPS/content.opf', data: opf }, { name: 'OEBPS/nav.xhtml', data: nav }, { name: 'OEBPS/toc.ncx', data: ncx }, { name: 'OEBPS/style.css', data: css },
    ...files, ...pics.map((p) => ({ name: 'OEBPS/' + picName(p), data: p.data })),
  ]);
}

module.exports = { exEpub, EX_CRC, EX_CSS, EX_FORMATS, EX_RULE, FN_RE, exBlocks, exBlocksHtml, exBook, exCells, exChapter, exCrc, exDocx, exEsc, exFindImages, exFlatten, exFnCtx, exFnTake, exFootnotes, exHtmlDoc, exInline, exIsRtl, exMarkdown, exNoFn, exNotes, exNotesHtml, exPicInfo, exPictures, exPlain, exImgName, exDataUri, exRunsHtml, exRunsText, exStrip, exZip };
