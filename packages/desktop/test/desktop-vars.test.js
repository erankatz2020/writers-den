'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const core = path.join(__dirname, '..', '..', 'core');
const read = (dir) => fs.readdirSync(dir, { recursive: true }).filter((n) => /\.(js|css)$/.test(n))
  .map((n) => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n');

test('every --wd-* name the core reads has a desktop value', () => {
  const used = read(path.join(core, 'styles')) + read(path.join(core, 'src'));
  const vars = fs.readFileSync(path.join(__dirname, '..', 'src', 'desktop-vars.css'), 'utf8');
  const defined = new Set((vars + used).match(/--wd-[a-z0-9-]+(?=\s*:)/g));
  const missing = [...new Set([...used.matchAll(/var\((--wd-[a-z0-9-]+)/g)].map((m) => m[1]))].filter((n) => !defined.has(n));
  assert.deepStrictEqual(missing, []);
});
