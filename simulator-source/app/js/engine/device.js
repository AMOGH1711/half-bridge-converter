/* ===================== MOSFET device records and model generation =====================
   A record keeps what the datasheet says: min, typ and max apart, with the test condition, the page and the position.
   Three steps turn it into a model that the simulation uses:
     1. audit()    lists what is missing. Nothing is filled in silently: a value that the model needs is typed in, or an
                   estimate is shown with its reason and accepted by the user, and stays marked as an estimate.
     2. flatten()  picks one column of the record (the model corner) for the fitting code in mosfet.js.
     3. build()    fits the behavioural model and adds the on-resistance over temperature, the body diode, the reverse
                   recovery, the thermal path and the comparison with the datasheet's own switching test. */
import { MOSM } from './mosfet.js';
import { HOT } from './parts.js';

/* key: [label (HTML), unit, group, main column, short explanation] */
export const PSPEC = {
  vds: ['Drain-source voltage V<sub>(BR)DSS</sub>', 'V', 'el', 'min', 'Largest drain-source voltage the part blocks. In a half-bridge it must exceed the full bus voltage plus ringing.'],
  vgsMax: ['Gate-source voltage V<sub>GS</sub>', 'V', 'el', 'max', 'Absolute limit of the gate voltage, both polarities unless the datasheet says otherwise.'],
  idC25: ['Drain current I<sub>D</sub>, T<sub>C</sub> = 25 °C', 'A', 'el', 'max', 'Continuous drain current with the case held at 25 °C: a thermal limit, rarely reachable in practice.'],
  idC100: ['Drain current I<sub>D</sub>, hot case', 'A', 'el', 'max', 'Continuous drain current at a case temperature of 100 °C (or the hot temperature in the datasheet).'],
  idPulse: ['Pulsed drain current I<sub>D,pulse</sub>', 'A', 'el', 'max', 'Limit for short pulses, such as start-up peaks.'],
  rds: ['On-resistance R<sub>DS(on)</sub>, 25 °C', 'mΩ', 'el', 'typ', 'Channel resistance when fully on. Sets the conduction loss and the resistive drop in the simulation.'],
  vth: ['Gate threshold V<sub>GS(th)</sub>', 'V', 'el', 'typ', 'Gate voltage at which the channel starts to conduct. Sets the switching delays and the margin against false turn-on.'],
  gfs: ['Transconductance g<sub>fs</sub>', 'S', 'el', 'typ', 'Slope of the transfer curve. Sets how the Miller plateau moves with current.'],
  qg: ['Total gate charge Q<sub>g</sub>', 'nC', 'el', 'typ', 'Charge to bring the gate to its full drive voltage. Sets driver power and current.'],
  qgs: ['Gate-source charge Q<sub>gs</sub>', 'nC', 'el', 'typ', 'Charge up to the Miller plateau.'],
  qgd: ['Gate-drain charge Q<sub>gd</sub>', 'nC', 'el', 'typ', 'Miller charge. With the driver current it sets how long the voltage transition takes, and so most of the switching loss.'],
  qsw: ['Switching charge Q<sub>sw</sub>', 'nC', 'el', 'typ', 'Charge from threshold to the end of the plateau.'],
  qgth: ['Charge at threshold Q<sub>g(th)</sub>', 'nC', 'el', 'typ', 'Gate charge when the threshold is reached.'],
  vpl: ['Plateau voltage V<sub>plateau</sub>', 'V', 'el', 'typ', 'Gate voltage during the Miller plateau at the test current.'],
  ciss: ['Input capacitance C<sub>iss</sub>', 'pF', 'el', 'typ', 'C<sub>GS</sub> + C<sub>GD</sub>. Sets the gate delays.'],
  coss: ['Output capacitance C<sub>oss</sub>', 'pF', 'el', 'typ', 'C<sub>DS</sub> + C<sub>GD</sub>. Its energy is lost at every hard turn-on.'],
  crss: ['Reverse transfer capacitance C<sub>rss</sub>', 'pF', 'el', 'typ', 'The Miller capacitance C<sub>GD</sub>.'],
  qoss: ['Output charge Q<sub>oss</sub>', 'nC', 'el', 'typ', 'Charge stored in C<sub>oss</sub> at the test voltage. Fixes how C<sub>oss</sub> changes with voltage.'],
  coTr: ['Time-related C<sub>o(tr)</sub>', 'pF', 'el', 'typ', 'Constant capacitance with the same charge as C<sub>oss</sub> over the stated range.'],
  coEr: ['Energy-related C<sub>o(er)</sub>', 'pF', 'el', 'typ', 'Constant capacitance with the same energy as C<sub>oss</sub> over the stated range.'],
  eoss: ['Output energy E<sub>oss</sub>', 'µJ', 'el', 'typ', 'Energy stored in C<sub>oss</sub> at the test voltage.'],
  tdon: ['Turn-on delay t<sub>d(on)</sub>', 'ns', 'sw', 'typ', 'In the maker’s test circuit. The model’s own delay with your driver is in the switching view.'],
  tr: ['Rise time t<sub>r</sub>', 'ns', 'sw', 'typ', 'In the maker’s test circuit, usually with a resistive load.'],
  tdoff: ['Turn-off delay t<sub>d(off)</sub>', 'ns', 'sw', 'typ', 'In the maker’s test circuit.'],
  tf: ['Fall time t<sub>f</sub>', 'ns', 'sw', 'typ', 'In the maker’s test circuit, usually with a resistive load.'],
  eon: ['Turn-on energy E<sub>on</sub>', 'µJ', 'sw', 'typ', 'Energy lost per turn-on in the maker’s test. Rarely listed for silicon; usual for SiC.'],
  eoff: ['Turn-off energy E<sub>off</sub>', 'µJ', 'sw', 'typ', 'Energy lost per turn-off in the maker’s test.'],
  rg: ['Internal gate resistance R<sub>G,int</sub>', 'Ω', 'sw', 'typ', 'Adds to the driver and external gate resistance, and so slows every transition.'],
  vsd: ['Body diode voltage V<sub>SD</sub>', 'V', 'bd', 'typ', 'Drop of the body diode. It conducts while leakage current returns to the bus after each turn-off.'],
  trr: ['Reverse recovery time t<sub>rr</sub>', 'ns', 'bd', 'typ', 'Time the body diode needs to stop conducting.'],
  qrr: ['Reverse recovery charge Q<sub>rr</sub>', 'nC', 'bd', 'typ', 'Charge that has to be removed from the body diode. Scaled to the real current and slope by the model.'],
  irrm: ['Peak recovery current I<sub>rrm</sub>', 'A', 'bd', 'typ', 'Peak reverse current while the body diode recovers.'],
  tjMax: ['Junction temperature T<sub>j</sub>, max', '°C', 'th', 'max', 'Limit for the calculated junction temperature.'],
  rthjc: ['Thermal resistance R<sub>θJC</sub>', 'K/W', 'th', 'max', 'Junction to case. Used when the junction temperature is calculated from the losses.'],
  rthja: ['Thermal resistance R<sub>θJA</sub>', 'K/W', 'th', 'max', 'Junction to ambient without a heatsink, on the maker’s test board.'],
  rdsHot: ['On-resistance R<sub>DS(on)</sub>, hot', 'mΩ', 'th', 'typ', 'On-resistance at the hot temperature below. Gives the real temperature slope of the conduction loss.'],
  ptot: ['Power dissipation P<sub>tot</sub>, T<sub>C</sub> = 25 °C', 'W', 'th', 'max', 'Largest dissipation with the case at 25 °C.'],
};
/* test conditions the model needs as numbers: [label, unit, belongs to] */
export const CSPEC = {
  rdsVgs: ['Gate voltage of the R<sub>DS(on)</sub> test', 'V', 'rds'], rdsId: ['Current of the R<sub>DS(on)</sub> test', 'A', 'rds'], rdsHotT: ['Temperature of the hot R<sub>DS(on)</sub>', '°C', 'rdsHot'],
  ith: ['Threshold test current', 'µA', 'vth'], gfsId: ['g<sub>fs</sub> test current', 'A', 'gfs'],
  capV: ['Capacitance test voltage', 'V', 'ciss'], qossV: ['Q<sub>oss</sub> test voltage', 'V', 'qoss'], coV: ['C<sub>o(tr)</sub>, C<sub>o(er)</sub>: 0 to', 'V', 'coTr'], eossV: ['E<sub>oss</sub> test voltage', 'V', 'eoss'],
  qVdd: ['Gate-charge test V<sub>DD</sub>', 'V', 'qg'], qId: ['Gate-charge test I<sub>D</sub>', 'A', 'qg'], qVgs: ['Gate-charge test V<sub>GS</sub>', 'V', 'qg'],
  swVdd: ['Switching test V<sub>DD</sub>', 'V', 'tdon'], swId: ['Switching test I<sub>D</sub>', 'A', 'tdon'], swRg: ['Switching test R<sub>G</sub>', 'Ω', 'tdon'], swVgs: ['Switching test V<sub>GS</sub>', 'V', 'tdon'],
  vsdI: ['V<sub>SD</sub> test current', 'A', 'vsd'], rrIf: ['Recovery test current I<sub>F</sub>', 'A', 'qrr'], rrDi: ['Recovery test di/dt', 'A/µs', 'qrr'], rrVr: ['Recovery test voltage', 'V', 'qrr'],
  eVdd: ['E<sub>on</sub>, E<sub>off</sub> test voltage', 'V', 'eon'], eId: ['E<sub>on</sub>, E<sub>off</sub> test current', 'A', 'eon'], eRg: ['E<sub>on</sub>, E<sub>off</sub> test R<sub>G</sub>', 'Ω', 'eon'],
};
export const PGROUPS = [['el', 'Electrical characteristics'], ['sw', 'Switching characteristics'], ['bd', 'Body diode and reverse recovery'], ['th', 'Thermal characteristics']];
export const TECH = { lv: 'Silicon trench', sj: 'Superjunction', sic: 'Silicon carbide', gan: 'GaN', other: 'Other' };
export const SRC = { ds: 'Datasheet', ocr: 'Datasheet, read by OCR', dist: 'Distributor listing', web: 'Web listing', user: 'Entered by you', est: 'Estimate', asm: 'Assumption', curve: 'Curve data' };
export const SLOTS = ['min', 'typ', 'max'];
export const CORNERS = { std: 'Standard: R<sub>DS(on)</sub> max, charges typ', typ: 'Typical values', max: 'Worst case: maximum values' };
export const SIM0 = { corner: 'std', delays: true, diode: true, recovery: true, loss: 'model' };

const num = (x) => (x === null || x === '' || x === undefined ? undefined : Number.isFinite(+x) ? +x : undefined);
const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
const httpsOnly = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');
export const uid = () => 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* a record from any source, with everything unexpected removed */
/* ids and keys end up in attributes, so a record from a file may only bring plain characters */
export const safeId = (x) => String(x).replace(/[^\w.:+~-]/g, '-');
export function cleanDevice(d) {
  const o = { v: 2, id: safeId(str(d.id, 80)) || uid(), pn: str(d.pn, 60) || 'Unnamed', mfr: str(d.mfr, 60), fam: str(d.fam, 80), tech: TECH[d.tech] ? d.tech : 'lv', pkg: str(d.pkg, 80), rev: str(d.rev, 80), url: httpsOnly(d.url), via: str(d.via, 20) || 'manual', note: str(d.note, 400), ready: d.ready !== false, p: {}, c: {}, curves: null, accept: {}, srcs: [], warn: (Array.isArray(d.warn) ? d.warn : []).slice(0, 8).map((w) => str(w, 240)).filter(Boolean) };
  for (const k in PSPEC) {
    const e = d.p && d.p[k]; if (!e || typeof e !== 'object') continue; const r = {};
    for (const s of SLOTS) { const x = num(e[s]); if (x !== undefined) r[s] = x; }
    if (!SLOTS.some((s) => r[s] !== undefined)) continue;
    r.src = SRC[e.src] ? e.src : 'user'; r.cond = str(e.cond, 180); if (num(e.page)) r.page = +e.page; if (num(e.y) !== undefined) { r.y = +e.y; r.h = num(e.h) || 8; }
    if (Array.isArray(e.words)) r.words = e.words.slice(0, 12).filter((w) => w && num(w.x) !== undefined).map((w) => ({ x: +w.x, y: +w.y, w: +w.w, h: +w.h }));
    if (Array.isArray(e.label)) r.label = e.label.slice(0, 40).filter((w) => w && num(w.x) !== undefined).map((w) => ({ x: +w.x, y: +w.y, w: +w.w, h: +w.h }));
    if (e.edited && typeof e.edited === 'object') r.edited = Object.fromEntries(SLOTS.filter((s) => e.edited[s]).map((s) => [s, true]));
    if (e.est && typeof e.est === 'object') { const t = Object.fromEntries(SLOTS.filter((s) => e.est[s] && r[s] !== undefined).map((s) => [s, true])); if (Object.keys(t).length) r.est = t; }
    if (num(e.conf) !== undefined) r.conf = +e.conf; if (e.multi) r.multi = true; if (e.how) r.how = str(e.how, 160);
    o.p[k] = r;
  }
  for (const k in CSPEC) { const e = d.c && d.c[k]; const v = num(e && typeof e === 'object' ? e.v : e); if (v !== undefined) o.c[k] = { v, src: e && SRC[e.src] ? e.src : 'ds' }; }
  if (d.accept && typeof d.accept === 'object') for (const k in d.accept) if (/^[\w.]{1,40}$/.test(k) && d.accept[k]) o.accept[k] = str(d.accept[k] === true ? 'accepted' : d.accept[k], 160);
  if (d.curves && typeof d.curves === 'object') { const c = {}; for (const k of ['ciss', 'coss', 'crss', 'qg', 'rdsT']) if (Array.isArray(d.curves[k])) { const a = d.curves[k].filter((p) => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) && +p[1] > 0).slice(0, 80).map((p) => [+p[0], +p[1]]); if (a.length >= 3) c[k] = a.sort((x, y) => x[0] - y[0]); } if (Object.keys(c).length) o.curves = c; }
  if (Array.isArray(d.srcs)) o.srcs = d.srcs.slice(0, 12).map((s) => ({ t: str(s && s.t, 160) || 'source', u: httpsOnly(s && s.u) }));
  if (d.ds && typeof d.ds === 'object') o.ds = { id: safeId(str(d.ds.id, 80)), name: str(d.ds.name, 160), pages: num(d.ds.pages) || 0 };
  o.sim = { ...SIM0, ...(d.sim && typeof d.sim === 'object' ? { corner: CORNERS[d.sim.corner] ? d.sim.corner : 'std', delays: d.sim.delays !== false, diode: d.sim.diode !== false, recovery: d.sim.recovery !== false, loss: d.sim.loss === 'ds' ? 'ds' : 'model' } : {}) };
  return o;
}

/* version 1 records kept one number per key (rdsTyp, rdsMax, vthMin ...) */
export function fromV1(d) {
  if (d && d.v === 2) return cleanDevice(d);
  const p = {}, c = {}, V = d.p || {}, put = (k, s, from) => { const e = V[from]; const x = num(e && e.v); if (x === undefined) return; const r = (p[k] ??= { src: SRC[e.src] ? e.src : 'user', cond: str(e.cond, 180) }); r[s] = x; if (!r.cond && e.cond) r.cond = str(e.cond, 180); };
  put('rds', 'typ', 'rdsTyp'); put('rds', 'max', 'rdsMax'); put('vth', 'typ', 'vth'); put('vth', 'min', 'vthMin'); put('vth', 'max', 'vthMax'); put('rdsHot', 'typ', 'rdsHot');
  for (const k in PSPEC) if (!p[k] && V[k]) put(k, PSPEC[k][3], k);
  for (const k in CSPEC) if (V[k]) c[k] = { v: num(V[k].v), src: SRC[V[k].src] ? V[k].src : 'ds' };
  if (p.rdsHot && !c.rdsHotT) c.rdsHotT = { v: 150, src: 'ds' };
  const cond = V.tdon && V.tdon.cond ? String(V.tdon.cond) : ''; const g = (re) => { const m = re.exec(cond); return m ? parseFloat(m[1]) : undefined; };
  const add = (k, v) => { if (v !== undefined && !c[k]) c[k] = { v, src: 'ds' }; };
  add('swVdd', g(/VDD\s*=?\s*([\d.]+)/)); add('swId', g(/ID\s*=?\s*([\d.]+)/)); add('swRg', g(/RG\s*=?\s*([\d.]+)/)); add('swVgs', g(/VGS\s*=?\s*([\d.]+)/));
  const rc = V.qrr && V.qrr.cond ? String(V.qrr.cond) : ''; const m1 = /I(?:F|SD)\s*=?\s*([\d.]+)/.exec(rc), m2 = /([\d.]+)\s*A\/µs/.exec(rc); add('rrIf', m1 ? +m1[1] : undefined); add('rrDi', m2 ? +m2[1] : undefined);
  const vc = V.rdsTyp && V.rdsTyp.cond ? String(V.rdsTyp.cond) : ''; const m3 = /VGS\s*=?\s*([\d.]+)/.exec(vc); add('rdsVgs', m3 ? +m3[1] : undefined);
  const o = cleanDevice({ ...d, p, c, via: d.via === 'web search' ? 'web' : d.via === 'pdf' ? 'datasheet' : d.via, ready: true });
  /* models from version 1 were made with these estimates, so they keep them, marked as such */
  for (const a of audit(o)) if (a.level === 'estimate') o.accept[a.key] = 'carried over from version 1';
  return o;
}

/* ---------- value access ---------- */
export const val = (d, k, s) => { const e = d.p[k]; if (!e) return undefined; if (s) return e[s]; return e[PSPEC[k][3]] ?? e.typ ?? e.max ?? e.min; };
export const cval = (d, k) => (d.c[k] ? d.c[k].v : undefined);
export const typical = (d, k) => { const e = d.p[k]; if (!e) return undefined; return e.typ ?? (e.min !== undefined && e.max !== undefined ? (e.min + e.max) / 2 : e.max ?? e.min); };
export const rdsMaxOf = (d) => val(d, 'rds', 'max') ?? (val(d, 'rds', 'typ') !== undefined ? val(d, 'rds', 'typ') * 1.2 : undefined);
export const fmtNum = (x) => (x === undefined ? '' : String(+(+x).toPrecision(5)));

/* ---------- what is missing ---------- */
const r3 = (x) => +(+x).toPrecision(3);
export function audit(d) {
  const L = [], has = (k, s) => (s ? val(d, k, s) !== undefined : !!d.p[k]), C = (k) => cval(d, k);
  const need = (key, title, why, kind = 'p') => L.push({ key, level: 'required', title, why, kind });
  const est = (key, title, v, unit, how, affects, kind = 'p', slot = 'typ') => L.push({ key, level: 'estimate', title, v, unit, how, affects, kind, slot });
  const info = (key, title, why) => L.push({ key, level: 'info', title, why });
  const tech = d.tech, vds = val(d, 'vds');
  if (!has('vds')) need('vds', 'Drain-source voltage rating', 'Needed to check the part against the bus voltage.');
  if (!has('rds')) need('rds', 'On-resistance R<sub>DS(on)</sub>', 'Sets the conduction loss and the voltage drop.');
  else if (!has('rds', 'max')) est('rds.max', 'On-resistance, maximum', r3(val(d, 'rds', 'typ') * 1.2), 'mΩ', '1.2 × the typical value', 'conduction loss', 'p', 'max');
  else if (!has('rds', 'typ')) est('rds.typ', 'On-resistance, typical', r3(val(d, 'rds', 'max') / 1.2), 'mΩ', 'the maximum value ÷ 1.2', 'channel resistance during switching');
  const vt = typical(d, 'vth');
  if (!has('vth')) need('vth', 'Gate threshold voltage', 'Sets the switching delays and the plateau.');
  else if (!has('vth', 'typ')) est('vth.typ', 'Gate threshold, typical', r3(vt), 'V', has('vth', 'min') && has('vth', 'max') ? 'halfway between minimum and maximum' : 'the only listed limit', 'switching delays');
  if (!has('ciss')) { if (has('qgs') && has('vpl')) est('ciss', 'Input capacitance', r3(val(d, 'qgs') / val(d, 'vpl') * 1e3), 'pF', 'Q<sub>gs</sub> ÷ plateau voltage', 'gate delays'); else need('ciss', 'Input capacitance C<sub>iss</sub>', 'Sets the gate delays.'); }
  if (!has('qgd') && !has('crss') && !(d.curves && d.curves.crss)) need('qgd', 'Gate-drain charge Q<sub>gd</sub> (or C<sub>rss</sub>)', 'Sets the length of the voltage transition, and so most of the switching loss.');
  else if (!has('qgd') && !(d.curves && d.curves.crss)) est('miller', 'Miller charge', undefined, '', 'C<sub>rss</sub> with a typical voltage dependence, because Q<sub>gd</sub> is not listed', 'switching loss', 'flag');
  else if (!has('crss') && !(d.curves && d.curves.crss)) { if (has('qg') && has('qgs')) est('crss', 'Reverse transfer capacitance', undefined, '', 'shape of C<sub>GD</sub> derived from Q<sub>gd</sub> and Q<sub>g</sub>', 'dv/dt near the bus voltage', 'flag'); else need('crss', 'Reverse transfer capacitance C<sub>rss</sub>', 'Needed together with Q<sub>gd</sub> when Q<sub>g</sub> or Q<sub>gs</sub> is missing.'); }
  if (!has('coss') && !(d.curves && d.curves.coss)) need('coss', 'Output capacitance C<sub>oss</sub>', 'Sets the capacitive turn-on loss and the turn-off slope.');
  else if (!has('qoss') && !has('coTr') && !has('eoss') && !has('coEr') && !(d.curves && d.curves.coss)) { const k = { lv: 4.5, sj: 12, sic: 2.2, gan: 1.5 }[tech] || 4.5, cv = C('capV') || (vds ? Math.min(100, vds / 2) : 100); est('cossShape', 'Output charge', r3(k * (val(d, 'coss') || 0) * 1e-3 * cv), 'nC', `${k} × C<sub>oss</sub>V, usual for ${TECH[tech].toLowerCase()} parts`, 'capacitive turn-on loss', 'flag'); }
  if (!has('vpl')) { const q = has('qgs') && has('ciss'); est('vpl', 'Plateau voltage', r3(q ? val(d, 'qgs') / val(d, 'ciss') * 1e3 : (vt || 3) + 1.2), 'V', q ? 'Q<sub>gs</sub> ÷ C<sub>iss</sub>' : 'threshold + 1.2 V', 'transition times', 'flag'); }
  if (!has('gfs') || C('gfsId') === undefined) est('gfs', has('gfs') ? 'Test current of g<sub>fs</sub>' : 'Transconductance', undefined, '', 'transfer curve through the threshold and the plateau, with a typical sub-threshold slope', 'plateau at other currents', 'flag');
  if (!has('rg')) est('rg', 'Internal gate resistance', 1.5, 'Ω', 'a common value for power MOSFETs', 'length of every transition');
  if (C('ith') === undefined) est('ith', 'Threshold test current', 250, 'µA', 'the usual test current', 'threshold region', 'c');
  if (C('capV') === undefined) est('capV', 'Capacitance test voltage', vds ? r3(Math.min(100, 0.5 * vds)) : 100, 'V', 'half the rating, up to 100 V', 'capacitance curves', 'c');
  if (C('qVdd') === undefined) { const cv = C('capV') || (vds ? Math.min(100, 0.5 * vds) : 100); est('qVdd', 'Gate-charge test V<sub>DD</sub>', r3(Math.min(cv * 1.25, 0.8 * (vds || cv))), 'V', '1.25 × the capacitance test voltage', 'Miller charge at your bus voltage', 'c'); }
  if (C('qId') === undefined) est('qId', 'Gate-charge test current', r3((val(d, 'idC25') || 20) / 2), 'A', has('idC25') ? 'half the rated current' : '10 A', 'plateau voltage', 'c');
  if (C('qVgs') === undefined && has('qg')) est('qVgs', 'Gate voltage of the gate-charge test', C('rdsVgs') > 3 ? C('rdsVgs') : 10, 'V', C('rdsVgs') > 3 ? 'the gate voltage of the R<sub>DS(on)</sub> test' : 'the usual test voltage', 'gate-drive power', 'c');
  if (!has('rdsHot') && !(d.curves && d.curves.rdsT)) { const a = (HOT[tech] || HOT.lv).a; est('tempco', 'On-resistance over temperature', undefined, '', `+${(a * 100).toFixed(2)} % of the 25 °C value per °C, usual for ${TECH[tech].toLowerCase()} parts`, 'conduction loss when hot', 'flag'); }
  else if (has('rdsHot') && C('rdsHotT') === undefined && !(d.curves && d.curves.rdsT)) est('rdsHotT', 'Temperature of the hot on-resistance', 150, '°C', 'the usual hot test temperature', 'conduction loss when hot', 'c');
  if (!has('vsd')) est('vsd', 'Body diode voltage', { sic: 3.5, gan: 2 }[tech] || 0.9, 'V', `usual for ${TECH[tech].toLowerCase()} parts`, 'body-diode loss');
  if (has('qrr') && (C('rrIf') === undefined || C('rrDi') === undefined)) { if (C('rrIf') === undefined) est('rrIf', 'Recovery test current', r3((val(d, 'idC25') || 20) / 2), 'A', 'half the rated current', 'recovery loss', 'c'); if (C('rrDi') === undefined) est('rrDi', 'Recovery test di/dt', 100, 'A/µs', 'the usual test slope', 'recovery loss', 'c'); }
  if (!has('qrr')) info('qrr', 'Reverse recovery charge', tech === 'gan' ? 'GaN transistors have no body diode, so there is no recovery loss.' : 'Reverse-recovery loss is left out of the results.');
  if (!has('rthjc')) info('rthjc', 'Thermal resistance R<sub>θJC</sub>', 'The junction temperature cannot be calculated from the losses; it stays at the value you set.');
  if (!has('tjMax')) info('tjMax', 'Maximum junction temperature', 'The junction temperature is not checked.');
  if (!has('eon') || !has('eoff')) info('eon', 'Datasheet E<sub>on</sub> and E<sub>off</sub>', 'Switching loss comes from the behavioural model only.');
  const lim = [['vgsMax', 'gate voltage'], ['idC100', 'RMS current'], ['idPulse', 'peak current']].filter(([k]) => !has(k) && !(k === 'idC100' && has('idC25'))); if (lim.length) info('limits', 'Ratings: ' + lim.map((x) => x[1]).join(', '), 'These limits are not checked.');
  for (const a of L) if (a.level === 'estimate') a.ok = !!d.accept[a.key];
  return L;
}
export const openItems = (d) => audit(d).filter((a) => a.level === 'required' || (a.level === 'estimate' && !a.ok));
/* the user accepts an estimate: numbers go into the record, marked as estimates */
export function acceptEstimate(d, a) {
  d.accept[a.key] = a.how.replace(/<[^>]+>/g, '');
  if (a.v === undefined || a.kind === 'flag') return;
  if (a.kind === 'c') { d.c[a.key] = { v: a.v, src: 'est' }; return; }
  const [k, s] = a.key.split('.'), slot = s || a.slot || 'typ'; const e = (d.p[k] ??= { src: 'est', cond: '' }); e[slot] = a.v; (e.est ??= {})[slot] = true; if (e.src !== 'est') e.edited = { ...(e.edited || {}) }; e.how = d.accept[a.key];
}

/* values that cannot belong together: usually a misread digit, a lost decimal point or a wrong row. Returns [{keys, msg}]. */
export function implausible(d) {
  const o = [], T = (k) => typical(d, k), L = (k) => PSPEC[k][0], add = (keys, msg) => o.push({ keys, msg });
  for (const k in d.p) { const e = d.p[k], v = SLOTS.map((s) => e[s]).filter((x) => x !== undefined); for (let i = 1; i < v.length; i++) if (v[i] < v[i - 1] * 0.999) { add([k], `${L(k)}: minimum, typical and maximum are not in rising order.`); break; } }
  const ci = T('ciss'), co = T('coss'), cr = T('crss'), qg = T('qg'), qs = T('qgs'), qd = T('qgd'), vg = cval(d, 'qVgs') || 10, r = T('rds'), rh = T('rdsHot'), vt = T('vth'), vp = T('vpl'), i1 = val(d, 'idC25'), i2 = val(d, 'idC100'), a = val(d, 'rthjc'), b = val(d, 'rthja');
  if (cr > ci || (cr > co && d.tech !== 'gan')) add(['crss'], `${L('crss')} is larger than ${cr > ci ? 'C<sub>iss</sub>' : 'C<sub>oss</sub>'}, which contains it.`);
  if (qg && (qs || 0) + (qd || 0) > 1.25 * qg) add(['qg', 'qgs', 'qgd'], 'Q<sub>gs</sub> + Q<sub>gd</sub> is larger than the total gate charge.');
  if (qg && ci && (qg * 1e3 / (ci * vg) > 8 || qg * 1e3 / (ci * vg) < 0.4)) add(['qg', 'ciss'], 'Total gate charge and input capacitance do not fit together; one of them may be off by a factor of ten.');
  if (r && rh && rh < 0.9 * r) add(['rdsHot'], 'The hot on-resistance is below the value at 25 °C.'); if (vt && vp && vp < 0.8 * vt) add(['vpl'], 'The plateau voltage is below the threshold.'); if (i1 && i2 && i2 > 1.02 * i1) add(['idC100'], 'The hot-case current is above the 25 °C current.'); if (a && b && a > b) add(['rthjc'], 'R<sub>θJC</sub> is larger than R<sub>θJA</sub>.');
  return o;
}

/* ---------- one column of the record for the fitting code ---------- */
export function flatten(d, corner = 'std') {
  const p = {}, src = (k) => (d.p[k] ? (d.p[k].src === 'ocr' ? 'ds' : MOSM.SRC[d.p[k].src] ? d.p[k].src : 'user') : 'ds'), set = (k, v, s) => { if (v !== undefined) p[k] = { v, src: s || 'ds' }; };
  const pick = (k) => { const e = d.p[k]; if (!e) return undefined; return corner === 'max' ? e.max ?? e.typ ?? e.min : e.typ ?? (e.min !== undefined && e.max !== undefined ? (e.min + e.max) / 2 : e.max ?? e.min); };
  set('vds', val(d, 'vds'), src('vds')); for (const k of ['vgsMax', 'idC25', 'idC100', 'idPulse', 'tjMax', 'rthjc']) set(k, val(d, k), src(k));
  set('vth', typical(d, 'vth'), src('vth')); set('vthMin', val(d, 'vth', 'min'), src('vth')); set('vthMax', val(d, 'vth', 'max'), src('vth'));
  set('rdsTyp', val(d, 'rds', 'typ'), src('rds')); set('rdsMax', val(d, 'rds', 'max'), src('rds')); set('rdsHot', val(d, 'rdsHot'), src('rdsHot'));
  for (const k of ['ciss', 'coss', 'crss', 'qoss', 'coTr', 'coEr', 'eoss', 'qg', 'qgs', 'qgd', 'qsw', 'qgth']) set(k, pick(k), src(k));
  for (const k of ['gfs', 'rg', 'vpl', 'tdon', 'tr', 'tdoff', 'tf', 'vsd', 'trr', 'qrr']) set(k, typical(d, k), src(k));
  for (const k of ['ith', 'gfsId', 'capV', 'qossV', 'coV', 'eossV', 'qVdd', 'qId', 'qVgs']) set(k, cval(d, k));
  return { id: d.id, pn: d.pn, tech: d.tech, p, curves: d.curves };
}

/* ---------- body diode: charge-control model ----------
   A diode that carries IF and is ramped down at s = di/dt keeps the charge Q = s τ² (1 − exp(−IF/(s τ))) at the zero
   crossing (from dQ/dt = i − Q/τ). τ follows from the datasheet's Qrr test and gives Qrr at any current and slope.
   In the half-bridge the diode only conducts during the short leakage reset, so it starts without stored charge and
   reaches the zero crossing with less: Q = s τ² − (τ IF + s τ²) exp(−IF/(s τ)). */
const qAt = (tau, IF, s) => s * tau * tau * (1 - Math.exp(-IF / (s * tau)));
export const qFresh = (tau, IF, s) => Math.max(0, s * tau * tau - (tau * IF + s * tau * tau) * Math.exp(-IF / (s * tau)));
function lifetime(Q, IF, s) { let a = 1e-10, b = 1e-4; if (qAt(b, IF, s) < Q) return NaN; for (let i = 0; i < 90; i++) { const m = Math.sqrt(a * b); if (qAt(m, IF, s) < Q) a = m; else b = m; } return Math.sqrt(a * b); }

/* ---------- the datasheet's switching test: resistive load, step drive ---------- */
export function resistiveTest(mp, { vdd, id, rg, vgs }) {
  const RL = vdd / id, Rg = rg + mp.RGi, Cgs = mp.CGS;
  const run = (on) => {
    let g = on ? 0 : vgs, v = on ? vdd : 0;
    if (!on) { let a = 0, b = vdd; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (MOSM.chan(mp, vgs, m)[0] > (vdd - m) / RL) b = m; else a = m; } v = (a + b) / 2; }
    const vd = on ? vgs : 0, T = [], G = [], V = []; let t = 0, dt = 2e-11; T.push(0); G.push(g); V.push(v);
    for (let n = 0; n < 40000 && t < 5e-5; n++) {
      let g1 = g, v1 = v, ok = false; const qgs0 = Cgs * g, qgd0 = mp.cgd.q(v - g), qds0 = mp.cds.q(v);
      for (let it = 0; it < 30; it++) {
        const [ich, gm, gds] = MOSM.chan(mp, g1, v1), cgd = mp.cgd.c(v1 - g1), cds = mp.cds.c(v1), dq = (mp.cgd.q(v1 - g1) - qgd0) / dt;
        const f1 = (vd - g1) / Rg - (Cgs * g1 - qgs0) / dt + dq, f2 = (vdd - v1) / RL - ich - (mp.cds.q(v1) - qds0) / dt - dq;
        const a = -1 / Rg - Cgs / dt - cgd / dt, b = cgd / dt, c = -gm + cgd / dt, e = -1 / RL - gds - cds / dt - cgd / dt, det = a * e - b * c; if (!det) break;
        let x = (-f1 * e + f2 * b) / det, y = (-a * f2 + c * f1) / det; const m = Math.max(Math.abs(x), Math.abs(y)), lim = 0.2 * vdd + 2; if (m > lim) { x *= lim / m; y *= lim / m; } g1 += x; v1 += y; if (m < 1e-7 * (1 + vdd)) { ok = true; break; }
      }
      if (!ok) { dt *= 0.3; if (dt < 1e-16) break; continue; }
      const r = Math.max(Math.abs(g1 - g) / (0.01 * vgs), Math.abs(v1 - v) / (0.008 * vdd)); if (r > 2) { dt *= 0.5; continue; }
      t += dt; g = g1; v = v1; T.push(t); G.push(g); V.push(v); dt = Math.min(2e-9, dt * Math.min(2, Math.max(0.5, 0.9 / Math.max(r, 1e-3))));
      if (on ? g > 0.97 * vgs && v < 0.05 * vdd : g < 0.03 * vgs && v > 0.97 * vdd) break;
    }
    return { T, G, V };
  };
  const cross = (o, key, lv, up) => { const a = o[key]; for (let i = 1; i < a.length; i++) if (up ? a[i - 1] < lv && a[i] >= lv : a[i - 1] > lv && a[i] <= lv) return o.T[i - 1] + (lv - a[i - 1]) / (a[i] - a[i - 1]) * (o.T[i] - o.T[i - 1]); return NaN; };
  const A = run(true), B = run(false);
  return { tdon: cross(A, 'V', 0.9 * vdd, false) - cross(A, 'G', 0.1 * vgs, true), tr: cross(A, 'V', 0.1 * vdd, false) - cross(A, 'V', 0.9 * vdd, false), tdoff: cross(B, 'V', 0.1 * vdd, true) - cross(B, 'G', 0.9 * vgs, false), tf: cross(B, 'V', 0.9 * vdd, true) - cross(B, 'V', 0.1 * vdd, true) };
}

/* ---------- the model that the simulation uses ---------- */
export function build(d) {
  const sim = d.sim || SIM0, flat = flatten(d, sim.corner), mp = MOSM.fit(flat); mp.flat = flat;
  const a0 = (HOT[d.tech] || HOT.lv).a, typ = val(d, 'rds', 'typ'), max = rdsMaxOf(d), hot = val(d, 'rdsHot'), hotT = cval(d, 'rdsHotT') ?? 150, cv = d.curves && d.curves.rdsT;
  const base = (sim.corner === 'typ' ? typ ?? max : max) * 1e-3; let rel, how;
  if (cv) { const at = (T) => { if (T <= cv[0][0]) return cv[0][1]; for (let i = 1; i < cv.length; i++) if (T <= cv[i][0]) return cv[i - 1][1] + (cv[i][1] - cv[i - 1][1]) * (T - cv[i - 1][0]) / (cv[i][0] - cv[i - 1][0]); return cv[cv.length - 1][1]; }; const r25 = at(25); rel = (T) => at(T) / r25; how = 'datasheet curve'; }
  else if (hot && (d.p.rdsHot.max !== undefined && d.p.rds.max !== undefined && d.p.rdsHot.typ === undefined ? max : typ)) { const ref = d.p.rdsHot.typ !== undefined ? typ ?? max / 1.2 : max, s = (hot / ref - 1) / (hotT - 25); rel = (T) => 1 + s * (T - 25); how = `datasheet value at ${hotT} °C`; }
  else { rel = (T) => 1 + a0 * (T - 25); how = 'typical slope for the technology'; }
  const Q = typical(d, 'qrr'), IF = cval(d, 'rrIf'), s = cval(d, 'rrDi'); const tau = d.tech !== 'gan' && Q > 0 && IF > 0 && s > 0 ? lifetime(Q * 1e-9, IF, s * 1e6) : NaN;
  const eon = typical(d, 'eon'), eoff = typical(d, 'eoff'), eV = cval(d, 'eVdd'), eI = cval(d, 'eId');
  return {
    mp, flat, sim, rdsAt: (T) => base * Math.max(0.2, rel(T)), rel, tempHow: how, vsd: typical(d, 'vsd'), tau, qrrAt: (I, sl) => (tau > 0 && I > 0 && sl > 0 ? qFresh(tau, I, sl) : 0),
    /* the fit follows the capacitances and Qgd; the listed total charge corrects the gate-drive charge at any gate voltage */
    qgK: mp.gq && mp.gq.QG > 0 && typical(d, 'qg') > 0 ? Math.min(2, Math.max(0.5, typical(d, 'qg') * 1e-9 / mp.gq.QG)) : 1,
    rthjc: val(d, 'rthjc'), rthja: val(d, 'rthja'), tjMax: val(d, 'tjMax'), dsE: eon > 0 && eoff > 0 && eV > 0 && eI > 0 ? { eon: eon * 1e-6, eoff: eoff * 1e-6, V: eV, I: eI } : null,
    test: null,
  };
}
/* comparison with the maker's switching times, worked out on demand because it needs its own transient */
export function switchingTest(d, m) {
  const vdd = cval(d, 'swVdd'), id = cval(d, 'swId') ?? cval(d, 'qId'), rg = cval(d, 'swRg'), vgs = cval(d, 'swVgs') ?? cval(d, 'rdsVgs') ?? 10;
  if (!(vdd > 0 && id > 0 && rg >= 0) || !['tdon', 'tr', 'tdoff', 'tf'].some((k) => d.p[k])) return null;
  let r; try { r = resistiveTest(m.mp, { vdd, id, rg, vgs }); } catch (e) { return null; }
  return { cond: { vdd, id, rg, vgs }, rows: ['tdon', 'tr', 'tdoff', 'tf'].map((k) => ({ k, ds: typical(d, k), max: val(d, k, 'max'), model: r[k] * 1e9 })) };
}
