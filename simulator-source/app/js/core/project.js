/* Project files, the session that is restored at the next start, and unsaved-change tracking */
import { S, PARAMS, PV, PRESETS, CTX0, SPEC0, serialize, restore, mark, resetHistory, undoTo, on, emit, log } from './state.js';
import { LIB, getDev, getPart, mergeDevices, fromV1Edit, addPart, cleanPart, strip } from './library.js';
import { runFull, applyPreset, stopAnim } from './run.js';
import { platform, desktop } from './platform.js';
import { esc } from './format.js';

const FORMAT = 'hb-sim-project'; export const P = { path: null, name: null, base: null, recent: [] }; let waves = { get: () => null, set: () => {} }; export const setWaves = (w) => { waves = w; };
const known = { hasDevice: (id) => !!getDev(id) }, baseName = (p) => String(p || '').split(/[\\/]/).pop();
/* on a computer a project is a file and P.path its path; in a web page P.path is the name it is saved under. P.name: opened from a file, not saved in the page yet */
export const projName = () => (P.path ? (desktop ? baseName(P.path).replace(/\.hbsim$/i, '') : P.path) : P.name || 'Untitled');
/* what makes a design different: values that a run works out by itself do not count */
function key() { const s = serialize(), p = s.pv; if (s.load.set === 'R') p.Io = 0; else p.R = 0; p.Vo = 0; if (s.reg.active) p.D = 0; else s.reg.vo = null; if (S.TH.auto) p.tj = 0; s.load.drop = s.mos.dD = 0; s.reg.lastCcm = null; if (s.ctx.capAuto === 'auto') s.ctx.capN = 0; for (const k in p) p[k] = +(+p[k]).toPrecision(6); return JSON.stringify(s); }
export const isDirty = () => P.base != null && key() !== P.base;
let st = 0; export function touch() { clearTimeout(st); st = setTimeout(saveSession, 350); emit('title'); }
export function saveSession(first) { clearTimeout(st); const k = key(), clean = P.base == null || k === P.base, w = waves.get(); return platform.saveSession({ v: 2, data: serialize(), waves: w, path: P.path, name: P.name, clean, base: P.base }, JSON.stringify([k, w, P.path, P.name, clean]), first === true); }
const rebase = () => { P.base = key(); resetHistory(); emit('title'); };

function usedModels() { const id = S.MS.active, d = id && getDev(id), parts = ['dio', 'cap', 'ind', 'xfmr', 'ctrl'].map((c) => getPart(c, S.SEL[c])).filter((p) => p && p.user); return { devices: d ? [strip(d)] : [], parts }; }
function reset() { stopAnim(true); for (const p of PARAMS) PV[p.k] = p.def; Object.assign(S.SEL, { mos: 'custom', dio: 'custom', cap: 'custom', ind: 'custom', xfmr: 'custom', ctrl: 'ideal' }); Object.assign(S.LOAD, { set: 'I', keepR: true, drop: 0, chg: null, autoN: true, note: '' }); Object.assign(S.REG, { mode: 'auto', active: false, vo: null, lastCcm: null, userTarget: false, info: null, n0: null }); Object.assign(S.MS, { active: null, gen: null, cur: null, op: null, dD: 0 }); Object.assign(S.DRV, { rsrc: 2, rsnk: 1, rgext: 3.3, lloop: 15, ls: 3, cext: 0 }); Object.assign(S.GDS, { sel: 'ideal', cboot: 1, rboot: 5, vfb: 0.6, cbus: 47, qg: 64, dv: 150, start: 'charged' }); S.GDPREV = S.GDOWN = null; Object.assign(S.TH, { auto: false, ta: 40, rcs: 0.5, rsa: 3, hs: true }); Object.assign(S.CTX, CTX0); Object.assign(S.SPEC, SPEC0); S.DESIGN = null; S.MODEL = 'sw'; S.BAND = 0.02; S.preset = 'ex'; S.sel = null; Object.assign(S.CUR, { t1: null, t2: null, show: false }); }

/* again: a session that arrived later, from the page's database, takes the place of the one that is open */
export async function startSession(again) {
  let s = again && again.data ? again : null; if (!s) try { s = await platform.loadSession(); } catch (e) { s = null; } try { P.recent = (await platform.settings()).recent || []; } catch (e) { P.recent = []; }
  if (!s || !s.data || !s.data.pv) { if (again) return; applyPreset('ex'); rebase(); saveSession(true); return; } if (again) reset();
  restore(s.data, known); const v1 = s.v !== 2; P.path = v1 ? s.projectPath || null : s.path || null; P.name = s.name || null; if (!v1 && s.waves) waves.set(s.waves); else if (v1) waves.set(v1Waves()); runFull(true); mark(); if (v1 || s.clean !== false || !s.base) rebase(); else { P.base = s.base; resetHistory(); emit('title'); } saveSession(!(again && again.data)); if (again) emit('project'); if (v1) log('info', 'Your session, project list and MOSFET library from version 1 are here.');
}
function v1Waves(w) { try { const j = w || JSON.parse(localStorage.getItem('hb-wave-v1') || 'null'); return j && Array.isArray(j.panes) ? { transient: j.panes.map((a) => ({ tr: (Array.isArray(a) ? a : []).map((t) => ({ e: t.e, c: (t.c | 0) + 1 })) })) } : null; } catch (e) { return null; } }

async function confirmDiscard(what) { if (!isDirty()) return true; const r = await platform.ask({ type: 'warning', message: `Save changes to “${projName()}” before ${what}?`, detail: 'If you don’t save, your changes since the last save are lost.', buttons: ['Save', 'Don’t save', 'Cancel'], defaultId: 0, cancelId: 2 }); return r === 0 ? saveProject(false) : r === 1; }
export async function newProject() { if (!(await confirmDiscard('starting a new project'))) return; reset(); P.path = P.name = null; waves.set(null); applyPreset('ex'); rebase(); emit('project'); saveSession(); }
/* path: which one, or none to ask; given: {name, doc} that is already read, for example from a dropped file */
export async function openProject(path, given) {
  if (!(await confirmDiscard('opening another project'))) return; const r = given || (await platform.openProject(path || null)); if (!r || r.canceled) return; if (r.error) { await platform.ask({ type: 'error', message: `“${desktop ? baseName(r.path) : r.path}” could not be opened.`, detail: r.error, buttons: ['OK'] }); return; }
  const d = r.doc, data = d.state && typeof d.state === 'object' ? JSON.parse(JSON.stringify(d.state)) : {}, list = d.version >= 2 ? d.devices || [] : [...(Array.isArray(d.models) ? d.models : []), ...Object.entries(d.edits || {}).map(([id, e]) => fromV1Edit(id, e)).filter(Boolean)]; const map = mergeDevices(list.filter((x) => x && x.p && typeof x.id === 'string'));
  for (const p of Array.isArray(d.parts) ? d.parts : []) { const c = cleanPart(p); if (c && !getPart(c.cat, c.id)) addPart(c); } if (data.mos && map[data.mos.active]) data.mos.active = map[data.mos.active]; if (data.sel && typeof data.sel.mos === 'string' && data.sel.mos.startsWith('dev:') && map[data.sel.mos.slice(4)]) data.sel.mos = 'dev:' + map[data.sel.mos.slice(4)];
  reset(); restore(data, known); P.path = r.path || null; P.name = r.name || null; if (Array.isArray(r.recent)) P.recent = r.recent; waves.set(d.version >= 2 ? d.waves : v1Waves(d.waves)); runFull(true); rebase(); emit('project'); saveSession(); log('info', `Opened ${esc(desktop ? baseName(r.path) : projName())}.`);
}
const projectText = async () => { const i = await platform.appInfo(); return JSON.stringify({ format: FORMAT, version: 2, app: `${i.name} ${i.version}`, saved: new Date().toISOString(), state: serialize(), waves: waves.get(), ...usedModels() }, null, 1); };
export async function saveProject(as) {
  const r = await platform.saveProject({ text: await projectText(), path: as ? null : P.path, suggest: P.path || P.name || 'Half-bridge design.hbsim' }); if (!r || !r.path) return false;
  P.path = r.path; P.name = null; if (Array.isArray(r.recent)) P.recent = r.recent; P.base = key(); emit('title'); saveSession(); log('ok', `Saved ${esc(desktop ? baseName(r.path) : r.path)}${desktop ? '' : ' with this page'}.`); return true;
}
/* the project as a file, for another browser or the desktop program */
export async function exportProject() { return platform.saveText({ defaultName: `${P.path || P.name || 'Half-bridge design'}.hbsim.json`, filters: [], text: await projectText() }); }
export const undo = (d) => { if (undoTo(d, (s) => { reset_(); restore(s, known); runFull(false); })) { emit('params'); touch(); } };
function reset_() { S.CTX.capN = 1; }
export function saveLibraryText() { return JSON.stringify({ format: 'hb-sim-library', version: 2, devices: LIB.dev.map(strip), parts: LIB.user }, null, 1); }
export function importLibraryText(t) { let j; try { j = JSON.parse(t); } catch (e) { return { error: 'This file is not a component library.' }; } const devs = Array.isArray(j) ? j : j.p ? [j] : j.devices || [], ps = Array.isArray(j.parts) ? j.parts : []; const n0 = LIB.dev.length; const ok = devs.filter((x) => x && typeof x === 'object' && x.p); mergeDevices(ok.map((x) => ({ ...x, id: String(x.id || 'u-' + Math.random().toString(36).slice(2)) }))); let n = LIB.dev.length - n0; for (const p of ps) if (addPart(p)) n++; if (!ok.length && !ps.length) return { error: 'This file contains no components.' }; return { n, total: ok.length + ps.length }; }
export { PRESETS };
on('run params', touch); on('waves-changed', touch); addEventListener('beforeunload', () => { saveSession(); }); if (!desktop && typeof document !== 'undefined') { addEventListener('pagehide', () => { saveSession(); }); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { saveSession(); platform.hurry(); } }); }
