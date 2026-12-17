'use strict';
// Number and month formatting shared by several screens. Moved out of src/plugin.js unchanged (phase 3).
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad2 = (n) => String(n).padStart(2, '0');
const fmtN = (n) => Math.round(n).toLocaleString('en-US');
const fmtK = (n) => (Math.abs(n) >= 1000 ? (Math.round(n / 100) / 10) + 'k' : String(Math.round(n)));
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmtN(Math.abs(n));
function niceStep(x) { const e = Math.pow(10, Math.floor(Math.log10(Math.max(x, 1)))); const f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; }

module.exports = { MON, pad2, fmtN, fmtK, signed, niceStep };
