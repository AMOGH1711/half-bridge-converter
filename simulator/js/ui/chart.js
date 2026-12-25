/* Small canvas charts: xy() for curves with linear or logarithmic axes, lanes() for stacked waveforms on one time axis.
   Both have a legend in text colour, a crosshair with values, and follow the theme. */
import { T } from './theme.js';
import { niceStep, si, sv } from '../core/format.js';
import { showTip, hideTip, esc } from './dom.js';
import { on } from '../core/state.js';

const live = new Map(), RO = new ResizeObserver((es) => es.forEach((e) => { const c = live.get(e.target); if (c) c.draw(); }));
on('theme', () => live.forEach((c, h) => { if (h.isConnected) c.draw(); else { RO.unobserve(h); live.delete(h); } }));
const FS = '11px "IBM Plex Sans", sans-serif', FM = '10.5px "IBM Plex Mono", monospace';
const col = (c) => (typeof c === 'number' ? T.c[c - 1] : c === 'ink' ? T.label : c === 'ref' ? T.ref : c);
function attach(host, draw, hover) {
  for (const h of live.keys()) if (!h.isConnected) { RO.unobserve(h); live.delete(h); }
  let cv = host.querySelector('canvas'); if (!cv) { cv = document.createElement('canvas'); host.appendChild(cv); }
  const st = { m: null }; const go = () => { const r = host.getBoundingClientRect(); if (r.width < 40 || r.height < 40) return; const W = Math.round(r.width), H = Math.round(r.height), k = devicePixelRatio || 1; if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); } const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = T.bg; g.fillRect(0, 0, W, H); draw(g, W, H, st); };
  if (!live.has(host)) { host.addEventListener('pointermove', (e) => { const c = live.get(host); if (!c) return; const r = host.getBoundingClientRect(); c.st.m = { x: e.clientX - r.left, y: e.clientY - r.top }; c.draw(); c.hover(c.st, e); }); host.addEventListener('pointerleave', () => { const c = live.get(host); if (c) { c.st.m = null; c.draw(); } hideTip(); }); RO.observe(host); }
  live.set(host, { draw: go, hover, st }); go();
}
const logTicks = (a, b) => { const o = []; for (let e = Math.floor(Math.log10(a) + 1e-9); e <= Math.ceil(Math.log10(b) - 1e-9); e++) o.push(10 ** e); return o; };
const linTicks = (a, b, n) => { const s = niceStep(b - a, n), o = []; for (let g = Math.ceil(a / s - 1e-9) * s; g <= b + s * 1e-6; g += s) o.push(Math.abs(g) < s * 1e-6 ? 0 : g); return o; };
const tick = (v, log) => (log ? (v >= 1e4 || v < 0.01 ? `1e${Math.round(Math.log10(v))}` : String(+v.toPrecision(2))) : Math.abs(v) >= 1e4 ? sv(v) : String(+v.toPrecision(4)));

/* cfg: {series:[{x,y,c,label,dash,pts,sq,w}], xlog, ylog, xlab, ylab, xu, yu, xmin, ymin, ymax, empty, vline:[{x,l}]} */
export function xy(host, cfg) {
  const all = cfg.series.filter((s) => s.x && s.x.length);
  let geo = null;
  attach(host, (g, W, H, st) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    all.forEach((s) => s.x.forEach((x, i) => { const y = s.y[i]; if (!(Number.isFinite(x) && Number.isFinite(y)) || (cfg.xlog && x <= 0) || (cfg.ylog && y <= 0)) return; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
    if (!Number.isFinite(x0)) { g.fillStyle = T.axis; g.font = FS; g.textBaseline = 'middle'; g.fillText(cfg.empty || 'No data', 14, H / 2); geo = null; return; }
    if (cfg.ymin != null) y0 = cfg.ymin; if (cfg.ymax != null) y1 = cfg.ymax; if (cfg.xmin != null) x0 = cfg.xmin;
    if (cfg.ylog) { y0 = 10 ** Math.floor(Math.log10(y0) + 1e-9); y1 = 10 ** Math.ceil(Math.log10(y1) - 1e-9); if (y0 === y1) y1 *= 10; } else { const p = (y1 - y0 || Math.abs(y1) || 1) * 0.07; y1 += p; if (cfg.ymin == null) y0 -= p; }
    if (cfg.xlog) { x0 = 10 ** Math.floor(Math.log10(x0) + 1e-9); x1 = 10 ** Math.ceil(Math.log10(x1) - 1e-9); if (x0 === x1) x1 *= 10; } else if (x1 === x0) x1 = x0 + 1;
    const leg = all.filter((s) => s.label), L = 54, R = 12, Tp = leg.length > 1 ? 26 : 10, B = 34, pw = W - L - R, ph = H - Tp - B, tx = (x) => (cfg.xlog ? Math.log10(x) : x), ty = (y) => (cfg.ylog ? Math.log10(y) : y);
    const X = (x) => L + (tx(x) - tx(x0)) / (tx(x1) - tx(x0)) * pw, Y = (y) => Tp + (ty(y1) - ty(y)) / (ty(y1) - ty(y0)) * ph; geo = { X, Y, L, Tp, pw, ph, ix: (p) => { const t = tx(x0) + (p - L) / pw * (tx(x1) - tx(x0)); return cfg.xlog ? 10 ** t : t; } };
    g.lineWidth = 1; g.font = FM; g.fillStyle = T.axis; g.strokeStyle = T.grid; g.textAlign = 'center'; g.textBaseline = 'top';
    (cfg.xlog ? logTicks(x0, x1) : linTicks(x0, x1, Math.max(3, pw / 80))).forEach((v) => { const x = Math.round(X(v)) + 0.5; if (x < L - 1 || x > L + pw + 1) return; g.beginPath(); g.moveTo(x, Tp); g.lineTo(x, Tp + ph); g.stroke(); g.fillText(tick(v, cfg.xlog), Math.min(x, W - 14), Tp + ph + 5); });
    g.textAlign = 'right'; g.textBaseline = 'middle'; (cfg.ylog ? logTicks(y0, y1) : linTicks(y0, y1, Math.max(3, ph / 34))).forEach((v) => { const y = Math.round(Y(v)) + 0.5; if (y < Tp - 1 || y > Tp + ph + 1) return; g.beginPath(); g.moveTo(L, y); g.lineTo(L + pw, y); g.stroke(); g.fillText(tick(v, cfg.ylog), L - 6, y); });
    g.font = FS; g.fillStyle = T.label; g.textBaseline = 'bottom'; g.textAlign = 'right'; g.fillText(cfg.xlab || '', L + pw, H - 2); g.save(); g.translate(12, Tp + ph / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(cfg.ylab || '', 0, 0); g.restore();
    if (y0 < 0 && y1 > 0 && !cfg.ylog) { g.strokeStyle = T.zero; g.beginPath(); g.moveTo(L, Math.round(Y(0)) + 0.5); g.lineTo(L + pw, Math.round(Y(0)) + 0.5); g.stroke(); }
    g.save(); g.beginPath(); g.rect(L, Tp - 4, pw + 4, ph + 8); g.clip();
    (cfg.vline || []).forEach((v) => { const x = X(v.x); g.strokeStyle = T.ref; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, Tp); g.lineTo(x, Tp + ph); g.stroke(); g.setLineDash([]); g.fillStyle = T.label; g.textAlign = x > L + pw * 0.7 ? 'right' : 'left'; g.textBaseline = 'top'; g.fillText(v.l, x + (x > L + pw * 0.7 ? -4 : 4), Tp + 3); });
    all.forEach((s) => {
      const c = col(s.c); g.strokeStyle = c; g.fillStyle = c; g.lineWidth = s.w || 2; g.setLineDash(s.dash || []); g.lineJoin = 'round';
      if (s.pts) { s.x.forEach((x, i) => { const y = s.y[i]; if ((cfg.ylog && y <= 0) || (cfg.xlog && x <= 0)) return; g.beginPath(); if (s.sq) g.rect(X(x) - 4, Y(y) - 4, 8, 8); else g.arc(X(x), Y(y), 3.2, 0, 7); g.lineWidth = 2; g.fillStyle = s.sq ? T.bg : c; g.fill(); if (s.sq) g.stroke(); }); } else { g.beginPath(); let f = true; s.x.forEach((x, i) => { const y = s.y[i]; if (!Number.isFinite(y) || (cfg.ylog && y <= 0) || (cfg.xlog && x <= 0)) return; if (f) { g.moveTo(X(x), Y(y)); f = false; } else g.lineTo(X(x), Y(y)); }); g.stroke(); } g.setLineDash([]);
    });
    g.restore();
    if (leg.length > 1) { let x = L; g.font = FS; g.textBaseline = 'middle'; g.textAlign = 'left'; leg.forEach((s) => { g.strokeStyle = g.fillStyle = col(s.c); g.lineWidth = 2; g.setLineDash(s.dash || []); if (s.pts) { g.beginPath(); if (s.sq) g.rect(x + 3, 9, 7, 7); else g.arc(x + 7, 12.5, 3.2, 0, 7); s.sq ? g.stroke() : g.fill(); } else { g.beginPath(); g.moveTo(x, 12.5); g.lineTo(x + 14, 12.5); g.stroke(); } g.setLineDash([]); g.fillStyle = T.label; g.fillText(s.label, x + 19, 13); x += g.measureText(s.label).width + 34; }); }
    if (st.m && st.m.x > L && st.m.x < L + pw) { g.strokeStyle = T.ref; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(st.m.x) + 0.5, Tp); g.lineTo(Math.round(st.m.x) + 0.5, Tp + ph); g.stroke(); }
  }, (st, e) => {
    if (!geo || !st.m || st.m.x < geo.L || st.m.x > geo.L + geo.pw || st.m.y < geo.Tp || st.m.y > geo.Tp + geo.ph) { hideTip(); return; } const x = geo.ix(st.m.x);
    const rows = all.filter((s) => !s.pts && s.label).map((s) => { let i = 0; const inc = s.x[s.x.length - 1] >= s.x[0]; while (i < s.x.length - 1 && (inc ? s.x[i + 1] <= x : s.x[i + 1] >= x)) i++; const j = Math.min(i + 1, s.x.length - 1), d = s.x[j] - s.x[i], v = d ? s.y[i] + (s.y[j] - s.y[i]) * Math.max(0, Math.min(1, (x - s.x[i]) / d)) : s.y[i]; return `<tr><td>${esc(s.label)}</td><td>${sv2(v)}${cfg.yu ? ' ' + cfg.yu : ''}</td></tr>`; }); if (!rows.length) { hideTip(); return; }
    showTip(`<b class="h">${sv2(x)} ${cfg.xu || ''}</b><table>${rows.join('')}</table>`, e.clientX, e.clientY);
  });
}
const sv2 = (v) => (Number.isFinite(v) ? String(+(+v).toPrecision(4)) : '—');

/* cfg: {t, us, lanes:[{label, unit, series:[{y,c,dash,name}]}], shades:[{a,b,i}], marks:[{t,l}]} */
export function lanes(host, cfg) {
  const t = cfg.t, t0 = t[0], t1 = t[t.length - 1], n = cfg.lanes.length, k = cfg.us ? 1e6 : 1e9; let geo = null;
  attach(host, (g, W, H, st) => {
    const L = 58, R = 10, Tp = 8, B = 30, pw = W - L - R, ph = H - Tp - B, gap = 5, lh = (ph - gap * (n - 1)) / n, X = (x) => L + (x - t0) / (t1 - t0) * pw; geo = { L, pw, Tp, ph };
    (cfg.shades || []).forEach((s) => { if (!(s.b > s.a)) return; g.fillStyle = T.sh[s.i]; g.fillRect(X(s.a), Tp, X(Math.min(s.b, t1)) - X(s.a), ph); });
    g.font = FM; g.lineWidth = 1; g.textAlign = 'center'; g.textBaseline = 'top'; const xs = niceStep((t1 - t0) * k, Math.max(3, pw / 75)); for (let v = Math.ceil(t0 * k / xs - 1e-9) * xs; v <= t1 * k + 1e-9; v += xs) { const x = Math.round(X(v / k)) + 0.5; g.strokeStyle = T.grid; g.beginPath(); g.moveTo(x, Tp); g.lineTo(x, Tp + ph); g.stroke(); g.fillStyle = T.axis; g.fillText(String(+v.toPrecision(4)), Math.min(x, W - 12), Tp + ph + 4); }
    g.font = FS; g.fillStyle = T.label; g.textAlign = 'right'; g.textBaseline = 'bottom'; g.fillText(cfg.us ? 'time (µs)' : 'time (ns)', L + pw, H - 1);
    cfg.lanes.forEach((ln, i) => {
      const y0 = Tp + i * (lh + gap); let lo = 0, hi = 0; ln.series.forEach((s) => s.y.forEach((v) => { if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } })); if (ln.lo != null) { lo = Infinity; hi = -Infinity; ln.series.forEach((s) => s.y.forEach((v) => { lo = Math.min(lo, v); hi = Math.max(hi, v); })); } const rg = hi - lo || 1, a = lo - rg * 0.12, b = hi + rg * (lh > 34 ? Math.min(0.55, 19 / (lh - 19)) : 0.12), Y = (v) => y0 + (b - v) / (b - a) * lh;
      if (a < 0 && b > 0) { g.strokeStyle = T.zero; g.beginPath(); g.moveTo(L, Math.round(Y(0)) + 0.5); g.lineTo(L + pw, Math.round(Y(0)) + 0.5); g.stroke(); }
      g.save(); g.beginPath(); g.rect(L, y0, pw, lh); g.clip(); ln.series.forEach((s) => { g.strokeStyle = col(s.c); g.lineWidth = s.w || 1.8; g.setLineDash(s.dash || []); g.lineJoin = 'round'; g.beginPath(); let f = true; for (let q = 0; q < t.length; q++) { const v = s.y[q]; if (!Number.isFinite(v)) continue; if (f) { g.moveTo(X(t[q]), Y(v)); f = false; } else g.lineTo(X(t[q]), Y(v)); } g.stroke(); g.setLineDash([]); }); g.restore();
      g.fillStyle = T.axis; g.font = FM; g.textAlign = 'right'; g.textBaseline = 'middle'; const f = (v) => (Math.abs(v) < (hi - lo || 1) * 2e-3 ? '0' : sv(+(+v).toPrecision(3), ln.unit || '')); if (lh > 24) { g.fillText(f(hi), L - 5, Y(hi) + 3); g.fillText(f(lo), L - 5, Y(lo) - 3); }
      g.font = '600 ' + FS; g.fillStyle = T.label; g.textAlign = 'left'; if (lh > 16) { const w = g.measureText(ln.label).width; g.globalAlpha = 0.82; g.fillStyle = T.bg; g.fillRect(L + pw - w - 9, y0 + 2, w + 7, 14); g.globalAlpha = 1; g.fillStyle = T.label; g.textAlign = 'right'; g.fillText(ln.label, L + pw - 5, y0 + 9.5); }
      g.strokeStyle = T.frame; g.lineWidth = 1; g.strokeRect(L + 0.5, Math.round(y0) + 0.5, pw - 1, Math.round(lh) - 1);
    });
    let last = -99; (cfg.marks || []).forEach((m) => { if (!Number.isFinite(m.t) || m.t < t0 || m.t > t1) return; const x = X(m.t); g.strokeStyle = T.ref; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, Tp); g.lineTo(x, Tp + ph); g.stroke(); g.setLineDash([]); if (x - last > 16) { g.fillStyle = T.label; g.font = FM; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(m.l, x + 3, Tp + 2); last = x; } });
    if (st.m && st.m.x > L && st.m.x < L + pw) { g.strokeStyle = T.cur; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(st.m.x) + 0.5, Tp); g.lineTo(Math.round(st.m.x) + 0.5, Tp + ph); g.stroke(); }
  }, (st, e) => {
    if (!geo || !st.m || st.m.x < geo.L || st.m.x > geo.L + geo.pw) { hideTip(); return; } const x = t0 + (st.m.x - geo.L) / geo.pw * (t1 - t0); let i = 0, j = t.length - 1; while (j - i > 1) { const m = (i + j) >> 1; if (t[m] <= x) i = m; else j = m; } const f = t[j] > t[i] ? (x - t[i]) / (t[j] - t[i]) : 0;
    showTip(`<b class="h">${si(x, 's', 4)}</b><table>${cfg.lanes.flatMap((l) => l.series.filter((s) => s.name !== null).map((s) => `<tr><td>${s.name || l.label}</td><td>${si(s.y[i] + (s.y[j] - s.y[i]) * f, l.unit || '', 3)}</td></tr>`)).join('')}</table>`, e.clientX, e.clientY);
  });
}
