// Componente reutilizable para explorar preguntas: vista por bloques y mapa de relaciones.
// Lo usan la página principal, la tier list y el ranking.
//
//   const ex = TL.explorer({ blocks, questions, onlyIds, annotate, onOpen });
//   ex.blocks()  → nodo con la jerarquía bloque → pregunta → relacionadas
//   ex.map()     → nodo con el diagrama radial y el panel de detalle
//
// annotate(q) puede devolver { badge: Node, detail: Node, prefix: '1', color: '#…', weight: 0..1 }.
// onOpen(id), si existe, añade una acción por pregunta (por ejemplo, colocarla en la tier list).
// scores: promesa o valor { round: { title }, participants, scores: [{ id, pos, score, votes }] } con la
// puntuación del ranking actual; activa en la vista por bloques las opciones de colorear y ordenar.
window.TL.explorer = (opts) => {
  const { el, icon } = window.TL;
  const NS = 'http://www.w3.org/2000/svg';
  const BLOCK_TONES = ['#7a2333', '#5f6f62', '#5d6b7e', '#a07a4a', '#7d6a86'];
  const annotate = opts.annotate || (() => ({}));
  const openLabel = opts.openLabel || 'Abrir';

  const only = opts.onlyIds ? new Set(opts.onlyIds) : null;
  const questions = opts.questions
    .filter((q) => !only || only.has(q.id))
    .map((q) => ({ ...q, related: (q.related || []).filter((r) => !only || only.has(r)) }));
  const byId = Object.fromEntries(questions.map((q) => [q.id, q]));
  const tone = {};
  opts.blocks.forEach((b, i) => { tone[b.id] = BLOCK_TONES[i % BLOCK_TONES.length]; });
  const blocks = opts.blocks.filter((b) => questions.some((q) => q.block === b.id));
  const blockName = Object.fromEntries(opts.blocks.map((b) => [b.id, b.name]));
  let selected = opts.selected || null;
  let root = null;

  // ---------- puntuación del ranking actual ----------
  const PREFS_KEY = 'cafeteria:blocksView';
  let prefs = { color: false, sort: false };
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch (_) { /* sin preferencias */ }
  let scoreState = opts.scores ? 'loading' : 'off'; // off | loading | none | ok
  let scoreData = null;
  let scoreById = {};
  let blocksWrap = null;
  if (opts.scores) {
    Promise.resolve(opts.scores).then((d) => {
      const list = (d && d.scores) || [];
      const voted = list.filter((s) => s.votes > 0);
      if (!voted.length) { scoreState = 'none'; } else {
        scoreState = 'ok';
        scoreData = d;
        const vals = voted.map((s) => s.score);
        const min = Math.min(...vals), max = Math.max(...vals);
        for (const s of list) scoreById[s.id] = { ...s, weight: s.votes ? (max > min ? (s.score - min) / (max - min) : 0.5) : null };
      }
    }).catch(() => { scoreState = 'none'; }).then(() => { if (blocksWrap) paintBlocks(); });
  }
  const LOW = [0xef, 0xdc, 0xdf], HIGH = [0x7a, 0x23, 0x33];
  const scoreColor = (w) => `rgb(${LOW.map((l, i) => Math.round(l + (HIGH[i] - l) * w)).join(',')})`;

  function scoreChip(q) {
    const s = scoreById[q.id];
    if (!s || opts.hideScoreChip || !(prefs.color || prefs.sort)) return null;
    if (!s.votes) return el('span', { class: 'score-chip none' }, 'Sin votos');
    const style = prefs.color ? { background: scoreColor(s.weight), color: s.weight > 0.5 ? '#fff' : 'var(--ink)', borderColor: 'transparent' } : null;
    return el('span', { class: 'score-chip', style, title: `Posición ${s.pos} en el ranking · ${s.votes} votos` }, `${s.pos}º · ${s.score.toFixed(2)}`);
  }

  function scoreBar() {
    if (scoreState === 'off') return null;
    const usable = scoreState === 'ok';
    const sw = (key, label) => el('label', { class: 'switch' + (usable ? '' : ' disabled') },
      el('input', { type: 'checkbox', checked: usable && prefs[key], disabled: !usable, onchange: (e) => {
        prefs[key] = e.target.checked;
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) { /* privado */ }
        paintBlocks();
      } }),
      el('span', { class: 'track', 'aria-hidden': 'true' }), label);
    const note = scoreState === 'loading' ? 'Cargando el ranking…'
      : scoreState === 'none' ? 'Aún no hay ranking con votos para usar aquí.'
        : `Según el ranking de «${window.TL.cleanTitle(scoreData.round.title)}» · ${scoreData.participants} ${scoreData.participants === 1 ? 'persona' : 'personas'}`;
    return el('div', { class: 'score-bar' }, sw('color', 'Colorear por puntuación'), sw('sort', 'Ordenar por puntuación'),
      el('span', { class: 'muted small score-note' }, note),
      usable && prefs.color ? el('span', { class: 'score-scale small muted', 'aria-hidden': 'true' }, 'menos', el('i'), 'más') : null);
  }

  function sortedForBlocks(qs) {
    if (!(scoreState === 'ok' && prefs.sort)) return qs;
    const key = (q) => (scoreById[q.id] && scoreById[q.id].votes ? scoreById[q.id].pos : Infinity);
    return [...qs].sort((a, b) => key(a) - key(b));
  }

  function rowStyle(q) {
    const s = scoreById[q.id];
    if (!(scoreState === 'ok' && prefs.color) || !s || !s.votes) return null;
    return { boxShadow: `inset 3px 0 0 ${scoreColor(s.weight)}` };
  }

  function paintBlocks() {
    const y = window.scrollY;
    blocksWrap.replaceChildren(scoreBar() || '', buildTree());
    if (blocksWrap.isConnected) window.scrollTo(0, y);
  }

  function svg(tag, attrs, ...children) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) n.setAttribute(k, v);
    for (const c of children) if (c) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  }

  // ---------- vista por bloques ----------
  function focusRow(id) {
    const row = root && root.querySelector(`[data-qrow="${CSS.escape(id)}"]`);
    if (!row) return;
    const det = row.closest('details');
    if (det) det.open = true;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
  }

  function renderBlocks() {
    blocksWrap = el('div', { class: 'blocks-view' });
    paintBlocks();
    root = blocksWrap;
    return blocksWrap;
  }

  function buildTree() {
    return el('div', { class: 'qtree' }, blocks.map((b) => {
      const qs = sortedForBlocks(questions.filter((q) => q.block === b.id));
      const top = qs.filter((q) => q.top10).length;
      return el('details', { class: 'qgroup', open: true },
        el('summary', {},
          el('i', { class: 'swatch', style: { background: tone[b.id] } }),
          el('span', { class: 'qgroup-label' },
            el('span', { class: 'qgroup-name' }, b.name),
            el('span', { class: 'muted small' }, `${qs.length} ${qs.length === 1 ? 'pregunta' : 'preguntas'}${top && !opts.hideTop10 ? ` · ${top} en el Top 10` : ''}`))),
        el('ol', { class: 'qlist' }, qs.map((q) => {
          const a = annotate(q) || {};
          return el('li', { class: 'qrow', 'data-qrow': q.id, id: opts.idPrefix ? `${opts.idPrefix}${q.id}` : null, style: rowStyle(q) },
            el('span', { class: 'qid' }, q.id),
            el('div', { class: 'qbody' },
              el('div', { class: 'qhead' },
                el('span', { class: 'qtitle' }, q.title),
                q.top10 && !opts.hideTop10 ? el('span', { class: 'tag' }, 'Top 10') : null,
                a.badge || null,
                scoreChip(q),
                opts.onOpen ? el('button', { class: 'btn small ghost qopen', type: 'button', onclick: () => opts.onOpen(q.id) }, openLabel) : null),
              el('p', { class: 'qtext' }, q.text),
              a.detail || null,
              q.related.length ? el('div', { class: 'qrel' },
                el('span', { class: 'muted small' }, 'Relacionada con'),
                q.related.map((id) => el('button', { class: 'chip', type: 'button', title: byId[id].text, onclick: () => focusRow(id) },
                  el('i', { style: { background: tone[byId[id].block] } }), byId[id].title))) : null));
        })));
    }));
  }

  // ---------- mapa de relaciones ----------
  function renderMap() {
    const n = questions.length;
    const size = 760, c = size / 2;
    const R = n <= 16 ? 150 : 172;
    const GAP = n <= 16 ? 0.6 : 1.5;
    const order = blocks.flatMap((b) => questions.filter((q) => q.block === b.id));
    const slots = order.length + GAP * blocks.length;
    const pos = {};
    const arcs = {};
    let slot = GAP / 2;
    let prev = order[0] && order[0].block;
    for (const q of order) {
      if (q.block !== prev) { slot += GAP; prev = q.block; }
      const a = -Math.PI / 2 + (2 * Math.PI * slot) / slots;
      pos[q.id] = { a, x: c + R * Math.cos(a), y: c + R * Math.sin(a) };
      (arcs[q.block] = arcs[q.block] || []).push(a);
      slot += 1;
    }

    const edgeLayer = svg('g', { class: 'edges' });
    let edgeCount = 0;
    for (const q of questions) for (const r of q.related) if (q.id < r) {
      const p = pos[q.id], s = pos[r];
      const mx = c + ((p.x + s.x) / 2 - c) * 0.2, my = c + ((p.y + s.y) / 2 - c) * 0.2;
      edgeLayer.append(svg('path', { d: `M${p.x.toFixed(1)},${p.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${s.x.toFixed(1)},${s.y.toFixed(1)}`, 'data-a': q.id, 'data-b': r }));
      edgeCount++;
    }

    const arcLayer = svg('g', { class: 'arcs' });
    for (const b of blocks) {
      const as = arcs[b.id];
      const half = Math.PI / slots;
      const a0 = as[0] - half, a1 = as[as.length - 1] + half, r = R - 10;
      arcLayer.append(svg('path', {
        d: `M${c + r * Math.cos(a0)},${c + r * Math.sin(a0)} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${c + r * Math.cos(a1)},${c + r * Math.sin(a1)}`,
        stroke: tone[b.id],
      }, svg('title', {}, b.name)));
    }

    const nodeLayer = svg('g', { class: 'nodes' });
    for (const q of order) {
      const { a, x, y } = pos[q.id];
      const an = annotate(q) || {};
      const deg = (a * 180) / Math.PI;
      const left = Math.cos(a) < 0;
      const raw = (an.prefix ? `${an.prefix} · ` : '') + q.title;
      const label = raw.length > 32 ? raw.slice(0, 31) + '…' : raw;
      const lx = c + (R + 14) * Math.cos(a), ly = c + (R + 14) * Math.sin(a);
      const filled = an.color || (q.top10 && !opts.hideTop10 ? tone[q.block] : null);
      const radius = an.weight !== undefined && an.weight !== null ? 3 + 5 * an.weight : (filled ? 4.5 : 3.5);
      const g = svg('g', { class: 'node', 'data-id': q.id, tabindex: '0', role: 'button', 'aria-label': `${q.title}: ${q.text}` },
        svg('title', {}, `${q.title}\n${q.text}`),
        svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: radius.toFixed(1), fill: filled || 'var(--surface)', stroke: an.color ? 'var(--ink-2)' : tone[q.block], 'stroke-width': an.color ? 1 : 1.5 }),
        svg('text', { x: lx.toFixed(1), y: ly.toFixed(1), transform: `rotate(${left ? deg + 180 : deg} ${lx.toFixed(1)} ${ly.toFixed(1)})`, 'text-anchor': left ? 'end' : 'start', 'dominant-baseline': 'central' }, label));
      g.addEventListener('mouseenter', () => highlight(q.id));
      g.addEventListener('mouseleave', () => highlight(selected));
      g.addEventListener('click', () => select(q.id));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(q.id); } });
      nodeLayer.append(g);
    }

    const chart = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'relmap', role: 'img', 'aria-label': 'Mapa de relaciones entre preguntas, agrupadas por bloque' }, edgeLayer, arcLayer, nodeLayer);
    chart.addEventListener('click', (e) => { if (e.target === chart) select(null); });

    const legend = el('div', { class: 'legend map-legend' },
      blocks.map((b) => el('span', {}, el('i', { style: { background: tone[b.id] } }), b.name)),
      opts.mapLegend || [
        el('span', {}, el('i', { class: 'dot-solid' }), 'Top 10'),
        el('span', {}, el('i', { class: 'dot-hollow' }), 'Resto')]);
    const detail = el('aside', { class: 'reldetail', 'aria-live': 'polite' });
    root = el('div', { class: 'explorer-map' }, legend, el('div', { class: 'relwrap' }, el('div', { class: 'relchart' }, chart), detail));
    root.__edges = edgeCount;
    renderDetail();
    highlight(selected);
    return root;
  }

  function highlight(id) {
    const chart = root && root.querySelector('.relmap');
    if (!chart) return;
    const rel = id && byId[id] ? new Set([id, ...byId[id].related]) : null;
    chart.classList.toggle('focused', Boolean(rel));
    for (const p of chart.querySelectorAll('.edges path')) p.classList.toggle('on', Boolean(rel) && (p.dataset.a === id || p.dataset.b === id));
    for (const nd of chart.querySelectorAll('.node')) {
      nd.classList.toggle('on', Boolean(rel) && rel.has(nd.dataset.id));
      nd.classList.toggle('current', nd.dataset.id === id);
    }
  }

  function select(id) {
    selected = id;
    if (opts.onSelect) opts.onSelect(id);
    highlight(id);
    renderDetail();
  }

  function renderDetail() {
    const box = root && root.querySelector('.reldetail');
    if (!box) return;
    if (!selected || !byId[selected]) {
      window.TL.mount(box,
        el('div', { class: 'eyebrow' }, 'Cómo leerlo'),
        el('p', { class: 'small', style: { color: 'var(--ink-2)' } },
          opts.mapHint || `Cada punto es una pregunta, agrupada por bloque alrededor del círculo. Las ${root.__edges} líneas unen preguntas que tratan el mismo dilema desde ángulos distintos.`),
        el('p', { class: 'small muted' }, 'Pasa el ratón por una pregunta para ver sus relaciones, o púlsala para fijarla.'));
      return;
    }
    const q = byId[selected];
    const a = annotate(q) || {};
    window.TL.mount(box,
      el('div', { class: 'eyebrow' }, blockName[q.block]),
      el('h3', {}, q.title),
      q.top10 && !opts.hideTop10 ? el('span', { class: 'tag', style: { display: 'inline-block', marginBottom: '8px' } }, 'Top 10') : null,
      a.badge ? el('div', { style: { marginBottom: '8px' } }, a.badge) : null,
      el('p', { class: 'small', style: { color: 'var(--ink-2)' } }, q.text),
      a.detail || null,
      opts.onOpen ? el('button', { class: 'btn small', type: 'button', style: { marginTop: '8px' }, onclick: () => opts.onOpen(q.id) }, openLabel) : null,
      q.related.length
        ? [el('div', { class: 'small', style: { fontWeight: 500, margin: '16px 0 8px' } }, `Relacionada con (${q.related.length})`),
          el('ul', { class: 'rellist' }, q.related.map((id) => el('li', {},
            el('button', { type: 'button', onclick: () => select(id) },
              el('i', { style: { background: tone[byId[id].block] } }), el('span', {}, byId[id].title)))))]
        : el('p', { class: 'small muted', style: { marginTop: '16px' } }, 'Sin relaciones con otras preguntas de esta lista.'),
      el('button', { class: 'btn ghost small', type: 'button', style: { marginTop: '16px' }, onclick: () => select(null) }, icon('x'), 'Quitar selección'));
  }

  return { blocks: renderBlocks, map: renderMap, select, count: questions.length };
};
