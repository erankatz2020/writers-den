'use strict';
// Writing sessions: the count of words as you type, the day's words and goal, the timer, and the writing log file.
const test = require('node:test');
const assert = require('node:assert/strict');
const { WritingSessions } = require('../src/ui/sessions');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
function make(settings = {}, files = { 'Book/_project.md': '---\ntype: project\n---\n', 'Book/One.md': 'a b c' }) {
  const host = fakeHost({ project: { folderOf: (f) => (f && f.path.startsWith('Book/') ? host.state.vault.get('Book') : null), countWords: (t) => String(t).split(/\s+/).filter(Boolean).length } });
  host.state.vault = fakeVault(files);
  host.state.settings = { logEnabled: true, goalWords: 0, ...settings };
  host.settings = { get: () => host.state.settings, save: async () => { host.calls.push('save'); } };
  host.ui = Object.assign({}, host.ui, { notice: (t) => { host.calls.push('notice:' + t); } });
  host.files = Object.assign({}, host.files, { frontmatter: () => null, normalizePath: (p) => p, createFolder: async (p) => host.state.vault.createFolder ? host.state.vault.createFolder(p) : undefined });
  const hooks = { changed: 0, saved: 0, chimes: 0 };
  const s = new WritingSessions(host, { changed: () => { hooks.changed++; }, logSaved: () => { hooks.saved++; }, chime: () => { hooks.chimes++; } });
  return { host, s, hooks, file: host.state.vault.get('Book/One.md') };
}

test('an edit is counted against the last count of that note, after a short pause', async () => {
  const { s, hooks, file } = make();
  s.seed(file, 'a b c');
  s.edited(file, () => 'a b c d e f g');
  s.edited(file, () => 'a b c d e f g h');   // typing on: counted once
  await wait();
  assert.equal(s.ss.words, 5);
  assert.equal(s.dayWords(), 5);
  assert.ok(hooks.changed >= 1);
});

test('notes outside a project, and helper notes, do not count', async () => {
  const { s, host } = make({}, { 'Other/Loose.md': 'x', 'Book/_project.md': '', 'Book/_notepad.md': 'x' });
  const loose = host.state.vault.get('Other/Loose.md'), helper = host.state.vault.get('Book/_notepad.md');
  s.seed(loose, 'x'); s.edited(loose, () => 'x y z');
  s.seed(helper, 'x'); s.edited(helper, () => 'x y z');
  await wait();
  assert.equal(s.ss.words, 0);
});

test('the word goal says so once when it is reached, and the chime sounds', async () => {
  const { s, host, hooks, file } = make({ goalWords: 2, goalScope: 'session' });
  s.seed(file, 'a b c'); s.edited(file, () => 'a b c d e'); await wait();
  assert.equal(hooks.chimes, 1);
  assert.equal(host.calls.filter((c) => /Word goal reached: 2 words/.test(c)).length, 1);
  s.edited(file, () => 'a b c d e f'); await wait();
  assert.equal(hooks.chimes, 1, 'only once');
});

test('the timer counts down to a set time, then stops and chimes', () => {
  const { s, hooks } = make({ timerMinutes: 1 });
  assert.equal(s.timerText(), '01:00');
  s.timerToggle(); assert.equal(s.ss.timer.running, true);
  s.ss.timer.startedAt -= 61000; s.tickSession();
  assert.equal(s.ss.timer.running, false);
  assert.equal(hooks.chimes, 1);
  s.newSession();
  assert.equal(s.ss.timer.elapsed, 0);
});

test('the log is written to the project\u2019s _writing-log.md: words, added and deleted', async () => {
  const { s, hooks, host, file } = make();
  s.logTick(file, 7); s.logTick(file, -2);
  await s.flushLog();
  const text = host.state.vault.text('Book/_writing-log.md');
  assert.match(text, new RegExp(host.today()));
  assert.match(text, /\b5\b/);
  assert.equal(hooks.saved, 1);
});

test('an edit logs nothing when the log is off', async () => {
  const { s, host, file } = make({ logEnabled: false });
  s.logTick(file, 5); await s.flushLog();
  assert.equal(host.state.vault.get('Book/_writing-log.md'), null);
});
