// Tuinverlichting en elektra: stencils, kabels tekenen als lijn, lengtes, vermogen en controles.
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
  const cats = await page.evaluate(async () => {
    const S = await import('./js/stencils.js');
    const n = (c) => S.STENCILS.filter((s) => s.cat === c).length;
    return { licht: n('Verlichting'), elek: n('Elektra'), cats: S.STENCIL_CATEGORIES };
  });
  assert(cats.licht >= 8 && cats.elek >= 10 && cats.cats.includes('Verlichting') && cats.cats.includes('Elektra'), `stencils: ${cats.licht} voor verlichting, ${cats.elek} voor elektra`);
  await page.evaluate(async () => {
    const a = window.app; const { newDoc } = await import('./js/model.js');
    const d = newDoc('Licht');
    d.layers[0].items.push(
      { type: 'stencil', id: 'MK', symbol: 'el_meterkast', x: 0, y: 0, w: 0.45, h: 0.3, rot: 0, color: '#c0392b' },
      { type: 'stencil', id: 'L1', symbol: 'lamp_paal', x: 8, y: 0, w: 0.3, h: 0.3, rot: 0, color: '#3c4045' },
      { type: 'stencil', id: 'L2', symbol: 'lamp_bolder', x: 8, y: 4, w: 0.22, h: 0.22, rot: 0, color: '#3c4045' },
      { type: 'stencil', id: 'S1', symbol: 'spot_prik', x: 3, y: 5, w: 0.25, h: 0.12, rot: 0, color: '#3c4045' },
    );
    a.openDoc(d, true); a.cam.zoom = 60; a.cam.rot = 0; a.cam.x = 200; a.cam.y = 250; a.cameraChanged();
  });
  // kabel tekenen via het stencilvenster
  await page.evaluate(() => window.app.setTool('stencil'));
  await page.evaluate(() => document.getElementById('dlg-stencils').showModal());
  await page.locator('#dlg-stencils button', { hasText: 'Grondkabel 230 V' }).first().click();
  assert(await page.evaluate(() => window.app.state.tool === 'cable' && window.app.state.cableType === 'k230'), 'stencil "Grondkabel 230 V" start het tekenen van een kabel');
  const scr = (x, y) => page.evaluate(([X, Y]) => { const a = window.app; const r = a.canvas.getBoundingClientRect(); const s = a.cam.toScreen ? a.cam.toScreen([X, Y]) : a.worldToScreen([X, Y]); return [r.left + s[0], r.top + s[1]]; }, [x, y]);
  for (const [x, y] of [[0, 0], [8, 0], [8, 4]]) { const [sx, sy] = await scr(x, y); await page.mouse.click(sx, sy); await page.waitForTimeout(400); }
  await page.keyboard.press('Enter');
  const cable = await page.evaluate(async () => { const E = await import('./js/electra.js'); const c = window.app.store.doc.layers[0].items.find((i) => i.cable); return c && { type: c.cable, len: E.lineLength(c) }; });
  assert(cable && cable.type === 'k230' && Math.abs(cable.len - 12) < 0.3, `kabel getekend: ${cable?.type}, ${cable?.len?.toFixed(1)} m`);
  await page.screenshot({ path: path.join(OUT, 'elektra.png') });
  const sum = await page.evaluate(async () => { const E = await import('./js/electra.js'); return E.electraSummary(window.app.store.doc); });
  const cab = sum.cables.find((c) => c.key === 'k230');
  assert(cab && cab.order === Math.ceil(cab.m * 1.1), `bestellen met 10% reserve: ${cab.order} m`);
  assert(sum.w230 === 12 && sum.w12 === 5, `vermogen: ${sum.w230} W op 230 V, ${sum.w12} W op 12 V`);
  const ch = Object.fromEntries(sum.checks.map((c) => [c.label, c]));
  assert(ch.Aangesloten.ok === false && /1 lamp of apparaat zonder kabel/.test(ch.Aangesloten.text), `controle: ${ch.Aangesloten.text}`);
  assert(ch.Trafo.ok === false && ch.Aansluiting.ok === true && ch.Veiligheid, 'controle: trafo ontbreekt, aansluiting op het huis aanwezig, veiligheidsadvies');
  // overzicht via de balk
  await page.evaluate(() => { const a = window.app; a.setTool('lasso'); a.setSelection(new Set([a.store.doc.layers[0].items.find((i) => i.cable).id])); a.updateSelectionUI(); });
  assert(/12(,0)? m/.test(await page.locator('#selection-bar').innerText()), 'de balk toont de lengte van de kabel');
  await page.click('#selection-bar [data-act="electra"]');
  const txt = await page.locator('#dlg-electra').innerText();
  assert(/Grondkabel 230 V/.test(txt) && /Staande tuinlamp/.test(txt) && /Trafo/.test(txt), 'Elektra-overzicht met kabels, lampen en controle');
  await page.screenshot({ path: path.join(OUT, 'elektra-overzicht.png') });
  // bovengrondse kabel naar een wandlamp en een hanglamp (24 V)
  const over = await page.evaluate(async () => {
    const E = await import('./js/electra.js'); const S = await import('./js/stencils.js'); const { newDoc } = await import('./js/model.js');
    const d = newDoc('Boven');
    d.layers[0].items.push(
      { type: 'stencil', id: 'MK', symbol: 'el_meterkast', x: 0, y: 0, w: 0.45, h: 0.3, rot: 0 },
      { type: 'stencil', id: 'WL', symbol: 'lamp_wand', x: 4, y: 0, w: 0.3, h: 0.18, rot: 0 },
      { type: 'stencil', id: 'TR', symbol: 'el_trafo', x: 4, y: 1, w: 0.35, h: 0.25, rot: 0 },
      { type: 'stencil', id: 'HL', symbol: 'lamp_hang', x: 4, y: 5, w: 0.3, h: 0.3, rot: 0, volt: 12 },
      { type: 'shape', id: 'K1', kind: 'line', cable: 'k230b', points: [[0, 0], [4, 0]], color: '#c0392b', width: 0.02 },
      { type: 'shape', id: 'K2', kind: 'line', cable: 'k24b', points: [[4, 1], [4, 5]], color: '#e08a1e', width: 0.02 },
    );
    const sum = E.electraSummary(d);
    return { stencils: ['kabel_230_boven', 'kabel_24_boven'].every((id) => S.STENCIL_MAP[id]?.cableTool), cables: sum.cables.map((c) => c.key).sort(), checks: Object.fromEntries(sum.checks.map((c) => [c.label, c])) };
  });
  assert(over.stencils && over.cables.join() === 'k230b,k24b', 'kabels boven de grond: 230 V en 12/24 V');
  assert(over.checks.Aangesloten.ok === true && over.checks.Trafo.ok === true, 'wandlamp en hanglamp hangen aan een bovengrondse kabel; 24 V met trafo');
  assert(/H07RN-F/.test(over.checks.Veiligheid.text) && !/60 cm diep/.test(over.checks.Veiligheid.text), 'veiligheidsadvies voor 230 V boven de grond');
  // pompen: waterornament zonder pomp, pomp aan een stopcontact, fonteinpomp op 12 V
  const pomp = await page.evaluate(async () => {
    const E = await import('./js/electra.js'); const { newDoc } = await import('./js/model.js');
    const d = newDoc('Water');
    d.layers[0].items.push(
      { type: 'stencil', id: 'MK', symbol: 'el_meterkast', x: 0, y: 0, w: 0.45, h: 0.3, rot: 0 },
      { type: 'stencil', id: 'Z', symbol: 'waterzuil', x: 6, y: 0, w: 1.2, h: 1.2, rot: 0 },
      { type: 'stencil', id: 'F', symbol: 'fontein', x: 12, y: 0, w: 2, h: 2, rot: 0 },
      { type: 'stencil', id: 'P1', symbol: 'pomp_fontein', x: 6, y: 0, w: 0.25, h: 0.25, rot: 0 },
      { type: 'stencil', id: 'WC', symbol: 'el_wcd_paal', x: 7, y: 0.5, w: 0.3, h: 0.3, rot: 0 },
      { type: 'stencil', id: 'VP', symbol: 'pomp_vijver', x: 20, y: 0, w: 0.35, h: 0.35, rot: 0 },
      { type: 'shape', id: 'K', kind: 'line', cable: 'k230', points: [[0, 0], [7, 0.5]], color: '#c0392b', width: 0.02 },
    );
    const S = E.electraSummary(d);
    return { devices: S.devices.map((x) => `${x.name}:${x.volt}:${x.watt}`), w230: S.w230, w12: S.w12, checks: Object.fromEntries(S.checks.map((c) => [c.label, c])) };
  });
  assert(pomp.devices.length === 2 && pomp.w12 === 15 && pomp.w230 === 60, `apparaten in het overzicht: ${pomp.devices.join(', ')}`);
  assert(pomp.checks.Pompen.ok === false && /Fontein in rond bassin/.test(pomp.checks.Pompen.text) && !/Bronzuil/.test(pomp.checks.Pompen.text), `waterornament zonder pomp: ${pomp.checks.Pompen.text}`);
  assert(pomp.checks.Aangesloten.ok === false && /1 lamp of apparaat/.test(pomp.checks.Aangesloten.text), 'de fonteinpomp bij een stopcontact heeft stroom, de vijverpomp nog niet');
  assert(pomp.checks.Trafo.ok === false, 'een 12 V-fonteinpomp vraagt om een trafo');
  // binnenlampen en Casambi
  const cas = await page.evaluate(async () => {
    const E = await import('./js/electra.js'); const S = await import('./js/stencils.js'); const { newDoc } = await import('./js/model.js');
    const d = newDoc('Casambi');
    d.layers[0].items.push(
      { type: 'stencil', id: 'A', symbol: 'lamp_plafond', x: 0, y: 0, w: 0.4, h: 0.4, rot: 0, ctrl: 'casambi' },
      { type: 'stencil', id: 'B', symbol: 'spot_inbouw', x: 4, y: 0, w: 0.12, h: 0.12, rot: 0, ctrl: 'module' },
      { type: 'stencil', id: 'C', symbol: 'lamp_wand', x: 40, y: 0, w: 0.3, h: 0.18, rot: 0, ctrl: 'casambi' },
      { type: 'stencil', id: 'S', symbol: 'casambi_schakelaar', x: 2, y: 1, w: 0.25, h: 0.25, rot: 0 },
      { type: 'shape', id: 'L', kind: 'line', cable: 'ledstrip', ctrl: 'module', points: [[0, 3], [3, 3]], color: '#e3a92b', width: 0.02 },
    );
    const s1 = E.electraSummary(d);
    d.layers[0].items.push({ type: 'stencil', id: 'M', symbol: 'casambi_module_dim', x: 4, y: 0.5, w: 0.3, h: 0.2, rot: 0 }, { type: 'stencil', id: 'R', symbol: 'lamp_hang', x: 15, y: 0, w: 0.3, h: 0.3, rot: 0, ctrl: 'casambi' }, { type: 'stencil', id: 'R2', symbol: 'lamp_paal', x: 28, y: 0, w: 0.3, h: 0.3, rot: 0, ctrl: 'casambi' });
    const s2 = E.electraSummary(d);
    const ch = (s) => Object.fromEntries(s.checks.map((c) => [c.label, c]));
    return { inside: S.STENCILS.filter((x) => x.cat === 'Verlichting binnen').length, c1: s1.casambi, k1: ch(s1), c2: s2.casambi, k2: ch(s2), w12: s1.w12, aang: ch(s1).Aangesloten };
  });
  assert(cas.inside >= 7, `${cas.inside} stencils voor verlichting binnen`);
  assert(cas.c1.ready === 2 && cas.c1.need[230] === 1 && cas.c1.need[12] === 1 && cas.c1.switches === 1 && cas.w12 === 30, 'Casambi: 2 Ready, 1 dimmermodule en 1 ledsturing (ledstrip 3 m = 30 W) nodig, 1 schakelaar');
  assert(cas.c1.groups === 2 && cas.k1.Casambi.ok === false && /2 losse groepen/.test(cas.k1.Casambi.text), `netwerk: de wandlamp op 40 m bereikt de rest niet (${cas.c1.groups} groepen)`);
  assert(/Nog 2 modules/.test(cas.k1['Casambi-modules'].text), `modules nog te plaatsen: ${cas.k1['Casambi-modules'].text}`);
  assert(cas.c2.groups === 1 && cas.k2.Casambi.ok === true && /Nog 1 module/.test(cas.k2['Casambi-modules'].text), 'met een lamp ertussen bereikt alles elkaar; een geplaatste module telt mee');
  assert(!cas.aang || !/plafondlamp|inbouwspot/i.test(cas.aang.text), 'binnenlampen tellen niet als "zonder kabel"');
  await page.evaluate(async () => { const a = window.app; const { newDoc } = await import('./js/model.js'); const d = newDoc('B'); d.layers[0].items.push({ type: 'stencil', id: 'X', symbol: 'lamp_plafond', x: 0, y: 0, w: 0.4, h: 0.4, rot: 0 }); a.openDoc(d, true); a.setTool('lasso'); a.setSelection(new Set(['X'])); a.updateSelectionUI(); });
  await page.selectOption('#selection-bar [data-k="ctrl"]', 'casambi');
  assert(await page.evaluate(() => window.app.store.findItem('X').item.ctrl === 'casambi'), 'in de balk: bediening "Casambi Ready" kiezen');
  // buitenwandlamp: de muur aan de bovenkant, het licht schijnt van de muur af (naar +y), niet langs de muur
  await page.keyboard.press('Escape');
  const beam = await page.evaluate(async () => {
    const a = window.app; const { newDoc } = await import('./js/model.js');
    const d = newDoc('Wand');
    d.layers[0].items.push({ type: 'stencil', id: 'W', symbol: 'lamp_wand', x: 0, y: 0, w: 0.3, h: 0.18, rot: 0, color: '#3c4045' });
    a.openDoc(d, true); a.cam.zoom = 80; a.cam.rot = 0; a.cam.x = 300; a.cam.y = 200; a.cameraChanged(); a.setSelection(new Set());
    a.requestRender(); await new Promise((r) => setTimeout(r, 300));
    const ctx = a.canvas.getContext('2d'); const k = a.canvas.width / a.canvas.getBoundingClientRect().width;
    const px = (X, Y) => { const s = a.cam.toScreen([X, Y]); const p = ctx.getImageData(Math.round(s[0] * k), Math.round(s[1] * k), 1, 1).data; return p[0] + p[1] - 2 * p[2]; }; // geel = veel rood/groen, weinig blauw
    return { front: px(0, 1.2), side: px(1.2, 0), back: px(0, -1.2) };
  });
  assert(beam.front > beam.side + 15 && beam.front > beam.back + 15, `buitenwandlamp schijnt van de muur af (geel ervoor ${beam.front}, opzij ${beam.side}, achter ${beam.back})`);
  assert(!errors.length, 'geen JavaScript-fouten' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
  console.log('Alle elektratests geslaagd.');
})().catch((e) => { console.error(e); process.exit(1); });
