// Selecteren: een maatlijn vlak naast de rand van een ander vlak is te pakken; nog een keer tikken = het volgende element.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8123/';
function assert(c, m) { if (!c) throw new Error('ASSERT: ' + m); console.log('  ✓', m); }

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.app && window.app.ready);
  await page.evaluate(async () => {
    const a = window.app; const { newDoc } = await import('./js/model.js');
    const d = newDoc('Selecteren');
    // eerst de maatlijn, dan het pad erboven (zoals in de tekening: het pad ligt bovenop)
    d.layers[0].items.push(
      { type: 'dim', id: 'D', a: [2.08, 0], b: [2.08, 3.078], offset: 0, color: '#1d2b36' },
      { type: 'shape', id: 'P', kind: 'polygon', rect: true, points: [[0, 0], [2, 0], [2, 3.078], [0, 3.078]], color: '#777', width: 0.05, fill: '#e8e4dc', hatch: 'klinker' },
    );
    a.openDoc(d, true); a.cam.zoom = 120; a.cam.rot = 0; a.cam.x = 300; a.cam.y = 200; a.cameraChanged(); a.setTool('lasso');
  });
  const scr = (x, y) => page.evaluate(([X, Y]) => { const a = window.app; const r = a.canvas.getBoundingClientRect(); const s = a.cam.toScreen([X, Y]); return [r.left + s[0], r.top + s[1]]; }, [x, y]);
  const sel = () => page.evaluate(() => [...window.app.selection].join(','));
  const tap = async (x, y) => { const [sx, sy] = await scr(x, y); await page.mouse.click(sx, sy); await page.waitForTimeout(450); };
  await tap(2.08, 1.5);
  assert(await sel() === 'D', 'tik op de maatlijn (8 cm naast de rand van het pad): de maatlijn, niet het pad');
  await tap(1, 1.5);
  assert(await sel() === 'P', 'tik midden in het pad: het pad');
  await tap(2.08, 1.5);
  assert(await sel() === 'D', 'met het pad geselecteerd: tik op de maatlijn selecteert de maatlijn');
  await tap(2.08, 1.5);
  assert(await sel() === 'P', 'nog een keer op dezelfde plek: het volgende element (het pad)');
  await tap(2.08, 1.5);
  assert(await sel() === 'D', 'en weer terug naar de maatlijn');
  await tap(2.02, 1.5);
  assert(await sel() === 'P', 'tik op de rand van het pad zelf: het pad');
  // wensvakjes die het hele plantvak bedekken: het vak blijft te pakken
  await page.evaluate(async () => {
    const a = window.app; const { newDoc } = await import('./js/model.js'); const d = newDoc('Wens');
    d.layers[0].items.push({ type: 'shape', id: 'B', kind: 'polygon', rect: true, bed: true, btype: 'middel', planting: { mix: [] }, points: [[0, 0], [4, 0], [4, 2], [0, 2]], color: '#3f7a2e', width: 0.03 },
      { type: 'shape', id: 'W1', kind: 'polygon', group: true, bedId: 'B', wish: { layer: 'vaste', height: 'middel', seasons: [] }, planting: { mix: [] }, points: [[0, 0], [2, 0], [2, 2], [0, 2]], color: '#7a5', width: 0.02 },
      { type: 'shape', id: 'W2', kind: 'polygon', group: true, bedId: 'B', wish: { layer: 'vaste', height: 'laag', seasons: [] }, planting: { mix: [] }, points: [[2, 0], [4, 0], [4, 2], [2, 2]], color: '#7a5', width: 0.02 });
    a.openDoc(d, true); a.cam.zoom = 120; a.cam.rot = 0; a.cam.x = 300; a.cam.y = 200; a.cameraChanged(); a.setTool('lasso');
  });
  await tap(1, 1);
  assert(await sel() === 'W1', 'tik in een wensvakje: het wensvakje');
  await page.click('#selection-bar [data-act="selectBed"]');
  assert(await sel() === 'B', 'knop "Hele plantvak selecteren" in de balk');
  await tap(3, 1); await tap(3, 1);
  assert(await sel() === 'B', 'of nog een keer op dezelfde plek tikken');
  await tap(4, 1);
  assert(await sel() === 'B', 'tik op de rand van het vak (waar een wensvakje tegenaan ligt): het plantvak');
  assert(!errors.length, 'geen JavaScript-fouten' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
  console.log('Alle selectietests geslaagd.');
})().catch((e) => { console.error(e); process.exit(1); });
