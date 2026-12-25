/* Helpers around the offline OCR engine: cleaning the page picture before recognition, and turning the
   recognised words into the same form as the PDF text layer. */

/* Whitens long straight runs (table rules, chart frames) in a grey picture, so they do not swallow digits. */
export function removeRules(px, W, H, dpi) {
  const dark = 150, hr = Math.round(dpi * 0.42), vr = Math.round(dpi * 0.19), out = new Uint8Array(px);
  for (let y = 0; y < H; y++) {
    let s = -1; const o = y * W;
    for (let x = 0; x <= W; x++) { const d = x < W && px[o + x] < dark; if (d) { if (s < 0) s = x; } else { if (s >= 0 && x - s >= hr) out.fill(255, o + s, o + x); s = -1; } }
  }
  for (let x = 0; x < W; x++) {
    let s = -1;
    for (let y = 0; y <= H; y++) { const d = y < H && px[y * W + x] < dark; if (d) { if (s < 0) s = y; } else { if (s >= 0 && y - s >= vr) for (let k = s; k < y; k++) out[k * W + x] = 255; s = -1; } }
  }
  return out;
}

/* Symbols that OCR misreads because their subscripts are tiny. Applied to words that stand before “=”. */
function fixWord(s) {
  let t = s.replace(/^[|[\]{}_~]+(?=.)/, '').replace(/[|\]{}_]+$/, '');
  if (!t) return '';
  t = t.replace(/^V(?:e|g|G|a|5|6|c|ig|s|q|&)[sS5](?==)/, 'VGS').replace(/^V(?:o|p|d|D|b|0|O|i|1)[sS5](?==)/, 'VDS').replace(/^V(?:pp|oo|op|po|dd|DD|0o|00|Dp|pD|bb|oD|Do)(?==)/, 'VDD')
    .replace(/=V(?:e|g|G|a|5|6|c|q)[sS5]\b/, '=VGS').replace(/^(?:I|l|\[|\/|1|\|)(?:p|o|D|b|0|,|5)(?==)/, 'ID').replace(/^(?:I|l|1)(?:F|f|r)(?==)/, 'IF').replace(/^R(?:g|G|c|e)(?:,?ext)?(?==)/, 'RG').replace(/^T(?:;|,|i|j|\||\))?(?==\d)/, 'Tj');
  t = t.replace(/^(\d+(?:\.\d+)?)[HpPuyM]A(?=[,;)]?$)/, '$1µA').replace(/^[HpPuy]A$/, 'µA').replace(/^m(?:Q|O|0|2|Ω|C2)$/, 'mΩ').replace(/^(?:Q|O|£2)$/, 'Ω').replace(/^(\d+(?:\.\d+)?)Q$/, '$1Ω');
  t = t.replace(/^(\d+)[oO](?=\.|$)/, '$10').replace(/^[oO](?=\.\d)/, '0').replace(/^[Il|](?=\d*\.?\d+$)/, '1').replace(/^[-—–_.]{1,3}$/, '-').replace(/^°C$/, '°C');
  return t;
}
/* connected dark shapes inside a word's box */
function shapes(px, W, H, bb) {
  const x0 = Math.max(0, bb.x0 - 2), x1 = Math.min(W, bb.x1 + 3), y0 = Math.max(0, bb.y0 - 2), y1 = Math.min(H, bb.y1 + 4), w = x1 - x0, h = y1 - y0;
  if (w < 6 || h < 6 || w * h > 90000) return [];
  const lab = new Int32Array(w * h), comps = [], stack = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (lab[y * w + x] || px[(y0 + y) * W + x0 + x] > 140) continue;
    const c = { a: x, b: x, t: y, d: y, n: 0 }; comps.push(c); stack.push(y * w + x); lab[y * w + x] = comps.length;
    while (stack.length) {
      const i = stack.pop(), cx = i % w, cy = (i - cx) / w; c.n++; if (cx < c.a) c.a = cx; if (cx > c.b) c.b = cx; if (cy < c.t) c.t = cy; if (cy > c.d) c.d = cy;
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + ax, ny = cy + ay; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const j = ny * w + nx; if (!lab[j] && px[(y0 + ny) * W + x0 + nx] <= 140) { lab[j] = comps.length; stack.push(j); } }
    }
  }
  return comps;
}
/* “11” is sometimes recognised as a single 1: count the upright strokes in the picture */
function ones(text, px, W, H, bb) {
  const c = shapes(px, W, H, bb), tall = Math.max(...c.map((q) => q.d - q.t + 1), 1), d = c.filter((q) => q.d - q.t + 1 > 0.62 * tall);
  return d.length > text.length && d.length <= 4 && d.every((q) => q.b - q.a + 1 < 0.62 * tall) && c.length === d.length ? '1'.repeat(d.length) : text;
}
/* Recognition often drops the small decimal point. This looks at the picture of a number: a small blob at the foot
   of the line between two digit shapes is a point, and goes back into the text. */
export function restorePoint(text, px, W, H, bb) {
  if (/^1+$/.test(text)) { const t = ones(text, px, W, H, bb); if (t !== text) return t; }
  if (!/^[±+-]?\d{2,}$/.test(text)) return text;
  const comps = shapes(px, W, H, bb);
  const tall = Math.max(...comps.map((c) => c.d - c.t + 1), 1), dig = comps.filter((c) => c.d - c.t + 1 > 0.62 * tall).sort((a, b) => a.a - b.a), foot = Math.max(...dig.map((c) => c.d));
  const dots = comps.filter((c) => { const ch = c.d - c.t + 1, cw = c.b - c.a + 1; return ch <= 0.3 * tall && cw <= 0.34 * tall && ch >= 2 && c.n >= 3 && c.t > foot - 0.42 * tall && c.a > dig[0].a && c.b < dig[dig.length - 1].b; });
  if (dots.length !== 1) return text;
  const digits = text.replace(/\D/g, ''), k = dig.filter((c) => c.a < dots[0].a).length;
  if (dig.length !== digits.length || k < 1 || k >= digits.length) return text;
  return text.replace(digits, digits.slice(0, k) + '.' + digits.slice(k));
}
/* Tesseract result (blocks) → words in PDF points; k is pixels per point */
export function ocrWords(data, k, img) {
  const out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) {
    const bl = l.baseline, dx = bl ? Math.max(1, bl.x1 - bl.x0) : 1;
    const hs = l.words.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, c) => a - c), lh = Math.max(5 * k, Math.min(hs[hs.length >> 1] * 1.25, 12 * k));
    for (const w of l.words) {
      let s = fixWord(w.text.trim()); if (img) s = restorePoint(s, img.px, img.W, img.H, w.bbox); if (!s || (w.confidence < 20 && !/\d/.test(s))) continue;
      const y = bl ? bl.y0 + (bl.y1 - bl.y0) * ((w.bbox.x0 - bl.x0) / dx) : w.bbox.y1;
      const base = Math.abs(y - w.bbox.y1) < 0.7 * lh ? y : w.bbox.y1;
      /* “VGS=0” and “V,” come as one word: keep them, but split a value that is glued to its unit */
      out.push({ s, x: w.bbox.x0 / k, y: base / k, w: (w.bbox.x1 - w.bbox.x0) / k, h: Math.min(lh / k, 9), c: Math.round(w.confidence) });
    }
  }
  return out;
}
