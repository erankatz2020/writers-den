'use strict';
// The small card that says a newer version exists. It waits in the corner and never takes the cursor.
function createUpdateCard(doc, { updates, notice }) {
  let card = null;
  const close = () => { if (card) { card.remove(); card = null; } };

  function show({ current, version }) {
    close();
    card = doc.body.createDiv({ cls: 'wd-update', attr: { role: 'status' } });
    card.createDiv({ text: 'Writer’s Den ' + version + ' is available. You have ' + current + '.' });
    const row = card.createDiv({ cls: 'wd-update-buttons' });
    row.createEl('button', { cls: 'mod-cta', text: 'Download page' }).addEventListener('click', () => { updates.openPage(); close(); });
    row.createEl('button', { text: 'Not now' }).addEventListener('click', () => { updates.skip(); close(); });
  }

  // asked: from Settings, so there is always an answer. The check at the start speaks only when there is news.
  async function check(asked) {
    let found = null;
    try { found = await updates.check(!!asked); } catch (e) {
      console.warn('No answer about new versions:', e.message);
      if (asked) notice('Could not check for a new version. Are you online?');
      return;
    }
    if (found.version) show(found);
    else if (asked) notice('You have the newest version (' + found.current + ').');
  }

  return { check, close };
}

module.exports = { createUpdateCard };
