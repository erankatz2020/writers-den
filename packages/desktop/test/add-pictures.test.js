'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLibraryFs } = require('../src/library-fs');
const { createVault } = require('../src/vault');
const { keepPictures, picturesFolder, picturesIn } = require('../src/add-pictures');

const png = (n) => { const b = Buffer.alloc(40); b.writeUInt32BE(0x89504E47, 0); b[30] = n; return b.buffer.slice(b.byteOffset, b.byteOffset + 40); };
async function setup(t, pictureFolder = 'Pictures') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-pics-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (rel, data) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), data); };
  put('Heist/_project.md', '---\ntype: project\n---\n');
  put('Heist/Chapters/One.md', 'x');
  put('Other/map.png', 'png');
  put('Loose.md', 'x');
  const { files, load } = createVault(createLibraryFs(dir, async () => {}));
  await load();
  const book = files.get('Heist');
  return { dir, files, host: { files, settings: { get: () => ({ pictureFolder }) }, project: { folderOf: (f) => (f.path.startsWith('Heist/') ? book : null) } } };
}

test('a picture is kept in its book, under a name no other file has', async (t) => {
  const { host, files, dir } = await setup(t), note = files.get('Heist/Chapters/One.md'), now = new Date(2026, 0, 5, 9, 7);
  const r = await keepPictures(host, note, [{ name: 'map.png', data: png(1) }, { name: '', data: png(2) }, { name: 'a#b.heic', data: new ArrayBuffer(30) }], now);
  assert.deepEqual(r, { links: ['![[map 2.png]]', '![[Picture 2026-01-05 09.07.png]]'], refused: ['a#b.heic'] });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'Heist/Pictures')), ['Picture 2026-01-05 09.07.png', 'map 2.png']);
  // The same picture again is not copied; another one in the same minute is.
  assert.deepEqual((await keepPictures(host, note, [{ name: '', data: png(2) }, { name: '', data: png(3) }], now)).links, ['![[Picture 2026-01-05 09.07.png]]', '![[Picture 2026-01-05 09.07 2.png]]']);
});

test('the folder: in the book, beside a loose note, and never hidden or outside', async (t) => {
  const { host, files } = await setup(t), one = files.get('Heist/Chapters/One.md');
  assert.equal(picturesFolder(host, one), 'Heist/Pictures/');
  assert.equal(picturesFolder(host, files.get('Loose.md')), 'Pictures/');
  host.settings.get = () => ({ pictureFolder: '../.art/Maps' });
  assert.equal(picturesFolder(host, one), 'Heist/art/Maps/');
  host.settings.get = () => ({ pictureFolder: '' });
  assert.equal(picturesFolder(host, one), 'Heist/');
});

test('a paste is a picture only when it is not text', () => {
  const pic = { name: 'image.png', type: 'image/png' }, data = (files, text) => ({ files, getData: () => text });
  assert.equal(picturesIn(data([pic], '')).length, 1);
  assert.equal(picturesIn(data([pic], 'A line from Word')).length, 0);
  assert.equal(picturesIn(data([{ name: 'map.png', type: 'image/png' }], 'map.png')).length, 1);
  assert.equal(picturesIn(data([{ name: 'plan.pdf', type: 'application/pdf' }], '')).length, 0);
});
