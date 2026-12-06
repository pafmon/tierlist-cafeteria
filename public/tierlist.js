(() => {
  const { api, el, toast, tierColor, tierInk, icon, cleanTitle } = window.TL;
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
      setStatus('Guardado', 'ok');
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
    submitBtn.replaceChildren(icon('check'), 'Enviada');
    submitBtn.title = 'Puedes seguir cambiándola mientras la ronda esté abierta';
    const vis = state.round.rankingVisibility;
    if (vis === 'public' || vis === 'afterSubmit') {
      rankingLink.href = `/r/${encodeURIComponent(state.round.slug)}?token=${encodeURIComponent(token)}`;
      rankingLink.replaceChildren('Ver ranking general', icon('arrowRight'));
      rankingLink.classList.remove('hidden');
    }
  }

  function moveTo(id, tier) {
    const c = document.querySelector(`.qcard[data-id="${CSS.escape(id)}"]`);
    const target = tier === 'tray' ? document.getElementById('tray') : document.querySelector(`.tier-drop[data-tier="${tier}"]`);
    if (c && target) { target.append(c); scheduleSave(); refreshExplorer(); }
  }

  // ---------- vistas alternativas: por bloques y mapa ----------
  let view = 'board';
  let bank = null;
  let explorer = null;
  let selectedQ = null;
  let scoresPromise = null;

  // ---------- colorear las fichas del tablero según el ranking ----------
  let boardScores = null; // null = cargando; false = sin ranking; objeto = índice por pregunta
  let boardScoreData = null;
  const getScores = () => scoresPromise
    || (scoresPromise = api(`/api/scores?slug=${encodeURIComponent(state.round.slug)}&token=${encodeURIComponent(token)}`).catch(() => null));

  function paintCards() {
    const on = boardScores && window.TL.viewPrefs().color;
    for (const c of document.querySelectorAll('.qcard')) {
      const s = on && boardScores[c.dataset.id];
      c.querySelector('.qscore')?.remove();
      if (s && s.votes) {
        c.style.boxShadow = `inset 4px 0 0 ${window.TL.scoreColor(s.weight)}`;
        c.append(el('span', { class: 'qscore', title: `Posición ${s.pos} en el ranking · ${s.score.toFixed(2)} puntos` }, `${s.pos}º`));
      } else {
        c.style.boxShadow = '';
      }
    }
  }

  function boardScoreBar() {
    const bar = el('div', { class: 'score-bar board-score', id: 'boardScore' });
    const paint = () => {
      const usable = Boolean(boardScores);
      const input = el('input', { type: 'checkbox', checked: usable && window.TL.viewPrefs().color, disabled: !usable, onchange: (e) => {
        window.TL.saveViewPrefs({ ...window.TL.viewPrefs(), color: e.target.checked });
        paintCards();
        paint();
      } });
      const note = boardScores === null ? 'Cargando el ranking…'
        : boardScores === false ? 'Aún no hay ranking con votos que puedas ver.'
          : `Según el ranking de la ronda · ${boardScoreData.participants} ${boardScoreData.participants === 1 ? 'persona' : 'personas'}`;
      bar.replaceChildren(
        el('label', { class: 'switch' + (usable ? '' : ' disabled') }, input, el('span', { class: 'track', 'aria-hidden': 'true' }), 'Colorear por puntuación'),
        el('span', { class: 'muted small score-note' }, note),
        usable && window.TL.viewPrefs().color ? el('span', { class: 'score-scale small muted', 'aria-hidden': 'true' }, 'menos', el('i'), 'más') : null);
    };
    paint();
    getScores().then((d) => {
      boardScores = window.TL.scoreIndex(d) || false;
      boardScoreData = d;
      paint();
      paintCards();
    });
    return bar;
  }

  function tierBadge(t) {
    if (t === 'tray') return el('span', { class: 'tier-badge empty' }, 'Sin clasificar');
    return el('span', { class: 'tier-badge' },
      el('b', { style: { background: tierColor(t), color: tierInk(t) } }, t),
      state.round.tierLabels[t] || '');
  }

  function buildExplorer() {
    if (!bank) return null;
    return window.TL.explorer({
      blocks: bank.blocks,
      questions: bank.questions,
      onlyIds: state.round.questions.map((q) => q.id),
      hideTop10: true,
      scores: getScores(),
      selected: selectedQ,
      onSelect: (id) => { selectedQ = id; },
      openLabel: readOnly ? 'Ver' : 'Colocar',
      onOpen: (id) => openSheet(id),
      annotate: (q) => {
        const t = tierOf(q.id);
        return { badge: tierBadge(t), color: t === 'tray' ? null : tierColor(t), prefix: t === 'tray' ? null : t };
      },
      mapLegend: [
        ...state.round.tiers.map((t) => el('span', {}, el('i', { class: 'dot-solid', style: { background: tierColor(t), border: '1px solid var(--ink-2)' } }), t)),
        el('span', {}, el('i', { class: 'dot-hollow' }), 'Sin clasificar')],
      mapHint: 'Cada punto es una de las preguntas de esta tier list, agrupada por bloque y coloreada según el nivel en que la has puesto. Las líneas unen preguntas relacionadas.',
    });
  }

  function refreshExplorer() {
    if (view === 'board' || !bank) return;
    const box = document.getElementById('explorerView');
    const scroll = window.scrollY;
    explorer = buildExplorer();
    box.replaceChildren(view === 'blocks' ? explorer.blocks() : explorer.map());
    window.scrollTo(0, scroll);
  }

  function setView(v) {
    view = v;
    document.getElementById('boardView').hidden = v !== 'board';
    document.getElementById('explorerView').hidden = v === 'board';
    for (const b of document.querySelectorAll('#viewTabs .btn')) b.classList.toggle('active', b.dataset.view === v);
    if (v !== 'board') refreshExplorer();
    else { const bar = document.getElementById('boardScore'); if (bar) { bar.replaceWith(boardScoreBar()); paintCards(); } }
  }

  function viewTabs() {
    const btn = (id, label) => el('button', { class: 'btn' + (view === id ? ' active' : ''), type: 'button', role: 'tab', dataset: { view: id }, onclick: () => setView(id) }, label);
    return el('div', { class: 'view-switch' },
      el('div', { class: 'tabs', role: 'tablist', id: 'viewTabs', hidden: !bank },
        btn('board', 'Tablero'), btn('blocks', 'Por bloques'), btn('map', 'Mapa de relaciones')));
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
              style: { background: tierColor(t), color: tierInk(t) },
              'aria-label': `${t}: ${state.round.tierLabels[t] || ''}`,
              title: state.round.tierLabels[t],
              onclick: () => { moveTo(id, t); close(); },
            }, t)
          ),
        );
    const block = (state.blocks || []).find((b) => b.id === q.block);
    const backdrop = el(
      'div',
      { class: 'sheet-backdrop', onclick: (e) => { if (e.target === backdrop) close(); } },
      el(
        'div',
        { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
        el('div', { class: 'eyebrow' }, block ? block.name : 'Pregunta'),
        el('h3', {}, q.title),
        el('div', { class: 'text' }, q.text),
        el('div', { class: 'actions' },
          buttons || el('span'),
          el('div', { class: 'row' },
            !readOnly && current !== 'tray'
              ? el('button', { class: 'btn ghost', onclick: () => { moveTo(id, 'tray'); close(); } }, 'Quitar')
              : null,
            el('button', { class: 'btn', onclick: close }, 'Cerrar')))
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
        el('div', { class: 'tier-label' },
          el('span', { class: 'letter', style: { background: tierColor(t), color: tierInk(t) } }, t),
          el('span', { class: 'desc' }, round.tierLabels[t] || '')),
        drop
      );
    });
    const tray = el('div', { class: 'tray', id: 'tray', dataset: { tier: 'tray' } });
    for (const q of round.questions) if (!placed.has(q.id)) tray.append(card(q));

    window.TL.mount(app, 
      el('header', { class: 'top' },
        el('div', {}, el('div', { class: 'brand' }, 'CafeterIA'), el('h1', {}, cleanTitle(round.title))),
        el('div', { class: 'side' },
          el('span', { class: 'muted small' }, state.anonymous ? 'Participación anónima' : name),
          el('button', {
            class: 'btn ghost small tip',
            type: 'button',
            'data-tip': 'Arrastra cada pregunta a la fila que mejor refleje cuánto te interesa debatirla, o tócala para leerla completa y colocarla con un botón. Los cambios se guardan solos.',
          }, icon('info'), 'Cómo funciona'))),
      round.description ? el('p', { class: 'lead' }, round.description) : null,
      viewTabs(),
      el('div', { id: 'boardView' },
        boardScoreBar(),
        el('div', { class: 'tiers' }, rows),
        el('div', { class: 'tray-wrap' }, el('h2', {}, 'Sin clasificar'), tray)),
      el('div', { id: 'explorerView', hidden: true })
    );

    const opts = {
      group: 'tiers',
      animation: 180,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
      dragClass: 'sortable-drag',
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
    if (left > 0) toast(`Quedan ${left} preguntas sin clasificar; no contarán en el ranking`);
    clearTimeout(saveTimer);
    setStatus('Enviando…');
    save(true);
  });

  window.addEventListener('beforeunload', (e) => {
    if (saving || saveTimer && saveStatus.textContent === 'Guardando…') { e.preventDefault(); e.returnValue = ''; }
  });

  api(`/api/ballot/${encodeURIComponent(token)}`)
    .then((data) => {
      state = data;
      render();
      // Las vistas alternativas necesitan las relaciones entre preguntas; si fallan, queda el tablero.
      api('/api/questions').then((b) => { bank = b; document.getElementById('viewTabs').hidden = false; }).catch(() => {});
    })
    .catch((err) => window.TL.showError(app, err.status === 404 ? 'Este enlace no es válido o la ronda se ha eliminado.' : err.message));
})();
