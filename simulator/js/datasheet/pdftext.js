/* PDF text layer: turns a pdf.js page into positioned words in a top-left coordinate system (points).
   Shared by the app and by the Node test bench; it needs only a loaded pdf.js document. */

const PUA = new Map(Object.entries({
  '\uf057': 'Ω', '\uf077': 'ω', '\uf06d': 'µ', '\uf0b0': '°', '\uf0b1': '±', '\uf0a3': '≤', '\uf0b3': '≥', '\uf071': 'θ',
  '\uf0d7': '·', '\uf0b4': '×', '\uf044': 'Δ', '\uf02d': '−', '\uf020': ' ', '\uf0be': '—', '\uf070': 'π', '\uf0a5': '∞',
}));
/* one spelling for the characters that datasheets write in several ways */
export function cleanText(s) {
  let o = '';
  for (const c of s) o += PUA.get(c) ?? c;
  return o.replace(/[\u2010-\u2015\u2212\u00ad]/g, '-').replace(/\u03bc/g, 'µ').replace(/\u2126/g, 'Ω').replace(/[\u00a0\u2000-\u200b\u202f\u3000]/g, ' ')
    .replace(/\ufb01/g, 'fi').replace(/\ufb02/g, 'fl').replace(/\u2103/g, '°C').replace(/[\u00ba\u02da]/g, '°').replace(/[\u2264\u2a7d]/g, '≤').replace(/[\u2265\u2a7e]/g, '≥')
    .replace(/[\uff08]/g, '(').replace(/[\uff09]/g, ')').replace(/\uff0c/g, ',').replace(/\uff1d/g, '=').replace(/\u2026/g, '...');
}

/* words of one page: {s, x, y, w, h, b} with y at the baseline measured from the top edge */
export async function pageWords(page) {
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent({ disableCombineTextItems: false, includeMarkedContent: false });
  const out = [];
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;
    const m = mul(vp.transform, it.transform);
    const h = Math.hypot(m[2], m[3]) || Math.abs(m[3]) || 8;
    const rot = Math.abs(m[1]) > Math.abs(m[0]) * 0.2;
    if (rot) continue;                                            // chart axis titles and side notes
    const s = cleanText(it.str), w = Math.abs(it.width) || h * 0.5 * s.length;
    /* one text item can span several words or table columns: split at blanks, with positions from typical glyph widths */
    let tot = 0; const cum = [0];
    for (const c of s) { tot += glyphW(c); cum.push(tot); }
    const k = tot > 0 ? w / tot : 0, chars = [...s];
    for (let i = 0; i < chars.length;) {
      if (chars[i] === ' ') { i++; continue; }
      let j = i; while (j < chars.length && chars[j] !== ' ') j++;
      out.push({ s: chars.slice(i, j).join(''), x: m[4] + cum[i] * k, y: m[5], w: (cum[j] - cum[i]) * k, h });
      i = j;
    }
  }
  return { words: out, width: vp.width, height: vp.height };
}
function glyphW(c) {
  if (c === ' ') return 0.28;
  if ("ijl.,:;'|!I[]".includes(c)) return 0.27;
  if ('ftr()-/'.includes(c)) return 0.33;
  if ('mMW%@'.includes(c)) return 0.86;
  if (c >= '0' && c <= '9') return 0.556;
  if (c >= 'A' && c <= 'Z') return 0.69;
  return 0.54;
}
function mul(a, b) {
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}
