// Tuinontwerp — hoofdmodule: invoer, weergave en interface.

import { Store, newDoc, newLayer, uid, paperToWorld } from './model.js';
import { Camera } from './camera.js';
import { renderScene, renderScaleBar, plantContext } from './render.js';
import { Guide, GUIDE_TYPES, setGuideView } from './guides.js';
import { unionPolygons, isRectRing, cleanRing } from './union.js';
import { FENCES } from './fences.js';
import { BOND_TYPES, BOND_PRESETS, STONE_SIZES, FINISHES, FILLS, describeBond, materialAmount, MIX_MODES, bondPalette, STONE_COLORS } from './bonds.js';
import { BRUSHES, strokePath } from './brushes.js';
import { HATCHES, hatchOptions } from './patterns.js';
import { STENCILS, STENCIL_MAP, STENCIL_CATEGORIES, drawStencil, CLIMBERS, GROW, padLayout } from './stencils.js';
import { setAssetLoadHandler } from './assets.js';
import { transformItem, invalidate as invalidateItem, hatchAngle, BORDERS, SOILS, itemOutline, mirrorItem, FONTS } from './items.js';
import { saveDoc, loadDoc, listDocs, deleteDoc, loadSettings, saveSettings } from './storage.js';
import { SCALES, parseLength, formatLength, niceStep } from './units.js';
import { MAP_SOURCES, searchAddress, parseLatLon, buildMap } from './map.js';
import { openPlantList } from './plantlist.js';
import { loadEsveld, importEsveld, removeEsveld, ESVELD } from './esveld.js';
import { loadGroenten } from './groenten.js';
import { gardenPlants } from './moestuin.js';
import { CABLES, CONTROLS, SPOTS, lineLength, electraSummary, isElectric, profileCounts, spotList, evenSpots, zoneAt } from './electra.js';
import { loadNames, applyNames, NLNAMES } from './nlnamen.js';
import { loadAgm, importAgm, removeAgm, applyAgm, AGM } from './agm.js';

loadGroenten(); // moestuingewassen horen bij de app
import { wishText, wishControlsHtml, bindWishControls } from './wish.js';
import { ELEMENT_KINDS, elementKind, elementCounts } from './elplants.js';
import { planExport, exportPdf, exportPng, downloadBlob, safeFilename, contentBox, shareOrDownload } from './export.js';
import { hydrateIcons, icon } from './icons.js';
import {
  DrawTool, EraserTool, ShapeTool, WallTool, CableTool, DimTool, TextTool, StencilTool, CalibrateTool, PanTool, snapPoint,
} from './tools.js';
import { dist, DEG, normAngle, matTranslate, matMul, matScale, rotate, polygonArea } from './geom.js';
import { SunPanel } from './sunpanel.js';
import { bedPlan } from './planting.js';
import { scatterInPolygon, SCATTER_JOINT } from './scatter.js';
import { openWalk } from './walk.js';
import { APP_VERSION, APP_DATE } from './version.js';
import { SelectTool, selectionAngle } from './select.js';
import { syncOpenings, isOpening } from './walls.js';
import { PlantTool, PaveTool, newBed, newGroup, hasBeds } from './planttool.js';
import { arcPolygon, arcParams } from './arc.js';
import { fitsBedType } from './plantdb.js';
import { PavePanel, paveArea, stoneCount } from './pavepanel.js';
import { extentsOf, toWorld } from './smartguides.js';
import { PlantPanel } from './plantpanel.js';
import { GardenPanel } from './gardenpanel.js';
import {
  rolesMap, describeRole, ROLES as PLANT_ROLES, BED_TYPES, isBed, isGroup, bedStats, plantCount, suggestDrifts, isPlantStencil, ensureStencilRole,
} from './planting.js';
import {
  isRect, itemAngle, itemSize, setItemAngle, setFrameSize, setDiameter, setLength, rotateItems,
  selectionBox, displayAngle, fromDisplayAngle, closedArea,
} from './edit.js';
import { collectSegments, bestAlignment, currentAlignments } from './parallel.js';
import { fetchBuildings, DEFAULT_BUILDING_HEIGHT } from './buildings.js';
import { fetchParcels, fetchBgt, builtArea, polygonCentroid } from './pdok.js';
import { STENCIL_SHADOW, canHaveHeight, itemHeight } from './shadows.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const COLORS = [
  '#1d2b36', '#6b7780', '#8a6a3f', '#3f7a2e', '#6fa84a', '#a9cf7a',
  '#3d7fb5', '#8fc1e3', '#c0392b', '#e08a2c', '#e6c229', '#8e5bb5', '#d77fa1', '#ffffff',
];

const DEFAULT_SETTINGS = {
  pencilOnly: false,
  penDetected: false,
  rotateGesture: true,
  grid: true,
  snap: true,
  angleSnap: true,
  guidesLocked: true, // tekenmodus: hulpmiddelen liggen vast, verplaatsen met twee vingers
  guides: [],
  lastDoc: null,
  state: null,
};

const DEFAULT_STATE = {
  tool: 'draw',
  brush: 'pen',
  color: '#1d2b36',
  widths: Object.fromEntries(Object.entries(BRUSHES).map(([k, b]) => [k, b.width])),
  opacity: 1,
  smoothing: 0.5,
  shapeWidth: 0.35,
  fill: false,
  hatch: 'none',
  textSize: 3.5,
  eraserSize: 14,
  stencil: 'loofboom',
  stencilSizes: {},
  stencilHeights: {},
  shapeHeight: 0,
  stencilOwnColor: false,
  wallThickness: 0.3,
};

// Gereedschappen waarvan de invoer langs een liniaal/driehoek/gradenboog wordt geleid
const GUIDE_TOOLS = new Set(['draw', 'eraser', 'line', 'rect', 'circle', 'polygon', 'wall', 'cable', 'area', 'dim', 'calibrate']);

class App {
  constructor() {
    this.settings = loadSettings(DEFAULT_SETTINGS);
    this.state = { ...DEFAULT_STATE, ...(this.settings.state || {}) };
    this.state.widths = { ...DEFAULT_STATE.widths, ...(this.state.widths || {}) };
    this.cam = new Camera();
    this.store = new Store(newDoc());
    this.selection = new Set();
    this.guides = new Map();
    this.canvas = $('#canvas');
    this.ctx = this.canvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.baseCtx = this.base.getContext('2d');
    this.dpr = 1;
    this.width = 1;
    this.height = 1;
    this.baseDirty = true;
    this.renderQueued = false;
    this.saveTimer = null;

    this.tools = {
      draw: new DrawTool(this),
      eraser: new EraserTool(this),
      lasso: new SelectTool(this),
      line: new ShapeTool(this, 'line'),
      rect: new ShapeTool(this, 'rect'),
      circle: new ShapeTool(this, 'circle'),
      polygon: new ShapeTool(this, 'polygon'),
      wall: new WallTool(this),
      cable: new CableTool(this),
      area: new ShapeTool(this, 'area'),
      dim: new DimTool(this),
      text: new TextTool(this),
      stencil: new StencilTool(this),
      calibrate: new CalibrateTool(this),
      plant: new PlantTool(this),
      pave: new PaveTool(this),
      pan: new PanTool(this),
    };

    for (const g of this.settings.guides || []) {
      // vroegere tweede driehoek (30°/60°) wordt de ene instelbare driehoek
      const type = g.type === 'tri30' ? 'tri45' : g.type;
      if (GUIDE_TYPES[type] && !this.guides.has(type)) this.guides.set(type, new Guide(type, g.x, g.y, g.rot, g));
    }

    setAssetLoadHandler(() => { this.baseDirty = true; this.requestRender(); });
    this.store.on((evt) => this.onStoreChange(evt));

    hydrateIcons();
    this.sun = new SunPanel(this);
    this.plantPanel = new PlantPanel(this);
    this.gardenPanel = new GardenPanel(this);
    this.pavePanel = new PavePanel(this);
    this.setupPlantMenu();
    this.setupCanvas();
    this.setupInput();
    this.setupUI();
    this.setTool(this.state.tool, true);
    // Esveld-catalogus (primaire leverancier) op de achtergrond laden
    // plus de Nederlandse namenlijst (Naktuinbouw) en de RHS-aanbevelingen (als die op dit apparaat staan)
    const esv = Promise.all([loadNames(), loadEsveld().catch((err) => console.warn('Esveld:', err.message || err))])
      .then(() => { applyNames(); return loadAgm(); })
      .then(() => { applyAgm(); this.plantPanel.refresh(); this.gardenPanel.refresh(); })
      .catch((err) => console.warn('Plantenbronnen:', err.message || err));
    Promise.allSettled([this.openInitialDoc(), esv]).finally(() => { this.ready = true; }); // tests wachten hierop
    this.registerServiceWorker();
  }

  get tool() {
    return this.tools[this.state.tool];
  }

  // ================================================================ documenten

  async openInitialDoc() {
    let doc = null;
    try {
      if (this.settings.lastDoc) doc = await loadDoc(this.settings.lastDoc);
      if (!doc) {
        const list = await listDocs();
        if (list.length) doc = await loadDoc(list[0].id);
      }
    } catch (err) {
      console.warn('Opslag niet beschikbaar', err);
    }
    this.openDoc(doc || newDoc(), !doc);
  }

  openDoc(doc, isNew = false) {
    this.tool.cancel();
    this.selection.clear();
    doc.assets = doc.assets || {};
    doc.grid = doc.grid || 1;
    doc.gridAt = Math.max(0, Math.min((doc.layers || []).length, doc.gridAt || 0));
    doc.gridOpacity = doc.gridOpacity ?? 0.5;
    if (!doc.manualDims) {
      // Maten werden vroeger automatisch bij lijnen en vormen gezet; dat is nu een apart gereedschap.
      for (const l of doc.layers || []) {
        for (const i of l.items) {
          if (i.type === 'stroke' || i.type === 'shape') { delete i.dims; delete i.dimSide; delete i.dimEdges; delete i.area; }
        }
      }
      doc.manualDims = true;
    }
    doc.scale = doc.scale || 100;
    migratePlanting(doc);
    cleanMergedShapes(doc);
    migrateOpenings(doc);
    this.store.load(doc);
    // andere tekening: hulpmiddelen blijven waar ze op het scherm liggen en hechten aan deze tekening
    for (const g of this.guides.values()) g.world = null;
    if (doc.view) this.cam.set(doc.view);
    else { this.cam.rot = 0; this.fitView(true); } // nieuwe tekening: noorden boven
    this.settings.lastDoc = doc.id;
    this.persistSettings();
    $('#doc-name').value = doc.name;
    if (this.sun.active) { this.sun.render(); this.sun.onDocChange(); }
    this.plantPanel.refresh();
    this.gardenPanel?.refresh();
    this.pavePanel.refresh();
    this.refreshAll();
    if (isNew) this.scheduleSave();
  }

  refreshAll() {
    this.baseDirty = true;
    this.renderLayers();
    this.updateUndoButtons();
    this.updateSelectionUI();
    this.updateStatus();
    this.requestRender();
  }

  onStoreChange(evt) {
    this.segCache = null;
    this.docVersion = (this.docVersion || 0) + 1;
    this.baseDirty = true;
    this.requestRender();
    if (evt.type === 'load') return;
    if (evt.label === 'live') return;
    // selectie opschonen (bijv. na ongedaan maken)
    for (const id of [...this.selection]) if (!this.store.findItem(id)) this.selection.delete(id);
    this.renderLayers();
    this.updateUndoButtons();
    this.updateSelectionUI();
    this.updateStatus();
    if ($('#doc-name').value !== this.store.doc.name) $('#doc-name').value = this.store.doc.name;
    this.sun.onDocChange();
    this.plantPanel.refresh();
    this.gardenPanel?.refresh();
    this.pavePanel.refresh();
    this.scheduleSave();
  }

  scheduleSave() {
    clearTimeout(this.saveTimer);
    $('#save-state').textContent = 'Opslaan…';
    this.saveTimer = setTimeout(() => this.saveNow(), 900);
  }

  async saveNow() {
    clearTimeout(this.saveTimer);
    const doc = this.store.doc;
    doc.view = this.cam.toJSON();
    try {
      await saveDoc(doc, this.thumbnail());
      $('#save-state').textContent = 'Opgeslagen';
    } catch (err) {
      console.error(err);
      $('#save-state').textContent = 'Niet opgeslagen!';
      this.toast('Opslaan mislukt: ' + (err?.message || err));
    }
  }

  thumbnail() {
    const doc = this.store.doc;
    const box = contentBox(doc);
    const c = document.createElement('canvas');
    c.width = 300;
    c.height = 200;
    const cam = new Camera();
    if (box) cam.fitBox(box, 300, 200, 12);
    else { cam.zoom = 10; cam.x = 150; cam.y = 100; }
    try {
      renderScene(c.getContext('2d'), { doc, cam, width: 300, height: 200, dpr: 1, background: '#ffffff' });
      return c.toDataURL('image/jpeg', 0.7);
    } catch {
      return null;
    }
  }

  persistSettings() {
    this.settings.state = this.state;
    this.settings.guides = [...this.guides.values()].map((g) => g.toJSON());
    saveSettings(this.settings);
  }

  // ================================================================ weergave

  setupCanvas() {
    const resize = () => {
      const rect = this.canvas.getBoundingClientRect();
      const oldW = this.width, oldH = this.height;
      this.dpr = Math.min(window.devicePixelRatio || 1, 3);
      this.width = Math.max(1, rect.width);
      this.height = Math.max(1, rect.height);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.base.width = this.canvas.width;
      this.base.height = this.canvas.height;
      // middelpunt behouden
      if (oldW > 1) {
        this.cam.x += (this.width - oldW) / 2;
        this.cam.y += (this.height - oldH) / 2;
      }
      setGuideView(this.width, this.height);
      for (const g of this.guides.values()) g.sync(this.cam);
      this.baseDirty = true;
      this.render();
    };
    new ResizeObserver(resize).observe(this.canvas);
    resize();
  }

  requestRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  cameraChanged() {
    // hulpmiddelen liggen vast op de tekening: schermpositie opnieuw afleiden
    for (const g of this.guides.values()) g.sync(this.cam);
    this.baseDirty = true;
    this.requestRender();
    this.updateStatus();
    clearTimeout(this.viewTimer);
    this.viewTimer = setTimeout(() => {
      if (this.guides.size) this.persistSettings();
      this.store.doc.view = this.cam.toJSON();
      this.scheduleSave();
    }, 1500);
  }

  render() {
    const { ctx, dpr, width, height, cam } = this;
    const doc = this.store.doc;
    if (this.baseDirty) {
      renderScene(this.baseCtx, { doc, cam, width, height, dpr, minLabelPx: 12, month: this.plantPanel.month, plantView: this.state.plantView, plantViews: this.state.plantViews, layerMax: this.plantPanel.layerMax ?? null, grid: this.settings.grid ? { size: doc.grid || 1, at: doc.gridAt || 0, opacity: doc.gridOpacity ?? 0.5 } : null });
      this.sun.drawBase(this.baseCtx);
      this.baseDirty = false;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.base, 0, 0);

    const rc = { doc, scale: doc.scale, zoom: cam.zoom, dpr, minPx: 12, month: this.plantPanel.month, plantView: this.state.plantView || 'planten', plantViews: this.state.plantViews, layerMax: this.plantPanel.layerMax ?? null, ...plantContext(doc) };
    ctx.save();
    cam.apply(ctx, dpr);
    this.tool.drawWorld(ctx, rc);
    ctx.restore();

    const activeGuide = this.guideDrag?.guide || this.guideBarFor;
    for (const g of this.guides.values()) {
      g.sync(cam);
      g.draw(ctx, cam, dpr, g === activeGuide, this.settings.guidesLocked);
    }
    this.drawAlignment(ctx);
    this.drawRotateRing(ctx);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.tool.drawScreen(ctx);
    ctx.restore();
    renderScaleBar(ctx, cam, width, height, dpr);
    this.sun.drawOverlay(ctx);
  }

  /** Indicatoren blijven na het loslaten nog even zichtbaar. */
  lingerAlign() {
    this.alignUntil = performance.now() + 1600;
    clearTimeout(this.alignTimer);
    this.alignTimer = setTimeout(() => { this.alignGuide = null; this.requestRender(); }, 1650);
  }

  /** Markeer lijnen waarmee het hulpmiddel evenwijdig (∥) of haaks (⊥) ligt, met de afstand. */
  drawAlignment(ctx) {
    const g = this.alignGuide;
    if (!g || !this.guides.has(g.type)) return;
    const active = this.mode === 'guide' || this.mode === 'guide2' || performance.now() < (this.alignUntil || 0);
    if (!active) return;
    const al = currentAlignments(g, this.cam, this.segments());
    if (!al.length) return;
    const { cam, dpr } = this;
    const color = '#d6336c';
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const a of al) {
      const A = cam.toScreen(a.seg.a), B = cam.toScreen(a.seg.b);
      ctx.strokeStyle = 'rgba(214, 51, 108, 0.55)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(m[0], m[1], 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(a.kind === 'perp' ? '⊥' : '∥', m[0], m[1] + 1);
    }
    // afstand tot de dichtstbijzijnde evenwijdige lijn
    const par = al.filter((a) => a.kind === 'parallel');
    if (par.length) {
      const a = par.reduce((mn, x) => (Math.abs(x.offset) < Math.abs(mn.offset) ? x : mn));
      const c = cam.toWorld([g.x, g.y]);
      const proj = (p, l) => {
        const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], L = dx * dx + dy * dy || 1;
        const t = ((p[0] - l.a[0]) * dx + (p[1] - l.a[1]) * dy) / L;
        return [l.a[0] + dx * t, l.a[1] + dy * t];
      };
      const q = cam.toScreen(proj(c, a.seg)), r = cam.toScreen(proj(c, a.edge));
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(r[0], r[1]); ctx.stroke();
      ctx.setLineDash([]);
      const d = Math.abs(a.offset);
      const text = d * cam.zoom < 1.5 ? '∥ in lijn' : `∥ ${formatLength(d, this.store.doc.scale)}`;
      ctx.font = '600 13px system-ui, -apple-system, sans-serif';
      const w = ctx.measureText(text).width + 14;
      const mx = (q[0] + r[0]) / 2, my = (q[1] + r[1]) / 2;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(mx - w / 2, my - 12, w, 24, 12) : ctx.rect(mx - w / 2, my - 12, w, 24);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, mx, my + 1);
    }
    ctx.restore();
  }

  fitView(defaultIfEmpty = false) {
    // de draaiing van het beeld blijft staan
    const rot = this.cam.rot;
    const box = contentBox(this.store.doc, rot);
    if (box) this.cam.fitBox(box, this.width, this.height, 50, rot);
    else if (defaultIfEmpty || !box) this.cam.fitBox({ minX: -10, minY: -7, maxX: 10, maxY: 7 }, this.width, this.height, 30, rot);
    this.cameraChanged();
  }

  // ================================================================ invoer

  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  makeEvent(e, s) {
    let guided = false;
    if (this.activeGuideSnap && !(this.tool.guideAnchorOnly && this.guideAnchored)) {
      s = this.activeGuideSnap.project(s);
      guided = true;
    }
    return {
      s,
      guided,
      w: this.cam.toWorld(s),
      pressure: e.pressure,
      pointerType: e.pointerType,
      time: e.timeStamp,
      shift: e.shiftKey,
      // erbij selecteren: Shift, Ctrl of Cmd ingedrukt, of de knop "Meer selecteren" aan
      add: e.shiftKey || e.ctrlKey || e.metaKey || !!this.state.selAdd,
    };
  }

  setupInput() {
    const c = this.canvas;
    this.pointers = new Map();
    this.mode = null;
    this.spaceDown = false;

    c.addEventListener('pointerdown', (e) => { this.flushNudge(); this.onPointerDown(e); });
    c.addEventListener('pointermove', (e) => this.onPointerMove(e));
    c.addEventListener('pointerup', (e) => this.onPointerUp(e));
    c.addEventListener('pointercancel', (e) => this.onPointerUp(e));
    c.addEventListener('pointerleave', (e) => {
      if (!this.pointers.has(e.pointerId) && this.tool.cur) { this.tool.cur = null; this.requestRender(); }
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });

    // Safari op de Mac: knijpen/draaien op het trackpad
    let gStart = null;
    c.addEventListener('gesturestart', (e) => {
      e.preventDefault();
      if (this.pointers.size) return;
      gStart = { zoom: this.cam.zoom, rot: this.cam.rot, s: this.pos(e) };
    });
    c.addEventListener('gesturechange', (e) => {
      e.preventDefault();
      if (!gStart || this.pointers.size) return;
      this.cam.zoomAt(gStart.s[0], gStart.s[1], (gStart.zoom * e.scale) / this.cam.zoom);
      if (this.settings.rotateGesture && e.rotation) {
        this.cam.rotateAt(gStart.s[0], gStart.s[1], gStart.rot + e.rotation * DEG - this.cam.rot);
      }
      this.cameraChanged();
    });
    c.addEventListener('gestureend', (e) => { e.preventDefault(); gStart = null; });
    document.addEventListener('gesturestart', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => this.onKey(e, true));
    // toetsen kunnen 'blijven hangen' als het venster de focus verliest
    window.addEventListener('blur', () => { this.rotKey = false; this.spaceDown = false; if (!this.rotDrag) this.canvas.style.cursor = ''; });
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('beforeunload', () => { this.store.doc.view = this.cam.toJSON(); this.saveNow(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveNow(); });
  }

  onPointerDown(e) {
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ok */ }
    const s = this.pos(e);
    if (e.pointerType === 'pen' && !this.settings.penDetected) {
      this.settings.penDetected = true;
      this.settings.pencilOnly = true;
      this.persistSettings();
      this.syncSettingsUI();
      this.toast('Apple Pencil herkend: tekenen met de Pencil, verschuiven en zoomen met je vingers.');
    }
    this.pointers.set(e.pointerId, { s, start: s, type: e.pointerType, t: e.timeStamp });

    // De Pencil heeft altijd voorrang: een vinger die een hulpmiddel vasthoudt of een rustende
    // handpalm blijft liggen (wordt genegeerd) en de Pencil tekent gewoon.
    if (e.pointerType === 'pen' && this.mode && this.mode !== 'tool') {
      if (this.mode === 'guide' || this.mode === 'guide2') this.persistSettings();
      this.mode = null;
      this.nav = null;
      this.guideDrag = null;
      this.startToolOrGuide(e, s);
      return;
    }

    if (this.mode === 'nav') {
      // twee vingers op (of rond) een hulpmiddel: dat hulpmiddel knijpen/draaien i.p.v. de tekening
      const g = e.pointerType === 'touch' && this.pointers.size === 2 && !this.nav?.moved ? this.guideUnderPinch() : null;
      if (g) this.startGuide2(g);
      else this.startNav(true);
      return;
    }
    if (this.mode === 'tool' && e.pointerType === 'touch' && this.pointers.size === 2) {
      const tp = this.pointers.get(this.toolPointer);
      if (tp && tp.type === 'touch' && (e.timeStamp - tp.t < 500 || dist(tp.s, tp.start) < 40)) {
        this.tool.cancel();
        this.activeGuideSnap = null;
        const g = this.guideUnderPinch();
        if (g) {
          this.toolPointer = null;
          this.startGuide2(g);
          this.requestRender();
          return;
        }
        this.mode = 'nav';
        this.toolPointer = null;
        this.startNav();
        this.requestRender();
      }
      return;
    }
    if (this.mode === 'guide' && e.pointerType === 'touch' && this.pointers.size === 2) {
      this.startGuide2(this.guideDrag.guide);
      return;
    }
    if (this.mode) return;
    this.startToolOrGuide(e, s);
  }

  /** Begin een handeling voor een nieuwe aanraking: hulpmiddel verplaatsen, navigeren of tekenen. */
  startToolOrGuide(e, s) {
    // beeld traploos draaien om het midden van het scherm:
    // D ingedrukt + slepen (muis of trackpad), of Alt/⌥, Shift, Ctrl of Cmd + rechtermuisknop slepen
    const rightMod = e.pointerType === 'mouse' && e.button === 2 && (e.altKey || e.shiftKey || e.ctrlKey || e.metaKey);
    if (rightMod || (this.rotKey && e.pointerType !== 'touch')) {
      const c = [this.width / 2, this.height / 2];
      this.mode = 'rotate';
      this.rotDrag = { c, last: Math.atan2(s[1] - c[1], s[0] - c[0]), raw: this.cam.rot, id: e.pointerId, cur: s };
      this.requestRender();
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    const touchNav = e.pointerType === 'touch' && this.settings.pencilOnly;
    const mouseNav = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || this.spaceDown);
    const locked = this.settings.guidesLocked;
    const guidesTool = GUIDE_TOOLS.has(this.state.tool);

    // Verplaatsmodus: grepen, dan tekenen langs een rand, dan het hulpmiddel verslepen.
    // Tekenmodus: één vinger/Pencil/muis verplaatst nooit een hulpmiddel (dat gaat met twee vingers).
    if (!locked) {
      const guides = [...this.guides.values()].reverse();
      for (const g of guides) g.sync(this.cam);
      let guideHit = null;
      for (const g of guides) {
        const grip = g.gripAt(s);
        if (grip) { guideHit = { g, hit: grip }; break; }
      }
      if (!guideHit) {
        for (const g of guides) {
          if (!touchNav && !mouseNav && guidesTool && g.snapAt(s)) break;
          const hit = g.hit(s);
          if (hit) { guideHit = { g, hit }; break; }
        }
      }
      if (guideHit) {
        const { g, hit } = guideHit;
        this.mode = 'guide';
        this.guideDrag = {
          guide: g, kind: hit, startS: s, x: g.x, y: g.y, rot: g.rot, size: g.size, worldR: g.worldR, moved: false, id: e.pointerId,
        };
        if (hit === 'angle') {
          this.guideDrag.corner = g.toScreen(g.poly[0]);
          this.guideDrag.w0 = g.poly[1][0] - g.poly[0][0];
        }
        this.requestRender();
        return;
      }
    }
    if (this.guideBarFor && !this.guideSnapAt(s)) this.showGuideBar(null);

    if (touchNav || mouseNav) {
      this.mode = 'nav';
      this.startNav();
      return;
    }
    this.mode = 'tool';
    this.toolPointer = e.pointerId;
    this.activeGuideSnap = guidesTool ? this.guideSnapAt(s, locked) : null;
    this.guideAnchored = false;
    this.tool.down(this.makeEvent(e, s));
    this.guideAnchored = true;
    this.requestRender();
  }

  onPointerMove(e) {
    const p = this.pointers.get(e.pointerId);
    const s = this.pos(e);
    if (!p) {
      if (!this.mode) {
        this.sun.hoverAt(this.makeEvent(e, s));
        this.tool.hover(this.makeEvent(e, s));
        if ((this.state.tool === 'polygon' || this.state.tool === 'wall' || this.state.tool === 'cable') && this.tool.poly) this.tool.move(this.makeEvent(e, s));
        if (this.tool.cur !== undefined || this.tool.poly) this.requestRender();
      }
      return;
    }
    p.s = s;
    if (dist(p.s, p.start) > 10 && this.nav) this.nav.moved = true;
    switch (this.mode) {
      case 'tool': {
        if (e.pointerId !== this.toolPointer) return;
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        if (list.length > 1) for (const ce of list) this.tool.move(this.makeEvent(ce, this.pos(ce)));
        else this.tool.move(this.makeEvent(e, s));
        this.requestRender();
        break;
      }
      case 'nav':
        this.updateNav();
        break;
      case 'rotate':
        if (e.pointerId === this.rotDrag?.id) this.updateRotateDrag(s);
        break;
      case 'guide':
        this.updateGuideDrag(s);
        break;
      case 'guide2':
        this.updateGuide2();
        break;
    }
  }

  onPointerUp(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    const s = this.pos(e);
    switch (this.mode) {
      case 'rotate':
        if (e.pointerId !== this.rotDrag?.id) break;
        this.mode = null;
        this.rotDrag = null;
        this.canvas.style.cursor = this.rotKey ? 'alias' : '';
        this.cam.rot = normAngle(this.cam.rot); // na een hele slag rond: hoek weer binnen ±180°
        this.cameraChanged();
        break;
      case 'tool':
        if (e.pointerId !== this.toolPointer) break;
        if (e.type === 'pointercancel') this.tool.cancel();
        else this.tool.up(this.makeEvent(e, s));
        this.mode = null;
        this.toolPointer = null;
        this.activeGuideSnap = null;
        break;
      case 'nav':
        if (this.pointers.size === 0) {
          const n = this.nav;
          if (n && !n.moved && n.maxPointers >= 2 && e.timeStamp - n.t0 < 350) {
            if (n.maxPointers === 2) { this.store.undo(); this.toast('Ongedaan gemaakt', 900); }
            else if (n.maxPointers >= 3) { this.store.redo(); this.toast('Opnieuw', 900); }
          }
          this.mode = null;
          this.nav = null;
        } else {
          this.startNav(true);
        }
        break;
      case 'guide': {
        const gd = this.guideDrag;
        this.lingerAlign();
        if (gd && !gd.moved) this.showGuideBar(this.guideBarFor === gd.guide && gd.kind === 'move' ? null : gd.guide);
        else if (this.guideBarFor) this.updateGuideBarValues();
        this.mode = null;
        this.guideDrag = null;
        this.persistSettings();
        break;
      }
      case 'guide2':
        if (this.pointers.size === 0) {
          this.mode = null;
          this.guideDrag = null;
          this.persistSettings();
          this.lingerAlign();
          if (this.guideBarFor) this.updateGuideBarValues();
        }
        break;
    }
    this.requestRender();
  }

  startNav(keep = false) {
    const pts = [...this.pointers.entries()].slice(0, 2);
    const prev = keep ? this.nav : null;
    this.nav = {
      ids: pts.map(([id]) => id),
      t0: prev ? prev.t0 : performance.now(),
      maxPointers: Math.max(this.pointers.size, prev ? prev.maxPointers : 0),
      moved: prev ? prev.moved : false,
    };
    if (pts.length === 1) {
      this.nav.last = pts[0][1].s;
    } else {
      this.nav.A = this.cam.toWorld(pts[0][1].s);
      this.nav.B = this.cam.toWorld(pts[1][1].s);
    }
  }

  updateNav() {
    const n = this.nav;
    if (!n) return;
    n.maxPointers = Math.max(n.maxPointers, this.pointers.size);
    if (n.ids.length === 1) {
      const p = this.pointers.get(n.ids[0]);
      if (!p) return;
      this.cam.x += p.s[0] - n.last[0];
      this.cam.y += p.s[1] - n.last[1];
      n.last = p.s;
    } else {
      const a = this.pointers.get(n.ids[0]), b = this.pointers.get(n.ids[1]);
      if (!a || !b) return;
      this.cam.fitTwoPoints(n.A, n.B, a.s, b.s, this.settings.rotateGesture);
      if (this.settings.rotateGesture) {
        // klik vast bij noorden boven en elke 90° daarvandaan
        const north = -((this.store.doc.northDeg || 0) * Math.PI) / 180;
        const off = normAngle(this.cam.rot - north);
        const snap = Math.round(off / (Math.PI / 2)) * (Math.PI / 2);
        if (Math.abs(off - snap) < 3 * DEG && Math.abs(off - snap) > 1e-9) {
          this.cam.rot = north + snap;
          this.cam.fitTwoPoints(n.A, n.B, a.s, b.s, false);
        }
      }
    }
    this.cameraChanged();
  }

  /** Draaicirkel in het midden tijdens het draaien: noordrichting, de hand en de hoek. */
  drawRotateRing(ctx) {
    const d = this.rotDrag;
    if (!d) return;
    const [cx, cy] = d.c, R = 74;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeStyle = 'rgba(47,93,58,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // noorden op het scherm
    const n = this.northScreenRad();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(n) * (R - 6), cy - Math.cos(n) * (R - 6));
    ctx.lineTo(cx + Math.sin(n + 0.18) * (R - 26), cy - Math.cos(n + 0.18) * (R - 26));
    ctx.lineTo(cx + Math.sin(n - 0.18) * (R - 26), cy - Math.cos(n - 0.18) * (R - 26));
    ctx.closePath(); ctx.fill();
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', cx + Math.sin(n) * (R + 12), cy - Math.cos(n) * (R + 12));
    // lijn naar de muis
    ctx.strokeStyle = 'rgba(29,43,54,0.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(d.cur[0], d.cur[1]); ctx.stroke();
    ctx.setLineDash([]);
    const deg = Math.round(this.viewAngleDeg() * 10) / 10;
    ctx.fillStyle = '#1d2b36';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(deg === 0 ? 'Noorden boven' : `${String(deg).replace('.', ',')}°`, cx, cy);
    ctx.restore();
  }

  /** Traploos draaien: de hoek van de muis rond het midden van het scherm, met een lichte magneet bij noorden en elke 90°. */
  updateRotateDrag(s) {
    const d = this.rotDrag;
    if (!d) return;
    d.cur = s;
    if (Math.hypot(s[0] - d.c[0], s[1] - d.c[1]) < 12) return; // vlak bij het midden is de hoek onrustig
    const a = Math.atan2(s[1] - d.c[1], s[0] - d.c[0]);
    d.raw += normAngle(a - d.last); // optellen, zodat ook een hele slag rond kan
    d.last = a;
    let rot = d.raw;
    const north = -((this.store.doc.northDeg || 0) * Math.PI) / 180;
    const off = normAngle(rot - north);
    const snap = Math.round(off / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(off - snap) < 1 * DEG) rot = north + snap;
    this.cam.rotateAt(d.c[0], d.c[1], normAngle(rot - this.cam.rot));
    this.cameraChanged();
  }

  updateGuideDrag(s) {
    const d = this.guideDrag;
    if (!d) return;
    if (dist(s, d.startS) > 4) d.moved = true;
    if (!d.moved) return;
    const g = d.guide;
    if (d.kind === 'move') {
      g.x = d.x + s[0] - d.startS[0];
      g.y = d.y + s[1] - d.startS[1];
      if (g.type === 'protractor') {
        // middelpunt snapt aan eindpunten, handig om bogen rond een punt te tekenen
        const snap = snapPoint(this, this.cam.toWorld([g.x, g.y]));
        if (snap.kind === 'point') [g.x, g.y] = this.cam.toScreen(snap.p);
      }
    } else if (d.kind === 'angle') {
      // hoogte boven de basis bepaalt de hoek; de rechte hoek blijft op zijn plek
      const v = rotate([s[0] - d.corner[0], s[1] - d.corner[1]], -g.rot);
      let deg = Math.atan2(Math.max(1, -v[1]), d.w0) / DEG;
      const near = Math.round(deg / 15) * 15;
      deg = Math.abs(deg - near) < 1.5 ? near : Math.round(deg);
      deg = Math.min(85, Math.max(5, deg));
      const t = Math.tan(deg * DEG);
      g.angle = deg;
      g.size = t <= 1 ? d.w0 : d.w0 * t;
      g.build();
      const c = g.toScreen(g.poly[0]);
      g.x += d.corner[0] - c[0];
      g.y += d.corner[1] - c[1];
      if (this.guideBarFor === g) this.updateGuideBarValues();
    } else if (d.kind === 'resize') {
      const c = [g.x, g.y];
      if (g.type === 'protractor') {
        const r0 = dist(d.startS, c), r1 = dist(s, c);
        const step = Math.max(0.05, niceStep(20 / this.cam.zoom) / 2);
        g.worldR = Math.max(step, Math.round((d.worldR * r1 / Math.max(r0, 1)) / step) * step);
      } else {
        g.size = Math.min(1600, Math.max(120, d.size * dist(s, c) / Math.max(dist(d.startS, c), 1)));
      }
      g.zoom = null;
      g.build();
      if (this.guideBarFor === g) this.updateGuideBarValues();
    } else {
      if (!d.pivot) d.pivot = this.guidePivot(g);
      const c = d.pivot;
      const a0 = Math.atan2(d.startS[1] - c[1], d.startS[0] - c[0]);
      const a1 = Math.atan2(s[1] - c[1], s[0] - c[0]);
      const rot = this.snapGuideRot(d.rot + a1 - a0, g);
      const o = rotate([d.x - c[0], d.y - c[1]], rot - d.rot);
      g.rot = rot;
      g.x = c[0] + o[0];
      g.y = c[1] + o[1];
      if (this.guideBarFor === g) this.updateGuideBarValues();
    }
    if (d.kind === 'move' && g.type !== 'protractor') this.snapGuideOffset(g);
    this.alignGuide = g;
    this.requestRender();
  }

  /** Draaipunt op het scherm: bij de liniaal het midden van het zichtbare deel van de rand. */
  guidePivot(g) {
    return g.type === 'ruler' ? g.toScreen([(g.t0 + g.t1) / 2, 0]) : [g.x, g.y];
  }

  /** Evenwijdig liggende liniaal: afstand tot de dichtstbijzijnde lijn op ronde maten laten klikken. */
  snapGuideOffset(g) {
    const al = currentAlignments(g, this.cam, this.segments()).filter((a) => a.kind === 'parallel');
    if (!al.length) return;
    const a = al.reduce((m, x) => (Math.abs(x.offset) < Math.abs(m.offset) ? x : m));
    const zoom = this.cam.zoom;
    const step = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 25].find((v) => v * zoom >= 18) || 50;
    const snapped = Math.round(a.offset / step) * step;
    const delta = snapped - a.offset;
    if (Math.abs(delta) * zoom > 7) return;
    const dx = a.seg.b[0] - a.seg.a[0], dy = a.seg.b[1] - a.seg.a[1], len = Math.hypot(dx, dy) || 1;
    const n = [(-dy / len) * delta, (dx / len) * delta];
    const s0 = this.cam.toScreen([0, 0]), s1 = this.cam.toScreen(n);
    g.x += s1[0] - s0[0];
    g.y += s1[1] - s0[1];
  }

  /** Rechte lijnen in de tekening (gecachet per documentwijziging en zoomniveau). */
  segments() {
    const key = Math.round(Math.log2(this.cam.zoom) * 2);
    if (!this.segCache || this.segCache.key !== key) {
      this.segCache = { key, segs: collectSegments(this.store.doc, 24 / this.cam.zoom) };
    }
    return this.segCache.segs;
  }

  snapGuideRot(rot, g = null) {
    // eerst: magnetisch evenwijdig (of haaks) aan een bestaande lijn
    if (g && g.type !== 'protractor') {
      const old = g.rot;
      g.rot = rot;
      const best = bestAlignment(g, this.cam, this.segments(), 3 * DEG);
      g.rot = old;
      if (best) return rot - best.diff;
    }
    const world = -(rot - this.cam.rot);
    const step = 15 * DEG;
    const snapped = Math.round(world / step) * step;
    if (Math.abs(normAngle(world - snapped)) < 2.5 * DEG) return this.cam.rot - snapped;
    // anders afronden op hele graden
    return this.cam.rot - Math.round(world / DEG) * DEG;
  }

  /** Hulpmiddel onder een van de twee vingers of onder het midden ertussen. */
  guideUnderPinch() {
    const pts = [...this.pointers.values()].slice(0, 2).map((p) => p.s);
    if (pts.length < 2) return null;
    const mid = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
    const guides = [...this.guides.values()].reverse();
    for (const g of guides) {
      g.sync(this.cam);
      if ([mid, ...pts].some((p) => g.hit(p))) return g;
    }
    return null;
  }

  startGuide2(g) {
    const pts = [...this.pointers.values()].slice(0, 2);
    this.mode = 'guide2';
    this.nav = null;
    this.guideDrag = {
      guide: g, s1: pts[0].s, s2: pts[1].s, x: g.x, y: g.y, rot: g.rot, size: g.size, worldR: g.worldR,
      ids: [...this.pointers.keys()].slice(0, 2),
    };
    this.requestRender();
  }

  updateGuide2() {
    const d = this.guideDrag;
    const a = this.pointers.get(d.ids[0]), b = this.pointers.get(d.ids[1]);
    if (!a || !b) return;
    const g = d.guide;
    // draaien
    const ang0 = Math.atan2(d.s2[1] - d.s1[1], d.s2[0] - d.s1[0]);
    const ang1 = Math.atan2(b.s[1] - a.s[1], b.s[0] - a.s[0]);
    g.rot = this.snapGuideRot(d.rot + ang1 - ang0, g);
    const dr = g.rot - d.rot;
    // knijpen = groter/kleiner (niet voor de liniaal)
    let f = dist(a.s, b.s) / Math.max(1, dist(d.s1, d.s2));
    if (g.type === 'protractor') {
      const step = Math.max(0.05, niceStep(20 / this.cam.zoom) / 2);
      g.worldR = Math.max(step, Math.round((d.worldR * f) / step) * step);
      f = g.worldR / d.worldR;
      g.zoom = null;
      g.sync(this.cam);
    } else if (g.type !== 'ruler') {
      g.size = Math.min(1600, Math.max(120, d.size * f));
      f = g.size / d.size;
      g.build();
    } else {
      f = 1;
    }
    // positie volgt het midden tussen de vingers
    const mid0 = [(d.s1[0] + d.s2[0]) / 2, (d.s1[1] + d.s2[1]) / 2];
    const mid1 = [(a.s[0] + b.s[0]) / 2, (a.s[1] + b.s[1]) / 2];
    const off = rotate([(d.x - mid0[0]) * f, (d.y - mid0[1]) * f], dr);
    g.x = mid1[0] + off[0];
    g.y = mid1[1] + off[1];
    if (g.type !== 'protractor') this.snapGuideOffset(g);
    this.alignGuide = g;
    if (this.guideBarFor === g) this.updateGuideBarValues();
    this.requestRender();
  }

  /** Instellingenbalk voor een hulpmiddel (hoek, maat, diameter). null = verbergen. */
  showGuideBar(g) {
    const bar = $('#guide-bar');
    this.guideBarFor = g && this.guides.get(g.type) === g ? g : null;
    if (!this.guideBarFor) {
      bar.hidden = true;
      this.requestRender();
      return;
    }
    const field = (key, label, unit) => `<label>${label}<button type="button" class="step" data-step="${key}:-1">−</button><input data-k="${key}" inputmode="decimal"><button type="button" class="step" data-step="${key}:1">+</button>${unit}</label>`;
    let html = `<span>${GUIDE_TYPES[g.type]}</span>`;
    if (g.type === 'tri45') {
      html += field('angle', 'Hoek', '°');
      html += [30, 45, 60].map((a) => `<button type="button" data-preset="${a}">${a}°</button>`).join('') + '<span class="sepv"></span>';
    }
    if (g.type === 'protractor') html += field('diam', 'Diameter', 'm') + '<span class="sepv"></span>';
    html += field('rot', 'Draaiing', '°');
    html += `<button type="button" data-act="remove" title="Weghalen">${icon('trash', 20)}</button>`;
    html += `<button type="button" data-act="close" title="Sluiten">${icon('check', 20)}</button>`;
    bar.innerHTML = html;
    bar.hidden = false;
    for (const input of $$('input', bar)) {
      input.addEventListener('change', () => this.applyGuideValue(input.dataset.k, input.value));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    }
    for (const b of $$('[data-step]', bar)) {
      b.addEventListener('click', () => {
        const [k, dir] = b.dataset.step.split(':');
        const cur = this.guideValue(k);
        const step = k === 'diam' ? Math.max(0.1, niceStep(cur / 20)) : k === 'angle' ? 1 : 1;
        this.applyGuideValue(k, String(Math.round((cur + step * Number(dir)) * 1000) / 1000));
      });
    }
    for (const b of $$('[data-preset]', bar)) b.addEventListener('click', () => this.applyGuideValue('angle', b.dataset.preset));
    $('[data-act="remove"]', bar).addEventListener('click', () => this.toggleGuide(g.type));
    $('[data-act="close"]', bar).addEventListener('click', () => this.showGuideBar(null));
    this.updateGuideBarValues();
    this.requestRender();
  }

  guideValue(k) {
    const g = this.guideBarFor;
    if (k === 'angle') return g.angle;
    if (k === 'diam') return (g.worldR || 0) * 2;
    let deg = (-(g.rot - this.cam.rot) / DEG) % 360;
    if (deg < 0) deg += 360;
    return Math.round(deg * 10) / 10;
  }

  updateGuideBarValues() {
    const bar = $('#guide-bar');
    if (!this.guideBarFor) return;
    const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
    for (const input of $$('input', bar)) {
      if (document.activeElement !== input) input.value = fmt(this.guideValue(input.dataset.k));
    }
  }

  applyGuideValue(k, raw) {
    const g = this.guideBarFor;
    if (!g) return;
    if (k === 'diam') {
      const v = parseLength(raw);
      if (v > 0) {
        g.worldR = v / 2;
        g.zoom = null;
      }
    } else {
      const v = parseFloat(String(raw).replace(',', '.'));
      if (Number.isFinite(v)) {
        if (k === 'angle') {
          const corner = g.toScreen(g.poly[0]);
          const w0 = g.poly[1][0] - g.poly[0][0];
          g.angle = Math.min(85, Math.max(5, v));
          const t = Math.tan(g.angle * DEG);
          g.size = t <= 1 ? w0 : w0 * t;
          g.build();
          const c = g.toScreen(g.poly[0]);
          g.x += corner[0] - c[0];
          g.y += corner[1] - c[1];
        } else {
          const c = this.guidePivot(g);
          const rot = this.cam.rot - v * DEG;
          const o = rotate([g.x - c[0], g.y - c[1]], rot - g.rot);
          g.rot = rot;
          g.x = c[0] + o[0];
          g.y = c[1] + o[1];
          this.alignGuide = g;
          this.lingerAlign();
        }
      }
    }
    this.persistSettings();
    this.updateGuideBarValues();
    this.requestRender();
  }

  onWheel(e) {
    e.preventDefault();
    const s = this.pos(e);
    if (e.altKey) {
      // Alt/Option + scrollen: beeld draaien om de muis, met een klik bij noorden en elke 90°
      const d = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 33 : 1);
      this.cam.rotateAt(s[0], s[1], (-d * 0.15 * Math.PI) / 180);
      const north = -((this.store.doc.northDeg || 0) * Math.PI) / 180;
      const off = normAngle(this.cam.rot - north);
      const snap = Math.round(off / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(off - snap) < 1.5 * DEG) this.cam.rotateAt(s[0], s[1], snap - off);
      this.cameraChanged();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      this.cam.zoomAt(s[0], s[1], Math.exp(-e.deltaY * 0.01));
    } else if (e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 40 && Number.isInteger(e.deltaY))) {
      // muiswiel
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      this.cam.zoomAt(s[0], s[1], Math.exp(-dy * 0.0015));
    } else {
      this.cam.x -= e.deltaX;
      this.cam.y -= e.deltaY;
    }
    this.cameraChanged();
  }

  onKey(e, down) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ($('dialog[open]')) return;
    if (down && e.key.startsWith('Arrow') && this.selection.size && !e.metaKey && !e.ctrlKey) {
      // nudgen: kleine stapjes in de richting van de pijl (op het scherm). 1 cm, Shift 10 cm, Alt 1 mm
      e.preventDefault();
      const step = e.altKey ? 0.001 : e.shiftKey ? 0.1 : 0.01;
      const sd = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (sd) {
        const r = this.cam.rot, c = Math.cos(r), sn = Math.sin(r);
        // schermrichting naar wereld (beeld kan gedraaid zijn)
        this.nudge(step * (sd[0] * c + sd[1] * sn), step * (-sd[0] * sn + sd[1] * c));
      }
      return;
    }
    if (down && this.nudgeTimer && !['Shift', 'Alt', 'Control', 'Meta'].includes(e.key)) this.flushNudge();
    if (e.code === 'Space') {
      this.spaceDown = down;
      this.canvas.style.cursor = down ? 'grab' : '';
      e.preventDefault();
      return;
    }
    if (e.code === 'KeyD' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // D ingedrukt houden + slepen = beeld draaien (werkt ook met een trackpad)
      if (down && !this.rotKey && !this.rotKeyHinted) {
        this.rotKeyHinted = true;
        this.toast('D ingedrukt houden en slepen: beeld draaien rond het midden.', 2500);
      }
      this.rotKey = down;
      if (!this.rotDrag) this.canvas.style.cursor = down ? 'alias' : '';
      e.preventDefault();
      return;
    }
    if (!down) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? this.store.redo() : this.store.undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); this.store.redo(); return; }
    if (mod && k === 'c') { this.copySelection(); return; }
    if (mod && k === 'v') { this.pasteClipboard(); return; }
    if (mod && k === 'd') { e.preventDefault(); this.selectionAction('duplicate'); return; }
    if (mod && k === 'g') { e.preventDefault(); this.selectionAction(e.shiftKey ? 'ungroup' : 'group'); return; }
    if (mod && k === 'a') { e.preventDefault(); this.selectLayer(this.store.doc.activeLayer); return; }
    if (!mod && (e.key === '[' || e.key === ']')) { this.rotateViewBy(e.key === ']' ? 15 : -15); return; }
    if (mod && k === 's') { e.preventDefault(); this.saveNow(); return; }
    if (mod) return;
    if (k === 'delete' || k === 'backspace') { this.selectionAction('delete'); return; }
    if (k === 'escape') {
      this.tool.cancel();
      this.setSelection(new Set());
      this.requestRender();
      return;
    }
    if (k === 'enter' && (this.state.tool === 'polygon' || this.state.tool === 'wall' || this.state.tool === 'cable')) { this.tool.finishPolygon(); return; }
    const map = { p: 'draw', b: 'plant', k: 'pave', e: 'eraser', l: 'lasso', m: 'dim', t: 'text', s: 'stencil', h: 'pan', v: 'area', w: 'wall' };
    if (map[k]) { this.setTool(map[k]); return; }
    if (k === 'r') { this.toggleGuide('ruler'); return; }
    if (k === 'g') { this.toggleGrid(); return; }
    if (k === '0') { this.fitView(); return; }
  }

  // ================================================================ hulpfuncties voor tools

  editableLayer() {
    const layer = this.store.activeLayer;
    if (!layer) return null;
    if (layer.locked) {
      this.toast(`Laag "${layer.name}" is vergrendeld. Ontgrendel hem of kies een andere laag.`);
      return null;
    }
    if (!layer.visible) {
      this.toast(`Laag "${layer.name}" is verborgen.`);
      return null;
    }
    return layer;
  }

  guideSnapAt(s, anywhereInside = false) {
    const guides = [...this.guides.values()].reverse();
    for (const g of guides) {
      g.sync(this.cam);
      const snap = g.snapAt(s, anywhereInside);
      if (snap) return snap;
    }
    return null;
  }

  stencilSize(id) {
    const def = STENCIL_MAP[id];
    const saved = this.state.stencilSizes[id];
    return saved ? { w: saved.w, h: saved.h } : { w: def.w, h: def.h };
  }

  setActiveLayer(id) {
    this.store.doc.activeLayer = id;
    this.renderLayers();
  }

  setSelection(ids) {
    this.selection.clear();
    for (const id of ids) this.selection.add(id);
    // een groep wordt in zijn geheel geselecteerd, behalve de groep die open staat (dubbeltik)
    const gids = new Set();
    for (const id of this.selection) { const g = this.store.findItem(id)?.item.gid; if (g) gids.add(g); }
    if (this.openGroup && !gids.has(this.openGroup)) this.openGroup = null;
    for (const g of gids) {
      if (g === this.openGroup) continue;
      for (const l of this.store.doc.layers) for (const it of l.items) if (it.gid === g) this.selection.add(it.id);
    }
    this.updateSelectionUI();
    this.plantPanel?.refresh();
    this.requestRender();
  }

  // ================================================================ interface

  setupUI() {
    // gereedschap
    for (const b of $$('#toolbar .tool')) b.addEventListener('click', () => this.setTool(b.dataset.tool));
    for (const b of $$('#toolbar .guide-btn')) b.addEventListener('click', () => this.toggleGuide(b.dataset.guide));
    $('#btn-guide-lock').addEventListener('click', () => this.setGuidesLocked(!this.settings.guidesLocked));
    this.syncGuideButtons();

    $('#btn-undo').addEventListener('click', () => { this.flushNudge(); this.store.undo(); });
    $('#btn-redo').addEventListener('click', () => { this.flushNudge(); this.store.redo(); });
    $('#btn-layers').addEventListener('click', () => {
      $('#layers-panel').hidden = !$('#layers-panel').hidden;
      if (!$('#layers-panel').hidden && !$('#plant-panel').hidden) this.plantPanel.close();
      if (!$('#layers-panel').hidden) this.pavePanel.close();
    });
    $('#btn-layers-close').addEventListener('click', () => { $('#layers-panel').hidden = true; });
    $('#btn-layer-add').addEventListener('click', () => this.addLayer());
    $('#btn-fit').addEventListener('click', () => this.fitView());
    $('#btn-north').addEventListener('click', () => this.toggleNorthUp());
    $('#btn-rot-ccw').addEventListener('click', () => this.rotateViewBy(-15));
    $('#btn-rot-cw').addEventListener('click', () => this.rotateViewBy(15));
    $('#rot-info').addEventListener('click', async () => {
      const cur = Math.round(this.viewAngleDeg() * 10) / 10;
      const v = await this.askText('Beeld draaien (graden rechtsom, 0 = noorden boven)', String(cur).replace('.', ','));
      if (v == null) return;
      const deg = parseFloat(String(v).replace(',', '.'));
      if (Number.isFinite(deg)) this.setViewAngleDeg(deg);
    });

    const nameInput = $('#doc-name');
    nameInput.addEventListener('change', () => {
      const v = nameInput.value.trim() || 'Naamloos';
      this.store.mutate((doc) => { doc.name = v; }, 'rename');
    });
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });

    // tekenschaal
    const scaleSel = $('#doc-scale');
    scaleSel.innerHTML = SCALES.map((s) => `<option value="${s}">1:${s}</option>`).join('');
    scaleSel.addEventListener('change', () => {
      const v = Number(scaleSel.value);
      this.store.mutate((doc) => { doc.scale = v; }, 'scale');
      this.toast(`Tekenschaal 1:${v}. Pendiktes, teksten en maatlabels worden hierop afgestemd.`);
    });

    // selectiebalk
    for (const b of $$('#polygon-bar [data-poly]')) {
      b.addEventListener('click', () => {
        const t = this.state.tool === 'wall' ? this.tools.wall : this.state.tool === 'cable' ? this.tools.cable : this.tools.polygon;
        if (b.dataset.poly === 'close') t.closePolygon();
        else if (b.dataset.poly === 'finish') t.finishPolygon();
        else t.cancel();
        this.requestRender();
      });
    }

    this.setupDocsDialog();
    this.setupMapDialog();
    this.setupExportDialog();
    this.setupSettingsDialog();
    this.setupStencilDialog();
    this.setupImport();

    // Dialogen sluiten bij klik op de achtergrond
    for (const d of $$('dialog')) {
      d.addEventListener('click', (e) => { if (e.target === d && d.id !== 'dlg-input') d.close(); });
    }
  }

  setTool(name, force = false) {
    if (!this.tools[name]) name = 'draw';
    if (!force && name === this.state.tool) {
      if (name === 'stencil') $('#dlg-stencils').showModal();
      return;
    }
    this.tool?.cancel();
    this.state.tool = name;
    if (name !== 'lasso') this.setSelection(new Set());
    for (const b of $$('#toolbar .tool')) b.classList.toggle('active', b.dataset.tool === name);
    this.canvas.style.cursor = name === 'pan' ? 'grab' : name === 'text' ? 'text' : 'crosshair';
    this.renderOptions();
    this.persistSettings();
    this.requestRender();
  }

  toggleGuide(type) {
    const cur = this.guides.get(type);
    if (cur && !cur.isVisible()) {
      // buiten beeld geraakt (ligt vast op de tekening): terughalen in plaats van weghalen
      cur.x = this.width / 2;
      cur.y = this.height / 2;
      cur.sync(this.cam);
      this.persistSettings();
      this.requestRender();
      return;
    }
    if (this.guides.has(type)) {
      if (this.guideBarFor === this.guides.get(type)) this.showGuideBar(null);
      this.guides.delete(type);
    } else {
      const offset = this.guides.size * 40;
      const g = new Guide(type, this.width / 2 + offset, this.height / 2 + offset, this.cam.rot);
      this.guides.set(type, g);
      if (!this.settings.guideHintShown) {
        this.settings.guideHintShown = true;
        this.toast(this.settings.guidesLocked
          ? 'Teken langs de rand (of erop) voor een rechte lijn. Verplaatsen, draaien en schalen met twee vingers, of zet het slot open.'
          : 'Sleep om te verplaatsen; grepen voor draaien, grootte en hoek. Zet het slot dicht om er gewoon langs te tekenen.', 6000);
      }
    }
    this.syncGuideButtons();
    this.persistSettings();
    this.requestRender();
  }

  syncGuideButtons() {
    for (const b of $$('#toolbar .guide-btn')) b.classList.toggle('active', this.guides.has(b.dataset.guide));
    const lock = $('#btn-guide-lock');
    const locked = this.settings.guidesLocked;
    lock.hidden = this.guides.size === 0;
    lock.classList.toggle('locked', locked);
    lock.title = locked
      ? 'Tekenmodus: hulpmiddelen liggen vast (twee vingers om te verplaatsen). Tik om te verplaatsen.'
      : 'Verplaatsmodus: sleep hulpmiddelen en gebruik de grepen. Tik om ze vast te zetten.';
    lock.innerHTML = `${icon(locked ? 'lock' : 'unlock')}<span>${locked ? 'Vast' : 'Los'}</span>`;
  }

  setGuidesLocked(locked) {
    this.settings.guidesLocked = locked;
    if (locked) this.showGuideBar(null);
    this.persistSettings();
    this.syncGuideButtons();
    this.toast(locked
      ? 'Tekenmodus: hulpmiddelen liggen vast. Teken langs de rand met vinger of Pencil; verplaatsen, draaien en schalen met twee vingers.'
      : 'Verplaatsmodus: sleep om te verplaatsen, gebruik de grepen voor draaien, grootte en hoek, tik voor instellingen.', 4500);
    this.requestRender();
  }

  updateUndoButtons() {
    $('#btn-undo').disabled = !this.store.canUndo();
    $('#btn-redo').disabled = !this.store.canRedo();
  }

  updateStatus() {
    $('#doc-scale').value = String(this.store.doc.scale);
    const deg = this.viewAngleDeg();
    const north = Math.abs(deg) < 0.05 || Math.abs(deg - 360) < 0.05;
    $('#rot-info').textContent = north ? 'Noorden boven' : `Gedraaid ${String(Math.round(deg * 10) / 10).replace('.', ',')}°`;
    $('#zoom-info').textContent = '';
    // de noordpijl wijst naar het noorden op het scherm
    const needle = document.querySelector('#btn-north .needle');
    if (needle) needle.style.transform = `rotate(${this.northScreenRad() * 180 / Math.PI}deg)`;
  }

  /** Richting van het noorden op het scherm (radialen, 0 = boven). */
  northScreenRad() {
    return ((this.store.doc.northDeg || 0) * Math.PI) / 180 + this.cam.rot;
  }

  /** Hoe ver het beeld rechtsom gedraaid is ten opzichte van "noorden boven" (0–360°). */
  viewAngleDeg() {
    // beeld rechtsom gedraaid = het noorden draait op het scherm mee rechtsom
    let d = (this.northScreenRad() * 180) / Math.PI;
    d = ((d % 360) + 360) % 360;
    return d < 1e-6 || d > 360 - 1e-6 ? 0 : d; // afrondingsruis telt als noorden boven
  }

  /** Draai het beeld (niet de tekening) om het midden van het scherm. */
  setViewAngleDeg(deg) {
    const target = -((this.store.doc.northDeg || 0) * Math.PI) / 180 + (deg * Math.PI) / 180;
    this.cam.rotateAt(this.width / 2, this.height / 2, normAngle(target - this.cam.rot));
    this.cameraChanged();
  }

  rotateViewBy(deg) {
    // naar het volgende veelvoud van de stap, zodat je op ronde hoeken uitkomt
    const cur = this.viewAngleDeg();
    const next = deg > 0 ? Math.floor(cur / deg + 1e-6) * deg + deg : Math.ceil(cur / -deg - 1e-6) * -deg + deg;
    this.setViewAngleDeg(next);
  }

  /** Noorden boven; nog eens: terug naar de vorige draaiing. */
  toggleNorthUp() {
    const deg = this.viewAngleDeg();
    if (deg !== 0) {
      this.lastViewAngle = deg;
      this.setViewAngleDeg(0);
      this.toast('Noorden boven. Tik nog eens op de noordpijl om terug te draaien.', 2500);
    } else if (this.lastViewAngle) {
      this.setViewAngleDeg(this.lastViewAngle);
    } else {
      this.toast('Draai het beeld met twee vingers, met de knoppen ↺ ↻ onderaan, of op de laptop traploos: houd D ingedrukt en sleep (of Alt/⌥ + rechtermuisknop slepen, Alt + scrollen, [ en ]). De windrichting van de tuin blijft gelijk.', 6000);
    }
  }

  toast(msg, ms = 3000) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { t.hidden = true; }, ms);
  }

  // ---------------------------------------------------------------- optiebalk

  renderOptions() {
    const bar = $('#optionsbar');
    bar.innerHTML = '';
    const t = this.state.tool;
    const add = (el) => { bar.appendChild(el); return el; };

    if (t === 'draw') {
      add(this.brushPicker());
      add(this.slider('Dikte', 0.1, 20, 0.05, this.state.widths[this.state.brush], (v) => { this.state.widths[this.state.brush] = v; }, (v) => `${v.toLocaleString('nl-NL')} mm`, true));
      add(this.slider('Dekking', 0.1, 1, 0.05, this.state.opacity, (v) => { this.state.opacity = v; }, (v) => `${Math.round(v * 100)}%`));
      add(this.slider('Gladheid', 0, 1, 0.05, this.state.smoothing ?? 0.5, (v) => { this.state.smoothing = v; }, (v) => `${Math.round(v * 100)}%`));
      add(this.swatches());
    } else if (t === 'eraser') {
      add(this.slider('Grootte', 4, 60, 1, this.state.eraserSize, (v) => { this.state.eraserSize = v; }, (v) => `${v} px`));
      add(this.hint('Gumt op de actieve laag. Afbeeldingen en kaarten worden niet gegumd (gebruik de lasso).'));
    } else if (t === 'lasso') {
      add(this.toggle('Meer selecteren', !!this.state.selAdd, (v) => { this.state.selAdd = v; }));
      add(this.hint('Tik op een element of omcirkel er meerdere. Meer selecteren: Shift/Ctrl/Cmd + tik, of zet "Meer selecteren" aan (tik nog eens = eruit). Slepen = verplaatsen · ronde greep = draaien · grepen = maat · hoekpunten verslepen, + = punt erbij, dubbeltik = punt weg. Klikt vast aan zijden, uitlijning, gelijke afstand en hoek. Dubbeltik op een groep = één element aanpassen.'));
    } else if (t === 'wall') {
      // soort: muur of een van de hekwerken
      const sel = document.createElement('select');
      sel.title = 'Muur of soort hekwerk';
      const ft = FENCES[this.state.fenceType] ? this.state.fenceType : '';
      sel.innerHTML = `<option value="">Muur</option><optgroup label="Tuinafscheiding">${Object.entries(FENCES).filter(([, f]) => f.use === 'tuin').map(([k, f]) => `<option value="${k}" ${k === ft ? 'selected' : ''}>${f.name}</option>`).join('')}</optgroup><optgroup label="Terrasafscheiding">${Object.entries(FENCES).filter(([, f]) => f.use === 'terras').map(([k, f]) => `<option value="${k}" ${k === ft ? 'selected' : ''}>${f.name}</option>`).join('')}</optgroup>`;
      sel.addEventListener('change', () => { this.state.fenceType = sel.value || null; this.persistSettings(); this.renderOptions(); this.requestRender(); });
      add(sel);
    }
    if (t === 'cable') {
      const sel = document.createElement('select');
      sel.title = 'Soort kabel of leiding';
      sel.innerHTML = Object.entries(CABLES).map(([k, c]) => `<option value="${k}" ${k === (this.state.cableType || 'k230') ? 'selected' : ''}>${c.name}</option>`).join('');
      sel.addEventListener('change', () => { this.state.cableType = sel.value; this.persistSettings(); this.requestRender(); });
      add(sel);
      add(this.hint('Tik de punten van de kabel; dubbeltik/Enter = stoppen. Trek de kabel tot aan elke lamp of elk stopcontact. Overzicht: selecteer een kabel ▸ Elektra-overzicht.'));
    }
    if (t === 'wall' && FENCES[this.state.fenceType]) {
      add(this.hint('Tik de punten van het hek; dubbeltik/Enter = stoppen. Poorten: Stencils › Hekwerk en poorten.'));
    } else if (t === 'wall') {
      const seg = document.createElement('div');
      seg.className = 'seg';
      const cur = this.state.wallThickness || 0.3;
      seg.innerHTML = [0.1, 0.2, 0.3, 0.4].map((v) => `<button type="button" data-t="${v}" class="${Math.abs(cur - v) < 1e-6 ? 'on' : ''}">${Math.round(v * 100)} cm</button>`).join('');
      for (const b of seg.querySelectorAll('button')) {
        b.addEventListener('click', () => { this.state.wallThickness = Number(b.dataset.t); this.persistSettings(); this.renderOptions(); this.requestRender(); });
      }
      add(seg);
      add(this.numberField('Dikte (m)', cur, (v) => { if (v > 0.01) this.state.wallThickness = v; this.renderOptions(); }, 'Muurdikte in meters, bijv. 0,3 voor een buitenmuur of 0,1 voor een binnenwand'));
      add(this.hint('Tik de punten (hartlijn). Eerste punt = rondsluiten, dubbeltik/Enter = stoppen. Deuren en ramen: Stencils › Huis.'));
    } else if (['line', 'rect', 'circle', 'polygon'].includes(t)) {
      if (t === 'rect') {
        const seg = document.createElement('div');
        seg.className = 'seg';
        const mode = this.state.rectMode || 'axis';
        seg.innerHTML = `<button type="button" data-m="axis" class="${mode === 'axis' ? 'on' : ''}" title="Recht ten opzichte van het scherm">Recht</button><button type="button" data-m="3pt" class="${mode === '3pt' ? 'on' : ''}" title="Eerst een zijde in elke richting, dan de diepte">Gedraaid</button>`;
        for (const b of seg.querySelectorAll('button')) {
          b.addEventListener('click', () => { this.tool.cancel(); this.state.rectMode = b.dataset.m; this.persistSettings(); this.renderOptions(); this.requestRender(); });
        }
        add(seg);
      }
      add(this.slider('Lijndikte', 0.1, 5, 0.05, this.state.shapeWidth, (v) => { this.state.shapeWidth = v; }, (v) => `${v.toLocaleString('nl-NL')} mm`, true));
      if (t !== 'line') {
        add(this.toggle('Vulling', this.state.fill, (v) => { this.state.fill = v; }));
        add(this.toggle('Omtrek', this.state.shapeStroke !== false, (v) => { this.state.shapeStroke = v; }));
        add(this.hatchSelect());
      }
      add(this.numberField('Hoogte (m)', this.state.shapeHeight || 0, (v) => { this.state.shapeHeight = v; }, 'Voor schaduw: bijv. huis 8, schutting 1,8. 0 = plat.'));
      add(this.swatches());
    } else if (t === 'area') {
      add(this.hatchSelect());
      add(this.swatches());
      add(this.hint('Teken de omtrek van een vak (gazon, border, terras).'));
    } else if (t === 'dim') {
      const seg = document.createElement('div');
      seg.className = 'seg';
      const mode = this.state.dimMode || 'length';
      seg.innerHTML = `<button type="button" data-m="length" class="${mode === 'length' ? 'on' : ''}">Lengte</button><button type="button" data-m="area" class="${mode === 'area' ? 'on' : ''}">Oppervlakte</button>`;
      for (const b of seg.querySelectorAll('button')) {
        b.addEventListener('click', () => { this.tool.cancel(); this.state.dimMode = b.dataset.m; this.persistSettings(); this.renderOptions(); this.requestRender(); });
      }
      add(seg);
      add(this.hint(mode === 'area'
        ? 'Tik in een vlak of vorm om de oppervlakte erin te zetten. Nogmaals tikken haalt hem weg.'
        : 'Tik het beginpunt en het eindpunt aan (of sleep). Snapt aan eindpunten, randen en het raster. Sleep daarna het midden van een maatlijn om hem opzij te leggen.'));
    } else if (t === 'text') {
      add(this.slider('Tekstgrootte', 1.5, 30, 0.5, this.state.textSize, (v) => { this.state.textSize = v; }, (v) => `${v.toLocaleString('nl-NL')} mm`));
      const fsel = document.createElement('select');
      fsel.title = 'Lettertype';
      fsel.innerHTML = Object.entries(FONTS).map(([k, f]) => `<option value="${k}" ${(this.state.textFont || 'schreefloos') === k ? 'selected' : ''} style="font-family:${f.css.replace(/"/g, "'")}">${f.name}</option>`).join('');
      fsel.addEventListener('change', () => { this.state.textFont = fsel.value; this.persistSettings(); });
      add(fsel);
      add(this.swatches());
    } else if (t === 'stencil') {
      add(this.stencilOptions());
    } else if (t === 'plant') {
      add(this.plantOptions());
    } else if (t === 'pave') {
      const seg = document.createElement('div');
      seg.className = 'seg';
      const shp = this.state.paveShape || 'rechthoek';
      seg.innerHTML = [['rechthoek', 'Rechthoek'], ['vrij', 'Vrij'], ['cirkel', 'Cirkel'], ['boog', 'Boog'], ['tik', 'Tik in ruimte'], ['strooien', 'Strooien']].map(([m, n]) => `<button type="button" data-s="${m}" class="${shp === m ? 'on' : ''}">${n}</button>`).join('');
      for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => { this.tool.cancel(); this.state.paveShape = b.dataset.s; this.persistSettings(); this.renderOptions(); });
      add(seg);
      if (shp === 'boog') add(this.arcOptions());
      if (shp === 'strooien') {
        add(this.slider('Penseel', 0.15, 2, 0.05, this.state.scatterSize || 0.5, (v) => { this.state.scatterSize = v; }, (v) => `${String(Math.round(v * 100) / 100).replace('.', ',')} m`));
        add(this.slider('Dichtheid', 0.1, 1, 0.05, this.state.scatterDensity ?? 0.6, (v) => { this.state.scatterDensity = v; }, (v) => `${Math.round(v * 100)}%`));
        add(this.toggle('Weghalen', !!this.state.scatterErase, (v) => { this.state.scatterErase = v; this.requestRender(); }));
      }
      const blk = this.paveBlock();
      const chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'stencil-current'; chip.title = 'Bouwsteen kiezen in het paneel Verharding';
      chip.appendChild(this.pavePanel.swatch(blk.bond, 30));
      chip.append(` ${blk.name} ▾`);
      chip.addEventListener('click', () => this.pavePanel.open());
      add(chip);
      add(this.hint(shp === 'strooien' ? 'Schilder over de tekening: de stenen vallen in het raster van het verband, met meer stenen in het midden van het penseel. Nog een keer erover = voller. Weghalen aan = stenen weghalen.' : shp === 'boog' ? 'Sleep van het middelpunt naar de binnenrand; de boog ligt in die richting.' : shp === 'tik' ? 'Tik in een ruimte tussen lijnen: het vak volgt die lijnen.' : 'Teken een verhardingsvak. Daarna pas je in de balk steenmaat, kleur, voeg en afwerking aan en geef je het vak een naam.'));
    } else if (t === 'calibrate') {
      add(this.hint('Trek een lijn over een bekende maat in de ondergrond (bijv. een gevel) en vul de werkelijke lengte in.'));
    } else if (t === 'pan') {
      add(this.hint('Sleep om te verschuiven. Knijp of gebruik het scrollwiel om te zoomen.'));
    }
    hydrateIcons(bar);
  }

  numberField(label, value, onChange, title = '') {
    const wrap = document.createElement('div');
    wrap.className = 'opt';
    wrap.title = title;
    wrap.innerHTML = `<span class="opt-label">${label}</span><input class="num" inputmode="decimal">`;
    const inp = $('input', wrap);
    const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
    inp.value = fmt(value);
    inp.addEventListener('change', () => {
      const v = parseLength(inp.value);
      if (v >= 0) { onChange(v); this.persistSettings(); }
      else inp.value = fmt(value);
    });
    return wrap;
  }

  /** Optiebalk van het gereedschap Beplanten: Plantvak | Groep | Solitair. */
  plantOptions() {
    const wrap = document.createElement('div');
    wrap.className = 'opt';
    wrap.style.gap = '12px';
    const doc = this.store.doc;
    const roles = doc.planting?.roles || [];
    let mode = this.state.plantMode || 'vak';
    if (mode !== 'plant' && mode !== 'groep' && mode !== 'wens') mode = 'vak';
    const beds = hasBeds(doc);
    const seg = document.createElement('div');
    seg.className = 'seg';
    seg.innerHTML = [['vak', 'Plantvak'], ['wens', 'Wensvakje'], ['groep', 'Groepje'], ['plant', 'Losse plant']]
      .map(([m, n]) => `<button type="button" data-m="${m}" class="${mode === m ? 'on' : ''}">${n}</button>`).join('');
    for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => { this.tool.cancel(); this.state.plantMode = b.dataset.m; this.persistSettings(); this.renderOptions(); });
    wrap.appendChild(seg);
    if (mode === 'vak') {
      const shape = this.state.plantShape || 'vrij';
      const shapes = [['vrij', 'Vrij'], ['rechthoek', 'Rechthoek'], ['cirkel', 'Cirkel'], ['boog', 'Boog']];
      shapes.push(['tik', 'Tik in ruimte']);
      const seg2 = document.createElement('div');
      seg2.className = 'seg';
      const cur = shape === 'tik' && mode !== 'vak' ? 'vrij' : shape;
      seg2.innerHTML = shapes.map(([m, n]) => `<button type="button" data-s="${m}" class="${cur === m ? 'on' : ''}">${n}</button>`).join('');
      for (const b of seg2.querySelectorAll('button')) b.addEventListener('click', () => { this.tool.cancel(); this.state.plantShape = b.dataset.s; this.persistSettings(); this.renderOptions(); });
      wrap.appendChild(seg2);
      if (cur === 'boog') wrap.appendChild(this.arcOptions());
    }
    if (mode === 'vak') {
      const sel = document.createElement('select');
      sel.title = 'Type plantvak voor de schets (later kun je de planten zelf kiezen)';
      const cur = BED_TYPES[this.state.bedType] ? this.state.bedType : '';
      sel.innerHTML = [['', 'Type: nog open'], ...Object.entries(BED_TYPES).map(([k, v]) => [k, `${v.name} (${v.examples ? v.examples + ', ' : ''}${v.range})`])].map(([k, n]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${n}</option>`).join('');
      sel.addEventListener('change', () => { this.state.bedType = sel.value || null; this.persistSettings(); });
      wrap.appendChild(sel);
    }
    if (mode === 'wens' && beds) {
      // wensvakje: alleen wat je hier wilt; de plant kies je later (grote planten eerst)
      const box = document.createElement('div');
      box.innerHTML = wishControlsHtml(this.state.wish, this.plantPanel.wishColorOpts(this.plantPanel.scopeBed(), true));
      bindWishControls(box, this.state.wish, (w) => { this.state.wish = w; this.persistSettings(); this.renderOptions(); this.plantPanel.refresh(); this.requestRender(); }, (a) => { this.state.wishSize = a; this.persistSettings(); this.renderOptions(); this.requestRender(); });
      wrap.appendChild(box.firstElementChild);
      wrap.appendChild(this.hint('Tik in een plantvak voor een vakje met deze wens, of sleep een eigen vorm. De plant kies je daarna per vakje in het paneel Beplanting (stap 3), de grote planten eerst.'));
      return wrap;
    }
    if ((mode === 'groep' || mode === 'wens') && !beds) {
      wrap.appendChild(this.hint('Groepen komen binnen een plantvak. Teken eerst een plantvak, of zet een solitair (die mag overal).'));
      const b = document.createElement('button');
      b.className = 'toggle';
      b.textContent = 'Plantvak tekenen';
      b.addEventListener('click', () => { this.state.plantMode = 'vak'; this.persistSettings(); this.renderOptions(); });
      wrap.appendChild(b);
      return wrap;
    }
    if (!roles.length && mode !== 'vak') {
      wrap.appendChild(this.hint('Nog geen bouwstenen. Open het paneel Beplanting en maak er een paar aan.'));
      const b = document.createElement('button');
      b.className = 'toggle';
      b.textContent = 'Paneel openen';
      b.addEventListener('click', () => this.plantPanel.open());
      wrap.appendChild(b);
      return wrap;
    }
    if (mode === 'groep') {
      // hoeveel planten in het groepje
      const segN = document.createElement('div');
      segN.className = 'seg';
      segN.title = 'Aantal planten in het groepje';
      const n = [3, 5, 7, 9].includes(this.state.groupCount) ? this.state.groupCount : 5;
      segN.innerHTML = [3, 5, 7, 9].map((k) => `<button type="button" data-n="${k}" class="${n === k ? 'on' : ''}">${k} planten</button>`).join('');
      for (const b of segN.querySelectorAll('button')) b.addEventListener('click', () => { this.state.groupCount = Number(b.dataset.n); this.persistSettings(); this.renderOptions(); this.plantPanel.refresh(); this.requestRender(); });
      wrap.appendChild(segN);
    }
    if (roles.length && mode !== 'vak') {
      // één plant kiezen, met naam
      const chips = document.createElement('div');
      chips.className = 'chips';
      const cur = roles.find((r) => r.id === this.state.plantRole) ? this.state.plantRole : roles[0].id;
      for (const r of roles) {
        const c = document.createElement('button');
        c.type = 'button';
        c.className = 'chip' + (r.id === cur ? ' on' : '');
        c.title = describeRole(r);
        c.appendChild(this.plantPanel.symbol(r, 22));
        c.append(` ${r.label || r.code}`);
        c.addEventListener('click', () => { this.state.plantRole = r.id; this.persistSettings(); this.renderOptions(); this.plantPanel.refresh(); this.requestRender(); });
        chips.appendChild(c);
      }
      const other = document.createElement('button');
      other.type = 'button';
      other.className = 'chip';
      other.textContent = '+ Andere plant…';
      other.addEventListener('click', () => this.plantPanel.pickForPlacing());
      chips.appendChild(other);
      wrap.appendChild(chips);
    } else if (roles.length) {
      const chips = document.createElement('div');
      chips.className = 'chips';
      const cur = this.state.plantRole || roles[0].id;
      const mix = new Set(this.state.plantMix || []);
      for (const r of roles) {
        const c = document.createElement('button');
        c.type = 'button';
        const on = mode === 'plant' ? r.id === cur : mix.has(r.id);
        c.className = 'chip' + (on ? ' on' : '');
        c.title = describeRole(r);
        c.appendChild(this.plantPanel.symbol(r, 22));
        c.append(` ${r.code}`);
        c.addEventListener('click', () => {
          if (mode === 'plant') this.state.plantRole = r.id;
          else {
            if (mix.has(r.id)) mix.delete(r.id); else mix.add(r.id);
            this.state.plantMix = [...mix];
          }
          this.persistSettings();
          this.renderOptions();
          this.plantPanel.refresh();
        });
        chips.appendChild(c);
      }
      wrap.appendChild(chips);
    }
    const shape = this.state.plantShape || 'vrij';
    const hints = {
      plant: 'Tik waar de plant moet komen (op zijn uiteindelijke breedte). Een losse plant mag overal staan, ook buiten een plantvak.',
      groep: 'Tik in een plantvak: daar komt een groepje van deze plant (je ziet vooraf waar). Liever een eigen vorm? Sleep een omtrek in het vak.',
      vak: shape === 'tik'
        ? 'Tik in een vlak van het ontwerp (bijv. een border tussen pad en gazon): het plantvak volgt de lijnen eromheen.'
        : 'Teken de contour van een plantvak. De gekozen bouwstenen vormen de basis (matrix); groepen kun je daarna tekenen of laten voorstellen.',
    };
    wrap.appendChild(this.hint(hints[mode]));
    return wrap;
  }

  hint(text) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = text;
    return p;
  }

  /** Breedte en hoek voor een nieuwe boog. */
  arcOptions() {
    const wrap = document.createElement('div');
    wrap.className = 'opt arc-opt';
    const w = this.state.arcWidth || 0.8, a = this.state.arcAngle || 180;
    wrap.innerHTML = `<label class="pf" title="Breedte van het pad of de border">Breedte<input data-a="w" inputmode="decimal" value="${String(w).replace('.', ',')}"><span>m</span></label>
      <span class="seg">${[90, 180, 270].map((v) => `<button type="button" data-deg="${v}" class="${a === v ? 'on' : ''}">${v}°</button>`).join('')}</span>
      <label class="pf" title="Hoe ver de boog rondloopt">Boog<input data-a="deg" inputmode="decimal" value="${a}"><span>°</span></label>`;
    const num = (v) => parseFloat(String(v).replace(',', '.'));
    const set = (k, v) => { this.state[k] = v; this.persistSettings(); this.renderOptions(); };
    wrap.querySelector('[data-a="w"]').addEventListener('change', (e) => { const v = num(e.target.value); if (v > 0.05 && v < 20) set('arcWidth', v); });
    wrap.querySelector('[data-a="deg"]').addEventListener('change', (e) => { const v = num(e.target.value); if (v >= 10 && v <= 350) set('arcAngle', Math.round(v)); });
    for (const b of wrap.querySelectorAll('[data-deg]')) b.addEventListener('click', () => set('arcAngle', Number(b.dataset.deg)));
    for (const i of wrap.querySelectorAll('input')) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') i.blur(); });
    return wrap;
  }

  slider(label, min, max, step, value, onChange, fmt, log = false) {
    const wrap = document.createElement('div');
    wrap.className = 'opt';
    const toPos = (v) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
    const fromPos = (p) => {
      const v = log ? min * Math.pow(max / min, p) : min + p * (max - min);
      return Math.round(v / step) * step;
    };
    wrap.innerHTML = `<span class="opt-label">${label}</span><input type="range" min="0" max="1000" step="1"><span class="val"></span>`;
    const input = $('input', wrap), val = $('.val', wrap);
    input.value = String(Math.round(toPos(value) * 1000));
    val.textContent = fmt(value);
    input.addEventListener('input', () => {
      const v = Math.min(max, Math.max(min, fromPos(Number(input.value) / 1000)));
      const nice = Math.round(v * 1000) / 1000;
      val.textContent = fmt(nice);
      onChange(nice);
      if (this.state.tool === 'draw') this.refreshBrushPreviews();
    });
    input.addEventListener('change', () => this.persistSettings());
    return wrap;
  }

  toggle(label, value, onChange) {
    const b = document.createElement('button');
    b.className = 'toggle' + (value ? ' on' : '');
    b.textContent = label;
    b.addEventListener('click', () => {
      const v = !b.classList.contains('on');
      b.classList.toggle('on', v);
      onChange(v);
      this.persistSettings();
    });
    return b;
  }

  hatchSelect() {
    const wrap = document.createElement('div');
    wrap.className = 'opt';
    wrap.innerHTML = `<span class="opt-label">Materiaal</span><select>${hatchOptions(this.state.hatch)}</select>`;
    const sel = $('select', wrap);
    sel.value = this.state.hatch;
    sel.addEventListener('change', () => { this.state.hatch = sel.value; this.persistSettings(); });
    return wrap;
  }

  // ---------------------------------------------------------------- kleurmenging van een verband

  openMixDialog(it) {
    if (!it?.bond) return;
    let dlg = document.getElementById('dlg-mix');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'dlg-mix';
      document.body.appendChild(dlg);
    }
    this.mixFor = it.id;
    this.renderMixDialog();
    if (!dlg.open) dlg.show(); // zwevend: de tekening blijft zichtbaar en laat de wijzigingen meteen zien
  }

  renderMixDialog() {
    const dlg = document.getElementById('dlg-mix');
    const it = this.mixFor && this.store.findItem(this.mixFor)?.item;
    if (!dlg || !it?.bond) return;
    const bd = it.bond;
    const mix = bd.mix?.colors?.length > 1 ? JSON.parse(JSON.stringify(bd.mix)) : { mode: bd.mix?.mode || 'willekeurig', colors: [{ color: bd.color || '#a8503c', share: 100 }] };
    mix.colors[0].color = bd.color || mix.colors[0].color;
    if (!MIX_MODES[mix.mode]) mix.mode = 'willekeurig';
    const tot = mix.colors.reduce((a, c) => a + (Number(c.share) || 0), 0);
    const n = stoneCount(bd, paveArea(it));
    const rows = mix.colors.map((c, i) => `
      <div class="mix-row">
        <input type="color" data-i="${i}" value="${c.color}" title="${i ? 'Kleur ' + (i + 1) : 'Hoofdkleur (de steenkleur)'}">
        <input type="number" data-share="${i}" min="0" max="100" step="5" value="${Math.round(Number(c.share) || 0)}" title="Aandeel van deze kleur">
        <span class="u">%</span>
        <span class="cnt">${mix.colors.length > 1 && tot > 0 ? `ca. ${Math.round((n * (Number(c.share) || 0)) / tot).toLocaleString('nl-NL')} st.` : `ca. ${n.toLocaleString('nl-NL')} st.`}</span>
        ${i ? `<button type="button" class="x" data-del="${i}" title="Deze kleur weghalen">${icon('trash', 16)}</button>` : '<span class="x"></span>'}
      </div>`).join('');
    const modes = Object.entries(MIX_MODES).map(([k, v]) => `
      <label class="mix-mode${mix.mode === k ? ' on' : ''}"><input type="radio" name="mixmode" value="${k}" ${mix.mode === k ? 'checked' : ''}><span><b>${v.name}</b><small>${v.hint}</small></span></label>`).join('');
    dlg.innerHTML = `
      <form method="dialog" class="dlg mix">
        <header><h2>Steenkleuren</h2><button class="x" value="close" title="Sluiten">${icon('close', 18)}</button></header>
        <div class="mix-rows">${rows}</div>
        <div class="row">
          <button type="button" data-mix="add" ${mix.colors.length >= 5 ? 'disabled' : ''}>${icon('plus', 16)} Kleur erbij</button>
          <button type="button" data-mix="tints" title="Drie tinten van de hoofdkleur (licht, midden, donker), zoals bij bonte klinkers">Tinten van de hoofdkleur</button>
          ${mix.colors.length > 1 ? '<button type="button" data-mix="equal">Gelijk verdelen</button>' : ''}
        </div>
        ${mix.colors.length > 1 && Math.round(tot) !== 100 ? `<p class="hint">Samen ${Math.round(tot)}%: de kleuren worden naar verhouding verdeeld.</p>` : ''}
        ${mix.colors.length > 1 ? `<div class="mix-modes"><span class="lbl">Hoe komen de kleuren terug?</span>${modes}</div>` : '<p class="hint">Zet er een kleur bij om stenen in verschillende kleuren te mengen.</p>'}
      </form>`;
    const push = (opts = {}) => this.applyProperty('bondMix', mix, opts);
    const redo = () => { push(); this.renderMixDialog(); };
    for (const inp of dlg.querySelectorAll('input[type=color]')) {
      const i = Number(inp.dataset.i);
      inp.addEventListener('input', () => { mix.colors[i].color = inp.value; push({ live: true }); this.requestRender(); });
      inp.addEventListener('change', () => { mix.colors[i].color = inp.value; push({ commit: true }); this.renderMixDialog(); });
    }
    for (const inp of dlg.querySelectorAll('input[data-share]')) {
      inp.addEventListener('change', () => { mix.colors[Number(inp.dataset.share)].share = Math.max(0, Math.min(100, Number(inp.value) || 0)); redo(); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
    }
    for (const b of dlg.querySelectorAll('[data-del]')) b.addEventListener('click', () => { mix.colors.splice(Number(b.dataset.del), 1); redo(); });
    for (const r of dlg.querySelectorAll('input[name=mixmode]')) r.addEventListener('change', () => { mix.mode = r.value; redo(); });
    dlg.querySelector('[data-mix="add"]').addEventListener('click', () => {
      const used = new Set(mix.colors.map((c) => c.color.toLowerCase()));
      const next = Object.values(STONE_COLORS).find((c) => !used.has(c.toLowerCase())) || '#777777';
      const share = Math.round(100 / (mix.colors.length + 1) / 5) * 5 || 5;
      if (mix.colors.length === 1) mix.colors[0].share = 100 - share;
      mix.colors.push({ color: next, share });
      redo();
    });
    dlg.querySelector('[data-mix="tints"]').addEventListener('click', () => {
      const base = mix.colors[0].color;
      mix.colors = [{ color: base, share: 50 }, { color: tintHex(base, 0.16), share: 25 }, { color: tintHex(base, -0.22), share: 25 }];
      redo();
    });
    dlg.querySelector('[data-mix="equal"]')?.addEventListener('click', () => {
      const k = mix.colors.length;
      mix.colors.forEach((c, i) => { c.share = Math.floor(100 / k) + (i < 100 % k ? 1 : 0); });
      redo();
    });
  }

  swatches() {
    const wrap = document.createElement('div');
    wrap.className = 'swatches';
    const render = () => {
      wrap.innerHTML = '';
      const all = COLORS.includes(this.state.color) ? COLORS : [...COLORS, this.state.color];
      for (const c of all) {
        const b = document.createElement('button');
        b.className = 'swatch' + (c === this.state.color ? ' active' : '');
        b.style.background = c;
        b.title = c;
        b.addEventListener('click', () => { this.state.color = c; this.persistSettings(); render(); this.refreshBrushPreviews(); });
        wrap.appendChild(b);
      }
      const custom = document.createElement('label');
      custom.className = 'swatch swatch-custom';
      custom.title = 'Eigen kleur';
      custom.innerHTML = '<input type="color">';
      const input = $('input', custom);
      input.value = this.state.color;
      input.addEventListener('change', () => { this.state.color = input.value; this.persistSettings(); render(); this.refreshBrushPreviews(); });
      wrap.appendChild(custom);
    };
    render();
    return wrap;
  }

  brushPicker() {
    const wrap = document.createElement('div');
    wrap.className = 'brushes';
    for (const [key, b] of Object.entries(BRUSHES)) {
      const btn = document.createElement('button');
      btn.className = 'brush-btn' + (key === this.state.brush ? ' active' : '');
      btn.dataset.brush = key;
      btn.title = b.name;
      const c = document.createElement('canvas');
      c.width = 104;
      c.height = 36;
      c.style.width = '52px';
      c.style.height = '18px';
      btn.appendChild(c);
      const label = document.createElement('span');
      label.textContent = b.name;
      btn.appendChild(label);
      btn.addEventListener('click', () => {
        this.state.brush = key;
        this.persistSettings();
        this.renderOptions();
      });
      wrap.appendChild(btn);
    }
    requestAnimationFrame(() => this.refreshBrushPreviews());
    return wrap;
  }

  refreshBrushPreviews() {
    for (const btn of $$('.brush-btn')) {
      const key = btn.dataset.brush;
      const b = BRUSHES[key];
      const c = $('canvas', btn);
      const g = c.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pts.push([8 + t * 88, 18 + Math.sin(t * Math.PI * 2) * 9, Math.sin(t * Math.PI) * 0.9 + 0.1]);
      }
      const w = Math.min(14, Math.max(1.5, b.width * 2.2));
      g.globalAlpha = b.alpha;
      g.fillStyle = this.state.color === '#ffffff' ? '#999' : this.state.color;
      g.fill(strokePath(pts, b, w));
    }
  }

  stencilOptions() {
    const wrap = document.createElement('div');
    wrap.className = 'opt';
    const def = STENCIL_MAP[this.state.stencil];
    const size = this.stencilSize(def.id);
    const btn = document.createElement('button');
    btn.className = 'stencil-current';
    btn.appendChild(this.stencilPreview(def, 34));
    const sp = document.createElement('span');
    sp.textContent = `${def.name} ▾`;
    btn.appendChild(sp);
    btn.addEventListener('click', () => $('#dlg-stencils').showModal());
    wrap.appendChild(btn);

    const sizes = document.createElement('div');
    sizes.className = 'opt';
    const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
    if (def.round && def.w === def.h) {
      sizes.innerHTML = `<span class="opt-label">Diameter (m)</span><input class="num" inputmode="decimal" value="${fmt(size.w)}">`;
      const inp = $('input', sizes);
      inp.addEventListener('change', () => {
        const v = parseLength(inp.value);
        if (v > 0) { this.state.stencilSizes[def.id] = { w: v, h: v }; this.persistSettings(); }
        inp.value = fmt(this.stencilSize(def.id).w);
      });
    } else {
      sizes.innerHTML = `<span class="opt-label">Breedte × diepte (m)</span><input class="num" data-k="w" inputmode="decimal" value="${fmt(size.w)}"><span>×</span><input class="num" data-k="h" inputmode="decimal" value="${fmt(size.h)}">`;
      for (const inp of $$('input', sizes)) {
        inp.addEventListener('change', () => {
          const v = parseLength(inp.value);
          const cur = this.stencilSize(def.id);
          if (v > 0) { cur[inp.dataset.k] = v; this.state.stencilSizes[def.id] = cur; this.persistSettings(); }
          inp.value = fmt(this.stencilSize(def.id)[inp.dataset.k]);
        });
      }
    }
    const outer = document.createElement('div');
    outer.className = 'opt';
    outer.style.gap = '14px';
    outer.appendChild(wrap);
    outer.appendChild(sizes);
    const defH = this.state.stencilHeights?.[def.id] ?? STENCIL_SHADOW[def.id]?.h ?? 0;
    outer.appendChild(this.numberField('Hoogte (m)', defH, (v) => {
      this.state.stencilHeights = { ...(this.state.stencilHeights || {}), [def.id]: v };
    }, 'Hoogte voor schaduw en zonkaart. 0 = geen schaduw.'));
    outer.appendChild(this.toggle('Eigen kleur', this.state.stencilOwnColor, (v) => { this.state.stencilOwnColor = v; }));
    if (this.state.stencilOwnColor) outer.appendChild(this.swatches());
    outer.appendChild(this.toggle('Meerdere plaatsen', !!this.state.stencilRepeat, (v) => { this.state.stencilRepeat = v; }));
    outer.appendChild(this.hint(this.state.stencilRepeat ? 'Elke tik plaatst er een. Slepen = plek zoeken; klikt tegen en evenwijdig aan zijden.' : 'Tik of sleep om te plaatsen (klikt tegen en evenwijdig aan zijden); daarna is het geselecteerd voor maat en draaiing.'));
    return outer;
  }

  stencilPreview(def, px = 56) {
    const c = document.createElement('canvas');
    const dpr = 2;
    c.width = c.height = px * dpr;
    c.style.width = c.style.height = px + 'px';
    const g = c.getContext('2d');
    const s = (px * dpr * 0.84) / Math.max(def.w, def.h);
    g.translate((px * dpr) / 2, (px * dpr) / 2);
    g.scale(s, s);
    drawStencil(g, { symbol: def.id, x: 0, y: 0, w: def.w, h: def.h, rot: 0, color: def.color }, 1.6 / s);
    return c;
  }

  setupStencilDialog() {
    const grid = $('#stencil-grid');
    grid.innerHTML = '';
    for (const cat of STENCIL_CATEGORIES) {
      const h = document.createElement('h3');
      h.textContent = cat;
      grid.appendChild(h);
      const box = document.createElement('div');
      box.className = 'stencil-cat';
      for (const def of STENCILS.filter((s) => s.cat === cat)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'stencil-item';
        b.dataset.id = def.id;
        b.appendChild(this.stencilPreview(def));
        const name = document.createElement('span');
        name.textContent = def.name;
        b.appendChild(name);
        const size = document.createElement('small');
        size.textContent = def.fenceTool || def.cableTool ? 'tekenen als lijn' : def.round && def.w === def.h ? `Ø ${String(def.w).replace('.', ',')} m` : `${String(def.w).replace('.', ',')} × ${String(def.h).replace('.', ',')} m`;
        b.appendChild(size);
        b.addEventListener('click', () => {
          if (def.cableTool) {
            // kabels en leidingen teken je als lijn
            this.state.cableType = def.cableTool;
            this.persistSettings();
            $('#dlg-stencils').close();
            this.setTool('cable', true);
            this.toast(`${CABLES[def.cableTool].name}: tik punt voor punt van de aansluiting naar de lampen of stopcontacten; dubbeltik of Enter om te stoppen.`, 4500);
            return;
          }
          if (def.fenceTool) {
            // hekwerk teken je als lijn, net als een muur
            this.state.fenceType = def.fenceTool;
            this.persistSettings();
            $('#dlg-stencils').close();
            this.setTool('wall');
            this.toast(`${FENCES[def.fenceTool].name}: tik punt voor punt, dubbeltik of Enter om te stoppen. Poorten vind je bij Hekwerk en poorten; ze klikken in het hek.`, 4500);
            return;
          }
          this.state.stencil = def.id;
          this.persistSettings();
          $('#dlg-stencils').close();
          if (this.state.tool !== 'stencil') this.setTool('stencil');
          else this.renderOptions();
        });
        box.appendChild(b);
      }
      grid.appendChild(box);
    }
  }

  // ---------------------------------------------------------------- lagen

  renderLayers() {
    const list = $('#layer-list');
    const doc = this.store.doc;
    list.innerHTML = '';
    const rows = layerRows(doc).reverse();
    for (const layer of rows) {
      if (layer === GRID_ROW) { list.appendChild(this.gridLayerRow()); continue; }
      const li = document.createElement('li');
      li.className = 'layer' + (layer.id === doc.activeLayer ? ' active' : '');
      li.innerHTML = `
        <div class="row1">
          <button data-a="vis" title="Zichtbaar">${icon(layer.visible ? 'eye' : 'eyeOff', 18)}</button>
          <span class="name" title="Dubbeltik om te hernoemen"></span>
          <button data-a="lock" title="Vergrendelen">${icon(layer.locked ? 'lock' : 'unlock', 18)}</button>
          <button data-a="up" title="Omhoog">${icon('up', 18)}</button>
          <button data-a="down" title="Omlaag">${icon('down', 18)}</button>
          <button data-a="del" title="Verwijderen">${icon('trash', 18)}</button>
        </div>
        <div class="row2">
          <span>Dekking</span><input type="range" data-a="opacity" min="0" max="100" value="${Math.round(layer.opacity * 100)}">
        </div>
        <div class="row3"><button data-a="select" title="Alles op deze laag selecteren om de laag te verschuiven, draaien of schalen">${icon('select', 16)}<span>Hele laag selecteren</span></button></div>`;
      $('.name', li).textContent = `${layer.name} (${layer.items.length})`;
      $('.name', li).addEventListener('click', () => this.setActiveLayer(layer.id));
      $('.name', li).addEventListener('dblclick', () => this.renameLayer(layer.id));
      for (const b of $$('button', li)) {
        b.addEventListener('click', () => this.layerAction(layer.id, b.dataset.a));
      }
      for (const r of $$('input[type=range]', li)) {
        r.addEventListener('input', () => {
          this.store.begin();
          const l = this.store.layerById(layer.id);
          l[r.dataset.a] = Number(r.value) / 100;
          this.store.touch();
        });
        r.addEventListener('change', () => this.store.commit('layer'));
      }
      list.appendChild(li);
    }
  }

  /** Rij voor het raster in het lagenpaneel: aan/uit, omhoog/omlaag en dekking, maar geen inhoud. */
  gridLayerRow() {
    const doc = this.store.doc;
    const on = !!this.settings.grid;
    const li = document.createElement('li');
    li.className = 'layer grid-layer';
    li.innerHTML = `
      <div class="row1">
        <button data-a="vis" title="Raster tonen of verbergen (G)">${icon(on ? 'eye' : 'eyeOff', 18)}</button>
        <span class="name" title="Het raster ligt boven de lagen eronder en onder de lagen erboven"></span>
        <button data-a="up" title="Omhoog">${icon('up', 18)}</button>
        <button data-a="down" title="Omlaag">${icon('down', 18)}</button>
      </div>
      <div class="row2">
        <span>Dekking</span><input type="range" data-a="opacity" min="0" max="100" value="${Math.round((doc.gridOpacity ?? 0.5) * 100)}">
      </div>`;
    const size = doc.grid || 1;
    $('.name', li).textContent = `Raster (${size < 1 ? Math.round(size * 100) + ' cm' : size + ' m'})`;
    for (const b of $$('button', li)) b.addEventListener('click', () => this.layerAction(GRID_ROW, b.dataset.a));
    const r = $('input[type=range]', li);
    r.addEventListener('input', () => {
      this.store.begin();
      this.store.doc.gridOpacity = Number(r.value) / 100;
      this.store.touch();
      if (!this.settings.grid) { this.settings.grid = true; this.persistSettings(); this.syncSettingsUI(); }
      this.baseDirty = true;
      this.requestRender();
    });
    r.addEventListener('change', () => { this.store.commit('layer'); this.renderLayers(); });
    return li;
  }

  /** Raster aan of uit (toets G, instellingen, oogje in het lagenpaneel). */
  toggleGrid(on = !this.settings.grid) {
    this.settings.grid = on;
    this.persistSettings();
    this.syncSettingsUI();
    this.renderLayers();
    this.baseDirty = true;
    this.requestRender();
  }

  /** Laag of raster een plek omhoog (+1) of omlaag (-1) in de stapel. */
  moveLayerRow(row, dir) {
    const rows = layerRows(this.store.doc);
    const i = rows.indexOf(row);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= rows.length) return;
    this.store.mutate((d) => {
      [rows[i], rows[j]] = [rows[j], rows[i]];
      d.gridAt = rows.indexOf(GRID_ROW);
      d.layers = rows.filter((r) => r !== GRID_ROW);
    }, 'layer');
  }

  /** Alles op een laag selecteren, zodat de laag in zijn geheel te verschuiven, draaien of schalen is. */
  selectLayer(id) {
    const layer = this.store.layerById(id);
    if (!layer) return;
    if (layer.locked) { this.toast(`"${layer.name}" is vergrendeld. Ontgrendel de laag eerst.`); return; }
    if (!layer.visible) { this.toast(`"${layer.name}" is verborgen. Maak de laag eerst zichtbaar.`); return; }
    if (!layer.items.length) { this.toast(`"${layer.name}" is leeg.`); return; }
    if (this.state.tool !== 'lasso') this.setTool('lasso');
    this.setActiveLayer(id);
    this.setSelection(new Set(layer.items.map((i) => i.id)));
    this.toast('Hele laag geselecteerd: slepen = verschuiven, ronde greep = draaien, hoekgreep = schalen. Exacte waarden in de balk onderaan.', 5000);
  }

  addLayer() {
    const doc = this.store.doc;
    const layer = newLayer(`Laag ${doc.layers.length + 1}`);
    this.store.mutate((d) => {
      const idx = d.layers.findIndex((l) => l.id === d.activeLayer);
      d.layers.splice(idx + 1, 0, layer);
      if (idx + 1 < (d.gridAt || 0)) d.gridAt++;
      d.activeLayer = layer.id;
    }, 'layer');
    this.toast('Nieuwe laag toegevoegd.');
  }

  async renameLayer(id) {
    const layer = this.store.layerById(id);
    const name = await this.askText('Laag hernoemen', layer.name);
    if (name && name.trim()) this.store.mutate(() => { this.store.layerById(id).name = name.trim(); }, 'layer');
  }

  layerAction(id, action) {
    const doc = this.store.doc;
    if (id === GRID_ROW) {
      if (action === 'vis') this.toggleGrid();
      else if (action === 'up') this.moveLayerRow(GRID_ROW, 1);
      else if (action === 'down') this.moveLayerRow(GRID_ROW, -1);
      return;
    }
    const idx = doc.layers.findIndex((l) => l.id === id);
    if (idx < 0) return;
    switch (action) {
      case 'select':
        this.selectLayer(id);
        break;
      case 'vis':
        this.store.mutate(() => { doc.layers[idx].visible = !doc.layers[idx].visible; }, 'layer');
        break;
      case 'lock':
        this.store.mutate(() => { doc.layers[idx].locked = !doc.layers[idx].locked; }, 'layer');
        break;
      case 'up':
        this.moveLayerRow(doc.layers[idx], 1);
        break;
      case 'down':
        this.moveLayerRow(doc.layers[idx], -1);
        break;
      case 'del':
        if (doc.layers.length === 1) { this.toast('De laatste laag kan niet worden verwijderd.'); return; }
        if (doc.layers[idx].items.length && !confirm(`Laag "${doc.layers[idx].name}" met ${doc.layers[idx].items.length} elementen verwijderen?`)) return;
        this.store.mutate(() => {
          doc.layers.splice(idx, 1);
          if (idx < (doc.gridAt || 0)) doc.gridAt--;
          if (doc.activeLayer === id) doc.activeLayer = doc.layers[Math.max(0, idx - 1)].id;
        }, 'layer');
        break;
    }
  }

  // ---------------------------------------------------------------- selectie

  /** Eigenschappenbalk van de selectie: exacte maten, hoek, stijl en acties. */
  updateSelectionUI() {
    const bar = $('#selection-bar');
    const found = [...this.selection].map((id) => this.store.findItem(id)).filter(Boolean);
    if (this.pointEdit && !(found.length === 1 && found[0].item.id === this.pointEdit)) this.pointEdit = null;
    const mixDlg = document.getElementById('dlg-mix');
    if (mixDlg?.open && !(found.length === 1 && found[0].item.id === this.mixFor && found[0].item.bond && this.state.tool === 'lasso')) mixDlg.close();
    else if (mixDlg?.open && !mixDlg.contains(document.activeElement)) this.renderMixDialog();
    const show = found.length > 0 && this.state.tool === 'lasso';
    bar.hidden = !show;
    if (!show) return;
    // balk aan de kant waar de selectie niet ligt
    const sb = selectionBox(found.map((f) => f.item));
    let atTop = false;
    if (sb) {
      const ys = [[sb.minX, sb.minY], [sb.maxX, sb.minY], [sb.maxX, sb.maxY], [sb.minX, sb.maxY]].map((p) => this.cam.toScreen(p)[1]);
      atTop = Math.max(...ys) > this.height - 130 && Math.min(...ys) > 110;
    }
    bar.classList.toggle('at-top', atTop);
    bar.classList.toggle('raised', !atTop && !!this.sun?.active);
    const items = found.map((f) => f.item);
    const it = items.length === 1 ? items[0] : null;
    const sc = this.store.doc.scale;
    const fmt = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('nl-NL', { maximumFractionDigits: d });
    const field = (key, label, value, unit, steps = false) => `<label class="pf">${label}${steps ? `<button type="button" class="step" data-step="${key}:-1" title="−15°">−</button>` : ''}<input data-k="${key}" inputmode="decimal" value="${value}">${steps ? `<button type="button" class="step" data-step="${key}:1" title="+15°">+</button>` : ''}<span>${unit}</span></label>`;
    const typeName = (i) => {
      if (i.cable) return CABLES[i.cable]?.name || 'Kabel';
      if (i.wall) return i.fence ? (FENCES[i.fence]?.name || 'Hek') : 'Muur';
      if (isGroup(i)) return 'Groep';
      if (isBed(i)) return 'Plantvak';
      if (i.type === 'shape' && i.hatch === 'bond' && i.bond) return 'Verharding';
      if (isRect(i)) return 'Rechthoek';
      if (i.type === 'shape') return { circle: 'Cirkel', polygon: 'Vorm', line: i.points.length === 2 ? 'Lijn' : 'Lijnstuk' }[i.kind] || 'Vorm';
      if (i.type === 'stencil') return STENCIL_MAP[i.symbol]?.name || 'Stencil';
      if (i.type === 'plant') return 'Bouwsteen';
      if (i.type === 'stones') return 'Gestrooide stenen';
      return { stroke: 'Penseelstreek', dim: i.kind === 'area' ? 'Oppervlakte' : 'Maatlijn', text: 'Tekst', image: 'Afbeelding' }[i.type] || 'Element';
    };
    const gidsSel = [...new Set(items.map((i) => i.gid).filter(Boolean))];
    const wholeGroup = !it && gidsSel.length === 1 && items.every((i) => i.gid === gidsSel[0]);
    let html = `<span class="count">${it ? typeName(it) + (it.gid ? ' (in groep)' : '') : wholeGroup ? `Groep van ${items.length}` : `${items.length} elementen`}</span>`;
    const arc = it?.arc && it.type === 'shape' ? arcParams(it.points) : null;
    if (arc) {
      html += field('arcD', 'Binnen-Ø', fmt(arc.r1 * 2), 'm') + field('arcW', 'Breedte', fmt(arc.r2 - arc.r1), 'm') + field('arcDeg', 'Boog', String(Math.round((arc.sweep * 180) / Math.PI)), '°');
    }
    if (it) {
      const size = arc ? {} : itemSize(it);
      const ang = itemAngle(it);
      if (size.w != null) {
        const round = it.type === 'stencil' && STENCIL_MAP[it.symbol]?.round && it.w === it.h;
        if (round) html += field('diam', 'Ø', fmt(size.w), 'm');
        else html += field('w', 'B', fmt(size.w), 'm') + field('h', 'D', fmt(size.h), 'm');
      }
      if (size.d != null) html += field('diam', 'Ø', fmt(size.d), 'm');
      if (size.len != null) html += field('len', 'Lengte', fmt(size.len), 'm');
      if (ang != null) html += field('angle', it.type === 'shape' && it.kind === 'line' ? 'Hoek' : 'Draaiing', String(displayAngle(ang)).replace('.', ','), '°', true);
      const area = closedArea(it);
      if (area != null && !isRect(it) && it.kind !== 'circle' && !isBed(it) && !isGroup(it)) html += `<span class="pinfo">${fmt(area, area < 100 ? 1 : 0)} m²</span>`;
      const roles = this.store.doc.planting?.roles || [];
      const roleSelect = (cur, empty) => `<select data-k="prole" title="Bouwsteen">${empty ? `<option value="">Geen bouwsteen</option>` : ''}${roles.map((r) => `<option value="${r.id}" ${r.id === cur ? 'selected' : ''}>${escapeHtml(r.code)} – ${escapeHtml(describeRole(r))}</option>`).join('')}</select>`;
      if (it.type === 'text') {
        // grootte in mm op papier (bij de tekenschaal), lettertype, vet en cursief; de kleur staat verderop
        html += field('textSize', 'Grootte', fmt(it.size / (sc / 1000), 1), 'mm');
        html += `<select data-k="textFont" title="Lettertype">${Object.entries(FONTS).map(([k2, f]) => `<option value="${k2}" ${(it.font || 'schreefloos') === k2 ? 'selected' : ''}>${f.name}</option>`).join('')}</select>`;
        html += `<button type="button" class="tgl ${it.bold ? 'on' : ''}" data-act="bold" title="Vet"><b>V</b></button>`;
        html += `<button type="button" class="tgl ${it.italic ? 'on' : ''}" data-act="italic" title="Cursief"><i>C</i></button>`;
        html += `<button type="button" class="tgl" data-act="edittext" title="Tekst wijzigen (of dubbeltik op de tekst)">Tekst wijzigen</button>`;
      }
      if (it.type === 'plant') html += roleSelect(it.role, false);
      if (it.type === 'shape' && it.cable) {
        html += `<select data-k="cableType" title="Soort kabel of leiding">${Object.entries(CABLES).map(([k, c]) => `<option value="${k}" ${k === it.cable ? 'selected' : ''}>${c.name}</option>`).join('')}</select>`;
        html += `<span class="pinfo" title="Lengte van de kabel (bestel ±10% extra)">${fmt(lineLength(it), 1)} m</span>`;
      }
      if (it.type === 'stencil' && (STENCIL_MAP[it.symbol]?.light?.volt || STENCIL_MAP[it.symbol]?.power)) {
        const L = STENCIL_MAP[it.symbol].light || STENCIL_MAP[it.symbol].power;
        html += field('watt', 'Vermogen', String(it.watt ?? L.watt), 'W');
        html += `<select data-k="volt" title="Spanning"><option value="230" ${(it.volt ?? L.volt) === 230 ? 'selected' : ''}>230 V</option><option value="12" ${(it.volt ?? L.volt) === 12 ? 'selected' : ''}>12/24 V</option></select>`;
      }
      if (it.type === 'shape' && CABLES[it.cable]?.profile) {
        const cnt = profileCounts(it);
        const nz = (it.zones || []).length;
        html += `<span class="pinfo" title="Spots in dit profiel">${Object.entries(cnt).filter(([, n]) => n).map(([k, n]) => `${n} ${SPOTS[k].short}`).join(', ') || 'geen spots'}${nz ? ` · ${nz} Casambi-${nz === 1 ? 'deel' : 'delen'}` : ''}</span>`;
        html += `<button type="button" class="tgl" data-act="profileEdit" title="Zelf bepalen waar welke spot komt, en welk deel van het profiel met Casambi wordt aangestuurd">Profiel indelen…</button>`;
      }
      if ((it.type === 'stencil' && STENCIL_MAP[it.symbol]?.light?.volt) || (it.type === 'shape' && it.cable === 'ledstrip')) {
        const opts = it.type === 'shape' ? { '': CONTROLS[''], module: CONTROLS.module } : CONTROLS; // ledstrip en profiel: met een module
        html += `<select data-k="ctrl" title="Bediening: gewoon, of draadloos met Casambi (app, schakelaars, sensoren, scènes)">${Object.entries(opts).map(([k, v]) => `<option value="${k}" ${(it.ctrl || '') === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
      }
      if ((it.type === 'shape' && it.cable) || (it.type === 'stencil' && isElectric(it.symbol))) html += `<button type="button" class="tgl" data-act="electra" title="Kabellengtes, lampen, vermogen en controles van de hele tuin">Elektra-overzicht</button>`;
      const elKind = it.type === 'stencil' && items.length === 1 ? elementKind(it.symbol) : null;
      if (elKind) {
        // planten in of bij een los element: één of meer soorten uit de database
        const rm = Object.fromEntries(roles.map((r) => [r.id, r]));
        const cs = elementCounts(it, rm).filter((c) => rm[c.role]);
        const nm = (c) => escapeHtml(rm[c.role].label || rm[c.role].code);
        html += `<button type="button" class="tgl${cs.length ? ' on' : ''}" data-act="elplants" title="Kies welke planten hier staan (${escapeHtml(ELEMENT_KINDS[elKind].what)}); meerdere soorten kan">${cs.length ? `Planten: ${cs.slice(0, 2).map(nm).join(', ')}${cs.length > 2 ? ` +${cs.length - 2}` : ''}` : `${ELEMENT_KINDS[elKind].what.charAt(0).toUpperCase() + ELEMENT_KINDS[elKind].what.slice(1)} kiezen…`}</button>`;
      } else if (it.type === 'stencil' && (it.role || isPlantStencil(it.symbol))) html += roleSelect(it.role, true);
      // een wensvakje of groepje ligt in een plantvak: met één tik naar het hele vak
      if (isGroup(it) && items.length === 1 && this.store.findItem(it.bedId)) html += `<button type="button" class="tgl" data-act="selectBed" title="Het hele plantvak selecteren waar dit ${it.wish ? 'wensvakje' : 'groepje'} in ligt (of tik nog een keer op dezelfde plek)">Hele plantvak selecteren</button>`;
      if (isGroup(it) && it.wish) {
        html += `<span class="pinfo" title="Wensvakje: wat je hier wilt">Wens: ${escapeHtml(wishText(it.wish))}</span>`;
        html += `<button type="button" class="tgl" data-plan="wishpick" title="Kies een plant die bij deze wens past (paneel Beplanting)">${(it.planting?.mix || []).length ? 'Andere plant kiezen' : 'Kies plant'}</button>`;
      }
      if (isBed(it) || isGroup(it)) {
        const mix = it.planting?.mix || [];
        const inMix = new Set(mix.map((m) => m.role));
        // past de bouwsteen bij het type vak uit de schets (hoogte)?
        const bt = isBed(it) ? it.btype : this.store.findItem(it.bedId)?.item?.btype;
        const fit = (r) => fitsBedType(r.height, bt, r.kind);
        // korte samenvatting; de planten kies en wijzig je in de zijbalk van het plantvak
        const inIt = roles.filter((r) => inMix.has(r.id));
        const nm = (r) => escapeHtml(r.label || r.code);
        if (inIt.length && !(isGroup(it) && it.wish)) html += `<span class="pmix" title="${inIt.map((r) => escapeHtml(r.label || r.code)).join(', ')}">${isBed(it) ? 'Basis' : 'Groepje'}: ${inIt.slice(0, 2).map(nm).join(', ')}${inIt.length > 2 ? ` +${inIt.length - 2}` : ''}</span>`;
        // bij een wensvakje is er al 'Kies plant'
        if (!(isGroup(it) && it.wish)) html += `<button type="button" class="tgl" data-act="openbed" title="Dit plantvak inrichten in de zijbalk (planten, wensen, controle)">${inIt.length ? 'Plantvak openen' : 'Planten kiezen'}</button>`;
        const off = inIt.filter((r) => !fit(r));
        if (off.length) html += `<span class="pinfo warn" title="Deze planten zijn hoger of lager dan het type vak uit de schets">Past niet bij ${escapeHtml(BED_TYPES[bt].label.toLowerCase())}: ${off.map(nm).join(', ')}</span>`;
        const veg = isBed(it) && it.btype === 'moestuin';
        const st = this.planStats(it);
        if (veg) {
          // moestuin: bedden en rijen in plaats van een mengsel
          const gp = gardenPlants(it, Object.fromEntries(roles.map((r) => [r.id, r])));
          const ns = new Set(gp.map((x) => x.role)).size;
          html += `<span class="pinfo" title="Gewassen in de bedden (rijen × planten per rij)">${ns} gewas${ns === 1 ? '' : 'sen'} · ${gp.reduce((a, x) => a + x.n, 0)} st.</span>`;
        } else if (st) {
          const m2 = (v) => fmt(v, v < 100 ? 1 : 0);
          const txt = st.groups ? `${m2(st.total)} m², basis ${m2(st.area)} m²` : `${m2(st.area)} m²`;
          html += `<span class="pinfo" title="Geschat aantal planten (driehoeksverband)${st.groups ? ' in de basis, buiten de groepen' : ''}">${txt} · ${st.count} st.</span>`;
        }
        if (isBed(it)) {
          const hasGroups = (st?.groups || 0) > 0;
          if (!veg) html += `<button type="button" class="tgl" data-plan="suggest" title="Groepen (drifts) voorstellen voor structuur en accenten">${hasGroups ? 'Opnieuw automatisch leggen' : 'Leg automatisch groepjes'}</button>`;
          html += `<label class="pf" title="Naam van het plantvak (staat in het vak op de tekening)">Naam<input data-k="bedName" class="wide" value="${escapeHtml(it.name || '')}" placeholder="bijv. Border oost"></label>`;
          html += `<select data-k="btype" title="Type plantvak voor de schets: hoe hoog wordt het ongeveer">${[['', 'Type: nog open'], ...Object.entries(BED_TYPES).map(([k, v]) => [k, `${v.name} (${v.examples ? v.examples + ', ' : ''}${v.range})`])].map(([k, n]) => `<option value="${k}" ${(it.btype || '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
          html += `<select data-k="soil" title="Ondergrond van het plantvak">${Object.entries(SOILS).map(([k, v]) => `<option value="${k}" ${(it.soil || 'aarde') === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`;
          html += `<button type="button" class="tgl ${it.clipPlants ? 'on' : ''}" data-act="clipPlants" title="Planten groeien normaal over de rand van het vak. Zet dit aan om ze strak binnen de rand te tekenen (bijv. voor een technische tekening).">Binnen de rand</button>`;
          if (hasGroups) html += `<button type="button" class="tgl" data-plan="cleargroups" title="Alle groepen in dit vak verwijderen">Wis groepen</button>`;
        }
      } else if (it.type === 'shape' && !it.wall && (it.kind === 'polygon' || it.kind === 'circle') && it.points.length >= (it.kind === 'circle' ? 2 : 3)) {
        html += `<button type="button" class="tgl" data-plan="makebed" title="Een plantvak maken met deze omtrek">Maak plantvak</button>`;
      }
    }
    if (!it || itemAngle(it) == null) {
      // draaien met een exact aantal graden (om het midden van de selectie)
      html += field('rotby', 'Draai', '0', '°', true);
    }
    if (!it) html += field('scaleby', 'Schaal', '100', '%');
    const shapes = items.filter((i) => i.type === 'shape' || i.type === 'stroke');
    if (items.some((i) => i.type === 'stencil' || i.type === 'shape')) {
      const hs = [...new Set(items.filter((i) => i.type === 'stencil' || i.type === 'shape').map((i) => itemHeight(i)))];
      html += field('height', 'Hoogte', hs.length === 1 ? fmt(hs[0]) : '', 'm');
    }
    html += '<span class="sepv"></span>';
    const colored = items.find((i) => i.color);
    if (colored) html += `<label class="pf" title="Lijnkleur">Kleur<input type="color" data-k="color" value="${colored.color.length === 7 ? colored.color : '#1d2b36'}"></label>`;
    const walls = shapes.filter((i) => i.wall);
    if (walls.length && !walls[0].fence) html += field('wallT', 'Dikte', fmt(walls[0].width), 'm');
    if (walls.length) html += `<select data-k="fence" title="Muur of soort hekwerk"><option value="">Muur</option>${Object.entries(FENCES).map(([k, f]) => `<option value="${k}" ${walls[0].fence === k ? 'selected' : ''}>${f.name}</option>`).join('')}</select>`;
    if (shapes.length > walls.length) {
      const sh = shapes.find((i) => !i.wall);
      const w = sh.width ? Math.round((sh.width / sc) * 1000 * 100) / 100 : 0.35;
      html += field('lw', 'Lijn', String(w).replace('.', ','), 'mm');
      // omtrek van vlakken uitzetten of doorzichtig maken (de vulling blijft)
      const outl = items.filter((i) => i.type === 'shape' && !i.wall && (i.kind === 'polygon' || i.kind === 'circle'));
      if (outl.length) {
        const on = outl[0].stroke !== false;
        html += `<button type="button" class="tgl ${on ? 'on' : ''}" data-act="stroke" title="Omtrek tonen of verbergen">${on ? 'Omtrek aan' : 'Omtrek uit'}</button>`;
        if (on) {
          const v = Math.round((outl[0].strokeAlpha ?? 1) * 100);
          html += `<label class="pf prange" title="Doorzichtigheid van de omtrek">Omtrek<input type="range" data-k="strokeAlpha" min="0" max="100" step="5" value="${v}"><span>${v}%</span></label>`;
        }
      }
    }
    const stencils = items.filter((i) => i.type === 'stencil' && !STENCIL_MAP[i.symbol]?.opening);
    const range = (key, label, val, title) => `<label class="pf prange" title="${title}">${label}<input type="range" data-k="${key}" min="${key === 'opacity' ? 10 : 0}" max="100" step="5" value="${val}"><span>${val}%</span></label>`;
    if (stencils.length) {
      const st = stencils[0];
      const fc = st.fillColor || st.color || STENCIL_MAP[st.symbol]?.color || '#5a8f3c';
      html += `<label class="pf" title="Vulkleur">Vulling<input type="color" data-k="fillColor" value="${fc.length === 7 ? fc : '#5a8f3c'}"></label>`;
      html += range('fillAlpha', 'Sterkte', Math.round((st.fillAlpha ?? 0.25) * 100), 'Hoe sterk de vulkleur is');
    }
    const filled = items.filter((i) => i.type === 'shape' && !i.wall && i.fill && (i.kind === 'polygon' || i.kind === 'circle'));
    if (filled.length) {
      html += `<label class="pf" title="Vulkleur">Vulling<input type="color" data-k="fillColor" value="${filled[0].fill.length === 7 ? filled[0].fill : '#7a9a5a'}"></label>`;
      html += range('fillAlpha', 'Sterkte', Math.round((filled[0].fillAlpha ?? 0.35) * 100), 'Hoe sterk de vulkleur is');
    }
    html += range('opacity', 'Dekking', Math.round((items[0].opacity ?? 1) * 100), 'Doorzichtigheid van het element');
    if (it && it.type === 'stencil' && STENCIL_MAP[it.symbol]?.gapAdjust) {
      const pl = padLayout(it.w, it.h, it.gap);
      html += field('gap', 'Tussenruimte', String(Math.round(pl.gap * 100)), 'cm') + `<span class="pinfo">${pl.n} stenen</span>`;
    }
    if (it && it.type === 'stones') {
      html += `<span class="pinfo" title="Aantal stenen in dit veld">${it.cells.length.toLocaleString('nl-NL')} stenen · ${escapeHtml(it.bondName || describeBond(it.bond))}</span>`;
      if (it.gen) {
        html += `<label class="pf" title="Hoeveel van het vak met stenen bedekt is">Dichtheid<input type="range" min="10" max="100" step="5" data-scatter="density" value="${Math.round((it.gen.density ?? 0.6) * 100)}"></label>`;
        html += `<label class="pf" title="Hoe breed de rafelige rand is (0 = strak tot de rand)">Rafelrand<input type="range" min="0" max="100" step="5" data-scatter="edge" value="${Math.round((it.gen.edge ?? 0.5) * 100)}"></label>`;
        html += `<button type="button" class="tgl" data-act="scatterAgain" title="Een ander willekeurig patroon (handmatig gestrooide stenen gaan dan verloren)">Opnieuw</button>`;
      }
      html += `<label class="pf" title="Kleur van de stenen">Steen<input type="color" data-scatter="color" value="${it.bond.color || '#8d8a84'}"></label>`;
      html += `<select data-scatter="finish" title="Afwerking van de stenen">${Object.entries(FINISHES).map(([k, v]) => `<option value="${k}" ${(it.bond.finish || 'getrommeld') === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`;
      html += `<button type="button" class="tgl" data-act="scatterBrush" title="Met het penseel stenen bijstrooien of weghalen">Bijstrooien…</button>`;
    }
    const stones = items.filter((i) => i.type === 'stencil' && STENCIL_MAP[i.symbol]?.stone);
    if (stones.length) {
      const s0 = stones[0];
      const curS = STONE_SIZES.find((z) => Math.abs(z.l - Math.max(s0.w, s0.h)) < 1e-6 && Math.abs(z.w - Math.min(s0.w, s0.h)) < 1e-6);
      const groups = [...new Set(STONE_SIZES.map((z) => z.group))];
      html += `<select data-k="stoneSize" title="Standaardmaat">${curS ? '' : '<option value="" selected>Eigen maat</option>'}${groups.map((gr) => `<optgroup label="${gr}">${STONE_SIZES.filter((z) => z.group === gr).map((z) => `<option value="${z.id}" ${curS === z ? 'selected' : ''}>${z.name}</option>`).join('')}</optgroup>`).join('')}</select>`;
      html += `<select data-k="finish" title="Afwerking van de steen">${Object.entries(FINISHES).map(([k, v]) => `<option value="${k}" ${(s0.finish || 'glad') === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`;
    }
    if (items.some((i) => i.type === 'stencil' && STENCIL_MAP[i.symbol]?.reshape)) html += `<button type="button" class="tgl" data-act="reshape" title="Een andere, willekeurige vorm voor deze steen(en)">Andere vorm</button>`;
    if (it && it.type === 'stencil' && STENCIL_MAP[it.symbol]?.swing) html += `<button type="button" class="tgl" data-act="mirror" title="Scharnier naar de andere kant">Spiegelen</button>`;
    // begroeiing van pergola's en de soort klimplant
    const climbs = items.filter((i) => i.type === 'stencil' && (STENCIL_MAP[i.symbol]?.climb || STENCIL_MAP[i.symbol]?.climbPlant));
    if (climbs.length) {
      const c0 = { ...STENCIL_MAP[climbs[0].symbol].defaults, ...climbs[0] };
      const opts = (o, cur) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${typeof v === 'string' ? v : v.name}</option>`).join('');
      if (climbs.some((i) => STENCIL_MAP[i.symbol].climb)) html += `<select data-k="grow" title="Begroeiing met klimplanten">${opts(GROW, c0.grow || 'geen')}</select>`;
      if (!(climbs[0].plants?.length) && ((c0.grow || 'geen') !== 'geen' || STENCIL_MAP[climbs[0].symbol].climbPlant)) html += `<select data-k="growKind" title="Soort klimplant">${opts(CLIMBERS, c0.growKind || 'blauweregen')}</select>`;
    }
    const closed = items.filter((i) => i.type === 'shape' && !i.wall && (i.kind === 'polygon' || i.kind === 'circle'));
    if (closed.length) {
      html += `<button type="button" class="tgl ${closed[0].fill ? 'on' : ''}" data-act="fill" title="Vulling aan/uit">Vulling</button>`;
      const c0 = closed[0];
      const lib = this.settings.bondLibrary || {};
      const bondSel = c0.hatch === 'bond' && c0.bond ? `<option value="" selected>Verband: ${escapeHtml(c0.bondName || describeBond(c0.bond))}</option>` : '';
      const bondOpts = (Object.keys(lib).length ? `<optgroup label="Mijn bouwstenen">${Object.entries(lib).map(([k, v]) => `<option value="bs:my:${k}">${escapeHtml(v.name)}</option>`).join('')}</optgroup>` : '')
        + [...new Set(Object.values(BOND_PRESETS).map((v) => v.group))].map((gr) => `<optgroup label="Bouwstenen: ${gr.toLowerCase()}">${Object.entries(BOND_PRESETS).filter(([, v]) => v.group === gr).map(([k, v]) => `<option value="bs:pre:${k}">${escapeHtml(v.name)}</option>`).join('')}</optgroup>`).join('');
      html += `<select data-k="hatch" title="Materiaal, arcering of verband (bouwsteen)">${bondSel}${hatchOptions(c0.hatch === 'bond' ? '' : c0.hatch || 'none')}${bondOpts}</select>`;
      const polys = closed.filter((i) => i.kind === 'polygon' && ((i.hatch && i.hatch !== 'none') || i.border));
      if (polys.length) html += `<select data-k="border" title="Rand langs de binnenkant (rollaag, kasseien, opsluitband)">${Object.entries(BORDERS).map(([k, v]) => `<option value="${k}" ${(polys[0].border || 'geen') === k ? 'selected' : ''}>${k === 'geen' ? 'Rand: geen' : v.name}</option>`).join('')}</select>`;
      if (it && it.hatch === 'bond' && it.bond) {
        const bd = it.bond;
        const cm = (v) => String(Math.round(v * 1000) / 10).replace('.', ',');
        const cur = STONE_SIZES.find((z) => Math.abs(z.l - Math.max(bd.l, bd.w)) < 1e-6 && Math.abs(z.w - Math.min(bd.l, bd.w)) < 1e-6);
        const groups = [...new Set(STONE_SIZES.map((z) => z.group))];
        const ar = paveArea(it);
        html += `<label class="pf" title="Naam van het verhardingsvak (staat in het vak op de tekening)">Naam<input data-k="vakName" class="wide" value="${escapeHtml(it.name || '')}" placeholder="bijv. Terras"></label>`;
        html += `<span class="pinfo" title="Oppervlakte en geschat aantal stenen (zonder snijverlies)">${fmt(ar, ar < 100 ? 1 : 0)} m² · ${materialAmount(bd, ar, stoneCount(bd, ar))}</span>`;
        html += `<select data-k="bondType" title="Verband (legpatroon)">${Object.entries(BOND_TYPES).map(([k, v]) => `<option value="${k}" ${bd.type === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`;
        const SURF = BOND_TYPES[bd.type]?.surface;
        if (SURF) {
          html += `<select data-k="bondFill" title="Materiaal van de halfverharding">${Object.entries(FILLS).filter(([k2]) => k2 !== 'gras').map(([k2, v]) => `<option value="${k2}" ${(bd.fill || 'kalk') === k2 ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`;
          html += `<label class="pf" title="Kleur van de halfverharding">Kleur<input type="color" data-k="bondColor" value="${bd.color || '#e3d3a6'}"></label>`;
          if ((bd.fill || 'kalk') === 'kalk') html += `<select data-k="bondGrain" title="Korrelgrootte"><option value="" ${bd.grain ? '' : 'selected'}>Fijne korrel</option><option value="grof" ${bd.grain === 'grof' ? 'selected' : ''}>Grove korrel</option></select>`;
        }
        if (!SURF) html += `<select data-k="bondSize" title="Steenmaat (standaardmaten)">${cur ? '' : '<option value="" selected>Eigen maat</option>'}${groups.map((gr) => `<optgroup label="${gr}">${STONE_SIZES.filter((z) => z.group === gr).map((z) => `<option value="${z.id}" ${cur === z ? 'selected' : ''}>${z.name}</option>`).join('')}</optgroup>`).join('')}</select>`;
        if (!SURF) {
          html += field('bondL', 'Steen', cm(Math.max(bd.l, bd.w)), '×') + field('bondW', '', cm(Math.min(bd.l, bd.w)), 'cm');
          html += field('bondJoint', 'Voeg', String(Math.round((bd.joint ?? 0.003) * 10000) / 10).replace('.', ','), 'mm');
          html += `<label class="pf" title="Kleur van de stenen">Steen<input type="color" data-k="bondColor" value="${bd.color || '#a8503c'}"></label>`;
          const pal = bondPalette(bd);
          html += `<button type="button" class="tgl${pal ? ' on' : ''}" data-act="mix" title="Meerdere steenkleuren mengen: aantal kleuren, verhouding en hoe ze terugkomen">${pal ? `${pal.length} kleuren` : 'Kleuren mengen'}…</button>`;
          html += `<label class="pf" title="Kleur van de voeg">Voeg<input type="color" data-k="bondJointColor" value="${bd.jointColor || '#8a857c'}"></label>`;
          const BT = BOND_TYPES[bd.type] || {};
          if (BT.tile) html += field('bondTile', BT.name.startsWith('Kassei') ? 'Vak' : 'Tegel', cm(bd.tile || 0.6), 'cm');
          if (BT.fill) {
            html += `<select data-k="bondFill" title="Waarmee de gaten of het rooster gevuld zijn">${Object.entries(FILLS).map(([k2, v]) => `<option value="${k2}" ${(bd.fill || 'gras') === k2 ? 'selected' : ''}>Vulling: ${v.name}</option>`).join('')}</select>`;
            html += `<label class="pf" title="Kleur van de vulling">Vulling<input type="color" data-k="bondColor2" value="${bd.color2 || FILLS[bd.fill || 'gras'].color}"></label>`;
          }
          if ((bd.joint ?? 0.003) >= 0.008 || bd.jointFill) {
            html += `<select data-k="jointFill" title="Wat er in de voeg zit (bij een brede voeg)"><option value="" ${bd.jointFill ? '' : 'selected'}>Voeg: effen</option>${Object.entries(FILLS).map(([k2, v]) => `<option value="${k2}" ${bd.jointFill === k2 ? 'selected' : ''}>Voeg: ${v.name.toLowerCase()}</option>`).join('')}</select>`;
          }
          if (BT.two) {
            html += `<label class="pf" title="Tweede kleur (tegels, kasseien of de tweede tint)">2e kleur<input type="color" data-k="bondColor2" value="${bd.color2 || '#9a9a96'}"></label>`;
            html += `<select data-k="bondFinish2" title="Afwerking van de tweede steen">${Object.entries(FINISHES).map(([k2, v]) => `<option value="${k2}" ${(bd.finish2 || bd.finish || 'glad') === k2 ? 'selected' : ''}>2e: ${v.name}</option>`).join('')}</select>`;
          }
          html += `<select data-k="bondFinish" title="Afwerking van de stenen">${Object.entries(FINISHES).map(([k, v]) => `<option value="${k}" ${(bd.finish || 'glad') === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`;
          html += field('hatchRot', 'Legrichting', String(displayAngle(hatchAngle(it))).replace('.', ','), '°');
        }
        if (!SURF && it.kind === 'polygon') html += `<button type="button" class="tgl" data-act="scatterize" title="Losse stenen in groepjes die naar de rand uitdunnen, met grind (of zand, split) ertussen, zoals kinderkopjes in een grindpad">Willekeurig strooien</button>`;
        html += `<button type="button" class="tgl" data-act="saveBond" title="Dit verband (met steenmaat, kleur, voeg, afwerking en rand) bewaren als eigen bouwsteen, voor al je tekeningen">Bewaar als bouwsteen</button>`;
        if (it.bondLib && lib[it.bondLib]) html += `<button type="button" class="tgl" data-act="deleteBond" title="Deze bouwsteen uit 'Mijn bouwstenen' verwijderen (vlakken die hem gebruiken blijven zoals ze zijn)">Bouwsteen verwijderen</button>`;
      }
      if (it && it.hatch && it.hatch !== 'none' && HATCHES[it.hatch]?.size) {
        const hd = HATCHES[it.hatch];
        const hex = (c, d) => (c && c.length === 7 ? c : d);
        html += field('hatchRot', 'Legrichting', String(displayAngle(hatchAngle(it))).replace('.', ','), '°');
        if (hd.bg) html += `<label class="pf" title="Kleur van de tegels, klinkers of het materiaal">Materiaal<input type="color" data-k="matColor" value="${hex(it.matColor || hd.bg, '#b06a52')}"></label>`;
        html += `<label class="pf" title="Kleur van de voegen en lijnen">Voeg<input type="color" data-k="hatchColor" value="${hex(it.hatchColor || hd.joint || it.color, '#333333')}"></label>`;
      }
    }
    html += '<span class="sepv"></span>';
    if (items.length > 1 && !wholeGroup) html += `<button type="button" class="tgl" data-sel="group" title="Groeperen: blijven los, maar bewegen als één geheel (Ctrl/Cmd+G)">Groeperen</button>`;
    if (this.openGroup) html += `<button type="button" class="tgl on" data-sel="closegroup" title="De groep is open (na dubbeltikken): je bewerkt één onderdeel. Sluiten = weer de hele groep selecteren">Groep sluiten</button>`;
    if (gidsSel.length && !this.openGroup) html += `<button type="button" class="tgl" data-sel="ungroup" title="Groep opheffen (Ctrl/Cmd+Shift+G)">Groep opheffen</button>`;
    if (it && it.type === 'stencil' && STENCIL_MAP[it.symbol]?.asHatch) html += `<button type="button" class="tgl" data-sel="toshape" title="Omzetten naar een vlak met hetzelfde materiaal: dan kun je de hoeken verslepen en het samenvoegen">Omzetten naar vlak</button>`;
    if (items.filter((i) => mergeable(i)).length > 1) html += `<button type="button" class="tgl" data-sel="merge" title="Samenvoegen tot één vlak (de instellingen van het grootste vak blijven)">Samenvoegen</button>`;
    if (this.alignUnits(found).length > 1) {
      // uitlijnen en verdelen, zoals in een opmaakprogramma (een groep telt als één geheel)
      const al = [['left', 'alignLeft', 'Links uitlijnen'], ['centerH', 'alignCenterH', 'Midden uitlijnen (horizontaal)'], ['right', 'alignRight', 'Rechts uitlijnen'], ['top', 'alignTop', 'Boven uitlijnen'], ['middleV', 'alignMiddleV', 'Midden uitlijnen (verticaal)'], ['bottom', 'alignBottom', 'Onder uitlijnen']];
      html += `<span class="aligns">${al.map(([m, ic, t]) => `<button type="button" data-align="${m}" title="${t}">${icon(ic, 20)}</button>`).join('')}`;
      const ref0 = found[0] && itemSize(found[0].item);
      if (ref0 && (ref0.w != null || ref0.d != null || ref0.len != null)) {
        html += `<span class="aligns" title="Maat overnemen van het eerst geselecteerde element">`
          + `<button type="button" data-same="w" title="Zelfde breedte als het eerst geselecteerde">=B</button>`
          + (ref0.h != null ? `<button type="button" data-same="h" title="Zelfde diepte als het eerst geselecteerde">=D</button>` : '')
          + `<button type="button" data-same="both" title="Zelfde maat (breedte en diepte) als het eerst geselecteerde">=B×D</button></span>`;
      }
      const sp = this.spacingInfo(found);
      html += `</span>` + field('spacing', sp.axis === 'u' ? 'Afstand ↔' : 'Afstand ↕', sp.gap == null ? '' : String(Math.round(sp.gap * 1000) / 10).replace('.', ','), 'cm') + `<span class="aligns">`;
      if (this.alignUnits(found).length > 2) html += `<button type="button" data-align="distH" title="Horizontaal gelijk verdelen (gelijke tussenruimte)">${icon('distH', 20)}</button><button type="button" data-align="distV" title="Verticaal gelijk verdelen (gelijke tussenruimte)">${icon('distV', 20)}</button>`;
      html += '</span>';
    }
    html += `<span class="aligns"><button type="button" data-flip="h" title="Horizontaal spiegelen (links ↔ rechts)">${icon('flipH', 20)}</button><button type="button" data-flip="v" title="Verticaal spiegelen (boven ↕ onder)">${icon('flipV', 20)}</button></span>`;
    // rechthoek of boog: de losse hoekpunten verslepen (vrije vormen hebben hun punten al)
    if (it && it.type === 'shape' && it.kind === 'polygon' && !it.wall) {
      html += `<button type="button" class="${this.pointEdit === it.id ? 'on' : ''}" data-act="points" title="Punten bewerken: hoekpunten los verslepen en met + punten toevoegen (een rechthoek wordt dan een vrije vorm; bij een boog blijven de randen rond)">${icon('points', 20)}</button>`;
    }
    html += `<button data-sel="duplicate" title="Dupliceren">${icon('copy', 20)}</button>`;
    html += `<button data-sel="front" title="Naar voren">${icon('front', 20)}</button>`;
    html += `<button data-sel="back" title="Naar achteren">${icon('back', 20)}</button>`;
    // laag waarin de selectie staat (kies een andere om te verplaatsen)
    const selLayers = [...new Set(found.map((f) => f.layer.id))];
    const oneLayer = selLayers.length === 1 ? selLayers[0] : null;
    html += `<label class="pf" title="Laag waarin het element staat; kies een andere laag om het te verplaatsen">Laag<select data-sel="layer">${oneLayer ? '' : '<option value="" selected>Meerdere lagen</option>'}${[...this.store.doc.layers].reverse().map((l) => `<option value="${l.id}" ${l.id === oneLayer ? 'selected' : ''}>${escapeHtml(l.name)}${l.locked ? ' (vergrendeld)' : ''}</option>`).join('')}</select></label>`;
    html += `<button data-sel="delete" title="Verwijderen">${icon('trash', 20)}</button>`;
    html += `<button data-sel="done" title="Klaar">${icon('check', 20)}</button>`;
    bar.innerHTML = html;

    for (const b of bar.querySelectorAll('[data-align]')) b.addEventListener('click', () => this.alignSelection(b.dataset.align));
    for (const b of bar.querySelectorAll('[data-flip]')) b.addEventListener('click', () => this.flipSelection(b.dataset.flip));
    for (const b of bar.querySelectorAll('[data-same]')) b.addEventListener('click', () => this.sameSize(b.dataset.same));
    for (const b of bar.querySelectorAll('[data-sel]')) {
      if (b.tagName === 'SELECT') b.addEventListener('change', () => this.selectionAction('layer', b.value));
      else b.addEventListener('click', () => this.selectionAction(b.dataset.sel));
    }
    for (const inp of bar.querySelectorAll('input[type=range][data-k]')) {
      const out = inp.nextElementSibling;
      inp.addEventListener('input', () => { if (out) out.textContent = `${inp.value}%`; this.applyProperty(inp.dataset.k, inp.value, { live: true }); });
      inp.addEventListener('change', () => this.applyProperty(inp.dataset.k, inp.value, { commit: true }));
    }
    for (const inp of bar.querySelectorAll('input[data-k]:not([type=range]), select[data-k]')) {
      inp.addEventListener('change', () => this.applyProperty(inp.dataset.k, inp.value));
      if (inp.tagName === 'INPUT') inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    }
    for (const b of bar.querySelectorAll('[data-step]')) {
      b.addEventListener('click', () => {
        const [k, dir] = b.dataset.step.split(':');
        if (k === 'rotby') this.applyProperty('rotby', String(15 * Number(dir)));
        else {
          const cur = displayAngle(itemAngle(it));
          // naar het volgende veelvoud van 15°
          const next = Number(dir) > 0 ? Math.floor(cur / 15 + 1e-6) * 15 + 15 : Math.ceil(cur / 15 - 1e-6) * 15 - 15;
          this.applyProperty('angle', String(next));
        }
      });
    }
    bar.querySelector('[data-act="fill"]')?.addEventListener('click', () => this.applyProperty('fill'));
    bar.querySelector('[data-act="bold"]')?.addEventListener('click', () => this.applyProperty('bold'));
    bar.querySelector('[data-act="italic"]')?.addEventListener('click', () => this.applyProperty('italic'));
    bar.querySelector('[data-act="edittext"]')?.addEventListener('click', () => this.editText(it.id));
    bar.querySelector('[data-act="points"]')?.addEventListener('click', () => {
      this.pointEdit = this.pointEdit === it.id ? null : it.id;
      if (this.pointEdit) this.toast(arc ? 'Sleep een hoekpunt langs de rand of naar binnen/buiten; de + in het midden verandert alleen de straal.' : 'Sleep een hoekpunt; met de + midden op een zijde voeg je een punt toe.', 4000);
      this.updateSelectionUI();
      this.requestRender();
    });
    bar.querySelector('[data-act="mirror"]')?.addEventListener('click', () => this.applyProperty('mirror'));
    bar.querySelector('[data-act="see"]')?.addEventListener('click', () => this.applyProperty('see'));
    bar.querySelector('[data-act="stroke"]')?.addEventListener('click', () => this.applyProperty('stroke'));
    bar.querySelector('[data-act="saveBond"]')?.addEventListener('click', () => this.saveBondBlock());
    bar.querySelector('[data-act="scatterize"]')?.addEventListener('click', () => this.scatterize(it));
    bar.querySelector('[data-act="scatterAgain"]')?.addEventListener('click', () => this.regenScatter(it, { seed: Math.floor(Math.random() * 1e5) }));
    bar.querySelector('[data-act="scatterBrush"]')?.addEventListener('click', () => {
      this.state.paveShape = 'strooien';
      this.setTool('pave');
      this.toast('Strooi met het penseel over het veld; zet Weghalen aan om stenen weg te halen.', 3500);
    });
    for (const el of bar.querySelectorAll('[data-scatter]')) {
      const k = el.dataset.scatter;
      el.addEventListener(el.type === 'range' ? 'change' : 'input', () => {
        if (k === 'density' || k === 'edge') this.regenScatter(it, { [k]: Number(el.value) / 100 });
        else this.store.mutate(() => { it.bond = { ...it.bond, [k]: el.value }; }, 'stones');
        this.requestRender();
      });
    }
    bar.querySelector('[data-act="mix"]')?.addEventListener('click', () => this.openMixDialog(it));
    bar.querySelector('[data-act="deleteBond"]')?.addEventListener('click', () => this.deleteBondBlock());
    bar.querySelector('[data-act="reshape"]')?.addEventListener('click', () => this.applyProperty('reshape'));
    bar.querySelector('[data-act="clipPlants"]')?.addEventListener('click', () => this.applyProperty('clipPlants'));
    bar.querySelector('[data-act="electra"]')?.addEventListener('click', () => this.openElectra());
    bar.querySelector('[data-act="selectBed"]')?.addEventListener('click', () => {
      const g = this.store.findItem([...this.selection][0])?.item;
      const bed = g && this.store.findItem(g.bedId);
      if (!bed) return;
      if (bed.layer.id !== this.store.doc.activeLayer) this.setActiveLayer(bed.layer.id);
      this.setSelection(new Set([bed.item.id]));
    });
    bar.querySelector('[data-act="profileEdit"]')?.addEventListener('click', () => this.openProfile([...this.selection][0]));
    bar.querySelector('[data-act="elplants"]')?.addEventListener('click', () => this.plantPanel.openElementPlants([...this.selection][0]));
    bar.querySelector('[data-act="openbed"]')?.addEventListener('click', () => {
      if (this.plantPanel.el.hidden) this.plantPanel.open(); else this.plantPanel.render();
    });
    for (const b of bar.querySelectorAll('[data-plan]')) b.addEventListener('click', () => this.planAction(b.dataset.plan));
  }

  /**
   * Profiel indelen: een schematische balk (het profiel recht getrokken) waarop je spots plaatst en versleept,
   * een lijst met per spot de plek en de soort, en de delen die met Casambi worden aangestuurd.
   */
  openProfile(id) {
    const found = this.store.findItem(id);
    if (!found || !CABLES[found.item.cable]?.profile) return;
    let dlg = document.getElementById('dlg-profile');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlg-profile'; document.body.appendChild(dlg); }
    const item = () => this.store.findItem(id)?.item;
    const L = lineLength(found.item);
    const m2 = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
    let addType = 'down';
    const save = (fn) => {
      this.store.mutate(() => {
        const it = item();
        if (!it) return;
        it.spots = spotList(it).map((s) => ({ type: s.type, t: s.t, ...(s.side ? { side: s.side } : {}) }));
        it.zones = it.zones || [];
        fn(it);
        it.spots.sort((a, b) => a.t - b.t);
        if (!it.zones.length) delete it.zones;
      }, 'profile');
      draw();
    };
    const W = 640, H = 90, PAD = 20;
    const X = (t) => PAD + (t / L) * (W - 2 * PAD);
    const T = (x) => Math.max(0, Math.min(L, ((x - PAD) / (W - 2 * PAD)) * L));
    const draw = () => {
      const it = item();
      if (!it) { dlg.close(); return; }
      const spots = spotList(it);
      const zones = it.zones || [];
      const cnt = profileCounts(it);
      const icon2 = (type) => (type === 'down' ? '●' : type === 'kameleon' ? '◐' : '▼');
      dlg.innerHTML = `
        <form method="dialog" class="dlg wide profile">
          <header><h2>Profiel indelen: ${escapeHtml(CABLES[it.cable].name)} (${m2(L)} m)</h2><button class="x" value="close">${icon('close')}</button></header>
          <p class="hint">Tik op het profiel om een spot te plaatsen, sleep een spot om hem te verplaatsen. De blauwe stukken worden met Casambi aangestuurd. Links is het begin van het profiel (waar je begon met tekenen).</p>
          <div class="row"><span>Nieuwe spot:</span><span class="seg">${Object.entries(SPOTS).map(([k, v]) => `<button type="button" data-add="${k}" class="${k === addType ? 'on' : ''}" title="${escapeHtml(v.name)}">${icon2(k)} ${v.short}</button>`).join('')}</span><button type="button" data-act="even" title="De spots op gelijke afstand zetten">Gelijk verdelen</button></div>
          <svg class="pbar" viewBox="0 0 ${W} ${H}" width="100%">
            ${zones.map((z, i) => `<rect class="zone" data-z="${i}" x="${X(Math.min(z.from, z.to))}" y="${H / 2 - 16}" width="${Math.max(2, X(Math.max(z.from, z.to)) - X(Math.min(z.from, z.to)))}" height="32" rx="4"></rect>`).join('')}
            <rect class="rail" x="${PAD}" y="${H / 2 - 5}" width="${W - 2 * PAD}" height="10" rx="3"></rect>
            ${Array.from({ length: Math.floor(L) + 1 }, (_, m) => `<line class="tick" x1="${X(m)}" x2="${X(m)}" y1="${H / 2 + 8}" y2="${H / 2 + 14}"></line><text class="tl" x="${X(m)}" y="${H - 4}">${m} m</text>`).join('')}
            ${spots.map((s, i) => `<g class="spot ${s.type}" data-i="${i}" transform="translate(${X(s.t)},${H / 2})"><circle r="9"></circle><text y="4">${icon2(s.type)}</text></g>`).join('')}
          </svg>
          <h3>Spots <small>${Object.entries(cnt).filter(([, n]) => n).map(([k, n]) => `${n} ${SPOTS[k].short}`).join(', ') || 'nog geen'}</small></h3>
          <table class="plist"><tbody>${spots.map((s, i) => `<tr><td>${i + 1}</td><td><input data-st="${i}" inputmode="decimal" value="${m2(s.t)}"> m</td><td><select data-sy="${i}">${Object.entries(SPOTS).map(([k, v]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${v.name}</option>`).join('')}</select></td><td>${s.type === 'richt' ? `<select data-ss="${i}"><option value="links" ${(s.side || it.spotSide) !== 'rechts' ? 'selected' : ''}>schijnt links</option><option value="rechts" ${(s.side || it.spotSide) === 'rechts' ? 'selected' : ''}>schijnt rechts</option></select>` : ''}</td><td>${zoneAt(it, s.t) ? '<span class="cas">Casambi</span>' : ''}</td><td><button type="button" class="icon" data-sd="${i}" title="Weghalen">${icon('trash', 16)}</button></td></tr>`).join('')}</tbody></table>
          <h3>Casambi <small>delen van het profiel met draadloze bediening (één module per deel)</small></h3>
          <table class="zlist"><tbody>${zones.map((z, i) => `<tr><td>Deel ${i + 1}</td><td>van <input data-zf="${i}" inputmode="decimal" value="${m2(Math.min(z.from, z.to))}"> m</td><td>tot <input data-zt="${i}" inputmode="decimal" value="${m2(Math.max(z.from, z.to))}"> m</td><td>${spots.filter((s) => s.t >= Math.min(z.from, z.to) - 1e-6 && s.t <= Math.max(z.from, z.to) + 1e-6).length} spots</td><td><button type="button" class="icon" data-zd="${i}" title="Weghalen">${icon('trash', 16)}</button></td></tr>`).join('')}</tbody></table>
          <div class="row"><button type="button" data-act="zoneAll">Hele profiel met Casambi</button><button type="button" data-act="zoneAdd">+ Casambi-deel</button></div>
          <footer><span class="spacer"></span><button value="close">Klaar</button></footer>
        </form>`;
      const num = (v) => parseFloat(String(v).replace(',', '.'));
      for (const b of dlg.querySelectorAll('[data-add]')) b.addEventListener('click', () => { addType = b.dataset.add; draw(); });
      dlg.querySelector('[data-act="even"]').addEventListener('click', () => save((x) => { const c = profileCounts(x); x.spots = evenSpots(L, c); }));
      for (const inp of dlg.querySelectorAll('[data-st]')) inp.addEventListener('change', () => save((x) => { const v = num(inp.value); if (v >= 0) x.spots[+inp.dataset.st].t = Math.min(L, v); }));
      for (const sel of dlg.querySelectorAll('[data-sy]')) sel.addEventListener('change', () => save((x) => { x.spots[+sel.dataset.sy].type = sel.value; }));
      for (const sel of dlg.querySelectorAll('[data-ss]')) sel.addEventListener('change', () => save((x) => { x.spots[+sel.dataset.ss].side = sel.value; }));
      for (const b of dlg.querySelectorAll('[data-sd]')) b.addEventListener('click', () => save((x) => { x.spots.splice(+b.dataset.sd, 1); }));
      for (const inp of dlg.querySelectorAll('[data-zf]')) inp.addEventListener('change', () => save((x) => { const v = num(inp.value); if (v >= 0) x.zones[+inp.dataset.zf].from = Math.min(L, v); }));
      for (const inp of dlg.querySelectorAll('[data-zt]')) inp.addEventListener('change', () => save((x) => { const v = num(inp.value); if (v >= 0) x.zones[+inp.dataset.zt].to = Math.min(L, v); }));
      for (const b of dlg.querySelectorAll('[data-zd]')) b.addEventListener('click', () => save((x) => { x.zones.splice(+b.dataset.zd, 1); }));
      dlg.querySelector('[data-act="zoneAll"]').addEventListener('click', () => save((x) => { x.zones = [{ from: 0, to: Math.round(L * 100) / 100, ctrl: 'module' }]; }));
      dlg.querySelector('[data-act="zoneAdd"]').addEventListener('click', () => save((x) => {
        // het eerste stuk dat nog niet met Casambi wordt aangestuurd, anders de tweede helft
        const used = x.zones.map((z) => [Math.min(z.from, z.to), Math.max(z.from, z.to)]).sort((a, b) => a[0] - b[0]);
        let from = 0;
        for (const [a, b] of used) { if (a - from > 0.3) break; from = Math.max(from, b); }
        const to = Math.min(L, Math.max(from + 0.5, used.find(([a]) => a > from)?.[0] ?? (used.length ? L : L / 2)));
        x.zones.push({ from: Math.round(Math.min(from, L - 0.1) * 100) / 100, to: Math.round(to * 100) / 100, ctrl: 'module' });
      }));
      // slepen en tikken op de balk
      const svg = dlg.querySelector('svg.pbar');
      const toX = (ev) => { const r = svg.getBoundingClientRect(); return ((ev.clientX - r.left) / r.width) * W; };
      let dragI = null, moved = false;
      svg.addEventListener('pointerdown', (ev) => {
        const g = ev.target.closest('g.spot');
        if (g) { dragI = +g.dataset.i; moved = false; svg.setPointerCapture(ev.pointerId); ev.preventDefault(); }
      });
      svg.addEventListener('pointermove', (ev) => {
        if (dragI == null) return;
        moved = true;
        const g = svg.querySelector(`g.spot[data-i="${dragI}"]`);
        g?.setAttribute('transform', `translate(${Math.max(PAD, Math.min(W - PAD, toX(ev)))},${H / 2})`);
      });
      svg.addEventListener('pointerup', (ev) => {
        if (dragI != null) {
          const i = dragI; dragI = null;
          if (moved) { const t = Math.round(T(toX(ev)) * 100) / 100; save((x) => { x.spots[i].t = t; }); }
          return;
        }
        const t = Math.round(T(toX(ev)) * 100) / 100;
        save((x) => { x.spots.push({ type: addType, t }); });
      });
    };
    draw();
    dlg.showModal();
  }

  /** Elektra-overzicht van de hele tuin: kabels (met reserve), lampen, vermogen, aansluitpunten en controles. */
  openElectra() {
    let dlg = document.getElementById('dlg-electra');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlg-electra'; document.body.appendChild(dlg); }
    const S = electraSummary(this.store.doc);
    const m1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
    const check = (c) => `<li class="${c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'open'}"><b>${c.ok === true ? '✓' : c.ok === false ? '✗' : '?'} ${escapeHtml(c.label)}</b> <span>${escapeHtml(c.text)}</span></li>`;
    dlg.innerHTML = `
      <form method="dialog" class="dlg wide electra">
        <header><h2>Elektra-overzicht</h2><button class="x" value="close">${icon('close')}</button></header>
        <h3>Kabels en leidingen</h3>
        ${S.cables.length ? `<table><thead><tr><th>Soort</th><th>Getekend</th><th>Bestellen (+10%)</th><th>Aanleg</th></tr></thead><tbody>${S.cables.map((c) => `<tr><td>${escapeHtml(c.name)}</td><td>${m1(c.m)} m</td><td>${c.order} m</td><td><small>${escapeHtml(c.depth)}</small></td></tr>`).join('')}</tbody></table>` : '<p class="hint">Nog geen kabels getekend (Stencils ▸ Elektra).</p>'}
        <h3>Lampen</h3>
        ${S.lamps.length ? `<table><thead><tr><th>Lamp</th><th>Aantal</th><th>Spanning</th><th>Vermogen</th></tr></thead><tbody>${S.lamps.map((l) => `<tr><td>${escapeHtml(l.name)}</td><td>${l.n}</td><td>${l.volt ? `${l.volt} V` : 'zonne-energie'}</td><td>${l.n} × ${l.watt} W</td></tr>`).join('')}</tbody></table>` : '<p class="hint">Nog geen lampen (Stencils ▸ Verlichting).</p>'}
        ${S.devices.length ? `<h3>Apparaten</h3><table><thead><tr><th>Apparaat</th><th>Aantal</th><th>Spanning</th><th>Vermogen</th></tr></thead><tbody>${S.devices.map((l) => `<tr><td>${escapeHtml(l.name)}</td><td>${l.n}</td><td>${l.volt} V</td><td>${l.n} × ${l.watt} W</td></tr>`).join('')}</tbody></table>` : ''}
        ${S.lamps.length || S.devices.length ? `<p class="hint">Totaal: ${S.w230} W op 230 V${S.w12 ? `, ${S.w12} W op 12/24 V` : ''}${S.w48 ? `, ${S.w48} W op 48 V (magneetrail)` : ''}.</p>` : ''}
        ${S.casambi.nodes ? `<h3>Casambi</h3><p class="hint">${S.casambi.ready} lamp${S.casambi.ready === 1 ? '' : 'en'} Casambi Ready · modules nodig: ${S.casambi.need[230]} × dimmer 230 V, ${S.casambi.need[12]} × ledsturing 12/24 V (geplaatst: ${S.casambi.have[230] + S.casambi.have[12]}) · ${S.casambi.switches} schakelaar${S.casambi.switches === 1 ? '' : 's'}, ${S.casambi.sensors} sensor${S.casambi.sensors === 1 ? '' : 'en'}${S.casambi.gateway ? ', gateway voor bediening op afstand' : ''}. Bediening en scènes stel je in met de Casambi-app; een hub is niet nodig.</p>` : ''}
        ${S.points.length ? `<h3>Aansluitpunten</h3><ul class="plain">${S.points.map((p) => `<li>${p.n} × ${escapeHtml(p.name)}</li>`).join('')}</ul>` : ''}
        ${S.checks.length ? `<h3>Controle</h3><ul class="checks">${S.checks.map(check).join('')}</ul>` : ''}
        <p class="hint">Dit is een ontwerp, geen installatietekening. Laat 230 V buiten aanleggen door een erkend installateur.</p>
        <footer><span class="spacer"></span><button value="close">Sluiten</button></footer>
      </form>`;
    dlg.showModal();
  }

  /** Oppervlak en geschat aantal planten van een plantvak (basis, zonder groepen) of groep. */
  planStats(it) {
    const doc = this.store.doc;
    const roles = rolesMap(doc);
    for (const st of bedStats(doc)) {
      if (st.bed.id === it.id) return { area: st.baseArea, total: st.area, count: plantCount(st.baseArea, it.planting?.mix, roles), groups: st.groups.length };
      const g = st.groups.find((x) => x.group.id === it.id);
      if (g) return { area: g.area, count: plantCount(g.area, it.planting?.mix, roles) };
    }
    return null;
  }

  /** Acties van de eigenschappenbalk voor de beplanting. */
  planAction(action) {
    if (this.selection.size !== 1) return;
    const f = this.store.findItem([...this.selection][0]);
    if (!f) return;
    const it = f.item;
    const doc = this.store.doc;
    if (action === 'makebed') {
      const ids = this.state.plantMix || [];
      const roles = rolesMap(doc);
      const mix = ids.filter((id) => roles[id]).map((id) => ({ role: id, w: PLANT_ROLES[roles[id].role]?.weight || 30 }));
      const bed = newBed(it.points.map((p) => [p[0], p[1]]), it.kind, mix, doc.scale, isRect(it) ? { rect: true } : {});
      this.store.mutate(() => {
        const idx = f.layer.items.indexOf(f.item);
        f.layer.items.splice(idx + 1, 0, bed);
      }, 'make-bed');
      this.setSelection(new Set([bed.id]));
      this.toast('Plantvak gemaakt. Kies de basis-bouwstenen of laat groepen voorstellen.');
      return;
    }
    if (action === 'wishpick') {
      if (isGroup(it) && it.wish) this.plantPanel.openWish(it.id);
      return;
    }
    if (!isBed(it)) return;
    if (action === 'cleargroups') {
      this.store.mutate(() => {
        // de samengestelde mix weer helemaal in het vak
        const plan = bedPlan(it);
        if (plan.grouped.length) { it.planting = { ...it.planting, mix: plan.mix.map((m) => ({ ...m })) }; delete it.planting.fullMix; delete it.planting.baseSig; }
        // wensvakjes blijven staan: die zijn een ander deel van het ontwerp
        for (const l of doc.layers) l.items = l.items.filter((i) => !(isGroup(i) && i.bedId === it.id && !i.wish));
      }, 'clear-groups');
      return;
    }
    if (action === 'suggest') {
      const roles = doc.planting?.roles || [];
      if (!roles.length) {
        this.toast('Maak eerst bouwstenen in het paneel Beplanting (structuur, vulling, accent).');
        this.plantPanel.open();
        return;
      }
      // alleen de planten van dit vak, in de verhouding van de samengestelde beplanting
      if (!(it.planting?.mix || []).length) {
        this.toast('Vul dit vak eerst met planten (stap 2: Invullen); daarna legt de app er groepjes van.', 4000);
        return;
      }
      // bij opnieuw leggen: de oorspronkelijke mix (zoals samengesteld) als uitgangspunt
      const src = bedPlan(it).mix;
      const seed = (it.planting?.seed || 0) + 1;
      const res = suggestDrifts({ ...it, planting: { ...it.planting, mix: src } }, roles, null, seed);
      if (!res.groups.length) {
        this.toast('Geen groepjes te leggen: dit vak heeft maar één soort. Voeg planten toe in stap 2.', 4000);
        return;
      }
      this.store.mutate(() => {
        // eerdere voorstellen vervangen, zelf getekende groepen blijven
        for (const l of doc.layers) l.items = l.items.filter((i) => !(isGroup(i) && i.bedId === it.id && i.auto));
        const bed = this.store.findItem(it.id).item;
        bed.planting = { ...(bed.planting || {}), mix: res.baseMix, fullMix: src.map((m) => ({ ...m })), baseSig: JSON.stringify(res.baseMix), seed };
        const idx = f.layer.items.indexOf(bed);
        const groups = res.groups.map((g) => newGroup(g.points, 'polygon', g.mix, bed.id, doc.scale, { auto: true }));
        f.layer.items.splice(idx + 1, 0, ...groups);
      }, 'suggest-groups');
      const names = res.groupedRoles.map((id) => rolesMap(doc)[id]?.label || rolesMap(doc)[id]?.code).filter(Boolean);
      this.toast(`${res.groups.length} groepjes gelegd van ${names.join(', ')}, in de verhouding van je beplanting. De overige planten blijven de basis. Nog eens = andere schikking.`, 5000);
    }
  }

  /** De gekozen bouwsteen voor het gereedschap Verharden: { name, bond, border?, lib? }. */
  paveBlock() {
    const m = /^(pre|my):(.+)$/.exec(this.state.paveBlock || '');
    if (m && m[1] === 'my' && this.settings.bondLibrary?.[m[2]]) return { ...this.settings.bondLibrary[m[2]], lib: m[2] };
    if (m && m[1] === 'pre' && BOND_PRESETS[m[2]]) return BOND_PRESETS[m[2]];
    return BOND_PRESETS['k-half-waal'];
  }

  /** Eenheden voor uitlijnen: losse elementen, of een hele groep als één geheel. */
  alignUnits(found) {
    const units = [], byGid = new Map();
    for (const f of found) {
      const g = f.item.gid && f.item.gid !== this.openGroup ? f.item.gid : null;
      if (!g) { units.push([f.item]); continue; }
      if (!byGid.has(g)) { byGid.set(g, []); units.push(byGid.get(g)); }
      byGid.get(g).push(f.item);
    }
    return units;
  }

  /** Selectie spiegelen: h = links ↔ rechts, v = boven ↕ onder (in de richting van het selectiekader). */
  flipSelection(mode) {
    const found = [...this.selection].map((id) => this.store.findItem(id)).filter(Boolean);
    if (!found.length) return;
    if (found.some((f) => f.layer.locked)) { this.toast('Een van de elementen staat op een vergrendelde laag.'); return; }
    const items = found.map((f) => f.item);
    const th = selectionAngle(items, this.cam);
    const ext = extentsOf(items.flatMap((i) => itemOutline(i) || []), th);
    const c = toWorld((ext.u0 + ext.u1) / 2, (ext.v0 + ext.v1) / 2, th);
    // links-rechts spiegelen = in de lijn loodrecht op de breedterichting
    const phi = mode === 'h' ? th + Math.PI / 2 : th;
    this.store.mutate((doc) => {
      const beds = new Set(items.filter((i) => isBed(i)).map((i) => i.id));
      const followers = beds.size ? doc.layers.flatMap((l) => l.items.filter((i) => isGroup(i) && beds.has(i.bedId) && !this.selection.has(i.id))) : [];
      const walls = new Set(items.filter((i) => i.wall).map((i) => i.id));
      // deuren en ramen in een gespiegelde muur gaan mee, ook als ze zelf niet geselecteerd zijn
      const doors = walls.size ? doc.layers.flatMap((l) => l.items.filter((i) => i.type === 'stencil' && i.wallId && walls.has(i.wallId) && !this.selection.has(i.id))) : [];
      for (const i of [...items, ...followers, ...doors]) mirrorItem(i, c, phi);
      const loose = items.filter((i) => i.type === 'stencil' && STENCIL_MAP[i.symbol]?.opening && !(i.wallId && walls.has(i.wallId)));
      if (walls.size || loose.length) syncOpenings(doc, walls, loose, 0.05);
    }, 'flip');
    this.toast(mode === 'h' ? 'Horizontaal gespiegeld.' : 'Verticaal gespiegeld.', 1500);
    this.updateSelectionUI();
  }

  /** Andere geselecteerde elementen dezelfde breedte (w), diepte (h) of maat (both) geven als het eerst geselecteerde. */
  sameSize(mode) {
    const found = [...this.selection].map((id) => this.store.findItem(id)).filter(Boolean);
    if (found.length < 2) return;
    if (found.some((f) => f.layer.locked)) { this.toast('Een van de elementen staat op een vergrendelde laag.'); return; }
    const ref = found[0].item;
    const rs = itemSize(ref);
    const W = rs.w ?? rs.d ?? rs.len, H = rs.h ?? rs.d ?? rs.w;
    let n = 0;
    this.store.mutate((doc) => {
      const wallIds = new Set();
      for (const { item: i } of found.slice(1)) {
        if (ref.gid && i.gid === ref.gid) continue; // eigen groep van het voorbeeld niet
        const sz = itemSize(i);
        if (sz.w != null) {
          if (isOpening(i)) { if (mode !== 'h') { setFrameSize(i, W, null); n++; } continue; }
          setFrameSize(i, mode === 'h' ? null : W, mode === 'w' ? null : H); n++;
        } else if (sz.d != null) { setDiameter(i, mode === 'h' ? H : W); n++; } else if (sz.len != null) { if (mode !== 'h') { setLength(i, W); n++; } }
        invalidateItem(i);
        if (i.wall) wallIds.add(i.id);
      }
      if (wallIds.size) syncOpenings(doc, wallIds);
    }, 'samesize');
    const cm = (v) => String(Math.round(v * 1000) / 10).replace('.', ',');
    const what = mode === 'w' ? `breedte ${cm(W)} cm` : mode === 'h' ? `diepte ${cm(H)} cm` : `maat ${cm(W)} × ${cm(H)} cm`;
    this.toast(n ? `${n} element${n > 1 ? 'en' : ''}: ${what}, zoals het eerst geselecteerde.` : 'Geen elementen waarvan de maat aan te passen is.', 2500);
    this.updateSelectionUI();
  }

  /**
   * Onderlinge afstand van de selectie: langs welke as ze naast elkaar liggen (de as met de grootste
   * spreiding van de middens) en de tussenruimte als die overal gelijk is.
   */
  spacingInfo(found) {
    const units = this.alignUnits(found);
    const th = selectionAngle(found.map((f) => f.item), this.cam);
    const ex = units.map((u) => extentsOf(u.flatMap((i) => itemOutline(i) || []), th));
    const cu = ex.map((e) => (e.u0 + e.u1) / 2), cv = ex.map((e) => (e.v0 + e.v1) / 2);
    const axis = Math.max(...cu) - Math.min(...cu) >= Math.max(...cv) - Math.min(...cv) ? 'u' : 'v';
    const [a, b] = axis === 'u' ? ['u0', 'u1'] : ['v0', 'v1'];
    const order = ex.map((e, k) => k).sort((p, q) => (ex[p][a] + ex[p][b]) - (ex[q][a] + ex[q][b]));
    const gaps = order.slice(1).map((k, i) => ex[k][a] - ex[order[i]][b]);
    const gap = gaps.length && gaps.every((g) => Math.abs(g - gaps[0]) < 0.0005) ? gaps[0] : null;
    return { units, th, ex, axis, order, gap };
  }

  /** Alles op een vaste onderlinge afstand zetten (m), langs de as waarop ze naast elkaar liggen. */
  spaceSelection(gap) {
    const found = [...this.selection].map((id) => this.store.findItem(id)).filter(Boolean);
    if (found.some((f) => f.layer.locked)) { this.toast('Een van de elementen staat op een vergrendelde laag.'); return; }
    const { units, th, ex, axis, order } = this.spacingInfo(found);
    if (units.length < 2) return;
    const [a, b] = axis === 'u' ? ['u0', 'u1'] : ['v0', 'v1'];
    let cur = ex[order[0]][b] + gap;
    this.store.mutate((doc) => {
      const wallIds = new Set(), moved = [];
      for (const k of order.slice(1)) {
        const d = cur - ex[k][a];
        cur += ex[k][b] - ex[k][a] + gap;
        if (Math.abs(d) < 1e-9) continue;
        const w = toWorld(axis === 'u' ? d : 0, axis === 'v' ? d : 0, th);
        const m = matTranslate(w[0], w[1]);
        const u = units[k];
        const beds = new Set(u.filter((i) => isBed(i)).map((i) => i.id));
        const followers = beds.size ? doc.layers.flatMap((l) => l.items.filter((i) => isGroup(i) && beds.has(i.bedId) && !this.selection.has(i.id))) : [];
        for (const i of [...u, ...followers]) {
          transformItem(i, m, 1, 0); invalidateItem(i);
          if (i.wall) wallIds.add(i.id);
          if (i.type === 'stencil' && STENCIL_MAP[i.symbol]?.opening) moved.push(i);
        }
      }
      if (wallIds.size || moved.length) syncOpenings(doc, wallIds, moved.filter((i) => !(i.wallId && wallIds.has(i.wallId))), 0.05);
    }, 'spacing');
    this.toast(`Onderlinge afstand ${String(Math.round(gap * 1000) / 10).replace('.', ',')} cm (${axis === 'u' ? 'naast' : 'onder'} elkaar). De eerste blijft staan.`, 2500);
    this.requestRender();
  }

  /** Uitlijnen (left, centerH, right, top, middleV, bottom) of gelijk verdelen (distH, distV). */
  alignSelection(mode) {
    const found = [...this.selection].map((id) => this.store.findItem(id)).filter(Boolean);
    if (found.some((f) => f.layer.locked)) { this.toast('Een van de elementen staat op een vergrendelde laag.'); return; }
    const units = this.alignUnits(found);
    if (units.length < 2) return;
    const th = selectionAngle(found.map((f) => f.item), this.cam);
    const ex = units.map((u) => extentsOf(u.flatMap((i) => itemOutline(i) || []), th));
    const U0 = Math.min(...ex.map((e) => e.u0)), U1 = Math.max(...ex.map((e) => e.u1));
    const V0 = Math.min(...ex.map((e) => e.v0)), V1 = Math.max(...ex.map((e) => e.v1));
    const moves = ex.map(() => [0, 0]);
    const dist1 = (axis) => {
      const [a, b] = axis === 'u' ? ['u0', 'u1'] : ['v0', 'v1'];
      const order = ex.map((e, k) => k).sort((p, q) => (ex[p][a] + ex[p][b]) - (ex[q][a] + ex[q][b]));
      const lo = Math.min(...ex.map((e) => e[a])), hi = Math.max(...ex.map((e) => e[b]));
      const gap = (hi - lo - ex.reduce((sum, e) => sum + e[b] - e[a], 0)) / (units.length - 1);
      let cur = lo;
      for (const k of order) { const d = cur - ex[k][a]; moves[k][axis === 'u' ? 0 : 1] = d; cur += ex[k][b] - ex[k][a] + gap; }
    };
    ex.forEach((e, k) => {
      if (mode === 'left') moves[k][0] = U0 - e.u0;
      if (mode === 'right') moves[k][0] = U1 - e.u1;
      if (mode === 'centerH') moves[k][0] = (U0 + U1) / 2 - (e.u0 + e.u1) / 2;
      if (mode === 'top') moves[k][1] = V0 - e.v0;
      if (mode === 'bottom') moves[k][1] = V1 - e.v1;
      if (mode === 'middleV') moves[k][1] = (V0 + V1) / 2 - (e.v0 + e.v1) / 2;
    });
    if (mode === 'distH') dist1('u');
    if (mode === 'distV') dist1('v');
    this.store.mutate((doc) => {
      const wallIds = new Set(), moved = [];
      units.forEach((u, k) => {
        const [du, dv] = moves[k];
        if (Math.abs(du) < 1e-9 && Math.abs(dv) < 1e-9) return;
        const w = toWorld(du, dv, th);
        const m = matTranslate(w[0], w[1]);
        const beds = new Set(u.filter((i) => isBed(i)).map((i) => i.id));
        const followers = beds.size ? doc.layers.flatMap((l) => l.items.filter((i) => isGroup(i) && beds.has(i.bedId) && !this.selection.has(i.id))) : [];
        for (const i of [...u, ...followers]) {
          transformItem(i, m, 1, 0); invalidateItem(i);
          if (i.wall) wallIds.add(i.id);
          if (i.type === 'stencil' && STENCIL_MAP[i.symbol]?.opening) moved.push(i);
        }
      });
      if (wallIds.size || moved.length) syncOpenings(doc, wallIds, moved.filter((i) => !(i.wallId && wallIds.has(i.wallId))), 0.05);
    }, 'align');
    this.requestRender();
  }

  /** Het verband van het geselecteerde vlak bewaren als eigen bouwsteen (voor alle tekeningen). */
  /** Maak van een verhardingsvak losse stenen in groepjes, met grind ertussen. */
  scatterize(it) {
    if (!it || it.type !== 'shape' || !it.bond) return;
    const loc = this.store.findItem(it.id);
    if (!loc) return;
    const stones = {
      type: 'stones', id: uid(), origin: [it.points[0][0], it.points[0][1]], rot: hatchAngle(it),
      bond: { ...it.bond, joint: Math.max(it.bond.joint ?? 0.003, SCATTER_JOINT) }, bondName: it.bondName || describeBond(it.bond),
      gen: { density: 0.6, edge: 0.5, seed: Math.floor(Math.random() * 1e5), poly: it.points.map((p) => [p[0], p[1]]) }, cells: [],
    };
    scatterInPolygon(stones, stones.gen.poly, stones.gen.density, stones.gen.edge, stones.gen.seed);
    const grind = BOND_PRESETS['h-grind'];
    this.store.mutate(() => {
      it.bond = { ...grind.bond };
      it.bondName = grind.name;
      delete it.bondLib;
      const layer = this.store.doc.layers.find((l) => l.items.includes(it));
      layer.items.splice(layer.items.indexOf(it) + 1, 0, stones);
    }, 'scatter');
    this.setSelection(new Set([stones.id]));
    this.toast(`${stones.cells.length} stenen gestrooid, met grind ertussen. Pas Dichtheid en Rafelrand aan, of kies Opnieuw voor een ander patroon.`, 4500);
  }

  regenScatter(it, change) {
    if (!it?.gen) return;
    this.store.mutate(() => {
      it.gen = { ...it.gen, ...change };
      scatterInPolygon(it, it.gen.poly, it.gen.density, it.gen.edge, it.gen.seed);
    }, 'scatter');
    this.updateSelectionUI();
  }

  async saveBondBlock() {
    const it = this.store.findItem([...this.selection][0])?.item;
    if (!it?.bond) return;
    const res = await this.askText('Bewaar als bouwsteen', it.bondLib && this.settings.bondLibrary?.[it.bondLib] ? it.bondName || '' : describeBond(it.bond), { hint: 'Geef de bouwsteen een naam. Hij komt bij "Mijn bouwstenen" in de materiaallijst, in al je tekeningen. Dezelfde naam overschrijft een bestaande bouwsteen.' });
    const name = String(res?.text ?? res ?? '').trim().slice(0, 60);
    if (!name) return;
    const lib = { ...(this.settings.bondLibrary || {}) };
    const id = Object.keys(lib).find((k2) => lib[k2].name === name) || uid();
    lib[id] = { name, bond: { ...it.bond }, ...(it.border ? { border: it.border } : {}) };
    this.settings.bondLibrary = lib;
    this.persistSettings();
    this.store.mutate(() => { it.bondName = name; it.bondLib = id; }, 'bond');
    this.toast(`Bouwsteen "${name}" bewaard. Je vindt hem bij Mijn bouwstenen (paneel Verharding en de materiaallijst).`, 3500);
    this.updateSelectionUI();
    this.pavePanel.refresh();
  }

  deleteBondBlock() {
    const it = this.store.findItem([...this.selection][0])?.item;
    const lib = { ...(this.settings.bondLibrary || {}) };
    if (!it?.bondLib || !lib[it.bondLib]) return;
    const name = lib[it.bondLib].name;
    delete lib[it.bondLib];
    this.settings.bondLibrary = lib;
    this.persistSettings();
    this.store.mutate(() => { delete it.bondLib; }, 'bond');
    this.toast(`Bouwsteen "${name}" verwijderd uit Mijn bouwstenen.`, 2500);
    this.updateSelectionUI();
    this.pavePanel.refresh();
  }

  /** Selectie een klein stukje verschuiven; snel achter elkaar is één stap voor ongedaan maken. */
  nudge(dx, dy) {
    const found = [...this.selection].map((id) => this.store.findItem(id)).filter(Boolean);
    if (!found.length) return;
    if (found.some((f) => f.layer.locked)) { this.toast('Deze laag is vergrendeld.'); return; }
    if (!this.nudgeTimer) { this.store.begin(); this.nudgeSum = [0, 0]; }
    const items = found.map((f) => f.item);
    // groepen (drifts) van een plantvak gaan mee
    const beds = new Set(items.filter((i) => isBed(i)).map((i) => i.id));
    const followers = beds.size ? this.store.doc.layers.flatMap((l) => l.items.filter((i) => isGroup(i) && beds.has(i.bedId) && !this.selection.has(i.id))) : [];
    const m = matTranslate(dx, dy);
    for (const i of [...items, ...followers]) { transformItem(i, m, 1, 0); invalidateItem(i); }
    // deuren en ramen: mee met hun muur, of los in een muur klikken
    const wallIds = new Set(items.filter((i) => i.wall).map((i) => i.id));
    const moved = items.filter((i) => i.type === 'stencil' && STENCIL_MAP[i.symbol]?.opening && !(i.wallId && wallIds.has(i.wallId)));
    if (wallIds.size || moved.length) syncOpenings(this.store.doc, wallIds, moved, 0.05);
    this.store.touch();
    this.nudgeSum[0] += dx; this.nudgeSum[1] += dy;
    const d = Math.hypot(...this.nudgeSum);
    const txt = d < 0.0095 ? `${Math.round(d * 1000)} mm` : `${(Math.round(d * 1000) / 10).toLocaleString('nl-NL')} cm`;
    this.toast(`Verschoven ${txt} (pijltjes: 1 cm · Shift 10 cm · Alt 1 mm)`, 1200);
    clearTimeout(this.nudgeTimer);
    this.nudgeTimer = setTimeout(() => this.flushNudge(), 700);
    this.requestRender();
  }

  flushNudge() {
    if (!this.nudgeTimer) return;
    clearTimeout(this.nudgeTimer);
    this.nudgeTimer = null;
    this.store.commit('nudge');
    this.updateSelectionUI();
  }

  /** Eigenschap toepassen op de selectie (exacte maten, hoek, stijl). */
  applyProperty(k, raw, opts = {}) {
    const found = [...this.selection].map((id) => this.store.findItem(id)).filter(Boolean);
    if (!found.length) return;
    const items = found.map((f) => f.item);
    const it = items.length === 1 ? items[0] : null;
    const num = (v) => parseFloat(String(v).replace(',', '.'));
    const len = (v) => parseLength(v);
    const sc = this.store.doc.scale;
    if (k === 'spacing') {
      // onderlinge afstand: eigen ongedaan-maken-stap
      const v = /[a-z]/i.test(String(raw)) ? len(raw) : num(raw) / 100;
      if (v >= 0 && v < 100) this.spaceSelection(v);
      this.updateSelectionUI();
      return;
    }
    const run = () => {
      switch (k) {
        case 'w': if (it && len(raw) > 0) setFrameSize(it, len(raw), null); break;
        case 'h': if (it && len(raw) > 0) setFrameSize(it, null, len(raw)); break;
        case 'diam': if (it && len(raw) > 0) setDiameter(it, len(raw)); break;
        case 'len': if (it && len(raw) > 0) setLength(it, len(raw)); break;
        case 'angle': if (it && Number.isFinite(num(raw))) setItemAngle(it, fromDisplayAngle(num(raw))); break;
        case 'rotby': {
          const v = num(raw);
          if (!Number.isFinite(v) || !v) break;
          const b = selectionBox(items);
          rotateItems(items, fromDisplayAngle(v), [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]);
          break;
        }
        case 'scaleby': {
          const f = num(raw) / 100;
          if (!(f > 0) || Math.abs(f - 1) < 1e-9) break;
          const b = selectionBox(items);
          const c = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
          const m = matMul(matTranslate(c[0], c[1]), matMul(matScale(f), matTranslate(-c[0], -c[1])));
          for (const i of items) transformItem(i, m, f, 0);
          break;
        }
        case 'height': {
          const v = len(raw);
          if (v >= 0) for (const i of items) if (i.type === 'stencil' || i.type === 'shape') i.height = v;
          break;
        }
        case 'color':
          for (const i of items) {
            if (!i.color) continue;
            i.color = raw;
            if (i.fill) i.fill = raw;
            invalidateItem(i);
          }
          break;
        case 'lw': {
          const mm = num(raw);
          if (mm > 0) for (const i of items) if ((i.type === 'shape' && !i.wall) || i.type === 'stroke') { i.width = paperToWorld(mm, sc); invalidateItem(i); }
          break;
        }
        case 'wallT': {
          const v = len(raw);
          if (v > 0.01) for (const i of items) if (i.wall) { i.width = v; invalidateItem(i); }
          syncOpenings(this.store.doc, new Set(items.filter((i) => i.wall).map((i) => i.id)));
          break;
        }
        case 'opacity': {
          const v = num(raw) / 100;
          if (v > 0) for (const i of items) { if (v >= 0.999) delete i.opacity; else i.opacity = Math.round(v * 100) / 100; }
          break;
        }
        case 'fillColor':
          for (const i of items) {
            if (i.type === 'stencil') i.fillColor = raw;
            else if (i.type === 'shape' && (i.kind === 'polygon' || i.kind === 'circle')) { i.fill = raw; if (i.fillAlpha == null) i.fillAlpha = 0.3; }
          }
          break;
        case 'fillAlpha': {
          const v = Math.max(0, Math.min(1, num(raw) / 100));
          for (const i of items) {
            if (i.type === 'stencil') i.fillAlpha = v;
            else if (i.type === 'shape' && i.fill) i.fillAlpha = v;
          }
          break;
        }
        case 'stroke': {
          const sh = items.filter((i) => i.type === 'shape' && !i.wall && (i.kind === 'polygon' || i.kind === 'circle'));
          const off = sh[0]?.stroke !== false;
          for (const i of sh) { if (off) i.stroke = false; else delete i.stroke; }
          break;
        }
        case 'strokeAlpha': {
          const v = Math.max(0, Math.min(1, num(raw) / 100));
          for (const i of items) if (i.type === 'shape' && !i.wall) { if (v >= 0.999) delete i.strokeAlpha; else i.strokeAlpha = v; }
          break;
        }
        case 'see': {
          const st = items.filter((i) => i.type === 'stencil');
          const on = !st[0]?.see;
          for (const i of st) { if (on) i.see = true; else delete i.see; }
          break;
        }
        case 'fence':
          for (const i of items) {
            if (!(i.type === 'shape' && i.wall)) continue;
            const F = FENCES[raw];
            if (F) { i.fence = raw; i.width = F.t; i.color = F.color; i.height = F.height; } else { delete i.fence; i.width = 0.3; i.color = '#2f2f2f'; delete i.height; }
            invalidateItem(i);
          }
          syncOpenings(this.store.doc, new Set(items.filter((i) => i.wall).map((i) => i.id)));
          break;
        case 'bedName': {
          const v = String(raw).trim().slice(0, 60);
          for (const i of items) if (isBed(i)) { if (v) i.name = v; else delete i.name; }
          break;
        }
        case 'btype':
          for (const i of items) if (isBed(i)) { if (BED_TYPES[raw]) i.btype = raw; else delete i.btype; }
          break;
        case 'soil':
          for (const i of items) if (isBed(i) && SOILS[raw]) { if (raw === 'aarde') delete i.soil; else i.soil = raw; }
          break;
        case 'gap': {
          // tussenruimte in cm; het pad blijft even groot (aantal en lengte van de stenen passen zich aan)
          const v = /[a-z]/i.test(String(raw)) ? len(raw) : num(raw) / 100;
          if (!(v >= 0) || !it || !STENCIL_MAP[it.symbol]?.gapAdjust) break;
          it.gap = Math.round(v * 1000) / 1000;
          break;
        }
        case 'reshape':
          for (const i of items) if (i.type === 'stencil' && STENCIL_MAP[i.symbol]?.reshape) i.seed = Math.floor(Math.random() * 100000);
          break;
        case 'clipPlants': {
          const beds = items.filter((i) => isBed(i));
          const on = !beds[0]?.clipPlants;
          for (const i of beds) { if (on) i.clipPlants = true; else delete i.clipPlants; }
          break;
        }
        case 'border':
          for (const i of items) if (i.type === 'shape' && i.kind === 'polygon' && !i.wall && BORDERS[raw]) { if (raw === 'geen') delete i.border; else i.border = raw; }
          break;
        case 'grow':
          for (const i of items) if (i.type === 'stencil' && STENCIL_MAP[i.symbol]?.climb && GROW[raw]) i.grow = raw;
          break;
        case 'ctrl':
          for (const i of items) if ((i.type === 'stencil' && STENCIL_MAP[i.symbol]?.light) || (i.type === 'shape' && (i.cable === 'ledstrip' || CABLES[i.cable]?.profile))) { if (raw) i.ctrl = raw; else delete i.ctrl; }
          break;
        case 'cableType':
          for (const i of items) if (i.type === 'shape' && i.cable && CABLES[raw]) { i.cable = raw; i.color = CABLES[raw].color; }
          break;
        case 'watt': {
          const v = parseFloat(String(raw).replace(',', '.'));
          for (const i of items) if (i.type === 'stencil' && (STENCIL_MAP[i.symbol]?.light || STENCIL_MAP[i.symbol]?.power)) { if (v > 0) i.watt = v; else delete i.watt; }
          break;
        }
        case 'volt':
          for (const i of items) if (i.type === 'stencil' && (STENCIL_MAP[i.symbol]?.light || STENCIL_MAP[i.symbol]?.power)) i.volt = Number(raw);
          break;
        case 'growKind':
          for (const i of items) if (i.type === 'stencil' && CLIMBERS[raw] && (STENCIL_MAP[i.symbol]?.climb || STENCIL_MAP[i.symbol]?.climbPlant)) i.growKind = raw;
          break;
        case 'mirror':
          for (const i of items) if (i.type === 'stencil') i.mirror = !i.mirror;
          break;
        case 'fill': {
          const closed = items.filter((i) => i.type === 'shape' && (i.kind === 'polygon' || i.kind === 'circle'));
          const on = !closed[0]?.fill;
          for (const i of closed) { i.fill = on ? i.color : null; if (on && i.fillAlpha == null) i.fillAlpha = 0.3; }
          break;
        }
        case 'matColor':
          for (const i of items) if (i.type === 'shape' && i.hatch) i.matColor = raw;
          break;
        case 'hatchColor':
          for (const i of items) if (i.type === 'shape' && i.hatch) i.hatchColor = raw;
          break;
        case 'hatchRot': {
          const v = num(raw);
          if (Number.isFinite(v)) for (const i of items) if (i.type === 'shape') i.hatchRot = fromDisplayAngle(v);
          break;
        }
        case 'hatch': {
          if (raw === '') break;
          const m = /^bs:(pre|my):(.+)$/.exec(raw);
          const blk = m ? (m[1] === 'pre' ? BOND_PRESETS[m[2]] : (this.settings.bondLibrary || {})[m[2]]) : null;
          for (const i of items) {
            if (!(i.type === 'shape' && (i.kind === 'polygon' || i.kind === 'circle'))) continue;
            if (blk) {
              i.hatch = 'bond'; i.bond = { ...blk.bond }; i.bondName = blk.name;
              if (m[1] === 'my') i.bondLib = m[2]; else delete i.bondLib;
              if (blk.border && i.kind === 'polygon') i.border = blk.border;
              delete i.fill;
            } else if (!m) { i.hatch = raw; delete i.bond; delete i.bondName; delete i.bondLib; }
          }
          break;
        }
        case 'vakName': { const v = String(raw).trim().slice(0, 60); for (const i of items) if (i.bond) { if (v) i.name = v; else delete i.name; } break; }
        case 'bondType':
          for (const i of items) {
            if (!i.bond || !BOND_TYPES[raw]) continue;
            i.bond.type = raw; delete i.bondName;
            if (BOND_TYPES[raw].two && !i.bond.color2) i.bond.color2 = '#9a9a96';
            if (BOND_TYPES[raw].tile && !i.bond.tile) i.bond.tile = 0.6;
          }
          break;
        case 'bondSize': { const z = STONE_SIZES.find((q) => q.id === raw); if (z) for (const i of items) if (i.bond) { i.bond.l = z.l; i.bond.w = z.w; delete i.bondName; } break; }
        case 'bondL': case 'bondW': {
          const v = num(raw) / 100;
          if (v >= 0.02 && v <= 3) for (const i of items) if (i.bond) { const a = Math.max(i.bond.l, i.bond.w), b = Math.min(i.bond.l, i.bond.w); const nl = k === 'bondL' ? v : a, nw = k === 'bondW' ? v : b; i.bond.l = Math.max(nl, nw); i.bond.w = Math.min(nl, nw); delete i.bondName; }
          break;
        }
        case 'bondJoint': { const v = num(raw) / 1000; if (v >= 0 && v <= 0.5) for (const i of items) if (i.bond) i.bond.joint = v; break; }
        case 'bondColor': for (const i of items) if (i.bond) { i.bond.color = raw; if (i.bond.mix?.colors?.[0]) i.bond.mix.colors[0].color = raw; } break;
        case 'bondMix':
          for (const i of items) {
            if (!i.bond) continue;
            if (raw?.colors?.[0]) i.bond.color = raw.colors[0].color;
            if (raw && raw.colors.length > 1) i.bond.mix = JSON.parse(JSON.stringify(raw)); else delete i.bond.mix;
            delete i.bondName;
          }
          break;
        case 'bondColor2': for (const i of items) if (i.bond) { i.bond.color2 = raw; delete i.bondName; } break;
        case 'arcD': case 'arcW': case 'arcDeg': {
          const p = it && arcParams(it.points);
          const v = num(raw);
          if (!p || !Number.isFinite(v)) break;
          let { r1, r2, sweep } = p;
          if (k === 'arcD' && v > 0.05) { const w = r2 - r1; r1 = v / 2; r2 = r1 + w; }
          if (k === 'arcW' && v > 0.02) r2 = r1 + v;
          if (k === 'arcDeg' && v >= 10 && v <= 350) sweep = (v * Math.PI) / 180;
          // de binnenrand houdt zijn eigen uiteinden (bijv. schuin afgesneden)
          it.points = arcPolygon(p.c, r1, r2, p.mid, sweep, p.imid, p.isweep + (sweep - p.sweep));
          break;
        }
        case 'textSize': { const v = num(raw); if (v >= 0.5 && v <= 200) for (const i of items) if (i.type === 'text') i.size = v * (sc / 1000); break; }
        case 'textFont': for (const i of items) if (i.type === 'text' && FONTS[raw]) { if (raw === 'schreefloos') delete i.font; else i.font = raw; } break;
        case 'bold': { const on = !items.every((i) => i.type !== 'text' || i.bold); for (const i of items) if (i.type === 'text') { if (on) i.bold = true; else delete i.bold; } break; }
        case 'italic': { const on = !items.every((i) => i.type !== 'text' || i.italic); for (const i of items) if (i.type === 'text') { if (on) i.italic = true; else delete i.italic; } break; }
        case 'bondFill':
          for (const i of items) {
            if (!i.bond || !FILLS[raw]) continue;
            i.bond.fill = raw;
            if (BOND_TYPES[i.bond.type]?.surface) { i.bond.color = FILLS[raw].color; if (raw !== 'kalk') delete i.bond.grain; } else i.bond.color2 = FILLS[raw].color;
            delete i.bondName;
          }
          break;
        case 'bondGrain': for (const i of items) if (i.bond) { if (raw === 'grof') i.bond.grain = 'grof'; else delete i.bond.grain; delete i.bondName; } break;
        case 'jointFill': for (const i of items) if (i.bond) { if (FILLS[raw]) { i.bond.jointFill = raw; i.bond.jointColor = FILLS[raw].color; } else delete i.bond.jointFill; delete i.bondName; } break;
        case 'bondFinish2': for (const i of items) if (i.bond && FINISHES[raw]) { i.bond.finish2 = raw; delete i.bondName; } break;
        case 'bondTile': { const v = num(raw) / 100; if (v >= 0.2 && v <= 3) for (const i of items) if (i.bond) { i.bond.tile = v; delete i.bondName; } break; }
        case 'bondJointColor': for (const i of items) if (i.bond) i.bond.jointColor = raw; break;
        case 'bondFinish': for (const i of items) if (i.bond && FINISHES[raw]) i.bond.finish = raw; break;
        case 'finish': for (const i of items) if (i.type === 'stencil' && STENCIL_MAP[i.symbol]?.stone && FINISHES[raw]) i.finish = raw; break;
        case 'stoneSize': { const z = STONE_SIZES.find((q) => q.id === raw); if (z) for (const i of items) if (i.type === 'stencil' && STENCIL_MAP[i.symbol]?.stone) { i.w = z.l; i.h = z.w; } break; }
        case 'prole':
          for (const i of items) {
            if (i.type === 'plant' && raw) i.role = raw;
            else if (i.type === 'stencil') { if (raw) i.role = raw; else delete i.role; }
          }
          break;
      }
      if (['len', 'angle', 'rotby', 'diam', 'scaleby'].includes(k)) {
        // deuren en ramen blijven in hun muur
        const wallIds = new Set(items.filter((i) => i.wall).map((i) => i.id));
        const moved = items.filter((i) => i.type === 'stencil' && STENCIL_MAP[i.symbol]?.opening && !(i.wallId && wallIds.has(i.wallId)));
        if (wallIds.size || moved.length) syncOpenings(this.store.doc, wallIds, moved, 30 / this.cam.zoom);
      }
    };
    if (opts.live) {
      // schuifje: tussenstanden live tonen, bij loslaten één undo-stap
      this.store.begin();
      run();
      for (const i of items) invalidateItem(i);
      this.store.touch();
      return;
    }
    if (this.store.tx && opts.commit) {
      run();
      this.store.commit('property');
    } else {
      this.store.mutate(run, 'property');
    }
    this.requestRender();
  }

  /** Tekst bewerken (dubbeltik met Selecteren). */
  async editText(id) {
    const f = this.store.findItem(id);
    if (!f) return;
    const text = await this.askText('Tekst wijzigen', f.item.text, { multiline: true });
    if (text == null) return;
    this.store.mutate(() => {
      const g = this.store.findItem(id);
      if (!g) return;
      if (text.trim() === '') g.layer.items = g.layer.items.filter((i) => i.id !== id);
      else g.item.text = text;
    }, 'text');
  }

  updatePolygonUI(show) {
    $('#polygon-bar').hidden = !show;
  }

  selectionAction(action, arg) {
    if (action === 'closegroup') {
      const g = this.openGroup;
      this.openGroup = null;
      if (g) this.setSelection(new Set(this.store.doc.layers.flatMap((l) => l.items.filter((i) => i.gid === g).map((i) => i.id))));
      this.requestRender();
      return;
    }
    if (!this.selection.size) return;
    const ids = [...this.selection];
    const found = ids.map((id) => this.store.findItem(id)).filter(Boolean);
    if (!found.length) return;
    const layer = found[0].layer;
    switch (action) {
      case 'delete':
        this.store.mutate(() => {
          const beds = new Set(found.filter(({ item }) => isBed(item)).map(({ item }) => item.id));
          const walls = new Set(found.filter(({ item }) => item.wall).map(({ item }) => item.id));
          for (const l of this.store.doc.layers) {
            l.items = l.items.filter((i) => !this.selection.has(i.id) && !(isGroup(i) && beds.has(i.bedId)) && !(i.type === 'stencil' && i.wallId && walls.has(i.wallId)));
          }
        }, 'delete');
        this.setSelection(new Set());
        break;
      case 'group': {
        const g = uid();
        this.store.mutate((doc) => {
          // alles in één laag (die van het eerste element), volgorde blijft gelijk
          const ordered = doc.layers.flatMap((l) => l.items.filter((i) => this.selection.has(i.id)).map((i) => ({ i, l })));
          for (const { i, l } of ordered) {
            i.gid = g;
            if (l !== layer) { l.items = l.items.filter((x) => x !== i); layer.items.push(i); }
          }
        }, 'group');
        this.openGroup = null;
        this.toast('Gegroepeerd. Dubbeltik om één element in de groep aan te passen.', 2500);
        this.setSelection(new Set(this.selection));
        break;
      }
      case 'ungroup': {
        const gs = new Set(found.map(({ item }) => item.gid).filter(Boolean));
        this.store.mutate((doc) => { for (const l of doc.layers) for (const i of l.items) if (gs.has(i.gid)) delete i.gid; }, 'ungroup');
        this.openGroup = null;
        break;
      }
      case 'merge':
        this.mergeSelection(found);
        return;
      case 'toshape': {
        const st = found.filter(({ item }) => item.type === 'stencil' && STENCIL_MAP[item.symbol]?.asHatch);
        if (!st.length) return;
        this.store.mutate(() => { for (const { item } of st) { stencilToShape(item); invalidateItem(item); } }, 'toshape');
        this.toast('Omgezet naar een vlak: versleep de hoekpunten (+ = punt erbij) of voeg het samen met een ander vlak.', 3500);
        this.setSelection(new Set(st.map(({ item }) => item.id)));
        break;
      }
      case 'duplicate': {
        const off = 16 / this.cam.zoom;
        const idMap = {};
        const clones = found.map(({ item }) => {
          const c = JSON.parse(JSON.stringify(item));
          c.id = uid();
          idMap[item.id] = c.id;
          transformItem(c, matTranslate(off, off), 1, 0);
          return c;
        });
        renewGroups(clones);
        // gekoppelde deuren/ramen: mee naar de gekopieerde muur, anders los
        for (const c of clones) {
          if (!c.wallId) continue;
          if (idMap[c.wallId]) c.wallId = idMap[c.wallId];
          else { delete c.wallId; delete c.wallSeg; delete c.wallT; delete c.wallSide; }
        }
        this.store.mutate(() => { layer.items.push(...clones); }, 'duplicate');
        this.setSelection(new Set(clones.map((c) => c.id)));
        break;
      }
      case 'color': {
        const color = this.state.color;
        this.store.mutate(() => {
          for (const { item } of found) {
            item.color = color;
            if (item.fill) item.fill = color;
          }
        }, 'color');
        break;
      }
      case 'height': {
        const targets = found.filter(({ item }) => canHaveHeight(item));
        if (!targets.length) { this.toast('Alleen vormen en stencils kunnen een hoogte krijgen.'); return; }
        const hs = [...new Set(targets.map(({ item }) => itemHeight(item)))];
        this.askText('Hoogte (meter)', hs.length === 1 ? String(hs[0]).replace('.', ',') : '', {
          hint: 'Gebruikt voor schaduw en zonkaart. 0 = plat, geen schaduw. Bijvoorbeeld: huis 8, schutting 1,8, boom 10.',
        }).then((res) => {
          if (res == null) return;
          const v = parseLength(res);
          if (!(v >= 0)) { this.toast('Ongeldige hoogte.'); return; }
          this.store.mutate(() => { for (const { item } of targets) item.height = v; }, 'height');
          this.toast(`Hoogte ${formatLength(v, 50)} ingesteld${this.sun.active ? '' : '. Zet "Zon" aan om de schaduw te zien.'}`);
        });
        return;
      }
      case 'front':
        this.store.mutate(() => {
          const sel = layer.items.filter((i) => this.selection.has(i.id));
          layer.items = layer.items.filter((i) => !this.selection.has(i.id)).concat(sel);
        }, 'order');
        break;
      case 'back':
        this.store.mutate(() => {
          const sel = layer.items.filter((i) => this.selection.has(i.id));
          layer.items = sel.concat(layer.items.filter((i) => !this.selection.has(i.id)));
        }, 'order');
        break;
      case 'layer': {
        if (!arg || found.every((f) => f.layer.id === arg)) { this.updateSelectionUI(); return; }
        this.store.mutate((doc) => {
          const target = doc.layers.find((l) => l.id === arg);
          // uit alle lagen waarin de selectie staat, in de volgorde van de tekening
          for (const l of doc.layers) {
            if (l === target) continue;
            const sel = l.items.filter((i) => this.selection.has(i.id));
            if (!sel.length) continue;
            l.items = l.items.filter((i) => !this.selection.has(i.id));
            target.items.push(...sel);
          }
          doc.activeLayer = target.id;
        }, 'move-layer');
        this.toast(`Naar laag "${this.store.layerById(arg)?.name || ''}" verplaatst.`, 1800);
        this.updateSelectionUI();
        break;
      }
      case 'done':
        this.setSelection(new Set());
        break;
    }
    this.requestRender();
  }

  /** Vlakken samenvoegen tot één vlak; het grootste vak bepaalt de instellingen. */
  mergeSelection(found) {
    const parts = found.filter(({ item }) => mergeable(item));
    if (parts.length < 2) return;
    const polys = parts.map(({ item }) => mergePolygon(item));
    const res = unionPolygons(polys);
    if (res.outer !== 1) { this.toast('Deze vlakken raken elkaar niet. Schuif ze tegen elkaar, of gebruik Groeperen.', 3500); return; }
    if (res.holes) { this.toast('Samenvoegen zou een gat in het vlak geven; dat kan (nog) niet. Gebruik Groeperen.', 3500); return; }
    const ring = res.rings[0];
    const areas = polys.map((p) => Math.abs(polygonArea(p)));
    const big = parts[areas.indexOf(Math.max(...areas))].item;
    const others = new Set(parts.map(({ item }) => item.id).filter((id) => id !== big.id));
    this.store.mutate((doc) => {
      if (big.type === 'stencil') stencilToShape(big);
      big.kind = 'polygon';
      big.points = cleanRing(ring.map((p) => [Math.round(p[0] * 10000) / 10000, Math.round(p[1] * 10000) / 10000]));
      if (isRectRing(big.points)) big.rect = true; else delete big.rect;
      // groepen (drifts) in de andere vakken horen voortaan bij het samengevoegde vak
      for (const l of doc.layers) {
        for (const i of l.items) if (i.bedId && others.has(i.bedId)) i.bedId = big.id;
        l.items = l.items.filter((i) => !others.has(i.id));
      }
      invalidateItem(big);
    }, 'merge');
    this.toast(`${parts.length} vlakken samengevoegd (${(Math.round(Math.abs(polygonArea(ring)) * 10) / 10).toLocaleString('nl-NL')} m²). Ongedaan maken zet ze weer los.`, 3000);
    this.setSelection(new Set([big.id]));
  }

  copySelection() {
    if (!this.selection.size) return;
    this.clipboard = [...this.selection].map((id) => this.store.findItem(id)).filter(Boolean)
      .map(({ item }) => JSON.parse(JSON.stringify(item)));
    this.toast(`${this.clipboard.length} gekopieerd`, 1200);
  }

  pasteClipboard() {
    if (!this.clipboard?.length) return;
    const layer = this.editableLayer();
    if (!layer) return;
    const off = 20 / this.cam.zoom;
    const items = this.clipboard.map((i) => {
      const c = JSON.parse(JSON.stringify(i));
      c.id = uid();
      transformItem(c, matTranslate(off, off), 1, 0);
      return c;
    });
    renewGroups(items);
    this.store.mutate(() => { layer.items.push(...items); }, 'paste');
    this.setTool('lasso');
    this.setSelection(new Set(items.map((i) => i.id)));
  }

  // ---------------------------------------------------------------- dialogen

  askText(title, initial = '', opts = {}) {
    const dlg = $('#dlg-input');
    $('#input-title').textContent = title;
    $('#input-hint').textContent = opts.hint || '';
    $('#input-hint').hidden = !opts.hint;
    const ta = $('#input-text');
    ta.value = initial;
    ta.rows = opts.multiline ? 3 : 1;
    const extra = $('#input-extra');
    extra.innerHTML = '';
    let check = null;
    if (opts.check) {
      extra.innerHTML = `<label class="check"><input type="checkbox"> <span></span></label>`;
      check = $('input', extra);
      check.checked = !!opts.check.value;
      $('span', extra).textContent = opts.check.label;
    }
    ta.onkeydown = (e) => {
      if (e.key === 'Enter' && (!opts.multiline || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        dlg.close('ok');
      }
    };
    return new Promise((resolve) => {
      dlg.onclose = () => {
        dlg.onclose = null;
        if (dlg.returnValue !== 'ok') return resolve(null);
        resolve(check ? { text: ta.value, checked: check.checked } : ta.value);
      };
      dlg.returnValue = '';
      dlg.showModal();
      setTimeout(() => { ta.focus(); ta.select(); }, 50);
    });
  }

  setupSettingsDialog() {
    $('#btn-settings').addEventListener('click', () => { this.syncSettingsUI(); $('#dlg-settings').showModal(); });
    for (const input of $$('[data-setting]')) {
      input.addEventListener('change', () => {
        this.settings[input.dataset.setting] = input.checked;
        this.persistSettings();
        if (input.dataset.setting === 'grid') this.renderLayers();
        this.baseDirty = true;
        this.renderOptions();
        this.requestRender();
      });
    }
    $('#set-grid').addEventListener('change', (e) => {
      const v = Number(e.target.value);
      this.store.mutate((doc) => { doc.grid = v; }, 'grid');
    });
    $('#set-esveld-import').addEventListener('click', () => $('#set-esveld-file').click());
    $('#set-esveld-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        $('#set-source-info').textContent = 'Bezig met importeren…';
        await importEsveld(file);
        this.syncSettingsUI();
        this.plantPanel.refresh();
        this.gardenPanel.refresh();
        this.toast(`Esveld-catalogus geïmporteerd: ${ESVELD.count.toLocaleString('nl-NL')} cultivars. Bewaard op dit apparaat.`, 4000);
      } catch (err) {
        this.syncSettingsUI();
        this.toast('Importeren mislukt: ' + (err.message || err), 5000);
      }
    });
    $('#set-esveld-remove').addEventListener('click', async () => {
      if (!confirm('De Esveld-catalogus van dit apparaat verwijderen? Planten die al in je ontwerpen staan blijven staan.')) return;
      await removeEsveld();
      this.toast('Catalogus verwijderd. Herlaad de app om zonder Esveld verder te werken.', 5000);
    });
    $('#set-agm-import').addEventListener('click', () => $('#set-agm-file').click());
    $('#set-agm-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        await importAgm(file);
        this.syncSettingsUI();
        this.plantPanel.refresh();
        this.toast(`RHS-aanbevelingen geïmporteerd: ${AGM.count.toLocaleString('nl-NL')} planten en rassen, waarvan ${AGM.matched.toLocaleString('nl-NL')} in je plantenlijsten. Bewaard op dit apparaat.`, 5000);
      } catch (err) {
        this.toast('Importeren mislukt: ' + (err.message || err), 5000);
      }
    });
    $('#set-agm-remove').addEventListener('click', async () => {
      if (!confirm('De RHS-aanbevelingen van dit apparaat verwijderen?')) return;
      await removeAgm();
      this.toast('Verwijderd. Herlaad de app om zonder RHS-keurmerk verder te werken.', 5000);
    });
    $('#set-source').addEventListener('change', (e) => {
      this.settings.plantSource = e.target.value;
      saveSettings(this.settings);
      this.plantPanel.refresh();
    });
    this.syncSettingsUI();
  }

  syncSettingsUI() {
    for (const input of $$('[data-setting]')) input.checked = !!this.settings[input.dataset.setting];
    $('#set-grid').value = String(this.store.doc.grid || 1);
    $('#set-source').value = this.settings.plantSource === 'alle' ? 'alle' : 'esveld';
    $('#set-source-info').textContent = ESVELD.loaded
      ? `Esveld: ${ESVELD.count.toLocaleString('nl-NL')} cultivars, elk met eigen hoogte, breedte en aantal per m². Prijzen van ${new Date(ESVELD.date).toLocaleDateString('nl-NL')}.`
      : 'Nog geen Esveld-catalogus op dit apparaat. Importeer het bestand esveld.json om Esveld als plantenbron en leverancier te gebruiken.';
    $('#set-esveld-import').textContent = ESVELD.loaded ? 'Nieuwere catalogus importeren…' : 'Esveld-catalogus importeren…';
    $('#set-esveld-remove').hidden = !ESVELD.loaded;
    $('#set-agm-info').textContent = AGM.loaded
      ? `RHS-aanbevelingen (Award of Garden Merit): ${AGM.count.toLocaleString('nl-NL')} planten en rassen, ${AGM.matched.toLocaleString('nl-NL')} herkend in je plantenlijsten (★ in de plantenkiezer).`
      : 'Nog geen RHS-aanbevelingen op dit apparaat. Importeer het bestand rhs-aanbevolen.json voor het keurmerk ★ en de winterhardheid.';
    $('#set-agm-import').textContent = AGM.loaded ? 'Nieuwere lijst importeren…' : 'RHS-aanbevelingen importeren…';
    $('#set-agm-remove').hidden = !AGM.loaded;
    $('#set-names-info').textContent = NLNAMES.loaded ? `Plantennamen: ${NLNAMES.source}. Zoeken werkt ook op andere gangbare namen.` : '';
  }

  /** Waar planten uit gekozen worden: 'esveld' (primaire leverancier) of null (alles). */
  plantSource() {
    return ESVELD.loaded && this.settings.plantSource !== 'alle' ? 'esveld' : null;
  }

  // --- tekeningen
  setupDocsDialog() {
    const dlg = $('#dlg-docs');
    $('#btn-docs').addEventListener('click', async () => {
      await this.saveNow();
      await this.renderDocList();
      dlg.showModal();
    });
    $('#btn-new-doc').addEventListener('click', async () => {
      await this.saveNow();
      const name = await this.askText('Nieuwe tekening', 'Tuinontwerp');
      if (name == null) return;
      dlg.close();
      const doc = newDoc(name.trim() || 'Tuinontwerp');
      this.openDoc(doc, true);
    });
    $('#btn-backup').addEventListener('click', () => {
      const doc = { ...this.store.doc, view: this.cam.toJSON() };
      const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
      downloadBlob(blob, `${safeFilename(doc.name)}.tuin.json`);
    });
    $('#file-open-doc').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const doc = JSON.parse(await file.text());
        if (!doc.layers) throw new Error('Geen tuinontwerp-bestand');
        const existing = await loadDoc(doc.id);
        if (existing) doc.id = uid();
        await saveDoc(doc);
        dlg.close();
        this.openDoc(doc);
      } catch (err) {
        this.toast('Kon het bestand niet openen: ' + err.message);
      }
    });
  }

  async renderDocList() {
    const ul = $('#doc-list');
    ul.innerHTML = '';
    let docs = [];
    try { docs = await listDocs(); } catch { /* geen opslag */ }
    for (const d of docs) {
      const li = document.createElement('li');
      li.className = 'doc-card' + (d.id === this.store.doc.id ? ' current' : '');
      const date = new Date(d.modified).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      li.innerHTML = `${d.thumb ? `<img src="${d.thumb}" alt="">` : '<div class="noimg"></div>'}
        <div class="meta"><b></b><small>${date}</small></div>
        <div class="acts">
          <button type="button" data-a="copy" title="Dupliceren">${icon('copy', 18)}</button>
          <button type="button" data-a="del" title="Verwijderen">${icon('trash', 18)}</button>
        </div>`;
      $('b', li).textContent = d.name;
      li.addEventListener('click', async (e) => {
        const a = e.target.closest('button')?.dataset.a;
        if (a === 'del') {
          if (!confirm(`"${d.name}" definitief verwijderen?`)) return;
          await deleteDoc(d.id);
          if (d.id === this.store.doc.id) this.openDoc(newDoc(), true);
          this.renderDocList();
          return;
        }
        if (a === 'copy') {
          const full = await loadDoc(d.id);
          full.id = uid();
          full.name += ' (kopie)';
          full.created = full.modified = Date.now();
          await saveDoc(full, d.thumb);
          this.renderDocList();
          return;
        }
        const full = await loadDoc(d.id);
        $('#dlg-docs').close();
        if (full) this.openDoc(full);
      });
      ul.appendChild(li);
    }
    if (!docs.length) ul.innerHTML = '<p class="hint">Nog geen opgeslagen tekeningen.</p>';
  }

  // --- kaart
  setupMapDialog() {
    const dlg = $('#dlg-map');
    const src = $('#map-source');
    src.innerHTML = Object.entries(MAP_SOURCES).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('');
    let chosen = null;
    const status = $('#map-status');
    const results = $('#map-results');
    const placeBtn = $('#map-place');

    const choose = (r, li) => {
      chosen = r;
      for (const x of $$('li', results)) x.classList.toggle('active', x === li);
      placeBtn.disabled = false;
      status.textContent = `Gekozen: ${r.name}`;
    };

    const search = async () => {
      const q = $('#map-q').value.trim();
      if (!q) return;
      results.innerHTML = '';
      const ll = parseLatLon(q);
      const list = ll ? [ll] : (status.textContent = 'Zoeken…', await searchAddress(q));
      if (!list.length) {
        status.textContent = 'Niets gevonden. Probeer een ander adres of voer coördinaten in (bijv. 52.0907, 5.1214).';
        return;
      }
      status.textContent = 'Kies een resultaat.';
      for (const r of list) {
        const li = document.createElement('li');
        li.textContent = r.name;
        li.addEventListener('click', () => choose(r, li));
        results.appendChild(li);
      }
      if (list.length === 1) choose(list[0], $('li', results));
    };

    $('#btn-map').addEventListener('click', () => {
      status.textContent = 'Kies een adres. De kaart wordt op ware grootte als ondergrond in een eigen laag geplaatst.';
      $('#map-again').hidden = !this.store.doc.geo;
      dlg.showModal();
      setTimeout(() => $('#map-q').focus(), 50);
    });
    $('#map-search').addEventListener('click', search);
    $('#map-get-brk').addEventListener('click', () => { dlg.close(); this.loadParcels(); });
    $('#map-get-bgt').addEventListener('click', () => { dlg.close(); this.loadBgt(); });
    $('#map-get-bag').addEventListener('click', () => { dlg.close(); this.loadBuildings(); });
    $('#map-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
    $('#map-locate').addEventListener('click', () => {
      if (!navigator.geolocation) return;
      status.textContent = 'Locatie bepalen…';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const r = { lat: pos.coords.latitude, lon: pos.coords.longitude, name: 'Huidige locatie' };
          results.innerHTML = '';
          const li = document.createElement('li');
          li.textContent = `Huidige locatie (${r.lat.toFixed(5)}, ${r.lon.toFixed(5)})`;
          results.appendChild(li);
          choose(r, li);
        },
        () => { status.textContent = 'Locatie niet beschikbaar.'; },
        { enableHighAccuracy: true, timeout: 10000 },
      );
    });
    placeBtn.addEventListener('click', async () => {
      if (!chosen) return;
      placeBtn.disabled = true;
      status.textContent = 'Kaart laden… 0%';
      try {
        const sizeM = Number($('#map-size').value);
        const map = await buildMap({
          lat: chosen.lat, lon: chosen.lon, sizeM, source: src.value, kadaster: $('#map-kadaster').checked,
          onProgress: (f) => { status.textContent = `Kaart laden… ${Math.round(f * 100)}%`; },
        });
        const center = this.placeUnderlay(map.dataUrl, map.widthM, map.heightM, `Kaart – ${chosen.name.split(',')[0]}`, map.attribution, true);
        // midden van de kaart = gezochte locatie; nodig om gebouwen precies te plaatsen
        this.store.doc.geo = { lat: chosen.lat, lon: chosen.lon, name: chosen.name, x: center[0], y: center[1], sizeM };
        this.store.doc.northDeg = 0; // PDOK/OSM-kaarten liggen met het noorden exact naar boven
        if (this.sun.active) this.sun.render();
        dlg.close();
        this.toast(`Kaart geplaatst: ${sizeM} × ${sizeM} m op ware grootte. De laag is vergrendeld.`, 4000);
        if ($('#map-bgt').checked) await this.loadBgt();
        if ($('#map-buildings').checked) await this.loadBuildings();
        if ($('#map-kadaster').checked) await this.loadParcels();
      } catch (err) {
        status.textContent = err.message || String(err);
      } finally {
        placeBtn.disabled = false;
      }
    });
  }

  /** Plaats een afbeelding als onderste laag, gecentreerd in beeld. */
  placeUnderlay(dataUrl, widthM, heightM, name, attribution, lock) {
    const center = contentBox(this.store.doc) ? this.cam.toWorld([this.width / 2, this.height / 2]) : [0, 0];
    const asset = this.store.addAsset(dataUrl);
    const layer = newLayer(name);
    layer.locked = !!lock;
    const item = {
      type: 'image', id: uid(), asset, x: center[0], y: center[1], w: widthM, h: heightM, rot: 0,
    };
    if (attribution) item.attribution = attribution;
    layer.items.push(item);
    this.store.mutate((doc) => {
      doc.layers.unshift(layer);
      doc.gridAt = (doc.gridAt || 0) + 1; // kaart onder het raster
      if (!lock) doc.activeLayer = layer.id;
    }, 'underlay');
    this.cam.fitBox({ minX: center[0] - widthM / 2, minY: center[1] - heightM / 2, maxX: center[0] + widthM / 2, maxY: center[1] + heightM / 2 }, this.width, this.height, 30);
    this.cameraChanged();
    return center;
  }

  /** Waar ligt de kaartlocatie in de tekening? (ook voor tekeningen van vóór deze functie) */
  geoAnchor() {
    const geo = this.store.doc.geo;
    if (!geo) return null;
    if (Number.isFinite(geo.x)) return [geo.x, geo.y];
    for (const l of this.store.doc.layers) {
      for (const i of l.items) {
        if (i.type === 'image' && /PDOK|OpenStreetMap/.test(i.attribution || '')) return [i.x, i.y];
      }
    }
    return null;
  }

  /** Gebouwen met hoogte rond de kaartlocatie ophalen (BAG + 3D BAG) in een eigen laag. */
  async loadBuildings() {
    const geo = this.store.doc.geo;
    const anchor = this.geoAnchor();
    if (!geo || !anchor) {
      this.toast('Importeer eerst een kaart van je adres; dan weet de app waar de gebouwen moeten komen.');
      return;
    }
    const sizeM = Math.min(250, geo.sizeM || 100);
    try {
      const res = await fetchBuildings({ lat: geo.lat, lon: geo.lon, sizeM, anchor, onStatus: (t) => this.toast(t, 8000) });
      if (!res.buildings.length) {
        this.toast('Geen gebouwen gevonden in dit gebied.');
        return;
      }
      const lw = paperToWorld(0.25, this.store.doc.scale);
      const items = res.buildings.map((b) => ({
        type: 'shape', id: uid(), kind: 'polygon', points: b.points, color: '#4a4f55', width: lw,
        fill: '#9aa0a6', fillAlpha: 0.35, hatch: 'arcering', hatchColor: '#6b7075',
        height: b.height, bag: b.id, source: '3dbag', ...(b.estimated ? { heightEstimated: true } : {}),
      }));
      this.store.mutate((doc) => {
        const layer = sourceLayer(doc, 'gebouwen', 'Gebouwen (BAG / 3D BAG)');
        layer.items = items;
      }, 'buildings');
      if (res.withHeight === res.buildings.length) {
        this.toast(`${res.buildings.length} gebouwen toegevoegd met hun hoogte uit de 3D BAG.`, 4500);
      } else if (res.withHeight > 0) {
        this.toast(`${res.buildings.length} gebouwen toegevoegd; ${res.buildings.length - res.withHeight} zonder bekende hoogte kregen ${DEFAULT_BUILDING_HEIGHT} m (aan te passen met de lasso → Hoogte).`, 6000);
      } else {
        this.toast(`${res.buildings.length} gebouwen toegevoegd, maar de hoogtes konden niet worden opgehaald${res.heightError ? ` (${res.heightError})` : ''}. Ze kregen ${DEFAULT_BUILDING_HEIGHT} m; pas aan met de lasso → Hoogte.`, 7000);
      }
    } catch (err) {
      console.error(err);
      this.toast('Gebouwen ophalen mislukt: ' + (err.message || err), 6000);
    }
  }

  /** Perceelgrenzen uit de Kadastrale Kaart (BRK) als lijnen; het eigen perceel dik, met nummer en oppervlakte. */
  async loadParcels() {
    const geo = this.store.doc.geo;
    const anchor = this.geoAnchor();
    if (!geo || !anchor) { this.toast('Importeer eerst een kaart van je adres; dan weet de app waar de percelen liggen.'); return; }
    const sizeM = Math.min(400, geo.sizeM || 100);
    try {
      this.toast('Perceelgrenzen ophalen bij het Kadaster…', 8000);
      const parcels = await fetchParcels({ lat: geo.lat, lon: geo.lon, sizeM, anchor });
      if (!parcels.length) { this.toast('Geen percelen gevonden in dit gebied.'); return; }
      const sc = this.store.doc.scale;
      const own = parcels.find((q) => q.own);
      const items = parcels.map((q) => ({
        type: 'shape', id: uid(), kind: 'polygon', points: q.points, color: '#b03a2e',
        width: paperToWorld(q.own ? 0.6 : 0.3, sc), dash: !q.own, source: 'brk',
        brk: { perceel: q.label, grootte: q.grootte, eigen: q.own || undefined },
      }));
      let msg = `${parcels.length} perceelgrenzen toegevoegd (vergrendelde laag).`;
      if (own) {
        const area = own.grootte || Math.abs(polygonArea(own.points));
        const blds = [];
        for (const l of this.store.doc.layers) if (l.source === 'gebouwen') for (const i of l.items) if (i.type === 'shape' && i.kind === 'polygon') blds.push(i.points);
        const built = blds.length ? builtArea(own.points, blds) : 0;
        const c = polygonCentroid(own.points);
        const fmt = (v) => Math.round(v).toLocaleString('nl-NL');
        const text = `Perceel ${own.label}\n${fmt(area)} m²${built > 1 ? ` · tuin ca. ${fmt(area - built)} m²` : ''}`;
        items.push({ type: 'text', id: uid(), x: c[0] - paperToWorld(18, sc), y: c[1], size: paperToWorld(3.5, sc), text, color: '#b03a2e', source: 'brk' });
        msg = `Je perceel ${own.label}: ${fmt(area)} m²${own.grootte ? ' (kadastraal)' : ''}`
          + (built > 1 ? `, waarvan bebouwd ca. ${fmt(built)} m² en tuin ca. ${fmt(area - built)} m².` : '.')
          + (parcels.length > 1 ? ` Plus ${parcels.length - 1} ${parcels.length === 2 ? 'buurperceel' : 'buurpercelen'}.` : '');
      }
      this.store.mutate((doc) => {
        const layer = sourceLayer(doc, 'percelen', 'Perceelgrenzen (Kadaster)');
        layer.locked = true;
        layer.items = items;
      }, 'parcels');
      this.toast(msg, 7000);
    } catch (err) {
      console.error(err);
      this.toast('Perceelgrenzen ophalen mislukt: ' + (err.message || err), 6000);
    }
  }

  /** Bestaande situatie uit de BGT: verharding, groen, water, bouwwerken en scheidingen, met passende materialen. */
  async loadBgt() {
    const geo = this.store.doc.geo;
    const anchor = this.geoAnchor();
    if (!geo || !anchor) { this.toast('Importeer eerst een kaart van je adres; dan weet de app waar de BGT-gegevens moeten komen.'); return; }
    const sizeM = Math.min(400, geo.sizeM || 100);
    try {
      const res = await fetchBgt({ lat: geo.lat, lon: geo.lon, sizeM, anchor, onStatus: (t) => this.toast(t, 8000) });
      if (!res.shapes.length) {
        this.toast(res.errors.length ? `BGT ophalen mislukt: ${res.errors[0]}` : 'Geen BGT-gegevens gevonden in dit gebied.', 6000);
        return;
      }
      const sc = this.store.doc.scale;
      const items = res.shapes.map((sh) => {
        const st = sh.style;
        if (sh.kind === 'line') {
          return { type: 'shape', id: uid(), kind: 'line', points: sh.points, color: '#3b3b3b', width: paperToWorld(0.5, sc), source: 'bgt', bgt: { klasse: sh.collection, type: st.label } };
        }
        const it = { type: 'shape', id: uid(), kind: 'polygon', points: sh.points, color: '#8a867e', width: paperToWorld(0.12, sc), source: 'bgt', bgt: { klasse: sh.collection, type: st.label } };
        if (st.hatch && st.hatch !== 'none') it.hatch = st.hatch;
        if (st.fill) { it.fill = st.fill; it.fillAlpha = 0.55; }
        return it;
      });
      this.store.mutate((doc) => {
        const layer = sourceLayer(doc, 'bgt', 'Bestaande situatie (BGT)');
        layer.locked = true;
        layer.items = items;
      }, 'bgt');
      const parts = Object.entries(res.counts).map(([k, n]) => `${n} ${res.names[k].toLowerCase()}`).join(', ');
      this.toast(`Bestaande situatie uit de BGT toegevoegd: ${parts}. De laag is vergrendeld; ontgrendel hem om onderdelen aan te passen.${res.errors.length ? ` (Niet alles lukte: ${res.errors[0]})` : ''}`, 8000);
    } catch (err) {
      console.error(err);
      this.toast('BGT ophalen mislukt: ' + (err.message || err), 6000);
    }
  }

  // --- ondergrond importeren
  setupImport() {
    const input = $('#file-import');
    $('#btn-import').addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      try {
        let dataUrl, pageMm = null;
        if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
          this.toast('PDF wordt geladen…');
          ({ dataUrl, pageMm } = await renderPdfFile(file));
        } else {
          dataUrl = await loadImageFile(file);
        }
        const img = await loadImg(dataUrl);
        const aspect = img.naturalHeight / img.naturalWidth;
        const hint = pageMm
          ? `PDF-pagina: ${Math.round(pageMm[0])} × ${Math.round(pageMm[1])} mm. Is dit een tekening op schaal? Vul de schaal in (bijv. 1:100) of de werkelijke breedte (bijv. 25 m). Leeg laten = later kalibreren.`
          : 'Hoe breed is deze afbeelding in werkelijkheid? (bijv. 25 m). Leeg laten = later kalibreren met de Schaal-tool.';
        const answer = await this.askText('Ondergrond plaatsen', '', { hint });
        if (answer == null) return;
        let width = NaN;
        const sm = /^\s*1\s*:\s*(\d+(?:[.,]\d+)?)\s*$/.exec(answer);
        if (sm && pageMm) width = (pageMm[0] * parseFloat(sm[1].replace(',', '.'))) / 1000;
        else if (answer.trim()) width = parseLength(answer);
        const known = width > 0;
        if (!known) width = 20;
        const name = 'Ondergrond – ' + file.name.replace(/\.[^.]+$/, '');
        this.placeUnderlay(dataUrl, width, width * aspect, name, null, known);
        if (!known) {
          this.setTool('calibrate');
          this.toast('Trek nu een lijn over een bekende maat om de schaal in te stellen.', 5000);
        } else {
          this.toast(`Ondergrond geplaatst (${formatLength(width, 100)} breed). De laag is vergrendeld.`, 4000);
        }
      } catch (err) {
        console.error(err);
        this.toast('Importeren mislukt: ' + (err.message || err));
      }
    });
  }

  // --- export
  setupExportDialog() {
    const dlg = $('#dlg-export');
    const scaleSel = $('#exp-scale');
    scaleSel.innerHTML = '<option value="fit">Passend</option>' + SCALES.map((s) => `<option value="${s}">1:${s}</option>`).join('');
    const opts = () => ({
      paper: $('#exp-paper').value,
      orientation: $('#exp-orient').value,
      scale: scaleSel.value === 'fit' ? 'fit' : Number(scaleSel.value),
      area: $('#exp-area').value,
      titleBlock: $('#exp-titleblock').checked,
      title: $('#exp-title').value.trim(),
      subtitle: $('#exp-subtitle').value.trim(),
      plantView: this.state.plantView || 'planten',
      // richting op papier: noorden boven, of gedraaid zoals het beeld nu staat
      rot: $('#exp-rot').value === 'view' ? this.cam.rot : -((this.store.doc.northDeg || 0) * Math.PI) / 180,
    });
    const viewBox = () => {
      // in het assenstelsel van het papier (gedraaid met dezelfde hoek als de export)
      const r = opts().rot, c = Math.cos(r), s = Math.sin(r);
      const pts = [[0, 0], [this.width, 0], [this.width, this.height], [0, this.height]].map((p) => this.cam.toWorld(p)).map(([x, y]) => [c * x - s * y, s * x + c * y]);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    };
    const info = () => {
      const plan = planExport(this.store.doc, opts(), viewBox());
      const el = $('#exp-info');
      if (!plan) { el.textContent = 'De tekening is nog leeg.'; return; }
      const bw = plan.box.maxX - plan.box.minX, bh = plan.box.maxY - plan.box.minY;
      const f = (v) => v.toLocaleString('nl-NL', { maximumFractionDigits: 1 });
      el.textContent = `Gebied ${f(bw)} × ${f(bh)} m op ${opts().paper} bij schaal 1:${plan.scale}. ` +
        (plan.fits ? 'Past op het papier.' : `Let op: past niet; alleen het midden komt erop. Kies "Passend" (zou 1:${planExport(this.store.doc, { ...opts(), scale: 'fit' }, viewBox()).scale} worden) of groter papier.`);
    };
    for (const id of ['#exp-paper', '#exp-orient', '#exp-scale', '#exp-area', '#exp-rot', '#exp-titleblock']) $(id).addEventListener('change', info);

    $('#btn-3d').addEventListener('click', () => openWalk(this).catch((err) => this.toast(`3D openen lukt niet: ${err.message || err}`, 5000)));
    $('#btn-export').addEventListener('click', () => {
      $('#exp-title').value = this.store.doc.name;
      // tekenschaal als die op het papier past, anders passend maken
      scaleSel.value = String(this.store.doc.scale);
      if (!scaleSel.value) scaleSel.value = 'fit';
      const p0 = planExport(this.store.doc, opts(), viewBox());
      if (p0 && !p0.fits) scaleSel.value = 'fit';
      // gedraaid beeld: standaard ook gedraaid op papier
      $('#exp-rot').value = this.viewAngleDeg() === 0 ? 'north' : 'view';
      info();
      dlg.showModal();
    });

    const run = async (kind) => {
      const btns = [$('#exp-pdf'), $('#exp-png')];
      btns.forEach((b) => { b.disabled = true; });
      $('#exp-info').textContent = 'Bezig met exporteren…';
      try {
        const o = opts();
        const { blob } = kind === 'pdf' ? await exportPdf(this.store.doc, o, viewBox()) : await exportPng(this.store.doc, o, viewBox());
        const filename = `${safeFilename(o.title || this.store.doc.name)}.${kind}`;
        await shareOrDownload(blob, filename);
        dlg.close();
      } catch (err) {
        console.error(err);
        $('#exp-info').textContent = 'Exporteren mislukt: ' + (err.message || err);
      } finally {
        btns.forEach((b) => { b.disabled = false; });
      }
    };
    $('#exp-pdf').addEventListener('click', () => run('pdf'));
    $('#exp-png').addEventListener('click', () => run('png'));
    $('#exp-plantlist').addEventListener('click', () => { dlg.close(); this.openPlantList(); });
  }

  /** Menu onder Beplanting: één plantvak inrichten, het hele ontwerp, of de plantenlijst. */
  setupPlantMenu() {
    const btn = $('#btn-planting'), menu = $('#plant-menu');
    const hide = () => { menu.hidden = true; };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!menu.hidden) { hide(); return; }
      const r = btn.getBoundingClientRect();
      menu.style.top = `${r.bottom + 6}px`;
      menu.style.left = `${Math.max(8, Math.min(window.innerWidth - 300, r.left))}px`;
      for (const b of menu.querySelectorAll('[data-pm]')) b.classList.toggle('on', (b.dataset.pm === 'bed' && !this.plantPanel.el.hidden) || (b.dataset.pm === 'garden' && !this.gardenPanel.el.hidden));
      menu.hidden = false;
    });
    for (const b of menu.querySelectorAll('[data-pm]')) {
      b.addEventListener('click', () => {
        hide();
        const k = b.dataset.pm;
        if (k === 'bed') { if (this.plantPanel.el.hidden) this.plantPanel.open(); else this.plantPanel.close(); }
        else if (k === 'garden') { if (this.gardenPanel.el.hidden) this.gardenPanel.open(); else this.gardenPanel.close(); }
        else this.openPlantList(null);
      });
    }
    document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) hide(); });
  }

  /** Grootte (m²) van een nieuw wensvakje als je tikt. */
  wishSize() {
    return [0.5, 1, 1.5].includes(this.state.wishSize) ? this.state.wishSize : 1;
  }

  /** Plantenlijst (boodschappenlijst) van de hele tuin of één plantvak. */
  openPlantList(bedId = null) {
    openPlantList(this, bedId, { share: shareOrDownload, safeFilename });
  }

  registerServiceWorker() {
    const ver = document.getElementById('app-version');
    if (ver) ver.textContent = `Versie ${APP_VERSION} (${APP_DATE}). Zie je een oudere versie? Herlaad de pagina.`;
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').catch(() => {});
      // een nieuwe versie heeft het overgenomen terwijl de app openstond
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) this.toast('Er is een nieuwe versie van de app. Herlaad de pagina om hem te gebruiken.', 10000);
      });
    }
  }
}

// ---------------------------------------------------------------- bestanden

/** Oudere tekeningen: plantvakken krijgen bed:true, plantstencils een bouwsteen. */
function migratePlanting(doc) {
  for (const l of doc.layers || []) {
    for (const i of l.items) {
      if (i.type === 'shape' && i.planting && !i.group && !i.bed) i.bed = true;
      if (i.type === 'stencil' && !i.role && !i.noRole && isPlantStencil(i.symbol)) {
        if (!doc.planting) doc.planting = { scheme: { type: 'vrij', base: '#8e5bb5' }, roles: [] };
        const r = ensureStencilRole(doc.planting.roles, i.symbol, STENCIL_MAP[i.symbol]?.name || i.symbol);
        if (r) i.role = r.id;
      }
    }
  }
}

/**
 * Laag voor gegevens van buiten (BGT, gebouwen, percelen), direct boven de kaart in een vaste volgorde:
 * kaart → bestaande situatie → gebouwen → perceelgrenzen.
 */
function sourceLayer(doc, source, name) {
  let layer = doc.layers.find((l) => l.source === source);
  if (layer) return layer;
  layer = newLayer(name);
  layer.source = source;
  const order = ['bgt', 'gebouwen', 'percelen'];
  const mapIdx = doc.layers.findIndex((l) => l.items.some((i) => i.type === 'image'));
  let idx = mapIdx >= 0 ? mapIdx + 1 : 0;
  // na de lagen die in de volgorde vóór deze komen
  for (let i = 0; i < doc.layers.length; i++) {
    const k = order.indexOf(doc.layers[i].source);
    if (k >= 0 && k < order.indexOf(source)) idx = Math.max(idx, i + 1);
  }
  doc.layers.splice(idx, 0, layer);
  if (idx < (doc.gridAt || 0)) doc.gridAt++;
  return layer;
}

/** Deuren en ramen van vóór de koppeling: alsnog aan de muur koppelen waar ze in liggen. */
function migrateOpenings(doc) {
  const loose = [];
  for (const l of doc.layers || []) for (const i of l.items) if (i.type === 'stencil' && STENCIL_MAP[i.symbol]?.opening && !i.wallId) loose.push(i);
  if (loose.length) syncOpenings(doc, new Set(), loose, 0.05);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Afbeelding kon niet worden gelezen'));
    img.src = src;
  });
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Lees een afbeelding en verklein zo nodig tot max. 4096 px. */
async function loadImageFile(file) {
  const src = await readAsDataUrl(file);
  const img = await loadImg(src);
  const max = 4096;
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  if (k === 1 && file.size < 6e6) return src;
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Kon PDF-lezer niet laden (internet nodig).'));
    document.head.appendChild(s);
  });
}

const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';

async function renderPdfFile(file) {
  if (!window.pdfjsLib) await loadScript(PDFJS + 'pdf.min.js');
  const lib = window.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
  const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  const page = await pdf.getPage(1);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = Math.min(4096 / vp1.width, 4096 / vp1.height, 6);
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  return {
    dataUrl: c.toDataURL('image/jpeg', 0.9),
    pageMm: [(vp1.width / 72) * 25.4, (vp1.height / 72) * 25.4],
  };
}

window.app = new App();

/** Kan dit element samengevoegd worden? (gesloten vlak, geen muur) */
function mergeable(i) {
  if (i.type === 'stencil') return !!STENCIL_MAP[i.symbol]?.asHatch;
  return i.type === 'shape' && !i.wall && (i.kind === 'polygon' || (i.kind === 'circle' && i.points.length === 2)) && (i.kind === 'circle' || i.points.length >= 3);
}

function stencilCorners(i) {
  const c = Math.cos(i.rot || 0), s = Math.sin(i.rot || 0);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [i.x + (u * i.w / 2) * c - (v * i.h / 2) * s, i.y + (u * i.w / 2) * s + (v * i.h / 2) * c]);
}

/** Stencil van een overkapping omzetten naar een vlak met hetzelfde materiaal (houdt id, hoogte en dekking). */
function stencilToShape(i) {
  const def = STENCIL_MAP[i.symbol];
  const keep = { id: i.id, height: i.height, opacity: i.opacity, gid: i.gid };
  const pts = stencilCorners(i).map((p) => [Math.round(p[0] * 10000) / 10000, Math.round(p[1] * 10000) / 10000]);
  for (const k of Object.keys(i)) delete i[k];
  Object.assign(i, {
    type: 'shape', kind: 'polygon', rect: true, points: pts, color: '#4a4f55', width: 0.03,
    hatch: def.asHatch, hatchRot: Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]),
  });
  for (const [k, v] of Object.entries(keep)) if (v != null) i[k] = v;
  return i;
}

function mergePolygon(i) {
  if (i.type === 'stencil') return stencilCorners(i);
  if (i.kind !== 'circle') return i.points.map((p) => [p[0], p[1]]);
  const [c, e] = i.points;
  const r = Math.hypot(e[0] - c[0], e[1] - c[1]);
  return Array.from({ length: 48 }, (_, k) => [c[0] + Math.cos((k / 48) * Math.PI * 2) * r, c[1] + Math.sin((k / 48) * Math.PI * 2) * r]);
}

/** Gekopieerde groepen krijgen een eigen groepsnummer. */
function renewGroups(items) {
  const map = {};
  for (const c of items) if (c.gid) c.gid = map[c.gid] ||= uid();
}

/** Markering voor het raster in de lagenstapel. */
const GRID_ROW = { grid: true };

/** Lagen van onder naar boven, met het raster op zijn plek ertussen. */
function layerRows(doc) {
  const rows = [...doc.layers];
  rows.splice(Math.max(0, Math.min(rows.length, doc.gridAt || 0)), 0, GRID_ROW);
  return rows;
}

/** Kleur lichter (t > 0) of donkerder (t < 0), als hex. */
function tintHex(hex, t) {
  const h = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : '999999';
  return '#' + [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16);
    const r = t >= 0 ? v + (255 - v) * t : v * (1 + t);
    return Math.max(0, Math.min(255, Math.round(r))).toString(16).padStart(2, '0');
  }).join('');
}

/** Oudere samengevoegde vakken: hoekpunten van de oorspronkelijke vakken die midden op een zijde liggen weghalen. */
function cleanMergedShapes(doc) {
  for (const l of doc.layers || []) {
    for (const i of l.items) {
      if (i.type !== 'shape' || i.kind !== 'polygon' || i.arc || i.wall || !i.points || i.points.length < 5) continue;
      const pts = cleanRing(i.points);
      if (pts.length < i.points.length) {
        i.points = pts;
        if (isRectRing(pts)) i.rect = true;
      }
    }
  }
}
