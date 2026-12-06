// Página principal: el mapa del ranking por defecto en tres columnas (qué es y leyenda · mapa y botón
// para participar · cómo leerlo y ficha de la pregunta elegida) y, debajo, sus preguntas por bloque.
(() => {
  const { api, el, icon } = window.TL;
  const heroMap = document.getElementById('hero-map');
  const view = document.getElementById('explore-view');
  const summary = document.getElementById('explore-summary');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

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

  api('/api/landing').then((landing) => {
    const round = landing.round;
    if (!round) {
      heroMap.querySelector('p.muted').textContent = 'Aún no hay ningún ranking. Crea uno desde Administración.';
      view.replaceChildren();
      return;
    }
    const d = landing.bank;
    const qs = d.questions;
    const relations = qs.reduce((n, q) => n + q.related.length, 0) / 2;
    const scoreIdx = window.TL.scoreIndex(landing.scores);
    const title = window.TL.cleanTitle(round.title);

    document.getElementById('hero-eyebrow').textContent = `Ranking · ${title}`;
    document.getElementById('hero-summary').textContent =
      `${plural(qs.length, 'pregunta', 'preguntas')}${round.theme ? ` sobre ${round.theme}` : ''} en ${plural(d.blocks.length, 'bloque', 'bloques')}, unidas por ${plural(relations, 'relación', 'relaciones')}.`;
    summary.textContent = `${plural(qs.length, 'pregunta', 'preguntas')} del ranking «${title}», agrupadas por bloque.`;

    // Sin pregunta elegida, el panel de la derecha invita a pulsar una y propone las más valoradas.
    const topIds = scoreIdx ? Object.entries(scoreIdx).filter(([, s]) => s.votes).sort((a, b) => a[1].pos - b[1].pos).slice(0, 5).map(([id]) => id) : [];
    const byId = Object.fromEntries(qs.map((q) => [q.id, q]));
    const emptyDetail = (select) => [
      el('div', { class: 'eyebrow' }, 'Ficha de la pregunta'),
      el('p', { class: 'small', style: { color: 'var(--ink-2)', margin: '0 0 8px' } }, 'Pulsa una pregunta del mapa para ver aquí su texto completo y con qué otras se relaciona.'),
      topIds.length ? [
        el('div', { class: 'small', style: { fontWeight: 500, margin: '16px 0 8px' } }, 'Las más valoradas'),
        el('ol', { class: 'rellist top-list' }, topIds.map((id) => el('li', {},
          el('button', { type: 'button', onclick: () => select(id) }, el('b', {}, `${scoreIdx[id].pos}º`), el('span', {}, byId[id].title)))))] : null,
    ];

    let mapEl = null;
    const hero = window.TL.explorer({
      blocks: d.blocks, questions: qs, onOpen: goToRow, openLabel: 'Ver en la lista',
      hideTop10: Boolean(scoreIdx), labelMax: 30, emptyDetail,
      annotate: scoreIdx ? (q) => {
        const s = scoreIdx[q.id];
        if (!s || !s.votes) return {};
        return { weight: s.weight, color: 'var(--accent)', badge: el('span', { class: 'rank-badge' }, el('b', {}, `${s.pos}º`), ` · ${s.score.toFixed(2)} puntos`) };
      } : undefined,
      mapLegend: scoreIdx ? [el('span', { class: 'legend-score' }, el('i', { class: 'dot-solid', style: { background: 'var(--accent)' } }), 'Tamaño según la puntuación')] : undefined,
      // En pantallas estrechas la ficha queda debajo del mapa: la acercamos al tocar una pregunta.
      onSelect: (id) => {
        if (!id || !mapEl || !window.matchMedia('(max-width: 1100px)').matches) return;
        setTimeout(() => mapEl.querySelector('.reldetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 0);
      },
    });
    mapEl = hero.map();
    mapEl.classList.add('is-hero');
    const legend = mapEl.querySelector('.map-legend');
    const chart = mapEl.querySelector('.relchart');
    const detail = mapEl.querySelector('.reldetail');

    // Llamada a participar bajo el mapa (solo si el ranking por defecto tiene enlace general y está abierto).
    const cta = el('div', { class: 'hero-cta' },
      round.joinUrl
        ? [el('a', { class: 'btn primary cta-btn', href: round.joinUrl }, 'Participa: ordena las preguntas', icon('arrowRight')),
          el('span', { class: 'small muted' }, round.allowAnonymous ? 'Solo te llevará unos minutos. Puedes participar de forma anónima.' : 'Solo te llevará unos minutos.')]
        : el('span', { class: 'small muted' }, round.joinState === 'closed'
          ? 'La participación en este ranking está cerrada.'
          : 'La participación es por invitación: abre el enlace personal que te han enviado.'),
      round.rankingUrl ? el('a', { class: 'btn ghost', href: round.rankingUrl }, 'Ver el ranking') : null);

    const howto = el('section', { class: 'howto' },
      el('div', { class: 'eyebrow' }, 'Cómo leerlo'),
      el('ul', { class: 'small' },
        el('li', {}, 'Cada punto es una pregunta. El color indica su bloque.'),
        el('li', {}, 'Las líneas unen preguntas relacionadas: tratan el mismo dilema desde otro ángulo.'),
        scoreIdx ? el('li', {}, 'Cuanto más grande es el punto, más interés ha despertado en el ranking.') : null,
        el('li', {}, 'Pasa el ratón por una pregunta para ver sus relaciones y púlsala para ver su ficha.')));

    mapEl.replaceChildren(
      el('div', { class: 'hero-left' }, document.getElementById('hero-head'), el('div', { class: 'eyebrow legend-title' }, 'Bloques'), legend),
      el('div', { class: 'hero-center' }, chart, cta,
        el('p', { class: 'hero-scroll-hint small muted' }, 'Desliza el mapa para verlo entero y toca una pregunta para ver su ficha.')),
      el('div', { class: 'hero-right' }, howto, detail));
    heroMap.replaceChildren(mapEl);
    if (chart.scrollWidth > chart.clientWidth) chart.scrollLeft = (chart.scrollWidth - chart.clientWidth) / 2;

    const list = window.TL.explorer({ blocks: d.blocks, questions: qs, idPrefix: 'q-', scores: landing.scores });
    view.replaceChildren(list.blocks());
  }).catch((err) => {
    const msg = err.status === 404
      ? 'El servidor no reconoce esta página principal. Si acabas de actualizar la aplicación, reinicia el servidor.'
      : err.message;
    heroMap.append(el('div', { class: 'error-box' }, msg));
    heroMap.querySelector('p.muted')?.remove();
    view.replaceChildren();
  });
})();
