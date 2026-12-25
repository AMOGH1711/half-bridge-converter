/* Opens dist-web/ in Chromium under strict content rules. Requests to the script and font hosts are
   answered from node_modules, so the test needs no network. */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DIST = path.join(ROOT, 'dist-web'), NM = path.join(ROOT, 'node_modules');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net/npm/ https://unpkg.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' data: blob: https://fonts.gstatic.com; connect-src 'self' blob:; worker-src 'self' blob:; form-action 'self'; frame-src 'self' blob: data:; object-src 'none'; base-uri 'self'";
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', txt: 'text/plain', png: 'image/png' };
export function serve() { return new Promise((res) => { const s = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(DIST, u === '/' ? 'index.html' : u); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPE[path.extname(f).slice(1)] || 'application/octet-stream', 'content-security-policy': CSP, 'cache-control': 'private, no-cache' }); fs.createReadStream(f).pipe(r); }); s.listen(0, '127.0.0.1', () => res({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })); }); }
export async function route(ctx, o = {}) {
  await ctx.route(/^https:\/\/(cdn\.jsdelivr\.net\/npm|unpkg\.com)\//, async (r) => { const u = new URL(r.request().url()); o.cdn?.push(u.href); if (o.block && o.block.test(u.href)) return r.abort(); const p = u.pathname.replace(/^\/npm/, '').replace(/^\/(@[^/]+\/)?([^@/]+)@[\d.]+/, '/$1$2'), f = path.join(NM, p); return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, body: '' }); });
  await ctx.route(/^https:\/\/fonts\.googleapis\.com\//, (r) => r.fulfill({ contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(ROOT, 'app/fonts/fonts.css'), 'utf8').replace(/url\(files\//g, 'url(https://fonts.gstatic.com/x/') }));
  await ctx.route(/^https:\/\/fonts\.gstatic\.com\//, (r) => r.fulfill({ path: path.join(ROOT, 'app/fonts/files', path.basename(new URL(r.request().url()).pathname)), contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' } }));
}
export async function open(o = {}) {
  const b = await chromium.launch(), s = await serve(), errs = [], ctx = await b.newContext({ viewport: { width: o.w || 1440, height: o.h || 900 }, colorScheme: o.dark ? 'dark' : 'light', hasTouch: !!o.touch, isMobile: !!o.touch, deviceScaleFactor: o.dpr || 1, permissions: ['clipboard-read', 'clipboard-write'] });
  await route(ctx, o); const page = await ctx.newPage(); if (o.saved) page.on('download', async (d) => { const t = fs.readFileSync(await d.path(), 'utf8'); o.saved.push({ n: d.suggestedFilename(), t }); });
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text() + ' ' + (m.location().url || '')); }); page.on('pageerror', (e) => errs.push('uncaught: ' + (e.stack || e)));
  await page.goto(s.url); await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 20000 }); await page.waitForTimeout(o.settle ?? 700);
  return { page, ctx, b, s, errs, close: async () => { await b.close(); s.close(); } };
}
