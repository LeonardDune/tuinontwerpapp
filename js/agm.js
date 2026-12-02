// RHS Recommended: Award of Garden Merit (AGM): planten en rassen die bij de proeven van de RHS betrouwbaar en
// goed bleken, met hun winterhardheid (H1–H7). De lijst is van de RHS en staat daarom niet in de app: je importeert
// hem zelf (Instellingen ▸ RHS-aanbevelingen importeren) en hij wordt alleen op dit apparaat bewaard.

import { PLANTS } from './plantdb.js';
import { latKey, synonym, nameParts } from './esveld.js';
import { saveCatalog, loadCatalog, deleteCatalog } from './storage.js';

export const AGM = { loaded: false, count: 0, matched: 0 };
let items = [];

/** Winterhardheid (RHS) als korte tekst; H1–H3 is in Nederland niet winterhard. */
export const HARDINESS = {
  H1a: 'niet winterhard (kas boven 15 °C)', H1b: 'niet winterhard (kas 10–15 °C)', H1c: 'niet winterhard (kas 5–10 °C)',
  H2: 'niet winterhard (vorstvrij overwinteren)', H3: 'matig winterhard (tot −5 °C)', H4: 'winterhard tot −10 °C',
  H5: 'winterhard tot −15 °C', H6: 'winterhard tot −20 °C', H7: 'zeer winterhard (onder −20 °C)',
};

export async function loadAgm() {
  if (AGM.loaded) return AGM;
  const data = await loadCatalog('agm').catch(() => null);
  if (data) useAgm(data);
  return AGM;
}

export async function importAgm(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('Dit is geen geldig bestand (JSON).'); }
  if (!/Award of Garden Merit/.test(data?.source || '') || !Array.isArray(data.items)) throw new Error('Dit bestand is geen lijst met RHS-aanbevelingen.');
  await saveCatalog('agm', data);
  useAgm(data);
  return AGM;
}

export async function removeAgm() { await deleteCatalog('agm'); }

export function useAgm(data) {
  items = data.items;
  AGM.loaded = true;
  AGM.count = items.length;
  applyAgm();
}

/** Planten in de database markeren (opnieuw aanroepen als er planten bijkomen, zoals de Esveld-catalogus). */
export function applyAgm() {
  if (!items.length) return 0;
  const full = new Map(), byCv = new Map();
  for (const [lat, h, year] of items) {
    const v = { h, year };
    full.set(synonym(latKey(lat)), v);
    const n = nameParts(lat);
    if (n.cv) byCv.set(`${synonym(n.species).split(' ')[0]}|${n.cv}`, v);
  }
  let n = 0;
  for (const p of PLANTS.values()) {
    if (!p.lat) continue;
    const np = nameParts(p.lat);
    const v = full.get(synonym(latKey(p.lat))) || (np.cv ? byCv.get(`${synonym(np.species).split(' ')[0]}|${np.cv}`) : null);
    if (v) { p.agm = v; n++; } else delete p.agm;
  }
  AGM.matched = n;
  return n;
}
