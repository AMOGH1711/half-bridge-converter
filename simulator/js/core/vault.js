/* Storage of the web page. What the user makes (MOSFET models, own parts, projects, the last session) and the datasheet PDFs
   are kept in this browser only.

   One record per thing: { k: 'kind/id', kind, id, t: last change, t0: first saved, v: the content }. */
const KINDS = ['devices', 'parts', 'projects', 'session'], FILES = 60, LS = 'hb2-session';
const mem = new Map();
let idb = null, state = 'memory';
export const where = () => state;                          // 'browser' or 'memory'
const now = () => Date.now(), copy = (x) => JSON.parse(JSON.stringify(x)), key = (kind, id) => `${kind}/${id}`, good = (r) => !!r && typeof r === 'object' && KINDS.includes(r.kind) && typeof r.id === 'string' && Number.isFinite(r.t) && !!r.v;

/* ---------- this browser ---------- */
const done = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const within = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const items = () => idb.transaction('items', 'readwrite').objectStore('items'), files = (m = 'readwrite') => idb.transaction('files', m).objectStore('files');
export async function open() {
  try {
    const q = indexedDB.open('hb-simulator', 1); q.onupgradeneeded = () => { q.result.createObjectStore('items', { keyPath: 'k' }); q.result.createObjectStore('files', { keyPath: 'id' }); };
    idb = await within(done(q), 3000); for (const r of await within(done(items().getAll()), 3000)) if (good(r)) mem.set(r.k, r); state = 'browser';
  } catch (e) { idb = null; }
  try { const r = JSON.parse(localStorage.getItem(LS) || 'null'); if (good(r)) { const k = key(r.kind, r.id), l = mem.get(k); if (!l || r.t > l.t) mem.set(k, { ...r, k }); } } catch (e) { /* not available */ }
}
/* the session is written while the page closes, so it goes to the storage that answers at once */
function keep(r) { if (r.kind === 'session') try { localStorage.setItem(LS, JSON.stringify(r)); return; } catch (e) { /* full or not available: below */ } if (idb) try { items().put(r); } catch (e) { /* closing */ } }

/* ---------- reading and writing ---------- */
export const get = (kind, id) => mem.get(key(kind, id)) || null;
export const list = (kind) => [...mem.values()].filter((r) => r.kind === kind).sort((a, b) => a.t0 - b.t0);
export function put(kind, id, v) { const k = key(kind, id), o = mem.get(k), t = Math.max(now(), o ? o.t + 1 : 0), r = { k, kind, id, t, t0: (o && o.t0) || t, v: copy(v) }; mem.set(k, r); keep(r); return r; }
export function remove(kind, id) { const k = key(kind, id); if (!mem.delete(k)) return; if (idb) try { items().delete(k); } catch (e) { /* closing */ } }
/* the whole of one kind at once: writes only what differs, and deletes only what the program had before (had: a set of ids) */
export function replace(kind, all, had) { const ids = new Set(); for (const v of all) { const id = String(v.id); ids.add(id); const o = get(kind, id); if (!o || JSON.stringify(o.v) !== JSON.stringify(copy(v))) put(kind, id, v); } for (const id of had) if (!ids.has(id)) remove(kind, id); return ids; }

/* ---------- datasheets, in this browser only; the oldest go first when there are many ---------- */
export async function putFile(name, bytes) {
  if (!idb || !(globalThis.crypto && crypto.subtle)) return ''; try {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), id = [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join(''); await done(files().put({ id, name, t: now(), data: bytes.slice().buffer }));
    if ((await done(files('readonly').count())) > FILES) { const l = []; await new Promise((res) => { const q = files('readonly').openCursor(); q.onerror = res; q.onsuccess = () => { const c = q.result; if (!c) { res(); return; } l.push([c.value.t, c.key]); c.continue(); }; }); l.sort((a, b) => a[0] - b[0]); for (const [, k] of l.slice(0, l.length - FILES)) await done(files().delete(k)); } return id;
  } catch (e) { return ''; }
}
export async function getFile(id) { if (!idb || !id) return null; try { const r = await done(files('readonly').get(id)); return r ? new Uint8Array(r.data) : null; } catch (e) { return null; } }
