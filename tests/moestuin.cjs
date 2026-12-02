// Moestuinvak: bedden en paden, gewassen in rijen, aantallen, buren, wisselteelt over de jaren, kalender, tekening.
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
  await page.evaluate(async () => {
    const a = window.app; const { newDoc } = await import('./js/model.js');
    const d = newDoc('Moestuin');
    // 6 m lang, 3 m breed: twee bedden van 1,2 m met een pad van 30 cm (rest aan de randen)
    d.layers[0].items.push({ type: 'shape', id: 'M', name: 'Moestuin', kind: 'polygon', rect: true, bed: true, btype: 'moestuin', light: 'zon', planting: { mix: [] }, points: [[0, 0], [6, 0], [6, 3], [0, 3]], color: '#b38b4d', width: 0.03 });
    a.openDoc(d, true); a.cam.zoom = 120; a.cam.rot = 0; a.cam.x = 100; a.cam.y = 150; a.cameraChanged(); a.setTool('lasso'); a.setSelection(new Set(['M'])); a.state.plantStep = 3;
  });
  await page.click('#btn-planting');
  await page.click('#plant-menu [data-pm="bed"]');
  const panel = page.locator('#plant-panel');
  assert(await panel.locator('.garden').isVisible() && await panel.locator('.gstrips > li').count() === 2, 'moestuinvak: in stap 3 de bedden (2 bedden van 120 cm)');
  const add = async (strip, q) => {
    await panel.locator(`[data-gadd="${strip}"]`).click();
    await page.fill('#dlg-plants [data-f="q"]', q);
    await page.click('#dlg-plants [data-act="search"]');
    await page.click('#dlg-plants .plant >> nth=0');
  };
  await add(0, "peen nantaise");
  await add(0, 'ui sturon');
  await add(1, 'stamboon speedy');
  await add(1, 'knoflook thermidrome');
  const st = await page.evaluate(async () => {
    const M = await import('./js/moestuin.js'); const P = await import('./js/planting.js');
    const a = window.app; const bed = a.store.findItem('M').item; const R = P.rolesMap(a.store.doc);
    const list = M.gardenPlants(bed, R).map((x) => ({ name: R[x.role].label, n: x.n, rows: x.c.rows, per: x.c.perRow, len: x.c.len }));
    return { list, checks: M.gardenChecks(bed, R) };
  });
  const peen = st.list.find((x) => /Peen/.test(x.name));
  assert(peen && peen.rows === 4 && peen.per === 75 && peen.n === 300, `peen: 4 rijen (25 cm) × 75 planten (4 cm) op 3 m = ${peen?.n}`);
  const bad = st.checks.find((c) => c.label === 'Buren');
  assert(bad && bad.ok === false && /Knoflook.*Stamboon|Stamboon.*Knoflook/.test(bad.text), `buren: ${bad?.text}`);
  await page.screenshot({ path: path.join(OUT, 'moestuin.png') });
  // lengte zelf invullen
  await panel.locator('[data-strip="0"] .glen').first().fill('2');
  await panel.locator('[data-strip="0"] .glen').first().press('Tab');
  const len = await page.evaluate(async () => { const M = await import('./js/moestuin.js'); const P = await import('./js/planting.js'); const a = window.app; return M.gardenPlants(a.store.findItem('M').item, P.rolesMap(a.store.doc)).filter((x) => x.strip === 0).map((x) => Math.round(x.c.len * 10) / 10); });
  assert(len[0] === 2 && Math.abs(len[1] - (len[0] + len[1] - 2)) < 0.01, `peen 2 m, de ui krijgt de rest (${len.join(' + ')} m)`);
  // plantenlijst telt mee
  const pl = await page.evaluate(async () => { const { plantList } = await import('./js/plantlist.js'); return plantList(window.app.store.doc).rows.map((r) => r.count); });
  assert(pl.length === 4 && pl.every((n) => n > 0), 'de plantenlijst telt de gewassen van de bedden');
  assert(await panel.locator('.gcal tbody tr').count() === 4, 'zaai- en oogstkalender met de vier gewassen');
  // nieuw seizoen: wisselteelt
  await panel.locator('[data-act="gseason"]').click();
  const s2 = await page.evaluate(() => { const g = window.app.store.findItem('M').item.garden; return { year: g.year, hist: Object.keys(g.history), crops: g.strips.map((s) => s.crops.length) }; });
  assert(s2.year === new Date().getFullYear() + 1 && s2.hist.length === 1 && s2.crops.every((n) => n === 0), 'nieuw seizoen: vorig jaar bewaard, bedden leeg');
  assert(/vorig jaar: Peen/.test(await panel.locator('[data-strip="0"] .ghead').innerText()), 'bij elk bed staat wat er vorig jaar stond');
  await add(0, 'wortel paris market');
  const rot = await page.evaluate(async () => { const M = await import('./js/moestuin.js'); const P = await import('./js/planting.js'); const a = window.app; return M.gardenChecks(a.store.findItem('M').item, P.rolesMap(a.store.doc)).find((c) => c.label === 'Wisselteelt'); });
  assert(rot.ok === false && /bed 1: schermbloemigen stonden er vorig jaar ook/.test(rot.text), `wisselteelt: ${rot.text}`);
  assert(!errors.length, 'geen JavaScript-fouten' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
  console.log('Alle moestuinvak-tests geslaagd.');
})().catch((e) => { console.error(e); process.exit(1); });
