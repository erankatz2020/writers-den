'use strict';
// Comments and tasks about a passage: added from the selected text, kept in the book's Notepad, and highlighted in the text.
const { commentExtension } = require('../../core/src/editor/comment-extension');
const { parseNotepad } = require('../../core/src/logic/notepad');

/** @param {object} o host, tabs() (the tabs, once made), page() (the Manuscript page in front, or null). */
function createComments({ host, tabs, page = () => null }) {
  let list = [], version = 0, turn = 0, seen = '[]';

  // The Notepad of the note in front, read again; the text is redrawn only when its comments changed.
  async function load() {
    const mine = ++turn, next = parseNotepad(await host.notepad.read()).comments, now = JSON.stringify(next);
    if (mine !== turn || now === seen) return;
    list = next; seen = now; version++;
    if (tabs()) tabs().repaint();
  }

  // The selected text and its note, or null (and a word about why).
  function picked() {
    const box = page() && page().selection();
    const file = box ? box.file : tabs().activeFile(), text = box ? box.text : file ? tabs().selection() : '';
    if (text.trim()) return { file, text, at: box ? box.at : tabs().selectionPlace() };
    host.ui.notice(file ? 'Select some text first.' : 'Open a note and select some text first.');
    return null;
  }

  function add(kind) {
    const at = picked(), task = kind === 'task';
    if (!at) return;
    host.ui.editText(task ? 'Add a task' : 'Comment', at.text, '', task ? 'Add task' : 'Add comment', async (words) => {
      try {
        await host.notepad.update((m) => { m.comments.unshift({ path: at.file.path, date: host.today(), kind: task ? 'task' : 'comment', passage: at.text.replace(/\s+/g, ' ').trim(), at: at.at, text: words }); });
        host.notepad.renderAll();
        await load();
        host.ui.notice(task ? 'Task added (Notepad > Tasks)' : 'Comment added (Notepad > Comments)');
      } catch (e) { console.error(e); host.ui.notice('It could not be added to the Notepad: ' + e.message); }
    });
  }

  async function send() {
    const at = picked();
    if (!at) return;
    try { await host.notepad.send(at.text); host.ui.notice('Sent to Notepad (' + host.notepad.label() + ')'); } catch (e) { console.error(e); host.ui.notice('It could not be sent to the Notepad: ' + e.message); }
  }

  const run = { comment: () => add('comment'), 'comment-task': () => add('task'), 'send-notepad': send };
  return {
    extension: commentExtension(host, { version: () => version, list: () => list }),
    load, run,
    // Buttons for the menu over selected text: [icon, name, shortcut id, what it does].
    buttons: [['message-square', 'Comment', 'comment', run.comment], ['list-checks', 'Add a task about this', 'comment-task', run['comment-task']], ['clipboard-list', 'Send to Notepad', 'send-notepad', run['send-notepad']]],
  };
}

module.exports = { createComments };
