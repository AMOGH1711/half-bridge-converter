/* Reads MOSFET parameters out of the positioned words of a datasheet (see pdftext.js). No network and no AI:
   it finds the Min/Typ/Max tables from their headers, pairs every value row with its label, and reads the unit
   and the test conditions from the same row. Every value keeps its page and position, so the user can check it. */

const N = (s) => s.replace(/\s+/g, ' ').trim();
const lc = (s) => N(s).toLowerCase();

/* ---------------- units ---------------- */
const UNITS = {
  V: [[/^m\s*v$/i, 1e-3], [/^k\s*v$/i, 1e3], [/^v(dc|olts?)?$/i, 1]],
  A: [[/^µ\s*a$/i, 1e-6], [/^n\s*a$/i, 1e-9], [/^m\s*a$/, 1e-3], [/^k\s*a$/i, 1e3], [/^a(dc|mps?|mperes?)?$/i, 1]],
  R: [[/^m\s*(Ω|ω|ohms?|w|[^a-uvyz0-9/]|x|)$/i, 1], [/^µ\s*(Ω|ohms?)$/i, 1e-3], [/^(Ω|ω|ohms?|w|Ù|q|:)$/i, 1e3], [/^k\s*(Ω|ohms?)$/i, 1e6]],
  C: [[/^p\s*f$/i, 1], [/^n\s*f$/i, 1e3], [/^[µu]\s*f$/i, 1e6]],
  Q: [[/^n\s*c$/i, 1], [/^p\s*c$/i, 1e-3], [/^[µu]\s*c$/i, 1e3]],
  T: [[/^n\s*s(ec)?$/i, 1], [/^[µu]\s*s(ec)?$/i, 1e3], [/^p\s*s$/i, 1e-3]],
  E: [[/^[µu]\s*j$/i, 1], [/^m\s*j$/i, 1e3], [/^n\s*j$/i, 1e-3]],
  S: [[/^(s|mhos?|Ʊ|℧|siemens)$/i, 1], [/^ms$/i, 1e-3]],
  K: [[/^(°\s*)?(c|k)\s*\/\s*w$/i, 1], [/^°?\/w$/i, 1]],
  D: [[/^(°\s*c|c|°|k)$/i, 1]],
  P: [[/^w(atts?)?$/i, 1], [/^m\s*w$/i, 1e-3], [/^k\s*w$/i, 1e3]],
};
const unitScale = (fam, s) => { let t = s.replace(/[\s.()]/g, ''); if (OCR && fam === 'R' && /^[mM].{0,2}$/.test(t) && !/[vVaA]/.test(t)) t = 'mΩ'; if (OCR && fam === 'Q' && /^[nrm][CcGO]$/.test(t)) t = 'nC'; if (OCR && fam === 'C' && /^[pP][FfPE]$/.test(t)) t = 'pF'; if (OCR && fam === 'T' && /^[nr][sS5]$/.test(t)) t = 'ns'; for (const [re, k] of UNITS[fam] || []) if (re.test(t)) return k; return undefined; };

/* ---------------- parameters ----------------
   sym: symbol patterns, tested on the label with blanks removed; name: description patterns, tested on the label text.
   not: labels that look similar but mean something else. lo/hi: plausible range in the unit used here. */
export const FIELDS = {
  vds: { fam: 'V', lo: 5, hi: 5000, sym: /(b?v\(?br\)?\)?\(?dss\)?|bvds|\(br\)dss|^vds(s)?(?![a-z(])|^vdss|^bvdss)/i, name: /drain[\s-]*(to[\s-]*)?source\s*(breakdown\s*)?voltage|breakdown\s*voltage/i, not: /temp|coeff|Δ|∆|\/tj|leakage|forward|diode|avalanche|pulse|spike|transient|r\s*gs|gate/i },
  vgsMax: { fam: 'V', lo: 4, hi: 40, sym: /^v\(?gs\)?s?m?(?![a-z(])|^vgs(s)?$/i, name: /gate[\s-]*(to[\s-]*)?source\s*voltage/i, not: /thres|\(th\)|th\b|leak|plateau|miller|pulse|transient|dynamic|recommend|operat|tail|on.?state/i, abs: true },
  id: { fam: 'A', lo: 0.05, hi: 2000, sym: /^i\(?d\)?(?![a-z(,])|^id(25|100|\(?dc\)?)|^i\(?d/i, name: /(continuous|direct|dc)\s*(drain|\(?dc\)?)?\s*(drain)?\s*current|drain\s*current/i, not: /leak|zero|idss|cut.?off|pulse|peak|idm|idp|on.?state|source\s*current|diode|avalanch|i\(?as|iar|body|reverse|lead|terminal/i, abs: true },
  idPulse: { fam: 'A', lo: 0.2, hi: 6000, sym: /^i\(?d\)?[,(]?\s*(m|p|pulse|puls)\b|^idm|^idp/i, name: /puls\w*\s*drain\s*current|drain\s*current[\s,(-]*(puls|peak)|peak\s*drain\s*current|drain\s*current.*pulse/i, not: /source|diode|avalanch/i, abs: true },
  ptot: { fam: 'P', lo: 0.05, hi: 5000, sym: /^p\(?(d|tot|dm)\)?/i, name: /power\s*dissipation|total\s*(power\s*)?dissipation/i, not: /derat|pulse|above/i, abs: true },
  tjMax: { fam: 'D', lo: 100, hi: 250, sym: /^t(j|ch|vj|jm)/i, name: /(junction|channel)\s*(and\s*storage\s*)?temp|operating.*(junction|temperature)/i, not: /solder|lead\s|resist|coeff/i, abs: true },
  rthjc: { fam: 'K', lo: 0.02, hi: 60, sym: /^(r|z)?\(?(θ|th|q|ɵ|�)?\)?\(?j-?(c|mb|case)\b|r\(?(θ|th|q)\)?\(?(j|ch)-?(c|mb)|^rth\(?ch-c/i, name: /(junction|channel)\s*(-|to|–)*[\s-]*(case|mounting\s*base)|junction\s*-?\s*case/i, not: /amb|sink|top|pcb|board|lead|solder/i, abs: true },
  rthja: { fam: 'K', lo: 5, hi: 700, sym: /r\(?(θ|th|q)\)?\(?(j|ch)-?(a|amb)/i, name: /(junction|channel)[\s-]*(to)?[\s-]*(ambient|air)/i, not: /case/i, abs: true },
  vth: { fam: 'V', lo: 0.2, hi: 8, sym: /v\(?gs\)?\(?th\)?|v\(?gs\(?th|^vth|^vt$|^vgst|v\(?to\)?/i, name: /gate\s*(to\s*source\s*|-\s*source\s*|source\s*)?threshold\s*voltage|threshold\s*voltage/i, not: /temp|coeff|Δ|∆|\/t|match|leak/i },
  rds: { fam: 'R', lo: 0.1, hi: 60000, sym: /r\(?ds\)?\(?(on|ds)|rds\(?on|rdson|r\(?ds/i, name: /drain[\s-]*(to[\s-]*)?source\s*(on|resist)|on[\s-]*(state\s*)?resistance|on[\s-]*resistance/i, not: /temp.*coeff|normali[sz]|package|Δ|∆|matching/i },
  gfs: { fam: 'S', lo: 0.05, hi: 3000, sym: /^\|?g\(?(fs|m)\)?|^\|?y\(?fs/i, name: /trans\s*-?\s*(conductance|admittance)|transfer\s*admittance/i, not: /^$/ },
  rg: { fam: 'R', lo: 5, hi: 60000, sym: /^r\(?g\)?(\(?int\)?)?(?![a-z(,])|^rg\(?int|^rgi\b|^rg$/i, name: /(gate|gate\s*input|internal\s*gate|intrinsic\s*gate|series\s*gate)\s*(input\s*|series\s*)?resistance|gate\s*equivalent/i, not: /gate[\s-]*to|therm|ext|gs\b/i },
  ciss: { fam: 'C', lo: 5, hi: 2e5, sym: /^c\(?iss/i, name: /input\s*capacitance/i, not: /^$/ },
  coss: { fam: 'C', lo: 1, hi: 1e5, sym: /^c\(?oss\)?(?!.*(eff|tr|er|eq))/i, name: /^output\s*capacitance|\boutput\s*capacitance/i, not: /effective|equivalent|related|\(er\)|\(tr\)|eff/i },
  crss: { fam: 'C', lo: 0.05, hi: 2e4, sym: /^c\(?rss/i, name: /reverse\s*transfer\s*capacitance|transfer\s*capacitance|feedback\s*cap/i, not: /^$/ },
  coTr: { fam: 'C', lo: 1, hi: 1e6, sym: /c\(?o(ss)?[,\s]*\(?(tr|eff\.?\(?tr)|coss\s*eq/i, name: /(time[\s-]*related|equivalent)/i, not: /energy/i },
  coEr: { fam: 'C', lo: 1, hi: 1e6, sym: /c\(?o(ss)?[,\s]*\(?(er|eff\.?\(?er)/i, name: /energy[\s-]*related/i, not: /time/i },
  qoss: { fam: 'Q', lo: 0.5, hi: 5000, sym: /^q\(?oss/i, name: /output\s*(capacitance\s*)?charge/i, not: /^$/ },
  eoss: { fam: 'E', lo: 0.01, hi: 1e4, sym: /^e\(?oss/i, name: /(stored\s*energy|coss\s*stored)/i, not: /^$/ },
  qg: { fam: 'Q', lo: 0.3, hi: 5000, sym: /^q\(?g\)?(?![sdhrp])(\(?(on|tot|total|10v?|10|15|18)\)?)?/i, name: /total\s*gate\s*charge|gate\s*charge\s*,?\s*total|^gate\s*charge$/i, not: /thres|\(th\)|sync|source|drain|miller|plateau|switch|over\s*drive|sync|4\.5\s*v\)|at\s*5\s*v|\(5\)/i },
  qgs: { fam: 'Q', lo: 0.05, hi: 2000, sym: /^q\(?gs\)?(?!\(?(th|1|2|d))/i, name: /gate[\s-]*(to[\s-]*)?source\s*(gate\s*)?charge/i, not: /thres|pre|post|plateau|\(th|gs1|gs2/i },
  qgd: { fam: 'Q', lo: 0.03, hi: 2000, sym: /^q\(?gd/i, name: /gate[\s-]*(to[\s-]*)?drain\s*("?miller"?\s*)?\(?("?miller"?\)?)?\s*charge|miller\s*charge/i, not: /^$/ },
  qgth: { fam: 'Q', lo: 0.03, hi: 1000, sym: /^q\(?g?s?\)?\(?(th|1)|^qg\(th|^qgs1|^qgs\(th/i, name: /charge\s*at\s*(v?th|thresh)|threshold\s*gate|pre-?\s*v?\(?th|gate\s*charge\s*at\s*thres|gate\s*to\s*source\s*charge\s*pre/i, not: /post/i },
  qsw: { fam: 'Q', lo: 0.05, hi: 1500, sym: /^q\(?sw/i, name: /switch(ing)?\s*charge/i, not: /^$/ },
  vpl: { fam: 'V', lo: 1, hi: 15, sym: /^v\(?(plateau|gp|pl|gs\(?pl|gs\(?mil|miller)/i, name: /plateau/i, not: /charge|gate\s*to\s*source\s*charge|q\(?gs|threshold\s*to|width/i },
  tdon: { fam: 'T', lo: 0.3, hi: 5000, sym: /^t\(?d\(?on|^td\(?on|^ton\(?d/i, name: /turn[\s-]*on\s*delay/i, not: /^$/ },
  tr: { fam: 'T', lo: 0.3, hi: 5000, sym: /^t\(?r\)?(?![ra-z(])/i, name: /rise\s*time/i, not: /recover|reverse/i },
  tdoff: { fam: 'T', lo: 0.3, hi: 9000, sym: /^t\(?d\(?off|^td\(?off|^toff\(?d/i, name: /turn[\s-]*off\s*delay/i, not: /^$/ },
  tf: { fam: 'T', lo: 0.3, hi: 5000, sym: /^t\(?f\)?(?![ra-z(])/i, name: /fall\s*time/i, not: /recover|reverse/i },
  eon: { fam: 'E', lo: 0.1, hi: 1e5, sym: /^e\(?on/i, name: /turn[\s-]*on\s*(switching\s*)?(energy|loss)/i, not: /^$/ },
  eoff: { fam: 'E', lo: 0.1, hi: 1e5, sym: /^e\(?off/i, name: /turn[\s-]*off\s*(switching\s*)?(energy|loss)/i, not: /^$/ },
  vsd: { fam: 'V', lo: 0.2, hi: 7, sym: /^v\(?(sd|fsd|dsf|f)\)?/i, name: /(diode|source[\s-]*(to[\s-]*)?drain)\s*(diode\s*)?(forward\s*)?(on[\s-]*)?voltage|forward\s*(on\s*)?voltage/i, not: /breakdown/i, abs: true },
  trr: { fam: 'T', lo: 1, hi: 5000, sym: /^t\(?rr/i, name: /reverse\s*recovery\s*time|recovery\s*time/i, not: /fall|rise|forward/i },
  qrr: { fam: 'Q', lo: 0.5, hi: 1e5, sym: /^q\(?rr|^qrm/i, name: /recover(y|ed)\s*charge/i, not: /^$/ },
  irrm: { fam: 'A', lo: 0.2, hi: 1000, sym: /^i\(?(rrm|rm|rr)/i, name: /peak\s*reverse\s*recovery\s*current|reverse\s*recovery\s*current/i, not: /^$/ },
};
const ORDER = ['qgth', 'qsw', 'qgd', 'qgs', 'qoss', 'qrr', 'qg', 'vpl', 'coTr', 'coEr', 'eoss', 'ciss', 'crss', 'coss', 'tdon', 'tdoff', 'trr', 'tr', 'tf', 'eon', 'eoff', 'irrm', 'vth', 'vsd', 'rds', 'rg', 'gfs', 'idPulse', 'id', 'vgsMax', 'vds', 'ptot', 'rthjc', 'rthja', 'tjMax'];

/* ---------------- lines ---------------- */
/* Lines of words, with subscripts and superscripts attached to the line they belong to. */
export function buildLines(words) {
  if (!words.length) return [];
  const hs = words.map((w) => w.h).sort((a, b) => a - b), med = hs[hs.length >> 1];
  const lines = [], small = [];
  const sorted = [...words].sort((a, b) => a.y - b.y || a.x - b.x);
  /* a word printed four times on top of itself (fake bold) counts once */
  const seen = new Map(), uniq = sorted.filter((w) => { const k = `${w.s}|${Math.round(w.y / 2)}|${Math.round(w.x / 3)}`; if (seen.has(k)) return false; seen.set(k, 1); return true; });
  const isSub = (w, i) => {
    for (let k = i - 1; k >= 0 && w.y - uniq[k].y < 0.9 * med; k--) { const b = uniq[k], dy = w.y - b.y; if (b.h > 1.1 * w.h && dy > 0.06 * b.h && dy < 0.8 * b.h && w.x - (b.x + b.w) < 2 && w.x - (b.x + b.w) > -0.35 * b.h) return true; }
    return false;
  };
  for (let wi = 0; wi < uniq.length; wi++) {
    const w = uniq[wi];
    if (w.h < 0.8 * med || isSub(w, wi)) { small.push(w); continue; }
    let L = null;
    for (let i = lines.length - 1; i >= 0 && i > lines.length - 6; i--) if (Math.abs(lines[i].y - w.y) <= Math.min(3, 0.33 * w.h)) { L = lines[i]; break; }
    if (!L) { L = { y: w.y, h: w.h, words: [] }; lines.push(L); }
    L.words.push(w);
  }
  const rest = [];
  for (const w of small) {
    let best = null, bd = 1e9;
    for (const L of lines) {
      const dy = w.y - L.y; if (dy < -0.75 * med || dy > 0.6 * med) continue;
      for (const b of L.words) { const gap = Math.min(Math.abs(w.x - (b.x + b.w)), Math.abs(b.x - (w.x + w.w))); const d = gap + Math.abs(dy) * 0.4; if (gap < 0.45 * med + 1.2 && d < bd) { bd = d; best = L; } }
    }
    if (best) best.words.push({ ...w, sub: true }); else rest.push(w);
  }
  /* chains of subscripts, and small print that is a line of its own */
  for (const w of rest) {
    let L = lines.find((q) => Math.abs(q.y - w.y) <= 0.5 * med && q.words.some((b) => b.sub && Math.min(Math.abs(w.x - (b.x + b.w)), Math.abs(b.x - (w.x + w.w))) < 3));
    if (!L) L = lines.find((q) => q.tiny && Math.abs(q.y - w.y) <= 1.5);
    if (!L) { L = { y: w.y, h: w.h, words: [], tiny: true }; lines.push(L); }
    L.words.push(w);
  }
  for (const L of lines) L.words.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => a.y - b.y);
}
function joinWords(ws) {
  let s = '';
  ws.forEach((w, i) => { if (i) { const p = ws[i - 1], gap = w.x - (p.x + p.w); s += gap < 0.13 * Math.max(w.h, p.h) || (w.sub && gap < 0.3 * p.h) ? '' : ' '; } s += w.s; });
  return N(s);
}

/* ---------------- numbers ---------------- */
const NUM = /[±+-]?\s*\d{1,3}(?:[ ,]\d{3})+(?:\.\d+)?(?![\d])|[±+-]?\s*(?:\d+\.\d+|\d+,\d{1,2}(?!\d)|\d+|\.\d+)/;
export function parseNum(s) {
  let t = s.replace(/[<>≤≥~*]/g, '').replace(/\bto\b/gi, '...').trim();
  t = t.replace(/^\(|\)$/g, '');
  if (!/\d/.test(t)) return undefined;
  const m = NUM.exec(t); if (!m) return undefined;
  let q = m[0].replace(/\s/g, '');
  const pm = q.startsWith('±'); q = q.replace('±', '');
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(q)) q = q.replace(/,/g, '');
  else q = q.replace(/,(\d{1,2})$/, '.$1').replace(/,/g, '');
  const v = parseFloat(q);
  return Number.isFinite(v) ? { v, pm, rest: t.slice(m.index + m[0].length).trim() } : undefined;
}
const isNumWord = (s) => /^[<>≤≥~]?[±+-]?\d[\d.,]*(\*+|\(\d\)|\d\))?$|^[±]$|^[+-]$|^\.\d+$/.test(s);

/* ---------------- tables ---------------- */
const HK = { min: /^(min|minimum|min\.)$/i, typ: /^(typ|typical|typ\.|nom|nom\.)$/i, max: /^(max|maximum|max\.)$/i };
const cen = (w) => w.x + w.w / 2;
function findHeaders(lines) {
  const H = [];
  lines.forEach((L, i) => {
    const ws = L.words.map((w) => ({ w, t: w.s.replace(/[^A-Za-z.]/g, '') }));
    const cells = [];
    for (const { w, t } of ws) for (const k of ['min', 'typ', 'max']) if (HK[k].test(t)) cells.push({ k, x: cen(w), w });
    if (!cells.length) return;
    /* one set per min..max run */
    let set = {}, last = -1; const sets = []; const ord = { min: 0, typ: 1, max: 2 };
    for (const c of cells) { if (ord[c.k] <= last) { sets.push(set); set = {}; } set[c.k] = c; last = ord[c.k]; }
    sets.push(set);
    for (const s of sets) {
      const n = Object.keys(s).length; if (n < 2) continue;
      const xs = Object.values(s).map((c) => c.x), span = Math.max(...xs) - Math.min(...xs); if (span < 14 || span > 260) continue;
      H.push({ kind: 'mtm', y: L.y, line: i, cols: Object.fromEntries(Object.entries(s).map(([k, c]) => [k, c.x])), cells: s });
    }
  });
  /* the unit header can sit on another line of a two- or three-line header */
  for (const h of H) {
    const xmax = Math.max(...Object.values(h.cols)); let u = null;
    for (const L of lines) if (Math.abs(L.y - h.y) < 26) for (const w of L.words) if (/^units?\.?$/i.test(w.s) && w.x > Math.min(...Object.values(h.cols)) - 5 && (!u || Math.abs(L.y - h.y) < u.d)) u = { x: cen(w), d: Math.abs(L.y - h.y) };
    h.unit = u ? u.x : undefined; h.xmax = xmax;
  }
  /* single-value tables: ratings and thermal data */
  lines.forEach((L, i) => {
    if (H.some((h) => Math.abs(h.y - L.y) < 4)) return;
    const uw = L.words.find((w) => /^units?\.?$/i.test(w.s)); const pw = L.words.find((w) => /^(symbol|parameters?|characteristics?|rating|item)\.?$/i.test(w.s));
    if (!uw) {
      const mr = L.words.filter((w) => /^(maximum|ratings?)$/i.test(w.s)); if (!pw || !mr.length || cen(mr[0]) < pw.x + 60) return;
      const a = mr[0].x, b = mr[mr.length - 1].x + mr[mr.length - 1].w; H.push({ kind: 'one', y: L.y, line: i, cols: { val: (a + b) / 2 }, unit: b + 18, xmax: (a + b) / 2, wide: true }); return;
    }
    const vw = L.words.filter((w) => w !== uw && cen(w) < uw.x && /^(values?|limits?|ratings?|max\.?|maximum|min\.?|typ\.?)$/i.test(w.s)).pop();
    const left = L.words.filter((w) => w !== uw && cen(w) < uw.x);
    const v = vw || (pw && left.length > 1 ? left[left.length - 1] : null);
    if (!v || !(pw || vw) || v === pw) return;
    H.push({ kind: 'one', y: L.y, line: i, cols: { val: cen(v) }, unit: cen(uw), xmax: cen(v), max: /^max/i.test(v.s) });
  });
  H.sort((a, b) => a.y - b.y);
  /* column zones */
  const prevRight = (ls, h, x) => { let r = -1e9; const L = ls[h.line]; for (const w of L.words) { const e = w.x + w.w; if (cen(w) < x - 6 && e < x && !/^(values?|limits?|ratings?|max\.?|min\.?)$/i.test(w.s) && e > r) r = e; } return r; };
  for (const h of H) {
    if (h.kind === 'one') { const half = Math.min(60, Math.max(18, (h.unit - h.cols.val) * 0.62)); const pr = prevRight(lines, h, h.cols.val); h.z = { val: h.wide ? [h.cols.val - 42, h.unit - 4] : [Math.max(h.cols.val - Math.max(half, 42), pr + 1), h.cols.val + half] }; h.left = h.z.val[0]; h.right = h.z.val[1]; continue; }
    const ks = ['min', 'typ', 'max'].filter((k) => h.cols[k] !== undefined), xs = ks.map((k) => h.cols[k]);
    const sp = xs.length > 1 ? (xs[xs.length - 1] - xs[0]) / (xs.length - 1) : 30;
    h.z = {}; ks.forEach((k, j) => { const a = j ? (xs[j - 1] + xs[j]) / 2 : xs[j] - Math.min(0.55 * sp, 30), b = j < ks.length - 1 ? (xs[j] + xs[j + 1]) / 2 : Math.min(xs[j] + Math.min(0.6 * sp, 32), h.unit > xs[j] ? (xs[j] * 0.45 + h.unit * 0.55) : Infinity); h.z[k] = [a, b]; });
    h.left = h.z[ks[0]][0]; h.right = h.z[ks[ks.length - 1]][1]; h.sp = sp;
  }
  return H;
}

/* a condition starts at a quantity followed by = or a comparison */
const COND = /(?:^|[\s,;(|])((?:[VITRLfCdDt]|di|dI)\s*(?:\(?[A-Za-z]{0,9}\)?(?:[,.]?\s?[a-z]{0,4})?)?\s*(?:\/\s*d[tT])?\s*(?:=|≤|≥|<|>|@))/;
function splitLabel(s) {
  if (/^[IP]\s*\(?(D|TOT)\)?\s*@/i.test(s)) return { label: s, cond: s };     // “ID @ TC = 25 °C  Continuous drain current”
  const m = COND.exec(s);
  if (!m) return { label: s, cond: '' };
  const i = m.index + m[0].indexOf(m[1]);
  return { label: N(s.slice(0, i)), cond: N(s.slice(i)) };
}
const labelKey = (label) => {
  const t = N(label.replace(/\b\d\)|\(\d\)|\(note\s*\d+\)|note\s*\d+/gi, ' ').replace(/[•*†‡]/g, ' '));
  if (t.length < 2) return null;
  const joined = t.replace(/\s+/g, '');
  /* the symbol can come first or last: test each word group */
  const toks = t.split(' '), cands = new Set([joined]);
  for (let i = 0; i < toks.length; i++) cands.add(toks.slice(i, i + 3).join(''));
  cands.add(toks[0]); cands.add(toks.slice(0, 2).join('')); cands.add(toks[toks.length - 1]); cands.add(toks.slice(-2).join(''));
  if (/gate-?\s*source\s*charge\s*1/i.test(t)) return { k: 'qgs', by: 'name' };           // Toshiba: charge up to the plateau
  if (/total\s*gate\s*charge/i.test(t) && !/thres|sync/i.test(t)) return { k: 'qg', by: 'name' };
  for (const k of ORDER) { const f = FIELDS[k]; if (f.not.source !== '^$' && f.not.test(t)) continue; if (f.name.test(t)) return { k, by: 'name' }; }
  if (/^-?\s*continuous\b/i.test(t)) return { k: 'id', by: 'ctx' };                         // sub-rows of “Drain current:”
  if (/^-?\s*pulsed?\b/i.test(t)) return { k: 'idPulse', by: 'ctx' };
  for (const k of ORDER) { const f = FIELDS[k]; if (f.not.source !== '^$' && f.not.test(t)) continue; for (const c of cands) if (f.sym.test(c)) return { k, by: 'sym' }; }
  return null;
};

/* ---------------- conditions ---------------- */
const QTY = '([+-]?\\d+(?:[.,]\\d+)?)\\s*';
const cnum = (m, i = 1) => (m ? parseFloat(m[i].replace(',', '.')) : undefined);
export function parseConds(c) {
  const t = c.replace(/[\s\u0000-\u001f]+/g, '').replace(/−/g, '-'), o = {};
  const g = (re) => { const m = re.exec(t); return m ? parseFloat(m[1].replace(',', '.')) : undefined; };
  const cur = (re) => { const m = re.exec(t); if (!m) return undefined; const v = parseFloat(m[1].replace(',', '.')); return v * ({ m: 1e-3, 'µ': 1e-6, u: 1e-6, n: 1e-9 }[m[2]] ?? 1); };
  { const re = /V(?:\(?DS\)?|DSS?)S?[=≈@](\d+(?:[.,]\d+)?)V?/ig; let m; while ((m = re.exec(t))) { const v = parseFloat(m[1].replace(',', '.')); if (o.vds === undefined || (o.vds === 0 && v > 0)) o.vds = v; } }
  const r = /V\(?DSS?\)?=?0V?(?:to|\.\.\.?|-|~)(\d+(?:\.\d+)?)V?/i.exec(t); if (r) { o.vdsTo = parseFloat(r[1]); if (o.vds === 0) delete o.vds; }
  o.vdd = g(/V(?:\(?(?:DD|CC|BUS|BAT|SUPPLY|DC|R)\)?)[=≈](\d+(?:[.,]\d+)?)V?/i);
  const vg = /V\(?(?:GS|GEN|GG|G|DRV)\)?[=≈@](?:[-+]?\d+(?:\.\d+)?V?(?:to|\.\.\.?|\/|~))?\+?(-?\d+(?:[.,]\d+)?)V?/i.exec(t); o.vgs = vg ? parseFloat(vg[1].replace(',', '.')) : undefined;
  o.id = cur(/I\(?D(?:\(?on\)?)?\)?[=≈](\d+(?:[.,]\d+)?)([mµun]?)A?/i);
  o.if = cur(/I\(?(?:F|SD|S|DR)\)?[=≈](\d+(?:[.,]\d+)?)([mµun]?)A?/i);
  o.didt = g(/d[iI]\(?(?:F|SD|S|DR|D)?\)?\/d[tT][=≈@]-?(\d+(?:[.,]\d+)?)A?/);
  o.rg = g(/R\(?G(?:EN|S|G|,?ext\.?|\(?ext\)?|on|oN)?\)?[=≈](\d+(?:[.,]\d+)?)/i);
  const tj = /T\(?(?:J|C|CH|A|VJ|MB)\)?[=≈@](-?\d+)/i.exec(t); o.tj = tj ? +tj[1] : undefined; o.tk = tj ? /T\(?(J|CH|C|A|VJ|MB)/i.exec(tj[0])[1].toUpperCase() : undefined;
  if (o.tj === undefined) { const x = /(\d{2,3})°C?/.exec(t); if (x) o.tj = +x[1]; }
  for (const k in o) if (o[k] === undefined) delete o[k];
  return o;
}

/* ---------------- one page ---------------- */
function readPage(pg, pageNo, state, out) {
  const lines = buildLines(pg.words); let H = findHeaders(lines);
  if (!H.length && state.last) {
    const g = { ...state.last, y: -1, line: 0, carried: true };
    const n = lines.filter((L) => { const l = L.words.filter((w) => cen(w) < g.left), u = L.words.some((w) => cen(w) > g.right && cen(w) < (g.unit || g.right + 30) + 26); return u && l.length && L.words.some((w) => cen(w) >= g.left && cen(w) <= g.right && isNumWord(w.s)) && labelKey(splitLabel(joinWords(l)).label); }).length;
    if (n >= 3) H = [g];
  }
  if (H.length) { const mt = H.filter((h) => h.kind === 'mtm'); if (mt.length) state.last = mt[mt.length - 1]; }
  /* each header rules the lines below it, up to the next header that shares its columns */
  H.forEach((h, i) => {
    let y1 = Infinity;
    for (let j = i + 1; j < H.length; j++) if (H[j].y > h.y + 4 && ((H[j].left < h.right && H[j].right > h.left) || headLeft(lines, H[j]) < h.left)) { y1 = H[j].y - 3; break; }
    h.lx = Math.max(-1e9, ...H.filter((g) => g !== h && g.right + 20 < h.left && headLeft(lines, h) > g.right).map((g) => (g.unit !== undefined ? g.unit + 20 : g.right + 30)));
    readTable(lines.filter((L) => L.y > h.y + 2 && L.y < y1), h, pageNo, out);
  });
}
/* Pairs value rows with labels in page order. A label is centred on its rows, or stands at the first of them;
   the cheapest assignment over the whole table wins, so merged cells do not leak into their neighbours. */
function assignRows(rows, groups) {
  const n = rows.length, m = groups.length; if (!m) return;
  const own = rows.map((r) => { const j = groups.findIndex((g) => g.l.some((l) => Math.abs(l.y - r.y) <= 0.42 * r.h)); return j; });
  const cost = (j, a, b) => {
    const g = groups[j], ya = rows[a].y, yb = rows[b].y, h = rows[a].h || 8; let c;
    if (a === b) c = ya < g.y0 ? g.y0 - ya : ya > g.y1 ? ya - g.y1 : 0;
    else {
      const cen = Math.abs((ya + yb) / 2 - (g.y0 + g.y1) / 2), inside = ya >= g.y0 - 1 && yb <= g.y1 + 1;
      const ext = 0.28 * Math.min(yb - ya, 2.2 * h) + 0.05 * (yb - ya);
      const top = Math.abs(ya - g.y0) + ext, top2 = g.l.reduce((q, l) => Math.min(q, Math.abs(ya - l.y)), 1e9) + ext + 0.3;
      c = inside ? 0 : Math.min(cen, top, top2);
      for (let i = a + 1; i <= b; i++) if (rows[i].y - rows[i - 1].y > 4.2 * h) c += 30;
    }
    for (let i = a; i <= b; i++) if (own[i] >= 0 && own[i] !== j) c += 60;
    if (c > 3.4 * h) c += 25;
    return c;
  };
  const F = Array.from({ length: m + 1 }, () => new Float64Array(n + 1).fill(1e9)), B = Array.from({ length: m + 1 }, () => new Int16Array(n + 1).fill(-1));
  F[0][0] = 0; for (let i = 1; i <= n; i++) F[0][i] = F[0][i - 1] + 45;
  for (let j = 1; j <= m; j++) for (let i = 0; i <= n; i++) {
    let best = F[j - 1][i] + (groups[j - 1].key ? 5 : 0), bk = -1;
    for (let a = i - 1; a >= 0 && a >= i - 12; a--) { const v = F[j - 1][a] + cost(j - 1, a, i - 1); if (v < best) { best = v; bk = a; } }
    /* a row that belongs to no label at all */
    if (i > 0 && F[j][i - 1] + 45 < best) { best = F[j][i - 1] + 45; bk = -2; }
    F[j][i] = best; B[j][i] = bk;
  }
  let i = n; for (let j = m; j > 0;) { const k = B[j][i]; if (k === -2) { i--; continue; } if (k >= 0) { for (let q = k; q < i; q++) { const g = groups[j - 1], r = rows[q]; r.g = g; r.d = r.y < g.y0 ? g.y0 - r.y : r.y > g.y1 ? r.y - g.y1 : 0; } i = k; } j--; }
}
/* left edge of the label column that belongs to a header */
function headLeft(lines, h) {
  let x = h.left; for (const L of lines) if (Math.abs(L.y - h.y) < 14) for (const w of L.words) if (w.x < x && /^(symbol|parameters?|characteristics?|item|dim\.?|test|conditions?|rating)$/i.test(w.s)) x = w.x;
  return x;
}
function readTable(lines, h, pageNo, out) {
  const rows = [], labs = [], conds = [], units = [];
  const uL = h.right, uR = h.unit !== undefined ? Math.max(h.unit + 26, h.right + 16) : h.right + 45;
  for (const L of lines) {
    const lw = [], cells = {}, uw = [], rw = [];
    for (const w of L.words) {
      const c = cen(w); if (w.x < h.lx) continue;
      if (c < h.left) { lw.push(w); continue; }
      if (c > h.right) { if (c <= uR) uw.push(w); else rw.push(w); continue; }
      let hit = false; for (const k in h.z) if (c >= h.z[k][0] && c < h.z[k][1]) { (cells[k] ??= []).push(w); hit = true; break; }
      if (!hit) lw.push(w);
    }
    /* words of a condition that run into the first column */
    const vals = {}; let any = false, words = [], multi = false;
    for (const k in cells) {
      const all = cells[k], ws = all.filter((w) => !(/^(m?[ΩVAWSJ]|[npµu][CFsJA]|m[AVJW]|°C\/W|K\/W|°C|kΩ)$/.test(w.s) && all.length > 1)), tx = joinWords(ws); if (ws.length < all.length) uw.push(...all.filter((w) => !ws.includes(w)));
      if (/[A-Za-zΩ=]/.test(tx.replace(/\bto\b|°C|\bV\b/g, '')) && !/^[±<>]?\s*[\d.,\s±+-]+(\s*to\s*[\d+\s-]+)?\s*(\(\d\)|\d\)|[a-z*](\s*,\s*[a-z])*|°C|V|A)?$/i.test(tx)) { lw.push(...ws); continue; }
      let ntx = tx; { const q = ws.filter((w) => /\d/.test(w.s)); for (let i = 1; i < q.length; i++) if (q[i].x - (q[i - 1].x + q[i - 1].w) > 0.75 * q[i].h && /^[±\d]/.test(q[i].s) && !/\bto\b|\.\./.test(tx)) { ntx = joinWords(ws.filter((w) => w.x < q[i].x - 0.5)); multi = true; break; } }
      const n = parseNum(ntx); if (!n) continue;
      let v = n.v; const r = /(-?\d+)\s*(?:to|\.\.\.?|~|-)\s*\+?\s*(\d+)/i.exec(tx); let range = null;
      if (r && +r[2] > +r[1]) { v = +r[2]; range = [+r[1], +r[2]]; }
      vals[k] = { v, pm: n.pm, range, tx }; any = true; words.push(...ws.filter((w) => /\d/.test(w.s)));
    }
    lw.sort((a, b) => a.x - b.x); uw.sort((a, b) => a.x - b.x);
    for (let i = 1; i < uw.length; i++) if (uw[i].x - (uw[i - 1].x + uw[i - 1].w) > 5) { rw.unshift(...uw.splice(i)); break; }
    rw.sort((a, b) => a.x - b.x);
    while (uw.length && rw.length && rw[0].x - (uw[uw.length - 1].x + uw[uw.length - 1].w) < 1.6 && /^[A-Z]$/.test(uw[uw.length - 1].s)) rw.unshift(uw.pop());   // “V” of VGS, not the unit volt
    const left = joinWords(lw), sp = splitLabel(left), right = joinWords(rw);
    if (any) rows.push({ y: L.y, h: L.h, vals, words, multi });
    if (/[A-Za-z]/.test(sp.label) && !L.tiny) labs.push({ y: L.y, h: L.h, t: sp.label, words: lw, key: labelKey(sp.label) });
    if (sp.cond) conds.push({ y: L.y, h: L.h, t: sp.cond, words: lw });
    else if (/[=@≥≤]/.test(left)) conds.push({ y: L.y, h: L.h, t: left, words: lw });
    if (right && /[=°@/]/.test(right)) conds.push({ y: L.y, h: L.h, t: right, words: rw, right: true });
    if (uw.length) { const t = joinWords(uw); units.push({ y: L.y, t, words: uw }); }
  }
  for (let i = 0; i + 1 < rows.length; i++) { const a = rows[i].vals, b = rows[i + 1].vals; for (const k in a) if (/^-\s*\d+\s*(to|\.\.\.?|~|-)?$/i.test(a[k].tx) && b[k] && b[k].v > 100 && rows[i + 1].y - rows[i].y < 2 * rows[i].h) { a[k] = { ...b[k], range: [a[k].v, b[k].v] }; } }
  if (!rows.length) return;
  /* wrapped labels: lines closer than a row pitch belong to one cell, unless they name different parameters */
  const groups = [];
  for (const l of labs) {
    const g = groups[groups.length - 1], p = g && g.l[g.l.length - 1];
    if (p && l.y - p.y <= 1.36 * Math.max(l.h, p.h) && !(l.key && g.keys.size && !g.keys.has(l.key.k))) { g.l.push(l); if (l.key) g.keys.add(l.key.k); } else groups.push({ l: [l], keys: new Set(l.key ? [l.key.k] : []) });
  }
  for (const g of groups) {
    g.t = g.l.map((l) => l.t).join(' '); g.y0 = g.l[0].y; g.y1 = g.l[g.l.length - 1].y;
    const whole = labelKey(g.t); g.key = whole || g.l.map((l) => l.key).find(Boolean) || null;
    if (whole && g.keys.size === 1 && !g.keys.has(whole.k) && whole.by === 'sym') g.key = g.l.find((l) => l.key).key;
  }
  const near = (list, y, f) => { let b = null, bd = 1e9; for (const q of list) { if (f && !f(q)) continue; const d = q.y0 !== undefined ? (y < q.y0 ? q.y0 - y : y > q.y1 ? y - q.y1 : 0) : Math.abs(q.y - y); if (d < bd - 0.6) { bd = d; b = q; } } return b ? { q: b, d: bd } : null; };
  assignRows(rows, groups);
  /* condition cell of a row: its own lines, or the block that is centred over several rows */
  const blocks = [];
  for (const c of conds) { const b = blocks[blocks.length - 1], p = b && b.l[b.l.length - 1]; if (p && c.y - p.y <= 1.7 * Math.max(c.h, 6) && c.right === p.right && c.y - p.y > 0.1) b.l.push(c); else if (p && c.y === p.y) b.l.push(c); else blocks.push({ l: [c] }); }
  const cells = [];
  for (const c of conds) { const b = cells[cells.length - 1], p = b && b.l[b.l.length - 1]; if (p && c.y - p.y <= 1.36 * Math.max(c.h, 6) && !!c.right === !!p.right) b.l.push(c); else cells.push({ l: [c] }); }
  for (const b of cells) { b.y0 = b.l[0].y; b.y1 = b.l[b.l.length - 1].y; }
  for (const b of blocks) { b.y0 = b.l[0].y; b.y1 = b.l[b.l.length - 1].y; }
  for (const g of groups) if (g.key && g.key.by === 'ctx') { const up = groups.filter((q) => q.y0 < g.y0 && g.y0 - q.y0 < 62 && q.key && q.key.by !== 'ctx').pop(); if (!up || !['id', 'idPulse'].includes(up.key.k)) g.key = null; }
  rows.forEach((r, i) => {
    if (!r.g || !r.g.key) return; const k = r.g.key.k, f = FIELDS[k];
    const up = i ? (rows[i - 1].y + r.y) / 2 : r.y - 12, dn = i < rows.length - 1 ? (rows[i + 1].y + r.y) / 2 : r.y + 12;
    let cl = conds.filter((c) => c.y > up - 0.8 && c.y < dn + 0.8), own = cl.map((c) => c.t).join(', ');
    /* a wrapped condition cell that belongs to this row alone counts as a whole */
    const cc = near(cells, r.y); if (cc && cc.d < 0.7 * r.h && rows.filter((q) => q.y >= cc.q.y0 - 3 && q.y <= cc.q.y1 + 3).length === 1) { const t = cc.q.l.map((c) => c.t).join(', '); if (t.length > own.length || cl.some((c) => !cc.q.l.includes(c))) { cl = cc.q.l; own = t; } }
    let ct = own, span = false;
    const b = near(blocks, r.y); if (b && b.d < 60) { const bt = b.q.l.map((c) => c.t).join(', '); if (bt.length > own.length) { r.block = bt; if (!own) { ct = bt; span = true; } } }
    /* unit: on the row, else the nearest unit of the right family in the table */
    let ux = units.find((u) => Math.abs(u.y - r.y) <= 0.5 * r.h && unitScale(f.fam, u.t) !== undefined), uk = ux ? unitScale(f.fam, ux.t) : undefined, ur = ux ? 1 : 0;
    if (uk === undefined) { const q = near(units, r.y, (u) => unitScale(f.fam, u.t) !== undefined); if (q && q.d < 95) { uk = unitScale(f.fam, q.q.t); ur = Math.max(0.3, 1 - q.d / 100); ux = q.q; } }
    const cell = /[\d)](m?Ω|nC|pF|ns|V|A|W)$/.exec((r.vals.max || r.vals.typ || r.vals.val || {}).tx || '');
    if (uk === undefined && cell) uk = unitScale(f.fam, cell[1]);
    out.push({ k, by: r.g.key.by, kind: h.kind, page: pageNo, y: r.y, h: r.h, vals: r.vals, words: r.words, lab: r.g.t, labWords: r.g.l.flatMap((l) => l.words), cond: ct, block: r.block || '', condSpan: span, uk, unit: ux && ux.t, ur, d: r.d, multi: r.multi, carried: !!h.carried, maxCol: h.max });
  });
}

/* ---------------- choosing values ---------------- */
let OCR = false;
const inR = (f, v) => v >= f.lo && v <= f.hi;
function scaled(c, f, slot) {
  const e = c.vals[slot]; if (!e) return undefined;
  const v = Math.abs(e.v); if (!(v > 0)) return undefined;
  if (c.uk !== undefined) return v * c.uk;
  return undefined;
}
const round = (v) => +v.toPrecision(6);
/* one record from a row: {min, typ, max} in the unit of the field */
function record(c, slotForOne) {
  const f = FIELDS[c.k], r = {}; let ok = false;
  const guess = () => { if (f.fam === 'R') { const m = Math.max(...Object.values(c.vals).map((e) => Math.abs(e.v))); return m < 0.9 && c.k === 'rds' ? 1e3 : c.k === 'rg' ? 1e3 : 1; } return 1; };
  const uk = c.uk !== undefined ? c.uk : guess();
  for (const s in c.vals) { const v = Math.abs(c.vals[s].v) * uk; const slot = s === 'val' ? slotForOne : s; if (inR(f, v)) { r[slot] = round(v); ok = true; } }
  if (!ok) return null;
  if (OCR) { /* typ and max of one row never differ tenfold: a decimal point was lost in one of them */
    for (const [a, b] of [['typ', 'max'], ['min', 'typ']]) if (r[a] !== undefined && r[b] !== undefined) { const q = r[b] / r[a]; if (q > 4.5 && q / 10 >= 0.95 && q / 10 < 3 && !/\./.test(c.vals[b].tx)) r[b] = round(r[b] / 10); else if (q < 0.45 && q * 10 >= 0.95 && q * 10 < 3 && !/\./.test(c.vals[a].tx)) r[a] = round(r[a] / 10); }
  }
  if (r.min !== undefined && r.typ !== undefined && r.min > r.typ * 1.001) delete r.min;
  if (r.max !== undefined && r.typ !== undefined && r.max < r.typ * 0.999) delete r.max;
  return r;
}
const src = (c) => ({ page: c.page, y: c.y, h: c.h, words: c.words.map(box), label: c.labWords.map(box).slice(0, 40) });
const box = (w) => ({ x: +w.x.toFixed(1), y: +w.y.toFixed(1), w: +w.w.toFixed(1), h: +w.h.toFixed(1) });

export function extractParams(pages, opt = {}) {
  const sic = !!opt.sic; OCR = !!opt.ocr;
  const all = [], state = { last: null };
  pages.forEach((p, i) => { if (p && p.words.length) readPage(p, i + 1, state, all); });
  const P = {}, by = (k) => all.filter((c) => c.k === k);
  const put = (k, r, c, extra) => { P[k] = { ...r, cond: N(c.cond || c.block || '').slice(0, 160), ...src(c), conf: +(0.55 + 0.25 * c.ur + (c.by === 'name' ? 0.1 : 0.05) + (c.d < 2 ? 0.1 : 0)).toFixed(2), unit: c.unit || '', ...(c.multi ? { multi: true } : {}), ...(extra || {}) }; };
  const cd = (c) => { const a = parseConds(c.cond), b = c.block ? parseConds(c.block) : {}; return { ...b, ...a }; };
  const lab = (c) => parseConds(c.lab);

  /* plain rows: the first complete one wins */
  const pick = (k, slot = 'typ', score = () => 0) => {
    let best = null, bs = -1e9;
    for (const c of by(k)) { const r = record(c, slot); if (!r) continue; let s = score(c, r) + 2 * Object.keys(r).length + (c.kind === 'mtm' ? 2 : 0) + c.ur - 0.02 * c.d - (c.carried ? 1 : 0) - 0.05 * c.page; if (s > bs) { bs = s; best = { c, r }; } }
    if (best) put(k, best.r, best.c);
    return best;
  };
  /* breakdown voltage: the electrical table (minimum) before the ratings table */
  { let best = null, bs = -1e9; for (const c of by('vds')) { const r = record(c, c.kind === 'one' ? 'max' : 'min'); if (!r) continue; const br = /br|bv|breakdown/i.test(c.lab); const s = (br && c.kind === 'mtm' && r.min !== undefined ? 6 : 0) + (r.min !== undefined ? 2 : 0) + ((parseConds(c.cond).tj ?? 25) !== 25 ? -7 : 0) + c.ur - 0.1 * c.page; if (s > bs) { bs = s; best = { c, r }; } }
    if (best) { const v = best.r.min ?? best.r.max ?? best.r.typ; put('vds', { min: v }, best.c); } }
  { let best = null; for (const c of by('vgsMax')) { const f = FIELDS.vgsMax, uk = c.uk ?? 1; const e = c.vals.max || c.vals.val || c.vals.typ || c.vals.min; if (!e) continue; const v = Math.abs(e.range ? e.range[1] : e.v) * uk; if (!inR(f, v)) continue; const s = (c.vals.max || c.vals.val ? 2 : 0) + (e.pm ? 2 : 0) - c.page * 0.5 - (/ac|pulse|transient|dynamic|f\s*>|t\s*<|tp/i.test(c.cond + c.lab) ? 2 : 0); if (!best || s > best.s) best = { c, v, s }; } if (best) put('vgsMax', { max: round(best.v) }, best.c); }
  /* drain current at 25 and 100 °C case */
  { const L = []; for (const c of by('id')) { const r = record(c, 'max'); if (!r) continue; const v = r.max ?? r.typ ?? r.min, cc = { ...cd(c), ...lab(c) }, tx = c.cond + ' ' + c.lab + ' ' + c.block; const own = c.cond + ' ' + c.lab; const amb = /T\s*\(?A\)?\s*[=@]|amb|steady|R\s*(th|θ)\s*JA|t\s*≤\s*10/i.test(own); L.push({ c, v, t: (/(25|70|80|90|100|125)\s*°?\s*C?\b/.exec(own.replace(/250/g, '')) || [])[1], amb, tj: cc.tj }); }
    const hot = L.filter((q) => !q.amb && +q.t >= 70 && +q.t <= 125), cold = L.filter((q) => !q.amb && (+q.t === 25 || q.t === undefined)); const c25 = (cold.length ? cold : L.filter((q) => +q.t === 25)).sort((a, b) => (+b.t === 25) - (+a.t === 25) || a.c.page - b.c.page || b.v - a.v)[0];
    if (c25) { put('idC25', { max: c25.v }, c25.c); }
    const h1 = hot.filter((q) => !c25 || (q.v <= c25.v * 1.001 && q.c.page <= c25.c.page + 1)).sort((a, b) => Math.abs(+a.t - 100) - Math.abs(+b.t - 100) || b.v - a.v)[0]; if (h1) put('idC100', { max: h1.v }, h1.c, { tc: +h1.t }); }
  for (const [k, slot] of [['idPulse', 'max'], ['ptot', 'max']]) pick(k, slot, (c, r) => (/T\s*\(?A\)?\s*=|amb/i.test(c.cond + c.lab) ? -3 : 0) + (/25/.test(c.cond + c.lab + c.block) ? 1 : 0) + Math.log10(r.max ?? r.typ ?? 1) * 0.5);
  { let best = null; for (const c of by('tjMax')) { const e = c.vals.max || c.vals.val || c.vals.typ || c.vals.min; if (!e) continue; const v = e.range ? e.range[1] : Math.abs(e.v); if (!inR(FIELDS.tjMax, v) || v % 5) continue; if (!best) best = { c, v }; } if (best) put('tjMax', { max: best.v }, best.c); }
  pick('rthjc', 'max', (c) => (/top|bottom/i.test(c.lab) ? (/bottom/i.test(c.lab) ? 0 : -3) : 0)); pick('rthja', 'max', (c) => (/minim|foot/i.test(c.lab) ? 0.5 : 0));
  for (const k of ['rthjc', 'rthja']) if (P[k] && P[k].typ !== undefined && P[k].max === undefined && P[k].min === undefined && by(k).every((c) => c.kind === 'one')) { P[k].max = P[k].typ; delete P[k].typ; }

  /* some makers give the thermal data as plain sentences */
  if (!P.rthjc || !P.rthja || !P.tjMax) pages.slice(0, 3).forEach((pg, i) => { if (!pg) return; for (const L of buildLines(pg.words)) { const t = joinWords(L.words); const c = { page: i + 1, y: L.y, h: L.h, words: L.words, labWords: [], cond: '', ur: 1, by: 'name', d: 0 };
    let m = /(\d+(?:\.\d+)?)\s*°?\s*[CK]\s*\/\s*W/.exec(t); if (m && m.index < 60) { const v = +m[1]; if (!P.rthjc && /junction\s*(to|-)\s*case/i.test(t) && inR(FIELDS.rthjc, v)) put('rthjc', { max: v }, c); else if (!P.rthja && /junction\s*(to|-)\s*amb/i.test(t) && inR(FIELDS.rthja, v)) put('rthja', { max: v }, c); }
    m = /-\s*\d+\s*°?\s*C?\s*(?:to|~)\s*\+?\s*(1[0-9]\d|200)\s*°?\s*C/i.exec(t); if (m && !P.tjMax && /junction|operating/i.test(t)) put('tjMax', { max: +m[1] }, c); } });

  pick('vth', 'typ', (c, r) => { const q = cd(c); return (r.min !== undefined && r.max !== undefined ? 3 : 0) - (q.tj !== undefined && q.tj !== 25 ? 5 : 0); });
  /* on-resistance: the highest gate voltage at 25 °C; hot rows are kept apart */
  { const L = by('rds').map((c) => ({ c, r: record(c, 'typ'), q: { ...cd(c), ...lab(c) }, own: parseConds(c.cond) })).filter((x) => x.r && (x.c.kind === 'mtm'));
    const hot = L.filter((x) => (x.own.tj ?? 25) >= 100), cold = L.filter((x) => (x.own.tj ?? 25) < 100);
    const vg = (x) => x.own.vgs ?? x.q.vgs ?? 0;
    cold.sort((a, b) => a.c.page - b.c.page || Object.keys(b.r).length - Object.keys(a.r).length);
    const pref = (g) => (g === 10 ? 100 : sic ? g : g > 10 ? 50 - g : g); let best = null;
    for (const x of cold) { const g = vg(x); if (!best || (x.c.page <= best.c.page + 1 && pref(g) > pref(vg(best)) + 0.4 && g <= 22)) best = x; }
    if (best) { put('rds', best.r, best.c, { q: best.q });
      const h = hot.filter((x) => (x.r.typ ?? x.r.max) > 1.02 * (best.r.typ ?? best.r.max) && Math.abs((x.own.vgs ?? x.q.vgs ?? vg(best)) - vg(best)) < 0.6).sort((a, b) => (b.own.tj ?? 0) - (a.own.tj ?? 0))[0]; if (h) put('rdsHot', h.r, h.c, { tj: h.own.tj }); } }
  pick('gfs', 'typ', (c, r) => (r.typ !== undefined ? 1 : 0)); pick('rg', 'typ', (c, r) => (r.typ !== undefined ? 1 : 0));
  for (const k of ['ciss', 'coss', 'crss']) pick(k, 'typ', (c, r) => { const q = cd(c); return (r.typ !== undefined ? 2 : 0) + (q.vds > 1.5 ? 1 : 0) + (q.vds !== undefined && q.vds <= 1.5 ? -3 : 0); });
  /* gate charge: at the highest gate voltage up to 10 V for silicon (15 to 20 V for SiC) */
  { const L = by('qg').map((c) => ({ c, r: record(c, 'typ'), q: { ...cd(c), ...lab(c) }, own: { ...parseConds(c.cond), ...lab(c) } })).filter((x) => x.r && x.c.kind === 'mtm');
    const vr = P.rds && P.rds.q && P.rds.q.vgs; const want = sic && vr >= 12 ? vr : vr > 3 && vr < 7 ? vr : 10; let best = null, bs = -1e9;
    for (const x of L) { const g = x.own.vgs ?? (/10\s*v/i.test(x.c.lab) ? 10 : undefined) ?? x.q.vgs; const s = (g === undefined ? -1 : -Math.abs(g - want) * 0.6) + Object.keys(x.r).length + (x.r.typ !== undefined ? 1 : 0) - 0.3 * x.c.page - 0.05 * x.c.d; if (s > bs) { bs = s; best = x; } }
    if (best) put('qg', best.r, best.c, { q: best.q }); }
  for (const k of ['qgs', 'qgd', 'qgth', 'qsw', 'qoss', 'coTr', 'coEr', 'eoss', 'vpl', 'tdon', 'tr', 'tdoff', 'tf', 'eon', 'eoff']) pick(k, 'typ', (c, r) => (r.typ !== undefined ? 1 : 0) - 0.3 * c.page);
  pick('vsd', 'typ', (c, r) => { const q = cd(c); return (r.max !== undefined ? 1 : 0) + (r.typ !== undefined ? 1 : 0) - (q.tj !== undefined && q.tj !== 25 ? 4 : 0); });
  for (const k of ['trr', 'qrr', 'irrm']) pick(k, 'typ', (c, r) => { const q = cd(c); return (r.typ !== undefined ? 1 : 0) - (q.tj !== undefined && q.tj > 30 ? 3 : 0) + (q.didt === 100 ? 0.5 : 0); });

  /* test conditions as numbers of their own */
  const C = {}, setC = (k, v, from) => { if (Number.isFinite(v) && C[k] === undefined) C[k] = { v: round(v), from }; };
  const Q = (k) => (P[k] ? { ...parseConds(P[k].cond), ...(() => { const c = all.find((x) => x.k === k && x.page === P[k].page && x.y === P[k].y); return c && c.block ? { ...parseConds(c.block), ...parseConds(P[k].cond) } : {}; })() } : {});
  for (const k of ['ciss', 'coss', 'crss']) if (P[k]) { const q = parseConds(P[k].cond); if (!all.find((x) => x.k === k && x.y === P[k].y && x.page === P[k].page)?.condSpan) setC('capV', q.vds > 0.9 ? q.vds : undefined, k); }
  for (const k of ['ciss', 'coss', 'crss']) { const q = Q(k), v = [q.vds, q.vdd].find((x) => x > 0.9); setC('capV', v, k); }
  for (const k of ['qg', 'qgd', 'qgs']) { const q = Q(k); setC('qVdd', q.vdd ?? q.vds, k); setC('qId', q.id ?? q.if, k); setC('qVgs', q.vgs > 3 ? q.vgs : undefined, k); }
  if (C.qVgs === undefined && P.qg) { const m = /(\d+(?:\.\d+)?)\s*V/.exec(P.qg.cond); }
  /* some makers spread one set of conditions over the four rows, and the symbol in front of “=” can get lost: the unit tells which it is */
  { const t = ['tdon', 'tr', 'tdoff', 'tf'].map((k) => (P[k] && P[k].cond) || '').join(' ; '), r = /(?:^|;)\s*=\s*(\d+(?:\.\d+)?)\s*(?:Ω|ohms?)/i.exec(t), i = /(?:^|;)\s*=\s*(\d+(?:\.\d+)?)\s*A\b/.exec(t); if (r) setC('swRg', +r[1], 'tdoff'); if (i) setC('swId', +i[1], 'tr'); }
  for (const k of ['tdon', 'tr', 'tdoff', 'tf']) { const q = Q(k); setC('swVdd', q.vdd ?? q.vds, k); setC('swId', q.id, k); setC('swRg', q.rg, k); setC('swVgs', q.vgs > 3 ? q.vgs : undefined, k); }
  { const q = P.vth ? Q('vth') : {}; if (q.id < 0.2) setC('ith', q.id * 1e6, 'vth'); }
  { const q = Q('rds'); setC('rdsVgs', q.vgs, 'rds'); setC('rdsId', q.id, 'rds'); } if (P.rdsHot && P.rdsHot.tj) setC('rdsHotT', P.rdsHot.tj, 'rdsHot');
  { const q = Q('gfs'); setC('gfsId', q.id, 'gfs'); } { const q = Q('qoss'); setC('qossV', q.vds ?? q.vdd, 'qoss'); } { const q = Q('eoss'); setC('eossV', q.vds ?? q.vdd, 'eoss'); }
  for (const k of ['coTr', 'coEr']) { const q = Q(k); setC('coV', q.vdsTo ?? q.vds ?? q.vdd, k); } { const q = Q('vsd'); setC('vsdI', q.if ?? q.id, 'vsd'); }
  for (const k of ['qrr', 'trr']) { const q = Q(k); setC('rrIf', q.if ?? q.id, k); setC('rrDi', q.didt, k); setC('rrVr', q.vdd ?? q.vds, k); }
  for (const k of ['eon', 'eoff']) { const q = Q(k); setC('eVdd', q.vdd ?? q.vds, k); setC('eId', q.id, k); setC('eRg', q.rg, k); }
  if (P.rg) for (const s of ['min', 'typ', 'max']) if (P.rg[s] !== undefined) P.rg[s] = round(P.rg[s] / 1000);   // Ω
  for (const k in P) delete P[k].q;
  return { params: P, conds: C, rows: all.length, all: opt.dbg ? all : undefined };
}
