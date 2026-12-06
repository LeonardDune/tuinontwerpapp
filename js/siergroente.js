// Groenten als tuinplant ("foodscaping", edible landscaping): groenten tussen de vaste planten in plaats van in rijtjes.
// Naar Rosalind Creasy (kies een groente op vorm, textuur, kleur en maat, net als een sierplant), Alys Fowler
// (groenten door de hele border, stapstenen om te oogsten) en Stephen Barstow ("edimentals": eetbaar én sierlijk,
// vaak meerjarig). Aandachtspunten uit de praktijk: het gat na de oogst, zon, bereikbaarheid, voeding en water,
// woekeraars, slakken en giftige sierplanten die op een groente lijken.
//
// Per gewas: [sierwaarde 0–3, waarom mooi, na de oogst, kenmerken, bloei].
//   na de oogst: 'staan' = blijft het hele seizoen staan (of is meerjarig), 'pluk' = je plukt ervan en de plant blijft,
//   'weg' = in één keer geoogst, daarna is het plekje leeg.
//   kenmerken: s = slakken zijn er dol op, w = woekert of neemt veel ruimte, u = zaait zich flink uit,
//   h = hongerig: wil rijke, vochtige grond.
//   bloei: [kleur, 'maanden'] als de bloei de moeite waard is.

export const AFTER = {
  staan: { name: 'blijft staan', hint: 'blijft het hele seizoen staan of komt elk jaar terug' },
  pluk: { name: 'plukken', hint: 'je oogst ervan, de plant blijft staan' },
  weg: { name: 'na de oogst weg', hint: 'in één keer geoogst; daarna is het plekje leeg' },
};

const O = {
  // koolachtigen
  bloemkool: [0, '', 'weg', 'sh'],
  broccoli: [1, 'blauwgroen blad', 'pluk', 'sh'],
  spruitkool: [2, 'hoge zuil met spruitjes, staat de hele winter', 'pluk', 'sh'],
  boerenkool: [2, 'gekruld blad, staat de hele winter', 'pluk', 'h'],
  daubenton: [3, 'meerjarige kool: een brede struik die je jaren beplukt', 'pluk', ''],
  wittekool: [1, 'grote blauwgroene kool', 'weg', 'sh'],
  spitskool: [1, 'blauwgroene spitse kool', 'weg', 'sh'],
  rodekool: [2, 'blauwpaarse kool met berijpt blad', 'weg', 'sh'],
  savooiekool: [2, 'blazig, gerimpeld blad', 'weg', 'sh'],
  koolrabi: [1, 'knol boven de grond', 'weg', 's'],
  paksoi: [1, 'glanzende rozet', 'weg', 's'],
  chinese_kool: [0, '', 'weg', 's'],
  raapstelen: [0, '', 'weg', ''],
  meiraap: [0, '', 'weg', ''],
  radijs: [0, '', 'weg', ''],
  rammenas: [0, '', 'weg', ''],
  rucola: [1, 'fijn blad, witte bloempjes', 'pluk', 'u'],
  tuinkers: [0, '', 'weg', ''],
  mosterdblad: [1, 'groot gekarteld blad', 'pluk', ''],
  mierikswortel: [1, 'groot rechtopstaand blad', 'staan', 'w'],
  zeekool: [3, 'blauwgrijs gegolfd blad, witte honinggeurende bloei', 'staan', '', ['#f4f2ea', '5-6']],
  // vlinderbloemigen
  stamboon: [1, 'compacte bos met bloemetjes', 'pluk', 's'],
  stokboon: [2, 'hoogte aan een obelisk of rek', 'pluk', 's'],
  pronkboon: [3, 'rode bloemen aan een obelisk, de hele zomer', 'pluk', 's', ['#d23a2a', '7-9']],
  tuinboon: [2, 'stevige stengels, geurende wit-zwarte bloemen', 'pluk', '', ['#efece4', '4-5']],
  doperwt: [1, 'ranken en witte bloemen', 'pluk', ''],
  peul: [2, 'ranken met bloemen', 'pluk', ''],
  sugarsnap: [1, 'ranken en witte bloemen', 'pluk', ''],
  // nachtschade
  tomaat: [2, 'vruchten aan een stok of obelisk', 'pluk', 'h'],
  paprika: [2, 'glanzende vruchten', 'pluk', 'h'],
  peper: [3, 'kleurige vruchten', 'pluk', 'h'],
  aubergine: [2, 'paarse bloemen en glanzende vruchten', 'pluk', 'h', ['#9a70c0', '7-8']],
  aardappel: [1, 'bloei', 'weg', 'h', ['#e8e2ee', '6-7']],
  tomatillo: [1, 'lampionnetjes', 'pluk', 'h'],
  // komkommerfamilie
  komkommer: [1, 'ranken en gele bloemen', 'pluk', 'sh'],
  augurk: [1, 'ranken en gele bloemen', 'pluk', 'sh'],
  courgette: [2, 'groot blad en gele bloemen', 'pluk', 'shw', ['#f0b020', '6-9']],
  pompoen: [2, 'groot blad en kleurige vruchten', 'staan', 'shw', ['#f0b020', '7-8']],
  flespompoen: [2, 'groot blad en vruchten', 'staan', 'shw', ['#f0b020', '7-8']],
  meloen: [1, 'ranken', 'pluk', 'h'],
  // schermbloemigen
  wortel: [1, 'fijn, veerachtig blad', 'weg', ''],
  pastinaak: [1, 'blad, staat tot in de winter', 'weg', ''],
  knolselderij: [1, 'glanzend blad', 'weg', 'h'],
  bleekselderij: [1, 'rechtop, glanzend', 'weg', 'h'],
  snijselderij: [1, 'fris blad', 'pluk', ''],
  knolvenkel: [2, 'luchtig, fijn blad', 'weg', ''],
  peterselie: [2, 'frisse, dichte rand', 'pluk', ''],
  wortelpeterselie: [1, 'blad', 'weg', ''],
  dille: [2, 'luchtig, gele bloemschermen (weefplant)', 'pluk', 'u', ['#d8c840', '7-8']],
  koriander: [1, 'witte bloemschermen', 'pluk', 'u'],
  kervel: [1, 'fijn blad, witte schermpjes', 'pluk', 'u'],
  lavas: [2, 'hoog en stevig, structuur', 'staan', ''],
  // uiachtigen
  ui: [0, '', 'weg', ''],
  sjalot: [0, '', 'weg', ''],
  lenteui: [1, 'rechte sprieten', 'weg', ''],
  prei: [2, 'blauwgrijze waaiers, staat de hele winter', 'pluk', 'h'],
  knoflook: [1, 'rechte sprieten', 'weg', ''],
  bieslook_g: [3, 'paarse bolletjes, randplant', 'staan', '', ['#b07ac8', '5-6']],
  daslook: [2, 'fris blad en witte sterretjes in de schaduw', 'staan', 'u', ['#f4f4ee', '4-5']],
  // amarantenfamilie
  biet: [2, 'rood geaderd blad', 'weg', ''],
  snijbiet: [3, 'kleurige stelen en glanzend blad', 'pluk', ''],
  spinazie: [0, '', 'weg', 's'],
  amsoi: [3, 'hoog, rood blad (tuinmelde)', 'staan', 'u'],
  brave_hendrik: [1, 'driehoekig blad, meerjarig', 'staan', ''],
  // composieten
  sla: [1, 'rozet', 'weg', 's'],
  pluksla: [2, 'losse, gekrulde rozet', 'pluk', 's'],
  andijvie: [1, 'krul of breed blad', 'weg', 's'],
  witlof: [0, '', 'weg', ''],
  radicchio: [2, 'rood blad', 'weg', 's'],
  schorseneer: [1, 'gele bloempjes', 'weg', '', ['#f2d040', '5-6']],
  aardpeer: [1, 'hoog, gele bloemen in de herfst', 'staan', 'w', ['#f2c830', '9-10']],
  artisjok: [3, 'zilvergrijs blad, paarse distels: structuur', 'staan', 'h', ['#8a5ab8', '7-9']],
  kardoen: [3, 'hoog, zilvergrijs blad en paarse distels', 'staan', 'h', ['#8a5ab8', '8-9']],
  zonnebloem_g: [3, 'hoog, grote gele bloemen', 'staan', 's', ['#f2c230', '8-9']],
  goudsbloem: [3, 'oranje bloemen tot de vorst', 'pluk', 'u', ['#f39a1e', '6-10']],
  afrikaantje: [3, 'oranje en gele bloemen', 'pluk', '', ['#e8a020', '6-10']],
  dragon: [1, 'smal grijsgroen blad', 'staan', ''],
  // overige
  mais: [2, 'hoog, structuur', 'staan', 'h'],
  veldsla: [0, '', 'weg', ''],
  postelein: [0, '', 'pluk', ''],
  winterpostelein: [1, 'frisgroen in de winter', 'pluk', 'u'],
  nieuwzeelandse_spinazie: [1, 'kruipend, vlezig blad', 'pluk', ''],
  basilicum: [2, 'geurend blad', 'pluk', 's'],
  bonenkruid: [1, 'fijn struikje', 'pluk', ''],
  oostindische_kers: [3, 'oranje en rode bloemen, rond blad', 'pluk', 'u', ['#e8562a', '6-10']],
  bernagie: [3, 'hemelsblauwe sterretjes, bijenplant', 'pluk', 'u', ['#4a6fd0', '6-9']],
  // meerjarig
  asperge: [3, 'luchtig, veerachtig loof na de oogst', 'staan', 'h'],
  rabarber: [3, 'enorm blad: structuur', 'staan', 'h'],
  aardbei: [2, 'bodembedekker met witte bloempjes en vruchten', 'pluk', 's'],
  zuring: [1, 'fris blad', 'pluk', ''],
};

/** Rassen die er anders uitzien dan de soort: sierwaarde, bladkleur, beschrijving, bloei. */
const CV = {
  boerenkool: { 'Nero di Toscana': [3, 'blauw', 'smal, blazig blauwzwart blad (palmkool)'], 'Redbor F1': [3, 'rood', 'diep paars gekruld blad'] },
  daubenton: { 'Daubenton Variegata': [3, '', 'wit gerand blad'] },
  spruitkool: { Rubine: [3, 'rood', 'paarsrode spruiten en blad'] },
  rodekool: { _: [2, 'rood'] },
  koolrabi: { 'Azur Star': [2, 'rood', 'paarse knol'] },
  paksoi: { 'Red Choi': [2, 'rood', 'roodpaars blad'] },
  mosterdblad: { 'Red Giant': [3, 'rood', 'groot paarsrood blad'] },
  stamboon: { 'Purple Teepee': [2, '', 'paarse peulen boven het blad'] },
  stokboon: { Blauhilde: [3, '', 'paarse peulen en lila bloemen'] },
  pronkboon: { 'White Lady': [3, '', 'witte bloemen', ['#f4f2ea', '7-9']], 'Painted Lady': [3, '', 'rood-witte bloemen', ['#e06a5a', '7-9']] },
  peul: { 'Carouby de Maussane': [3, '', 'paarse bloemen', ['#a050a0', '5-6']], 'Golden Sweet': [3, '', 'gele peulen en paarse bloemen', ['#a050a0', '5-6']] },
  tomaat: { 'Black Cherry': [3, '', 'donkerrode kerstomaatjes'], 'Sungold F1': [3, '', 'oranje trossen'] },
  aubergine: { 'Listada de Gandia': [3, '', 'paars-wit gestreepte vruchten'] },
  courgette: { 'Gold Rush': [3, '', 'gele vruchten'] },
  wortel: { 'Purple Haze F1': [1, '', 'paarse peen'] },
  biet: { Chioggia: [2, '', 'rood-wit geringde biet'], "Burpee's Golden": [2, '', 'gele biet'] },
  snijbiet: { 'Bright Lights': [3, 'rood', 'stelen in geel, oranje, roze en rood'], 'Rhubarb Chard': [3, 'rood', 'rode stelen'] },
  amsoi: { 'Rode tuinmelde': [3, 'rood', 'hoog, diep rood blad'] },
  sla: { 'Lollo Rossa': [2, 'rood', 'gekruld, roodgerand blad'], 'Roodborst (eikenbladsla)': [2, 'rood', 'rood eikenblad'] },
  pluksla: { 'Red Salad Bowl': [3, 'rood', 'rood eikenblad, blijft plukbaar'] },
  radicchio: { _: [2, 'rood'] },
  artisjok: { _: [3, 'zilver'] },
  kardoen: { _: [3, 'zilver'] },
  zeekool: { _: [3, 'blauw'] },
  prei: { 'Blauwgroene Winter': [2, 'blauw', 'blauwgrijze waaiers'] },
  basilicum: { 'Dark Opal': [3, 'rood', 'donkerpaars blad'] },
  zuring: { Bloedzuring: [3, '', 'groen blad met bloedrode nerven'] },
  rabarber: { 'Holsteiner Blut': [3, '', 'rode stelen'] },
  oostindische_kers: { Alaska: [3, '', 'wit gemarmerd blad'], 'Empress of India': [3, 'rood', 'donker blad, scharlaken bloemen', ['#b8241e', '6-10']] },
  goudsbloem: { 'Indian Prince': [3, '', 'donkeroranje bloemen', ['#d8641a', '6-10']] },
  afrikaantje: { 'Tagetes Minuta': [1, '', 'hoog, onopvallend'] },
};

const MONTHS = (s) => {
  const out = [];
  for (const part of String(s || '').split(',').filter(Boolean)) {
    const [a, b = a] = part.split('-').map(Number);
    for (let m = a; ; m = (m % 12) + 1) { out.push(m); if (m === b) break; }
  }
  return out;
};

/**
 * Sierwaarde van een gewas of ras: { score 0–3, what, after, slugs, spreads, seeds, hungry, bloom?: { color, months }, foliage? }.
 * base = gewas-id, cv = rasnaam (of null).
 */
export function ornFor(base, cv = null) {
  const r = O[base];
  if (!r) return null;
  const [score, what, after, flags, bloom] = r;
  const o = { score, what, after, slugs: flags.includes('s'), spreads: flags.includes('w'), seeds: flags.includes('u'), hungry: flags.includes('h') };
  if (bloom) o.bloom = { color: bloom[0], months: MONTHS(bloom[1]) };
  const c = CV[base]?.[cv] || CV[base]?._;
  if (c) {
    o.score = c[0];
    if (c[1]) o.foliage = c[1];
    if (c[2] && cv) o.what = c[2];
    if (c[3]) o.bloom = { color: c[3][0], months: MONTHS(c[3][1]) };
  }
  return o;
}

/**
 * Hoe goed past een groente in een border (0–6): sierwaarde, en wat er na de oogst overblijft.
 * Meerjarige groenten en groenten waarvan je plukt laten geen gat achter.
 */
export function borderScore(p) {
  const o = p?.orn;
  if (!o) return 0;
  return o.score + (o.after === 'staan' ? 2 : o.after === 'pluk' ? 1.5 : 0) + (p.crop?.perennial ? 0.5 : 0) - (o.spreads ? 1 : 0);
}

/** Korte tekst voor de plantenkiezer: "mooi: paars gekruld blad · plukken". */
export function ornText(p) {
  const o = p?.orn;
  if (!o) return '';
  const bits = [];
  if (o.score >= 2 && o.what) bits.push(`mooi: ${o.what}`);
  bits.push(AFTER[o.after].name);
  if (o.spreads) bits.push('neemt veel ruimte');
  return bits.join(' · ');
}

// Giftige sierplanten die op een groente lijken (of waarvan delen verwisseld worden): geslacht → [groenten, reden].
const LOOKALIKES = [
  ['Lathyrus', ['doperwt', 'peul', 'sugarsnap'], 'peulen van siererwten (Lathyrus) zijn giftig en lijken op erwten'],
  ['Narcissus', ['ui', 'sjalot', 'knoflook', 'lenteui', 'daslook'], 'narcissenbollen en -blad worden verwisseld met uien'],
  ['Convallaria', ['daslook', 'zuring', 'spinazie'], 'blad van lelietje-van-dalen lijkt op daslook'],
  ['Colchicum', ['daslook', 'zuring'], 'blad van herfsttijloos lijkt op daslook'],
  ['Arum', ['zuring', 'spinazie', 'daslook'], 'jong blad van aronskelk lijkt op zuring'],
  ['Digitalis', ['bernagie', 'zuring'], 'bladrozetten van vingerhoedskruid lijken op bernagie en smeerwortel'],
  ['Aconitum', ['mierikswortel', 'peterselie', 'snijselderij'], 'wortels en blad van monnikskap worden verwisseld met mierikswortel en selderij'],
  ['Physalis', ['tomatillo'], 'de lampionplant (Physalis alkekengi) is giftig, behalve de rijpe vrucht'],
  ['Solanum', ['peper', 'tomaat'], 'oranje bessen van sierkers (Solanum pseudocapsicum) lijken op pepertjes en tomaatjes'],
];

/** Giftige sierplanten in dezelfde border die op deze groente lijken: [{ genus, why }]. */
export function lookalikes(crop, plants) {
  const out = [];
  for (const [genus, crops, why] of LOOKALIKES) {
    if (!crops.includes(crop.crop?.base)) continue;
    const hit = plants.find((p) => p.type !== 'groente' && (p.lat || '').split(' ')[0] === genus && !(genus === 'Solanum' && /lycopersicum|tuberosum|melongena/.test(p.lat)));
    if (hit) out.push({ genus, plant: hit, why });
  }
  return out;
}

/** Wat kan er na de oogst op dat plekje (nateelt of bollen)? */
export function followUp(p) {
  const h = p.crop?.harvest || [];
  const last = h.length ? h[h.length - 1] : 9;
  const end = last < 3 ? last + 12 : last;
  if (end <= 7) return 'zet er na de oogst boerenkool, andijvie, Bright Lights-snijbiet of een zomerbloeier neer';
  if (end <= 9) return 'zaai er na de oogst winterpostelein of veldsla, of plant er voorjaarsbollen';
  return 'plant er in de herfst voorjaarsbollen, of laat er een bodembedekker overheen groeien';
}

/** Hoe ver ligt het verste punt van een veelhoek van de rand (m)? Ruwe schatting met een raster. */
export function deepestPoint(poly, distToEdge, pointIn) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const step = Math.max(0.1, Math.max(x1 - x0, y1 - y0) / 30);
  let best = 0;
  for (let x = x0 + step / 2; x < x1; x += step) {
    for (let y = y0 + step / 2; y < y1; y += step) {
      if (pointIn([x, y], poly)) best = Math.max(best, distToEdge([x, y]));
    }
  }
  return best;
}

/**
 * Staat een groente in deze maand in de grond? Van zaaien buiten of uitplanten tot het eind van de oogst.
 * Meerjarige groenten staan er altijd (in de winter bovengronds weg, dat regelt de bladstand).
 */
export function inGround(p, m) {
  const c = p?.crop;
  if (!c || c.perennial) return true;
  const start = c.plant[0] ?? c.sowOut[0] ?? (c.sowIn.length ? (c.sowIn[c.sowIn.length - 1] % 12) + 1 : null);
  const end = c.harvest[c.harvest.length - 1];
  if (start == null || end == null) return true;
  for (let k = start, i = 0; i < 12; k = (k % 12) + 1, i++) {
    if (k === m) return true;
    if (k === end) return false;
  }
  return true;
}

/** Laatste oogstmaand (voor de opvolger), of null. */
export function harvestEnd(p) {
  const h = p?.crop?.harvest;
  return h?.length ? h[h.length - 1] : null;
}
