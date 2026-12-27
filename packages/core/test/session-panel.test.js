'use strict';
// The session panel, built in the core with a fake host: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { WritingSessions } = require('../src/ui/sessions');
const { SessionPanel } = require('../src/ui/session-panel');
const { fakeHost } = require('./fake-host');
const { FakeEl } = require('./fake-dom');

const tick = () => new Promise((r) => setImmediate(r));

test('The panel: countdown, word goal and what its button says', async () => {
  const host = fakeHost(), s = host.settings.get();
  const body = new FakeEl('body');
  global.activeDocument = { body, addEventListener() {}, removeEventListener() {} };
  global.window = global;
  let panel = null;
  const sessions = new WritingSessions(host, { changed: () => panel.refresh() });
  panel = new SessionPanel(host, sessions, { anchor: () => null, openLog() {} });
  assert.equal(SessionPanel.label(sessions, s), 'Session');
  panel.toggle();
  assert.equal(panel.open, true);
  body.all().find((e) => e.tag === 'button' && e.text === '25').click();
  await tick();
  assert.equal(s.timerMinutes, 25);
  assert.equal(body.byClass('wr-sess-time')[0].text, '25:00');
  s.goalWords = 500;
  assert.equal(SessionPanel.label(sessions, s), '0/500');
  panel.toggle();
  assert.equal(panel.open, false);
  assert.equal(body.byClass('wr-sess-panel').length, 0);
});
