/* MOSFET capacitance lab: physics.js
   Pure calculations only. No DOM access, no rendering.
   SI units throughout: V, A, F, C, s, ohm.
   In the browser this file defines window.Phys; under Node it exports the same object. */
(function (root) {
'use strict';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const softplus = z => (z > 35 ? z : z < -35 ? Math.exp(z) : Math.log1p(Math.exp(z)));
const sigmoid = z => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
const approach = (a, b, step) => a + clamp(b - a, -step, step);

/* ---------------------------------------------------------------
   Device model, shared by every section.
   cmode 'const'  : idealised constant capacitances (the textbook model)
   cmode 'nonlin' : voltage-dependent Cgd and Cds (closer to a real device)
   --------------------------------------------------------------- */
const DEVICE = {
  cmode: 'const',
  cgd: 100e-12,   // constant-mode Cgd
  cox: 800e-12,   // voltage-dependent mode: Cgd when the gate is above the drain (oxide only)
  v0: 0.22,       // voltage-dependent mode: depletion knee of the drift region under the gate
  cgs: 900e-12,   // gate-source, treated as constant in both modes (mostly oxide)
  cds: 250e-12,   // constant-mode Cds
  cj0: 1500e-12,  // voltage-dependent mode: body-diode junction capacitance at 0 V
  vbi: 0.7,       // junction built-in voltage
  vth: 3.0,       // threshold voltage
  k: 2.2          // square-law transconductance parameter, A/V^2
};

/* Cgd. The gate-side charge is referenced to zero at Vgd = 0.
   Voltage-dependent mode: MOS capacitor on n- silicon.
   Vgd >= 0 : accumulation, Cgd = Cox (oxide only)
   Vgd <  0 : depletion, Cgd = Cox / sqrt(1 - Vgd/V0)  (oxide in series with a widening depletion layer) */
function qgd(vgd, d) {
  if (d.cmode !== 'nonlin') return d.cgd * vgd;
  if (vgd >= 0) return d.cox * vgd;
  return -2 * d.cox * d.v0 * (Math.sqrt(1 - vgd / d.v0) - 1);
}
function cgd(vgd, d) {
  if (d.cmode !== 'nonlin') return d.cgd;
  return vgd >= 0 ? d.cox : d.cox / Math.sqrt(1 - vgd / d.v0);
}
/* Cds: body-diode junction depletion capacitance, Cj0 / sqrt(1 + Vds/Vbi) */
function qds(vds, d) {
  if (d.cmode !== 'nonlin') return d.cds * vds;
  if (vds <= 0) return d.cj0 * vds;
  return 2 * d.cj0 * d.vbi * (Math.sqrt(1 + vds / d.vbi) - 1);
}
function cds(vds, d) {
  if (d.cmode !== 'nonlin') return d.cds;
  return vds <= 0 ? d.cj0 : d.cj0 / Math.sqrt(1 + vds / d.vbi);
}
const qgs = (vgs, d) => d.cgs * vgs;

/* Small-signal capacitances at a bias point, and the datasheet trio */
function caps(vgs, vds, d) {
  const g = cgd(vgs - vds, d), s = d.cgs, o = cds(vds, d);
  return { cgs: s, cgd: g, cds: o, ciss: s + g, coss: o + g, crss: g };
}
/* Datasheet-style curves: measured with Vgs = 0, so Vgd = -Vds */
function datasheetCurves(d, vmax, n) {
  const out = { v: [], ciss: [], coss: [], crss: [] };
  for (let i = 0; i <= n; i++) {
    const v = vmax * i / n, c = caps(0, v, d);
    out.v.push(v); out.ciss.push(c.ciss); out.coss.push(c.coss); out.crss.push(c.crss);
  }
  return out;
}

/* Channel current, drain to source. Square law with a smooth threshold.
   Returns current, transconductance gm = dI/dVgs and output conductance gds = dI/dVds. */
function channel(vgs, vds, d) {
  const nvt = 0.08, lam = 0.002, K = d.k;
  const z = (vgs - d.vth) / nvt;
  const vov = nvt * softplus(z), dvov = sigmoid(z);
  const s = vds >= 0 ? 1 : -1, v = Math.abs(vds);
  let i, gm, gds;
  if (v >= vov) {
    i = K * vov * vov * (1 + lam * v);
    gm = 2 * K * vov * (1 + lam * v) * dvov;
    gds = K * vov * vov * lam;
  } else {
    const f = 2 * vov * v - v * v;
    i = K * f * (1 + lam * v);
    gm = 2 * K * v * (1 + lam * v) * dvov;
    gds = K * (2 * vov - 2 * v) * (1 + lam * v) + K * f * lam;
  }
  const gl = 1e-6;
  return { i: s * i + gl * vds, gm: s * gm, gds: gds + gl };
}
function rdsOn(vgs, d) {
  const vov = 0.08 * softplus((vgs - d.vth) / 0.08);
  return 1 / (2 * d.k * Math.max(vov, 1e-6));
}
function vPlateau(il, d) { return d.vth + Math.sqrt(Math.max(il, 0) / d.k); }

/* Freewheel diode: anode at ground, cathode at the switch node vs.
   Smooth knee: about 0.5 V at 5 A. No reverse recovery. */
const DIODE = { vf0: 0.4, rd: 0.02, vt: 0.03 };
function diode(vs) {
  const z = (-vs - DIODE.vf0) / DIODE.vt;
  return { i: (DIODE.vt / DIODE.rd) * softplus(z), di: -(1 / DIODE.rd) * sigmoid(z) };
}

/* ---------------------------------------------------------------
   1. Cgd lab: gate node + ideal drain source.
   Source is grounded, so V(G) = Vgs.
   The gate node charge is Qn = Cgs*Vg (optional) + Qgd(Vg - Vd).
   Driver connected : Qn(new) - Qn(old) = h * (Vdrv - Vg)/Rg   (backward Euler)
   Driver removed   : Qn(new) = Qn(old)                       (exact charge conservation)
   The channel current is deliberately ignored here: the lab isolates the capacitances.
   --------------------------------------------------------------- */
function labNew(p) {
  return { t: 0, vd: p.vdT, vdrv: p.vgT, vg: p.vgT, ig: 0, icgd: 0, icgs: 0, dvd: 0, dvg: 0, qmeter: 0, qmCgd: 0, qmCgs: 0 };
}
function labStep(s, p, d, h) {
  const vd0 = s.vd, vg0 = s.vg;
  const vd1 = approach(vd0, p.vdT, p.slewD * h);
  const vdrv1 = approach(s.vdrv, p.vgT, p.slewG * h);
  const cs = p.cgsOn ? d.cgs : 0;
  const qn = (vg, vd) => cs * vg + qgd(vg - vd, d);
  const q0 = qn(vg0, vd0);
  let x = vg0 + (p.connected ? 0 : (vd1 - vd0) * cgd(vg0 - vd0, d) / (cs + cgd(vg0 - vd0, d)));
  for (let it = 0; it < 60; it++) {
    let f = qn(x, vd1) - q0, fp = cs + cgd(x - vd1, d);
    if (p.connected) { f -= h * (vdrv1 - x) / p.rg; fp += h / p.rg; }
    const dx = clamp(-f / fp, -5, 5);
    x += dx;
    if (Math.abs(dx) < 1e-11) break;
  }
  const dqgd = qgd(x - vd1, d) - qgd(vg0 - vd0, d), dqgs = cs * (x - vg0);
  s.ig = p.connected ? (vdrv1 - x) / p.rg : 0;
  s.icgd = dqgd / h;
  s.icgs = dqgs / h;
  s.dvd = (vd1 - vd0) / h;
  s.dvg = (x - vg0) / h;
  s.qmeter += s.ig * h;
  s.qmCgd += dqgd;
  s.qmCgs += dqgs;
  s.vd = vd1; s.vdrv = vdrv1; s.vg = x; s.t += h;
  return s;
}
function labSettled(s, p) {
  return Math.abs(s.vd - p.vdT) < 1e-3 && Math.abs(s.vdrv - p.vgT) < 1e-3 && Math.abs(s.ig) < 2e-4;
}

/* ---------------------------------------------------------------
   2. Switching: high-side N-MOSFET in a buck converter.
   Nodes: gate (vg, to ground) and switch node (vs). Drain = Vin.
   Bootstrap driver referenced to the switch node: output = vs + Vdrv*u, through Rg.
   Elements: Cgs, Cgd, Cds, channel, freewheel diode + its capacitance Cj, inductor current IL.
   Integration: backward Euler on charges, Newton on (vg, vs), adaptive step.
   --------------------------------------------------------------- */
const CIRCUIT = { vin: 24, iout: 5, vdrv: 10, rg: 10, fsw: 200e3, duty: 0.5, cj: 150e-12, ripple: 0.4 };

function solveStep(d, c, h, u, vg0, vs0, il0, dyn, L, vout) {
  const vin = c.vin, rg = c.rg, cj = c.cj, vdrv = c.vdrv;
  const Qgs0 = qgs(vg0 - vs0, d), Qgd0 = qgd(vg0 - vin, d), Qds0 = qds(vin - vs0, d), Qcj0 = cj * vs0;
  let x1 = vg0, x2 = vs0;
  for (let it = 0; it < 60; it++) {
    const vgs = x1 - x2, vgd = x1 - vin, vds = vin - x2;
    const ig = (x2 + vdrv * u - x1) / rg;
    const ch = channel(vgs, vds, d), di = diode(x2);
    const ilN = dyn ? il0 + h * (x2 - vout) / L : il0;
    const dQgs = qgs(vgs, d) - Qgs0;
    const F1 = dQgs + (qgd(vgd, d) - Qgd0) - h * ig;
    const F2 = h * ch.i + (qds(vds, d) - Qds0) + dQgs + h * di.i - (cj * x2 - Qcj0) - h * ilN - h * ig;
    const Cs = d.cgs, Cg = cgd(vgd, d), Co = cds(vds, d);
    const a11 = Cs + Cg + h / rg, a12 = -Cs - h / rg;
    const a21 = h * ch.gm + Cs + h / rg;
    const a22 = -h * (ch.gm + ch.gds) - Co - Cs + h * di.di - cj - (dyn ? h * h / L : 0) - h / rg;
    const det = a11 * a22 - a12 * a21;
    if (!isFinite(det) || det === 0) return { ok: false };
    let d1 = -(F1 * a22 - a12 * F2) / det;
    let d2 = -(a11 * F2 - a21 * F1) / det;
    const m = Math.max(Math.abs(d1), Math.abs(d2));
    if (m > 2) { d1 *= 2 / m; d2 *= 2 / m; }
    x1 += d1; x2 += d2;
    if (!isFinite(x1) || !isFinite(x2)) return { ok: false };
    if (Math.abs(d1) < 1e-7 && Math.abs(d2) < 1e-7) return { ok: true, vg: x1, vs: x2 };
  }
  return { ok: false };
}

/* Steady state with the gate fully on or fully off and a given inductor current */
function steady(d, c, on, il) {
  const vgs = on ? c.vdrv : 0;
  let vs = on ? c.vin - 0.05 : -0.5;
  for (let it = 0; it < 200; it++) {
    const ch = channel(vgs, c.vin - vs, d), di = diode(vs);
    const f = ch.i + di.i - il, fp = -ch.gds + di.di;
    const dv = clamp(-f / fp, -2, 2);
    vs += dv;
    if (Math.abs(dv) < 1e-10) break;
  }
  return { vg: vs + vgs, vs, il };
}

const KEYS = ['t', 'vg', 'vs', 'vgs', 'vds', 'vgd', 'ig', 'icgd', 'icgs', 'icds', 'icj', 'id', 'ifw', 'il', 'u', 'qg'];

function transient(o) {
  const d = o.d, c = o.c, vin = c.vin, rg = c.rg, vdrv = c.vdrv;
  const dyn = !!o.dyn, L = o.L || 1, vout = o.vout || 0;
  const hMax = o.hMax || 1e-9, hMin = 1e-14;
  const breaks = (o.breaks || []).filter(b => b > o.t0 && b < o.t1).sort((a, b) => a - b);
  const A = {}; KEYS.forEach(k => { A[k] = []; });
  let qg = 0;
  const rec = (t, vg, vs, il, ig, icgd, icgs, icds, icj, id, ifw, u) => {
    A.t.push(t); A.vg.push(vg); A.vs.push(vs); A.vgs.push(vg - vs); A.vds.push(vin - vs); A.vgd.push(vg - vin);
    A.ig.push(ig); A.icgd.push(icgd); A.icgs.push(icgs); A.icds.push(icds); A.icj.push(icj); A.id.push(id); A.ifw.push(ifw);
    A.il.push(il); A.u.push(u); A.qg.push(qg);
  };
  let t = o.t0, vg = o.x0.vg, vs = o.x0.vs, il = o.x0.il;
  {
    const u0 = o.u(t), ch = channel(vg - vs, vin - vs, d), di = diode(vs);
    rec(t, vg, vs, il, (vs + vdrv * u0 - vg) / rg, 0, 0, 0, 0, ch.i, di.i, u0);
  }
  let h = 2e-11, bi = 0, ok = true, guard = 0;
  while (t < o.t1 - 1e-15 && guard++ < 400000) {
    while (bi < breaks.length && breaks[bi] <= t + 1e-15) bi++;
    const tNext = bi < breaks.length ? breaks[bi] : o.t1;
    const hTry = Math.min(h, hMax, tNext - t);
    const hits = bi < breaks.length && t + hTry >= tNext - 1e-15;
    const um = o.u(t + hTry / 2);
    const r = solveStep(d, c, hTry, um, vg, vs, il, dyn, L, vout);
    const dvgs = r.ok ? Math.abs((r.vg - r.vs) - (vg - vs)) : Infinity;
    const dvs = r.ok ? Math.abs(r.vs - vs) : Infinity;
    if ((dvgs > 0.1 || dvs > 0.5) && hTry > hMin * 1.01) { h = Math.max(hMin, hTry / 3); continue; }
    if (!r.ok) { ok = false; break; }
    const icgs = (qgs(r.vg - r.vs, d) - qgs(vg - vs, d)) / hTry;
    const icgd = (qgd(r.vg - vin, d) - qgd(vg - vin, d)) / hTry;
    const icds = (qds(vin - r.vs, d) - qds(vin - vs, d)) / hTry;
    const icj = c.cj * (r.vs - vs) / hTry;
    const ig = (r.vs + vdrv * um - r.vg) / rg;
    const ilN = dyn ? il + hTry * (r.vs - vout) / L : il;
    const ch = channel(r.vg - r.vs, vin - r.vs, d), di = diode(r.vs);
    qg += ig * hTry;
    t += hTry; vg = r.vg; vs = r.vs; il = ilN;
    rec(t, vg, vs, il, ig, icgd, icgs, icds, icj, ch.i, di.i, um);
    const ratio = Math.max(dvgs / 0.1, dvs / 0.5);
    h = hits ? 2e-11 : hTry * (ratio < 0.25 ? 2 : ratio < 0.5 ? 1.4 : 1);
  }
  const R = { ok, n: A.t.length };
  KEYS.forEach(k => { R[k] = Float64Array.from(A[k]); });
  return R;
}

/* One switching edge with the inductor treated as a constant current (valid over nanoseconds) */
function simEdge(d, c, edge, tPre, tPost) {
  const x0 = steady(d, c, edge === 'off', c.iout);
  const u = edge === 'on' ? (t => (t >= 0 ? 1 : 0)) : (t => (t >= 0 ? 0 : 1));
  const R = transient({ d, c, t0: -tPre, t1: tPost, u, breaks: [0], x0, hMax: 2e-9 });
  R.edge = edge; R.il0 = c.iout;
  return R;
}

/* Inductance sized for the chosen ripple fraction of the load current */
function inductance(c) {
  const vout = c.duty * c.vin;
  return (c.vin - vout) * c.duty / (c.fsw * c.ripple * Math.max(c.iout, 0.1));
}

/* One steady-state PWM period, iterated for volt-second balance, then tiled three times (-T..2T) */
function simPeriod(d, c) {
  const T = 1 / c.fsw, ton = c.duty * T, L = inductance(c);
  let vout = c.duty * c.vin, ilv = c.iout * (1 - c.ripple / 2), R = null;
  for (let k = 0; k < 4; k++) {
    const x0 = steady(d, c, false, ilv);
    R = transient({ d, c, t0: 0, t1: T, u: t => (t < ton ? 1 : 0), breaks: [ton], x0, dyn: true, L, vout, hMax: 5e-9 });
    let svs = 0, sil = 0;
    for (let i = 1; i < R.n; i++) {
      const dt = R.t[i] - R.t[i - 1];
      svs += 0.5 * (R.vs[i] + R.vs[i - 1]) * dt;
      sil += 0.5 * (R.il[i] + R.il[i - 1]) * dt;
    }
    const nv = svs / T;
    ilv += c.iout - sil / T;
    if (Math.abs(nv - vout) < 1e-4 && Math.abs(c.iout - sil / T) < 1e-4) { vout = nv; break; }
    vout = nv;
  }
  const out = tile(R, T);
  out.T = T; out.ton = ton; out.L = L; out.vout = vout; out.ok = R.ok;
  return out;
}
function tile(R, T) {
  const out = { n: 0 };
  KEYS.forEach(k => { out[k] = []; });
  for (let p = -1; p <= 1; p++) {
    const qOff = p * (R.qg[R.n - 1] - R.qg[0]);
    for (let i = (p === -1 ? 0 : 1); i < R.n; i++) {
      KEYS.forEach(k => {
        let v = R[k][i];
        if (k === 't') v += p * T;
        if (k === 'qg') v += qOff;
        out[k].push(v);
      });
    }
  }
  KEYS.forEach(k => { out[k] = Float64Array.from(out[k]); });
  out.n = out.t.length;
  return out;
}

/* Linear interpolation of every signal at time t */
function lowerIndex(ta, t) {
  let lo = 0, hi = ta.length - 1;
  if (t <= ta[0]) return 0;
  if (t >= ta[hi]) return hi - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ta[m] <= t) lo = m; else hi = m; }
  return lo;
}
function sampleAt(R, t) {
  const i = lowerIndex(R.t, t), j = Math.min(i + 1, R.n - 1);
  const span = R.t[j] - R.t[i], f = span > 0 ? clamp((t - R.t[i]) / span, 0, 1) : 0;
  const o = {};
  KEYS.forEach(k => { o[k] = R[k][i] + (R[k][j] - R[k][i]) * f; });
  o.t = t;
  return o;
}

/* Peak-detect decimation, like a scope: min and max of each time bucket, so narrow spikes survive */
function decimate(ta, ya, t0, t1, nb, xs) {
  const out = [];
  if (!ta.length) return out;
  const i0 = Math.max(0, lowerIndex(ta, t0)), i1 = Math.min(ta.length - 1, lowerIndex(ta, t1) + 1);
  if (i1 - i0 <= nb * 2) {
    for (let i = i0; i <= i1; i++) out.push({ x: ta[i] * xs, y: ya[i] });
    return out;
  }
  const bw = (t1 - t0) / nb;
  let b = -1, mn = 0, mx = 0, tmn = 0, tmx = 0;
  const flush = () => {
    if (b < 0) return;
    if (tmn <= tmx) { out.push({ x: tmn * xs, y: mn }); if (tmx !== tmn) out.push({ x: tmx * xs, y: mx }); }
    else { out.push({ x: tmx * xs, y: mx }); out.push({ x: tmn * xs, y: mn }); }
  };
  for (let i = i0; i <= i1; i++) {
    const nbk = Math.floor((ta[i] - t0) / bw);
    if (nbk !== b) { flush(); b = nbk; mn = mx = ya[i]; tmn = tmx = ta[i]; }
    else { if (ya[i] < mn) { mn = ya[i]; tmn = ta[i]; } if (ya[i] > mx) { mx = ya[i]; tmx = ta[i]; } }
  }
  flush();
  return out;
}

/* ---------------------------------------------------------------
   3. Miller analysis: phases detected in a simulated edge, plus textbook estimates
   --------------------------------------------------------------- */
function firstIndex(R, from, test) {
  for (let i = from; i < R.n; i++) if (test(i)) return i;
  return -1;
}
function phases(R, d, c) {
  const i0 = firstIndex(R, 0, i => R.t[i] >= 0);
  if (i0 < 0) return null;
  const vin = c.vin, vdsHi = R.vds[i0];
  const P = { edge: R.edge, t: [0] };
  if (R.edge === 'on') {
    const i1 = firstIndex(R, i0, i => R.vgs[i] >= d.vth);
    const i2 = firstIndex(R, Math.max(i1, i0), i => R.vds[i] <= vdsHi - 0.03 * vin);
    const im = firstIndex(R, Math.max(i2, i0), i => R.vds[i] <= vin / 2);
    if (i1 < 0 || i2 < 0 || im < 0) return null;
    const vgp = R.vgs[im];
    const i3 = firstIndex(R, im, i => R.vgs[i] >= vgp + Math.min(0.5, 0.15 * (c.vdrv - vgp)));
    const i4 = firstIndex(R, Math.max(i3, im), i => R.vgs[i] >= 0.9 * c.vdrv);
    if (i3 < 0 || i4 < 0) return null;
    P.t.push(R.t[i1], R.t[i2], R.t[i3], R.t[i4]);
    P.idx = [i0, i1, i2, i3, i4]; P.vgp = vgp; P.igp = R.ig[im]; P.dvdt = -(R.icgd[im] / cgd(R.vgd[im], d));
    P.names = ['Turn-on delay', 'Current rise', 'Miller plateau', 'Gate overdrive'];
  } else {
    const vdsLo = vdsHi;
    const i1 = firstIndex(R, i0, i => R.vds[i] >= vdsLo + 0.03 * vin);
    const im = firstIndex(R, Math.max(i1, i0), i => R.vds[i] >= vin / 2);
    const i2 = firstIndex(R, Math.max(im, i0), i => R.vds[i] >= 0.97 * (vin + 0.4));
    const i3 = firstIndex(R, Math.max(i2, i0), i => R.id[i] <= 0.02 * Math.max(c.iout, 0.1));
    const i4 = firstIndex(R, Math.max(i3, i0), i => R.vgs[i] <= 0.1 * c.vdrv);
    if (i1 < 0 || im < 0 || i2 < 0 || i3 < 0 || i4 < 0) return null;
    P.t.push(R.t[i1], R.t[i2], R.t[i3], R.t[i4]);
    P.idx = [i0, i1, i2, i3, i4]; P.vgp = R.vgs[im]; P.igp = R.ig[im]; P.dvdt = -(R.icgd[im] / cgd(R.vgd[im], d));
    P.names = ['Turn-off delay', 'Miller plateau', 'Current fall', 'Gate discharge'];
  }
  const a = P.idx[R.edge === 'on' ? 2 : 1], b = P.idx[R.edge === 'on' ? 3 : 2];
  P.qgd = Math.abs(R.qg[b] - R.qg[a]);                       // gate charge delivered across the plateau
  P.qgdCgd = Math.abs(qgd(R.vgd[b], d) - qgd(R.vgd[a], d));  // of which stored in Cgd
  P.qtot = Math.abs(R.qg[R.n - 1] - R.qg[i0]);
  P.tv = R.t[b] - R.t[a];
  return P;
}

/* Textbook estimates (charge-based, so they also work for the voltage-dependent model) */
function estimates(d, c, edge) {
  const il = c.iout, vin = c.vin, vdrv = c.vdrv, rg = c.rg;
  const vgp = vPlateau(il, d);
  const vf = 0.4 + DIODE.rd * il;
  const vdsOn = il * rdsOn(vdrv, d);
  const vdsOff = vin + vf;
  const cOff = d.cgs + cgd(-vin, d);
  const cOn = d.cgs + cgd(vdrv - vdsOn, d);
  const qgd_ = qgd(vgp - vdsOn, d) - qgd(vgp - vdsOff, d);
  const e = { vgp, vdsOn, vdsOff, qgd: qgd_, ciss: cOff, cissOn: cOn };
  if (edge === 'on') {
    const tau = rg * cOff;
    e.tau = tau;
    e.td = tau * Math.log(vdrv / (vdrv - d.vth));
    e.ti = tau * Math.log((vdrv - d.vth) / Math.max(vdrv - vgp, 1e-3));
    e.ig = (vdrv - vgp) / rg;
    e.tv = qgd_ / Math.max(e.ig, 1e-6);
    e.energy = 0.5 * vin * il * (e.ti + e.tv);
  } else {
    const tau = rg * cOn;
    e.tau = tau;
    e.td = tau * Math.log(vdrv / vgp);
    e.ig = -vgp / rg;
    e.tv = qgd_ / Math.max(-e.ig, 1e-6);
    e.ti = rg * cOff * Math.log(vgp / d.vth);
    e.energy = 0.5 * vin * il * (e.ti + e.tv);
  }
  e.dvdt = Math.abs(e.ig) / cgd(vgp - vin / 2, d);
  e.qg = (d.cgs * vgp + qgd(vgp - vin, d) - qgd(-vin, d)) + qgd_ + (d.cgs * (vdrv - vgp) + qgd(vdrv - vdsOn, d) - qgd(vgp - vdsOn, d));
  return e;
}

const Phys = {
  DEVICE, CIRCUIT, DIODE, clamp, approach,
  qgd, cgd, qds, cds, qgs, caps, datasheetCurves,
  channel, rdsOn, vPlateau, diode,
  labNew, labStep, labSettled,
  steady, transient, simEdge, simPeriod, inductance, sampleAt, decimate, phases, estimates
};
if (typeof module !== 'undefined' && module.exports) module.exports = Phys;
else root.Phys = Phys;
})(typeof window !== 'undefined' ? window : globalThis);
