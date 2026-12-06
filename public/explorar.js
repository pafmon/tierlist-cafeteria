// Página principal: explorar el banco de preguntas por bloques o como mapa de relaciones.
(() => {
  const { api, el, icon } = window.TL;
  const view = document.getElementById('explore-view');
  const tabsBox = document.getElementById('explore-tabs');
  const summary = document.getElementById('explore-summary');
  const NS = 'http://www.w3.org/2000/svg';

  // Un tono sobrio por bloque (se usa en el mapa y en las marcas de la vista por bloques).
  const BLOCK_TONES = ['#7a2333', '#5f6f62', '#5d6b7e', '#a07a4a', '#7d6a86'];

  let data = null;
  let byId = {};
  let blockOf = {};
  let tone = {};
  let tab = 'blocks';
  let selected = null;

  function svg(tag, attrs, ...children) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) n.setAttribute(k, v);
    for (const c of children) if (c) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  }

  function renderTabs() {
    const btn = (id, label) => el('button', {
      class: 'btn' + (tab === id ? ' active' : ''), role: 'tab', 'aria-selected': String(tab === id),
      onclick: () => { tab = id; render(); },
    }, label);
    tabsBox.replaceChildren(btn('blocks', 'Por bloques'), btn('map', 'Mapa de relaciones'));
  }

  // ---------- vista por bloques ----------
  function relatedChips(q) {
    if (!q.related.length) return null;
    return el('div', { class: 'qrel' },
      el('span', { class: 'muted small' }, 'Relacionada con'),
      q.related.map((id) => el('button', {
        class: 'chip', type: 'button', title: byId[id].text,
        onclick: () => focusRow(id),
      }, el('i', { style: { background: tone[byId[id].block] } }), byId[id].title)));
  }

  function focusRow(id) {
    const row = document.getElementById(`q-${id}`);
    if (!row) return;
    const det = row.closest('details');
    if (det) det.open = true;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
  }

  function renderBlocks() {
    return el('div', { class: 'qtree' }, data.blocks.map((b) => {
      const qs = data.questions.filter((q) => q.block === b.id);
      const top = qs.filter((q) => q.top10).length;
      return el('details', { class: 'qgroup', open: true },
        el('summary', {},
          el('i', { class: 'swatch', style: { background: tone[b.id] } }),
          el('span', { class: 'qgroup-label' },
            el('span', { class: 'qgroup-name' }, b.name),
            el('span', { class: 'muted small' }, `${qs.length} preguntas${top ? ` · ${top} en el Top 10` : ''}`))),
        el('ol', { class: 'qlist' }, qs.map((q) => el('li', { class: 'qrow', id: `q-${q.id}` },
          el('span', { class: 'qid' }, q.id),
          el('div', { class: 'qbody' },
            el('div', { class: 'qhead' },
              el('span', { class: 'qtitle' }, q.title),
              q.top10 ? el('span', { class: 'tag' }, 'Top 10') : null),
            el('p', { class: 'qtext' }, q.text),
            relatedChips(q))))));
    }));
  }

  // ---------- mapa de relaciones (diagrama radial) ----------
  function renderMap() {
    const size = 700, c = size / 2, R = 172, GAP = 1.5;
    const order = data.blocks.flatMap((b) => data.questions.filter((q) => q.block === b.id));
    const slots = order.length + GAP * data.blocks.length;
    const pos = {};
    let slot = GAP / 2;
    let prevBlock = order[0] && order[0].block;
    const arcs = {};
    for (const q of order) {
      if (q.block !== prevBlock) { slot += GAP; prevBlock = q.block; }
      const a = -Math.PI / 2 + (2 * Math.PI * slot) / slots;
      pos[q.id] = { a, x: c + R * Math.cos(a), y: c + R * Math.sin(a) };
      (arcs[q.block] = arcs[q.block] || []).push(a);
      slot += 1;
    }

    const edges = [];
    for (const q of data.questions) for (const r of q.related) if (q.id < r) edges.push([q.id, r]);

    const edgeLayer = svg('g', { class: 'edges' });
    for (const [a, b] of edges) {
      const p = pos[a], s = pos[b];
      const mx = c + ((p.x + s.x) / 2 - c) * 0.2, my = c + ((p.y + s.y) / 2 - c) * 0.2;
      edgeLayer.append(svg('path', { d: `M${p.x.toFixed(1)},${p.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${s.x.toFixed(1)},${s.y.toFixed(1)}`, 'data-a': a, 'data-b': b }));
    }

    const arcLayer = svg('g', { class: 'arcs' });
    for (const b of data.blocks) {
      const as = arcs[b.id];
      if (!as) continue;
      const half = Math.PI / slots;
      const a0 = as[0] - half, a1 = as[as.length - 1] + half, r = R - 10;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      arcLayer.append(svg('path', {
        d: `M${c + r * Math.cos(a0)},${c + r * Math.sin(a0)} A${r},${r} 0 ${large} 1 ${c + r * Math.cos(a1)},${c + r * Math.sin(a1)}`,
        stroke: tone[b.id],
      }, svg('title', {}, b.name)));
    }

    const nodeLayer = svg('g', { class: 'nodes' });
    for (const q of order) {
      const { a, x, y } = pos[q.id];
      const deg = (a * 180) / Math.PI;
      const left = Math.cos(a) < 0;
      const label = q.title.length > 30 ? q.title.slice(0, 29) + '…' : q.title;
      const g = svg('g', { class: 'node', 'data-id': q.id, tabindex: '0', role: 'button', 'aria-label': `${q.title}: ${q.text}` },
        svg('title', {}, `${q.title}\n${q.text}`),
        svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: q.top10 ? 4.5 : 3.5, fill: q.top10 ? tone[q.block] : 'var(--surface)', stroke: tone[q.block], 'stroke-width': 1.5 }),
        svg('text', {
          x: (c + (R + 12) * Math.cos(a)).toFixed(1), y: (c + (R + 12) * Math.sin(a)).toFixed(1),
          transform: `rotate(${left ? deg + 180 : deg} ${(c + (R + 12) * Math.cos(a)).toFixed(1)} ${(c + (R + 12) * Math.sin(a)).toFixed(1)})`,
          'text-anchor': left ? 'end' : 'start', 'dominant-baseline': 'central',
        }, label));
      g.addEventListener('mouseenter', () => highlight(q.id));
      g.addEventListener('mouseleave', () => highlight(selected));
      g.addEventListener('click', () => select(q.id));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(q.id); } });
      nodeLayer.append(g);
    }

    const chart = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'relmap', role: 'img', 'aria-label': 'Mapa de relaciones entre preguntas, agrupadas por bloque' },
      edgeLayer, arcLayer, nodeLayer);
    chart.addEventListener('click', (e) => { if (e.target === chart) select(null); });

    const legend = el('div', { class: 'legend map-legend' },
      data.blocks.map((b) => el('span', {}, el('i', { style: { background: tone[b.id] } }), b.name)),
      el('span', {}, el('i', { class: 'dot-solid' }), 'Top 10'),
      el('span', {}, el('i', { class: 'dot-hollow' }), 'Resto'));

    const detail = el('aside', { class: 'reldetail', id: 'reldetail', 'aria-live': 'polite' });
    const wrapEl = el('div', { class: 'relwrap' }, el('div', { class: 'relchart' }, chart), detail);
    setTimeout(() => { renderDetail(); highlight(selected); }, 0);
    return el('div', {}, legend, wrapEl);
  }

  function highlight(id) {
    const chart = document.querySelector('.relmap');
    if (!chart) return;
    const rel = id ? new Set([id, ...byId[id].related]) : null;
    chart.classList.toggle('focused', Boolean(id));
    for (const p of chart.querySelectorAll('.edges path')) {
      p.classList.toggle('on', Boolean(id) && (p.dataset.a === id || p.dataset.b === id));
    }
    for (const n of chart.querySelectorAll('.node')) {
      n.classList.toggle('on', Boolean(rel) && rel.has(n.dataset.id));
      n.classList.toggle('current', n.dataset.id === id);
    }
  }

  function select(id) {
    selected = id;
    highlight(id);
    renderDetail();
  }

  function renderDetail() {
    const box = document.getElementById('reldetail');
    if (!box) return;
    if (!selected) {
      const edges = data.questions.reduce((n, q) => n + q.related.length, 0) / 2;
      box.replaceChildren(
        el('div', { class: 'eyebrow' }, 'Cómo leerlo'),
        el('p', { class: 'small', style: { color: 'var(--ink-2)' } },
          `Cada punto es una pregunta, agrupada por bloque alrededor del círculo. Las ${edges} líneas unen preguntas que tratan el mismo dilema desde ángulos distintos.`),
        el('p', { class: 'small muted' }, 'Pasa el ratón por una pregunta para ver sus relaciones, o púlsala para fijarla.'));
      return;
    }
    const q = byId[selected];
    window.TL.mount(box,
      el('div', { class: 'eyebrow' }, blockOf[q.block]),
      el('h3', {}, q.title),
      q.top10 ? el('span', { class: 'tag', style: { display: 'inline-block', marginBottom: '8px' } }, 'Top 10') : null,
      el('p', { class: 'small', style: { color: 'var(--ink-2)' } }, q.text),
      el('div', { class: 'small', style: { fontWeight: 500, margin: '16px 0 8px' } }, `Relacionada con (${q.related.length})`),
      el('ul', { class: 'rellist' }, q.related.map((id) => el('li', {},
        el('button', { type: 'button', onclick: () => select(id) },
          el('i', { style: { background: tone[byId[id].block] } }),
          el('span', {}, byId[id].title))))),
      el('button', { class: 'btn ghost small', style: { marginTop: '16px' }, onclick: () => select(null) }, icon('x'), 'Quitar selección'));
  }

  function render() {
    renderTabs();
    view.replaceChildren(tab === 'blocks' ? renderBlocks() : renderMap());
  }

  api('/api/questions').then((d) => {
    data = d;
    byId = Object.fromEntries(d.questions.map((q) => [q.id, q]));
    blockOf = Object.fromEntries(d.blocks.map((b) => [b.id, b.name]));
    d.blocks.forEach((b, i) => { tone[b.id] = BLOCK_TONES[i % BLOCK_TONES.length]; });
    const top = d.questions.filter((q) => q.top10).length;
    summary.textContent = `${d.questions.length} preguntas en ${d.blocks.length} bloques · ${top} en el Top 10`;
    render();
  }).catch((err) => window.TL.showError(view, err.status === 404
    ? 'El servidor no tiene la lista de preguntas. Si acabas de actualizar la aplicación, reinicia el servidor.'
    : err.message));
})();
