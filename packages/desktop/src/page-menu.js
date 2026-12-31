'use strict';
// The right-click menu of the writing page. Pictures, embedded notes and tables keep their clicks to themselves (tables.js has
// a menu of its own).
const { EditorView } = require('@codemirror/view');

/** @param {object} o menu(event, items), notice(text), blocked(event) (Hemingway's locks: is this kind of thing locked?),
 * more(event, selected) (the items that are not about the clipboard). */
function pageMenu({ menu, notice, blocked = () => false, more = () => [] }) {
  // Copy and cut go through the editor, as the keys do.
  const press = (view, what) => { view.focus(); view.dom.ownerDocument.execCommand(what); };
  async function paste(view) {
    view.focus();
    try {
      const text = await view.dom.ownerDocument.defaultView.navigator.clipboard.readText();
      if (text) view.dispatch(view.state.replaceSelection(text.replace(/\r\n?/g, '\n')), { userEvent: 'input.paste', scrollIntoView: true });
    } catch (e) { console.error(e); notice('The clipboard could not be read. Try Paste in the Edit menu.'); }
  }
  return EditorView.domEventHandlers({
    // The caret goes where the click is, unless that is in the selected text.
    mousedown(e, view) {
      if (e.button !== 2 && !(e.ctrlKey && e.button === 0 && /Mac/.test(navigator.platform))) return false;
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false), { from, to, empty } = view.state.selection.main;
      e.preventDefault();
      if (empty || pos < from || pos > to) view.dispatch({ selection: { anchor: pos }, userEvent: 'select.pointer' });
      view.focus();
      return true;
    },
    contextmenu(e, view) {
      e.preventDefault();
      const selected = !view.state.selection.main.empty, locked = (type) => blocked({ type }, view);
      menu(e, [
        { title: 'Cut', icon: 'scissors', disabled: !selected || locked('cut'), onClick: () => press(view, 'cut') },
        { title: 'Copy', icon: 'copy', disabled: !selected, onClick: () => press(view, 'copy') },
        { title: 'Paste', icon: 'clipboard-paste', disabled: locked('paste'), onClick: () => { paste(view); } },
        ...more(e, selected),
      ]);
      return true;
    },
  });
}

module.exports = { pageMenu };
