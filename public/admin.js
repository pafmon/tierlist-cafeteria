(() => {
  const { api, el, toast, copy, fmtDate, icon, help } = window.TL;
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
  const HELP = {
    visibility: 'Quién puede abrir la página del ranking. "Público" también permite mostrar las puntuaciones en la página principal.',
    general: 'Un único enlace para todo el grupo: quien entra escribe su nombre (o participa de forma anónima, si lo permites) y obtiene su propia tier list.',
    anonymous: 'Quien entra por el enlace general puede marcar "participar de forma anónima": su opinión cuenta en el ranking, pero aparece como "Participante anónimo".',
    isDefault: 'El ranking por defecto es el que se muestra en la página principal: su mapa de preguntas, sus puntuaciones y el botón "Participa".',
    questions: 'Las preguntas que cada persona ordenará en este ranking. Cada ranking puede tener un conjunto distinto.',
    top10: 'Marca solo las preguntas señaladas como Top 10 en el banco.',
    all: 'Marca todas las preguntas del banco.',
    none: 'Desmarca todas las preguntas.',
    names: 'Se crea un enlace personal para cada nombre. Puedes añadir más participantes después.',
    title: 'Nombre del ranking. Aparece como título en la tier list, en el ranking y en la página principal.',
    desc: 'Texto corto que verá cada persona al abrir su tier list.',
    viewRanking: 'Abre la página pública del ranking en otra pestaña.',
    copyRanking: 'Copia el enlace de la página del ranking para compartirlo.',
    close: 'Al cerrar el ranking nadie puede cambiar su tier list; el ranking se sigue viendo. Puedes reabrirlo cuando quieras.',
    reopen: 'Vuelve a permitir que la gente cambie su tier list.',
    exportJson: 'Descarga un JSON con el ranking, todas las tier lists y las puntuaciones.',
    remove: 'Borra el ranking y todas sus tier lists. No se puede deshacer.',
    csvLinks: 'Descarga un CSV con el nombre, el enlace personal y el estado de cada participante.',
    copyAll: 'Copia los nombres y enlaces separados por tabulador, listos para pegar en una hoja de cálculo.',
    copyPending: 'Copia nombres y enlaces solo de quien aún no ha enviado su tier list.',
    copyLink: 'Copia el enlace personal de esta persona.',
    copyMsg: 'Copia el mensaje de abajo con el nombre y el enlace de esta persona ya rellenados.',
    addNames: 'Crea un enlace personal para cada nombre nuevo (uno por línea).',
    template: 'Plantilla para invitar por correo o mensajería. {nombre} y {enlace} se sustituyen al copiar el mensaje de cada persona.',
    editQuestions: 'Cambia las preguntas de este ranking. Las tier lists ya empezadas conservan las preguntas que sigan en el ranking.',
    bank: 'Gestiona el banco de preguntas común a todos los rankings: exportar e importar en CSV.',
    logout: 'Olvida la clave de administración en este navegador.',
  };
  const withHelp = (node, text) => el('span', { class: 'with-help' }, node, help(text));

  function header(...right) {
    return headerWith('Rankings', ...right);
  }
  function headerWith(title, ...right) {
    return el('header', { class: 'top' },
      el('div', {}, window.TL.brandLink('Administración'), el('h1', {}, title)),
      el('div', { class: 'row' }, ...right,
        withHelp(el('button', { class: 'btn ghost', onclick: () => { localStorage.removeItem(KEY); route(); } }, 'Salir'), HELP.logout)));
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
    window.TL.mount(app, window.TL.brandLink(), el('h1', { style: { marginBottom: '32px' } }, 'Administración'), form);
    input.focus();
  }

  // ---------- lista de rankings ----------
  async function renderList() {
    const rounds = await api('/api/admin/rounds');
    const makeDefault = async (slug) => {
      await api(`/api/admin/rounds/${encodeURIComponent(slug)}`, { method: 'PATCH', body: { isDefault: true } });
      toast('Ranking por defecto actualizado');
      renderList();
    };
    window.TL.mount(app,
      header(
        withHelp(el('a', { class: 'btn', href: '#questions' }, 'Preguntas'), HELP.bank),
        el('a', { class: 'btn primary', href: '#new' }, icon('plus'), 'Nuevo ranking')),
      rounds.length
        ? el('div', { class: 'panel' }, el('table', { class: 'grid' },
            el('thead', {}, el('tr', {},
              el('th', {}, 'Ranking'), el('th', {}, 'Preguntas'), el('th', {}, 'Enviadas'), el('th', {}, 'Estado'),
              el('th', {}, withHelp('Por defecto', HELP.isDefault)), el('th', {}, 'Creado'))),
            el('tbody', {}, rounds.map((r) => el('tr', {},
              el('td', {}, el('a', { href: `#round/${encodeURIComponent(r.slug)}` }, r.title)),
              el('td', {}, r.questionIds.length),
              el('td', {}, `${r.submitted}/${r.invited}`),
              el('td', {}, el('span', { class: 'badge' + (r.status === 'open' ? ' ok' : '') }, r.status === 'open' ? 'Abierto' : 'Cerrado')),
              el('td', {}, r.isDefault
                ? el('span', { class: 'tag' }, 'En la página principal')
                : el('button', { class: 'btn small ghost', onclick: () => makeDefault(r.slug) }, 'Usar por defecto')),
              el('td', { class: 'muted' }, fmtDate(r.createdAt)))))))
        : el('div', { class: 'panel' }, el('p', {}, 'Aún no hay rankings. '), el('a', { class: 'btn primary', href: '#new' }, 'Crear el primero'))
    );
  }

  // ---------- selector de preguntas (crear un ranking o editar sus preguntas) ----------
  function questionPicker(initial) {
    const { blocks, questions } = questionsData;
    const checks = {};
    const count = el('span', { class: 'muted small' });
    let pickView = 'list';
    let pickSelected = null;
    let related = null;
    let scoresPromise = null;
    let pickArea = null;
    const updateCount = () => { count.textContent = `${Object.values(checks).filter((c) => c.checked).length} seleccionadas`; refreshPickView(); };
    const setAll = (fn) => { for (const q of questions) checks[q.id].checked = fn(q); updateCount(); };

    const picker = el('div', {}, blocks.map((b) => el('div', { class: 'qpick-block' },
      el('h3', {}, b.name),
      el('div', { class: 'qpick' }, questions.filter((q) => q.block === b.id).map((q) => {
        const cb = el('input', { type: 'checkbox', value: q.id, checked: initial ? initial.includes(q.id) : q.top10, onchange: updateCount });
        checks[q.id] = cb;
        return el('label', { title: q.text }, cb, el('span', {}, q.title), q.top10 ? el('span', { class: 'tag' }, 'Top 10') : null);
      })))));
    pickArea = el('div', {}, picker);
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
          el('span', {}, el('i', { class: 'dot-solid', style: { background: 'var(--accent)' } }), 'Incluida en el ranking'),
          el('span', {}, el('i', { class: 'dot-hollow' }), 'No incluida')],
        mapHint: 'Cada punto es una pregunta del banco, agrupada por bloque. Las rellenas son las que entrarán en el ranking. Pulsa una para ver sus relaciones y añadirla o quitarla.',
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

    const node = el('div', { class: 'field' },
      el('span', { style: { display: 'inline' } }, withHelp(el('span', { style: { fontWeight: 500 } }, 'Preguntas'), HELP.questions)), ' ', count,
      el('div', { class: 'row', style: { margin: '8px 0 16px' } },
        withHelp(el('button', { type: 'button', class: 'btn small', onclick: () => setAll((q) => q.top10) }, 'Top 10'), HELP.top10),
        withHelp(el('button', { type: 'button', class: 'btn small', onclick: () => setAll(() => true) }, 'Lista larga (todas)'), HELP.all),
        withHelp(el('button', { type: 'button', class: 'btn small', onclick: () => setAll(() => false) }, 'Ninguna'), HELP.none)),
      el('div', { class: 'view-switch', style: { margin: '16px 0' } }, pickTabs),
      pickArea);
    return { node, selected: () => questions.filter((q) => checks[q.id].checked).map((q) => q.id) };
  }

  // Casillas de participación: enlace general y, si está activo, participación anónima.
  function participationChecks(open, anon, onChange) {
    const general = el('input', { type: 'checkbox', checked: open });
    const anonymous = el('input', { type: 'checkbox', checked: anon });
    const anonRow = el('label', { class: 'choice nested', hidden: !open }, anonymous,
      el('span', {}, withHelp(el('span', {}, 'Permitir participación anónima'), HELP.anonymous)));
    general.addEventListener('change', () => { anonRow.hidden = !general.checked; if (onChange) onChange({ mode: general.checked ? 'open' : 'tokens' }); });
    anonymous.addEventListener('change', () => { if (onChange) onChange({ allowAnonymous: anonymous.checked }); });
    const node = el('div', { class: 'checks' },
      el('label', { class: 'choice' }, general,
        el('span', {}, withHelp(el('span', {}, 'Permitir enlace general de participación'), HELP.general))),
      anonRow);
    return { node, value: () => ({ mode: general.checked ? 'open' : 'tokens', allowAnonymous: anonymous.checked }) };
  }

  // ---------- nuevo ranking ----------
  async function renderNew() {
    if (!questionsData) questionsData = await api('/api/admin/questions');
    const picker = questionPicker(null);
    const part = participationChecks(true, true);
    const title = el('input', { type: 'text', value: 'CafeterIA · ¿De qué debatimos?', maxlength: '80' });
    const desc = el('textarea', { style: { minHeight: '70px' }, maxlength: '500' }, 'Ordena las preguntas según cuánto te interesa debatirlas en las próximas sesiones.');
    const vis = el('select', {}, Object.entries(VIS_LABELS).map(([v, l]) => el('option', { value: v, selected: v === 'public' }, l)));
    const isDefault = el('input', { type: 'checkbox', checked: true });
    const names = el('textarea', { placeholder: 'Un nombre por línea\nAna García\nLuis Pérez' });
    const msg = el('p', { class: 'small' });

    const form = el('form', { class: 'panel', onsubmit: async (e) => {
      e.preventDefault();
      msg.textContent = 'Creando…';
      try {
        const res = await api('/api/admin/rounds', { method: 'POST', body: {
          title: title.value,
          description: desc.value,
          questionIds: picker.selected(),
          ...part.value(),
          rankingVisibility: vis.value,
          isDefault: isDefault.checked,
          names: names.value,
        } });
        location.hash = `#round/${encodeURIComponent(res.round.slug)}`;
      } catch (err) { msg.textContent = err.message; msg.style.color = 'var(--err)'; }
    } },
      el('h2', {}, 'Nuevo ranking'),
      el('label', { class: 'field' }, el('span', {}, withHelp('Título', HELP.title)), title),
      el('label', { class: 'field' }, el('span', {}, withHelp('Texto de bienvenida (opcional)', HELP.desc)), desc),
      picker.node,
      el('div', { class: 'field' }, el('span', {}, 'Participación'), part.node),
      el('label', { class: 'field' }, el('span', {}, withHelp('¿Quién ve el ranking?', HELP.visibility)), vis),
      el('label', { class: 'choice', style: { margin: '0 0 24px' } }, isDefault,
        el('span', {}, withHelp(el('span', {}, 'Usar como ranking por defecto en la página principal'), HELP.isDefault))),
      el('label', { class: 'field' }, el('span', {}, withHelp('Participantes con enlace personal (opcional)', HELP.names)), names),
      el('div', { class: 'row' }, el('button', { class: 'btn primary', type: 'submit' }, 'Crear ranking y generar enlaces'), el('a', { class: 'btn', href: '#' }, 'Cancelar')),
      msg);
    window.TL.mount(app, header(el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rankings')), form);
  }

  // ---------- editar las preguntas de un ranking ----------
  async function renderEditQuestions(slug) {
    if (!questionsData) questionsData = await api('/api/admin/questions');
    const d = await api(`/api/admin/rounds/${encodeURIComponent(slug)}`);
    const picker = questionPicker(d.round.questionIds);
    const msg = el('p', { class: 'small' });
    const form = el('form', { class: 'panel', onsubmit: async (e) => {
      e.preventDefault();
      try {
        await api(`/api/admin/rounds/${encodeURIComponent(slug)}`, { method: 'PATCH', body: { questionIds: picker.selected() } });
        toast('Preguntas guardadas');
        location.hash = `#round/${encodeURIComponent(slug)}`;
      } catch (err) { msg.textContent = err.message; msg.style.color = 'var(--err)'; }
    } },
      el('h2', {}, `Preguntas de «${window.TL.cleanTitle(d.round.title)}»`),
      el('p', { class: 'small muted' }, 'Las tier lists ya empezadas conservan la posición de las preguntas que sigan en el ranking; las nuevas aparecerán sin clasificar.'),
      picker.node,
      el('div', { class: 'row' }, el('button', { class: 'btn primary', type: 'submit' }, 'Guardar preguntas'), el('a', { class: 'btn', href: `#round/${encodeURIComponent(slug)}` }, 'Cancelar')),
      msg);
    window.TL.mount(app, header(el('a', { class: 'btn ghost', href: `#round/${encodeURIComponent(slug)}` }, icon('arrowLeft'), 'Volver al ranking')), form);
  }

  // ---------- detalle de un ranking ----------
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
          el('button', { class: 'btn small', title: HELP.copyLink, onclick: () => copy(p.link) }, 'Copiar enlace'),
          el('button', { class: 'btn small', title: HELP.copyMsg, onclick: () => copy(msgFor(p)) }, 'Copiar mensaje'),
          el('button', { class: 'btn small ghost danger icon-only', title: `Eliminar a ${p.name} y su tier list`, 'aria-label': `Eliminar a ${p.name}`, onclick: async () => {
            if (!confirm(`¿Eliminar a ${p.name} y su tier list?`)) return;
            await api(`/api/admin/ballots/${encodeURIComponent(p.token)}`, { method: 'DELETE' });
            renderRound(slug);
          } }, icon('x'))))))));

    const newNames = el('textarea', { style: { minHeight: '80px' }, placeholder: 'Un nombre por línea' });
    const vis = el('select', { style: { width: 'auto' }, onchange: (e) => patch({ rankingVisibility: e.target.value }) },
      Object.entries(VIS_LABELS).map(([v, l]) => el('option', { value: v, selected: r.rankingVisibility === v }, l)));
    const part = participationChecks(r.mode === 'open', r.allowAnonymous !== false, (body) => patch(body));
    const isDefault = el('input', { type: 'checkbox', checked: d.isDefault, disabled: d.isDefault,
      onchange: (e) => { if (e.target.checked) patch({ isDefault: true }); } });

    window.TL.mount(app,
      header(el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rankings')),
      el('div', { class: 'panel' },
        el('h2', {}, r.title),
        el('p', { class: 'muted small' }, `${r.questionIds.length} preguntas · ${submitted} de ${d.participants.length} listas enviadas · creado ${fmtDate(r.createdAt)}`),
        el('div', { class: 'row', style: { marginBottom: '24px' } },
          withHelp(el('a', { class: 'btn primary', href: d.links.ranking, target: '_blank', rel: 'noopener' }, icon('chart'), 'Ver ranking'), HELP.viewRanking),
          withHelp(el('button', { class: 'btn', onclick: () => copy(d.links.ranking) }, 'Copiar enlace del ranking'), HELP.copyRanking),
          r.status === 'open'
            ? withHelp(el('button', { class: 'btn', onclick: () => patch({ status: 'closed' }) }, icon('lock'), 'Cerrar ranking'), HELP.close)
            : withHelp(el('button', { class: 'btn', onclick: () => patch({ status: 'open' }) }, icon('unlock'), 'Reabrir ranking'), HELP.reopen),
          withHelp(el('button', { class: 'btn', onclick: () => downloadWithKey(`${base}/export.json`, `ranking-${slug}.json`) }, icon('download'), 'Exportar JSON'), HELP.exportJson),
          withHelp(el('button', { class: 'btn danger', onclick: async () => {
            if (!confirm('¿Eliminar el ranking y TODAS sus tier lists? No se puede deshacer.')) return;
            await api(base, { method: 'DELETE' });
            location.hash = '#';
          } }, 'Eliminar ranking'), HELP.remove)),
        el('div', { class: 'settings-grid' },
          el('div', { class: 'small', style: { fontWeight: 500 } }, 'Página principal'),
          el('label', { class: 'choice', style: { margin: 0 } }, isDefault,
            el('span', {}, withHelp(el('span', {}, d.isDefault ? 'Es el ranking por defecto' : 'Usar como ranking por defecto'), HELP.isDefault))),
          el('div', { class: 'small', style: { fontWeight: 500 } }, withHelp('Visibilidad', HELP.visibility)),
          vis,
          el('div', { class: 'small', style: { fontWeight: 500 } }, withHelp('Preguntas', HELP.editQuestions)),
          el('div', { class: 'row' }, el('span', { class: 'small muted' }, `${r.questionIds.length} preguntas`),
            el('a', { class: 'btn small', href: `#round/${encodeURIComponent(slug)}/questions` }, 'Editar preguntas')),
          el('div', { class: 'small', style: { fontWeight: 500 } }, 'Participación'),
          el('div', {}, part.node,
            d.links.open ? el('div', { class: 'row', style: { marginTop: '8px' } },
              el('code', {}, d.links.open),
              el('button', { class: 'btn small', onclick: () => copy(d.links.open) }, 'Copiar enlace general')) : null))),
      el('div', { class: 'panel' },
        el('h2', {}, `Participantes (${d.participants.length})`),
        el('div', { class: 'row', style: { marginBottom: '16px' } },
          withHelp(el('button', { class: 'btn', onclick: () => downloadWithKey(`${base}/links.csv`, `enlaces-${slug}.csv`) }, icon('download'), 'Descargar CSV'), HELP.csvLinks),
          withHelp(el('button', { class: 'btn', onclick: () => copy(d.participants.map((p) => `${p.name}\t${p.link}`).join('\n')) }, 'Copiar nombres y enlaces'), HELP.copyAll),
          withHelp(el('button', { class: 'btn', onclick: () => copy(d.participants.filter((p) => !p.submittedAt).map((p) => `${p.name}\t${p.link}`).join('\n')) }, 'Copiar solo pendientes'), HELP.copyPending)),
        d.participants.length ? table : el('p', { class: 'muted' }, 'Aún no hay participantes.'),
        el('h2', { style: { margin: '32px 0 8px' } }, withHelp('Añadir participantes', HELP.addNames)),
        newNames,
        el('button', { class: 'btn', style: { marginTop: '8px' }, onclick: async () => {
          try { await api(`${base}/participants`, { method: 'POST', body: { names: newNames.value } }); renderRound(slug); }
          catch (err) { toast(err.message); }
        } }, 'Añadir y generar enlaces')),
      el('div', { class: 'panel' },
        el('h2', {}, withHelp('Mensaje para enviar', HELP.template)),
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
      headerWith('Preguntas', el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rankings')),
      el('div', { class: 'panel' },
        el('h2', {}, 'Banco de preguntas'),
        el('p', { class: 'muted small' }, `${bank.questions.length} preguntas en ${bank.blocks.length} bloques · ${top} en el Top 10 · ${relCount} relaciones`),
        el('div', { class: 'row' },
          withHelp(el('a', { class: 'btn', href: '/api/questions.csv', download: 'preguntas-cafeteria.csv' }, icon('download'), 'Exportar CSV'),
            'Descarga todas las preguntas del banco (código, bloque, título, texto, Top 10 y relacionadas) en un CSV para editarlo en una hoja de cálculo.'),
          el('a', { class: 'btn ghost', href: '/', target: '_blank', rel: 'noopener' }, 'Ver en la página principal', icon('arrowRight')))),
      el('div', { class: 'panel' },
        el('h2', {}, withHelp('Importar CSV', 'Carga un CSV con preguntas. Antes de aplicar nada verás qué se añade, se actualiza o se quita.')),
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
              'El banco pasa a ser exactamente el del CSV y se quitan las que no estén. No deja quitar preguntas que use algún ranking.'))),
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
      else if (/^round\/.+\/questions$/.test(h)) await renderEditQuestions(decodeURIComponent(h.slice(6, -10)));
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
