// Selecteren en bewerken: tikken of omcirkelen om te kiezen, daarna verplaatsen, draaien,
// schalen, maten aanpassen met grepen en hoekpunten verslepen.

import { arcParams, arcHandles, dragArc } from './arc.js';
import { Tool, snapPoint, drawBubble, drawSnapMarker } from './tools.js';
import { collectRefs, extentsOf, alignMove, matchSize, matchAngle, drawSmartGuides, toWorld } from './smartguides.js';
import { edgeTargets, itemEdges, flushEdge, slideAlong, drawEdgeMarker } from './snap.js';
import { hitItem, itemOutline, itemSnapPoints, transformItem, measureText, invalidate, stretchItem } from './items.js';
import { STENCIL_MAP } from './stencils.js';
import { isBed, isGroup } from './planting.js';
import { isWall, isOpening, syncOpenings } from './walls.js';
import { formatLength } from './units.js';
import {
  dist, pointInPolygon, polygonArea, distToSegment, snapAngle, matTranslate, matMul, matApply, matScale, matRotate, angleOf,
} from './geom.js';
import {
  isRect, itemFrame, frameToWorld, worldToFrame, applyFrame, selectionBox, displayAngle, itemAngle, itemPivot,
} from './edit.js';

const DEG = Math.PI / 180;
const HANDLE_R = 16;
const clone = (o) => JSON.parse(JSON.stringify(o));

/** Raak een element op zijn lijn of rand (vormen nog niet op hun binnenkant). */
function edgeHit(it, w, tol) {
  if (it.type === 'shape' && (it.kind === 'polygon' || it.kind === 'circle')) {
    const t = tol + (it.width || 0) / 2;
    if (it.kind === 'circle') return Math.abs(dist(w, it.points[0]) - dist(it.points[0], it.points[1])) <= t;
    const p = it.points;
    for (let i = 0; i < p.length; i++) if (distToSegment(w, p[i], p[(i + 1) % p.length]) <= t) return true;
    return false;
  }
  return hitItem(it, w, tol);
}

/** 'edge' (op een lijn of rand), 'inside' (binnen een vlak) of null. */
function hitKind(it, w, tol) {
  if (it.type === 'shape') {
    if (edgeHit(it, w, tol) || (it.kind === 'line' && hitItem(it, w, tol))) return 'edge';
    if (it.wall) return null; // binnen een rondgesloten muur ligt de kamer, niet de muur
    if (it.kind === 'polygon' && it.points.length > 2 && pointInPolygon(w, it.points)) return 'inside';
    if (it.kind === 'circle' && dist(w, it.points[0]) <= dist(it.points[0], it.points[1])) return 'inside';
    return null;
  }
  if (it.type === 'stroke' || it.type === 'dim') return hitItem(it, w, tol) ? 'edge' : null;
  // gestrooide stenen: ook een tik in het grind vlak naast een steen pakt het steenveld
  if (it.type === 'stones') return hitItem(it, w, tol + Math.max(0.05, Math.max(it.bond?.l || 0.1, it.bond?.w || 0.1) * 0.6)) ? 'inside' : null;
  return hitItem(it, w, tol) ? 'inside' : null; // stencil, afbeelding, tekst, plant
}

/** Hoe ver ligt het punt van de lijn of rand van een element (binnen tol)? Door de tolerantie te halveren. */
function hitDistance(it, w, tol) {
  let lo = 0, hi = tol;
  if (hitKind(it, w, 0) === 'edge') return 0;
  for (let k = 0; k < 7; k++) {
    const mid = (lo + hi) / 2;
    if (hitKind(it, w, mid) === 'edge') hi = mid; else lo = mid;
  }
  return hi;
}

/** Oppervlak (m²) om vlakken onderling te vergelijken. */
function itemArea(it) {
  if (it.type === 'shape') {
    if (it.kind === 'circle') return Math.PI * dist(it.points[0], it.points[1]) ** 2;
    return Math.abs(polygonArea(it.points));
  }
  if (it.type === 'plant') return Math.PI * (it.d / 2) ** 2;
  // steenveld: zo klein als één steen, zodat het altijd wint van het grind of de ondergrond eronder
  if (it.type === 'stones') return Math.max(1e-4, (it.bond?.l || 0.1) * (it.bond?.w || 0.1));
  if (it.type === 'text') { const m = measureText(it); return Math.max(1e-4, m.w * m.h); }
  if (it.w && it.h) return Math.abs(it.w * it.h);
  return Infinity;
}

export class SelectTool extends Tool {
  get selection() { return this.app.selection; }

  selectedItems() {
    const out = [];
    for (const id of this.selection) {
      const f = this.app.store.findItem(id);
      if (f) out.push(f);
    }
    return out;
  }

  single() {
    const s = this.selectedItems();
    return s.length === 1 ? s[0].item : null;
  }

  // ------------------------------------------------------------------ grepen

  /** Alle grepen voor de huidige selectie, in schermcoördinaten. */
  handles() {
    const cam = this.app.cam;
    const items = this.selectedItems().map((f) => f.item);
    if (!items.length) return null;
    const S = (p) => cam.toScreen(p);
    const list = [];
    const it = items.length === 1 ? items[0] : null;
    // "Punten bewerken": ook bij een rechthoek of boog de losse hoekpunten
    const pe = it && it.type === 'shape' && this.app.pointEdit === it.id;
    const frame = it && !pe ? itemFrame(it) : null;
    let outline, rotPos, pivot;

    if (frame) {
      const f = frame;
      const round = it.type === 'stencil' && STENCIL_MAP[it.symbol]?.round && it.w === it.h;
      const uniform = round || it.type === 'image';
      outline = [[0, 0], [f.w, 0], [f.w, f.h], [0, f.h]].map(([x, y]) => S(frameToWorld(f, x, y)));
      const opening = isOpening(it);
      if (opening) {
        // deur/raam: de muur bepaalt de diepte, alleen de breedte is te verslepen
        for (const [hx, hy] of [[1, 0.5], [0, 0.5]]) list.push({ kind: 'frame', hx, hy, s: S(frameToWorld(f, f.w * hx, f.h * hy)), shape: 'round' });
      }
      for (const [hx, hy] of opening ? [] : [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        list.push({ kind: 'frame', hx, hy, uniform, s: S(frameToWorld(f, f.w * hx, f.h * hy)), shape: 'square' });
      }
      if (!uniform && !opening) {
        for (const [hx, hy] of [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]) {
          list.push({ kind: 'frame', hx, hy, s: S(frameToWorld(f, f.w * hx, f.h * hy)), shape: 'round' });
        }
      }
      pivot = frameToWorld(f, f.w / 2, f.h / 2);
      const top = S(frameToWorld(f, f.w / 2, 0)), mid = S(pivot);
      const d = dist(top, mid) || 1;
      rotPos = [top[0] + ((top[0] - mid[0]) / d) * 34, top[1] + ((top[1] - mid[1]) / d) * 34];
      if (d < 1) rotPos = [top[0], top[1] - 34];
    } else {
      // kader in de richting van de elementen (als ze allemaal dezelfde richting hebben), anders recht op het scherm
      const th = selectionAngle(items, cam);
      const ext = extentsOf(items.flatMap((i) => itemOutline(i) || []), th);
      const pad = 8 / cam.zoom;
      const corners = [[ext.u0 - pad, ext.v0 - pad], [ext.u1 + pad, ext.v0 - pad], [ext.u1 + pad, ext.v1 + pad], [ext.u0 - pad, ext.v1 + pad]].map(([u, v]) => toWorld(u, v, th));
      outline = corners.map(S);
      pivot = it ? itemPivot(it) : toWorld((ext.u0 + ext.u1) / 2, (ext.v0 + ext.v1) / 2, th);
      // een boog heeft veel punten: verslepen en draaien als geheel, de maten in de balk
      const arcP = it?.arc && it.type === 'shape' ? arcParams(it.points) : null;
      // vrije vorm (vlak): als geheel oprekken; losse hoekpunten pas bij "Punten bewerken".
      // Lijnen, maatlijnen en muren houden hun punten (daar zijn de eindpunten het element).
      const freeShape = it && it.type === 'shape' && it.kind === 'polygon' && !it.wall && !arcP;
      const editable = (it && it.type === 'shape' && it.kind !== 'circle' && !arcP && (!freeShape || pe)) || (it?.type === 'dim' && it.kind !== 'area');
      const isCircle = it && it.type === 'shape' && it.kind === 'circle';
      if (pe && arcP) {
        for (const [role, p] of Object.entries(arcHandles(arcP))) list.push({ kind: 'arc', role, s: S(p), shape: role[1] === 'm' ? 'plus' : 'vertex' });
      } else if (!it || (freeShape && !pe)) {
        // groep, meerdere elementen of een vrije vorm: hoeken en zijmiddens om het geheel op te rekken (zoals bij één element)
        const P = (hx, hy) => toWorld(ext.u0 - pad + (ext.u1 - ext.u0 + 2 * pad) * hx, ext.v0 - pad + (ext.v1 - ext.v0 + 2 * pad) * hy, th);
        for (const [hx, hy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) list.push({ kind: 'box', hx, hy, s: S(P(hx, hy)), shape: 'square' });
        for (const [hx, hy] of [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]) list.push({ kind: 'box', hx, hy, s: S(P(hx, hy)), shape: 'round' });
      } else if (!editable && !isCircle) {
        corners.forEach((c, i) => list.push({ kind: 'scale', s: outline[i], opposite: corners[(i + 2) % 4], shape: 'square' }));
      }
      if (editable) {
        const pts = it.type === 'dim' ? [it.a, it.b] : it.points;
        pts.forEach((p, i) => list.push({ kind: 'vertex', i, s: S(p), shape: 'vertex' }));
        if (it.type === 'shape') {
          const closed = it.kind === 'polygon';
          const n = closed ? pts.length : pts.length - 1;
          for (let i = 0; i < n; i++) {
            const a = pts[i], b = pts[(i + 1) % pts.length];
            const m = S([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
            if (dist(S(a), S(b)) > 44) list.push({ kind: 'insert', i, s: m, shape: 'plus' });
          }
        }
      }
      if (isCircle) list.push({ kind: 'radius', s: S(it.points[1]), shape: 'vertex' });
      const topMid = [(outline[0][0] + outline[1][0]) / 2, (outline[0][1] + outline[1][1]) / 2];
      rotPos = [topMid[0], topMid[1] - 34];
    }
    const canRotate = !(it && it.type === 'dim');
    if (canRotate) list.push({ kind: 'rotate', s: rotPos, shape: 'rotate', pivot });
    return { list, outline, rotPos: canRotate ? rotPos : null, pivot, frame, item: it };
  }

  handleAt(s) {
    const h = this.handles();
    if (!h) return null;
    // vertex- en kadergrepen gaan voor; "+"-grepen liggen ertussen.
    // Binnen het kader wint verplaatsen: daar pakken grepen alleen vlak bij de greep zelf, en bij kleine
    // elementen nog krapper (anders bedekken acht grepen het hele element en schaal je in plaats van te slepen).
    // Buiten het kader blijven de grepen ruim te pakken.
    const o = h.outline;
    const side = Math.min(...o.map((p, i) => dist(p, o[(i + 1) % o.length])));
    const inside = o.length > 2 && pointInPolygon(s, o);
    const innerR = Math.max(5, Math.min(11, side * 0.18));
    let best = null, bd = HANDLE_R + 4;
    for (const g of h.list) {
      const d = dist(s, g.s);
      let r = g.shape === 'plus' ? HANDLE_R - 4 : HANDLE_R + 4;
      const openEnd = g.kind === 'vertex' && h.item?.kind === 'line'; // eindpunten van een lijn blijven ruim
      if (inside && g.kind !== 'rotate' && !openEnd) r = Math.min(r, g.shape === 'plus' ? innerR - 2 : innerR);
      if (d < r && d < bd + (g.shape === 'plus' ? -6 : 0)) { bd = d; best = g; }
    }
    if (best) return best;
    // binnen het kader verplaatsen; bij muren alleen op de muur zelf (het kader van een muur rond het huis
    // beslaat het hele huis, dan zou je er nooit meer binnen kunnen tikken)
    const walls = !h.frame && this.selectedItems().some(({ item }) => item.wall);
    if (!walls && pointInPolygon(s, h.outline)) return { kind: 'move' };
    // ook direct op een geselecteerd element (bij dunne lijnen ligt het kader er vlak omheen)
    const w = this.app.cam.toWorld(s);
    if (this.selectedItems().some(({ item }) => hitItem(item, w, 10 / this.app.cam.zoom))) return { kind: 'move' };
    return null;
  }

  // ------------------------------------------------------------------ invoer

  down(e) {
    const now = e.time;
    this.downS = e.s;
    // erbij selecteren: tikken en omcirkelen voegen toe (of halen weg), niet verschuiven
    if (e.add && this.selection.size) {
      const h = this.handleAt(e.s);
      // slepen op de selectie verschuift nog steeds; een tik zonder slepen voegt toe of haalt weg
      if (h) { this.addTap = h.kind === 'move'; this.startDrag(h, e); return; }
      this.mode = 'lasso';
      this.path = [e.w];
      this.pathS = [e.s];
      return;
    }
    if (this.selection.size) {
      const h = this.handleAt(e.s);
      if (h) {
        // dubbeltik op een hoekpunt = verwijderen; dubbeltik op tekst = bewerken
        if (h.kind === 'vertex' && this.lastTap && this.lastTap.kind === 'vertex' && this.lastTap.i === h.i && now - this.lastTap.t < 350) {
          this.lastTap = null;
          this.deleteVertex(h.i);
          return;
        }
        if (h.kind === 'move' && this.lastTap && this.lastTap.kind === 'move' && now - this.lastTap.t < 350) {
          const it = this.single();
          if (it && it.type === 'text') { this.lastTap = null; this.app.editText(it.id); return; }
          // dubbeltik op een groep: de groep openen en alleen het aangetikte element selecteren
          const hit = this.pickAt(e.w);
          // (pas bij het loslaten, zodat tikken en meteen slepen gewoon de groep verschuift)
          if (hit && hit.item.gid && !it && this.selection.has(hit.item.id) && this.app.openGroup !== hit.item.gid) this.pendingOpen = hit.item;
        }
        this.startDrag(h, e);
        return;
      }
    }
    this.mode = 'lasso';
    this.path = [e.w];
    this.pathS = [e.s];
  }

  move(e) {
    if (this.mode === 'lasso') {
      if (dist(e.s, this.pathS[this.pathS.length - 1]) > 2) {
        this.path.push(e.w);
        this.pathS.push(e.s);
      }
    } else if (this.mode) {
      if (dist(e.s, this.downS) > 3) this.moved = true;
      this.updateDrag(e);
    }
  }

  up(e) {
    if (this.mode === 'lasso') {
      const tapped = !this.pathS || this.pathS.length < 3;
      this.finishLasso(e);
      // een tik telt mee voor een dubbeltik (groep openen)
      if (tapped && this.selection.size) this.lastTap = { kind: 'move', t: e.time };
    } else if (this.mode) {
      if (this.moved) this.app.store.commit('edit');
      else this.app.store.cancel();
      if (!this.moved) this.lastTap = { kind: this.drag.kind, i: this.drag.i, t: e.time };
      if (!this.moved && this.addTap) {
        const hit = this.pickAt(e.w);
        if (hit) {
          this.pathS = [e.s];
          this.finishLasso(e);
        }
      } else if (!this.moved && this.pendingOpen) {
        this.lastTap = null;
        this.app.openGroup = this.pendingOpen.gid;
        this.app.setSelection(new Set([this.pendingOpen.id]));
        this.app.toast('Groep geopend: je past nu één element aan. Tik ernaast om de groep te sluiten.', 2500);
      } else if (!this.moved && (this.drag.kind === 'move' || !this.selectionHas(this.pickAll(e.w)[0]))) {
        // ook een tik (zonder slepen) op een greep: ligt daar iets anders dat je bedoelt, dan dat
        // tik zonder slepen: wat ligt er bovenop? Dat selecteren (of niets, op een lege plek);
        // nog een keer op dezelfde plek: het volgende element dat daar ligt
        const hit = this.tapPick(e);
        if (!hit) this.app.setSelection(new Set());
        else if (!this.selection.has(hit.item.id)) {
          if (hit.layer.id !== this.app.store.doc.activeLayer) this.app.setActiveLayer(hit.layer.id);
          this.app.setSelection(new Set([hit.item.id]));
        }
      }
    }
    this.pendingOpen = null;
    this.addTap = false;
    this.mode = null;
    this.path = null;
    this.drag = null;
    this.snap = null;
    this.snapEdge = null;
    this.guides = null;
    this.app.updateSelectionUI();
  }

  cancel() {
    if (this.mode && this.mode !== 'lasso') this.app.store.cancel();
    this.mode = null;
    this.path = null;
    this.drag = null;
  }

  // ------------------------------------------------------------------ selecteren

  /**
   * Welk element ligt onder een punt?
   * - Op een lijn of rand (lijnen, omtrekken, penseelstreken, maatlijnen, muren): de bovenste.
   * - Binnen vlakken (vormen, afbeeldingen, stencils, tekst, planten): het kleinste vlak, zodat een klein
   *   element op een grote ondergrond (plattegrond, kaart, bestrating) altijd te pakken is.
   * - Een rand wint alleen van zo'n vlak als hij erboven ligt.
   */
  pickAt(w) {
    return this.pickAll(w)[0] || null;
  }

  /**
   * Alles onder een punt, het meest waarschijnlijke eerst:
   * - Maatlijnen en tekst waar je echt op tikt gaan voor (ze zijn dun en liggen vaak vlak naast een rand).
   * - Lijnen en randen: de dichtstbijzijnde (bij gelijke afstand de bovenste), niet zomaar de bovenste.
   * - Vlakken: het kleinste; een rand wint alleen van een vlak als hij erboven ligt.
   * Nog een keer tikken op dezelfde plek kiest het volgende element uit deze lijst.
   */
  pickAll(w) {
    const app = this.app;
    const tol = 9 / app.cam.zoom;
    const layers = app.store.doc.layers;
    const edges = [], inners = [];
    let z = 0;
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      if (!layer.visible || layer.locked) { z += layer.items.length; continue; }
      for (let i = 0; i < layer.items.length; i++, z++) {
        const it = layer.items[i];
        const k = hitKind(it, w, tol);
        if (k === 'edge') edges.push({ layer, item: it, z, d: hitDistance(it, w, tol), note: it.type === 'dim' });
        else if (k === 'inside') inners.push({ layer, item: it, z, a: itemArea(it) });
      }
    }
    // bij (bijna) gelijke afstand wint een plantvak van een groepje of wensvakje dat er tegenaan ligt
    const sub = (e) => (e.item.group && e.item.bedId ? 1 : 0);
    edges.sort((x, y) => (x.note && x.d <= tol * 0.8 ? -1 : 0) - (y.note && y.d <= tol * 0.8 ? -1 : 0) || (Math.abs(x.d - y.d) > tol * 0.15 ? x.d - y.d : sub(x) - sub(y)) || y.z - x.z);
    inners.sort((x, y) => x.a - y.a || y.z - x.z);
    const out = [];
    const e0 = edges[0], i0 = inners[0];
    // de oude regel blijft: een rand wint van het kleinste vlak als hij erboven ligt (of een maatlijn is waar je op tikt)
    if (e0 && (!i0 || e0.z >= i0.z || (e0.note && e0.d <= tol * 0.8))) out.push(...edges, ...inners);
    else out.push(...inners, ...edges);
    return out.map((x) => ({ layer: x.layer, item: x.item }));
  }

  selectionHas(hit) {
    return !hit || this.selection.has(hit.item.id);
  }

  /** Tik: het element onder de vinger, of bij een tweede tik op dezelfde plek het volgende dat daar ligt. */
  tapPick(e) {
    const all = this.pickAll(e.w);
    if (!all.length) { this.lastPick = null; return null; }
    const lp = this.lastPick;
    const ids = all.map((x) => x.item.id);
    let idx = 0;
    if (lp && dist(lp.s, e.s) < 8 && all.length > 1 && ids.join() === lp.ids.join()) {
      const cur = ids.indexOf(lp.id);
      if (cur >= 0 && this.selection.has(lp.id)) idx = (cur + 1) % ids.length;
    }
    this.lastPick = { s: e.s, ids, id: ids[idx] };
    if (all.length > 1 && idx === 0 && !this.cycleHinted && (!lp || dist(lp.s, e.s) >= 8)) {
      this.cycleHinted = true;
      this.app.toast?.(`Hier liggen ${all.length} elementen: tik nog een keer op dezelfde plek voor het volgende.`, 1800);
    }
    return all[idx];
  }

  finishLasso(e) {
    const app = this.app;
    const xs = this.pathS.map((p) => p[0]), ys = this.pathS.map((p) => p[1]);
    const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const ids = new Set();
    if (this.pathS.length < 4 || extent < 8) {
      const hit = this.tapPick(e);
      if (hit) {
        ids.add(hit.item.id);
        if (hit.layer.id !== app.store.doc.activeLayer) app.setActiveLayer(hit.layer.id);
      }
    } else {
      const layer = app.editableLayer();
      if (layer) {
        const poly = this.path;
        for (const item of layer.items) {
          if (item.type === 'stencil' || item.type === 'text' || item.type === 'image') {
            const c = item.type === 'text' ? [item.x + measureText(item).w / 2, item.y - item.size / 2] : [item.x, item.y];
            if (pointInPolygon(c, poly)) ids.add(item.id);
            continue;
          }
          let pts = itemOutline(item);
          if (!pts.length) continue;
          if (pts.length > 60) pts = pts.filter((_, i) => i % Math.ceil(pts.length / 60) === 0);
          const inside = pts.filter((p) => pointInPolygon(p, poly)).length;
          if (inside / pts.length >= 0.5) ids.add(item.id);
        }
      }
    }
    if (e.add) {
      // tik: erbij of eraf (een groep in zijn geheel); omcirkelen: erbij
      const cur = new Set(this.selection);
      const tap = this.pathS.length < 4 || extent < 8;
      for (const id of ids) {
        const g = app.store.findItem(id)?.item.gid;
        const members = g && g !== app.openGroup ? app.store.doc.layers.flatMap((l) => l.items.filter((i) => i.gid === g).map((i) => i.id)) : [id];
        if (tap && cur.has(id)) for (const m of members) cur.delete(m);
        else for (const m of members) cur.add(m);
      }
      app.setSelection(cur);
      return;
    }
    app.setSelection(ids);
  }

  // ------------------------------------------------------------------ slepen

  startDrag(h, e) {
    const app = this.app;
    app.store.begin();
    this.mode = h.kind;
    this.moved = false;
    this.drag = { ...h, startW: e.w, startS: e.s };
    const items = this.selectedItems();
    // groepen van een geselecteerd plantvak bewegen mee
    const bedIds = new Set(items.filter(({ item }) => isBed(item)).map(({ item }) => item.id));
    this.followers = [];
    if (bedIds.size && ['move', 'rotate', 'scale'].includes(h.kind)) {
      for (const layer of app.store.doc.layers) {
        for (const item of layer.items) if (isGroup(item) && bedIds.has(item.bedId) && !this.selection.has(item.id)) this.followers.push({ item, layer });
      }
    }
    this.orig = new Map([...items, ...this.followers].map(({ item }) => [item.id, clone(item)]));
    const it = items.length === 1 ? items[0].item : null;
    if (h.kind === 'frame') {
      this.drag.frame = itemFrame(it);
      this.drag.refs = app.settings.snap ? collectRefs(app, new Set([it.id]), this.drag.frame.ang) : [];
    }
    if (h.kind === 'box') {
      // kader van het geheel, zonder de marge van de grepen
      const its = items.map(({ item }) => item);
      const th = selectionAngle(its, app.cam);
      this.drag.box = { th, ...extentsOf(its.flatMap((i) => itemOutline(i) || []), th) };
    }
    if (h.kind === 'rotate') {
      const hs = this.handles();
      this.drag.pivot = hs.pivot;
      this.drag.baseAngle = it ? itemAngle(it) : null;
    }
    if (h.kind === 'insert') {
      // nieuw hoekpunt midden op de zijde en meteen verslepen
      const pts = it.points;
      const a = pts[h.i], b = pts[(h.i + 1) % pts.length];
      pts.splice(h.i + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      if (it.rect) delete it.rect;
      invalidate(it);
      this.mode = 'vertex';
      this.drag.kind = 'vertex';
      this.drag.i = h.i + 1;
      this.moved = true;
    }
    if (h.kind === 'move') {
      // punten om op te snappen, en punten van de selectie
      const sel = new Set(items.map(({ item }) => item.id));
      this.drag.targets = [];
      for (const layer of app.store.doc.layers) {
        if (!layer.visible) continue;
        for (const item of layer.items) if (!sel.has(item.id)) this.drag.targets.push(...itemSnapPoints(item));
      }
      this.drag.own = items.flatMap(({ item }) => itemSnapPoints(item).map((p) => [p[0], p[1]]));
    }
    if (h.kind === 'move' || h.kind === 'rotate') {
      // zijden om tegenaan te sluiten (bijv. plantvakken naast elkaar)
      const sel = new Set(items.map(({ item }) => item.id));
      for (const f of this.followers) sel.add(f.item.id);
      this.drag.sel = sel;
      this.drag.ownOutline = items.flatMap(({ item }) => itemOutline(item) || []).map((p) => [p[0], p[1]]);
      this.drag.edgeTargets = app.settings.snap ? edgeTargets(app, sel) : [];
      this.drag.ownEdges = items.flatMap(({ item }) => itemEdges(item));
      this.drag.ownPts = this.drag.ownEdges.flatMap((e) => [e.a, e.b]);
      this.drag.targetPts = this.drag.edgeTargets.flatMap((e) => [e.a, e.b]);
      if (h.kind === 'move') {
        // assenstelsel voor uitlijnen: dat van het element zelf, anders het scherm
        const angs = items.map(({ item }) => itemAngle(item)).filter((x) => x != null);
        const same = angs.length === items.length && angs.every((x) => Math.abs(Math.sin(2 * (x - angs[0]))) < 1e-4);
        const th = same ? angs[0] : -app.cam.rot;
        this.drag.th = th;
        this.drag.refs = app.settings.snap ? collectRefs(app, sel, th) : [];
        this.drag.ext0 = extentsOf(items.flatMap(({ item }) => itemOutline(item) || []), th);
      }
      if (h.kind === 'rotate') this.drag.refs = app.settings.snap ? collectRefs(app, sel, 0) : [];
      if (h.kind === 'rotate' && this.drag.ownPts.length) {
        // zijden binnen bereik van wat er draait
        const pv = this.drag.pivot;
        const R = Math.max(...this.drag.ownPts.map((p) => dist(p, pv))) + Math.max(0.5, 60 / app.cam.zoom);
        this.drag.near = this.drag.edgeTargets.filter((t) => distToSegment(pv, t.a, t.b) < R);
      }
    }
  }

  restore() {
    for (const [id, orig] of this.orig) {
      const f = this.app.store.findItem(id);
      if (!f) continue;
      for (const k of Object.keys(f.item)) delete f.item[k];
      Object.assign(f.item, clone(orig));
      invalidate(f.item);
    }
  }

  updateDrag(e) {
    const app = this.app;
    const d = this.drag;
    const cam = app.cam;
    this.liveS = e.s;
    this.liveInfo = null;
    this.snap = null;
    this.snapEdge = null;
    this.guides = null;
    this.sizeMatch = null;
    const it = this.single();

    if (d.kind === 'move') {
      let dx = e.w[0] - d.startW[0], dy = e.w[1] - d.startW[1];
      // snap: een punt van de selectie op een punt van een ander element
      // eerst: een zijde precies tegen een zijde van een ander element leggen
      const flush = d.ownEdges.length && d.edgeTargets.length
        ? flushEdge(d.ownEdges.map((s) => ({ a: [s.a[0] + dx, s.a[1] + dy], b: [s.b[0] + dx, s.b[1] + dy] })), d.edgeTargets, 12 / cam.zoom)
        : null;
      if (flush) {
        dx += flush.off[0]; dy += flush.off[1];
        const sl = slideAlong(d.ownPts.map((p) => [p[0] + dx, p[1] + dy]), d.targetPts, flush.u, 12 / cam.zoom);
        if (sl) { dx += sl[0]; dy += sl[1]; }
        this.snapEdge = flush.t;
        this.liveInfo = sl ? 'Sluit aan, hoeken gelijk' : 'Sluit aan';
        // langs de zijde ook uitlijnen: midden op midden, of zijkant op zijkant (met hulplijn)
        const te = Math.atan2(flush.u[1], flush.u[0]);
        if (!d.edgeRefs || Math.abs(Math.sin(2 * (d.edgeRefsTh - te))) > 1e-6) { d.edgeRefs = collectRefs(app, d.sel, te); d.edgeRefsTh = te; }
        if (d.edgeRefs.length) {
          const own = extentsOf(d.ownOutline, te);
          const c0 = Math.cos(te), s0 = Math.sin(te);
          const du0 = dx * c0 + dy * s0, dv0 = -dx * s0 + dy * c0;
          const ext = { u0: own.u0 + du0, u1: own.u1 + du0, v0: own.v0 + dv0, v1: own.v1 + dv0 };
          const g = alignMove(d.edgeRefs, ext, 8 / cam.zoom);
          const lines = g.lines.filter((l) => l.axis === 'u');
          if (lines.length) {
            if (!sl) { dx += c0 * g.du; dy += s0 * g.du; }
            const mid = (ext.u0 + ext.u1) / 2 + (sl ? 0 : g.du);
            const centred = lines.some((l) => Math.abs(l.at - mid) < 1e-6);
            this.guides = { th: te, lines, gaps: [] };
            if (centred) this.liveInfo = 'Sluit aan, midden op midden';
          }
        }
      } else if (app.settings.snap && d.own.length && d.targets.length) {
        let best = null, bd = 10 / cam.zoom;
        for (const p of d.own) {
          const q = [p[0] + dx, p[1] + dy];
          for (const t of d.targets) {
            const dd = Math.hypot(t[0] - q[0], t[1] - q[1]);
            if (dd < bd) { bd = dd; best = [t[0] - p[0], t[1] - p[1], t]; }
          }
        }
        if (best) { dx = best[0]; dy = best[1]; this.snap = { p: best[2], kind: 'point' }; }
      }
      // uitlijnen en gelijke tussenruimte (als er niet al ergens tegenaan is gesnapt)
      if (!flush && !this.snap && d.refs?.length && isFinite(d.ext0.u0)) {
        const c = Math.cos(d.th), sn = Math.sin(d.th);
        const du0 = dx * c + dy * sn, dv0 = -dx * sn + dy * c;
        const ext = { u0: d.ext0.u0 + du0, u1: d.ext0.u1 + du0, v0: d.ext0.v0 + dv0, v1: d.ext0.v1 + dv0 };
        const g = alignMove(d.refs, ext, 8 / cam.zoom);
        const w = toWorld(g.du, g.dv, d.th);
        dx += w[0]; dy += w[1];
        if (g.lines.length || g.gaps.length) this.guides = { th: d.th, lines: g.lines, gaps: g.gaps };
      }
      this.restore();
      const m = matTranslate(dx, dy);
      for (const { item } of [...this.selectedItems(), ...this.followers]) transformItem(item, m, 1, 0);
    } else if (d.kind === 'rotate') {
      const c = d.pivot;
      let r = angleOf(c, e.w) - angleOf(c, d.startW);
      if (d.baseAngle != null) {
        // absolute hoek van het element klikt per 15°
        const target = snapAngle(d.baseAngle + r, 15 * DEG, 3 * DEG);
        r = target - d.baseAngle;
        this.liveInfo = `${String(displayAngle(d.baseAngle + r)).replace('.', ',')}°`;
      } else {
        r = snapAngle(r, 15 * DEG, 3 * DEG);
        this.liveInfo = `${String(displayAngle(-r)).replace('.', ',')}°`;
      }
      // evenwijdig draaien aan een zijde in de buurt, en dan precies ertegenaan
      let off = [0, 0];
      const raw = angleOf(c, e.w) - angleOf(c, d.startW);
      const near = d.near || [];
      let edgeHit = false;
      if (near.length) {
        let best = null;
        for (const s of d.ownEdges) {
          const so = Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]);
          for (const t of near) {
            const ta = Math.atan2(t.b[1] - t.a[1], t.b[0] - t.a[0]);
            let cand = raw + lineDiffSigned(ta, so + raw);
            const dd = Math.abs(cand - raw);
            if (dd < 4 * DEG && (!best || dd < best.dd)) best = { r: cand, dd, t };
          }
        }
        if (best) {
          edgeHit = true;
          r = best.r;
          const rot = matMul(matTranslate(c[0], c[1]), matMul(matRotate(r), matTranslate(-c[0], -c[1])));
          const moved = d.ownEdges.map((s) => ({ a: matApply(rot, s.a), b: matApply(rot, s.b) }));
          const flush = flushEdge(moved, near, 16 / cam.zoom, 0.05 * DEG);
          if (flush) {
            off = flush.off;
            const sl = slideAlong(moved.flatMap((s) => [s.a, s.b]).map((p) => [p[0] + off[0], p[1] + off[1]]), [flush.t.a, flush.t.b], flush.u, 10 / cam.zoom);
            if (sl) off = [off[0] + sl[0], off[1] + sl[1]];
          }
          this.snapEdge = flush ? flush.t : best.t;
          const ang = d.baseAngle != null ? displayAngle(d.baseAngle + r) : displayAngle(-r);
          this.liveInfo = `${String(ang).replace('.', ',')}° ${flush ? '· sluit aan' : '· evenwijdig'}`;
        }
      }
      if (!edgeHit && d.baseAngle != null && d.refs?.length) {
        // dezelfde hoek als een ander element
        const ma = matchAngle(d.refs, d.baseAngle + raw, 2 * DEG);
        // gaat voor op de 15°-stap als hij dichterbij ligt
        if (ma && (Math.abs(r - raw) < 1e-12 || Math.abs(ma.d) < Math.abs(r - raw))) {
          r = raw + ma.d;
          this.liveInfo = `${String(displayAngle(d.baseAngle + r)).replace('.', ',')}° · gelijke hoek`;
        }
      }
      this.restore();
      const m = matMul(matTranslate(c[0] + off[0], c[1] + off[1]), matMul(matRotate(r), matTranslate(-c[0], -c[1])));
      for (const { item } of [...this.selectedItems(), ...this.followers]) transformItem(item, m, 1, r);
    } else if (d.kind === 'scale') {
      const o = d.opposite;
      const s = Math.max(0.02, dist(o, e.w) / Math.max(1e-9, dist(o, d.startW)));
      this.restore();
      const m = matMul(matTranslate(o[0], o[1]), matMul(matScale(s), matTranslate(-o[0], -o[1])));
      for (const { item } of [...this.selectedItems(), ...this.followers]) transformItem(item, m, s, 0);
      this.liveInfo = `${Math.round(s * 100)}%`;
    } else if (d.kind === 'frame') {
      const f = d.frame;
      const snap = snapPoint(app, e.w, null, new Set([it.id]));
      if (snap.kind === 'point' || snap.kind === 'edge') this.snap = snap;
      const [px, py] = worldToFrame(f, snap.p);
      let xa = 0, xb = f.w, ya = 0, yb = f.h;
      if (d.hx !== 0.5) { xa = (1 - d.hx) * f.w; xb = px; }
      if (d.hy !== 0.5) { ya = (1 - d.hy) * f.h; yb = py; }
      if (d.uniform) {
        // in verhouding: grootste factor bepaalt
        const k = Math.max(Math.abs(xb - xa) / Math.abs(f.w || 1), Math.abs(yb - ya) / Math.abs(f.h || 1));
        xb = xa + Math.sign(xb - xa || 1) * Math.abs(f.w) * k;
        yb = ya + Math.sign(yb - ya || 1) * Math.abs(f.h) * k;
      }
      if (!this.snap && !d.uniform && d.refs?.length) {
        const tol = 8 / cam.zoom;
        const ms = matchSize(d.refs, xb - xa, yb - ya, f.ang, tol);
        // de versleepte zijde op één lijn met een zijde (of het midden) van een ander element
        const c = Math.cos(f.ang), sn = Math.sin(f.ang);
        const ou = f.o[0] * c + f.o[1] * sn, ov = -f.o[0] * sn + f.o[1] * c;
        const align = (target, k0, k1) => {
          let best = null;
          for (const r of d.refs) {
            const vals = r.parallel ? [r[k0], r[k1], (r[k0] + r[k1]) / 2] : [(r[k0] + r[k1]) / 2];
            for (const v of vals) { const dd = v - target; if (Math.abs(dd) < tol && (!best || Math.abs(dd) < Math.abs(best.d))) best = { d: dd, at: v, r }; }
          }
          return best;
        };
        const eq = [], lines = [];
        if (d.hx !== 0.5) {
          const al = align(ou + xb, 'u0', 'u1');
          const sz = ms.w != null ? xa + Math.sign(xb - xa || 1) * ms.w - xb : null;
          if (al && (sz == null || Math.abs(al.d) <= Math.abs(sz))) {
            xb += al.d; eq.push('lijnt uit');
            if (sz != null && Math.abs(al.d - sz) < 1e-9) eq.push('gelijke breedte');
            const v0 = ov + Math.min(ya, yb), v1 = ov + Math.max(ya, yb);
            lines.push({ axis: 'u', at: al.at, from: Math.min(v0, al.r.v0) - 0.3, to: Math.max(v1, al.r.v1) + 0.3 });
          } else if (sz != null) { xb += sz; eq.push('gelijke breedte'); }
        }
        if (d.hy !== 0.5) {
          const al = align(ov + yb, 'v0', 'v1');
          const sz = ms.h != null ? ya + Math.sign(yb - ya || 1) * ms.h - yb : null;
          if (al && (sz == null || Math.abs(al.d) <= Math.abs(sz))) {
            yb += al.d; if (!eq.includes('lijnt uit')) eq.push('lijnt uit');
            if (sz != null && Math.abs(al.d - sz) < 1e-9) eq.push('gelijke diepte');
            const u0 = ou + Math.min(xa, xb), u1 = ou + Math.max(xa, xb);
            lines.push({ axis: 'v', at: al.at, from: Math.min(u0, al.r.u0) - 0.3, to: Math.max(u1, al.r.u1) + 0.3 });
          } else if (sz != null) { yb += sz; eq.push('gelijke diepte'); }
        }
        if (eq.length) this.sizeMatch = eq.join(', ');
        if (lines.length) this.guides = { th: f.ang, lines, gaps: [] };
      }
      const min = 0.02;
      if (Math.abs(xb - xa) < min) xb = xa + min * Math.sign(xb - xa || 1);
      if (Math.abs(yb - ya) < min) yb = ya + min * Math.sign(yb - ya || 1);
      this.restore();
      const nf = { ang: f.ang, o: frameToWorld(f, xa, ya), w: xb - xa, h: yb - ya };
      applyFrame(it, nf);
      const sc = app.store.doc.scale;
      this.liveInfo = `${formatLength(Math.abs(nf.w), sc)} × ${formatLength(Math.abs(nf.h), sc)}`;
      if (this.sizeMatch) this.liveInfo += ` · ${this.sizeMatch}`;
    } else if (d.kind === 'box') {
      const { th, u0, u1, v0, v1 } = d.box;
      const c = Math.cos(th), sn = Math.sin(th);
      // verschuiving sinds het oppakken (de greep ligt iets buiten het kader)
      const du = (e.w[0] - d.startW[0]) * c + (e.w[1] - d.startW[1]) * sn, dv = -(e.w[0] - d.startW[0]) * sn + (e.w[1] - d.startW[1]) * c;
      const W = Math.max(u1 - u0, 1e-6), H = Math.max(v1 - v0, 1e-6), min = 0.02;
      let sx = 1, sy = 1, ou = u0, ov = v0;
      if (d.hx === 0) { ou = u1; sx = Math.max(min, W - du) / W; } else if (d.hx === 1) { ou = u0; sx = Math.max(min, W + du) / W; }
      if (d.hy === 0) { ov = v1; sy = Math.max(min, H - dv) / H; } else if (d.hy === 1) { ov = v0; sy = Math.max(min, H + dv) / H; }
      this.restore();
      for (const { item } of [...this.selectedItems(), ...this.followers]) stretchItem(item, th, ou, ov, sx, sy);
      const sc = app.store.doc.scale;
      this.liveInfo = `${formatLength(W * sx, sc)} × ${formatLength(H * sy, sc)}`;
    } else if (d.kind === 'arc') {
      const p = arcParams(this.orig.get(it.id).points);
      const snap = snapPoint(app, e.w, null, new Set([it.id]));
      if (snap.kind) this.snap = snap;
      if (p) {
        it.points = dragArc(p, d.role, snap.p);
        invalidate(it);
        const q = arcParams(it.points);
        if (q) this.liveInfo = `binnen Ø ${formatLength(q.r1 * 2, app.store.doc.scale)} · breedte ${formatLength(q.r2 - q.r1, app.store.doc.scale)}`;
      }
    } else if (d.kind === 'vertex') {
      if (it.rect) delete it.rect; // een losse hoek verschuiven: geen rechthoek meer
      const pts = it.type === 'dim' ? null : it.points;
      const prev = pts ? pts[d.i - 1] || (it.kind === 'polygon' ? pts[pts.length - 1] : null) : (d.i === 1 ? it.a : it.b);
      const snap = snapPoint(app, e.w, prev, new Set([it.id]));
      if (snap.kind) this.snap = snap;
      const p = [Math.round(snap.p[0] * 10000) / 10000, Math.round(snap.p[1] * 10000) / 10000];
      if (it.type === 'dim') {
        if (d.i === 0) it.a = p; else it.b = p;
        this.liveInfo = formatLength(dist(it.a, it.b), app.store.doc.scale);
      } else {
        pts[d.i] = p;
        if (prev) this.liveInfo = formatLength(dist(prev, p), app.store.doc.scale);
      }
      invalidate(it);
    } else if (d.kind === 'radius') {
      const snap = snapPoint(app, e.w, null, new Set([it.id]));
      if (snap.kind) this.snap = snap;
      it.points = [it.points[0], snap.p];
      invalidate(it);
      this.liveInfo = `Ø ${formatLength(dist(it.points[0], snap.p) * 2, app.store.doc.scale)}`;
    }
    this.syncWalls();
    app.store.touch();
  }

  /** Deuren en ramen blijven in hun muur: meebewegen met de muur, of opnieuw inklikken na verslepen. */
  syncWalls() {
    const sel = this.selectedItems().map(({ item }) => item);
    const wallIds = new Set(sel.filter(isWall).map((w) => w.id));
    const moved = sel.filter((o) => isOpening(o) && !(o.wallId && wallIds.has(o.wallId)));
    if (wallIds.size || moved.length) syncOpenings(this.app.store.doc, wallIds, moved, 30 / this.app.cam.zoom);
  }

  deleteVertex(i) {
    const it = this.single();
    if (!it || it.type !== 'shape') return;
    const min = it.kind === 'polygon' ? 3 : 2;
    if (it.points.length <= min) {
      this.app.toast('Minder punten kan niet; verwijder het element met de prullenbak.');
      return;
    }
    this.app.store.mutate(() => {
      it.points.splice(i, 1);
      if (it.rect) delete it.rect;
      invalidate(it);
      if (isWall(it)) syncOpenings(this.app.store.doc, new Set([it.id]));
    }, 'vertex-delete');
  }

  // ------------------------------------------------------------------ tekenen

  drawScreen(ctx) {
    // geopende groep: stippelkader om de hele groep
    const og = this.app.openGroup;
    if (og) {
      const its = this.app.store.doc.layers.flatMap((l) => l.items.filter((i) => i.gid === og));
      const b = selectionBox(its);
      if (b) {
        const c = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]].map((p) => this.app.cam.toScreen(p));
        ctx.save(); ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2; ctx.strokeStyle = '#7b4fb0';
        ctx.beginPath(); c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.stroke();
        ctx.restore();
      }
    }
    if (this.mode === 'lasso' && this.pathS && this.pathS.length > 1) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#2f5d3a';
      ctx.fillStyle = 'rgba(47, 93, 58, 0.07)';
      ctx.beginPath();
      this.pathS.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (!this.selection.size) return;
    const h = this.handles();
    if (!h) return;
    ctx.save();
    ctx.strokeStyle = '#2f5d3a';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    h.outline.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    if (h.rotPos) {
      const top = [(h.outline[0][0] + h.outline[1][0]) / 2, (h.outline[0][1] + h.outline[1][1]) / 2];
      ctx.beginPath();
      ctx.moveTo(top[0], top[1]);
      ctx.lineTo(h.rotPos[0], h.rotPos[1]);
      ctx.stroke();
    }
    for (const g of h.list) {
      const [x, y] = g.s;
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#2f5d3a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (g.shape === 'square') ctx.rect(x - 6.5, y - 6.5, 13, 13);
      else if (g.shape === 'round') ctx.arc(x, y, 6, 0, Math.PI * 2);
      else if (g.shape === 'vertex') { ctx.fillStyle = '#2f5d3a'; ctx.arc(x, y, 6.5, 0, Math.PI * 2); }
      else if (g.shape === 'plus') ctx.arc(x, y, 7, 0, Math.PI * 2);
      else if (g.shape === 'rotate') ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (g.shape === 'plus') {
        ctx.beginPath();
        ctx.moveTo(x - 3.5, y); ctx.lineTo(x + 3.5, y);
        ctx.moveTo(x, y - 3.5); ctx.lineTo(x, y + 3.5);
        ctx.stroke();
      }
      if (g.shape === 'rotate') {
        ctx.beginPath();
        ctx.arc(x, y, 5, -Math.PI * 0.9, Math.PI * 0.4);
        ctx.stroke();
      }
    }
    ctx.restore();
    drawSnapMarker(ctx, this.app, this.snap);
    if (this.mode) drawEdgeMarker(ctx, this.app, this.snapEdge);
    if (this.mode) drawSmartGuides(ctx, this.app, this.guides);
    if (this.mode && this.liveInfo && this.liveS) drawBubble(ctx, this.liveInfo, this.liveS[0], this.liveS[1]);
  }
}

/** Richting voor een kader of uitlijnen: die van de elementen als ze gelijk zijn (per 90°), anders het scherm. */
export function selectionAngle(items, cam) {
  const angs = items.map((i) => itemAngle(i)).filter((x) => x != null);
  if (angs.length === items.length && angs.length && angs.every((x) => Math.abs(Math.sin(2 * (x - angs[0]))) < 1e-4)) return angs[0];
  return -cam.rot;
}

/** Kleinste hoekverschil a − b tussen twee lijnrichtingen (−90°..90°). */
function lineDiffSigned(a, b) {
  let d = (a - b) % Math.PI;
  if (d > Math.PI / 2) d -= Math.PI;
  if (d < -Math.PI / 2) d += Math.PI;
  return d;
}

export { isRect };
