/* MOSFET capacitance lab: app.js
   Rendering and interaction only. Every physical quantity comes from physics.js (window.Phys). */
{
'use strict';
const P = window.Phys;
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const mk = (tag, a, parent) => { const e = document.createElementNS(NS, tag); if (a) for (const k in a) e.setAttribute(k, a[k]); if (parent) parent.appendChild(e); return e; };
const h = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
const clamp = P.clamp;
const MINUS = '\u2212';
const HAS_CHART = typeof window.Chart === 'function';
const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

/* ---------- number formatting ---------- */
function num(x, dp) { const v = Math.abs(x) < 0.5 * Math.pow(10, -dp) ? 0 : x; return (v < 0 ? MINUS : '') + Math.abs(v).toFixed(dp); }
function sgn(x, dp) { const v = Math.abs(x) < 0.5 * Math.pow(10, -dp) ? 0 : x; return (v > 0 ? '+' : v < 0 ? MINUS : '') + Math.abs(v).toFixed(dp); }
const fV = (x, dp = 2) => num(x, dp) + ' V';
const fVs = (x, dp = 2) => sgn(x, dp) + ' V';
const fQ = (x, dp = 3) => sgn(x * 1e9, dp) + ' nC';
const fC = x => Math.round(x * 1e12) + ' pF';
function fI(x, signed = true) { const a = Math.abs(x), f = signed ? sgn : num; if (a < 5e-5) return '0 mA'; if (a < 0.9995) return f(x * 1e3, 1) + ' mA'; return f(x, 3) + ' A'; }
function fT(x) { const a = Math.abs(x); if (a < 1e-6) return num(x * 1e9, a < 1e-8 ? 2 : 1) + ' ns'; return num(x * 1e6, 2) + ' µs'; }
const fDV = x => sgn(x / 1e9, 2) + ' V/ns';

const FMT = {
  V1: { mul: 1, f: x => num(x, 1) + ' V' },
  V2: { mul: 1, f: x => num(x, 2) + ' V' },
  pF: { mul: 1e-12, f: x => Math.round(x * 1e12) + ' pF' },
  ohm: { mul: 1, f: x => x.toFixed(1) + ' Ω' },
  Vns: { mul: 1e9, f: x => (x / 1e9).toFixed(1) + ' V/ns' },
  nss: { mul: 1, f: x => Math.round(x) + ' ns/s' },
  A1: { mul: 1, f: x => x.toFixed(1) + ' A' },
  pct: { mul: 1, f: x => Math.round(x * 100) + ' %' },
  kHz: { mul: 1, f: x => Math.round(x / 1e3) + ' kHz' },
  k: { mul: 1, f: x => x.toFixed(1) + ' A/V²' }
};

/* ---------- state ---------- */
const DEF = () => ({
  ui: { view: 'lab', adv: false, millerOpen: false, done: { A: false, B: false, C: false }, capTab: 'cgd', flow: 'conv', dsView: 'plate' },
  dev: Object.assign({}, P.DEVICE),
  lab: { vgT: 10, vdT: 24, connected: true, cgsOn: false, rg: 1, slewD: 2e9, slewG: 2e9, speed: 5 },
  caps: { vgs: 0, vds: 24 },
  buck: Object.assign({}, P.CIRCUIT, { mode: 'manual', on: true, tdiv: 0, trig: 'on', pos: 0 }),
  mil: { edge: 'on', tdiv: 0, pos: 0 },
  ch: { vgs: true, vds: true, vsw: true, vgd: true, ig: true, icgd: true, id: false }
});
let S = DEF();
const getP = p => p.split('.').reduce((o, k) => o[k], S);
const setP = (p, v) => { const k = p.split('.'), last = k.pop(); k.reduce((o, x) => o[x], S)[last] = v; };
function merge(base, src) {
  if (!src || typeof src !== 'object') return base;
  for (const k in base) {
    if (!(k in src)) continue;
    const b = base[k], s = src[k];
    if (b && typeof b === 'object') merge(b, s);
    else if (typeof s === typeof b) base[k] = s;
  }
  return base;
}

let paused = false;
let LS = null, floatRef = null, prevConn = true;
let dirtyCaps = true;
const BK = { R: null, ph: null, win: [0, 1], cur: 0, play: true, scrub: false, dirty: true, tdiv: 5e-9, trig: 0 };
const MI = { R: null, ph: null, est: null, win: [0, 1], cur: 0, play: true, scrub: false, dirty: true, tdiv: 5e-9, ref: 0 };

/* ---------- tooltips ---------- */
const tip = $('tip');
let tipEl = null, tipTimer = 0, tipHold = false;
function placeTip(x, y) {
  const w = tip.offsetWidth, hh = tip.offsetHeight, vw = innerWidth, vh = innerHeight;
  let lx = x + 14, ly = y + 18;
  if (lx + w > vw - 8) lx = Math.max(8, x - w - 14);
  if (ly + hh > vh - 8) ly = Math.max(8, y - hh - 14);
  tip.style.left = lx + 'px'; tip.style.top = ly + 'px';
}
function showTip(el, x, y) { tip.textContent = el.dataset.tip; tip.classList.add('show'); placeTip(x, y); }
function hideTip() { tip.classList.remove('show'); tipEl = null; }
document.addEventListener('pointerover', e => {
  if (e.pointerType === 'touch' || tipHold) return;
  const el = e.target.closest ? e.target.closest('[data-tip]') : null;
  if (el === tipEl) return;
  tipEl = el;
  if (el) showTip(el, e.clientX, e.clientY); else hideTip();
});
document.addEventListener('pointermove', e => { if (tipEl && e.pointerType !== 'touch' && !tipHold) placeTip(e.clientX, e.clientY); });
document.addEventListener('pointerdown', e => {
  const el = e.target.closest ? e.target.closest('[data-tip]') : null;
  if (e.pointerType === 'touch' && el && !el.closest('input,button,.sstrip')) {
    tipEl = el; showTip(el, e.clientX, e.clientY);
    clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 4000);
  } else { hideTip(); tipHold = true; }
});
document.addEventListener('pointerup', () => { tipHold = false; });
document.addEventListener('focusin', e => {
  const el = e.target.closest ? e.target.closest('[data-tip]') : null;
  if (el && e.target.matches(':focus-visible')) { const r = el.getBoundingClientRect(); tipEl = el; showTip(el, r.left + 10, r.bottom - 10); }
});
document.addEventListener('focusout', hideTip);
addEventListener('scroll', hideTip, { passive: true });

/* ---------- charge symbols and moving-charge flows ---------- */
function qSym(parent, x, y, r, kind) {
  const g = mk('g', { class: 'q ' + kind, transform: `translate(${x} ${y})` }, parent);
  if (kind === 'ion') mk('rect', { x: -r, y: -r, width: 2 * r, height: 2 * r, rx: 1.5 }, g);
  else mk('circle', { r }, g);
  g._r = r; g._k = kind;
  g._p = mk('path', { d: glyph(r, kind) }, g);
  return g;
}
function glyph(r, kind) { const d = (r * 0.56).toFixed(2); return `M-${d} 0H${d}` + (kind === 'neg' ? '' : `M0 -${d}V${d}`); }
function setKind(g, kind) { if (g._k === kind) return; g._k = kind; g.setAttribute('class', 'q ' + kind); g._p.setAttribute('d', glyph(g._r, kind)); }
function slotSet(parent, pts, r, kind) { return pts.map(([x, y]) => { const g = qSym(parent, x, y, r, kind); g.style.opacity = 0; g._on = false; return g; }); }
function showSlots(slots, n, kind) {
  for (let i = 0; i < slots.length; i++) {
    const g = slots[i], on = i < n;
    if (on) setKind(g, kind);
    if (on !== g._on) { g._on = on; g.style.opacity = on ? 1 : 0; }
  }
}
function vslots(xs, yc, half, rows) {
  const ys = [];
  for (let k = 0; k < rows; k++) ys.push(yc - half + 2 * half * k / (rows - 1));
  ys.sort((a, b) => Math.abs(a - yc) - Math.abs(b - yc));
  const out = [];
  xs.forEach(x => ys.forEach(y => out.push([x, y])));
  return out;
}
function hslots(ys, xc, half, cols) {
  const xs = [];
  for (let k = 0; k < cols; k++) xs.push(xc - half + 2 * half * k / (cols - 1));
  xs.sort((a, b) => Math.abs(a - xc) - Math.abs(b - xc));
  const out = [];
  ys.forEach(y => xs.forEach(x => out.push([x, y])));
  return out;
}

class Flow {
  constructor(parent, pts, spacing = 18, r = 4.2) {
    this.g = mk('g', { class: 'flow', opacity: 0 }, parent);
    this.seg = []; let L = 0;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], l = Math.hypot(x1 - x0, y1 - y0);
      this.seg.push({ x0, y0, x1, y1, l, s: L }); L += l;
    }
    this.L = L; this.n = Math.max(1, Math.round(L / spacing)); this.sp = L / this.n; this.ph = Math.random() * this.sp;
    this.dots = []; for (let i = 0; i < this.n; i++) this.dots.push(qSym(this.g, 0, 0, r, 'pos'));
    this.kind = 'pos'; this.vis = 0; this.place();
  }
  at(s) {
    s = ((s % this.L) + this.L) % this.L;
    for (const g of this.seg) if (s <= g.s + g.l) { const f = (s - g.s) / g.l; return [g.x0 + (g.x1 - g.x0) * f, g.y0 + (g.y1 - g.y0) * f]; }
    const g = this.seg[this.seg.length - 1]; return [g.x1, g.y1];
  }
  place() { for (let i = 0; i < this.n; i++) { const [x, y] = this.at(i * this.sp + this.ph); this.dots[i].setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); } }
  /* v: px/s of conventional current along the path; vis 0..1; electrons move the other way */
  step(dt, v, vis, elec) {
    const kind = elec ? 'neg' : 'pos';
    if (kind !== this.kind) { this.kind = kind; this.dots.forEach(d => setKind(d, kind)); }
    if (REDUCED) vis = 0;
    const vv = Math.round(vis * 20) / 20;
    if (vv !== this.vis) { this.vis = vv; this.g.setAttribute('opacity', vv); }
    if (vv <= 0 || !v) return;
    this.ph = (this.ph + (elec ? -v : v) * dt) % this.sp;
    this.place();
  }
  hide() { if (this.vis !== 0) { this.vis = 0; this.g.setAttribute('opacity', 0); } }
}

/* ---------- controls: generic binding ---------- */
const FMT_OF = {};
document.querySelectorAll('input[type=range][data-bind]').forEach(i => { FMT_OF[i.dataset.bind] = i.dataset.fmt; });
function syncControls() {
  document.querySelectorAll('input[type=range][data-bind]').forEach(i => {
    const f = FMT[i.dataset.fmt], v = getP(i.dataset.bind) / f.mul;
    if (document.activeElement !== i || Math.abs(+i.value - v) > +i.step) i.value = v;
  });
  document.querySelectorAll('output[data-out]').forEach(o => { const f = FMT[FMT_OF[o.dataset.out]]; if (f) o.textContent = f.f(getP(o.dataset.out)); });
  document.querySelectorAll('input[type=checkbox][data-bind]').forEach(i => { i.checked = !!getP(i.dataset.bind); });
  document.querySelectorAll('.seg[data-bind]').forEach(s => {
    const v = String(getP(s.dataset.bind));
    s.querySelectorAll('button[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false'));
  });
  const nl = S.dev.cmode === 'nonlin';
  document.querySelectorAll('.cm-const').forEach(e => { e.hidden = nl; });
  document.querySelectorAll('.cm-nonlin').forEach(e => { e.hidden = !nl; });
  document.querySelectorAll('.pwm-only').forEach(e => { e.hidden = S.buck.mode !== 'pwm'; });
  $('bOnBtn').hidden = S.buck.mode === 'pwm';
  $('bOnBtn').textContent = S.buck.on ? 'Turn MOSFET OFF' : 'Turn MOSFET ON';
  $('labCgsCtl').hidden = !S.lab.cgsOn;
  $('modeBeg').setAttribute('aria-pressed', String(!S.ui.adv));
  $('modeAdv').setAttribute('aria-pressed', String(S.ui.adv));
  document.body.classList.toggle('adv', S.ui.adv);
  const mtxt = nl ? 'Voltage-dependent C' : 'Constant C';
  $('labModelBadge').textContent = nl ? 'Voltage-dependent Cgd' : 'Constant Cgd';
  $('labModelBadge').dataset.tip = nl ? 'Voltage-dependent mode: Cgd = Cmax for Vgd ≥ 0 and Cmax / √(1 − Vgd/V0) below, like the oxide-plus-depletion capacitance of a real device. Still a simplified model.' : 'Constant-capacitance mode: Cgd does not change with voltage. The real Cgd is strongly voltage-dependent; switch to Advanced to try that model.';
  $('capModelBadge').textContent = mtxt + ' model';
  $('eqMode').textContent = nl ? 'voltage-dependent Cgd' : 'constant Cgd';
  updateMillerGate();
}
function changed(path) {
  const root = path.split('.')[0];
  if (path === 'ui.adv' && !S.ui.adv) S.dev.cmode = 'const';
  if (root === 'dev' || root === 'buck') { BK.dirty = true; MI.dirty = true; }
  if (root === 'mil') MI.dirty = true;
  if (path === 'buck.mode') { S.buck.tdiv = 0; S.buck.pos = 0; scopeB && scopeB.syncBar(); }
  if (root === 'dev' || root === 'caps' || root === 'ui') dirtyCaps = true;
  if (root === 'dev') drawCvMini();
  syncControls();
}
document.querySelectorAll('input[type=range][data-bind]').forEach(i => i.addEventListener('input', () => {
  setP(i.dataset.bind, +i.value * FMT[i.dataset.fmt].mul); changed(i.dataset.bind);
}));
document.querySelectorAll('input[type=checkbox][data-bind]').forEach(i => i.addEventListener('change', () => { setP(i.dataset.bind, i.checked); changed(i.dataset.bind); }));
document.querySelectorAll('.seg[data-bind]').forEach(s => s.addEventListener('click', e => {
  const b = e.target.closest('button[data-v]'); if (!b) return;
  let v = b.dataset.v; if (v === 'true') v = true; else if (v === 'false') v = false;
  setP(s.dataset.bind, v); changed(s.dataset.bind);
}));
$('modeBeg').addEventListener('click', () => { S.ui.adv = false; changed('ui.adv'); });
$('modeAdv').addEventListener('click', () => { S.ui.adv = true; changed('ui.adv'); });
$('labQuick').addEventListener('click', e => {
  const b = e.target.closest('button[data-q]'); if (!b) return;
  const [k, v] = b.dataset.q.split(':');
  if (k === 'vd') S.lab.vdT = +v; else S.lab.vgT = +v;
  syncControls();
});
$('pauseBtn').addEventListener('click', () => {
  paused = !paused;
  $('pauseBtn').textContent = paused ? 'Resume' : 'Pause';
  $('labPaused').hidden = !paused; $('buckPaused').hidden = !paused;
});
$('resetBtn').addEventListener('click', () => {
  const D = DEF(), v = S.ui.view;
  S.dev = D.dev;
  if (v === 'lab') { S.lab = D.lab; LS = P.labNew(S.lab); floatRef = null; roll.length = 0; closeCoach(); }
  if (v === 'caps') S.caps = D.caps;
  if (v === 'buck' || v === 'miller') { S.buck = D.buck; S.mil = D.mil; S.ch = D.ch; scopeB && scopeB.syncBar(); scopeM && scopeM.syncBar(); }
  BK.dirty = MI.dirty = true; dirtyCaps = true;
  drawCvMini(); syncControls();
});

/* ---------- sections ---------- */
function go(view) {
  S.ui.view = view;
  document.querySelectorAll('.view[data-view]').forEach(v => { v.hidden = v.dataset.view !== view; });
  document.querySelectorAll('.nav button[data-go]').forEach(b => { if (b.dataset.go === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const notes = {
    lab: 'Live state of the Cgd lab (source grounded, so V(G) = Vgs). The lab ignores channel current, so a channel drawn here would carry none.',
    caps: 'Bias point of the comparison. The highlighted capacitance follows the selected tab.',
    buck: 'The high-side MOSFET at the scope cursor. Watch the channel appear and the depletion region shrink as the drain falls.',
    miller: 'The MOSFET at the cursor. On the plateau the surface under the gate flips from depletion to accumulation as Vgd crosses 0 V.'
  };
  $('xsNote').textContent = notes[view];
  dirtyCaps = true;
  updateMillerGate();
  hideTip();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

function allDone() { return S.ui.done.A && S.ui.done.B && S.ui.done.C; }
function updateMillerGate() {
  const open = S.ui.adv || allDone() || S.ui.millerOpen;
  $('millerGate').hidden = open; $('millerBody').hidden = !open;
  $('millerLock').hidden = open;
  const n = ['A', 'B', 'C'].filter(k => S.ui.done[k]).length;
  $('millerProg').textContent = n ? `You have finished ${n} of 3.` : '';
  ['A', 'B', 'C'].forEach(k => { $('tick' + k).textContent = S.ui.done[k] ? '✓ done' : ''; });
}
$('millerOpen').addEventListener('click', () => { S.ui.millerOpen = true; updateMillerGate(); });

/* ---------- cross-section ---------- */
const XS = { gq: [] };
[[146, 'j'], [160, 'j'], [174, 'j'], [104, 'c'], [120, 'c'], [200, 'c'], [216, 'c']].forEach(([x, t]) => { const g = qSym($('xsGq'), x, 88, 4.2, 'pos'); g._t = t; g.style.opacity = 0; XS.gq.push(g); });
function renderXsec(vgs, vds, vgd, sel) {
  const w = 3 + 4.2 * Math.sqrt(Math.max(vds, 0) + 0.7);
  $('xsDepL').setAttribute('stroke-width', (2 * w).toFixed(1)); $('xsDepR').setAttribute('stroke-width', (2 * w).toFixed(1));
  const ch = vgs > S.dev.vth ? 0.3 + 0.7 * clamp((vgs - S.dev.vth) / 3, 0, 1) : 0;
  $('xsChanL').setAttribute('opacity', ch.toFixed(2)); $('xsChanR').setAttribute('opacity', ch.toFixed(2));
  $('xsAcc').setAttribute('opacity', vgd > 0.05 ? clamp(vgd / 4, 0.25, 1).toFixed(2) : 0);
  $('xsJdep').setAttribute('height', vgd < 0 ? Math.min(34, 4.4 * Math.sqrt(-vgd)).toFixed(1) : 0);
  for (const g of XS.gq) {
    const v = g._t === 'j' ? vgd : vgs, on = Math.abs(v) > 0.3;
    if (on) setKind(g, v > 0 ? 'pos' : 'neg');
    g.style.opacity = on ? 1 : 0;
  }
  ['cgd', 'cgs', 'cds'].forEach(k => $('hl' + k[0].toUpperCase() + k.slice(1)).classList.toggle('sel', k === sel));
  $('xsVgs').textContent = fV(vgs, 1); $('xsVds').textContent = fV(vds, 1); $('xsVgd').textContent = fV(vgd, 1);
}

/* =================================================================
   1. Cgd lab
   ================================================================= */
const LAB = {
  gSlots: slotSet($('qG'), vslots([319, 331, 343], 200, 92, 20), 5.2, 'neg'),
  dSlots: slotSet($('qD'), vslots([441, 429, 417], 200, 92, 20), 5.2, 'pos'),
  ionSlots: slotSet($('qD'), vslots([455, 465, 475, 485, 495, 505], 200, 88, 10), 4.4, 'ion'),
  eSlots: slotSet($('qD'), vslots([454, 462, 470], 200, 92, 20), 3.8, 'neg'),
  sTop: slotSet($('qS'), hslots([284, 275, 266, 257, 248], 262, 34, 9), 3.9, 'pos'),
  sBot: slotSet($('qS'), hslots([313, 322, 331, 340, 349], 262, 34, 9), 3.9, 'neg'),
  arrows: [118, 144, 170, 230, 256, 282].map(y => { const g = mk('g', { transform: `translate(380 ${y})` }, $('fieldG')); mk('path', { class: 'fld', d: 'M-28 0H28M20-6L29 0L20 6', 'vector-effect': 'non-scaling-stroke' }, g); g._y = y; return g; })
};
const fl = $('flowG');
const LF = {
  drv: new Flow(fl, [[80, 276], [80, 200], [262, 200]]),
  gp: new Flow(fl, [[262, 200], [300, 200]]),
  cgsT: new Flow(fl, [[262, 200], [262, 290]]),
  cgsB: new Flow(fl, [[262, 307], [262, 400]]),
  railL: new Flow(fl, [[262, 400], [80, 400], [80, 324]]),
  dwP: new Flow(fl, [[460, 200], [650, 200], [650, 276]]),
  dwS: new Flow(fl, [[540, 200], [650, 200], [650, 276]]),
  ds: new Flow(fl, [[650, 324], [650, 400], [262, 400]])
};
const roll = [];
let rollT = 0, txtT = 0;

function labUnit() {
  const d = S.dev;
  const qmax = Math.max(Math.abs(P.qgd(20, d)), Math.abs(P.qgd(-53, d)));
  const smax = S.lab.cgsOn ? d.cgs * 20 : 0;
  const need = Math.max(qmax / 60, smax / 45);
  return [0.1e-9, 0.2e-9, 0.5e-9, 1e-9, 2e-9, 5e-9, 10e-9].find(u => u >= need * 0.999) || 10e-9;
}

function labFrame(dt) {
  if (!LS) LS = P.labNew(S.lab);
  const p = S.lab;
  if (prevConn && !p.connected) floatRef = { vg: LS.vg, vd: LS.vd };
  if (p.connected) floatRef = null;
  prevConn = p.connected;
  const simRate = p.speed * 1e-9;
  if (!paused) {
    let left = dt * simRate;
    const hstep = 0.01e-9;
    while (left > 1e-16) {
      const hh = Math.min(hstep, left);
      P.labStep(LS, p, S.dev, hh);
      left -= hh;
      rollT += hh;
      if (rollT >= 0.1e-9) { rollT = 0; roll.push([LS.t, LS.vg, LS.vd, LS.ig, LS.icgd]); if (roll.length > 420) roll.shift(); }
    }
  }
  const d = S.dev, vg = LS.vg, vd = LS.vd, vgd = vg - vd;
  const qg = P.qgd(vgd, d), unit = labUnit();
  const si = S.ui.dsView === 'si';
  // plates and charges
  const n = Math.min(60, Math.round(Math.abs(qg) / unit));
  showSlots(LAB.gSlots, n, qg >= 0 ? 'pos' : 'neg');
  $('dPlate').style.display = si ? 'none' : '';
  $('siBlock').hidden = !si;
  $('dWire').setAttribute('d', si ? 'M540 200H650V276' : 'M460 200H650V276');
  $('tDside').textContent = si ? 'n⁻ silicon' : 'drain side';
  if (!si) { showSlots(LAB.dSlots, n, qg >= 0 ? 'neg' : 'pos'); showSlots(LAB.ionSlots, 0, 'ion'); showSlots(LAB.eSlots, 0, 'neg'); }
  else {
    showSlots(LAB.dSlots, 0, 'pos');
    if (qg < 0) { showSlots(LAB.ionSlots, n, 'ion'); showSlots(LAB.eSlots, 0, 'neg'); $('siDep').setAttribute('width', n ? Math.ceil(n / 10) * 10 + 2 : 0); }
    else { showSlots(LAB.ionSlots, 0, 'ion'); showSlots(LAB.eSlots, n, 'neg'); $('siDep').setAttribute('width', 0); }
  }
  // Cgs
  $('cgsBranch').classList.toggle('ghost', !p.cgsOn);
  const qs = p.cgsOn ? d.cgs * vg : 0, ns = Math.min(45, Math.round(Math.abs(qs) / unit));
  showSlots(LAB.sTop, ns, qs >= 0 ? 'pos' : 'neg'); showSlots(LAB.sBot, ns, qs >= 0 ? 'neg' : 'pos');
  // field: strength follows the stored charge (Gauss), direction from + plate to − plate
  const qref = unit * 40, s = Math.sign(qg) * Math.sqrt(Math.min(1, Math.abs(qg) / qref));
  const fo = Math.abs(qg) < unit * 0.4 ? 0 : 0.35 + 0.65 * Math.abs(s);
  for (const a of LAB.arrows) { a.setAttribute('transform', `translate(380 ${a._y}) scale(${s.toFixed(3)} 1)`); a.setAttribute('opacity', fo.toFixed(2)); }
  // displacement current indicator
  const ic = LS.icgd, ia = Math.abs(ic);
  $('dispG').setAttribute('opacity', ia > 5e-4 ? clamp(ia / 0.05, 0.35, 1).toFixed(2) : 0);
  $('dispG').setAttribute('transform', ic < 0 ? 'translate(760 0) scale(-1 1)' : '');
  // switch and floating state
  $('swBlade').setAttribute('d', p.connected ? 'M172 200L211 200' : 'M172 200L205 180');
  $('floatBadge').hidden = p.connected;
  $('drvGroup').classList.toggle('off', !p.connected);
  // current arrows
  const ig = LS.ig, idr = LS.icgd;
  $('igArrow').setAttribute('transform', `translate(240 200) scale(${ig < 0 ? -1 : 1} 1)`);
  $('igArrow').setAttribute('opacity', Math.abs(ig) > 1e-4 ? 1 : 0.2);
  $('idArrow').setAttribute('transform', `translate(520 200) scale(${idr < 0 ? -1 : 1} 1)`);
  $('idArrow').setAttribute('opacity', Math.abs(idr) > 1e-4 ? 1 : 0.2);
  // moving charge: each dot carries one symbol's worth of charge, so dots arriving = symbols added
  const elec = S.ui.flow === 'elec';
  const fv = (I, f) => paused ? 0 : clamp(I / unit * f.sp * simRate, -420, 420);
  const vis = I => clamp((Math.abs(I) - 1e-4) / 2e-3, 0, 1);
  const flows = [[LF.drv, ig], [LF.gp, LS.icgd], [LF.cgsT, LS.icgs], [LF.cgsB, LS.icgs], [LF.railL, ig], [si ? LF.dwS : LF.dwP, LS.icgd], [LF.ds, LS.icgd]];
  for (const [f, I] of flows) f.step(dt, fv(I, f), vis(I), elec);
  (si ? LF.dwP : LF.dwS).hide();
  if (!p.cgsOn) { LF.cgsT.hide(); LF.cgsB.hide(); }
  drawRoll();
  renderXsec(vg, vd, vgd, 'cgd');
  txtT += dt;
  if (txtT > 0.07) { txtT = 0; labText(unit, qg, qs); }
}

function labText(unit, qg, qs) {
  const d = S.dev, p = S.lab, vg = LS.vg, vd = LS.vd, vgd = vg - vd;
  $('tVG').textContent = 'V(G) ' + fV(vg); $('tVD').textContent = 'V(D) ' + fV(vd);
  $('tVgd').textContent = fV(vgd);
  $('tQg').textContent = fQ(qg); $('tQd').textContent = fQ(-qg);
  $('tIg').textContent = fI(LS.ig); $('tId').textContent = fI(LS.icgd);
  $('tVdrv').textContent = fV(LS.vdrv, 1); $('tRg').textContent = p.rg.toFixed(1) + ' Ω';
  $('tQgs').textContent = p.cgsOn ? 'Q ' + fQ(qs, 2) : 'off';
  $('tUnit').textContent = 'each symbol or moving dot = ' + +(unit * 1e9).toFixed(1) + ' nC';
  const cg = P.cgd(vgd, d), nl = d.cmode === 'nonlin';
  $('rVG').textContent = fV(vg); $('rVD').textContent = fV(vd); $('rVgd').textContent = fV(vgd);
  $('rCgd').textContent = fC(cg); $('rQg').textContent = fQ(qg); $('rQd').textContent = fQ(-qg);
  $('rIg').textContent = p.connected ? fI(LS.ig) : 'driver off';
  $('rIcgd').textContent = fI(LS.icgd); $('rDvd').textContent = fDV(LS.dvd);
  document.querySelectorAll('.cgsrow').forEach(e => { e.hidden = !p.cgsOn; });
  $('rQgs').textContent = fQ(qs);
  $('rNode').textContent = fQ(qs + qg) + (p.connected ? '' : ' (locked)');
  $('rMeter').textContent = fQ(LS.qmeter);
  $('rMeterSplit').textContent = `Into Cgd ${fQ(LS.qmCgd)} · into Cgs ${fQ(LS.qmCgs)}` + (p.connected ? '' : ' · driver disconnected: charge only moves inside the gate node');
  // equations
  $('eqVgd').textContent = `${fV(vg)} − ${fV(vd)} = ${fV(vgd)}`.replace(/− −/, '+ ').replace('− ' + MINUS, '+ ');
  if (nl) {
    $('eqQgF').innerHTML = 'Q<sub>g</sub> = ∫<sub>0</sub><sup>V<sub>gd</sub></sup> C<sub>gd</sub>(v) dv';
    $('eqQg').textContent = `${fQ(qg)}  (C×V would give ${fQ(cg * vgd)})`;
    $('eqQgX').textContent = 'Gate-side incremental charge: the area under the C–V curve from 0 to Vgd. With a voltage-dependent C, Q is not C×V.';
  } else {
    $('eqQgF').innerHTML = 'Q<sub>g</sub> = C<sub>gd</sub> × V<sub>gd</sub>';
    $('eqQg').textContent = `${fC(d.cgd)} × (${fV(vgd)}) = ${fQ(qg)}`;
    $('eqQgX').textContent = 'Gate-side incremental charge, counted from zero at Vgd = 0.';
  }
  $('eqQd').textContent = fQ(-qg);
  const pred = -cg * LS.dvd;
  $('eqIg').textContent = p.connected ? `${MINUS}${fC(cg)} × (${fDV(LS.dvd)}) = ${fI(pred)} · simulated ${fI(LS.ig)}` : 'driver disconnected: Ig = 0';
  $('eqIgRow').classList.toggle('dim', !p.connected);
  $('eqDisp').textContent = fI(LS.icgd);
  if (!p.connected && floatRef) {
    const dvd = vd - floatRef.vd, ratio = cg / ((p.cgsOn ? d.cgs : 0) + cg);
    $('eqFloat').textContent = `${fVs(dvd)} × ${ratio.toFixed(3)} = ${fVs(dvd * ratio)} · actual ${fVs(vg - floatRef.vg)}`;
  } else $('eqFloat').textContent = 'applies when the gate floats';
  $('eqFloatRow').classList.toggle('dim', p.connected);
  if (coach) coachLive();
  drawCvMark(vgd);
}
$('meterReset').addEventListener('click', () => { if (LS) { LS.qmeter = 0; LS.qmCgd = 0; LS.qmCgs = 0; } });

function drawRoll() {
  if (!roll.length) return;
  const tN = roll[roll.length - 1][0], span = 40e-9, x = t => 56 + (t - (tN - span)) / span * 644;
  const yv = v => clamp(66 - v, 24, 108);
  let imax = 0; for (const r of roll) imax = Math.max(imax, Math.abs(r[3]), Math.abs(r[4]));
  const steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
  const isc = steps.find(s => s >= imax * 1.05) || 10;
  const yi = i => clamp(152 - i / isc * 24, 126, 178);
  const pts = (k, f) => roll.map(r => `${x(r[0]).toFixed(1)},${f(r[k]).toFixed(1)}`).join(' ');
  $('rollVG').setAttribute('points', pts(1, yv));
  $('rollVD').setAttribute('points', pts(2, yv));
  $('rollVgd').setAttribute('points', roll.map(r => `${x(r[0]).toFixed(1)},${yv(r[1] - r[2]).toFixed(1)}`).join(' '));
  $('rollIg').setAttribute('points', pts(3, yi));
  $('rollIc').setAttribute('points', pts(4, yi));
  const lab = isc < 1 ? `${isc * 1e3} mA` : `${isc} A`;
  $('rollTop').textContent = '+' + lab; $('rollBot').textContent = MINUS + lab;
}

/* Cgd–Vgd mini plot (voltage-dependent mode) */
function drawCvMini() {
  const svg = $('cvMini'); svg.innerHTML = '';
  const d = S.dev, x = v => 34 + (v + 40) / 60 * 256, cmax = Math.max(d.cox, d.cgd) * 1.05, y = c => 104 - c / cmax * 86;
  mk('path', { d: `M34 104H290M${x(0)} 14V104`, stroke: 'var(--line)', fill: 'none' }, svg);
  let pts = '';
  for (let v = -40; v <= 20; v += 0.25) pts += `${x(v).toFixed(1)},${y(P.cgd(v, d)).toFixed(1)} `;
  mk('polyline', { points: pts, fill: 'none', stroke: 'var(--cgd)', 'stroke-width': 2.2 }, svg);
  const t = (tx, xx, yy, a) => { const e = mk('text', { x: xx, y: yy, 'text-anchor': a || 'middle', class: 'ts' }, svg); e.textContent = tx; };
  t('−40 V', x(-40) + 10, 116); t('0', x(0), 116); t('+20 V', x(20) - 14, 116); t('Vgd', 290, 98, 'end');
  t('Cgd ' + fC(d.cox), x(0) + 4, 12, 'start');
  mk('circle', { id: 'cvMk', r: 5, cx: x(-14), cy: y(P.cgd(-14, d)), fill: 'var(--ink)' }, svg);
}
function drawCvMark(vgd) {
  const m = $('cvMk'); if (!m) return;
  const d = S.dev, cmax = Math.max(d.cox, d.cgd) * 1.05, v = clamp(vgd, -40, 20);
  m.setAttribute('cx', (34 + (v + 40) / 60 * 256).toFixed(1)); m.setAttribute('cy', (104 - P.cgd(v, d) / cmax * 86).toFixed(1));
}

/* ---------- guided experiments ---------- */
function setupLab(cfg) {
  S.dev.cmode = 'const'; S.dev.cgd = 100e-12; S.dev.cgs = 900e-12;
  Object.assign(S.lab, { connected: true, cgsOn: false }, cfg);
  const connected = S.lab.connected;
  S.lab.connected = true;
  LS = P.labNew(S.lab);
  roll.length = 0; floatRef = null; prevConn = true;
  if (!connected) { S.lab.connected = false; }
  BK.dirty = MI.dirty = true; dirtyCaps = true;
  drawCvMini(); syncControls();
}
const EXP = {
  A: { title: 'Experiment A: the drain moves, the gate is held', steps: [
    { text: 'The driver holds the gate at 10 V and the drain sits at 24 V. So Vgd = 10 − 24 = −14 V, and Cgd (100 pF) stores Qg = −1.4 nC on the gate side and Qd = +1.4 nC on the drain side. The field in the oxide points from the drain side toward the gate.', act: ['Set up', () => setupLab({ vgT: 10, vdT: 24 })], live: true },
    { text: 'Now pull the drain down to 4 V, as happens when a MOSFET turns on. Watch the gate wire: V(G) barely moves, yet charge flows in from the driver.', act: ['Run: V(D) 24 → 4 V', () => { S.lab.vdT = 4; syncControls(); }], live: true },
    { text: 'Vgd went from −14 V to +6 V, so Qg went from −1.4 nC to +0.6 nC: a change of +2.0 nC. The meter shows the driver delivered exactly that, while V(G) stayed at 10 V. The field reversed: it now points from gate to drain.', live: true,
      quiz: { q: 'While the drain was falling, which way did current flow in the gate wire?', opts: ['Into the gate, from the driver', 'Out of the gate, into the driver', 'No current: the gate voltage did not change'], ok: 0, why: 'Ig = −Cgd × dV(D)/dt. dV(D)/dt was negative, so Ig was positive: the driver pushed 2 nC into the gate to hold it at 10 V.' } },
    { text: 'Reverse it: zero the meter and raise the drain back to 24 V. The driver now has to absorb the same 2 nC, so current flows out of the gate.', act: ['Run: V(D) 4 → 24 V', () => { LS.qmeter = LS.qmCgd = LS.qmCgs = 0; S.lab.vdT = 24; syncControls(); }], live: true },
    { text: 'This happens at every switching edge: whenever the drain moves, the driver must supply or absorb Cgd × ΔV(D). With 100 pF and a 20 V swing that is 2 nC; at 2 V/ns it takes 200 mA. Experiment A is complete.', done: true }
  ] },
  B: { title: 'Experiment B: the gate moves, the drain is held', steps: [
    { text: 'Same start: gate at 10 V, drain at 24 V, Cgd only. This time the drain stays put and the driver moves the gate.', act: ['Set up', () => setupLab({ vgT: 10, vdT: 24 })], live: true },
    { text: 'Lower the gate to 0 V. Vgd goes from −14 V to −24 V, so the gate side must lose 1.0 nC. The driver pulls it out: dots flow back toward the driver and the meter goes negative.', act: ['Run: V(G) 10 → 0 V', () => { S.lab.vgT = 0; syncControls(); }], live: true,
      quiz: { q: 'With V(D) at 4 V instead of 24 V, how much charge would lowering the gate from 10 V to 0 V remove from a constant 100 pF Cgd?', opts: ['1.0 nC, the same', '0.6 nC, less', '2.4 nC, more'], ok: 0, why: 'For a constant capacitor only the change matters: ΔQ = Cgd × ΔVgd = 100 pF × 10 V. With a voltage-dependent Cgd the answer would depend on where Vgd sits.' } },
    { text: 'Zero the meter and raise the gate to 15 V. Vgd rises from −24 V to −9 V, and the driver pushes in +1.5 nC.', act: ['Run: V(G) 0 → 15 V', () => { LS.qmeter = LS.qmCgd = LS.qmCgs = 0; S.lab.vgT = 15; syncControls(); }], live: true },
    { text: 'Now add Cgs (900 pF), the real gate-to-source capacitance, and bring the gate from 15 V down to 0 V. The driver must empty both capacitors: Ciss × ΔV = 1 nF × 15 V = 15 nC, of which only 1.5 nC comes out of Cgd.', act: ['Run with Cgs: V(G) 15 → 0 V', () => { setupLab({ vgT: 15, vdT: 24, cgsOn: true }); S.lab.vgT = 0; syncControls(); }], live: true },
    { text: 'With the drain still, the driver charge is Ciss × ΔV(G). Switching a real MOSFET takes more, because the drain moves too (experiment A on top of B). That extra is the Miller charge. Experiment B is complete.', done: true }
  ] },
  C: { title: 'Experiment C: a floating gate', steps: [
    { text: 'Start as in A: gate at 10 V, drain at 24 V, Cgd only. The gate node holds −1.4 nC.', act: ['Set up', () => setupLab({ vgT: 10, vdT: 24 })], live: true },
    { text: 'Open the switch to disconnect the driver. The gate now floats: nothing can add or remove charge, so the gate node keeps −1.4 nC whatever happens next.', act: ['Disconnect the driver', () => { S.lab.connected = false; syncControls(); }], live: true },
    { text: 'Lower the drain to 4 V. Changing Vgd would need charge, and there is none to be had, so the gate rides down with the drain: V(G) goes from 10 V to −10 V while Vgd stays at −14 V. No current flows.', act: ['Run: V(D) 24 → 4 V', () => { S.lab.vdT = 4; syncControls(); }], live: true,
      quiz: { q: 'Why did V(G) fall by the full 20 V?', opts: ['The isolated gate cannot change its charge, so Vgd cannot change', 'The driver pulled it down', 'Charge leaked through the oxide'], ok: 0, why: 'Qg = Cgd × Vgd with Qg fixed means Vgd is fixed. With nothing else on the gate, V(G) must follow V(D) volt for volt.' } },
    { text: 'Now the realistic case: every gate also has Cgs to the source. With Cgs = 900 pF, start again at 10 V and 24 V, disconnect, and lower the drain to 4 V.', act: ['Run with Cgs', () => { setupLab({ vgT: 10, vdT: 24, cgsOn: true, connected: false }); S.lab.vdT = 4; floatRef = { vg: 10, vd: 24 }; syncControls(); }], live: true },
    { text: 'The gate fell only 2 V: ΔV(G) = ΔV(D) × Cgd/(Cgs + Cgd) = −20 V × 100/1000. Charge moved inside the gate node, out of Cgs and into Cgd, but the node total stayed at 7.6 nC. That is capacitive coupling.', live: true },
    { text: 'The same coupling can switch a MOSFET on by itself. Float the gate at 0 V with the drain at 4 V, then slam the drain up to 48 V.', act: ['Run: V(D) 4 → 48 V', () => { setupLab({ vgT: 0, vdT: 4, cgsOn: true, connected: false }); S.lab.vdT = 48; floatRef = { vg: 0, vd: 4 }; syncControls(); }], live: true },
    { text: 'V(G) rose by 44 V × 0.1 = 4.4 V, above a typical 3 V threshold: dV/dt through Cgd turned the gate on. That is why drivers hold an off gate low through a low-impedance path. A driven gate is held by charge supplied on demand; a floating gate keeps its charge and its voltage follows the capacitor divider. Experiment C is complete.', done: true }
  ] }
};
let coach = null;
function openExp(id) { coach = { id, step: 0 }; $('coach').hidden = false; renderCoach(); go('lab'); }
function closeCoach() { coach = null; $('coach').hidden = true; }
function renderCoach() {
  const E = EXP[coach.id], st = E.steps[coach.step], last = coach.step === E.steps.length - 1;
  $('coachStep').textContent = `Experiment ${coach.id} · step ${coach.step + 1} of ${E.steps.length}`;
  $('coachTitle').textContent = E.title;
  $('coachText').textContent = st.text;
  $('coachAct').hidden = !st.act; if (st.act) $('coachAct').textContent = st.act[0];
  $('coachBack').disabled = coach.step === 0;
  $('coachNext').textContent = last ? 'Finish' : 'Next';
  $('coachLive').hidden = !st.live;
  const qz = $('coachQuiz'); qz.innerHTML = ''; qz.hidden = !st.quiz;
  if (st.quiz) {
    h('div', null, qz, st.quiz.q).style.fontWeight = '600';
    const fb = h('div', 'fb', null, '');
    st.quiz.opts.forEach((o, i) => {
      const b = h('button', null, qz, o); b.type = 'button';
      b.addEventListener('click', () => {
        b.classList.add(i === st.quiz.ok ? 'right' : 'wrong');
        fb.textContent = (i === st.quiz.ok ? 'Right. ' : 'Not quite. ') + st.quiz.why;
      });
    });
    qz.appendChild(fb);
  }
  if (st.done) { S.ui.done[coach.id] = true; updateMillerGate(); }
  if (st.live) coachLive();
}
function coachLive() {
  if (!LS) return;
  const vgd = LS.vg - LS.vd, q = P.qgd(vgd, S.dev);
  $('coachLive').textContent = `V(G) ${fV(LS.vg)} · V(D) ${fV(LS.vd)} · Vgd ${fV(vgd)} · Qg ${fQ(q)} · driver charge ${fQ(LS.qmeter)}`;
}
$('expList').addEventListener('click', e => { const b = e.target.closest('button[data-exp]'); if (b) openExp(b.dataset.exp); });
$('coachAct').addEventListener('click', () => { const st = EXP[coach.id].steps[coach.step]; if (st.act) st.act[1](); });
$('coachBack').addEventListener('click', () => { if (coach.step > 0) { coach.step--; renderCoach(); } });
$('coachNext').addEventListener('click', () => { const E = EXP[coach.id]; if (coach.step < E.steps.length - 1) { coach.step++; renderCoach(); } else closeCoach(); });
$('coachClose').addEventListener('click', closeCoach);

/* =================================================================
   2. Capacitance comparison
   ================================================================= */
const CAP = {
  gdG: slotSet($('cqGd'), vslots([214, 225], 60, 33, 8), 4.6, 'pos'),
  gdD: slotSet($('cqGd'), vslots([258, 247], 60, 33, 8), 4.6, 'neg'),
  gsG: slotSet($('cqGs'), vslots([214, 225], 340, 33, 8), 4.6, 'pos'),
  gsS: slotSet($('cqGs'), vslots([258, 247], 340, 33, 8), 4.6, 'neg'),
  dsD: slotSet($('cqDs'), hslots([176, 186], 520, 44, 10), 4.6, 'pos'),
  dsS: slotSet($('cqDs'), hslots([224, 214], 520, 44, 10), 4.6, 'neg')
};
function setTab(t) {
  S.ui.capTab = t;
  document.querySelectorAll('#capTabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
  ['cgs', 'cgd', 'cds'].forEach(k => { $('tab-' + k).hidden = k !== t; });
  $('cgCgs').classList.toggle('sel', t === 'cgs'); $('cgCgd').classList.toggle('sel', t === 'cgd'); $('cgCds').classList.toggle('sel', t === 'cds');
  dirtyCaps = true;
}
$('capTabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) setTab(b.dataset.tab); });
$('capTabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const k = ['cgs', 'cgd', 'cds'], i = k.indexOf(S.ui.capTab), n = k[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3];
  setTab(n); document.querySelector(`#capTabs button[data-tab=${n}]`).focus();
});
let cvChart = null, cvKey = '';
function drawCaps() {
  dirtyCaps = false;
  const d = S.dev, vgs = S.caps.vgs, vds = S.caps.vds, vgd = vgs - vds, c = P.caps(vgs, vds, d);
  const qgs = P.qgs(vgs, d), qgd = P.qgd(vgd, d), qds = P.qds(vds, d), u = 1e-9;
  const nn = q => Math.min(16, Math.round(Math.abs(q) / u));
  showSlots(CAP.gsG, nn(qgs), qgs >= 0 ? 'pos' : 'neg'); showSlots(CAP.gsS, nn(qgs), qgs >= 0 ? 'neg' : 'pos');
  showSlots(CAP.gdG, nn(qgd), qgd >= 0 ? 'pos' : 'neg'); showSlots(CAP.gdD, nn(qgd), qgd >= 0 ? 'neg' : 'pos');
  showSlots(CAP.dsD, Math.min(20, Math.round(Math.abs(qds) / u)), qds >= 0 ? 'pos' : 'neg'); showSlots(CAP.dsS, Math.min(20, Math.round(Math.abs(qds) / u)), qds >= 0 ? 'neg' : 'pos');
  $('cVgs').textContent = fV(vgs, 1); $('cVds').textContent = fV(vds, 1);
  $('cVgd').textContent = `Vgd = Vgs − Vds = ${fV(vgd, 1)}`;
  $('cQgd').textContent = fQ(qgd, 2); $('cQgs').textContent = fQ(qgs, 2); $('cQds').textContent = fQ(qds, 2);
  $('kCiss').textContent = fC(c.ciss); $('kCoss').textContent = fC(c.coss); $('kCrss').textContent = fC(c.crss);
  $('kCgs').textContent = fC(c.cgs); $('kCgd').textContent = fC(c.cgd); $('kCds').textContent = fC(c.cds); $('kVgd').textContent = fV(vgd, 1);
  $('kQgs').textContent = fQ(qgs, 2); $('kQgd').textContent = fQ(qgd, 2); $('kQds').textContent = fQ(qds, 2);
  const nG = qgs + qgd, nD = -qgd + qds, nS = -qgs - qds;
  $('kNG').textContent = fQ(nG, 2); $('kND').textContent = fQ(nD, 2); $('kNS').textContent = fQ(nS, 2); $('kSum').textContent = fQ(nG + nD + nS, 2);
  renderXsec(vgs, vds, vgd, S.ui.capTab);
  // capacitance vs gate charge, for this device in the converter of section 3
  const cc = circuit(), e = P.estimates(d, cc, 'on');
  const ciss = P.caps(0, cc.vin, d).ciss;
  $('qgCalc').innerHTML = '';
  h('b', null, $('qgCalc'), 'For this device');
  $('qgCalc').append(`Ciss at Vds = ${cc.vin} V is ${fC(ciss)}, so Ciss × ${num(cc.vdrv, 0)} V = ${num(ciss * cc.vdrv * 1e9, 1)} nC. Turning it on in the ${cc.vin} V, ${num(cc.iout, 0)} A converter takes about ${num(e.qg * 1e9, 1)} nC: the drain swing adds a Miller charge of ${num(e.qgd * 1e9, 1)} nC, and Cgd is larger once the gate is above the drain.`);
  drawCvChart();
}
function drawCvChart() {
  if (!HAS_CHART) { $('cvNote').textContent = 'The curve display needs Chart.js, which did not load.'; return; }
  const d = S.dev, key = [d.cmode, d.cgd, d.cox, d.v0, d.cgs, d.cds, d.cj0].join();
  const cols = ['#338ced', '#00a888', '#e76624'];
  if (!cvChart) {
    cvChart = new Chart($('cvChart'), {
      type: 'line',
      data: { datasets: ['Ciss', 'Coss', 'Crss'].map((l, i) => ({ label: l, data: [], borderColor: cols[i], borderWidth: 2, pointRadius: 0, tension: 0 })) },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false, parsing: false,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: it => `Vds ${num(it[0].parsed.x, 1)} V`, label: it => `${it.dataset.label} ${Math.round(it.parsed.y)} pF` } } },
        scales: {
          x: { type: 'linear', min: 0, max: 60, title: { display: true, text: 'Vds (V), Vgs = 0', color: '#c9d1e6' }, grid: { color: '#1f2947' }, ticks: { color: '#93a0c4', stepSize: 10 } },
          y: { type: 'logarithmic', title: { display: true, text: 'pF', color: '#c9d1e6' }, grid: { color: '#1f2947' }, ticks: { color: '#93a0c4', callback: v => ([10, 20, 50, 100, 200, 500, 1000, 2000, 5000].includes(Math.round(v)) ? Math.round(v) : '') } }
        }
      },
      plugins: [{ id: 'vmark', afterDatasetsDraw(ch) { const x = ch.scales.x.getPixelForValue(S.caps.vds), a = ch.chartArea, c = ch.ctx; c.save(); c.strokeStyle = '#ffffff'; c.globalAlpha = .7; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(x, a.top); c.lineTo(x, a.bottom); c.stroke(); c.restore(); } }]
    });
    const chips = $('cvChips');
    ['Ciss = Cgs + Cgd', 'Coss = Cds + Cgd', 'Crss = Cgd'].forEach((l, i) => { const s = h('span', 'chip', chips); s.style.cursor = 'default'; s.style.background = 'var(--zone)'; s.style.color = 'var(--ink)'; s.style.borderColor = 'var(--line)'; const ii = h('i', null, s); ii.style.background = cols[i]; s.append(l); });
  }
  if (key !== cvKey) {
    cvKey = key;
    const c = P.datasheetCurves(d, 60, 240);
    cvChart.data.datasets[0].data = c.v.map((v, i) => ({ x: v, y: c.ciss[i] * 1e12 }));
    cvChart.data.datasets[1].data = c.v.map((v, i) => ({ x: v, y: c.coss[i] * 1e12 }));
    cvChart.data.datasets[2].data = c.v.map((v, i) => ({ x: v, y: c.crss[i] * 1e12 }));
  }
  cvChart.update('none');
}

/* =================================================================
   Oscilloscope (Chart.js), shared by the buck and Miller sections
   ================================================================= */
const TDIVS = [1e-9, 2e-9, 5e-9, 10e-9, 20e-9, 50e-9, 100e-9, 200e-9, 500e-9, 1e-6, 2e-6];
const CH = {
  vgs: { label: 'Vgs', color: '#d28e05', unit: 'V', k: 'vgs', tip: 'Gate to source voltage: what actually controls the channel.' },
  vds: { label: 'Vds', color: '#0aac23', unit: 'V', k: 'vds', tip: 'Drain to source voltage across the MOSFET.' },
  vsw: { label: 'Vsw', color: '#e24d8b', unit: 'V', k: 'vs', tip: 'Switch-node voltage to ground (the MOSFET source).' },
  vgd: { label: 'Vgd', color: '#9887ef', unit: 'V', k: 'vgd', tip: 'Gate to drain voltage: the voltage across Cgd.' },
  ig: { label: 'Ig', color: '#338ced', unit: 'A', k: 'ig', tip: 'Gate driver current, positive into the gate.' },
  icgd: { label: 'I(Cgd)', color: '#e76624', unit: 'A', k: 'icgd', tip: 'Displacement current through Cgd, gate to drain.' },
  id: { label: 'Id channel', color: '#00a888', unit: 'A', k: 'id', tip: 'Channel current, drain to source.' }
};
function niceRange(lo, hi, n) {
  if (hi - lo < 1e-9) { hi += 0.5; lo -= 0.5; }
  const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  return { lo: Math.floor(lo / step + 1e-9) * step, hi: Math.ceil(hi / step - 1e-9) * step, step };
}
const phasePlugin = {
  id: 'scopePhases',
  beforeDatasetsDraw(chart, a, o) {
    const ph = chart.$ph; if (!ph || !o || !o.show) return;
    const x = chart.scales.x, ar = chart.chartArea, c = chart.ctx, mill = ph.edge === 'on' ? 2 : 1;
    c.save();
    for (let i = 0; i < 4; i++) {
      const xa = clamp(x.getPixelForValue(ph.t[i] * 1e9), ar.left, ar.right), xb = clamp(x.getPixelForValue(ph.t[i + 1] * 1e9), ar.left, ar.right);
      if (xb - xa < 0.5) continue;
      c.fillStyle = i === mill ? 'rgba(231,102,36,0.17)' : (i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(138,165,255,0.08)');
      c.fillRect(xa, ar.top, xb - xa, ar.bottom - ar.top);
      if (o.labels && xb - xa > 12) { c.fillStyle = i === mill ? '#ff9a5c' : '#9aa6c8'; c.font = '600 11px Inter, sans-serif'; c.textAlign = 'center'; c.fillText(String(i + 1), (xa + xb) / 2, ar.top + 11); }
    }
    c.restore();
  }
};
class Scope {
  constructor(root, cfg) {
    this.cfg = cfg; this.root = root; this.strips = []; this.args = null; this.readT = 0;
    root.innerHTML = '';
    const bar = h('div', 'bar', root);
    const l1 = h('label', null, bar, 'Time/div ');
    this.sel = h('select', null, l1); this.sel.id = cfg.id + 'Tdiv';
    this.sel.dataset.tip = 'Horizontal scale. Auto fits the switching edge; zoom out in PWM mode to see whole periods.';
    this.sel.addEventListener('change', () => cfg.onTdiv(+this.sel.value));
    if (cfg.trigger) {
      this.trigL = h('label', null, bar, 'Trigger ');
      this.trig = h('select', null, this.trigL); this.trig.id = cfg.id + 'Trig';
      [['on', 'Turn-on edge'], ['off', 'Turn-off edge']].forEach(([v, t]) => { const o = h('option', null, this.trig, t); o.value = v; });
      this.trig.addEventListener('change', () => cfg.onTrig(this.trig.value));
    }
    const l3 = h('label', null, bar, 'Position ');
    this.pos = h('input', null, l3); Object.assign(this.pos, { type: 'range', min: -5, max: 5, step: 0.5, id: cfg.id + 'Pos' });
    this.pos.dataset.tip = 'Shift the view left or right, in divisions.';
    this.pos.addEventListener('input', () => cfg.onPos(+this.pos.value));
    this.play = h('button', 'sbtn', bar, 'Hold'); this.play.type = 'button';
    this.play.dataset.tip = 'Sweep the cursor across the screen in slow motion, or hold it still.';
    this.play.addEventListener('click', () => cfg.onPlay());
    cfg.strips.forEach((sd, i) => {
      const w = h('div', 'sstrip' + (sd.short ? ' h-s' : ''), root);
      const cv = h('canvas', null, w); cv.setAttribute('aria-label', sd.title + ' waveform');
      const cur = h('div', 'cur', w);
      h('div', 'slab', w, sd.title);
      const last = i === cfg.strips.length - 1;
      const st = { sd, w, cur, chart: null, xt: [], yt: [], unit: sd.unit };
      if (HAS_CHART) {
        st.chart = new Chart(cv, {
          type: 'line',
          data: { datasets: sd.chans.map(k => ({ label: CH[k].label, data: [], borderColor: CH[k].color, borderWidth: 2, pointRadius: 0, tension: 0, hidden: !S.ch[k] })) },
          options: {
            animation: false, responsive: true, maintainAspectRatio: false, parsing: false, normalized: true, events: [],
            layout: { padding: { top: 16, right: 12, left: 4, bottom: 0 } },
            plugins: { legend: { display: false }, tooltip: { enabled: false }, scopePhases: { show: !!cfg.phases, labels: i === 0 } },
            scales: {
              x: { type: 'linear', min: 0, max: 1, border: { display: false }, grid: { color: '#1d2645', drawTicks: false },
                ticks: { display: last, color: '#93a0c4', font: { size: 11 }, maxRotation: 0, autoSkip: false, callback: (v, j) => (j % 2 ? '' : this.fmtX(v)) },
                afterBuildTicks: ax => { ax.ticks = st.xt.map(v => ({ value: v })); } },
              y: { min: 0, max: 1, border: { display: false }, grid: { color: c => (Math.abs(c.tick.value) < 1e-9 ? '#46548a' : '#1d2645'), drawTicks: false },
                ticks: { color: '#93a0c4', font: { size: 11 }, padding: 6, callback: v => this.fmtY(v, st) },
                afterBuildTicks: ax => { ax.ticks = st.yt.map(v => ({ value: v })); }, afterFit: ax => { ax.width = 58; } }
            }
          },
          plugins: [phasePlugin]
        });
      }
      const pick = e => {
        if (!st.chart) return null;
        const r = cv.getBoundingClientRect(), x = clamp(e.clientX - r.left, st.chart.chartArea.left, st.chart.chartArea.right);
        return st.chart.scales.x.getValueForPixel(x) * 1e-9;
      };
      w.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) { const t = pick(e); if (t != null) cfg.onScrub(t, false); } });
      w.addEventListener('pointerdown', e => { const t = pick(e); if (t != null) { w.setPointerCapture(e.pointerId); cfg.onScrub(t, true); } });
      w.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') cfg.onScrub(null, false); });
      this.strips.push(st);
    });
    const chips = h('div', 'chips', root);
    this.chips = {};
    cfg.strips.forEach(sd => sd.chans.forEach(k => {
      const b = h('button', 'chip', chips); b.type = 'button'; b.dataset.tip = CH[k].tip + ' Click to show or hide.';
      const i = h('i', null, b); i.style.background = CH[k].color; b.append(CH[k].label);
      b.setAttribute('aria-pressed', String(!!S.ch[k]));
      b.addEventListener('click', () => { S.ch[k] = !S.ch[k]; this.syncChips(); if (this.args) this.setData(...this.args); });
      this.chips[k] = b;
    }));
    this.read = h('div', 'sread', root);
    this.cells = {};
    const tc = h('div', null, this.read); tc.append('time'); this.cells.t = h('b', null, tc, '');
    cfg.read.forEach(k => {
      const c = h('div', null, this.read); c.style.borderLeftColor = CH[k] ? CH[k].color : '#2f3a62';
      c.append(CH[k] ? CH[k].label : k); this.cells[k] = h('b', null, c, '');
    });
    h('div', 'shint', root, 'Hover or drag on the traces to read values; the diagrams follow the white cursor. Tap or click to hold it there.');
    if (!HAS_CHART) h('div', 'shint', root, 'The waveform display needs Chart.js, which did not load. The readouts above still work.');
    this.syncBar();
  }
  syncChips() { for (const k in this.chips) { this.chips[k].setAttribute('aria-pressed', String(!!S.ch[k])); } this.strips.forEach(st => st.chart && st.sd.chans.forEach((k, j) => { st.chart.data.datasets[j].hidden = !S.ch[k]; })); }
  syncBar() {
    const c = this.cfg, st = c.state();
    this.sel.innerHTML = '';
    const a = h('option', null, this.sel, 'Auto'); a.value = 0;
    TDIVS.filter(t => t <= c.maxTdiv()).forEach(t => { const o = h('option', null, this.sel, fT(t)); o.value = t; });
    this.sel.value = String(st.tdiv || 0);
    if (this.trig) { this.trig.value = S.buck.trig; this.trigL.hidden = S.buck.mode !== 'pwm'; }
    this.pos.value = st.pos || 0;
  }
  setPlay(on) { this.play.textContent = on ? 'Hold' : 'Sweep'; }
  fmtX(v) { const span = this.span || 1; return span >= 5000 ? num(v / 1000, 1) + ' µs' : num(v, span < 20 ? 1 : 0) + ' ns'; }
  fmtY(v, st) {
    const s = st.ystep || 1;
    if (st.unit === 'A' && s < 0.1) return num(v * 1e3, 0) + ' mA';
    return num(v, s < 1 ? (s < 0.1 ? 2 : 1) : 0) + ' ' + st.unit;
  }
  setData(R, t0, t1, tdiv, ph) {
    this.args = [R, t0, t1, tdiv, ph];
    this.t0 = t0; this.t1 = t1; this.span = (t1 - t0) * 1e9;
    const xt = []; for (let i = 0; i <= 10; i++) xt.push((t0 + i * tdiv) * 1e9);
    for (const st of this.strips) {
      if (!st.chart) continue;
      let lo = Infinity, hi = -Infinity;
      st.sd.chans.forEach((k, j) => {
        const data = P.decimate(R.t, R[CH[k].k], t0, t1, 420, 1e9);
        st.chart.data.datasets[j].data = data;
        if (S.ch[k]) for (const p of data) { if (p.x >= t0 * 1e9 && p.x <= t1 * 1e9) { if (p.y < lo) lo = p.y; if (p.y > hi) hi = p.y; } }
      });
      if (!isFinite(lo)) { lo = -1; hi = 1; }
      lo = Math.min(lo, 0); hi = Math.max(hi, 0);
      const pad = (hi - lo) * 0.06 || 0.5;
      const r = niceRange(lo - pad, hi + pad, st.sd.short ? 3 : 4);
      st.ystep = r.step; st.yt = []; for (let v = r.lo; v <= r.hi + r.step * 0.01; v += r.step) st.yt.push(+v.toFixed(10));
      st.xt = xt;
      const o = st.chart.options;
      o.scales.x.min = t0 * 1e9; o.scales.x.max = t1 * 1e9; o.scales.y.min = r.lo; o.scales.y.max = r.hi;
      st.chart.$ph = ph || null;
      st.chart.update('none');
    }
  }
  setCursor(t, s) {
    for (const st of this.strips) {
      if (!st.chart || !st.chart.chartArea) continue;
      const a = st.chart.chartArea, x = st.chart.scales.x.getPixelForValue(t * 1e9);
      st.cur.style.left = clamp(x, a.left, a.right).toFixed(1) + 'px';
      st.cur.style.top = a.top + 'px'; st.cur.style.bottom = (st.w.clientHeight - a.bottom) + 'px';
    }
    const now = performance.now();
    if (now - this.readT < 70) return;
    this.readT = now;
    this.cells.t.textContent = fT(t);
    this.cfg.read.forEach(k => {
      const v = CH[k] ? s[CH[k].k] : s[k];
      this.cells[k].textContent = CH[k] && CH[k].unit === 'A' ? fI(v) : fV(v, 2);
    });
  }
}

/* =================================================================
   3. Buck converter
   ================================================================= */
function circuit() { const b = S.buck; return { vin: b.vin, iout: b.iout, vdrv: b.vdrv, rg: b.rg, fsw: b.fsw, duty: b.duty, cj: b.cj, ripple: b.ripple }; }
function autoTdiv(ph, maxT) { const tEnd = ph ? ph.t[4] : 50e-9; return TDIVS.find(d => d * 7 >= tEnd * 0.999 && d <= maxT) || maxT; }
let scopeB = null, scopeM = null;
function buckMaxT() { return S.buck.mode === 'pwm' ? 2e-6 : 100e-9; }
function buildBuck() {
  BK.dirty = false;
  const c = circuit(), d = S.dev;
  if (S.buck.mode === 'manual') {
    BK.R = P.simEdge(d, c, S.buck.on ? 'on' : 'off', 260e-9, 1.05e-6);
    BK.ph = P.phases(BK.R, d, c); BK.trig = 0;
  } else {
    BK.R = P.simPeriod(d, c); BK.ph = null; BK.trig = S.buck.trig === 'on' ? 0 : BK.R.ton;
  }
  $('bLtxt').textContent = S.buck.mode === 'pwm' ? `L ${num(BK.R.L * 1e6, 1)} µH` : 'L';
  buckWindow(true);
}
function buckWindow(restart) {
  let td = S.buck.tdiv;
  if (!td) td = S.buck.mode === 'manual' ? autoTdiv(BK.ph, 100e-9) : (TDIVS.find(x => x * 10 >= 2 * BK.R.T * 0.999) || 2e-6);
  td = Math.min(td, buckMaxT());
  BK.tdiv = td;
  const t0 = BK.trig - 2 * td + S.buck.pos * td;
  BK.win = [t0, t0 + 10 * td];
  if (restart || BK.cur < BK.win[0] || BK.cur > BK.win[1]) { BK.cur = BK.win[0]; BK.play = true; }
  if (scopeB) { scopeB.setData(BK.R, BK.win[0], BK.win[1], td, null); scopeB.setPlay(BK.play); }
}
const bf = $('bFlow');
const BF = [
  [new Flow(bf, [[80, 176], [80, 60], [360, 60], [360, 104]], 16, 3.8), s => s.id + s.icds - s.icgd, 'p'],
  [new Flow(bf, [[360, 166], [360, 200]], 16, 3.8), s => s.id + s.icds + s.icgs, 'p'],
  [new Flow(bf, [[360, 340], [360, 282]], 16, 3.8), s => s.ifw - s.icj, 'p'],
  [new Flow(bf, [[360, 250], [360, 204]], 16, 3.8), s => s.ifw - s.icj, 'p'],
  [new Flow(bf, [[360, 200], [430, 200], [510, 200], [560, 200]], 16, 3.8), s => s.il, 'p'],
  [new Flow(bf, [[560, 200], [650, 200], [650, 340]], 16, 3.8), () => S.buck.iout, 'p'],
  [new Flow(bf, [[560, 204], [560, 248]], 16, 3.8), s => s.il - S.buck.iout, 'p'],
  [new Flow(bf, [[560, 264], [560, 340]], 16, 3.8), s => s.il - S.buck.iout, 'p'],
  [new Flow(bf, [[650, 340], [560, 340]], 16, 3.8), () => S.buck.iout, 'p'],
  [new Flow(bf, [[560, 340], [360, 340]], 16, 3.8), s => s.il, 'p'],
  [new Flow(bf, [[360, 340], [80, 340], [80, 224]], 16, 3.8), s => s.il - (s.ifw - s.icj), 'p'],
  [new Flow(bf, [[246, 135], [330, 135]], 14, 3.6), s => s.ig, 'g'],
  [new Flow(bf, [[360, 200], [211, 200], [211, 160]], 14, 3.6), s => s.ig, 'g'],
  [new Flow(bf, [[312, 135], [312, 94]], 12, 3.4), s => s.icgd, 'g'],
  [new Flow(bf, [[312, 82], [312, 74], [360, 74]], 12, 3.4), s => s.icgd, 'g'],
  [new Flow(bf, [[318, 135], [318, 170]], 12, 3.4), s => s.icgs, 'g'],
  [new Flow(bf, [[318, 182], [318, 190], [360, 190]], 12, 3.4), s => s.icgs, 'g']
];
function phaseText(s, d, c) {
  const vin = c.vin, vth = d.vth;
  if (s.u > 0.5) {
    if (s.vgs < vth) return ['Turn-on delay', 'The driver charges Cgs and Cgd through Rg. Below Vth there is no drain current yet.'];
    if (s.vds > vin + 0.05 - 0.04 * vin && s.vds > 1) return ['Current rise', 'The channel takes over the inductor current from the diode. The diode still clamps the switch node, so Vds stays near Vin.'];
    if (s.vds > 0.6) return ['Miller plateau', 'The drain is falling. Vgs is stuck near the plateau because the driver current is flowing into Cgd.'];
    if (s.vgs < 0.92 * c.vdrv) return ['Gate overdrive', 'The drain swing is over; Vgs climbs to Vdrv and Rds(on) falls.'];
    return ['On', 'Q1 carries the inductor current; the switch node sits just below Vin.'];
  }
  if (s.vds < 0.6 && s.vgs > vth + 0.2) return ['Turn-off delay', 'The driver discharges the gate toward the plateau. Q1 is still fully on.'];
  if (s.vds < vin - 0.04 * vin && s.vgs > vth - 0.3) return ['Miller plateau', 'The drain is rising. Vgs holds near the plateau while the driver pulls current out of Cgd.'];
  if (s.id > 0.03 * Math.max(c.iout, 0.5) && s.vgs > vth - 0.6) return ['Current fall', 'The diode takes the inductor current back as Vgs falls from the plateau to Vth.'];
  if (s.vgs > 0.3) return ['Gate discharge', 'Vgs decays to 0 V. The driver holds the gate low against any Cgd current.'];
  return ['Off', 'The freewheel diode carries the inductor current; the switch node sits near −0.5 V.'];
}
let bTxt = 0;
const BREAD = ['vgs', 'vds', 'vgd', 'vsw', 'ig', 'icgd', 'id'];
(function () {
  const r = $('bRead');
  [['t', 'Time'], ['vgs', 'Vgs'], ['vds', 'Vds'], ['vgd', 'Vgd = Vgs − Vds'], ['vs', 'Vsw, to ground'], ['vg', 'V(G), to ground'], ['ig', 'Ig, into gate'], ['icgd', 'I(Cgd), gate to drain'], ['id', 'Id, channel'], ['il', 'IL, inductor'], ['ifw', 'I, freewheel diode']].forEach(([k, l]) => { h('span', null, r, l); const b = h('b', null, r, ''); b.id = 'br_' + k; });
})();
function buckFrame(dt) {
  if (!scopeB) {
    scopeB = new Scope($('scopeBuck'), {
      id: 'sb', trigger: true, phases: false,
      strips: [{ title: 'Gate', unit: 'V', short: true, chans: ['vgs'] }, { title: 'Drain and switch node', unit: 'V', chans: ['vds', 'vsw', 'vgd'] }, { title: 'Currents', unit: 'A', chans: ['ig', 'icgd', 'id'] }],
      read: BREAD,
      state: () => S.buck, maxTdiv: buckMaxT,
      onTdiv: v => { S.buck.tdiv = v; buckWindow(true); },
      onTrig: v => { S.buck.trig = v; BK.dirty = true; },
      onPos: v => { S.buck.pos = v; buckWindow(false); },
      onPlay: () => { BK.play = !BK.play; if (BK.play && BK.cur >= BK.win[1] - 1e-15) BK.cur = BK.win[0]; scopeB.setPlay(BK.play); },
      onScrub: (t, hold) => { if (t == null) { BK.scrub = false; return; } BK.cur = t; BK.scrub = !hold; if (hold) { BK.play = false; scopeB.setPlay(false); } }
    });
  }
  if (BK.dirty) { buildBuck(); scopeB.syncBar(); }
  if (!paused && BK.play && !BK.scrub) {
    const span = BK.win[1] - BK.win[0];
    BK.cur += span * dt / 6;
    if (BK.cur > BK.win[1]) { if (S.buck.mode === 'pwm') BK.cur = BK.win[0] + (BK.cur - BK.win[1]) % span; else { BK.cur = BK.win[1]; BK.play = false; scopeB.setPlay(false); } }
  }
  const s = P.sampleAt(BK.R, BK.cur), c = circuit(), d = S.dev;
  scopeB.setCursor(BK.cur, s);
  // schematic: moving charge
  const ip = Math.max(c.iout, 1) * 1.4, igref = c.vdrv / c.rg;
  for (const [f, get, loop] of BF) {
    const I = get(s), ref = loop === 'p' ? ip : igref, a = Math.abs(I);
    const v = paused ? 0 : Math.sign(I) * Math.min(260, 150 * Math.sqrt(a / ref));
    f.step(dt, v, clamp((a - 0.004 * ref) / (0.04 * ref), 0, 1), false);
  }
  $('bChan').classList.toggle('on', s.vgs > d.vth);
  $('bCgdGlow').style.opacity = clamp(Math.abs(s.icgd) / igref, 0, 0.7).toFixed(2);
  renderXsec(s.vgs, s.vds, s.vgd, 'cgd');
  bTxt += dt;
  if (bTxt > 0.07) {
    bTxt = 0;
    $('bVin').textContent = num(c.vin, 0) + ' V';
    $('bVsw').textContent = fV(s.vs, 1);
    $('bVout').textContent = fV(S.buck.mode === 'pwm' ? BK.R.vout : c.duty * c.vin, 1);
    $('bIL').textContent = num(s.il, 2) + ' A';
    $('bVgs').textContent = fV(s.vgs, 1); $('bVg').textContent = 'V(G) ' + fV(s.vg, 1); $('bIg').textContent = fI(s.ig);
    const [name, txt] = phaseText(s, d, c);
    $('bPill').textContent = name; $('bPill').classList.toggle('on', s.vgs > d.vth);
    $('bPhase').textContent = txt;
    const vals = { t: fT(s.t), vgs: fV(s.vgs), vds: fV(s.vds), vgd: fV(s.vgd), vs: fV(s.vs), vg: fV(s.vg), ig: fI(s.ig), icgd: fI(s.icgd), id: fI(s.id), il: fI(s.il, false), ifw: fI(s.ifw, false) };
    for (const k in vals) $('br_' + k).textContent = vals[k];
  }
}
$('bOnBtn').addEventListener('click', () => { S.buck.on = !S.buck.on; BK.dirty = true; syncControls(); });

/* =================================================================
   4. Miller effect
   ================================================================= */
const MTXT = {
  on: [
    ['Turn-on delay', 'The driver charges Ciss = Cgs + Cgd through Rg. Vgs rises along an RC curve; below Vth there is no drain current and Vds stays at Vin.'],
    ['Current rise', 'Above Vth the channel starts taking the inductor current from the freewheel diode. While the diode still conducts it clamps the switch node, so Vds stays near Vin and Cgd sees no change: the driver charges Cgs only.'],
    ['Miller plateau', 'The channel now carries the full inductor current, the diode turns off and the drain can fall. Vgs stays near Vgp ≈ Vth + √(I/k): nearly all the driver current, Ig = (Vdrv − Vgp)/Rg, flows into Cgd to swing Vgd by about Vin. Duration ≈ Qgd / Ig.'],
    ['Gate overdrive', 'With the drain swing over, Vgs resumes rising to Vdrv and Rds(on) falls. In the voltage-dependent model Cgd is now large (gate above drain), so the curve climbs less steeply than before the plateau.']
  ],
  off: [
    ['Turn-off delay', 'The driver discharges the gate from Vdrv toward the plateau. The device stays fully on and Vds ≈ I × Rds(on).'],
    ['Miller plateau', 'Vgs holds near Vgp while the driver pulls Ig = −Vgp/Rg out of Cgd and the drain rises to Vin. Only Vgp drives this current, versus Vdrv − Vgp at turn-on, so this edge is often the slower one.'],
    ['Current fall', 'The switch node has reached −0.5 V, so the freewheel diode conducts and the channel current falls to zero as Vgs drops from Vgp to Vth.'],
    ['Gate discharge', 'Vgs decays to 0 V through Rg. The driver’s low-side path keeps the gate there, against any current Cgd injects at the next edge.']
  ]
};
let qgChart = null;
const qgBand = {
  id: 'qgBand',
  beforeDatasetsDraw(chart) {
    const b = chart.$band; if (!b) return;
    const x = chart.scales.x, ar = chart.chartArea, c = chart.ctx, xa = x.getPixelForValue(b[0]), xb = x.getPixelForValue(b[1]);
    c.save(); c.fillStyle = 'rgba(231,102,36,0.18)'; c.fillRect(Math.min(xa, xb), ar.top, Math.abs(xb - xa), ar.bottom - ar.top);
    c.fillStyle = '#ff9a5c'; c.font = '600 12px Inter, sans-serif'; c.textAlign = 'center'; c.fillText('Qgd', (xa + xb) / 2, ar.top + 14); c.restore();
  }
};
function buildMiller() {
  MI.dirty = false;
  const c = circuit(), d = S.dev, edge = S.mil.edge;
  MI.R = P.simEdge(d, c, edge, 120e-9, 1.05e-6);
  MI.ph = P.phases(MI.R, d, c); MI.est = P.estimates(d, c, edge);
  const ph = MI.ph;
  let td = S.mil.tdiv || autoTdiv(ph, 100e-9);
  MI.tdiv = td;
  const t0 = -td + (S.mil.pos || 0) * td;
  MI.win = [t0, t0 + 10 * td]; MI.cur = MI.win[0]; MI.play = true;
  if (scopeM) { scopeM.syncBar(); scopeM.setData(MI.R, MI.win[0], MI.win[1], td, ph); scopeM.setPlay(true); }
  $('mTitle').textContent = edge === 'on' ? 'Turn-on: the Miller plateau' : 'Turn-off: the Miller plateau in reverse';
  // phase buttons
  const box = $('mSteps'); box.innerHTML = '';
  MTXT[edge].forEach((p, i) => {
    const b = h('button', null, box); b.type = 'button';
    h('b', null, b, `${i + 1} ${p[0]}`);
    b.append(ph ? fT(ph.t[i + 1] - ph.t[i]) : '');
    b.addEventListener('click', () => { if (!ph) return; MI.cur = (ph.t[i] + ph.t[i + 1]) / 2; MI.play = false; scopeM && scopeM.setPlay(false); });
  });
  // gate charge curve
  const R = MI.R, i0 = R.t.findIndex(t => t >= 0);
  MI.ref = edge === 'on' ? R.qg[i0] : R.qg[R.n - 1];
  if (HAS_CHART) {
    if (!qgChart) {
      qgChart = new Chart($('qgChart'), {
        type: 'line',
        data: { datasets: [{ label: 'Vgs', data: [], borderColor: '#d28e05', borderWidth: 2.4, pointRadius: 0, tension: 0 }] },
        options: {
          animation: false, responsive: true, maintainAspectRatio: false, parsing: false, events: [],
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
          scales: {
            x: { type: 'linear', title: { display: true, text: 'Gate charge delivered, Qg (nC)', color: '#c9d1e6' }, grid: { color: '#1f2947' }, ticks: { color: '#93a0c4' } },
            y: { min: 0, title: { display: true, text: 'Vgs (V)', color: '#c9d1e6' }, grid: { color: '#1f2947' }, ticks: { color: '#93a0c4' } }
          }
        },
        plugins: [qgBand]
      });
    }
    const pts = [], stride = Math.max(1, Math.floor((R.n - i0) / 700));
    for (let i = i0; i < R.n; i += stride) pts.push({ x: (R.qg[i] - MI.ref) * 1e9, y: R.vgs[i] });
    qgChart.data.datasets[0].data = pts;
    qgChart.options.scales.y.max = Math.ceil(c.vdrv + 1);
    qgChart.$band = ph ? (edge === 'on' ? [(R.qg[ph.idx[2]] - MI.ref) * 1e9, (R.qg[ph.idx[3]] - MI.ref) * 1e9] : [(R.qg[ph.idx[1]] - MI.ref) * 1e9, (R.qg[ph.idx[2]] - MI.ref) * 1e9]) : null;
    qgChart.update('none');
  }
  $('mQgdLbl').textContent = ph ? `plateau width ${num(ph.qgd * 1e9, 2)} nC, total ${num(ph.qtot * 1e9, 1)} nC` : '';
  millerTable();
}
function millerTable() {
  const e = MI.est, ph = MI.ph, edge = S.mil.edge, R = MI.R, c = circuit(), box = $('mRes');
  box.innerHTML = '';
  ['', 'Estimate', 'Simulated'].forEach(t => h('span', 'h', box, t));
  const row = (l, a, b, tipText) => { const s = h('span', null, box, l); if (tipText) s.dataset.tip = tipText; h('span', null, box, a); h('span', null, box, b); };
  if (!ph) { row('Simulation', '', 'no clean phases'); return; }
  const ti = edge === 'on' ? ph.t[2] - ph.t[1] : ph.t[3] - ph.t[2];
  row('Plateau voltage, Vgp', fV(e.vgp), fV(ph.vgp), 'Estimate: Vth + √(I/k), the gate voltage at which the channel carries exactly the inductor current.');
  row('Plateau gate current', fI(e.ig), fI(ph.igp), edge === 'on' ? 'Ig = (Vdrv − Vgp)/Rg.' : 'Ig = −Vgp/Rg.');
  row('Miller charge, Qgd', num(e.qgd * 1e9, 2) + ' nC', num(ph.qgdCgd * 1e9, 2) + ' nC', 'Charge Cgd takes while Vds swings: ∫Cgd dVgd. Simulated value is the change of Cgd charge across the plateau.');
  row('Plateau (drain swing)', fT(e.tv), fT(ph.tv), 'Estimate: Qgd / Ig. Simulated: from the drain starting to move until Vgs leaves the plateau, so it includes the soft start and finish of the swing.');
  row('Current transition', fT(e.ti), fT(ti), edge === 'on' ? 'Vgs from Vth to Vgp.' : 'Vgs from Vgp to Vth.');
  row(edge === 'on' ? 'Turn-on delay' : 'Turn-off delay', fT(e.td), fT(ph.t[1]), 'Time before the first transition starts.');
  row('dV/dt, mid-swing', num(e.dvdt / 1e9, 2) + ' V/ns', num(Math.abs(ph.dvdt) / 1e9, 2) + ' V/ns', '|Ig| / Cgd at mid-swing.');
  row('Total gate charge', num(e.qg * 1e9, 1) + ' nC', num(ph.qtot * 1e9, 1) + ' nC', 'Charge the driver delivers for the whole edge.');
  const eSim = 0.5 * c.vin * c.iout * (ti + ph.tv);
  row('Switching energy ½·V·I·(ti + tv)', num(e.energy * 1e6, 2) + ' µJ', num(eSim * 1e6, 2) + ' µJ', 'Rough hard-switching loss for this edge, ignoring Coss and diode recovery.');
  const im = R.t.findIndex(t => t >= (ph.t[edge === 'on' ? 2 : 1] + ph.t[edge === 'on' ? 3 : 2]) / 2);
  const idm = im > 0 ? R.id[im] : c.iout;
  $('mResNote').textContent = edge === 'on'
    ? `At mid-swing the channel carries ${num(idm, 1)} A: ${num(c.iout, 1)} A of inductor current plus ${num(idm - c.iout, 1)} A charging the switch-node capacitance (Coss and the diode). That is why the simulated plateau sits above the textbook Vth + √(I/k).`
    : `At mid-swing the channel carries only ${num(idm, 1)} A of the ${num(c.iout, 1)} A inductor current; the rest flows into the switch-node capacitance. That is why the simulated plateau sits below the textbook estimate.`;
}
let mTxt = 0, mPhase = -2;
function millerFrame(dt) {
  if ($('millerBody').hidden) { renderXsec(0, S.buck.vin, -S.buck.vin, 'cgd'); return; }
  if (!scopeM) {
    scopeM = new Scope($('scopeMiller'), {
      id: 'sm', trigger: false, phases: true,
      strips: [{ title: 'Gate', unit: 'V', short: true, chans: ['vgs'] }, { title: 'Drain', unit: 'V', chans: ['vds', 'vgd'] }, { title: 'Currents', unit: 'A', chans: ['ig', 'icgd', 'id'] }],
      read: ['vgs', 'vds', 'vgd', 'ig', 'icgd', 'id'],
      state: () => S.mil, maxTdiv: () => 100e-9,
      onTdiv: v => { S.mil.tdiv = v; MI.dirty = true; },
      onPos: v => { S.mil.pos = v; MI.dirty = true; },
      onPlay: () => { MI.play = !MI.play; if (MI.play && MI.cur >= MI.win[1] - 1e-15) MI.cur = MI.win[0]; scopeM.setPlay(MI.play); },
      onScrub: (t, hold) => { if (t == null) { MI.scrub = false; return; } MI.cur = t; MI.scrub = !hold; if (hold) { MI.play = false; scopeM.setPlay(false); } }
    });
    MI.dirty = true;
  }
  if (MI.dirty) buildMiller();
  if (!paused && MI.play && !MI.scrub) {
    MI.cur += (MI.win[1] - MI.win[0]) * dt / 7;
    if (MI.cur > MI.win[1]) MI.cur = MI.win[0];
  }
  const s = P.sampleAt(MI.R, MI.cur), ph = MI.ph, edge = S.mil.edge;
  scopeM.setCursor(MI.cur, s);
  renderXsec(s.vgs, s.vds, s.vgd, 'cgd');
  if (qgChart && qgChart.chartArea) {
    const x = qgChart.scales.x.getPixelForValue((s.qg - MI.ref) * 1e9), y = qgChart.scales.y.getPixelForValue(s.vgs);
    const dot = $('qgDot'); dot.style.left = x.toFixed(1) + 'px'; dot.style.top = y.toFixed(1) + 'px';
  }
  mTxt += dt;
  if (mTxt > 0.07) {
    mTxt = 0;
    let k = -1;
    if (ph) for (let i = 0; i < 4; i++) if (s.t >= ph.t[i] && s.t < ph.t[i + 1]) k = i;
    if (ph && s.t >= ph.t[4]) k = 4;
    if (k !== mPhase) {
      mPhase = k;
      $('mSteps').querySelectorAll('button').forEach((b, i) => { if (i === k) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
      $('mText').textContent = k < 0 ? (edge === 'on' ? 'Before the edge: the gate is held at 0 V and the freewheel diode carries the inductor current. The driver is about to switch high.' : 'Before the edge: Q1 is fully on, carrying the inductor current. The driver is about to pull the gate low.')
        : k === 4 ? (edge === 'on' ? 'Done: Q1 is fully on. The driver delivered the total gate charge shown on the curve.' : 'Done: Q1 is off and the diode carries the current.')
          : `${k + 1} ${MTXT[edge][k][0]}. ${MTXT[edge][k][1]}`;
    }
    const m = Math.max(Math.abs(s.ig), Math.abs(s.icgs), Math.abs(s.icgd), 1e-6), mx = Math.max(m, Math.abs(MI.est.ig) * 1.2);
    $('barCgs').style.width = (Math.abs(s.icgs) / mx * 100).toFixed(1) + '%';
    $('barCgd').style.width = (Math.abs(s.icgd) / mx * 100).toFixed(1) + '%';
    $('barIg').style.width = (Math.abs(s.ig) / mx * 100).toFixed(1) + '%';
    $('valCgs').textContent = fI(s.icgs); $('valCgd').textContent = fI(s.icgd); $('valIg').textContent = fI(s.ig);
  }
}

/* =================================================================
   Main loop and boot
   ================================================================= */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  try {
    const v = S.ui.view;
    if (v === 'lab') labFrame(dt);
    else if (v === 'caps') { if (dirtyCaps) drawCaps(); }
    else if (v === 'buck') buckFrame(dt);
    else if (v === 'miller') millerFrame(dt);
  } catch (err) { console.error(err); }
  requestAnimationFrame(frame);
}
function start(data) {
  if (data && data.S) S = merge(DEF(), data.S);
  LS = P.labNew(S.lab);
  setTab(S.ui.capTab);
  drawCvMini();
  syncControls();
  go(S.ui.view);
  requestAnimationFrame(frame);
}
start({});
}
