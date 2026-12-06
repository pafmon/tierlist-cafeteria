(() => {
  const { api, el, tierColor } = window.TL;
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
    const step = (r, cls, medal) => r ? el('div', { class: `step ${cls}` },
      el('div', { style: { fontSize: '2rem' } }, medal),
      el('div', { class: 'icon' }, r.icon),
      el('div', { class: 'title' }, r.title),
      el('div', { class: 'muted' }, `${r.score.toFixed(2)} pts · ${r.pctTop}% en ${data.tiers.slice(0, 2).join('/')}`)) : el('div');
    return el('div', { class: 'podium' }, step(b, 'p2', '🥈'), step(a, 'p1', '🥇'), step(c, 'p3', '🥉'));
  }

  function render() {
    const blocks = data.blocks;
    let rows = tab === 'interesting' ? data.interesting : data.polarizing;
    if (block !== 'all') rows = rows.filter((r) => r.block === block);

    const tabBtn = (id, label) => el('button', { class: 'btn' + (tab === id ? ' active' : ''), onclick: () => { tab = id; render(); } }, label);
    const blockSel = el('select', { style: { width: 'auto' }, onchange: (e) => { block = e.target.value; render(); } },
      el('option', { value: 'all' }, 'Todos los bloques'),
      blocks.map((b) => el('option', { value: b.id, selected: block === b.id }, b.name)));

    const list = el('ol', { class: 'rank-list' },
      rows.map((r, i) => el('li', { class: 'rank-item', onclick: (e) => e.currentTarget.classList.toggle('open') },
        el('div', { class: 'pos' }, i + 1),
        el('div', { class: 'icon', 'aria-hidden': 'true' }, r.icon),
        el('div', {}, el('div', { class: 'title' }, r.title), el('div', { class: 'full' }, r.text)),
        el('div', { class: 'bar-col' }, distBar(r), el('div', { class: 'muted small' }, `${r.votes} votos · ${r.pctTop}% en ${data.tiers.slice(0, 2).join('/')}`)),
        el('div', { class: 'score' },
          tab === 'interesting'
            ? [el('b', {}, r.score.toFixed(2)), el('span', { class: 'muted small' }, 'puntos')]
            : [el('b', {}, r.polarization.toFixed(2)), el('span', { class: 'muted small' }, 'desviación')]))));

    const empty = rows.length ? null : el('p', { class: 'muted' },
      tab === 'polarizing' ? `Aún no hay preguntas con al menos ${data.minVotesPolarizing} votos.` : 'Aún no hay votos.');

    const isProjector = document.body.classList.contains('projector');
    window.TL.mount(app, 
      el('header', { class: 'top' },
        el('div', {}, el('div', { class: 'brand' }, 'CafeterIA · Ranking de la comunidad'), el('h1', {}, data.round.title)),
        el('div', { class: 'row controls' },
          el('button', { class: 'btn', onclick: () => load() }, '↻ Actualizar'),
          el('button', { class: 'btn', onclick: toggleProjector }, '📽️ Modo proyector'))),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('b', {}, data.participants), el('span', { class: 'muted small' }, 'personas han votado')),
        data.invited ? el('div', { class: 'stat' }, el('b', {}, `${data.submitted}/${data.invited}`), el('span', { class: 'muted small' }, 'listas enviadas')) : null,
        el('div', { class: 'stat' }, el('b', {}, data.round.status === 'open' ? 'Abierta' : 'Cerrada'), el('span', { class: 'muted small' }, 'estado de la ronda'))),
      isProjector && tab === 'interesting' && block === 'all' ? podium(rows) : null,
      el('div', { class: 'row', style: { marginBottom: '10px' } },
        el('div', { class: 'tabs', style: { margin: 0 } }, tabBtn('interesting', '⭐ Más interesantes'), tabBtn('polarizing', '⚡ Más polarizadoras')),
        blockSel),
      el('div', { class: 'legend' }, data.tiers.map((t) => el('span', {}, el('i', { style: { background: tierColor(t) } }), t))),
      list,
      empty,
      el('p', { class: 'exit-hint muted small' }, 'Pulsa Esc para salir del modo proyector. Se actualiza solo cada 20 segundos.'),
      el('p', { class: 'muted small', style: { marginTop: '16px' } },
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
