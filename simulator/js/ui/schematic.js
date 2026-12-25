/* The half-bridge schematic: probing wires, selecting parts, dropping library parts on them, and the conduction path. */
import { S, PV, on, emit, log } from '../core/state.js';
import { NETS, BRANCH, trEval, statOf } from '../core/signals.js';
import { lb } from '../engine/converter.js';
import { gdDev, ctrlPart, activeDev } from '../core/run.js';
import { si, sv, sv_, fT } from '../core/format.js';
import { $, icon, esc, showTip, hideTip, put } from './dom.js';
import { plot } from './wave.js';
import { menuAt } from './menu.js';
import { COMPS, live } from './compinfo.js';

/* [net, branch, path]; the path is drawn in the direction of positive current */
const SEGS = [
  ['vin', 'vin', 'M50,214 V60 H140'], ['vin', 'q1', 'M140,60 H260 V112'], ['vin', 'cb1', 'M140,60 V128'],
  ['a', 'cb1', 'M140,136 V250'], ['a', 'cb2', 'M140,250 V298'], ['pgnd', 'cb2', 'M140,306 V410'], ['pgnd', 'vin', 'M140,410 H50 V256'], ['pgnd', 'q2', 'M260,348 V410 H140'],
  ['b', 'q1', 'M260,168 V200'], ['b', 'q2', 'M260,200 V292'], ['b', 'lk', 'M260,200 H298'], ['p1', 'lk', 'M362,200 H410'], ['p1', 'lm', 'M410,200 V210'], ['p1', 't1', 'M410,200 H470 V210'],
  ['a', 't1', 'M470,290 V300 H410'], ['a', 'lm', 'M410,290 V300'], ['a', 'lk', 'M410,300 H340 V250 H140'], ['g1', null, 'M226,140 H242'], ['g2', null, 'M226,320 H242'],
  ['s1', 'd1', 'M532,150 H602'], ['rect', 'd1', 'M628,150 H700'], ['s2', 'd2', 'M532,350 H602'], ['rect', 'd2', 'M628,350 H700 V150'], ['rect', 'l1', 'M700,150 H718'],
  ['out', 'l1', 'M802,150 H840'], ['out', 'c1', 'M840,150 V170'], ['out', 'r1', 'M840,150 H910 V170'],
  ['sgnd', 'r1', 'M910,230 V250 H840'], ['sgnd', 'c1', 'M840,230 V250'], ['sgnd', 'l1', 'M840,250 H530'],
];
const PH = {
  0: ['i1', '<b>Interval I, Q1 on.</b> The primary sees +V<sub>in</sub>/2 between B and A. D1 conducts, D2 blocks nV<sub>in</sub>, and i<sub>L</sub> rises with slope (nV<sub>in</sub>/2 − V<sub>o</sub>)/L.'],
  1: ['fw', '<b>Interval II, freewheel.</b> Both switches are off and both diodes carry about i<sub>L</sub>/2, so every winding voltage is zero and i<sub>L</sub> falls at −V<sub>o</sub>/L.'],
  2: ['i3', '<b>Interval III, Q2 on.</b> The primary sees −V<sub>in</sub>/2, D2 conducts and D1 blocks. The filter sees the same pulse as in interval I, so it runs at 2f<sub>s</sub>.'],
  3: ['fw', '<b>Interval IV, freewheel.</b> As interval II, after Q2 has turned off.'],
  4: ['com', '<b>Turn-on commutation.</b> L<sub>k</sub> limits how fast the primary current can rise, so both diodes still conduct and v<sub>rect</sub> stays at zero: this is the duty-cycle loss.'],
  5: ['rst', '<b>Leakage reset.</b> The switch has turned off; the current in L<sub>k</sub> flows back to the bus through the opposite switch’s body diode until it reaches zero.'],
  6: ['dcm', '<b>Discontinuous interval.</b> The inductor current has reached zero; both diodes are off and C1 alone supplies the load.'],
  8: ['rst', '<b>Magnetizing current returns to the bus.</b> Both switches are off and the secondary cannot carry all of the magnetizing current, so the rest flows through the opposite switch’s body diode.'],
  9: ['jd', '<b>Joint decay.</b> Both switches are off and i<sub>L</sub> has fallen to the reflected magnetizing current, so a single rectifier carries both and they decay together, more slowly.'],
  7: ['avg', 'The averaged model replaces the four intervals by their average, so there is no single conduction path to show.'],
};
const PATHS = {
  i1: 'w-top w-q1 w-bw w-lk w-lk2 w-pri w-a w-cb w-top2 w-vin w-bot w-bot2 w-s1 w-d1 w-rect w-rectL w-L w-out w-ct', i3: 'w-bot w-q2 w-b w-bw w-lk w-lk2 w-pri w-a w-cb w-bot2 w-top w-top2 w-vin w-s2 w-d2 w-rectL w-L w-out w-ct',
  fw: 'w-s1 w-s2 w-d1 w-d2 w-rect w-rectL w-L w-out w-ct', com: 'w-bw w-lk w-lk2 w-pri w-a w-s1 w-s2 w-d1 w-d2 w-rect w-rectL w-L w-out w-ct', rst: 'w-bw w-lk w-lk2 w-pri w-a w-cb w-b w-q1 w-q2 w-s1 w-s2 w-d1 w-d2 w-rect w-rectL w-L w-out w-ct',
  jd: 'w-s1 w-s2 w-d1 w-d2 w-rect w-rectL w-L w-out w-ct', dcm: 'w-out w-ct', avg: '',
};
/* parts of the schematic that a library category fits */
export const FITS = { mos: ['q1', 'q2'], dio: ['d1', 'd2'], cap: ['C'], ind: ['L'], xfmr: ['xf', 'lm', 'lk'], ctrl: ['ctrl'], gd: ['gd'] };

const Q = (y, n) => `<g class="comp" data-c="${n}" tabindex="0" role="button" aria-label="MOSFET ${n.toUpperCase()}"><rect class="hit" x="236" y="${y - 32}" width="118" height="64"/><path class="s" d="M244,${y - 16} V${y + 16}"/><path class="s" d="M250,${y - 20} V${y - 10} M250,${y - 5} V${y + 5} M250,${y + 10} V${y + 20}" stroke-width="2.6"/><path class="s" d="M250,${y - 15} H260 V${y - 28} M250,${y + 15} H260 V${y + 28} M250,${y} H260 V${y + 15}" stroke-width="1.5"/><path class="sf" d="M252,${y} l6,-3.5 v7 z"/><path class="s" d="M272,${y - 22} V${y + 22} M268,${y + 6} H276 M272,${y + 6} L268,${y - 2} H276 Z M260,${y - 22} H272 M260,${y + 22} H272" stroke-width="1.2"/><text class="n" x="282" y="${y - 7}">${n.toUpperCase()}</text><text class="v" x="282" y="${y + 9}" id="dg-${n}"></text></g>`;
const SVG = `<svg id="schem" viewBox="0 0 990 500" role="group" aria-label="Half-bridge converter schematic">
<defs><pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" style="fill:var(--dot)"/></pattern></defs><rect x="-3000" y="-2000" width="7000" height="5000" fill="url(#dots)" id="sbg"/>
<rect class="box" x="382" y="128" width="176" height="236" rx="4"/><text class="nt" x="390" y="143">T1</text>
<g><path class="w pri w-top" d="M50,60 H260"/><path class="w pri w-top2" d="M140,60 V128"/><path class="w pri w-bot" d="M50,410 H260"/><path class="w pri w-bot2" d="M140,342 V410"/><path class="w pri w-vin" d="M50,60 V214 M50,256 V410"/><path class="w pri w-q1" d="M260,60 V112 M260,168 V200"/><path class="w pri w-q2" d="M260,250 V292 M260,348 V410"/><path class="w pri w-b" d="M260,200 V250"/><path class="w pri w-bw" d="M260,200 H300"/><path class="w pri w-lk" d="M300,200 A7.5,7.5 0 0,1 315,200 A7.5,7.5 0 0,1 330,200 A7.5,7.5 0 0,1 345,200 A7.5,7.5 0 0,1 360,200"/><path class="w pri w-lk2" d="M360,200 H470 M410,200 V210 M470,200 V210"/><path class="w pri w-a" d="M140,250 H340 V300 H470 M410,290 V300 M470,290 V300"/><path class="w pri w-cb" d="M140,136 V298 M140,306 V342"/>
<path class="w sec w-s1" d="M530,150 H604"/><path class="w sec w-s2" d="M530,350 H604"/><path class="w sec w-d1" d="M626,150 H700"/><path class="w sec w-d2" d="M626,350 H700 V250"/><path class="w sec w-rect" d="M700,250 V150"/><path class="w sec w-rectL" d="M700,150 H720"/><path class="w sec w-L" d="M720,150 A10,10 0 0,1 740,150 A10,10 0 0,1 760,150 A10,10 0 0,1 780,150 A10,10 0 0,1 800,150"/><path class="w sec w-out" d="M800,150 H910 M840,150 V172 M910,150 V172"/><path class="w sec w-ct" d="M530,250 H690 M710,250 H910 M840,228 V250 M910,228 V250"/><path class="w sec w-ct" d="M690,250 A10,10 0 0,1 710,250"/>
<path class="w pri w-g" d="M226,140 H244 M226,320 H244"/><path class="w sig" d="M178,440 V320 H186 M168,440 V140 H186"/></g>
<g>${[[140, 60, 'pri'], [140, 410, 'pri'], [140, 250, 'pri'], [260, 200, 'pri'], [410, 200, 'pri'], [410, 300, 'pri'], [700, 150, 'sec'], [840, 150, 'sec'], [840, 250, 'sec'], [530, 250, 'sec']].map(([x, y, c]) => `<circle class="j ${c}" cx="${x}" cy="${y}" r="3.2"/>`).join('')}</g>
<text class="lv" x="128" y="246" text-anchor="end">A</text><text class="lv" x="250" y="196" text-anchor="end">B</text>
<path class="s" d="M90,410 V418 M80,418 H100 M84,423 H96 M88,428 H92"/><text class="nt" x="106" y="427">PGND</text><path class="s" d="M600,250 V260 M590,260 H610 L600,272 Z"/><text class="nt" x="614" y="272">SGND, isolated</text>
<g class="comp" data-c="vin" tabindex="0" role="button" aria-label="Input source"><rect class="hit" x="22" y="200" width="96" height="70"/><path class="s" d="M34,214 H66 M40,224 H60 M34,234 H66 M40,244 H60 M34,254 H66"/><text class="n" x="74" y="228">V1</text><text class="v" x="74" y="244" id="dg-vin"></text></g>
<g class="comp" data-c="cb" tabindex="0" role="button" aria-label="Bus capacitors"><rect class="hit" x="78" y="116" width="84" height="38"/><path class="s" d="M126,128 H154 M126,136 H154"/><rect class="hit" x="78" y="286" width="84" height="38"/><path class="s" d="M126,298 H154 M126,306 H154"/><text class="n" x="120" y="131" text-anchor="end">CB1</text><text class="n" x="120" y="301" text-anchor="end">CB2</text><text class="v" x="120" y="146" text-anchor="end">Vin/2</text><text class="v" x="120" y="316" text-anchor="end">Vin/2</text></g>
<g class="comp" data-c="ctrl" tabindex="0" role="button" aria-label="PWM controller"><rect class="hit" x="144" y="434" width="180" height="56"/><rect class="blk" x="150" y="440" width="168" height="44" rx="3"/><text class="n" x="234" y="458" text-anchor="middle" id="dg-ctn"></text><text class="v" x="234" y="475" text-anchor="middle" id="dg-ct"></text></g>
<g class="comp" data-c="gd" tabindex="0" role="button" aria-label="Gate drivers"><rect class="hit" x="180" y="104" width="52" height="80"/><rect class="hit" x="180" y="284" width="52" height="80"/><rect class="blk" x="186" y="126" width="40" height="28" rx="3"/><path class="s" d="M192,147 h5 v-14 h8 v14 h8 v-14 h7" stroke-width="1.2"/><rect class="blk" x="186" y="306" width="40" height="28" rx="3"/><path class="s" d="M192,327 h9 v-14 h8 v14 h12" stroke-width="1.2"/><text class="n" x="206" y="120" text-anchor="middle">GD1</text><text class="n" x="206" y="300" text-anchor="middle">GD2</text><text class="v" x="206" y="170" text-anchor="middle" id="dg-gd1"></text><text class="v" x="206" y="350" text-anchor="middle" id="dg-gd2"></text></g>
${Q(140, 'q1')}${Q(320, 'q2')}
<g class="comp" data-c="lk" tabindex="0" role="button" aria-label="Leakage inductance"><rect class="hit" x="296" y="170" width="68" height="58"/><text class="n" x="330" y="185" text-anchor="middle">LK</text><text class="v" x="330" y="220" text-anchor="middle" id="dg-lk"></text></g>
<g class="comp" data-c="lm" tabindex="0" role="button" aria-label="Magnetizing inductance"><rect class="hit" x="386" y="206" width="44" height="88"/><path class="w pri w-pri" d="M410,210 A10,10 0 0,0 410,230 A10,10 0 0,0 410,250 A10,10 0 0,0 410,270 A10,10 0 0,0 410,290"/><text class="n" x="410" y="322" text-anchor="middle">LM</text><text class="v" x="410" y="337" text-anchor="middle" id="dg-lm"></text></g>
<g class="comp" data-c="xf" tabindex="0" role="button" aria-label="Transformer"><rect class="hit" x="450" y="136" width="100" height="226"/><path class="w pri w-pri" d="M470,210 A10,10 0 0,1 470,230 A10,10 0 0,1 470,250 A10,10 0 0,1 470,270 A10,10 0 0,1 470,290"/><path class="core" d="M494,146 V354 M502,146 V354"/><path class="w sec w-s1" d="M530,150 A10,10 0 0,0 530,170 A10,10 0 0,0 530,190 A10,10 0 0,0 530,210 A10,10 0 0,0 530,230 V250"/><path class="w sec w-s2" d="M530,250 V270 A10,10 0 0,0 530,290 A10,10 0 0,0 530,310 A10,10 0 0,0 530,330 A10,10 0 0,0 530,350"/><circle class="sf" cx="462" cy="212" r="3"/><circle class="sf" cx="540" cy="152" r="3"/><circle class="sf" cx="540" cy="272" r="3"/></g><text class="v" x="470" y="381" text-anchor="middle" id="dg-n"></text>
<g class="comp" data-c="d1" tabindex="0" role="button" aria-label="Diode D1"><rect class="hit" x="594" y="122" width="44" height="46"/><path class="s" d="M604,140 L626,150 L604,160 Z M626,140 V160"/><text class="n" x="615" y="134" text-anchor="middle">D1</text></g><g class="comp" data-c="d2" tabindex="0" role="button" aria-label="Diode D2"><rect class="hit" x="594" y="322" width="44" height="46"/><path class="s" d="M604,340 L626,350 L604,360 Z M626,340 V360"/><text class="n" x="615" y="334" text-anchor="middle">D2</text></g><text class="v" x="615" y="184" text-anchor="middle" id="dg-vf"></text>
<g class="comp" data-c="L" tabindex="0" role="button" aria-label="Output inductor"><rect class="hit" x="714" y="118" width="92" height="66"/><text class="n" x="760" y="131" text-anchor="middle">L1</text><text class="v" x="760" y="174" text-anchor="middle" id="dg-L"></text></g>
<g class="comp" data-c="C" tabindex="0" role="button" aria-label="Output capacitor"><rect class="hit" x="738" y="168" width="122" height="62"/><path class="s" d="M826,172 H854 M826,180 H854"/><path class="s" d="M840,180 V188 L846,192 L834,198 L846,204 L834,210 L846,216 L840,220 V228" stroke-width="1.4"/><text class="n" x="818" y="190" text-anchor="end">C1</text><text class="v" x="818" y="205" text-anchor="end" id="dg-C"></text><text class="v" x="818" y="220" text-anchor="end" id="dg-esr"></text></g>
<g class="comp" data-c="R" tabindex="0" role="button" aria-label="Load"><rect class="hit" x="894" y="166" width="90" height="66"/><path class="s" d="M910,172 L918,177 L902,184 L918,191 L902,198 L918,205 L902,212 L918,219 L910,224 V228"/><text class="n" x="926" y="184">R1</text><text class="lv" x="926" y="202" id="dg-Io"></text><text class="v" x="926" y="219" id="dg-R"></text></g>
<g class="comp" data-c="out" tabindex="0" role="button" aria-label="Output voltage"><rect class="hit" x="846" y="94" width="138" height="46"/><text class="n" x="854" y="111">VO</text><text class="lv" x="854" y="130" id="dg-vo"></text></g>
<g id="probes">${SEGS.map(([, , d], i) => `<path class="wp" d="${d}" data-w="${i}"/>`).join('')}<path id="ampArrow" d="M-7,-6 L8,0 L-7,6 Z" style="display:none"/></g></svg>`;

const fingers = new Map(); let sv_el, MODE = 'v', SHIFT = false, HW = null, line;
export const probeMode = () => MODE; export function setProbeMode(m) { MODE = m; amp(); emit('tools', 'schematic'); }
const ampOn = () => MODE === 'i' || SHIFT, nV = (n) => `V(${n})`, nI = (b) => `I(${BRANCH[b][0]})`; const amp = () => sv_el.classList.toggle('amp', ampOn());

export function build(host) {
  host.innerHTML = `<div id="schem-wrap">${SVG}<div class="zoomer"><button class="ib" data-cmd="schem.in" data-tip="Zoom in">${icon('plus')}</button><button class="ib" data-cmd="schem.out" data-tip="Zoom out">${icon('minus')}</button><button class="ib" data-cmd="schem.fit" data-tip="Fit the schematic">${icon('fit')}</button></div><div class="sline"><span id="phase"></span></div></div>`;
  sv_el = $('schem'); line = $('phase'); wireProbes(); wireComps(); wireZoom(); clearPhase(); update();
}
export function update() {
  if (!sv_el) return; const s = (id, v) => { const e = $(id); if (e && e.textContent !== v) e.textContent = v; }, M = S.MET, ok = M && M.valid && S.SIM, d = activeDev(), q = d ? d.pn.slice(0, 15) : sv(PV.rds * 1e-3, 'Ω');
  s('dg-vin', sv_(PV.vin, 'V')); s('dg-q1', q); s('dg-q2', q); s('dg-lk', PV.Lk ? sv_(PV.Lk * 1e-6, 'H') : 'none'); s('dg-lm', sv_(PV.Lm * 1e-3, 'H')); s('dg-n', `Ns/Np ${+(+PV.n).toPrecision(4)}`); s('dg-vf', `VF ${sv_(PV.vf, 'V')}`); s('dg-L', sv_(PV.L * 1e-6, 'H')); s('dg-C', sv_(PV.C * 1e-6, 'F')); s('dg-esr', `ESR ${sv(PV.esr * 1e-3, 'Ω')}`); s('dg-R', sv_(PV.R, 'Ω')); s('dg-Io', sv_(PV.Io, 'A'));
  const g = gdDev(), r = g && ok && S.SIM.gs, c = ctrlPart(); s('dg-gd1', g ? (g.custom ? 'custom' : g.pn.replace('NCP', '')) : 'ideal'); s('dg-gd2', g ? (r ? sv(+M.st.vg2.max.toPrecision(3), 'V') : '') : 'ideal'); s('dg-ctn', c.id === 'ideal' ? 'PWM' : c.pn); s('dg-ct', `${sv_(PV.fs * 1e3, 'Hz')}, D ${(+PV.D).toFixed(3)}`); s('dg-vo', ok ? si(M.vss, 'V') : '—');
}
export function clearPhase() { sv_el.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl')); line.innerHTML = matchMedia('(pointer:coarse)').matches ? 'Tap a wire to plot it, a part to see its properties. Pinch to zoom.' : 'Click a wire to plot its voltage, Shift-click for its current. Click a part to see its properties.'; }
export function setPhase({ md, t }) {
  sv_el.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl')); const p = PH[md] || PH[7], un = (l) => l.forEach((c) => sv_el.querySelectorAll('.' + c).forEach((e) => e.classList.remove('hl'))); PATHS[p[0]].split(' ').filter(Boolean).forEach((c) => sv_el.querySelectorAll('.' + c).forEach((e) => e.classList.add('hl')));
  const B = S.SIM && S.SIM.B, i = B ? Math.min(B.n - 1, lb(B.t, B.n, t)) : 0; if (B && md === 9) un(B.im[i] > 0 ? ['w-s1', 'w-d1'] : ['w-s2', 'w-d2']); if (B && (md === 5 || md === 8)) un(B.ip[i] > 0 ? ['w-q1'] : ['w-q2']); line.innerHTML = `t = ${fT(t)}. ${p[1]}`;
}

/* ---------- wires ---------- */
function ssStat(e) { const r = trEval(e, S.SIM); if (!r.y) return null; const B = S.SIM.B, tE = B.t[B.n - 1]; return { ...statOf({ t: B.t, y: r.y, n: B.n }, tE - 5 * S.SIM.T, tE), u: r.u }; }
function hover(i, ev) {
  HW = { i, ev }; const [n, b] = SEGS[i], a = ampOn(); sv_el.querySelectorAll('.wp').forEach((w, k) => w.classList.toggle('nh', a ? k === i : SEGS[k][0] === n)); const ar = $('ampArrow'); let sh = false;
  if (a && b) { const w = sv_el.querySelectorAll('.wp')[i], L = w.getTotalLength(), m = w.getPointAtLength(L * 0.55), q = w.getPointAtLength(L * 0.55 + 1); ar.setAttribute('transform', `translate(${m.x},${m.y}) rotate(${Math.atan2(q.y - m.y, q.x - m.x) * 180 / Math.PI})`); sh = true; } ar.style.display = sh ? '' : 'none';
  const rdy = S.SIM && S.SIM.done && !S.RUN, e = a ? (b ? nI(b) : null) : nV(n), st = rdy && e ? ssStat(e) : null;
  showTip(`<b class="h">${e || 'Gate wire'}</b><p>${a ? (b ? BRANCH[b][1] + '. The arrow shows positive current.' : 'Gate current is not part of the converter run.') : NETS[n][0]}</p>${st ? `<table><tr><td>Average, steady state</td><td>${si(st.avg, st.u)}</td></tr><tr><td>Minimum … maximum</td><td>${si(st.mn, st.u, 3)} … ${si(st.mx, st.u, 3)}</td></tr>${a ? `<tr><td>RMS</td><td>${si(st.rms, st.u)}</td></tr>` : ''}</table>` : ''}<div class="k">${!rdy ? 'Run the simulation to probe this wire' : a ? (b ? `Click to plot ${nI(b)}` : '') : `Click plots ${nV(n)}${b ? `, Shift-click ${nI(b)}` : ''}. Drag to another wire for the difference.`}</div>`, ev.clientX, ev.clientY);
}
function out() { if (!HW) return; HW = null; sv_el.querySelectorAll('.wp.nh').forEach((w) => w.classList.remove('nh')); $('ampArrow').style.display = 'none'; hideTip(); }
function wireProbes() {
  const at = (e) => { const w = e.target.closest && e.target.closest('.wp'); return w ? +w.dataset.w : -1; }; let down = null;
  sv_el.addEventListener('pointerdown', (e) => { const i = at(e); if (i < 0 || e.button || fingers.size > 1) { down = null; return; } down = { i, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' }; });
  sv_el.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const i = at(e); if (i >= 0) hover(i, e); else out(); }); sv_el.addEventListener('pointerleave', out);
  addEventListener('pointerup', (e) => {
    if (!down) return; const d = down; down = null; if (d.touch && sv_el.__moved) return; const n = document.elementFromPoint(e.clientX, e.clientY), w = n && n.closest('.wp'), j = w ? +w.dataset.w : -1, moved = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
    if (!moved) { const [nt, b] = SEGS[d.i], a = MODE === 'i' || e.shiftKey; if (a && !b) { log('warn', 'Gate current is not part of the converter run. The Switching panel shows it for a MOSFET with a device model.'); return; } plot(a ? nI(b) : nV(nt), true); return; }
    if (j >= 0 && SEGS[j][0] !== SEGS[d.i][0]) { const a = SEGS[d.i][0], b = SEGS[j][0]; if (NETS[a][1] !== NETS[b][1]) { log('warn', `V(${a},${b}) is undefined: the two nets are on opposite sides of the isolated transformer.`); return; } plot(`V(${a},${b})`, true); }
  });
  const sh = (v) => { if (SHIFT === v) return; SHIFT = v; amp(); if (HW) hover(HW.i, HW.ev); }; addEventListener('keydown', (e) => { if (e.key === 'Shift') sh(true); }); addEventListener('keyup', (e) => { if (e.key === 'Shift') sh(false); }); addEventListener('blur', () => sh(false));
}

/* ---------- parts ---------- */
export function select(k) { S.sel = k ? { t: 'comp', k } : null; emit('select'); if (k) emit('show-props'); }
function mark() { const k = S.sel && S.sel.t === 'comp' ? S.sel.k : null, both = { q1: 'q1', q2: 'q2' }; sv_el.querySelectorAll('.comp').forEach((c) => c.classList.toggle('sel', !!k && c.dataset.c === (both[k] || k))); }
function wireComps() {
  let tip = null, T = 0; const C = (e) => e.target.closest && e.target.closest('.comp');
  sv_el.addEventListener('click', (e) => { if (e.target.closest('.wp') || (sv_el.__touch && sv_el.__moved)) return; const c = C(e); if (c) select(c.dataset.c); else if (e.target.id === 'sbg' && !sv_el.__moved) { select(null); clearPhase(); } });
  sv_el.addEventListener('dblclick', (e) => { const c = C(e); if (c) emit('open-part', c.dataset.c); });
  sv_el.addEventListener('keydown', (e) => { const c = C(e); if (!c) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(c.dataset.c); if (e.key === 'Enter' && e.ctrlKey) emit('open-part', c.dataset.c); } });
  sv_el.addEventListener('contextmenu', (e) => { e.preventDefault(); const c = C(e); if (!c) { menuAt([['schem.fit'], ['schem.in'], ['schem.out'], '-', ['schem.clear']], e.clientX, e.clientY); return; } const k = c.dataset.c, I = COMPS[k], b = { vin: 'vin', q1: 'q1', q2: 'q2', lk: 'lk', lm: 'lm', xf: 't1', d1: 'd1', d2: 'd2', L: 'l1', C: 'c1', R: 'r1', out: 'r1' }[k]; select(k); menuAt([{ head: I.name }, { label: I.cat ? 'Choose a part and configure…' : 'Configure…', run: () => emit('open-part', k) }, ...(b ? [{ label: `Plot its current ${nI(b)}`, run: () => plot(nI(b), true) }] : [])], e.clientX, e.clientY); });
  sv_el.addEventListener('pointerover', (e) => { const c = C(e), k = c && c.dataset.c; if (k === tip) return; clearTimeout(T); if (tip) hideTip(); tip = k; if (!k || e.pointerType === 'touch') return; T = setTimeout(() => { if (tip !== k || HW || document.querySelector('.menu')) return; const L = live(k), I = COMPS[k]; showTip(`<b class="h">${I.name}</b>${L.length ? `<table>${L.slice(0, 5).map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>` : `<p>${I.desc}</p>`}<div class="k">Double-click to configure</div>`, e.clientX, e.clientY); }, 550); });
  sv_el.addEventListener('pointerleave', () => { clearTimeout(T); if (tip) { tip = null; hideTip(); } }); sv_el.addEventListener('pointerdown', () => { clearTimeout(T); if (tip) hideTip(); });
  /* parts dragged from the library */
  const cat = (e) => { const t = [...e.dataTransfer.types].find((x) => x.startsWith('application/x-hb-')); return t ? t.slice(17) : null; };
  sv_el.addEventListener('dragover', (e) => { const c = cat(e); if (!c) return; const g = C(e), ok = g && (FITS[c] || []).includes(g.dataset.c); sv_el.querySelectorAll('.comp').forEach((n) => n.classList.toggle('dropok', (FITS[c] || []).includes(n.dataset.c))); if (ok) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  const clr = () => sv_el.querySelectorAll('.dropok').forEach((n) => n.classList.remove('dropok')); sv_el.addEventListener('dragleave', clr); document.addEventListener('dragend', clr);
  sv_el.addEventListener('drop', (e) => { const c = cat(e); if (!c) return; e.preventDefault(); clr(); const id = e.dataTransfer.getData('application/x-hb-' + c); if (id) { emit('use-part', { cat: c, id }); select(FITS[c][0]); } });
}

/* ---------- zoom ---------- */
const V0 = { x: 0, y: 24, w: 990, h: 476 }, VB = { ...V0 }; const setVB = () => sv_el.setAttribute('viewBox', `${VB.x} ${VB.y} ${VB.w} ${VB.h}`);
export function fit() { Object.assign(VB, V0); setVB(); }
export function zoom(f, cx, cy) { const m = sv_el.getScreenCTM(); let p = { x: VB.x + VB.w / 2, y: VB.y + VB.h / 2 }; if (cx != null && m) { const q = sv_el.createSVGPoint(); q.x = cx; q.y = cy; p = q.matrixTransform(m.inverse()); } const w = Math.min(V0.w * 2.5, Math.max(120, VB.w * f)), k = w / VB.w; VB.x = p.x - (p.x - VB.x) * k; VB.y = p.y - (p.y - VB.y) * k; VB.w = w; VB.h *= k; setVB(); }
function wireZoom() {
  setVB(); sv_el.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false }); let d = null;
  sv_el.addEventListener('pointerdown', (e) => { const t = sv_el.__touch = e.pointerType === 'touch'; if (!t || !fingers.size) sv_el.__moved = false; if (t) { fingers.set(e.pointerId, e); if (fingers.size === 2) { d = null; sv_el.__moved = true; gap = apart(); return; } if (fingers.size > 2) return; } if ((e.button === 0 && (t || e.target.id === 'sbg')) || e.button === 1) { d = { x: e.clientX, y: e.clientY, vx: VB.x, vy: VB.y, min: t ? 9 : 3 }; if (e.button === 1) e.preventDefault(); } });
  /* two fingers zoom around the point between them, one finger moves from anywhere */
  let gap = 0; const pt = () => [...fingers.values()], apart = () => { const [a, b] = pt(); return Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)); }, lift = (e) => { if (fingers.delete(e.pointerId)) d = null; }; addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  addEventListener('pointermove', (e) => { if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, e); if (fingers.size !== 2) return; const g = apart(), [a, b] = pt(); zoom(gap / g, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); gap = g; });
  addEventListener('pointermove', (e) => { if (!d) return; if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > d.min) sv_el.__moved = true; if (!sv_el.__moved) return; const m = sv_el.getScreenCTM(); if (!m) return; VB.x = d.vx - (e.clientX - d.x) / m.a; VB.y = d.vy - (e.clientY - d.y) / m.d; setVB(); }); addEventListener('pointerup', () => { d = null; });
}
on('params run', update); on('select', mark); on('phase', setPhase); on('anim-start', clearPhase); on('library', update);
