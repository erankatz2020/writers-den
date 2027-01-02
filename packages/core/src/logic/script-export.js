'use strict';
// A script as a PDF page (HTML to print) or a Word file, in screenplay layout: Courier 12pt, 1.5 inches left, 1 inch right, 55 lines a
// page, page numbers top right from page 2, scene numbers in both margins. A script in Hebrew, Arabic, ... is the mirror of that
// (scriptRtl): the wide margin and the indents on the right, page numbers top left, transitions at the left. Pure text and zip building (no Obsidian, no DOM).
const { exEsc, exZip } = require('./export');
const { parseScript, scriptPages, scriptRtl, textRtl, colOf, COLS, segText } = require('./script-layout');
const { charLen } = require('./script-compile');
const { scriptWords } = require('./script-words');

const PAPER = { letter: { name: 'US Letter', w: '8.5in', h: '11in', tw: 12240, th: 15840 }, a4: { name: 'A4', w: '210mm', h: '297mm', tw: 11906, th: 16838 } };
const paper = (k) => PAPER[k] || PAPER.letter;

const segHtml = (s) => { let t = exEsc(s.text); if (s.b) t = '<b>' + t + '</b>'; if (s.i) t = '<i>' + t + '</i>'; if (s.u) t = '<u>' + t + '</u>'; return t; };
const titleHtml = (o, by) => '<section class="pg tp"><div class="tt" dir="auto">' + exEsc(o.title || '') + '</div>' + (o.author ? '<div class="by" dir="auto">' + exEsc(by) + '</div><div class="au" dir="auto">' + exEsc(o.author) + '</div>' : '') + '</section>';

// The pages as one HTML document, one fixed-size page after another, to be printed to PDF as it is (page size comes from the CSS).
function scriptHtml(text, o) {
  o = o || {};
  const pp = paper(o.paper), pages = scriptPages(text, o), rtl = scriptRtl(text, o), sec = '<section class="pg' + (rtl ? ' rtl' : '') + '">';
  const css = '@page{size:' + pp.w + ' ' + pp.h + ';margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}' +
    'body{font:12pt/12pt "Courier Prime","Courier New",Courier,monospace;color:#000}' +
    '.pg{position:relative;width:' + pp.w + ';height:' + pp.h + ';padding:1in 1in 0 1.5in;overflow:hidden;page-break-after:always;break-after:page}.pg:last-child{page-break-after:auto;break-after:auto}' +
    '.ln{position:relative;height:12pt;white-space:pre}.sn{position:absolute}.sn.l{inset-inline-start:-.75in}.sn.r{inset-inline-start:6.1in}' +
    '.rtl{direction:rtl;padding:1in 1.5in 0 1in}.rtl .pn{right:auto;left:1in}.tx{unicode-bidi:isolate}' +
    '.pn{position:absolute;top:.5in;right:1in}' +
    '.tp .tt{position:absolute;top:3.4in;left:0;right:0;text-align:center;text-transform:uppercase;text-decoration:underline}' +
    '.tp .by{position:absolute;top:4.4in;left:0;right:0;text-align:center}.tp .au{position:absolute;top:4.9in;left:0;right:0;text-align:center}';
  const body = pages.map((pg, n) => sec + (n ? '<div class="pn">' + (n + 1) + '.</div>' : '') + pg.lines.map((l) => {
    if (l.blank) return '<div class="ln"></div>';
    const sn = l.sn ? '<span class="sn l">' + exEsc(l.sn) + '</span><span class="sn r">' + exEsc(l.sn) + '</span>' : '';
    const tx = l.segs.map(segHtml).join('');
    if (!rtl && !l.rtl) return '<div class="ln"' + (l.ind ? ' style="margin-left:' + l.ind + 'ch"' : '') + '>' + sn + tx + '</div>';
    // The line stands where the page's direction puts it; its text runs in its own. Centred lines and transitions are placed by the
    // browser, since letters outside Courier can have another width.
    const st = l.at ? 'width:' + COLS + 'ch;text-align:' + (l.at === 'mid' ? 'center' : 'end') : 'margin-inline-start:' + l.ind + 'ch' + (l.w ? ';width:' + l.w + 'ch;text-align:end' : '');
    return '<div class="ln" style="' + st + '">' + sn + '<span class="tx" dir="' + (l.rtl ? 'rtl' : 'ltr') + '">' + tx + '</span></div>';
  }).join('') + '</section>').join('');
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + exEsc(o.title || 'Script') + '</title><style>' + css + '</style></head><body>' + (o.titlePage ? titleHtml(o, scriptWords(text, o.lang).by) : '') + body + '</body></html>';
}

// ---- Word ----
const FONT = '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:eastAsia="Courier New" w:cs="Courier New"/>';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
// extra: { b, rtl }. Word takes bold and italic for right-to-left text from marks of their own (bCs, iCs).
const runX = (r, extra) => '<w:r><w:rPr>' + FONT + (r.b || (extra && extra.b) ? '<w:b/>' + (extra && extra.rtl ? '<w:bCs/>' : '') : '') + (r.i ? '<w:i/>' + (extra && extra.rtl ? '<w:iCs/>' : '') : '') + (r.u ? '<w:u w:val="single"/>' : '') + (extra && extra.rtl ? '<w:rtl/>' : '') + '</w:rPr><w:t xml:space="preserve">' + exEsc(r.text) + '</w:t></w:r>';
const twips = (chars) => Math.round(chars * 144);   // a character of Courier 12pt is 0.1 inch
// o: { before (lines), left, right (characters), jc, keepNext, hanging, bidi }. In a bidi paragraph Word reads left as the side where
// lines start, so left, right and jc turn round with it.
function paraX(runsHtml, o) {
  o = o || {};
  return '<w:p><w:pPr>' + (o.keepNext ? '<w:keepNext/>' : '') + (o.bidi ? '<w:bidi/>' : '') + '<w:spacing w:before="' + ((o.before || 0) * 240) + '" w:after="0" w:line="240" w:lineRule="exact"/>' +
    '<w:ind w:left="' + twips(o.left || 0) + '" w:right="' + twips(o.right || 0) + '"' + (o.hanging ? ' w:hanging="' + o.hanging + '"' : '') + '/>' + (o.jc ? '<w:jc w:val="' + o.jc + '"/>' : '') + '</w:pPr>' + runsHtml + '</w:p>';
}
const joinLines = (lines, x) => lines.map((l, i) => (i ? '<w:r><w:br/></w:r>' : '') + l.map((r) => runX(r, x)).join('')).join('');

// A .docx of the script: one paragraph for each element with the usual indents. Word breaks the pages itself, so there is no
// (MORE) or (CONT'D) in it; the PDF has them.
function scriptDocx(text, o) {
  o = o || {};
  const pp = paper(o.paper), els = parseScript(text, o), body = [], COL = colOf(o.mode), stage = o.mode === 'stage';
  const rtl = scriptRtl(text, o), by = scriptWords(text, o.lang).by;
  const str = (lines) => lines.map(segText).join(' ');
  // A short element (a name, a heading, a transition) stays on the page's side; its text runs in its own direction.
  const short = (lines, x, p) => paraX(joinLines(lines, { b: x && x.b, rtl: textRtl(str(lines), rtl, true) }), Object.assign({ bidi: rtl }, p));
  // A paragraph of a column runs in its own direction. Against the page's, its column keeps its place, and a single line its side.
  const block = (lines, role, p) => {
    const r = textRtl(str(lines), rtl), left = COL[role][0], right = COLS - left - COL[role][1];
    const at = r === rtl ? { left, right } : { left: right, right: left, jc: lines.every((l) => charLen(segText(l)) <= COL[role][1]) ? 'right' : '' };
    return paraX(joinLines(lines, { rtl: r }), Object.assign({ bidi: r }, at, p));
  };
  const mar = (hdr) => '<w:pgSz w:w="' + pp.tw + '" w:h="' + pp.th + '"/><w:pgMar w:top="1440" w:right="' + (rtl ? 2160 : 1440) + '" w:bottom="1080" w:left="' + (rtl ? 1440 : 2160) + '" w:header="720" w:footer="720" w:gutter="0"/>' + (hdr || '');
  if (o.titlePage) {
    const c = (t, before, b) => short([[{ text: t }]], { b }, { jc: 'center', before });
    body.push(c(String(o.title || '').toUpperCase(), 14, true));
    if (o.author) { body.push(c(by, 2)); body.push(c(o.author, 1)); }
    body.push('<w:p><w:pPr><w:sectPr>' + mar() + '</w:sectPr></w:pPr></w:p>');
  }
  for (const e of els) {
    if (e.t === 'heading') {
      const runs = joinLines([e.runs], { b: true, rtl: textRtl(segText(e.runs), rtl, true) });
      body.push(paraX(e.sn ? '<w:r><w:rPr>' + FONT + '<w:b/></w:rPr><w:t>' + exEsc(e.sn) + '</w:t></w:r><w:r><w:tab/></w:r>' + runs : runs, { bidi: rtl, before: e.sb == null ? 2 : e.sb, keepNext: true, hanging: e.sn ? 720 : 0 }));
    } else if (e.t === 'action') body.push(block(e.lines, 'action', { before: 1 }));
    else if (e.t === 'speech') body.push(short([e.runs], null, { before: 1, left: 4, hanging: twips(4) }));
    else if (e.t === 'dialogue') {
      body.push(short([e.name], null, stage ? { before: 1, jc: 'center', keepNext: true } : { before: 1, left: COL.character[0], keepNext: true }));
      e.parts.forEach((p, i) => {
        const last = i === e.parts.length - 1;
        if (p.t === 'parenthetical') body.push(block([p.runs], 'parenthetical', { keepNext: !last }));
        else body.push(block(p.lines, 'dialogue'));
      });
    } else if (e.t === 'transition') body.push(short([e.runs], null, { before: 1, jc: 'right' }));
    else if (e.t === 'centered') body.push(short(e.lines, null, { before: e.sb == null ? 1 : e.sb, jc: 'center' }));
    else if (e.t === 'break') body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  }
  const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:headerReference w:type="first" r:id="rId3"/>' + mar('<w:pgNumType w:start="1"/><w:titlePg/>' + (rtl ? '<w:bidi/>' : '')) + '</w:sectPr>';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const doc = head + '<w:document ' + NS + '><w:body>' + body.join('') + sect + '</w:body></w:document>';
  const styles = head + '<w:styles ' + NS + '><w:docDefaults><w:rPrDefault><w:rPr>' + FONT + '<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="exact"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>';
  const hdr = head + '<w:hdr ' + NS + '><w:p><w:pPr>' + (rtl ? '<w:bidi/>' : '') + '<w:jc w:val="right"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:rPr>' + FONT + '</w:rPr><w:t>1</w:t></w:r></w:fldSimple><w:r><w:rPr>' + FONT + '</w:rPr><w:t>.</w:t></w:r></w:p></w:hdr>';
  const hdr0 = head + '<w:hdr ' + NS + '><w:p/></w:hdr>';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  return exZip([
    { name: '[Content_Types].xml', data: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
    { name: '_rels/.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + REL + 'officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
    { name: 'docProps/core.xml', data: head + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + exEsc(o.title || '') + '</dc:title><dc:creator>' + exEsc(o.author || '') + '</dc:creator></cp:coreProperties>' },
    { name: 'word/_rels/document.xml.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + REL + 'styles" Target="styles.xml"/><Relationship Id="rId2" Type="' + REL + 'header" Target="header1.xml"/><Relationship Id="rId3" Type="' + REL + 'header" Target="header2.xml"/></Relationships>' },
    { name: 'word/document.xml', data: doc }, { name: 'word/styles.xml', data: styles },
    { name: 'word/header1.xml', data: hdr }, { name: 'word/header2.xml', data: hdr0 },
  ]);
}

module.exports = { PAPER, scriptHtml, scriptDocx, segText };
