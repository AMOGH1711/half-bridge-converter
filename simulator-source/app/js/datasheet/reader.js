/* Opens a datasheet PDF inside the program and reads its parameters. No outside service sees it: the text layer is read
   directly; if it is missing or scrambled, the pages are drawn and read by a text recognition that runs here as well. */
import { pageWords } from './pdftext.js';
import { extractParams } from './extract.js';
import { removeRules, ocrWords } from './ocrfix.js';
import { identify } from './identify.js';
import { PSPEC, CSPEC, uid, cleanDevice } from '../engine/device.js';
import { desktop } from '../core/platform.js';

const V = 'vendor/', DPI = 300;
const loaded = new Map();
function script(src, hash) { if (!loaded.has(src)) loaded.set(src, new Promise((res, rej) => { const s = document.createElement('script'); if (hash) { s.integrity = hash; s.crossOrigin = 'anonymous'; } s.src = src; s.onload = res; s.onerror = () => { loaded.delete(src); rej(new Error('A part of the program could not be loaded: ' + src)); }; document.head.appendChild(s); })); return loaded.get(src); }

/* Web page only. The two libraries come from a public script host, in exactly the versions of the desktop program: the first
   host that answers is used and the browser checks the file against its hash. Fonts and recognition data lie beside the page as
   JSON with base64 values (made by scripts/web.mjs). All of it is fetched when a PDF needs it, not before. */
const HOSTS = ['https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/'], LIB = {
  pdf: ['pdfjs-dist@3.11.174/build/pdf.min.js', 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e'], pdfWorker: ['pdfjs-dist@3.11.174/build/pdf.worker.min.js'],
  ocr: ['tesseract.js@7.0.0/dist/tesseract.min.js', 'sha384-2BQ3U3OdKOb0Uczxqr41I9UvZkzr4V9Hv8uSzMMZAlmhsFClvdZX5wi5fDCzG+tM'], ocrWorker: ['tesseract.js@7.0.0/dist/worker.min.js'], ocrCore: ['tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js'] };
class NotLoaded extends Error {}
async function lib(k) { for (const h of HOSTS) try { await script(h + LIB[k][0], LIB[k][1]); return; } catch (e) { /* the next host */ } throw new NotLoaded(`The ${k === 'pdf' ? 'PDF reader' : 'text recognition'} could not be loaded from the internet. Check the connection, then import the datasheet again.`); }
/* a worker has to start from this page's own address, so it is a line of code that fetches the library */
const workerUrl = (k, first = '') => URL.createObjectURL(new Blob([`${first} let ok = false; for (const h of ${JSON.stringify(HOSTS)}) if (!ok) try { importScripts(h + ${JSON.stringify(LIB[k][0])}); ok = true; } catch (e) { console.warn(e.message); }`], { type: 'text/javascript' }));
const packs = new Map(), bytesOf = (b64) => { const t = atob(b64), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; };
function pack(name) { if (!packs.has(name)) packs.set(name, fetch(V + name).then((r) => { if (!r.ok) throw new NotLoaded('A part of the page could not be loaded: ' + name); return r.json(); }).catch((e) => { packs.delete(name); throw e; })); return packs.get(name); }
class PackedFonts { async fetch({ filename }) { const p = await pack('fonts.json'); if (!p[filename]) throw new Error('not included: ' + filename); return bytesOf(p[filename]); } }
class NoCMaps { async fetch({ name }) { throw new Error('not included: ' + name); } }     // character maps for Asian fonts; none of 1,995 tested datasheets needs one

let pdfWorker = '';
export async function openPdf(bytes) {
  await (desktop ? script(V + 'pdfjs/pdf.min.js') : lib('pdf')); const L = window.pdfjsLib; if (desktop) L.GlobalWorkerOptions.workerSrc = V + 'pdfjs/pdf.worker.min.js'; else if (!pdfWorker) L.GlobalWorkerOptions.workerSrc = pdfWorker = workerUrl('pdfWorker');
  const base = new URL(V + 'pdfjs/', location.href).href;
  const from = desktop ? { cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/' } : { cMapUrl: base, cMapPacked: true, standardFontDataUrl: base, CMapReaderFactory: NoCMaps, StandardFontDataFactory: PackedFonts, useWorkerFetch: false };
  return L.getDocument({ data: bytes.slice(), isEvalSupported: false, ...from, useSystemFonts: true, verbosity: 0 }).promise;
}
/* draws one page; k is pixels per PDF point */
export async function drawPage(pdf, n, k, canvas) {
  const page = await pdf.getPage(n), vp = page.getViewport({ scale: k }), c = canvas || document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext('2d', { willReadFrequently: !canvas }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await page.render({ canvasContext: g, viewport: vp }).promise; return c;
}

/* ---------- OCR ---------- */
let ocr = null, langUrl = '';
async function ocrWorker() {
  if (!ocr) ocr = (async () => {
    const o = { workerBlobURL: false, cacheMethod: 'none', errorHandler: () => {} }; let w = null;
    if (desktop) { await script(V + 'tesseract/tesseract.min.js'); const base = new URL(V + 'tesseract/', location.href).href; w = await window.Tesseract.createWorker('eng', 1, { ...o, workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.replace(/\/$/, ''), gzip: true }); } else {
      /* the library asks for its language file by address: the worker answers with the data that came as JSON */
      await Promise.all([lib('ocr'), langUrl || pack('eng.json').then((d) => { langUrl = URL.createObjectURL(new Blob([bytesOf(d.eng)])); packs.delete('eng.json'); })]); let err = null;
      const url = workerUrl('ocrWorker', `const get = self.fetch.bind(self); self.fetch = (u, o) => get(String(u).endsWith('/eng.traineddata') ? ${JSON.stringify(langUrl)} : u, o);`), langPath = new URL(V, location.href).href;
      for (const h of HOSTS) if (!w) try { w = await window.Tesseract.createWorker('eng', 1, { ...o, workerPath: url, corePath: h + LIB.ocrCore[0], langPath, gzip: false }); } catch (e) { err = e; } if (!w) { console.error(err); throw new NotLoaded('The text recognition could not be loaded from the internet. Check the connection, then import the datasheet again.'); }
    }
    await w.setParameters({ tessedit_pageseg_mode: '4', preserve_interword_spaces: '1', user_defined_dpi: String(DPI) }); return w;
  })().catch((e) => { ocr = null; throw e; });
  return ocr;
}
export async function endOcr() { if (!ocr) return; const p = ocr; ocr = null; try { (await p).terminate(); } catch (e) { /* already gone */ } }
export async function ocrPage(pdf, n) {
  const k = DPI / 72, c = await drawPage(pdf, n, k), W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data, g = new Uint8Array(W * H);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  c.width = c.height = 1; const px = removeRules(g, W, H, DPI), blob = new Blob([`P5\n${W} ${H}\n255\n`, px]), w = await ocrWorker();
  const r = await w.recognize(blob, {}, { text: false, blocks: true }); return { words: ocrWords(r.data, k, { px, W, H }), width: W / k, height: H / k };
}

/* ---------- reading ---------- */
const CORE = ['vds', 'rds', 'vth'], KEYS = Object.keys(PSPEC);
const coreMissing = (x) => CORE.filter((k) => !x.params[k]).length + (x.params.qg || x.params.ciss ? 0 : 1);
const count = (x) => KEYS.filter((k) => x.params[k]).length;
/* the tables of a readable datasheet contain these words many times */
const looksReadable = (pages) => (pages.map((p) => p.words.map((w) => w.s).join(' ')).join(' ').match(/threshold|resistance|capacitance|recovery|breakdown|delay|charge/gi) || []).length >= 6;

export async function readDatasheet(bytes, fileName, { onStep = () => {}, ocrMode = 'auto', cancelled = () => false } = {}) {
  onStep('Opening the PDF…'); let pdf;
  try { pdf = await openPdf(bytes); } catch (e) { if (e instanceof NotLoaded) throw e; const pw = e && e.name === 'PasswordException'; throw new Error(pw ? 'This PDF is protected with a password. Save an unprotected copy and import that.' : 'This file could not be opened as a PDF.'); }
  let info = {}; try { info = (await pdf.getMetadata()).info || {}; } catch (e) { /* no metadata */ }
  const N = Math.min(pdf.numPages, 24), pages = []; let used = 'text';
  for (let n = 1; n <= N; n++) { if (cancelled()) return null; onStep(`Reading page ${n} of ${N}…`, n / N * (ocrMode === 'force' ? 0.1 : 1)); pages.push(await pageWords(await pdf.getPage(n))); }
  let sic = identify(pages, info, fileName).tech === 'sic', ex = extractParams(pages, { sic }), id = identify(pages, info, fileName);
  if (ocrMode === 'force' || (ocrMode === 'auto' && (coreMissing(ex) >= 2 || !looksReadable(pages)))) {
    const M = Math.min(pdf.numPages, 7), op = []; let best = null, quiet = 0; if (!desktop) { onStep('This PDF needs text recognition. Loading it, about 10 MB…', 0); await ocrWorker(); }
    for (let n = 1; n <= M; n++) {
      if (cancelled()) return null; onStep(`The text of this PDF is ${pages.some((p) => p.words.length > 40) ? 'scrambled' : 'a picture'}. Recognising page ${n} of up to ${M}…`, (n - 0.5) / M);
      op.push(await ocrPage(pdf, n)); const t = extractParams(op, { sic, ocr: true }), more = !best || count(t) > count(best); best = t; quiet = more ? 0 : quiet + 1; if (n >= 3 && quiet >= 1 && coreMissing(best) === 0) break;
    }
    const oid = identify(op, info, fileName); sic = oid.tech === 'sic';
    if (best && count(best) > count(ex)) {
      /* values from readable text stay; OCR fills the rest */
      const keep = looksReadable(pages) ? ex.params : {}; ex = { params: { ...mark(best.params), ...keep }, conds: { ...best.conds, ...(looksReadable(pages) ? ex.conds : {}) } }; used = Object.keys(keep).length ? 'both' : 'ocr'; id = oid.pn ? { ...oid } : { ...id, tech: oid.tech };
    }
  }
  return { pdf, ident: id, ex, used, pages: pdf.numPages, words: pages };
}
const mark = (p) => Object.fromEntries(Object.entries(p).map(([k, e]) => [k, { ...e, ocr: true }]));

/* what the reader found → a device record, still a draft */
export function toRecord(r, fileName, dsId) {
  const { ident, ex } = r, d = { v: 2, id: uid(), pn: ident.pn || fileName.replace(/\.pdf$/i, '').slice(0, 40), mfr: ident.mfr, fam: ident.fam, tech: ident.tech, pkg: ident.pkg, rev: ident.rev, via: 'datasheet', ready: false, p: {}, c: {}, accept: {}, srcs: [{ t: fileName, u: '' }], warn: [], ds: { id: dsId || '', name: fileName, pages: r.pages } };
  for (const k of KEYS) { const e = ex.params[k]; if (!e) continue; const o = { src: e.ocr ? 'ocr' : 'ds', cond: e.cond || '', page: e.page, y: e.y, h: e.h, words: e.words, label: e.label, conf: e.conf }; for (const s of ['min', 'typ', 'max']) if (e[s] !== undefined) o[s] = e[s]; if (e.multi) o.multi = true; d.p[k] = o; }
  for (const k in CSPEC) { const c = ex.conds[k]; if (c && Number.isFinite(c.v)) d.c[k] = { v: c.v, src: r.used === 'ocr' ? 'ocr' : 'ds' }; }
  if (ident.polarity === 'p') d.warn.push('This looks like a P-channel MOSFET. The half-bridge needs N-channel parts, so the model would not be valid.');
  if (ident.polarity === 'depletion') d.warn.push('This looks like a depletion-mode MOSFET, which conducts at VGS = 0. The model covers enhancement-mode parts only.');
  if (!ident.isMosfet && Object.keys(d.p).length < 6) d.warn.push('This document does not look like a MOSFET datasheet.');
  if (r.used !== 'text') d.warn.push('Some values were read from a picture of the page by text recognition (OCR). Compare each one with the datasheet; a digit or a decimal point can be missed.');
  return cleanDevice(d);
}
