'use strict';
// A board is a .canvas file (JSON Canvas, the format Obsidian's Canvas reads and writes). These change the parsed
// file and nothing else in it, so kinds of card and settings Writer's Den does not know are kept as they are.

const SIDES = ['top', 'right', 'bottom', 'left'];

/** The parsed file with its two lists, or null when it cannot be read as a board (it must then not be written). */
function boardParse(text) {
  let d;
  try { d = JSON.parse(String(text || '').trim() || '{}'); } catch { return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  for (const k of ['nodes', 'edges']) {
    if (d[k] === undefined) d[k] = [];
    if (!Array.isArray(d[k])) return null;
  }
  return d;
}
const boardSerialize = (d) => JSON.stringify(d, null, '\t');
const boardId = () => Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);

const boardNode = (d, id) => d.nodes.find((n) => n.id === id) || null;
function boardMove(d, id, x, y) {
  const n = boardNode(d, id);
  if (n) { n.x = Math.round(x); n.y = Math.round(y); }
}
function boardAddText(d, id, x, y, text) {
  d.nodes.push({ id, type: 'text', text, x: Math.round(x), y: Math.round(y), width: 260, height: 140 });
}
function boardSetText(d, id, text) {
  const n = boardNode(d, id);
  if (n && n.type === 'text') n.text = text;
}
// A card takes its arrows with it.
function boardRemove(d, id) {
  d.nodes = d.nodes.filter((n) => n.id !== id);
  d.edges = d.edges.filter((e) => e.fromNode !== id && e.toNode !== id);
}
function boardAddEdge(d, id, fromNode, fromSide, toNode, toSide) {
  if (fromNode === toNode || d.edges.some((e) => e.fromNode === fromNode && e.toNode === toNode)) return;
  d.edges.push({ id, fromNode, fromSide, toNode, toSide });
}
function boardRemoveEdge(d, id) { d.edges = d.edges.filter((e) => e.id !== id); }

// ---- where things are ----
const num = (v, or) => (Number.isFinite(v) ? v : or);
const boardBox = (n) => ({ x: num(n.x, 0), y: num(n.y, 0), width: num(n.width, 260), height: num(n.height, 140) });
function boardSidePoint(n, side) {
  const b = boardBox(n);
  if (side === 'top') return { x: b.x + b.width / 2, y: b.y };
  if (side === 'bottom') return { x: b.x + b.width / 2, y: b.y + b.height };
  if (side === 'left') return { x: b.x, y: b.y + b.height / 2 };
  return { x: b.x + b.width, y: b.y + b.height / 2 };
}
/** The side of a card nearest to a point: where an arrow dropped there should land. */
function boardNearestSide(n, p) {
  const far = (s) => { const q = boardSidePoint(n, s); return Math.hypot(q.x - p.x, q.y - p.y); };
  return SIDES.reduce((best, s) => (far(s) < far(best) ? s : best));
}
/** An arrow's line between two cards, curving out of each side. An edge with no sides takes the facing ones. */
function boardEdgePath(a, b, edge) {
  const mid = (n) => { const x = boardBox(n); return { x: x.x + x.width / 2, y: x.y + x.height / 2 }; };
  const s = SIDES.includes(edge.fromSide) ? edge.fromSide : boardNearestSide(a, mid(b));
  const t = SIDES.includes(edge.toSide) ? edge.toSide : boardNearestSide(b, mid(a));
  const p = boardSidePoint(a, s), q = boardSidePoint(b, t), pull = Math.max(40, Math.min(160, Math.hypot(q.x - p.x, q.y - p.y) / 2));
  const out = (pt, side) => ({ x: pt.x + (side === 'right' ? pull : side === 'left' ? -pull : 0), y: pt.y + (side === 'bottom' ? pull : side === 'top' ? -pull : 0) });
  const c = out(p, s), e = out(q, t);
  return 'M ' + p.x + ' ' + p.y + ' C ' + c.x + ' ' + c.y + ' ' + e.x + ' ' + e.y + ' ' + q.x + ' ' + q.y;
}
/** The zoom and pan that show every card in a window of this size, never larger than life. */
function boardFit(nodes, width, height) {
  if (!nodes.length || !width || !height) return { zoom: 1, x: 40, y: 40 };
  const boxes = nodes.map(boardBox);
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const w = Math.max(...boxes.map((b) => b.x + b.width)) - x0, h = Math.max(...boxes.map((b) => b.y + b.height)) - y0;
  const zoom = Math.max(0.2, Math.min(1, (width - 80) / w, (height - 80) / h));
  return { zoom, x: (width - w * zoom) / 2 - x0 * zoom, y: (height - h * zoom) / 2 - y0 * zoom };
}

module.exports = { boardParse, boardSerialize, boardId, boardNode, boardMove, boardAddText, boardSetText, boardRemove, boardAddEdge, boardRemoveEdge, boardBox, boardSidePoint, boardNearestSide, boardEdgePath, boardFit };
