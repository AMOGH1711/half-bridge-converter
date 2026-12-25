/* Commands and menus. Every action of the program is registered once; the menu bar, toolbars, shortcuts, context menus and
   the macOS menu bar all use this list. */
import { icon, el, esc } from './dom.js';
import { mac } from '../core/platform.js';

const C = new Map();
export function command(id, o) { C.set(id, { id, ...o }); }
export const cmd = (id) => C.get(id);
export function rekey(id, key, key2) { const c = C.get(id); if (c) { c.key = key; c.key2 = key2; } }
export function run(id, arg) { const c = C.get(id); if (!c) return; if (c.enabled && !c.enabled(arg)) return; closeMenu(); c.run(arg); }
const label = (c) => (typeof c.label === 'function' ? c.label() : c.label);
const keyText = (k) => (!k ? '' : mac ? k.replace('Mod+', '⌘').replace('Shift+', '⇧').replace('Alt+', '⌥') : k.replace('Mod', 'Ctrl'));
export const shortcut = (id) => keyText((C.get(id) || {}).key);

/* menu entries: 'command.id' | ['command.id', arg, label] | '-' | {label, items:[...]|fn} | {head} */
let MENUS = [];
export const setMenus = (m) => { MENUS = m; };
function resolve(e) {
  if (e === '-') return { sep: true }; if (e.head) return e; if (e.items) return { label: typeof e.label === 'function' ? e.label() : e.label, items: e.items };
  const [id, arg, l] = Array.isArray(e) ? e : [e], c = C.get(id); if (!c) { console.warn('unknown command', id); return null; }
  if (c.hidden && c.hidden(arg)) return null;
  return { id, arg, label: l || label(c), key: Array.isArray(e) ? '' : c.key, enabled: c.enabled ? !!c.enabled(arg) : true, checked: c.checked ? !!c.checked(arg) : undefined, run: () => run(id, arg) };
}
export const entries = (items) => (typeof items === 'function' ? items() : items).map((x) => (x && x.run && !Array.isArray(x) ? x : resolve(x))).filter(Boolean);

let OPEN = [];
export function closeMenu() { OPEN.forEach((m) => m.el.remove()); OPEN = []; document.querySelectorAll('.mb[aria-expanded=true]').forEach((b) => b.setAttribute('aria-expanded', 'false')); BAR = null; }
let BAR = null, refit = () => {};
export const fitMenubar = () => refit();
function popup(list, x, y, depth, right) {
  while (OPEN.length > depth) OPEN.pop().el.remove(); const over = depth && innerWidth < 600 ? OPEN[depth - 1].el : null;   // on a phone a submenu covers its parent and has a way back
  const m = el('<div class="menu" role="menu"></div>'); if (over) { const b = el(`<button class="mi mback" role="menuitem"><span class="ck">${icon('prev')}</span><span class="ml">Back</span></button>`); b.addEventListener('click', () => { while (OPEN.length > depth) OPEN.pop().el.remove(); }); m.append(b, el('<div class="msep"></div>')); }
  list.forEach((i) => {
    if (i.sep) { m.appendChild(el('<div class="msep"></div>')); return; } if (i.head) { m.appendChild(el(`<div class="mhd">${i.head}</div>`)); return; }
    const b = el(`<button class="mi" role="menuitem" ${i.enabled === false ? 'disabled' : ''}><span class="ck">${i.checked ? icon('check') : ''}</span><span class="ml">${i.label}</span>${i.items ? '<span class="ar">▸</span>' : i.key ? `<span class="k">${esc(keyText(i.key))}</span>` : ''}</button>`);
    if (i.items) { const op = () => { const r = b.getBoundingClientRect(); popup(entries(i.items), r.right - 2, r.top - 5, depth + 1, r.left); }; b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch' && innerWidth >= 600) op(); }); b.addEventListener('click', op); }
    else { b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'touch' || innerWidth < 600) return; while (OPEN.length > depth + 1) OPEN.pop().el.remove(); }); b.addEventListener('click', () => { closeMenu(); i.run(); }); }
    m.appendChild(b);
  });
  document.body.appendChild(m); if (over) { const o = over.getBoundingClientRect(); x = o.left; y = o.top; right = null; m.style.minWidth = o.width + 'px'; } const r = m.getBoundingClientRect(); if (x + r.width > innerWidth - 4) x = right != null ? right - r.width + 2 : innerWidth - r.width - 4; if (y + r.height > innerHeight - 4) y = Math.max(4, innerHeight - r.height - 4);
  m.style.left = Math.max(2, x) + 'px'; m.style.top = y + 'px'; OPEN.push({ el: m }); return m;
}
export function menuAt(items, x, y) { closeMenu(); popup(entries(items), x, y, 0); }
export function menuUnder(btn, items) { const r = btn.getBoundingClientRect(); menuAt(items, r.left, r.bottom + 2); }

export function buildMenubar(host) {
  const all = el(`<button class="mall" aria-haspopup="true">${icon('menu')}Menu</button>`); all.addEventListener('click', () => { const was = OPEN.length; closeMenu(); if (!was) menuUnder(all, MENUS.map((m) => ({ label: m.label, items: m.items }))); }); host.append(all);
  host.append(...MENUS.map((m, i) => { const b = el(`<button class="mb" aria-haspopup="true" aria-expanded="false" data-m="${i}">${m.label}</button>`); return b; }));
  const show = (i) => { closeMenu(); const b = host.querySelector(`[data-m="${i}"]`), r = b.getBoundingClientRect(); popup(entries(MENUS[i].items), r.left, r.bottom, 0); b.setAttribute('aria-expanded', 'true'); BAR = i; };
  host.addEventListener('pointerdown', (e) => { const b = e.target.closest('.mb'); if (!b) return; e.preventDefault(); const i = +b.dataset.m; if (BAR === i) closeMenu(); else show(i); });
  host.addEventListener('keydown', (e) => { const b = e.target.closest('.mb'); if (b && (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === ' ')) { e.preventDefault(); show(+b.dataset.m); step(1); } });
  host.addEventListener('pointerover', (e) => { const b = e.target.closest('.mb'); if (b && BAR != null && +b.dataset.m !== BAR) show(+b.dataset.m); });
  document.addEventListener('pointerdown', (e) => { if (OPEN.length && !e.target.closest('.menu,.mb,.mall')) closeMenu(); }, true);
  addEventListener('blur', closeMenu); addEventListener('resize', closeMenu);
  /* where the row of menus does not fit, one button holds them all */
  const fit = () => { host.classList.remove('tight'); if (host.scrollWidth > host.clientWidth + 1) host.classList.add('tight'); }; new ResizeObserver(fit).observe(host); refit = fit;
  const step = (d) => { const m = OPEN[OPEN.length - 1]; if (!m) return; const L = [...m.el.querySelectorAll('.mi:not(:disabled)')], i = L.findIndex((x) => x.classList.contains('on')); L.forEach((x) => x.classList.remove('on')); const n = L[(i + d + L.length) % L.length] || L[0]; if (n) { n.classList.add('on'); n.scrollIntoView({ block: 'nearest' }); } };
  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !mac && e.key.length === 1) { const i = MENUS.findIndex((m) => m.label[0].toLowerCase() === e.key.toLowerCase() || m.alt === e.key.toLowerCase()); if (i >= 0) { e.preventDefault(); show(i); step(1); return; } }
    if (!OPEN.length) return; const m = OPEN[OPEN.length - 1].el, on = m.querySelector('.on'), k = e.key; let h = true;
    if (k === 'Escape') { if (OPEN.length > 1) OPEN.pop().el.remove(); else closeMenu(); } else if (k === 'ArrowDown') step(1); else if (k === 'ArrowUp') step(-1); else if (k === 'Enter' && on) on.click();
    else if (k === 'ArrowRight') { if (on && on.querySelector('.ar')) { on.click(); step(1); } else if (BAR != null) { show((BAR + 1) % MENUS.length); step(1); } } else if (k === 'ArrowLeft') { if (OPEN.length > 1) OPEN.pop().el.remove(); else if (BAR != null) { show((BAR + MENUS.length - 1) % MENUS.length); step(1); } } else h = false;
    if (h) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}

/* ---------- shortcuts ---------- */
const inText = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
export function wireKeys() {
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || document.querySelector('.veil')) return; const mod = mac ? e.metaKey : e.ctrlKey, k = (mod ? 'Mod+' : '') + (e.shiftKey ? 'Shift+' : '') + (e.altKey ? 'Alt+' : '') + (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    for (const c of C.values()) { if (!c.key || (c.key !== k && c.key2 !== k)) continue; if (inText(e.target) && (!mod || c.textKeeps) && !/^F\d/.test(e.key)) return; e.preventDefault(); run(c.id); return; }
  });
}

/* ---------- the same menus for the macOS menu bar ---------- */
const plainText = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
export function nativeModel() {
  const conv = (l) => entries(l).map((i) => (i.sep ? { type: 'separator' } : i.head ? { label: plainText(i.head), enabled: false } : i.items ? { label: plainText(i.label), items: conv(i.items) } : { id: i.id, arg: i.arg, label: plainText(i.label), enabled: i.enabled || i.id === 'edit.undo' || i.id === 'edit.redo', checked: i.checked, accel: i.key ? i.key.replace('Mod', 'CmdOrCtrl').replace('ArrowUp', 'Up') : undefined }));
  return MENUS.map((m) => ({ label: m.label, items: [...conv(m.items), ...(m.label === 'Edit' ? [{ type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] : [])] }));
}
