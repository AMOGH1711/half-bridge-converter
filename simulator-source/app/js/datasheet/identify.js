/* Who made the part and what it is: part number, manufacturer, package, technology and polarity, from the first pages. */
import { buildLines } from './extract.js';

const MAKERS = [
  [/infineon|international\s*rectifier|\birf\.com|hexfet|optimos|coolmos|strongirfet/i, 'Infineon'], [/stmicroelectronics|st\.com|mdmesh|stripfet/i, 'STMicroelectronics'],
  [/onsemi|on\s*semiconductor|fairchild|powertrench|superfet|unifet|qfet/i, 'onsemi'], [/vishay|siliconix|trenchfet/i, 'Vishay'], [/toshiba/i, 'Toshiba'], [/texas\s*instruments|nexfet|ti\.com/i, 'Texas Instruments'],
  [/nexperia/i, 'Nexperia'], [/nxp|philips\s*semiconductors/i, 'NXP'], [/littelfuse|ixys|hiperfet|polar\s*ht/i, 'Littelfuse / IXYS'], [/alpha\s*(&|and)\s*omega|aosmd/i, 'Alpha & Omega'], [/diodes\s*incorporated|diodes\.com/i, 'Diodes Incorporated'],
  [/rohm/i, 'ROHM'], [/renesas/i, 'Renesas'], [/wolfspeed|\bcree\b/i, 'Wolfspeed'], [/efficient\s*power\s*conversion|epc-co/i, 'EPC'], [/microchip|microsemi/i, 'Microchip'], [/micro\s*commercial|mccsemi/i, 'MCC'], [/panjit/i, 'PANJIT'], [/taiwan\s*semiconductor/i, 'Taiwan Semiconductor'],
  [/magnachip/i, 'MagnaChip'], [/goford/i, 'Goford'], [/good-?ark/i, 'Good-Ark'], [/diotec/i, 'Diotec'], [/gan\s*systems/i, 'GaN Systems'], [/navitas/i, 'Navitas'], [/transphorm/i, 'Transphorm'], [/xsemi|yageo/i, 'YAGEO XSemi'], [/huayi/i, 'Huayi'], [/kia\s*semicon/i, 'KIA Semicon'],
  [/minos/i, 'Minos'], [/qorvo|unitedsic/i, 'Qorvo'], [/inchange/i, 'Inchange'], [/semihow/i, 'SemiHow'], [/analog\s*power/i, 'Analog Power'],
];
const PKG = /\b(TO-?\s?2(?:20|47|52|63|62|64|51|68|64)(?:-?\d[LB]?)?(?:AB|AC|FP|F)?|TO-?3PN?|TO-?92|D2?PAK(?:-?\d)?|D²PAK|I2PAK|TOLL|HSOF-?8|SuperSO8|PG-[A-Z0-9]+-\d+(?:-\d+)?|SO-?8(?:FL)?|SOT-?\d{2,3}|DFN\s?\d+X?\d*|LFPAK\d*|PowerPAK\S*|SOIC-?8|TSDSON-?8|TDSON-?8|SOP Advance|DSOP Advance|PQFN\S*|WDFN\d*)\b/i;
const BAD = /^(TO|SOT|SO|DFN|PG|AEC|JEDEC|IEC|DIN|ISO|ROHS|MIL|JESD|EIA|IPC|FR|PCB|UL|CASE|REV|DS|DOCID|SOA|EMI|ESD|MSL|REACH|WEEE|Q101|LF|HF|T[JCA]|V[DG]S|RDS|ID|IDM|QG|MAX|MIN|TYP|PDF|N-CH|P-CH)([-_ ]?\d.*)?$/i;

/* kerned headlines come in pieces */
function glue(ws) { const o = []; for (const w of ws) { const p = o[o.length - 1]; if (p && w.x - (p.x + p.w) < 0.13 * w.h && Math.abs(p.h - w.h) < 1) { p.s += w.s; p.w = w.x + w.w - p.x; } else o.push({ ...w }); } return o; }
export function identify(pages, info = {}, fileName = '') {
  const head = pages.slice(0, 3).filter(Boolean), text = pages.slice(0, 8).filter(Boolean).map((p) => p.words.map((w) => w.s).join(' ')).join(' ');
  const o = { pn: '', mfr: '', fam: '', pkg: '', tech: 'lv', rev: '', polarity: 'n' };
  const meta = [info.Title, info.Subject, info.Author, info.Keywords].filter(Boolean).join(' ');
  for (const [re, n] of MAKERS) if (re.test(text) || re.test(meta)) { o.mfr = n; break; }
  /* part number: letters and digits, repeated near the top of the pages, in large print, or in the file name */
  const score = new Map(), add = (s, v) => { const k = s.replace(/[,;:()]+$/g, '').replace(/[®™]/g, '').replace(/\.(pmd|pdf|docx?|fm|indd|p65|ai|xls)$/i, ''); if (k.length < 5 || k.length > 26 || !/^[A-Z0-9][A-Z0-9][A-Za-z0-9+./_-]*$/.test(k) || !/\d/.test(k) || !/[A-Z]/.test(k) || BAD.test(k) || /^\d+[A-Z]{0,2}$/.test(k) || /^\d+[.,]\d/.test(k) || /^\d{4}-/.test(k)) return; score.set(k, (score.get(k) || 0) + v); };
  const fn = fileName.replace(/\.pdf$/i, '').toUpperCase(), fk = fn.replace(/[^A-Z0-9]/g, '');
  head.forEach((p, pi) => { const L = buildLines(p.words); const hs = p.words.map((w) => w.h).sort((a, b) => a - b), med = hs[hs.length >> 1] || 8;
    for (const l of L) if (l.y < p.height * 0.32 || (l.words[0] && l.words[0].h > 1.5 * med)) glue(l.words).forEach((w) => { const v = (w.h / med) * (l.y < 130 ? 1.6 : 1) * (pi ? 0.8 : 1); add(w.s, v); }); });
  for (const w of (info.Title || '').split(/[\s,;]+/)) add(w, 3);
  let best = '', bs = 0; for (const [k, v] of score) { const kk = k.replace(/[^A-Z0-9]/gi, '').toUpperCase(); let s = v; if (fk.length > 4 && (fk.startsWith(kk) || kk.startsWith(fk) || (kk.length > 5 && fk.includes(kk)))) s += 25 + kk.length * 0.4; if (s > bs) { bs = s; best = k; } }
  o.pn = best || (/[A-Z]{2,}\d{2,}|\d+[A-Z]\d+/.test(fn) ? fn.split(/[\s_]/)[0] : '');
  { const g = o.pn && new RegExp(o.pn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+G\\b').test(text); if (g) o.pn += ' G'; }
  const f = /(OptiMOS\S*(?:\s*\d)?|CoolMOS\S*(?:\s*[A-Z0-9]{2,5})?|StrongIRFET\S*|HEXFET|TrenchFET\S*(?:\s*Gen\s*[IVX]+)?|PowerTrench|SUPERFET\S*(?:\s*[IVX]+)?|MDmesh\S*(?:\s*[A-Z0-9]{1,3})?|STripFET\S*(?:\s*[A-Z0-9]{1,3})?|NexFET|U-MOS\s?[IVXLH-]*|DTMOS\s?[IVX]*|HiPerFET|eGaN|CoolSiC\S*|EliteSiC\S*|C3M\S*)/i.exec(text); if (f) o.fam = f[1].replace(/[®™,;.]+/g, '').trim();
  const k = PKG.exec(text); if (k) o.pkg = k[1].replace(/\s+/g, '');
  o.tech = /silicon\s*carbide|\bSiC\b|coolsic|elitesic/i.test(text) ? 'sic' : /egan|gallium\s*nitride|\bGaN\b|\bHEMT\b/i.test(text) ? 'gan' : /super\s*-?\s*junction|coolmos|mdmesh|superfet|dtmos|super\s*fet/i.test(text) ? 'sj' : 'lv';
  if (/p-?\s?channel/i.test(text.slice(0, 6000)) && !/n-?\s?channel/i.test(text.slice(0, 6000))) o.polarity = 'p';
  if (/depletion\s*mode/i.test(text.slice(0, 5000))) o.polarity = 'depletion';
  const r = /(Rev(?:ision)?\.?\s*[A-Z]?\d*(?:\.\d+)?)[\s,;]*((?:\d{1,2}[-\s])?(?:[A-Z][a-z]{2,8}[-\s,]*)?(?:19|20)\d{2}(?:-\d{2}(?:-\d{2})?)?)?/.exec(text); if (r) o.rev = `${r[1]}${r[2] ? ', ' + r[2] : ''}`.replace(/\s+/g, ' ').trim();
  o.isMosfet = /mosfet|field\s*effect|power\s*transistor|\bFET\b|drain/i.test(text + ' ' + meta);
  return o;
}
