// Página principal: el mapa de relaciones como pieza central y, debajo, todas las preguntas por bloque.
(() => {
  const { api } = window.TL;
  const heroMap = document.getElementById('hero-map');
  const heroSummary = document.getElementById('hero-summary');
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

  api('/api/questions').then((d) => {
    const relations = d.questions.reduce((n, q) => n + q.related.length, 0) / 2;
    const top = d.questions.filter((q) => q.top10).length;
    heroSummary.textContent = `${d.questions.length} preguntas sobre IA y educación, agrupadas en ${d.blocks.length} bloques y unidas por ${relations} relaciones. Pulsa una para ver con qué otras conecta.`;
    summary.textContent = `${d.questions.length} preguntas en ${d.blocks.length} bloques · ${top} en el Top 10`;

    let mapEl = null;
    const hero = window.TL.explorer({
      blocks: d.blocks, questions: d.questions, onOpen: goToRow, openLabel: 'Ver en la lista',
      // En móvil el detalle queda debajo del mapa: lo acercamos al tocar una pregunta.
      onSelect: (id) => {
        if (!id || !mapEl || !window.matchMedia('(max-width: 960px)').matches) return;
        setTimeout(() => mapEl.querySelector('.reldetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 0);
      },
    });
    mapEl = hero.map();
    mapEl.classList.add('is-hero');
    // La cabecera pasa a formar parte del mapa para maquetarlos juntos (texto a la izquierda, mapa a la derecha).
    mapEl.prepend(document.getElementById('hero-head'));
    mapEl.querySelector('.relchart').after(window.TL.el('p', { class: 'hero-scroll-hint small muted' }, 'Desliza el mapa para verlo entero y toca una pregunta para ver sus relaciones.'));
    heroMap.replaceChildren(mapEl);
    // En pantallas estrechas el mapa se desplaza en horizontal: empieza centrado.
    const chart = mapEl.querySelector('.relchart');
    if (chart && chart.scrollWidth > chart.clientWidth) chart.scrollLeft = (chart.scrollWidth - chart.clientWidth) / 2;

    const list = window.TL.explorer({ blocks: d.blocks, questions: d.questions, idPrefix: 'q-', scores: api('/api/scores', { admin: true }) });
    view.replaceChildren(list.blocks());
  }).catch((err) => {
    const msg = err.status === 404
      ? 'El servidor no tiene la lista de preguntas. Si acabas de actualizar la aplicación, reinicia el servidor.'
      : err.message;
    heroMap.append(window.TL.el('div', { class: 'error-box' }, msg));
    heroMap.querySelector('p.muted')?.remove();
    view.replaceChildren();
  });
})();
