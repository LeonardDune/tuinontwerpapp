// Kleuren vergelijken zoals het oog ziet: CIELAB/ΔE2000, kleurenschema, kleurwens en botsende kleuren in een vak.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8123/';
function assert(c, m) { if (!c) throw new Error('ASSERT: ' + m); console.log('  ✓', m); }

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.app && window.app.ready);
  const r = await page.evaluate(async () => {
    const C = await import('./js/colour.js'); const P = await import('./js/planting.js'); const W = await import('./js/wish.js'); const K = await import('./js/checks.js');
    // referentiewaarden CIEDE2000 (Sharma, Wu & Dalal 2005)
    const ref = [[[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, 2.5, 0], [50, 0, -2.5], 4.3065], [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644]];
    const refOk = ref.every(([a, x, e]) => Math.abs(C.deltaELab(a, x) - e) < 1e-3);
    const koel = { type: 'koel' }, warm = { type: 'warm' }, mono = { type: 'monochroom', base: '#8e5bb5' }, pastel = { type: 'pastel', base: '#d77fa1' };
    const scheme = {
      koelRoze: P.inScheme('#d77fa1', koel), koelZalm: P.inScheme('#fa8072', koel), warmOranje: P.inScheme('#e8822e', warm), warmBlauw: P.inScheme('#4a6fc2', warm),
      monoLicht: P.inScheme('#c9a6e0', mono), monoGeel: P.inScheme('#f2cd4a', mono), wit: P.inScheme('#f6f1e3', warm), pastelFel: P.inScheme('#c2185b', pastel), pastelZacht: P.inScheme('#f3c1d3', pastel),
    };
    const wish = { lichterPaars: W.colorMatches('#b48ad0', '#8e5bb5'), geelVsPaars: W.colorMatches('#f2cd4a', '#8e5bb5'), witWit: W.colorMatches('#fafafa', '#f6f1e3') };
    const clash = { roseOranje: C.clash('#e75480', '#e8822e'), roseZalm: C.clash('#d77fa1', '#fa8072'), roseParis: C.clash('#d77fa1', '#8e5bb5'), metWit: C.clash('#e75480', '#ffffff') };
    // controle in een plantvak
    const { newDoc } = await import('./js/model.js');
    const d = newDoc('Kleur');
    d.planting = { roles: [
      { id: 'a', code: 'V1', label: 'Roze phlox', role: 'vulling', height: 'middel', habit: 'bol', form: 'scherm', color: '#e75480', bloom: [7, 8], foliage: 'groen', autumn: 'geen', winter: 'weg' },
      { id: 'b', code: 'V2', label: 'Oranje crocosmia', role: 'vulling', height: 'middel', habit: 'rechtop', form: 'aar', color: '#e8822e', bloom: [8, 9], foliage: 'groen', autumn: 'geen', winter: 'weg' },
      { id: 'c', code: 'V3', label: 'Witte aster', role: 'vulling', height: 'middel', habit: 'bol', form: 'schijf', color: '#ffffff', bloom: [9], foliage: 'groen', autumn: 'geen', winter: 'weg' },
    ], scheme: { type: 'vrij' } };
    const bed = { type: 'shape', id: 'B', kind: 'polygon', rect: true, bed: true, planting: { mix: [{ role: 'a', w: 40 }, { role: 'b', w: 40 }, { role: 'c', w: 20 }] }, points: [[0, 0], [4, 0], [4, 2], [0, 2]], color: '#3f7a2e', width: 0.03 };
    d.layers[0].items.push(bed);
    const chk = K.bedChecks(d, bed).find((c) => c.key === 'kleur');
    d.planting.roles[1].bloom = [9, 10]; // bloeien niet meer tegelijk
    const chk2 = K.bedChecks(d, bed).find((c) => c.key === 'kleur');
    return { refOk, scheme, wish, clash, chk, chk2 };
  });
  assert(r.refOk, 'ΔE2000 klopt met de referentiewaarden');
  const s = r.scheme;
  assert(s.koelRoze && !s.koelZalm && s.warmOranje && !s.warmBlauw && s.wit, 'kleurenschema koel/warm: koel roze wel, zalmroze niet in koel; wit past altijd');
  assert(s.monoLicht && !s.monoGeel, 'monochroom: een lichtere tint van dezelfde kleur past, geel niet');
  assert(!s.pastelFel && s.pastelZacht, 'pastel: een felle kleur van dezelfde tint past niet, een zachte wel');
  assert(r.wish.lichterPaars && !r.wish.geelVsPaars && r.wish.witWit, 'kleurwens: iets lichter paars past bij paars, geel niet');
  assert(r.clash.roseOranje && r.clash.roseZalm && !r.clash.roseParis && !r.clash.metWit, 'botsen: koel roze naast oranje of zalm; roze met paars of wit niet');
  assert(r.chk && r.chk.ok === false && /Roze phlox \(koel roze\) en Oranje crocosmia \(oranje\)/.test(r.chk.text), `controle in het vak: ${r.chk?.text}`);
  assert(r.chk2 && r.chk2.ok === true, 'niet tegelijk in bloei: geen botsing');
  assert(!errors.length, 'geen JavaScript-fouten' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
  console.log('Alle kleurtests geslaagd.');
})().catch((e) => { console.error(e); process.exit(1); });
