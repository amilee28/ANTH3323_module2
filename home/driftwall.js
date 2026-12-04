/* DriftWall — vanilla port of the React Bits component.
   Same geometry, same drift maths, same hover/parallax behaviour; no React
   runtime, because this page is a static file served by GitHub Pages. */

(function (global) {
  'use strict';

  const DEFAULTS = {
    columns: 5,
    tileWidth: 200,
    tileHeight: 132,
    gap: 18,
    radius: 14,
    tilt: 16,
    turn: -14,
    roll: 0,
    perspective: 1200,
    depth: 120,
    speed: 42,
    direction: 'up',
    variance: 0.45,
    parallax: 0.6,
    pauseOnHover: false,
    lift: 64,
    fade: 0.6,
    dim: 0.55,
    grayscale: false,
    overlayColor: '#060010'
  };

  const columnFactor = (index, variance) => {
    const pseudo = ((index * 0.6180339887 + 0.35) % 1) * 2 - 1;
    return 1 + variance * pseudo;
  };

  function initDriftWall(root, items, options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const reducedQuery = global.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = reducedQuery.matches;

    let columns = o.columns;
    const baseTileWidth = o.tileWidth;
    const baseTileHeight = o.tileHeight;
    const baseGap = o.gap;
    let containerHeight = root.clientHeight || 600;
    let plane, tracks = [], metas = [], offsets = [], velocities = [], baseVel = [];
    let hoveredCol = -1;
    let wallHovered = false;
    const pointer = { x: 0, y: 0 };
    const pointerDamped = { x: 0, y: 0 };
    let lastTs = null;
    let rafId = null;

    function build() {
      const unit = o.tileHeight + o.gap;
      const cols = Array.from({ length: columns }, () => []);
      items.forEach((item, i) => cols[i % columns].push(item));

      metas = cols.map(col => {
        const copyHeight = Math.max(unit, col.length * unit);
        const copies = Math.max(2, Math.ceil((containerHeight * 1.6) / copyHeight) + 1);
        return { copyHeight, copies, items: col };
      });

      const dirSign = o.direction === 'up' ? 1 : -1;
      baseVel = metas.map((_, c) => o.speed * columnFactor(c, o.variance) * dirSign * (c % 2 === 0 ? 1 : -1));

      root.innerHTML = '';
      plane = document.createElement('div');
      plane.className = 'drift-wall__plane';

      tracks = [];
      metas.forEach((meta, c) => {
        const col = document.createElement('div');
        col.className = 'drift-wall__col';
        const track = document.createElement('div');
        track.className = 'drift-wall__track';
        for (let copy = 0; copy < meta.copies; copy++) {
          meta.items.forEach((item, itemIndex) => {
            track.appendChild(makeTile(item, c, copy, itemIndex));
          });
        }
        col.appendChild(track);
        plane.appendChild(col);
        tracks.push(track);
      });

      root.appendChild(plane);

      offsets = metas.map((meta, c) => meta.copyHeight * ((c * 0.37) % 1));
      velocities = metas.map(() => 0);
      applyPlane(pointerDamped.x, pointerDamped.y);
      tracks.forEach((el, c) => {
        el.style.transform = 'translate3d(0,' + -offsets[c] + 'px,0)';
      });
    }

    function makeTile(item, c, copy, index) {
      const el = document.createElement('a');
      el.className = 'drift-wall__tile';
      el.href = item.href || '#';
      el.dataset.tileId = c + '-' + copy + '-' + index;
      el.dataset.col = c;
      el.setAttribute('aria-label', item.title || '檔案相片');
      const inner = document.createElement('span');
      inner.className = 'drift-wall__inner';
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = item.title || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.draggable = false;
      const overlay = document.createElement('span');
      overlay.className = 'drift-wall__overlay';
      overlay.setAttribute('aria-hidden', 'true');
      inner.appendChild(img);
      inner.appendChild(overlay);
      el.appendChild(inner);
      return el;
    }

    function applyPlane(px, py) {
      if (!plane) return;
      plane.style.transform =
        'translate(-50%,-50%) scale(1.18) ' +
        'rotateX(' + (o.tilt + py) + 'deg) rotateY(' + (o.turn + px) + 'deg) ' +
        'rotateZ(' + o.roll + 'deg) translateZ(' + -o.depth + 'px)';
    }

    function frame(ts) {
      if (lastTs === null) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, ts - lastTs) / 1000);
      lastTs = ts;

      const maxTilt = o.parallax * 8;
      const targetX = pointer.x * maxTilt;
      const targetY = -pointer.y * maxTilt;
      const damp = 1 - Math.exp(-dt / 0.12);
      pointerDamped.x += (targetX - pointerDamped.x) * damp;
      pointerDamped.y += (targetY - pointerDamped.y) * damp;
      applyPlane(pointerDamped.x, pointerDamped.y);

      for (let c = 0; c < tracks.length; c++) {
        const meta = metas[c];
        if (!meta) continue;
        if (reduced) {
          tracks[c].style.transform = 'translate3d(0,' + -offsets[c] + 'px,0)';
          continue;
        }
        const paused = wallHovered && o.pauseOnHover;
        const factor = paused || hoveredCol === c ? 0 : 1;
        const target = baseVel[c] * factor;
        const ease = 1 - Math.exp(-dt / (target === 0 ? 0.16 : 0.28));
        velocities[c] += (target - velocities[c]) * ease;
        let next = (offsets[c] || 0) + velocities[c] * dt;
        next = ((next % meta.copyHeight) + meta.copyHeight) % meta.copyHeight;
        offsets[c] = next;
        tracks[c].style.transform = 'translate3d(0,' + -next + 'px,0)';
      }

      rafId = requestAnimationFrame(frame);
    }

    function start() {
      if (rafId) cancelAnimationFrame(rafId);
      lastTs = null;
      rafId = requestAnimationFrame(frame);
    }

    function activate(id, col) {
      root.querySelectorAll('.drift-wall__tile.is-active').forEach(el => {
        if (el.dataset.tileId !== id) el.classList.remove('is-active');
      });
      const el = root.querySelector('[data-tile-id="' + id + '"]');
      if (el) el.classList.add('is-active');
      hoveredCol = col;
    }

    function release() {
      hoveredCol = -1;
      root.querySelectorAll('.drift-wall__tile.is-active').forEach(el => el.classList.remove('is-active'));
    }

    root.addEventListener('pointermove', e => {
      const rect = root.getBoundingClientRect();
      if (o.parallax > 0 && !reduced) {
        pointer.x = (e.clientX - rect.left) / rect.width - 0.5;
        pointer.y = (e.clientY - rect.top) / rect.height - 0.5;
      }
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const tile = hit && hit.closest ? hit.closest('[data-tile-id]') : null;
      if (!tile || !root.contains(tile)) return;
      if (tile.classList.contains('is-active')) return;
      activate(tile.dataset.tileId, Number(tile.dataset.col));
    });

    root.addEventListener('pointerenter', () => { wallHovered = true; });
    root.addEventListener('pointerleave', () => {
      wallHovered = false;
      pointer.x = 0;
      pointer.y = 0;
      release();
    });

    function applyVars() {
      root.style.setProperty('--dw-tile-w', o.tileWidth + 'px');
      root.style.setProperty('--dw-tile-h', o.tileHeight + 'px');
      root.style.setProperty('--dw-gap', o.gap + 'px');
      root.style.setProperty('--dw-radius', o.radius + 'px');
      root.style.setProperty('--dw-perspective', o.perspective + 'px');
      root.style.setProperty('--dw-lift', o.lift + 'px');
      root.style.setProperty('--dw-dim', o.dim);
      root.style.setProperty('--dw-gray', o.grayscale ? 1 : 0);
      root.style.setProperty('--dw-overlay', o.overlayColor);
      root.style.setProperty('--dw-edge', Math.max(0, (1 - o.fade) * 100) + '%');
    }

    function measure() {
      containerHeight = root.clientHeight || 600;
    }

    function resize() {
      const w = root.clientWidth || 1200;
      const next = w < 640 ? 3 : w < 960 ? 4 : w < 1400 ? 5 : 6;
      const changed = next !== columns;
      columns = next;
      /* keep the tile texture similar across viewports */
      const k = w < 640 ? 0.74 : w < 960 ? 0.88 : 1;
      o.tileWidth = Math.round(baseTileWidth * k);
      o.tileHeight = Math.round(baseTileHeight * k);
      o.gap = Math.round(baseGap * k);
      measure();
      applyVars();
      if (changed) build();
    }

    applyVars();
    measure();
    resize();
    build();
    start();

    let resizeTimer = null;
    global.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 160);
    });

    const onReduced = e => {
      reduced = e.matches;
      if (reduced) {
        pointer.x = 0;
        pointer.y = 0;
        pointerDamped.x = 0;
        pointerDamped.y = 0;
        applyPlane(0, 0);
      }
    };
    if (reducedQuery.addEventListener) reducedQuery.addEventListener('change', onReduced);

    return { rebuild: resize };
  }

  global.initDriftWall = initDriftWall;
})(window);
