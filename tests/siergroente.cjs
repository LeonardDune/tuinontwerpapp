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
  await page.keyboard.press('Escape');

  console.log('Fase 2: groenten in dit vak, opvolger, seizoen, oogstkalender');
  // sla staat in de groep G; in stap 3 staat er een lijst met de groenten en "Opvolger kiezen…"
  await page.evaluate(() => window.app.plantPanel.render());
  const sec = page.locator('#plant-panel .edible.veg');
  assert(await sec.isVisible() && /Sla/.test(await sec.innerText()) && /oogst/.test(await sec.innerText()), 'stap 3: "Groenten in dit vak" met plek en oogstmaanden');
  const slaIdx = await sec.locator('.vegl li').evaluateAll((lis) => lis.findIndex((li) => /^Sla\b/.test(li.innerText)));
  await sec.locator(`[data-vnext="${slaIdx}"]`).click();
  assert(await page.locator('#dlg-plants [data-f="source"]').inputValue() === 'groente', 'opvolger kiezen: de kiezer opent met groenten');
  await page.fill('#dlg-plants [data-f="q"]', 'andijvie nuance');
  await page.click('#dlg-plants [data-act="search"]');
  await page.click('#dlg-plants .plant >> nth=0');
  const nx = await page.evaluate(async () => {
    const P = await import('./js/planting.js'); const C = await import('./js/checks.js');
    const doc = window.app.store.doc; const g = window.app.store.findItem('G').item; const roles = P.rolesMap(doc);
    const next = g.planting.next?.[0];
    const sla = roles[next.after], kool = roles[next.role];
    const pts = [{ x: 0, y: 0, role: sla }];
    const may = P.seasonalPoints(pts, g, 5, roles)[0].role.label, nov = P.seasonalPoints(pts, g, 11, roles)[0].role.label;
    const st = { mei: P.monthState(sla, 5).kind, nov: P.monthState(sla, 11).kind, feb: P.monthState(sla, 2).kind };
    const area = P.roleAreas(doc, 'B')[next.role] > 0;
    const oogst = C.bedChecks(doc, window.app.store.findItem('B').item).find((x) => x.key === 'g-oogst')?.text || '';
    return { after: sla.label, next: kool.label, may, nov, st, area, oogst };
  });
  assert(nx.after === 'Sla' && /Andijvie/.test(nx.next), `opvolger bewaard: na ${nx.after} komt ${nx.next}`);
  assert(nx.may === 'Sla' && /Andijvie/.test(nx.nov), 'in mei staat er sla, in november de andijvie op die plek');
  assert(nx.st.mei !== 'weg' && nx.st.feb === 'weg' && nx.st.nov === 'weg', 'eenjarige groente staat alleen tussen planten en oogst in de grond');
  assert(nx.area && !/Sla/.test(nx.oogst), `de opvolger telt mee en sla geeft geen "gat na de oogst" meer (${nx.oogst || 'geen melding'})`);
  // seizoen afsluiten → volgend jaar weer kool op dezelfde plek = melding wisselteelt
  await page.locator('#plant-panel [data-act="vegseason"]').click();
  const ws = await page.evaluate(async () => {
    const C = await import('./js/checks.js'); const P = await import('./js/planting.js'); const D = await import('./js/plantdb.js');
    const a = window.app; const bed = a.store.findItem('B').item; const g = a.store.findItem('G').item;
    const left = g.planting.mix.map((m) => P.rolesMap(a.store.doc)[m.role]?.label);
    const hist = bed.vegHistory?.[0];
    a.store.mutate((doc) => {
      const { role, created } = P.roleForPlant(doc.planting.roles, D.plantById('radicchio'));
      if (created) doc.planting.roles.push(role);
      a.store.findItem('G').item.planting.mix.push({ role: role.id, w: 50 });
    }, 'test');
    const w = C.bedChecks(a.store.doc, a.store.findItem('B').item).find((x) => x.key === 'g-wissel');
    return { left, hist: hist && { n: hist.spots.length, fams: [...new Set(hist.spots.map((s) => s.fam))] }, next: g.planting.next, w, year: bed.vegYear };
  });
  assert(ws.hist && ws.hist.fams.includes('ui') && ws.hist.fams.includes('composiet'), `seizoen bewaard: ${ws.hist?.n} groenten, families ${ws.hist?.fams.join(', ')}`);
  assert(!ws.left.includes('Sla') && !ws.left.includes('Ui') && !ws.next, `eenjarige groenten en opvolgers zijn weg (over: ${ws.left.join(', ') || 'niets'})`);
  assert(ws.w?.ok === false && /Radicchio/.test(ws.w.text) && /(Sla|Andijvie)/.test(ws.w.text), `wisselteelt: ${ws.w?.text}`);
  // oogstkalender van de hele tuin
  await page.evaluate(() => window.app.plantPanel.render());
  await page.locator('#plant-panel [data-act="harvestcal"]').click();
  const cal = await page.locator('#dlg-harvest').innerText();
  assert(/Oogstkalender van de hele tuin/.test(cal) && /Radicchio/.test(cal) && !/Tomaat/.test(cal), 'oogstkalender van de hele tuin: wat er nu staat (de tomaat van vorig seizoen niet meer)');
  await page.screenshot({ path: path.join(OUT, 'oogstkalender.png') });
  await page.keyboard.press('Escape');

  console.log('Eetbare voorbeeldschema\'s');
  const sch = await page.evaluate(async () => {
    const B = await import('./js/borders.js'); const D = await import('./js/borderdata.js'); const T = await import('./js/traits.js'); const P = await import('./js/plantdb.js');
    const ed = D.BORDERS.filter((b) => b.edible);
    const plans = ed.map((b) => B.borderPlan(b, { area: 10, light: b.light, edible: true }));
    const allEdible = plans.map((x) => x.items.filter(([id]) => !T.hasTrait(P.plantById(id), 'eetbaar') && P.plantById(id).type !== 'bol').map(([id]) => id));
    const plain = B.rankBorders({ area: 10, light: 'zon' }).slice(0, 5).some((x) => x.border.edible);
    const halfshade = B.rankBorders({ area: 10, light: 'half', edible: true }).filter((x) => x.border.edible)[0]?.border.id;
    return { n: ed.length, full: plans.map((x) => x.items.length), sources: [...new Set(ed.map((b) => b.source))], allEdible, plain, halfshade };
  });
  assert(sch.n >= 7 && sch.full.every((k) => k >= 6), `${sch.n} eetbare schema's, elk met minstens 6 soorten (${sch.full.join(', ')})`);
  assert(sch.sources.some((s) => /RHS/.test(s)) && sch.sources.some((s) => /MergenMetz/.test(s)), `bronnen: ${sch.sources.join('; ')}`);
  const nonEd = sch.allEdible.flat();
  assert(nonEd.length <= 2, `vrijwel alles eetbaar (niet eetbaar: ${nonEd.join(', ') || 'niets'})`);
  assert(!sch.plain, 'in een gewone border staan de eetbare schema\'s niet bovenaan');
  assert(sch.halfshade === 'app_edimentals_halfschaduw', 'halfschaduw: meerjarige groenten (edimentals) passen het best');
  await page.click('#plant-panel [data-act="combos"]');
  await page.locator('#dlg-borders [data-f="bedible"]').selectOption('eetbaar');
  await page.locator('#dlg-borders [data-f="blight"]').selectOption('');
  const bl = await page.locator('#dlg-borders .borderlist > li').allInnerTexts();
  assert(bl.length >= 7 && bl.every((t) => !/Vierseizoenen/.test(t)) && /halfschaduw/.test(bl[0]), `filter "Eetbare schema's": ${bl.length} schema's, voor deze halfschaduwborder eerst: ${bl[0].split('\n')[0]}`);
  await page.screenshot({ path: path.join(OUT, 'eetbare-schemas.png') });
  await page.keyboard.press('Escape');
  assert(!errors.length, 'geen JavaScript-fouten' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
  console.log('Alle siergroente-tests geslaagd.');
})().catch((e) => { console.error(e); process.exit(1); });
