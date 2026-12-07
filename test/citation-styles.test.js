'use strict';
// Sources from a reference file written out in each citation style, citations in the text,
// and footnote styles (Chicago notes), where a citation becomes a footnote.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadPlugin, fakePlugin, fixture } = require('./load-plugin');
const L = loadPlugin();
const { refFormat, refFamily, refPlain, citeCluster, citeJoin, citeNotePage, citeIsNoteStyle, citeRefTitle, citeFallbackBib, citeBibMd, exFootnotes, FN_RE } = L;

const items = L.refParse('library.bib', fixture('sample-library.bib')).concat(L.refParse('library.ris', fixture('sample-library.ris')));
const src = Object.fromEntries(items.map((it) => [it.ck, it]));
// Footnote markers are invisible characters; show them as {note 0}, {note 1}… so they can be compared.
const showNotes = (s) => String(s).replace(FN_RE, (_, id) => '{note ' + id + '}');

test('style names map to the right family', () => {
  assert.equal(refFamily('apa'), 'apa');
  assert.equal(refFamily('chicago-notes-bibliography'), 'note');
  assert.equal(refFamily('chicago-author-date'), 'chicago');
  assert.equal(refFamily('modern-language-association'), 'mla');
  assert.equal(refFamily('harvard-cite-them-right'), 'harvard');
  assert.equal(refFamily('ieee'), 'ieee');
  assert.equal(refFamily('nature'), 'num');
  assert.equal(refFamily('american-medical-association'), 'num');
  assert.equal(refFamily('some-unknown-style'), 'apa');
  assert.ok(citeIsNoteStyle('chicago-notes-bibliography'));
  assert.ok(citeIsNoteStyle('oscola'));
  assert.ok(!citeIsNoteStyle('chicago-author-date'));
  assert.ok(!citeIsNoteStyle('nature'));
});

test('APA', () => {
  assert.deepEqual(refFormat(src.smith2020, 'apa'), {
    cit: '(Smith et al., 2020)',
    bib: 'Smith, J. P., Müller, A., & Doe, J. (2020). Attachment and Marriage: A Long-Term Study. *Journal of Personality and Social Psychology*, *118*(3), 455–470. https://doi.org/10.1037/pspi0000100',
  });
  assert.deepEqual(refFormat(src.bowlby1969, 'apa'), { cit: '(Bowlby, 1969)', bib: 'Bowlby, J. (1969). *Attachment and Loss*. Basic Books.' });
  assert.equal(refFormat(src.lee2015, 'apa').bib, 'Lee, K. (2015). Couples Under Stress. In A. Green & B. van Dyke (Eds.), *Handbook of Family Psychology* (pp. 12–30). Wiley.');
  assert.equal(refFormat(src.who2021, 'apa').cit, '(World Health Organization, 2021)');
});

test('MLA', () => {
  assert.deepEqual(refFormat(src.smith2020, 'modern-language-association'), {
    cit: '(Smith et al.)',
    bib: 'Smith, John Paul, et al. “Attachment and Marriage: A Long-Term Study.” *Journal of Personality and Social Psychology*, vol. 118, no. 3, 2020, pp. 455–470, https://doi.org/10.1037/pspi0000100.',
  });
  assert.equal(refFormat(src.who2021, 'modern-language-association').bib, 'World Health Organization. *Mental health atlas*. 2021, www.who.int/atlas.');
});

test('Chicago author-date', () => {
  assert.deepEqual(refFormat(src.bowlby1969, 'chicago-author-date'), { cit: '(Bowlby 1969)', bib: 'Bowlby, John. 1969. *Attachment and Loss*. New York: Basic Books.' });
  assert.equal(refFormat(src.smith2020, 'chicago-author-date').cit, '(Smith, Müller, and Doe 2020)');
});

test('Chicago notes: the note and the bibliography entry', () => {
  assert.deepEqual(refFormat(src.lee2015, 'chicago-notes-bibliography'), {
    cit: 'Kim Lee, “Couples Under Stress,” in *Handbook of Family Psychology*, ed. Ann Green and Ben van Dyke (Hoboken, NJ: Wiley, 2015), 12–30.',
    bib: 'Lee, Kim. “Couples Under Stress.” In *Handbook of Family Psychology*, edited by Ann Green and Ben van Dyke, 12–30. Hoboken, NJ: Wiley, 2015.',
  });
  assert.equal(refFormat(src.rivera2018, 'chicago-notes-bibliography').cit, 'Maria Rivera et al., “Emotion focused therapy: a randomized trial,” *Journal of Couple Therapy* 40, no. 2 (2018): 100–112.');
});

test('Harvard', () => {
  assert.equal(refFormat(src.rivera2018, 'harvard-cite-them-right').bib, 'Rivera, M. et al. (2018) ‘Emotion focused therapy: a randomized trial’, *Journal of Couple Therapy*, 40(2), pp. 100–112. Available at: https://doi.org/10.1/abc.');
  assert.equal(refFormat(src.smith2020, 'harvard-cite-them-right').cit, '(Smith, Müller and Doe, 2020)');
});

test('numbered styles: IEEE and Nature', () => {
  assert.deepEqual(refFormat(src.bowlby1969, 'ieee'), { cit: '[1]', bib: 'J. Bowlby, *Attachment and Loss*. New York: Basic Books, 1969.' });
  assert.deepEqual(refFormat(src.lee2015, 'nature'), { cit: '(1)', bib: 'Lee K. Couples Under Stress. In: Green A, van Dyke B, eds. *Handbook of Family Psychology*. Wiley; 2015:12–30.' });
});

test('a source with almost nothing still gets a sensible entry', () => {
  const bare = L.refParse('x.bib', '@misc{bare, title={}}')[0];
  assert.deepEqual(refFormat(bare, 'apa'), { cit: '(“Untitled”, n.d.)', bib: '*Untitled*. (n.d.).' });
  assert.equal(citeFallbackBib({ a: [{ l: 'Smith', f: 'John Paul' }, { l: 'Doe' }], y: '2020', t: 'T', pub: 'J' }), 'Smith, J. P., & Doe (2020). *T*. J.');
});

test('markdown italics are removed for the plain citation text', () => {
  assert.equal(refPlain('*Title* with a\\*star'), 'Title with a*star');
  assert.equal(citeBibMd('<div class="csl-left-margin">1.</div><i>Title</i> &amp; <b>bold</b>'), '*Title* & **bold**');
});

test('joining several sources into one citation', () => {
  const parts = [{ single: '(Smith et al., 2020)', prefix: 'see ', loc: 'p. 12' }, { single: '(Bowlby, 1969)', suppress: true }];
  assert.equal(citeCluster(parts, false), '(see Smith et al., 2020, p. 12; 1969)');
  assert.equal(citeCluster([{ single: '(Smith et al., 2020)', loc: 'p. 12' }], true), 'Smith et al. (2020, p. 12)');
});

test('IEEE puts each number in its own brackets', () => {
  assert.equal(citeJoin([{ single: '[2]' }, { single: '[1]', loc: 'p. 12' }], false, 'ieee'), '[2], [1, p. 12]');
  assert.equal(citeJoin([{ single: '[2]' }], false, 'ieee'), '[2]');
  // other numbered styles, and IEEE before the numbers are known, keep one pair
  assert.equal(citeJoin([{ single: '(2)' }, { single: '(1)' }], false, 'nature'), '(2; 1)');
  assert.equal(citeJoin([{ single: '(Smith, 2020)' }, { single: '(Doe, 2019)' }], false, 'ieee'), '(Smith, 2020; Doe, 2019)');
});

test('a page cited in a footnote replaces the page range', () => {
  assert.deepEqual(citeNotePage('Smith, “T,” *J* 118, no. 3 (2020): 455–470.', 'p. 460'), ['Smith, “T,” *J* 118, no. 3 (2020): 460.', '']);
  assert.deepEqual(citeNotePage('Lee, “C,” in *H* (Wiley, 2015), 12–30.', '15'), ['Lee, “C,” in *H* (Wiley, 2015), 15.', '']);
  assert.deepEqual(citeNotePage('Bowlby, *A* (New York: Basic Books, 1969).', 'pp. 12–15'), ['Bowlby, *A* (New York: Basic Books, 1969), 12–15.', '']);
  // not a page, or a note it can't place the page in: added after it as before
  assert.deepEqual(citeNotePage('Bowlby, *A* (1969).', 'chap. 3'), ['Bowlby, *A* (1969).', 'chap. 3']);
  assert.deepEqual(citeNotePage('Smith, “T,” https://doi.org/10.1/x.', 'p. 4'), ['Smith, “T,” https://doi.org/10.1/x.', 'p. 4']);
  assert.deepEqual(citeNotePage('Anything.', ''), ['Anything.', '']);
});

test('reference list headings', () => {
  assert.equal(citeRefTitle('apa', false), 'References');
  assert.equal(citeRefTitle('modern-language-association', false), 'Works Cited');
  assert.equal(citeRefTitle('chicago-notes-bibliography', false), 'Bibliography');
  assert.equal(citeRefTitle('apa', true), 'רשימת מקורות');
});

test('markdown footnotes become note markers', () => {
  const notes = [];
  const out = exFootnotes('Hi^[inline note]. Then[^n]. Unknown[^x].\n\n[^n]: Defined\n  on two lines', notes);
  assert.equal(showNotes(out), 'Hi{note 0}. Then{note 1}. Unknown[^x].\n');
  assert.deepEqual(notes, [{ md: 'inline note' }, { md: 'Defined on two lines' }]);
});

// ---- a whole book, the way export and the Manuscript Preview do it ----
const plugin = fakePlugin(L.WritersDen, items);

test('book in APA: citations in the text and a sorted reference list', async () => {
  const cb = await plugin.citeBook(['Love lasts [see @smith2020, p. 12; @bowlby1969]. @lee2015 says so. Typo [@smth2020].'], 'apa');
  assert.deepEqual(cb.texts, ['Love lasts (see Smith et al., 2020, p. 12; Bowlby, 1969). Lee (2015) says so. Typo [@smth2020].']);
  assert.deepEqual(cb.refs.map((r) => r.slice(0, 12)), ['Bowlby, J. (', 'Lee, K. (201', 'Smith, J. P.']);
  assert.deepEqual(cb.missing, ['smth2020']);
  assert.equal(cb.noteStyle, false);
});

test('book in IEEE: numbered in order of first use', async () => {
  const cb = await plugin.citeBook(['A [@smith2020]. B [@bowlby1969; @smith2020].'], 'ieee');
  assert.deepEqual(cb.texts, ['A [1]. B [2], [1].']);
  assert.deepEqual(cb.refs.map((r) => r.slice(0, 7)), ['[1] J. ', '[2] J. ']);
});

test('book in Chicago notes: citations become footnotes after the punctuation', async () => {
  const opt = { notes: [{ md: 'See [@bowlby1969, 45].' }] };
  const cb = await plugin.citeBook(['Love lasts [@smith2020, 12]. As @lee2015 says.'], 'chicago-notes-bibliography', opt);
  assert.equal(cb.noteStyle, true);
  // the footnote marker moves after the full stop; an in-sentence citation keeps the author's name
  assert.deepEqual(cb.texts.map(showNotes), ['Love lasts.{note 2} As Lee{note 1} says.']);
  // a citation already inside a footnote stays in its text, without a second full stop
  assert.equal(opt.notes[0].md, 'See John Bowlby, *Attachment and Loss* (New York: Basic Books, 1969), 45.');
  assert.equal(opt.notes[2].md, 'John Paul Smith, Anna Müller, and Jane Doe, “Attachment and Marriage: A Long-Term Study,” *Journal of Personality and Social Psychology* 118, no. 3 (2020): 12.');
  assert.ok(opt.notes[1].md.startsWith('Kim Lee, “Couples Under Stress,”'));
  assert.deepEqual(cb.refs.map((r) => r.slice(0, 10)), ['Bowlby, Jo', 'Lee, Kim. ', 'Smith, Joh']);
});

test('a book that cites nothing has no citations part', async () => {
  assert.equal(await plugin.citeBook(['No sources here.'], 'apa'), null);
});
