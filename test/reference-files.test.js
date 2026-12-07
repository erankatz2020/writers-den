'use strict';
// Reading a reference file (.bib, .ris, .json) into sources.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, fixture } = require('./load-plugin');
const { refParse, refTex, refBibName } = loadPlugin();

test('reads the sample .bib file', () => {
  const items = refParse('library.bib', fixture('sample-library.bib'));
  assert.deepEqual(items.map((it) => it.ck), ['smith2020', 'bowlby1969', 'lee2015', 'who2021']);   // @comment is skipped
  const [smith, bowlby, lee, who] = items;
  // @string macro, LaTeX accent, double braces, -- page range, DOI
  assert.equal(smith.pub, 'Journal of Personality and Social Psychology');
  assert.deepEqual(smith.a, [{ l: 'Smith', f: 'John Paul' }, { l: 'Müller', f: 'Anna' }, { l: 'Doe', f: 'Jane' }]);
  assert.equal(smith.t, 'Attachment and Marriage: A Long-Term Study');
  assert.equal(smith.ty, 'article');
  assert.deepEqual([smith.y, smith.x.vol, smith.x.no, smith.x.pp, smith.x.doi], ['2020', '118', '3', '455–470', '10.1037/pspi0000100']);
  // "First Last" names in quotes, a book with place and publisher
  assert.deepEqual(bowlby.a, [{ l: 'Bowlby', f: 'John' }]);
  assert.deepEqual([bowlby.ty, bowlby.x.publisher, bowlby.x.place], ['book', 'Basic Books', 'New York']);
  // a chapter with editors, one with a "van" particle
  assert.equal(lee.ty, 'chapter');
  assert.deepEqual(lee.x.eds, [{ l: 'Green', f: 'Ann' }, { l: 'van Dyke', f: 'Ben' }]);
  assert.equal(lee.x.pp, '12–30');
  // a group author in braces stays one name
  assert.deepEqual(who.a, [{ l: 'World Health Organization' }]);
  assert.equal(who.x.url, 'https://www.who.int/atlas');
  for (const it of items) assert.equal(it.k, it.ck);
});

test('reads the sample .ris file', () => {
  const items = refParse('library.ris', fixture('sample-library.ris'));
  assert.deepEqual(items.map((it) => it.ck), ['rivera2018', 'gottman1999']);   // no key in the file: name + year
  const [rivera, gottman] = items;
  assert.equal(rivera.t, 'Emotion focused therapy: a randomized trial');   // title over two lines
  assert.equal(rivera.a.length, 4);
  assert.deepEqual([rivera.ty, rivera.pub, rivera.x.vol, rivera.x.no, rivera.x.pp], ['article', 'Journal of Couple Therapy', '40', '2', '100–112']);
  assert.equal(rivera.x.doi, '10.1/abc');   // the https://doi.org/ part is dropped
  assert.deepEqual([gottman.ty, gottman.x.publisher, gottman.y], ['book', 'Crown', '1999']);
});

test('reads a CSL JSON file', () => {
  const json = JSON.stringify([
    { id: 'katz2026', type: 'article-journal', title: 'Den', author: [{ family: 'Katz', given: 'Eran' }, { literal: 'The Lab' }], issued: { 'date-parts': [[2026, 3]] }, 'container-title': 'Writing', DOI: 'https://doi.org/10.9/x' },
    { type: 'book', title: 'No Key', author: [{ family: 'Beethoven', given: 'Ludwig', 'non-dropping-particle': 'van' }], issued: { raw: '1801' } },
  ]);
  const items = refParse('refs.json', json);
  assert.deepEqual(items.map((it) => it.ck), ['katz2026', 'vanbeethoven1801']);
  assert.deepEqual(items[0].a, [{ l: 'Katz', f: 'Eran' }, { l: 'The Lab' }]);
  assert.deepEqual([items[0].ty, items[0].y, items[0].pub, items[0].x.doi], ['article', '2026', 'Writing', '10.9/x']);
  assert.deepEqual(refParse('refs.json', JSON.stringify({ items: [{ id: 'a1', title: 'T' }] })).map((it) => it.ck), ['a1']);
});

test('a repeated key counts once, and missing keys do not clash', () => {
  const bib = '@book{a1, title={First}}\n@book{a1, title={Second}}\n@book{x, author={Roe, R.}, year={2000}}\n@book{, author={Roe, R.}, year={2000}}';
  const items = refParse('dup.bib', bib);
  assert.deepEqual(items.map((it) => [it.ck, it.t]), [['a1', 'First'], ['x', ''], ['roe2000', '']]);
  const ris = 'TY  - BOOK\nAU  - Roe, R.\nPY  - 2000\nER  - \nTY  - BOOK\nAU  - Roe, R.\nPY  - 2000\nER  - \n';
  assert.deepEqual(refParse('two.ris', ris).map((it) => it.ck), ['roe2000', 'roe2000a']);
});

test('rejects other file types', () => {
  assert.throws(() => refParse('notes.txt', 'hello'), /Not a \.bib, \.json or \.ris file/);
});

test('LaTeX in BibTeX becomes plain text', () => {
  assert.equal(refTex('M{\\"u}ller'), 'Müller');
  assert.equal(refTex("Andr\\'e \\c{c}a"), 'André ça');
  assert.equal(refTex('Stra\\ss e -- 10\\% --- ``q\'\''), 'Straße – 10% — “q”');
  // a space after a braced letter is a real space; after a bare command it only ends the command
  assert.equal(refTex('S{\\o} 10 and {\\O}sterberg'), 'Sø 10 and Østerberg');
  assert.equal(refTex('\\o{} 10 and \\aa ngstr\\"om'), 'ø 10 and ångström');
  assert.deepEqual(refBibName('Ludwig van Beethoven'), { l: 'van Beethoven', f: 'Ludwig' });
  assert.deepEqual(refBibName('Doe, Jr., Jane'), { l: 'Doe', f: 'Jane' });
});
