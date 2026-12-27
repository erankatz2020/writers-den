'use strict';
// The one web request the app makes, from the main process: reading Zotero on this computer. Nothing else is reachable.
const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

function zoteroUrl(url) {
  const u = new URL(String(url));
  if (u.protocol !== 'http:' || !LOCAL.has(u.hostname) || !u.pathname.startsWith('/api/')) throw new Error('Only Zotero on this computer can be read: ' + u.href);
  return u.href;
}

async function zoteroGet(url, headers) {
  const r = await fetch(zoteroUrl(url), { headers: headers || {}, redirect: 'error', signal: AbortSignal.timeout(20000) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a reference list comes as html */ }
  return { status: r.status, text, json, headers: Object.fromEntries(r.headers) };
}

module.exports = { zoteroGet, zoteroUrl };
