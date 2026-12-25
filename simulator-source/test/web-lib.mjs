/* Opens dist-web/ in Chromium under the same content rules as the published page. Requests to the script and font hosts are
   answered from node_modules, so the test needs no network. */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DIST = path.join(ROOT, 'dist-web'), NM = path.join(ROOT, 'node_modules');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net/npm/ https://unpkg.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' data: blob: https://fonts.gstatic.com; connect-src 'self' blob:; worker-src 'self' blob:; form-action 'self'; frame-src 'self' blob: data:; object-src 'none'; base-uri 'self'; sandbox allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups";
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', txt: 'text/plain', png: 'image/png' };
export function serve() { return new Promise((res) => { const s = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(DIST, u === '/' ? 'index.html' : u); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPE[path.extname(f).slice(1)] || 'application/octet-stream', 'content-security-policy': CSP, 'cache-control': 'private, no-cache' }); fs.createReadStream(f).pipe(r); }); s.listen(0, '127.0.0.1', () => res({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })); }); }
export async function route(ctx, o = {}) {
  await ctx.route(/^https:\/\/(cdn\.jsdelivr\.net\/npm|unpkg\.com)\//, async (r) => { const u = new URL(r.request().url()); o.cdn?.push(u.href); if (o.block && o.block.test(u.href)) return r.abort(); const p = u.pathname.replace(/^\/npm/, '').replace(/^\/(@[^/]+\/)?([^@/]+)@[\d.]+/, '/$1$2'), f = path.join(NM, p); return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, body: '' }); });
  await ctx.route(/^https:\/\/fonts\.googleapis\.com\//, (r) => r.fulfill({ contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(ROOT, 'app/fonts/fonts.css'), 'utf8').replace(/url\(files\//g, 'url(https://fonts.gstatic.com/x/') }));
  await ctx.route(/^https:\/\/fonts\.gstatic\.com\//, (r) => r.fulfill({ path: path.join(ROOT, 'app/fonts/files', path.basename(new URL(r.request().url()).pathname)), contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' } }));
}
/* a stand-in for the surrounding app: the page's database (kept in the test program), the user and downloads */
export async function host(ctx, store, saved, o = {}) {
  await ctx.exposeFunction('__dbSet', (p, v) => { store.set(p, JSON.parse(v)); }); await ctx.exposeFunction('__dbDel', (p) => { store.delete(p); }); await ctx.exposeFunction('__dbAll', () => JSON.stringify([...store])); await ctx.exposeFunction('__save', (n, t) => { saved.push({ n, t }); });
  await ctx.addInitScript((delay) => {
    const all = async () => new Map(JSON.parse(await window.__dbAll())), snap = (p, m) => ({ id: p.split('/').pop(), exists: m.has(p), data: () => m.get(p), metadata: { fromCache: false, hasPendingWrites: false } }), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const doc = (p) => { if (p.split('/').length % 2) throw new TypeError('even number of segments: ' + p); if (!/^[\w\-.~:@+/]+$/.test(p)) throw new TypeError('path: ' + p); return { set: async (v) => window.__dbSet(p, JSON.stringify(v)), delete: async () => window.__dbDel(p), onSnapshot: (n) => { all().then((m) => n(snap(p, m))); return () => {}; } }; };
    const db = { doc, collection: (c) => { if (c.split('/').length % 2 === 0) throw new TypeError('odd number of segments'); return { doc: (id) => doc(c + '/' + id), onSnapshot: (n) => { all().then((m) => n({ docs: [...m.keys()].filter((k) => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map((k) => snap(k, m)), metadata: { fromCache: false } })); return () => {}; } }; } };
    const downloads = { save: async ({ filename, data }) => { const t = typeof data === 'string' ? data : `[${data.size || data.byteLength} bytes]`; await window.__save(filename, t); return { status: 'saved' }; } };
    window.pageHost = { use: async (n) => { await wait(delay); return { db, downloads, user: { id: async () => 'u1' } }[n] || null; }, hot: { data: {}, snapshot(f) { window.__hot = f; }, ready(f) { Promise.resolve().then(() => f({})); } } };
  }, o.delay ?? 200);
}
export async function open(o = {}) {
  const b = await chromium.launch(), s = await serve(), errs = [], ctx = await b.newContext({ viewport: { width: o.w || 1440, height: o.h || 900 }, colorScheme: o.dark ? 'dark' : 'light', hasTouch: !!o.touch, isMobile: !!o.touch, deviceScaleFactor: o.dpr || 1, permissions: ['clipboard-read', 'clipboard-write'] });
  await route(ctx, o); if (o.store) await host(ctx, o.store, o.saved || [], o); const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text() + ' ' + (m.location().url || '')); }); page.on('pageerror', (e) => errs.push('uncaught: ' + (e.stack || e)));
  await page.goto(s.url); await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 20000 }); await page.waitForTimeout(o.settle ?? 700);
  return { page, ctx, b, s, errs, close: async () => { await b.close(); s.close(); } };
}
