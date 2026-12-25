/* Component browser: categories, search, datasheet import, own parts; items are dragged onto the schematic or used directly */
import { S, on, emit, store } from '../core/state.js';
import { LIB, CATS, parts, partId, isReady, removeDev, removePart, getDev, getPart } from '../core/library.js';
import { val as dval } from '../engine/device.js';
import { inUse, usePart, mosReq } from '../core/select.js';
import { $, icon, esc, put, dialog, toast } from './dom.js';
import { menuAt, run } from './menu.js';
import { COMPS } from './compinfo.js';

let host, q = ''; const open = store.get('lib-open', { mos: true });
const ICON = { mos: 'mos', dio: 'dio', cap: 'cap', ind: 'ind', xfmr: 'xfmr', ctrl: 'ctrl', gd: 'gd', oth: 'oth' };
const num = (x) => (x == null || !Number.isFinite(+x) ? null : +x);
export const describe = (cat, p) => {
  if (cat === 'dio') return [`${p.vrrm} V`, p.ifav ? `${p.ifav} A` : '', p.type].filter(Boolean).join(', '); if (cat === 'cap') return `${p.c} µF, ${p.v} V, ESR ${p.esr} mΩ`; if (cat === 'ind') return [`${p.L} µH`, p.isat ? `${p.isat} A sat.` : '', `${p.dcr} mΩ`].filter(Boolean).join(', ');
  if (cat === 'xfmr') return `n = ${p.n}, Lm ${p.Lm} mH, Lk ${p.Lk} µH`; if (cat === 'ctrl') return Number.isFinite(p.fmax) ? `D ≤ ${p.dmax}, up to ${p.fmax} kHz` : p.type || 'no limits'; if (cat === 'gd') return `${p.ipu} A / ${p.ipd} A, ${p.type || p.sub || ''}`; if (cat === 'mos') return `${p.vds} V, ${p.rds} mΩ max, ${p.fam}`; return '';
};
const dds = (d) => { const v = num(dval(d, 'vds')), r = num(dval(d, 'rds', 'max') ?? dval(d, 'rds', 'typ')), g = num(dval(d, 'qg')); return [v != null ? `${v} V` : '', r != null ? `${r} mΩ` : '', g != null ? `Qg ${g} nC` : ''].filter(Boolean).join(', ') || 'no values yet'; };
const hit = (...t) => !q || q.split(/\s+/).every((w) => t.join(' ').toLowerCase().includes(w));
function item(cat, id, name, desc, o = {}) { const used = inUse(cat, id), sel = S.sel && S.sel.t === 'part' && S.sel.cat === cat && S.sel.id === id; return `<button class="it${used ? ' used' : ''}${sel ? ' on' : ''}" draggable="true" data-cat="${cat}" data-id="${esc(id)}" ${used ? 'aria-current="true"' : ''}><b>${esc(name)}</b><span class="st">${o.st || ''}</span><span class="d">${esc(desc)}</span></button>`; }

function render() {
  if (!host) return; const sc = host.querySelector('.scr'), top = sc ? sc.scrollTop : 0; let total = 0;
  const cat = (k, body, n) => { total += n; const op = q ? n > 0 : open[k]; if (q && !n) return ''; return `<div class="cat${op ? ' open' : ''}"><button data-tg="${k}" aria-expanded="${!!op}"><span class="cv0">${icon('chev')}</span><span class="ic">${icon(ICON[k])}</span>${CATS[k].t}<span class="ct">${n}</span></button><div class="li">${op ? body : ''}</div></div>`; };
  const req = mosReq().vreq, devs = LIB.dev.filter((d) => hit(d.pn, d.mfr, d.fam, 'mosfet')), norm = (x) => x.replace(/[\s-]/g, '').toUpperCase(), have = new Set(LIB.dev.map((d) => norm(d.pn))), sum = parts('mos').filter((p) => !have.has(norm(p.pn)) && hit(p.pn, p.mfr, p.fam, 'mosfet'));
  const mos = `<div class="sgh">With a device model</div>${devs.map((d) => item('mos', d.id, d.pn, dds(d), { st: !isReady(d) ? '<span class="tag mid">draft</span>' : dval(d, 'vds') < req ? '<span class="tag no" data-tip="Its voltage rating is below what this converter needs">V low</span>' : '' })).join('') || '<div class="sgh">none</div>'}${sum.length ? `<div class="sgh">Summary values only</div>${sum.map((p) => item('mos', p.pn, p.pn, describe('mos', p), { st: p.vds < req ? '<span class="tag no">V low</span>' : '' })).join('')}` : ''}${!q ? '<button class="more" data-cmd="lib.newmos">New MOSFET, typed in…</button>' : ''}`;
  const gen = (k) => { const L = parts(k).filter((p) => hit(p.pn, p.mfr || '', p.type || p.sub || '', CATS[k].one)); return cat(k, (k === 'gd' && !q ? item('gd', 'ideal', 'Ideal gate drive', 'follows the PWM signal exactly') : '') + L.map((p) => item(k, partId(p), p.pn, describe(k, p), { st: p.user ? '<span class="tag nt">own</span>' : '' })).join('') + (!q && k !== 'gd' ? `<button class="more" data-new="${k}">New ${CATS[k].one.toLowerCase()}…</button>` : ''), L.length + (k === 'gd' && !q ? 1 : 0)); };
  const oth = ['vin', 'cb', 'R', 'out'].filter((k) => hit(COMPS[k].name)), html = cat('mos', mos, devs.length + sum.length) + ['dio', 'cap', 'ind', 'xfmr', 'ctrl', 'gd'].map(gen).join('') + cat('oth', oth.map((k) => `<button class="it" data-comp="${k}"><b>${COMPS[k].name}</b><span class="d">${COMPS[k].desc.replace(/<[^>]+>/g, '')}</span></button>`).join(''), oth.length);
  if (sc) { put(sc, html || `<div class="empty"><div>Nothing in the library matches “${esc(q)}”.<br><button class="btn sm" data-cmd="lib.import">Import its datasheet…</button></div></div>`); sc.scrollTop = top; }
}
export function build(h) {
  host = h; h.innerHTML = `<div class="lsearch"><div class="sb">${icon('search')}<input type="search" id="libq" placeholder="Search components" aria-label="Search components"></div></div><div style="padding:0 8px 8px"><button class="btn" style="width:100%" data-cmd="lib.import" data-tip="Read a MOSFET datasheet (PDF) and make a simulation model from it">${icon('upload')}Import datasheet…</button></div><div class="scr"></div>`;
  h.querySelector('#libq').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); render(); });
  h.addEventListener('click', (e) => { const t = e.target.closest('[data-tg]'); if (t) { if (!q) { open[t.dataset.tg] = !open[t.dataset.tg]; store.set('lib-open', open); render(); } return; } const n = e.target.closest('[data-new]'); if (n) { run('lib.newpart', n.dataset.new); return; } const c = e.target.closest('[data-comp]'); if (c) { S.sel = { t: 'comp', k: c.dataset.comp }; emit('select'); emit('show-props'); return; } const i = e.target.closest('[data-id]'); if (i) { S.sel = { t: 'part', cat: i.dataset.cat, id: i.dataset.id }; emit('select'); emit('show-props'); } });
  h.addEventListener('dblclick', (e) => { const i = e.target.closest('[data-id]'); if (!i) return; const { cat, id } = i.dataset, d = cat === 'mos' && getDev(id); if (d && !isReady(d)) emit('open-device', id); else usePart(cat, id); });
  h.addEventListener('dragstart', (e) => { const i = e.target.closest('[data-id]'); if (!i) return; e.dataTransfer.setData('application/x-hb-' + i.dataset.cat, i.dataset.id); e.dataTransfer.effectAllowed = 'copy'; });
  h.addEventListener('contextmenu', (e) => { const i = e.target.closest('[data-id]'); if (!i) return; e.preventDefault(); menuAt(partMenu(i.dataset.cat, i.dataset.id), e.clientX, e.clientY); }); render();
}
export function partMenu(cat, id) {
  const d = cat === 'mos' ? getDev(id) : null, p = !d ? getPart(cat, id) : null;
  return [{ label: 'Use in the circuit', enabled: !inUse(cat, id) && (!d || isReady(d)), run: () => usePart(cat, id) }, ...(d ? [{ label: 'Open its values and model', run: () => emit('open-device', id) }, { label: 'Duplicate', run: () => run('lib.dup', id) }] : []), ...(p && p.user ? [{ label: 'Edit…', run: () => run('lib.editpart', p) }] : []), ...((d && (!d.builtin || d.changed)) || (p && p.user) ? ['-', { label: d && d.builtin ? 'Undo your changes to this part' : 'Delete from the library…', run: () => run('lib.delete', { cat, id }) }] : [])];
}
export async function confirmDelete({ cat, id }) {
  const d = cat === 'mos' ? getDev(id) : getPart(cat, id); if (!d) return; const back = d.builtin; if (inUse(cat, id) && !back) { toast(`${esc(d.pn)} is in use in the circuit. Choose another part first.`); return; }
  const r = await dialog({ title: back ? 'Undo changes' : 'Delete from the library', body: `<p>${back ? `Put ${esc(d.pn)} back to the values that came with the program?` : `Delete ${esc(d.pn)} from the library? Projects that use it keep their own copy.`}</p>`, buttons: [{ l: 'Cancel', v: null }, { l: back ? 'Undo changes' : 'Delete', v: 1, pri: true }] }); if (!r) return;
  if (cat === 'mos') { removeDev(id); if (back && S.MS.active === id) usePart('mos', id); } else removePart(id); if (S.sel && S.sel.t === 'part' && S.sel.id === id && !back) { S.sel = null; emit('select'); }
}
export const focusSearch = () => { const i = $('libq'); if (i) i.focus(); };
on('library run select params', () => render());
