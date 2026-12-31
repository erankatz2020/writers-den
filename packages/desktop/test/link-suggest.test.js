'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EditorState } = require('@codemirror/state');
const { CompletionContext } = require('@codemirror/autocomplete');
const { createLibraryFs } = require('../src/library-fs');
const { createVault } = require('../src/vault');
const { linkOptions, linkSource } = require('../src/link-suggest');

test('notes and their aliases are offered, the same book first', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-links-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (p, text) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), text); };
  write('A/One.md', 'x');
  write('A/People/Dana.md', '---\naliases: [Dee, דנה]\n---\n');
  write('B/Dana.md', 'x');
  write('A/map.png', 'x');
  const vault = createVault(createLibraryFs(dir, async () => {}));
  await vault.load();

  const list = linkOptions(vault.files, vault.files.get('A/One.md'));
  assert.deepEqual(list.map((o) => o.label).sort(), ['Dana', 'Dana', 'Dee', 'דנה'].sort());
  assert.deepEqual(list.find((o) => o.label === 'Dee'), { label: 'Dee', detail: '→ Dana', insert: 'A/People/Dana|Dee', boost: 1 });
  assert.equal(list.find((o) => o.detail === 'B').boost, 0);
  assert.deepEqual(linkOptions(vault.files, vault.files.get('A/One.md'), true).filter((o) => /png/.test(o.label)), [{ label: 'map.png', detail: 'A', insert: 'map.png', boost: 3 }]);
});

test('the list opens only inside an unfinished [[', () => {
  const at = (doc) => linkSource(() => [])(new CompletionContext(EditorState.create({ doc }), doc.length, false));
  assert.equal(at('see [[Da').from, 6);
  assert.equal(at('[[').from, 2);
  for (const doc of ['see [Da', '[[Dana]] and', '[[Dana|her']) assert.equal(at(doc), null);
});
