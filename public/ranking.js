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
        el('div', {}, el('div', { class: 'brand' }, 'CafeterIA · Ranking'), el('h1', {}, cleanTitle(data.round.title))),
        el('div', { class: 'row controls' },
          el('button', { class: 'btn', onclick: () => load() }, icon('refresh'), 'Actualizar'),
          el('button', { class: 'btn', onclick: toggleProjector }, icon('presentation'), 'Modo proyector'))),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('b', {}, data.participants), el('span', { class: 'muted small' }, 'personas han votado')),
        data.invited ? el('div', { class: 'stat' }, el('b', {}, `${data.submitted}/${data.invited}`), el('span', { class: 'muted small' }, 'listas enviadas')) : null,
        el('div', { class: 'stat' }, el('b', {}, data.round.status === 'open' ? 'Abierta' : 'Cerrada'), el('span', { class: 'muted small' }, 'estado de la ronda'))),
      isProjector && tab === 'interesting' && block === 'all' ? podium(rows) : null,
      el('div', { class: 'toolbar' },
        el('div', { class: 'tabs', role: 'tablist' }, tabBtn('interesting', 'Más interesantes'), tabBtn('polarizing', 'Más polarizadoras')),
        el('div', { class: 'row' },
          el('div', { class: 'legend', style: { margin: 0 } }, data.tiers.map((t) => el('span', {}, el('i', { style: { background: tierColor(t) } }), t))),
          blockSel)),
      list,
      empty,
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
})();
