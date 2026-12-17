'use strict';
// Phase 0 safety net for the shared-core split: the built plugin loads and onload() runs to the end.
// Moves nothing. It uses main.js (what users install) and falls back to src/plugin.js if main.js has not been built.
// Obsidian, CodeMirror and the browser are replaced by stand-ins that accept any call and record the ones that matter.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');
const built = path.join(root, 'main.js');
const file = fs.existsSync(built) ? built : path.join(root, 'src', 'plugin.js');

// Anything not set explicitly answers with a function that returns another stand-in, so a call chain never throws.
function any(log, label) {
  const fn = function () {};
  return new Proxy(fn, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === 'then') return undefined;
      if (k in t) return t[k];
      return any(log, label + '.' + String(k));
    },
    apply() { return any(log, label + '()'); },
    construct() { return any(log, label); },
  });
}

function makeEnv() {
  const calls = { commands: [], views: [], settingTabs: 0, editorExtensions: 0, ribbon: 0, events: 0 };
  class Plugin {
    constructor(app) {
      this.app = app; this.manifest = { id: 'writing-den', version: 'test' };
      return new Proxy(this, { get: (t, k, r) => (k in t ? Reflect.get(t, k, r) : any(calls, 'plugin.' + String(k))) });
    }
    async loadData() { return {}; }
    async saveData() {}
    addCommand(c) { calls.commands.push(c.id); return c; }
    registerView(type) { calls.views.push(type); }
    addSettingTab() { calls.settingTabs++; }
    registerEditorExtension() { calls.editorExtensions++; }
    addRibbonIcon() { calls.ribbon++; return any(calls, 'ribbon'); }
    registerEvent() { calls.events++; }
    registerDomEvent() {}
    registerInterval() {}
    register() {}
    addStatusBarItem() { return any(calls, 'status'); }
  }
  // Capitalised names are classes (Modal, ItemView, TFile…), lower-case ones are no-op functions (addIcon, setIcon…).
  const obsidian = new Proxy({ Plugin, normalizePath: (p) => p.replace(/\/+/g, '/') }, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      t[k] = /^[A-Z]/.test(k) ? class { static define() { return {}; } constructor() { return any(calls, k); } } : any(calls, k);
      return t[k];
    },
  });
  const cm = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = any(calls, String(k)))) });
  // Real answers where the code needs a value; any other call is accepted and ignored.
  const withAny = (base, label) => new Proxy(base, { get: (t, k, r) => (k in t ? Reflect.get(t, k, r) : (typeof k === 'string' ? any(calls, label + '.' + k) : undefined)) });
  const app = {
    vault: withAny({ getName: () => 'Test vault', getFiles: () => [], getMarkdownFiles: () => [], getAbstractFileByPath: () => null, on: () => ({}), adapter: withAny({ exists: async () => false, read: async () => { throw new Error('no such file'); }, list: async () => ({ files: [], folders: [] }) }, 'adapter') }, 'vault'),
    workspace: withAny({ on: () => ({}), onLayoutReady: (fn) => fn(), getLeavesOfType: () => [], getActiveFile: () => null, getActiveViewOfType: () => null, iterateAllLeaves: () => {}, layoutReady: true }, 'workspace'),
    metadataCache: withAny({ on: () => ({}), getFileCache: () => null, resolvedLinks: {} }, 'metadataCache'),
    fileManager: any(calls, 'fileManager'),
  };
  return { calls, obsidian, cm, app };
}

function load(env) {
  const g = globalThis, saved = {};
  const globals = { document: any(env.calls, 'document'), window: any(env.calls, 'window'), MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} }, activeDocument: any(env.calls, 'activeDocument') };
  for (const k of Object.keys(globals)) { saved[k] = Object.getOwnPropertyDescriptor(g, k); Object.defineProperty(g, k, { value: globals[k], configurable: true, writable: true }); }
  const FAKE = { obsidian: env.obsidian, '@codemirror/view': env.cm, '@codemirror/state': env.cm, '@codemirror/language': env.cm, '@codemirror/commands': env.cm, '@codemirror/search': env.cm };
  const m = new Module(file, module);
  m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  const realRequire = m.require.bind(m);
  m.require = (id) => (id in FAKE ? FAKE[id] : realRequire(id));
  try { m._compile(fs.readFileSync(file, 'utf8'), file); } catch (e) { restore(); throw e; }
  function restore() { for (const k of Object.keys(saved)) { if (saved[k]) Object.defineProperty(g, k, saved[k]); else delete g[k]; } }
  return { WritersDen: m.exports, restore };
}

test('the plugin file loads and exports the plugin class', () => {
  const env = makeEnv(), { WritersDen, restore } = load(env);
  try {
    assert.equal(typeof WritersDen, 'function', 'module.exports is the plugin class');
    assert.equal(typeof WritersDen.prototype.onload, 'function');
    assert.ok(WritersDen.prototype instanceof env.obsidian.Plugin, 'it extends Obsidian’s Plugin');
  } finally { restore(); }
});

test('onload runs to the end and registers the views, commands and settings tab', async () => {
  const env = makeEnv(), { WritersDen, restore } = load(env);
  try {
    const plugin = new WritersDen(env.app, { id: 'writing-den' });
    await plugin.onload();
    assert.ok(env.calls.views.length >= 5, 'views registered: ' + env.calls.views.join(', '));
    assert.ok(env.calls.commands.length >= 10, 'commands registered: ' + env.calls.commands.length);
    assert.ok(env.calls.commands.includes('toggle-room'), 'the on/off command exists');
    assert.equal(env.calls.settingTabs, 1, 'one settings tab');
    assert.ok(env.calls.editorExtensions >= 3, 'editor extensions registered');
    assert.equal(typeof plugin.settings, 'object', 'settings were loaded');
    await new Promise((r) => setTimeout(r, 50));   // let what onload started in the background finish before the globals go
  } finally { restore(); }
});
