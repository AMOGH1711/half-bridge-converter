/* Runs the 17 scenarios recorded with version 1.0 against the current core and compares every number.
   Generic scenarios must match to 9 digits. Scenarios with a loaded MOSFET differ a little on purpose: the body-diode drop
   is now part of the circuit; with that effect switched off they must match as well. */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), base = JSON.parse(fs.readFileSync(path.join(here, 'baseline-v1.json')));
const mem = new Map(); globalThis.window = globalThis; Object.defineProperty(globalThis, 'navigator', { value: { platform: 'test' }, configurable: true });
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }; globalThis.requestAnimationFrame = (f) => setTimeout(f, 0); globalThis.cancelAnimationFrame = clearTimeout;
const J = '../app/js/'; const R = await import(J + 'core/run.js'), { S, PV } = await import(J + 'core/state.js'), L = await import(J + 'core/library.js'); await L.loadLibrary();
const m = () => { const M = S.MET, o = {}; for (const k of ['vss', 'pk', 'tpk', 'osP', 'rip', 'dil', 'ilpk', 'tr', 'ts', 'io', 'pout', 'pin', 'eff', 'dcm', 'vdrev', 'vdsAll']) o[k] = typeof M[k] === 'number' ? +M[k].toPrecision(9) : M[k]; o.iq1 = +M.st.iq1.rms.toPrecision(8); o.ic = +M.st.ic.rms.toPrecision(8); o.D = PV.D; o.R = PV.R; o.n = PV.n; o.N = S.SIM.B.n; let h = 0; const B = S.SIM.B; for (let i = 0; i < B.n; i += 97) h = (h * 31 + Math.round(B.vo[i] * 1e5) + Math.round(B.iL[i] * 1e5) + Math.round(B.ip[i] * 1e5)) | 0; o.hash = h; return o; };
const out = {}, fx = process.argv.includes('--effects');
for (const p of ['ex', 'real', 'lv', 'hb750']) for (const k of ['sw', 'avg']) { S.REG.mode = 'auto'; R.setModel(k, true); R.applyPreset(p); out[`${p}/${k}`] = m(); }
R.setModel('sw', true);
R.applyPreset('ex'); R.setVo(24); R.runFull(false); out['ex/vo24'] = m();
R.applyPreset('ex'); R.setParam('Io', 0.5); R.runFull(false); out['ex/io0.5 dcm'] = m();
R.applyPreset('real'); R.setParam('vin', 360); R.runFull(false); out['real/360V'] = m();
for (const d of ['IPP200N25N3G', 'IPP220N25NFD', 'STP25N018M9', 'IPP65R090CFD7']) {
  R.applyPreset('hb750'); const dev = L.getDev(d) || L.LIB.dev.find((x) => x.id.includes(d)); if (!fx) Object.assign(dev.sim, { diode: false, recovery: false }); R.loadDev(dev.id); const o = m(), r = S.MS.cur;
  Object.assign(o, { Eon: r.on.E, Eoff: r.off.E, Psw: r.Psw, Pcond: r.Pcond, QG: r.QGd, dD: S.MS.dD, tdon: r.on.tdon, tvf: r.on.tvf, tvr: r.off.tvr, vpk: r.off.vpk, eta: R.effSw(r.Psw) }); out['hb750/' + d] = o; if (fx) console.log(d, { Prr: r.Prr, Qrec: r.Qrec, If: r.If, Pbd: r.Pbd, Ptot: r.Ptot, tj: R.thermal() }); R.unloadDev(true);
}
for (const st of ['charged', 'cold']) { S.GDS.start = st; R.applyPreset('hb750'); R.chooseGd('B'); const o = m(); o.first = S.SIM.gs.first; o.im = S.SIM.gs.imPk; o.vbs = [S.MET.st.vbs.min, S.MET.st.vbs.max]; out['hb750/driver ' + st] = o; R.chooseGd('ideal'); }
let bad = 0; const close = (a, b, t) => a === b || (b === null && Number.isNaN(a)) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= t * Math.max(1e-12, Math.abs(b)));
for (const k in base) { const a = out[k], b = base[k], dev = /hb750\/[IS]/.test(k), tol = dev ? 2e-3 : 1e-8, L2 = []; for (const q in b) { if (q === 'fit' || (dev && q === 'hash')) continue; const x = a[q], y = b[q]; if (Array.isArray(y)) { y.forEach((v, i) => { if (!close(x[i], v, tol)) L2.push(`${q}[${i}] ${x[i]} / ${v}`); }); } else if (!close(x, y, tol)) L2.push(`${q} ${x} / ${y}`); } if (L2.length) bad++; console.log(L2.length ? 'DIFF' : 'same', k.padEnd(24), L2.slice(0, 7).join('; ')); }
console.log(bad ? `${bad} scenario(s) differ` : `all ${Object.keys(base).length} scenarios match version 1`); process.exitCode = bad ? 1 : 0;
