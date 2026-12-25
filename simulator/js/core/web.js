/* The program inside a web page. What the desktop program gets from the computer is made here from what a page may do:
   storage in this browser (vault.js), dialogs drawn in the page, files that the user chooses, and downloads. */
import * as V from './vault.js';
import { esc, hashStr } from './format.js';
import { dialog, toast, el, icon } from '../ui/dom.js';

export const VERSION = '2.0.0';

/* ---------- files that the user chooses ---------- */
function pick(accept, many) {
  return new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!many; i.hidden = true; document.body.appendChild(i); const end = (l) => { i.remove(); res(l); };
    i.addEventListener('change', () => end([...i.files])); i.addEventListener('cancel', () => end([])); i.click();
  });
}

/* ---------- downloads ---------- */
async function download(name, data) {
  const file = name.replace(/[^\p{L}\p{N} ._()+-]+/gu, '-').trim() || 'file.txt', a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = file; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); return { path: file };
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* not allowed here: the older way below */ }
  const a = el('<textarea aria-hidden="true" style="position:fixed;left:0;top:0;width:1px;height:1px;opacity:0"></textarea>'), f = document.activeElement; a.value = t; document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } a.remove(); if (f && f.focus) f.focus({ preventScroll: true }); if (ok) return true;
  await dialog({ title: 'Copy this text', body: '<p>The browser did not allow copying. Select the text and copy it.</p><textarea rows="10" readonly style="width:100%"></textarea>', onOpen: (v) => { const x = v.querySelector('textarea'); x.value = t.slice(0, 2e5); x.focus(); x.select(); } }); return false;
}

/* ---------- questions ---------- */
async function ask(o) {
  const b = o.buttons || ['OK'], pri = o.defaultId ?? 0, cancel = o.cancelId ?? (b.length > 1 ? b.length - 1 : 0), list = b.map((l, i) => ({ l: esc(l), v: i, pri: i === pri })).sort((x, y) => (x.v === pri) - (y.v === pri) || (y.v === cancel) - (x.v === cancel));
  const r = await dialog({ title: esc(o.message), body: o.detail ? `<p>${esc(o.detail)}</p>` : '', buttons: list }); return r == null ? cancel : r;
}

/* ---------- projects: saved by name with the page ---------- */
const pid = (name) => `p-${hashStr(name)}${hashStr('~' + name)}`, plainName = (s) => String(s || '').replace(/(\.(hbsim|json))+$/i, '').replace(/\s+/g, ' ').trim().slice(0, 80);
export const projects = () => V.list('projects').filter((r) => r.v && r.v.doc && typeof r.v.name === 'string').sort((a, b) => b.t - a.t);
const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const parse = async (f) => { try { const doc = JSON.parse(await f.text()); if (!doc || typeof doc !== 'object' || (doc.format !== 'hb-sim-project' && !doc.state)) throw new Error('other content'); return { name: plainName(f.name), doc }; } catch (e) { return { path: f.name, error: 'This is not a project file of the Half-Bridge Simulator.' }; } };
async function openProject(name) {
  if (name) { const r = V.get('projects', pid(name)); return r ? { path: r.v.name, doc: r.v.doc } : { path: name, error: 'It is no longer saved with this page.' }; }
  const rows = () => projects().map((r) => `<div class="pli"><button class="po" data-o="${esc(r.id)}"><b>${esc(r.v.name)}</b><span class="sm">Saved ${esc(when(r.t))}</span></button><button class="ib" data-x="${esc(r.id)}" aria-label="Delete ${esc(r.v.name)}">${icon('trash')}</button></div>`).join('') || '<p>No project is saved yet. “Save project” in the File menu keeps the present design here, under a name.</p>';
  const r = await dialog({ title: 'Open a project', body: `<div class="plist">${rows()}</div>`, buttons: [{ l: 'Cancel', v: null }, { l: 'Open a project file…', v: 'file' }],
    onOpen: (v, done) => v.querySelector('.plist').addEventListener('click', (e) => { const o = e.target.closest('[data-o]'); if (o) { done(o.dataset.o); return; } const x = e.target.closest('[data-x]'); if (!x) return; if (!x.dataset.sure) { x.dataset.sure = '1'; x.className = 'btn sm danger'; x.textContent = 'Delete'; return; } V.remove('projects', x.dataset.x); v.querySelector('.plist').innerHTML = rows(); }) });
  if (!r) return { canceled: true }; if (r === 'file') { const [f] = await pick('.json,.hbsim,application/json'); return f ? parse(f) : { canceled: true }; } const p = V.get('projects', r); return p ? { path: p.v.name, doc: p.v.doc } : { canceled: true };
}
async function saveProject({ text, path, suggest }) {
  let name = path; if (!name) {
    let sure = ''; name = await dialog({ title: 'Save project', body: `<label class="fld"><span>Name</span><input type="text" id="prn" maxlength="80" value="${esc(plainName(suggest))}" style="height:32px"></label><p class="warnc" id="pre" style="min-height:18px;margin:6px 0 0"></p>`, onOpen: (v) => v.querySelector('#prn').select(),
      buttons: [{ l: 'Cancel', v: null }, { l: 'Save', pri: true, v: (v) => { const n = plainName(v.querySelector('#prn').value), m = v.querySelector('#pre'); if (!n) { m.textContent = 'Type a name.'; return undefined; } if (V.get('projects', pid(n)) && sure !== n) { sure = n; m.textContent = 'A project with this name exists. Press Save again to replace it.'; return undefined; } return n; } }] }); if (!name) return { canceled: true };
  }
  V.put('projects', pid(name), { name, doc: JSON.parse(text) }); return { path: name };
}

/* ---------- the session: written only when the design has really changed, not for values that a run works out ---------- */
let last = null;
const loadSession = async () => { const r = V.get('session', 'last'); return r ? r.v : null; };
async function saveSession(s, sig, first) { if (first) { last = sig; return; } if (sig === last) return; last = sig; V.put('session', 'last', s); }

const had = { devices: new Set(), parts: new Set() };     // what the program knows of: only that can be deleted by saving
export const web = {
  async boot(start) { await V.open(); await start(); },
  storage: V.where, projects,
  loadSession, saveSession,
  loadLibrary: async () => { const [devices, parts] = ['devices', 'parts'].map((k) => { const l = V.list(k); had[k] = new Set(l.map((r) => r.id)); return l.map((r) => r.v); }); return devices.length || parts.length ? { devices, parts } : null; },
  saveLibrary: async (l) => { for (const k of ['devices', 'parts']) had[k] = V.replace(k, l[k], had[k]); },
  openProject, saveProject,
  saveText: (o) => download(o.defaultName, o.text), saveBinary: (o) => download(o.defaultName, new Blob([o.data])),
  openText: async () => { const [f] = await pick('.json,.hbmos,application/json'); return f ? { path: f.name, text: await f.text() } : { canceled: true }; },
  openDatasheets: async () => { const l = await pick('application/pdf,.pdf', true); return l.length ? { files: await Promise.all(l.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))) } : { canceled: true }; },
  storeDatasheet: V.putFile, readDatasheet: V.getFile, openDatasheetFile: () => {},
  ask, copyText, settings: async () => ({ recent: [] }), setTheme: () => {}, clearRecent: () => {}, appInfo: async () => ({ name: 'Half-Bridge Simulator', version: VERSION, platform: 'web page', arch: '', electron: '', userData: '' }),
  setTitle: () => {}, setMenu: () => {}, onMenu: () => {}, openExternal: () => {}, openDataFolder: () => {}, ready: () => {}, quit: () => {},
  window: (what) => { if (what !== 'fullscreen') return; const no = () => toast('Full screen is not available here.'); try { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(no); } catch (e) { no(); } },
};
