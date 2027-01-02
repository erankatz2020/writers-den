'use strict';
// The installers' icon. 0.6.0 was built with Electron's own, because electron-builder took a folder called "icon" for the app's.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { convertIcon } = require('app-builder-lib/out/util/iconConverter');

const app = path.join(__dirname, '..'), { build } = require('../package.json');
for (const [name, format] of [['mac', 'icns'], ['win', 'ico']]) {
  test('electron-builder makes the ' + name + ' icon from the app’s own picture', async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-icon-'));
    try {
      const r = await convertIcon({ sources: [build[name].icon], fallbackSources: [], roots: [path.join(app, build.directories.buildResources), app], format, outDir });
      assert.equal(r.isFallback, false);
      assert.ok(r.icons.length && fs.statSync(r.icons[0].file).size > 10000);
    } finally { fs.rmSync(outDir, { recursive: true, force: true }); }
  });
}
