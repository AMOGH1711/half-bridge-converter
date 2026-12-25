/* Light, dark or as the system: kept in the settings of this computer. The theme in use is written on the root element as
   data-ui. A web page that shows the program may say which theme it uses itself (data-theme): that then counts as the system's. */
import { store, emit } from '../core/state.js';
import { platform, desktop } from '../core/platform.js';
const mq = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement, system = () => { const h = desktop ? '' : root.dataset.theme; return h === 'dark' || h === 'light' ? h : mq.matches ? 'dark' : 'light'; };
let pref = 'system';
export const themePref = () => pref;
export const effective = () => (pref === 'system' ? system() : pref);
/* colours for drawing on canvases, read from the style sheet */
export const T = {};
function read() { const c = getComputedStyle(document.documentElement), g = (k) => c.getPropertyValue('--' + k).trim(); for (const k of ['bg', 'grid', 'zero', 'axis', 'label', 'frame', 'cur', 'cur2', 'band', 'ref']) T[k] = g('p-' + k); T.c = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => g('c' + i)); T.sh = ['a', 'b', 'c', 'd'].map((i) => g('sh-' + i)); T.good = g('good'); T.bad = g('bad'); T.warn = g('warn'); T.t1 = g('t1'); T.dark = effective() === 'dark'; }
export function applyTheme(silent) { root.dataset.ui = effective(); read(); if (!silent) emit('theme'); }
export function setTheme(p) { pref = ['light', 'dark', 'system'].includes(p) ? p : 'system'; store.set('theme', pref); platform.setTheme(pref); applyTheme(); }
export async function initTheme() { let s = null; try { s = await platform.settings(); } catch (e) { /* browser */ } pref = store.get('theme', null) || (s && s.theme) || 'system'; platform.setTheme(pref); applyTheme(true); const ch = () => { if (pref === 'system' && root.dataset.ui !== effective()) applyTheme(); }; mq.addEventListener('change', ch); if (!desktop) new MutationObserver(ch).observe(root, { attributes: true, attributeFilter: ['data-theme'] }); }
