/* The application state in one place, with a small event bus, saving, and undo. */
export const PARAMS = [
  { k: 'vin', label: 'Input voltage', sym: 'V<sub>in</sub>', unit: 'V', sc: 1, def: 400, min: 1, max: 3000, step: 10, tip: 'DC bus voltage across both bridge MOSFETs. Each MOSFET blocks all of it.' },
  { k: 'fs', label: 'Switching frequency', sym: 'f<sub>s</sub>', unit: 'kHz', sc: 1e3, def: 100, min: 1, max: 3000, step: 5, tip: 'Frequency of each switch. The output filter sees twice this frequency.' },
  { k: 'D', label: 'Duty cycle, each switch', sym: 'D', unit: '', sc: 1, def: 0.4, min: 0.005, max: 0.49, step: 0.01, tip: 'On-time of each switch as a share of the period. Must stay below 0.5 to leave dead time.' },
  { k: 'tss', label: 'Soft-start ramp', sym: 't<sub>ss</sub>', unit: 'ms', sc: 1e-3, def: 0, min: 0, max: 500, step: 0.05, tip: 'The duty cycle rises linearly from zero over this time. Limits the start-up current and overshoot.' },
  { k: 'vgs', label: 'Gate drive voltage', sym: 'V<sub>GS</sub>', unit: 'V', sc: 1, def: 12, min: 1, max: 25, step: 1, tip: 'Driver supply. Silicon MOSFETs usually want 10 to 12 V, SiC 15 to 18 V.' },
  { k: 'n', label: 'Turns ratio N<sub>s</sub>/N<sub>p</sub>', sym: 'n', unit: '', sc: 1, def: 0.3, min: 0.005, max: 50, step: 0.01, tip: 'Turns of each secondary half per primary turn. The ideal output is V<sub>o</sub> = nDV<sub>in</sub>.' },
  { k: 'Lm', label: 'Magnetizing inductance', sym: 'L<sub>m</sub>', unit: 'mH', sc: 1e-3, def: 2, min: 0.001, max: 1e4, step: 0.1, tip: 'Sets the magnetizing current, which adds to the primary current.' },
  { k: 'Lk', label: 'Leakage inductance', sym: 'L<sub>k</sub>', unit: 'µH', sc: 1e-6, def: 0, min: 0, max: 1e4, step: 0.5, tip: 'Delays each power pulse (duty-cycle loss) and sends current through the body diodes after each turn-off.' },
  { k: 'rds', label: 'On-resistance at 25 °C', sym: 'R<sub>DS(on)</sub>', unit: 'mΩ', sc: 1e-3, def: 0, min: 0, max: 1e6, step: 10, tip: 'Used by the generic MOSFET only. A device model brings its own value and temperature behaviour.' },
  { k: 'vdsmax', label: 'Drain voltage rating', sym: 'V<sub>DS,max</sub>', unit: 'V', sc: 1, def: 650, min: 1, max: 5000, step: 10, tip: 'The simulation warns when the drain voltage exceeds this rating.' },
  { k: 'vf', label: 'Forward voltage', sym: 'V<sub>F</sub>', unit: 'V', sc: 1, def: 0, min: 0, max: 5, step: 0.05, tip: 'Constant drop of a rectifier diode that conducts.' },
  { k: 'vrrm', label: 'Reverse voltage rating', sym: 'V<sub>RRM</sub>', unit: 'V', sc: 1, def: 200, min: 1, max: 5000, step: 10, tip: 'Each rectifier diode blocks nV<sub>in</sub> while the other conducts.' },
  { k: 'L', label: 'Output inductance', sym: 'L', unit: 'µH', sc: 1e-6, def: 25, min: 0.01, max: 1e6, step: 1, tip: 'Sets the current ripple Δi<sub>L</sub> = V<sub>o</sub>(1 − 2D)/(2Lf<sub>s</sub>).' },
  { k: 'dcr', label: 'Inductor DCR', sym: 'R<sub>DCR</sub>', unit: 'mΩ', sc: 1e-3, def: 0, min: 0, max: 1e5, step: 1, tip: 'Winding resistance of the output inductor.' },
  { k: 'C', label: 'Output capacitance', sym: 'C', unit: 'µF', sc: 1e-6, def: 33, min: 0.001, max: 1e6, step: 1, tip: 'Sets the output ripple, together with the ESR, and the filter resonance.' },
  { k: 'esr', label: 'Capacitor ESR', sym: 'R<sub>ESR</sub>', unit: 'mΩ', sc: 1e-3, def: 0, min: 0, max: 1e5, step: 1, tip: 'Series resistance of the output capacitor. Adds ripple and damping.' },
  { k: 'Vo', label: 'Output voltage', sym: 'V<sub>o</sub>', unit: 'V', sc: 1, def: 48, min: 0.1, max: 5000, step: 1, tip: 'Target. The duty cycle is calculated to hold it.' },
  { k: 'Io', label: 'Load current', sym: 'I<sub>o</sub>', unit: 'A', sc: 1, def: 10.417, min: 0.001, max: 5000, step: 0.5, tip: 'The load resistance follows as R = V<sub>o</sub>/I<sub>o</sub>.' },
  { k: 'R', label: 'Load resistance', sym: 'R', unit: 'Ω', sc: 1, def: 4.608, min: 0.0001, max: 1e6, step: 0.1, tip: 'Editing this fixes the resistance; editing the current fixes the current.' },
  { k: 'dur', label: 'Stop time', sym: '', unit: 'ms', sc: 1e-3, def: 3, min: 0.02, max: 500, step: 0.5, tip: 'Length of the simulated start-up. The output should settle well before it ends.' },
  { k: 't0', label: 'Start of view', sym: '', unit: 'ms', sc: 1e-3, def: 0, min: 0, max: 500, step: 0.1, tip: 'Where the plots start when they are fitted.' },
  { k: 'ppp', label: 'Points per period', sym: '', unit: '', sc: 1, def: 200, min: 40, max: 400, step: 20, tip: 'Time resolution of the switching model.' },
  { k: 'tj', label: 'Junction temperature', sym: 'T<sub>j</sub>', unit: '°C', sc: 1, def: 25, min: -40, max: 175, step: 5, tip: 'Temperature of the bridge MOSFETs. Raises their on-resistance.' },
];
export const PI = Object.fromEntries(PARAMS.map((p) => [p.k, p]));
export const PRESETS = {
  ex: {}, real: { rds: 150, vf: 0.85, dcr: 8, esr: 5, Lk: 4, tss: 1, tj: 100, dur: 5 },
  lv: { vin: 48, fs: 200, D: 0.4, n: 0.65, Lm: 0.25, Lk: 0.2, rds: 6, vdsmax: 100, vf: 0.45, vrrm: 45, L: 4.7, dcr: 3, C: 220, esr: 3, R: 1.2, dur: 3, tss: 0.5, tj: 80 },
  hb750: { vin: 115, fs: 100, D: 0.34, n: 1.3, Lm: 0.5, Lk: 0, rds: 20, vdsmax: 250, vf: 0.9, vrrm: 250, L: 33, dcr: 5, C: 47, esr: 5, R: 3.333, dur: 5, tss: 1, tj: 100 },
};
export const PRESET_NAMES = { ex: 'Example 7.1, ideal', real: 'Example 7.1, with losses', lv: '48 V to 12 V, 120 W', hb750: '750 W project, 98–130 V to 50 V' };

export const PV = {}; PARAMS.forEach((p) => { PV[p.k] = p.def; });
export const CTX0 = { vinmax: 400, mosMargin: 1.3, mosTf: 15, dioMargin: 1.5, dioVf: 0.85, dioRd: 15, dioRth: 10, dioTa: 50, capDvo: 50, capEsr: 0, capN: 1, capAuto: 'auto', capDerate: 0.6, capD: 'nom', capRound: 'e6' };
export const SPEC0 = { vin: 400, vinmax: 400, vo: 48, io: 10.417, r: 4.608, fs: 100, d: 0.4, ri: 0.2, dvo: 50, esr: 0, ts: 2, os: 10 };
export const S = {
  preset: 'ex', MODEL: 'sw', BAND: 0.02, SIM: null, MET: null, ANA: null, RUN: 0, PAUSED: false, lastMs: 0, AUTO: true, STALE: false, WARN: [],
  SEL: { mos: 'custom', dio: 'custom', cap: 'custom', ind: 'custom', xfmr: 'custom', ctrl: 'ideal' },
  LOAD: { set: 'I', keepR: true, drop: 0, chg: null, autoN: true, note: '' },
  REG: { mode: 'auto', active: false, vo: null, lastCcm: null, userTarget: false, info: null, n0: null },
  MS: { active: null, gen: null, cur: null, op: null, dD: 0 },
  DRV: { rsrc: 2, rsnk: 1, rgext: 3.3, lloop: 15, ls: 3, cext: 0 },
  GDS: { sel: 'ideal', cboot: 1, rboot: 5, vfb: 0.6, cbus: 47, qg: 64, dv: 150, start: 'charged' }, GDPREV: null, GDOWN: null,
  TH: { auto: false, ta: 40, rcs: 0.5, rsa: 3, hs: true },
  CTX: { ...CTX0 }, SPEC: { ...SPEC0 }, DESIGN: null,
  VIEW: { x0: 0, x1: 1, fit: true }, CUR: { t1: null, t2: null, show: false, pid: null, key: null },
  sel: null,                 // what the inspector shows: {t:'comp',k} or {t:'part',cat,id}
  comp: 'mos',               // component shown in the Component workspace
  LOG: [],
};

/* ---------- events ---------- */
const H = new Map();
export const on = (ev, fn) => { for (const e of ev.split(' ')) { if (!H.has(e)) H.set(e, new Set()); H.get(e).add(fn); } return fn; };
export const emit = (ev, arg) => { for (const fn of H.get(ev) || []) { try { fn(arg); } catch (e) { console.error(`[${ev}]`, e); } } };

/* ---------- log ---------- */
export function log(level, msg, quiet) {
  S.LOG.push({ t: Date.now(), level, msg }); if (S.LOG.length > 400) S.LOG.splice(0, S.LOG.length - 400);
  if (!quiet) emit('status', { level, msg }); emit('log');
}

/* ---------- small settings that belong to this computer, not to a project ---------- */
export const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('hb2-' + k)); return v ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('hb2-' + k, JSON.stringify(v)); } catch (e) { /* storage full or off */ } },
};

/* ---------- saving and undo ---------- */
export function serialize() {
  return {
    pv: { ...PV }, model: S.MODEL, preset: S.preset, sel: { ...S.SEL }, load: { set: S.LOAD.set, autoN: S.LOAD.autoN, drop: S.LOAD.drop },
    reg: { n0: S.REG.n0 ?? null, mode: S.REG.mode, active: S.REG.active, vo: S.REG.vo, lastCcm: S.REG.lastCcm, userTarget: S.REG.userTarget },
    mos: { active: S.MS.active, gen: S.MS.gen, dD: S.MS.dD, drv: { ...S.DRV } }, gd: { ...S.GDS, prev: S.GDPREV, own: S.GDOWN }, th: { ...S.TH }, ctx: { ...S.CTX }, spec: { ...S.SPEC }, band: S.BAND,
  };
}
const pickNum = (to, from) => { if (from) for (const k in to) if (typeof to[k] === 'number' ? Number.isFinite(from[k]) : typeof from[k] === typeof to[k]) to[k] = from[k]; };
export function restore(d, known = {}) {
  if (!d || typeof d !== 'object') return;
  if (d.pv) for (const k in PV) if (Number.isFinite(d.pv[k])) PV[k] = d.pv[k];
  if (PRESETS[d.preset]) S.preset = d.preset; if (d.model === 'avg' || d.model === 'sw') S.MODEL = d.model; if ([0.01, 0.02, 0.05].includes(d.band)) S.BAND = d.band;
  if (d.sel) for (const k in S.SEL) S.SEL[k] = typeof d.sel[k] === 'string' ? d.sel[k] : k === 'ctrl' ? 'ideal' : 'custom';
  if (d.load) { S.LOAD.set = d.load.set === 'R' ? 'R' : 'I'; S.LOAD.autoN = d.load.autoN !== false; S.LOAD.drop = +d.load.drop || 0; }
  if (d.pv && Number.isFinite(d.pv.Io)) S.LOAD.keepR = false; S.LOAD.note = ''; S.LOAD.chg = null;
  if (d.reg) Object.assign(S.REG, { mode: ['auto', 'always', 'manual'].includes(d.reg.mode) ? d.reg.mode : 'auto', active: !!d.reg.active, vo: d.reg.vo ?? null, lastCcm: d.reg.lastCcm ?? null, userTarget: !!d.reg.userTarget, n0: Number.isFinite(d.reg.n0) ? d.reg.n0 : null });
  if (d.mos) { pickNum(S.DRV, d.mos.drv); const ok = d.mos.active && (!known.hasDevice || known.hasDevice(d.mos.active)); S.MS.active = ok ? d.mos.active : null; S.MS.gen = ok ? d.mos.gen || null : null; S.MS.dD = ok && Number.isFinite(d.mos.dD) ? d.mos.dD : 0; S.MS.cur = null; if (!ok && String(S.SEL.mos).startsWith('dev:')) S.SEL.mos = 'custom'; }
  if (d.gd) { const g = d.gd; if (typeof g.sel === 'string') S.GDS.sel = g.sel; S.GDS.start = g.start === 'cold' ? 'cold' : 'charged'; for (const k of ['cboot', 'rboot', 'vfb', 'cbus', 'qg', 'dv']) if (Number.isFinite(g[k])) S.GDS[k] = g[k]; S.GDPREV = g.prev && Number.isFinite(g.prev.rsrc) ? { rsrc: g.prev.rsrc, rsnk: g.prev.rsnk } : null; S.GDOWN = g.own && typeof g.own === 'object' ? g.own : null; }
  if (d.th) { pickNum(S.TH, d.th); } if (d.ctx) pickNum(S.CTX, d.ctx); else { const m = { ex: 400, real: 420, lv: 60, hb750: 130 }[S.preset]; S.CTX.vinmax = m >= PV.vin && m < 1.5 * PV.vin ? m : PV.vin; } if (d.spec) pickNum(S.SPEC, d.spec);
}
const U = { past: [], next: [], cur: null, t: 0, hold: false };
const doc = () => { const s = serialize(); s.mos.dD = 0; if (S.TH.auto) s.pv.tj = 0; if (s.reg.active) s.pv.D = 0; s.load.drop = 0; return JSON.stringify(s); };
export function mark() { if (U.hold) return; const full = JSON.stringify(serialize()), key = doc(); if (!U.cur) { U.cur = { full, key }; return; } if (key !== U.cur.key) { U.past.push(U.cur); if (U.past.length > 80) U.past.shift(); U.next.length = 0; } U.cur = { full, key }; emit('history'); }
export const canUndo = () => U.past.length > 0, canRedo = () => U.next.length > 0;
export function undoTo(dir, apply) { const from = dir < 0 ? U.past : U.next, to = dir < 0 ? U.next : U.past; if (!from.length) return false; to.push(U.cur); U.cur = from.pop(); U.hold = true; try { apply(JSON.parse(U.cur.full)); } finally { U.hold = false; } U.cur = { full: JSON.stringify(serialize()), key: U.cur.key }; emit('history'); return true; }
export function resetHistory() { U.past.length = U.next.length = 0; U.cur = null; mark(); emit('history'); }
