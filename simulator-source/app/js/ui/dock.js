/* Dockable panels: four regions (left, centre, right, bottom) with tabs. Tabs can be dragged to another region or reordered,
   regions are resized with the bars between them, collapsed to a rail, or maximised. The layout is remembered.
   In a narrow window the side regions do not take space of their own: "medium" shows them as rails and "small" (a phone) as
   buttons in the header, and both open them over the workspace. */
import { el, icon } from './dom.js';
import { store, emit } from '../core/state.js';
import { menuAt, menuUnder } from './menu.js';

const PANELS = new Map();
export const DEFAULT = { L: { tabs: ['library'], active: 'library', size: 236, open: true }, C: { tabs: ['schematic', 'simulation', 'waves', 'component', 'design', 'overview'], active: 'schematic', open: true }, R: { tabs: ['inspector'], active: 'inspector', size: 296, open: true }, B: { tabs: ['transient', 'switching', 'averaged', 'measure', 'results', 'log'], active: 'transient', size: 290, open: true } };
const coarse = matchMedia('(pointer:coarse)');
const NAMES = { L: 'left side', C: 'centre', R: 'right side', B: 'bottom' };
let lay = null, max = null, host, scrim, regs = {}, rails = {}, sps = {}, size = '', flat = false, drawer = null, low = true;
/* drawer: the side region that is open over the workspace; flat: the window is too low for two regions above each other, so the
   bottom region takes the place of the workspace; low: windows that are not wide, or flat, show the bottom region; it
   makes room when another workspace than the schematic is chosen */
const side = (r) => r === 'L' || r === 'R', open = (r) => lay[r].tabs.length > 0 && (r === 'C' || (size !== 'wide' && side(r) ? drawer === r : r === 'B' && own() ? low : lay[r].open)), own = () => size !== 'wide' || flat, whole = () => max || (flat && open('B') ? 'B' : null);
export const windowSize = () => size;
export const panel = (o) => PANELS.set(o.id, { ...o, el: null });
export const getPanel = (id) => PANELS.get(id);
const regionOf = (id) => Object.keys(lay).find((r) => lay[r].tabs.includes(id));
const save = () => store.set('layout', lay);

function load() {
  const d = JSON.parse(JSON.stringify(DEFAULT)), s = store.get('layout', null); if (!s) return d; const seen = new Set();
  for (const r in d) { const o = s[r]; if (!o || !Array.isArray(o.tabs)) return d; d[r].tabs = o.tabs.filter((t) => PANELS.has(t) && !seen.has(t) && seen.add(t)); d[r].active = d[r].tabs.includes(o.active) ? o.active : d[r].tabs[0] || null; if (Number.isFinite(o.size)) d[r].size = o.size; if (o.set || o.size !== DEFAULT[r].size) d[r].set = true; d[r].open = r === 'C' ? true : o.open !== false; }
  for (const id of PANELS.keys()) if (!seen.has(id)) { const r = Object.keys(DEFAULT).find((x) => DEFAULT[x].tabs.includes(id)) || 'C'; d[r].tabs.push(id); d[r].active ??= id; }
  return d;
}
export function initDock(h) {
  host = h; lay = load(); measure();
  for (const r of ['L', 'C', 'R', 'B']) { const e = el(`<section class="rg" data-r="${r}" aria-label="Panels, ${NAMES[r]}"><div class="tabs"><button class="tabm" data-tabm="${r}" aria-haspopup="true"></button><div class="tl" role="tablist"></div><div class="ptools"></div></div><div class="pbody"></div></section>`); regs[r] = e; host.appendChild(e); if (r !== 'C') { rails[r] = el(`<div class="rail${r === 'B' ? ' h' : ''}" hidden></div>`); host.appendChild(rails[r]); sps[r] = el(`<div class="sp ${r === 'B' ? 'h' : 'v'}" role="separator"></div>`); host.appendChild(sps[r]); wireSplit(r); } }
  for (const p of PANELS.values()) { p.el = el(`<div class="panel" role="tabpanel" id="pn-${p.id}" aria-label="${p.title}"></div>`); regs[regionOf(p.id)].querySelector('.pbody').appendChild(p.el); p.build(p.el); }
  scrim = el('<div class="scrim" hidden></div>'); host.appendChild(scrim); host.addEventListener('click', onClick); host.addEventListener('pointerdown', onDown);
  /* a press beside an open drawer closes it; a part of the schematic only changes what it shows */
  host.addEventListener('pointerdown', (e) => { if (drawer && !regs[drawer].contains(e.target) && !e.target.closest('.rail') && (size === 'small' || !e.target.closest('#schem .comp'))) closeDrawer(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer && !e.defaultPrevented && !document.querySelector('.veil,.menu')) closeDrawer(); }); host.addEventListener('dblclick', (e) => { const t = e.target.closest('.tab,.tabs'); if (t && !e.target.closest('.ptools')) toggleMax(e.target.closest('.rg').dataset.r); });
  host.addEventListener('contextmenu', (e) => { const t = e.target.closest('.tab'); if (!t) return; e.preventDefault(); const id = t.dataset.t, r = regionOf(id); menuAt([...['L', 'C', 'R', 'B'].filter((x) => x !== r).map((x) => ({ label: `Move to the ${NAMES[x]}`, run: () => move(id, x) })), '-', { label: max === r ? 'Restore size' : 'Maximise', enabled: r === 'C' || r === 'B', run: () => toggleMax(r) }], e.clientX, e.clientY); });
  new ResizeObserver(() => { if (measure()) layout(); else place(); }).observe(host); layout();
}
function measure() { const w = host.clientWidth, s = w >= 1060 ? 'wide' : w >= 600 ? 'medium' : 'small', f = host.clientHeight < 330, ch = s !== size || f !== flat; if (ch) { size = s; flat = f; drawer = null; low = !f && lay.C.active === 'schematic'; document.documentElement.dataset.size = s; } return ch; }
function closeDrawer() { if (!drawer) return; const f = regs[drawer].contains(document.activeElement); drawer = null; layout(); if (f && document.activeElement) document.activeElement.blur(); }
function place() {
  const W = host.clientWidth - 8, H = host.clientHeight - 8, o = open, m = whole(), wide = size === 'wide', rail = size === 'small' ? 0 : 30;
  const col = (r, k) => (m || !lay[r].tabs.length ? 0 : wide && o(r) ? Math.min(lay[r].size, W * k) : rail); let l = col('L', 0.38), r = col('R', 0.42), b = m ? (m === 'B' ? H : 0) : o('B') ? Math.min(lay.B.size, H * (size === 'small' ? 0.62 : lay.B.set ? 0.8 : 0.44)) : lay.B.tabs.length ? (coarse.matches ? 42 : 28) : 0;
  l = Math.round(l); r = Math.round(r); b = Math.round(b); const g = 4, gl = l ? g : 0, gr = r ? g : 0, gb = b && m !== 'B' ? g : 0;
  host.style.gridTemplateColumns = `${l}px ${gl}px minmax(0,1fr) ${gr}px ${r}px`; host.style.gridTemplateRows = m === 'B' ? '0 0 minmax(0,1fr)' : `minmax(0,1fr) ${gb}px ${b}px`;
  const at = (n, c, row) => { n.style.gridColumn = c; n.style.gridRow = row; };
  at(regs.L, 1, '1/4'); at(rails.L, 1, '1/4'); at(sps.L, 2, '1/4'); at(regs.C, 3, 1); at(sps.B, 3, 2); at(regs.B, 3, 3); at(rails.B, 3, 3); at(sps.R, 4, '1/4'); at(regs.R, 5, '1/4'); at(rails.R, 5, '1/4');
  for (const x of ['L', 'R', 'B']) { const has = lay[x].tabs.length > 0, over = !wide && side(x), on = o(x) && (over || !m || m === x); regs[x].hidden = !on; rails[x].hidden = !(has && !m && (over ? size === 'medium' : !on)); sps[x].hidden = !(on && !m && !over); regs[x].classList.toggle('drawer', over); if (over) at(regs[x], 'auto', 'auto'); regs[x].style.setProperty('--edge', (size === 'medium' && !m ? 38 : 4) + 'px'); }
  scrim.hidden = !(drawer && size === 'small');
  regs.C.hidden = !!m && m !== 'C';
}
export function layout() {
  place();
  for (const r in regs) {
    const L = lay[r]; regs[r].classList.toggle('empty', !L.tabs.length);
    const act = PANELS.get(L.active); regs[r].querySelector('.tabm').innerHTML = act ? `${icon(act.icon)}<span>${act.title}</span>${L.tabs.length > 1 ? icon('down') : ''}` : ''; regs[r].querySelector('.tl').innerHTML = L.tabs.map((id) => { const p = PANELS.get(id), n = p.badge && p.badge(); return `<button class="tab" role="tab" data-t="${id}" aria-selected="${L.active === id}" aria-controls="pn-${id}" aria-label="${p.title}">${icon(p.icon)}<span class="tt">${p.title}</span>${n ? `<span class="dotn">${n}</span>` : ''}</button>`; }).join('');
    if (rails[r]) rails[r].innerHTML = L.tabs.map((id) => { const p = PANELS.get(id); return `<button class="ib" data-rail="${id}" aria-pressed="${drawer === r && L.active === id}" data-tip="Open ${p.title}">${icon(p.icon)}${p.title}</button>`; }).join('');
    const body = regs[r].querySelector('.pbody'); for (const id of L.tabs) { const p = PANELS.get(id); if (p.el.parentElement !== body) body.appendChild(p.el); p.el.classList.toggle('on', L.active === id); }
    tools(r); const a = regs[r].querySelector('.tab[aria-selected=true]'); if (a) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  for (const p of PANELS.values()) { const v = visible(p.id); if (v && !p.__v) { p.__v = true; if (p.show) p.show(); } else if (!v && p.__v) { p.__v = false; if (p.hide) p.hide(); } }
  emit('layout');
}
export function tools(r) {
  const L = lay[r], p = PANELS.get(L.active), t = regs[r].querySelector('.ptools');
  const h = `${p && p.tools ? p.tools() + '<span class="tsep"></span>' : ''}${r === 'C' || r === 'B' ? `<button class="ib" data-max="${r}" data-tip="${max === r ? 'Restore the panel size' : 'Maximise this area'}" aria-label="Maximise">${icon(max === r ? 'restore' : 'max')}</button>` : ''}${r !== 'C' ? `<button class="ib" data-hide="${r}" data-tip="Collapse this area" aria-label="Collapse">${icon(r === 'B' ? 'down' : r === 'L' ? 'left' : 'right')}</button>` : ''}`;
  if (t.__h !== h) { t.__h = h; t.innerHTML = h; }
}
export const refreshTools = (id) => { const r = lay && regionOf(id); if (r && lay[r].active === id) tools(r); };
export const refreshTabs = () => { if (lay) for (const r in regs) for (const id of lay[r].tabs) { const p = PANELS.get(id); if (!p.badge) continue; const b = regs[r].querySelector(`[data-t="${id}"]`), n = p.badge(), o = b && b.querySelector('.dotn'); if (!b) continue; if (n && o) o.textContent = n; else if (n) b.insertAdjacentHTML('beforeend', `<span class="dotn">${n}</span>`); else if (o) o.remove(); } };
export const visible = (id) => { if (!lay) return false; const r = regionOf(id); const m = whole(); return !!r && lay[r].active === id && open(r) && (!m || m === r || (size !== 'wide' && side(r))); };
export function show(id, focus) { const r = regionOf(id); if (!r) return; const over = size !== 'wide' && side(r); if (r === 'B') low = true; else if (r === 'C' && flat) low = false; else if (r === 'C' && own() && lay.C.active !== id) low = id === 'schematic'; lay[r].active = id; drawer = over ? r : null; if (!over) { if (r === 'C' || !own()) lay[r].open = true; if (max && max !== r) max = null; } save(); layout(); if (focus) PANELS.get(id).el.querySelector('button,input,canvas[tabindex]')?.focus(); }
export function toggle(r, v) { const n = v ?? !open(r); if (size !== 'wide' && side(r)) { drawer = n ? r : null; layout(); return; } if (r === 'B' && own()) low = n; else lay[r].open = n; max = null; save(); layout(); }
export const isOpen = (r) => !!lay && open(r);
export function toggleMax(r) { if (r !== 'C' && r !== 'B') return; max = max === r ? null : r; layout(); }
export function reset() { lay = JSON.parse(JSON.stringify(DEFAULT)); max = drawer = null; low = !flat; save(); layout(); }
export function move(id, r, at) {
  const f = regionOf(id), F = lay[f], T = lay[r]; let i = at ?? T.tabs.length; const k = F.tabs.indexOf(id); F.tabs.splice(k, 1); if (f === r && k < i) i--; if (F.active === id) F.active = F.tabs[Math.min(k, F.tabs.length - 1)] || null;
  T.tabs.splice(i, 0, id); T.active = id; T.open = true; save(); layout();
}
export const allPanels = () => [...PANELS.values()];

function onClick(e) {
  const m = e.target.closest('[data-max]'); if (m) { toggleMax(m.dataset.max); return; } const h = e.target.closest('[data-hide]'); if (h) { toggle(h.dataset.hide, false); return; }
  const q = e.target.closest('[data-rail]'); if (q) { const id = q.dataset.rail; if (drawer && visible(id)) closeDrawer(); else show(id); return; }
  const t = e.target.closest('.tab'); if (t && !visible(t.dataset.t)) { show(t.dataset.t); return; }
  const b = e.target.closest('[data-tabm]'); if (b) { const L = lay[b.dataset.tabm]; if (L.tabs.length > 1) menuUnder(b, L.tabs.map((id) => { const p = PANELS.get(id), n = p.badge && p.badge(); return { label: p.title + (n ? ` (${n})` : ''), checked: id === L.active, run: () => show(id) }; })); }
}
/* click selects a tab, dragging moves it; a finger scrolls the tabs and selects with a tap (onClick) */
function onDown(e) {
  const t = e.target.closest('.tab'); if (!t || e.button || e.pointerType === 'touch') return; const id = t.dataset.t, x0 = e.clientX, y0 = e.clientY; let g = null, tgt = null; show(id);
  const mv = (ev) => {
    if (!g) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 7) return; g = el(`<div id="ghost">${PANELS.get(id).title}</div>`); document.body.appendChild(g); host.querySelector(`[data-t="${id}"]`)?.classList.add('dragging'); }
    g.style.left = ev.clientX + 10 + 'px'; g.style.top = ev.clientY + 10 + 'px'; host.querySelectorAll('.tins').forEach((n) => n.remove()); host.querySelectorAll('.rg.drop').forEach((n) => n.classList.remove('drop')); tgt = null;
    const n = document.elementFromPoint(ev.clientX, ev.clientY), rl = n && n.closest('.rail'); if (rl) { const r = Object.keys(rails).find((k) => rails[k] === rl); tgt = { r }; return; } const rg = n && n.closest('.rg'); if (!rg) return; const r = rg.dataset.r, bar = n.closest('.tabs');
    if (bar) { const tabs = [...bar.querySelectorAll('.tab')]; let i = tabs.findIndex((b) => { const c = b.getBoundingClientRect(); return ev.clientX < c.left + c.width / 2; }); if (i < 0) i = tabs.length; tgt = { r, i }; const mk = el('<div class="tins"></div>'); if (tabs[i]) tabs[i].before(mk); else bar.querySelector('.tl').appendChild(mk); } else if (r !== regionOf(id)) { rg.classList.add('drop'); tgt = { r }; }
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('keydown', esc_, true); if (g) g.remove(); host.querySelectorAll('.tins').forEach((n) => n.remove()); host.querySelectorAll('.rg.drop').forEach((n) => n.classList.remove('drop')); if (g && tgt) move(id, tgt.r, tgt.i); else if (g) layout(); };
  const esc_ = (ev) => { if (ev.key === 'Escape') { tgt = null; up(); } };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('keydown', esc_, true);
}
function wireSplit(r) {
  const s = sps[r]; s.addEventListener('pointerdown', (e) => {
    e.preventDefault(); s.setPointerCapture(e.pointerId); s.classList.add('on'); const p0 = r === 'B' ? e.clientY : e.clientX, v0 = r === 'B' ? regs.B.offsetHeight : regs[r].offsetWidth, sg = r === 'L' ? 1 : -1;
    const mv = (ev) => { const v = v0 + sg * ((r === 'B' ? ev.clientY : ev.clientX) - p0); if (v < 90) { lay[r].size = v0; end(); toggle(r, false); return; } lay[r].set = true; lay[r].size = Math.max(r === 'B' ? 110 : 190, Math.min(v, r === 'B' ? host.clientHeight * 0.8 : host.clientWidth * 0.42)); place(); emit('resize'); };
    const end = () => { s.classList.remove('on'); s.removeEventListener('pointermove', mv); s.removeEventListener('pointerup', end); save(); emit('layout'); }; s.addEventListener('pointermove', mv); s.addEventListener('pointerup', end);
  });
  s.addEventListener('dblclick', () => { lay[r].size = DEFAULT[r].size; delete lay[r].set; save(); layout(); });
}
