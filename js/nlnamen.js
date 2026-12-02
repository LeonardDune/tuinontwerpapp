// Nederlandse plantennamen volgens "Nederlandse namen van cultuurplanten, standaardlijst 2024"
// (Naktuinbouw & Nederlandse Vereniging van Botanische Tuinen; vrij te gebruiken met bronvermelding).
// Gebruik: zoeken op elke gangbare naam (ook alternatieve: "moeskruid" vindt kervel) en een Nederlandse naam
// voor planten die er nog geen hebben (sommige Esveld-cultivars).

import { PLANTS } from './plantdb.js';
import { latKey, synonym, nameParts } from './esveld.js';

export const NLNAMES = { loaded: false, count: 0, source: '' };
let index = new Map();

/** Lijst laden (data/nlnamen.json, hoort bij de app). */
export async function loadNames() {
  if (NLNAMES.loaded) return NLNAMES;
  try {
    const res = await fetch('data/nlnamen.json');
    if (!res.ok) return NLNAMES;
    const data = await res.json();
    index = new Map();
    for (const [lat, nl, alts, groups] of data.items) index.set(synonym(latKey(lat)), { nl, alts, groups });
    NLNAMES.loaded = true;
    NLNAMES.count = data.items.length;
    NLNAMES.source = data.source;
  } catch { /* zonder namenlijst werkt alles gewoon */ }
  return NLNAMES;
}

/** Namen bij een Latijnse naam: eerst de hele naam (met cultivar), dan de soort, dan het geslacht. */
export function namesFor(lat) {
  if (!lat || !index.size) return null;
  const full = index.get(synonym(latKey(lat)));
  if (full) return full;
  const n = nameParts(lat);
  return index.get(synonym(n.species)) || null;
}

/** Alle planten in de database: alternatieve namen voor het zoeken, en een Nederlandse naam waar die ontbreekt. */
export function applyNames() {
  if (!index.size) return 0;
  let filled = 0;
  for (const p of PLANTS.values()) {
    const e = namesFor(p.lat);
    if (!e) continue;
    p.alt = [e.nl, ...e.alts];
    if (!p.nl || p.nl === p.lat) {
      const cv = nameParts(p.lat).cv ? /['‘](.+)['’]/.exec(p.lat)?.[1] : null;
      p.nl = cv ? `${e.nl} '${cv}'` : e.nl;
      filled++;
    }
  }
  return filled;
}
