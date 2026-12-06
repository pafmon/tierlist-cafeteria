// Página principal: explorar el banco de preguntas por bloques o como mapa de relaciones.
(() => {
  const { api, el } = window.TL;
  const view = document.getElementById('explore-view');
  const tabsBox = document.getElementById('explore-tabs');
  const summary = document.getElementById('explore-summary');
  let tab = 'blocks';
  let ex = null;

  function render() {
    const btn = (id, label) => el('button', {
      class: 'btn' + (tab === id ? ' active' : ''), role: 'tab', 'aria-selected': String(tab === id),
      onclick: () => { tab = id; render(); },
    }, label);
    tabsBox.replaceChildren(btn('blocks', 'Por bloques'), btn('map', 'Mapa de relaciones'));
    view.replaceChildren(tab === 'blocks' ? ex.blocks() : ex.map());
  }

  api('/api/questions').then((d) => {
    ex = window.TL.explorer({ blocks: d.blocks, questions: d.questions, idPrefix: 'q-', scores: api('/api/scores', { admin: true }) });
    const top = d.questions.filter((q) => q.top10).length;
    summary.textContent = `${d.questions.length} preguntas en ${d.blocks.length} bloques · ${top} en el Top 10`;
    render();
  }).catch((err) => window.TL.showError(view, err.status === 404
    ? 'El servidor no tiene la lista de preguntas. Si acabas de actualizar la aplicación, reinicia el servidor.'
    : err.message));
})();
