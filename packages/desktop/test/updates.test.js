'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createUpdateCheck, isNewer, newestVersion } = require('../src/update-check');

const release = (tag_name, more) => Object.assign({ tag_name, draft: false, prerelease: true }, more);

test('versions compare as numbers, not as text', () => {
  assert.ok(isNewer('0.10.0', '0.9.9'));
  assert.ok(isNewer('1.0.0', '0.99.0'));
  assert.ok(!isNewer('0.1.0', '0.1.0'));
  assert.ok(!isNewer('0.1.0', '0.2.0'));
});

test('only published desktop releases count, not the plugin\'s', () => {
  assert.strictEqual(newestVersion([release('1.3.0'), release('desktop-0.2.0'), release('desktop-0.10.0'), release('desktop-9.0.0', { draft: true }), release('desktop-next')]), '0.10.0');
  assert.strictEqual(newestVersion([release('1.3.0')]), '');
  assert.strictEqual(newestVersion({ message: 'Not Found' }), '');
});

test('"Not now" quiets that version until a newer one, and asking still answers', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-updates-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  let list = [release('desktop-0.2.0'), release('1.3.0')];
  const opened = [];
  const make = () => createUpdateCheck({ current: '0.1.0', file: path.join(dir, 'updates.json'), get: async () => ({ ok: true, json: async () => list }), open: (url) => opened.push(url) });
  const updates = make();
  updates.openPage();
  assert.deepStrictEqual(opened, []);   // nothing found yet, nowhere to go
  assert.deepStrictEqual(await updates.check(false), { current: '0.1.0', version: '0.2.0' });
  updates.openPage();
  assert.deepStrictEqual(opened, ['https://github.com/erankatz2020/writers-den/releases/tag/desktop-0.2.0']);
  updates.skip();
  assert.strictEqual((await make().check(false)).version, '');
  assert.strictEqual((await make().check(true)).version, '0.2.0');
  list = [release('desktop-0.3.0')];
  assert.strictEqual((await make().check(false)).version, '0.3.0');
});

test('an answer that is not a list of releases is an error, not "up to date"', async () => {
  const updates = createUpdateCheck({ current: '0.1.0', file: '', get: async () => ({ ok: false, status: 403 }), open() {} });
  await assert.rejects(updates.check(true), /403/);
});
