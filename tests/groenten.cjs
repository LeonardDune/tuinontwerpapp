// Moestuin: groenten met teeltgegevens als derde plantenbron, Nederlandse namen (Naktuinbouw), RHS-keurmerk en links.
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8123/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
function assert(c, m) { if (!c) throw new Error('ASSERT: ' + m); console.log('  ✓', m); }

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE);
  await page.waitForFunction(() => window.app && window.app.ready);

  console.log('Gegevens');
  const db = await page.evaluate(async () => {
    const D = await import('./js/plantdb.js'); const N = await import('./js/nlnamen.js'); const W = await import('./js/wish.js');
    const all = [...D.PLANTS.values()];
    const veg = all.filter((p) => p.type === 'groente');
    const matina = D.PLANTS.get('tomaat__matina');
    const moes = D.searchPlants({ q: 'moeskruid' }).map((r) => r.p.nl);
    const tom = D.searchPlants({ source: 'groente', q: 'tomaat' }).length;
    const eigen = D.searchPlants({ source: 'eigen' }).some((r) => r.p.type === 'groente');
    const fit = { laag: D.fitsBedType('laag', 'laag', 'groente'), hoogInLaag: D.fitsBedType('hoog', 'laag', 'groente'), moestuin: D.fitsBedType('hoog', 'moestuin', 'groente'), vaste: D.fitsBedType('laag', 'moestuin', 'vaste'), laagVak: D.searchPlants({ source: 'groente', btype: 'laag', onlyFit: true }).length };
    const border = W.wishCandidates({ layer: 'vaste', height: 'laag', seasons: [] }, { site: { btype: 'laag' } }).list.some((c) => c.p.type === 'groente');
    return { n: veg.length, crops: veg.filter((p) => !p.crop.cv).length, matina: matina && { nl: matina.nl, lat: matina.lat, seed: matina.seedUrl, harvest: matina.crop.harvest, rot: matina.crop.rot }, names: N.NLNAMES.count, moes, tom, eigen, fit, border };
  });
  assert(db.crops >= 75 && db.n >= 300, `${db.crops} gewassen, ${db.n} groenten met rassen`);
  assert(db.matina && db.matina.nl === "Tomaat 'Matina'" && /Solanum lycopersicum 'Matina'/.test(db.matina.lat) && db.matina.rot === 'vrucht' && db.matina.harvest.includes(8), 'ras met eigen naam, oogstmaanden en wisselteeltgroep (tomaat \'Matina\')');
  assert(/tuinzaden\.eu\/nl\/zoeken.*Tomaat%20Matina/.test(db.matina.seed), 'link naar het ras bij tuinzaden.eu');
  assert(db.names > 5000 && db.moes.some((n) => /kervel/i.test(n)), `Nederlandse namenlijst (${db.names} namen): "moeskruid" vindt ${db.moes.join(', ')}`);
  assert(db.tom >= 8 && !db.eigen, `bron "Groenten": ${db.tom} tomaten; de basislijst bevat geen groenten`);
  assert(db.fit.laag && !db.fit.hoogInLaag && db.fit.moestuin && db.fit.vaste && db.fit.laagVak > 100, `groenten passen op hoogte, ook in een laag vak (${db.fit.laagVak}); in een moestuinvak past alles`);
  assert(!db.border, 'geen groenten als voorstel in een gewone border');

  console.log('RHS-keurmerk (op dit apparaat)');
  const agm = await page.evaluate(async () => {
    const A = await import('./js/agm.js'); const D = await import('./js/plantdb.js'); const S = await import('./js/site.js');
    const data = { source: 'RHS Recommended: Award of Garden Merit (test)', items: [["Pisum sativum ‘Hurst Green Shaft’", 'H3', 1993], ["Nepeta × faassenii ‘Walker’s Low’", 'H7', 2008], ['Basella alba', 'H1c', 2010]] };
    await A.importAgm(new File([JSON.stringify(data)], 'rhs.json'));
    const pea = D.PLANTS.get('doperwt__hurst_green_shaft');
    const kat = D.PLANTS.get('kattenkruid');
    return { matched: A.AGM.matched, pea: pea.agm, kat: kat.agm, exp: S.exposureProblem(pea, { exposure: 'open' }), n: D.searchPlants({ agm: true }).length };
  });
  assert(agm.pea?.h === 'H3' && agm.kat?.h === 'H7' && agm.n === agm.matched && agm.matched >= 2, `keurmerk herkend op naam en cultivar (${agm.matched})`);
  assert(/matig winterhard/.test(agm.exp || ''), 'RHS-winterhardheid telt mee bij de ligging (H3 = matig winterhard)');

  console.log('Moestuinvak');
  await page.evaluate(async () => {
    const a = window.app; const { newDoc } = await import('./js/model.js');
    const d = newDoc('Moestuin');
    d.layers[0].items.push({ type: 'shape', id: 'M', name: 'Moestuin', kind: 'polygon', rect: true, bed: true, btype: 'moestuin', light: 'zon', planting: { mix: [] }, points: [[0, 0], [4, 0], [4, 2.4], [0, 2.4]], color: '#b38b4d', width: 0.03 });
    a.openDoc(d, true); a.setTool('lasso'); a.setSelection(new Set(['M'])); a.state.plantStep = 3;
  });
  await page.click('#btn-planting');
  await page.click('#plant-menu [data-pm="bed"]');
  await page.click('#plant-panel [data-gadd="0"]');
  assert(await page.locator('#dlg-plants [data-f="source"]').inputValue() === 'groente', 'in een moestuinvak opent de plantenkiezer met de bron "Groenten (moestuin)"');
  await page.fill('#dlg-plants [data-f="q"]', 'tomaat matina');
  await page.click('#dlg-plants [data-act="search"]');
  const txt = await page.locator('#dlg-plants .plant').first().innerText();
  assert(/rijen 80 cm, in de rij 60 cm/.test(txt) && /oogst jul–okt/.test(txt) && /tuinzaden\.eu/.test(txt) && /RHS/.test(txt), 'teeltgegevens en links in de lijst');
  await page.screenshot({ path: path.join(OUT, 'groenten.png') });
  await page.click('#dlg-plants .plant >> nth=0');
  const mix = await page.evaluate(() => { const a = window.app; const bed = a.store.findItem('M').item; const R = a.store.doc.planting.roles; return bed.garden.strips[0].crops.map((m) => R.find((r) => r.id === m.role)?.label); });
  assert(mix.length === 1 && /Matina/.test(mix[0]), 'tomaat \'Matina\' in bed 1 van het moestuinvak');
  assert(!errors.length, 'geen JavaScript-fouten' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
  console.log('Alle moestuintests geslaagd.');
})().catch((e) => { console.error(e); process.exit(1); });
