'use strict';
// Small widgets the Timeline and the Wiki share: the Day, Month and Year boxes of an event's date, and the dropdown
// of relationship kinds. Moved out of src/plugin.js (phase 3 of the shared core split): the kind dropdown asks the Host
// for the "new kind" box instead of opening a plugin dialog.
const { TL_MONTHS, tlDateFromParts, tlKindsOf, tlPartsProblem } = require('../logic/timeline');

// Day, Month and Year boxes for an event's date, all optional. parts: { d, m, y } to start with. onChange(date, problem)
// runs after each edit with the date (tlDateFromParts) and what is wrong with it ('' when nothing). Returns { date(), problem(), recheck() }.
// o.end: these are the boxes for an end date; o.check(date) then names anything else wrong with it (such as being before the start).
function tlDateBoxes(parent, parts, onChange, disabled, o) {
  const row = parent.createDiv({ cls: 'wr-date-boxes' }), p = parts || {}, end = !!(o && o.end), what = end ? 'the end date' : 'the date';
  const aria = (label) => (end ? 'End ' + label.toLowerCase() : label) + ' (optional)';
  const box = (label) => { const l = row.createEl('label', { cls: 'wr-date-box' }); l.createSpan({ cls: 'wr-np-hint', text: label }); return l; };
  const num = (label, val, min, max, ph) => {
    const i = box(label).createEl('input', { attr: { type: 'number', min: String(min), max: String(max), placeholder: ph, 'aria-label': aria(label) } });
    if (val != null) i.value = String(val);
    i.disabled = !!disabled; return i;
  };
  const day = num('Day', p.d, 1, 31, 'DD');
  const mon = box('Month').createEl('select', { cls: 'dropdown', attr: { 'aria-label': aria('Month') } });
  mon.createEl('option', { text: '—', value: '' });
  TL_MONTHS.forEach((n, i) => { const o = mon.createEl('option', { text: n, value: String(i + 1) }); if (p.m === i + 1) o.selected = true; });
  mon.disabled = !!disabled;
  const year = num('Year', p.y, -9999, 9999, 'YYYY');
  const warn = parent.createDiv({ cls: 'wr-date-warn', attr: { role: 'status' } });
  const val = (el) => (el.value.trim() === '' ? null : Number(el.value));
  const date = () => tlDateFromParts({ d: val(day), m: val(mon), y: val(year) });
  const problem = () => {
    const bad = [day, mon, year].some((el) => el.value.trim() !== '' && !Number.isInteger(Number(el.value)));
    return bad ? 'use whole numbers' : tlPartsProblem(date()) || (end && date() && date().y == null ? 'the end needs a year' : '') || (o && o.check ? o.check(date()) : '');
  };
  const show = () => { const pr = problem(), d = date(); warn.setText(pr ? 'Check ' + what + ': ' + pr + '.' : !end && d && d.y == null ? 'No year yet, so the timeline lists it under Not placed.' : ''); return pr; };
  const changed = () => { const pr = show(); if (onChange) onChange(date(), pr); };
  for (const el of [day, mon, year]) el.addEventListener('change', changed);
  for (const el of [day, year]) el.addEventListener('input', () => warn.setText(''));
  return { date, problem, recheck: show, els: [day, mon, year] };
}

// A dropdown of the kinds of relationship, ending with "Add new…", which asks for a name and keeps the new kind on the
// dropdown until it is saved: callers read the choice with tlKindOfSelect(data, select), which also saves a new kind.
const TL_NEW_KIND = '\u0000new';
function tlKindSelect(host, parent, data, value, attrs) {
  const sel = parent.createEl('select', { cls: 'dropdown', attr: attrs || {} });
  const fill = () => {
    sel.empty();
    const kinds = tlKindsOf(data); if (sel.wrNew && !kinds.includes(sel.wrNew.name)) kinds.push(sel.wrNew.name);
    for (const k of kinds) sel.createEl('option', { value: k, text: k });
    sel.createEl('option', { value: TL_NEW_KIND, text: 'Add new…' });
  };
  fill(); sel.value = tlKindsOf(data).includes(value) ? value : 'other';
  let last = sel.value;
  sel.addEventListener('change', (e) => {
    if (sel.value !== TL_NEW_KIND) { last = sel.value; return; }
    e.stopImmediatePropagation(); sel.value = last;
    host.ui.askKind((name, dashed) => {
      const have = tlKindsOf(data).find((k) => k.toLowerCase() === name.toLowerCase());
      if (!have) { sel.wrNew = { name, dashed }; fill(); }
      sel.value = last = have || name;
      sel.dispatchEvent(new Event('change'));
    });
  });
  return sel;
}

module.exports = { tlDateBoxes, tlKindSelect, TL_NEW_KIND };
