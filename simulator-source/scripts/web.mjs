#!/usr/bin/env node
/* Puts the web page together in dist-web/. Nothing is bundled or minified: the page uses the same modules and styles as the
   desktop program. Only the two binary files that a PDF may need become JSON with base64 values, because a web host for pages
   serves ordinary web files. Usage: node scripts/web.mjs */
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), A = path.join(ROOT, 'app'), O = path.join(ROOT, 'dist-web'), W = path.join(ROOT, 'web');
fs.rmSync(O, { recursive: true, force: true }); fs.mkdirSync(path.join(O, 'vendor'), { recursive: true });
const js = fs.readdirSync(path.join(A, 'js'), { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => f.split(path.sep).join('/')).sort();
for (const f of js) { fs.mkdirSync(path.dirname(path.join(O, 'js', f)), { recursive: true }); fs.copyFileSync(path.join(A, 'js', f), path.join(O, 'js', f)); }
fs.mkdirSync(path.join(O, 'css')); for (const f of ['theme.css', 'app.css']) fs.copyFileSync(path.join(A, 'css', f), path.join(O, 'css', f)); fs.copyFileSync(path.join(A, 'icon.png'), path.join(O, 'icon.png'));
/* every module at once, so the browser does not discover them one after the other */
const html = fs.readFileSync(path.join(W, 'index.html'), 'utf8'), mark = '<!-- modules -->'; if (!html.includes(mark)) throw new Error('no place for the modules in web/index.html');
fs.writeFileSync(path.join(O, 'index.html'), html.replace(mark, js.map((f) => `<link rel="modulepreload" href="js/${f}">`).join('\n')));
const b64 = (b) => b.toString('base64'), fonts = path.join(A, 'vendor/pdfjs/standard_fonts');
fs.writeFileSync(path.join(O, 'vendor/fonts.json'), JSON.stringify(Object.fromEntries(['FoxitSymbol.pfb', 'FoxitDingbats.pfb'].map((f) => [f, b64(fs.readFileSync(path.join(fonts, f)))])), null, 0));
fs.writeFileSync(path.join(O, 'vendor/eng.json'), JSON.stringify({ eng: b64(zlib.gunzipSync(fs.readFileSync(path.join(A, 'vendor/tesseract/eng.traineddata.gz')))) }));
fs.copyFileSync(path.join(W, 'THIRD-PARTY.txt'), path.join(O, 'vendor/THIRD-PARTY.txt'));
let n = 0, s = 0; for (const f of fs.readdirSync(O, { recursive: true }).map(String)) { const t = fs.statSync(path.join(O, f)); if (t.isFile()) { n++; s += t.size; } } console.log(`dist-web: ${n} files, ${(s / 1e6).toFixed(1)} MB`);
