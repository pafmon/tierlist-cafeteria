// Página principal: el mapa del ranking por defecto como pieza central, con el botón para participar,
// y debajo sus preguntas por bloque.
(() => {
  const { api, el, icon } = window.TL;
  const heroMap = document.getElementById('hero-map');
  const view = document.getElementById('explore-view');
  const summary = document.getElementById('explore-summary');

  function goToRow(id) {
    const row = document.getElementById(`q-${id}`);
    if (!row) return;
    const det = row.closest('details');
    if (det) det.open = true;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
  }

  Promise.all([api('/api/questions'), api('/api/landing').catch(() => ({ round: null, scores: null }))]).then(([d, landing]) => {
    const round = landing.round;
    const ids = round && round.questionIds.length ? round.questionIds : d.questions.map((q) => q.id);
    const inSet = new Set(ids);
    const qs = d.questions.filter((q) => inSet.has(q.id));
    const relations = qs.reduce((n, q) => n + q.related.filter((r) => inSet.has(r)).length, 0) / 2;
    const blocks = new Set(qs.map((q) => q.block)).size;
    const scoreIdx = window.TL.scoreIndex(landing.scores);

    document.getElementById('hero-eyebrow').textContent = round ? `Ranking · ${window.TL.cleanTitle(round.title)}` : 'Banco de preguntas';
    document.getElementById('hero-summary').textContent =
      `${qs.length} preguntas sobre IA y educación en ${blocks} bloques, unidas por ${relations} relaciones. Pulsa una para ver con qué otras conecta.`;
    summary.textContent = round ? `${qs.length} preguntas del ranking «${window.TL.cleanTitle(round.title)}»` : `${qs.length} preguntas del banco`;

    let mapEl = null;
    const hero = window.TL.explorer({
      blocks: d.blocks, questions: d.questions, onlyIds: ids, onOpen: goToRow, openLabel: 'Ver en la lista',
      hideTop10: Boolean(scoreIdx),
      annotate: scoreIdx ? (q) => {
        const s = scoreIdx[q.id];
        if (!s || !s.votes) return {};
        return { weight: s.weight, color: 'var(--accent)', badge: el('span', { class: 'rank-badge' }, el('b', {}, `${s.pos}º`), ` · ${s.score.toFixed(2)} puntos`) };
      } : undefined,
      mapLegend: scoreIdx ? [el('span', {}, el('i', { class: 'dot-solid', style: { background: 'var(--accent)' } }), 'Tamaño según la puntuación')] : undefined,
      // En móvil el detalle queda debajo del mapa: lo acercamos al tocar una pregunta.
      onSelect: (id) => {
        if (!id || !mapEl || !window.matchMedia('(max-width: 960px)').matches) return;
        setTimeout(() => mapEl.querySelector('.reldetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 0);
      },
    });
    mapEl = hero.map();
    mapEl.classList.add('is-hero');
    mapEl.prepend(document.getElementById('hero-head'));

    // Llamada a participar bajo el mapa (solo si el ranking por defecto tiene enlace general abierto).
    const cta = el('div', { class: 'hero-cta' },
      round && round.joinUrl
        ? [el('a', { class: 'btn primary cta-btn', href: round.joinUrl }, 'Participa: ordena las preguntas', icon('arrowRight')),
          el('span', { class: 'small muted' }, round.allowAnonymous ? 'Solo te llevará unos minutos. Puedes participar de forma anónima.' : 'Solo te llevará unos minutos.')]
        : null,
      round && round.rankingUrl ? el('a', { class: 'btn ghost', href: round.rankingUrl }, 'Ver el ranking') : null);
    mapEl.querySelector('.relchart').after(cta);
    cta.after(el('p', { class: 'hero-scroll-hint small muted' }, 'Desliza el mapa para verlo entero y toca una pregunta para ver sus relaciones.'));
    heroMap.replaceChildren(mapEl);
    const chart = mapEl.querySelector('.relchart');
    if (chart && chart.scrollWidth > chart.clientWidth) chart.scrollLeft = (chart.scrollWidth - chart.clientWidth) / 2;

    const list = window.TL.explorer({
      blocks: d.blocks, questions: d.questions, onlyIds: ids, idPrefix: 'q-',
      scores: landing.scores || api('/api/scores', { admin: true }).catch(() => null),
    });
    view.replaceChildren(list.blocks());
  }).catch((err) => {
    const msg = err.status === 404
      ? 'El servidor no tiene la lista de preguntas. Si acabas de actualizar la aplicación, reinicia el servidor.'
      : err.message;
    heroMap.append(el('div', { class: 'error-box' }, msg));
    heroMap.querySelector('p.muted')?.remove();
    view.replaceChildren();
  });
})();
