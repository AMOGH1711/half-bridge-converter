/* Waveform scopes. Two of them share one time axis and one pair of cursors: the Waveforms workspace with its signal list,
   and the Transient panel, which plots whatever is clicked in the schematic. */
import { S, PV, emit, on, store, log } from '../core/state.js';
import { NETS, BRANCH, trEval, parseEx, canonEx, statOf, valAt } from '../core/signals.js';
import { lb } from '../engine/converter.js';
import { si, fT, niceStep, decPl, tUnit, yUnit } from '../core/format.js';
import { T } from './theme.js';
import { el, icon, esc, put, toast, dialog } from './dom.js';
import { menuAt, run } from './menu.js';
import * as dock from './dock.js';
import { platform, savedTo } from '../core/platform.js';

const touch = matchMedia('(pointer:coarse)');
const LP = 60, TP = 6, BP = 21, { VIEW, CUR } = S; let RP = 12;
const BLACK = { bg: '#000000', grid: '#4a4a4a', zero: '#8a8a8a', axis: '#c8c8c8', label: '#d8d8d8', frame: '#8a8a8a', cur: '#4db3e6', cur2: '#ffffff', band: 'rgba(77,179,230,.14)', ref: '#b4b4b4', c: ['#00ff00', '#6f8cff', '#ff3b3b', '#00e5e5', '#ff4dff', '#ffe600', '#ff9326', '#c9a3ff'] };
export const PREF = { style: store.get('plot', 'theme'), tool: 'box', marks: store.get('marks', true) };
const W = () => (PREF.style === 'black' ? BLACK : T);
const LOGIC = { 'L:vg1': ['Q1 gate', 'vg1'], 'L:vg2': ['Q2 gate', 'vg2'], 'L:l_d1': ['D1 conducts', 'l_d1'], 'L:l_d2': ['D2 conducts', 'l_d2'], 'L:l_com': ['Commutation', 'l_com'], 'L:l_dcm': ['DCM interval', 'l_dcm'] };
export const MODEL = 'Averaged model';
export const CHANNELS = [
  ['Output', [['V(out)', 'Output voltage'], [MODEL, 'Output, averaged model'], ['I(L1)', 'Inductor current'], ['I(R1)', 'Load current'], ['I(C1)', 'Capacitor current']]],
  ['Primary', [['V(vin,b)', 'Q1 drain-source'], ['V(b)', 'Q2 drain-source'], ['V(b,a)', 'Primary voltage'], ['I(Lk)', 'Primary current'], ['I(Lm)', 'Magnetizing current'], ['I(Q1)', 'Q1 current'], ['I(Q2)', 'Q2 current'], ['I(Vin)', 'Input current']]],
  ['Secondary', [['V(rect)', 'Rectifier output'], ['V(rect,out)', 'Inductor voltage'], ['V(s1,rect)', 'D1 voltage'], ['V(s2,rect)', 'D2 voltage'], ['I(D1)', 'D1 current'], ['I(D2)', 'D2 current']]],
  ['Gate driver', [['V(vb,b)', 'Bootstrap voltage'], ['V(g1,b)', 'Q1 gate-source'], ['V(g2)', 'Q2 gate-source']]],
  ['Logic', Object.entries(LOGIC).map(([k, v]) => [k, v[0]])],
];
const NAME = new Map(CHANNELS.flatMap(([, l]) => l)); const nameOf = (e) => (LOGIC[e] ? LOGIC[e][0] : e);
const SCOPES = [];
const allPanes = () => SCOPES.filter((s) => s.vis).flatMap((s) => s.panes);
let raf = 0; const pend = new Set(), ovp = new Set();
let HOV = null, BOX = null;
const ZH = []; let zt = 0;

function flush() { raf = 0; setRP(); const a = [...pend], b = [...ovp]; pend.clear(); ovp.clear(); a.forEach((p) => { if (p.sc.vis) { p.base_(); p.over(); } }); b.forEach((p) => { if (p.sc.vis && !a.includes(p)) p.over(); }); SCOPES.forEach((s) => s.vis && s.readout()); }
const draw = (l) => { (l || allPanes()).forEach((p) => pend.add(p)); if (!raf) raf = requestAnimationFrame(flush); };
const over = () => { allPanes().forEach((p) => ovp.add(p)); if (!raf) raf = requestAnimationFrame(flush); };
function setRP() { RP = allPanes().some((p) => new Set(p.series().map((s) => s.unit)).size > 1) ? 60 : 12; }
export const fullSpan = () => (S.SIM ? Math.max(S.SIM.P.dur, S.SIM.B.t[S.SIM.B.n - 1] || 0) : 1);
export function setView(a, b) {
  const full = fullSpan(); let sp = b - a; const mn = Math.max(2e-9, full * 2e-6);
  if (sp < mn) { const m = (a + b) / 2; a = m - mn / 2; b = m + mn / 2; sp = mn; } if (sp > full * 1.1) { const m = (a + b) / 2; sp = full * 1.1; a = m - sp / 2; b = m + sp / 2; }
  if (a < -0.05 * full) { b += -0.05 * full - a; a = -0.05 * full; } if (b > 1.05 * full) { a -= b - 1.05 * full; b = 1.05 * full; } VIEW.x0 = a; VIEW.x1 = b; VIEW.fit = false; draw(); emit('view');
}
export function fitAll(silent) { const e = fullSpan(), t0 = Math.min(PV.t0 * 1e-3, e * 0.98); VIEW.x0 = t0; VIEW.x1 = e; VIEW.fit = t0 === 0; allPanes().forEach((p) => { p.auto = true; }); if (!silent) { draw(); emit('view'); } }
export function lastPeriods(n) { const s = S.SIM; if (!s || !s.done) return; push(); const e = s.B.t[s.B.n - 1]; allPanes().forEach((p) => { p.auto = true; }); setView(e - n / PV.fs / 1e3, e); }
function push(burst) { const now = Date.now(); if (burst && now - zt < 700) { zt = now; return; } zt = now; ZH.push({ x0: VIEW.x0, x1: VIEW.x1, fit: VIEW.fit, y: allPanes().map((p) => [p, p.auto, (p.axs || []).map((a) => ({ u: a.u, y0: a.y0, y1: a.y1 }))]) }); if (ZH.length > 40) ZH.shift(); }
export function zoomBack() { const z = ZH.pop(); if (!z) { fitAll(); return; } Object.assign(VIEW, { x0: z.x0, x1: z.x1, fit: z.fit }); z.y.forEach(([p, a, x]) => { p.auto = a; if (!a) p.axs = x.map((q) => ({ ...q })); }); draw(); emit('view'); }
export function zoomBy(f) { push(true); const m = (VIEW.x0 + VIEW.x1) / 2, h = (VIEW.x1 - VIEW.x0) / 2 * f; setView(m - h, m + h); }
export function toggleCursors(v) { CUR.show = v ?? !CUR.show; if (CUR.show && CUR.t1 == null) { CUR.t1 = VIEW.x0 + (VIEW.x1 - VIEW.x0) * 0.35; CUR.t2 = VIEW.x0 + (VIEW.x1 - VIEW.x0) * 0.65; } over(); emit('cursor'); refresh(); }
const refresh = () => { dock.refreshTools('waves'); dock.refreshTools('transient'); };
export function setTool(t) { PREF.tool = t; refresh(); } export function setStyle(v) { PREF.style = v; store.set('plot', v); SCOPES.forEach((s) => s.paint()); draw(); refresh(); } export function setMarks(v) { PREF.marks = v; store.set('marks', v); draw(); }

/* axis limits on round numbers; with N given, the range uses exactly N divisions so a right axis shares the left grid */
function niceAxis(lo, hi, target, N) {
  if (!(hi - lo > Math.max(1e-9, Math.abs(hi) * 1e-5))) { const m = Math.max(Math.abs(hi), Math.abs(lo)) * 0.1 || 1; lo -= m; hi += m; }
  const up = (s) => { const e = Math.floor(Math.log10(s) + 1e-9), f = s / 10 ** e; return (f < 1.5 ? 2 : f < 3.5 ? 5 : 10) * 10 ** e; }; let st = niceStep(hi - lo, N || target);
  for (let g = 0; g < 8; g++, st = up(st)) { const a = Math.floor(lo / st + 1e-6) * st, n = Math.ceil((hi - a) / st - 1e-6); if (N ? n <= N : n <= target * 1.6) return { y0: a, y1: a + (N || n) * st, st, N: N || n }; } return { y0: lo, y1: hi, st: (hi - lo) / (N || 5), N: N || 5 };
}
function decim(s, x0, x1, pw) {
  const t = s.t, y = s.y, n = s.n; if (n < 1) return { lo: Infinity, hi: -Infinity, raw: true, i0: 0, i1: 0 }; let i0 = lb(t, n, x0); if (i0 > 0) i0--; const i1 = Math.min(n, lb(t, n, x1) + 1); let lo = Infinity, hi = -Infinity;
  if (i1 - i0 <= pw * 2.5) { for (let i = i0; i < i1; i++) { const v = y[i]; if (v < lo) lo = v; if (v > hi) hi = v; } return { raw: true, i0, i1, lo, hi }; }
  const mn = new Float32Array(pw).fill(Infinity), mx = new Float32Array(pw).fill(-Infinity), fi = new Int32Array(pw).fill(-1), la = new Int32Array(pw), k = pw / (x1 - x0);
  for (let i = i0; i < i1; i++) { let c = Math.floor((t[i] - x0) * k); if (c < 0) c = 0; else if (c >= pw) c = pw - 1; const v = y[i]; if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; if (fi[c] < 0) fi[c] = i; la[c] = i; }
  for (let c = 0; c < pw; c++) if (fi[c] >= 0) { if (mn[c] < lo) lo = mn[c]; if (mx[c] > hi) hi = mx[c]; } return { raw: false, mn, mx, fi, la, lo, hi };
}
function tag(g, x, y, text, bg, fg, right) { g.font = '600 10.5px "IBM Plex Mono", monospace'; const w = g.measureText(text).width + 10, xx = right ? x - w : x; g.fillStyle = bg; g.beginPath(); g.roundRect(xx, y, w, 16, 3); g.fill(); g.fillStyle = fg; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, xx + 5, y + 8.5); return w; }

/* the trace the cursors belong to */
function curSer() { for (const p of allPanes()) { const s = (p.ser || []).find((q) => p.id === CUR.pid && q.key === CUR.key); if (s) return { p, s }; } for (const p of allPanes()) if (!p.logic && p.ser && p.ser.length) return { p, s: p.ser[0] }; return null; }
function attach(p, key) { CUR.pid = p.id; CUR.key = key; toggleCursors(true); draw(); }

let uid = 0;
class Pane {
  constructor(sc, o) { this.sc = sc; this.id = sc.id + uid++; this.logic = !!o.logic; this.tr = (o.tr || []).map((t) => ({ ...t })); this.auto = true; this.axs = [];
    this.el = el(`<div class="pane${this.logic ? ' logic' : ''}"><div class="plabs" role="group" aria-label="Traces"></div><div class="cvw"><canvas class="b" aria-hidden="true"></canvas><canvas class="o" tabindex="0" role="img" aria-label="Waveform plot"></canvas></div></div>`); this.base = this.el.querySelector('.b'); this.ov = this.el.querySelector('.o'); this.labs = this.el.querySelector('.plabs'); this.wire(); }
  series() {
    const s = S.SIM; if (!s) return []; const B = s.B, out = [];
    this.tr.forEach((t) => { const o = { key: t.e, name: nameOf(t.e), col: W().c[(t.c || 1) - 1], w: 1.5 };
      if (t.e === MODEL) { if (S.ANA) out.push({ ...o, unit: 'V', col: W().ref, dash: [6, 4], w: 1.4, t: S.ANA.curve.t, y: S.ANA.curve.y, n: S.ANA.curve.n }); return; }
      if (LOGIC[t.e]) { if (s.kind === 'sw' || t.e.startsWith('L:vg')) out.push({ ...o, unit: '', k: LOGIC[t.e][1], t: B.t, y: B[LOGIC[t.e][1]], n: B.n }); return; }
      const r = trEval(t.e, s); if (r.y) out.push({ ...o, unit: r.u, t: B.t, y: r.y, n: B.n }); }); return out;
  }
  size() { const r = this.base.parentElement.getBoundingClientRect(), Wd = Math.max(160, Math.round(r.width)), H = Math.max(24, Math.round(r.height)), k = devicePixelRatio || 1; for (const c of [this.base, this.ov]) { const w = Math.round(Wd * k), h = Math.round(H * k); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } } Object.assign(this, { W: Wd, H, k, pw: Wd - LP - RP, ph: H - TP - BP }); }
  timeAxis(g) {
    const { x0, x1 } = VIEW, { pw, ph } = this, X = this.X, [sc, un] = tUnit(Math.max(x1 - x0, Math.abs(x1) * 0.2)), xs = niceStep(x1 - x0, Math.max(3, pw / 92)), xd = decPl(xs / sc), w = W(); g.font = '11px "IBM Plex Mono", monospace'; g.textBaseline = 'top'; g.lineWidth = 1; g.strokeStyle = w.grid; const g0 = Math.ceil(x0 / xs) * xs;
    g.beginPath(); for (let v = g0, i = 0; v <= x1 + xs * 1e-6 && i < 200; v += xs, i++) { const x = Math.round(X(v)) + 0.5; if (x < LP - 1 || x > LP + pw + 1) continue; g.moveTo(x, TP); g.lineTo(x, TP + ph); } g.stroke(); g.fillStyle = w.axis; g.textAlign = 'center';
    for (let v = g0, i = 0; v <= x1 + xs * 1e-6 && i < 200; v += xs, i++) { const x = X(v); if (x < LP - 1 || x > LP + pw + 1) continue; const q = Math.abs(v) < xs * 1e-6 ? 0 : v / sc, s = q.toFixed(xd) + ' ' + un, z = g.measureText(s).width / 2; g.fillText(s, Math.min(this.W - z - 1, Math.max(z + 1, x)), TP + ph + 5); }
  }
  stroke(g, s, d, Y, cols) { const X = this.X; g.strokeStyle = s.col; g.lineWidth = s.w; g.setLineDash(s.dash || []); g.lineJoin = 'round'; g.beginPath(); if (d.raw) for (let i = d.i0; i < d.i1; i++) { const x = X(s.t[i]), y = Y(s.y[i]); i === d.i0 ? g.moveTo(x, y) : g.lineTo(x, y); } else { let st = false; for (let c = 0; c < cols; c++) { if (d.fi[c] < 0) continue; const x = LP + c + 0.5, f = Y(s.y[d.fi[c]]); if (!st) { g.moveTo(x, f); st = true; } else g.lineTo(x, f); g.lineTo(x, Y(d.mn[c])); g.lineTo(x, Y(d.mx[c])); g.lineTo(x, Y(s.y[d.la[c]])); } } g.stroke(); g.setLineDash([]); }
  base_() {
    this.size(); const { W: Wd, H, k, pw, ph } = this, g = this.base.getContext('2d'), w = W(), M = S.MET; g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = w.bg; g.fillRect(0, 0, Wd, H); const ser = this.ser = this.series(), { x0, x1 } = VIEW, X = this.X = (v) => LP + (v - x0) / (x1 - x0) * pw; this.labels();
    const frame = () => { g.strokeStyle = w.frame; g.lineWidth = 1; g.strokeRect(LP + 0.5, TP + 0.5, pw - 1, ph - 1); };
    if (!S.SIM || !ser.length || ser[0].n < 2) { if (S.SIM) { this.timeAxis(g); frame(); } else this.X = null; g.fillStyle = w.axis; g.font = '12px "IBM Plex Sans", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(!S.SIM ? 'Run the simulation to plot this pane.' : this.tr.length ? 'These signals exist in the switching model only.' : this.sc.id === 'transient' ? 'Click a wire in the schematic to plot its voltage. Shift-click plots its current.' : 'Choose signals in the list.', LP + 12, TP + ph / 2, pw - 20); this.axs = []; return; }
    const cols = Math.max(1, Math.floor(pw)); this.timeAxis(g); if (this.logic) { this.lanes(g, ser, cols); frame(); return; }
    const dec = ser.map((s) => decim(s, x0, x1, cols)), units = []; ser.forEach((s) => { if (!units.includes(s.unit)) units.push(s.unit); }); units.sort((a, b) => (a === 'V' ? 0 : 1) - (b === 'V' ? 0 : 1)); const old = this.axs || []; let N = 0;
    this.axs = units.map((u, j) => { const o = old.find((a) => a.u === u); if (!this.auto && o) return { ...o, man: true }; let lo = Infinity, hi = -Infinity; dec.forEach((d, q) => { if (ser[q].unit === u) { if (d.lo < lo) lo = d.lo; if (d.hi > hi) hi = d.hi; } }); if (!Number.isFinite(lo)) { lo = 0; hi = 1; } const a = niceAxis(lo, hi, Math.max(3, ph / 34), j ? N : 0); if (!j) N = a.N; return { u, ...a }; });
    this.axs.forEach((a) => { a.Y = (v) => TP + (a.y1 - v) / (a.y1 - a.y0) * ph; }); g.textBaseline = 'middle'; g.font = '11px "IBM Plex Mono", monospace';
    this.axs.slice(0, 2).forEach((a, j) => {
      const [sc, un] = yUnit(Math.max(Math.abs(a.y0), Math.abs(a.y1))), st = a.man || !a.st ? niceStep(a.y1 - a.y0, Math.max(3, ph / 34)) : a.st, dp = decPl(st / sc), g0 = Math.ceil(a.y0 / st - 1e-6) * st;
      if (!j) { g.strokeStyle = w.grid; g.beginPath(); for (let v = g0, i = 0; v <= a.y1 + st * 1e-6 && i < 200; v += st, i++) { const y = Math.round(a.Y(v)) + 0.5; g.moveTo(LP, y); g.lineTo(LP + pw, y); } g.stroke(); if (a.y0 < 0 && a.y1 > 0) { g.strokeStyle = w.zero; g.beginPath(); const y = Math.round(a.Y(0)) + 0.5; g.moveTo(LP, y); g.lineTo(LP + pw, y); g.stroke(); } }
      g.textAlign = j ? 'left' : 'right'; g.fillStyle = w.axis; for (let v = g0, i = 0; v <= a.y1 + st * 1e-6 && i < 200; v += st, i++) { const y = a.Y(v); g.fillText((Math.abs(v) < st * 1e-6 ? 0 : v / sc).toFixed(dp) + ' ' + un + a.u, j ? LP + pw + 5 : LP - 5, Math.min(TP + ph - 1, Math.max(TP + 5, y))); }
    });
    g.save(); g.beginPath(); g.rect(LP, TP, pw, ph); g.clip(); const vi = ser.findIndex((s) => s.key === 'V(out)'), av = this.axs.find((a) => a.u === 'V'), sm = PREF.marks && this.sc.id === 'waves' && vi >= 0 && av && M && M.valid && S.SIM.done, Y0 = av && av.Y;
    if (sm) { const yh = Y0(M.hi), yl = Y0(M.lo); g.fillStyle = w.band; g.fillRect(LP, yh, pw, yl - yh); g.strokeStyle = w.cur; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(LP, Y0(M.vss)); g.lineTo(LP + pw, Y0(M.vss)); g.stroke(); g.setLineDash([]); }
    if (av && ser.some((s) => s.key === 'V(b)' || s.key === 'V(vin,b)') && S.SIM.kind === 'sw') { const y = Y0(S.SIM.P.vdsmax); if (y > TP && y < TP + ph) { g.strokeStyle = T.bad; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(LP, y); g.lineTo(LP + pw, y); g.stroke(); g.setLineDash([]); g.fillStyle = T.bad; g.textAlign = 'right'; g.textBaseline = 'bottom'; g.font = '11px "IBM Plex Sans", sans-serif'; g.fillText('rating', LP + pw - 5, y - 2); } }
    for (let q = ser.length - 1; q >= 0; q--) this.stroke(g, ser[q], dec[q], this.ax(ser[q]).Y, cols);
    if (sm) { if (Number.isFinite(M.ts) && M.ts > 0) { const x = X(M.ts); g.strokeStyle = T.good; g.lineWidth = 1.2; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, TP); g.lineTo(x, TP + ph); g.stroke(); g.setLineDash([]); } g.fillStyle = ser[vi].col; g.beginPath(); g.arc(X(M.tpk), Y0(M.pk), 4.5, 0, 7); g.fill(); g.strokeStyle = w.bg; g.lineWidth = 2; g.stroke(); } g.restore();
    if (sm && ph > 60) {
      const bg = w.label, fg = w.bg, yv = Y0(M.vss); if (yv > TP + 18 && yv < TP + ph - 4) tag(g, LP + pw - 4, yv - 19, `Steady ${si(M.vss, 'V')}`, bg, fg, true); const px = X(M.tpk), py = Y0(M.pk); g.font = '600 10.5px "IBM Plex Mono", monospace';
      if (px > LP && px < LP + pw && py > TP - 2 && py < TP + ph) { const s = `Peak ${si(M.pk, 'V')} at ${fT(M.tpk)}`, r = px + 20 + g.measureText(s).width < LP + pw; tag(g, r ? px + 8 : px - 8, Math.max(TP + 1, py - 8), s, bg, fg, !r); } if (Number.isFinite(M.ts) && M.ts > 0) { const x = X(M.ts); if (x > LP && x < LP + pw) { const s = `Settled ${fT(M.ts)}`, r = x + 16 + g.measureText(s).width < LP + pw; tag(g, r ? x + 5 : x - 5, TP + ph - 20, s, bg, fg, !r); } }
    } frame();
  }
  ax(s) { return this.axs.find((a) => a.u === s.unit) || this.axs[0]; }
  lanes(g, ser, cols) {
    const { pw, ph } = this, lh = ph / ser.length, w = W(); this.axs = []; this.ln = ser.map((s, i) => ({ k: s.key, hi: TP + i * lh + Math.min(5, lh * 0.2), lo: TP + (i + 1) * lh - Math.min(5, lh * 0.2) })); g.save(); g.beginPath(); g.rect(LP, TP, pw, ph); g.clip();
    ser.forEach((s, i) => { const l = this.ln[i], m = s.k.startsWith('vg') ? S.SIM.P.vgs || 1 : 1; g.strokeStyle = w.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(LP, Math.round(TP + (i + 1) * lh) + 0.5); g.lineTo(LP + pw, Math.round(TP + (i + 1) * lh) + 0.5); g.stroke(); this.stroke(g, s, decim(s, VIEW.x0, VIEW.x1, cols), (v) => (v / m > 0.5 ? l.hi : l.lo), cols); }); g.restore();
    g.font = '10px "IBM Plex Sans", sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = w.axis; ser.forEach((s, i) => { const l = this.ln[i]; g.fillText(s.name.replace(' conducts', ' on').replace('Commutation', 'Commut.').replace(' interval', ''), LP - 6, (l.hi + l.lo) / 2, LP - 8); });
  }
  yOf(s, v) { if (this.logic) { const l = this.ln && this.ln.find((x) => x.k === s.key); if (!l) return NaN; return v / (s.k.startsWith('vg') ? S.SIM.P.vgs || 1 : 1) > 0.5 ? l.hi : l.lo; } const a = this.ax(s); return a ? a.Y(v) : NaN; }
  over() {
    if (!this.W) return; const g = this.ov.getContext('2d'), w = W(); g.setTransform(this.k, 0, 0, this.k, 0, 0); g.clearRect(0, 0, this.W, this.H); if (!S.SIM || !this.X) return; const { X, pw, ph } = this, at = curSer(); g.save(); g.beginPath(); g.rect(LP, TP, pw, ph); g.clip();
    if (HOV && !HOV.drag) { const x = Math.round(X(HOV.t)) + 0.5; g.strokeStyle = w.ref; g.globalAlpha = 0.6; g.lineWidth = 1; g.beginPath(); g.moveTo(x, TP); g.lineTo(x, TP + ph); g.stroke(); g.globalAlpha = 1; for (const s of this.ser || []) { if (this.logic) break; const y = this.yOf(s, valAt(s, HOV.t)); if (Number.isFinite(y)) { g.fillStyle = s.col; g.beginPath(); g.arc(X(HOV.t), y, 3, 0, 7); g.fill(); } } }
    if (CUR.show) for (const [t, lab, c, d] of [[CUR.t1, '1', w.cur, []], [CUR.t2, '2', w.cur2, [5, 3]]]) { if (t == null) continue; const x = X(t); if (x < LP - 1 || x > LP + pw + 1) continue; g.strokeStyle = c; g.lineWidth = 1.2; g.setLineDash(d); g.beginPath(); g.moveTo(x, TP); g.lineTo(x, TP + ph); g.stroke(); if (at && at.p === this) { const y = this.yOf(at.s, valAt(at.s, t)); if (Number.isFinite(y)) { g.beginPath(); g.moveTo(LP, y); g.lineTo(LP + pw, y); g.stroke(); } } g.setLineDash([]); for (const s of this.ser || []) { const y = this.yOf(s, valAt(s, t)); if (!Number.isFinite(y)) continue; g.fillStyle = w.bg; g.strokeStyle = s.col; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill(); g.stroke(); } tag(g, x + 3, TP + 2, lab, c, w.bg); }
    if (BOX && (BOX.p === this || !BOX.y)) { const a = X(BOX.t0), b = X(BOX.t1), ya = BOX.y && !this.logic ? BOX.y[0] : TP, yb = BOX.y && !this.logic ? BOX.y[1] : TP + ph; g.strokeStyle = w.cur; g.lineWidth = 1; g.setLineDash([4, 3]); g.fillStyle = w.band; g.fillRect(Math.min(a, b), Math.min(ya, yb), Math.abs(b - a), Math.abs(yb - ya)); g.strokeRect(Math.min(a, b), Math.min(ya, yb), Math.abs(b - a), Math.abs(yb - ya)); g.setLineDash([]); } g.restore();
  }
  labels() {
    const at = CUR.show ? curSer() : null, on_ = new Set((this.ser || []).map((s) => s.key)); if (this.logic) { this.labs.hidden = true; return; }
    put(this.labs, this.tr.map((t) => `<span class="${on_.has(t.e) ? '' : 'off'}${at && at.p === this && at.s.key === t.e ? ' cur' : ''}"><button class="tn" data-tl="${esc(t.e)}" data-tip="${esc(NAME.get(t.e) || 'Trace')}. Click: attach the cursors. Ctrl-click: average and RMS. Right-click: more."><i style="background:${t.e === MODEL ? W().ref : W().c[(t.c || 1) - 1]}"></i>${esc(nameOf(t.e))}</button><button class="tx" data-tx="${esc(t.e)}" aria-label="Remove ${esc(nameOf(t.e))}">×</button></span>`).join('')); this.el.classList.toggle('act', this.sc.panes.filter((p) => !p.logic).length > 1 && this.sc.act === this);
  }
  zoomY(a, b) { this.axs.forEach((x) => { const v = (y) => x.y1 - (y - TP) / this.ph * (x.y1 - x.y0), hi = v(a), lo = v(b); x.y0 = lo; x.y1 = hi; x.st = 0; }); this.auto = false; }
  wire() {
    const ov = this.ov, ptr = new Map(); let drag = null, pinch = null; const p = this, pos = (e) => { const r = ov.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }, tAt = (x) => VIEW.x0 + (x - LP) / p.pw * (VIEW.x1 - VIEW.x0), cl = (t) => Math.max(0, Math.min(S.SIM.B.t[S.SIM.B.n - 1], t));
    const near = (x) => { if (CUR.show) for (const k of ['t1', 't2']) if (CUR[k] != null && Math.abs(p.X(CUR[k]) - x) < 5) return k; return null; }, zone = (q) => (q.x < LP ? 'y' : q.y > TP + p.ph ? 'x' : q.x > LP + p.pw ? 'y' : 'in');
    ov.addEventListener('contextmenu', (e) => e.preventDefault());
    ov.addEventListener('pointerdown', (e) => {
      if (!S.SIM || !p.X) return; p.sc.setActive(p); const q = pos(e); ptr.set(e.pointerId, q); try { ov.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ }
      if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = { d: Math.max(20, Math.abs(a.x - b.x)), x0: VIEW.x0, x1: VIEW.x1, t: tAt((a.x + b.x) / 2) }; drag = null; BOX = null; push(); return; } if (e.button > 2) return;
      const z = zone(q), c = e.button === 0 && z === 'in' && !e.shiftKey ? near(q.x) : null; drag = { kind: c ? 'cur' : z !== 'in' ? 'pan' + z : e.button || PREF.tool === 'pan' || e.pointerType === 'touch' ? 'pan' : 'box', c, q0: q, btn: e.button, shift: e.shiftKey, x0: VIEW.x0, x1: VIEW.x1, ax: p.axs.map((a) => [a.y0, a.y1]), moved: false };
    });
    ov.addEventListener('pointermove', (e) => {
      const q = pos(e); if (ptr.has(e.pointerId)) ptr.set(e.pointerId, q); if (pinch && ptr.size === 2) { const [a, b] = [...ptr.values()], f = pinch.d / Math.max(20, Math.abs(a.x - b.x)), m = ((a.x + b.x) / 2 - LP) / p.pw, sp = (pinch.x1 - pinch.x0) * f; setView(pinch.t - m * sp, pinch.t + (1 - m) * sp); return; }
      if (!drag) { if (S.SIM && p.X && zone(q) === 'in') { HOV = { p, t: tAt(q.x), y: q.y }; ov.style.cursor = near(q.x) ? 'ew-resize' : PREF.tool === 'pan' ? 'grab' : 'crosshair'; } else { HOV = null; ov.style.cursor = p.X ? (zone(q) === 'x' ? 'ew-resize' : 'ns-resize') : 'default'; } over(); return; }
      const dx = q.x - drag.q0.x, dy = q.y - drag.q0.y; if (!drag.moved) { if (Math.hypot(dx, dy) <= 3) return; drag.moved = true; HOV = null; if (drag.kind.startsWith('pan')) push(); } if (drag.kind === 'cur') { CUR[drag.c] = cl(tAt(q.x)); over(); emit('cursor'); return; }
      if (drag.kind === 'box') { const xb = Math.max(LP, Math.min(LP + p.pw, q.x)), yb = Math.max(TP, Math.min(TP + p.ph, q.y)), tall = Math.abs(yb - drag.q0.y) >= 10, wide = Math.abs(xb - drag.q0.x) >= 6; BOX = { p, t0: wide ? tAt(drag.q0.x) : VIEW.x0, t1: wide ? tAt(xb) : VIEW.x1, wide, y: tall && !p.logic ? [drag.q0.y, yb] : null }; over(); return; }
      ov.style.cursor = 'grabbing'; if (drag.kind !== 'pany') { const sh = -dx / p.pw * (drag.x1 - drag.x0); if (drag.kind === 'panx' || Math.abs(dx) > 2) setView(drag.x0 + sh, drag.x1 + sh); }
      if (drag.kind !== 'panx' && !p.logic && (drag.kind === 'pany' || Math.abs(dy) > 14 || !p.auto)) { p.auto = false; p.axs.forEach((a, i) => { const o = drag.ax[i]; if (!o) return; const s = dy / p.ph * (o[1] - o[0]); a.y0 = o[0] + s; a.y1 = o[1] + s; a.st = 0; }); draw([p]); }
    });
    const end = (e) => {
      ptr.delete(e.pointerId); if (pinch) { if (!ptr.size) pinch = null; return; } if (!drag) return; const q = pos(e), d = drag; drag = null; ov.style.cursor = 'crosshair';
      if (d.kind === 'box' && d.moved) { const b = BOX; BOX = null; if (b) { push(); if (b.y) p.zoomY(Math.min(...b.y), Math.max(...b.y)); if (b.wide) setView(Math.min(b.t0, b.t1), Math.max(b.t0, b.t1)); else draw(); } over(); return; }
      if (!d.moved && d.btn === 0 && zone(q) === 'in') { const t = cl(tAt(q.x)); if (d.shift || e.shiftKey) CUR.t2 = t; else CUR.t1 = t; if (d.shift || e.shiftKey) CUR.show = true; const B = S.SIM.B; if (!(d.shift || e.shiftKey)) emit('phase', { md: B.md[Math.min(B.n - 1, lb(B.t, B.n, t))], t }); over(); emit('cursor'); refresh(); }
      if (!d.moved && d.btn === 2) p.sc.paneMenu(p, e);
    };
    ov.addEventListener('pointerup', end); ov.addEventListener('pointercancel', (e) => { ptr.delete(e.pointerId); drag = pinch = BOX = null; over(); }); ov.addEventListener('pointerleave', () => { if (!drag) { HOV = null; over(); } });
    ov.addEventListener('wheel', (e) => {
      if (!S.SIM || !p.X) return; e.preventDefault(); const q = pos(e), f = e.deltaY > 0 ? 1.25 : 0.8; push(true); if (e.shiftKey) { const s = (VIEW.x1 - VIEW.x0) * 0.1 * Math.sign(e.deltaY || e.deltaX); setView(VIEW.x0 + s, VIEW.x1 + s); return; }
      if ((e.ctrlKey || e.altKey || zone(q) === 'y') && !p.logic) { const m = Math.max(0, Math.min(1, (q.y - TP) / p.ph)); p.axs.forEach((a) => { const c = a.y1 - m * (a.y1 - a.y0); a.y0 = c - (c - a.y0) * f; a.y1 = c + (a.y1 - c) * f; a.st = 0; }); p.auto = false; draw([p]); return; } const m = Math.max(0, Math.min(1, (q.x - LP) / p.pw)), c = VIEW.x0 + m * (VIEW.x1 - VIEW.x0); setView(c - (c - VIEW.x0) * f, c + (VIEW.x1 - c) * f);
    }, { passive: false });
    ov.addEventListener('dblclick', () => { push(); fitAll(); });
    ov.addEventListener('keydown', (e) => { if (!S.SIM || e.ctrlKey || e.metaKey) return; const s = VIEW.x1 - VIEW.x0, k = e.key; let h = true; if (k === 'Escape' && BOX) { BOX = null; drag = null; over(); } else if (k === 'ArrowLeft') setView(VIEW.x0 - s * 0.1, VIEW.x1 - s * 0.1); else if (k === 'ArrowRight') setView(VIEW.x0 + s * 0.1, VIEW.x1 + s * 0.1); else if (k === '+' || k === '=') zoomBy(0.8); else if (k === '-') zoomBy(1.25); else if (k === '0') { push(); fitAll(); } else if (k === 'Backspace') zoomBack(); else h = false; if (h) { e.preventDefault(); e.stopPropagation(); } });
    this.labs.addEventListener('click', (e) => { const x = e.target.closest('[data-tx]'); if (x) { p.sc.remove(p, x.dataset.tx); return; } const b = e.target.closest('[data-tl]'); p.sc.setActive(p); if (!b) return; if (e.ctrlKey || e.metaKey) p.sc.stats(p, b.dataset.tl); else attach(p, b.dataset.tl); });
    this.labs.addEventListener('contextmenu', (e) => { const b = e.target.closest('[data-tl]'); if (!b) return; e.preventDefault(); p.sc.traceMenu(p, b.dataset.tl, e); });
  }
}

export class Scope {
  constructor(id, host, defs) {
    this.id = id; this.vis = false; this.panes = []; this.host = host; const list = id === 'waves'; host.innerHTML = `<div class="scope">${list ? '<div class="chs" role="group" aria-label="Signals"></div>' : ''}<div class="panes"></div></div><div class="wst"></div>`; this.box = host.querySelector('.panes'); this.st = host.querySelector('.wst'); this.chs = host.querySelector('.chs');
    const sv = store.get('scope-' + id, null); const ok = Array.isArray(sv) && sv.length ? sv : defs; ok.slice(0, 6).forEach((d) => this.add(d, true)); this.act = this.panes.find((p) => !p.logic) || this.panes[0]; SCOPES.push(this); this.paint();
    new ResizeObserver(() => { if (this.vis) draw(this.panes); }).observe(this.box);
    if (list) { this.chs.addEventListener('click', (e) => { const b = e.target.closest('[data-e]'); if (b) this.toggle(b.dataset.e); }); this.list(); }
    this.box.addEventListener('click', (e) => { if (e.target.closest('[data-x]')) e.target.closest('.float').remove(), (CUR.show = this.rd && !this.rd.isConnected ? false : CUR.show), over(), refresh(); });
  }
  paint() { const w = W(); this.box.style.setProperty('--w-bg', w.bg); this.box.style.setProperty('--w-fg', w.label); this.panes.forEach((p) => { p.labs.__h = null; }); if (this.chs) this.list(); }
  add(d, silent) { const p = new Pane(this, d); this.panes.push(p); this.box.appendChild(p.el); if (!silent) { this.act = p; this.changed(); } return p; }
  save() { store.set('scope-' + this.id, this.dump()); emit('waves-changed'); }
  dump() { return this.panes.map((p) => ({ ...(p.logic ? { logic: true } : {}), tr: p.tr.map((t) => ({ e: t.e, c: t.c })) })); }
  load(a) { if (!Array.isArray(a) || !a.length) return; this.panes.forEach((p) => p.el.remove()); this.panes = []; a.slice(0, 6).forEach((d) => this.add({ logic: !!d.logic, tr: (Array.isArray(d.tr) ? d.tr : []).filter((t) => t && typeof t.e === 'string' && valid(t.e)).slice(0, 8).map((t, i) => ({ e: t.e, c: 1 + ((t.c || i + 1) - 1 + 8) % 8 })) }, true)); this.act = this.panes.find((p) => !p.logic) || this.panes[0]; this.save(); this.list(); draw(); }
  changed() { this.save(); this.list(); draw(); }
  setActive(p) { if (this.act === p || p.logic) return; this.act = p; this.panes.forEach((q) => q.labels()); }
  find(e) { return this.panes.find((p) => p.tr.some((t) => t.e === e)); }
  remove(p, e) { p.tr = p.tr.filter((t) => t.e !== e); p.auto = true; this.last = null; if (!p.tr.length && !p.logic && this.panes.filter((q) => !q.logic).length > 1) { this.panes.splice(this.panes.indexOf(p), 1); p.el.remove(); this.act = this.panes.find((q) => !q.logic); } this.changed(); }
  put(p, e) { if (p.tr.length >= 8) { toast('A pane holds up to eight traces. Remove one, or open a new pane.'); return false; } let c = 1; while (p.tr.some((t) => t.c === c && t.e !== MODEL) && c < 8) c++; p.tr.push({ e, c }); p.auto = true; return true; }
  toggle(e) { const p = this.find(e); if (p) { this.remove(p, e); return; } const logic = !!LOGIC[e]; let q; if (logic) q = this.panes.find((x) => x.logic) || this.add({ logic: true }, true); else { const u = e === MODEL ? 'V' : e[0] === 'I' ? 'A' : 'V', has = (x) => x.tr.some((t) => (t.e === MODEL ? 'V' : t.e[0] === 'I' ? 'A' : 'V') === u); q = this.act && !this.act.logic && (has(this.act) || !this.act.tr.length) ? this.act : this.panes.find((x) => !x.logic && has(x)) || this.panes.find((x) => !x.logic && !x.tr.length); if (!q) { q = this.add({}, true); const lg = this.panes.find((x) => x.logic); if (lg) { this.box.insertBefore(q.el, lg.el); this.panes.splice(this.panes.indexOf(q), 1); this.panes.splice(this.panes.indexOf(lg), 0, q); } } } if (this.put(q, e)) this.changed(); }
  /* from the schematic: a second click on the same place leaves only that trace, as in LTspice */
  probe(e, click) {
    let p = this.act && !this.act.logic ? this.act : this.panes[0]; const has = this.find(e); let m;
    if (click && this.last === e && has) { const more = has.tr.length > 1; has.tr = has.tr.filter((t) => t.e === e); has.auto = true; m = more ? `${e} shown on its own.` : `${e} is plotted.`; } else if (has) { this.act = has; m = `${e} is already plotted. Click again to show only this trace.`; } else { const u = S.SIM ? trEval(e, S.SIM).u : '', us = new Set(p.tr.map((t) => trEval(t.e, S.SIM).u)); if ((us.size >= 2 && !us.has(u)) || p.tr.length >= 8) p = this.panes.length < 4 ? this.add({}, true) : p; this.act = p; if (!this.put(p, e)) return ''; m = `${e} plotted.`; } this.last = click ? e : null; this.changed(); return m;
  }
  list() { if (!this.chs) return; const av = S.SIM && S.SIM.kind === 'avg', gd = S.SIM && S.SIM.gs; put(this.chs, CHANNELS.map(([h, L]) => `<h5>${h}</h5>${L.map(([e, n]) => { const p = this.find(e), t = p && p.tr.find((x) => x.e === e), no = av ? !(trEval(e, S.SIM).y || e === MODEL || e.startsWith('L:vg')) : e === 'V(vb,b)' && S.SIM && !gd; return `<button class="sg" data-e="${esc(e)}" aria-pressed="${!!p}" ${no ? 'disabled' : ''} data-tip="${LOGIC[e] ? n : esc(e)}${no ? (av ? '. Exists in the switching model only' : '. Needs a gate driver') : ''}"><span class="sw0" style="${t ? `background:${e === MODEL ? W().ref : W().c[t.c - 1]}` : ''}"></span><span class="nm">${n}</span></button>`; }).join('')}`).join('') + '<div style="padding:10px 10px 0"><button class="btn sm" data-cmd="wave.add">Add expression…</button></div>'); }
  readout() {
    const h = HOV && !HOV.drag && HOV.p.sc === this ? HOV : null; let t, v = false; if (BOX && BOX.p.sc === this) { const dt = Math.abs(BOX.t1 - BOX.t0), a = BOX.p.axs[0]; t = `Δt = ${fT(dt)} (${dt ? si(1 / dt, 'Hz', 4) : '—'})${BOX.y && a ? `   Δy = ${si(Math.abs(BOX.y[1] - BOX.y[0]) / BOX.p.ph * (a.y1 - a.y0), a.u, 4)}` : ''}   release to zoom, Esc cancels`; v = true; }
    else if (h && S.SIM) { t = `t = ${fT(h.t)}   ${(h.p.ser || []).slice(0, 7).map((s) => (h.p.logic ? `${s.name}: ${valAt(s, h.t) > 0.5 ? 1 : 0}` : `${s.name} = ${si(valAt(s, h.t), s.unit, 4)}`)).join('   ')}`; v = true; } else t = touch.matches ? 'Drag moves, pinch zooms time, tap sets cursor 1, double-tap fits.' : 'Drag a box to zoom. Scroll zooms time, Ctrl + scroll amplitude, Shift + scroll moves. Drag an axis to pan. Click sets cursor 1, Shift-click cursor 2.'; if (this.st.textContent !== t) this.st.textContent = t; this.st.classList.toggle('v', v); this.cursors();
  }
  cursors() {
    const at = CUR.show && S.SIM ? curSer() : null; if (!at || at.p.sc !== this) { if (this.rd) { this.rd.remove(); this.rd = null; } return; } if (!this.rd || !this.rd.isConnected) { this.rd = el('<div class="float" style="right:22px;top:30px"></div>'); this.box.appendChild(this.rd); movable(this.rd, this.box); }
    const { t1, t2 } = CUR, v = (t) => (t != null ? valAt(at.s, t) : NaN), u = at.s.unit, a = v(t1), b = v(t2), has = t1 != null && t2 != null, dt = has ? t2 - t1 : NaN;
    put(this.rd, `<div class="fh"><i style="width:13px;height:3px;background:${at.s.col}"></i><b>${esc(at.s.name)}</b><button class="x" data-x aria-label="Close">×</button></div><table><tr><th></th><th>Time</th><th>Value</th></tr><tr><th>Cursor 1</th><td>${t1 != null ? fT(t1) : 'click'}</td><td>${si(a, u)}</td></tr><tr><th>Cursor 2</th><td>${t2 != null ? fT(t2) : 'Shift-click'}</td><td>${si(b, u)}</td></tr><tr><th>Difference</th><td>${has ? si(dt, 's', 5) : '—'}</td><td>${has ? si(b - a, u) : '—'}</td></tr><tr><th>1/Δt, slope</th><td>${has && dt ? si(1 / Math.abs(dt), 'Hz') : '—'}</td><td>${has && dt ? si((b - a) / dt, u ? u + '/s' : '1/s') : '—'}</td></tr></table>`);
  }
  stats(p, key) { const s = (p.ser || []).find((q) => q.key === key); if (!s) return; const a = Math.max(0, VIEW.x0), b = Math.min(s.t[s.n - 1], VIEW.x1), r = statOf(s, a, b); if (this.sb) this.sb.remove(); this.sb = el(`<div class="float" style="left:76px;top:34px"><div class="fh"><i style="width:13px;height:3px;background:${s.col}"></i><b>${esc(s.name)}</b><button class="x" data-x aria-label="Close">×</button></div><table>${[['Interval', `${fT(a)} to ${fT(b)}`], ['Average', si(r.avg, s.unit, 5)], ['RMS', si(r.rms, s.unit, 5)], ['Minimum', si(r.mn, s.unit, 5)], ['Maximum', si(r.mx, s.unit, 5)], ['Peak-to-peak', si(r.mx - r.mn, s.unit, 5)], ...(s.unit === 'W' ? [['Energy', si(r.avg * (b - a), 'J', 5)]] : [])].map(([x, y]) => `<tr><th>${x}</th><td>${y}</td></tr>`).join('')}</table></div>`); this.box.appendChild(this.sb); movable(this.sb, this.box); }
  traceMenu(p, key, e) { const t = p.tr.find((q) => q.e === key); menuAt([{ head: esc(nameOf(key)) }, { label: 'Attach cursors', run: () => attach(p, key) }, { label: 'Average and RMS over the visible time', run: () => this.stats(p, key) }, '-', { label: 'Next colour', enabled: key !== MODEL, run: () => { t.c = t.c % 8 + 1; this.changed(); } }, { label: 'Show only this trace', enabled: p.tr.length > 1, run: () => { p.tr = [t]; p.auto = true; this.changed(); } }, { label: 'Move to a new pane', enabled: p.tr.length > 1 && this.panes.length < 6, run: () => { p.tr = p.tr.filter((q) => q !== t); p.auto = true; this.add({ tr: [t] }); } }, { label: 'Remove', run: () => this.remove(p, key) }], e.clientX, e.clientY); }
  paneMenu(p, e) { menuAt([{ label: 'Fit everything', run: () => { push(); fitAll(); } }, { label: 'Zoom back', run: zoomBack }, { label: 'Fit amplitude', run: () => { p.auto = true; draw([p]); } }, '-', ['wave.add'], { label: 'Add pane', enabled: this.panes.length < 6, run: () => this.add({}) }, { label: 'Close this pane', enabled: this.panes.filter((q) => !q.logic).length > 1 || p.logic, run: () => { this.panes.splice(this.panes.indexOf(p), 1); p.el.remove(); this.act = this.panes.find((q) => !q.logic); this.changed(); } }], e.clientX, e.clientY); }
  show() { this.vis = true; this.list(); draw(this.panes); } hide() { this.vis = false; }
}
function movable(n, box) { n.addEventListener('pointerdown', (e) => { if (!e.target.closest('.fh') || e.target.closest('button')) return; const r = n.getBoundingClientRect(), b = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; n.setPointerCapture(e.pointerId); const mv = (ev) => { n.style.right = 'auto'; n.style.left = Math.max(0, Math.min(b.width - r.width, ev.clientX - b.left - dx)) + 'px'; n.style.top = Math.max(0, Math.min(b.height - 30, ev.clientY - b.top - dy)) + 'px'; }; const up = () => { n.removeEventListener('pointermove', mv); n.removeEventListener('pointerup', up); }; n.addEventListener('pointermove', mv); n.addEventListener('pointerup', up); }); }
export function valid(e) { if (e === MODEL || LOGIC[e]) return true; try { return !!parseEx(e); } catch (x) { return false; } }
export const scope = (id) => SCOPES.find((s) => s.id === id);
export const activeScope = () => (scope('waves') && scope('waves').vis && !(scope('transient') && scope('transient').vis && scope('transient').box.contains(document.activeElement)) ? scope('waves') : scope('transient').vis ? scope('transient') : scope('waves'));

/* plot an expression in the Transient panel and make sure it is visible */
export function plot(e, click) {
  const s = S.SIM; if (!s || !s.done || S.RUN) { log('warn', 'Run the simulation first, then click a wire to plot it.'); return; } const r = trEval(e, s); if (r.err) { log('warn', `Cannot plot that: ${esc(r.err)}.`); return; }
  if (!r.y) { log('warn', s.kind === 'sw' ? `${esc(e)} needs a gate driver. Choose one under Components.` : `${esc(e)} does not exist in the averaged model. Choose the switching model to plot it.`); return; } if (!dock.visible('transient')) dock.show('transient'); const m = scope('transient').probe(e, click); if (m) log('info', esc(m));
}
export async function addExpression() {
  const sc = activeScope(); const nets = Object.keys(NETS).map((n) => `V(${n})`), br = Object.values(BRANCH).map((b) => `I(${b[0]})`);
  const r = await dialog({ title: 'Add an expression', body: `<p class="lead">Nets, branch currents, numbers and + − × ÷, for example <span class="num">V(b,a)*I(Lk)</span> for the primary power.</p><input type="text" id="exq" style="width:100%;height:30px;font-family:var(--mono)" value="V(out)*I(R1)" spellcheck="false" list="exl"><datalist id="exl">${[...nets, ...br].map((x) => `<option value="${x}">`).join('')}</datalist><p class="fail" id="exe" style="min-height:18px;margin:6px 0"></p><h4>Nets</h4><div class="act" style="margin-top:0;gap:5px">${Object.entries(NETS).map(([k, v]) => `<button class="btn sm" data-ins="V(${k})" data-tip="${esc(v[0])}">V(${k})</button>`).join('')}</div><h4>Currents</h4><div class="act" style="margin-top:0;gap:5px">${Object.values(BRANCH).map((v) => `<button class="btn sm" data-ins="I(${v[0]})" data-tip="${esc(v[1])}">I(${v[0]})</button>`).join('')}</div>`,
    onOpen: (v) => { const i = v.querySelector('#exq'); i.select(); v.querySelector('.db').addEventListener('click', (e) => { const b = e.target.closest('[data-ins]'); if (!b) return; const a = i.selectionStart, z = i.selectionEnd; i.setRangeText(b.dataset.ins, a, z, 'end'); i.focus(); }); },
    buttons: [{ l: 'Cancel', v: null }, { l: 'Add', pri: true, v: (v) => { const q = canonEx(v.querySelector('#exq').value); try { if (!q) throw new Error('type an expression'); parseEx(q); } catch (e) { v.querySelector('#exe').textContent = `Not understood: ${e.message}.`; return undefined; } return q; } }] });
  if (!r) return; if (sc.id === 'transient') plot(r); else { const t = S.SIM ? trEval(r, S.SIM) : null; const u = t ? t.u : ''; let p = sc.panes.find((x) => !x.logic && x.tr.some((q) => trEval(q.e, S.SIM).u === u)); if (!p) p = sc.add({}, true); if (!sc.find(r) && sc.put(p, r)) sc.changed(); }
}

/* ---------- export ---------- */
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`; };
const q_ = (s) => (/[",\r\n]/.test(String(s)) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s));
async function csv(cols, name) {
  const B = S.SIM.B, n = B.n, e = B.t[n - 1], a = Math.max(0, Math.min(VIEW.x0, e)), b = Math.max(a, Math.min(VIEW.x1, e)); let i0 = lb(B.t, n, a); if (i0 > 0) i0--; const i1 = Math.min(n, lb(B.t, n, b) + 1), out = [['time (s)', ...cols.map((c) => c.h)].map(q_).join(',')];
  for (let i = i0; i < i1; i++) { let r = (+B.t[i]).toPrecision(10); for (const c of cols) r += ',' + (+c.y[i]).toPrecision(7); out.push(r); } const res = await platform.saveText({ defaultName: `${name} ${stamp()}.csv`, filters: [{ name: 'CSV (comma separated)', extensions: ['csv'] }], text: out.join('\r\n') + '\r\n' }); if (res && res.path) toast(`Saved ${(i1 - i0).toLocaleString()} rows and ${cols.length + 1} columns (${fT(a)} to ${fT(b)}). ${savedTo(res)}`);
}
export async function exportTraces() { const s = S.SIM; if (!s || !s.done) { toast('Run the simulation first.'); return; } const ex = [...new Set(allPanes().flatMap((p) => p.tr.map((t) => t.e)).filter((e) => e !== MODEL && !LOGIC[e]))]; const cols = (ex.length ? ex : ['V(out)', 'I(L1)']).map((e) => { const r = trEval(e, s); return r.y ? { h: e + (r.u ? ` (${r.u})` : ''), y: r.y } : null; }).filter(Boolean); if (!cols.length) { toast('None of these traces exist in the averaged model.'); return; } await csv(cols, 'waveforms'); }
const CHU = { vo: 'V', iL: 'A', ip: 'A', im: 'A', vp: 'V', vx: 'V', vds1: 'V', vds2: 'V', iq1: 'A', iq2: 'A', id1: 'A', id2: 'A', vrect: 'V', vL: 'V', ic: 'A', ir: 'A', vd1: 'V', vd2: 'V', vg1: 'V', vg2: 'V', vbs: 'V', vm: 'V' }, AVG = ['vo', 'iL', 'ic', 'ir', 'vrect', 'vL', 'iq1', 'vg1', 'vg2'];
export async function exportChannels() { const s = S.SIM; if (!s || !s.done) { toast('Run the simulation first.'); return; } await csv(Object.keys(s.B).filter((k) => k !== 't' && s.B[k] && s.B[k].length && (s.kind === 'sw' ? (k !== 'vbs' && k !== 'vm') || !!s.gs : AVG.includes(k))).map((k) => ({ h: k + (CHU[k] ? ` (${CHU[k]})` : ''), y: s.B[k] })), 'all channels'); }
export async function exportPNG() {
  if (!allPanes().length) dock.show('waves'); await new Promise((r) => setTimeout(r, 60)); const sc = activeScope(), P = sc.panes.filter((p) => p.W); if (!S.SIM || !P.length) { toast('Run the simulation first.'); return; }
  const k = P[0].k, LH = Math.round(22 * k), Wd = Math.max(...P.map((p) => p.base.width)), c = document.createElement('canvas'); c.width = Wd; c.height = P.reduce((s, p) => s + p.base.height + (p.logic ? 0 : LH), 0); const g = c.getContext('2d'), w = W(); g.fillStyle = w.bg; g.fillRect(0, 0, c.width, c.height); let y = 0;
  for (const p of P) { if (!p.logic) { g.font = `${Math.round(11.5 * k)}px "IBM Plex Mono", monospace`; g.textBaseline = 'middle'; let x = LP * k; for (const s of p.ser || []) { g.fillStyle = s.col; g.fillRect(x, y + LH / 2 - 1.5 * k, 13 * k, 3 * k); x += 18 * k; g.fillStyle = w.label; g.fillText(s.name, x, y + LH / 2); x += g.measureText(s.name).width + 16 * k; } y += LH; } g.drawImage(p.base, 0, y); g.drawImage(p.ov, 0, y); y += p.base.height; }
  const b = await new Promise((r) => c.toBlob(r, 'image/png')); const res = await platform.saveBinary({ defaultName: `plots ${stamp()}.png`, filters: [{ name: 'PNG image', extensions: ['png'] }], data: new Uint8Array(await b.arrayBuffer()) }); if (res && res.path) toast(savedTo(res));
}
export const waveTools = () => `<button class="ib" data-cmd="wave.box" aria-pressed="${PREF.tool === 'box'}" data-tip="Zoom to a box">${icon('box')}</button><button class="ib" data-cmd="wave.pan" aria-pressed="${PREF.tool === 'pan'}" data-tip="Move the plot">${icon('pan')}</button><button class="ib" data-cmd="wave.fit" data-tip="Fit everything">${icon('fit')}</button><button class="ib" data-cmd="wave.back" data-tip="Zoom back">${icon('back')}</button><span class="tsep"></span><button class="ib" data-cmd="wave.cursors" aria-pressed="${CUR.show}" data-tip="Cursors with time and value readout">${icon('cursors')}</button><button class="ib" data-cmd="wave.add" data-tip="Add an expression">${icon('sigma')}</button>`;

on('run', (o) => { if ((o && o.fit) || VIEW.fit || VIEW.x0 >= fullSpan()) fitAll(true); else if (!S.CUR.keepY) allPanes().forEach((p) => { p.auto = true; }); SCOPES.forEach((s) => s.vis && s.list()); draw(); });
on('anim-start', () => { allPanes().forEach((p) => { p.auto = true; }); draw(); }); on('progress', () => draw()); on('theme', () => { SCOPES.forEach((s) => s.paint()); draw(); }); on('view-fit', () => fitAll());
export { draw as redraw, run };
