'use strict';
// Hebrew one-letter prefixes (and, the, in, like, to, from, that) that can sit in front of a name or a search word.
// Moved out of src/plugin.js unchanged (phase 2 of the shared core split).
const WIKI_PREFIX = '[\\u05D5\\u05D4\\u05D1\\u05DB\\u05DC\\u05DE\\u05E9]{0,2}';

module.exports = { WIKI_PREFIX };
