'use strict';
// Plain values the Shelf (and, for the last two, the Manuscript) share. Moved out of src/plugin.js unchanged
// (phase 3 of the shared core split).
const SH_COLORS = [['Red', '#e5534b'], ['Orange', '#e08a2c'], ['Yellow', '#c9a227'], ['Green', '#3fa55b'], ['Teal', '#2a9d9d'], ['Blue', '#3b82f6'], ['Purple', '#8b5cf6'], ['Pink', '#ec4899'], ['Gray', '#8a8f98']];
const SH_VIEWS = ['grid', 'list', 'details'];
// Reference files the Shelf shows next to notes and canvases (Obsidian opens all of these itself).
const SHELF_REF_EXT = new Set(['pdf', 'docx', 'rtf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'mp3', 'wav', 'ogg', 'm4a', 'flac', 'webm', 'mp4', 'mov', 'mkv', 'ogv']);
const SHELF_REF_ICONS = { pdf: 'wd-pdf', docx: 'wd-doc', rtf: 'wd-rtf', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image', avif: 'image', bmp: 'image', mp3: 'music', wav: 'music', ogg: 'music', m4a: 'music', flac: 'music', webm: 'film', mp4: 'film', mov: 'film', mkv: 'film', ogv: 'film' };
const MS_LINK = /^\s*[-*]\s*\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]\s*$/;
const MS_FM = /^---\n[\s\S]*?\n---\n?/;
const TYPE_ICONS = { manuscript: 'book-open', outline: 'list-tree', wiki: 'users', cards: 'layout-grid', grid: 'layout-dashboard', text: 'file-text' };

module.exports = { MS_FM, MS_LINK, SHELF_REF_EXT, SHELF_REF_ICONS, SH_COLORS, SH_VIEWS, TYPE_ICONS };
