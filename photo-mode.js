/* 尋村記 — 田野照片 mode + shared Place / Subject / Location precision filter UI
 *
 * Design notes
 * ------------
 * • No new data fields are introduced. Every filter option is derived at runtime
 *   from the features already loaded (villagePointsData / keywordsData / photoPointsData).
 * • The raw `location_precision` values in the data are never rewritten. Only the
 *   display label is mapped (see PRECISION_VIEW); the raw token is always shown
 *   alongside the label, in the filter help, in the legend and in the detail panel.
 * • Two marker styles are driven by location_precision:
 *       medium / low  → "Village-level"  (hollow ring, smaller)
 *       high          → "Approximate"    (solid dot, larger)
 */

const PRECISION_VIEW = {
  high: {
    key: 'approx',
    label: 'Approximate',
    desc: '位置由舊地圖、照片、筆記或其他線索估算，仍有不確定性。'
  },
  medium: {
    key: 'village',
    label: 'Village-level',
    desc: '只知道屬於某村落，marker 不代表精確拍攝點。'
  },
  low: {
    key: 'village',
    label: 'Village-level',
    desc: '只知道屬於某村落，marker 不代表精確拍攝點。'
  }
};

const PRECISION_ORDER = ['village', 'approx'];

const explore = {
  mode: 'notes',
  place: null,
  subject: null,
  precision: null,
  uncertain: false,
  photoLayer: null,
  photoMarkers: new Map(),
  clusterScope: [],
  clusterListMode: false,   // browsing a co-located cluster via the detail list
  clusterListShown: false,  // the detail panel currently shows a cluster list
  inited: false
};

/* ------------------------------------------------------------------ adapters */

function noteItems() {
  return villagePointsData.features.map(f => {
    const p = f.properties;
    const kw = ((keywordsData[p.village_id] || {}).keywords || []);
    return {
      kind: 'note',
      id: p.village_id,
      title: p.village_name || p.village_id,
      caption: (kw.slice(0, 3).map(k => k.term).join(' · ')) || '',
      places: p.village_name ? [p.village_name] : [],
      subjects: kw.map(k => k.term),
      precRaw: String(p.location_precision || '').toLowerCase(),
      located: !!f.geometry,
      lat: f.geometry ? f.geometry.coordinates[1] : null,
      lng: f.geometry ? f.geometry.coordinates[0] : null,
      feature: f
    };
  });
}

function photoItems() {
  return photoPointsData.features.map(f => ({
    kind: 'photo',
    id: f.pid,
    title: f.cap || f.pid,
    caption: f.cap,
    places: f.vil || [],
    subjects: f.cat ? [f.cat] : [],
    precRaw: String(f.prec || '').toLowerCase(),
    located: f.lat !== null && f.lng !== null,
    lat: f.lat,
    lng: f.lng,
    raw: f
  }));
}

function currentItems() {
  return explore.mode === 'photos' ? photoItems() : noteItems();
}

/* Options are read from the features themselves, never hard-coded. */
function buildOptions(items) {
  const placeCount = new Map();
  const subjectCount = new Map();
  const precKeys = new Set();

  items.forEach(it => {
    (it.places || []).forEach(p => placeCount.set(p, (placeCount.get(p) || 0) + 1));
    (it.subjects || []).forEach(s => subjectCount.set(s, (subjectCount.get(s) || 0) + 1));
    const view = PRECISION_VIEW[it.precRaw];
    if (view && it.located) precKeys.add(view.key);
  });

  const sortByCount = map => [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hant'))
    .map(([name, count]) => ({ name, count }));

  return {
    places: sortByCount(placeCount),
    subjects: sortByCount(subjectCount),
    precisions: PRECISION_ORDER.filter(k => precKeys.has(k))
  };
}

function matchesFilters(item) {
  if (explore.place && !(item.places || []).includes(explore.place)) return false;
  if (explore.subject && !(item.subjects || []).includes(explore.subject)) return false;
  if (explore.precision) {
    const view = PRECISION_VIEW[item.precRaw];
    if (!view || view.key !== explore.precision) return false;
  }
  return true;
}

function filteredItems() {
  return currentItems().filter(it => it.located && matchesFilters(it));
}

/* Records that keep their text but have no usable coordinate. Place / Subject
   still apply; the precision filter does not, because these carry no marker. */
function uncertainItems() {
  return currentItems().filter(it => {
    if (it.located) return false;
    if (explore.place && !(it.places || []).includes(explore.place)) return false;
    if (explore.subject && !(it.subjects || []).includes(explore.subject)) return false;
    return true;
  });
}

/* ------------------------------------------------------------------ chip UI */

function chipRow(host, options, activeValue, onPick, emptyLabel, limit) {
  host.innerHTML = '';
  if (!options.length) {
    host.innerHTML = `<span class="chip-empty">${escapeHtml(emptyLabel || '沒有可選項目')}</span>`;
    return;
  }
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'chip' + (activeValue === null ? ' active' : '');
  all.dataset.value = '';
  all.textContent = 'All';
  all.setAttribute('aria-pressed', String(activeValue === null));
  all.addEventListener('click', () => onPick(null));
  host.appendChild(all);

  /* Long option lists stay scannable: show the most frequent ones first and let
     the rest expand. Nothing is hidden permanently — all options come from data. */
  const expanded = host.dataset.expanded === '1';
  const cut = limit && options.length > limit && !expanded ? limit : options.length;

  options.slice(0, cut).forEach(opt => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (activeValue === opt.name ? ' active' : '');
    btn.dataset.value = opt.name;
    btn.setAttribute('aria-pressed', String(activeValue === opt.name));
    btn.title = `${opt.name} · ${opt.count}`;
    btn.innerHTML = `${escapeHtml(opt.name)}<span class="chip-n">${opt.count}</span>`;
    btn.addEventListener('click', () => onPick(opt.name));
    host.appendChild(btn);
  });

  if (limit && options.length > limit) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'chip chip-more';
    more.textContent = expanded ? '收合' : `+${options.length - limit}`;
    more.addEventListener('click', () => {
      host.dataset.expanded = expanded ? '0' : '1';
      renderFilters();
    });
    host.appendChild(more);
  }
}

function renderFilters() {
  const items = currentItems();
  const opts = buildOptions(items);

  chipRow(document.getElementById('placeChips'), opts.places, explore.place, value => {
    explore.place = value;
    refresh();
  }, explore.mode === 'photos' ? '照片未標示村落' : '沒有村落');

  chipRow(document.getElementById('subjectChips'), opts.subjects, explore.subject, value => {
    explore.subject = value;
    refresh();
  }, '沒有主題', 12);

  const precHost = document.getElementById('precisionChips');
  precHost.innerHTML = '';
  const precOptions = [{ key: null, label: 'All' }].concat(
    opts.precisions.map(k => {
      const sample = Object.values(PRECISION_VIEW).find(v => v.key === k);
      return { key: k, label: sample.label };
    })
  );
  precOptions.forEach(opt => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (explore.precision === opt.key ? ' active' : '');
    btn.textContent = opt.label;
    btn.setAttribute('aria-pressed', String(explore.precision === opt.key));
    btn.addEventListener('click', () => { explore.precision = opt.key; refresh(); });
    precHost.appendChild(btn);
  });

  /* Short descriptions under the Location precision filter (labels only — data untouched) */
  const help = document.getElementById('precisionHelp');
  const keys = opts.precisions.length ? opts.precisions : PRECISION_ORDER;
  help.innerHTML = keys.map(k => {
    const v = Object.values(PRECISION_VIEW).find(x => x.key === k);
    const raw = Object.keys(PRECISION_VIEW).filter(r => PRECISION_VIEW[r].key === k);
    return `<div class="prec-help-row">
      <dt><span class="prec-swatch ${k}"></span>${escapeHtml(v.label)}<code>${escapeHtml(raw.join(' / '))}</code></dt>
      <dd>${escapeHtml(v.desc)}</dd>
    </div>`;
  }).join('');
}

/* ------------------------------------------------------------------ map */

function ensurePhotoLayer() {
  if (explore.photoLayer) return explore.photoLayer;
  const cluster = L.markerClusterGroup({
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: true,
    maxClusterRadius: 46,
    disableClusteringAtZoom: 18,
    iconCreateFunction: c => {
      const n = c.getChildCount();
      const size = n < 10 ? 's' : n < 50 ? 'm' : 'l';
      return L.divIcon({
        html: `<div class="photo-cluster ${size}"><span>${n}</span></div>`,
        className: 'photo-cluster-wrap',
        iconSize: L.point(40, 40)
      });
    }
  });
  /* Remember which cluster the reader opened, so ← / → can page through that
     cluster's photos even after it has expanded into individual markers.
     Many village-level photos share ONE representative coordinate: their
     cluster bounds have zero area, so markercluster's zoomToBounds is a no-op
     and spiderfyOnMaxZoom never fires. Always open a browsable list of the
     cluster's photos in the right panel so none of them is unreachable. */
  cluster.on('clusterclick', e => {
    const children = e.layer.getAllChildMarkers();
    explore.clusterScope = children
      .map(m => (m._photo ? m._photo.id : null)).filter(Boolean);
    renderClusterContents(children);
  });
  explore.photoLayer = cluster;
  return cluster;
}

function photoIcon(item) {
  const view = PRECISION_VIEW[item.precRaw] || { key: 'village' };
  return L.divIcon({
    className: 'photo-marker',
    html: `<span class="photo-dot ${view.key}" aria-hidden="true"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -8]
  });
}

function photoPopup(item) {
  const r = item.raw;
  const view = PRECISION_VIEW[item.precRaw] || { key: 'village', label: '—' };
  return `<div class="photo-pop">
    ${r.thumb ? `<img src="${escapeHtml(r.thumb)}" alt="${escapeHtml(item.id)}" loading="lazy" referrerpolicy="no-referrer">` : ''}
    <div class="pp-id">${escapeHtml(item.id)}</div>
    <div class="pp-cap">${escapeHtml(item.caption || '（無相片說明）')}</div>
    ${item.places.length ? `<div class="pp-row"><span>村落</span>${escapeHtml(item.places.join('、'))}</div>` : ''}
    ${r.her ? `<div class="pp-row"><span>古蹟</span>${escapeHtml(r.her)}</div>` : ''}
    <div class="pp-row"><span>location_precision</span><code>${escapeHtml(item.precRaw)}</code> · ${escapeHtml(view.label)}</div>
    <div class="pp-src">${escapeHtml(r.src || '')}</div>
    <a class="pp-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">開啟原相片 ↗</a>
  </div>`;
}

function renderPhotoLayer(items) {
  const cluster = ensurePhotoLayer();
  cluster.clearLayers();
  explore.photoMarkers.clear();
  explore.clusterScope = [];
  explore.clusterListMode = false;
  const markers = items.map(it => {
    const m = L.marker([it.lat, it.lng], { icon: photoIcon(it), title: it.id });
    m.bindPopup(photoPopup(it), { maxWidth: 268, minWidth: 236 });
    m._photo = it;
    m.on('click', () => {
      explore.clusterListMode = false;
      explore.clusterListShown = false;
      selectPhoto(it, m);
    });
    explore.photoMarkers.set(it.id, m);
    return m;
  });
  cluster.addLayers(markers);
  if (!map.hasLayer(cluster)) map.addLayer(cluster);
}

function renderNoteLayer(items) {
  const keep = new Set(items.map(it => it.id));
  villageMarkerMap.forEach((marker, id) => {
    const el = marker.getElement();
    if (el) el.classList.toggle('filtered-out', !keep.has(id));
  });
  if (explore.photoLayer && map.hasLayer(explore.photoLayer)) map.removeLayer(explore.photoLayer);
}

/* ------------------------------------------------------------------ results list */

function renderResults(items) {
  const host = document.getElementById('resultList');
  host.innerHTML = '';
  const list = explore.uncertain ? uncertainItems() : items;
  const count = document.getElementById('resultCount');
  const scope = document.getElementById('resultScope');

  if (explore.uncertain) {
    count.textContent = `${list.length} 項未確定`;
    scope.textContent = '沒有可用座標，僅以文字紀錄列出';
  } else {
    count.textContent = explore.mode === 'photos' ? `${list.length} 張相片` : `${list.length} 條村落紀錄`;
    scope.textContent = list.length === currentItems().filter(i => i.located).length ? '' : '已套用篩選';
  }

  if (!list.length) {
    host.innerHTML = `<div class="result-empty">沒有符合條件的項目。<br><button class="link-btn" type="button" id="emptyReset">重設篩選</button></div>`;
    const btn = document.getElementById('emptyReset');
    if (btn) btn.addEventListener('click', resetExplore);
    return;
  }

  list.forEach(it => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'result-card' + (explore.uncertain ? ' is-uncertain' : '');
    if (it.kind === 'photo') {
      const view = PRECISION_VIEW[it.precRaw] || { key: 'village', label: '—' };
      el.innerHTML = `
        <span class="rc-thumb">
          ${it.raw.thumb ? `<img src="${escapeHtml(it.raw.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
        </span>
        <span class="rc-body">
          <span class="rc-id">${escapeHtml(it.id)}</span>
          <span class="rc-title">${escapeHtml(it.caption || '（無相片說明）')}</span>
          <span class="rc-meta">
            <span class="rc-dot ${view.key}"></span>${escapeHtml(view.label)}
            ${it.places.length ? ' · ' + escapeHtml(it.places.join('、')) : ''}
          </span>
        </span>`;
    } else {
      el.innerHTML = `
        <span class="rc-body">
          <span class="rc-id">${escapeHtml(it.id)}</span>
          <span class="rc-title">${escapeHtml(it.title)}</span>
          <span class="rc-meta">${escapeHtml(it.caption || '—')}</span>
        </span>`;
    }
    el.addEventListener('click', () => {
      if (it.kind === 'photo') focusPhoto(it);
      else focusNote(it);
    });
    host.appendChild(el);
  });
}

function focusPhoto(it) {
  explore.clusterListMode = false;
  explore.clusterListShown = false;
  selectPhoto(it, null);
  const marker = explore.photoMarkers.get(it.id);
  if (!marker) return;
  const cluster = ensurePhotoLayer();
  cluster.zoomToShowLayer(marker, () => marker.openPopup());
}

function focusNote(it) {
  const marker = villageMarkerMap.get(it.id) || null;
  selectVillage(it.feature, marker);
  if (marker && map) map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 16), { duration: 0.5 });
}

/* ------------------------------------------------------------------ detail panel */

/* Previous / next photo inside the cluster the current photo belongs to. */
const photoNav = { list: [], index: -1 };

/* A cluster of village-level photos often has every marker on the SAME
   lat/lng. Leaflet.markercluster cannot split it by zooming (zero-area
   bounds), so clicking the "136" bubble used to do nothing at all. This
   renders every photo of that cluster in the detail panel instead; picking
   one starts a ‹ › pager scoped to exactly those photos. */
function renderClusterContents(markers) {
  if (explore.mode !== 'photos' || !markers || !markers.length) return;
  const items = markers.map(m => m._photo).filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!items.length) return;

  const points = new Set(markers.map(m => {
    const ll = m.getLatLng ? m.getLatLng() : null;
    return ll ? ll.lat.toFixed(7) + ',' + ll.lng.toFixed(7) : 'none';
  }));
  const samePoint = points.size === 1;

  explore.clusterScope = items.map(i => i.id);
  explore.clusterListMode = true;
  explore.clusterListShown = true;
  photoNav.list = items;
  photoNav.index = -1;
  renderPhotoNav();

  document.getElementById('detailKicker').textContent = 'PHOTO CLUSTER';
  document.getElementById('detailTitle').textContent =
    `此群集 ${items.length} 張相片`;
  document.getElementById('detailBadge').textContent =
    samePoint ? '同一代表點' : '同一群集';
  document.getElementById('detailContent').innerHTML = `
    <div class="cluster-list">
      <p class="cluster-hint">${samePoint
        ? '這批相片都落在同一個村落代表點座標，放大地圖也無法把它們分開。'
        : '點選任一張相片即可查看紀錄。'}${items.length > 1
        ? '請由下方清單開啟，再用右下方 ‹ › 逐張翻閱這批相片。'
        : ''}</p>
      <div class="cluster-grid">
        ${items.map((it, i) => `<button class="cluster-item" type="button" data-ci="${i}" title="${escapeHtml(it.caption || it.id)}">
          <span class="cluster-thumb">${it.raw.thumb
            ? `<img src="${escapeHtml(it.raw.thumb)}" alt="${escapeHtml(it.id)}" loading="lazy" referrerpolicy="no-referrer">`
            : '<span class="cluster-noimg">沒有預覽</span>'}</span>
          <span class="cluster-id">${escapeHtml(it.id)}</span>
          <span class="cluster-cap">${escapeHtml(it.caption || '（無相片說明）')}</span>
        </button>`).join('')}
      </div>
      <p class="cluster-foot">座標為村落代表點，不代表精確拍攝位置；原始 <code>location_precision</code> 與 <code>location_source</code> 在個別相片紀錄中保留。</p>
    </div>`;

  document.querySelectorAll('#detailContent .cluster-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.ci);
      const it = items[i];
      if (!it) return;
      photoNav.index = i;
      explore.clusterListMode = true;
      const marker = explore.photoMarkers.get(it.id) || null;
      selectPhoto(it, marker, { keepNav: true });
      renderPhotoNav();
    });
  });
}

function buildNavFor(marker, item) {
  const cluster = ensurePhotoLayer();
  let siblings = null;

  /* 1) the cluster the reader last opened, if this photo belongs to it */
  if (explore.clusterScope && explore.clusterScope.includes(item.id)) {
    siblings = explore.clusterScope
      .map(id => explore.photoMarkers.get(id)).filter(Boolean);
  }
  /* 2) otherwise the cluster currently containing the marker */
  if (!siblings && marker && cluster.getVisibleParent) {
    const parent = cluster.getVisibleParent(marker);
    if (parent && parent.getAllChildMarkers) siblings = parent.getAllChildMarkers();
  }
  /* 3) otherwise the whole current result set */
  if (!siblings || !siblings.length) siblings = [...explore.photoMarkers.values()];

  const items = siblings.map(m => m._photo).filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));
  photoNav.list = items;
  photoNav.index = items.findIndex(x => x.id === item.id);
}

function renderPhotoNav() {
  const bar = document.getElementById('photoNav');
  if (!bar) return;
  const total = photoNav.list.length;
  if (explore.mode !== 'photos' || total < 2 || photoNav.index < 0) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  document.getElementById('photoNavPos').textContent =
    `${photoNav.index + 1} / ${total}`;
  document.getElementById('prevPhotoBtn').disabled = photoNav.index <= 0;
  document.getElementById('nextPhotoBtn').disabled = photoNav.index >= total - 1;
}

function navPhoto(delta) {
  const next = photoNav.index + delta;
  if (next < 0 || next >= photoNav.list.length) return;
  const item = photoNav.list[next];
  photoNav.index = next;
  const marker = explore.photoMarkers.get(item.id) || null;
  selectPhoto(item, marker, { keepNav: true });
  /* Co-located cluster photos have zero-area bounds: zoomToShowLayer would
     register a moveend handler that never fires. Paging is done in the panel. */
  if (marker && !explore.clusterListMode) {
    ensurePhotoLayer().zoomToShowLayer(marker, () => marker.openPopup());
  }
}

function selectPhoto(item, marker, opts = {}) {
  if (activeMarker && activeMarker.getElement) {
    const prev = activeMarker.getElement();
    if (prev) prev.classList.remove('selected');
  }
  activeMarker = marker || null;
  if (marker && marker.getElement()) marker.getElement().classList.add('selected');

  const r = item.raw;
  const view = PRECISION_VIEW[item.precRaw] || { key: 'village', label: '—' };
  document.getElementById('detailKicker').textContent = 'PHOTO RECORD';
  document.getElementById('detailTitle').textContent = item.id;
  document.getElementById('detailBadge').textContent = r.box || '相片';

  document.getElementById('detailContent').innerHTML = `
    <div class="photo-detail">
      <div class="photo-frame">
        ${r.thumb ? `<img src="${escapeHtml(r.thumb)}" alt="${escapeHtml(item.id)}" loading="lazy" referrerpolicy="no-referrer">` : '<span class="photo-none">沒有預覽</span>'}
      </div>
      <div class="detail-title">${escapeHtml(item.caption || '（無相片說明）')}</div>
      <div class="detail-en">${escapeHtml(item.id)} · ${escapeHtml(r.box || '')}</div>

      <div class="detail-section">
        <h4>RECORD</h4>
        <dl class="meta-grid">
          <dt>符合村落</dt><dd>${escapeHtml(item.places.join('、') || '—')}</dd>
          <dt>古蹟</dt><dd>${escapeHtml(r.her || '—')}</dd>
          <dt>符合類別</dt><dd>${escapeHtml(r.cat || '—')}</dd>
          <dt>拍攝日期</dt><dd>${escapeHtml(r.date || '不明')}</dd>
          <dt>拍攝者</dt><dd>${escapeHtml(r.ph || '不明')}</dd>
        </dl>
      </div>

      <div class="detail-section">
        <h4>LOCATION</h4>
        <dl class="meta-grid">
          <dt>location_precision</dt>
          <dd><code class="raw-value">${escapeHtml(item.precRaw || '—')}</code> <span class="prec-tag ${view.key}">${escapeHtml(view.label)}</span></dd>
          <dt>location_source</dt><dd class="wrap">${escapeHtml(r.src || '—')}</dd>
          <dt>longitude</dt><dd><code>${it6(item.lng)}</code></dd>
          <dt>latitude</dt><dd><code>${it6(item.lat)}</code></dd>
        </dl>
        <p class="loc-note">${escapeHtml(r.note || '')}</p>
      </div>

      <a class="photo-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">開啟原相片（Google Drive）↗</a>
      <p class="detail-foot">資料來源：香港中文大學人類學系 · 1992 東涌鄉村田野檔案</p>
    </div>`;

  if (!opts.keepNav) buildNavFor(marker, item);
  renderPhotoNav();
}

function it6(v) {
  return (typeof v === 'number') ? v.toFixed(6) : '—';
}

function selectUncertain(item) {
  document.getElementById('detailKicker').textContent = item.kind === 'photo' ? 'PHOTO RECORD' : 'RECORD';
  document.getElementById('detailTitle').textContent = item.kind === 'photo' ? item.id : item.title;
  document.getElementById('detailBadge').textContent = '未定位';
  const raw = item.kind === 'photo' ? item.raw : item.feature.properties;
  document.getElementById('detailContent').innerHTML = `
    <div class="detail-empty uncertain-detail">
      <h3>未確定位置</h3>
      <p>此紀錄保留了文字資料，但沒有可用的座標，因此不在地圖上顯示 marker。</p>
      <dl class="meta-grid">
        <dt>編號</dt><dd>${escapeHtml(item.id)}</dd>
        <dt>說明</dt><dd class="wrap">${escapeHtml(item.caption || raw.notes || '—')}</dd>
        <dt>location_precision</dt><dd><code class="raw-value">${escapeHtml(item.precRaw || '—')}</code></dd>
        <dt>location_source</dt><dd class="wrap">${escapeHtml(raw.src || raw['Location Source'] || '—')}</dd>
        ${raw.location_note ? `<dt>location_note</dt><dd class="wrap">${escapeHtml(raw.location_note)}</dd>` : ''}
      </dl>
      ${item.kind === 'photo' && raw.url ? `<a class="photo-link" href="${escapeHtml(raw.url)}" target="_blank" rel="noopener">開啟原相片（Google Drive）↗</a>` : ''}
    </div>`;
}

/* ------------------------------------------------------------------ legend / hint */

function renderLegend() {
  const host = document.getElementById('mapLegend');
  if (explore.mode === 'photos') {
    host.innerHTML = `
      <div class="legend-title">圖例</div>
      <div class="legend-item"><span class="legend-photo approx"></span>Approximate <code>high</code></div>
      <div class="legend-item"><span class="legend-photo village"></span>Village-level <code>medium</code></div>
      <div class="legend-item"><span class="legend-cluster">12</span>相片叢集（點擊展開）</div>
      <div class="legend-note">兩類皆為推定位置，非實際拍攝座標。</div>`;
  } else {
    host.innerHTML = `
      <div class="legend-title">圖例</div>
      <div class="legend-item"><span class="legend-mark village"></span>村落位置</div>
      <div class="legend-item"><span class="legend-mark heritage"></span>古蹟</div>
      <div class="legend-item"><span class="legend-line hydro"></span>水系</div>
      <div class="legend-item"><span class="legend-line road"></span>道路</div>
      <div class="legend-item"><span class="legend-line rail"></span>鐵路</div>`;
  }
}

function renderHint() {
  const hint = document.getElementById('mapHint');
  hint.textContent = explore.mode === 'photos'
    ? '點擊叢集開啟相片清單 · 同座標相片可直接逐張翻閱'
    : '點擊村落標記，於右側開啟 VOSviewer 共詞網絡';
}

/* ------------------------------------------------------------------ refresh */

function refresh() {
  renderFilters();
  const items = filteredItems();
  if (explore.mode === 'photos') renderPhotoLayer(explore.uncertain ? [] : items);
  else renderNoteLayer(explore.uncertain ? [] : items);
  renderResults(items);
  renderLegend();
  /* A filter change rebuilds the marker layer, so an open cluster list no
     longer describes the visible markers. Return to the neutral detail. */
  if (explore.clusterListShown) {
    explore.clusterListShown = false;
    if (explore.mode === 'photos') setPhotoInitialDetail();
  }
}

function resetExplore() {
  explore.place = null;
  explore.subject = null;
  explore.precision = null;
  explore.uncertain = false;
  document.getElementById('uncertainBtn').setAttribute('aria-pressed', 'false');
  document.getElementById('uncertainBtn').classList.remove('active');
  if (map) map.fitBounds(MAP_BOUNDS);
  refresh();
  if (explore.mode === 'photos') setPhotoInitialDetail();
  else setInitialDetail();
}

function setPhotoInitialDetail() {
  photoNav.list = [];
  photoNav.index = -1;
  renderPhotoNav();
  document.getElementById('detailKicker').textContent = 'PHOTO RECORD';
  document.getElementById('detailTitle').textContent = '田野照片';
  document.getElementById('detailBadge').textContent = '等待選取';
  const located = photoItems().filter(i => i.located);
  const high = located.filter(i => (PRECISION_VIEW[i.precRaw] || {}).key === 'approx').length;
  document.getElementById('detailContent').innerHTML = `
    <div class="detail-empty">
      <h3>${located.length} 張已定位相片</h3>
      <p>1992 年東涌鄉村田野調查的相片，按 <code>location_precision</code> 分成兩種 marker：
      <b>Village-level</b>（只知道屬於某村落）與 <b>Approximate</b>（由舊地圖、照片、筆記等線索估算）。</p>
      <div class="mini-stats">
        <div><strong>${located.length}</strong><span>已定位</span></div>
        <div><strong>${high}</strong><span>Approximate</span></div>
        <div><strong>${located.length - high}</strong><span>Village-level</span></div>
      </div>
      <p class="detail-note">左欄可依 Place、Subject、Location precision 篩選；「Show uncertain locations」列出沒有座標的紀錄。</p>
    </div>`;
}

/* ------------------------------------------------------------------ mode switch */

function setExploreMode(mode) {
  if (explore.mode === mode && explore.inited) { refresh(); return; }
  explore.mode = mode;
  explore.place = null;
  explore.subject = null;
  explore.precision = null;
  explore.uncertain = false;
  document.getElementById('uncertainBtn').setAttribute('aria-pressed', 'false');
  document.getElementById('uncertainBtn').classList.remove('active');

  document.getElementById('panelTitle').textContent = mode === 'photos' ? '田野照片' : '田野筆記';
  document.getElementById('mapLabelText').textContent = mode === 'photos'
    ? '東涌鄉村田野照片地圖' : '東涌鄉村田野地圖';

  /* Field-note rasters + village pins belong to the notes mode; the photo cluster
     owns the map in photos mode. Layer panel stays in sync via buildLayerPanel(). */
  const noteLayers = ['T03D03', 'T03D06', 'T03D08', 'T03D09', 'villages'];
  noteLayers.forEach(key => {
    const def = layerRegistry[key];
    if (!def) return;
    def.visible = mode === 'notes';
    if (def.visible) { if (!map.hasLayer(def.layer)) map.addLayer(def.layer); }
    else if (map.hasLayer(def.layer)) map.removeLayer(def.layer);
  });
  if (typeof buildLayerPanel === 'function') buildLayerPanel();

  if (mode === 'photos') {
    renderPhotoLayer(filteredItems());
    setPhotoInitialDetail();
  } else {
    if (explore.photoLayer && map.hasLayer(explore.photoLayer)) map.removeLayer(explore.photoLayer);
    photoNav.list = [];
    photoNav.index = -1;
    renderPhotoNav();
    renderNoteLayer(filteredItems());
    setInitialDetail();
  }
  renderHint();
  refresh();
  if (map) setTimeout(() => map.invalidateSize(), 60);
}

/* ------------------------------------------------------------------ init */

window.initPhotoMode = function () {
  if (explore.inited) { refresh(); return; }
  explore.inited = true;

  document.getElementById('uncertainBtn').addEventListener('click', () => {
    explore.uncertain = !explore.uncertain;
    const btn = document.getElementById('uncertainBtn');
    btn.setAttribute('aria-pressed', String(explore.uncertain));
    btn.classList.toggle('active', explore.uncertain);
    refresh();
    if (explore.uncertain) {
      const first = uncertainItems()[0];
      if (first) selectUncertain(first);
    }
  });
  document.getElementById('resetBtn').addEventListener('click', resetExplore);

  /* Keep the map sized correctly when panels collapse or the window resizes */
  const stage = document.querySelector('.map-stage');
  if (stage && window.ResizeObserver) {
    new ResizeObserver(() => { if (map) map.invalidateSize(); }).observe(stage);
  }

  renderLegend();
  refresh();
  setInitialDetail();
};

window.setExploreMode = setExploreMode;

/* ------------------------------------------------------------------ archive gallery
   Photos grouped by the village they belong to; a photo tied to several
   villages appears under each of them. Titles come from 相片說明, the small
   line below is the 照片總編號. */

const GALLERY_PREVIEW = 12;
/* 沒有村落標記的相片統一歸到「其他」；原名「未標示村落」只保留在說明文字裡。 */
const UNLABELLED_GROUP = '其他';
/* 每個村落一個獨立 PixPlot（分群數 5–7）；「其他」沒有對應的圖。 */
const PIXPLOT_VILLAGES = {
  '馬灣涌村': 'v01', '東涌': 'v02', '石榴埔村': 'v03',
  '上嶺皮村': 'v04', '莫家村': 'v05', '下嶺皮村': 'v06',
  '黃家圍村': 'v07', '龍井頭': 'v08', '石門甲村': 'v09'
};
const gallery = { village: null, expanded: new Set() };

function galleryGroups() {
  const groups = new Map();
  photoItems().forEach(it => {
    const keys = it.places.length ? it.places : [UNLABELLED_GROUP];
    keys.forEach(k => {
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    });
  });
  const arr = [...groups.entries()].map(([name, items]) => ({
    name,
    items: items.sort((a, b) => a.id.localeCompare(b.id))
  }));
  arr.sort((a, b) => {
    if (a.name === UNLABELLED_GROUP) return 1;
    if (b.name === UNLABELLED_GROUP) return -1;
    return b.items.length - a.items.length;
  });
  return arr;
}

function photoCardHtml(it) {
  return `<button class="ph-card" type="button" data-pid="${escapeHtml(it.id)}" title="${escapeHtml(it.id)}">
    <span class="ph-thumb"><img src="${escapeHtml(it.raw.thumb)}" alt="${escapeHtml(it.id)}" loading="lazy" referrerpolicy="no-referrer"></span>
    <span class="ph-title">${escapeHtml(it.caption || '（無相片說明）')}</span>
    <span class="ph-id">${escapeHtml(it.id)}</span>
  </button>`;
}

function renderGallery() {
  const host = document.getElementById('photoGroups');
  const chipHost = document.getElementById('photoIndexChips');
  if (!host) return;
  const groups = galleryGroups();
  const total = photoItems().length;

  chipHost.innerHTML = '';
  const mkChip = (label, value, count, title) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (gallery.village === value ? ' active' : '');
    if (title) b.title = title;
    b.innerHTML = `${escapeHtml(label)}<span class="chip-n">${count}</span>`;
    b.addEventListener('click', () => {
      gallery.village = value;
      renderGallery();
    });
    chipHost.appendChild(b);
  };
  mkChip('全部村落', null, total);
  groups.forEach(g => mkChip(g.name, g.name, g.items.length,
    g.name === UNLABELLED_GROUP ? '未標示村落的相片' : ''));

  const shown = gallery.village ? groups.filter(g => g.name === gallery.village) : groups;
  const unique = new Set(shown.flatMap(g => g.items.map(i => i.id))).size;
  document.getElementById('photoIndexCount').textContent =
    `${unique} 張相片 · ${shown.length} 個分類`;

  host.innerHTML = shown.map(g => {
    const open = gallery.expanded.has(g.name) || g.items.length <= GALLERY_PREVIEW;
    const items = open ? g.items : g.items.slice(0, GALLERY_PREVIEW);
    return `<section class="ph-group">
      <div class="ph-group-head">
        <h3>${escapeHtml(g.name)}</h3>
        ${g.name === UNLABELLED_GROUP ? '<span class="ph-group-note">未標示村落</span>' : ''}
        <span class="ph-group-count">${g.items.length} 張</span>
        <span class="ph-group-actions">
          ${PIXPLOT_VILLAGES[g.name]
            ? `<a class="ph-pixplot" href="pixplot/${PIXPLOT_VILLAGES[g.name]}/index.html" target="_blank" rel="noopener" title="開啟 ${escapeHtml(g.name)} 的 PixPlot 影像地圖">PixPlot ↗</a>`
            : ''}
          ${g.items.length > GALLERY_PREVIEW
            ? `<button class="ph-more link-btn" type="button" data-group="${escapeHtml(g.name)}">${open ? '收合' : `顯示全部 ${g.items.length} 張`}</button>`
            : ''}
        </span>
      </div>
      <div class="ph-grid">${items.map(photoCardHtml).join('')}</div>
    </section>`;
  }).join('');

  host.querySelectorAll('.ph-more').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.group;
      if (gallery.expanded.has(name)) gallery.expanded.delete(name);
      else gallery.expanded.add(name);
      renderGallery();
    });
  });

  host.querySelectorAll('.ph-card').forEach(card => {
    card.addEventListener('click', () => openPhotoInMap(card.dataset.pid));
  });
}

/* Jump from the gallery into the photo map, unfiltered, focused on that photo. */
function openPhotoInMap(pid) {
  const it = photoItems().find(x => x.id === pid);
  if (!it) return;
  document.querySelector('.tab-btn[data-tab="photos"]').click();
  resetExplore();
  if (!it.located) {
    window.open(it.raw.url, '_blank', 'noopener');
    return;
  }
  setTimeout(() => focusPhoto(it), 320);
}
window.openPhotoInMap = openPhotoInMap;

/* ------------------------------------------------------------------ init */

document.addEventListener('DOMContentLoaded', () => {
  const prev = document.getElementById('prevPhotoBtn');
  const next = document.getElementById('nextPhotoBtn');
  if (prev) prev.addEventListener('click', () => navPhoto(-1));
  if (next) next.addEventListener('click', () => navPhoto(1));
  renderGallery();
});

/* The WorkBuddy preview panel serves web assets only; probe one archive file
   and, if it is blocked, say so instead of leaving silently dead links. */
document.addEventListener('DOMContentLoaded', async () => {
  const notice = document.getElementById('assetNotice');
  if (!notice || location.protocol === 'file:') return;
  /* The WorkBuddy static preview is known to allow web assets only; show the
     notice directly instead of probing a .txt that would log a 404. */
  if (/\/static-html\//.test(location.pathname)) {
    notice.hidden = false;
    return;
  }
  try {
    const res = await fetch('assets/archive/txt/_manifest.txt', { method: 'GET', cache: 'no-store' });
    if (!res.ok) notice.hidden = false;
  } catch (e) {
    /* fetch blocked entirely — treat as unreachable */
    notice.hidden = false;
  }
});
