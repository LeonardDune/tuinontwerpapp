// Oogst van vaste eetbare planten: kruiden, eetbare bloemen, struiken, fruitbomen en klimmers in de siertuin.
// Per plant wat je oogst (vrucht, blad, bloem, scheut, zaad, wortel, noot, knop, stengel) en in welke maanden,
// en hoeveel planten je nodig hebt om er één keer een maaltijd (of een pot thee, een pot jam) van te maken.
// Naar MergenMetz, De Eetbare Siertuin (De Tuin op Tafel 2020): "liever grote groepen van een paar goede soorten
// dan honderd losse planten, want van een paar blaadjes per soort maak je geen maaltijd".
// Groenten hebben hun eigen zaai- en oogstkalender (groenten.js); daarvoor geeft deze module niets.
//
// HARVEST: geslacht of 'geslacht-soort' (kleine letters) → { parts: [[deel, 'maanden', gebruik]], meal, warn }
//   meal = planten voor één oogst voor 2 tot 4 personen; warn = waar je op moet letten.
//   Bij een bloem-deel zonder maanden gelden de bloeimaanden van de plant zelf.

import { fruitLook } from './elplants.js';

export const PARTS = {
  vrucht: 'vrucht', noot: 'noten', blad: 'blad', bloem: 'bloemen', knop: 'bloemknoppen', scheut: 'jonge scheuten',
  stengel: 'stengels', zaad: 'zaad', wortel: 'wortel', bel: 'hopbellen', bottel: 'bottels', peul: 'jonge peulen',
};

const H = (parts, meal, warn = '') => ({ parts: parts.map(([part, months, use]) => ({ part, months: months || '', use: use || '' })), meal, warn });

export const HARVEST = {
  // kruiden
  agastache: H([['blad', '5-9', 'thee, anijssmaak'], ['bloem', '', 'salade, zoet']], 3),
  lavandula: H([['bloem', '', 'gebak, siroop, spaarzaam gebruiken']], 3),
  origanum: H([['blad', '5-9', 'vers en gedroogd'], ['bloem', '', 'salade']], 2),
  thymus: H([['blad', '3-10', 'vers en gedroogd, wintergroen'], ['bloem', '', 'salade']], 3),
  chamaemelum: H([['bloem', '', 'thee']], 6),
  'salvia-officinalis': H([['blad', '4-10', 'vers en gedroogd'], ['bloem', '', 'salade']], 1),
  'salvia-rosmarinus': H([['blad', '1-12', 'vers, het hele jaar'], ['bloem', '', 'salade']], 1),
  rosmarinus: H([['blad', '1-12', 'vers, het hele jaar'], ['bloem', '', 'salade']], 1),
  'allium-schoenoprasum': H([['blad', '3-10', 'vers knippen'], ['bloem', '', 'salade, pittig']], 3),
  'allium-tuberosum': H([['blad', '4-10', 'knoflooksmaak'], ['bloem', '', 'salade']], 3),
  mentha: H([['blad', '4-10', 'thee, salade']], 1, 'woekert: plant in een pot zonder bodem of in een vak met een rand'),
  melissa: H([['blad', '4-9', 'thee, citroensmaak']], 1, 'zaait zich uit: knip de bloei weg'),
  foeniculum: H([['blad', '5-9', 'vis, salade'], ['bloem', '', 'salade'], ['zaad', '8-10', 'kruid, thee']], 2, 'zaait zich flink uit: knip zaadschermen weg die je niet oogst'),
  hyssopus: H([['blad', '5-9', 'kruid, bitter'], ['bloem', '', 'salade']], 2),
  'sanguisorba-minor': H([['blad', '3-10', 'salade, komkommersmaak']], 4),
  levisticum: H([['blad', '4-9', 'soep'], ['zaad', '8-9', 'kruid']], 1),
  myrrhis: H([['blad', '3-6', 'zoet, anijs'], ['zaad', '5-6', 'groen, als snoepje'], ['wortel', '10-11', 'gekookt']], 2),
  // eetbare bloemen en vaste planten
  'campanula-persicifolia': H([['bloem', '', 'salade'], ['blad', '4-6', 'jong, salade']], 5),
  lamium: H([['blad', '3-6', 'jong, als spinazie'], ['bloem', '', 'salade, zoet']], 5),
  'centaurea-cyanus': H([['bloem', '', 'salade, garnering']], 10),
  monarda: H([['blad', '5-9', 'thee'], ['bloem', '', 'salade, thee']], 2),
  'centranthus-ruber': H([['blad', '4-6', 'jong, salade'], ['wortel', '10', 'gekookt']], 4),
  angelica: H([['stengel', '4-6', 'gekonfijt, in rabarbercompote'], ['zaad', '8-9', 'kruid'], ['wortel', '10', 'kruid, likeur']], 1, 'lijkt op giftige schermbloemen (gevlekte scheerling): oogst alleen van je eigen, zeker herkende plant'),
  malva: H([['blad', '5-9', 'salade, soep'], ['bloem', '', 'salade']], 3),
  althaea: H([['wortel', '10-11', 'vanaf het tweede jaar; siroop, thee'], ['blad', '5-8', 'jong, soep'], ['bloem', '', 'salade']], 2),
  'silene-vulgaris': H([['scheut', '3-5', 'als spinazie, rauw of kort gestoofd']], 6),
  'hemerocallis-fulva': H([['scheut', '3-4', 'gestoofd'], ['knop', '6-8', 'gebakken, als sperzieboon'], ['bloem', '', 'salade, gevuld']], 4, 'eet de eerste keer weinig: niet iedereen verdraagt daglelie'),
  viola: H([['bloem', '', 'salade, garnering']], 10),
  'tropaeolum-majus': H([['blad', '6-10', 'salade, pittig'], ['bloem', '', 'salade'], ['zaad', '8-9', 'ingelegd als kappertjes']], 3),
  'calendula-officinalis': H([['bloem', '', 'salade, kleur in rijst']], 4),
  'borago-officinalis': H([['bloem', '', 'salade, ijsblokjes'], ['blad', '5-7', 'jong']], 3, 'zaait zich flink uit'),
  'allium-ursinum': H([['blad', '3-5', 'pesto, soep'], ['knop', '5', 'ingelegd']], 10, 'lijkt op lelietje-van-dalen en herfsttijloos (beide giftig): plant ze niet bij elkaar'),
  // struiken
  'fragaria-vesca': H([['vrucht', '6-9', 'vers']], 15),
  fragaria: H([['vrucht', '6-7', 'vers, jam']], 8),
  'ribes-rubrum': H([['vrucht', '7', 'vers, jam, sap']], 1),
  'ribes-nigrum': H([['vrucht', '7', 'jam, sap']], 1),
  'ribes-uva-crispa': H([['vrucht', '6-7', 'vers, jam']], 1),
  'ribes-sanguineum': H([['bloem', '', 'salade'], ['vrucht', '8', 'flauw; gelei']], 2),
  ribes: H([['vrucht', '7', 'vers, jam']], 1),
  vaccinium: H([['vrucht', '7-9', 'vers']], 2, 'wil zure grond (pH 4,5–5,5)'),
  caragana: H([['bloem', '', 'salade'], ['peul', '6-7', 'jong, als peultjes'], ['zaad', '8', 'gekookt, als erwten']], 2),
  'elaeagnus-ebbingei': H([['vrucht', '4-5', 'vers, zoetzuur']], 1),
  elaeagnus: H([['vrucht', '9-10', 'vers, jam']], 1),
  rosa: H([['bloem', '', 'blaadjes in salade, siroop'], ['bottel', '8-10', 'jam, thee']], 2, 'haal de haartjes rond de zaden uit de bottels'),
  sambucus: H([['bloem', '5-6', 'siroop, beignets'], ['vrucht', '8-9', 'alleen gekookt: jam, sap']], 1, 'rauwe bessen, blad en stengels zijn giftig: bessen altijd koken'),
  corylus: H([['noot', '9-10', 'vers, geroosterd']], 1),
  mahonia: H([['bloem', '', 'salade, zoet'], ['vrucht', '7-8', 'zuur; gelei, met appel']], 2),
  aronia: H([['vrucht', '8-9', 'wrang; sap, jam, gedroogd']], 1),
  amelanchier: H([['vrucht', '6-7', 'vers, jam']], 1),
  'lonicera-caerulea': H([['vrucht', '5-6', 'vers, jam']], 2),
  hippophae: H([['vrucht', '8-9', 'sap, jam; rijk aan vitamine C']], 1, 'mannelijke en vrouwelijke planten nodig; doornen'),
  'cornus-mas': H([['vrucht', '8-9', 'jam, likeur']], 1),
  rubus: H([['vrucht', '7-9', 'vers, jam']], 2),
  // bomen
  malus: H([['vrucht', '8-10', 'vers, moes, sap']], 1),
  pyrus: H([['vrucht', '8-10', 'vers, stoofpeer']], 1),
  'prunus-avium': H([['vrucht', '6-7', 'vers']], 1),
  'prunus-cerasus': H([['vrucht', '7-8', 'jam, taart']], 1),
  'prunus-domestica': H([['vrucht', '8-9', 'vers, jam']], 1),
  'prunus-insititia': H([['vrucht', '9-10', 'jam']], 1),
  'prunus-persica': H([['vrucht', '8-9', 'vers']], 1),
  'prunus-armeniaca': H([['vrucht', '7-8', 'vers, jam']], 1),
  'prunus-dulcis': H([['noot', '9', 'vers, geroosterd']], 1),
  'prunus-spinosa': H([['vrucht', '10-11', 'na de eerste vorst; likeur, jam']], 2),
  juglans: H([['noot', '9-10', 'vers, gedroogd']], 1),
  castanea: H([['noot', '10', 'gepoft']], 1),
  olea: H([['vrucht', '10-11', 'alleen na inleggen; rijpt in Nederland zelden']], 1),
  ficus: H([['vrucht', '8-9', 'vers'], ['blad', '5-8', 'om vis of rijst in te pakken']], 1),
  cydonia: H([['vrucht', '10', 'gekookt: gelei, compote']], 1),
  mespilus: H([['vrucht', '11', 'na vorst of na laten rijpen']], 1),
  morus: H([['vrucht', '7-8', 'vers']], 1),
  asimina: H([['vrucht', '9-10', 'vers']], 1, 'twee rassen nodig voor de bestuiving'),
  diospyros: H([['vrucht', '11', 'zacht laten worden']], 1),
  // klimmers
  vitis: H([['vrucht', '9-10', 'vers, sap'], ['blad', '5-6', 'jong, gevuld']], 1),
  actinidia: H([['vrucht', '10', 'laten narijpen']], 1, 'mannelijke en vrouwelijke plant nodig (behalve zelfbestuivende rassen)'),
  humulus: H([['scheut', '3-5', 'als asperges'], ['bel', '8-9', 'thee, bier']], 2),
  // meerjarige groenten die als vaste plant in de border staan
  cynara: H([['knop', '6-8', 'gekookt']], 1),
  rheum: H([['stengel', '4-6', 'compote, taart']], 1, 'het blad is giftig: eet alleen de stelen'),
  asparagus: H([['scheut', '4-6', 'vanaf het derde jaar']], 6),
};

function monthsOf(spec) {
  if (!spec) return [];
  const out = [];
  for (const part of String(spec).split(',')) {
    const [a, b] = part.split('-').map(Number);
    if (b == null) { out.push(a); continue; }
    let m = a;
    for (let k = 0; k < 12; k++) { out.push(m); if (m === b) break; m = (m % 12) + 1; }
  }
  return [...new Set(out)].filter((m) => m >= 1 && m <= 12);
}

/** Sleutels om in HARVEST te zoeken: eerst 'geslacht-soort', dan het geslacht. */
function keysOf(lat) {
  const w = String(lat || '').replace(/\s[×x]\s/g, ' ').replace(/['"‘’].*$/, '').trim().toLowerCase().split(/\s+/);
  const g = w[0] || '', sp = w[1] && /^[a-z-]+$/.test(w[1]) ? `${g}-${w[1]}` : '';
  return [sp, g].filter(Boolean);
}

const MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

/** Maanden als korte tekst: 'mei–okt', 'jul', of 'hele jaar'. Gaat ook over de jaargrens (nov–feb). */
export function monthSpan(ms) {
  if (!ms?.length) return '';
  if (ms.length === 12) return 'hele jaar';
  const set = new Set(ms);
  const runs = [];
  for (let m = 1; m <= 12; m++) {
    if (!set.has(m) || set.has(((m + 10) % 12) + 1)) continue; // begin van een reeks: vorige maand niet
    let e = m;
    while (set.has((e % 12) + 1) && (e % 12) + 1 !== m) e = (e % 12) + 1;
    runs.push(m === e ? MON[m - 1] : `${MON[m - 1]}–${MON[e - 1]}`);
  }
  return runs.join(', ');
}

/**
 * Wat je van een vaste eetbare plant oogst. Geeft { parts: [{ part, name, months, use }], months, meal, warn }
 * of null (geen eetbare plant, of een groente: die heeft een eigen oogstkalender).
 * fruitMonths: oogstmaanden van fruit dat niet in de tabel staat (uit de vruchtgegevens), als terugval.
 */
export function harvestOf(p, fruitMonths = null) {
  if (!p || p.crop) return null;
  let h = null;
  for (const k of keysOf(p.lat)) if (HARVEST[k]) { h = HARVEST[k]; break; }
  if (!h) {
    if (!fruitMonths?.length) return null;
    h = H([['vrucht', '', '']], 1);
    h.parts[0].fallback = fruitMonths;
  }
  const parts = h.parts.map((x) => {
    const months = x.fallback || (x.months ? monthsOf(x.months) : x.part === 'bloem' ? [...(p.bloom || [])] : []);
    return { part: x.part, name: PARTS[x.part], months, use: x.use };
  }).filter((x) => x.months.length);
  if (!parts.length) return null;
  const months = [...new Set(parts.flatMap((x) => x.months))].sort((a, b) => a - b);
  return { parts, months, meal: h.meal, warn: h.warn };
}

/** Oogst van een plant uit de database, met de vruchtgegevens als terugval voor fruit dat niet in de tabel staat. */
export function plantHarvest(p) {
  if (!p || p.crop) return null;
  const f = fruitLook(p);
  return harvestOf(p, f?.fruit ? f.fruitMonths : null);
}

/** Korte tekst: 'oogst: blad mei–okt, bloemen jun–jul'. */
export function harvestText(h) {
  if (!h) return '';
  return `oogst: ${h.parts.map((x) => `${x.name} ${monthSpan(x.months)}`).join(', ')}`;
}

/** Welke delen: 'blad, bloemen'. */
export function partsText(h) {
  return h ? h.parts.map((x) => x.name).join(', ') : '';
}

/**
 * Te kleine groepen voor een maaltijd. items: [{ name, n, h }] (n = aantal planten in het vak).
 * Geeft [{ name, n, meal }] voor elke plant met minder planten dan er voor één oogst nodig zijn.
 */
export function smallGroups(items) {
  return items.filter((x) => x.h && x.h.meal > 1 && x.n < x.h.meal).map((x) => ({ name: x.name, n: x.n, meal: x.h.meal }));
}
