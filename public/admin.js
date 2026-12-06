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
    return el('header', { class: 'top' },
      el('div', {}, el('div', { class: 'brand' }, 'CafeterIA · Administración'), el('h1', {}, 'Rondas')),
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
      header(el('a', { class: 'btn primary', href: '#new' }, icon('plus'), 'Nueva ronda')),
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
    const updateCount = () => { count.textContent = `${Object.values(checks).filter((c) => c.checked).length} seleccionadas`; };
    const setAll = (fn) => { for (const q of questions) checks[q.id].checked = fn(q); updateCount(); };

    const picker = el('div', {}, blocks.map((b) => el('div', { class: 'qpick-block' },
      el('h3', {}, b.name),
      el('div', { class: 'qpick' }, questions.filter((q) => q.block === b.id).map((q) => {
        const cb = el('input', { type: 'checkbox', value: q.id, checked: q.top10, onchange: updateCount });
        checks[q.id] = cb;
        return el('label', { title: q.text }, cb, el('span', {}, q.title), q.top10 ? el('span', { class: 'tag' }, 'Top 10') : null);
      })))));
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
        picker),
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

  // ---------- router ----------
  async function route() {
    if (!localStorage.getItem(KEY)) return renderLogin();
    const h = location.hash.replace(/^#/, '');
    try {
      if (h === 'new') await renderNew();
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
