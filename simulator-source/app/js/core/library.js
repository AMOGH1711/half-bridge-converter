/* The component library: characterized MOSFETs (built in, from datasheets, or typed in) and the user's own parts of the
   other categories. Kept in one file in the app's data folder, so every project can use them. */
import { DEVLIB, MOSFETS, DIODES, CAPS, INDUCTORS, TRANSFORMERS, CONTROLLERS, GDLIB } from '../engine/parts.js';
import { cleanDevice, fromV1, build, openItems, safeId } from '../engine/device.js';
import { platform } from './platform.js';
import { emit } from './state.js';
import { hashStr } from './format.js';

export const LIB = { dev: [], user: [] };             // dev: MOSFET records; user: other parts {id, cat, ...}
const clone = (x) => JSON.parse(JSON.stringify(x));
const builtin = (d) => { const c = fromV1(clone(d)); c.builtin = true; c.via = 'library'; c.id = d.id; return c; };

/* version 1 stored changes to the built-in parts as differences */
export function fromV1Edit(id, e) { const b = DEVLIB.find((x) => x.id === id); if (!b || !e || typeof e !== 'object') return null; const o = clone(b); for (const k in e.p || {}) { if (e.p[k] && e.p[k].v != null) o.p[k] = e.p[k]; else delete o.p[k]; } if (e.curves) o.curves = e.curves; return fromV1(o); }
export async function loadLibrary() {
  let s = null; try { s = await platform.loadLibrary(); } catch (e) { s = null; }
  let migrated = false;
  if (!s) { /* first start of version 2: take over the library of version 1 */
    let v1 = null; try { v1 = JSON.parse(localStorage.getItem('hb-mos-lib-v1') || 'null'); } catch (e) { v1 = null; }
    if (v1) { s = { devices: [...(Array.isArray(v1.user) ? v1.user : []).filter((d) => d && d.p).map((d) => fromV1(d)), ...Object.entries(v1.edits || {}).map(([id, e]) => fromV1Edit(id, e)).filter(Boolean)], parts: [] }; migrated = true; }
  }
  apply(s); if (migrated) save();
}
/* the built-in parts with the user's records on top of them */
function apply(s) {
  LIB.dev = DEVLIB.map(builtin); LIB.user = [];
  if (s) {
    for (const d of Array.isArray(s.devices) ? s.devices : []) { if (!d || !d.p) continue; const c = d.v === 2 ? cleanDevice(d) : fromV1(d); const i = LIB.dev.findIndex((x) => x.id === c.id); if (i >= 0) { c.builtin = LIB.dev[i].builtin; c.changed = c.builtin; LIB.dev[i] = c; } else LIB.dev.push(c); }
    for (const p of Array.isArray(s.parts) ? s.parts : []) { const c = cleanPart(p); if (c) LIB.user.push(c); }
  }
}
/* in a web page: takes over records that arrived from the page's database */
export async function reloadLibrary() { let s = null; try { s = await platform.loadLibrary(); } catch (e) { return; } apply(s); emit('library'); }
let st = 0;
export function save() { clearTimeout(st); st = setTimeout(flushLibrary, 150); }
export const flushPending = () => { if (st) flushLibrary(); };
export function flushLibrary() { clearTimeout(st); st = 0; return platform.saveLibrary({ format: 'hb-sim-library', version: 2, devices: LIB.dev.filter((d) => !d.builtin || d.changed).map(strip), parts: LIB.user }); }
/* parts that come with a project: added if missing; a different part with the same id gets its own copy, so nothing in the
   library is overwritten. Returns the ids that changed. */
export function mergeDevices(list) {
  const map = {}; const vals = (o, f) => Object.keys(o).sort().map((k) => [k, ...f(o[k])]), core = (d) => JSON.stringify([d.tech, vals(d.p, (e) => [e.min, e.typ, e.max]), vals(d.c, (e) => [e.v]), d.curves || 0]);   // what the model depends on
  for (const x of list) { const c = x.v === 2 ? cleanDevice(x) : fromV1(x), h = LIB.dev.find((d) => d.id === c.id); if (!h) { LIB.dev.push(c); continue; } if (core(h) === core(c)) continue; const same = LIB.dev.find((d) => d.pn === c.pn && core(d) === core(c)); if (same) { map[c.id] = same.id; continue; } const n = { ...c, id: `${c.id}-${hashStr(core(c))}`, pn: `${c.pn} (project)` }; map[c.id] = n.id; if (!LIB.dev.some((d) => d.id === n.id)) LIB.dev.push(n); }
  save(); emit('library'); return map;
}
export const strip = (d) => { const { builtin: _b, changed: _c, ...r } = d; return r; };

/* ---------- MOSFET records ---------- */
export const getDev = (id) => LIB.dev.find((d) => d.id === id);
const FITS = new Map();
export function modelOf(d) {
  if (!d) return null; const sig = hashStr(JSON.stringify([d.p, d.c, d.curves, d.tech, d.sim])); const c = FITS.get(d.id); if (c && c.sig === sig) return c.m;
  let m = null; try { m = build(d); m.sig = sig; } catch (e) { m = null; }
  FITS.set(d.id, { sig, m }); return m;
}
export const isReady = (d) => d.ready && !openItems(d).some((a) => a.level === 'required');
export function addDev(d) { const i = LIB.dev.findIndex((x) => x.id === d.id); if (i >= 0) LIB.dev[i] = d; else LIB.dev.push(d); save(); emit('library', d.id); return d; }
export function touchDev(d) { if (d.builtin) d.changed = true; save(); emit('library', d.id); }
export function removeDev(id) { const i = LIB.dev.findIndex((d) => d.id === id); if (i < 0) return; const d = LIB.dev[i]; if (d.builtin) LIB.dev[i] = builtin(DEVLIB.find((x) => x.id === id)); else LIB.dev.splice(i, 1); FITS.delete(id); save(); emit('library', id); }

/* ---------- other parts ---------- */
export const CATS = {
  mos: { t: 'MOSFETs', one: 'MOSFET', role: 'Q1, Q2' }, dio: { t: 'Diodes', one: 'Diode', role: 'D1, D2' }, cap: { t: 'Capacitors', one: 'Capacitor', role: 'C1' }, ind: { t: 'Inductors', one: 'Inductor', role: 'L1' },
  xfmr: { t: 'Transformers', one: 'Transformer', role: 'T1' }, ctrl: { t: 'Controllers', one: 'Controller', role: 'PWM' }, gd: { t: 'Gate drivers', one: 'Gate driver', role: 'GD1, GD2' }, oth: { t: 'Other components', one: 'Component', role: '' },
};
/* fields of a part that the user types in: [key, label, unit, default] */
export const PFIELDS = {
  dio: [['vrrm', 'Reverse voltage V<sub>RRM</sub>', 'V'], ['ifav', 'Average current I<sub>F(AV)</sub>', 'A'], ['vf', 'Forward voltage V<sub>F</sub>', 'V'], ['ifsm', 'Surge current I<sub>FSM</sub>', 'A', true], ['trr', 'Reverse recovery t<sub>rr</sub>', 'ns', true]],
  cap: [['c', 'Capacitance', 'µF'], ['v', 'Rated voltage', 'V'], ['esr', 'ESR at 100 kHz', 'mΩ'], ['irip', 'Ripple current', 'A', true]],
  ind: [['L', 'Inductance', 'µH'], ['dcr', 'DC resistance', 'mΩ'], ['isat', 'Saturation current (10 % drop)', 'A', true], ['irms', 'Rated RMS current', 'A', true]],
  xfmr: [['n', 'Turns ratio N<sub>s</sub>/N<sub>p</sub>', ''], ['Lm', 'Magnetizing inductance', 'mH'], ['Lk', 'Leakage inductance', 'µH']],
  ctrl: [['dmax', 'Largest duty cycle, each output', ''], ['fmax', 'Highest switching frequency', 'kHz']],
};
export function cleanPart(p) {
  if (!p || !PFIELDS[p.cat]) return null; const o = { id: safeId(p.id || 'p-' + Date.now().toString(36)).slice(0, 60), cat: p.cat, pn: String(p.pn || 'Custom part').slice(0, 60), mfr: String(p.mfr || '').slice(0, 60), type: String(p.type || 'Custom').slice(0, 80), user: true };
  for (const [k] of PFIELDS[p.cat]) if (Number.isFinite(+p[k]) && p[k] !== null && p[k] !== '') o[k] = +p[k];
  return o;
}
const BUILTIN = { dio: DIODES, cap: CAPS, ind: INDUCTORS, xfmr: TRANSFORMERS, ctrl: CONTROLLERS };
export const parts = (cat) => (cat === 'gd' ? Object.entries(GDLIB).map(([id, g]) => ({ id, ...g, type: g.sub })) : cat === 'mos' ? MOSFETS : [...(BUILTIN[cat] || []), ...LIB.user.filter((p) => p.cat === cat)]);
export const partId = (p) => p.id || p.pn;
export const getPart = (cat, id) => parts(cat).find((p) => partId(p) === id);
export function addPart(p) { const c = cleanPart(p); if (!c) return null; const i = LIB.user.findIndex((x) => x.id === c.id); if (i >= 0) LIB.user[i] = c; else LIB.user.push(c); save(); emit('library', c.id); return c; }
export function removePart(id) { LIB.user = LIB.user.filter((p) => p.id !== id); save(); emit('library', id); }
export const mosfetSummary = (pn) => MOSFETS.find((p) => p.pn === pn);
