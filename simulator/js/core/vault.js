/* Storage of the web page. What the user makes (MOSFET models, own parts, projects, the last session) is kept in this browser
   and, where the page has a database, also in that person's private part of it, so it is there on other devices and after the
   browser has been cleared. Datasheet PDFs are kept in this browser only.

   One record per thing: { k: 'kind/id', kind, id, t: last change, t0: first saved, v: the content, s: 1 when the database has
   this version, x: true when it was deleted }. The newer of two versions wins. A deletion is written as such; something that is
   only missing in the database is never deleted here. */
const KINDS = ['devices', 'parts', 'projects', 'session'], LIMIT = 250e3, FILES = 60, LS = 'hb2-session';
const mem = new Map();
let idb = null, remote = null, state = 'memory', trouble = () => {};
export const where = () => state;                          // 'account', 'browser' or 'memory'
const now = () => Date.now(), copy = (x) => JSON.parse(JSON.stringify(x)), key = (kind, id) => `${kind}/${id}`, good = (r) => !!r && typeof r === 'object' && KINDS.includes(r.kind) && typeof r.id === 'string' && Number.isFinite(r.t) && (r.x || !!r.v);

/* ---------- this browser ---------- */
const done = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const within = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const items = () => idb.transaction('items', 'readwrite').objectStore('items'), files = (m = 'readwrite') => idb.transaction('files', m).objectStore('files');
/* hot: what an earlier version of the page handed over when it was replaced by this one */
export async function open(hot) {
  try {
    const q = indexedDB.open('hb-simulator', 1); q.onupgradeneeded = () => { q.result.createObjectStore('items', { keyPath: 'k' }); q.result.createObjectStore('files', { keyPath: 'id' }); };
    idb = await within(done(q), 3000); for (const r of await within(done(items().getAll()), 3000)) if (good(r)) mem.set(r.k, r); state = 'browser';
  } catch (e) { idb = null; }
  const more = Array.isArray(hot) ? hot.slice() : []; try { more.push(JSON.parse(localStorage.getItem(LS) || 'null')); } catch (e) { /* not available */ }
  for (const r of more) if (good(r)) { const k = key(r.kind, r.id), l = mem.get(k); if (!l || r.t > l.t) mem.set(k, { ...r, k }); }
}
/* the session is written while the page closes, so it goes to the storage that answers at once */
function keep(r) { if (r.kind === 'session') try { localStorage.setItem(LS, JSON.stringify(r)); return; } catch (e) { /* full or not available: below */ } if (idb) try { items().put(r); } catch (e) { /* closing */ } }
function forget(k) { mem.delete(k); if (idb) try { items().delete(k); } catch (e) { /* closing */ } }
export const handover = () => { const l = [...mem.values()].filter((r) => !r.s || r.kind === 'session'); return JSON.stringify(l).length < 9e5 ? l : l.filter((r) => r.kind === 'session'); };

/* ---------- reading and writing ---------- */
export const get = (kind, id) => { const r = mem.get(key(kind, id)); return r && !r.x ? r : null; };
export const list = (kind) => [...mem.values()].filter((r) => r.kind === kind && !r.x).sort((a, b) => a.t0 - b.t0);
export function put(kind, id, v) { const k = key(kind, id), o = mem.get(k), t = Math.max(now(), o ? o.t + 1 : 0), r = { k, kind, id, t, t0: (o && !o.x && o.t0) || t, v: copy(v), s: 0 }; mem.set(k, r); keep(r); push(r); return r; }
export function remove(kind, id) { const o = mem.get(key(kind, id)); if (!o || o.x) return; const r = { ...o, x: true, v: null, s: 0, t: Math.max(now(), o.t + 1) }; mem.set(r.k, r); keep(r); push(r); }
/* the whole of one kind at once: writes only what differs, and deletes only what the program had before (had: a set of ids) */
export function replace(kind, all, had) { const ids = new Set(); for (const v of all) { const id = String(v.id); ids.add(id); const o = get(kind, id); if (!o || JSON.stringify(o.v) !== JSON.stringify(copy(v))) put(kind, id, v); } for (const id of had) if (!ids.has(id)) remove(kind, id); return ids; }

/* ---------- the page's database ---------- */
const safe = (id) => { const s = String(id).replace(/[^A-Za-z0-9_.~:@+-]/g, (c) => `~${c.charCodeAt(0).toString(16)}~`); return s === '.' || s === '..' || !s ? '_' : s.slice(0, 190); };
const ref = (r) => (r.kind === 'session' ? remote.db.doc(`${remote.root}/session`) : remote.db.collection(`${remote.root}/lists/${r.kind}`).doc(safe(r.id)));
const queue = new Map(); let busy = false, timer = 0, pause = 0;
function push(r) { if (!remote || !remote.write) return; queue.set(r.k, now() + (r.kind === 'session' ? 5000 : 300)); plan(); }
function plan() { if (busy || !queue.size || !remote || !remote.write) return; clearTimeout(timer); timer = setTimeout(work, Math.max(0, Math.min(...queue.values()) - now(), pause - now())); }
/* one write at a time; a later change of the same thing replaces an earlier one that is still waiting */
async function work() {
  if (busy || !remote || !remote.write) return; const due = [...queue].find(([, t]) => t <= now()); if (!due) { plan(); return; } queue.delete(due[0]); const r = mem.get(due[0]); if (!r || r.s) { plan(); return; } busy = true;
  try {
    const b = r.x ? { id: r.id, t: r.t, t0: r.t0, x: true } : { id: r.id, t: r.t, t0: r.t0, v: copy(r.v) };
    if (new TextEncoder().encode(JSON.stringify(b)).length > LIMIT) { r.big = true; r.s = 1; keep(r); trouble('large', r); } else { await ref(r).set(b); if (mem.get(r.k) === r) { if (r.x) forget(r.k); else { r.s = 1; keep(r); } } }
  } catch (e) {
    const c = e && e.code; if (c === 'unavailable' || c === 'resource_exhausted') { pause = now() + 12000 + Math.random() * 6000; if (mem.get(r.k) === r && (r.tries = (r.tries || 0) + 1) < 8) queue.set(r.k, pause); } else if (c === 'quota_exceeded') trouble('full', r); else if ((remote.bad = (remote.bad || 0) + 1) > 1 || c !== 'invalid_argument') { remote.write = false; queue.clear(); state = idb ? 'browser' : 'memory'; trouble('refused', r); }
  }
  busy = false; plan();
}
function readAll(kind) {
  return new Promise((res, rej) => {
    let off = null, end = false; const fin = (f, x) => { if (end) return; end = true; clearTimeout(T); if (off) off(); f(x); }, T = setTimeout(() => fin(rej, new Error('timeout')), 40000);
    /* a snapshot from a cache does not show that something is missing, so only a confirmed one counts */
    const next = (s) => { if (s.metadata && s.metadata.fromCache) return; fin(res, (kind === 'session' ? [s] : s.docs).filter((d) => d.exists !== false && d.data()).map((d) => copy(d.data()))); }, err = (e) => fin(rej, e);
    off = (kind === 'session' ? remote.db.doc(`${remote.root}/session`) : remote.db.collection(`${remote.root}/lists/${kind}`)).onSnapshot(next, err); if (end) off();
  });
}
/* takes over what is newer there and marks for sending what is newer here; returns whether something here changed */
function merge(kind, docs) {
  let any = false; const seen = new Set();
  for (const d of docs) {
    if (!good({ ...d, kind })) continue; const k = key(kind, d.id), l = mem.get(k); seen.add(k);
    if (l && l.t > d.t) { l.s = l.big ? 1 : 0; continue; } if (l && l.t === d.t && !l.x === !d.x) { if (l.x) forget(k); else { l.s = 1; keep(l); } continue; }
    if (d.x) { if (l) { if (!l.x) any = true; forget(k); } continue; } const r = { k, kind, id: d.id, t: d.t, t0: Number.isFinite(d.t0) ? d.t0 : d.t, v: d.v, s: 1 }; mem.set(k, r); keep(r); any = true;
  }
  for (const l of [...mem.values()]) if (l.kind === kind && !seen.has(l.k)) { if (l.x) forget(l.k); else if (!l.big) l.s = 0; } return any;
}
/* connects to the database once. before() is called just before its content is taken over, change(kinds) right after it */
export async function connect(use, on) {
  trouble = on.trouble || trouble; let db = null, uid = null; try { const [d, u] = await Promise.all([use('db'), use('user')]); db = d; uid = d && u ? await u.id() : null; } catch (e) { uid = null; } if (!db || !uid) return false;
  remote = { db, root: `data/users/${uid}`, write: true }; const ch = new Set();
  try { const all = await Promise.all(KINDS.map(readAll)); on.before(); KINDS.forEach((kind, i) => { if (merge(kind, all[i])) ch.add(kind); }); } catch (e) { remote = null; return false; }
  state = 'account'; for (const r of mem.values()) if (!r.s) push(r); on.change(ch); return true;
}
export const pending = () => queue.size + (busy ? 1 : 0);
export function hurry() { for (const k of queue.keys()) queue.set(k, 0); plan(); }

/* ---------- datasheets, in this browser only; the oldest go first when there are many ---------- */
export async function putFile(name, bytes) {
  if (!idb || !(globalThis.crypto && crypto.subtle)) return ''; try {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), id = [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join(''); await done(files().put({ id, name, t: now(), data: bytes.slice().buffer }));
    if ((await done(files('readonly').count())) > FILES) { const l = []; await new Promise((res) => { const q = files('readonly').openCursor(); q.onerror = res; q.onsuccess = () => { const c = q.result; if (!c) { res(); return; } l.push([c.value.t, c.key]); c.continue(); }; }); l.sort((a, b) => a[0] - b[0]); for (const [, k] of l.slice(0, l.length - FILES)) await done(files().delete(k)); } return id;
  } catch (e) { return ''; }
}
export async function getFile(id) { if (!idb || !id) return null; try { const r = await done(files('readonly').get(id)); return r ? new Uint8Array(r.data) : null; } catch (e) { return null; } }
