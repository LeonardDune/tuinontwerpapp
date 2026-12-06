// Tekenen, raken, begrenzen en transformeren van items.

import { drawStones, stonesOutline, hitStones } from './scatter.js';
import { arcParams } from './arc.js';
import { BRUSHES, strokePath, grainPattern } from './brushes.js';
import { hatchPattern, HATCHES } from './patterns.js';
import { drawFence } from './fences.js';
import { bondPattern } from './bonds.js';
import { drawStencil, STENCIL_MAP } from './stencils.js';
import { getImage } from './assets.js';
import {
  drawRoleSymbol, rolesMap, layoutPoints, roleDiameter, plantOutline, hitPlant, shapePolygon, monthState, plantCount, isBed, BED_TYPES,
  roleLayer, layerIndex, seasonalPoints,
} from './planting.js';
import { isVegBed, stripsOf, stripLayout, at } from './moestuin.js';
import { FAMILIES } from './groenten.js';
import { wishHex, wishText, wishOrder, groupLayerIndex } from './wish.js';
import { drawPlant as drawPlantImpression } from './plantdraw.js';
import { paperToWorld } from './model.js';
import { wallShape } from './walls.js';
import { formatLength, formatArea } from './units.js';
import {
  dist, bbox, distToSegment, pointInPolygon, polygonArea, polygonCentroid, matApply, rotate,
} from './geom.js';
import { drawCable } from './electra.js';

const pathCache = new WeakMap();

export function invalidate(item) {
  pathCache.delete(item);
}

function hexA(color, a) {
  const c = (color || '#000000').replace('#', '');
  const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

// ---------------------------------------------------------------- tekenen

/**
 * rc: { doc, scale, zoom }  — zoom = px per meter (voor schermafhankelijke details)
 */
export function drawItem(g, item, rc) {
  // lagen van de beplantingspiramide ('overtrekpapier'): hogere lagen even verbergen
  if (rc.layerMax != null && aboveLayer(item, rc)) return;
  const op = item.opacity ?? 1;
  if (op < 1 && item.type !== 'stroke') {
    // doorzichtigheid per element (penseelstreken regelen dat zelf, samen met de penseeldekking)
    g.save();
    g.globalAlpha *= op;
    drawItemInner(g, item, rc);
    g.restore();
    return;
  }
  drawItemInner(g, item, rc);
}

function drawItemInner(g, item, rc) {
  switch (item.type) {
    case 'stroke': return drawStroke(g, item, rc);
    case 'shape': return drawShape(g, item, rc);
    case 'dim':
      if (item.kind === 'area') return drawAreaLabel(g, item, rc);
      return drawDim(g, item.a, item.b, item.offset || 0, rc, { color: item.color });
    case 'stencil':
      if (item.role && rc.month) drawStencilMonth(g, item, rc);
      // poort in een hek: het hek laat zelf een opening open, dus geen 'gum' in papierkleur
      // alleen in een (zichtbare, gemetselde) muur gumt een deur of poort de muur weg; in een hek of los
      // in de tuin niet, anders wordt wat eronder ligt (gras, bestrating) wit
      return drawStencil(g, item, paperToWorld(0.25, rc.scale), rc.paper, { noMask: rc.wallIds ? !(item.wallId && rc.wallIds.has(item.wallId)) : false });
    case 'text': return drawText(g, item, rc);
    case 'image': return drawImage(g, item, rc);
    case 'plant': return drawPlant(g, item, rc);
    case 'stones': return drawStones(g, item);
  }
}

/** Bouwsteen van een boom met een eigen stencil (bijv. lijsterbes): teken het stencil, zodat hij overal hetzelfde oogt. */
function drawRoleStencil(g, r, x, y, d, rc) {
  const def = r.stencil && STENCIL_MAP[r.stencil];
  if (!def || !def.round) return false;
  drawStencil(g, { type: 'stencil', symbol: r.stencil, x, y, w: d, h: d, rot: 0, color: def.color }, paperToWorld(0.25, rc.scale), rc.paper, { noMask: true });
  return true;
}

function drawPlant(g, item, rc) {
  const roles = rc.roles || rolesMap(rc.doc);
  const r = roles[item.role];
  if (!r) return;
  if (rc.plantView !== 'symbolen' && drawRoleStencil(g, r, item.x, item.y, item.d, rc)) return;
  if (rc.plantView === 'symbolen') drawRoleSymbol(g, r, item.x, item.y, item.d, rc.month || null, paperToWorld(0.2, rc.scale));
  else drawPlantImpression(g, r, item.x, item.y, item.d, { month: rc.month || null, lw: paperToWorld(0.15, rc.scale), pxPerM: rc.zoom * (rc.dpr || 1) });
}

const HEIGHT_RANK = { bodem: 0, laag: 1, middel: 2, hoog: 3, xhoog: 4 };

/** Planten in een vak als impressie: iets verschoven en verschillend van maat, lage planten eerst. */
function drawImpressions(g, pts, rc, lw) {
  const sorted = [...pts].sort((a, b) => (HEIGHT_RANK[a.role.height] ?? 1) - (HEIGHT_RANK[b.role.height] ?? 1) || a.y - b.y);
  const pxPerM = rc.zoom * (rc.dpr || 1);
  for (const p of sorted) {
    const h = Math.sin(p.x * 12.9898 + p.y * 78.233) * 43758.5453, f = h - Math.floor(h);
    const h2 = Math.sin(p.x * 39.346 + p.y * 11.135) * 24634.6345, f2 = h2 - Math.floor(h2);
    const d = roleDiameter(p.role) * (0.92 + f * 0.26);
    const x = p.x + (f - 0.5) * d * 0.22, y = p.y + (f2 - 0.5) * d * 0.22;
    if (!drawRoleStencil(g, p.role, x, y, d, rc)) drawPlantImpression(g, p.role, x, y, d, { month: rc.month || null, lw, pxPerM });
  }
}

/** Ligt deze plant (of groep) in een laag van de piramide boven wat er nu getoond wordt? */
function aboveLayer(item, rc) {
  const roles = rc.roles || rolesMap(rc.doc);
  if (item.type === 'plant' || (item.type === 'stencil' && item.role)) return !!roles[item.role] && layerIndex(roleLayer(roles[item.role])) > rc.layerMax;
  if (item.type === 'shape' && item.group) return groupLayerIndex(item, roles) > rc.layerMax;
  return false;
}

/** Planten van een vak of groep zonder de lagen boven wat er getoond wordt. */
function byLayer(pts, rc) {
  if (rc.layerMax == null) return pts;
  return pts.filter((p) => layerIndex(roleLayer(p.role)) <= rc.layerMax);
}

const layoutCache = new WeakMap();

/** Plantposities van een vak of groep, gecachet zolang vorm, mix en bouwstenen gelijk blijven. */
function cachedLayout(item, poly, rc, exclude, clip) {
  const roles = rc.roles || rolesMap(rc.doc);
  const key = JSON.stringify([item.points, item.planting?.mix, exclude, clip ? clip.length : 0, rc.rolesKey || '']);
  const hit = layoutCache.get(item);
  if (hit && hit.key === key) return hit.pts;
  let pts = layoutPoints(poly, item.planting?.mix, roles, item.id, exclude);
  if (clip) pts = pts.filter((p) => pointInPolygon([p.x, p.y], clip));
  layoutCache.set(item, { key, pts });
  return pts;
}

/** Kleur van een mix in de gekozen maand (gewogen naar het grootste aandeel). */
function mixColor(mix, rc) {
  const roles = rc.roles || rolesMap(rc.doc);
  let best = null, bw = -1;
  for (const m of mix || []) {
    const r = roles[m.role];
    if (!r || m.w <= bw) continue;
    const st = rc.month ? monthState(r, rc.month) : { color: r.color };
    best = st.color || '#c9c2b0';
    bw = m.w;
  }
  return best || '#9fb98a';
}

function mixCodes(mix, rc) {
  const roles = rc.roles || rolesMap(rc.doc);
  return (mix || []).filter((m) => roles[m.role]).map((m) => roles[m.role].code).join('+');
}

/** Ondergrond van een plantvak. */
export const SOILS = {
  aarde: { name: 'Aarde', hatch: 'aarde', alpha: 0.7 },
  donker: { name: 'Donkere aarde / compost', hatch: 'aarde', alpha: 0.95 },
  schors: { name: 'Boomschors', hatch: 'houtsnippers', alpha: 0.6, joint: '#5a4330' },
  grind: { name: 'Grind', hatch: 'grind', alpha: 0.7, joint: '#77705f' },
  licht: { name: 'Licht (geen kleur)' },
};

/** Plantvak: rand, basismix (zonder de groepen) als symbolen of als vlak met code en aantal. */
function drawBed(g, item, rc) {
  const roles = rc.roles || rolesMap(rc.doc);
  const poly = shapePolygon(item);
  const groups = (rc.groupsByBed?.[item.id] || []).map((gr) => shapePolygon(gr));
  const view = rc.plantViews?.[item.id] || rc.plantView || 'planten';
  const lw = paperToWorld(0.15, rc.scale);
  g.save();
  tracePath(g, item);
  const mix = item.planting?.mix || [];
  // ondergrond: aarde (standaard), boomschors, grind of licht (zoals vroeger)
  const soil = SOILS[item.soil || 'aarde'] || SOILS.aarde;
  if (soil.hatch) {
    const hd = HATCHES[soil.hatch];
    g.save();
    g.fillStyle = mixHex(hd.bg, rc.paper || '#fbfaf6', 1 - soil.alpha); g.fill();
    g.globalAlpha *= soil.alpha;
    const pat = hatchPattern(g, soil.hatch, soil.joint || hd.joint || '#4f3a28', 0, item.points[0]);
    if (pat) { g.fillStyle = pat; g.fill(); }
    g.restore();
  } else {
    g.fillStyle = 'rgba(122, 154, 90, 0.10)';
    g.fill();
  }
  if (view === 'groepen' && mix.length) {
    g.fillStyle = hexA(mixColor(mix, rc), 0.18);
    g.fill();
  }
  // schets: type plantvak (bodembedekkers, laag, middel, hoog) zolang er nog geen bouwstenen in zitten
  const bt = BED_TYPES[item.btype];
  if (bt?.cover) {
    // bodembedekkers en beloopbaar groen dekken het hele vak af: geen aarde meer te zien
    g.save();
    tracePath(g, item);
    g.fillStyle = mixHex(bt.cover, rc.paper || '#fbfaf6', 0.1);
    g.fill();
    if (bt.texture) {
      const pat = hatchPattern(g, bt.texture, '#5f8a45', 0, item.points[0]);
      if (pat) { g.globalAlpha *= 0.7; g.fillStyle = pat; g.fill(); }
    }
    g.restore();
  }
  // 'grond' (3D): alleen de bodem, de planten staan er in 3D op
  if (isVegBed(item) && view !== 'grond') drawGarden(g, item, rc, lw, roles);
  else if (bt && bt.spacing && view !== 'grond' && (!mix.length || view === 'groepen')) drawBedSketch(g, item, poly, groups, bt, rc, lw);
  if (view !== 'groepen' && view !== 'grond') {
    g.save();
    // planten groeien over de rand van het vak heen, tenzij strak binnen de rand gevraagd is
    if (item.clipPlants) g.clip();
    const pts = seasonalPoints(byLayer(cachedLayout(item, poly, rc, groups), rc), item, rc.month, rc.roles || rolesMap(rc.doc));
    if (view === 'symbolen') for (const p of pts) drawRoleSymbol(g, p.role, p.x, p.y, roleDiameter(p.role) * 0.95, rc.month || null, lw, { alpha: 0.6 });
    else drawImpressions(g, pts, rc, lw);
    g.restore();
  }
  if (item.stroke !== false && view !== 'grond') {
    tracePath(g, item);
    g.strokeStyle = item.color || '#3f7a2e';
    g.lineWidth = item.width || paperToWorld(0.3, rc.scale);
    g.setLineDash([g.lineWidth * 4, g.lineWidth * 2]);
    g.globalAlpha *= item.strokeAlpha ?? 1;
    g.stroke();
  }
  g.restore();
  if (view === 'groepen' && mix.length && rc.bedAreas?.[item.id] != null) {
    const n = plantCount(rc.bedAreas[item.id], mix, roles);
    drawLabel(g, `${mixCodes(mix, rc)} · ${n} st.`, labelPoint(poly, groups), rc, false, 2.2, '#2f4a25');
  }  // naam en type van het vak (boven het label met de mix, als dat er staat)
  const mixLabel = view === 'groepen' && mix.length && rc.bedAreas?.[item.id] != null;
  bedLabel(g, item, poly, groups, bt && (!mix.length || view === 'groepen') ? bt : null, rc, mixLabel ? paperToWorld(4.5, rc.scale) : 0);

}

/** Moestuinvak: bedden met paden ertussen, per gewas de rijen met plantjes in de kleur van de familie. */
function drawGarden(g, item, rc, lw, roles) {
  const { F, strips, G } = stripsOf(item);
  const quad = (u0, u1, v0, v1) => { const P = [at(F, u0, v0), at(F, u1, v0), at(F, u1, v1), at(F, u0, v1)]; g.beginPath(); g.moveTo(...P[0]); for (const q of P.slice(1)) g.lineTo(...q); g.closePath(); };
  g.save();
  tracePath(g, item);
  g.fillStyle = 'rgba(214, 196, 160, 0.55)'; // paden
  g.fill();
  for (const st of strips) {
    quad(st.u0, st.u1, st.v0, st.v1);
    g.fillStyle = 'rgba(120, 88, 58, 0.38)';
    g.fill();
    g.lineWidth = lw * 0.6; g.strokeStyle = 'rgba(90, 64, 40, 0.6)'; g.stroke();
    for (const c of stripLayout(st, G.strips[st.i]?.crops || [], roles)) {
      if (c.teelt !== 'hoofd' || !c.crop) continue;
      const col = FAMILIES[c.crop.family]?.color || '#6b9c5a';
      const dv = st.w / c.rows, du = c.len / c.perRow;
      const r = Math.max(0.025, Math.min(dv, du, (c.crop.inrow / 100) * 1.4) * 0.42);
      g.fillStyle = hexA(col, 0.75);
      g.strokeStyle = hexA(col, 0.9);
      for (let k = 0; k < c.rows; k++) {
        const v = st.v0 + (k + 0.5) * dv;
        g.lineWidth = lw * 0.5;
        g.beginPath(); g.moveTo(...at(F, c.u0 + du * 0.3, v)); g.lineTo(...at(F, c.u1 - du * 0.3, v)); g.stroke();
        if (c.perRow <= 400) for (let j = 0; j < c.perRow; j++) { const [x, y] = at(F, c.u0 + (j + 0.5) * du, v); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
      }
      // scheiding tussen gewassen in hetzelfde bed
      g.lineWidth = lw * 0.6; g.strokeStyle = 'rgba(90, 64, 40, 0.7)';
      g.beginPath(); g.moveTo(...at(F, c.u1, st.v0)); g.lineTo(...at(F, c.u1, st.v1)); g.stroke();
    }
  }
  g.restore();
  // namen van de gewassen
  for (const st of strips) {
    for (const c of stripLayout(st, G.strips[st.i]?.crops || [], roles)) {
      if (c.teelt !== 'hoofd' || !c.p || c.len < 0.4) continue;
      drawLabel(g, c.p.nl.replace(/ '.*$/, ''), at(F, (c.u0 + c.u1) / 2, (st.v0 + st.v1) / 2), rc, false, 2, '#2f2a1d');
    }
  }
}

/** Schetssymbolen voor het type plantvak: hoe hoger, hoe grotere en donkerdere bollen. */
function drawBedSketch(g, item, poly, groups, bt, rc, lw) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of poly) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const sp = bt.spacing, n = ((maxX - minX) / sp + 1) * ((maxY - minY) / sp + 1);
  if (n > 6000) return; // heel groot vak op een kleine schaal: alleen de kleur en het label
  let seed = 1 + (item.id || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.save();
  if (item.clipPlants) { tracePath(g, item); g.clip(); }
  // de schets: plantmassa's in groentinten (nog zonder bloei), getekend zoals de planten zelf
  const shape = { bodem: 'mat', laag: 'kussen', middel: 'kussen', hoog: 'rechtop', heesters: 'heester' }[item.btype] || 'kussen';
  const greens = [bt.color, mixHex(bt.color, '#ffffff', 0.18), mixHex(bt.color, '#1f3a14', 0.22)];
  const pxPerM = rc.zoom * (rc.dpr || 1);
  const pts = [];
  let row = 0;
  for (let y = minY + sp * 0.4; y <= maxY; y += sp * 0.87, row++) {
    for (let x = minX + sp * 0.4 + (row % 2) * sp * 0.5; x <= maxX; x += sp) {
      const px = x + (rnd() - 0.5) * sp * 0.35, py = y + (rnd() - 0.5) * sp * 0.35;
      const r = bt.r * (0.85 + rnd() * 0.35), tint = greens[Math.floor(rnd() * greens.length)];
      if (!pointInPolygon([px, py], poly) || groups.some((q) => pointInPolygon([px, py], q))) continue;
      // hoog: af en toe een losse, rechtopgaande pol tussen de bollen
      pts.push({ x: px, y: py, d: r * 2.15, spec: { shape: shape === 'rechtop' && rnd() < 0.5 ? 'kussen' : shape, foliageColor: tint, bloom: [], form: 'blad' } });
    }
  }
  pts.sort((p, q) => p.y - q.y);
  for (const p of pts) drawPlantImpression(g, p.spec, p.x, p.y, p.d, { lw, pxPerM });
  g.restore();
}

/**
 * Label van een plantvak: de naam (als die er is) en het type, zo lang als in het vak past.
 * dy: verschuiving omhoog in meters (als er al een ander label op die plek staat).
 */
function bedLabel(g, item, poly, groups, bt, rc, dy = 0) {
  if (rc.zoom * Math.sqrt(Math.abs(polygonArea(poly))) < 40) return;
  let minX = Infinity, maxX = -Infinity;
  for (const [x] of poly) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
  const wpx = (maxX - minX) * rc.zoom;
  const types = bt ? [`${bt.name} (${bt.range})`, `${bt.label} ${bt.range}`, bt.label, bt.short] : [];
  const name = (item.name || '').trim();
  const cands = name ? [...types.map((t) => `${name} · ${t}`), name] : types;
  const txt = cands.find((t) => t.length * 7.5 < wpx * 0.9) || (name ? name : null);
  if (!txt) return;
  const p = labelPoint(poly, groups);
  drawLabel(g, txt, [p[0], p[1] - dy], rc, false, 2.2, '#2f4a25');
}

/** Punt in het vak buiten de groepen voor het label. */
function labelPoint(poly, groups) {
  const c = polygonCentroid(poly);
  const free = (p) => pointInPolygon(p, poly) && !groups.some((q) => pointInPolygon(p, q));
  if (free(c)) return c;
  const b = bbox(poly);
  const n = 12;
  let best = c, bd = Infinity;
  for (let i = 1; i < n; i++) {
    for (let j = 1; j < n; j++) {
      const p = [b.minX + ((b.maxX - b.minX) * i) / n, b.minY + ((b.maxY - b.minY) * j) / n];
      if (!free(p)) continue;
      const d = dist(p, c);
      if (d < bd) { bd = d; best = p; }
    }
  }
  return best;
}

/** Groep binnen een plantvak: begrensd door het vak, eigen mix. */
function drawGroup(g, item, rc) {
  const roles = rc.roles || rolesMap(rc.doc);
  const bed = rc.bedsById?.[item.bedId];
  const bedPoly = bed ? shapePolygon(bed) : null;
  const poly = shapePolygon(item);
  const view = rc.plantViews?.[item.bedId] || rc.plantView || 'planten';
  const mix = item.planting?.mix || [];
  if (item.wish && !mix.filter((m) => roles[m.role]).length) return drawWish(g, item, rc, bed, poly);
  const color = mixColor(mix, rc);
  const lw = paperToWorld(0.15, rc.scale);
  g.save();
  // het vlak van de groep blijft binnen het vak; de planten zelf mogen eroverheen groeien
  g.save();
  if (bed) {
    tracePath(g, bed);
    g.clip();
  }
  tracePath(g, item);
  g.fillStyle = hexA(color, view === 'groepen' ? 0.45 : view === 'symbolen' ? 0.12 : 0.05);
  g.fill();
  g.restore();
  if (view !== 'groepen') {
    g.save();
    if (bed?.clipPlants) { tracePath(g, bed); g.clip(); tracePath(g, item); g.clip(); }
    // latere groepen in hetzelfde vak liggen erboven
    const later = (rc.groupsByBed?.[item.bedId] || []);
    const idx = later.indexOf(item);
    const exclude = idx >= 0 ? later.slice(idx + 1).map((q) => shapePolygon(q)) : [];
    const pts = seasonalPoints(byLayer(cachedLayout(item, poly, rc, exclude, bedPoly), rc), item, rc.month, rc.roles || rolesMap(rc.doc));
    if (view === 'symbolen') for (const p of pts) drawRoleSymbol(g, p.role, p.x, p.y, roleDiameter(p.role) * 0.95, rc.month || null, lw, { alpha: 0.75 });
    else drawImpressions(g, pts, rc, lw);
    g.restore();
  }
  tracePath(g, item);
  g.strokeStyle = view === 'groepen' ? hexA('#2f4a25', 0.7) : hexA('#2f4a25', view === 'symbolen' ? 0.45 : 0.2);
  g.lineWidth = paperToWorld(0.2, rc.scale);
  if (item.stroke !== false) { g.globalAlpha *= item.strokeAlpha ?? 1; g.stroke(); }
  g.restore();
  if (view === 'groepen' && mix.length) {
    const A = rc.groupAreas?.[item.id] ?? polygonArea(poly);
    const n = plantCount(A, mix, roles);
    drawLabel(g, `${mixCodes(mix, rc)} · ${n}`, polygonCentroid(poly), rc, false, 2.2, '#1d2b36');
  }
}

/** Wensvakje zonder plant: gestippelde rand, vlak in de gewenste kleur, nummer en wens. */
function drawWish(g, item, rc, bed, poly) {
  const col = wishHex(item.wish);
  g.save();
  g.save();
  if (bed) { tracePath(g, bed); g.clip(); }
  tracePath(g, item);
  g.fillStyle = hexA(col, 0.32);
  g.fill();
  g.restore();
  tracePath(g, item);
  const lw = paperToWorld(0.3, rc.scale);
  g.lineWidth = lw;
  g.setLineDash([lw * 3, lw * 2]);
  g.strokeStyle = '#6b5a32';
  g.stroke();
  g.restore();
  const order = wishOrder(rc.groupsByBed?.[item.bedId] || [item]);
  const nr = order.indexOf(item) + 1;
  const c = polygonCentroid(poly);
  let minX = Infinity, maxX = -Infinity;
  for (const [x] of poly) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
  const wpx = (maxX - minX) * rc.zoom;
  const full = `${nr ? nr + '. ' : ''}${wishText(item.wish, true)}`;
  drawLabel(g, full.length * 7 < wpx * 0.9 ? full : nr ? `${nr}` : '?', c, rc, true, 2.2, '#4a3a1a');
}

/** Maandkleur van een plantstencil met bouwsteen: zachte waas over het stencil. */
function drawStencilMonth(g, item, rc) {
  const roles = rc.roles || rolesMap(rc.doc);
  const r = roles[item.role];
  if (!r || !rc.month) return;
  const st = monthState(r, rc.month);
  g.save();
  g.translate(item.x, item.y);
  g.rotate(item.rot || 0);
  g.beginPath();
  g.ellipse(0, 0, item.w / 2, item.h / 2, 0, 0, Math.PI * 2);
  if (st.color) {
    g.fillStyle = hexA(st.color, st.kind === 'bloei' ? 0.45 : 0.25);
    g.fill();
  } else {
    g.setLineDash([item.w / 30, item.w / 30]);
    g.strokeStyle = 'rgba(90,90,90,0.4)';
    g.lineWidth = paperToWorld(0.2, rc.scale);
    g.stroke();
  }
  g.restore();
}

function drawStroke(g, item, rc) {
  const brush = BRUSHES[item.brush] || BRUSHES.pen;
  let path = pathCache.get(item);
  if (!path) {
    path = strokePath(item.points, brush, item.width);
    pathCache.set(item, path);
  }
  g.save();
  g.globalAlpha *= brush.alpha * (item.opacity ?? 1);
  if (brush.composite) g.globalCompositeOperation = brush.composite;
  if (brush.texture === 'grain') {
    const pat = grainPattern(g, item.color);
    // Korrel in schermruimte houden, zodat het potlood er bij elke zoom hetzelfde uitziet.
    const m = g.getTransform();
    pat.setTransform(m.inverse());
    g.fillStyle = pat;
  } else {
    g.fillStyle = item.color;
  }
  if (brush.soft) {
    g.shadowColor = item.color;
    g.shadowBlur = Math.max(2, item.width * rc.zoom * rc.dpr * 0.35);
  }
  g.fill(path, 'nonzero');
  g.restore();
  if (item.dims && item.points.length > 1) {
    const a = item.points[0], b = item.points[item.points.length - 1];
    drawDim(g, a, b, (item.dimSide || 1) * paperToWorld(4, rc.scale), rc, { extension: false });
  }
}

function tracePath(g, item) {
  const pts = item.points;
  g.beginPath();
  if (item.kind === 'circle') {
    const r = dist(pts[0], pts[1]);
    g.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2);
    return;
  }
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  if (item.kind === 'polygon') g.closePath();
}

function drawShape(g, item, rc) {
  if (item.points.length < 2) return;
  if (item.cable) return drawCable(g, item, rc, { paperToWorld, drawLabel });
  if (item.wall) return drawWall(g, item, rc);
  if (item.group) return drawGroup(g, item, rc);
  if (isBed(item)) return drawBed(g, item, rc);
  let nameLabel = '';
  g.save();
  tracePath(g, item);
  const closed = item.kind === 'polygon' || item.kind === 'circle';
  if (closed && rc.plantView === 'grond' && item.hatch === 'gras') {
    // 3D: gazon als groene, wat vlekkerige grond (de grassprieten staan er in 3D op)
    g.fillStyle = '#6f8f48';
    g.fill();
    g.save();
    g.clip();
    let seed = 1 + Math.abs(Math.round(item.points[0][0] * 131 + item.points[0][1] * 977));
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pts = item.kind === 'circle' ? [item.points[0]] : item.points;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    if (item.kind === 'circle') { const r = Math.hypot(item.points[1][0] - item.points[0][0], item.points[1][1] - item.points[0][1]); minX -= r; minY -= r; maxX += r; maxY += r; }
    const n = Math.min(20000, (maxX - minX) * (maxY - minY) * 25);
    for (let i = 0; i < n; i++) {
      g.fillStyle = ['#5e7f3a', '#7f9f52', '#68893f', '#86a35a'][i % 4];
      g.globalAlpha = 0.35;
      g.beginPath();
      g.arc(minX + rnd() * (maxX - minX), minY + rnd() * (maxY - minY), 0.05 + rnd() * 0.12, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    g.restore();
    return;
  }
  if (closed && item.fill) {
    g.fillStyle = hexA(item.fill, item.fillAlpha ?? 0.35);
    g.fill();
  }
  if (closed && item.hatch === 'bond' && item.bond) {
    // verband als bouwsteen: berekend uit steenmaat, voeg, kleur en afwerking (dicht)
    const pat = bondPattern(g, item.bond, hatchAngle(item), item.points[0]);
    if (pat) { g.save(); g.fillStyle = pat; g.fill(); g.restore(); }
    nameLabel = (item.name || '').trim();
  } else if (closed && item.hatch && item.hatch !== 'none') {
    const hd = HATCHES[item.hatch];
    if ((hd?.bg || item.matColor) && !item.fill) {
      // kleur van het materiaal (klinkerrood, grind, gras …). Dicht: wat eronder ligt is niet te zien
      // (doorzichtig maken kan met Dekking). Alleen overkappingen (glas, lamellen) blijven doorschijnend.
      const paper = rc.paper || '#fbfaf6';
      g.save();
      if (hd?.group === 'Overkapping') { g.globalAlpha *= item.matColor ? 0.85 : 0.45; g.fillStyle = item.matColor || hd.bg; } else g.fillStyle = mixHex(item.matColor || hd.bg, paper, rc.plantView === 'grond' ? 0 : item.matColor ? 0.15 : hd?.strong ? 0.2 : 0.55);
      g.fill();
      g.restore();
    }
    const joint = item.hatchColor || hd?.joint || item.color;
    const pat = hd?.radial ? null : hatchPattern(g, item.hatch, joint, hatchAngle(item), item.points[0]);
    if (hd?.radial) drawRadialPaving(g, item, hd.size, rc);
    if (pat) {
      g.save();
      g.globalAlpha *= hd?.joint ? 1 : 0.75; // een gevulde voeg in volle kleur
      g.fillStyle = pat;
      g.fill();
      g.restore();
    }
  }
  if (closed && item.border && BORDERS[item.border] && item.kind === 'polygon') { drawBorder(g, item); tracePath(g, item); }
  if (item.width > 0 && item.stroke !== false && (item.strokeAlpha ?? 1) > 0) {
    g.globalAlpha *= item.strokeAlpha ?? 1; // de omtrek apart doorzichtig (de vulling niet)
    g.strokeStyle = item.color;
    g.lineWidth = item.width;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    if (item.dash) g.setLineDash([item.width * 4, item.width * 3]);
    g.stroke();
  }
  g.restore();
  if (nameLabel) drawLabel(g, nameLabel, item.kind === 'circle' ? item.points[0] : polygonCentroid(item.points), rc, false, 2.4, '#1d2b36');
  if (item.dims) drawShapeDims(g, item, rc);
}

/** Muur: gevuld en gearceerd vlak met de dikte van de muur (item.width), aansluitingen netjes afgesneden. */
function drawWall(g, item, rc) {
  if (item.fence) {
    // openingen (poorten, hekjes) in het hek: daar wordt het hek niet getekend
    const gaps = {};
    const n = item.kind === 'polygon' ? item.points.length : item.points.length - 1;
    const addGap = (op, seg) => {
      const a = item.points[seg], b = item.points[(seg + 1) % item.points.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const s0 = ((op.x - a[0]) * (b[0] - a[0]) + (op.y - a[1]) * (b[1] - a[1])) / L;
      (gaps[seg] ||= []).push([s0 - op.w / 2, s0 + op.w / 2]);
    };
    for (const op of rc.openingsByWall?.[item.id] || []) {
      const seg = op.wallSeg ?? 0;
      if (seg >= 0 && seg < n) addGap(op, seg);
    }
    // losse poorten/hekjes die wel op het hek liggen (niet gekoppeld): daar ook een opening
    for (const op of rc.looseOpenings || []) {
      for (let seg = 0; seg < n; seg++) {
        const a = item.points[seg], b = item.points[(seg + 1) % item.points.length];
        const d = distToSegment([op.x, op.y], a, b);
        const ang = Math.abs(Math.sin((op.rot || 0) - Math.atan2(b[1] - a[1], b[0] - a[0])));
        if (d < Math.max(0.12, item.width) && ang < 0.1) { addGap(op, seg); break; }
      }
    }
    return drawFence(g, item.points, item.kind === 'polygon', item.fence, paperToWorld(0.25, rc.scale), item.color, gaps);
  }
  const lw = paperToWorld(0.3, rc.scale);
  const shape = wallShape(item, rc.walls || [item], lw);
  g.save();
  g.beginPath();
  for (const r of shape.fill) {
    r.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
  }
  g.fillStyle = '#dcd7cf';
  g.fill('evenodd');
  const pat = hatchPattern(g, 'arcering', item.color || '#2f2f2f');
  if (pat) {
    g.save();
    g.globalAlpha *= 0.55;
    g.fillStyle = pat;
    g.fill('evenodd');
    g.restore();
  }
  g.beginPath();
  for (const l of shape.lines) l.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.strokeStyle = item.color || '#2f2f2f';
  g.lineWidth = lw;
  g.lineJoin = 'miter';
  g.lineCap = 'square';
  g.stroke();
  g.restore();
}

/** Cirkelverband: ringen van keien rond het middelpunt (cirkel) of zwaartepunt (vorm), met verspringende voegen. */
function drawRadialPaving(g, item, size, rc) {
  const pts = item.points;
  const c = item.kind === 'circle' ? pts[0] : polygonCentroid(pts);
  const R = item.kind === 'circle' ? dist(pts[0], pts[1]) : Math.max(...pts.map((p) => dist(p, c)));
  if (R / size > 400) return;
  g.save();
  tracePath(g, item);
  g.clip();
  g.strokeStyle = item.hatchColor || item.color;
  g.globalAlpha *= 0.75;
  g.lineWidth = Math.max(paperToWorld(0.1, rc.scale), 0.6 / (rc.zoom * (rc.dpr || 1)));
  g.beginPath();
  g.arc(c[0], c[1], size * 0.6, 0, Math.PI * 2);
  for (let k = 1; k * size <= R + size; k++) {
    const r0 = size * 0.6 + (k - 1) * size, r1 = r0 + size;
    g.moveTo(c[0] + r1, c[1]);
    g.arc(c[0], c[1], r1, 0, Math.PI * 2);
    const n = Math.max(6, Math.round((Math.PI * 2 * (r0 + r1) / 2) / (size * 1.1)));
    const off = (k % 2) * 0.5;
    for (let i = 0; i < n; i++) {
      const a = ((i + off) / n) * Math.PI * 2;
      g.moveTo(c[0] + Math.cos(a) * r0, c[1] + Math.sin(a) * r0);
      g.lineTo(c[0] + Math.cos(a) * r1, c[1] + Math.sin(a) * r1);
    }
  }
  g.stroke();
  g.restore();
  tracePath(g, item); // het pad van de vorm terugzetten voor de omtrek
}

/** Legrichting van bestrating: zelf ingesteld, anders langs de eerste zijde van de vorm. */
export function hatchAngle(item) {
  if (item.hatchRot != null) return item.hatchRot;
  if (item.kind === 'polygon' && item.points.length >= 2) {
    const [a, b] = item.points;
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  return 0;
}

function drawShapeDims(g, item, rc) {
  const pts = item.points;
  const off = paperToWorld(4, rc.scale);
  if (item.kind === 'circle') {
    const c = pts[0], r = dist(pts[0], pts[1]);
    drawDim(g, [c[0] - r, c[1]], [c[0] + r, c[1]], 0, rc, { prefix: 'Ø ', extension: false });
    if (item.area !== false) drawLabel(g, formatArea(Math.PI * r * r), [c[0], c[1] + paperToWorld(5, rc.scale)], rc);
    return;
  }
  const closed = item.kind === 'polygon';
  const centroid = closed ? polygonCentroid(pts) : null;
  const n = closed ? pts.length : pts.length - 1;
  const edges = item.dimEdges || [...Array(n).keys()];
  for (const i of edges) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (!a || !b || dist(a, b) < 1e-6) continue;
    let o = 0;
    if (closed) {
      const nx = -(b[1] - a[1]), ny = b[0] - a[0];
      const mx = (a[0] + b[0]) / 2 - centroid[0], my = (a[1] + b[1]) / 2 - centroid[1];
      o = nx * mx + ny * my > 0 ? off : -off;
    }
    drawDim(g, a, b, o, rc, { extension: closed });
  }
  if (closed && item.area !== false && pts.length >= 3) {
    drawLabel(g, formatArea(polygonArea(pts)), centroid, rc, true);
  }
}

/** Maatlijn met schuine tikjes en een leesbaar label. */
export function drawDim(g, a, b, offset, rc, opts = {}) {
  const len = dist(a, b);
  if (len < 1e-9) return;
  const s = rc.scale;
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const nx = -uy, ny = ux;
  const ox = nx * offset, oy = ny * offset;
  const A = [a[0] + ox, a[1] + oy], B = [b[0] + ox, b[1] + oy];
  const color = opts.color || '#1d2b36';
  // op het scherm nooit kleiner dan leesbaar (rc.minPx); in de export op papiergrootte
  const minW = rc.minPx ? 1 / rc.zoom : 0;
  const lw = Math.max(paperToWorld(0.18, s), minW);
  const tick = Math.max(paperToWorld(1.4, s), minW * 7);

  g.save();
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = lw;
  g.lineCap = 'round';
  g.beginPath();
  if (offset !== 0 && opts.extension !== false) {
    const sg = Math.sign(offset);
    const gap = Math.max(paperToWorld(0.8, s), minW * 3) * sg, ext = Math.max(paperToWorld(1.2, s), minW * 5) * sg;
    g.moveTo(a[0] + nx * gap, a[1] + ny * gap); g.lineTo(A[0] + nx * ext, A[1] + ny * ext);
    g.moveTo(b[0] + nx * gap, b[1] + ny * gap); g.lineTo(B[0] + nx * ext, B[1] + ny * ext);
  }
  g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]);
  // architectonische tikjes onder 45°
  const tx = (ux + nx) * tick * 0.5, ty = (uy + ny) * tick * 0.5;
  g.moveTo(A[0] - tx, A[1] - ty); g.lineTo(A[0] + tx, A[1] + ty);
  g.moveTo(B[0] - tx, B[1] - ty); g.lineTo(B[0] + tx, B[1] + ty);
  g.stroke();

  // label
  let ang = Math.atan2(uy, ux);
  if (ang > Math.PI / 2 + 1e-6 || ang <= -Math.PI / 2 + 1e-6) ang += Math.PI;
  const up = [Math.sin(ang), -Math.cos(ang)];
  let out = up;
  if (offset !== 0) out = [nx * Math.sign(offset), ny * Math.sign(offset)];
  const above = out[0] * up[0] + out[1] * up[1] >= 0;
  const text = (opts.prefix || '') + formatLength(len, s);
  const h = Math.max(paperToWorld(2.3, s), (rc.minPx || 0) / rc.zoom);
  const gapT = Math.max(paperToWorld(0.8, s), h * 0.3);
  const mx = (A[0] + B[0]) / 2 + out[0] * gapT, my = (A[1] + B[1]) / 2 + out[1] * gapT;
  g.translate(mx, my);
  g.rotate(ang);
  const k = h / 100;
  g.scale(k, k);
  g.font = '500 100px system-ui, -apple-system, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = above ? 'bottom' : 'top';
  g.lineWidth = 22;
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineJoin = 'round';
  g.strokeText(text, 0, 0);
  g.fillText(text, 0, 0);
  g.restore();
}

function findById(doc, id) {
  for (const l of doc.layers) for (const i of l.items) if (i.id === id) return i;
  return null;
}

/** Middelpunt en oppervlakte van de vorm waar een oppervlaktelabel bij hoort. */
export function areaLabelInfo(doc, item) {
  const ref = doc && findById(doc, item.ref);
  if (!ref || ref.type !== 'shape') return null;
  if (ref.kind === 'circle') {
    const r = dist(ref.points[0], ref.points[1]);
    return { c: ref.points[0], area: Math.PI * r * r };
  }
  if (ref.kind === 'polygon' && ref.points.length >= 3) return { c: polygonCentroid(ref.points), area: polygonArea(ref.points) };
  return null;
}

function drawAreaLabel(g, item, rc) {
  const info = areaLabelInfo(rc.doc, item);
  if (info) drawLabel(g, formatArea(info.area), info.c, rc, true, 2.5, item.color || '#1d2b36');
}

export function drawLabel(g, text, p, rc, italic = false, sizeMm = 2.5, color = '#1d2b36') {
  const h = Math.max(paperToWorld(sizeMm, rc.scale), (rc.minPx || 0) / rc.zoom);
  g.save();
  g.translate(p[0], p[1]);
  const k = h / 100;
  g.scale(k, k);
  g.font = `${italic ? 'italic ' : ''}500 100px system-ui, -apple-system, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 22;
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineJoin = 'round';
  g.strokeText(text, 0, 0);
  g.fillStyle = color;
  g.fillText(text, 0, 0);
  g.restore();
}

/** Lettertypen voor tekst (systeemletters, werken ook offline op iPad en laptop). */
export const FONTS = {
  schreefloos: { name: 'Schreefloos', css: 'system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif' },
  schreef: { name: 'Schreef', css: 'Georgia, "Times New Roman", Times, serif' },
  smal: { name: 'Smal', css: '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", sans-serif' },
  hand: { name: 'Handschrift', css: '"Bradley Hand", "Segoe Print", "Comic Sans MS", "Chalkboard SE", cursive' },
  technisch: { name: 'Technisch', css: '"Courier New", Menlo, Consolas, monospace' },
};

function textFont(item) {
  const f = FONTS[item.font] || FONTS.schreefloos;
  return `${item.italic ? 'italic ' : ''}${item.bold ? '700' : '500'} 100px ${f.css}`;
}

let measureCtx = null;

function drawText(g, item) {
  g.save();
  g.translate(item.x, item.y);
  g.rotate(item.rot || 0);
  const k = item.size / 100;
  g.scale(k, k);
  g.font = textFont(item);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = item.color || '#222';
  const lines = String(item.text).split('\n');
  lines.forEach((line, i) => g.fillText(line, 0, i * 120));
  g.restore();
}

export function measureText(item) {
  const lines = String(item.text).split('\n');
  let w;
  try {
    // werkelijke breedte in het gekozen lettertype
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = textFont(item);
    w = Math.max(...lines.map((l) => measureCtx.measureText(l).width), 30) / 100 * item.size;
  } catch {
    w = Math.max(...lines.map((l) => l.length), 1) * 0.56 * item.size;
  }
  return { w, h: (lines.length - 1) * 1.2 * item.size + item.size };
}

function drawImage(g, item, rc) {
  const img = getImage(rc.doc, item.asset);
  g.save();
  g.translate(item.x, item.y);
  g.rotate(item.rot || 0);
  if (item.mirror) g.scale(-1, 1);
  if (img) {
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, -item.w / 2, -item.h / 2, item.w, item.h);
  } else {
    g.fillStyle = '#e8e8e8';
    g.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
  }
  g.restore();
}

// ---------------------------------------------------------------- geometrie

/** Omtrekpunten van een item (wereld), voor lasso, begrenzing en snappen. */
export function itemOutline(item) {
  switch (item.type) {
    case 'stroke':
    case 'shape':
      if (item.kind === 'circle') {
        const c = item.points[0], r = dist(item.points[0], item.points[1]);
        return Array.from({ length: 16 }, (_, i) => [c[0] + Math.cos(i * Math.PI / 8) * r, c[1] + Math.sin(i * Math.PI / 8) * r]);
      }
      return item.points;
    case 'dim':
      return item.kind === 'area' ? [] : [item.a, item.b];
    case 'plant':
      return plantOutline(item);
    case 'stones':
      return stonesOutline(item);
    case 'stencil':
    case 'image':
      return rectCorners(item.x, item.y, item.w, item.h, item.rot || 0);
    case 'text': {
      const m = measureText(item);
      const r = item.rot || 0;
      return [[0, -item.size], [m.w, -item.size], [m.w, m.h - item.size], [0, m.h - item.size]]
        .map((p) => rotate(p, r)).map((p) => [p[0] + item.x, p[1] + item.y]);
    }
  }
  return [];
}

function rectCorners(cx, cy, w, h, rot) {
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map((p) => rotate(p, rot)).map((p) => [p[0] + cx, p[1] + cy]);
}

export function itemBBox(item) {
  const pts = itemOutline(item);
  if (!pts.length) return null;
  const b = bbox(pts);
  const pad = (item.width || 0) / 2;
  return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
}

/** Ligt wereldpunt p binnen tol (meters) van het item? */
export function hitItem(item, p, tol) {
  switch (item.type) {
    case 'stroke': {
      const pts = item.points;
      const t = tol + item.width / 2;
      if (pts.length === 1) return dist(p, pts[0]) <= t;
      for (let i = 1; i < pts.length; i++) if (distToSegment(p, pts[i - 1], pts[i]) <= t) return true;
      return false;
    }
    case 'shape': {
      const t = tol + (item.width || 0) / 2;
      if (item.kind === 'circle') {
        const r = dist(item.points[0], item.points[1]);
        const d = dist(p, item.points[0]);
        return Math.abs(d - r) <= t || ((item.fill || item.hatch || item.group || isBed(item)) && d <= r);
      }
      const pts = item.points;
      const n = item.kind === 'polygon' ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) if (distToSegment(p, pts[i], pts[(i + 1) % pts.length]) <= t) return true;
      if (item.kind === 'polygon' && (item.fill || (item.hatch && item.hatch !== 'none') || item.group || isBed(item))) return pointInPolygon(p, pts);
      return false;
    }
    case 'plant':
      return hitPlant(item, p, tol);
    case 'stones':
      return hitStones(item, p, tol);
    case 'dim':
      if (item.kind === 'area') return false;
      return distToSegment(p, item.a, item.b) <= tol * 1.5;
    case 'stencil':
      if (STENCIL_MAP[item.symbol]?.swing) {
        // deur: ook het deurblad en de draaicirkel (buiten de muur) zijn aan te tikken
        const l = rotate([p[0] - item.x, p[1] - item.y], -(item.rot || 0));
        if (Math.abs(l[0]) <= item.w / 2 + tol && l[1] >= -item.h / 2 - tol && l[1] <= item.h / 2 + item.w + tol) return true;
      }
    // fall through
    case 'image':
    case 'text':
      return pointInPolygon(p, itemOutline(item)) || itemOutline(item).some((q, i, arr) => distToSegment(p, q, arr[(i + 1) % arr.length]) <= tol);
  }
  return false;
}

/** Punten waarop andere geometrie kan snappen. */
export function itemSnapPoints(item) {
  switch (item.type) {
    case 'stroke':
      return item.points.length ? [item.points[0], item.points[item.points.length - 1]] : [];
    case 'shape':
      if (item.kind === 'circle') return [item.points[0]];
      if (item.arc) { const a = arcParams(item.points); if (a) return [a.c, ...item.points]; } // ook het middelpunt van een boog
      return item.points;
    case 'dim':
      return item.kind === 'area' ? [] : [item.a, item.b];
    case 'stencil':
    case 'plant':
      return [[item.x, item.y]];
  }
  return [];
}

/** Pas matrix m (gelijkvormig: schaal s, rotatie r) toe op een item. */
export function transformItem(item, m, s, r) {
  const tp = (p) => {
    const q = matApply(m, p);
    return p.length > 2 ? [q[0], q[1], ...p.slice(2)] : q;
  };
  switch (item.type) {
    case 'stroke':
    case 'shape':
      item.points = item.points.map(tp);
      if (item.width) item.width *= s;
      if (item.hatchRot != null) item.hatchRot += r;
      break;
    case 'dim':
      if (item.kind === 'area') break;
      item.a = tp(item.a);
      item.b = tp(item.b);
      item.offset = (item.offset || 0) * s;
      break;
    case 'stencil':
    case 'image': {
      const c = tp([item.x, item.y]);
      item.x = c[0]; item.y = c[1];
      item.w *= s; item.h *= s;
      item.rot = (item.rot || 0) + r;
      break;
    }
    case 'stones': {
      // stenen houden hun maat; het veld schuift en draait mee
      item.origin = tp(item.origin || [0, 0]);
      item.rot = (item.rot || 0) + r;
      if (item.gen?.poly) item.gen.poly = item.gen.poly.map(tp);
      break;
    }
    case 'plant': {
      const c = tp([item.x, item.y]);
      item.x = c[0]; item.y = c[1];
      item.d *= s;
      break;
    }
    case 'text': {
      const c = tp([item.x, item.y]);
      item.x = c[0]; item.y = c[1];
      item.size *= s;
      item.rot = (item.rot || 0) + r;
      break;
    }
  }
  invalidate(item);
}

/**
 * Rek een item op in het assenstelsel met hoek th: u-richting met factor sx en v-richting met sy,
 * vanuit het vaste punt (ou, ov). Vormen en lijnen rekken echt mee; stencils, afbeeldingen, planten en tekst
 * verschuiven mee en schalen langs hun eigen assen (of in verhouding als ze schuin staan of rond zijn).
 */
export function stretchItem(item, th, ou, ov, sx, sy) {
  const c = Math.cos(th), s = Math.sin(th);
  const map = (p) => {
    const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c;
    const u2 = ou + (u - ou) * sx, v2 = ov + (v - ov) * sy;
    const q = [u2 * c - v2 * s, u2 * s + v2 * c];
    return p.length > 2 ? [q[0], q[1], ...p.slice(2)] : q;
  };
  // ronde of schuine elementen blijven rond: ze groeien alleen mee als je in beide richtingen rekt
  const avg = Math.min(Math.abs(sx), Math.abs(sy));
  // ligt een richting (hoek a) langs de assen van het kader? 0 = langs u, 1 = langs v, -1 = schuin
  const along = (a) => {
    const d = ((((a - th) % Math.PI) + Math.PI) % Math.PI);
    if (Math.min(d, Math.PI - d) < 1e-4) return 0;
    if (Math.abs(d - Math.PI / 2) < 1e-4) return 1;
    return -1;
  };
  switch (item.type) {
    case 'stroke':
    case 'shape':
      if (item.kind === 'circle') {
        const ctr = map(item.points[0]), r = dist(item.points[0], item.points[1]) * avg;
        item.points = [ctr, [ctr[0] + r, ctr[1]]];
        break;
      }
      if (item.rect && Math.abs(sx - sy) > 1e-9) {
        const p = item.points;
        if (along(Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0])) < 0) delete item.rect; // schuin opgerekt: geen rechthoek meer
      }
      item.points = item.points.map(map);
      break;
    case 'dim':
      if (item.kind === 'area') break;
      item.a = map(item.a); item.b = map(item.b);
      break;
    case 'stencil':
    case 'image': {
      const ctr = map([item.x, item.y]);
      item.x = ctr[0]; item.y = ctr[1];
      const def = item.type === 'stencil' ? STENCIL_MAP[item.symbol] : null;
      const ax = item.type === 'image' || (def && def.round && Math.abs(item.w - item.h) < 1e-9) ? -1 : along(item.rot || 0);
      if (ax === 0) { item.w *= Math.abs(sx); item.h *= Math.abs(sy); } else if (ax === 1) { item.w *= Math.abs(sy); item.h *= Math.abs(sx); } else { item.w *= avg; item.h *= avg; }
      break;
    }
    case 'stones':
      item.origin = map(item.origin || [0, 0]);
      if (item.gen?.poly) item.gen.poly = item.gen.poly.map(map);
      break;
    case 'plant': {
      const ctr = map([item.x, item.y]);
      item.x = ctr[0]; item.y = ctr[1];
      item.d *= avg;
      break;
    }
    case 'text': {
      const ctr = map([item.x, item.y]);
      item.x = ctr[0]; item.y = ctr[1];
      item.size *= avg;
      break;
    }
  }
  invalidate(item);
}

/**
 * Spiegel een item in de lijn door c met richting phi (radialen). Stencils en afbeeldingen krijgen
 * een gespiegelde tekening (mirror) en een aangepaste draaiing; tekst blijft leesbaar.
 */
export function mirrorItem(item, c, phi) {
  const c2 = Math.cos(2 * phi), s2 = Math.sin(2 * phi);
  const tp = (p) => {
    const x = p[0] - c[0], y = p[1] - c[1];
    const q = [c[0] + x * c2 + y * s2, c[1] + x * s2 - y * c2];
    return p.length > 2 ? [q[0], q[1], ...p.slice(2)] : q;
  };
  switch (item.type) {
    case 'stroke':
    case 'shape':
      item.points = item.points.map(tp);
      if (item.hatchRot != null) item.hatchRot = 2 * phi - item.hatchRot;
      break;
    case 'dim':
      if (item.kind === 'area') break;
      item.a = tp(item.a);
      item.b = tp(item.b);
      if (item.offset) item.offset = -item.offset;
      break;
    case 'stencil':
    case 'image': {
      const q = tp([item.x, item.y]);
      item.x = q[0]; item.y = q[1];
      // R(2φ)·diag(1,−1)·R(rot) = R(2φ − rot + π)·diag(−1,1): draaiing aanpassen en de tekening spiegelen
      item.rot = 2 * phi - (item.rot || 0) + Math.PI;
      item.rot = Math.atan2(Math.sin(item.rot), Math.cos(item.rot));
      item.mirror = !item.mirror;
      if (item.wallSide) item.wallSide = -item.wallSide;
      break;
    }
    case 'stones':
      item.origin = tp(item.origin || [0, 0]);
      item.rot = 2 * phi - (item.rot || 0);
      if (item.gen?.poly) item.gen.poly = item.gen.poly.map(tp);
      break;
    case 'plant':
    case 'text': {
      const q = tp([item.x, item.y]);
      item.x = q[0]; item.y = q[1];
      break;
    }
  }
  invalidate(item);
}

export function stencilDef(item) {
  return STENCIL_MAP[item.symbol];
}

/** Randen langs de binnenkant van een vlak (rollaag, kasseien, opsluitband). */
export const BORDERS = {
  geen: { name: 'Geen rand' },
  rollaag: { name: 'Rollaag (klinkers dwars)', d: 0.2, pitch: 0.1, bg: '#9a4a38' },
  rollaag2: { name: 'Dubbele rollaag', d: 0.4, pitch: 0.1, bg: '#9a4a38', rows: 2 },
  kasseirand: { name: 'Rand van kasseien (2 rijen)', d: 0.24, pitch: 0.12, bg: '#8e8c88', rows: 2, round: true },
  band: { name: 'Opsluitband (10 cm)', d: 0.1, pitch: 1, bg: '#b9b4ab' },
  strek: { name: 'Strekse laag (klinkers in de lengte)', d: 0.1, pitch: 0.2, bg: '#9a4a38' },
};

function drawBorder(g, item) {
  const b = BORDERS[item.border];
  const pts = item.points;
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
  const sgn = area > 0 ? 1 : -1; // binnenkant ligt links (positief) of rechts
  const d = item.borderWidth || b.d;
  const col = item.hatchColor || '#3a3a3a';
  g.save();
  tracePath(g, item);
  g.clip();
  g.lineJoin = 'miter';
  for (let i = 0; i < n; i++) {
    const a = pts[i], c = pts[(i + 1) % n];
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L < 1e-6) continue;
    const u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], nn = [-u[1] * sgn, u[0] * sgn];
    const P = (s, t) => [a[0] + u[0] * s + nn[0] * t, a[1] + u[1] * s + nn[1] * t];
    // strook (iets verlengd zodat de hoeken dicht zijn; de clip snijdt af)
    const q = [P(-d, 0), P(L + d, 0), P(L + d, d), P(-d, d)];
    g.beginPath(); q.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
    g.fillStyle = item.borderColor || b.bg;
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = col;
    g.lineWidth = Math.min(0.012, d * 0.08);
    g.beginPath();
    const rows = b.rows || 1;
    for (let r = 1; r <= rows; r++) { const t = (d * r) / rows; g.moveTo(...P(-d, t)); g.lineTo(...P(L + d, t)); }
    if (b.pitch < L) {
      for (let r = 0; r < rows; r++) {
        const off = rows > 1 && r % 2 ? b.pitch / 2 : 0;
        for (let s2 = off; s2 <= L; s2 += b.pitch) { const t0 = (d * r) / rows, t1 = (d * (r + 1)) / rows; g.moveTo(...P(s2, t0)); g.lineTo(...P(s2, t1)); }
      }
    }
    g.stroke();
  }
  g.restore();
}

/** Kleur a gemengd met b (k = aandeel van b), als dichte kleur. */
function mixHex(a, b, k) {
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  const p = (c) => { const h = c.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const x = p(a), y = p(b);
  return `rgb(${x.map((v, i) => Math.round(v * (1 - k) + y[i] * k)).join(',')})`;
}
