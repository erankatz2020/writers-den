'use strict';
// Is there a newer version of the desktop app? One question to GitHub, from the main process, about this repository's
// releases. The app is not signed, so it cannot update itself: it only says so and opens the download page.
const fs = require('fs');

const REPO = 'erankatz2020/writers-den';
const LIST = 'https://api.github.com/repos/' + REPO + '/releases?per_page=100';
const pageOf = (version) => 'https://github.com/' + REPO + '/releases/tag/desktop-' + version;

const parts = (version) => version.split('.').map(Number);
function isNewer(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// The newest published desktop-X.Y.Z. The plugin's releases are in the same list, under plain version numbers.
function newestVersion(releases) {
  let best = '';
  for (const r of Array.isArray(releases) ? releases : []) {
    const m = !r.draft && /^desktop-(\d+\.\d+\.\d+)$/.exec(r.tag_name || '');
    if (m && (!best || isNewer(m[1], best))) best = m[1];
  }
  return best;
}

/** @param {object} o current (this app's version), file (where "Not now" is remembered), get (fetch), open(url). */
function createUpdateCheck({ current, file, get, open }) {
  let found = '';
  const skipped = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).skipped || ''; } catch { return ''; } };
  return {
    // { current, version }: version is the newer one, or empty. A version put off with "Not now" is only told when asked for.
    async check(asked) {
      const r = await get(LIST, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Writers-Den' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('GitHub answered ' + r.status);
      const newest = newestVersion(await r.json());
      found = newest && isNewer(newest, current) ? newest : '';
      return { current, version: found && (asked || found !== skipped()) ? found : '' };
    },
    skip() { if (found) fs.writeFileSync(file, JSON.stringify({ skipped: found })); },
    // The address is made here, so the page cannot send the writer anywhere else.
    openPage: () => (found ? open(pageOf(found)) : undefined),
  };
}

module.exports = { createUpdateCheck, isNewer, newestVersion };
