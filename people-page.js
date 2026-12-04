/* 人物關係網絡分頁
   三個子分頁：跨村落分析結果 / 逐報告人物清單 / 人物關係網絡（Force Atlas 2）。
   人物網絡資料來自保留下來的 Gephi 匯出檔，經人物節點過濾與二模投影後，
   以 Force Atlas 2 配置；原始 .gexf / CSV 檔案不做任何改動。 */
(function () {
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function set(id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }
  function text(id, s) {
    const el = document.getElementById(id);
    if (el) el.textContent = s || '';
  }

  /* ---------------------------------------------------------------- subtabs */
  function showPeopleView(view) {
    document.querySelectorAll('.people-subtab').forEach(b => {
      const on = b.dataset.peopleView === view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const map = {
      analysis: 'peopleViewAnalysis',
      list: 'peopleViewList',
      graph: 'peopleViewGraph'
    };
    Object.entries(map).forEach(([k, id]) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('active', k === view);
    });
    if (view === 'graph' && !window.__pgRendered) renderPeopleGraph();
  }

  /* ------------------------------------------------------- Force Atlas 2 graph */
  function shortLabel(s) {
    let t = String(s || '').split('／')[0].split('/')[0].split('（')[0].trim();
    return t.length > 9 ? t.slice(0, 9) + '…' : t;
  }

  function renderPeopleGraph() {
    const host = document.getElementById('peopleGraph');
    if (!host || typeof PEOPLE_GRAPH === 'undefined') return;
    const G = PEOPLE_GRAPH;
    const W = 1000, H = 680;
    const byId = {};
    G.nodes.forEach(n => { byId[n.id] = n; });

    const edgeHtml = G.edges.map((e, i) => {
      const a = byId[e.source], b = byId[e.target];
      if (!a || !b) return '';
      return `<line class="pg-edge pg-${esc(e.type)}" data-i="${i}" data-a="${esc(e.source)}" data-b="${esc(e.target)}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"><title>${esc(e.label)}</title></line>`;
    }).join('');
    const nodeHtml = G.nodes.map(n =>
      `<g class="pg-node" data-id="${esc(n.id)}" transform="translate(${n.x},${n.y})">
         <circle r="${n.size}" fill="${n.color}"></circle>
         <text x="${n.size + 4}" y="3.5">${esc(shortLabel(n.label))}</text>
         <title>${esc(n.label)} · ${esc(n.village)} · ${esc(n.role)}</title>
       </g>`).join('');

    const villageLegend = G.villages.map(v =>
      `<span class="pg-lg-item"><i style="background:${esc(v.color)}"></i>${esc(v.name)}</span>`).join('');

    host.innerHTML = `
      <div class="pg-head">
        <div class="pg-stats">
          <span>人物節點 · <b>${G.meta.nodes}</b></span>
          <span>關係連線 · <b>${G.meta.edges}</b></span>
          <span>親屬／異寫直接關係 · <b>${G.meta.directEdges}</b></span>
          <span>共同脈絡投影 · <b>${G.meta.contextEdges}</b></span>
          <span>配置法 · <b>${esc(G.meta.algorithm)}</b></span>
        </div>
        <div class="pg-controls">
          <label class="pg-check"><input type="checkbox" id="pgCtxToggle" checked> 顯示共同脈絡連線</label>
          <button class="pg-reset" id="pgReset" type="button">重置檢視</button>
        </div>
      </div>
      <div class="pg-legend">
        <div class="pg-lg-row"><span class="pg-lg-title">村落</span>${villageLegend}</div>
        <div class="pg-lg-row"><span class="pg-lg-title">連線</span>
          <span class="pg-lg-line kinship"></span>親屬
          <span class="pg-lg-line alias"></span>異寫／同名判定（僅孔伯＝孔吉祥）
          <span class="pg-lg-line context"></span>共同村落／報告／祭祀脈絡
        </div>
      </div>
      <div class="pg-canvas">
        <svg id="pgSvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="人物關係網絡 Force Atlas 2 圖">
          <g id="pgZoom">
            <g id="pgEdges">${edgeHtml}</g>
            <g id="pgNodes">${nodeHtml}</g>
          </g>
        </svg>
        <input id="pgSearch" class="pg-search" type="search" placeholder="搜尋人物…" aria-label="搜尋人物">
      </div>
      <div class="pg-info" id="pgInfo">點選任一人物節點，可查看其村落、身分、出處與所有連線關係；滾輪縮放、拖曳平移。</div>
      <p class="pg-note">${esc(G.meta.note)} ${esc(G.meta.source)}。本圖共收錄 ${G.meta.personTotal} 位人物，僅顯示有連線者；主題節點、調查人員姓名與資料集節點皆不顯示。Gephi 原始匯出檔依指示保留不改動。</p>`;

    window.__pgRendered = true;

    const svg = document.getElementById('pgSvg');
    const zoom = document.getElementById('pgZoom');
    const info = document.getElementById('pgInfo');
    let scale = 1, tx = 0, ty = 0;
    function apply() {
      zoom.setAttribute('transform', `translate(${tx.toFixed(2)},${ty.toFixed(2)}) scale(${scale.toFixed(3)})`);
    }
    function resetAll() {
      scale = 1; tx = 0; ty = 0; apply();
      svg.classList.remove('pg-focus');
      svg.querySelectorAll('.active,.dim,.match,.hot').forEach(el =>
        el.classList.remove('active', 'dim', 'match', 'hot'));
      info.innerHTML = '點選任一人物節點，可查看其村落、身分、出處與所有連線關係；滾輪縮放、拖曳平移。';
      const s = document.getElementById('pgSearch');
      if (s) s.value = '';
    }

    svg.addEventListener('wheel', e => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const mx = (e.clientX - r.left) / r.width * W;
      const my = (e.clientY - r.top) / r.height * H;
      const ns = Math.min(4, Math.max(0.55, scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      tx = mx - (mx - tx) * (ns / scale);
      ty = my - (my - ty) * (ns / scale);
      scale = ns;
      apply();
    }, { passive: false });

    let drag = null;
    svg.addEventListener('pointerdown', e => {
      if (e.target.closest('.pg-node')) return;
      drag = [e.clientX, e.clientY];
      svg.classList.add('pg-dragging');
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    });
    svg.addEventListener('pointermove', e => {
      if (!drag) return;
      const r = svg.getBoundingClientRect();
      tx += (e.clientX - drag[0]) / r.width * W;
      ty += (e.clientY - drag[1]) / r.height * H;
      drag = [e.clientX, e.clientY];
      apply();
    });
    svg.addEventListener('pointerup', () => { drag = null; svg.classList.remove('pg-dragging'); });
    svg.addEventListener('pointercancel', () => { drag = null; svg.classList.remove('pg-dragging'); });

    /* select a person */
    function selectNode(id) {
      const n = byId[id];
      if (!n) return;
      const linked = G.edges.map((e, i) => ({ e, i })).filter(x =>
        x.e.source === id || x.e.target === id);
      const neighbours = new Set([id]);
      linked.forEach(x => neighbours.add(x.e.source === id ? x.e.target : x.e.source));
      svg.classList.add('pg-focus');
      svg.querySelectorAll('.pg-node').forEach(g => {
        const on = neighbours.has(g.dataset.id);
        g.classList.toggle('active', g.dataset.id === id);
        g.classList.toggle('dim', !on);
      });
      svg.querySelectorAll('.pg-edge').forEach(l => {
        l.classList.toggle('hot', linked.some(x => String(x.i) === l.dataset.i));
        l.classList.toggle('dim', !linked.some(x => String(x.i) === l.dataset.i));
      });
      const rows = linked.map(x => {
        const otherId = x.e.source === id ? x.e.target : x.e.source;
        const other = byId[otherId];
        return `<div class="pg-rel-row"><span class="pg-rel-type pg-${esc(x.e.type)}">${esc(x.e.type === 'kinship' ? '親屬' : x.e.type === 'alias' ? '異寫' : '共同脈絡')}</span>
          <b>${esc(other ? other.label : otherId)}</b><span>${esc(x.e.label)}</span></div>`;
      }).join('');
      info.innerHTML = `<div class="pg-info-head"><b>${esc(n.label)}</b>
          <span>${esc(n.village)} · ${esc(n.role)}</span>
          <span class="pg-info-src">${esc(n.report)} ${esc(n.lines)}</span></div>
        <div class="pg-rel-list">${rows || '<div class="pg-rel-row">沒有連線關係</div>'}</div>`;
    }

    svg.querySelectorAll('.pg-node').forEach(g => {
      g.addEventListener('click', e => { e.stopPropagation(); selectNode(g.dataset.id); });
    });
    svg.addEventListener('click', e => {
      if (!e.target.closest('.pg-node')) resetAll();
    });

    /* context-edge toggle */
    const ctxToggle = document.getElementById('pgCtxToggle');
    if (ctxToggle) ctxToggle.addEventListener('change', () => {
      svg.classList.toggle('pg-hide-context', !ctxToggle.checked);
    });
    const reset = document.getElementById('pgReset');
    if (reset) reset.addEventListener('click', resetAll);

    /* simple name search */
    const search = document.getElementById('pgSearch');
    if (search) search.addEventListener('input', () => {
      const q = search.value.trim();
      if (!q) {
        svg.classList.remove('pg-searching');
        svg.querySelectorAll('.match,.dim').forEach(el => el.classList.remove('match', 'dim'));
        return;
      }
      svg.classList.add('pg-searching');
      svg.querySelectorAll('.pg-node').forEach(g => {
        const n = byId[g.dataset.id];
        const on = n && (n.label.includes(q) || n.village.includes(q) || n.role.includes(q));
        g.classList.toggle('match', !!on);
        g.classList.toggle('dim', !on);
      });
    });
  }

  /* ------------------------------------------------------------------ render */
  function renderPeoplePage() {
    if (typeof PEOPLE_DATA === 'undefined') return;
    const d = PEOPLE_DATA;

    /* 頁首 */
    if (d.meta) {
      text('peopleIntro', d.meta.intro);
      text('peopleStage', d.meta.stage);
      text('peopleStatusText', d.meta.status);
    }

    const reps = d.reports || [];
    const all = reps.flatMap(r => r.people || []);
    const count = k => all.filter(p => p.kind === k).length;
    const crossCount = (d.cross || []).reduce((n, g) => n + (g.items || []).length, 0);
    set('peopleSummary', [
      { label: '田野報告', value: reps.length + ' 份' },
      { label: '人物條目', value: all.length + ' 筆' },
      { label: '具名人物', value: count('named') + ' 位' },
      { label: '稱謂型人物', value: count('title') + ' 位' },
      { label: '調查隊／記錄者', value: count('team') + ' 位' },
      { label: '異寫判定', value: (d.aliases || []).length + ' 組' },
      { label: '跨村落證據', value: crossCount + ' 條 / ' + (d.cross || []).length + ' 類' }
    ].map(s => `<span>${esc(s.label)} · <b>${esc(s.value)}</b></span>`).join(''));

    /* 逐報告人物清單 */
    set('peopleReports', reps.map(r => {
      const rows = (r.people || []).map(p => `<tr class="ppl-${esc(p.kind || 'title')}">
        <td class="ppl-name">${esc(p.name)}</td>
        <td>${esc(p.age)}</td>
        <td>${esc(p.village)}</td>
        <td><span class="ppl-role${p.kind === 'team' ? ' team' : ''}${p.kind === 'named' ? ' named' : ''}">${esc(p.role)}</span></td>
        <td class="ppl-note">${esc(p.note)}</td>
        <td class="ppl-line">${esc(p.line)}</td>
      </tr>`).join('');
      const quotes = (r.quotes || []).map(q =>
        `<div><b>${esc(q.theme)}</b> ${esc(q.text)} <span class="ppl-qline">${esc(q.line)}</span></div>`).join('');
      return `<article class="ppl-report">
        <div class="ppl-report-head">
          <h3>${esc(r.code)}</h3>
          <span class="ppl-villages">${esc(r.title)} · ${esc(r.scope)}</span>
          <span class="ppl-count">${(r.people || []).length} 筆人物</span>
        </div>
        <div class="ppl-table-wrap"><table class="ppl-table">
          <thead><tr><th>姓名／稱謂</th><th>年齡</th><th>村落／原居地</th><th>身分</th><th>摘要</th><th>出處</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        ${quotes ? `<div class="ppl-quote">${quotes}</div>` : ''}
      </article>`;
    }).join(''));

    /* 調查隊與資料來源 */
    const fw = d.fieldwork || {};
    const fwTxt = (fw.txt || []).map(p =>
      `<div class="ppl-fw-row"><b>${esc(p.name)}</b><span>${esc(p.role)}</span><span class="ppl-line">${esc(p.source)}</span></div>`).join('');
    const fwPhoto = (fw.photo || []).map(p =>
      `<span class="ppl-fw-chip${p.alsoTxt ? ' both' : ''}">${esc(p.name)} <b>${esc(p.count)}</b>${p.alsoTxt ? '<i>文字＋相片</i>' : '<i>僅相片</i>'}</span>`).join('');
    set('peopleFieldwork', `<div class="ppl-fw-grid">
      <div class="ppl-fw-card"><h3>文字檔出現的調查隊</h3>${fwTxt}</div>
      <div class="ppl-fw-card"><h3>相片資料 ph 欄位的攝影者</h3><div class="ppl-fw-chips">${fwPhoto}</div></div>
    </div><div class="ppl-fw-note">${esc(fw.note || '')}</div>`);

    /* 主題分析 — 四主題與收錄矩陣（強／中／弱） */
    set('peopleThemes', (d.themes || []).map(t =>
      `<div class="ppl-theme">
        <h3>${esc(t.name)}</h3>
        <div class="ppl-coverage">${esc(t.coverage)}</div>
        <p>${esc(t.desc)}</p>
      </div>`).join(''));
    const codes = reps.map(r => r.code);
    /* 工作表原始六種用語收斂為三級收錄強度 */
    const strength = {
      '最詳': '強', '最完整': '強', '直接': '強',
      '有': '中',
      '間接': '弱', '弱': '弱'
    };
    const tier = { '強': 3, '中': 2, '弱': 1 };
    const matrixRows = (d.themes || []).map(t => {
      const map = {};
      (t.byReport || []).forEach(b => { map[b.code] = b; });
      const cells = codes.map(c => {
        const b = map[c];
        if (!b) return '<td class="ppl-mx-none">—</td>';
        const lv = strength[b.level] || '中';
        return `<td class="ppl-mx lv${tier[lv]}" title="原始分類：${esc(b.level)}｜${esc(b.text)}"><span>${lv}</span></td>`;
      }).join('');
      return `<tr><th>${esc(t.name)}</th>${cells}</tr>`;
    }).join('');
    set('peopleMatrix', `<div class="ppl-matrix-wrap"><table class="ppl-matrix">
      <thead><tr><th>主題 × 報告</th>${codes.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${matrixRows}</tbody>
    </table></div><p class="ppl-matrix-help">分類對照：<b>強</b>＝最詳／最完整／直接；<b>中</b>＝有；<b>弱</b>＝間接／弱。滑過儲存格可看原始分類用語與該報告的收錄摘記；「弱」代表未直接評論，但有人口外流、收地、工程或村史等相關記述。</p>`);

    /* 姓名異寫與同名判定 */
    set('peopleAliases', `<div class="ppl-alias-legend">
      <span class="tag-same">同一人</span><span class="tag-different">不同人</span>
      <span class="tag-conflict">標記衝突</span><span class="tag-pending">待確認</span>
    </div><div class="ppl-alias-table">
      ${(d.aliases || []).map(a => `<div class="ppl-alias-row ${esc(a.tag)}">
        <div class="ppl-alias-forms">${esc(a.forms)}</div>
        <div><span class="ppl-alias-tag ${esc(a.tag)}">${esc(a.verdict)}</span></div>
        <div class="ppl-alias-ev">${esc(a.evidence)}</div>
      </div>`).join('')}
    </div>`);

    /* 跨村落聯繫（分類） */
    set('peopleCross', (d.cross || []).map(g => `<section class="ppl-cross-group">
      <h3>${esc(g.type)} <span>${esc(g.count)}</span></h3>
      ${(g.items || []).map(it => `<div class="ppl-cross-row">
        <span class="ppl-cross-type">${esc(g.type)}</span>
        <span>${esc(it.text)}</span>
        <span class="ppl-cross-src">${esc(it.source)}</span>
      </div>`).join('')}
    </section>`).join(''));

    /* Gephi 建模建議（已產出檔案保持不改動） */
    const m = d.model || {};
    const nodeRows = (m.nodes || []).map(n => `<tr>
      <td class="ppl-name">${esc(n.type)}</td><td>${esc(n.label)}</td><td class="ppl-line">${esc(n.attrs)}</td>
    </tr>`).join('');
    const edgeRows = (m.edges || []).map(e => `<tr>
      <td class="ppl-name">${esc(e.type)}</td><td>${esc(e.label)}</td><td class="ppl-line">${esc(e.form)}</td>
    </tr>`).join('');
    const out = m.output || {};
    const outCard = out.files ? `<div class="ppl-output">
      <div class="ppl-output-head"><b>已產出檔案</b><span>${esc(out.counts || '')}</span></div>
      <div class="ppl-output-dir">${esc(out.dir || '')}</div>
      <div class="ppl-output-files">${(out.files || []).map(f =>
        `<div class="ppl-output-file"><code>${esc(f.name)}</code><span>${esc(f.desc)}</span></div>`).join('')}</div>
      <p class="ppl-output-hint">${esc(out.hint || '')}</p>
    </div>` : '';
    set('peopleModel', `
      ${outCard}
      <div class="ppl-model-callout"><b>結論</b> ${esc(m.conclusion || '')}</div>
      <h3 class="ppl-model-h">建議的三個跨村樞紐</h3>
      <div class="ppl-hubs">${(m.hubs || []).map(h =>
        `<div class="ppl-hub"><h4>${esc(h.name)}</h4><p>${esc(h.desc)}</p></div>`).join('')}</div>
      <h3 class="ppl-model-h">Node 類型與 label 用語</h3>
      <div class="ppl-table-wrap"><table class="ppl-table ppl-model-table">
        <thead><tr><th>type</th><th>label 用語</th><th>建議屬性</th></tr></thead><tbody>${nodeRows}</tbody>
      </table></div>
      <h3 class="ppl-model-h">Edge 類型與 label 用語</h3>
      <div class="ppl-table-wrap"><table class="ppl-table ppl-model-table">
        <thead><tr><th>type</th><th>label 用語</th><th>方向／形式</th></tr></thead><tbody>${edgeRows}</tbody>
      </table></div>
      <h3 class="ppl-model-h">建模提醒（避免網路失真）</h3>
      <ol class="ppl-cautions">${(m.cautions || []).map(c => `<li>${esc(c)}</li>`).join('')}</ol>`);

    text('peopleNote', d.note);

    /* 子分頁切換 */
    document.querySelectorAll('.people-subtab').forEach(btn => {
      btn.addEventListener('click', () => showPeopleView(btn.dataset.peopleView));
    });
    showPeopleView('analysis');
  }

  window.renderPeoplePage = renderPeoplePage;
  window.showPeopleView = showPeopleView;
})();
