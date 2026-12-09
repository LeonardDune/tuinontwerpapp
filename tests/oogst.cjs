// Eetbare borders fase 3: oogst van vaste eetbare planten (kruiden, eetbare bloemen, struiken, fruit).
// Wat je oogst en wanneer, in de plantenkiezer, in stap 3 van een border en in de oogstkalender van de hele tuin;
// controle of een groep groot genoeg is voor een maaltijd (MergenMetz, De Eetbare Siertuin).
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8123/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
function assert(c, m) { if (!c) throw new Error('ASSERT: ' + m); console.log('  ✓', m); }

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message + e.stack));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE);
  await page.waitForFunction(() => window.app && window.app.ready);

  console.log('Oogstgegevens');
  const d = await page.evaluate(async () => {
    const D = await import('./js/plantdb.js'); const O = await import('./js/oogst.js'); const T = await import('./js/traits.js');
    const h = (id) => O.plantHarvest(D.plantById(id));
    const edible = [...D.PLANTS.values()].filter((p) => !p.crop && T.hasTrait(p, 'eetbaar'));
    const missing = edible.filter((p) => !O.plantHarvest(p)).map((p) => p.nl);
    return {
      salie: O.harvestText(h('salie_kruid')), salieMeal: h('salie_kruid').meal,
      lavendel: h('lavendel').parts.map((x) => x.part), lavMonths: h('lavendel').months, lavBloom: D.plantById('lavendel').bloom,
      vlier: h('vlier').warn, bosaardbei: h('bosaardbei').meal, rozemarijn: O.monthSpan(h('rozemarijn').parts[0].months),
      olijfwilg: O.monthSpan(h('olijfwilg').months), engelwortel: h('engelwortel').warn,
      tomaat: O.plantHarvest(D.plantById('tomaat')), n: edible.length, missing,
      span: [O.monthSpan([11, 12, 1, 2]), O.monthSpan([3, 4, 5, 9])],
    };
  });
  assert(/blad apr–okt/.test(d.salie) && d.salieMeal === 1, `echte salie: ${d.salie}`);
  assert(d.lavendel.join() === 'bloem' && d.lavMonths.join() === d.lavBloom.join(), 'lavendel: bloemen, in de bloeimaanden van de plant');
  assert(/koken/.test(d.vlier) && /scheerling/.test(d.engelwortel), 'waarschuwingen: vlierbessen koken, engelwortel niet verwisselen');
  assert(d.bosaardbei >= 10, `bosaardbei: ${d.bosaardbei} planten voor een maaltijd`);
  assert(d.rozemarijn === 'hele jaar' && d.olijfwilg === 'apr–mei', `rozemarijn ${d.rozemarijn}, olijfwilg ${d.olijfwilg} (Elaeagnus × ebbingei)`);
  assert(d.tomaat === null, 'groenten hebben hun eigen oogstkalender');
  assert(!d.missing.length, `alle ${d.n} vaste eetbare planten hebben oogstgegevens${d.missing.length ? ` (mist: ${d.missing.join(', ')})` : ''}`);
  assert(d.span[0] === 'nov–feb' && d.span[1] === 'mrt–mei, sep', `maanden als tekst: ${d.span.join(' / ')}`);

  console.log('Controles: genoeg voor een maaltijd');
  await page.evaluate(async () => {
    const a = window.app; const { newDoc } = await import('./js/model.js'); const { roleFromPlant, plantById } = await import('./js/plantdb.js');
    const doc = newDoc('Kruidenborder');
    const role = (id, pid, code) => ({ id, code, role: 'vulling', ...roleFromPlant(plantById(pid)) });
    doc.planting = { roles: [role('r1', 'salie_kruid', 'K1'), role('r2', 'bieslook', 'K2'), role('r3', 'bosaardbei', 'K3'), role('r4', 'engelwortel', 'K4'), role('r5', 'kattenkruid', 'V1')], scheme: { type: 'vrij' } };
    doc.layers[0].items.push({ type: 'shape', id: 'B', name: 'Kruidenborder', kind: 'polygon', bed: true, btype: 'middel', light: 'zon', moisture: 'normaal', require: ['eetbaar'], planting: { mix: [{ role: 'r1', w: 30 }, { role: 'r3', w: 4 }, { role: 'r4', w: 20 }, { role: 'r5', w: 46 }] }, points: [[0, 0], [5, 0], [5, 2], [0, 2]], color: '#6b8f4e', width: 0.03 });
    doc.layers[0].items.push({ type: 'shape', id: 'G', group: true, bedId: 'B', kind: 'polygon', planting: { mix: [{ role: 'r2', w: 100 }] }, points: [[0.2, 0.2], [0.5, 0.2], [0.5, 0.5], [0.2, 0.5]], color: '#888', width: 0.02 });
    doc.layers[0].items.push({ type: 'shape', id: 'S', name: 'Siervak', kind: 'polygon', bed: true, btype: 'middel', light: 'zon', planting: { mix: [{ role: 'r5', w: 80 }, { role: 'r1', w: 20 }] }, points: [[0, 4], [4, 4], [4, 6], [0, 6]], color: '#6b8f4e', width: 0.03 });
    a.openDoc(doc, true);
  });
  const c = await page.evaluate(async () => {
    const C = await import('./js/checks.js'); const P = await import('./js/planting.js');
    const doc = window.app.store.doc;
    const get = (id) => Object.fromEntries(C.bedChecks(doc, window.app.store.findItem(id).item).filter((x) => x.key.startsWith('o-')).map((x) => [x.key, x]));
    return { b: get('B'), s: get('S'), counts: P.plantCounts(doc, 'B') };
  });
  const o = c.b;
  assert(o['o-maaltijd']?.ok === false && /Bosaardbei/.test(o['o-maaltijd'].text) && !/Salie/.test(o['o-maaltijd'].text), `maaltijd: ${o['o-maaltijd']?.text}`);
  assert(o['o-seizoen'] && /mrt|apr/.test(o['o-seizoen'].text), `seizoen: ${o['o-seizoen']?.text}`);
  assert(o['o-let'] && /Engelwortel/.test(o['o-let'].text), `let op: ${o['o-let']?.text}`);
  assert(!Object.keys(c.s).length, 'een siervak met één kruid krijgt geen oogstcontroles');

  console.log('Plantenkiezer en stap 3');
  await page.evaluate(() => { const a = window.app; a.setTool('lasso'); a.setSelection(new Set(['B'])); a.state.plantStep = 3; });
  await page.click('#btn-planting');
  await page.click('#plant-menu [data-pm="bed"]');
  await page.click('#plant-panel [data-act="addplant"]');
  await page.fill('#dlg-plants [data-f="q"]', 'citroenmelisse');
  await page.click('#dlg-plants [data-act="search"]');
  await page.waitForTimeout(200);
  const first = await page.locator('#dlg-plants .plant').first().innerText();
  assert(/oogst: blad apr–sep/.test(first), `plantenkiezer toont de oogst: ${first.split('\n').slice(-2).join(' ')}`);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.app.plantPanel.render());
  const sec = page.locator('#plant-panel .harvest');
  const txt = await sec.innerText();
  assert(await sec.isVisible() && /Oogsten uit dit vak/.test(txt) && /Echte salie/.test(txt) && /voor een maaltijd/.test(txt), 'stap 3: "Oogsten uit dit vak" met delen, maanden en aantallen');
  assert(await sec.locator('.vafter.short').count() >= 1, 'te kleine groep is gemarkeerd');
  await page.screenshot({ path: path.join(OUT, 'oogst-vak.png') });
  await sec.locator('[data-act="harvestcal"]').click();
  const cal = await page.locator('#dlg-harvest').innerText();
  assert(/Echte salie/.test(cal) && /Bieslook/.test(cal) && /Engelwortel/.test(cal) && /stengels/.test(cal), 'oogstkalender: ook kruiden en vaste planten, met wat je oogst');
  await page.screenshot({ path: path.join(OUT, 'oogst-kalender.png') });
  await page.keyboard.press('Escape');

  assert(!errors.length, 'geen fouten: ' + errors.join('\n'));
  await b.close();
  console.log('oogst: alles goed');
})().catch((e) => { console.error(e); process.exit(1); });
