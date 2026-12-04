/* 尋村記：東涌鄉村田野檔案 — front-end controls */

const MAP_BOUNDS = [[22.24640, 113.89755], [22.30095, 113.97070]];
const FIELDNOTE_BOUNDS = {
  T03D03: [[22.27494980569772, 113.93235401630513], [22.280069499643638, 113.9409792443511]],
  T03D06: [[22.271128100808767, 113.9289700300554], [22.27581728218797, 113.93253046346516]],
  T03D08: [[22.2689972644828, 113.92681556439645], [22.272829048644038, 113.93115529420584]],
  T03D09: [[22.267461888601566, 113.93030084186373], [22.270606955364094, 113.93383299376626]]
};
const ZONING_BOUNDS = [[22.26746028321098, 113.93078507760002], [22.296511596059876, 113.96733502477193]];

let map = null;
let layerRegistry = {};
let layerOrder = [];
let defaultLayerOrder = [];
let activeMarker = null;
const villageMarkerMap = new Map();   /* village_id -> L.Marker, used by the filter UI */
let villageLayerRef = null;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

/* Highlight a keyword / collocate inside a context string */
function highlightContext(text, keyword, collocates) {
  const terms = [keyword, ...collocates].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!terms.length) return escapeHtml(text);
  const pattern = new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g');
  const kw = keyword;
  return escapeHtml(text).replace(pattern, m => {
    const cls = m === kw ? 'ctx-kw' : 'ctx-col';
    return `<mark class="${cls}">${m}</mark>`;
  });
}

/* The site no longer has an opening animation: the app is shown straight away
   and lands on 說明 unless a hash asks for another tab. */
let mapFitted = false;

const TAB_TO_PAGE = {
  about: 'about-page', notes: 'map-page', photos: 'map-page',
  people: 'people-page', archive: 'archive-page'
};

function activateTab(tab) {
  const btn = document.querySelector('.tab-btn[data-tab="' + tab + '"]');
  if (!btn) return;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
  const pageId = TAB_TO_PAGE[tab] || 'map-page';
  document.querySelectorAll('.page').forEach(page => page.classList.toggle('active', page.id === pageId));
  if (tab === 'notes' || tab === 'photos') {
    if (window.setExploreMode) window.setExploreMode(tab);
    setTimeout(() => {
      if (!map) return;
      map.invalidateSize();
      if (!mapFitted) { map.fitBounds(MAP_BOUNDS); mapFitted = true; }
    }, 30);
  }
}

/* Deep links from the standalone homepage (home/index.html). */
const HASH_TAB = { '#archive': 'archive', '#people': 'people', '#about': 'about', '#notes': 'notes' };

function bootApp() {
  const app = document.getElementById('app');
  if (app) app.classList.add('ready');

  const tab = HASH_TAB[location.hash] || 'about';
  if (!map) initMap();
  if (tab === 'notes' || tab === 'photos') {
    requestAnimationFrame(() => {
      if (!map) return;
      map.invalidateSize();
      map.fitBounds(MAP_BOUNDS);
      mapFitted = true;
    });
  }
  if (location.hash === '#pixplot') openPixplot();
  else activateTab(tab);
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
});

/* Deferred so the later const declarations in this file (VILLAGE_ICON and
   friends) and photo-mode.js are initialised before the map is built. */
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp, { once: true });
} else {
  setTimeout(bootApp, 0);
}

document.querySelectorAll('.archive-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.archive-tab').forEach(b => b.classList.toggle('active', b === btn));
    document.getElementById('textArchive').classList.toggle('active', btn.dataset.archive === 'text');
    document.getElementById('imageArchive').classList.toggle('active', btn.dataset.archive === 'image');
  });
});

/* 圖片檔案庫的兩個子分頁：相片歸類 / PixPlot 村落影像地圖 */
function showImageView(view) {
  document.querySelectorAll('.image-subtab').forEach(b => {
    const on = b.dataset.imageView === view;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.getElementById('imagePhotosView').classList.toggle('active', view === 'photos');
  document.getElementById('imagePixplotView').classList.toggle('active', view === 'pixplot');
}

document.querySelectorAll('.image-subtab').forEach(btn => {
  btn.addEventListener('click', () => showImageView(btn.dataset.imageView));
});

function openPixplot() {
  activateTab('archive');
  document.querySelectorAll('.archive-tab').forEach(b => b.classList.toggle('active', b.dataset.archive === 'image'));
  document.getElementById('textArchive').classList.remove('active');
  document.getElementById('imageArchive').classList.add('active');
  showImageView('pixplot');
  document.getElementById('imagePixplotView').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* PixPlot is reached only through 圖片檔案庫 → PixPlot 村落影像地圖.
   The old header link and photo-view banner were duplicate entries and were
   removed; #pixplot still routes here via bootApp(). */
function renderPixplotCards() {
  const host = document.getElementById('pixplotCards');
  if (!host || typeof PIXPLOT_CARDS === 'undefined') return;
  host.innerHTML = PIXPLOT_CARDS.map((v, i) => `
    <article class="ppx-card">
      <div class="ppx-thumbs">
        ${v.thumbs.map(t => `<img src="pixplot/${v.slug}/data/thumbs/${t}" alt="${v.name} 相片" loading="lazy">`).join('')}
      </div>
      <div class="ppx-body">
        <div class="ppx-kicker">PIXPLOT ${String(i + 1).padStart(2, '0')}</div>
        <h3>${v.name}</h3>
        <div class="ppx-meta"><span>${v.count} 張相片</span><span>${v.clusters} 個分群</span><span>獨立運算</span></div>
        <a class="ppx-open" href="pixplot/${v.slug}/index.html" target="_blank" rel="noopener">開啟影像地圖 <span aria-hidden="true">↗</span></a>
      </div>
    </article>`).join('');
}

document.addEventListener('DOMContentLoaded', () => {
  renderPixplotCards();
  if (typeof renderPeoplePage === 'function') renderPeoplePage();
});

function createPane(key, zIndex) {
  const pane = map.createPane('pane-' + key);
  pane.style.zIndex = String(zIndex);
  pane.style.pointerEvents = 'auto';
  return pane;
}

function addLayerDef(key, config) {
  layerRegistry[key] = config;
  layerOrder.push(key);
}

/* Custom SVG markers — villages are the focus (detailed pin); heritage uses a light emoji badge */
const VILLAGE_ICON = (label) => `
<div class="village-pin">
  <svg class="pin-svg" viewBox="0 0 44 58" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="pinsh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="2.4" flood-color="#122022" flood-opacity="0.4"/></filter></defs>
    <path d="M22 2C11.5 2 3 10.4 3 20.7c0 13.6 19 33.3 19 33.3s19-19.7 19-33.3C41 10.4 32.5 2 22 2Z" fill="#21504d" stroke="#f4e7c4" stroke-width="1.6" filter="url(#pinsh)"/>
    <circle cx="22" cy="20.5" r="12" fill="#f4efe4"/>
    <path d="M13 22 L22 13 L31 22" fill="none" stroke="#bf7b3f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M16 21 v7 h12 v-7 M20 28 v-5 h4 v5" fill="none" stroke="#21504d" stroke-width="1.8" stroke-linejoin="round"/>
    <circle cx="22" cy="20.5" r="14.6" fill="none" stroke="#d8b476" stroke-width="0.8" opacity="0.7"/>
  </svg>
  <span class="pin-name">${escapeHtml(label)}</span>
</div>`;
const HERITAGE_EMOJI = { '法定古蹟': '🏯', '一級歷史建築': '🏛️', '二級歷史建築': '⛩️', '三級歷史建築': '🚪' };

function initMap() {
  map = L.map('map', {
    center: [(MAP_BOUNDS[0][0] + MAP_BOUNDS[1][0]) / 2, (MAP_BOUNDS[0][1] + MAP_BOUNDS[1][1]) / 2],
    zoom: 14, minZoom: 12, maxZoom: 18, zoomControl: true, attributionControl: true,
    /* fractional zoom so fitBounds fills the stage instead of leaving a grey margin
       around the historical basemap overlays */
    zoomSnap: 0, zoomDelta: 0.5, wheelPxPerZoomLevel: 90
  });

  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
  map.on('mousemove', e => {
    document.getElementById('mapCoordinate').textContent = e.latlng.lat.toFixed(4) + '° N · ' + e.latlng.lng.toFixed(4) + '° E';
  });

  /* Modern basemap 1: Esri street */
  const modern = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri', maxZoom: 19, pane: 'pane-modern'
  });
  createPane('modern', 400);
  addLayerDef('modern', { group: '底圖與地形', name: '現代街道底圖', meta: 'Esri · 2026', layer: modern, visible: true, opacity: 1, type: 'tile' });

  /* Modern basemap 2: iB5000 topographic (2026).
     Original source is four GeoTIFF sheets at 8859x7087 / 0.423 m per pixel.
     The old single 4096x3072 PNG was a ~4.3x downsample and went blurry at
     village-level zoom; these XYZ tiles are rendered from the TIFF originals
     (z16-18 full resolution, z12-15 from the overview pyramid). */
  createPane('topographic', 410);
  const topographic = L.tileLayer('assets/basemaps/tiles/topographic/{z}/{x}/{y}.png', {
    pane: 'pane-topographic', opacity: 0.82,
    bounds: L.latLngBounds(MAP_BOUNDS),
    minNativeZoom: 12, maxNativeZoom: 18, maxZoom: 18,
    noWrap: true
  });
  addLayerDef('topographic', { group: '底圖與地形', name: '地形圖 iB5000', meta: '2026 現代 · 四幅 TIFF 高解析切片', layer: topographic, visible: true, opacity: 0.82, type: 'tile' });

  createPane('aerial', 420);
  const aerial = L.imageOverlay('assets/basemaps/aerial_combined.png', MAP_BOUNDS, {
    pane: 'pane-aerial', opacity: 0.78, interactive: false
  });
  addLayerDef('aerial', { group: '底圖與地形', name: '航空照片 1982', meta: '四幅合併 · DOP5000', layer: aerial, visible: false, opacity: 0.78, type: 'image' });

  createPane('hydro', 430);
  const hydro = L.geoJSON(hydrographyData, {
    pane: 'pane-hydro', interactive: false, style: { color: '#3d718c', weight: 1.4, opacity: 0.9 }
  });
  addLayerDef('hydro', { group: '歷史地理', name: '水系', meta: '四區合併', layer: hydro, visible: false, opacity: 0.9, type: 'vector' });

  createPane('roads', 440);
  const roads = L.geoJSON(roadsData, {
    pane: 'pane-roads', interactive: false, style: { color: '#bf7b3f', weight: 1.2, opacity: 0.9 }
  });
  addLayerDef('roads', { group: '歷史地理', name: '道路', meta: '四區合併', layer: roads, visible: false, opacity: 0.9, type: 'vector' });

  createPane('railways', 450);
  const railways = L.geoJSON(railwaysData, {
    pane: 'pane-railways', interactive: false, style: { color: '#4a4a4a', weight: 1.5, opacity: 0.9, dashArray: '5 4' }
  });
  addLayerDef('railways', { group: '歷史地理', name: '鐵路', meta: '四區合併', layer: railways, visible: false, opacity: 0.9, type: 'vector' });

  createPane('zoning', 460);
  const zoning = L.imageOverlay('assets/basemaps/zoning_plan.png', ZONING_BOUNDS, {
    pane: 'pane-zoning', opacity: 0.55, interactive: false
  });
  addLayerDef('zoning', { group: '歷史地理', name: '分區計劃大綱圖', meta: 'S/I-TCTC/23', layer: zoning, visible: false, opacity: 0.55, type: 'image' });

  createPane('buildings', 470);
  const buildings = L.geoJSON(buildings1992Data, {
    pane: 'pane-buildings', interactive: false,
    style: { color: '#7b6b4e', weight: 0.8, opacity: 0.8, fillColor: '#c6a672', fillOpacity: 0.45 }
  });
  addLayerDef('buildings', { group: '歷史地理', name: '1992 建築資料', meta: '訪談地圖', layer: buildings, visible: false, opacity: 0.8, type: 'vector' });

  const fieldnoteDefs = [
    ['T03D03', 'T03D03'], ['T03D06', 'T03D06'], ['T03D08', 'T03D08'], ['T03D09', 'T03D09']
  ];
  fieldnoteDefs.forEach(([key, label], idx) => {
    createPane(key, 480 + idx * 10);
    const raster = L.imageOverlay('assets/fieldnotes/' + key + '.png', FIELDNOTE_BOUNDS[key], {
      pane: 'pane-' + key, opacity: 0.92, interactive: false
    });
    addLayerDef(key, { group: '田野地圖', name: label, meta: '田野筆記首頁', layer: raster, visible: true, opacity: 0.92, type: 'image' });
  });

  /* Village areas — blue */
  createPane('areas', 530);
  const areas = L.geoJSON(villageAreasData, {
    pane: 'pane-areas',
    style: { color: '#2f6c68', weight: 1.6, opacity: 0.9, fillColor: '#3d718c', fillOpacity: 0.16 },
    onEachFeature: (feature, lyr) => {
      const name = feature.properties.name_zh || '未命名範圍';
      lyr.bindTooltip(name, { className: 'area-label', direction: 'center', opacity: 0.92 });
    }
  });
  addLayerDef('areas', { group: '村落與古蹟', name: '認可鄉村範圍', meta: 'VEB + 手繪', layer: areas, visible: true, opacity: 0.85, type: 'vector' });

  /* Village points — detailed pin + rich hover tip */
  createPane('villages', 540);
  const villages = L.geoJSON(villagePointsData, {
    pane: 'pane-villages',
    pointToLayer: (feature, latlng) => {
      const p = feature.properties;
      const kd = (keywordsData[p.village_id] || {}).keywords || [];
      const icon = L.divIcon({
        className: 'village-marker',
        html: VILLAGE_ICON(p.village_name),
        iconSize: [44, 74], iconAnchor: [22, 55], tooltipAnchor: [0, -46]
      });
      const marker = L.marker(latlng, { icon, pane: 'pane-villages' });
      marker.bindTooltip(
        `<div class="tip-card"><div class="tip-kicker">VILLAGE · ${escapeHtml(p.village_id)}</div>` +
        `<div class="tip-title">${escapeHtml(p.village_name)}</div>` +
        `<div class="tip-terms-label">Keywords</div>` +
        `<div class="tip-terms">${kd.slice(0, 3).map((k, i) => {
          const cols = (k.collocates || []).slice(0, 4);
          const colLine = cols.length
            ? `<div class="tip-colloc">Collocates: ${cols.map(c => `${escapeHtml(c.term)}（${c.count}）`).join('、')}${(k.collocates || []).length > cols.length ? ' …' : ''}</div>`
            : '';
          return `<div class="tip-term"><div class="tip-term-row"><span>${i + 1}. ${escapeHtml(k.term)}</span><b>${k.count}</b></div>${colLine}</div>`;
        }).join('')}</div>` +
        `<div class="tip-hint">點擊開啟完整檔案 →</div></div>`,
        { className: 'rich-tip', direction: 'top', offset: [0, -4], opacity: 1 }
      );
      marker.on('click', () => selectVillage(feature, marker));
      /* The tip is now much taller (keywords + collocates). Leaflet anchors
         it above the pin regardless of available room, so nudge it back into
         the map stage when it would be clipped. */
      marker.on('tooltipopen', () => {
        const tip = marker.getTooltip();
        const el = tip && tip.getElement && tip.getElement();
        const stage = document.querySelector('.map-stage');
        if (!el || !stage) return;
        const r = el.getBoundingClientRect();
        const s = stage.getBoundingClientRect();
        const pad = 14;
        let dx = 0, dy = 0;
        if (r.left < s.left + pad) dx = s.left + pad - r.left;
        else if (r.right > s.right - pad) dx = s.right - pad - r.right;
        if (r.top < s.top + pad) dy = s.top + pad - r.top;
        else if (r.bottom > s.bottom - pad) dy = s.bottom - pad - r.bottom;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
          el.classList.remove('tip-shifted');
          return;
        }
        const m = (el.style.transform || '').match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px/);
        if (!m) return;
        el.style.transform = 'translate3d(' + (Number(m[1]) + dx) + 'px,' + (Number(m[2]) + dy) + 'px,0px)';
        el.classList.add('tip-shifted');
      });
      villageMarkerMap.set(p.village_id, marker);
      return marker;
    }
  });
  villageLayerRef = villages;
  addLayerDef('villages', { group: '村落與古蹟', name: '村落位置', meta: '點選開啟檔案', layer: villages, visible: true, opacity: 1, type: 'markers' });

  /* Heritage — simple emoji symbol, subordinate to villages */
  createPane('heritage', 550);
  const heritage = L.geoJSON(heritageData, {
    pane: 'pane-heritage',
    pointToLayer: (feature, latlng) => {
      const p = feature.properties;
      const emoji = HERITAGE_EMOJI[p.grade_zh] || '🏛️';
      const icon = L.divIcon({
        className: 'heritage-marker',
        html: `<div class="heritage-pin"><span class="heritage-badge">${emoji}</span><span class="pin-name heritage-name">${escapeHtml(p.name_zh)}</span></div>`,
        iconSize: [28, 46], iconAnchor: [14, 14], tooltipAnchor: [0, -14]
      });
      const marker = L.marker(latlng, { icon, pane: 'pane-heritage' });
      marker.bindTooltip(
        `<div class="tip-card tip-heritage"><div class="tip-kicker">${escapeHtml(p.grade_zh || '')}</div>` +
        `<div class="tip-title">${escapeHtml(p.name_zh)}</div><div class="tip-hint">點擊查看詳情 →</div></div>`,
        { className: 'rich-tip', direction: 'top', offset: [0, -4], opacity: 1 }
      );
      marker.on('click', () => selectHeritage(feature, marker));
      return marker;
    }
  });
  addLayerDef('heritage', { group: '村落與古蹟', name: '古蹟', meta: '五處歷史建築', layer: heritage, visible: true, opacity: 1, type: 'markers' });

  Object.values(layerRegistry).forEach(def => { if (def.visible) map.addLayer(def.layer); });
  defaultLayerOrder = [...layerOrder];
  buildLayerPanel();
  setInitialDetail();
  map.fitBounds(MAP_BOUNDS);
  if (typeof window.initPhotoMode === 'function') window.initPhotoMode();
}

const GROUP_ORDER = ['底圖與地形', '村落與遺產', '田野地圖', '歷史地理'];

function buildLayerPanel() {
  const host = document.getElementById('layerList');
  host.innerHTML = '';
  const groups = {};
  layerOrder.forEach(key => {
    const def = layerRegistry[key];
    if (!groups[def.group]) groups[def.group] = [];
    groups[def.group].push(key);
  });
  const ordered = GROUP_ORDER.filter(g => groups[g]).concat(Object.keys(groups).filter(g => !GROUP_ORDER.includes(g)));
  ordered.forEach(groupName => {
    const keys = groups[groupName];
    const details = document.createElement('details');
    details.className = 'layer-group'; details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = groupName; details.appendChild(summary);
    const items = document.createElement('div');
    items.className = 'layer-items';
    keys.forEach(key => items.appendChild(createLayerRow(key)));
    details.appendChild(items);
    host.appendChild(details);
  });
}

function createLayerRow(key) {
  const def = layerRegistry[key];
  const row = document.createElement('div');
  row.className = 'layer-row'; row.draggable = true; row.dataset.layer = key;
  row.innerHTML = `
    <span class="drag-handle" title="拖曳排序">⋮⋮</span>
    <input type="checkbox" ${def.visible ? 'checked' : ''} aria-label="顯示${escapeHtml(def.name)}">
    <div class="layer-main">
      <div class="layer-name">${escapeHtml(def.name)}</div>
      <div class="layer-meta">${escapeHtml(def.meta)}</div>
    </div>
    <label class="layer-opacity" title="透明度">
      <input type="range" min="0" max="100" value="${Math.round(def.opacity * 100)}" aria-label="${escapeHtml(def.name)}透明度">
      <span>${Math.round(def.opacity * 100)}%</span>
    </label>`;
  const checkbox = row.querySelector('input[type="checkbox"]');
  checkbox.addEventListener('change', () => {
    def.visible = checkbox.checked;
    if (def.visible) map.addLayer(def.layer); else map.removeLayer(def.layer);
  });
  const range = row.querySelector('input[type="range"]');
  const value = row.querySelector('.layer-opacity span');
  range.addEventListener('input', () => {
    def.opacity = Number(range.value) / 100;
    value.textContent = range.value + '%';
    applyLayerOpacity(def);
  });
  row.addEventListener('dragstart', event => {
    row.classList.add('dragging');
    event.dataTransfer.setData('text/plain', key);
    event.dataTransfer.effectAllowed = 'move';
  });
  row.addEventListener('dragend', () => {
    row.classList.remove('dragging');
    document.querySelectorAll('.layer-row').forEach(r => r.classList.remove('drop-target'));
    updateLayerOrder();
  });
  row.addEventListener('dragover', event => { event.preventDefault(); row.classList.add('drop-target'); });
  row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
  row.addEventListener('drop', event => {
    event.preventDefault(); row.classList.remove('drop-target');
    const draggedKey = event.dataTransfer.getData('text/plain');
    if (!draggedKey || draggedKey === key) return;
    const dragged = document.querySelector(`.layer-row[data-layer="${draggedKey}"]`);
    if (!dragged) return;
    const rect = row.getBoundingClientRect();
    const insertAfter = event.clientY > rect.top + rect.height / 2;
    row.parentNode.insertBefore(dragged, insertAfter ? row.nextSibling : row);
    updateLayerOrder();
  });
  return row;
}

function applyLayerOpacity(def) {
  const layer = def.layer;
  if (typeof layer.setOpacity === 'function') layer.setOpacity(def.opacity);
  if (def.type === 'vector' && typeof layer.setStyle === 'function') {
    layer.setStyle({ opacity: def.opacity, fillOpacity: Math.min(def.opacity, 0.35) });
  }
  if (def.type === 'markers' && typeof layer.eachLayer === 'function') {
    layer.eachLayer(marker => {
      const el = marker.getElement();
      if (el) el.style.opacity = String(def.opacity);
    });
  }
}

function updateLayerOrder() {
  const rows = [...document.querySelectorAll('.layer-row')];
  layerOrder = rows.map(r => r.dataset.layer);
  layerOrder.forEach((key, index) => {
    const pane = map.getPane('pane-' + key);
    if (pane) pane.style.zIndex = String(400 + index * 10);
  });
}

document.getElementById('resetOrderBtn').addEventListener('click', () => {
  layerOrder = [...defaultLayerOrder];
  buildLayerPanel();
  layerOrder.forEach((key, index) => {
    const pane = map.getPane('pane-' + key);
    if (pane) pane.style.zIndex = String(400 + index * 10);
  });
});
document.getElementById('fitBoundsBtn').addEventListener('click', () => map && map.fitBounds(MAP_BOUNDS));

/* Left panel: switch between the filter view and the layer view */
document.querySelectorAll('.panel-switch-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.panel-switch-btn').forEach(b => {
      const on = b === btn;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    document.getElementById('filtersView').classList.toggle('active', btn.dataset.panel === 'filters');
    document.getElementById('layersView').classList.toggle('active', btn.dataset.panel === 'layers');
  });
});

/* Fully collapse the whole layer panel */
document.getElementById('toggleLayerPanelBtn').addEventListener('click', () => {
  const panel = document.querySelector('.layer-panel');
  const collapsed = panel.classList.toggle('collapsed');
  document.querySelector('.workspace').classList.toggle('layers-collapsed', collapsed);
  document.getElementById('toggleLayerPanelBtn').textContent = collapsed ? '»' : '«';
  setTimeout(() => map && map.invalidateSize(), 320);
});
document.getElementById('reopenLayerBtn').addEventListener('click', () => {
  const panel = document.querySelector('.layer-panel');
  panel.classList.remove('collapsed');
  document.querySelector('.workspace').classList.remove('layers-collapsed');
  document.getElementById('toggleLayerPanelBtn').textContent = '«';
  setTimeout(() => map && map.invalidateSize(), 320);
});

function clearActiveMarker() {
  if (!activeMarker) return;
  const el = activeMarker.getElement();
  if (el) el.classList.remove('selected');
  activeMarker = null;
}

function setInitialDetail() {
  const villages = villagePointsData.features.filter(f => f.geometry && f.properties.village_name);
  document.getElementById('detailTitle').textContent = '村落檔案';
  document.getElementById('detailBadge').textContent = '等待選取';
  document.getElementById('detailContent').innerHTML = `
    <div class="detail-empty">
      <h3>從地圖開始</h3>
      點擊地圖上的村落標記，即可在此閱覽該村依工作表整理的 Keywords、±5 Collocates、KWIC 語境，並查看 VOSviewer 共詞網絡。
      <div class="village-chips">
        ${villages.map(f => `<button class="village-chip" type="button" data-village="${escapeHtml(f.properties.village_id)}">${escapeHtml(f.properties.village_name)}</button>`).join('')}
      </div>
    </div>`;
  document.querySelectorAll('.village-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const feature = villages.find(f => f.properties.village_id === chip.dataset.village);
      if (feature) selectVillage(feature, null);
    });
  });
}

function selectVillage(feature, marker) {
  clearActiveMarker();
  if (marker) {
    const el = marker.getElement();
    if (el) el.classList.add('selected');
    activeMarker = marker;
  }
  const p = feature.properties;
  document.getElementById('detailTitle').textContent = p.village_name || '村落';
  document.getElementById('detailBadge').textContent = p.village_id || '村落';
  const kd = (keywordsData[p.village_id] || {}).keywords || [];
  const hasVos = p.vos_url && String(p.vos_url).trim() !== '';

  /* Each keyword card contains its own collocate buttons and an inline context slot */
  const keywordRows = kd.map((k, idx) => `
    <article class="kw-card" data-kw="${idx}">
      <button class="kw-head kw-toggle" type="button" aria-expanded="false" aria-controls="kw-body-${idx}">
        <span class="kw-rank">${String(idx + 1).padStart(2, '0')}</span>
        <div class="kw-name-wrap">
          <span class="kw-term">${escapeHtml(k.term)}</span>
          <span class="kw-count-inline">出現 ${k.count} 次</span>
        </div>
        <div class="kw-rate" title="每千詞元出現次數">
          <b>${k.perThousand}</b><span>每千詞元</span>
        </div>
        <span class="kw-chevron" aria-hidden="true">⌄</span>
      </button>
      <div class="kw-body" id="kw-body-${idx}" hidden>
        <div class="kw-cols">
          <span class="cols-label">±5 視窗搭配詞（工作表 context 5）· 點擊看語境</span>
          ${k.collocates.map((c, ci) => `<button class="col-chip" type="button" data-kw="${idx}" data-col="${ci}">${escapeHtml(c.term)} <b>${c.count}</b></button>`).join('') || '<span class="col-none">—</span>'}
        </div>
        <div class="ctx-slot" id="ctx-slot-${idx}"></div>
      </div>
    </article>`).join('');

  /* Real VOSviewer Online viewer (handout Step 9–10): embed app.vosviewer.com with simple_ui=true */
  let vosUrl = '';
  if (hasVos) {
    try {
      const u = new URL(String(p.vos_url));
      if (u.origin === 'https://app.vosviewer.com') {
        u.searchParams.set('simple_ui', 'true');
        vosUrl = u.toString();
      }
    } catch (e) { vosUrl = ''; }
  }

  document.getElementById('detailContent').innerHTML = `
    <div class="detail-title">${escapeHtml(p.village_name)}</div>
    <div class="detail-en">VILLAGE RECORD · ${escapeHtml(p.village_id)}</div>
    <div class="detail-tags">
      <span class="detail-tag primary">${escapeHtml(p.location_precision || p.precision || '')}</span>
      <span class="detail-tag">${escapeHtml(p.location_note || '')}</span>
    </div>
    ${vosUrl ? `
    <div class="detail-section vos-section">
      <h4>VOSVIEWER NETWORK</h4>
      <p class="section-hint">互動共詞網絡（VOSviewer Online）。可縮放、拖曳節點；<a class="text-link" href="${escapeHtml(p.vos_url)}" target="_blank" rel="noopener">另開新視窗 ↗</a></p>
      <div class="vos-frame-wrap">
        <iframe id="vosFrame" class="vos-frame" title="VOSviewer network" src="about:blank" loading="lazy" allowfullscreen></iframe>
      </div>
    </div>` : ''}
    <div class="detail-section">
      <h4>KEYWORDS</h4>
      <p class="section-hint">關鍵詞、出現次數、每千詞元頻率與搭配詞，依 village_textmining 工作表「工作表1」逐村結果；搭配詞只取 ±5 視窗（context 5），不使用 context 3／context 11。石榴埔村依指示刪去「羅」，按同一輪 Voyant 選詞原則（排除功能詞、優先村落主題詞）補回「妖精」(8)，其餘四詞各頂前一名。點擊關鍵詞展開其 5 個搭配詞，再點擊搭配詞查看共現語境。</p>
      <div class="kw-list">${keywordRows}</div>
    </div>
    <div class="detail-section">
      <h4>語境說明 · KWIC</h4>
      <p class="section-hint"><mark class="ctx-kw">橙色</mark>為關鍵詞、<mark class="ctx-col">綠色</mark>為搭配詞。語境為各村分詞文字檔中以關鍵詞為中心、前後各 5 個詞元的 KWIC 片段，只保留 ±5 視窗內確實出現該搭配詞者，並標示來源報告與 PDF 頁碼；共現次數取自工作表 ±5 欄位（石榴埔村的「妖精」取同一輪 Voyant 的 ±5 結果）。</p>
    </div>`;

  /* Load real VOSviewer viewer into iframe (set after innerHTML so it loads once) */
  if (vosUrl) {
    const frame = document.getElementById('vosFrame');
    if (frame) frame.src = vosUrl;
  }

  /* Keyword toggle: expand/collapse each keyword's collocates */
  document.querySelectorAll('.kw-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const card = btn.closest('.kw-card');
      const body = card.querySelector('.kw-body');
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!expanded));
      body.hidden = expanded;
      card.classList.toggle('open', !expanded);
    });
  });

  /* Collocate click → show contexts inline under that keyword */
  document.querySelectorAll('.kw-card .col-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = btn.dataset.kw;
      const card = btn.closest('.kw-card');
      card.querySelectorAll('.col-chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const k = kd[Number(idx)];
      const c = k.collocates[Number(btn.dataset.col)];
      const host = card.querySelector('.ctx-slot');
      const contexts = c.contexts || [];
      host.innerHTML = `
        <div class="ctx-block">
          <div class="ctx-block-head"><span class="ctx-num">${escapeHtml(k.term)}</span> 與搭配詞 <b>${escapeHtml(c.term)}</b> 的共現語境 <span class="ctx-count-note">工作表 ±5 共現 ${c.count} 次</span></div>
          ${contexts.length ? contexts.slice(0, 6).map(x => `
            <div class="ctx-col">
              <div class="ctx-col-head"><span class="ctx-link">${escapeHtml(k.term)} ↔ ${escapeHtml(c.term)}</span><span class="ctx-freq">${escapeHtml(x.source || '')}</span></div>
              <p class="ctx-line">${highlightContext(x.text, k.term, [c.term])}</p>
            </div>`).join('') : '<div class="detail-note">此搭配詞在 ±5 視窗內沒有找到對應的分詞語境。</div>'}
        </div>`;
    });
  });
}

function selectHeritage(feature, marker) {
  clearActiveMarker();
  if (marker) {
    const el = marker.getElement();
    if (el) el.classList.add('selected');
    activeMarker = marker;
  }
  const p = feature.properties;
  const key = p.name_zh || '';
  const info = heritageInfo[key] || {};
  document.getElementById('detailTitle').textContent = '古蹟';
  document.getElementById('detailBadge').textContent = p.grade_zh || p.grade || '遺產';
  document.getElementById('detailContent').innerHTML = `
    <div class="heritage-detail">
      ${info.photo ? `<div class="heritage-photo"><img src="${escapeHtml(info.photo)}" alt="${escapeHtml(key)}"></div>` : ''}
      <div class="detail-title">${escapeHtml(key)}${HERITAGE_EMOJI[p.grade_zh] ? ' ' + HERITAGE_EMOJI[p.grade_zh] : ''}</div>
      <div class="detail-en">${escapeHtml(p.name_en || '')}</div>
      <div class="detail-tags">
        <span class="detail-tag primary">${escapeHtml(p.grade_zh || p.grade || '')}</span>
        <span class="detail-tag">${escapeHtml(p.source || '')}</span>
      </div>
      <div class="detail-section">
        <h4>DETAILS</h4>
        <p class="heritage-desc">${escapeHtml(info.description || '暫無說明。')}</p>
        ${info.extra ? `<p class="heritage-desc">${escapeHtml(info.extra)}</p>` : ''}
        ${p.detail_url ? `<a class="text-link" href="${escapeHtml(p.detail_url)}" target="_blank" rel="noopener">官方資料 ↗</a>` : ''}
      </div>
    </div>`;
}

/* Archive */
const PDF_FILES = Array.from({ length: 10 }, (_, i) => {
  const code = 'T03D' + String(i + 1).padStart(2, '0');
  return { code, file: code + '.pdf', title: '田野筆記 ' + code };
});
const VILLAGE_TXT = [
  ['上嶺皮村.txt', '上嶺皮村'], ['下嶺皮村.txt', '下嶺皮村'], ['黃家圍.txt', '黃家圍'],
  ['龍井頭.txt', '龍井頭'], ['東涌.txt', '東涌'], ['馬灣涌村.txt', '馬灣涌村'],
  ['石榴埔村.txt', '石榴埔村'], ['石門甲村.txt', '石門甲村'], ['莫家村.txt', '莫家村'], ['待確認.txt', '待確認']
];
const EXTRA_TXT = [
  'T03D02_segmented_UTF8.txt', 'T03D03_segmented_UTF8.txt', 'T03D04_segmented_UTF8.txt',
  'T03D06_segmented_UTF8.txt', 'T03D08_segmented_UTF8.txt', 'T03D09_segmented_UTF8.txt',
  'T03D10_segmented_UTF8.txt', 'T03_all_segmented_UTF8.txt', '_manifest.txt'
];
const TRANSCRIPT_FILES = [
  { code: 'T03D02', village: '上嶺皮村', pages: 29 },
  { code: 'T03D03', village: '下嶺皮村', pages: 18 },
  { code: 'T03D04', village: '黃家圍', pages: 24 },
  { code: 'T03D06', village: '石榴埔村', pages: 10 },
  { code: 'T03D08', village: '莫家村', pages: 22 },
  { code: 'T03D09', village: '石門甲村', pages: 5 },
  { code: 'T03D10', village: '龍井頭', pages: 8 }
];

function buildArchive() {
  document.getElementById('pdfGrid').innerHTML = PDF_FILES.map(item => `
    <article class="file-card">
      <div>
        <div class="file-type">PDF · FIELDNOTE</div>
        <div class="file-name">${escapeHtml(item.code)}</div>
        <div class="file-desc">原始掃描檔 · ${escapeHtml(item.file)}</div>
      </div>
      <div class="file-actions">
        <button class="file-action preview-pdf" type="button" data-file="${encodeURIComponent(item.file)}" data-label="${escapeHtml(item.code)}">預覽 PDF</button>
        <a class="file-action" href="assets/archive/pdf/${encodeURIComponent(item.file)}" download>下載 PDF</a>
      </div>
    </article>`).join('');

  /* TXT grids: download only (no preview) */
  document.getElementById('transcriptGrid').innerHTML = TRANSCRIPT_FILES.map(item => `
    <article class="file-card compact">
      <div>
        <div class="file-type">UTF-8 TXT · 逐頁轉錄</div>
        <div class="file-name">${escapeHtml(item.code)} · ${escapeHtml(item.village)}</div>
        <div class="file-desc">原始田野筆記逐頁轉錄 · ${item.pages} 頁 · 未斷詞</div>
      </div>
      <div class="file-actions">
        <a class="file-action" href="assets/archive/transcript/${encodeURIComponent(item.code + '_transcript_UTF8.txt')}" download>下載 TXT</a>
      </div>
    </article>`).join('');

  document.getElementById('txtGrid').innerHTML = VILLAGE_TXT.map(([file, label]) => `
    <article class="file-card">
      <div>
        <div class="file-type">TXT · 村落分類</div>
        <div class="file-name">${escapeHtml(label)}</div>
        <div class="file-desc">村落分類檔 · ${escapeHtml(file)}</div>
      </div>
      <div class="file-actions">
        <a class="file-action" href="assets/archive/txt/${encodeURIComponent(file)}" download>下載 TXT</a>
      </div>
    </article>`).join('');

  document.getElementById('extraGrid').innerHTML = EXTRA_TXT.map(file => `
    <article class="file-card compact">
      <div>
        <div class="file-type">UTF-8 TXT · 詞彙分割</div>
        <div class="file-name">${escapeHtml(file.replace('_segmented_UTF8.txt', ''))}</div>
      </div>
      <div class="file-actions">
        <a class="file-action" href="assets/archive/txt/${encodeURIComponent(file)}" download>下載</a>
      </div>
    </article>`).join('');

  document.querySelectorAll('.preview-pdf').forEach(btn => {
    btn.addEventListener('click', () => openPdfViewer(btn.dataset.label));
  });
}
buildArchive();

/* ---------------------------------------------------------------- PDF viewer
   The preview panel's static server only serves web asset types, so embedding
   the .pdf itself returns 404. Each page is pre-rendered to a JPEG at build
   time and paged through here instead; the original PDF stays downloadable. */
let pdfState = { code: '', page: 1, total: 1 };

function pdfPageUrl(code, page) {
  return 'assets/archive/pdfpages/' + code + '-p' + String(page).padStart(2, '0') + '.jpg';
}

function renderPdfPage() {
  const { code, page, total } = pdfState;
  const img = document.getElementById('pdfPageImg');
  img.src = pdfPageUrl(code, page);
  img.alt = code + ' 第 ' + page + ' 頁';
  document.getElementById('pdfPageLabel').textContent = page + ' / ' + total;
  document.getElementById('pdfPrevBtn').disabled = page <= 1;
  document.getElementById('pdfNextBtn').disabled = page >= total;
}

function openPdfViewer(code) {
  const total = (window.PDF_PAGES && PDF_PAGES[code]) || 1;
  pdfState = { code, page: 1, total };
  const url = 'assets/archive/pdf/' + encodeURIComponent(code + '.pdf');
  const dl = document.getElementById('pdfDownload');
  dl.href = url;
  dl.setAttribute('download', code + '.pdf');
  document.getElementById('pdfModalTitle').textContent = code;
  document.getElementById('pdfModal').hidden = false;
  renderPdfPage();
}

function pdfStep(delta) {
  const next = pdfState.page + delta;
  if (next < 1 || next > pdfState.total) return;
  pdfState.page = next;
  renderPdfPage();
}

document.getElementById('pdfPrevBtn').addEventListener('click', () => pdfStep(-1));
document.getElementById('pdfNextBtn').addEventListener('click', () => pdfStep(1));

document.getElementById('closePdfBtn').addEventListener('click', closePdfModal);
document.querySelector('[data-close-pdf]').addEventListener('click', closePdfModal);
function closePdfModal() {
  document.getElementById('pdfModal').hidden = true;
}
function closeVosModal() { document.getElementById('vosModal').hidden = true; }
document.getElementById('closeVosBtn').addEventListener('click', closeVosModal);
document.querySelector('[data-close-vos]').addEventListener('click', closeVosModal);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { closePdfModal(); closeVosModal(); }
  const pdfOpen = !document.getElementById('pdfModal').hidden;
  if (pdfOpen && event.key === 'ArrowLeft') pdfStep(-1);
  if (pdfOpen && event.key === 'ArrowRight') pdfStep(1);
});

/* heritageInfo is defined in assets/data/heritageInfo.js */
