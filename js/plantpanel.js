// Paneel "Plantvak" (Beplanting ▸ Plantvak inrichten): alles voor één plantvak, in drie stappen:
// 1 Vak (type, zon, grond), 2 Wensen (wensvakjes), 3 Planten (per wensvakje, dan de basis, groepjes).
// Wat voor het hele ontwerp geldt, staat in gardenpanel.js.

import {
  HEIGHTS, HABITS, FORMS, ROLES, FOLIAGE, AUTUMN, WINTER, MONTHS, MONTH_NAMES,
  schemePalette, inScheme, describeRole, drawRoleSymbol, roleDiameter, yearRound, hexToHsl, monthState,
  isBed, isGroup, BED_TYPES, shapePolygon, roleForPlant, bedPlan, plantCount, rolesMap, bedScheme, SCHEMES, roleAreas, plantCounts,
} from './planting.js';
import {
  wishOrder, wishText, wishHex, wishCandidates, wishScore, normalizeWish, wishControlsHtml, bindWishControls, isWish,
} from './wish.js';
import { PLANT_TYPES, searchPlants, plantById, fitsBedType, roleFromPlant, colorFamily, heightClass } from './plantdb.js';
import { rankBorders, BORDER_ROLES } from './borders.js';
import { ELEMENT_KINDS, elementKind, elementCounts, climbLookFor, fruitLook } from './elplants.js';
import { cropText } from './groenten.js';
import { ornText, AFTER, followUp } from './siergroente.js';
import { plantHarvest, harvestText, partsText } from './oogst.js';
import { isVegBed, gardenOf, stripsOf, stripLayout, gardenChecks, rotationAdvice, newSeason, calendar, TEELT, monthsText } from './moestuin.js';
import { AGM } from './agm.js';
import { ESVELD, esveldLinkHtml, roleEsveldLinkHtml, extraLinksHtml } from './esveld.js';
import { TRAITS, REQUIREMENTS, BED_FUNCTIONS, plantTraits, meetsAll, hasTrait } from './traits.js';
import { bedChecks, STRUCTURE_LEVELS, MAINTENANCE, rolePlant, closeVegSeason } from './checks.js';
import { drawPlant } from './plantdraw.js';
import { drawStencil, STENCIL_MAP } from './stencils.js';
import { checkPlanting, compose, lightFromHours, LIGHTS, MOISTURES } from './composer.js';
import { SOIL_TYPES, PH, EXPOSURE, siteProblems, lightFits } from './site.js';
import { drawElevation } from './elevation.js';
import { collectCasters, computeSunHours } from './shadows.js';
import { pointInPolygon } from './geom.js';
import { polygonArea } from './geom.js';
import { icon } from './icons.js';

const $ = (sel, root = document) => root.querySelector(sel);

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export class PlantPanel {
  constructor(app) {
    this.app = app;
    this.el = $('#plant-panel');
    this.month = null; // null = bloeikleur, anders 1..12
  }

  get doc() {
    return this.app.store.doc;
  }

  ensure() {
    if (!this.doc.planting) this.doc.planting = { scheme: { type: 'vrij', base: '#8e5bb5' }, roles: [] };
    return this.doc.planting;
  }

  open() {
    $('#layers-panel').hidden = true;
    this.app.pavePanel?.close();
    this.app.gardenPanel?.close();
    this.el.hidden = false;
    // met een plantvak geselecteerd begin je bij het invullen
    $('#btn-planting').classList.add('on');
    document.body.classList.add('side-open');
    this.render();
  }

  close() {
    this.el.hidden = true;
    $('#btn-planting').classList.remove('on');
    if (this.app.gardenPanel?.el.hidden !== false) document.body.classList.remove('side-open');
  }

  setMonth(m) {
    this.month = m;
    this.app.baseDirty = true;
    this.app.requestRender();
    if (!this.el.hidden) this.render();
    this.app.gardenPanel?.refresh();
  }

  /** Na elke wijziging in de tekening. */
  refresh() {
    if (!this.el.hidden) this.render();
  }

  symbol(r, px = 34, month = null) {
    const c = document.createElement('canvas');
    const dpr = 2;
    c.width = c.height = px * dpr;
    c.style.width = c.style.height = px + 'px';
    const g = c.getContext('2d');
    const d = roleDiameter(r);
    const s = (px * dpr * 0.86) / d;
    g.setTransform(s, 0, 0, s, (px * dpr) / 2, (px * dpr) / 2);
    drawRoleSymbol(g, r, 0, 0, d, month, 1.3 / s);
    return c;
  }

  /** Impressie van een plant of bouwsteen (bomen als hun stencil), als klein plaatje. */
  thumb(spec, px = 34, month = null) {
    const c = document.createElement('canvas');
    const dpr = 2;
    c.width = c.height = px * dpr;
    c.style.width = c.style.height = px + 'px';
    const g = c.getContext('2d');
    const d = 1;
    const s = (px * dpr * 0.92) / d;
    g.setTransform(s, 0, 0, s, (px * dpr) / 2, (px * dpr) / 2);
    const def = spec.stencil && STENCIL_MAP[spec.stencil];
    if (def && def.round) drawStencil(g, { type: 'stencil', symbol: spec.stencil, x: 0, y: 0, w: d, h: d, rot: 0, color: def.color }, 0.012, '#ffffff', { noMask: true });
    else drawPlant(g, spec, 0, 0, d, { month, lw: 0.01, pxPerM: 400, seed: 3 });
    return c;
  }

  /** Stap 3: groepjes en losse planten neerzetten, in drie duidelijke keuzes. */
  refineHtml(bed) {
    const roles = this.doc.planting?.roles || [];
    const st = this.app.state;
    const inBed = new Set((bed?.planting?.mix || []).map((m) => m.role));
    const list = [...roles.filter((r) => inBed.has(r.id)), ...roles.filter((r) => !inBed.has(r.id))];
    const cur = roles.find((r) => r.id === st.plantRole) ? st.plantRole : list[0]?.id;
    const placing = st.tool === 'plant' && (st.plantMode === 'groep' || st.plantMode === 'plant');
    const n = st.plantMode === 'plant' && placing ? 1 : [3, 5, 7, 9].includes(st.groupCount) ? st.groupCount : 5;
    return `<section class="refine">
        <p class="hint">De basis is een <b>mengsel</b> van planten. Echt mooi wordt het met <b>groepjes</b>: een paar planten van één soort bij elkaar (bijv. 5 zonnehoeden), die terugkomen in het vak. En met een <b>losse plant</b> als blikvanger, zoals een siergras of een boompje.</p>
        <h4>1. Welke plant?</h4>
        ${list.length ? `<div class="chips g3">${list.map((r) => `<button type="button" class="chip${r.id === cur ? ' on' : ''}" data-g3role="${r.id}" title="${esc(describeRole(r))}"><span class="sym" data-sym="${r.id}"></span> ${esc(r.label || r.code)}${inBed.has(r.id) ? '' : ' <small>(niet in dit vak)</small>'}</button>`).join('')}<button type="button" class="chip" data-g3act="pick">+ Andere plant…</button></div>` : '<p class="hint">Nog geen planten. Kies eerst de basis hierboven, of kies <button type="button" class="link" data-g3act="pick">een plant uit de database</button>.</p>'}
        <h4>2. Hoeveel?</h4>
        <div class="seg g3n">${[3, 5, 7, 9].map((k) => `<button type="button" data-g3n="${k}" class="${placing && n === k ? 'on' : ''}">Groepje van ${k}</button>`).join('')}<button type="button" data-g3n="1" class="${placing && n === 1 ? 'on' : ''}">1 losse plant</button></div>
        <h4>3. Tik in de tekening</h4>
        <p class="hint">${placing ? (n === 1 ? 'Tik waar de plant moet komen.' : `Tik in een plantvak: daar komt een groepje van ${n}. Je ziet vooraf waar het komt; buiten een vak gebeurt niets. Liever een eigen vorm? Sleep een omtrek in het vak.`) : 'Kies hierboven een plant en hoeveel; daarna tik je in de tekening.'} Weghalen of aanpassen: selecteer het groepje en gebruik de balk, of Ongedaan maken.</p>
        ${bed ? `<div class="row add"><button type="button" data-plan="suggest" title="De app legt zelf groepjes van de structuurplanten en accenten uit dit vak">Leg automatisch groepjes</button><button type="button" data-plan="cleargroups" title="Alle groepjes in dit vak weghalen (het mengsel blijft)">Groepjes in dit vak weghalen</button></div>` : ''}
      </section>`;
  }

  // ---------------------------------------------------------------- wensvakjes

  /** Het geselecteerde wensvakje (alleen als dat het enige geselecteerde is). */
  selectedWish() {
    const sel = [...this.app.selection];
    if (sel.length !== 1) return null;
    const it = this.app.store.findItem(sel[0])?.item;
    return isWish(it) ? it : null;
  }

  /** Het wensvakje waar het paneel over gaat: geselecteerd, of het laatst gekozen in dit vak. */
  scopeWish(bed) {
    const sel = this.selectedWish();
    if (sel) return sel;
    const it = this.wishId && this.app.store.findItem(this.wishId)?.item;
    return isWish(it) && (!bed || it.bedId === bed.id) ? it : null;
  }

  wishesOf(bed) {
    if (!bed) return [];
    const groups = this.doc.layers.filter((l) => l.visible).flatMap((l) => l.items).filter((i) => isGroup(i) && i.bedId === bed.id);
    return wishOrder(groups);
  }

  /** Paneel openen op het kiezen van een plant voor dit wensvakje. */
  openWish(id) {
    this.app.state.plantStep = 3;
    this.wishId = id;
    if (this.el.hidden) this.open(); else this.render();
  }

  selectWish(id) {
    this.wishId = id;
    if (this.app.state.tool !== 'lasso') this.app.setTool('lasso');
    this.app.setSelection(new Set([id]));
    this.render();
  }

  setLayerMax(v) {
    this.layerMax = v;
    this.app.baseDirty = true;
    this.app.requestRender();
  }

  /** Lijst met de wensvakjes van het vak, in de volgorde van de piramide. */
  wishListHtml(wishes, active) {
    return `<ol class="wlist">${wishes.map((w, i) => {
      const r = (this.doc.planting?.roles || []).find((x) => x.id === w.planting?.mix?.[0]?.role);
      return `<li data-wid="${w.id}" class="${active?.id === w.id ? 'on' : ''} ${r ? 'done' : ''}"><b>${i + 1}</b><i style="background:${wishHex(w.wish)}"></i><span>${esc(wishText(w.wish))}<small>${r ? `✓ ${esc(r.label || r.code)}` : 'nog geen plant'}</small></span></li>`;
    }).join('')}</ol>`;
  }

  /** Kleuren voor de wenskeuze: het palet van de kleurencombinatie van het vak (niet bij 'vrij'). */
  wishColorOpts(bed, withSize = false) {
    const sch = bedScheme(bed, this.doc);
    const o = sch.type && sch.type !== 'vrij' ? { palette: schemePalette(sch), schemeName: SCHEMES[sch.type]?.name.split(' (')[0] } : {};
    // eigenschappen die de functies van het vak nodig hebben, bovenaan bij de wens
    const need = [...new Set((bed?.aims?.functions || []).flatMap((k) => BED_FUNCTIONS[k]?.traits || []))];
    o.functions = need.length ? need : null;
    if (withSize) o.size = this.app.wishSize();
    return o;
  }

  /** Stap 2: wensvakjes tekenen, alleen met wensen (nog geen planten). */
  wishDrawHtml(bed) {
    const st = this.app.state;
    const drawing = st.tool === 'plant' && st.plantMode === 'wens';
    const wishes = this.wishesOf(bed);
    const active = this.scopeWish(bed);
    const own = !!bed.scheme?.type;
    const sch = bedScheme(bed, this.doc);
    const glob = this.ensure().scheme;
    const aims = bed.aims || {};
    const seg = (key, opts, cur) => `<span class="seg">${Object.entries(opts).map(([k, n]) => `<button type="button" data-aim="${key}" data-v="${k}" class="${cur === k ? 'on' : ''}">${esc(n)}</button>`).join('')}</span>`;
    return `<section class="aims">
        <h3>Uitgangspunten van ${esc(bed.name || 'dit vak')}</h3>
        <div class="aimrow"><span>Mooi in</span><span class="seg">${['lente', 'zomer', 'herfst', 'winter'].map((k) => `<button type="button" data-aimseason="${k}" class="${(aims.seasons || []).includes(k) ? 'on' : ''}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</span></div>
        <div class="aimrow"><span>Structuur</span>${seg('structure', Object.fromEntries(Object.entries(STRUCTURE_LEVELS).map(([k, v]) => [k, v.name])), aims.structure || 'gemiddeld')}</div>
        <div class="aimrow"><span>Onderhoud</span>${seg('maintenance', MAINTENANCE, aims.maintenance || 'gemiddeld')}</div>
        <div class="aimrow fns"><span>Wat moet dit vak doen?</span><div class="chips">${Object.entries(BED_FUNCTIONS).map(([k, v]) => `<button type="button" class="chip${(aims.functions || []).includes(k) ? ' on' : ''}" data-aimfn="${k}" title="${esc(v.hint)}">${esc(v.name)}</button>`).join('')}</div></div>
        <p class="hint">De functie van het vak in de tuin. Bij de wensen staan de eigenschappen die daarvoor nodig zijn bovenaan (★), en de controle in stap 3 kijkt of het vak het waarmaakt.</p>
      </section>
      <section class="scheme">
        <h3>Kleurencombinatie van ${esc(bed.name || 'dit vak')}</h3>
        <div class="row">
          <select data-k="bedscheme">
            <option value="" ${own ? '' : 'selected'}>Zoals het hele ontwerp (${esc(SCHEMES[glob.type]?.name.split(' (')[0] || 'vrij')})</option>
            ${Object.entries(SCHEMES).map(([k, v]) => `<option value="${k}" ${own && sch.type === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
          </select>
          <input type="color" data-k="bedbase" value="${sch.base || '#8e5bb5'}" title="Basiskleur op het kleurenwiel" ${['vrij', 'warm', 'koel', 'wit'].includes(sch.type) ? 'hidden' : ''}>
        </div>
        <div class="palette">${schemePalette(sch).map((c) => `<i style="background:${c}" title="${c}"></i>`).join('')}</div>
        <p class="hint">Bij de wensen hieronder zie je eerst deze kleuren. Afwijken kan met <b>Andere kleur…</b>.</p>
      </section>
      <section class="wishes">
        <h3>Wat wil je hier?</h3>
        <div class="wnew">${wishControlsHtml(st.wish, this.wishColorOpts(bed, true))}</div>
        <div class="row add"><button type="button" class="${drawing ? 'on' : 'primary'}" data-wact="draw">${drawing ? 'Bezig: tik in het vak' : 'Wensvakjes tekenen'}</button></div>
        ${drawing ? '<p class="hint">Tik in het plantvak voor een vakje met deze wens, of sleep een eigen vorm. Verander de wens hierboven tussendoor.</p>' : ''}
        <h3>Wensvakjes <small>${wishes.length ? `${wishes.length}, in de volgorde van de piramide` : 'nog geen'}</small></h3>
        ${wishes.length ? this.wishListHtml(wishes, active) : '<p class="hint">Nog geen wensvakjes. Je mag deze stap ook overslaan en in stap 3 meteen de basis van het vak kiezen.</p>'}
        ${active ? `<div class="wcard">${this.wishNavHtml(active, wishes)}<h4>Wens van vakje ${wishes.indexOf(active) + 1} aanpassen</h4><div class="wedit">${wishControlsHtml(active.wish, this.wishColorOpts(bed))}</div></div>` : ''}
      </section>`;
  }

  /** Stap 3: per wensvakje een plant kiezen, grote planten eerst. */
  wishPickHtml(bed) {
    const wishes = this.wishesOf(bed);
    if (!wishes.length) return '<section class="wishes"><p class="hint">Geen wensvakjes in dit vak (die teken je in stap 2). Kies hieronder de basis voor het hele vak.</p></section>';
    const active = this.scopeWish(bed);
    const open = wishes.filter((w) => !(w.planting?.mix || []).length).length;
    return `<section class="wishes">
        <h3>Wensvakjes <small>${open ? `nog ${open} zonder plant` : 'allemaal ingevuld'}</small></h3>
        <p class="hint">Grote planten eerst: bomen en heesters, dan vaste planten, bollen en bodembedekkers.</p>
        ${this.wishListHtml(wishes, active)}
        ${active ? this.wishCardHtml(active, wishes) : '<p class="hint">Tik op een vakje in de lijst of in de tekening om er een plant voor te kiezen.</p>'}
      </section>`;
  }

  wishCardHtml(w, wishes) {
    const nr = wishes.indexOf(w) + 1;
    const roles = rolesMap(this.doc);
    const mix = (w.planting?.mix || []).filter((m) => roles[m.role]);
    const area = Math.abs(polygonArea(shapePolygon(w)));
    const n = mix.length ? plantCount(area, mix, roles) : 0;
    const r = mix.length ? roles[mix[0].role] : null;
    return `<div class="wcard">
        <h4>Vakje ${nr} <small>${area.toFixed(1).replace('.', ',')} m²${n ? ` · ±${n} plant${n > 1 ? 'en' : ''}` : ''}</small></h4>
        <div class="wedit">${wishControlsHtml(w.wish, this.wishColorOpts(this.app.store.findItem(w.bedId)?.item))}</div>
        ${r ? `<div class="wcur"><span class="th" data-wthumb="${r.id}"></span><span><b>${esc(r.label || r.code)}</b><small>gekozen ${roleEsveldLinkHtml(r)}</small></span><button type="button" data-wact="clear" title="Plant uit dit vakje halen (de wens blijft)">Weghalen</button></div>` : ''}
        <h5>${r ? 'Of een andere plant' : 'Passende planten'}</h5>
        <ul class="wcands"></ul>
        <div class="row add"><button type="button" data-wact="more">Meer planten…</button><button type="button" data-wact="chosen" title="Alle planten die al in het ontwerp staan, de best passende bovenaan">Al gekozen planten</button></div>
        ${this.wishNavHtml(w, wishes)}
      </div>`;
  }

  /** Gebeurtenissen van het deel 'Wensvakjes'. */
  bindWish(el, bed) {
    const aim = (fn) => this.app.store.mutate(() => { bed.aims = fn({ ...(bed.aims || {}) }); }, 'bed-aims');
    for (const b of el.querySelectorAll('[data-aim]')) b.addEventListener('click', () => aim((a) => ({ ...a, [b.dataset.aim]: b.dataset.v })));
    for (const b of el.querySelectorAll('[data-aimseason]')) b.addEventListener('click', () => aim((a) => { const k = b.dataset.aimseason, cur = a.seasons || []; return { ...a, seasons: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] }; }));
    for (const b of el.querySelectorAll('[data-aimfn]')) b.addEventListener('click', () => aim((a) => { const k = b.dataset.aimfn, cur = a.functions || []; return { ...a, functions: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] }; }));
    el.querySelector('[data-k="bedscheme"]')?.addEventListener('change', (e) => this.app.store.mutate(() => {
      if (e.target.value) bed.scheme = { type: e.target.value, base: bed.scheme?.base || this.ensure().scheme.base || '#8e5bb5' };
      else delete bed.scheme;
    }, 'bedscheme'));
    el.querySelector('[data-k="bedbase"]')?.addEventListener('change', (e) => this.app.store.mutate(() => {
      bed.scheme = { ...bedScheme(bed, this.doc), base: e.target.value };
    }, 'bedscheme'));
    const box = $('.wnew', el);
    if (box) {
      bindWishControls(box, this.app.state.wish, (w) => { this.app.state.wish = w; this.app.persistSettings(); this.app.renderOptions(); this.render(); this.app.requestRender(); },
        (a) => { this.app.state.wishSize = a; this.app.persistSettings(); this.app.renderOptions(); this.render(); });
    }
    el.querySelector('[data-wact="draw"]')?.addEventListener('click', () => {
      this.app.state.plantMode = 'wens';
      this.app.persistSettings();
      if (this.app.state.tool !== 'plant') this.app.setTool('plant'); else this.app.renderOptions();
      this.render();
    });
    for (const li of el.querySelectorAll('[data-wid]')) li.addEventListener('click', () => this.selectWish(li.dataset.wid));
    const w = bed && this.scopeWish(bed);
    if (!w) return;
    const id = w.id;
    const edit = $('.wedit', el);
    if (edit) {
      bindWishControls(edit, w.wish, (nw) => this.app.store.mutate(() => {
        const it = this.app.store.findItem(id)?.item;
        if (it) it.wish = nw;
      }, 'wish'));
    }
    el.querySelector('[data-wact="prev"]')?.addEventListener('click', () => this.stepWish(bed, id, -1));
    el.querySelector('[data-wact="next"]')?.addEventListener('click', () => this.stepWish(bed, id, 1));
    if (!$('.wcands', el)) return;
    for (const sp of el.querySelectorAll('[data-wthumb]')) { const r = (this.doc.planting?.roles || []).find((q) => q.id === sp.dataset.wthumb); if (r) sp.appendChild(this.thumb(r, 34)); }
    el.querySelector('[data-wact="clear"]')?.addEventListener('click', () => this.app.store.mutate(() => {
      const it = this.app.store.findItem(id)?.item;
      if (it) it.planting = { mix: [] };
    }, 'wish-clear'));
    const ctx = this.wishCtx(bed);
    el.querySelector('[data-wact="more"]').addEventListener('click', () => {
      const nw = normalizeWish(w.wish);
      this.openPicker({
        title: `Plant voor vakje: ${wishText(nw)}`,
        btype: null, light: ctx.light, moisture: ctx.moisture, height: nw.height, color: nw.color === 'blad' ? '' : nw.color,
        traits: bed.require || [],
        site: bed,
        prefer: ctx.used,
        onPick: (pl) => this.fillWish(id, pl),
      });
    });
    el.querySelector('[data-wact="chosen"]')?.addEventListener('click', () => this.openChosen({
      title: `Al gekozen planten voor vakje: ${wishText(w.wish)}`,
      rank: (p) => wishScore(p, w.wish, ctx),
      onPick: (r) => this.fillWishRole(id, r),
    }));
    const { list, excluded } = wishCandidates(w.wish, ctx);
    const ul = $('.wcands', el);
    const top = list.slice(0, 8);
    if (!top.length) ul.innerHTML = `<li class="hint">Geen planten gevonden die hierbij passen${excluded.light || excluded.moisture ? ' (met de zon en grond van dit vak)' : ''}. Pas de wens aan of kies via Meer planten.</li>`;
    for (const c of top) {
      const li = document.createElement('li');
      li.className = 'role';
      li.appendChild(this.thumb(c.p, 34));
      const t = document.createElement('div');
      t.className = 'rtxt';
      t.innerHTML = `<b>${esc(c.p.nl)}</b> <i>${esc(c.p.lat)}</i><small>${c.p.h >= 300 ? `${Math.round(c.p.h / 100)} m` : `${c.p.h} cm`} · bloei ${bloomText(c.p)}${c.good.length ? ` · <span class="good">${esc(c.good.join(', '))}</span>` : ''}${c.bad.length ? ` · <em>${esc(c.bad.join(', '))}</em>` : ''}${esveldLinkHtml(c.p) ? ` · ${esveldLinkHtml(c.p)}` : ''}</small>`;
      li.appendChild(t);
      const sw = document.createElement('i');
      sw.className = 'pcolor'; sw.style.background = c.p.bloom.length ? c.p.color : 'transparent';
      li.appendChild(sw);
      li.querySelector('a.esvlink')?.addEventListener('click', (ev) => ev.stopPropagation());
      li.addEventListener('click', () => this.fillWish(id, c.p));
      ul.appendChild(li);
    }
    if (!bed.light || !bed.moisture) {
      const li = document.createElement('li');
      li.className = 'hint';
      li.innerHTML = 'Tip: vul in stap 2 de <b>zon</b> en <b>grond</b> van dit vak in, dan vallen planten die daar niet groeien af.';
      ul.appendChild(li);
    }
  }

  /** Bouwstenen die ergens in het ontwerp staan: Map(rol-id → namen van de vakken waar ze staan). */
  usedRoles() {
    const roles = rolesMap(this.doc);
    const out = new Map();
    const add = (id, where) => { if (!roles[id]) return; if (!out.has(id)) out.set(id, new Set()); if (where) out.get(id).add(where); };
    const beds = this.beds().map((b) => b.item);
    const nameOf = (b) => (b ? (b.name || '').trim() || `vak ${beds.indexOf(b) + 1}` : '');
    const byId = Object.fromEntries(beds.map((b) => [b.id, b]));
    for (const l of this.doc.layers) {
      for (const it of l.items) {
        if (isBed(it)) { for (const m of bedPlan(it).mix) add(m.role, nameOf(it)); for (const st of it.garden?.strips || []) for (const c of st?.crops || []) add(c.role, nameOf(it)); }
        else if (isGroup(it)) for (const m of it.planting?.mix || []) add(m.role, nameOf(byId[it.bedId]));
        else if (it.type === 'stencil' && it.plants?.length) for (const x of it.plants) add(x.role, STENCIL_MAP[it.symbol]?.name?.toLowerCase() || 'los');
        else if ((it.type === 'plant' || it.type === 'stencil') && it.role) add(it.role, 'los');
      }
    }
    return out;
  }

  /** Plant-id's die al in het ontwerp gekozen zijn. */
  usedPlantIds() {
    const roles = rolesMap(this.doc);
    return new Set([...this.usedRoles().keys()].map((id) => roles[id]?.plant).filter(Boolean));
  }

  wishCtx(bed) {
    const used = this.usedPlantIds();
    return { light: bed?.light || null, moisture: bed?.moisture || null, scheme: bedScheme(bed, this.doc), used, source: this.app.plantSource(), require: bed?.require || [], maintenance: bed?.aims?.maintenance || null, site: bed || null };
  }

  /** Plant in een wensvakje zetten en door naar het volgende open vakje. */
  /**
   * Planten van een los element (pot, haag, pergola, boog, leifruit, boom): één of meer soorten uit de database,
   * met het aantal (leeg = de app rekent het uit). Opslag: item.plants = [{ role, n }], item.role = de eerste.
   */
  openElementPlants(id) {
    const item = this.app.store.findItem(id)?.item;
    const kind = item && elementKind(item.symbol);
    if (!kind) return;
    const K = ELEMENT_KINDS[kind];
    let dlg = document.getElementById('dlg-elplants');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlg-elplants'; document.body.appendChild(dlg); }
    const name = STENCIL_MAP[item.symbol]?.name || K.name;
    const save = (fn) => {
      this.app.store.mutate((doc) => {
        const it = this.app.store.findItem(id)?.item;
        if (!it) return;
        if (!Array.isArray(it.plants)) it.plants = it.role ? [{ role: it.role }] : [];
        fn(it, doc);
        it.plants = it.plants.filter((x) => x.role);
        if (it.plants.length) it.role = it.plants[0].role; else { delete it.role; delete it.plants; it.noRole = true; }
        // een klimelement krijgt de begroeiing van de eerste klimplant (kleur in tekening en 3D)
        // en elke klimplant zijn eigen kleur (it.vines): om en om per staander, in 2D en 3D
        if (kind === 'klim' && it.plants?.length) {
          const R = rolesMap(doc);
          it.vines = it.plants.map((x) => {
            const r = R[x.role], p = plantById(r?.plant);
            const src = p || r || {};
            const blooms = (src.bloom || []).length && src.form !== 'blad';
            return { look: climbLookFor(p) || 'groen', flower: blooms ? src.color : null, bloom: blooms ? src.bloom : [] };
          });
          it.growKind = it.vines[0].look;
          if (!it.grow || it.grow === 'geen') it.grow = 'vol';
        } else if (kind === 'klim') delete it.vines;
        // leifruit en leibomen: per ras de bloesem en de vruchten (it.fruits), in stroken over de lengte
        if ((kind === 'leifruit' || kind === 'leiboom') && it.plants?.length) {
          const R = rolesMap(doc);
          it.fruits = it.plants.map((x) => fruitLook(plantById(R[x.role]?.plant)) || { flower: R[x.role]?.color || null, bloom: R[x.role]?.bloom || [], fruit: null, fruitMonths: [] });
        } else if (kind === 'leifruit' || kind === 'leiboom') delete it.fruits;
        // kruidenspiraal: de gekozen kruiden in hun eigen blad- en bloemkleur (tekening en 3D)
        if (kind === 'kruid' && it.plants?.length) {
          const R = rolesMap(doc);
          it.herbs = it.plants.map((x) => {
            const r = R[x.role], p = plantById(r?.plant) || r || {};
            const blooms = (p.bloom || []).length && p.form !== 'blad';
            return { leaf: FOLIAGE[p.foliage || 'groen']?.color || '#6f9a45', foliage: p.foliage || 'groen', flower: blooms ? p.color : null, bloom: blooms ? p.bloom : [], form: p.form || 'blad', winter: p.winter || (p.evergreen ? 'groen' : 'weg') };
          });
        } else if (kind === 'kruid') delete it.herbs;
      }, 'el-plants');
      draw();
    };
    const add = (pl) => {
      this.ensure();
      save((it, doc) => {
        const { role, created } = roleForPlant(doc.planting.roles, pl, 'structuur');
        if (created) doc.planting.roles.push(role);
        // de algemene bouwsteen van het stencil (bijv. "leifruit" zonder soort) maakt plaats voor echte planten
        const R = rolesMap(doc);
        it.plants = it.plants.filter((x) => !(R[x.role]?.fromStencil && !R[x.role]?.plant));
        if (!K.multi) it.plants = [];
        if (!it.plants.some((x) => x.role === role.id)) it.plants.push({ role: role.id });
        delete it.noRole;
      });
    };
    const draw = () => {
      const it = this.app.store.findItem(id)?.item;
      if (!it) { dlg.close(); return; }
      const roles = rolesMap(this.doc);
      const counts = elementCounts(it, roles);
      const total = counts.reduce((a, c) => a + c.n, 0);
      dlg.innerHTML = `
        <form method="dialog" class="dlg wide picker elplants">
          <header><h2>Planten: ${esc(name)}</h2><button class="x" value="close">${icon('close')}</button></header>
          ${K.hint ? `<p class="hint">${esc(K.hint)}</p>` : ''}
          <ul class="plantlist ellist"></ul>
          <p class="hint total">${counts.length ? `Samen ${total} plant${total === 1 ? '' : 'en'}${counts.some((c) => c.auto) && kind !== 'pot' ? ` (automatisch berekend voor ${String(Math.round(Math.max(it.w || 0, it.h || 0) * 10) / 10).replace('.', ',')} m; vul een aantal in om het zelf te bepalen)` : ''}.` : `Nog geen ${esc(K.what)} gekozen.`}</p>
          <div class="row add">
            <button type="button" class="primary" data-act="eladd">${counts.length && K.multi ? '+ Nog een soort' : counts.length ? 'Andere plant kiezen' : `+ ${esc(K.what.charAt(0).toUpperCase() + K.what.slice(1))} kiezen`}</button>
            ${this.usedRoles().size ? '<button type="button" data-act="elchosen">Al gekozen planten</button>' : ''}
          </div>
          <footer><span class="spacer"></span><button value="close">Klaar</button></footer>
        </form>`;
      const ul = $('.ellist', dlg);
      counts.forEach((c, i) => {
        const r = roles[c.role];
        if (!r) return;
        const li = document.createElement('li');
        li.className = 'plant';
        li.appendChild(this.thumb(r, 40));
        const t = document.createElement('div');
        t.className = 'ptxt';
        const p = rolePlant(r);
        const link = roleEsveldLinkHtml(r);
        t.innerHTML = `<b>${esc(r.label || r.code)}</b> ${p.lat ? `<i>${esc(p.lat)}</i>` : ''}<small>${HEIGHTS[r.height]?.range || ''}${r.bloom?.length ? ` · bloei ${bloomText(r)}` : ''}${link ? ` · ${link}` : ''}</small>`;
        li.appendChild(t);
        const n = document.createElement('input');
        n.type = 'number'; n.min = '1'; n.step = '1'; n.className = 'eln';
        n.value = c.auto ? '' : String(c.n); n.placeholder = String(c.n);
        n.title = 'Aantal (leeg = automatisch)';
        n.addEventListener('change', () => save((it2) => { const x = it2.plants[i]; if (!x) return; const v = parseInt(n.value, 10); if (v > 0) x.n = v; else delete x.n; }));
        const lab = document.createElement('label'); lab.className = 'elnl'; lab.append(n, document.createTextNode(' st.'));
        li.appendChild(lab);
        const del = document.createElement('button');
        del.type = 'button'; del.className = 'icon'; del.title = 'Weghalen'; del.innerHTML = icon('trash', 16);
        del.addEventListener('click', () => save((it2) => { it2.plants.splice(i, 1); }));
        li.appendChild(del);
        ul.appendChild(li);
      });
      $('[data-act="eladd"]', dlg).addEventListener('click', () => this.openPicker({
        title: `${K.what.charAt(0).toUpperCase() + K.what.slice(1)} voor ${name.toLowerCase()}`,
        types: K.types, typesName: K.what, traits: K.traits || [],
        onPick: (pl) => { add(pl); if (!dlg.open) dlg.showModal(); },
      }));
      dlg.querySelector('[data-act="elchosen"]')?.addEventListener('click', () => this.openChosen({
        title: `Al gekozen planten voor ${name.toLowerCase()}`,
        rank: (p) => (K.types.includes(p.type) && (!K.traits || meetsAll(p, K.traits)) ? { ok: true, score: 1 } : { ok: false, why: `geen ${K.what}` }),
        onPick: (r) => { const pl = plantById(r.plant); if (pl) add(pl); else save((it2) => { if (!K.multi) it2.plants = []; if (!it2.plants.some((x) => x.role === r.id)) it2.plants.push({ role: r.id }); }); if (!dlg.open) dlg.showModal(); },
      }));
    };
    draw();
    dlg.showModal();
  }

  // ---------------------------------------------------------------- moestuinvak

  /** Bedden en rijen, wisselteelt, controle en kalender van een moestuinvak (stap 3). */
  gardenHtml(bed, name) {
    const roles = rolesMap(this.doc);
    const { strips, G } = stripsOf(bed);
    const adv = rotationAdvice(bed, roles);
    const prev = G.history[G.year - 1];
    const cm = (m) => Math.round(m * 100);
    const m1 = (m) => String(Math.round(m * 10) / 10).replace('.', ',');
    const cal = calendar(bed, roles);
    const MN = ['j', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd'];
    const cell = (c, m) => (c.harvest.includes(m) ? 'og' : c.plant.includes(m) ? 'pl' : c.sowOut.includes(m) ? 'zb' : c.sowIn.includes(m) ? 'zi' : '');
    return `
      <section class="bedsec garden">
        <h3>Bedden en rijen van ${name} <small>seizoen ${G.year}</small></h3>
        <div class="gset">
          <label>Bedbreedte <input type="number" min="40" max="300" step="10" data-g="bedW" value="${cm(G.bedW)}"> cm</label>
          <label>Paden <input type="number" min="0" max="150" step="5" data-g="path" value="${cm(G.path)}"> cm</label>
          <label>Bedden <select data-g="dir"><option value="lang" ${G.dir === 'lang' ? 'selected' : ''}>in de lengte</option><option value="dwars" ${G.dir === 'dwars' ? 'selected' : ''}>dwars</option></select></label>
        </div>
        <p class="hint">${strips.length} bed${strips.length === 1 ? '' : 'den'} van ${cm(strips[0]?.w || G.bedW)} cm breed. Per bed zet je gewassen naast elkaar; de app rekent de rijen en het aantal planten uit met de rij- en plantafstand. Een voor- of nateelt staat op dezelfde grond vóór of na de hoofdteelt.</p>
        <ol class="gstrips">${strips.map((st) => {
          const a = adv.find((x) => x.i === st.i);
          const h = prev?.[st.i];
          return `<li data-strip="${st.i}"><div class="ghead"><b>Bed ${st.i + 1}</b> <small>${m1(st.len)} × ${m1(st.w)} m${a?.now.length ? ` · ${esc(a.now.join(', ').toLowerCase())}` : ''}${h?.names?.length ? ` · vorig jaar: ${esc(h.names.join(', '))}` : ''}</small><button type="button" class="small" data-gadd="${st.i}">+ Gewas</button></div><ul class="gcrops"></ul></li>`;
        }).join('')}</ol>
        <div class="row add"><button type="button" data-act="gseason" title="Bewaar wat er dit jaar staat en begin aan het volgende seizoen (meerjarige gewassen blijven staan)">Nieuw seizoen (${G.year + 1}) beginnen…</button><button type="button" data-act="harvestcal">Oogstkalender van de hele tuin</button></div>
        ${adv.some((a) => a.next) ? `<p class="hint">Wisselteelt voor ${G.year + 1}: ${adv.filter((a) => a.next).map((a) => `bed ${a.i + 1} → ${esc(a.next.toLowerCase())}`).join(' · ')}.</p>` : ''}
      </section>
      <section class="control">
        <h3>Controle van ${name} <small>buren, wisselteelt, zon</small></h3>
        <ul class="checks gchecks"></ul>
      </section>
      ${cal.length ? `<section class="gcal">
        <h3>Zaai- en oogstkalender</h3>
        <table><thead><tr><th></th>${MN.map((m) => `<th>${m}</th>`).join('')}</tr></thead><tbody>${cal.map((x) => `<tr><td>${esc(x.name)}${x.parts ? ` <small>${esc(x.parts)}</small>` : ''}</td>${MN.map((_, i) => `<td class="${cell(x.crop, i + 1)}"></td>`).join('')}</tr>`).join('')}</tbody></table>
        <p class="legend"><i class="zi"></i>voorzaaien (binnen) <i class="zb"></i>zaaien buiten <i class="pl"></i>uitplanten <i class="og"></i>oogsten</p>
      </section>` : ''}`;
  }

  /** Groenten in een gewone border (en de opvolgers na de oogst): [{ id, holder, role, p, next }]. */
  vegInBed(bed) {
    const roles = rolesMap(this.doc);
    const out = [];
    const take = (holder, where) => {
      for (const m of holder.planting?.mix || []) {
        const r = roles[m.role];
        const p = r && plantById(r.plant);
        if (!p?.crop || out.some((x) => x.role.id === r.id && x.holder === holder)) continue;
        const n = (holder.planting?.next || []).find((x) => x.after === r.id);
        out.push({ holder, where, role: r, p, next: n && roles[n.role] });
      }
    };
    take(bed, 'basis');
    let k = 0;
    for (const l of this.doc.layers) for (const g of l.items) if (isGroup(g) && g.bedId === bed.id) { k++; take(g, g.wish ? `vakje ${k}` : `groep ${k}`); }
    return out;
  }

  /** Stap 3 van een gewone border met groenten: plek, seizoen, opvolger na de oogst, seizoen afsluiten, oogstkalender. */
  edibleHtml(bed) {
    const veg = this.vegHtml(bed);
    return veg + this.harvestHtml(bed, !veg);
  }

  /** Vaste eetbare planten in een vak: wat je oogst, wanneer, en of de groep groot genoeg is voor een maaltijd. */
  harvestHtml(bed, calButton = true) {
    const roles = rolesMap(this.doc);
    const counts = plantCounts(this.doc, bed.id);
    const rows = Object.keys(roleAreas(this.doc, bed.id)).map((id) => roles[id]).filter(Boolean)
      .map((r) => ({ r, p: plantById(r.plant) })).map((x) => ({ ...x, h: plantHarvest(x.p) })).filter((x) => x.h);
    if (!rows.length) return '';
    return `<section class="bedsec edible harvest">
      <h3>Oogsten uit dit vak <small>vaste planten</small></h3>
      <ul class="vegl">${rows.map((x) => {
        const n = counts[x.r.id] || 0, short = x.h.meal > 1 && n < x.h.meal;
        const use = x.h.parts.map((q) => q.use).filter(Boolean)[0];
        return `<li><b>${esc(x.r.label || x.r.code)}</b> <small>${esc(harvestText(x.h).replace(/^oogst: /, ''))}${use ? ` · ${esc(use)}` : ''}</small> <span class="vafter${short ? ' short' : ''}" title="Planten voor één oogst voor 2 tot 4 personen">${n} plant${n === 1 ? '' : 'en'}${x.h.meal > 1 ? `, ${x.h.meal} voor een maaltijd` : ''}</span>${x.h.warn ? `<small class="warn">${esc(x.h.warn)}</small>` : ''}</li>`;
      }).join('')}</ul>
      <p class="hint">Liever grote groepen van een paar goede soorten dan veel losse planten: van een paar blaadjes maak je geen maaltijd (MergenMetz).</p>
      ${calButton ? '<div class="row add"><button type="button" data-act="harvestcal">Oogstkalender van de hele tuin</button></div>' : ''}
    </section>`;
  }

  /** Groenten in een gewone border: plek, seizoen, opvolger na de oogst, seizoen afsluiten. */
  vegHtml(bed) {
    const veg = this.vegInBed(bed);
    const year = bed.vegYear || new Date().getFullYear();
    const hist = (bed.vegHistory || [])[bed.vegHistory?.length - 1];
    if (!veg.length && !hist) return '';
    const mt = (ms) => monthsText(ms);
    return `<section class="bedsec edible veg">
      <h3>Groenten in dit vak <small>seizoen ${year}</small></h3>
      <ul class="vegl">${veg.map((x, i) => {
        const c = x.p.crop, o = x.p.orn;
        const season = c.perennial ? 'meerjarig' : `in de grond ${mt([...new Set([...(c.plant.length ? c.plant : c.sowOut), ...c.harvest])].sort((a, b) => a - b)) || ''}, oogst ${mt(c.harvest)}`;
        const after = o?.after === 'weg'
          ? (x.next ? `daarna: <b>${esc(x.next.label || x.next.code)}</b> <button type="button" class="sm" data-vnextdel="${i}" title="Opvolger weghalen">${icon('close', 14)}</button>` : `<button type="button" class="sm" data-vnext="${i}" title="${esc(followUp(x.p))}">Opvolger kiezen…</button>`)
          : (o ? esc(AFTER[o.after].name) : '');
        return `<li><b>${esc(x.role.label || x.role.code)}</b> <small>${esc(x.where)} · ${esc(season)}</small> <span class="vafter">${after}</span></li>`;
      }).join('')}</ul>
      <p class="hint">Een opvolger komt na de oogst op dezelfde plek. Kies boven de maand (feb, mei, aug, nov) om te zien wat er dan staat.${hist ? ` Vorig seizoen (${hist.year}) bewaard voor de wisselteelt.` : ''}</p>
      <div class="row add"><button type="button" data-act="vegseason" title="Bewaar welke groentefamilies waar stonden (voor de wisselteelt) en haal de eenjarige groenten weg">Seizoen ${year} afsluiten…</button><button type="button" data-act="harvestcal">Oogstkalender van de hele tuin</button></div>
    </section>`;
  }

  bindEdible(el, bed) {
    for (const b of el.querySelectorAll('[data-act="harvestcal"]')) b.addEventListener('click', () => this.openHarvestCalendar());
    const veg = this.vegInBed(bed);
    const holderOf = (x) => this.app.store.findItem(x.holder.id)?.item;
    for (const b of el.querySelectorAll('[data-vnext]')) {
      const x = veg[Number(b.dataset.vnext)];
      b.addEventListener('click', () => this.openPicker({
        title: `Na de oogst van ${x.role.label || x.role.code}`, btype: null, light: bed.light || null, site: bed, source: 'groente',
        onPick: (pl) => {
          this.ensure();
          this.app.store.mutate((doc) => {
            const h = holderOf(x);
            if (!h) return;
            const { role, created } = roleForPlant(doc.planting.roles, pl);
            if (created) doc.planting.roles.push(role);
            h.planting = h.planting || { mix: [] };
            h.planting.next = [...(h.planting.next || []).filter((n) => n.after !== x.role.id), { after: x.role.id, role: role.id }];
          }, 'veg-next');
        },
      }));
    }
    for (const b of el.querySelectorAll('[data-vnextdel]')) {
      const x = veg[Number(b.dataset.vnextdel)];
      b.addEventListener('click', () => this.app.store.mutate(() => {
        const h = holderOf(x);
        if (!h?.planting?.next) return;
        h.planting.next = h.planting.next.filter((n) => n.after !== x.role.id);
        if (!h.planting.next.length) delete h.planting.next;
      }, 'veg-next'));
    }
    el.querySelector('[data-act="vegseason"]')?.addEventListener('click', () => {
      const year = bed.vegYear || new Date().getFullYear();
      if (!confirm(`Seizoen ${year} afsluiten? De app onthoudt welke groentefamilies waar stonden (zodat je volgend jaar niet dezelfde familie op dezelfde plek zet) en haalt de eenjarige groenten en opvolgers uit dit vak. Meerjarige groenten blijven staan.`)) return;
      let n = 0;
      this.app.store.mutate((doc) => {
        const b2 = this.app.store.findItem(bed.id)?.item;
        if (!b2) return;
        n = closeVegSeason(doc, b2, year);
        b2.vegYear = year + 1;
      }, 'veg-season');
      this.app.toast(`Seizoen ${year} bewaard (${n} groente${n === 1 ? '' : 'n'}). Op naar ${year + 1}.`);
    });
  }

  /** Oogstkalender van de hele tuin: alle groenten (zaaien, planten, oogsten) en fruit (oogst), op volgorde van de oogst. */
  harvestRows() {
    const roles = rolesMap(this.doc);
    const ids = new Set(Object.keys(roleAreas(this.doc)));
    for (const l of this.doc.layers) for (const it of l.items) {
      for (const x of it.plants || []) ids.add(x.role);
      for (const k of ['vines', 'fruits', 'herbs']) for (const x of it[k] || []) if (x.role) ids.add(x.role);
    }
    const rows = new Map();
    for (const id of ids) {
      const p = roles[id] && plantById(roles[id].plant);
      if (!p || rows.has(p.id)) continue;
      if (p.crop) rows.set(p.id, { name: p.nl, sowIn: p.crop.sowIn, sowOut: p.crop.sowOut, plant: p.crop.plant, harvest: p.crop.harvest });
      else if (hasTrait(p, 'eetbaar')) {
        // vaste eetbare planten: kruiden, eetbare bloemen, struiken, fruit (met wat je ervan oogst)
        const h = plantHarvest(p);
        if (h) rows.set(p.id, { name: p.nl, parts: partsText(h), sowIn: [], sowOut: [], plant: [], harvest: h.months });
      }
    }
    const first = (r) => (r.harvest.length ? ((r.harvest[0] + 9) % 12) : 99); // vanaf maart
    return [...rows.values()].sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name, 'nl'));
  }

  openHarvestCalendar() {
    let dlg = document.getElementById('dlg-harvest');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlg-harvest'; document.body.appendChild(dlg); }
    const rows = this.harvestRows();
    const MN = ['j', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd'];
    const cell = (c, m) => (c.harvest.includes(m) ? 'og' : c.plant.includes(m) ? 'pl' : c.sowOut.includes(m) ? 'zb' : c.sowIn.includes(m) ? 'zi' : '');
    const now = new Date().getMonth() + 1;
    const ripe = rows.filter((r) => r.harvest.includes(now)).map((r) => r.name);
    dlg.innerHTML = `<form method="dialog" class="dlg wide">
      <header><h2>Oogstkalender van de hele tuin</h2><button class="x" value="close">${icon('close')}</button></header>
      ${rows.length ? `<p class="hint">${rows.length} eetba${rows.length === 1 ? "ar gewas" : "re gewassen"} in moestuin, borders, potten en elementen: groenten, kruiden, eetbare bloemen en fruit. ${ripe.length ? `Nu te oogsten: ${esc(ripe.slice(0, 8).join(', '))}${ripe.length > 8 ? ' en meer' : ''}.` : ''}</p>
      <section class="gcal"><table><thead><tr><th></th>${MN.map((m, i) => `<th${i + 1 === now ? ' class="now"' : ''}>${m}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => `<tr><td>${esc(x.name)}${x.parts ? ` <small>${esc(x.parts)}</small>` : ''}</td>${MN.map((_, i) => `<td class="${cell(x, i + 1)}"></td>`).join('')}</tr>`).join('')}</tbody></table>
      <p class="legend"><i class="zi"></i>voorzaaien (binnen) <i class="zb"></i>zaaien buiten <i class="pl"></i>uitplanten <i class="og"></i>oogsten</p></section>` : '<p class="hint">Nog geen groenten of fruit in het ontwerp.</p>'}
      <footer><span class="spacer"></span><button value="close">Sluiten</button></footer>
    </form>`;
    dlg.showModal();
  }

  bindGarden(el, bed) {
    const id = bed.id;
    const roles = rolesMap(this.doc);
    const mut = (fn) => this.app.store.mutate(() => {
      const b = this.app.store.findItem(id)?.item;
      if (!b) return;
      b.garden = gardenOf(b);
      fn(b.garden, b);
    }, 'garden');
    for (const inp of el.querySelectorAll('[data-g]')) {
      inp.addEventListener('change', () => mut((G) => {
        const k = inp.dataset.g;
        if (k === 'dir') G.dir = inp.value;
        else { const v = parseFloat(inp.value); if (v >= 0) G[k] = v / 100; }
      }));
    }
    const { strips, G } = stripsOf(bed);
    for (const st of strips) {
      const ul = el.querySelector(`[data-strip="${st.i}"] .gcrops`);
      const lay = stripLayout(st, G.strips[st.i]?.crops || [], roles);
      if (!lay.length) ul.innerHTML = '<li class="hint">Nog leeg.</li>';
      for (const c of lay) {
        const r = roles[c.role];
        if (!r) continue;
        const li = document.createElement('li');
        li.appendChild(this.thumb(r, 28));
        const t = document.createElement('span');
        t.className = 'gtxt';
        t.innerHTML = `<b>${esc(r.label || r.code)}</b><small>${c.teelt !== 'hoofd' ? `${TEELT[c.teelt].toLowerCase()} · ` : ''}${c.rows} rij${c.rows > 1 ? 'en' : ''} × ${c.perRow} = ${c.n} planten${c.crop ? ` · oogst ${monthsText(c.crop.harvest)}` : ''}${c.p ? ` · ${esveldLinkHtml(c.p)}` : ''}</small>`;
        li.appendChild(t);
        const len = document.createElement('input');
        len.type = 'number'; len.min = '0.1'; len.step = '0.1'; len.className = 'glen';
        len.value = G.strips[st.i].crops[c.idx].len ? String(G.strips[st.i].crops[c.idx].len) : '';
        len.placeholder = String(Math.round(c.len * 10) / 10);
        len.title = 'Lengte in het bed (m); leeg = de rest eerlijk verdeeld';
        len.addEventListener('change', () => mut((Gm) => { const x = Gm.strips[st.i].crops[c.idx]; const v = parseFloat(len.value.replace(',', '.')); if (v > 0) x.len = v; else delete x.len; }));
        const lab = document.createElement('label'); lab.className = 'glenl'; lab.append(len, document.createTextNode(' m'));
        li.appendChild(lab);
        const sel = document.createElement('select');
        sel.innerHTML = Object.entries(TEELT).map(([k, v]) => `<option value="${k}" ${c.teelt === k ? 'selected' : ''}>${v}</option>`).join('');
        sel.addEventListener('change', () => mut((Gm) => { Gm.strips[st.i].crops[c.idx].teelt = sel.value; }));
        li.appendChild(sel);
        const del = document.createElement('button');
        del.type = 'button'; del.className = 'icon'; del.title = 'Weghalen'; del.innerHTML = icon('trash', 16);
        del.addEventListener('click', () => mut((Gm) => { Gm.strips[st.i].crops.splice(c.idx, 1); }));
        li.appendChild(del);
        ul.appendChild(li);
      }
    }
    for (const b of el.querySelectorAll('[data-gadd]')) {
      const si = Number(b.dataset.gadd);
      b.addEventListener('click', () => this.openPicker({
        title: `Gewas voor bed ${si + 1}`, btype: 'moestuin', light: bed.light || null, site: bed,
        onPick: (pl) => {
          this.ensure();
          this.app.store.mutate((doc) => {
            const b2 = this.app.store.findItem(id)?.item;
            if (!b2) return;
            const { role, created } = roleForPlant(doc.planting.roles, pl);
            if (created) doc.planting.roles.push(role);
            b2.garden = gardenOf(b2);
            while (b2.garden.strips.length <= si) b2.garden.strips.push({ crops: [] });
            b2.garden.strips[si].crops.push({ role: role.id, teelt: 'hoofd' });
          }, 'garden');
        },
      }));
    }
    this.fillChecks($('.gchecks', el), gardenChecks(bed, roles));
    el.querySelector('[data-act="harvestcal"]')?.addEventListener('click', () => this.openHarvestCalendar());
    el.querySelector('[data-act="gseason"]')?.addEventListener('click', () => {
      if (!confirm(`Seizoen ${G.year} afsluiten? Wat er nu in de bedden staat wordt bewaard voor de wisselteelt; de bedden worden leeggemaakt voor ${G.year + 1} (meerjarige gewassen blijven staan).`)) return;
      mut((Gm, b) => newSeason(b, roles));
    });
  }

  /** Een bouwsteen die al in het ontwerp staat in een wensvakje zetten. */
  fillWishRole(id, r) {
    this.app.store.mutate(() => {
      const it = this.app.store.findItem(id)?.item;
      if (it) it.planting = { mix: [{ role: r.id, w: 100 }] };
    }, 'wish-fill');
    const bed = this.app.store.findItem(this.app.store.findItem(id)?.item?.bedId)?.item;
    this.nextWish(bed, id, r.label || r.code);
  }

  /** Past een plant in de basis van dit vak? Zelfde soort uitkomst als wishScore. */
  basisScore(p, bed) {
    const ctx = this.bedCtx(bed);
    if (ctx.require?.length && !meetsAll(p, ctx.require)) return { ok: false, why: `niet ${ctx.require.filter((k) => !plantTraits(p).has(k)).map((k) => TRAITS[k].short).join(', ')}` };
    if (!fitsBedType(heightClass(p), bed.btype, p.kind || p.type)) return { ok: false, why: `past niet bij ${BED_TYPES[bed.btype].label.toLowerCase()}` };
    if (ctx.light && p.light && !lightFits(p.light, ctx.light)) return { ok: false, why: 'andere standplaats (zon)' };
    if (ctx.moisture && p.soil && !p.soil.includes(ctx.moisture)) return { ok: false, why: `wil geen ${ctx.moisture}e grond` };
    const bad = siteProblems(p, bed);
    if (ctx.scheme?.type && ctx.scheme.type !== 'vrij' && p.bloom.length && p.form !== 'blad' && !inScheme(p.color, ctx.scheme)) bad.push('buiten kleurenschema');
    return { ok: true, score: 5 - bad.length * 2, good: [], bad };
  }

  /**
   * Overzicht van alle planten die al in het ontwerp staan, de best passende bovenaan (wat niet past onderaan,
   * met de reden). rank(p) geeft { ok, score, good, bad, why }; onPick(bouwsteen).
   */
  openChosen({ title, rank, onPick }) {
    let dlg = document.getElementById('dlg-chosen');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlg-chosen'; document.body.appendChild(dlg); }
    const used = this.usedRoles();
    const roles = rolesMap(this.doc);
    const rows = [...used.keys()].map((id) => {
      const r = roles[id];
      const p = rolePlant(r);
      return { r, p, where: [...used.get(id)], res: rank(p) };
    });
    rows.sort((a, b) => (b.res.ok - a.res.ok) || ((b.res.score || 0) - (a.res.score || 0)) || (a.r.label || a.r.code).localeCompare(b.r.label || b.r.code, 'nl'));
    const fit = rows.filter((x) => x.res.ok).length;
    dlg.innerHTML = `
      <form method="dialog" class="dlg wide picker chosen">
        <header><h2>${esc(title)}</h2><button class="x" value="close">${icon('close')}</button></header>
        <p class="hint">${rows.length ? `${rows.length} planten staan al in dit ontwerp; ${fit} daarvan ${fit === 1 ? 'past' : 'passen'} hier. Tik op een plant om hem te kiezen.` : 'Er staan nog geen planten in dit ontwerp.'}</p>
        <ul class="plantlist"></ul>
        <footer><span class="spacer"></span><button value="close">Annuleren</button></footer>
      </form>`;
    const list = $('.plantlist', dlg);
    let sep = false;
    for (const { r, p, where, res } of rows) {
      if (!res.ok && !sep && fit) { sep = true; const h = document.createElement('li'); h.className = 'sep'; h.textContent = 'Past hier niet'; list.appendChild(h); }
      const li = document.createElement('li');
      li.className = 'plant' + (res.ok ? '' : ' unfit');
      li.appendChild(this.thumb(r, 44));
      const t = document.createElement('div');
      t.className = 'ptxt';
      const link = roleEsveldLinkHtml(r);
      t.innerHTML = `<b>${esc(r.label || r.code)}</b> ${p.lat ? `<i>${esc(p.lat)}</i>` : ''}<small>staat in ${esc(where.join(', ') || 'het ontwerp')} · ${HEIGHTS[r.height]?.range || ''} · bloei ${bloomText(r)}${res.ok ? `${res.good?.filter((g) => g !== 'al gekozen in dit ontwerp').length ? ` · <span class="good">${esc(res.good.filter((g) => g !== 'al gekozen in dit ontwerp').join(', '))}</span>` : ''}${res.bad?.length ? ` · <em>${esc(res.bad.join(', '))}</em>` : ''}` : ` · <em>${esc(res.why)}</em>`}${link ? ` · ${link}` : ''}</small>`;
      t.querySelector('a.esvlink')?.addEventListener('click', (ev) => ev.stopPropagation());
      li.appendChild(t);
      li.addEventListener('click', () => {
        if (!res.ok && !confirm(`${r.label || r.code} past hier eigenlijk niet (${res.why}). Toch kiezen?`)) return;
        dlg.close();
        onPick(r);
      });
      list.appendChild(li);
    }
    dlg.showModal();
  }

  fillWish(id, pl) {
    const roles = this.ensure().roles;
    const { role, created } = roleForPlant(roles, pl);
    this.app.store.mutate((doc) => {
      if (created) doc.planting.roles.push(role);
      const it = this.app.store.findItem(id)?.item;
      if (it) it.planting = { mix: [{ role: role.id, w: 100 }] };
    }, 'wish-fill');
    const bed = this.app.store.findItem(this.app.store.findItem(id)?.item?.bedId)?.item;
    this.nextWish(bed, id, pl.nl);
  }

  /** Knoppen om door de wensvakjes te bladeren (in de volgorde van de lijst). */
  wishNavHtml(w, wishes) {
    if (wishes.length < 2) return '';
    const i = wishes.indexOf(w);
    return `<div class="row wnav"><button type="button" data-wact="prev" title="Vorig wensvakje">‹ Vorige</button><span>vakje ${i + 1} van ${wishes.length}</span><button type="button" class="primary" data-wact="next" title="Volgend wensvakje">Volgende ›</button></div>`;
  }

  /** Naar het vorige (dir -1) of volgende (dir 1) wensvakje; rondom. */
  stepWish(bed, fromId, dir) {
    const wishes = this.wishesOf(bed);
    if (!wishes.length) return;
    const i = wishes.findIndex((w) => w.id === fromId);
    const next = wishes[(i + dir + wishes.length) % wishes.length];
    this.selectWish(next.id);
  }

  nextWish(bed, fromId, chosen = null) {
    const wishes = this.wishesOf(bed);
    const i = wishes.findIndex((w) => w.id === fromId);
    const order = [...wishes.slice(i + 1), ...wishes.slice(0, Math.max(0, i))];
    const next = order.find((w) => !(w.planting?.mix || []).length) || (chosen ? null : order[0]);
    if (next) {
      this.selectWish(next.id);
      if (chosen) this.app.toast(`${chosen} gekozen. Nu vakje ${wishes.indexOf(next) + 1}: ${wishText(next.wish)}.`, 3000);
    } else {
      this.render();
      this.app.toast(chosen ? `${chosen} gekozen. Alle wensvakjes in dit vak hebben een plant. Bekijk de Plantenlijst.` : 'Er zijn geen andere vakjes.', 3500);
    }
  }

  /** Plant uit de database kiezen om als groepje of losse plant te zetten. */
  pickForPlacing() {
    this.openPicker({
      title: 'Kies een plant om te zetten',
      onPick: (pl) => {
        const roles = this.doc.planting?.roles || [];
        const { role, created } = roleForPlant(roles, pl);
        if (created) this.mutate((x) => { x.roles.push(role); });
        this.app.state.plantRole = role.id;
        if (this.app.state.plantMode !== 'plant') this.app.state.plantMode = 'groep';
        this.app.persistSettings();
        if (this.app.state.tool !== 'plant') this.app.setTool('plant'); else this.app.renderOptions();
        this.render();
      },
    });
  }

  /** Huidige stap van de route (1 schetsen, 2 invullen, 3 verfijnen). */
  step() {
    const s2 = Number(this.app.state.plantStep);
    return s2 >= 1 && s2 <= 3 ? s2 : 1;
  }

  /** Alle zichtbare plantvakken met hun oppervlak. */
  beds() {
    const out = [];
    for (const l of this.doc.layers) {
      if (!l.visible) continue;
      for (const it of l.items) if (isBed(it)) out.push({ item: it, area: Math.abs(polygonArea(shapePolygon(it))) });
    }
    return out;
  }

  /** Plantvak waarop het overzicht betrekking heeft (geselecteerd vak of het vak van een groep). */
  scopeBed() {
    // het geselecteerde vak (of het vak van een geselecteerde groep) …
    const sel = [...this.app.selection];
    if (sel.length === 1) {
      const it = this.app.store.findItem(sel[0])?.item;
      const bed = it && (isBed(it) ? it : isGroup(it) ? this.app.store.findItem(it.bedId)?.item : null);
      if (bed) { this.focusId = bed.id; return bed; }
    }
    // … anders het vak waar je mee bezig was (bijv. tijdens het leggen van groepjes), tot je 'Alle vakken' kiest
    const f = this.focusId && this.app.store.findItem(this.focusId)?.item;
    if (f && isBed(f)) return f;
    this.focusId = null;
    return null;
  }

  /** Kop: over welk plantvak gaat het paneel nu? */
  focusHtml(bed, beds) {
    if (!bed) return beds.length ? '<section class="focus none"><p class="hint">Alle plantvakken. Tik op een vak in de tekening of in de lijst om alleen dat vak te zien.</p></section>' : '';
    const bt = BED_TYPES[bed.btype];
    const area = Math.abs(polygonArea(shapePolygon(bed)));
    const plan = bedPlan(bed);
    const n = isVegBed(bed) ? new Set((bed.garden?.strips || []).flatMap((s) => (s?.crops || []).map((c) => c.role))).size : plan.mix.length;
    const groups = this.doc.layers.flatMap((l) => l.items).filter((i) => isGroup(i) && i.bedId === bed.id).length;
    return `<section class="focus"><i style="background:${bt ? bt.color : '#cdb9a4'}"></i><div><b>${esc(bed.name || 'Plantvak')}</b><small>${bt ? esc(bt.name) : 'type nog open'} · ${area < 10 ? area.toFixed(1).replace('.', ',') : Math.round(area)} m² · ${n ? `${n} soort${n > 1 ? 'en' : ''}` : 'nog leeg'}${groups ? ` · ${groups} groepje${groups > 1 ? 's' : ''}` : ''}${plan.grouped.length ? ` (${plan.grouped.map((id) => esc((this.doc.planting?.roles || []).find((r) => r.id === id)?.label || '')).join(', ')} in groepjes)` : ''}</small></div><button type="button" data-act="unfocus" title="Terug naar het overzicht van alle plantvakken">Alle vakken</button></section>`;
  }

  render() {
    this.ensure();
    // een wensvakje geselecteerd: meteen naar 'plant kiezen' voor dat vakje
    const selWish = this.selectedWish();
    if (selWish && selWish.id !== this.lastSelWish) {
      // in stap 2 pas je de wens aan; anders kies je er een plant voor
      if (this.step() !== 2) this.app.state.plantStep = 3;
      this.wishId = selWish.id;
    }
    this.lastSelWish = selWish?.id || null;
    const bed = this.scopeBed();
    const el = this.el;
    const beds = this.beds();
    const head = `<div class="panel-head">
        <h2>Plantvak</h2>
        <button class="tb" data-act="close" title="Sluiten">${icon('close')}</button>
      </div>`;
    if (!bed) {
      // zonder plantvak is er niets in te richten: kies een vak of teken er een
      el.innerHTML = `${head}
        <section class="step-intro"><p>Hier richt je <b>één plantvak</b> in: type, zon en grond, de planten, wensvakjes en groepjes. Kies een plantvak in de tekening of hieronder, of teken een nieuw vak.</p></section>
        <section>
          <h3>Kies een plantvak <small>${beds.length ? `${beds.length} in de tekening` : ''}</small></h3>
          <ul class="bedlist"></ul>
        </section>
        <section>
          <h3>Nieuw plantvak</h3>
          <div class="btypes">${Object.entries(BED_TYPES).map(([k, v]) => `<button type="button" data-btype="${k}" class="${(this.app.state.bedType || '') === k ? 'on' : ''}" title="${esc(v.name)}${v.examples ? ` (${esc(v.examples)})` : ''}"><i style="background:${v.color}"></i>${esc(v.label)}<small>${v.range}</small></button>`).join('')}</div>
          <div class="row add"><button type="button" class="primary" data-tool="vak">${icon('area', 16)} Plantvak tekenen</button></div>
          <p class="hint">Kies het type (hoe hoog wordt het ongeveer?) en teken het vak. De vorm kies je onderin: vrij, rechthoek, cirkel, boog, of <b>tik in ruimte</b>.</p>
        </section>
        <section><p class="hint">Instellingen voor het <b>hele ontwerp</b> (weergave van alle vakken, maand, kleurenschema, alle planten, plantenlijst) staan apart: <button type="button" class="link" data-act="garden">Beplanting ▸ Hele ontwerp</button>.</p></section>`;
      el.querySelector('[data-act="close"]').addEventListener('click', () => this.close());
      el.querySelector('[data-act="garden"]').addEventListener('click', () => this.app.gardenPanel.open());
      this.bindBedTypes(el, null);
      this.bindBedList(el, beds, null);
      return;
    }
    const yr = yearRound(this.doc, bed.id);
    const view = this.app.state.plantViews?.[bed.id] || this.app.state.plantView || 'planten';
    const low = yr.total ? yr.months.filter((m) => m.score < 0.3) : [];
    const step = this.step();
    const name = esc(bed.name || 'dit vak');
    const stepBtn = (n, t) => `<button type="button" data-step="${n}" class="${step === n ? 'on' : ''}"><b>${n}</b> ${t}</button>`;
    el.innerHTML = `${head}
      ${this.focusHtml(bed, beds)}
      <nav class="steps">${stepBtn(1, 'Vak')}${stepBtn(2, 'Wensen')}${stepBtn(3, 'Planten')}</nav>
      <section class="step-intro">${[
        '',
        `<p><b>Het vak.</b> Hoe hoog wordt ${name} ongeveer, en hoe staat het erbij: hoeveel zon, welke grond? Dat bepaalt welke planten er kunnen.</p>`,
        `<p><b>Wensen.</b> Teken in ${name} kleine <b>wensvakjes</b> (0,5–1,5 m²) met alleen wat je daar wilt: soort, hoogte, kleur, seizoen. Nog geen planten. Geen wensen? Sla deze stap over.</p>`,
        isVegBed(bed) ? `<p><b>Gewassen.</b> Zet per bed de gewassen naast elkaar. De app rekent de rijen en aantallen uit, let op goede en slechte buren en onthoudt per seizoen wat waar stond (wisselteelt).</p>` : `<p><b>Planten.</b> Kies per wensvakje een plant, de grote eerst. Daarna de <b>basis</b>: de planten die de rest van ${name} vullen.</p>`,
      ][step]}</section>
      ${step === 1 ? `<section class="bedsec">
        <h3>Type van ${name}</h3>
        <div class="btypes">${Object.entries(BED_TYPES).map(([k, v]) => `<button type="button" data-btype="${k}" class="${(bed.btype || '') === k ? 'on' : ''}" title="${esc(v.name)}${v.examples ? ` (${esc(v.examples)})` : ''}"><i style="background:${v.color}"></i>${esc(v.label)}<small>${v.range}</small></button>`).join('')}</div>
        <h3>Standplaats</h3>
        <label class="row">Zon
          <select data-k="bedlight">${[['', 'nog onbekend'], ...Object.entries(LIGHTS)].map(([k, n]) => `<option value="${k}" ${(bed.light || '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <button type="button" data-act="measure" title="Meet de zonuren in dit vak met de zonnestudie (gemiddeld per dag, april t/m september)">☀ Meet</button>
        </label>
        ${bed.sunHours != null ? `<p class="hint sunh">Zonnestudie: gemiddeld <b>${String(bed.sunHours).replace('.', ',')} uur</b> zon per dag (apr–sep).</p>` : ''}
        <label class="row">Vocht
          <select data-k="bedmoist">${[['', 'nog onbekend'], ...Object.entries(MOISTURES)].map(([k, n]) => `<option value="${k}" ${(bed.moisture || '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </label>
        <label class="row">Grondsoort
          <select data-k="bedsoiltype">${[['', 'nog onbekend'], ...Object.entries(SOIL_TYPES)].map(([k, n]) => `<option value="${k}" ${(bed.soilType || '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <select data-k="bedph" title="Zuurgraad">${[['', 'zuurgraad?'], ...Object.entries(PH)].map(([k, n]) => `<option value="${k}" ${(bed.ph || '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </label>
        <label class="row">Ligging
          <select data-k="bedexposure">${[['', 'nog onbekend'], ...Object.entries(EXPOSURE)].map(([k, n]) => `<option value="${k}" ${(bed.exposure || '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </label>
        <label class="check"><input type="checkbox" data-k="bedwarm" ${bed.warmWall ? 'checked' : ''}> Tegen een warme muur (zuid of west): meer kans voor minder winterharde planten</label>
        <p class="hint">Grondsoort, zuurgraad en ligging houden planten tegen die er niet willen groeien, zoals zuurminnaars op kalk of windgevoelige planten op een winderige plek.</p>
        <h3>Eisen voor alle planten in ${name}</h3>
        <div class="chips reqs">${REQUIREMENTS.map((k) => `<button type="button" class="chip${(bed.require || []).includes(k) ? ' on' : ''}" data-req="${k}" title="${esc(TRAITS[k].hint)}">${esc(TRAITS[k].name)}</button>`).join('')}</div>
        <p class="hint">Bijvoorbeeld alleen eetbare planten in een moestuinvak, of alleen klimplanten langs een hek. Deze eisen gelden bij kiezen, samenstellen en de wensvakjes; afwijken kan per keer in de plantkeuze.</p>
        <div class="row add"><button type="button" data-tool="vak">${icon('area', 16)} Nog een plantvak tekenen</button></div>
      </section>` : ''}
      ${step === 2 ? this.wishDrawHtml(bed) : ''}
      ${step === 3 && isVegBed(bed) ? this.gardenHtml(bed, name) : ''}
      ${step === 3 && !isVegBed(bed) ? `${this.wishPickHtml(bed)}
      <section class="bedsec">
        <h3>Basis van ${name}</h3>
        <p class="hint">De planten die de rest van het vak vullen (tussen de wensvakjes), als mengsel.</p>
        <ul class="roles mixlist"></ul>
        <div class="row add">
          <button type="button" class="primary" data-act="compose" title="Laat de app planten kiezen die passen bij hoogte, zon, grond en kleurenschema, met bloei door het jaar en afwisseling in vorm">Stel een basis samen</button>
          <button type="button" data-act="addplant" title="Kies een plant uit de plantendatabase; hij komt in de basis van dit vak">+ Plant toevoegen</button>
          <button type="button" data-act="chosen" title="Alle planten die al in het ontwerp staan, de best passende bovenaan">Al gekozen planten</button>
          <button type="button" data-act="combos" title="Erkende beplantingsschema's uit tuinbladen en van ontwerpers, geschaald naar dit vak en aangepast aan de plek">Voorbeeldschema's</button>
        </div>
        <div class="proposal" hidden></div>
      </section>
      <details class="refine-more" ${this.app.state.refineOpen ? 'open' : ''}><summary>Groepjes en losse planten</summary>${this.refineHtml(bed)}</details>
      <section class="elev">
        <h3>Vooraanzicht van ${name}</h3>
        <canvas class="elevation" width="640" height="300"></canvas>
        <div class="row"><span class="seg">${[[null, 'Bloei'], [2, 'Feb'], [5, 'Mei'], [8, 'Aug'], [11, 'Nov']].map(([m, n]) => `<button type="button" data-elm="${m ?? ''}" class="${(this.elevMonth ?? null) === m ? 'on' : ''}">${n}</button>`).join('')}</span><button type="button" data-act="elevflip" title="Bekijk het vak van de andere kant">⇄ Andere kant</button></div>
      </section>
      <section class="control">
        <h3>Controle van ${name} <small>4 momenten, groene soep, structuur, functies</small></h3>
        <ul class="checks bedchecks"></ul>
      </section>` : ''}
      <section>
        <h3>Weergave van ${name}</h3>
        <div class="seg" title="Hoe dit plantvak in de tekening staat">
          <button type="button" data-view="planten" class="${view === 'planten' ? 'on' : ''}" title="Impressie: de planten zoals ze er uitzien">Impressie</button>
          <button type="button" data-view="symbolen" class="${view === 'symbolen' ? 'on' : ''}" title="Plansymbolen: technisch beplantingsplan met codes">Symbolen</button>
          <button type="button" data-view="groepen" class="${view === 'groepen' ? 'on' : ''}" title="Groepen: vlakken per mix, met aantallen">Groepen</button>
        </div>
      </section>
      <section>
        <h3>${name} door het jaar</h3>
        <div class="year"></div>
        <div class="advice">${!yr.total ? '<p>Nog geen planten in dit vak.</p>' : low.length ? `<p>Weinig te zien in <b>${low.map((m) => MONTHS[m.m - 1]).join(', ')}</b>.${low.some((m) => m.m <= 3 || m.m >= 11) ? ' Denk aan wintergroen, planten met een mooi silhouet of zaaddozen, of vroege bloeiers.' : ' Voeg een plant toe die dan bloeit.'}</p>` : '<p>Het hele jaar iets te zien.</p>'}</div>
      </section>
      ${step === 3 && !isVegBed(bed) ? this.edibleHtml(bed) : ''}
      <div class="row add plist"><button type="button" data-act="plantlist" title="Planten van dit vak met aantallen, standplaats, bloei, leverancier en prijs; als PDF of voor Excel">Plantenlijst van ${name}</button></div>
      ${step < 3 ? `<div class="row next"><button type="button" class="primary" data-step="${step + 1}">Verder: ${step === 1 ? '2 Invullen' : '3 Verfijnen'} ›</button></div>` : ''}`;

    yearBars($('.year', el), yr, this.month, null);
    const ec = $('canvas.elevation', el);
    if (ec) {
      drawElevation(ec, this.doc, bed, { month: this.elevMonth ?? null, back: !!this.elevBack });
      for (const b of el.querySelectorAll('[data-elm]')) b.addEventListener('click', () => { this.elevMonth = b.dataset.elm ? Number(b.dataset.elm) : null; this.render(); });
      el.querySelector('[data-act="elevflip"]').addEventListener('click', () => { this.elevBack = !this.elevBack; this.render(); });
    }
    const bc = $('.bedchecks', el);
    if (bc) {
      // standplaats en type (per plant in het vak) en de controles van het hele vak in één lijst
      const roles = this.ensure().roles;
      const byId = Object.fromEntries(roles.map((r) => [r.id, r]));
      const all = new Map();
      for (const m of bedPlan(bed).mix) all.set(m.role, m.w);
      for (const l of this.doc.layers) for (const g of l.items) if (isGroup(g) && g.bedId === bed.id) for (const m of g.planting?.mix || []) if (!all.has(m.role)) all.set(m.role, m.w);
      const base = checkPlanting([...all].map(([id, w]) => ({ role: byId[id], w })), this.bedCtx(bed)).filter((c) => ['hoogte', 'zon', 'grond', 'plek', 'vormen', 'kleur'].includes(c.key));
      const list = all.size ? [...base, ...bedChecks(this.doc, bed)] : [];
      if (list.length) this.fillChecks(bc, list); else bc.innerHTML = '<li class="open">Nog geen planten in dit vak.</li>';
    }
    this.renderBed(el, bed, step);
    if (step === 3 && isVegBed(bed)) this.bindGarden(el, bed);
    if (step === 3 && !isVegBed(bed)) this.bindEdible(el, bed);

    // gebeurtenissen
    el.querySelector('[data-act="close"]').addEventListener('click', () => this.close());
    el.querySelector('[data-act="unfocus"]')?.addEventListener('click', () => { this.focusId = null; this.app.setSelection(new Set()); this.render(); });
    for (const b of el.querySelectorAll('[data-step]')) b.addEventListener('click', () => { this.app.state.plantStep = Number(b.dataset.step); this.app.persistSettings(); this.render(); });
    this.bindBedTypes(el, bed);
    el.querySelector('[data-act="plantlist"]')?.addEventListener('click', () => this.app.openPlantList(bed.id));
    el.querySelector('.refine-more')?.addEventListener('toggle', (e) => { this.app.state.refineOpen = e.target.open; this.app.persistSettings(); });
    this.bindWish(el, bed);
    el.querySelector('[data-plan="suggest"]')?.addEventListener('click', () => this.app.planAction('suggest'));
    el.querySelector('[data-plan="cleargroups"]')?.addEventListener('click', () => this.app.planAction('cleargroups'));
    const place = (mode) => {
      this.app.state.plantMode = mode;
      this.app.persistSettings();
      if (this.app.state.tool !== 'plant') this.app.setTool('plant'); else this.app.renderOptions();
      this.render();
      this.app.requestRender();
    };
    for (const b of el.querySelectorAll('[data-g3role]')) b.addEventListener('click', () => { this.app.state.plantRole = b.dataset.g3role; place(this.app.state.plantMode === 'plant' ? 'plant' : 'groep'); });
    for (const b of el.querySelectorAll('[data-g3n]')) b.addEventListener('click', () => {
      const n = Number(b.dataset.g3n);
      if (n === 1) place('plant'); else { this.app.state.groupCount = n; place('groep'); }
    });
    el.querySelector('[data-g3act="pick"]')?.addEventListener('click', () => this.pickForPlacing());
    for (const sp of el.querySelectorAll('[data-sym]')) { const r = (this.doc.planting?.roles || []).find((q) => q.id === sp.dataset.sym); if (r) sp.appendChild(this.symbol(r, 22)); }
    for (const b of el.querySelectorAll('[data-view]')) {
      b.addEventListener('click', () => {
        // alleen dit vak; de weergave van alle vakken staat onder Hele ontwerp
        this.app.state.plantViews = { ...(this.app.state.plantViews || {}), [bed.id]: b.dataset.view };
        this.app.persistSettings();
        this.app.baseDirty = true;
        this.app.requestRender();
        this.render();
      });
    }
  }

  /** Typeknoppen (stap 1) en 'Plantvak tekenen'. Met een vak: het type van dat vak; zonder: voor nieuwe vakken. */
  bindBedTypes(el, bed) {
    for (const b of el.querySelectorAll('[data-btype]')) {
      b.addEventListener('click', () => {
        this.app.state.bedType = b.dataset.btype;
        this.app.persistSettings();
        if (bed) this.app.store.mutate(() => { bed.btype = b.dataset.btype; }, 'bedtype');
        this.render();
      });
    }
    for (const b of el.querySelectorAll('[data-tool]')) {
      b.addEventListener('click', () => {
        this.app.state.plantMode = b.dataset.tool;
        this.app.persistSettings();
        if (this.app.state.tool !== 'plant') this.app.setTool('plant'); else this.app.renderOptions();
        this.app.toast('Teken een plantvak in de tekening (vorm kiezen onderin).', 3000);
      });
    }
  }

  /** Lijst met plantvakken om er een te kiezen. */
  bindBedList(el, beds, bed) {
    const bl = $('.bedlist', el);
    if (!bl) return;
    if (!beds.length) bl.innerHTML = '<li class="hint">Nog geen plantvakken. Kies een type en teken een vak.</li>';
    for (const { item: b2, area } of beds) {
      const li = document.createElement('li');
      li.className = 'bedrow' + (bed && bed.id === b2.id ? ' active' : '');
      const bt = BED_TYPES[b2.btype];
      const n = (b2.planting?.mix || []).length;
      li.innerHTML = `<i style="background:${bt ? bt.color : '#cdb9a4'}"></i><span><b>${esc(b2.name || 'Plantvak')}</b><small>${bt ? esc(bt.name) : 'type nog open'} · ${area < 10 ? area.toFixed(1).replace('.', ',') : Math.round(area)} m² · ${n ? `${n} soort${n > 1 ? 'en' : ''}` : 'nog leeg'}</small></span>`;
      li.addEventListener('click', () => {
        if (this.app.state.tool !== 'lasso') this.app.setTool('lasso');
        this.app.setSelection(new Set([b2.id]));
        if (this.el.hidden) this.open(); else this.render();
      });
      bl.appendChild(li);
    }
  }

  mutate(fn) {
    this.app.store.mutate(() => fn(this.ensure()), 'planting');
  }

  /** Kleurcirkel: kleuren van de gekozen maand (of de bloeikleuren) op tint, met het schema als vlak. */
  drawWheel(c, p, areas) {
    const g = c.getContext('2d');
    const W = c.width, cx = W / 2, cy = W / 2, R = W * 0.4;
    g.clearRect(0, 0, W, W);
    // ring met alle tinten
    for (let a = 0; a < 360; a += 3) {
      g.beginPath();
      g.strokeStyle = `hsl(${a}, 60%, 60%)`;
      g.lineWidth = 10;
      g.arc(cx, cy, R + 14, ((a - 90) * Math.PI) / 180, ((a - 87) * Math.PI) / 180);
      g.stroke();
    }
    // schemavlakken
    if (p.scheme.type !== 'vrij') {
      g.fillStyle = 'rgba(47, 93, 58, 0.10)';
      for (const col of schemePalette(p.scheme)) {
        const [h, s] = hexToHsl(col);
        if (s < 0.18) continue;
        g.beginPath();
        g.moveTo(cx, cy);
        g.arc(cx, cy, R + 6, ((h - 22 - 90) * Math.PI) / 180, ((h + 22 - 90) * Math.PI) / 180);
        g.closePath();
        g.fill();
      }
    }
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    // stippen per bouwsteen
    const max = Math.max(1e-6, ...Object.values(areas));
    for (const r of p.roles) {
      const st = this.month ? monthState(r, this.month) : { color: r.color, kind: 'bloei' };
      if (!st.color) continue;
      const [h, s, l] = hexToHsl(st.color);
      const rad = s < 0.18 || l > 0.9 ? R * 0.12 : R * (0.25 + 0.75 * Math.min(1, s));
      const x = cx + Math.cos(((h - 90) * Math.PI) / 180) * rad, y = cy + Math.sin(((h - 90) * Math.PI) / 180) * rad;
      const size = 6 + 16 * Math.sqrt((areas[r.id] || 0) / max);
      g.beginPath();
      g.arc(x, y, size, 0, Math.PI * 2);
      g.fillStyle = st.color;
      g.fill();
      // het kleurenschema gaat over bloeikleuren; blad, herfst en silhouet tellen niet mee
      const off = st.kind === 'bloei' && !inScheme(st.color, p.scheme);
      g.lineWidth = off ? 3 : 1.5;
      g.strokeStyle = off ? '#c0392b' : 'rgba(0,0,0,0.35)';
      g.stroke();
      g.fillStyle = l > 0.6 ? '#222' : '#fff';
      g.font = '600 13px system-ui, -apple-system, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(r.code, x, y + 1);
    }
  }

  // ---------------------------------------------------------------- dit vak

  /** Het geselecteerde plantvak: type, inhoud (mix) met aandelen, plant toevoegen en combinaties. */
  renderBed(el, bed) {
    this.bindBedConditions(el, bed);
    if (!$('.mixlist', el)) return;
    const roles = this.ensure().roles;
    const byId = Object.fromEntries(roles.map((r) => [r.id, r]));
    const mix = bed.planting?.mix || [];
    const tot = mix.reduce((a, m) => a + (Number(m.w) || 0), 0) || 1;
    const ul = $('.mixlist', el);
    if (!mix.length) ul.innerHTML = `<li class="hint">Nog leeg. ${bed.btype ? `Kies een plant of een combinatie die past bij <b>${BED_TYPES[bed.btype].name.toLowerCase()}</b>.` : 'Kies eerst een type (hoe hoog wordt het?), dan een plant of combinatie.'}</li>`;
    for (const m of mix) {
      const r = byId[m.role];
      if (!r) continue;
      const fits = fitsBedType(r.height, bed.btype, r.kind);
      const li = document.createElement('li');
      li.className = 'role' + (fits ? '' : ' unfit');
      li.appendChild(this.thumb(r, 34, this.month));
      const txt = document.createElement('div');
      txt.className = 'rtxt';
      txt.innerHTML = `<b>${esc(r.code)}</b> ${esc(describeRole(r))}<small>${ROLES[r.role].name} · ${HEIGHTS[r.height]?.range || ''} · bloei ${bloomText(r)}${fits ? '' : ` · <em>past niet bij ${esc(BED_TYPES[bed.btype].label.toLowerCase())}</em>`}${roleEsveldLinkHtml(r) ? ` · ${roleEsveldLinkHtml(r)}` : ''}</small>`;
      li.appendChild(txt);
      const w = document.createElement('input');
      w.type = 'number'; w.min = '0'; w.max = '100'; w.step = '5'; w.value = String(Math.round(((Number(m.w) || 0) / tot) * 100));
      w.title = 'Aandeel in dit vak (%)'; w.className = 'share';
      w.addEventListener('click', (e) => e.stopPropagation());
      w.addEventListener('change', () => this.app.store.mutate(() => {
        const mm = bed.planting.mix.find((x) => x.role === m.role);
        if (mm) mm.w = Math.max(0, Number(w.value) || 0);
      }, 'mix'));
      li.appendChild(w);
      const pct = document.createElement('span'); pct.className = 'u'; pct.textContent = '%'; li.appendChild(pct);
      const ed = document.createElement('button');
      ed.type = 'button'; ed.title = 'Plant bewerken (kleur, bloei, blad …)'; ed.innerHTML = icon('pen', 16);
      ed.addEventListener('click', (e) => { e.stopPropagation(); this.editRole(r.id); });
      li.appendChild(ed);
      const del = document.createElement('button');
      del.type = 'button'; del.title = 'Uit dit vak halen'; del.innerHTML = icon('trash', 16);
      del.addEventListener('click', (e) => { e.stopPropagation(); this.app.store.mutate(() => { bed.planting.mix = bed.planting.mix.filter((x) => x.role !== m.role); }, 'mix'); });
      li.appendChild(del);
      ul.appendChild(li);
    }
    // de controle staat onderaan in stap 3 (alle planten van het vak samen)
    el.querySelector('[data-act="compose"]').addEventListener('click', () => this.showProposal(el, bed, 1));
    el.querySelector('[data-act="addplant"]').addEventListener('click', () => this.openPicker({
      title: `Plant toevoegen aan ${bed.name ? bed.name : 'dit vak'}`,
      btype: bed.btype,
      light: bed.light,
      moisture: bed.moisture,
      traits: bed.require || [],
      site: bed,
      prefer: this.usedPlantIds(),
      onPick: (pl) => this.addPlantToBed(bed, pl),
    }));
    el.querySelector('[data-act="chosen"]')?.addEventListener('click', () => this.openChosen({
      title: `Al gekozen planten voor de basis van ${bed.name || 'dit vak'}`,
      rank: (p) => this.basisScore(p, bed),
      onPick: (r) => this.app.store.mutate(() => {
        bed.planting = bed.planting || { mix: [] };
        if (!bed.planting.mix.some((m) => m.role === r.id)) bed.planting.mix.push({ role: r.id, w: ROLES[r.role]?.weight || 30 });
      }, 'mix'),
    }));
    el.querySelector('[data-act="combos"]').addEventListener('click', () => this.openBorders(bed));
  }

  /** Type, zon en grond van het vak (stap 1). */
  bindBedConditions(el, bed) {
    for (const b of el.querySelectorAll('[data-req]')) {
      b.addEventListener('click', () => this.app.store.mutate(() => {
        const k = b.dataset.req, cur = bed.require || [];
        bed.require = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
        if (!bed.require.length) delete bed.require;
      }, 'bed-require'));
    }
    el.querySelector('[data-k="bedtype"]')?.addEventListener('change', (e) => this.app.store.mutate(() => {
      if (e.target.value) bed.btype = e.target.value; else delete bed.btype;
    }, 'bedtype'));
    el.querySelector('[data-k="bedlight"]')?.addEventListener('change', (e) => this.app.store.mutate(() => {
      if (e.target.value) bed.light = e.target.value; else delete bed.light;
      delete bed.sunHours;
    }, 'bedlight'));
    el.querySelector('[data-k="bedmoist"]')?.addEventListener('change', (e) => this.app.store.mutate(() => {
      if (e.target.value) bed.moisture = e.target.value; else delete bed.moisture;
    }, 'bedmoist'));
    el.querySelector('[data-act="measure"]')?.addEventListener('click', () => this.measureSun(bed));
    const setSite = (k, v) => this.app.store.mutate(() => { if (v) bed[k] = v; else delete bed[k]; }, 'bed-site');
    el.querySelector('[data-k="bedsoiltype"]')?.addEventListener('change', (e) => setSite('soilType', e.target.value));
    el.querySelector('[data-k="bedph"]')?.addEventListener('change', (e) => setSite('ph', e.target.value));
    el.querySelector('[data-k="bedexposure"]')?.addEventListener('change', (e) => setSite('exposure', e.target.value));
    el.querySelector('[data-k="bedwarm"]')?.addEventListener('change', (e) => setSite('warmWall', e.target.checked));
  }

  /** Omstandigheden van een vak voor samenstellen en controleren. */
  bedCtx(bed) {
    return { btype: bed.btype || null, light: bed.light || null, moisture: bed.moisture || null, scheme: bedScheme(bed, this.doc), source: this.app.plantSource(), require: bed.require || [], site: bed };
  }

  fillChecks(ul, checks) {
    ul.innerHTML = checks.map((c) => `<li class="${c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'open'}" title="${esc(c.text)}"><b>${c.ok === true ? '✓' : c.ok === false ? '✗' : '?'} ${esc(c.label)}</b> <span>${esc(c.text)}</span></li>`).join('');
  }

  /** Zonuren in een vak uit de zonnestudie: gemiddeld per dag, april t/m september, binnen de omtrek van het vak. */
  async measureSun(bed) {
    const poly = shapePolygon(bed);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of poly) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    const pad = 0.2;
    const box = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    const sun = this.app.sun;
    const { lat, lon } = sun.geo();
    const y = new Date().getFullYear();
    const dates = [4, 5, 6, 7, 8, 9].map((m) => `${y}-${String(m).padStart(2, '0')}-21`);
    this.app.toast('Zonuren meten…', 1500);
    // schaduw van alles met een hoogte: huis, schuur, schuttingen, hagen en bomen
    const casters = collectCasters(this.doc);
    const res = await computeSunHours({ casters, box, dates, lat, lon, northRot: sun.northRot(), maxCells: 60, stepMin: 20 });
    if (!res) return;
    let sum = 0, n = 0;
    const { cols, rows } = res;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const px = box.minX + ((i + 0.5) / cols) * (box.maxX - box.minX), py = box.minY + ((j + 0.5) / rows) * (box.maxY - box.minY);
        if (!pointInPolygon([px, py], poly)) continue;
        sum += res.hours[j * cols + i]; n++;
      }
    }
    if (!n) return;
    const hours = Math.round((sum / n) * 10) / 10;
    const light = lightFromHours(hours);
    this.app.store.mutate(() => { bed.sunHours = hours; bed.light = light; }, 'bedlight');
    const geoNote = this.doc.geo && Number.isFinite(this.doc.geo.lat) ? '' : ' (zonder kaart: gerekend voor het midden van Nederland, noorden boven)';
    this.app.toast(`Gemiddeld ${String(hours).replace('.', ',')} uur zon per dag van april t/m september: ${LIGHTS[light].split(' (')[0].toLowerCase()}${geoNote}.`, 5000);
  }

  /** Voorstel van de samensteller tonen, met checklist; gebruiken of een nieuw voorstel. */
  showProposal(el, bed, seed) {
    const box = $('.proposal', el);
    const ctx = this.bedCtx(bed);
    const keep = box.querySelector('[data-k="keep"]')?.checked ? (bed.planting?.mix || []).map((m) => this.ensure().roles.find((r) => r.id === m.role)?.plant).filter(Boolean) : [];
    const { items, pool } = compose(ctx, seed, keep);
    box.hidden = false;
    const missing = [!ctx.btype && 'het type', !ctx.light && 'de zon', !ctx.moisture && 'de grond'].filter(Boolean);
    const entries = items.map(([id, role, w]) => ({ role: { ...roleFromPlant(plantById(id)), role, code: '' }, w }));
    box.innerHTML = `
      <h4>Voorstel ${seed} <small>gekozen uit ${pool} passende planten</small></h4>
      ${missing.length ? `<p class="hint">Tip: vul ook ${missing.join(' en ')} van het vak in, dan past het voorstel beter.</p>` : ''}
      <ul class="roles prop"></ul>
      <ul class="checks"></ul>
      <label class="check"><input type="checkbox" data-k="keep" ${keep.length ? 'checked' : ''}> Houd de planten die al in het vak staan</label>
      <div class="row add">
        <button type="button" class="primary" data-act="use">Gebruik dit voorstel</button>
        <button type="button" data-act="again">Nog een voorstel</button>
      </div>`;
    const ul = $('.prop', box);
    if (!items.length) ul.innerHTML = '<li class="hint">Geen planten gevonden die aan alle eisen voldoen. Kies een ander kleurenschema of andere grond.</li>';
    for (const [id, role, w] of items) {
      const pl = plantById(id);
      const li = document.createElement('li');
      li.className = 'role';
      li.appendChild(this.thumb(pl, 30));
      const t = document.createElement('div');
      t.className = 'rtxt';
      t.innerHTML = `<b>${esc(pl.nl)}</b> <small>${ROLES[role].name} · ${w}% · ${pl.h} cm · bloei ${bloomText(pl)}</small>`;
      li.appendChild(t);
      ul.appendChild(li);
    }
    this.fillChecks($('.checks', box), checkPlanting(entries, ctx));
    box.querySelector('[data-act="again"]').addEventListener('click', () => this.showProposal(el, bed, seed + 1));
    box.querySelector('[data-k="keep"]').addEventListener('change', () => this.showProposal(el, bed, seed));
    box.querySelector('[data-act="use"]').addEventListener('click', () => {
      this.ensure();
      this.app.store.mutate((doc) => {
        const mix = [];
        for (const [id, role, w] of items) {
          const { role: r, created } = roleForPlant(doc.planting.roles, plantById(id), role);
          if (created) doc.planting.roles.push(r);
          mix.push({ role: r.id, w });
        }
        bed.planting = { ...(bed.planting || {}), mix };
      }, 'compose');
      this.app.toast('Voorstel in het vak gezet. Pas aandelen aan, of verfijn in stap 3 met groepen.', 3500);
    });
  }

  /** Plant uit de database in een vak zetten (als bouwsteen; bestaat die al, dan die). */
  addPlantToBed(bed, pl) {
    const roles = this.ensure().roles;
    const { role, created } = roleForPlant(roles, pl);
    this.app.store.mutate((doc) => {
      if (created) doc.planting.roles.push(role);
      bed.planting = bed.planting || { mix: [] };
      if (!bed.planting.mix.some((m) => m.role === role.id)) bed.planting.mix.push({ role: role.id, w: ROLES[role.role].weight });
    }, 'mix');
    if (!fitsBedType(role.height, bed.btype, role.kind)) this.app.toast(`${pl.nl} past eigenlijk niet bij ${BED_TYPES[bed.btype].name.toLowerCase()} (${HEIGHTS[role.height].range}).`, 3500);
  }

  /** Een vak vullen met een kant-en-klare combinatie. */
  applyCombo(bed, combo, swaps = []) {
    if ((bed.planting?.mix || []).length && !confirm(`"${combo.name}" vervangt wat er nu in dit vak staat. Doorgaan?`)) return;
    this.ensure();
    let wishFilled = 0, wishLeft = 0;
    this.app.store.mutate((doc) => {
      const mix = [];
      for (const [id, roleName, w] of combo.items) {
        const pl = plantById(id);
        if (!pl) continue;
        const { role, created } = roleForPlant(doc.planting.roles, pl, roleName);
        if (created) doc.planting.roles.push(role);
        mix.push({ role: role.id, w });
      }
      bed.planting = { ...(bed.planting || {}), mix };
      if (!bed.btype && combo.btype) bed.btype = combo.btype;
      // lege wensvakjes: de best passende plant uit het schema (laag, hoogte, kleur, seizoen), grote eerst;
      // liefst elk vakje een andere plant
      const ctx = this.wishCtx(bed);
      const wishes = doc.layers.flatMap((l) => l.items).filter((g) => isGroup(g) && g.bedId === bed.id && g.wish && !(g.planting?.mix || []).length);
      const plants = combo.items.map(([id]) => plantById(id)).filter(Boolean);
      const usedHere = new Map();
      for (const g of wishOrder(wishes)) {
        let best = null;
        for (const pl of plants) {
          const r = wishScore(pl, g.wish, ctx);
          if (!r.ok) continue;
          const sc = r.score - (usedHere.get(pl.id) || 0) * 2.5;
          if (!best || sc > best.sc) best = { pl, sc };
        }
        if (!best) { wishLeft++; continue; }
        const { role, created } = roleForPlant(doc.planting.roles, best.pl);
        if (created) doc.planting.roles.push(role);
        g.planting = { mix: [{ role: role.id, w: 100 }] };
        usedHere.set(best.pl.id, (usedHere.get(best.pl.id) || 0) + 1);
        wishFilled++;
      }
    }, 'combo');
    this.app.toast(`Vak gevuld met "${combo.name}"${wishFilled ? `; ${wishFilled} wensvakje${wishFilled > 1 ? 's' : ''} met een passende plant uit het schema` : ''}${wishLeft ? `; ${wishLeft} wensvakje${wishLeft > 1 ? 's' : ''} zonder passende plant (kies die zelf)` : ''}${swaps.length ? `. Aangepast aan dit vak: ${swaps.map(([x, y]) => `${x} → ${y}`).join(', ')}` : ''}.`, 6000);
  }

  /**
   * Bibliotheek met voorbeeldschema's: erkende beplantingen, geschaald naar de maat van dit vak en aangepast
   * aan zon, grond, ligging en winterhardheid; het best passende bovenaan.
   */
  openBorders(bed) {
    let dlg = document.getElementById('dlg-borders');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlg-borders'; document.body.appendChild(dlg); }
    const area = Math.abs(polygonArea(shapePolygon(bed)));
    const ctx = { ...this.bedCtx(bed), area, btype: bed.btype || null };
    const all = rankBorders(ctx);
    let allEdible = null;
    const how = { exact: '', cultivar: '', soort: 'andere cultivar', geslacht: 'vervangen' };
    const sources = [...new Set(all.map((x) => x.border.source.split(',')[0]))];
    const areaTxt = area < 10 ? area.toFixed(1).replace('.', ',') : Math.round(area);
    dlg.innerHTML = `
      <form method="dialog" class="dlg wide picker borders">
        <header><h2>Voorbeeldschema's voor ${esc(bed.name || 'dit vak')}</h2><button class="x" value="close">${icon('close')}</button></header>
        <p class="hint">Erkende beplantingen van ${esc(sources.filter((x) => x !== 'Tuinontwerp-app').slice(0, 6).join(', '))}. Elk schema is geschaald naar dit vak (${areaTxt} m²): kleiner vak, minder soorten. Wat hier niet past (zon, grond, ligging, winterhardheid) of niet te koop is${ESVELD.loaded ? ' bij Esveld' : ''}, is vervangen door een plant die erop lijkt. Het best passende staat bovenaan.</p>
        <div class="searchrow"><input type="search" data-f="bq" placeholder="Zoek op naam, kleur, plant of bron"><select data-f="blight"><option value="">Alle standplaatsen</option><option value="fit" selected>Past bij dit vak</option></select><select data-f="bedible"><option value="">Alle schema's</option><option value="eetbaar" ${bed.require?.includes('eetbaar') ? 'selected' : ''}>Eetbare schema's</option></select></div>
        <ul class="borderlist"></ul>
        <footer><span class="spacer"></span><button value="close">Annuleren</button></footer>
      </form>`;
    const ul = $('.borderlist', dlg);
    const draw = () => {
      const q = $('[data-f="bq"]', dlg).value.trim().toLowerCase();
      const onlyFit = $('[data-f="blight"]', dlg).value === 'fit';
      ul.innerHTML = '';
      const onlyEdible = $('[data-f="bedible"]', dlg).value === 'eetbaar';
      if (onlyEdible && !allEdible) allEdible = rankBorders({ ...ctx, edible: true }).filter((x) => x.border.edible);
      const list = (onlyEdible ? allEdible : all).filter((x) => (!onlyFit || x.score >= 4) && (!q || `${x.border.name} ${x.border.source} ${x.border.colours || ''} ${x.rows.map((r) => `${r.name} ${r.final?.nl || ''}`).join(' ')}`.toLowerCase().includes(q)));
      if (!list.length) ul.innerHTML = `<li class="hint">Geen schema's gevonden${onlyFit ? '. Kies "Alle standplaatsen" om ook minder passende te zien.' : '.'}</li>`;
      for (const x of list) {
        const b = x.border;
        const li = document.createElement('li');
        li.className = 'border' + (x.score < 4 ? ' unfit' : '');
        const thumbs = document.createElement('span'); thumbs.className = 'thumbs';
        for (const [id] of x.items.slice(0, 6)) { const pl = plantById(id); if (pl) thumbs.appendChild(this.thumb(pl, 26)); }
        const nb = x.rows.filter((r) => r.role === 'bol' && r.final).length;
        const tags = [b.light && LIGHTS[b.light]?.split(' (')[0], b.soil && b.soil !== 'normaal' ? `${b.soil}e grond` : '', b.colours].filter(Boolean);
        const t = document.createElement('div');
        t.className = 'btxt';
        t.innerHTML = `<b>${esc(b.name)}</b><small class="src">${b.url ? `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.source)} ↗</a>` : esc(b.source)}${tags.length ? ` · ${esc(tags.join(' · '))}` : ''}</small>
          <small>Voor dit vak: <b>${x.items.length - nb} soort${x.items.length - nb === 1 ? '' : 'en'}</b>${nb ? ` + ${nb} bol${nb > 1 ? 'len' : ''}` : ''}${x.dropped.length ? ` (${x.dropped.length} weggelaten voor deze maat)` : ''}${ESVELD.loaded ? ` · bij Esveld: ${x.atEsveld} van ${x.items.length}` : ''}${x.notes.length ? ` · <em>${esc(x.notes.join(', '))}</em>` : ''}</small>
          ${x.swaps.length ? `<small class="swap">Aangepast: ${x.swaps.map(([a, c, why]) => `${esc(a)} → ${esc(c)} <span>(${esc(why)})</span>`).join('; ')}</small>` : ''}
          <details><summary>Planten${b.rules?.length ? ' en tips van de bron' : ''}</summary><ul class="brows">${x.rows.filter((r) => r.final).map((r) => `<li><span class="brole">${esc(BORDER_ROLES[r.role].name)}</span> ${esc(r.final.nl)} <i>${esc(r.final.lat || '')}</i>${how[r.how] && r.final === r.p ? ` <small>(${how[r.how]})</small>` : ''}${esveldLinkHtml(r.final) ? ` ${esveldLinkHtml(r.final)}` : ''}</li>`).join('')}</ul>${b.rules?.length ? `<ul class="brules">${b.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</details>`;
        const use = document.createElement('button');
        use.type = 'button'; use.className = 'useborder primary'; use.textContent = 'Gebruik';
        use.addEventListener('click', () => { dlg.close(); this.applyCombo(bed, { name: b.name, items: x.items, btype: b.btype }, x.swaps); });
        li.append(thumbs, t, use);
        ul.appendChild(li);
      }
    };
    $('[data-f="bq"]', dlg).addEventListener('input', draw);
    $('[data-f="blight"]', dlg).addEventListener('change', draw);
    $('[data-f="bedible"]', dlg).addEventListener('change', draw);
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); });
    draw();
    dlg.showModal();
  }

  // ---------------------------------------------------------------- plant kiezen

  /** Venster met de plantendatabase: zoeken en filteren, met wat past bij het vak bovenaan. */
  openPicker({ title, btype = null, light = null, moisture = null, height = '', color = '', traits = [], site = null, prefer = null, types = null, typesName = '', source = null, onPick }) {
    let dlg = document.getElementById('dlg-plants');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlg-plants'; document.body.appendChild(dlg); }
    const opt = (o, cur, empty) => `<option value="">${empty}</option>` + Object.entries(o).map(([k, v]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${v}</option>`).join('');
    const f = { q: '', type: '', height: height || '', light: light || '', soil: moisture || '', color: color || '', month: '', native: false, bees: false, evergreen: false, onlyFit: !!btype, btype, source: source || (btype === 'moestuin' ? 'groente' : this.app.plantSource() || ''), agm: false, traits: [...traits], prefer: prefer || this.usedPlantIds(), types: types ? [...types] : null };
    // een precieze kleur (uit een kleurencombinatie) zoeken als kleurnaam
    if (/^#[0-9a-f]{6}$/i.test(f.color)) f.color = colorFamily(f.color) || '';
    const esvOn = ESVELD.loaded;
    dlg.innerHTML = `
      <form method="dialog" class="dlg wide picker">
        <header><h2>${esc(title)}</h2><button class="x" value="close">${icon('close')}</button></header>
        <div class="searchrow"><input type="search" data-f="q" placeholder="Naam of cultivar, bijv. salvia caradonna" autocomplete="off" enterkeyhint="search"><button type="button" class="primary" data-act="search">${icon('search', 18)} Zoek</button></div>
        <div class="filters">
          <select data-f="source" title="Uit welke bron">${esvOn ? `<option value="esveld" ${f.source === 'esveld' ? 'selected' : ''}>Esveld (${ESVELD.count.toLocaleString('nl-NL')} cultivars)</option>` : ''}<option value="" ${f.source === '' ? 'selected' : ''}>Alle planten</option><option value="eigen">Alleen de basislijst</option><option value="groente" ${f.source === 'groente' ? 'selected' : ''}>Groenten (moestuin)</option><option value="siergroente" ${f.source === 'siergroente' ? 'selected' : ''}>Groenten voor de border</option></select>
          <select data-f="type">${opt(PLANT_TYPES, '', 'Alle soorten')}</select>
          <select data-f="height">${opt(Object.fromEntries(Object.entries(HEIGHTS).map(([k, v]) => [k, `${v.name} (${v.range})`])), f.height, 'Elke hoogte')}</select>
          <select data-f="light">${opt({ zon: 'Zon', halfzon: 'Halfzon', half: 'Halfschaduw', schaduw: 'Schaduw' }, f.light, 'Elke standplaats')}</select>
          <select data-f="soil">${opt({ droog: 'Droog', normaal: 'Normaal', vochtig: 'Vochtig' }, f.soil, 'Elke grond')}</select>
          <select data-f="color">${opt({ wit: 'Wit', geel: 'Geel', oranje: 'Oranje', rood: 'Rood', roze: 'Roze', paars: 'Paars', blauw: 'Blauw', groen: 'Groen' }, f.color, 'Elke bloeikleur')}</select>
          <select data-f="month">${opt(Object.fromEntries(MONTH_NAMES.map((m, i) => [String(i + 1), `Bloeit in ${m}`])), '', 'Elke bloeitijd')}</select>
          ${AGM.loaded ? '<label class="check" title="Alleen planten en rassen met het keurmerk van de RHS (Award of Garden Merit)"><input type="checkbox" data-f="agm"> RHS-aanbevolen</label>' : ''}
          ${btype ? `<label class="check"><input type="checkbox" data-f="onlyFit" checked> Alleen wat past bij ${esc(BED_TYPES[btype].name.toLowerCase())}</label>` : ''}
        </div>
        <div class="tfilters" title="Alleen planten met al deze eigenschappen">${['structuur', 'eetbaar', 'klimmer', 'leiden', 'wintergroen', 'geur', 'bijen', 'vogels', 'inheems', 'windvast', 'inkijk', 'bodem', 'weef'].map((k) => `<button type="button" class="chip${f.traits.includes(k) ? ' on' : ''}" data-tf="${k}" title="${esc(TRAITS[k].hint)}">${esc(TRAITS[k].name)}</button>`).join('')}</div>
        ${traits.length ? `<p class="hint">Eisen van dit vak staan aan: ${traits.map((k) => esc(TRAITS[k].short)).join(', ')}. Zet ze uit om ervan af te wijken.</p>` : ''}
        <div class="activef"></div>
        <p class="hint count"></p>
        <ul class="plantlist"></ul>
        <footer><span class="spacer"></span><button value="close">Annuleren</button></footer>
      </form>`;
    const list = $('.plantlist', dlg);
    const FILTER_NAMES = { q: 'zoekwoord', type: 'soort', height: 'hoogte', light: 'standplaats', soil: 'grond', color: 'bloeikleur', month: 'bloeitijd', onlyFit: 'past bij het vak', get source() { return { groente: 'alleen groenten', siergroente: 'groenten voor de border', eigen: 'alleen de basislijst' }[f.source] || 'alleen Esveld'; } };
    // bediening en de balk met actieve filters laten zien wat er nu geldt
    const sync = () => {
      for (const inp of dlg.querySelectorAll('[data-f]')) {
        const key = inp.dataset.f;
        if (inp.type === 'checkbox') inp.checked = !!f[key]; else if (inp.value !== (f[key] ?? '')) inp.value = f[key] ?? '';
        if (inp.tagName === 'SELECT') inp.classList.toggle('active', !!f[key] && key !== 'source');
      }
      for (const tb of dlg.querySelectorAll('[data-tf]')) tb.classList.toggle('on', f.traits.includes(tb.dataset.tf));
      const label = (key) => { const sel = dlg.querySelector(`select[data-f="${key}"]`); return sel ? sel.options[sel.selectedIndex]?.text : f[key]; };
      const chips = [];
      if (f.q) chips.push(['q', `“${f.q}”`]);
      if (f.types) chips.push(['types', `alleen ${typesName || 'passende soorten'}`]);
      for (const key of ['type', 'height', 'light', 'soil', 'color', 'month']) if (f[key]) chips.push([key, label(key)]);
      if (f.onlyFit && btype) chips.push(['onlyFit', `past bij ${BED_TYPES[btype].label.toLowerCase()}`]);
      for (const k of f.traits) chips.push([`t:${k}`, TRAITS[k].name]);
      const af = $('.activef', dlg);
      af.innerHTML = chips.length
        ? `<span>Actieve filters:</span>${chips.map(([k, t]) => `<button type="button" class="chip on" data-clear="${k}" title="Dit filter weghalen">${esc(t)} ×</button>`).join('')}<button type="button" class="link" data-clear="all">Alle filters wissen</button>`
        : `<span>Geen filters${f.source === 'esveld' ? ' (alleen de Esveld-catalogus)' : ''}.</span>`;
      for (const b of af.querySelectorAll('[data-clear]')) b.addEventListener('click', () => clear(b.dataset.clear));
    };
    const clear = (k) => {
      if (k === 'types') f.types = null;
      else if (k === 'all') { f.q = ''; f.types = null; for (const x of ['type', 'height', 'light', 'soil', 'color', 'month']) f[x] = ''; f.traits = []; f.onlyFit = false; }
      else if (k.startsWith('t:')) f.traits = f.traits.filter((x) => x !== k.slice(2));
      else f[k] = k === 'onlyFit' ? false : '';
      show();
    };
    const show = () => {
      sync();
      const res = searchPlants(f);
      const cnt = $('.count', dlg);
      if (res.length) {
        cnt.textContent = `${res.length} planten${res.length > 150 ? ', de eerste 150 getoond' : ''}. Tik op een plant om hem te kiezen.`;
      } else {
        // welk filter is te streng? Laat zien wat er overblijft zonder elk filter apart
        const loose = [];
        for (const k of ['color', 'height', 'light', 'soil', 'month', 'type', 'onlyFit', 'source', 'q']) {
          if (!f[k]) continue;
          const n = searchPlants({ ...f, [k]: k === 'onlyFit' ? false : '' }).length;
          if (n) loose.push({ k, n, name: FILTER_NAMES[k] });
        }
        for (const k of f.traits) {
          const n = searchPlants({ ...f, traits: f.traits.filter((x) => x !== k) }).length;
          if (n) loose.push({ k: `t:${k}`, n, name: TRAITS[k].short });
        }
        cnt.innerHTML = `Geen planten met al deze filters. ${loose.length ? `Laat er een los: ${loose.map((x) => `<button type="button" class="link" data-loose="${x.k}">zonder ${esc(x.name)} (${x.n})</button>`).join(' · ')} · ` : ''}<button type="button" class="link" data-loose="all">alle filters wissen</button>`;
        for (const b of cnt.querySelectorAll('[data-loose]')) b.addEventListener('click', () => clear(b.dataset.loose));
      }
      list.innerHTML = '';
      // in porties van 150 (elke plant krijgt een eigen tekeningetje); onderaan laden de volgende vanzelf
      const addItem = (p, fits) => {
        const li = document.createElement('li');
        li.className = 'plant' + (fits ? '' : ' unfit');
        li.appendChild(this.thumb(p, 48));
        const t = document.createElement('div');
        t.className = 'ptxt';
        const tr = plantTraits(p);
        const tags = ['structuur', 'eetbaar', 'klimmer', 'leiden', 'wintergroen', 'geur', 'bijen', 'vogels', 'inheems'].filter((k) => tr.has(k)).map((k) => (k === 'klimmer' || k === 'eetbaar' || k === 'structuur' ? `${TRAITS[k].short} (${tr.get(k)})` : TRAITS[k].short));
        const sun = p.light.map((l) => ({ zon: '☀', half: '◐', schaduw: '●' }[l])).join('');
        const e = p.esv;
        const size = (cm) => (cm >= 300 ? `${String(Math.round(cm / 10) / 10).replace('.', ',')} m` : `${cm} cm`);
        t.innerHTML = `<b>${esc(p.nl)}</b> <i>${esc(p.lat)}</i><small>${PLANT_TYPES[p.type]} · ${size(p.h)} hoog, ${size(p.w)} breed · <span title="Standplaats">${sun}</span> · ${p.crop ? cropText(p) + (btype !== 'moestuin' && p.orn ? ` · <span class="orn">${esc(ornText(p))}</span>` : '') : `bloei ${bloomText(p)}${plantHarvest(p) ? ` · <span class="orn">${esc(harvestText(plantHarvest(p)))}</span>` : ''}`}${e?.perM2 ? ` · ${String(e.perM2).replace('.', ',')}/m²` : ''}${tags.length ? ' · ' + tags.join(', ') : ''}${fits ? '' : ` · <em>past niet bij ${esc(BED_TYPES[btype].label.toLowerCase())}</em>`}${site ? siteProblems(p, site).map((x) => ` · <em>${esc(x)}</em>`).join('') : ''}</small>${e ? `<small class="esv">Esveld${e.price != null ? ` · vanaf ${e.price.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' })}` : ''}${e.sizes.length ? ` · ${esc(e.sizes.slice(0, 3).join(', '))}` : ''}${e.hard ? ` · ${esc(e.hard)}` : ''} · <a href="${e.url}" target="_blank" rel="noopener">bekijk ↗</a></small>` : p.esvSearch ? `<small class="esv">Esveld heeft ${p.esvSearch.n} cultivar${p.esvSearch.n > 1 ? 's' : ''} van deze ${p.esvSearch.what} · <a href="${p.esvSearch.url}" target="_blank" rel="noopener">aanbod ↗</a></small>` : ''}${extraLinksHtml(p) ? `<small class="esv">${extraLinksHtml(p)}</small>` : ''}`;
        t.querySelector('a')?.addEventListener('click', (ev) => ev.stopPropagation());
        li.appendChild(t);
        const sw = document.createElement('i');
        sw.className = 'pcolor'; sw.style.background = p.bloom.length ? p.color : 'transparent';
        li.appendChild(sw);
        li.addEventListener('click', () => { dlg.close(); onPick(p); });
        list.appendChild(li);
      };
      let shown = 0;
      const more = document.createElement('li');
      more.className = 'more';
      const batch = () => {
        more.remove();
        for (const { p, fits } of res.slice(shown, shown + 150)) addItem(p, fits);
        shown = Math.min(res.length, shown + 150);
        if (shown < res.length) {
          more.innerHTML = `<button type="button">Toon meer (${Math.min(150, res.length - shown)} van de ${res.length - shown} die nog volgen)</button>`;
          more.firstChild.addEventListener('click', batch);
          list.appendChild(more);
        }
        cnt.dataset.shown = String(shown);
        if (res.length) cnt.textContent = `${res.length} planten${shown < res.length ? `, ${shown} getoond (scroll door voor meer)` : ''}. Tik op een plant om hem te kiezen.`;
      };
      this.pickerObserver?.disconnect();
      this.pickerObserver = new window.IntersectionObserver((ents) => { if (ents.some((e) => e.isIntersecting) && more.isConnected) batch(); }, { root: list, rootMargin: '300px' });
      this.pickerObserver.observe(more);
      batch();
    };
    for (const b of dlg.querySelectorAll('[data-tf]')) {
      b.addEventListener('click', () => {
        const k = b.dataset.tf;
        f.traits = f.traits.includes(k) ? f.traits.filter((x) => x !== k) : [...f.traits, k];
        b.classList.toggle('on', f.traits.includes(k));
        show();
      });
    }
    for (const inp of dlg.querySelectorAll('[data-f]')) {
      const ev = inp.type === 'search' ? 'input' : 'change';
      inp.addEventListener(ev, () => { f[inp.dataset.f] = inp.type === 'checkbox' ? inp.checked : inp.value; show(); });
    }
    show();
    dlg.showModal();
    // Enter in het zoekveld sluit het venster niet (de lijst filtert al bij het typen)
    const search = () => { f.q = $('[data-f="q"]', dlg).value; show(); $('[data-f="q"]', dlg).blur(); list.scrollTop = 0; };
    $('[data-f="q"]', dlg).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
    $('[data-act="search"]', dlg).addEventListener('click', search);
    $('form', dlg).addEventListener('submit', (e) => { if (e.submitter?.value !== 'close') e.preventDefault(); });
    setTimeout(() => $('[data-f="q"]', dlg)?.focus(), 50);
  }

  // ---------------------------------------------------------------- bouwsteen bewerken

  editRole(id) {
    const pl = this.ensure();
    const r = pl.roles.find((x) => x.id === id);
    if (!r) return;
    const dlg = $('#dlg-role');
    const form = $('form', dlg);
    const sel = (k, opts, val) => `<select data-k="${k}">${Object.entries(opts).map(([key, v]) => `<option value="${key}" ${val === key ? 'selected' : ''}>${v.name}${v.range ? ` (${v.range})` : ''}</option>`).join('')}</select>`;
    const palette = schemePalette(pl.scheme);
    form.innerHTML = `
      <header><h2>Bouwsteen ${esc(r.code)}</h2><button class="x" value="close">${icon('close')}</button></header>
      <div class="role-preview"></div>
      <div class="row"><button type="button" data-act="choose" title="De eigenschappen van een echte plant uit de database overnemen">${r.plant ? 'Andere plant kiezen…' : 'Kies een plant uit de database…'}</button>${r.plant ? `<small class="hint">gebaseerd op ${esc(plantById(r.plant)?.lat || '')}</small>` : ''}</div>
      <label>Omschrijving (optioneel)<input type="text" data-k="label" value="${esc(r.label || '')}" placeholder="${esc(describeRole({ ...r, label: '' }))}"></label>
      <div class="grid2">
        <label>Rol in het vak${sel('role', ROLES, r.role)}</label>
        <label>Hoogte${sel('height', HEIGHTS, r.height)}</label>
        <label>Groeivorm${sel('habit', HABITS, r.habit)}</label>
        <label>Bloei- / zaadvorm${sel('form', FORMS, r.form)}</label>
      </div>
      <label>Bloeikleur <span class="inline-hint">kleuren uit het schema</span>
        <div class="swatch-row">${palette.map((c) => `<button type="button" class="sw ${c === r.color ? 'on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
          <input type="color" data-k="color" value="${r.color}" title="Eigen kleur"></div>
      </label>
      <label>Bloeimaanden
        <div class="months">${MONTHS.map((m, i) => `<button type="button" class="${r.bloom.includes(i + 1) ? 'on' : ''}" data-month="${i + 1}">${m}</button>`).join('')}</div>
      </label>
      <div class="grid2">
        <label>Blad${sel('foliage', FOLIAGE, r.foliage)}</label>
        <label>Herfstkleur${sel('autumn', AUTUMN, r.autumn)}</label>
        <label>In de winter${sel('winter', WINTER, r.winter)}</label>
        <label>Standplaats
          <div class="checks">${['zon', 'halfschaduw', 'schaduw'].map((l) => `<label class="check"><input type="checkbox" data-light="${l}" ${r.light?.includes(l) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
        </label>
      </div>
      <footer>
        <button type="button" class="danger" data-act="delete">${icon('trash', 18)} Verwijderen</button>
        <span class="spacer"></span>
        <button value="close" class="primary">Klaar</button>
      </footer>`;
    const draft = JSON.parse(JSON.stringify(r));
    let deleted = false;
    const preview = () => {
      const box = $('.role-preview', form);
      box.innerHTML = '';
      box.appendChild(this.thumb(draft, 64));
      box.appendChild(this.symbol(draft, 40));
      const strip = document.createElement('div');
      strip.className = 'strip';
      for (let m = 1; m <= 12; m++) {
        const st = monthState(draft, m);
        const i = document.createElement('i');
        i.style.background = st.color || 'transparent';
        i.style.opacity = 0.35 + 0.65 * st.interest;
        i.title = `${MONTH_NAMES[m - 1]}: ${st.kind}`;
        strip.appendChild(i);
      }
      box.appendChild(strip);
    };
    preview();
    form.onchange = (e) => {
      const k = e.target.dataset.k;
      if (k) draft[k] = e.target.value;
      if (e.target.dataset.light) draft.light = [...form.querySelectorAll('[data-light]')].filter((x) => x.checked).map((x) => x.dataset.light);
      if (k === 'role' && draft.code[0] !== ROLES[draft.role].prefix) {
        let n = 1;
        while (pl.roles.some((x) => x.id !== draft.id && x.code === `${ROLES[draft.role].prefix}${n}`)) n++;
        draft.code = `${ROLES[draft.role].prefix}${n}`;
        $('h2', form).textContent = `Bouwsteen ${draft.code}`;
      }
      if (k === 'color') form.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', b.dataset.color === draft.color));
      preview();
    };
    form.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.color) {
        draft.color = b.dataset.color;
        form.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x === b));
        $('[data-k="color"]', form).value = draft.color;
        preview();
      } else if (b.dataset.month) {
        const m = Number(b.dataset.month);
        draft.bloom = draft.bloom.includes(m) ? draft.bloom.filter((x) => x !== m) : [...draft.bloom, m].sort((a, c) => a - c);
        b.classList.toggle('on');
        preview();
      } else if (b.dataset.act === 'choose') {
        this.openPicker({
          title: `Plant kiezen voor bouwsteen ${draft.code}`,
          onPick: (pl) => {
            Object.assign(draft, roleFromPlant(pl));
            done = true;
            this.app.store.mutate((doc) => {
              const i = doc.planting.roles.findIndex((x) => x.id === id);
              if (i >= 0) doc.planting.roles[i] = JSON.parse(JSON.stringify(draft));
            }, 'role');
            dlg.close();
            setTimeout(() => this.editRole(id), 30);
          },
        });
      } else if (b.dataset.act === 'delete') {
        const used = this.doc.layers.some((l) => l.items.some((i) => i.role === id || i.plants?.some((x) => x.role === id) || i.planting?.mix?.some((m) => m.role === id)));
        if (used && !confirm(`${r.code} staat in de tekening. Verwijderen haalt ook die planten weg. Doorgaan?`)) return;
        this.app.store.mutate((doc) => {
          doc.planting.roles = doc.planting.roles.filter((x) => x.id !== id);
          for (const l of doc.layers) {
            l.items = l.items.filter((i) => i.type !== 'plant' || i.role !== id);
            for (const i of l.items) {
              if (i.type === 'stencil' && i.plants) { i.plants = i.plants.filter((x) => x.role !== id); if (i.plants.length) i.role = i.plants[0].role; else delete i.plants; }
              if (i.type === 'stencil' && i.role === id) delete i.role;
            }
            for (const i of l.items) if (i.planting?.mix) i.planting.mix = i.planting.mix.filter((m) => m.role !== id);
          }
        }, 'role-delete');
        deleted = true;
        done = true;
        dlg.close('deleted');
      }
    };
    // Opslaan direct bij "Klaar" (submit, synchroon) of bij sluiten met Esc/achtergrond.
    // Een laat sluit-signaal van een vorig venster wordt genegeerd (token).
    const token = {};
    this.roleToken = token;
    let done = false;
    const commit = () => {
      if (done || this.roleToken !== token) return;
      done = true;
      form.onclick = null;
      form.onchange = null;
      form.onsubmit = null;
      if (deleted) return;
      const cur = this.ensure().roles.find((x) => x.id === id);
      if (cur && JSON.stringify(cur) !== JSON.stringify(draft)) {
        this.app.store.mutate((doc) => {
          const i = doc.planting.roles.findIndex((x) => x.id === id);
          if (i >= 0) doc.planting.roles[i] = JSON.parse(JSON.stringify(draft));
        }, 'role');
      } else {
        this.render();
      }
    };
    form.onsubmit = () => commit();
    dlg.onclose = () => commit();
    dlg.returnValue = '';
    dlg.showModal();
  }
}

export function bloomText(r) {
  if (!r.bloom?.length) return 'geen';
  const b = [...r.bloom].sort((a, c) => a - c);
  return b.length === 1 ? MONTHS[b[0] - 1] : `${MONTHS[b[0] - 1]}–${MONTHS[b[b.length - 1] - 1]}`;
}

export function hueKey(c) {
  const [h, s] = hexToHsl(c);
  return s < 0.18 ? 999 : h;
}

/** Adviezen over afwisseling in rol, hoogte, groeivorm en bloeivorm (op oppervlak). */
export function mixAdvice(roles, areas) {
  const tot = roles.reduce((s, r) => s + (areas[r.id] || 0), 0);
  if (!tot) return [];
  const share = (key) => {
    const m = {};
    for (const r of roles) m[r[key]] = (m[r[key]] || 0) + (areas[r.id] || 0) / tot;
    return m;
  };
  const out = [];
  const role = share('role');
  if ((role.structuur || 0) < 0.15) out.push('Weinig <b>structuurplanten</b> (minder dan 15%); het vak kan aan het eind van het seizoen rommelig ogen.');
  if ((role.vulling || 0) < 0.35) out.push('Weinig <b>vulling</b>; een matrix van een paar soorten houdt het geheel rustig en bedekt de grond.');
  const pick = (m, names) => Object.entries(m).filter(([, v]) => v > 0.6).map(([k]) => names[k]?.name.split(' /')[0].toLowerCase());
  const habit = pick(share('habit'), HABITS);
  if (habit.length) out.push(`Meer dan 60% heeft dezelfde groeivorm (<b>${habit[0]}</b>); afwisseling geeft meer spanning.`);
  const form = pick(share('form'), FORMS);
  if (form.length) out.push(`Meer dan 60% heeft dezelfde bloeivorm (<b>${form[0]}</b>); combineer bijvoorbeeld aren met schermen of schijfbloemen.`);
  const hs = share('height');
  if (Object.values(hs).filter((v) => v > 0.05).length < 2) out.push('Alles is ongeveer even hoog; varieer in hoogte voor diepte en ritme.');
  if (!out.length) out.push('Goede afwisseling in rol, hoogte, groeivorm en bloeivorm.');
  return out;
}

/** Staafjes per maand: hoeveel er te zien is en in welke kleuren. onClick(m) maakt ze aanklikbaar. */
export function yearBars(year, yr, month, onClick) {
  for (const m of yr.months) {
    const col = document.createElement(onClick ? 'button' : 'div');
    if (onClick) col.type = 'button';
    col.className = 'ymonth' + (month === m.m ? ' on' : '') + (yr.total && m.score < 0.3 ? ' low' : '') + (onClick ? '' : ' ro');
    col.title = `${MONTH_NAMES[m.m - 1]}: ${Math.round(m.score * 100)}% interessant`;
    const bar = document.createElement('span');
    bar.className = 'ybar';
    const tot = Object.values(m.colors).reduce((s, v) => s + v, 0) || 1;
    bar.style.height = `${Math.max(2, Math.round(m.score * 100))}%`;
    bar.innerHTML = Object.entries(m.colors).sort((a, b) => hueKey(a[0]) - hueKey(b[0]))
      .map(([c, v]) => `<i style="background:${c};flex:${v / tot}"></i>`).join('');
    col.appendChild(bar);
    const lab = document.createElement('small');
    lab.textContent = MONTHS[m.m - 1];
    col.appendChild(lab);
    if (onClick) col.addEventListener('click', () => onClick(m.m));
    year.appendChild(col);
  }
}
