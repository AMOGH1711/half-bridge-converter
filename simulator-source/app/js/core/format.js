/* Numbers, units and small text helpers */
export function si(v, u = '', p = 4) {
  if (v == null || !Number.isFinite(v)) return '—';
  if (v === 0) return '0' + (u ? ' ' + u : '');
  const a = Math.abs(v), T = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  let m = 1e-12, s = 'p'; for (const [mm, ss] of T) if (a >= mm * 0.99995) { m = mm; s = ss; break; }
  let str = (v / m).toPrecision(p); if (str.includes('e')) str = String(+str);
  return str + (u || s ? ' ' + s + u : '');
}
/* the same without trailing zeros or a blank, for labels in the schematic */
export const sv = (v, u = '') => si(v, u, 4).replace(/(\.\d*?)0+(?=\s|$)/, '$1').replace(/\.(?=\s|$)/, '').replace(' ', '');
export const sv_ = (v, u = '', p = 4) => si(v, u, p).replace(/(\.\d*?)0+(?=\s|$)/, '$1').replace(/\.(?=\s|$)/, '');
export const fT = (t) => si(t, 's', 5);
export const pc = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) + ' %' : '—');
export const r3 = (v) => +(+v).toPrecision(3);
export const r5 = (v) => +(+v).toPrecision(5);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const plain = (h) => String(h).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export function niceStep(range, target) { if (!(range > 0)) return 1; const raw = range / target, e = Math.floor(Math.log10(raw)), f = raw / 10 ** e; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * 10 ** e; }
export const decPl = (s) => (s >= 1 ? 0 : Math.min(9, Math.ceil(-Math.log10(s) - 1e-9)));
export const tUnit = (span) => (span >= 2 ? [1, 's'] : span >= 2e-3 ? [1e-3, 'ms'] : span >= 2e-6 ? [1e-6, 'µs'] : [1e-9, 'ns']);
export const yUnit = (m) => (m >= 1000 ? [1e3, 'k'] : m >= 1 || m === 0 ? [1, ''] : m >= 1e-3 ? [1e-3, 'm'] : [1e-6, 'µ']);
export const E6 = [1, 1.5, 2.2, 3.3, 4.7, 6.8], E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
export function seriesUp(v, ser) { if (!(v > 0)) return v; const e = Math.floor(Math.log10(v)); for (let d = e; d <= e + 1; d++) for (const m of ser) { const c = m * 10 ** d; if (c >= v * (1 - 1e-9)) return +c.toPrecision(3); } return v; }
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
