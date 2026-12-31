'use strict';
// The writing session: the core counts the words, the timer and the writing log (ui/sessions.js) and draws the panel
// (ui/session-panel.js); here the editor tells it what was typed, and the Den bar and Zen ask what to show.
const { EditorView } = require('@codemirror/view');
const { WritingSessions } = require('../../core/src/ui/sessions');
const { SessionPanel } = require('../../core/src/ui/session-panel');
const { Sounds } = require('../../core/src/ui/sounds');

/** @param {object} o win, settings, host, tabs() (the tabs, once made), anchor(), openLog(), onChange(). */
function createSession({ win, settings, host, tabs, anchor, openLog, onChange }) {
  const sounds = new Sounds(host);
  let panel = null;
  const changed = () => { panel.refresh(); onChange(); };
  const sessions = new WritingSessions(host, { changed, chime: () => sounds.chime(), wake: () => sounds.audio() });
  panel = new SessionPanel(host, sessions, { anchor, openLog });
  const tick = win.setInterval(() => sessions.tickSession(), 1000);

  return {
    // Only the writer's own changes come this way: a note opened or read again is a new state, not an edit.
    extensions: [EditorView.updateListener.of((u) => {
      if (!u.docChanged) return;
      const file = tabs() && tabs().activeFile(), doc = u.state.doc;
      if (!file) return;
      sessions.edited(file, () => doc.toString());
    })],
    // A note came in front: the next edit is measured against what it holds now.
    async opened(file) {
      if (!file || file.extension !== 'md') return;
      try { sessions.ss.last.set(file.path, host.project.countWords(await host.files.cachedRead(file))); } catch (e) { console.error(e); }
    },
    // The same for a chapter on the Manuscript page, whose boxes are not this editor.
    seen(file, text) { sessions.ss.last.set(file.path, host.project.countWords(text)); },
    edited: (file, getText) => sessions.edited(file, getText),
    label: () => SessionPanel.label(sessions, settings.get()),
    get running() { return sessions.ss.timer.running; },
    get words() { return sessions.ss.words; },
    togglePanel: () => panel.toggle(),
    toggleTimer: () => sessions.timerToggle(),
    newSession: () => sessions.newSession(),
    // A setting of the goal or the countdown changed.
    refresh(path) {
      if (path === 'goalWords' || path === 'goalScope') sessions.ss.goalHit = false;
      changed();
    },
    flush: () => sessions.flushLog(),
    destroy() {
      win.clearInterval(tick);
      panel.close();
      sounds.dispose();
      return sessions.flushLog();
    },
  };
}

module.exports = { createSession };
