'use strict';
// The open notes and how they are saved. No drawing here, so it can be tested on a real folder.
// The rule: never write over text the writer has not seen. A save goes through only when the file still reads
// as it did when it was last loaded or saved; otherwise the note says so and waits for the writer to choose.
// doc.problem: null, 'changed' (changed outside), 'gone' (deleted or moved), 'error' (the disk refused).

const inTrash = (path) => path.split('/').slice(0, -1).includes('_trash');
/** The writer threw this file away in the app: to the computer's trash, or to the book's own (a move into _trash). */
const thrownAway = (type, file, oldPath) => (type === 'delete' && !!file.trashed) || (type === 'rename' && inTrash(file.path) && !inTrash(oldPath));

const BOM = '\uFEFF';

/** The text as the editor holds it (plain "\n"), and what is needed to write it back as it was. */
function decode(raw) {
  const bom = raw.startsWith(BOM) ? BOM : '';
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  return { bom, eol, text: raw.slice(bom.length).replace(/\r\n?/g, '\n') };
}
const encode = (doc, text) => doc.bom + text.replace(/\n/g, doc.eol);

/**
 * @param {object} files The vault's files group.
 * @param {{onState?:(doc:object)=>void, onReload?:(doc:object)=>void, delay?:number}} [hooks]
 *   onState: dirty or problem changed. onReload: the text was replaced from the disk. delay: the pause before saving.
 */
function createDocuments(files, hooks = {}) {
  const { onState = () => {}, onReload = () => {}, delay = 1000 } = hooks;
  const docs = new Map();   // file -> doc
  let stopped = false;

  // One thing at a time per note: a save and a look at the disk never cross.
  const inTurn = (doc, work) => { const done = doc.queue.then(work); doc.queue = done.catch(() => {}); return done; };
  const setProblem = (doc, problem, message) => { doc.problem = problem; doc.message = message || ''; onState(doc); };

  function take(doc, raw) {
    const d = decode(raw);
    const same = d.text === doc.text();
    doc.base = raw; doc.bom = d.bom; doc.eol = d.eol; doc.dirty = false; doc.problem = null;
    if (!same) { doc.text = () => d.text; onReload(doc); }
    onState(doc);
  }

  async function open(file) {
    let doc = docs.get(file);
    if (doc) return doc;
    const raw = await files.read(file);
    if (docs.has(file)) return docs.get(file);
    const d = decode(raw);
    doc = { file, base: raw, bom: d.bom, eol: d.eol, text: () => d.text, version: 0, dirty: false, problem: null, message: '', queue: Promise.resolve(), timer: null };
    docs.set(file, doc);
    return doc;
  }

  function schedule(doc) {
    clearTimeout(doc.timer);
    if (!stopped) doc.timer = setTimeout(() => save(doc), delay);
  }

  /** The writer typed. getText is called only when the text is needed. */
  function change(doc, getText) {
    doc.text = getText;
    doc.version++;
    const was = doc.dirty;
    doc.dirty = true;
    if (doc.problem === 'error') doc.problem = null;
    if (!was) onState(doc);
    schedule(doc);
  }

  /** Resolves with true when nothing is left unsaved. */
  function save(doc) {
    clearTimeout(doc.timer);
    return inTurn(doc, async () => {
      if (!doc.dirty) return true;
      if (doc.problem && doc.problem !== 'error') return false;
      if (files.get(doc.file.path) !== doc.file) { setProblem(doc, 'gone'); return false; }
      const version = doc.version, out = encode(doc, doc.text());
      let clash = false;
      try {
        await files.process(doc.file, (disk) => {
          if (disk !== doc.base && disk !== out) { clash = true; return disk; }
          return out;
        });
      } catch (e) { setProblem(doc, 'error', e.message); return false; }
      if (clash) { setProblem(doc, 'changed'); return false; }
      doc.base = out;
      doc.problem = null;
      doc.dirty = doc.version !== version;
      if (doc.dirty) schedule(doc);
      onState(doc);
      return !doc.dirty;
    });
  }

  /** The vault saw a change to a file: see what it means for an open note. */
  function changed(type, file) {
    const doc = docs.get(file);
    if (!doc) return Promise.resolve();
    if (type === 'rename') { onState(doc); return Promise.resolve(); }
    return inTurn(doc, async () => {
      if (type === 'delete' || files.get(file.path) !== file) { clearTimeout(doc.timer); setProblem(doc, 'gone'); return; }
      let raw;
      try { raw = await files.read(file); } catch { return; }
      if (raw === doc.base) return;
      if (!doc.dirty) take(doc, raw); else setProblem(doc, 'changed');
    });
  }

  /** The writer keeps their own text over what is on the disk. */
  async function keepMine(doc) {
    await inTurn(doc, async () => {
      const there = files.get(doc.file.path);
      if (there) {
        if (there !== doc.file) { docs.delete(doc.file); doc.file = there; docs.set(there, doc); }
        doc.base = await files.read(there);
      } else {
        const raw = encode(doc, doc.text());
        const made = await files.create(doc.file.path, raw);
        docs.delete(doc.file); doc.file = made; docs.set(made, doc);
        doc.base = raw;
      }
      doc.problem = null;
      doc.dirty = true;
    });
    return save(doc);
  }

  /** The writer takes what is on the disk. */
  function takeDisk(doc) {
    clearTimeout(doc.timer);
    return inTurn(doc, async () => take(doc, await files.read(doc.file)));
  }

  /** Close a note. Resolves with false, leaving it open, when it could not be saved (unless discard). */
  async function close(doc, discard) {
    if (!discard && doc.dirty && !(await save(doc))) return false;
    clearTimeout(doc.timer);
    docs.delete(doc.file);
    return true;
  }

  /** Save everything. Resolves with the notes that could not be saved. */
  async function flush() {
    await Promise.all([...docs.values()].map((doc) => save(doc)));
    return [...docs.values()].filter((doc) => doc.dirty);
  }

  function stop() { stopped = true; for (const doc of docs.values()) clearTimeout(doc.timer); docs.clear(); }

  return { open, change, save, changed, keepMine, takeDisk, close, flush, stop, all: () => [...docs.values()] };
}

module.exports = { createDocuments, thrownAway, decode, encode };
