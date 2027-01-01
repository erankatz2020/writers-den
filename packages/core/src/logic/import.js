'use strict';
// Import: Word (.docx) and RTF to markdown without any library, and the layout guess for text read from a PDF.
// Plain functions with no host. Moved out of src/plugin.js unchanged (phase 2 of the shared core split). pdfToMarkdown takes the pdf.js
// loader from its caller (the Host), so it needs nothing from Obsidian.
const { firstDir, mostlyRtl } = require('./direction');

// ---- import: Word (.docx) and RTF to markdown, without any library ----
const ZIP_MAX = 64 * 1024 * 1024;   // refuse to unpack more than this from one zip entry
async function unzipEntry(buf, wanted) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), len = buf.byteLength;
  const bad = () => new Error('damaged zip file');
  // The end-of-central-directory record is within the last 64 KB.
  let e = len - 22; const lowest = Math.max(0, len - 22 - 65535);
  while (e >= lowest && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < lowest) throw new Error('not a zip file');
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  if (n === 0xFFFF || p === 0xFFFFFFFF) throw new Error('zip64 files are not supported');
  for (let k = 0; k < n; k++) {
    if (p + 46 > len || dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    if (p + 46 + nl > len) throw bad();
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    if (name === wanted) {
      if (csize === 0xFFFFFFFF || usize === 0xFFFFFFFF || off === 0xFFFFFFFF) throw new Error('zip64 files are not supported');
      if (usize > ZIP_MAX) throw new Error('file is too large to import');
      if (off + 30 > len || dv.getUint32(off, true) !== 0x04034b50) throw bad();
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      if (start + csize > len) throw bad();
      const data = u8.slice(start, start + csize);
      if (method === 0) return data.buffer;
      if (method !== 8) throw new Error('unsupported zip compression (method ' + method + ')');
      // Inflate with a cap on the real output size: the size a zip declares can be wrong, or a lie.
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const parts = []; let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > ZIP_MAX) { try { await reader.cancel(); } catch { /* ignore */ } throw new Error('file is too large to import'); }
        parts.push(value);
      }
      const out = new Uint8Array(total); let o = 0;
      for (const c of parts) { out.set(c, o); o += c.length; }
      return out.buffer;
    }
    p += 46 + nl + el + cl;
  }
  return null;
}
function xmlText(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
function docxXmlToMarkdown(xml) {
  const flag = (props, tag) => { const m = new RegExp('<w:' + tag + '(\\s[^>]*)?/>').exec(props); return !!m && !/w:val="(0|false|none)"/.test(m[1] || ''); };
  const paras = [];
  for (const pm of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []) {
    const style = (/<w:pStyle w:val="([^"]+)"/.exec(pm) || [])[1] || '';
    let h = 0; const hm = /^(?:Heading|heading|כותרת|عنوان|العنوان|سرفصل|Titre|Überschrift|berschrift|Título|Ttulo|Titolo|Заголовок|Kop|Rubrik)\s?(\d)$/.exec(style);
    if (hm) h = Math.min(6, +hm[1]); else if (/^(Title|כותרת|العنوان|عنوان|Titre|Titel|Título|Ttulo|Titolo)$/i.test(style)) h = 1;
    const list = /<w:numPr>/.test(pm);
    const runs = [];
    for (const rm of pm.match(/<w:r[ >][\s\S]*?<\/w:r>/g) || []) {
      const props = (/<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(rm) || [null, ''])[1];
      let text = '';
      for (const t of rm.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:tab\/>|<w:br\/>/g) || []) text += t === '<w:tab/>' ? ' ' : t === '<w:br/>' ? '\n' : xmlText(t.replace(/<[^>]+>/g, ''));
      if (text) runs.push({ text, b: !h && flag(props, 'b'), i: flag(props, 'i') });
    }
    const merged = [];
    for (const r of runs) { const l = merged[merged.length - 1]; if (l && l.b === r.b && l.i === r.i) l.text += r.text; else merged.push({ ...r }); }
    let line = '';
    for (const r of merged) {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text);
      const mark = (r.b ? '**' : '') + (r.i ? '*' : '');
      line += m[2] ? m[1] + mark + m[2] + mark.split('').reverse().join('') + m[3] : r.text;
    }
    line = line.replace(/\s+$/, '');
    if (!line) continue;
    paras.push((h ? '#'.repeat(h) + ' ' : list ? '- ' : '') + line);
  }
  // list items stay together; everything else is a paragraph
  let out = '';
  paras.forEach((p, i) => { out += (i && !(p.startsWith('- ') && paras[i - 1].startsWith('- ')) ? '\n\n' : i ? '\n' : '') + p; });
  return out + '\n';
}
async function docxToMarkdown(buf) {
  const x = await unzipEntry(buf, 'word/document.xml');
  if (!x) throw new Error('no document.xml');
  return docxXmlToMarkdown(new TextDecoder('utf-8').decode(x));
}
function rtfToText(rtf) {
  const cp = (/\\ansicpg(\d+)/.exec(rtf) || [])[1];
  let dec; try { dec = new TextDecoder(cp ? 'windows-' + cp : 'windows-1252'); } catch { dec = new TextDecoder('windows-1252'); }
  const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer', 'footnote', 'generator', 'listtable', 'listoverridetable', 'rsidtbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl', 'fldinst', 'bkmkstart', 'bkmkend']);
  let out = '', i = 0, st = { skip: false, uc: 1 };
  const stack = [];
  const n = rtf.length;
  let skipFallback = 0;
  while (i < n) {
    const ch = rtf[i];
    if (ch === '{') { stack.push({ ...st }); i++; continue; }
    if (ch === '}') { st = stack.pop() || st; i++; continue; }
    if (ch === '\\') {
      i++;
      const c = rtf[i];
      if (c === '\\' || c === '{' || c === '}') { if (!st.skip && !skipFallback) out += c; else if (skipFallback) skipFallback--; i++; continue; }
      if (c === '*') { st.skip = true; i++; continue; }
      if (c === "'") { const b = parseInt(rtf.substr(i + 1, 2), 16); i += 3; if (skipFallback) { skipFallback--; continue; } if (!st.skip && !isNaN(b)) out += dec.decode(Uint8Array.of(b)); continue; }
      if (c === '~') { if (!st.skip) out += ' '; i++; continue; }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
      if (!m) { i++; continue; }
      i += m[0].length;
      const w = m[1], val = m[2] !== undefined ? parseInt(m[2], 10) : null;
      if (SKIP.has(w)) st.skip = true;
      else if (w === 'par' || w === 'sect' || w === 'page') { if (!st.skip) out += '\n\n'; }
      else if (w === 'line') { if (!st.skip) out += '\n'; }
      else if (w === 'tab') { if (!st.skip) out += ' '; }
      else if (w === 'uc' && val !== null) st.uc = val;
      else if (w === 'u' && val !== null) { if (!st.skip) out += String.fromCodePoint(val < 0 ? val + 65536 : val); skipFallback = st.uc; }
      continue;
    }
    i++;
    if (ch === '\r' || ch === '\n') continue;
    if (skipFallback) { skipFallback--; continue; }
    if (!st.skip) out += ch;
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

// PDF: Obsidian ships pdf.js, so text is read with its own loader. Layout is guessed from line positions.
const mirrored = (s) => s.replace(/[()[\]{}<>«»]/g, (c) => ({ '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' })[c]);
// The pieces of a line in reading order. A PDF keeps a right-to-left line (Hebrew, Arabic) in the order of the paper, left to
// right, each word already turned to read: the line is taken from its right end, with words of a left-to-right language that
// stand together kept in their own order, and a bracket that stands alone turned the other way.
function pdfLineText(parts) {
  const plain = parts.map((p) => p.str).join('');
  if (parts.length < 2 || !mostlyRtl(plain)) return plain;
  const sorted = parts.filter((p) => p.str).sort((a, b) => a.x - b.x), out = [];
  const ltr = (p) => firstDir(p.str) === 'ltr', number = (p) => /\p{N}/u.test(p.str) && !firstDir(p.str);
  for (let i = 0; i < sorted.length; i++) {
    if (!ltr(sorted[i])) { const p = sorted[i]; out.push(/[\p{L}\p{N}]/u.test(p.str) ? p.str : mirrored(p.str)); continue; }
    let end = i;
    for (let j = i + 1; j < sorted.length && firstDir(sorted[j].str) !== 'rtl'; j++) if (ltr(sorted[j]) || number(sorted[j])) end = j;
    out.push(sorted.slice(i, end + 1).map((p) => p.str).join(''));
    i = end;
  }
  return out.reverse().join('');
}
function pdfPagesToText(pages) {
  const out = [];
  for (const items of pages) {
    const lines = [];
    let cur = null;
    for (const it of items) {
      if (typeof it.str !== 'string') continue;
      const y = it.transform ? it.transform[5] : 0, h = it.height || (it.transform ? Math.abs(it.transform[3]) : 10) || 10;
      if (!cur || Math.abs(y - cur.y) > h * 0.5) { cur = { y, h, parts: [] }; lines.push(cur); }
      cur.parts.push({ str: it.str, x: it.transform ? it.transform[4] : 0 }); cur.h = Math.max(cur.h, h);
    }
    const ls = lines.map((l) => ({ ...l, text: pdfLineText(l.parts).replace(/\s+/g, ' ').trim() })).filter((l) => l.text && !/^\d{1,4}$/.test(l.text));
    let para = '';
    const hs = ls.map((l) => l.h).sort((x, y) => x - y), med = hs.length ? hs[Math.floor(hs.length / 2)] : 10;
    const isHead = (l) => l.h >= med * 1.25 && l.text.length < 100;
    ls.forEach((l, i) => {
      const prev = ls[i - 1];
      const gap = prev ? prev.y - l.y : 0;
      if (isHead(l)) { if (para) out.push(para); para = ''; out.push('## ' + l.text); }
      else if (prev && isHead(prev)) para = l.text;
      else if (prev && gap > prev.h * 1.7) { out.push(para); para = l.text; }
      else if (!para) para = l.text;
      else if (/[A-Za-zÀ-ɏ]-$/.test(para) && /^[a-zß-ɏ]/.test(l.text)) para = para.slice(0, -1) + l.text;
      else para += ' ' + l.text;
    });
    if (para) out.push(para);
  }
  // join paragraphs that were only split by a page break
  const joined = [];
  for (const p of out) {
    const last = joined[joined.length - 1];
    if (last !== undefined && !/[.!?:;"”’»)׃؟؛۔]$/.test(last) && /^(?:\p{Ll}|\p{Lo})/u.test(p) && last.length > 60) joined[joined.length - 1] = last + ' ' + p;
    else joined.push(p);
  }
  return joined.join('\n\n') + '\n';
}

// loadPdfJs: a function that gives the pdf.js library (Obsidian's own, or the desktop app's).
async function pdfToMarkdown(buf, loadPdfJs) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) { const page = await doc.getPage(n); const tc = await page.getTextContent(); pages.push(tc.items); }
  try { doc.destroy(); } catch { /* ignore */ }
  const text = pdfPagesToText(pages);
  if (text.trim().length < 20) throw new Error('no text layer (a scanned PDF)');
  return text;
}

module.exports = { pdfToMarkdown, ZIP_MAX, docxToMarkdown, docxXmlToMarkdown, pdfPagesToText, rtfToText, unzipEntry, xmlText };
