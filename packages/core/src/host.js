'use strict';
// The Host contract: everything the core screens need from the outside world.
//
// A Host is a plain object. The Obsidian plugin builds one in src/host-obsidian.js; the desktop app
// will build its own; tests use fakeHost() from packages/core/test/fake-host.js. A screen in
// packages/core/src/ui/ takes (host, el) and only calls what is listed here.
// Rule: add a method here, in host-obsidian.js and in fake-host.js together, never one without the others.
//
// This file grows one screen at a time during phase 3. So far: the Writing log and the Writing history.

/**
 * One writing log file's figures: the project it belongs to, and its rows.
 * @typedef {object} LogSource
 * @property {string} key    The project folder's path, or 'general' for writing outside any project.
 * @property {string} name   What to call it on screen.
 * @property {Map<string, {words:number, mins:number, added:number, deleted:number}>} rows   Per day ('YYYY-MM-DD').
 * @property {Map<string, {words:number, mins:number}>} files   Per chapter per day (key 'YYYY-MM-DD\tChapter name').
 */

/**
 * @typedef {object} Host
 * @property {() => string} today                        Today's date as 'YYYY-MM-DD', in the writer's own time zone.
 * @property {() => (string|null)} currentProjectPath   The folder path of the project the open note belongs to, or null.
 * @property {() => Array<{name:string, path:string}>} allProjects   Every writing project.
 * @property {() => Promise<LogSource[]>} logSources     The writing log figures, one entry per log file.
 * @property {() => (void|Promise<void>)} openHistory    Open the Writing history screen.
 * @property {(el:HTMLElement, name:string) => void} setIcon   Draw the named icon into an element.
 * @property {(path:string) => string} backLabel         The words on a "back to the project" button for a project folder path.
 * @property {(el:HTMLElement, path:string) => (void|Promise<void>)} goProject   Take the tab that holds el back to that project's screen.
 */

module.exports = {};
