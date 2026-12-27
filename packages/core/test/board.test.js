'use strict';
const test = require('node:test');
const assert = require('node:assert');
const b = require('../src/logic/board');

test('a board keeps what it does not know, and a file that is not a board is left alone', () => {
  const d = b.boardParse('{"nodes":[{"id":"g","type":"group","label":"Act","x":0,"y":0,"width":400,"height":300,"extra":1}],"mine":true}');
  assert.deepStrictEqual(d.edges, []);
  b.boardAddText(d, 't', 10.4, 20.6, 'Hi');
  b.boardMove(d, 'g', 5, 6);
  const out = JSON.parse(b.boardSerialize(d));
  assert.strictEqual(out.mine, true);
  assert.strictEqual(out.nodes[0].extra, 1);
  assert.deepStrictEqual([out.nodes[1].x, out.nodes[1].y], [10, 21]);
  assert.ok(b.boardParse(''));
  for (const bad of ['not json', '[]', '{"nodes":{}}']) assert.strictEqual(b.boardParse(bad), null);
});

test('arrows join two cards once, and go with a removed card', () => {
  const d = b.boardParse('{}');
  b.boardAddText(d, 'a', 0, 0, ''); b.boardAddText(d, 'c', 600, 0, '');
  b.boardAddEdge(d, 'e1', 'a', 'right', 'c', 'left');
  b.boardAddEdge(d, 'e2', 'a', 'top', 'c', 'top');
  b.boardAddEdge(d, 'e3', 'a', 'top', 'a', 'left');
  assert.deepStrictEqual(d.edges.map((e) => e.id), ['e1']);
  assert.match(b.boardEdgePath(d.nodes[0], d.nodes[1], {}), /^M 260 70 C .* 600 70$/);
  b.boardRemove(d, 'c');
  assert.deepStrictEqual(d.edges, []);
});

test('fit shows every card and never enlarges', () => {
  assert.strictEqual(b.boardFit([{ x: 0, y: 0, width: 100, height: 100 }], 800, 600).zoom, 1);
  const f = b.boardFit([{ x: 0, y: 0, width: 100, height: 100 }, { x: 1500, y: 0, width: 100, height: 100 }], 800, 600);
  assert.ok(f.zoom < 0.5);
});
