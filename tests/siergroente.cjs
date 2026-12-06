// Groenten als tuinplant (foodscaping): sierwaarde per gewas en ras, kiezen voor de border, wensvakje "eetbaar"
// en controles (zon, oogsten vanaf de rand, water, gat na de oogst, woekeraars, slakken, giftige look-alikes).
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

  console.log('Sierwaarde');
  const d = await page.evaluate(async () => {
    const D = await import('./js/plantdb.js'); const S = await import('./js/siergroente.js');
    const g = (id) => D.PLANTS.get(id);
    const border = D.searchPlants({ source: 'siergroente' }).map((r) => r.p);
    return {
      redbor: { f: g('boerenkool__redbor_f1').foliage, s: g('boerenkool__redbor_f1').orn.score, t: S.ornText(g('boerenkool__redbor_f1')) },
      goud: { bloom: g('goudsbloem').bloom.length, color: g('goudsbloem').color, form: g('goudsbloem').form },
      bright: g('snijbiet__bright_lights').orn,
      ui: S.borderScore(g('ui')), rabarber: S.borderScore(g('rabarber')),
      daslook: !!g('daslook') && g('daslook').light.includes('half'), kardoen: g('kardoen')?.foliage,
      n: border.length, hasUi: border.some((p) => p.crop.base === 'ui' || p.crop.base === 'radijs'),
      first: border.slice(0, 5).map((p) => p.nl),
      firstScores: border.slice(0, 5).map((p) => S.borderScore(p)), lastScore: S.borderScore(border[border.length - 1]),
    };
  });
  assert(d.redbor.f === 'rood' && d.redbor.s === 3 && /paars gekruld blad/.test(d.redbor.t) && /plukken/.test(d.redbor.t), `ras met eigen sierwaarde: boerenkool 'Redbor' (${d.redbor.t})`);
  assert(d.goud.bloom >= 4 && d.goud.color === '#f39a1e' && d.goud.form === 'schijf', 'bloeiende groenten tonen hun bloei (goudsbloem oranje, juni–oktober)');
  assert(d.bright.after === 'pluk' && d.bright.foliage === 'rood' && d.bright.score === 3, "snijbiet 'Bright Lights': kleurig, je plukt ervan");
  assert(d.ui < 1 && d.rabarber >= 5, `ui laat een gat achter (${d.ui}), rabarber blijft staan (${d.rabarber})`);
  assert(d.daslook && d.kardoen === 'zilver', 'nieuwe meerjarige groenten: daslook (halfschaduw) en kardoen (zilver blad)');
  assert(d.n > 60 && !d.hasUi && d.firstScores.every((s) => s >= d.lastScore), `"Groenten voor de border": ${d.n} groenten, mooiste eerst (${d.first.join(', ')}), geen ui of radijs`);

  console.log('Wensvakje "eetbaar"');
  const w = await page.evaluate(async () => {
    const W = await import('./js/wish.js');
    const site = { btype: 'middel', light: 'zon' };
    const eat = W.wishCandidates({ layer: 'vaste', height: 'middel', fn: 'eetbaar' }, { site, light: 'zon' }).list;
    const plain = W.wishCandidates({ layer: 'vaste', height: 'middel' }, { site, light: 'zon' }).list;
    const veg = eat.filter((c) => c.p.type === 'groente');
    const top = veg.slice(0, 8);
    const sla = eat.find((c) => c.p.id === 'sla');
    return { n: veg.length, top: top.map((c) => c.p.nl), topAfter: top.map((c) => c.p.orn.after), sla: sla && sla.bad, plain: plain.some((c) => c.p.type === 'groente') };
  });
  assert(w.n > 20 && !w.topAfter.includes('weg'), `een eetbaar wensvakje stelt groenten voor die blijven staan: ${w.top.slice(0, 5).join(', ')}`);
  assert(!w.sla || w.sla.includes('na de oogst is het plekje leeg'), 'kropsla: "na de oogst is het plekje leeg"');
  assert(!w.plain, 'zonder wens "eetbaar" geen groenten in een gewone border');

  console.log('Controles');
  await page.evaluate(async () => {
    const a = window.app; const { newDoc } = await import('./js/model.js'); const { roleFromPlant, plantById } = await import('./js/plantdb.js');
    const doc = newDoc('Eetbare border');
    const role = (id, pid, code) => ({ id, code, role: 'vulling', ...roleFromPlant(plantById(pid)) });
    doc.planting = { roles: [role('r1', 'kattenkruid', 'V1'), role('r2', 'tomaat', 'G1'), role('r3', 'sla', 'G2'), role('r4', 'narcis', 'B1'), role('r5', 'ui', 'G3'), role('r6', 'pompoen', 'G4'), role('r7', 'lavendel', 'V2')], scheme: { type: 'vrij' } };
    doc.layers[0].items.push({ type: 'shape', id: 'B', name: 'Border', kind: 'polygon', bed: true, btype: 'middel', light: 'half', moisture: 'normaal', planting: { mix: [{ role: 'r1', w: 50 }, { role: 'r2', w: 20 }, { role: 'r4', w: 15 }, { role: 'r7', w: 15 }] }, points: [[0, 0], [6, 0], [6, 3], [0, 3]], color: '#6b8f4e', width: 0.03 });
    doc.layers[0].items.push({ type: 'shape', id: 'G', group: true, bedId: 'B', kind: 'polygon', planting: { mix: [{ role: 'r3', w: 50 }, { role: 'r5', w: 25 }, { role: 'r6', w: 25 }] }, points: [[2.6, 1.1], [3.4, 1.1], [3.4, 1.9], [2.6, 1.9]], color: '#888', width: 0.02 });
    a.openDoc(doc, true);
  });
  const c = await page.evaluate(async () => {
    const C = await import('./js/checks.js');
    const doc = window.app.store.doc; const bed = window.app.store.findItem('B').item;
    const out = Object.fromEntries(C.bedChecks(doc, bed).filter((x) => x.key.startsWith('g-')).map((x) => [x.key, x]));
    const moes = C.edibleChecks(doc, { ...bed, id: 'X' }).length;
    return { out, moes };
  });
  const o = c.out;
  assert(o['g-zon']?.ok === false && /tomaat/i.test(o['g-zon'].text), `zon: ${o['g-zon']?.text}`);
  assert(o['g-rand']?.ok === false && /stapstenen/.test(o['g-rand'].text) && /Sla/.test(o['g-rand'].text), `oogsten: ${o['g-rand']?.text}`);
  assert(o['g-water']?.ok === false && /Lavendel/i.test(o['g-water'].text), `water: ${o['g-water']?.text}`);
  assert(o['g-oogst'] && /Sla/.test(o['g-oogst'].text) && /na de oogst/.test(o['g-oogst'].text), `na de oogst: ${o['g-oogst']?.text}`);
  assert(o['g-woeker'] && /Pompoen/.test(o['g-woeker'].text), `ruimte: ${o['g-woeker']?.text}`);
  assert(o['g-slak'] && /Sla/.test(o['g-slak'].text), `slakken: ${o['g-slak']?.text}`);
  assert(o['g-gif']?.ok === false && /Narcis/.test(o['g-gif'].text) && /Ui/.test(o['g-gif'].text), `verwisselen: ${o['g-gif']?.text}`);
  assert(c.moes === 0, 'een vak zonder groenten krijgt geen groentecontroles');

  console.log('Plantenkiezer');
  await page.evaluate(() => { const a = window.app; a.setTool('lasso'); a.setSelection(new Set(['B'])); a.state.plantStep = 3; });
  await page.click('#btn-planting');
  await page.click('#plant-menu [data-pm="bed"]');
  await page.click('#plant-panel [data-act="addplant"]');
  await page.locator('#dlg-plants [data-f="source"]').selectOption('siergroente');
  await page.waitForTimeout(200);
  const first = await page.locator('#dlg-plants .plant').first().innerText();
  assert(/mooi: /.test(first) && /(blijft staan|plukken)/.test(first), `bron "Groenten voor de border" met sierwaarde in de lijst: ${first.split('\n')[0]}`);
  await page.screenshot({ path: path.join(OUT, 'siergroente.png') });
  assert(!errors.length, 'geen JavaScript-fouten' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
  console.log('Alle siergroente-tests geslaagd.');
})().catch((e) => { console.error(e); process.exit(1); });
