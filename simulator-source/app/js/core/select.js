/* Choosing parts: what the converter needs, and how each listed part meets it. Formulas as in version 1. */
import { S, PV, emit, log } from './state.js';
import { getP, putParam, runFull, loadDev, unloadDev, useSummary, chooseGd, ctrlPart } from './run.js';
import { parts, getPart, getDev, partId } from './library.js';
import { HOT } from '../engine/parts.js';
import { si, seriesUp, E6, E12, r3, esc } from './format.js';

const C = S.CTX, M_ = () => (S.MET && S.MET.valid ? S.MET : null), swOk = () => !!(S.SIM && S.SIM.kind === 'sw' && M_());

/* ---------- MOSFETs ---------- */
export function mosReq() {
  const P = getP(), M = M_(), vinmax = Math.max(C.vinmax || P.vin, P.vin), Io = M ? M.io : P.n * P.D * P.vin / P.R, vo = S.ANA ? S.ANA.Vinf : P.n * P.D * P.vin, dIL = vo * (1 - 2 * P.D) / (2 * P.L * P.fs), dIm = (P.vin / 2) * P.D / (P.fs * P.Lm), ipk = P.n * (Io + dIL / 2) + dIm / 2, irms = P.n * Io * Math.sqrt(P.D), sw = swOk();
  return { P, vinmax, mg: C.mosMargin, vreq: vinmax * C.mosMargin, Io, ipk, irms, iav: P.D * P.n * Io, sw, irmsS: sw ? M.st.iq1.rms : NaN, ipkS: sw ? Math.max(M.st.iq1.max, M.st.iq2.max) : NaN, icb: P.n * Io * Math.sqrt(P.D * (1 - P.D)) };
}
export function mosLoss(p, R, tj = Math.max(PV.tj, 100), tf = C.mosTf * 1e-9) {
  const P = R.P, irms = R.sw ? R.irmsS : R.irms, ipk = R.sw ? R.ipkS : R.ipk, rHot = p.rds * 1e-3 * (1 + HOT[p.tech].a * (tj - 25)), pc = irms * irms * rHot, vsw = P.vin / 2; let pcap = NaN;
  if (p.eoss) pcap = p.eoss * 1e-6 * (vsw / (p.eossV || 400)) * P.fs; else if (p.qoss) pcap = 0.5 * p.qoss * 1e-9 * Math.min(vsw, p.vds) * P.fs;
  const poff = 0.5 * P.vin * ipk * tf * P.fs, pg = p.qg ? p.qg * 1e-9 * (p.vgs || P.vgs) * P.fs : NaN; return { rHot, pc, pcap, poff, pg, tot: pc + poff + (Number.isFinite(pcap) ? pcap : 0) };
}
export function mosRows() {
  const R = mosReq(), lv = R.vreq <= 200;
  const rows = parts('mos').map((p) => {
    const L = mosLoss(p, R), okV = p.vds >= R.vreq, okI = !p.id || p.id >= 3 * R.irms, over = p.vds > 2.5 * R.vreq, inc = !(p.qg && (p.eoss || p.qoss)); let fit, cls;
    if (!okV) { fit = `${p.vds} V too low`; cls = 'no'; } else if (!okI) { fit = 'current rating tight'; cls = 'mid'; } else if (inc) { fit = 'meets; C<sub>oss</sub> loss not listed'; cls = 'mid'; } else if (p.note) { fit = 'meets; ' + p.note; cls = 'mid'; } else if (over) { fit = 'meets; higher class than needed'; cls = 'mid'; } else if (p.diode === 'std' && !lv) { fit = 'meets; standard body diode'; cls = 'mid'; } else { fit = 'meets'; cls = ''; }
    return { p, L, okV, fit, cls, score: okV ? (cls === 'mid' ? 1 : 0) : 2 };
  }).sort((a, b) => a.score - b.score || a.L.tot - b.L.tot);
  return { R, rows, best: rows.find((r) => r.score === 0) };
}

/* ---------- diodes ---------- */
const VRRM = [20, 30, 40, 45, 60, 80, 100, 150, 200, 250, 300, 400, 500, 600, 650, 800, 1000, 1200, 1700];
export function dioCtx() {
  const P = getP(), M = M_(), vinmax = Math.max(C.vinmax || P.vin, P.vin), Io = M ? M.io : P.n * P.D * P.vin / P.R, D = P.D, vo = S.ANA ? S.ANA.Vinf : P.n * P.D * P.vin, dIL = vo * (1 - 2 * D) / (2 * P.L * P.fs), vr = P.n * vinmax, need = vr * C.dioMargin;
  return { P, vinmax, mg: C.dioMargin, Io, D, dIL, vr, need, rating: VRRM.find((v) => v >= need) || Math.ceil(need / 100) * 100, iav: Io / 2, irms: Io * Math.sqrt(D + 0.5 * (0.5 - D)), ipk: Io + dIL / 2, rth: C.dioRth, ta: C.dioTa, sw: swOk() };
}
export const dioCustom = () => ({ pn: 'custom', vt0: C.dioVf, rd: C.dioRd, vrrm: PV.vrrm, ifav: Infinity });
export function dioEval(d, X) {
  const eq = d.vt0 != null, vt0 = eq ? d.vt0 : d.vf || 0, rd = eq ? d.rd * 1e-3 : 0, pw = vt0 * X.iav + rd * X.irms * X.irms, vfSim = X.iav > 0 ? pw / X.iav : vt0, surge = Math.max(X.ipk, X.sw ? S.MET.ilpk : 0);
  const okV1 = d.vrrm >= X.vr, okV = d.vrrm >= X.need, okI = !(d.ifav < 1.5 * X.iav), okS = !d.ifsm || d.ifsm >= surge, over = d.vrrm > 4 * X.need, fit = !okV1 ? `${d.vrrm} V too low` : !okV ? 'below margin' : !okI ? 'current rating tight' : !okS ? 'surge rating low' : over ? 'meets; higher class than needed' : 'meets';
  return { pw, vfSim, okV1, okV, okI, okS, surge, tj: X.ta + pw * X.rth, fit, cls: fit === 'meets' ? '' : !okV1 ? 'no' : 'mid' };
}
export function dioTech(X) {
  if (X.rating <= 60) return X.P.n * X.P.vin < 20 && X.Io > 10 ? 'Schottky, or synchronous-rectifier MOSFETs below about 12 V output' : 'Schottky'; if (X.rating <= 200) return 'Schottky (100 to 200 V class) or ultrafast silicon, t<sub>rr</sub> ≤ 35 ns';
  if (X.rating <= 650) return 'SiC Schottky (no reverse recovery), or hyperfast silicon, t<sub>rr</sub> ≤ 50 ns'; return '1200 V SiC Schottky';
}

/* ---------- output capacitor ---------- */
export function capCtx() {
  const P = getP(), M = M_(), vo = M ? M.vss : P.n * P.D * P.vin, vinmax = Math.max(C.vinmax || P.vin, P.vin), Dmin = Math.min(P.D, P.D * P.vin / vinmax), D = C.capD === 'min' ? Dmin : P.D, dIL = vo * (1 - 2 * D) / (2 * P.L * P.fs), vpk = M && S.SIM.kind === 'sw' ? Math.max(M.pk, vo) : vo;
  return { P, dvo: C.capDvo * 1e-3, vo, D, Dmin, dIL, vpk, icrms: dIL / (2 * Math.sqrt(3)) };
}
function capRes(X, c, esr, irr, vr) { const ripC = X.dIL / (16 * c * X.P.fs), ripE = X.dIL * esr, rip = ripC + ripE; return { C: c, esr, irr, vr, ripC, ripE, rip, okR: rip <= X.dvo * 1.0001, okI: !(irr < X.icrms), okV12: vr == null || vr >= 1.2 * X.vo, okV: vr == null || (vr >= 1.2 * X.vo && vr >= X.vpk), esrMax: X.dIL > 0 ? (X.dvo - ripC) / X.dIL : NaN, fc: 1 / (2 * Math.PI * Math.sqrt(X.P.L * c)) }; }
export function capIdeal(X) { const esr = Math.max(0, C.capEsr) * 1e-3, budget = X.dvo - X.dIL * esr, Cmin = budget > 0 ? X.dIL / (16 * X.P.fs * budget) : NaN, c = Number.isFinite(Cmin) ? (C.capRound === 'exact' ? Cmin : seriesUp(Cmin, C.capRound === 'e12' ? E12 : E6)) : NaN; return { ...capRes(X, c, esr, Infinity, null), kind: 'ideal', Cmin, budget, N: 1 }; }
const capDer = (p) => (p.mlcc ? Math.min(1, Math.max(0.05, C.capDerate)) : 1);
export function capEval(p, N, X) { const d = capDer(p); return { ...capRes(X, N * p.c * 1e-6 * d, p.esr * 1e-3 / N, p.irip ? N * p.irip : Infinity, p.v), kind: 'part', p, N, d }; }
export function capAutoN(p, X) { for (let N = 1; N <= 60; N++) { const r = capEval(p, N, X); if (r.okR && r.okI) return N; } return null; }
export function capChoice(X) { const p = getPart('cap', S.SEL.cap); if (!p) return capIdeal(X); let N = Math.max(1, Math.min(60, Math.round(C.capN) || 1)); if (C.capAuto === 'auto') N = capAutoN(p, X) || 60; return capEval(p, N, X); }

/* ---------- inductors, transformers, controllers ---------- */
export function indCtx() { const P = getP(), M = M_(), vo = M ? M.vss : P.n * P.D * P.vin, Io = M ? M.io : vo / P.R, Dmin = Math.min(P.D, P.D * P.vin / Math.max(C.vinmax, P.vin)); return { P, vo, Io, Dmin, sw: swOk(), Lcrit: P.R * (1 - 2 * P.D) / (4 * P.fs) }; }
export function indEval(p, X) { const L = p.L * 1e-6, d = X.vo * (1 - 2 * X.Dmin) / (2 * L * X.P.fs), pk = X.Io + d / 2, rms = Math.sqrt(X.Io ** 2 + d * d / 12), pcu = rms * rms * p.dcr * 1e-3, okS = !p.isat || p.isat >= pk, okI = !p.irms || p.irms >= rms, ccm = d / 2 < X.Io, fit = !okS ? 'saturates' : !okI ? 'RMS rating too low' : !ccm ? 'meets; runs in DCM' : d > 0.6 * X.Io ? 'meets; large ripple' : 'meets'; return { d, pk, rms, pcu, fit, cls: !okS || !okI ? 'no' : fit === 'meets' ? '' : 'mid' }; }
export function xfEval(p, X) { const D = (PV.Vo + PV.vf) / (p.n * PV.vin), lim = Math.min(0.45, ctrlPart().dmax || 0.49), okD = D <= lim; return { D, dIm: (PV.vin / 2) * Math.min(D, lim) / (PV.fs * 1e3 * p.Lm * 1e-3), loss: 2 * p.n * X.Io * p.Lk * 1e-6 * PV.fs * 1e3 / (PV.vin / 2), fit: okD ? (D < 0.15 ? 'meets; small duty cycle' : 'meets') : `needs D = ${D.toFixed(3)}`, cls: okD ? (D < 0.15 ? 'mid' : '') : 'no' }; }
export function ctrlEval(p) { const okF = !p.fmax || PV.fs <= p.fmax, okD = PV.D <= (p.dmax || 0.49) + 1e-6; return { fit: !okF ? `limited to ${p.fmax} kHz` : !okD ? `limited to D ≤ ${p.dmax}` : 'meets', cls: okF && okD ? '' : 'no' }; }

/* ---------- putting a part into the circuit ---------- */
export function usePart(cat, id) {
  S.sel = S.sel || null;
  if (cat === 'mos') { if (id === 'custom') { if (S.MS.active) unloadDev(false); else { S.SEL.mos = 'custom'; runFull(false); } } else if (id.startsWith('dev:')) loadDev(id.slice(4)); else { const d = getDev(id); if (d) loadDev(id); else useSummary(id); } }
  else if (cat === 'gd') chooseGd(id);
  else if (cat === 'dio') { S.SEL.dio = id; const d = getPart('dio', id); if (d) { const E = dioEval(d, dioCtx()); putParam('vf', +E.vfSim.toFixed(3)); putParam('vrrm', d.vrrm); runFull(false); log('info', `${esc(d.pn)} applied: V<sub>F</sub> ${E.vfSim.toFixed(3)} V (same average loss as its curve), V<sub>RRM</sub> ${d.vrrm} V.`, !!S.WARN.length); } }
  else if (cat === 'cap') { S.SEL.cap = id; if (id !== 'custom') { if (id !== 'ideal' && getPart('cap', id)) C.capAuto = 'auto'; applyCap(); } }
  else if (cat === 'ind') { S.SEL.ind = id; const p = getPart('ind', id); if (p) { putParam('L', p.L); putParam('dcr', p.dcr); runFull(false); log('info', `${esc(p.pn)} applied: ${p.L} µH, ${p.dcr} mΩ.`, !!S.WARN.length); } }
  else if (cat === 'xfmr') { S.SEL.xfmr = id; const p = getPart('xfmr', id); if (p) { S.REG.n0 = null; putParam('n', p.n); putParam('Lm', p.Lm); putParam('Lk', p.Lk); runFull(false); log('info', `${esc(p.pn)} applied: n = ${p.n}, L<sub>m</sub> ${p.Lm} mH, L<sub>k</sub> ${p.Lk} µH.`, !!S.WARN.length); } }
  else if (cat === 'ctrl') { S.SEL.ctrl = id; runFull(false); const p = ctrlPart(); log('info', `${esc(p.pn)}: duty cycle limited to ${p.dmax || 0.49}${Number.isFinite(p.fmax) ? `, frequency to ${p.fmax} kHz` : ''}.`, !!S.WARN.length); }
  emit('params');
}
export function applyCap() { if (S.SEL.cap === 'custom') S.SEL.cap = 'ideal'; const R = capChoice(capCtx()); if (!(R.C > 0)) { log('warn', 'No capacitance meets this ripple target with the ESR entered.'); emit('params'); return; } if (R.kind === 'part') C.capN = R.N; putParam('C', +(R.C * 1e6).toPrecision(4)); putParam('esr', +(R.esr * 1e3).toPrecision(4)); runFull(false); }
export const inUse = (cat, id) => (cat === 'gd' ? S.GDS.sel === id : cat === 'mos' ? S.SEL.mos === id || S.SEL.mos === 'dev:' + id : S.SEL[cat] === id);
export { si, r3, partId };
