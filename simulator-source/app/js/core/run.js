/* Running the simulation: parameters, load, automatic duty cycle, device models, driver, losses and the converter's
   operating point. The equations and the order of the steps follow version 1; the results of a run are in S.SIM and S.MET. */
import { makeSim, computeMetrics, analytic, lb, MAXPTS } from '../engine/converter.js';
import { MOSM } from '../engine/mosfet.js';
import { hbSteady, dutyFor, designHB } from '../engine/steady.js';
import { GDLIB, HOT, CONTROLLERS } from '../engine/parts.js';
import { val as dval, rdsMaxOf } from '../engine/device.js';
import { S, PV, PI, PARAMS, PRESETS, PRESET_NAMES, CTX0, SPEC0, emit, log, mark } from './state.js';
import { getDev, modelOf, getPart, mosfetSummary, isReady } from './library.js';
import { si, r3, r5, fT, esc } from './format.js';

const { LOAD, REG, MS, DRV, GDS, TH, CTX, SPEC } = S;
export const gdDev = () => { const g = GDLIB[GDS.sel]; return g ? (g.custom && S.GDOWN ? Object.assign(g, S.GDOWN, { custom: true }) : g) : null; };
export const ctrlPart = () => getPart('ctrl', S.SEL.ctrl) || CONTROLLERS[0];
export const dMax = () => Math.min(0.49, ctrlPart().dmax || 0.49);
export const activeDev = () => (MS.active ? getDev(MS.active) : null);
export const activeModel = () => modelOf(activeDev());

/* ---------- parameters handed to the engine ---------- */
export function getP() {
  const o = {}; for (const p of PARAMS) o[p.k] = PV[p.k] * p.sc;
  o.rdsHot = o.rds * (1 + 0.006 * (PV.tj - 25));
  const m = activeModel();
  if (m) { const r = m.rdsAt(PV.tj); if (Number.isFinite(r)) o.rdsHot = r; o.dDsw = m.sim.delays ? MS.dD || 0 : 0; if (m.sim.diode && m.vsd > 0) o.vsd = m.vsd; }
  const g = gdParams(o); if (g) { o.gd = g; const u = gdDev(); o.dDdrv = (u.tdoff - u.tdon) * 1e-9 * o.fs; if (o.dDdrv) o.dDsw = (o.dDsw || 0) + o.dDdrv; }
  return o;
}
export function putParam(k, v) { const p = PI[k]; PV[k] = Math.min(p.max, Math.max(p.min, v)); }

/* ---------- load: set by current (default) or by resistance ---------- */
function vPred(P, Io) { const Vg = P.n * P.vin / 2, D = Math.min(0.499, P.D + (P.dDsw || 0)), vd = D * D * Vg * Vg / (D * D * Vg + Io * P.L * P.fs); return Math.max(vd, 2 * D * Vg) - (S.MODEL === 'avg' ? 0 : P.vf || 0); }
export function syncLoad() {
  if (LOAD.set !== 'I' || LOAD.keepR) return;
  const V = REG.active && REG.vo > 0 ? REG.vo : vPred(getP(), PV.Io) - (S.MODEL === 'avg' ? 0 : LOAD.drop); if (!(V > 0 && PV.Io > 0)) return;
  const R = V / PV.Io; if (Math.abs(R - PV.R) / PV.R > (REG.active ? 2e-5 : 0.002)) PV.R = Math.min(PI.R.max, Math.max(PI.R.min, r5(R)));
}
function newSim() { const P = getP(); if (!(P.D > 0 && P.D < 0.5)) return { error: 'Each switch’s duty cycle must be between 0 and 0.5.' }; return makeSim(P, S.MODEL); }
/* with D fixed by hand, losses move Vo a little: rerun with the resistance that gives the entered current */
function trimLoad(s) {
  if (LOAD.set !== 'I' || LOAD.keepR || REG.active || S.MODEL !== 'sw') return s;
  for (let k = 0; k < 3; k++) {
    const m = computeMetrics(s, S.BAND); if (!m.valid || !m.settledOk || Math.abs(m.io - PV.Io) / PV.Io < 0.002) break;
    LOAD.drop = vPred(getP(), PV.Io) - m.vss; PV.R = Math.min(PI.R.max, Math.max(PI.R.min, r5(m.vss / PV.Io))); const q = newSim(); if (q.error) break; q.runAll(); s = q;
  }
  return s;
}
function loadAfterRun() {
  const M = S.MET; if (M && M.valid) { if (LOAD.keepR || LOAD.set === 'R') PV.Io = r5(REG.active && REG.vo ? REG.vo / PV.R : M.io); PV.Vo = r5(REG.active && REG.vo ? REG.vo : M.vss); }
  LOAD.keepR = false;
}

/* ---------- automatic duty cycle ---------- */
function computeRegD() {
  syncLoad(); const Dm = dMax(), P0 = S.MODEL === 'avg' ? { ...getP(), vf: 0 } : getP(), r = dutyFor(P0, REG.vo, Dm); let D = Math.min(Dm, Math.max(0.002, r.D - (P0.dDsw || 0))), trims = 0;
  const lossy = P0.rdsHot > 0 || P0.dcr > 0 || P0.Lk > 0 || !!P0.dDsw;   // VF is already inside the equation; other losses need a trim
  if (S.MODEL === 'sw' && r.ok && lossy) {
    for (let it = 0; it < 3; it++) {
      PV.D = D; const P = getP(), s = makeSim(P, 'sw'); if (s.error) break; s.runAll();
      const m = computeMetrics(s, 0.003); if (!m.valid || !m.settledOk) break;
      const err = REG.vo - m.vss; if (Math.abs(err) / REG.vo < 0.0007) break;
      const sl = (hbSteady({ ...P, D: D + 1e-3 }).Vo - hbSteady({ ...P, D }).Vo) / 1e-3; if (!(sl > 0)) break;
      D = Math.min(Dm, Math.max(0.002, D + err / sl)); trims++;
    }
  }
  REG.info = { ...r, Dset: D, trims }; putParam('D', +D.toFixed(5)); return D;
}
export function fitTurns() {
  const P = getP(), lim = Math.min(0.45, dMax()), r = dutyFor(P, REG.vo, dMax()); if (r.ok && r.D <= lim) return false;
  const need = (REG.vo + (P.vf || 0)) / (0.4 * P.vin), e = 10 ** (Math.floor(Math.log10(need)) - 2), n = +(Math.ceil(need / e) * e).toPrecision(3); if (n <= PV.n) return false;
  REG.n0 = PV.n; putParam('n', n); S.SEL.xfmr = 'custom'; return true;
}
export function setVo(v) {
  if (!(v > 0)) return; if (!LOAD.chg) LOAD.chg = { D: PV.D, R: PV.R, n: PV.n, Io: PV.Io, Vo: REG.active && REG.vo ? REG.vo : S.MET && S.MET.valid ? S.MET.vss : PV.Vo };
  if (REG.n0 != null) { putParam('n', REG.n0); REG.n0 = null; }
  if (REG.mode === 'manual') REG.mode = 'auto'; REG.vo = v; REG.userTarget = true; REG.active = true; PV.Vo = v; LOAD.keepR = false;
  if (LOAD.set === 'I') syncLoad(); if (LOAD.autoN) fitTurns();
}
function voDone() {
  const c = LOAD.chg, M = S.MET; LOAD.chg = null; if (!c || !M || !M.valid) return;
  const f = (x, y, d) => (Math.abs(x - y) > 1e-4 * Math.abs(y) ? `${d(x)} → ${d(y)}` : null), L = [], a = f(c.D, PV.D, (x) => (+x).toFixed(4)), b = f(c.R, PV.R, (x) => si(x, 'Ω')), i = f(c.Io, PV.Io, (x) => si(x, 'A')), n = f(c.n, PV.n, (x) => (+x).toPrecision(3));
  if (a) L.push('D ' + a); if (b) L.push('R ' + b); if (i) L.push('I<sub>o</sub> ' + i); if (n) L.push('turns ratio ' + n);
  const w = []; const q = getPart('cap', S.SEL.cap); if (q && q.v < 1.2 * PV.Vo) w.push(`${esc(q.pn)} is rated ${q.v} V, too low for ${si(PV.Vo, 'V', 3)}`); if (REG.info && !REG.info.ok) w.push(`the converter cannot reach ${si(REG.vo, 'V')} with n = ${PV.n}`);
  log(w.length ? 'warn' : 'info', `Output set to <b>${si(REG.vo, 'V')}</b>${L.length ? ': ' + L.join(', ') : ''}.${w.length ? ' Check: ' + w.join('; ') + '.' : ''}`);
  if (n) emit('toast', `${si(REG.vo, 'V')} needs more duty cycle than ${Math.min(0.45, dMax())} with n = ${c.n}, so the turns ratio is now ${PV.n} (D = ${PV.D}). A lower output voltage brings the original ratio back.`);
}
export function setRegMode(m) {
  REG.mode = m;
  if (m === 'manual') { REG.active = false; emit('params'); mark(); return; }
  if (m === 'always') { REG.vo = REG.vo || (S.MET && S.MET.valid ? S.MET.vss : 48); REG.active = true; runFull(false); return; }
  REG.active = false; REG.vo = null; REG.userTarget = false; runFull(false);
}

/* ---------- a complete run ---------- */
let busy = false;
export function runFull(fit) {
  if (busy) return; busy = true; clearTimeout(timer); stopAnim(true); S.PAUSED = false; const notes = [];
  try {
    const t0 = performance.now(); let s, latched = false, extended = false;
    for (let g = 0; g < 12; g++) {
      if (REG.active) computeRegD(); syncLoad(); s = newSim(); if (s.error) { log('error', s.error); emit('params'); return; }
      s.runAll(); s = trimLoad(s); take(s);
      if (g < 6 && converge()) continue;
      if (!latched && !REG.active && latchDcm(notes)) { latched = true; continue; }
      if (!extended && extendStop(notes)) { extended = true; continue; }
      break;
    }
    S.lastMs = performance.now() - t0; finish(fit);
  } finally { busy = false; }
  notes.forEach((n) => { log('info', n, true); emit('toast', n); }); voDone(); mark();
}
function take(s) { S.SIM = s; S.MET = computeMetrics(s, S.BAND); S.ANA = analytic(s.P, S.BAND, s.B.t[s.B.n - 1]); MS.op = swOp(); MS.cur = activeDev() ? evalDev(activeDev(), MS.op) : null; loadAfterRun(); }
/* the switching delays shift the effective duty cycle, and the losses heat the junction: repeat until both settle */
function converge() {
  const d = activeDev(), m = activeModel(), r = MS.cur; let again = false; if (!d || !m || !r || S.SIM.kind !== 'sw') { if (!d) MS.dD = 0; return false; }
  const dD = m.sim.delays && Number.isFinite(r.dD) ? Math.max(-0.05, Math.min(0.05, r.dD)) : 0; if (Math.abs(dD - MS.dD) > 3e-4) { MS.dD = dD; again = true; }
  if (TH.auto) { const t = thermal(); if (t && Math.abs(t.tj - PV.tj) > 0.7) { putParam('tj', +(PV.tj + 0.9 * (t.tj - PV.tj)).toFixed(1)); again = true; } }
  return again;
}
function latchDcm(notes) {
  const M = S.MET, s = S.SIM; if (!M || !M.valid) return false; const crossed = s.kind === 'sw' ? M.dcm : !!(S.ANA && S.ANA.dcmPred); if (!crossed && M.settledOk) REG.lastCcm = M.vss; if (REG.mode !== 'auto' || !crossed) return false;
  const before = M.vss; REG.vo = REG.userTarget && REG.vo ? REG.vo : REG.lastCcm || SPEC.vo || before; REG.active = true; notes.push(`The converter entered discontinuous conduction (the output rose to ${si(before, 'V')}). Automatic duty control now holds ${si(REG.vo, 'V')}.`); return true;
}
function extendStop(notes) {
  const s = S.SIM; if (!REG.active || s.kind !== 'sw' || !S.MET.valid || computeMetrics(s, 0.003).settledOk) return false;
  const cap = 0.95 * Math.floor(MAXPTS / 52) / PV.fs / 1e3, want = Math.min(cap, Math.max(2 * PV.dur * 1e-3, 8 * PV.R * PV.C * 1e-6)); if (!(want > PV.dur * 1e-3 * 1.05)) return false;
  const old = PV.dur; putParam('dur', r3(want * 1e3)); notes.push(`Stop time extended from ${old} ms to ${PV.dur} ms so the held output can settle and be checked.`); return true;
}
export function warnings() {
  const M = S.MET, s = S.SIM, w = []; if (!M || !s) return w; const P = s.P, sw = s.kind === 'sw';
  if (M.valid && !M.settledOk) w.push('The output has not settled inside the stop time; increase it.');
  if (sw && M.st.vds1.max > P.vdsmax * 1.0001) w.push(`Drain voltage ${si(M.st.vds1.max, 'V')} exceeds the ${si(P.vdsmax, 'V')} rating of Q1 and Q2.`);
  if (sw && M.vdrev > P.vrrm) w.push(`Diode reverse voltage ${si(M.vdrev, 'V')} exceeds the ${si(P.vrrm, 'V')} rating of D1 and D2.`);
  const q = getPart('cap', S.SEL.cap); if (q && M.valid && Math.max(M.pk, 1.2 * M.vss) > q.v * 1.0001) w.push(`${esc(q.pn)} is rated ${q.v} V; the output peaks at ${si(M.pk, 'V')}.`);
  const L = getPart('ind', S.SEL.ind); if (sw && L && L.isat && M.st.iL.max > L.isat) w.push(`Inductor current peaks at ${si(M.st.iL.max, 'A')} in steady state, above the ${L.isat} A saturation current of ${esc(L.pn)}.`);
  const c = ctrlPart(); if (c.fmax && PV.fs > c.fmax) w.push(`${esc(c.pn)} switches at up to ${c.fmax} kHz per output; ${PV.fs} kHz is set.`); if (PV.D > (c.dmax || 0.49) + 1e-6) w.push(`${esc(c.pn)} is limited to a duty cycle of ${c.dmax}; D is ${PV.D}.`);
  const d = activeDev(), t = thermal(); if (d && t && t.tjMax && t.tj > t.tjMax) w.push(`The calculated junction temperature ${t.tj.toFixed(0)} °C is above the ${t.tjMax} °C limit of ${esc(d.pn)}.`);
  const vg = d && dval(d, 'vgsMax'); if (vg && PV.vgs > vg) w.push(`The ${PV.vgs} V gate drive exceeds the ±${vg} V limit of ${esc(d.pn)}.`);
  w.push(...gdWarn(s)); return w;
}
function finish(fit) {
  const s = S.SIM, tE = s.B.t[s.B.n - 1], C = S.CUR; S.PAUSED = S.STALE = false;
  if (C.t1 != null && C.t1 > tE) C.t1 = null; if (C.t2 != null && C.t2 > tE) C.t2 = null;
  const W = warnings(), per = s.kind === 'sw' ? `${s.cycles.toLocaleString()} periods, ` : '';
  S.WARN = W; log(W.length ? 'warn' : 'ok', `${s.kind === 'sw' ? 'Switching' : 'Averaged'} run: ${per}${s.B.n.toLocaleString()} samples in ${Math.max(1, Math.round(S.lastMs))} ms${S.MET.valid ? `, output ${si(S.MET.vss, 'V')}` : ''}.${W.length ? ' ' + W.join(' ') : ''}`);
  emit('run', { fit: !!fit }); emit('params');
}
let timer = 0;
export function scheduleRun(ms = 170) { clearTimeout(timer); if (!S.AUTO) { S.STALE = true; emit('stale'); mark(); return; } timer = setTimeout(() => runFull(false), ms); }

/* ---------- animated run ---------- */
export function startAnim() {
  if (S.RUN) return;
  if (!S.PAUSED || !S.SIM || S.SIM.done) { if (REG.active) computeRegD(); else syncLoad(); const s = newSim(); if (s.error) { log('error', s.error); return; } S.SIM = s; S.MET = null; S.ANA = analytic(s.P, S.BAND, s.P.dur); Object.assign(S.VIEW, { x0: 0, x1: s.P.dur, fit: true }); emit('anim-start'); }
  S.PAUSED = false; const sim = S.SIM, budget = Math.max(2500, Math.ceil(sim.estimate / 170)), t0 = performance.now();
  const tick = () => {
    sim.step(budget); emit('progress', sim.progress()); emit('status', { level: 'run', msg: `Running: t = ${fT(sim.tNow())} of ${fT(sim.P.dur)}` });
    if (sim.done) { S.RUN = 0; S.lastMs = performance.now() - t0; const q = trimLoad(sim); take(q); if (converge()) runFull(true); else { finish(false); mark(); } emit('runstate'); } else S.RUN = requestAnimationFrame(tick);
  };
  S.RUN = requestAnimationFrame(tick); emit('runstate');
}
export function stopAnim(silent) { if (!S.RUN) return; cancelAnimationFrame(S.RUN); S.RUN = 0; S.PAUSED = !!(S.SIM && !S.SIM.done); emit('progress', 0); emit('runstate'); if (!silent && S.PAUSED) log('info', `Paused at t = ${fT(S.SIM.tNow())}. Run continues from here.`); }
/* stop: drop the unfinished run and calculate the whole transient at once */
export function finishNow() { if (S.RUN) stopAnim(true); S.PAUSED = false; runFull(true); }

/* ---------- editing ---------- */
export function setParam(k, v) {
  if (!Number.isFinite(v)) return; const p = PI[k];
  if (k === 'Vo') { if (v >= p.min) { setVo(Math.min(p.max, v)); emit('params'); scheduleRun(450); } return; }
  /* the highest input voltage, used to judge ratings, keeps its ratio to the nominal one */
  if (k === 'vin' && v > 0) CTX.vinmax = +(Math.min(p.max, v) * Math.max(1, CTX.vinmax / PV.vin)).toPrecision(4);
  putParam(k, v);
  if (k === 'Io') { LOAD.set = 'I'; LOAD.keepR = false; } else if (k === 'R') { LOAD.set = 'R'; LOAD.keepR = false; } else if (k === 'n') REG.n0 = null;
  if (k === 't0') { emit('view-fit'); emit('params'); return; }
  if ((k === 'rds' || k === 'vdsmax') && (MS.active || S.SEL.mos !== 'custom')) { S.SEL.mos = 'custom'; Object.assign(MS, { active: null, gen: null, dD: 0, cur: null }); }
  if (k === 'vf' || k === 'vrrm') S.SEL.dio = 'custom'; if (k === 'C' || k === 'esr') S.SEL.cap = 'custom'; if (k === 'L' || k === 'dcr') S.SEL.ind = 'custom'; if (k === 'n' || k === 'Lm' || k === 'Lk') S.SEL.xfmr = 'custom';
  if (k === 'D' && REG.active) { REG.active = false; if (REG.mode === 'always') REG.mode = 'manual'; }
  emit('params'); scheduleRun();
}
export function setModel(m, silent) { S.MODEL = m; emit('params'); if (!silent) runFull(true); }
export function applyPreset(name) {
  S.preset = name; Object.assign(S.SEL, { dio: 'custom', cap: 'custom', ind: 'custom', xfmr: 'custom' }); if (!MS.active) S.SEL.mos = 'custom';
  REG.active = REG.mode === 'always'; REG.lastCcm = null; REG.userTarget = false; REG.vo = REG.mode === 'always' ? (name === 'lv' ? 12 : name === 'hb750' ? 50 : 48) : null;
  for (const p of PARAMS) PV[p.k] = p.def; Object.assign(PV, PRESETS[name] || {});
  Object.assign(LOAD, { set: 'I', keepR: true, drop: 0, chg: null, note: '' }); REG.n0 = null; S.DESIGN = null;
  if (name === 'hb750') { PV.Io = 15; LOAD.keepR = false; if (REG.mode !== 'manual') { REG.active = true; REG.vo = 50; REG.userTarget = true; } }
  const d = activeDev(); if (d) { MS.gen = { rds: PV.rds, vdsmax: PV.vdsmax }; MS.dD = 0; ratings(d); S.SEL.mos = 'dev:' + d.id; }
  const sp = name === 'hb750' ? { vin: 115, vinmax: 130, vo: 50, r: 3.333, fs: 100, d: 0.34, ri: 0.2, dvo: 50, esr: 5, ts: 3, os: 10 } : name === 'lv' ? { vin: 48, vinmax: 60, vo: 12, r: 1.2, fs: 200, d: 0.4, ri: 0.3, dvo: 60, esr: 3, ts: 1, os: 10 } : { vin: 400, vinmax: name === 'real' ? 420 : 400, vo: 48, r: 4.608, fs: 100, d: 0.4, ri: 0.2, dvo: 50, esr: name === 'real' ? 5 : 0, ts: 2, os: 10 };
  Object.assign(SPEC, SPEC0, sp); SPEC.io = name === 'hb750' ? 15 : r5(sp.vo / sp.r); SPEC.r = r5(SPEC.vo / SPEC.io); Object.assign(CTX, CTX0, { vinmax: sp.vinmax, capEsr: PV.esr, dioVf: name === 'lv' ? 0.45 : name === 'hb750' ? 0.9 : 0.85 });
  emit('params'); runFull(true); log('info', `Example loaded: ${PRESET_NAMES[name]}.`, true);
}

/* ---------- MOSFET in the circuit ---------- */
function ratings(d) { const rm = rdsMaxOf(d); if (rm) putParam('rds', rm); const v = dval(d, 'vds'); if (v) putParam('vdsmax', v); }
export function loadDev(id, quiet) {
  const d = getDev(id); if (!d) return false; if (!isReady(d)) { emit('toast', `${esc(d.pn)} has no finished model yet. Complete it in the Component workspace first.`); return false; }
  if (!MS.active) MS.gen = { rds: PV.rds, vdsmax: PV.vdsmax };
  Object.assign(MS, { active: id, dD: 0, cur: null }); ratings(d); S.SEL.mos = 'dev:' + id; runFull(false);
  if (!quiet) log('info', `${esc(d.pn)} now models Q1 and Q2: on-resistance over temperature, switching delays and energies, body diode and ratings act in the simulation.`); return true;
}
export function unloadDev(silent) { if (!MS.active) return; if (MS.gen) { putParam('rds', MS.gen.rds); putParam('vdsmax', MS.gen.vdsmax); } Object.assign(MS, { active: null, dD: 0, cur: null, gen: null }); S.SEL.mos = 'custom'; if (!silent) { runFull(false); log('info', 'Generic MOSFET in use again.'); } }
export function useSummary(pn) { const p = mosfetSummary(pn); if (!p) return; unloadDev(true); S.SEL.mos = pn; putParam('rds', p.rds); putParam('vdsmax', p.vds); if (PV.tj < 60) putParam('tj', 110); runFull(false); log('info', `${pn} applied: ${p.rds} mΩ maximum at 25 °C, ${p.vds} V. Only its summary values are known, so switching loss stays an estimate; import its datasheet for a full model.`); }
/* operating point of Q1 from the last switching run (or from the CCM equations for the averaged model) */
export function swOp() {
  const P = getP(), M = S.MET, sim = S.SIM, o = { Vin: P.vin, Von: P.vin / 2, Voff: P.Lk > 0 ? P.vin : P.vin / 2, Lk: P.Lk, fs: P.fs, D: P.D, tj: PV.tj, src: 'equations' };
  if (sim && sim.kind === 'sw' && M && M.valid) {
    const B = sim.B, n = B.n, j0 = lb(B.t, n, B.t[n - 1] - 1.02 * sim.T); let Ion = NaN, Ioff = NaN;
    for (let j = Math.max(1, j0); j < n; j++) if (B.md[j] === 0 && B.md[j - 1] !== 0) { Ion = P.n * B.iL[j] + B.im[j]; break; }
    for (let j = n - 2; j > j0; j--) if (B.md[j] === 0 && B.md[j + 1] !== 0) { Ioff = P.n * B.iL[j] + B.im[j]; break; }
    /* body diodes over the last five periods: current at the start of the leakage reset, whether the reset ends before the
       other switch turns on, the average, and the mean square that does not flow through the channel */
    let If = 0, done = true, q = 0, q2 = 0; const W = 5 * sim.T;
    for (let j = Math.max(1, lb(B.t, n, B.t[n - 1] - W)); j < n - 1; j++) {
      const md = B.md[j]; if (md !== 5 && md !== 8) continue; const h = B.t[j + 1] - B.t[j]; q += (Math.abs(B.ip[j]) + Math.abs(B.ip[j + 1])) / 2 * h; q2 += (B.iq1[j] ** 2 + B.iq1[j + 1] ** 2) / 2 * h;
      if (md === 5) { if (B.md[j - 1] !== 5) If = Math.max(If, Math.abs(B.ip[j])); if (B.vg1[j + 1] > 0 || B.vg2[j + 1] > 0) done = false; }
    }
    if (Number.isFinite(Ion) && Number.isFinite(Ioff)) return Object.assign(o, { Ion, Ioff, Irms: M.st.iq1.rms, IrmsCh: Math.sqrt(Math.max(0, M.st.iq1.rms ** 2 - q2 / W)), Ipk: Math.max(M.st.iq1.max, M.st.iq2.max), Iavg: M.st.iq1.avg, If, recDone: done, IdAvg: q / W / 2, src: 'switching run' });
  }
  const Io = M && M.valid ? M.io : P.n * P.D * P.vin / P.R, vo = P.n * P.D * P.vin, dIL = vo * (1 - 2 * P.D) / (2 * P.L * P.fs), dIm = (P.vin / 2) * P.D / (P.fs * P.Lm);
  return Object.assign(o, { Ion: P.n * (Io - dIL / 2) - dIm / 2, Ioff: P.n * (Io + dIL / 2) + dIm / 2, Irms: P.n * Io * Math.sqrt(P.D), IrmsCh: P.n * Io * Math.sqrt(P.D), Ipk: P.n * (Io + dIL / 2) + dIm / 2, Iavg: P.n * P.D * Io, If: 0, recDone: true, IdAvg: 0 });
}
const EV = new Map(), opKey = (o) => [o.Vin, o.Von, o.Voff, o.Ion, o.Ioff, o.Lk, o.fs, o.D].map((x) => +(+x).toPrecision(4)).join('|') + '|' + JSON.stringify(DRV) + '|' + PV.vgs;
/* both transitions of one switch, and all losses that belong to one MOSFET */
export function evalDev(d, o) {
  const m = modelOf(d); if (!m) return null; const key = d.id + '|' + m.sig + '|' + opKey(o); let r = EV.get(key);
  if (!r) {
    try { r = MOSM.evaluate(m.mp, m.flat, { Vin: o.Vin, Von: o.Von, Voff: o.Voff, Ion: o.Ion, Ioff: o.Ioff, Lk: o.Lk, Lloop: DRV.lloop * 1e-9, Ls: DRV.ls * 1e-9, Rdp: 10, vdrv: PV.vgs, Rsrc: DRV.rsrc + DRV.rgext, Rsnk: DRV.rsnk + DRV.rgext, Cext: DRV.cext * 1e-12, fs: o.fs, D: o.D }); } catch (e) { return null; }
    r.PswModel = r.Psw; if (EV.size > 90) EV.delete(EV.keys().next().value); EV.set(key, r);
  }
  const s = m.sim; r = { ...r, m, mp: m.mp, Qg: r.QGd * m.qgK }; r.Pg = r.Qg * PV.vgs * o.fs;
  if (s.loss === 'ds' && m.dsE) { r.Eon = m.dsE.eon * (o.Von * r.Ion) / (m.dsE.V * m.dsE.I); r.Eoff = m.dsE.eoff * (o.Voff * r.Ioff) / (m.dsE.V * m.dsE.I); r.lossSrc = 'datasheet'; } else { r.Eon = r.on.E; r.Eoff = r.off.E; r.lossSrc = 'model'; }
  r.Esw = r.Eon + r.Eoff; r.Psw = r.Esw * o.fs;
  const sl = o.Lk > 0 ? (o.Vin / 2 + (m.vsd || 0)) / o.Lk : 0; r.If = o.If; r.recSlope = sl; r.Qrec = s.recovery && o.recDone && o.If > 0.05 ? m.qrrAt(o.If, sl) : 0; r.Prr = r.Qrec * o.Vin / 2 * o.fs;
  r.Pbd = s.diode && m.vsd ? m.vsd * o.IdAvg : 0; r.Pcond = (s.diode ? o.IrmsCh : o.Irms) ** 2 * m.rdsAt(o.tj); r.Ptot = r.Pcond + r.Psw + r.Prr + r.Pbd;
  return r;
}
/* generic MOSFET: conduction from the entered on-resistance, switching from ½ Vin Ip tf fs */
export function genEval(o) { const tf = CTX.mosTf * 1e-9, rds = MS.gen ? MS.gen.rds : PV.rds, R = rds * 1e-3 * (1 + 0.006 * (PV.tj - 25)), Pcond = o.Irms ** 2 * R, Psw = 0.5 * o.Vin * o.Ipk * tf * o.fs; return { generic: true, R, tf, Pcond, Psw, Ptot: Pcond + Psw, Prr: 0, Pbd: 0 }; }
export function lossNow() { const M = S.MET; if (!M || !M.valid) return null; const d = activeDev(); if (d && MS.cur) return { name: d.pn, dev: d, ...MS.cur }; return { name: 'Generic MOSFET', ...genEval(swOp()) }; }
export const effSw = (Px) => { const M = S.MET; return M && M.valid && M.pout > 0 && M.eff > 0 ? M.pout / (M.pout / M.eff + 2 * Px) : NaN; };
export function effRow(Pc, Px) { const M = S.MET, s = S.SIM; if (!M || !M.valid || !(M.pout > 0) || !(M.eff > 0) || !s || s.kind !== 'sw') return NaN; const P0 = M.st.iq1.rms ** 2 * s.P.rdsHot; return M.pout / (M.pout / M.eff - 2 * P0 + 2 * (Pc + Px)); }
/* junction temperature from the losses of one MOSFET */
export function thermal() {
  const d = activeDev(), m = activeModel(), r = MS.cur; if (!d || !m || !r) return null;
  const rth = TH.hs ? (m.rthjc > 0 ? m.rthjc + TH.rcs + TH.rsa : NaN) : m.rthja > 0 ? m.rthja : NaN; if (!Number.isFinite(rth)) return null;
  return { rth, P: r.Ptot, tj: Math.min(400, TH.ta + r.Ptot * rth), tc: TH.hs ? TH.ta + r.Ptot * (TH.rcs + TH.rsa) : NaN, tjMax: m.tjMax };
}

/* ---------- gate driver ---------- */
const GQ = new Map();
export function gdQg(v) {
  const m = activeModel(), d = activeDev();
  if (m) { const id = Math.max(1, PV.n * PV.Io), vdd = PV.vin / 2, key = [d.id, m.sig, Math.round(vdd), Math.round(id), v.toFixed(1)].join('|'); if (!GQ.has(key)) { let q = NaN; try { const g = MOSM.gateCharge(m.mp, { vdd, id, vgsEnd: v }); q = g ? g.QG : NaN; } catch (e) { q = NaN; } if (GQ.size > 60) GQ.clear(); GQ.set(key, q); } const q = GQ.get(key) * m.qgK; if (q > 0) return { q, dev: d.pn }; }
  return { q: GDS.qg * 1e-9, dev: null };
}
function gdParams(P) {
  const g = gdDev(); if (!g) return null; const own = (g.iob - 0.1) * 1e-3 / 500e3, v0 = Math.max(3, P.vgs - 1);   // own: charge the high side uses for itself each cycle, from its 500 kHz operating current
  return { vcc: P.vgs, uvcOn: g.uvcOn, uvbOn: g.uvbOn, uvbOff: Math.min(g.uvbOff, g.uvbOn), tst: g.tst * 1e-6, cg: (gdQg(v0).q + own) / v0, iqb: g.iqb * 1e-3, rb: Math.max(0.01, GDS.rboot), cboot: Math.max(1e-10, GDS.cboot * 1e-6), vfb: GDS.vfb, vb0: GDS.start === 'cold' ? 0 : Math.max(0, P.vgs - GDS.vfb - 0.1), cb2: Math.max(1e-9, 2 * GDS.cbus * 1e-6) };
}
export function chooseGd(v) {
  if (!GDLIB[v]) v = 'ideal'; if (v === GDS.sel) return; if (!gdDev()) S.GDPREV = { rsrc: DRV.rsrc, rsnk: DRV.rsnk }; GDS.sel = v; const g = gdDev();
  if (g) { DRV.rsrc = g.rsrc; DRV.rsnk = g.rsnk; } else if (S.GDPREV) { Object.assign(DRV, S.GDPREV); S.GDPREV = null; }
  runFull(false); log('info', g ? `${esc(g.pn)} now drives Q1 and Q2 from a ${PV.vgs} V supply, with a bootstrap capacitor for the high side.` : 'Ideal gate drive in use: both switches follow the PWM signal exactly.', !!(S.WARN && S.WARN.length));
}
export const vt = (x, u = 'V') => (Number.isFinite(x) ? `${+(+x).toPrecision(3)} ${u}` : '—');
/* peak transformer flux of the run relative to its normal steady-state peak */
export function gdFlux(s) { const P = s.P, D = Math.min(0.499, P.D + (P.dDsw || 0)); return s.gs.imPk / ((P.vin / 2) * D / (2 * P.fs * P.Lm)); }
export function gdWarn(s) {
  const G = s && s.P.gd, q = s && s.gs, g = gdDev(); if (!G || !q || !g) return [];
  if (!q.vccOk) return [`${g.pn} stays off: its ${vt(G.vcc)} supply is below the ${vt(G.uvcOn)} lockout.`];
  if (!(q.first >= 0)) return [`Q1 never switched: the bootstrap voltage must pass ${vt(G.uvbOn)} and hold for ${si(G.tst, 's', 2)}.`];
  const w = [], f = gdFlux(s); if (q.drop) w.push(`The bootstrap voltage fell below ${vt(G.uvbOff)}, so Q1 dropped out ${q.drop} time${q.drop > 1 ? 's' : ''}.`);
  if (q.first > 0.6 / s.P.fs && f > 2) w.push(`Q1 first switched at ${si(q.first, 's', 3)}. Only Q2 ran before that, and the transformer flux reached ${f.toFixed(1)}× its normal peak.`); return w;
}

/* ---------- design from specifications ---------- */
export function readSpec() {
  const q = SPEC, X = { vin: q.vin, vinmax: q.vinmax, vo: q.vo, R: q.r, fs: q.fs * 1e3, D: q.d, ri: q.ri, dvo: q.dvo * 1e-3, esr: Math.max(0, q.esr || 0) * 1e-3, ts: q.ts * 1e-3, os: q.os };
  if (!(X.vin > 0 && X.vo > 0 && X.R > 0 && X.fs > 0 && X.ts > 0 && X.dvo > 0)) return { err: 'Enter positive values for every voltage, the load, frequency, ripple and settling time.' };
  if (!(X.vinmax >= X.vin)) X.vinmax = X.vin; if (!(X.D > 0.02 && X.D < 0.49)) return { err: 'Nominal duty cycle must be between 0.02 and 0.49, since each switch conducts for less than half a period.' };
  if (!(X.ri > 0)) return { err: 'Inductor ripple ratio must be above zero.' }; if (!(X.os >= 0)) return { err: 'Maximum overshoot cannot be negative.' };
  if (X.ts * X.fs < 20) return { err: `A settling time of ${fT(X.ts)} is only ${(X.ts * X.fs).toFixed(0)} switching periods. Allow at least 20.` }; return X;
}
export function runDesign() {
  const X = readSpec(); if (X.err) { S.DESIGN = { err: X.err }; emit('design'); return false; }
  stopAnim(true); let d; try { d = designHB(X, PV.vf, S.BAND); } catch (e) { S.DESIGN = { err: `The design could not be completed: ${esc(e.message)}` }; emit('design'); return false; }
  if (d.err) { S.DESIGN = { err: d.err }; emit('design'); return false; }
  const set = { vin: X.vin, fs: X.fs / 1e3, D: X.D, n: +d.n.toPrecision(4), L: r3(d.L * 1e6), C: r3(d.C * 1e6), esr: +(X.esr * 1e3).toPrecision(4), R: X.R, tss: +(d.tss * 1e3).toPrecision(3), dur: r3(d.dur * 1e3), t0: 0 }; for (const k in set) putParam(k, set[k]);
  Object.assign(LOAD, { set: 'I', keepR: false, drop: 0, chg: null }); putParam('Io', r5(X.vo / X.R)); REG.n0 = null; Object.assign(S.SEL, { cap: 'ideal', ind: 'custom', xfmr: 'custom' }); if (REG.active) REG.vo = X.vo;
  Object.assign(CTX, { capDvo: X.dvo * 1e3, capEsr: X.esr * 1e3, vinmax: X.vinmax });
  let D = PV.D, conv = false, iters = 0; for (; iters < 7; iters++) { PV.D = D; const s = makeSim(getP(), 'sw'); if (s.error) break; s.runAll(); const m = computeMetrics(s, S.BAND); if (!m.valid) break; LOAD.drop = vPred(getP(), PV.Io) - m.vss; if (Math.abs(X.vo - m.vss) / X.vo < 0.002) { conv = true; break; } D = Math.min(dMax(), Math.max(0.01, D + (X.vo - m.vss) / (PV.n * X.vin))); }
  putParam('D', +D.toFixed(4)); S.MODEL = 'sw'; runFull(true); S.DESIGN = { X, d, conv, iters, D0: X.D, D: PV.D }; emit('design'); log('info', `Design calculated for ${si(X.vo, 'V')}, ${si(X.vo / X.R, 'A')} and checked by a switching run.`); return true;
}
export const reanalyse = () => { const s = S.SIM; if (s && s.done) { S.MET = computeMetrics(s, S.BAND); S.ANA = analytic(s.P, S.BAND, s.B.t[s.B.n - 1]); emit('run', {}); } };
export { hbSteady, dutyFor, HOT };
