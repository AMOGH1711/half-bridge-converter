import { icon } from './icons.js';
import { esc } from '../core/format.js';
import { PI, PV, S } from '../core/state.js';

export const $ = (id) => document.getElementById(id);
export const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export { icon, esc };
/* replaces the content only when it changed, so scroll position and focus stay */
export function put(node, html) { if (!node || node.__h === html) return false; node.__h = html; node.innerHTML = html; return true; }

/* ---------- parameter fields ----------
   data-p marks an input bound to a circuit parameter; events are handled in one place (main.js). */
const dis = (k) => k === 'D' && S.REG.active;
export function field(k, o = {}) {
  const p = PI[k], d = dis(k) || o.dis;
  return `<label class="fld tipd" data-tip="${esc(p.tip)}"><span>${o.label || p.label}${p.sym && !o.nosym ? ' ' + p.sym : ''}</span><span class="uf${d ? ' off' : ''}"><input type="number" data-p="${k}" min="${p.min}" max="${p.max}" step="any" value="${PV[k]}"${d ? ' disabled' : ''}><em>${p.unit}</em></span></label>`;
}
export function row(k, o = {}) {
  const p = PI[k], d = dis(k) || o.dis;
  return `<label class="pr" data-tip="${esc(p.tip)}"><span>${o.label || p.label}</span><span class="uf${d ? ' off' : ''}"><input type="number" data-p="${k}" min="${p.min}" max="${p.max}" step="any" value="${PV[k]}"${d ? ' disabled' : ''}><em>${p.unit}</em></span></label>`;
}
/* any other number: data-set="path" where path is an object of the state and a key */
export function setField(path, label, unit, v, o = {}) { return `<label class="fld${o.tip ? ' tipd' : ''}"${o.tip ? ` data-tip="${esc(o.tip)}"` : ''}><span>${label}</span><span class="uf${o.dis ? ' off' : ''}"><input type="number" step="any" data-set="${path}" ${o.min != null ? `min="${o.min}"` : ''} value="${v}"${o.dis ? ' disabled' : ''}><em>${unit}</em></span></label>`; }
export function setRow(path, label, unit, v, o = {}) { return `<label class="pr"${o.tip ? ` data-tip="${esc(o.tip)}"` : ''}><span>${label}</span><span class="uf${o.dis ? ' off' : ''}"><input type="number" step="any" data-set="${path}" ${o.min != null ? `min="${o.min}"` : ''} value="${v}"${o.dis ? ' disabled' : ''}><em>${unit}</em></span></label>`; }
export const kv = (rows, cls = '') => `<dl class="kv ${cls}">${rows.map(([a, b, c]) => `<dt>${a}</dt><dd class="${c || ''}">${b}</dd>`).join('')}</dl>`;
export function table(head, rows, o = {}) {   // head: [label, class]; rows: {c:[cells], cls, attr}; an unnamed last column holds the action and stays in view
  const z = head.length - 1; if (head[z][0] === '' && z > 3) head[z][1] = 'stk';
  return `<div class="tw"${o.max ? ` style="max-height:${o.max}px"` : ''}><table class="tbl"><thead><tr>${head.map(([h, c]) => `<th class="${c || ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr class="${r.cls || ''}" ${r.attr || ''}>${r.c.map((x, i) => `<td class="${(head[i] || [])[1] || ''}">${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
/* focus and caret survive a re-render: remember which field was active by its data attributes */
const keyOf = (n) => { if (!n || !n.dataset) return null; for (const a of ['p', 'set', 'pk', 'ck', 'sp', 'f']) if (n.dataset[a] !== undefined) return `[data-${a}="${n.dataset[a]}"]${n.dataset.slot ? `[data-slot="${n.dataset.slot}"]` : ''}`; return n.id ? '#' + n.id : null; };
export function keepFocus(root, fn) { const a = document.activeElement, q = a && root.contains(a) ? keyOf(a) : null, v = q && a.value, sc = [...root.querySelectorAll('.scr,.keep')].map((x) => [x.dataset.sc, x.scrollTop]); fn(); for (const [k, t] of sc) { const n = k && root.querySelector(`[data-sc="${k}"]`); if (n) n.scrollTop = t; } if (q) { const n = root.querySelector(q); if (n) { if (v !== undefined && n.value !== v) n.value = v; n.focus({ preventScroll: true }); } } }
/* writes the current parameter values into all bound inputs, except one in which something is being typed */
export function syncInputs(root = document) { root.querySelectorAll('input[data-p]').forEach((i) => { const k = i.dataset.p, d = dis(k); if (i.disabled !== d && k === 'D') { i.disabled = d; i.parentElement.classList.toggle('off', d); } if (!(i.__typing && i === document.activeElement) && i.value !== String(PV[k])) i.value = PV[k]; }); }

/* ---------- toast, tooltip, dialog ---------- */
export function toast(html, ms = 7000) {
  const h = $('toasts'), t = el(`<div class="toast" role="status">${html}<button class="tx" aria-label="Dismiss">${icon('close')}</button></div>`); t.querySelector('svg').style.width = '13px'; const off = () => t.remove(); t.querySelector('.tx').onclick = off; h.appendChild(t); while (h.children.length > 3) h.firstChild.remove(); if (ms) setTimeout(off, ms); return t;
}
export function showTip(html, x, y) { const t = $('tip'); if (t.__h !== html) { t.__h = html; t.innerHTML = html; } t.classList.add('show'); const r = t.getBoundingClientRect(); let a = x + 14, b = y + 18; if (a + r.width > innerWidth - 8) a = Math.max(8, x - r.width - 10); if (b + r.height > innerHeight - 8) b = Math.max(8, y - r.height - 12); t.style.left = a + 'px'; t.style.top = b + 'px'; }
export function hideTip() { $('tip').classList.remove('show'); }
export function wireTips() {
  let T = 0, cur = null; const off = () => { clearTimeout(T); if (cur) { cur = null; hideTip(); } };
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; const n = e.target.closest ? e.target.closest('[data-tip]') : null; if (n === cur) return; off(); if (!n || e.buttons) return; cur = n; const { clientX: x, clientY: y } = e; T = setTimeout(() => { if (cur === n && n.isConnected) showTip(`<p>${n.dataset.tip}</p>${n.dataset.key ? `<div class="k">${n.dataset.key}</div>` : ''}`, x, y); }, 480); });
  document.addEventListener('pointerdown', off, true); document.addEventListener('keydown', off, true); document.addEventListener('scroll', off, true);
}
export function dialog({ title, body, buttons = [{ l: 'Close', v: null, pri: true }], wide, onOpen }) {
  return new Promise((res) => {
    const prev = document.activeElement, v = el(`<div class="veil"><div class="dlg${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${title}</h2><div class="db">${body}</div><div class="df">${buttons.map((b, i) => `<button class="btn${b.pri ? ' pri' : ''}${b.danger ? ' danger' : ''}" data-i="${i}">${b.l}</button>`).join('')}</div></div></div>`);
    const done = (x) => { document.removeEventListener('keydown', key, true); v.remove(); if (prev && prev.isConnected) prev.focus({ preventScroll: true }); res(x); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') { const p = v.querySelector('.btn.pri'); if (p) { e.preventDefault(); p.click(); } } };
    document.addEventListener('keydown', key, true); v.addEventListener('pointerdown', (e) => { if (e.target === v) done(null); });
    v.querySelector('.df').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const B = buttons[+b.dataset.i]; const r = typeof B.v === 'function' ? B.v(v) : B.v; if (r !== undefined) done(r); });
    document.body.appendChild(v); (v.querySelector('.db input,.db select') || v.querySelector('.btn.pri') || v.querySelector('.btn')).focus(); if (onOpen) onOpen(v, done);
  });
}
