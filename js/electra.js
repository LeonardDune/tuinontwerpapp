// Tuinverlichting en elektra: kabels (als lijn getekend), aansluitpunten en lampen (stencils), en een overzicht
// met kabellengtes, lampen, vermogen en controles. Dit is een ontwerp, geen installatietekening: laat de aanleg van
// 230 V door een erkend installateur doen (NEN 1010).

import { STENCIL_MAP } from './stencils.js';

/** Soorten kabels en leidingen; kleuren en streepjes volgen ongeveer de gewoonte op installatietekeningen. */
export const CABLES = {
  k230: { name: 'Grondkabel 230 V (YMvK)', short: '230 V', color: '#c0392b', dash: [5, 2.5], depth: 'minstens 60 cm diep, met afdeklint erboven' },
  k12: { name: 'Laagspanning 12/24 V (in de grond)', short: '12/24 V', color: '#e08a1e', dash: [2.5, 1.5], depth: 'ondiep (±20 cm) mag' },
  k230b: { name: 'Kabel 230 V boven de grond (langs muur, pergola of in een boom)', short: '230 V boven', color: '#c0392b', dash: [], over: true, depth: 'UV-bestendige buitenkabel (bijv. H07RN-F), om de 30–50 cm vastzetten met kabelclips; buiten handbereik of in een buis' },
  k24b: { name: 'Laagspanning 12/24 V boven de grond', short: '12/24 V boven', color: '#e08a1e', dash: [], over: true, depth: 'UV-bestendige buitenkabel, vastzetten met clips; mag in een boom of langs een pergola' },
  buis: { name: 'Mantelbuis (leeg, voor later)', short: 'buis', color: '#7f8c8d', dash: [8, 2, 1, 2], depth: 'diep genoeg voor de kabel die er later in komt' },
  data: { name: 'Datakabel (buiten-UTP)', short: 'data', color: '#2e6fb5', dash: [1, 2], depth: 'in een mantelbuis' },
  ledstrip: { name: 'Ledstrip (12/24 V)', short: 'ledstrip', color: '#e3a92b', dash: [], strip: true, wattPerM: 10, depth: 'in een aluminium profiel; met een ledvoeding of Casambi-module' },
  lichtsnoer: { name: 'Lichtsnoer (prikkabel met lampjes)', short: 'lichtsnoer', color: '#d4a017', dash: [], depth: 'boven de grond, opgehangen of langs een rand', bulbs: 0.5 },
};

/** Lengte van een getekende lijn (m). */
export function lineLength(item) {
  const P = item.points || [];
  let L = 0;
  for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  if (item.kind === 'polygon' && P.length > 2) L += Math.hypot(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]);
  return L;
}

/** Kabel tekenen: gekleurde (gestreepte) lijn met het soort kabel en de lengte erbij. */
export function drawCable(g, item, rc, { paperToWorld, drawLabel }) {
  const C = CABLES[item.cable] || CABLES.k230;
  const P = item.points;
  if (!P || P.length < 2) return;
  const mm = paperToWorld(1, rc.scale);
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (C.strip) {
    // ledstrip: een gloed onder de lijn
    g.save(); g.strokeStyle = 'rgba(255, 214, 90, 0.45)'; g.lineWidth = Math.max(mm * 3, 0.12);
    g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); g.restore();
  }
  g.strokeStyle = item.color || C.color;
  g.lineWidth = mm * (item.cable === 'lichtsnoer' ? 0.35 : 0.5);
  g.setLineDash(C.dash.map((d) => d * mm));
  g.beginPath();
  P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  if (item.kind === 'polygon') g.closePath();
  g.stroke();
  g.setLineDash([]);
  // boven de grond: korte dwarsstreepjes om de meter (de bevestigingspunten)
  if (C.over) {
    g.strokeStyle = item.color || C.color;
    g.lineWidth = mm * 0.35;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) continue;
      const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, t = mm * 1.2;
      for (let s = 0.5; s < L; s += 1) {
        const x = a[0] + ((b[0] - a[0]) * s) / L, y = a[1] + ((b[1] - a[1]) * s) / L;
        g.beginPath(); g.moveTo(x - nx * t, y - ny * t); g.lineTo(x + nx * t, y + ny * t); g.stroke();
      }
    }
  }
  // lichtsnoer: lampjes om de halve meter
  if (C.bulbs) {
    g.fillStyle = '#ffd54a';
    g.strokeStyle = '#8a6d00';
    g.lineWidth = mm * 0.15;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = C.bulbs / 2; s < L; s += C.bulbs) {
        const x = a[0] + ((b[0] - a[0]) * s) / L, y = a[1] + ((b[1] - a[1]) * s) / L;
        g.beginPath(); g.arc(x, y, Math.max(0.03, mm * 0.6), 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
  }
  // eindpunten
  g.fillStyle = item.color || C.color;
  for (const p of [P[0], P.at(-1)]) { g.beginPath(); g.arc(p[0], p[1], mm * 0.6, 0, Math.PI * 2); g.fill(); }
  g.restore();
  // soort en lengte bij het langste stuk
  let best = 0, at = null, ang = 0;
  for (let i = 1; i < P.length; i++) {
    const L = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (L > best) { best = L; at = [(P[i][0] + P[i - 1][0]) / 2, (P[i][1] + P[i - 1][1]) / 2]; ang = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]); }
  }
  if (at && best > 1) {
    const off = mm * 2.2;
    drawLabel(g, `${C.short} · ${fmtM(lineLength(item))}`, [at[0] - Math.sin(ang) * off, at[1] + Math.cos(ang) * off], rc, false, 2, item.color || C.color);
  }
}

const fmtM = (m) => `${String(Math.round(m * 10) / 10).replace('.', ',')} m`;

/** Is dit stencil een lamp of een elektrisch aansluitpunt? */
export const isLight = (symbol) => !!STENCIL_MAP[symbol]?.light;
export const isDevice = (symbol) => !!STENCIL_MAP[symbol]?.power;
export const isCasambi = (symbol) => !!STENCIL_MAP[symbol]?.casambi;
export const isElectric = (symbol) => !!STENCIL_MAP[symbol]?.elec || isLight(symbol) || isDevice(symbol) || isCasambi(symbol);

/** Bediening van een lamp of ledstrip. */
export const CONTROLS = { '': 'Gewone bediening', casambi: 'Casambi Ready (zit in de lamp)', module: 'Met een Casambi-module' };

function distToSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Casambi in het ontwerp: aantallen, benodigde en geplaatste modules, en hoeveel losse groepen (netwerk). */
function casambi(lamps, cables, points) {
  const voltOf = (it) => it.volt ?? STENCIL_MAP[it.symbol].light.volt;
  const ctrlLamps = lamps.filter((it) => it.ctrl);
  const strips = cables.filter((c) => c.cable === 'ledstrip' && c.ctrl);
  const parts = points.filter((it) => isCasambi(it.symbol));
  const need = { 230: 0, 12: 0 }, have = { 230: 0, 12: 0 };
  for (const it of ctrlLamps) if (it.ctrl === 'module') need[voltOf(it) === 12 ? 12 : 230]++;
  need[12] += strips.length;
  for (const it of parts) { const c = STENCIL_MAP[it.symbol].casambi; if (c.kind === 'module') have[c.serves === 12 ? 12 : 230]++; }
  // netwerk: punten binnen ±15 m van elkaar vormen één groep
  const pts = [...ctrlLamps.map((it) => [it.x, it.y]), ...strips.map((c) => c.points[0]), ...parts.map((it) => [it.x, it.y])];
  const parent = pts.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) <= 15) parent[find(i)] = find(j);
  const groups = new Set(pts.map((_, i) => find(i))).size;
  const kind = (k) => parts.filter((it) => STENCIL_MAP[it.symbol].casambi.kind === k).length;
  return { nodes: pts.length, ready: ctrlLamps.filter((it) => it.ctrl === 'casambi').length, need, have, switches: kind('schakelaar'), sensors: kind('sensor'), gateway: kind('gateway'), groups };
}

/** Staat er een stopcontact vlakbij (binnen 1,5 m), waar een pomp of lamp met een stekker in kan? */
function nearPoint(it, points) {
  return points.some((p) => /^el_wcd/.test(p.symbol) && Math.hypot(p.x - it.x, p.y - it.y) <= 1.5);
}

/** Ligt dit punt op of vlak bij een kabel (die stroom levert)? */
function nearCable(p, cables, tol) {
  return cables.some((c) => {
    for (let i = 1; i < c.points.length; i++) if (distToSeg(p, c.points[i - 1], c.points[i]) <= tol) return true;
    return false;
  });
}

/**
 * Overzicht van de elektra in het ontwerp: kabels per soort (met 10% reserve), lampen (aantal, vermogen per spanning),
 * aansluitpunten, en controles.
 */
export function electraSummary(doc) {
  const cables = [], lamps = [], points = [], devices = [], ornaments = [];
  for (const l of doc.layers) {
    if (!l.visible) continue;
    for (const it of l.items) {
      if (it.type === 'shape' && it.cable) cables.push(it);
      else if (it.type === 'stencil' && isDevice(it.symbol)) devices.push(it);
      else if (it.type === 'stencil' && isElectric(it.symbol)) (isLight(it.symbol) ? lamps : points).push(it);
      if (it.type === 'stencil' && STENCIL_MAP[it.symbol]?.needsPump) ornaments.push(it);
    }
  }
  const byType = {};
  for (const c of cables) byType[c.cable] = (byType[c.cable] || 0) + lineLength(c);
  const cableRows = Object.entries(byType).map(([k, m]) => ({ key: k, name: CABLES[k]?.name || k, m, order: Math.ceil(m * 1.1), depth: CABLES[k]?.depth || '' }));
  const lampRows = new Map();
  let w230 = 0, w12 = 0;
  for (const it of lamps) {
    const def = STENCIL_MAP[it.symbol];
    const watt = it.watt ?? def.light.watt;
    const volt = it.volt ?? def.light.volt;
    const k = `${def.name}|${volt}`;
    const r = lampRows.get(k) || { name: def.name, volt, watt, n: 0 };
    r.n++;
    lampRows.set(k, r);
    if (volt === 12) w12 += watt; else if (volt === 230) w230 += watt;
  }
  const devRows = new Map();
  for (const it of devices) {
    const def = STENCIL_MAP[it.symbol];
    const watt = it.watt ?? def.power.watt, volt = it.volt ?? def.power.volt;
    const k = `${def.name}|${volt}|${watt}`;
    const r = devRows.get(k) || { name: def.name, volt, watt, n: 0 };
    r.n++;
    devRows.set(k, r);
    if (volt === 12) w12 += watt; else if (volt === 230) w230 += watt;
  }
  for (const c of cables) if (c.cable === 'ledstrip') w12 += Math.round(lineLength(c) * CABLES.ledstrip.wattPerM);
  for (const c of cables) if (c.cable === 'lichtsnoer') w230 += Math.round(lineLength(c) / CABLES.lichtsnoer.bulbs) * 1;
  const pointRows = new Map();
  for (const it of points) { const n = STENCIL_MAP[it.symbol].name; pointRows.set(n, (pointRows.get(n) || 0) + 1); }
  // controles
  const checks = [];
  const powered = cables.filter((c) => ['k230', 'k12', 'k230b', 'k24b'].includes(c.cable));
  const voltOf = (it) => it.volt ?? (STENCIL_MAP[it.symbol].light || STENCIL_MAP[it.symbol].power).volt;
  // binnenlampen hangen aan de installatie van het huis: die tellen hier niet mee
  const loose = [...lamps, ...devices].filter((it) => voltOf(it) && !STENCIL_MAP[it.symbol].light?.inside && !nearCable([it.x, it.y], powered, 0.6) && !nearPoint(it, points));
  if (lamps.length || devices.length) checks.push(loose.length ? { ok: false, label: 'Aangesloten', text: `${loose.length} lamp${loose.length > 1 ? 'en of apparaten' : ' of apparaat'} zonder kabel ernaartoe (${[...new Set(loose.map((it) => STENCIL_MAP[it.symbol].name.toLowerCase()))].join(', ')}). Teken een kabel tot aan de lamp of het apparaat, of zet er een stopcontact bij.` } : { ok: true, label: 'Aangesloten', text: 'Alle lampen en apparaten hebben stroom.' });
  // waterornamenten die een pomp nodig hebben
  const pumps = devices.filter((it) => STENCIL_MAP[it.symbol].power.kind === 'pomp');
  const dry = ornaments.filter((o) => !pumps.some((p) => Math.hypot(p.x - o.x, p.y - o.y) <= Math.max(o.w || 1, o.h || 1) / 2 + 1.5));
  if (ornaments.length) checks.push(dry.length ? { ok: false, label: 'Pompen', text: `${dry.map((o) => STENCIL_MAP[o.symbol].name).join(', ')}: nog geen pomp. Zet een fonteinpomp (Stencils ▸ Water) in of bij het waterornament.` } : { ok: true, label: 'Pompen', text: 'Elk waterornament heeft een pomp.' });
  const has12 = [...lamps, ...devices].some((it) => voltOf(it) === 12) || byType.k12 || byType.k24b;
  const trafo = points.some((it) => it.symbol === 'el_trafo');
  if (has12) checks.push(trafo ? { ok: true, label: 'Trafo', text: `12/24 V met een trafo; totaal ±${w12} W (kies een trafo van minstens ${Math.ceil((w12 * 1.25) / 10) * 10} W).` } : { ok: false, label: 'Trafo', text: 'Er zijn 12/24 V-lampen of -kabels, maar geen trafo. Zet een trafo bij een buitenstopcontact of in de buitenkast.' });
  const hasSource = points.some((it) => STENCIL_MAP[it.symbol].elec?.source);
  if (cables.some((c) => c.cable === 'k230' || c.cable === 'k230b') || lamps.length) checks.push(hasSource ? { ok: true, label: 'Aansluiting', text: 'Er is een aansluiting op het huis (meterkast of buitenkast).' } : { ok: null, label: 'Aansluiting', text: 'Waar komt de stroom vandaan? Zet de aansluiting in de meterkast of een buitenkast in de tekening.' });
  if (byType.k230 || byType.k230b) checks.push({ ok: null, label: 'Veiligheid', text: `Buiten 230 V: altijd achter een aardlekschakelaar (30 mA)${byType.k230 ? ', grondkabel YMvK minstens 60 cm diep met afdeklint' : ''}${byType.k230b ? ', boven de grond een UV-bestendige kabel (H07RN-F), goed vastgezet en buiten handbereik of in een buis' : ''}, aansluitingen spatwaterdicht (IP44 of beter, grondspots IP67). Laat het door een erkend installateur aanleggen.` });
  // Casambi: draadloos bedienbare lampen en ledstrips, modules, schakelaars en sensoren, en of ze elkaar bereiken
  const cas = casambi(lamps, cables, points);
  if (cas.nodes) {
    const need = cas.need[230] + cas.need[12], have = cas.have[230] + cas.have[12];
    const parts = [];
    if (cas.ready) parts.push(`${cas.ready} Casambi Ready`);
    if (need) parts.push(`${need} met een module (${[cas.need[230] ? `${cas.need[230]} × dimmer 230 V` : '', cas.need[12] ? `${cas.need[12]} × ledsturing 12/24 V` : ''].filter(Boolean).join(', ')})`);
    checks.push({ ok: cas.groups <= 1 ? true : false, label: 'Casambi', text: `${parts.join(', ') || 'Casambi-onderdelen'}${cas.switches ? `, ${cas.switches} schakelaar${cas.switches > 1 ? 's' : ''}` : ''}${cas.sensors ? `, ${cas.sensors} sensor${cas.sensors > 1 ? 'en' : ''}` : ''}. ${cas.groups <= 1 ? 'Alle Casambi-punten bereiken elkaar (netwerk via Bluetooth, tot ±15 m tussen twee punten).' : `Niet alles bereikt elkaar: ${cas.groups} losse groepen (meer dan ±15 m ertussen). Zet er een Casambi-lamp of -module tussen.`}` });
    if (need > have) checks.push({ ok: null, label: 'Casambi-modules', text: `Nog ${need - have} module${need - have > 1 ? 's' : ''} te plaatsen (Stencils ▸ Elektra): ${[cas.need[230] > cas.have[230] ? `${cas.need[230] - cas.have[230]} × dimmer 230 V` : '', cas.need[12] > cas.have[12] ? `${cas.need[12] - cas.have[12]} × ledsturing 12/24 V` : ''].filter(Boolean).join(', ')}.` });
  }
  return { casambi: cas, cables: cableRows, lamps: [...lampRows.values()], devices: [...devRows.values()], points: [...pointRows.entries()].map(([name, n]) => ({ name, n })), w230, w12, checks };
}
