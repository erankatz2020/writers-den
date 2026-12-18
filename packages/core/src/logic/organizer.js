'use strict';
// The Organizer's flags, columns and sums. Moved out of src/plugin.js unchanged (phase 3 of the shared core split).
const { pad2 } = require('./format');

const FLAGS = { draft: { label: 'Draft', color: 'var(--wd-color-blue)' }, revise: { label: 'Revise', color: 'var(--wd-color-red)' }, done: { label: 'Done', color: 'var(--wd-color-green)' } };
const OG_COLS = {
  flag: { label: 'Flag', w: '110px' },
  words: { label: 'Words', w: '80px' },
  target: { label: 'Target', w: '110px' },
  read: { label: 'Read time', w: '90px' },
  synopsis: { label: 'Description', w: 'minmax(260px, 2fr)' },
  tags: { label: 'Tags', w: '160px' },
  type: { label: 'Type', w: '100px' },
  paras: { label: 'Paras', w: '70px' },
  chars: { label: 'Chars', w: '80px' },
  modified: { label: 'Last modified', w: '130px' },
  created: { label: 'Created', w: '120px' },
};
const OG_DEFAULT_COLS = ['flag', 'words', 'target', 'read', 'synopsis'];
const ogLabel = (id) => (id === 'name' ? 'Name' : OG_COLS[id] ? OG_COLS[id].label : id.slice(3));
const ogWidth = (id) => (OG_COLS[id] ? OG_COLS[id].w : '150px');
const fmtRead = (w) => { const m = Math.round(w / 230); return m < 1 ? '<1 min' : m >= 60 ? Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm' : m + ' min'; };
const emptyAgg = () => ({ words: 0, chars: 0, paras: 0, notes: 0, others: 0, flags: { draft: 0, revise: 0, done: 0 }, tw: 0, tt: 0 });

module.exports = { FLAGS, OG_COLS, OG_DEFAULT_COLS, ogLabel, ogWidth, fmtRead, emptyAgg };
