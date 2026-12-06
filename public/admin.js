(() => {
  const { api, el, toast, copy, fmtDate, icon } = window.TL;
  const app = document.getElementById('app');
  const KEY = 'cafeteria:adminKey';
  const TEMPLATE_KEY = 'cafeteria:emailTemplate';
  const DEFAULT_TEMPLATE =
    'Hola, {nombre}:\n\nEstamos preparando las sesiones de debate de CafeterIA sobre IA y educación. ' +
    '¿Nos ayudas a elegir las preguntas? Solo tienes que ordenarlas en una tier list (son 5 minutos):\n\n{enlace}\n\n' +
    'El enlace es personal. Si tarda en cargar la primera vez, espera un minuto: el servidor se está despertando.\n\n¡Gracias!';
  let questionsData = null;

  const VIS_LABELS = {
    afterSubmit: 'Lo ven quienes ya han enviado su lista',
    public: 'Público para cualquiera con el enlace',
    admin: 'Solo yo (administración)',
  };

  function header(...right) {
    return headerWith('Rondas', ...right);
  }
  function headerWith(title, ...right) {
    return el('header', { class: 'top' },
      el('div', {}, el('div', { class: 'brand' }, 'CafeterIA · Administración'), el('h1', {}, title)),
      el('div', { class: 'row' }, ...right,
        el('button', { class: 'btn ghost', onclick: () => { localStorage.removeItem(KEY); route(); } }, 'Salir')));
  }

  // ---------- login ----------
  function renderLogin(msg) {
    const input = el('input', { type: 'password', placeholder: 'ADMIN_KEY', autocomplete: 'current-password' });
    const form = el('form', { class: 'panel', style: { maxWidth: '420px' }, onsubmit: async (e) => {
      e.preventDefault();
      localStorage.setItem(KEY, input.value.trim());
      route();
    } },
      el('h2', {}, 'Entrar'),
      el('label', { class: 'field' }, el('span', {}, 'Clave de administración'), input),
      el('button', { class: 'btn primary', type: 'submit' }, 'Entrar'),
      msg ? el('p', { class: 'small', style: { color: 'var(--err)' } }, msg) : null);
    window.TL.mount(app, el('div', { class: 'brand' }, 'CafeterIA'), el('h1', {}, 'Administración'), form);
    input.focus();
  }

  // ---------- lista de rondas ----------
  async function renderList() {
    const rounds = await api('/api/admin/rounds');
    window.TL.mount(app, 
      header(
        el('a', { class: 'btn', href: '#questions' }, 'Preguntas'),
        el('a', { class: 'btn primary', href: '#new' }, icon('plus'), 'Nueva ronda')),
      rounds.length
        ? el('div', { class: 'panel' }, el('table', { class: 'grid' },
            el('thead', {}, el('tr', {}, el('th', {}, 'Ronda'), el('th', {}, 'Preguntas'), el('th', {}, 'Enviadas'), el('th', {}, 'Estado'), el('th', {}, 'Creada'))),
            el('tbody', {}, rounds.map((r) => el('tr', {},
              el('td', {}, el('a', { href: `#round/${encodeURIComponent(r.slug)}` }, r.title)),
              el('td', {}, r.questionIds.length),
              el('td', {}, `${r.submitted}/${r.invited}`),
              el('td', {}, el('span', { class: 'badge' + (r.status === 'open' ? ' ok' : '') }, r.status === 'open' ? 'Abierta' : 'Cerrada')),
              el('td', { class: 'muted' }, fmtDate(r.createdAt)))))))
        : el('div', { class: 'panel' }, el('p', {}, 'Aún no hay rondas. '), el('a', { class: 'btn primary', href: '#new' }, 'Crear la primera'))
    );
  }

  // ---------- nueva ronda ----------
  async function renderNew() {
    if (!questionsData) questionsData = await api('/api/admin/questions');
    const { blocks, questions } = questionsData;
    const checks = {};
    const count = el('span', { class: 'muted small' });
    const updateCount = () => { count.textContent = `${Object.values(checks).filter((c) => c.checked).length} seleccionadas`; refreshPickView(); };
    const setAll = (fn) => { for (const q of questions) checks[q.id].checked = fn(q); updateCount(); };

    const picker = el('div', {}, blocks.map((b) => el('div', { class: 'qpick-block' },
      el('h3', {}, b.name),
      el('div', { class: 'qpick' }, questions.filter((q) => q.block === b.id).map((q) => {
        const cb = el('input', { type: 'checkbox', value: q.id, checked: q.top10, onchange: updateCount });
        checks[q.id] = cb;
        return el('label', { title: q.text }, cb, el('span', {}, q.title), q.top10 ? el('span', { class: 'tag' }, 'Top 10') : null);
      })))));
    // Vistas alternativas para elegir: por bloques y mapa de relaciones.
    let pickView = 'list';
    let pickSelected = null;
    let related = null;
    let scoresPromise = null;
    const pickArea = el('div', {}, picker);
    const toggle = (id) => { checks[id].checked = !checks[id].checked; updateCount(); };
    function pickExplorer() {
      return window.TL.explorer({
        blocks, questions: related,
        scores: scoresPromise || (scoresPromise = api('/api/scores', { admin: true }).catch(() => null)),
        selected: pickSelected,
        onSelect: (id) => { pickSelected = id; },
        annotate: (q) => {
          const on = checks[q.id] && checks[q.id].checked;
          const btn = el('button', { type: 'button', class: 'pick-toggle' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => toggle(q.id) },
            on ? icon('check', 14) : icon('plus', 14), on ? 'Incluida' : 'Añadir');
          return { badge: btn, color: on ? 'var(--accent)' : null };
        },
        mapLegend: [
          el('span', {}, el('i', { class: 'dot-solid', style: { background: 'var(--accent)' } }), 'Incluida en la ronda'),
          el('span', {}, el('i', { class: 'dot-hollow' }), 'No incluida')],
        mapHint: 'Cada punto es una pregunta del banco, agrupada por bloque. Las rellenas son las que entrarán en la ronda. Pulsa una para ver sus relaciones y añadirla o quitarla.',
      });
    }
    function refreshPickView() {
      if (!pickArea || pickView === 'list' || !related) return;
      const y = window.scrollY;
      const ex = pickExplorer();
      pickArea.replaceChildren(pickView === 'blocks' ? ex.blocks() : ex.map());
      window.scrollTo(0, y);
    }
    const pickTabs = el('div', { class: 'tabs', role: 'tablist', hidden: true });
    function renderPickTabs() {
      const btn = (id, label) => el('button', { type: 'button', class: 'btn' + (pickView === id ? ' active' : ''), role: 'tab',
        onclick: () => { pickView = id; renderPickTabs(); if (id === 'list') pickArea.replaceChildren(picker); else refreshPickView(); } }, label);
      pickTabs.replaceChildren(btn('list', 'Lista'), btn('blocks', 'Por bloques'), btn('map', 'Mapa de relaciones'));
    }
    renderPickTabs();
    api('/api/questions').then((d) => { related = d.questions; pickTabs.hidden = false; }).catch(() => {});
    updateCount();

    const title = el('input', { type: 'text', value: 'CafeterIA · ¿De qué debatimos?', maxlength: '80' });
    const desc = el('textarea', { style: { minHeight: '70px' }, maxlength: '500' }, 'Ordena las preguntas según cuánto te interesa debatirlas en las próximas sesiones.');
    const modeTokens = el('input', { type: 'radio', name: 'mode', value: 'tokens', checked: true });
    const modeOpen = el('input', { type: 'radio', name: 'mode', value: 'open' });
    const vis = el('select', {}, Object.entries(VIS_LABELS).map(([v, l]) => el('option', { value: v }, l)));
    const names = el('textarea', { placeholder: 'Un nombre por línea\nAna García\nLuis Pérez' });
    const msg = el('p', { class: 'small' });

    const form = el('form', { class: 'panel', onsubmit: async (e) => {
      e.preventDefault();
      msg.textContent = 'Creando…';
      try {
        const res = await api('/api/admin/rounds', { method: 'POST', body: {
          title: title.value,
          description: desc.value,
          questionIds: questions.filter((q) => checks[q.id].checked).map((q) => q.id),
          mode: modeOpen.checked ? 'open' : 'tokens',
          rankingVisibility: vis.value,
          names: names.value,
        } });
        location.hash = `#round/${encodeURIComponent(res.round.slug)}`;
      } catch (err) { msg.textContent = err.message; msg.style.color = 'var(--err)'; }
    } },
      el('h2', {}, 'Nueva ronda'),
      el('label', { class: 'field' }, el('span', {}, 'Título'), title),
      el('label', { class: 'field' }, el('span', {}, 'Texto de bienvenida (opcional)'), desc),
      el('div', { class: 'field' }, el('span', { style: { fontWeight: 500, display: 'inline' } }, 'Preguntas '), count,
        el('div', { class: 'row', style: { margin: '8px 0 16px' } },
          el('button', { type: 'button', class: 'btn small', onclick: () => setAll((q) => q.top10) }, 'Top 10'),
          el('button', { type: 'button', class: 'btn small', onclick: () => setAll(() => true) }, 'Lista larga (todas)'),
          el('button', { type: 'button', class: 'btn small', onclick: () => setAll(() => false) }, 'Ninguna')),
        el('div', { class: 'view-switch', style: { margin: '16px 0' } }, pickTabs),
        pickArea),
      el('div', { class: 'field' }, el('span', { style: { fontWeight: 500, display: 'block', marginBottom: '8px' } }, 'Cómo participa la gente'),
        el('label', { class: 'small', style: { display: 'block', marginBottom: '8px' } }, modeTokens, ' Solo enlaces personales (nadie vota dos veces)'),
        el('label', { class: 'small', style: { display: 'block' } }, modeOpen, ' Enlaces personales y un enlace general: quien entra escribe su nombre o participa de forma anónima')),
      el('label', { class: 'field' }, el('span', {}, '¿Quién ve el ranking?'), vis),
      el('label', { class: 'field' }, el('span', {}, 'Participantes (puedes añadir más después)'), names),
      el('div', { class: 'row' }, el('button', { class: 'btn primary', type: 'submit' }, 'Crear ronda y generar enlaces'), el('a', { class: 'btn', href: '#' }, 'Cancelar')),
      msg);
    window.TL.mount(app, header(el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rondas')), form);
  }

  // ---------- detalle de ronda ----------
  async function downloadWithKey(path, filename) {
    const res = await fetch(path, { headers: { 'x-admin-key': localStorage.getItem(KEY) || '' } });
    if (!res.ok) return toast('No se pudo descargar');
    const blob = await res.blob();
    const a = el('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.append(a); a.click(); a.remove();
  }

  async function renderRound(slug) {
    const d = await api(`/api/admin/rounds/${encodeURIComponent(slug)}`);
    const r = d.round;
    const base = `/api/admin/rounds/${encodeURIComponent(slug)}`;
    const patch = async (body) => { await api(base, { method: 'PATCH', body }); toast('Guardado'); renderRound(slug); };

    const template = el('textarea', { style: { minHeight: '150px' }, oninput: (e) => localStorage.setItem(TEMPLATE_KEY, e.target.value) },
      localStorage.getItem(TEMPLATE_KEY) || DEFAULT_TEMPLATE);
    const msgFor = (p) => template.value.replaceAll('{nombre}', p.name).replaceAll('{enlace}', p.link);

    const submitted = d.participants.filter((p) => p.submittedAt).length;
    const table = el('table', { class: 'grid' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Nombre'), el('th', {}, 'Enlace'), el('th', {}, 'Estado'), el('th', {}, ''))),
      el('tbody', {}, d.participants.map((p) => el('tr', {},
        el('td', {}, p.anonymous ? el('span', { class: 'muted' }, p.name) : p.name),
        el('td', { class: 'link' }, el('a', { href: p.link, target: '_blank', rel: 'noopener' }, p.link)),
        el('td', {}, p.submittedAt
          ? el('span', { class: 'badge ok', title: fmtDate(p.submittedAt) }, 'Enviada')
          : p.placed ? el('span', { class: 'badge mid' }, `Empezada (${p.placed})`) : el('span', { class: 'badge' }, 'Pendiente')),
        el('td', {}, el('div', { class: 'row' },
          el('button', { class: 'btn small', onclick: () => copy(p.link) }, 'Copiar enlace'),
          el('button', { class: 'btn small', onclick: () => copy(msgFor(p)) }, 'Copiar mensaje'),
          el('button', { class: 'btn small ghost danger icon-only', title: `Eliminar a ${p.name}`, 'aria-label': `Eliminar a ${p.name}`, onclick: async () => {
            if (!confirm(`¿Eliminar a ${p.name} y su tier list?`)) return;
            await api(`/api/admin/ballots/${encodeURIComponent(p.token)}`, { method: 'DELETE' });
            renderRound(slug);
          } }, icon('x'))))))));

    const newNames = el('textarea', { style: { minHeight: '80px' }, placeholder: 'Un nombre por línea' });
    const vis = el('select', { style: { width: 'auto' }, onchange: (e) => patch({ rankingVisibility: e.target.value }) },
      Object.entries(VIS_LABELS).map(([v, l]) => el('option', { value: v, selected: r.rankingVisibility === v }, l)));

    window.TL.mount(app, 
      header(el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rondas')),
      el('div', { class: 'panel' },
        el('h2', {}, r.title),
        el('p', { class: 'muted small' }, `${r.questionIds.length} preguntas · ${submitted} de ${d.participants.length} listas enviadas · creada ${fmtDate(r.createdAt)}`),
        el('div', { class: 'row', style: { marginBottom: '16px' } },
          el('a', { class: 'btn primary', href: d.links.ranking, target: '_blank', rel: 'noopener' }, icon('chart'), 'Ver ranking'),
          el('button', { class: 'btn', onclick: () => copy(d.links.ranking) }, 'Copiar enlace del ranking'),
          r.status === 'open'
            ? el('button', { class: 'btn', onclick: () => patch({ status: 'closed' }) }, icon('lock'), 'Cerrar ronda')
            : el('button', { class: 'btn', onclick: () => patch({ status: 'open' }) }, icon('unlock'), 'Reabrir ronda'),
          el('button', { class: 'btn', onclick: () => downloadWithKey(`${base}/export.json`, `ronda-${slug}.json`) }, icon('download'), 'Exportar JSON'),
          el('button', { class: 'btn danger', onclick: async () => {
            if (!confirm('¿Eliminar la ronda y TODAS sus tier lists? No se puede deshacer.')) return;
            await api(base, { method: 'DELETE' });
            location.hash = '#';
          } }, 'Eliminar ronda')),
        el('div', { class: 'row' }, el('span', { class: 'small' }, '¿Quién ve el ranking?'), vis),
        el('div', { class: 'general-link' },
          el('div', {},
            el('div', { class: 'small', style: { fontWeight: 500 } }, 'Enlace general'),
            el('div', { class: 'muted small' }, d.links.open
              ? 'Cualquiera con este enlace puede participar escribiendo su nombre o de forma anónima.'
              : 'Desactivado: solo se puede participar con enlaces personales.')),
          d.links.open
            ? el('div', { class: 'row' },
                el('code', {}, d.links.open),
                el('button', { class: 'btn small', onclick: () => copy(d.links.open) }, 'Copiar'),
                el('button', { class: 'btn small ghost', onclick: () => patch({ mode: 'tokens' }) }, 'Desactivar'))
            : el('button', { class: 'btn small', onclick: () => patch({ mode: 'open' }) }, icon('plus'), 'Crear enlace general'))),
      el('div', { class: 'panel' },
        el('h2', {}, `Participantes (${d.participants.length})`),
        el('div', { class: 'row', style: { marginBottom: '16px' } },
          el('button', { class: 'btn', onclick: () => downloadWithKey(`${base}/links.csv`, `enlaces-${slug}.csv`) }, icon('download'), 'Descargar CSV'),
          el('button', { class: 'btn', onclick: () => copy(d.participants.map((p) => `${p.name}\t${p.link}`).join('\n')) }, 'Copiar nombres y enlaces'),
          el('button', { class: 'btn', onclick: () => copy(d.participants.filter((p) => !p.submittedAt).map((p) => `${p.name}\t${p.link}`).join('\n')) }, 'Copiar solo pendientes')),
        d.participants.length ? table : el('p', { class: 'muted' }, 'Aún no hay participantes.'),
        el('h2', { style: { margin: '32px 0 8px' } }, 'Añadir participantes'),
        newNames,
        el('button', { class: 'btn', style: { marginTop: '8px' }, onclick: async () => {
          try { await api(`${base}/participants`, { method: 'POST', body: { names: newNames.value } }); renderRound(slug); }
          catch (err) { toast(err.message); }
        } }, 'Añadir y generar enlaces')),
      el('div', { class: 'panel' },
        el('h2', {}, 'Mensaje para enviar'),
        el('p', { class: 'muted small' }, 'Usa {nombre} y {enlace}. El botón "Copiar mensaje" de cada fila lo rellena por ti.'),
        template)
    );
  }

  // ---------- banco de preguntas: exportar e importar CSV ----------
  async function renderQuestions() {
    const bank = await api('/api/admin/questions');
    questionsData = bank;
    const top = bank.questions.filter((q) => q.top10).length;
    const relCount = (bank.relations || []).length;

    const file = el('input', { type: 'file', accept: '.csv,text/csv', class: 'file-input' });
    const modeMerge = el('input', { type: 'radio', name: 'imode', value: 'merge', checked: true });
    const modeReplace = el('input', { type: 'radio', name: 'imode', value: 'replace' });
    const result = el('div', { class: 'import-result' });
    let csvText = '';

    const list = (label, ids) => ids.length
      ? el('div', { class: 'small' }, el('span', { style: { fontWeight: 500 } }, `${label} (${ids.length}): `), el('span', { class: 'muted' }, ids.join(', ')))
      : null;

    async function run(dryRun) {
      if (!csvText) { toast('Elige primero un fichero CSV'); return; }
      const mode = modeReplace.checked ? 'replace' : 'merge';
      try {
        const res = await api('/api/admin/questions/import', { method: 'POST', body: { csv: csvText, mode, dryRun } });
        if (!dryRun) { toast('Importación aplicada'); questionsData = null; return renderQuestions(); }
        const s = res.summary;
        const nothing = !s.added.length && !s.updated.length && !s.removed.length;
        window.TL.mount(result, el('div', { class: 'preview ok' },
          el('div', { style: { fontWeight: 500, marginBottom: '8px' } },
            mode === 'replace' ? 'Vista previa · reemplazar todo el banco' : 'Vista previa · añadir y actualizar'),
          el('p', { class: 'small', style: { marginBottom: '8px' } },
            nothing ? 'El CSV no cambia nada del banco actual.'
              : `Tras importar habrá ${s.total} preguntas en ${s.blocks} bloques, con ${s.relations} relaciones.`),
          list('Se añaden', s.added), list('Se actualizan', s.updated), list('Se quitan', s.removed),
          list('Sin cambios', s.unchanged),
          res.warnings.length ? el('ul', { class: 'small warn-list' }, res.warnings.map((w) => el('li', {}, w))) : null,
          el('div', { class: 'row', style: { marginTop: '16px' } },
            el('button', { class: 'btn primary', type: 'button', disabled: nothing, onclick: () => run(false) }, 'Aplicar importación'),
            el('button', { class: 'btn ghost', type: 'button', onclick: () => result.replaceChildren() }, 'Cancelar'))));
      } catch (err) {
        const errs = (err.data && err.data.errors) || [err.message];
        file.value = '';
        csvText = '';
        window.TL.mount(result, el('div', { class: 'preview err' },
          el('div', { style: { fontWeight: 500, marginBottom: '8px' } }, `No se puede importar: ${errs.length} ${errs.length === 1 ? 'error' : 'errores'}`),
          el('ul', { class: 'small' }, errs.slice(0, 50).map((e) => el('li', {}, e))),
          errs.length > 50 ? el('p', { class: 'small muted' }, `…y ${errs.length - 50} más.`) : null,
          el('p', { class: 'small muted', style: { margin: '8px 0 0' } }, 'No se ha cambiado nada. Corrige el fichero y vuelve a elegirlo.')));
      }
    }

    file.addEventListener('change', async () => {
      result.replaceChildren();
      const f = file.files[0];
      csvText = f ? await f.text() : '';
      if (csvText) run(true);
    });
    for (const r of [modeMerge, modeReplace]) r.addEventListener('change', () => { if (csvText) run(true); });

    window.TL.mount(app,
      headerWith('Preguntas', el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rondas')),
      el('div', { class: 'panel' },
        el('h2', {}, 'Banco de preguntas'),
        el('p', { class: 'muted small' }, `${bank.questions.length} preguntas en ${bank.blocks.length} bloques · ${top} en el Top 10 · ${relCount} relaciones`),
        el('div', { class: 'row' },
          el('a', { class: 'btn', href: '/api/questions.csv', download: 'preguntas-cafeteria.csv' }, icon('download'), 'Exportar CSV'),
          el('a', { class: 'btn ghost', href: '/', target: '_blank', rel: 'noopener' }, 'Ver en la página principal', icon('arrowRight')))),
      el('div', { class: 'panel' },
        el('h2', {}, 'Importar CSV'),
        el('p', { class: 'small', style: { color: 'var(--ink-2)' } },
          'Lo más cómodo es exportar el CSV, editarlo en una hoja de cálculo y volver a importarlo. Antes de aplicar nada verás una vista previa de los cambios.'),
        el('details', { class: 'csv-help small' },
          el('summary', {}, 'Formato del fichero'),
          el('ul', {},
            el('li', {}, el('code', {}, 'codigo'), ' identifica la pregunta (por ejemplo, EV-3). Obligatorio.'),
            el('li', {}, el('code', {}, 'bloque_codigo'), ' y ', el('code', {}, 'bloque'), ': código y nombre del bloque. El nombre solo hace falta en bloques nuevos.'),
            el('li', {}, el('code', {}, 'titulo'), ' y ', el('code', {}, 'pregunta'), ': título corto y texto completo. Obligatorios.'),
            el('li', {}, el('code', {}, 'top10'), ': "si" o "no".'),
            el('li', {}, el('code', {}, 'relacionadas'), ': códigos de otras preguntas separados por punto y coma. Las relaciones valen en los dos sentidos.'),
            el('li', {}, 'Se aceptan comas o puntos y coma como separador de columnas, en UTF-8.'))),
        el('div', { class: 'field', style: { marginTop: '24px' } },
          el('span', {}, 'Qué hacer con el banco actual'),
          el('label', { class: 'choice', style: { margin: '0 0 8px' } }, modeMerge,
            el('span', {}, el('b', { style: { fontWeight: 500, color: 'var(--ink)' } }, 'Añadir y actualizar. '),
              'Añade las preguntas nuevas y actualiza las que ya existen con el mismo código. No quita ninguna.')),
          el('label', { class: 'choice', style: { margin: 0 } }, modeReplace,
            el('span', {}, el('b', { style: { fontWeight: 500, color: 'var(--ink)' } }, 'Reemplazar todo. '),
              'El banco pasa a ser exactamente el del CSV y se quitan las que no estén. No deja quitar preguntas que use alguna ronda.'))),
        el('label', { class: 'field', style: { marginBottom: '16px' } }, el('span', {}, 'Fichero CSV'), file),
        result)
    );
  }

  // ---------- router ----------
  async function route() {
    if (!localStorage.getItem(KEY)) return renderLogin();
    const h = location.hash.replace(/^#/, '');
    try {
      if (h === 'new') await renderNew();
      else if (h === 'questions') await renderQuestions();
      else if (h.startsWith('round/')) await renderRound(decodeURIComponent(h.slice(6)));
      else await renderList();
    } catch (err) {
      if (err.status === 401 || err.status === 503) { localStorage.removeItem(KEY); return renderLogin(err.message); }
      window.TL.showError(app, err.message);
    }
  }
  window.addEventListener('hashchange', route);
  route();
})();
