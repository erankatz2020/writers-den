'use strict';
// Script reports: the character report note, a character's own dialogue as a note, and the list of speakers the dialogue focus
// picks from. Asks the Host for the project's scenes and files; no Obsidian here.
const { characterStats, characterReport, dialogueNote } = require('../logic/script-report');

// The project's scenes in the Shelf's order: [{ name, text }].
async function projectScenes(host, folder) {
  const out = [];
  for (const ch of await host.pf.exCollect(folder)) out.push({ name: ch.name, text: await host.files.read(ch.file) });
  return out;
}
// Who speaks in the project, most words first: [{ name, speeches, words, scenes }].
async function projectSpeakers(host, folder) { return characterStats(await projectScenes(host, folder)); }

const fileSafe = (s) => String(s).replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Report';
// Writes (or replaces) a report note in the project folder and opens it. kind: 'characters' or 'dialogue' (with name).
async function makeReport(host, folder, kind, name) {
  const scenes = await projectScenes(host, folder);
  if (!scenes.length) { host.ui.notice('There are no scenes in this project yet.'); return null; }
  const title = folder.name || '';
  let text, base;
  if (kind === 'dialogue') { text = dialogueNote(scenes, name, { title }); base = 'Dialogue - ' + fileSafe(String(name).toUpperCase()); }
  else {
    let wikiNames = [];
    try { wikiNames = (host.timeline.wikiEntries(folder.path, 'character') || []).map((e) => e.name); } catch { /* no wiki: no links */ }
    text = characterReport(scenes, { title, wikiNames }); base = 'Character report';
  }
  const path = host.files.normalizePath(folder.path + '/' + base + '.md');
  let f = host.files.get(path);
  if (f && !f.children) await host.files.process(f, () => text); else f = await host.files.create(path, text);
  if (f) await host.workspace.openFile(f);
  return f;
}

module.exports = { projectScenes, projectSpeakers, makeReport };
