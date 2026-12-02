// Moestuinvak: bedden (stroken) met paden ertussen, per bed gewassen naast elkaar in rijen, wisselteelt over de
// jaren en controles (buren, wisselteelt, zon). Opslag op het plantvak:
//   bed.garden = { bedW: 1.2, path: 0.3, dir: 'lang' | 'dwars', year: 2026,
//                  strips: [{ crops: [{ role, len?, teelt: 'hoofd' | 'voor' | 'na' }] }],
//                  history: { 2025: [{ rot: ['kool'], fam: ['kool'], names: ['Spruitkool'] }, …] } }

import { shapePolygon } from './planting.js';
import { plantById } from './plantdb.js';
import { FAMILIES, ROTATION, monthsText } from './groenten.js';
import { lightFits } from './site.js';

export const TEELT = { hoofd: 'Hoofdteelt', voor: 'Voorteelt', na: 'Nateelt' };

export const isVegBed = (bed) => bed?.btype === 'moestuin';

export function gardenOf(bed) {
  const g = bed.garden || {};
  return { bedW: g.bedW ?? 1.2, path: g.path ?? 0.3, dir: g.dir || 'lang', year: g.year || new Date().getFullYear(), strips: g.strips || [], history: g.history || {} };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

/** Assen van het vak: u langs de lange zijde (of dwars), v loodrecht erop. */
function frame(bed, dir) {
  const poly = shapePolygon(bed);
  let best = 0, ax = [1, 0];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L > best) { best = L; ax = [dx / L, dy / L]; }
  }
  if (dir === 'dwars') ax = [-ax[1], ax[0]];
  const ay = [-ax[1], ax[0]];
  const us = poly.map((p) => dot(p, ax)), vs = poly.map((p) => dot(p, ay));
  return { poly, ax, ay, u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) };
}

/** Waar snijdt de lijn v = c het vak (laagste en hoogste u)? */
function spanAt(F, c) {
  const xs = [];
  const P = F.poly;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const va = dot(a, F.ay), vb = dot(b, F.ay);
    if ((va - c) * (vb - c) > 0 || va === vb) continue;
    const t = (c - va) / (vb - va);
    xs.push(dot(a, F.ax) + t * (dot(b, F.ax) - dot(a, F.ax)));
  }
  return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
}

/** Punt in wereldcoördinaten bij (u, v). */
export const at = (F, u, v) => [F.ax[0] * u + F.ay[0] * v, F.ax[1] * u + F.ay[1] * v];

/**
 * De bedden van het vak: stroken van bedW breed met paden ertussen, verdeeld over de breedte; elk bed loopt over
 * de lengte (zo lang als het vak daar is). Geeft { F, strips: [{ i, v0, v1, w, u0, u1, len }] }.
 */
export function stripsOf(bed) {
  const G = gardenOf(bed);
  const F = frame(bed, G.dir);
  const W = F.v1 - F.v0;
  const n = Math.max(1, Math.floor((W + G.path + 1e-6) / (G.bedW + G.path)));
  const w = n === 1 ? Math.min(W, G.bedW) : G.bedW;
  const used = n * w + (n - 1) * G.path;
  const margin = Math.max(0, (W - used) / 2);
  const strips = [];
  for (let i = 0; i < n; i++) {
    const v0 = F.v0 + margin + i * (w + G.path), v1 = v0 + w;
    const a = spanAt(F, v0 + w * 0.02), b = spanAt(F, v1 - w * 0.02);
    if (!a || !b) continue;
    const u0 = Math.max(a[0], b[0]), u1 = Math.min(a[1], b[1]);
    if (u1 - u0 < 0.2) continue;
    strips.push({ i, v0, v1, w, u0, u1, len: u1 - u0 });
  }
  return { F, strips, G };
}

/** Gewassen van een bed met hun plek (u-bereik) en rijen: hoofdteelten naast elkaar, voor- en nateelt op dezelfde grond. */
export function stripLayout(strip, crops, roles) {
  const out = [];
  for (const teelt of ['hoofd', 'voor', 'na']) {
    const list = crops.map((c, idx) => ({ ...c, idx })).filter((c) => (c.teelt || 'hoofd') === teelt);
    if (!list.length) continue;
    const fixed = list.filter((c) => c.len).reduce((s, c) => s + c.len, 0);
    const open = list.filter((c) => !c.len).length;
    const each = open ? Math.max(0.1, (strip.len - fixed) / open) : 0;
    let u = strip.u0;
    for (const c of list) {
      const len = Math.min(c.len || each, Math.max(0, strip.u1 - u));
      const p = plantById(roles[c.role]?.plant);
      const crop = p?.crop;
      const rows = crop ? Math.max(1, Math.floor((strip.w * 100 + 1) / crop.row)) : 1;
      const perRow = crop ? Math.max(1, Math.floor((len * 100 + 1) / crop.inrow)) : 1;
      out.push({ ...c, teelt, u0: u, u1: u + len, len, p, crop, rows, perRow, n: rows * perRow });
      u += len;
    }
  }
  return out;
}

/** Alle gewassen van het vak met aantallen: [{ role, n, strip, teelt }]. */
export function gardenPlants(bed, roles) {
  if (!isVegBed(bed)) return [];
  const { strips, G } = stripsOf(bed);
  const out = [];
  for (const s of strips) for (const c of stripLayout(s, G.strips[s.i]?.crops || [], roles)) out.push({ role: c.role, n: c.n, strip: s.i, teelt: c.teelt, c });
  return out;
}

/** Wisselteeltgroepen en families van een bed (hoofdteelten tellen). */
function stripGroups(cs) {
  const main = cs.filter((c) => c.teelt === 'hoofd' && c.crop);
  return {
    rot: [...new Set(main.map((c) => c.crop.rot).filter((r) => r !== 'blad'))],
    fam: [...new Set(main.map((c) => c.crop.family).filter((f) => f !== 'overig'))],
    perennial: main.some((c) => c.crop.perennial),
    names: main.map((c) => c.p.nl),
  };
}

// buren: een naam in de lijsten is een gewas (id), een familie of een verzamelnaam
const ALIAS = { selderij: ['knolselderij', 'bleekselderij', 'snijselderij'], erwt: ['doperwt', 'peul', 'sugarsnap'], venkel: ['knolvenkel'], 'Oost-Indische kers': ['oostindische_kers'], bonen: ['stamboon', 'stokboon', 'pronkboon'] };
function matches(term, crop) {
  if (term === crop.base) return true;
  if (ALIAS[term]?.includes(crop.base)) return true;
  if (FAMILIES[term] && term === crop.family) return true;
  return false;
}
function neighbourNote(a, b) {
  if (a.good.some((t) => matches(t, b)) || b.good.some((t) => matches(t, a))) return 'goed';
  if (a.bad.some((t) => matches(t, b)) || b.bad.some((t) => matches(t, a))) return 'slecht';
  return null;
}

/** Controles: [{ ok: true|false|null, label, text }]. */
export function gardenChecks(bed, roles) {
  const { strips, G } = stripsOf(bed);
  const out = [];
  const lay = strips.map((s) => stripLayout(s, G.strips[s.i]?.crops || [], roles));
  const all = lay.flat().filter((c) => c.crop);
  if (!all.length) return [{ ok: null, label: 'Gewassen', text: 'Nog geen gewassen in de bedden.' }];
  // buren: naast elkaar in een bed, of tegenover elkaar in naburige bedden
  const bad = new Set(), good = new Set();
  const pair = (x, y) => {
    if (!x.crop || !y.crop || x.crop.base === y.crop.base) return;
    const n = neighbourNote(x.crop, y.crop);
    const k = [x.p.nl, y.p.nl].sort().join(' en ');
    if (n === 'slecht') bad.add(k); else if (n === 'goed') good.add(k);
  };
  lay.forEach((cs, si) => {
    const main = cs.filter((c) => c.teelt === 'hoofd');
    for (let i = 0; i + 1 < main.length; i++) pair(main[i], main[i + 1]);
    const next = (lay[si + 1] || []).filter((c) => c.teelt === 'hoofd');
    for (const a of main) for (const b of next) if (a.u0 < b.u1 && b.u0 < a.u1) pair(a, b);
  });
  out.push(bad.size
    ? { ok: false, label: 'Buren', text: `Liever niet naast elkaar: ${[...bad].join('; ')}.` }
    : { ok: true, label: 'Buren', text: good.size ? `Goede buren: ${[...good].slice(0, 4).join('; ')}.` : 'Geen slechte combinaties naast elkaar.' });
  // wisselteelt: zelfde groep als vorig jaar, of dezelfde familie in de afgelopen drie jaar
  const warn = [];
  lay.forEach((cs, si) => {
    const now = stripGroups(cs);
    if (now.perennial) return;
    for (let k = 1; k <= 3; k++) {
      const h = G.history[G.year - k]?.[si];
      if (!h) continue;
      const same = now.fam.filter((f) => h.fam?.includes(f) && f !== 'overig');
      if (same.length) { warn.push(`bed ${si + 1}: ${same.map((f) => FAMILIES[f].name.toLowerCase()).join(', ')} stonden er ${k === 1 ? 'vorig jaar' : `${k} jaar geleden`} ook`); break; }
    }
  });
  const hasHistory = Object.keys(G.history).length > 0;
  out.push(warn.length
    ? { ok: false, label: 'Wisselteelt', text: `${warn.join('; ')}. Wissel liever: dan krijgen ziekten en plagen minder kans.` }
    : { ok: hasHistory ? true : null, label: 'Wisselteelt', text: hasHistory ? 'Geen familie op dezelfde plek als de afgelopen drie jaar.' : 'Nog geen eerdere jaren. Begin na dit seizoen een nieuw seizoen; de app onthoudt dan wat waar stond.' });
  // zon
  const shade = all.filter((c) => bed.light && !lightFits(c.p.light, bed.light));
  out.push(shade.length ? { ok: false, label: 'Zon', text: `Te weinig zon voor ${[...new Set(shade.map((c) => c.p.nl))].join(', ')}.` } : { ok: true, label: 'Zon', text: bed.light ? 'Alle gewassen passen bij de zon in dit vak.' : 'Zon van het vak nog onbekend (stap 1).' });
  // kas en vorst
  const glass = [...new Set(all.filter((c) => c.crop.glass).map((c) => c.p.nl))];
  if (glass.length) out.push({ ok: null, label: 'Warmte', text: `${glass.join(', ')}: liefst in een kas of tegen een warme muur; buiten pas na de ijsheiligen (half mei).` });
  return out;
}

/** Voorstel voor volgend jaar: elke groep schuift één bed op in de volgorde van de wisselteelt. */
export function rotationAdvice(bed, roles) {
  const { strips, G } = stripsOf(bed);
  return strips.map((s) => {
    const g = stripGroups(stripLayout(s, G.strips[s.i]?.crops || [], roles));
    const nxt = g.rot.length === 1 ? ROTATION[g.rot[0]].next : null;
    return { i: s.i, now: g.rot.map((r) => ROTATION[r].name), next: nxt ? ROTATION[nxt].name : null, perennial: g.perennial };
  });
}

/** Seizoen afsluiten: wat er stond bewaren bij het jaar, en de bedden leegmaken (meerjarige gewassen blijven staan). */
export function newSeason(bed, roles) {
  const { strips, G } = stripsOf(bed);
  const snap = [];
  for (const s of strips) {
    const g = stripGroups(stripLayout(s, G.strips[s.i]?.crops || [], roles));
    snap[s.i] = { rot: g.rot, fam: g.fam, names: g.names };
  }
  bed.garden = {
    ...G,
    history: { ...G.history, [G.year]: snap },
    year: G.year + 1,
    strips: G.strips.map((st) => ({ crops: (st?.crops || []).filter((c) => plantById(roles[c.role]?.plant)?.crop?.perennial) })),
  };
}

/** Kalender: per gewas de maanden (voorzaaien, zaaien, planten, oogsten). */
export function calendar(bed, roles) {
  const seen = new Map();
  for (const x of gardenPlants(bed, roles)) {
    if (!x.c.crop || seen.has(x.role)) continue;
    seen.set(x.role, { name: x.c.p.nl, crop: x.c.crop });
  }
  return [...seen.values()];
}

export { monthsText };
