// Controles per plantvak (Scholt stap 13, Studio Ferm stap 6): de 4 momenten (februari, mei, augustus,
// november), groene soep (buren die te veel op elkaar lijken), structuur, functies, eisen en onderhoud.

import { plantById } from './plantdb.js';
import { plantTraits, TRAITS, BED_FUNCTIONS } from './traits.js';
import { monthState, roleAreas, rolesMap, HEIGHTS, HABITS, FORMS, isBed, shapePolygon, bedStats, cleanMix, plantCounts } from './planting.js';
import { plantHarvest, smallGroups, monthSpan } from './oogst.js';
import { polygonArea, polygonCentroid, distToSegment, pointInPolygon } from './geom.js';
import { lightFits } from './site.js';
import { lookalikes, followUp, deepestPoint, AFTER } from './siergroente.js';
import { clash, toneName } from './colour.js';

export const MOMENTS = [
  { m: 2, name: 'februari', look: 'structuur: groenblijvers, grassen, zaadhoofden' },
  { m: 5, name: 'mei', look: 'fris blad en de eerste bloei' },
  { m: 8, name: 'augustus', look: 'hoogte, kleur en afwisseling in blad' },
  { m: 11, name: 'november', look: 'vormen, herfstkleur, grassen en zaadhoofden' },
];

export const STRUCTURE_LEVELS = { weinig: { name: 'Weinig', min: 0.1 }, gemiddeld: { name: 'Gemiddeld', min: 0.25 }, veel: { name: 'Veel', min: 0.4 } };
export const MAINTENANCE = { laag: 'Weinig werk', gemiddeld: 'Gemiddeld', hoog: 'Mag veel werk' };

const KIND_TYPE = { gras: 'gras', varen: 'varen', bol: 'bol', bodem: 'bodem', heester: 'heester', haag: 'haag', boom: 'boom', klimmer: 'klimmer', groente: 'groente' };

/** De plant achter een bouwsteen (uit de database), of een plant opgebouwd uit de eigenschappen van de bouwsteen. */
export function rolePlant(r) {
  const p = r.plant && plantById(r.plant);
  if (p) return p;
  return {
    lat: r.label || '', nl: r.label || r.code, type: KIND_TYPE[r.kind] || 'vaste', h: (HEIGHTS[r.height]?.h || 0.5) * 100, w: (r.d || 0.5) * 100,
    habit: r.habit, form: r.form, color: r.color, bloom: r.bloom || [], foliage: r.foliage, autumn: r.autumn, winter: r.winter, evergreen: r.winter === 'groen',
  };
}

const nameOf = (r) => r.label || r.code;

/** Hoe verschillend zijn twee planten? Geeft { score, same: [overeenkomsten] }. */
export function contrast(a, b) {
  const pa = rolePlant(a), pb = rolePlant(b);
  const fa = pa.facts || {}, fb = pb.facts || {};
  const same = [];
  let score = 0;
  if (a.habit && a.habit === b.habit) same.push(`groeivorm (${HABITS[a.habit]?.name.split(' /')[0].toLowerCase()})`); else score += 1;
  if (a.form && a.form === b.form) same.push(`bloeivorm (${FORMS[a.form]?.name.split(' /')[0].toLowerCase()})`); else score += 1;
  if (fa.lf && fb.lf) { if (fa.lf === fb.lf) same.push(`bladvorm (${fa.lf})`); else score += 1; }
  if (fa.lz && fb.lz) { const q = Math.max(fa.lz, fb.lz) / Math.max(0.5, Math.min(fa.lz, fb.lz)); if (q < 2) same.push('bladgrootte'); else score += 1; }
  if ((a.foliage || 'groen') === (b.foliage || 'groen')) same.push(`bladkleur (${a.foliage || 'groen'})`); else score += 1.5;
  return { score, same };
}

/**
 * Alle controles voor een plantvak. aims: { seasons, structure, maintenance, functions }, require: [eisen].
 * Geeft [{ key, label, ok (true|false|null), text }].
 */
export function bedChecks(doc, bed) {
  const roles = rolesMap(doc);
  const areas = roleAreas(doc, bed.id);
  const ids = Object.keys(areas).filter((id) => roles[id] && areas[id] > 0);
  const total = ids.reduce((s, id) => s + areas[id], 0);
  const aims = bed.aims || {};
  const out = [];
  if (!ids.length) return out;
  // de 4 momenten
  for (const mo of MOMENTS) {
    let score = 0;
    const seen = [];
    for (const id of ids) {
      const st = monthState(roles[id], mo.m);
      score += (areas[id] / total) * st.interest;
      if (st.kind !== 'weg' && st.interest >= 0.4) seen.push({ n: nameOf(roles[id]), k: st.kind, a: areas[id] * st.interest });
    }
    seen.sort((x, y) => y.a - x.a);
    const kinds = { bloei: 'bloeit', herfst: 'herfstkleur', wintergroen: 'groen', silhouet: 'silhouet', blad: 'blad' };
    const ok = score >= 0.35;
    out.push({ key: `m${mo.m}`, label: mo.name[0].toUpperCase() + mo.name.slice(1), ok, text: seen.length ? `${ok ? '' : 'weinig te zien. '}${seen.slice(0, 3).map((x) => `${x.n} (${kinds[x.k] || x.k})`).join(', ')}` : `bijna niets te zien; kijk naar ${mo.look}` });
  }
  // structuur
  const structShare = ids.filter((id) => roles[id].role === 'structuur' || plantTraits(rolePlant(roles[id])).has('structuur')).reduce((s, id) => s + areas[id], 0) / total;
  const want = STRUCTURE_LEVELS[aims.structure || 'gemiddeld'];
  out.push({ key: 'structuur', label: 'Structuur', ok: structShare >= want.min, text: `${Math.round(structShare * 100)}% structuurplanten${structShare < want.min ? ` (je wilt ${want.name.toLowerCase()}: minstens ${Math.round(want.min * 100)}%)` : ''}` });
  // groene soep: planten die naast elkaar staan en te veel op elkaar lijken
  const top = ids.sort((x, y) => areas[y] - areas[x]).slice(0, 10);
  const soup = [];
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      const c = contrast(roles[top[i]], roles[top[j]]);
      if (c.score <= 1) soup.push({ a: nameOf(roles[top[i]]), b: nameOf(roles[top[j]]), same: c.same, w: areas[top[i]] + areas[top[j]] });
    }
  }
  soup.sort((x, y) => y.w - x.w);
  // kleuren die botsen: tegelijk in bloei, koel roze of magenta naast zalm, scharlaken of oranje
  const blooming = ids.map((id) => roles[id]).filter((r) => (r.bloom || []).length && r.form !== 'blad' && r.color);
  const clashes = [];
  for (let i = 0; i < blooming.length; i++) {
    for (let j = i + 1; j < blooming.length; j++) {
      const a = blooming[i], b = blooming[j];
      const both = a.bloom.filter((m) => b.bloom.includes(m));
      if (!both.length || !clash(a.color, b.color)) continue;
      clashes.push(`${nameOf(a)} (${toneName(a.color)}) en ${nameOf(b)} (${toneName(b.color)})`);
    }
  }
  out.push({ key: 'kleur', label: 'Kleuren', ok: !clashes.length, text: clashes.length ? `botsen als ze tegelijk bloeien: ${clashes.slice(0, 2).join('; ')}. Zet er wit, zilver of een buurkleur tussen, of kies één van beide.` : 'geen kleuren die botsen' });
  out.push({ key: 'soep', label: 'Groene soep', ok: !soup.length, text: soup.length ? soup.slice(0, 2).map((x) => `${x.a} en ${x.b} lijken op elkaar (zelfde ${x.same.slice(0, 2).join(', ')})`).join('; ') + '. Zet er een plant met ander blad of een andere vorm tussen.' : 'genoeg verschil in vorm en blad' });
  // functies
  for (const fn of aims.functions || []) {
    const def = BED_FUNCTIONS[fn];
    if (!def) continue;
    const fits = (id) => { const t = plantTraits(rolePlant(roles[id])); return def.all ? def.traits.every((k) => t.has(k)) : def.traits.some((k) => t.has(k)); };
    const has = ids.filter(fits).map((id) => nameOf(roles[id]));
    out.push({ key: `f-${fn}`, label: def.name, ok: has.length > 0, text: has.length ? `door ${has.slice(0, 3).join(', ')}` : `nog geen plant die dit doet: ${def.hint}` });
  }
  // eisen van het vak
  if (bed.require?.length) {
    const off = ids.filter((id) => !bed.require.every((k) => plantTraits(rolePlant(roles[id])).has(k))).map((id) => nameOf(roles[id]));
    out.push({ key: 'eisen', label: 'Eisen', ok: !off.length, text: off.length ? `voldoet niet (${bed.require.map((k) => TRAITS[k].short).join(', ')}): ${off.join(', ')}` : `alles is ${bed.require.map((k) => TRAITS[k].short).join(', ')}` });
  }
  // groenten tussen de sierplanten
  if (bed.btype !== 'moestuin') out.push(...edibleChecks(doc, bed, roles, ids));
  // oogst van vaste eetbare planten
  if (bed.btype !== 'moestuin') out.push(...harvestChecks(doc, bed, roles, ids));
  // onderhoud
  if (aims.maintenance === 'laag') {
    const work = ids.filter((id) => { const p = rolePlant(roles[id]); return p.facts?.k?.includes('woek') || /matig|niet|subtrop/.test(p.esv?.hard || ''); }).map((id) => nameOf(roles[id]));
    out.push({ key: 'onderhoud', label: 'Onderhoud', ok: !work.length, text: work.length ? `geeft werk (woekert of kwetsbaar in de winter): ${work.join(', ')}` : 'geen woekeraars of kwetsbare planten' });
  }
  return out;
}

/**
 * Waar staan de groenten in een vak: per plek (het midden van een groep, of het vak zelf voor de basis) de groenten.
 * Geeft [{ x, y, veg: [bouwsteen-id] }].
 */
export function vegSpots(doc, bed, roles = rolesMap(doc)) {
  const st = bedStats(doc).find((x) => x.bed.id === bed.id);
  if (!st) return [];
  const isVeg = (id) => rolePlant(roles[id] || {}).crop;
  const spot = (poly, planting) => {
    const ids = cleanMix(planting?.mix, roles).map((m) => m.role);
    for (const n of planting?.next || []) if (roles[n.role]) ids.push(n.role);
    const veg = ids.filter((id) => roles[id] && isVeg(id));
    const [x, y] = polygonCentroid(poly);
    return { x, y, veg };
  };
  return [spot(shapePolygon(bed), bed.planting), ...st.groups.map((g) => spot(g.poly, g.group.planting))].filter((s) => s.veg.length);
}

/** Seizoen afsluiten in een gewone border: groenten met hun familie en plek bewaren, eenjarige groenten en opvolgers eruit. */
export function closeVegSeason(doc, bed, year, roles = rolesMap(doc)) {
  const spots = [];
  for (const sp of vegSpots(doc, bed, roles)) {
    for (const id of sp.veg) {
      const p = rolePlant(roles[id]);
      if (!p.crop.perennial) spots.push({ x: Math.round(sp.x * 100) / 100, y: Math.round(sp.y * 100) / 100, fam: p.crop.family, name: p.nl });
    }
  }
  const annual = (id) => { const p = rolePlant(roles[id] || {}); return p.crop && !p.crop.perennial; };
  const clean = (pl) => {
    if (!pl) return;
    pl.mix = (pl.mix || []).filter((m) => !annual(m.role));
    if (pl.next) { pl.next = pl.next.filter((n) => !annual(n.role) && pl.mix.some((m) => m.role === n.after)); if (!pl.next.length) delete pl.next; }
  };
  clean(bed.planting);
  for (const l of doc.layers) for (const g of l.items) if (g.group && g.bedId === bed.id) clean(g.planting);
  bed.vegHistory = [...(bed.vegHistory || []), { year, spots }].slice(-4);
  return spots.length;
}

/** Afstand tot de rand van een veelhoek. */
function edgeDist(pt, poly) {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, distToSegment(pt, poly[i], poly[(i + 1) % poly.length]));
  return d;
}

/** Hoe ver van de rand je moet reiken om te oogsten (m), voor een plant in de basis of in een groep. */
const REACH = 0.6;

/**
 * Groenten in een gewone border (foodscaping): zon, bereikbaarheid, droogteminnende buren, het gat na de oogst,
 * woekeraars, slakken en giftige sierplanten die op een groente lijken. Geeft alleen iets als er groenten in staan.
 */
export function edibleChecks(doc, bed, roles = rolesMap(doc), ids = null) {
  ids = ids || Object.keys(roleAreas(doc, bed.id)).filter((id) => roles[id]);
  const plantOf = (id) => rolePlant(roles[id]);
  const veg = ids.filter((id) => plantOf(id).type === 'groente' && plantOf(id).crop);
  if (!veg.length) return [];
  const others = ids.filter((id) => !veg.includes(id)).map(plantOf);
  const nm = (id) => nameOf(roles[id]);
  const list = (a) => a.slice(0, 3).join(', ') + (a.length > 3 ? ` en nog ${a.length - 3}` : '');
  const out = [];
  // zon
  const dark = veg.filter((id) => !lightFits(plantOf(id).light, bed.light));
  const halfsun = bed.light === 'halfzon' ? veg.filter((id) => !dark.includes(id) && plantOf(id).light.length === 1 && plantOf(id).light[0] === 'zon') : [];
  out.push(dark.length
    ? { key: 'g-zon', label: 'Groente: zon', ok: false, text: `te weinig zon voor ${list(dark.map(nm))}; de meeste groenten willen minstens 6 uur zon` }
    : halfsun.length
      ? { key: 'g-zon', label: 'Groente: zon', ok: null, text: `${list(halfsun.map(nm))} doen het beter met minstens 6 uur zon; zet ze op het zonnigste stuk` }
      : { key: 'g-zon', label: 'Groente: zon', ok: bed.light ? true : null, text: bed.light ? 'genoeg zon' : 'geef de standplaats van het vak op: groenten willen zon' });
  // bereikbaar om te oogsten (vanaf de rand of een pad)
  const st = bedStats(doc).find((x) => x.bed.id === bed.id);
  if (st) {
    const poly = shapePolygon(bed);
    const far = [];
    const baseMix = cleanMix(bed.planting?.mix, roles).map((m) => m.role);
    const baseVeg = veg.filter((id) => baseMix.includes(id));
    if (baseVeg.length) {
      const deep = deepestPoint(poly, (pt) => edgeDist(pt, poly), pointInPolygon);
      if (deep > REACH) far.push(`${list(baseVeg.map(nm))} (tot ${deep.toFixed(1).replace('.', ',')} m van de rand)`);
    }
    for (const g of st.groups) {
      const gm = cleanMix(g.group.planting?.mix, roles).map((m) => m.role).filter((id) => veg.includes(id));
      if (!gm.length) continue;
      const d = edgeDist(polygonCentroid(g.poly), poly);
      if (d > REACH) far.push(`${list(gm.map(nm))} (${d.toFixed(1).replace('.', ',')} m van de rand)`);
    }
    out.push(far.length
      ? { key: 'g-rand', label: 'Groente: oogsten', ok: false, text: `lastig te bereiken: ${far.slice(0, 2).join('; ')}. Zet groenten vooraan of leg stapstenen in de border.` }
      : { key: 'g-rand', label: 'Groente: oogsten', ok: true, text: 'alle groenten zijn vanaf de rand te oogsten' });
  }
  // voeding en water: niet tussen droogteminnende planten
  const hungry = veg.filter((id) => plantOf(id).orn?.hungry);
  const dry = others.filter((p) => p.soil?.length && p.soil.every((x) => x === 'droog'));
  if (hungry.length && (bed.moisture === 'droog' || dry.length)) {
    out.push({ key: 'g-water', label: 'Groente: water', ok: false, text: `${list(hungry.map(nm))} wil${hungry.length > 1 ? 'len' : 't'} rijke, vochtige grond, ${bed.moisture === 'droog' ? 'maar dit vak is droog' : `maar staa${hungry.length > 1 ? 'n' : 't'} bij droogteminnende planten (${list(dry.map((p) => p.nl))})`}. Geef compost en water, of zet ze bij planten die van vocht houden.` });
  }
  // het gat na de oogst (tenzij er een opvolger is gekozen)
  const st0 = bedStats(doc).find((x) => x.bed.id === bed.id);
  const nexts = [...(bed.planting?.next || []), ...(st0?.groups || []).flatMap((g) => g.group.planting?.next || [])];
  const followed = new Set(nexts.map((n) => n.after)), followers = new Set(nexts.map((n) => n.role));
  // een opvolger sluit het seizoen af: die hoeft zelf geen opvolger meer
  const gone = veg.filter((id) => plantOf(id).orn?.after === 'weg' && !followed.has(id) && !followers.has(id));
  if (gone.length) out.push({ key: 'g-oogst', label: 'Groente: na de oogst', ok: null, text: `${list(gone.map(nm))}: ${AFTER.weg.name}. ${followUp(plantOf(gone[0]))[0].toUpperCase()}${followUp(plantOf(gone[0])).slice(1)}.` });
  // lichte wisselteelt: niet weer dezelfde familie op dezelfde plek als vorig seizoen
  const last = (bed.vegHistory || [])[bed.vegHistory?.length - 1];
  if (last) {
    const again = [];
    for (const sp of vegSpots(doc, bed, roles)) {
      for (const v of sp.veg) {
        const p = plantOf(v);
        if (p.crop.perennial) continue;
        const hit = last.spots.find((o) => o.fam === p.crop.family && Math.hypot(o.x - sp.x, o.y - sp.y) < 1.2);
        if (hit) again.push(`${nm(v)} (vorig jaar ${hit.name})`);
      }
    }
    out.push(again.length
      ? { key: 'g-wissel', label: 'Groente: wisselteelt', ok: false, text: `zelfde familie op dezelfde plek als in ${last.year}: ${list([...new Set(again)])}. Zet ze een eind verderop, of kies een groente uit een andere familie.` }
      : { key: 'g-wissel', label: 'Groente: wisselteelt', ok: true, text: `geen familie op dezelfde plek als in ${last.year}` });
  }
  // woekeraars en uitzaaiers
  const spread = veg.filter((id) => plantOf(id).orn?.spreads);
  const seeds = veg.filter((id) => plantOf(id).orn?.seeds);
  if (spread.length || seeds.length) out.push({ key: 'g-woeker', label: 'Groente: ruimte', ok: null, text: [spread.length ? `${list(spread.map(nm))} neem${spread.length > 1 ? 'en' : 't'} veel ruimte in; geef ruimte of leid omhoog` : '', seeds.length ? `${list(seeds.map(nm))} zaai${seeds.length > 1 ? 'en' : 't'} zich uit; wied de zaailingen of laat ze staan` : ''].filter(Boolean).join('. ') });
  // slakken
  const slugs = veg.filter((id) => plantOf(id).orn?.slugs);
  if (slugs.length) out.push({ key: 'g-slak', label: 'Groente: slakken', ok: null, text: `slakken zijn dol op ${list(slugs.map(nm))}; plant ze niet te jong uit en houd de grond eromheen open` });
  // giftige sierplanten die op een groente lijken
  const toxic = [];
  for (const id of veg) for (const x of lookalikes(plantOf(id), others)) toxic.push(`${x.plant.nl} naast ${nm(id)}: ${x.why}`);
  out.push(toxic.length
    ? { key: 'g-gif', label: 'Groente: verwisselen', ok: false, text: `${toxic.slice(0, 2).join('; ')}. Zet ze niet naast elkaar.` }
    : { key: 'g-gif', label: 'Groente: verwisselen', ok: true, text: 'geen giftige sierplanten die op een groente in dit vak lijken' });
  return out;
}

/**
 * Oogst uit een eetbaar vak (MergenMetz, De Eetbare Siertuin): genoeg planten per soort voor een maaltijd,
 * in welke maanden er iets te oogsten is, en waar je op moet letten. Alleen voor een vak dat eten moet geven
 * (eis eetbaar, functie voedsel, groenten erin) of met minstens drie vaste eetbare planten.
 */
export function harvestChecks(doc, bed, roles = rolesMap(doc), ids = null) {
  ids = ids || Object.keys(roleAreas(doc, bed.id)).filter((id) => roles[id]);
  const plantOf = (id) => rolePlant(roles[id]);
  const eat = ids.map((id) => ({ id, p: plantOf(id) })).map((x) => ({ ...x, h: plantHarvest(x.p) })).filter((x) => x.h);
  const veg = ids.map(plantOf).filter((p) => p.crop);
  const food = bed.require?.includes('eetbaar') || bed.aims?.functions?.includes('voedsel') || veg.length > 0;
  if (!eat.length || (!food && eat.length < 3)) return [];
  const nm = (id) => nameOf(roles[id]);
  const list = (a) => a.slice(0, 3).join(', ') + (a.length > 3 ? ` en nog ${a.length - 3}` : '');
  const out = [];
  // groot genoeg voor een maaltijd
  const counts = plantCounts(doc, bed.id);
  const small = smallGroups(eat.map((x) => ({ name: nm(x.id), n: counts[x.id] || 0, h: x.h })));
  out.push(small.length
    ? { key: 'o-maaltijd', label: 'Oogst: genoeg voor een maaltijd', ok: false, text: `te weinig planten voor één oogst: ${list(small.map((x) => `${x.name} (${x.n} van ${x.meal})`))}. Maak die groepen groter en neem liever minder soorten.` }
    : { key: 'o-maaltijd', label: 'Oogst: genoeg voor een maaltijd', ok: true, text: 'van elke eetbare soort staan genoeg planten voor een maaltijd' });
  // oogstmaanden van het hele vak (vaste planten en groenten)
  const months = new Set([...eat.flatMap((x) => x.h.months), ...veg.flatMap((p) => p.crop.harvest || [])]);
  const gap = [3, 4, 5, 6, 7, 8, 9, 10].filter((m) => !months.has(m));
  out.push({ key: 'o-seizoen', label: 'Oogst: seizoen', ok: gap.length ? null : true, text: `iets te oogsten in ${monthSpan([...months])}${gap.length ? `; niets in ${monthSpan(gap)}` : ''}` });
  // waar je op moet letten
  const warn = eat.filter((x) => x.h.warn).map((x) => `${nm(x.id)}: ${x.h.warn}`);
  if (warn.length) out.push({ key: 'o-let', label: 'Oogst: let op', ok: null, text: warn.slice(0, 3).join('. ') + (warn.length > 3 ? ` (en nog ${warn.length - 3})` : '') });
  return out;
}

/**
 * Balans in de hele tuin (Scholt: "minimaal 2/3 groen, waarvan de helft hoger dan 90 cm").
 * Groen = plantvakken, gazon en groen vlak, en kronen van bomen buiten de vakken; verhard = bestrating,
 * halfverharding en hout op de grond. Gebouwen en water tellen niet mee.
 * Geeft { green, paved, share, highShare } (oppervlakken in m²) of null als er nog niets getekend is.
 */
export function gardenBalance(doc, hatches) {
  let green = 0, paved = 0, high = 0;
  const roles = rolesMap(doc);
  const area = (it) => Math.abs(polygonArea(shapePolygon(it)));
  for (const l of doc.layers) {
    if (!l.visible) continue;
    for (const it of l.items) {
      if (it.type === 'shape' && !it.wall && !it.group && (it.kind === 'polygon' || it.kind === 'circle') && (it.points?.length || 0) >= (it.kind === 'circle' ? 2 : 3)) {
        if (isBed(it)) { green += area(it); continue; }
        if ((it.height || 0) > 0) continue;
        const grp = it.hatch === 'bond' ? 'Bestrating' : hatches[it.hatch]?.group;
        if (grp === 'Bestrating' || grp === 'Halfverharding' || grp === 'Hout') paved += area(it);
        else if (it.hatch === 'gras' || it.hatch === 'beplanting' || it.hatch === 'sedum') green += area(it);
      }
    }
  }
  // hoog groen: planten in de vakken die hoger worden dan 90 cm, en bomen en heesters (kroon)
  const areas = roleAreas(doc);
  for (const [id, a] of Object.entries(areas)) {
    const r = roles[id];
    if (!r) continue;
    const p = r.plant && plantById(r.plant);
    const h = p?.h ? p.h / 100 : HEIGHTS[r.height]?.h || 0;
    if (h > 0.9) high += a;
  }
  if (!green && !paved) return null;
  const total = green + paved;
  return { green, paved, share: green / total, high, highShare: green ? Math.min(1, high / green) : 0 };
}
