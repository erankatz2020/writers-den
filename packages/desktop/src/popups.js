'use strict';
// The windows the core asks its Host for: dialogs, context menus, short messages and a search list.
// Obsidian gives the plugin these; here they are made of plain elements, with Obsidian's class names
// so the core's styles fit them.

function createPopups(doc, { setIcon }) {
  const body = doc.body;
  const onKey = (handler) => { doc.addEventListener('keydown', handler, true); return () => doc.removeEventListener('keydown', handler, true); };
  const dialogs = [];

  // spec: { title?, cls?, build(el, ctl), onClose? }
  function dialog(spec) {
    const back = doc.activeElement;
    if (back && back.blur) back.blur();   // a key pressed before the window has the focus must not reach the text behind it
    const container = body.createDiv({ cls: 'modal-container' });
    const bg = container.createDiv({ cls: 'modal-bg' });
    const modalEl = container.createDiv({ cls: 'modal', attr: { role: 'dialog', 'aria-modal': 'true' } });
    if (spec.cls) modalEl.addClass(spec.cls);
    const x = modalEl.createEl('button', { cls: 'modal-close-button', text: '×', attr: { 'aria-label': 'Close' } });
    const title = modalEl.createDiv({ cls: 'modal-title', text: spec.title || '', attr: { dir: 'auto' } });
    const content = modalEl.createDiv({ cls: 'modal-content' });
    let open = true;
    const close = () => {
      if (!open) return;
      open = false;
      off();
      dialogs.splice(dialogs.indexOf(close), 1);
      container.detach();
      if (spec.onClose) spec.onClose();
      if (back && back.isConnected && back.focus) back.focus();
    };
    // Esc closes the window on top only.
    const off = onKey((e) => { if (e.key === 'Escape' && dialogs[dialogs.length - 1] === close) { e.preventDefault(); e.stopPropagation(); close(); } });
    dialogs.push(close);
    x.addEventListener('click', close);
    bg.addEventListener('click', close);
    spec.build(content, { close, setTitle: (t) => title.setText(t), modalEl });
  }

  let closeMenu = null;
  // e: a mouse event, or a place { x, y }. items: see MenuItemSpec in core/src/host.js.
  function menu(e, items) {
    if (closeMenu) closeMenu();
    const back = doc.activeElement;
    const el = body.createDiv({ cls: 'menu', attr: { role: 'menu' } });
    for (const it of items) {
      if (it.separator) { el.createDiv({ cls: 'menu-separator' }); continue; }
      const row = el.createEl('button', { cls: 'menu-item', attr: { role: 'menuitem' } });
      if (it.disabled) row.disabled = true;
      const icon = row.createSpan({ cls: 'menu-item-icon' });
      if (it.icon) setIcon(icon, it.icon);
      if (it.iconColor) icon.style.color = it.iconColor;
      row.createSpan({ cls: 'menu-item-title', text: it.title, attr: { dir: 'auto' } });
      if (it.checked) row.createSpan({ cls: 'menu-item-check', text: '✓' });
      row.addEventListener('click', () => { closeMenu(); if (it.onClick) it.onClick(); });
    }
    let x = e && e.clientX !== undefined ? e.clientX : (e ? e.x : 100);
    let y = e && e.clientY !== undefined ? e.clientY : (e ? e.y : 100);
    // A button pressed with the keyboard says it was clicked at 0,0: open under the button instead.
    if (!x && !y && e && e.target && e.target.getBoundingClientRect) { const r = e.target.getBoundingClientRect(); x = r.left; y = r.bottom; }
    const win = doc.defaultView;
    el.style.left = Math.max(4, Math.min(x, win.innerWidth - el.offsetWidth - 4)) + 'px';
    el.style.top = Math.max(4, Math.min(y, win.innerHeight - el.offsetHeight - 4)) + 'px';
    const away = (ev) => { if (!el.contains(ev.target)) closeMenu(); };
    const off = onKey((ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMenu(); if (back && back.isConnected && back.focus) back.focus(); } });
    doc.addEventListener('mousedown', away, true);
    closeMenu = () => { off(); doc.removeEventListener('mousedown', away, true); el.detach(); closeMenu = null; };
    const first = el.querySelector('button:not([disabled])');
    if (first) first.focus();
  }

  function notice(text, ms) {
    const box = body.querySelector(':scope > .notice-container') || body.createDiv({ cls: 'notice-container', attr: { role: 'status' } });
    const el = box.createDiv({ cls: 'notice', attr: { dir: 'auto' } });
    el.setText(text);
    const hide = () => { doc.defaultView.clearTimeout(timer); el.detach(); };
    const timer = doc.defaultView.setTimeout(hide, ms || 4000);
    el.addEventListener('click', hide);
    return { hide };
  }

  // spec: { placeholder, items(), text(item), onChoose(item), onDone? }
  function pick(spec) {
    dialog({
      cls: 'wd-pick',
      onClose: () => { if (spec.onDone) doc.defaultView.setTimeout(spec.onDone, 0); },
      build(c, ctl) {
        const input = c.createEl('input', { cls: 'wd-pick-input', attr: { type: 'text', placeholder: spec.placeholder || '', dir: 'auto' } });
        const list = c.createDiv({ cls: 'wd-pick-list' });
        const all = spec.items();
        let shown = [];
        const choose = (item) => { ctl.close(); spec.onChoose(item); };
        const draw = () => {
          const q = input.value.trim().toLowerCase();
          shown = all.filter((i) => spec.text(i).toLowerCase().includes(q)).slice(0, 100);
          list.empty();
          for (const item of shown) list.createEl('button', { cls: 'menu-item', text: spec.text(item), attr: { dir: 'auto' } }).addEventListener('click', () => choose(item));
        };
        input.addEventListener('input', draw);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && shown.length) { e.preventDefault(); choose(shown[0]); } });
        draw();
        doc.defaultView.setTimeout(() => input.focus(), 0);
      },
    });
  }

  // A search window the core drives: spec has placeholder, instructions, keys ({ modifiers, key, run }), mount(ctl),
  // suggestions(q), render(item, el) and choose(item). The window stays open until the core closes it.
  function suggest(spec) {
    dialog({
      cls: 'wd-pick',
      build(c, ctl) {
        const input = c.createEl('input', { cls: 'wd-pick-input', attr: { type: 'text', placeholder: spec.placeholder || '', dir: 'auto' } });
        const list = c.createDiv({ cls: 'wd-pick-list' });
        let shown = [], at = 0;
        const mark = () => { Array.from(list.children).forEach((el, i) => el.toggleClass('is-selected', i === at)); if (list.children[at]) list.children[at].scrollIntoView({ block: 'nearest' }); };
        const draw = () => {
          shown = spec.suggestions(input.value) || [];
          at = 0;
          list.empty();
          shown.forEach((item, i) => {
            const row = list.createDiv({ cls: 'menu-item wd-suggest-item' });
            spec.render(item, row);
            row.addEventListener('mousemove', () => { if (at !== i) { at = i; mark(); } });
            row.addEventListener('click', () => spec.choose(item));
          });
          mark();
        };
        const api = {
          close: ctl.close,
          inputEl: input,
          selected: () => shown[at] || null,
          reset: () => { input.value = ''; draw(); input.focus(); },
          addAbove: (cls) => { const el = c.createDiv({ cls }); c.insertBefore(el, input); return el; },
        };
        if (spec.instructions) {
          const help = c.createDiv({ cls: 'wd-pick-help' });
          for (const i of spec.instructions) { const s = help.createSpan(); s.createEl('b', { text: i.command }); s.appendText(' ' + i.purpose); }
        }
        input.addEventListener('input', draw);
        input.addEventListener('keydown', (e) => {
          const key = (spec.keys || []).find((k) => k.key === e.key && k.modifiers.every((m) => e[m.toLowerCase() + 'Key']));
          if (key) { e.preventDefault(); key.run(); return; }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) at = (at + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length; mark(); }
          else if (e.key === 'Enter' && !e.shiftKey && shown[at]) { e.preventDefault(); spec.choose(shown[at]); }
        });
        if (spec.mount) spec.mount(api);
        draw();
        doc.defaultView.setTimeout(() => input.focus(), 0);
      },
    });
  }

  return { dialog, menu, notice, pick, suggest };
}

module.exports = { createPopups };
