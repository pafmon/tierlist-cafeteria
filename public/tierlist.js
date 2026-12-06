(() => {
  const { api, el, toast, tierColor } = window.TL;
  const token = decodeURIComponent(location.pathname.split('/').pop());
  const app = document.getElementById('app');
  const bar = document.getElementById('bar');
  const counter = document.getElementById('counter');
  const saveStatus = document.getElementById('saveStatus');
  const submitBtn = document.getElementById('submitBtn');
  const rankingLink = document.getElementById('rankingLink');

  let state = null; // { round, name, placements, submittedAt }
  let byId = {};
  let readOnly = false;
  let saveTimer = null;
  let saving = false;
  let pending = false;

  function setStatus(text, kind) {
    saveStatus.textContent = text;
    saveStatus.className = 'status-pill' + (kind ? ' ' + kind : '');
  }

  function card(q) {
    return el(
      'div',
      { class: 'qcard', dataset: { id: q.id }, title: q.text, tabindex: '0', role: 'button', 'aria-label': `${q.title}: ${q.text}` },
      el('span', { class: 'icon', 'aria-hidden': 'true' }, q.icon),
      el('span', { class: 't' }, q.title)
    );
  }

  function currentPlacements() {
    const out = {};
    for (const t of state.round.tiers) {
      out[t] = [...document.querySelectorAll(`.tier-drop[data-tier="${t}"] .qcard`)].map((c) => c.dataset.id);
    }
    return out;
  }

  function updateCounter() {
    const total = state.round.questions.length;
    const placed = document.querySelectorAll('.tier-drop .qcard').length;
    counter.textContent = window.innerWidth < 700 ? `${placed}/${total}` : `${placed} de ${total} colocadas`;
  }

  function scheduleSave() {
    updateCounter();
    if (readOnly) return;
    setStatus('Guardando…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save(false), 500);
  }

  async function save(submit) {
    if (saving) { pending = true; return; }
    saving = true;
    try {
      const res = await api(`/api/ballot/${encodeURIComponent(token)}`, {
        method: 'PUT',
        body: { placements: currentPlacements(), submit: Boolean(submit) },
      });
      state.submittedAt = res.submittedAt;
      setStatus('Guardado ✓', 'ok');
      if (submit) afterSubmit();
    } catch (err) {
      setStatus(err.message, 'err');
      if (err.status === 423) { readOnly = true; applyReadOnly(); }
    } finally {
      saving = false;
      if (pending) { pending = false; save(false); }
    }
  }

  function afterSubmit() {
    submitBtn.textContent = 'Enviada ✓';
    submitBtn.title = 'Puedes seguir cambiándola mientras la ronda esté abierta';
    const vis = state.round.rankingVisibility;
    if (vis === 'public' || vis === 'afterSubmit') {
      rankingLink.href = `/r/${encodeURIComponent(state.round.slug)}?token=${encodeURIComponent(token)}`;
      rankingLink.classList.remove('hidden');
    }
  }

  function moveTo(id, tier) {
    const c = document.querySelector(`.qcard[data-id="${CSS.escape(id)}"]`);
    const target = tier === 'tray' ? document.getElementById('tray') : document.querySelector(`.tier-drop[data-tier="${tier}"]`);
    if (c && target) { target.append(c); scheduleSave(); }
  }

  function tierOf(id) {
    const c = document.querySelector(`.qcard[data-id="${CSS.escape(id)}"]`);
    const drop = c && c.closest('.tier-drop');
    return drop ? drop.dataset.tier : 'tray';
  }

  function openSheet(id) {
    const q = byId[id];
    const current = tierOf(id);
    const close = () => backdrop.remove();
    const buttons = readOnly
      ? null
      : el(
          'div',
          { class: 'tier-buttons' },
          state.round.tiers.map((t) =>
            el('button', {
              class: current === t ? 'current' : '',
              style: { background: tierColor(t) },
              title: state.round.tierLabels[t],
              onclick: () => { moveTo(id, t); close(); },
            }, t)
          ),
          el('button', { style: { background: '#eee' }, onclick: () => { moveTo(id, 'tray'); close(); } }, 'Quitar')
        );
    const backdrop = el(
      'div',
      { class: 'sheet-backdrop', onclick: (e) => { if (e.target === backdrop) close(); } },
      el(
        'div',
        { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
        el('div', { class: 'big', 'aria-hidden': 'true' }, q.icon),
        el('h3', {}, q.title),
        el('div', { class: 'text' }, q.text),
        buttons,
        el('div', { style: { marginTop: '14px', textAlign: 'right' } }, el('button', { class: 'btn', onclick: close }, 'Cerrar'))
      )
    );
    document.addEventListener('keydown', function onKey(e) {
      if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); }
    });
    document.body.append(backdrop);
  }

  function applyReadOnly() {
    document.body.classList.add('readonly');
    submitBtn.classList.add('hidden');
    setStatus('Ronda cerrada: solo lectura');
    for (const s of window.__sortables || []) s.option('disabled', true);
  }

  function render() {
    const { round, name } = state;
    byId = Object.fromEntries(round.questions.map((q) => [q.id, q]));
    document.title = `${round.title} · Tu tier list`;

    const placed = new Set();
    const rows = round.tiers.map((t) => {
      const drop = el('div', { class: 'tier-drop', dataset: { tier: t } });
      for (const id of (state.placements[t] || [])) {
        if (byId[id] && !placed.has(id)) { drop.append(card(byId[id])); placed.add(id); }
      }
      return el(
        'div',
        { class: 'tier-row' },
        el('div', { class: 'tier-label', style: { background: tierColor(t) } },
          el('span', { class: 'letter' }, t),
          el('span', { class: 'desc' }, round.tierLabels[t] || '')),
        drop
      );
    });
    const tray = el('div', { class: 'tray', id: 'tray', dataset: { tier: 'tray' } });
    for (const q of round.questions) if (!placed.has(q.id)) tray.append(card(q));

    window.TL.mount(app, 
      el('header', { class: 'top' },
        el('div', {}, el('div', { class: 'brand' }, 'CafeterIA'), el('h1', {}, round.title)),
        el('div', { class: 'muted' }, `Hola, ${name} 👋`)),
      round.description ? el('p', {}, round.description) : null,
      el('p', { class: 'muted small' },
        'Arrastra cada pregunta a la fila que mejor refleje cuánto te interesa debatirla, o tócala para leerla completa y colocarla con un botón (lo más cómodo en el móvil). Se guarda sola.'),
      el('div', { class: 'tiers' }, rows),
      el('div', { class: 'tray-wrap' }, el('h2', {}, 'Preguntas sin clasificar'), tray)
    );

    const opts = {
      group: 'tiers',
      animation: 150,
      delay: 120,
      delayOnTouchOnly: true,
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      onSort: scheduleSave,
    };
    window.__sortables = [...document.querySelectorAll('.tier-drop, .tray')].map((n) => Sortable.create(n, opts));

    app.addEventListener('click', (e) => {
      const c = e.target.closest('.qcard');
      if (c) openSheet(c.dataset.id);
    });
    app.addEventListener('keydown', (e) => {
      const c = e.target.closest && e.target.closest('.qcard');
      if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openSheet(c.dataset.id); }
    });

    bar.classList.remove('hidden');
    updateCounter();
    if (state.submittedAt) afterSubmit();
    if (round.status !== 'open') { readOnly = true; applyReadOnly(); }
  }

  submitBtn.addEventListener('click', () => {
    const left = document.querySelectorAll('#tray .qcard').length;
    if (left > 0) toast(`Quedan ${left} sin clasificar; no contarán en el ranking`);
    clearTimeout(saveTimer);
    setStatus('Enviando…');
    save(true);
  });

  window.addEventListener('beforeunload', (e) => {
    if (saving || saveTimer && saveStatus.textContent === 'Guardando…') { e.preventDefault(); e.returnValue = ''; }
  });

  api(`/api/ballot/${encodeURIComponent(token)}`)
    .then((data) => { state = data; render(); })
    .catch((err) => window.TL.showError(app, err.status === 404 ? 'Este enlace no es válido o la ronda se ha eliminado.' : err.message));
})();
