'use strict';
// The pictures of a book that is being exported: finds each file, reads it, and changes the kinds a format cannot hold into PNG
// (by drawing them on a canvas). What stays out is returned with the reason, so an export never drops a picture silently.
const { exDataUri, exImgName, exInline, exPicInfo, exPictures } = require('../logic/export');

const PIC_NAME = /\.(png|jpe?g|gif|webp|svg|avif|bmp|tiff?|heic|ico)$/i;
const HOLDS = { docx: ['png', 'jpg', 'gif'], epub: ['png', 'jpg', 'gif', 'svg'] };   // a web page (the PDF) holds them all

// Draws a picture again as PNG (a photo as JPEG): { data, mime, ext, w, h }, or null where there is no page to draw on.
async function redraw(pic) {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const im = new Image();
  im.src = exDataUri(pic);
  await im.decode();
  const w = im.naturalWidth || 600, h = im.naturalHeight || 400, k = pic.ext === 'svg' ? Math.max(1, Math.min(3, 2400 / Math.max(w, h))) : 1;   // drawings are made larger, so they print sharp
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  const jpg = pic.ext === 'jpg', bin = atob(cv.toDataURL(jpg ? 'image/jpeg' : 'image/png', 0.92).split(',')[1]);
  return { data: Uint8Array.from(bin, (c) => c.charCodeAt(0)), mime: jpg ? 'image/jpeg' : 'image/png', ext: jpg ? 'jpg' : 'png', w, h };
}

/** Puts img.pic ({ data, mime, ext, w, h }) in every picture of the book it can. paths: each chapter's own path, to follow its links.
 * @returns {Promise<{name:string, why:string}[]>} what is left out. */
async function loadPictures(host, book, paths, format, convert) {
  const left = [], seen = new Map();
  const load = async (file) => {
    const data = new Uint8Array(await host.files.readBinary(file)), info = exPicInfo(data);
    if (!info) return { why: PIC_NAME.test(file.name) ? 'this kind of picture cannot be exported' : 'not a picture' };
    let pic = Object.assign({ data }, info);
    const holds = HOLDS[format];
    if (holds && (!holds.includes(pic.ext) || (format === 'docx' && pic.turned))) {
      let again = null;
      try { again = await (convert || redraw)(pic); } catch (e) { console.error('Picture', file.path, e); }
      if (again) pic = again; else if (!holds.includes(pic.ext)) return { why: 'this kind of picture cannot be exported' };
    }
    return { pic };
  };
  for (const { img, chapter } of exPictures(book)) {
    const from = paths[chapter] || '', miss = (why) => left.push({ name: exImgName(img) || 'a picture without a name', why });
    if (img.web) { miss('on the web, not in your files'); continue; }
    const name = img.target.split('#')[0].trim();
    const file = name ? host.files.resolveLink(name, from) || host.files.get(host.files.normalizePath(from.split('/').slice(0, -1).concat(name).join('/'))) : null;
    if (!file || file.children) { miss('file not found'); continue; }
    if (file.extension === 'md') { miss('a note shown inside another'); continue; }
    if (!seen.has(file.path)) seen.set(file.path, await load(file).catch(() => ({ why: 'the file could not be read' })));
    const got = seen.get(file.path);
    if (got.pic) img.pic = got.pic; else miss(got.why);
  }
  for (const nt of book.notes || []) for (const r of exInline(nt.md)) if (r.img) left.push({ name: exImgName(r.img), why: 'inside a footnote' });
  return left;
}

// Each thing left out once, with the reason.
const leftOutList = (left) => [...new Set(left.map((x) => x.name + ' (' + x.why + ')'))];
// One line for the writer: what was left out and why, the first few by name.
function leftOutText(left) {
  if (!left.length) return '';
  const uniq = leftOutList(left), more = uniq.length - 4;
  return 'Left out: ' + uniq.slice(0, 4).join(', ') + (more > 0 ? ', and ' + more + ' more' : '') + '.';
}

module.exports = { leftOutList, leftOutText, loadPictures };
