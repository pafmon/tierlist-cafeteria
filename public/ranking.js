(() => {
  const { api, el, tierColor, icon, cleanTitle } = window.TL;
  const slug = decodeURIComponent(location.pathname.split('/').pop());
  const params = new URLSearchParams(location.search);
  const token = params.get('token') || '';
  const app = document.getElementById('app');

  let data = null;
  let tab = 'interesting';
  let block = 'all';
  let refreshTimer = null;
  let view = 'list';
  let bank = null;
  let selectedQ = null;

  function explorerFor(rows) {
    const scoreOf = (r) => (tab === 'interesting' ? r.score : r.polarization);
    const vals = rows.map(scoreOf);
    const min = Math.min(...vals), max = Math.max(...vals);
    const byId = Object.fromEntries(rows.map((r, i) => [r.id, { r, pos: i + 1 }]));
    const unit = tab === 'interesting' ? 'puntos' : 'desviación';
    return window.TL.explorer({
      blocks: bank.blocks,
      questions: bank.questions,
      onlyIds: rows.map((r) => r.id),
      hideTop10: true,
      hideScoreChip: true,
      scores: {
        round: data.round, participants: data.participants,
        scores: data.interesting.map((r, i) => ({ id: r.id, pos: i + 1, score: r.score, votes: r.votes })),
      },
      selected: selectedQ,
      onSelect: (id) => { selectedQ = id; },
      annotate: (q) => {
        const x = byId[q.id];
        if (!x) return {};
        return {
          prefix: String(x.pos),
          weight: max > min ? (scoreOf(x.r) - min) / (max - min) : 0.5,
          color: 'var(--accent)',
          badge: el('span', { class: 'rank-badge' }, el('b', {}, `${x.pos}º`), ` · ${scoreOf(x.r).toFixed(2)} ${unit}`),
          detail: el('div', { class: 'rank-detail' }, distBar(x.r),
            el('div', { class: 'muted small' }, `${x.r.votes} ${x.r.votes === 1 ? 'voto' : 'votos'} · ${x.r.pctTop}% en ${data.tiers.slice(0, 2).join('/')}`)),
        };
      },
      mapLegend: [el('span', {}, el('i', { class: 'dot-solid', style: { background: 'var(--accent)' } }), tab === 'interesting' ? 'Tamaño según la puntuación' : 'Tamaño según la polarización')],
      mapHint: `Cada punto es una pregunta del ranking, agrupada por bloque. Cuanto más grande, más ${tab === 'interesting' ? 'interesa' : 'divide'}. El número es su posición y las líneas unen preguntas relacionadas.`,
    });
  }

  function viewSwitch() {
    if (!bank) return null;
    const btn = (id, label) => el('button', { class: 'btn' + (view === id ? ' active' : ''), role: 'tab', onclick: () => { view = id; render(); } }, label);
    return el('div', { class: 'view-switch' },
      el('div', { class: 'tabs', role: 'tablist' }, btn('list', 'Lista'), btn('blocks', 'Por bloques'), btn('map', 'Mapa de relaciones')));
  }

  async function load() {
    const q = token ? `?token=${encodeURIComponent(token)}` : '';
    data = await api(`/api/rounds/${encodeURIComponent(slug)}/ranking${q}`, { admin: true });
    render();
  }

  function distBar(r) {
    const n = r.votes || 1;
    return el('div', { class: 'distbar', title: data.tiers.map((t) => `${t}: ${r.distribution[t]}`).join(' · ') },
      data.tiers.map((t) => el('span', { style: { width: `${(100 * r.distribution[t]) / n}%`, background: tierColor(t) } })));
  }

  function podium(rows) {
    const [a, b, c] = rows;
    const step = (r, cls, place) => r ? el('div', { class: `step ${cls}` },
      el('div', { class: 'place' }, place),
      el('div', { class: 'title' }, r.title),
      el('div', { class: 'muted' }, `${r.score.toFixed(2)} pts · ${r.pctTop}% en ${data.tiers.slice(0, 2).join('/')}`)) : el('div');
    return el('div', { class: 'podium' }, step(b, 'p2', '2'), step(a, 'p1', '1'), step(c, 'p3', '3'));
  }

  function render() {
    const blocks = data.blocks;
    let rows = tab === 'interesting' ? data.interesting : data.polarizing;
    if (block !== 'all') rows = rows.filter((r) => r.block === block);

    const tabBtn = (id, label) => el('button', { class: 'btn' + (tab === id ? ' active' : ''), onclick: () => { tab = id; render(); } }, label);
    const blockName = Object.fromEntries(blocks.map((b) => [b.id, b.name]));
    const blockSel = el('select', { 'aria-label': 'Filtrar por bloque', onchange: (e) => { block = e.target.value; render(); } },
      el('option', { value: 'all' }, 'Todos los bloques'),
      blocks.map((b) => el('option', { value: b.id, selected: block === b.id }, b.name)));

    const list = el('ol', { class: 'rank-list' },
      rows.map((r, i) => el('li', { class: 'rank-item', onclick: (e) => e.currentTarget.classList.toggle('open') },
        el('div', { class: 'pos' }, i + 1),
        el('div', {},
          el('div', { class: 'title' }, r.title),
          el('div', { class: 'block' }, blockName[r.block] || ''),
          el('div', { class: 'full' }, r.text)),
        el('div', { class: 'bar-col' }, distBar(r), el('div', { class: 'muted small' }, `${r.votes} ${r.votes === 1 ? "voto" : "votos"} · ${r.pctTop}% en ${data.tiers.slice(0, 2).join('/')}`)),
        el('div', { class: 'score' },
          tab === 'interesting'
            ? [el('b', {}, r.score.toFixed(2)), el('span', { class: 'muted small' }, 'puntos')]
            : [el('b', {}, r.polarization.toFixed(2)), el('span', { class: 'muted small' }, 'desviación')]))));

    const empty = rows.length ? null : el('p', { class: 'muted' },
      tab === 'polarizing' ? `Aún no hay preguntas con al menos ${data.minVotesPolarizing} votos.` : 'Aún no hay votos.');

    const isProjector = document.body.classList.contains('projector');
    window.TL.mount(app, 
      el('header', { class: 'top' },
        el('div', {}, window.TL.brandLink('Ranking'), el('h1', {}, cleanTitle(data.round.title))),
        el('div', { class: 'row controls' },
          el('span', { class: 'with-help' }, el('button', { class: 'btn', onclick: () => load() }, icon('refresh'), 'Actualizar'),
            window.TL.help('Vuelve a cargar los votos. En el modo proyector se actualiza solo cada 20 segundos.')),
          el('span', { class: 'with-help' }, el('button', { class: 'btn', onclick: toggleProjector }, icon('presentation'), 'Modo proyector'),
            window.TL.help('Pantalla completa con fondo oscuro y podio de las tres preguntas más votadas, pensada para proyectar en la sesión. Sal con Esc.')))),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('b', {}, data.participants), el('span', { class: 'muted small' }, 'personas han votado')),
        data.invited ? el('div', { class: 'stat' }, el('b', {}, `${data.submitted}/${data.invited}`), el('span', { class: 'muted small' }, 'listas enviadas')) : null,
        el('div', { class: 'stat' }, el('b', {}, data.round.status === 'open' ? 'Abierta' : 'Cerrada'), el('span', { class: 'muted small' }, 'estado del ranking'))),
      isProjector && tab === 'interesting' && block === 'all' ? podium(rows) : null,
      viewSwitch(),
      el('div', { class: 'toolbar' },
        el('span', { class: 'with-help' },
          el('div', { class: 'tabs', role: 'tablist' }, tabBtn('interesting', 'Más interesantes'), tabBtn('polarizing', 'Más polarizadoras')),
          window.TL.help('"Más interesantes" ordena por puntuación media (S=5 … D=1). "Más polarizadoras" ordena por lo dividida que está la gente sobre cada pregunta.')),
        el('div', { class: 'row' },
          el('div', { class: 'legend', style: { margin: 0 } }, data.tiers.map((t) => el('span', {}, el('i', { style: { background: tierColor(t) } }), t))),
          blockSel)),
      view === 'list' || !bank || !rows.length ? [list, empty] : (view === 'blocks' ? explorerFor(rows).blocks() : explorerFor(rows).map()),
      el('p', { class: 'exit-hint muted small' }, 'Pulsa Esc para salir del modo proyector. Se actualiza solo cada 20 segundos.'),
      el('p', { class: 'muted small footnote' },
        tab === 'interesting'
          ? `Puntuación: ${data.tiers.map((t, i) => `${t}=${data.tiers.length - i}`).join(', ')}; media suavizada hacia la media global (${data.globalMean}) con peso ${data.smoothing}, para que una pregunta con pocos votos no se dispare. Las preguntas sin clasificar no cuentan.`
          : `Polarización: desviación típica de las puntuaciones. Cuanto más alta, más dividida está la comunidad. Solo preguntas con ${data.minVotesPolarizing} votos o más.`)
    );
  }

  function toggleProjector() {
    document.body.classList.toggle('projector');
    if (document.body.classList.contains('projector')) {
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      refreshTimer = setInterval(() => load().catch(() => {}), 20000);
    } else {
      clearInterval(refreshTimer);
    }
    render();
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('projector')) toggleProjector();
  });

  load().catch((err) => window.TL.showError(app, err.message));
  api('/api/questions').then((b) => { bank = b; if (data) render(); }).catch(() => {});
})();
