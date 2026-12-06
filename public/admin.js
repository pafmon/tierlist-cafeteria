(() => {
  const { api, el, toast, copy, fmtDate, icon, help } = window.TL;
  const app = document.getElementById('app');
  const KEY = 'cafeteria:adminKey';
  const TEMPLATE_KEY = 'cafeteria:emailTemplate';
  const DEFAULT_TEMPLATE =
    'Hola, {nombre}:\n\nEstamos preparando las sesiones de debate de CafeterIA sobre IA y educación. ' +
    '¿Nos ayudas a elegir las preguntas? Solo tienes que ordenarlas en una tier list (son 5 minutos):\n\n{enlace}\n\n' +
    'El enlace es personal. Si tarda en cargar la primera vez, espera un minuto: el servidor se está despertando.\n\n¡Gracias!';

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
    top10: 'Marca solo las preguntas señaladas como Top 10.',
    all: 'Marca todas las preguntas.',
    none: 'Desmarca todas las preguntas.',
    names: 'Se crea un enlace personal para cada nombre. Puedes añadir más participantes después.',
    title: 'Nombre del ranking. Aparece como título en la tier list, en el ranking y en la página principal.',
    theme: 'De qué tratan las preguntas, por ejemplo "IA y educación". La página principal la usa en su resumen: "44 preguntas sobre IA y educación en 5 bloques…".',
    source: 'De dónde salen las preguntas del ranking nuevo: la plantilla de ejemplo o una copia de las de otro ranking. Puedes elegir solo algunas.',
    importNew: 'Crea un ranking a partir de un JSON con su nombre, temática, ajustes y preguntas (por ejemplo, uno exportado con "Exportar configuración").',
    exportConfig: 'Descarga un JSON con el nombre, la temática, los ajustes y todas las preguntas del ranking, con sus bloques y relaciones. Sirve para guardarlo, editarlo o crear otro igual.',
    importConfig: 'Sustituye el nombre, la temática, los ajustes y las preguntas de este ranking por los de un JSON. Los participantes se conservan.',
    blocks: 'Los bloques agrupan las preguntas por tema y les dan color en el mapa. Solo se puede quitar un bloque vacío.',
    qcode: 'Identifica la pregunta (por ejemplo, EV-3). No se puede cambiar una vez guardada, porque las tier lists lo usan.',
    relations: 'Preguntas que tratan el mismo dilema desde otro ángulo. Se dibujan como líneas en el mapa y valen en los dos sentidos.',
    qtop10: 'Las preguntas Top 10 se marcan en el mapa y se pueden seleccionar de golpe al crear un ranking.',
    desc: 'Texto corto que verá cada persona al abrir su tier list.',
    viewRanking: 'Abre la página pública del ranking en otra pestaña.',
    copyRanking: 'Copia el enlace de la página del ranking para compartirlo.',
    close: 'Al cerrar el ranking nadie puede cambiar su tier list; el ranking se sigue viendo. Puedes reabrirlo cuando quieras.',
    reopen: 'Vuelve a permitir que la gente cambie su tier list.',
    exportJson: 'Descarga un JSON con los resultados: el ranking, todas las tier lists y las puntuaciones.',
    remove: 'Borra el ranking y todas sus tier lists. No se puede deshacer.',
    csvLinks: 'Descarga un CSV con el nombre, el enlace personal y el estado de cada participante.',
    copyAll: 'Copia los nombres y enlaces separados por tabulador, listos para pegar en una hoja de cálculo.',
    copyPending: 'Copia nombres y enlaces solo de quien aún no ha enviado su tier list.',
    copyLink: 'Copia el enlace personal de esta persona.',
    copyMsg: 'Copia el mensaje de abajo con el nombre y el enlace de esta persona ya rellenados.',
    addNames: 'Crea un enlace personal para cada nombre nuevo (uno por línea).',
    template: 'Plantilla para invitar por correo o mensajería. {nombre} y {enlace} se sustituyen al copiar el mensaje de cada persona.',
    editQuestions: 'Edita las preguntas de este ranking, sus bloques y sus relaciones. Las tier lists ya empezadas conservan las preguntas que sigan en el ranking.',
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
        withHelp(el('a', { class: 'btn', href: '#import' }, icon('upload'), 'Importar ranking'), HELP.importNew),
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

  // ---------- utilidades de preguntas ----------
  // Copia de un conjunto de preguntas limitada a unas cuantas (con sus bloques y relaciones internas).
  function subset(bank, ids) {
    const want = new Set(ids);
    const questions = bank.questions.filter((q) => want.has(q.id));
    const used = new Set(questions.map((q) => q.block));
    return {
      blocks: bank.blocks.filter((b) => used.has(b.id)).map((b) => ({ id: b.id, name: b.name })),
      questions: questions.map((q) => ({ id: q.id, block: q.block, title: q.title, text: q.text, top10: Boolean(q.top10), related: (q.related || []).filter((r) => want.has(r)) })),
    };
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function bankSummary(bank) {
    const rel = bank.questions.reduce((n, q) => n + (q.related || []).length, 0) / 2;
    return `${plural(bank.questions.length, 'pregunta', 'preguntas')} en ${plural(bank.blocks.length, 'bloque', 'bloques')} · ${plural(rel, 'relación', 'relaciones')}`;
  }
  // Las preguntas de un ranking tal y como las guarda el servidor → con "related" en cada pregunta.
  function withRelated(round) {
    const map = Object.fromEntries(round.questions.map((q) => [q.id, []]));
    for (const [a, b] of round.relations || []) if (map[a] && map[b]) { map[a].push(b); map[b].push(a); }
    return { theme: round.theme || '', blocks: round.blocks, questions: round.questions.map((q) => ({ ...q, related: map[q.id].sort() })) };
  }

  // ---------- selector de preguntas (al crear un ranking a partir de otro o de la plantilla) ----------
  function questionPicker(bank, initial, scores) {
    const { blocks, questions } = bank;
    const checks = {};
    const count = el('span', { class: 'muted small' });
    let pickView = 'list';
    let pickSelected = null;
    let pickArea = null;
    const updateCount = () => { count.textContent = `${Object.values(checks).filter((c) => c.checked).length} de ${questions.length} seleccionadas`; refreshPickView(); };
    const setAll = (fn) => { for (const q of questions) checks[q.id].checked = fn(q); updateCount(); };

    const picker = el('div', {}, blocks.map((b) => el('div', { class: 'qpick-block' },
      el('h3', {}, b.name),
      el('div', { class: 'qpick' }, questions.filter((q) => q.block === b.id).map((q) => {
        const cb = el('input', { type: 'checkbox', value: q.id, checked: initial ? initial.includes(q.id) : true, onchange: updateCount });
        checks[q.id] = cb;
        return el('label', { title: q.text }, cb, el('span', {}, q.title), q.top10 ? el('span', { class: 'tag' }, 'Top 10') : null);
      })))));
    pickArea = el('div', {}, picker);
    const toggle = (id) => { checks[id].checked = !checks[id].checked; updateCount(); };
    function pickExplorer() {
      return window.TL.explorer({
        blocks, questions, scores, selected: pickSelected,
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
        mapHint: 'Cada punto es una pregunta, agrupada por bloque. Las rellenas son las que entrarán en el ranking. Pulsa una para ver sus relaciones y añadirla o quitarla.',
      });
    }
    function refreshPickView() {
      if (!pickArea || pickView === 'list') return;
      const y = window.scrollY;
      const ex = pickExplorer();
      pickArea.replaceChildren(pickView === 'blocks' ? ex.blocks() : ex.map());
      window.scrollTo(0, y);
    }
    const pickTabs = el('div', { class: 'tabs', role: 'tablist' });
    function renderPickTabs() {
      const btn = (id, label) => el('button', { type: 'button', class: 'btn' + (pickView === id ? ' active' : ''), role: 'tab',
        onclick: () => { pickView = id; renderPickTabs(); if (id === 'list') pickArea.replaceChildren(picker); else refreshPickView(); } }, label);
      pickTabs.replaceChildren(btn('list', 'Lista'), btn('blocks', 'Por bloques'), btn('map', 'Mapa de relaciones'));
    }
    renderPickTabs();
    updateCount();

    const node = el('div', {},
      el('div', { class: 'row', style: { margin: '8px 0 16px' } }, count,
        withHelp(el('button', { type: 'button', class: 'btn small', onclick: () => setAll(() => true) }, 'Todas'), HELP.all),
        withHelp(el('button', { type: 'button', class: 'btn small', onclick: () => setAll((q) => q.top10) }, 'Solo Top 10'), HELP.top10),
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
    const [template, rounds] = await Promise.all([api('/api/admin/template'), api('/api/admin/rounds')]);
    const sources = [{ key: 'template', label: `Plantilla de ejemplo: ${template.theme} (${template.questions.length} preguntas)`, load: async () => template }]
      .concat(rounds.map((r) => ({ key: r.slug, label: `Copiar de «${window.TL.cleanTitle(r.title)}» (${r.questionIds.length} preguntas)`,
        load: async () => withRelated((await api(`/api/admin/rounds/${encodeURIComponent(r.slug)}`)).round) })));
    const source = el('select', {}, sources.map((s) => el('option', { value: s.key }, s.label)));
    const pickBox = el('div', {}, el('p', { class: 'muted small' }, 'Cargando preguntas…'));
    let picker = null;
    let sourceBank = null;
    const part = participationChecks(true, true);
    const title = el('input', { type: 'text', value: 'CafeterIA · ¿De qué debatimos?', maxlength: '80' });
    const theme = el('input', { type: 'text', value: template.theme, maxlength: '120', placeholder: 'Por ejemplo: IA y educación' });
    const desc = el('textarea', { style: { minHeight: '70px' }, maxlength: '500' }, 'Ordena las preguntas según cuánto te interesa debatirlas en las próximas sesiones.');
    const vis = el('select', {}, Object.entries(VIS_LABELS).map(([v, l]) => el('option', { value: v, selected: v === 'public' }, l)));
    const isDefault = el('input', { type: 'checkbox', checked: true });
    const names = el('textarea', { placeholder: 'Un nombre por línea\nAna García\nLuis Pérez' });
    const msg = el('p', { class: 'small' });

    async function loadSource() {
      const s = sources.find((x) => x.key === source.value);
      sourceBank = await s.load();
      if (s.key !== 'template' && sourceBank.theme) theme.value = sourceBank.theme;
      const scores = s.key === 'template' ? null : api(`/api/scores?slug=${encodeURIComponent(s.key)}`, { admin: true }).catch(() => null);
      picker = questionPicker(sourceBank, null, scores);
      pickBox.replaceChildren(picker.node);
    }
    source.addEventListener('change', loadSource);
    loadSource();

    const form = el('form', { class: 'panel', onsubmit: async (e) => {
      e.preventDefault();
      if (!picker) return;
      msg.textContent = 'Creando…';
      msg.style.color = '';
      try {
        const bank = subset(sourceBank, picker.selected());
        const res = await api('/api/admin/rounds', { method: 'POST', body: {
          title: title.value, theme: theme.value, description: desc.value, ...bank,
          ...part.value(), rankingVisibility: vis.value, isDefault: isDefault.checked, names: names.value,
        } });
        location.hash = `#round/${encodeURIComponent(res.round.slug)}`;
      } catch (err) { msg.textContent = err.message; msg.style.color = 'var(--err)'; }
    } },
      el('h2', {}, 'Nuevo ranking'),
      el('label', { class: 'field' }, el('span', {}, withHelp('Nombre', HELP.title)), title),
      el('label', { class: 'field' }, el('span', {}, withHelp('Temática', HELP.theme)), theme),
      el('label', { class: 'field' }, el('span', {}, withHelp('Texto de bienvenida (opcional)', HELP.desc)), desc),
      el('div', { class: 'field' },
        el('span', {}, withHelp('Preguntas de partida', HELP.source)), source,
        el('p', { class: 'small muted', style: { margin: '8px 0 0' } }, 'Las preguntas se copian al ranking. Después puedes editarlas, añadir otras o cambiar bloques y relaciones sin afectar a otros rankings.'),
        pickBox),
      el('div', { class: 'field' }, el('span', {}, 'Participación'), part.node),
      el('label', { class: 'field' }, el('span', {}, withHelp('¿Quién ve el ranking?', HELP.visibility)), vis),
      el('label', { class: 'choice', style: { margin: '0 0 24px' } }, isDefault,
        el('span', {}, withHelp(el('span', {}, 'Usar como ranking por defecto en la página principal'), HELP.isDefault))),
      el('label', { class: 'field' }, el('span', {}, withHelp('Participantes con enlace personal (opcional)', HELP.names)), names),
      el('div', { class: 'row' }, el('button', { class: 'btn primary', type: 'submit' }, 'Crear ranking'), el('a', { class: 'btn', href: '#' }, 'Cancelar')),
      msg);
    window.TL.mount(app, header(el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rankings')), form);
  }

  // ---------- importar un JSON (ranking nuevo o sustituir la configuración de uno existente) ----------
  function importPanel({ intro, run, describe, applyLabel, done }) {
    const file = el('input', { type: 'file', accept: '.json,application/json', class: 'file-input' });
    const result = el('div', { class: 'import-result' });
    let config = null;
    const showErrors = (errs) => {
      file.value = '';
      config = null;
      window.TL.mount(result, el('div', { class: 'preview err' },
        el('div', { style: { fontWeight: 500, marginBottom: '8px' } }, `No se puede importar: ${plural(errs.length, 'error', 'errores')}`),
        el('ul', { class: 'small' }, errs.slice(0, 50).map((e) => el('li', {}, e))),
        errs.length > 50 ? el('p', { class: 'small muted' }, `…y ${errs.length - 50} más.`) : null,
        el('p', { class: 'small muted', style: { margin: '8px 0 0' } }, 'No se ha cambiado nada. Corrige el fichero y vuelve a elegirlo.')));
    };
    file.addEventListener('change', async () => {
      result.replaceChildren();
      const f = file.files[0];
      if (!f) return;
      try { config = JSON.parse(await f.text()); } catch { return showErrors(['El fichero no es un JSON válido']); }
      try {
        const res = await run(config, true);
        window.TL.mount(result, el('div', { class: 'preview ok' },
          describe(res.summary),
          res.warnings.length ? el('ul', { class: 'small warn-list' }, res.warnings.map((w) => el('li', {}, w))) : null,
          el('div', { class: 'row', style: { marginTop: '16px' } },
            el('button', { class: 'btn primary', type: 'button', onclick: async () => {
              try { done(await run(config, false)); } catch (err) { showErrors((err.data && err.data.errors) || [err.message]); }
            } }, applyLabel),
            el('button', { class: 'btn ghost', type: 'button', onclick: () => { file.value = ''; result.replaceChildren(); } }, 'Cancelar'))));
      } catch (err) { showErrors((err.data && err.data.errors) || [err.message]); }
    });
    return el('div', { class: 'panel' },
      el('p', { class: 'small', style: { color: 'var(--ink-2)' } }, intro),
      el('details', { class: 'csv-help small' },
        el('summary', {}, 'Formato del fichero'),
        el('ul', {},
          el('li', {}, el('code', {}, 'title'), ', ', el('code', {}, 'theme'), ' y ', el('code', {}, 'description'), ': nombre, temática y texto de bienvenida del ranking.'),
          el('li', {}, el('code', {}, 'settings'), ': ', el('code', {}, 'generalLink'), ', ', el('code', {}, 'allowAnonymous'), ' (true o false) y ', el('code', {}, 'rankingVisibility'), ' (public, afterSubmit o admin).'),
          el('li', {}, el('code', {}, 'blocks'), ': lista de bloques con ', el('code', {}, 'id'), ' y ', el('code', {}, 'name'), '.'),
          el('li', {}, el('code', {}, 'questions'), ': cada pregunta con ', el('code', {}, 'id'), ', ', el('code', {}, 'block'), ', ', el('code', {}, 'title'), ', ', el('code', {}, 'text'), ', ', el('code', {}, 'top10'), ' y ', el('code', {}, 'related'), ' (códigos de las preguntas relacionadas; valen en los dos sentidos).'),
          el('li', {}, 'Lo más cómodo es partir de "Exportar configuración" de un ranking.'))),
      el('label', { class: 'field', style: { margin: '24px 0 16px' } }, el('span', {}, 'Fichero JSON'), file),
      result);
  }
  const listIds = (label, ids, warn) => ids.length
    ? el('div', { class: 'small', style: warn ? { color: 'var(--warn)' } : null }, el('span', { style: { fontWeight: 500 } }, `${label} (${ids.length}): `), ids.join(', '))
    : null;

  async function renderImportNew() {
    const isDefault = el('input', { type: 'checkbox' });
    window.TL.mount(app,
      headerWith('Importar ranking', el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rankings')),
      importPanel({
        intro: 'Crea un ranking nuevo a partir de un JSON con su nombre, temática, ajustes y preguntas (con sus bloques y relaciones). Antes de crear nada verás un resumen.',
        run: (config, dryRun) => api('/api/admin/rounds/import', { method: 'POST', body: { config, dryRun, isDefault: isDefault.checked } }),
        describe: (s) => el('div', {},
          el('div', { style: { fontWeight: 500, marginBottom: '8px' } }, `Vista previa · «${s.title}»`),
          el('p', { class: 'small', style: { margin: '0 0 12px' } }, `${s.theme ? `Temática: ${s.theme}. ` : 'Sin temática. '}${plural(s.total, 'pregunta', 'preguntas')} en ${plural(s.blocks, 'bloque', 'bloques')}, con ${plural(s.relations, 'relación', 'relaciones')}.`),
          el('label', { class: 'choice', style: { margin: 0 } }, isDefault, el('span', {}, 'Usar como ranking por defecto en la página principal'))),
        applyLabel: 'Crear ranking',
        done: (res) => { toast('Ranking importado'); location.hash = `#round/${encodeURIComponent(res.round.slug)}`; },
      }));
  }

  async function renderImportInto(slug) {
    const d = await api(`/api/admin/rounds/${encodeURIComponent(slug)}`);
    const back = `#round/${encodeURIComponent(slug)}`;
    window.TL.mount(app,
      headerWith('Importar configuración', el('a', { class: 'btn ghost', href: back }, icon('arrowLeft'), 'Volver al ranking')),
      importPanel({
        intro: `Sustituye el nombre, la temática, los ajustes y las preguntas de «${window.TL.cleanTitle(d.round.title)}» por los del JSON. Los participantes y sus tier lists se conservan.`,
        run: (config, dryRun) => api(`/api/admin/rounds/${encodeURIComponent(slug)}/config`, { method: 'PUT', body: { config, dryRun } }),
        describe: (s) => el('div', {},
          el('div', { style: { fontWeight: 500, marginBottom: '8px' } }, 'Vista previa'),
          el('p', { class: 'small', style: { margin: '0 0 8px' } }, `Tras importar habrá ${plural(s.total, 'pregunta', 'preguntas')} en ${plural(s.blocks, 'bloque', 'bloques')}, con ${plural(s.relations, 'relación', 'relaciones')}.`),
          listIds('Se añaden', s.added), listIds('Se quitan', s.removed),
          s.removedWithVotes.length ? el('p', { class: 'small', style: { color: 'var(--warn)', margin: '8px 0 0' } }, `Atención: ${plural(s.removedWithVotes.length, 'pregunta que se quita ya tiene', 'preguntas que se quitan ya tienen')} votos (${s.removedWithVotes.join(', ')}). Esos votos dejarán de contar.`) : null),
        applyLabel: 'Aplicar importación',
        done: () => { toast('Configuración importada'); location.hash = back; },
      }));
  }

  // ---------- editar las preguntas de un ranking: bloques, preguntas y relaciones ----------
  async function renderEditQuestions(slug) {
    const d = await api(`/api/admin/rounds/${encodeURIComponent(slug)}`);
    const back = `#round/${encodeURIComponent(slug)}`;
    const original = new Set(d.round.questionIds);
    const originalBlocks = new Set(d.round.blocks.map((b) => b.id));
    const state = {
      blocks: d.round.blocks.map((b) => ({ ...b })),
      questions: d.round.questions.map((q) => ({ id: q.id, block: q.block, title: q.title, text: q.text, top10: Boolean(q.top10) })),
      rel: new Set((d.round.relations || []).map(([a, b]) => (a < b ? `${a}|${b}` : `${b}|${a}`))),
    };
    let editing = null;
    let view = 'list';
    let dirty = false;
    const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const relatedOf = (id) => [...state.rel].map((k) => k.split('|')).filter(([a, b]) => a === id || b === id).map(([a, b]) => (a === id ? b : a)).sort();
    const touch = () => { dirty = true; paint(); };
    const nextCode = (prefix) => { let n = 1; while (state.questions.some((q) => q.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; };
    const blockName = (id) => (state.blocks.find((b) => b.id === id) || {}).name || id;

    const blocksBox = el('div');
    const listBox = el('div');
    const summary = el('p', { class: 'muted small' });
    const msg = el('p', { class: 'small' });

    function paintBlocks() {
      blocksBox.replaceChildren(
        el('div', { class: 'block-edit' }, state.blocks.map((b) => {
          const n = state.questions.filter((q) => q.block === b.id).length;
          return el('div', { class: 'block-row' },
            originalBlocks.has(b.id)
              ? el('code', {}, b.id)
              : el('input', { type: 'text', class: 'code-input', value: b.id, maxlength: '32', 'aria-label': 'Código del bloque', onchange: (e) => {
                const v = e.target.value.trim();
                if (!v || state.blocks.some((x) => x !== b && x.id === v)) { toast('Ese código no es válido o ya existe'); e.target.value = b.id; return; }
                for (const q of state.questions) if (q.block === b.id) q.block = v;
                b.id = v; touch();
              } }),
            el('input', { type: 'text', value: b.name, maxlength: '120', 'aria-label': 'Nombre del bloque', oninput: (e) => { b.name = e.target.value; dirty = true; } , onchange: () => paint() }),
            el('span', { class: 'muted small' }, plural(n, 'pregunta', 'preguntas')),
            el('button', { type: 'button', class: 'btn small ghost danger icon-only', disabled: n > 0, title: n ? 'Mueve o quita antes sus preguntas' : 'Quitar el bloque', 'aria-label': `Quitar el bloque ${b.name}`,
              onclick: () => { state.blocks = state.blocks.filter((x) => x !== b); touch(); } }, icon('x')));
        })),
        el('button', { type: 'button', class: 'btn small', style: { marginTop: '12px' }, onclick: () => {
          let n = state.blocks.length + 1; while (state.blocks.some((b) => b.id === `B${n}`)) n++;
          state.blocks.push({ id: `B${n}`, name: 'Nuevo bloque' }); touch();
        } }, icon('plus'), 'Añadir bloque'));
    }

    function questionForm(q) {
      const isNew = !original.has(q.id);
      const code = el('input', { type: 'text', value: q.id, maxlength: '32', disabled: !isNew });
      const block = el('select', {}, state.blocks.map((b) => el('option', { value: b.id, selected: b.id === q.block }, `${b.id} · ${b.name}`)));
      const title = el('input', { type: 'text', value: q.title, maxlength: '120' });
      const text = el('textarea', { style: { minHeight: '70px' }, maxlength: '1000' }, q.text);
      const top = el('input', { type: 'checkbox', checked: q.top10 });
      const others = state.questions.filter((o) => o !== q);
      const relBox = el('div', { class: 'qrel' });
      const paintRel = () => {
        const rel = relatedOf(q.id);
        const addSel = el('select', { class: 'rel-add', onchange: (e) => { if (e.target.value) { state.rel.add(key(q.id, e.target.value)); dirty = true; paintRel(); } } },
          el('option', { value: '' }, 'Añadir relación…'),
          state.blocks.map((b) => el('optgroup', { label: b.name },
            others.filter((o) => o.block === b.id && !rel.includes(o.id)).map((o) => el('option', { value: o.id }, `${o.id} · ${o.title}`)))));
        relBox.replaceChildren(
          ...(rel.length ? rel.map((id) => el('span', { class: 'chip' }, `${id} · ${(state.questions.find((x) => x.id === id) || {}).title || ''}`,
            el('button', { type: 'button', class: 'chip-x', 'aria-label': `Quitar la relación con ${id}`, onclick: () => { state.rel.delete(key(q.id, id)); dirty = true; paintRel(); } }, icon('x', 12))))
            : [el('span', { class: 'muted small' }, 'Sin relaciones')]),
          addSel);
      };
      paintRel();
      const apply = () => {
        const newId = code.value.trim();
        if (isNew && newId !== q.id) {
          if (!newId || state.questions.some((o) => o !== q && o.id === newId)) { toast('Ese código no es válido o ya existe'); return false; }
          state.rel = new Set([...state.rel].map((k) => k.split('|').map((x) => (x === q.id ? newId : x))).map(([a, b]) => key(a, b)));
          q.id = newId;
        }
        Object.assign(q, { block: block.value, title: title.value.trim(), text: text.value.trim(), top10: top.checked });
        return true;
      };
      return el('div', { class: 'qedit' },
        el('div', { class: 'qedit-grid' },
          el('label', { class: 'field' }, el('span', {}, withHelp('Código', HELP.qcode)), code),
          el('label', { class: 'field' }, el('span', {}, 'Bloque'), block),
          el('label', { class: 'field wide' }, el('span', {}, 'Título corto'), title),
          el('label', { class: 'field wide' }, el('span', {}, 'Pregunta'), text),
          el('div', { class: 'field wide' }, el('span', {}, withHelp('Relacionada con', HELP.relations)), relBox),
          el('label', { class: 'choice wide', style: { margin: 0 } }, top, el('span', {}, withHelp(el('span', {}, 'Marcar como Top 10'), HELP.qtop10)))),
        el('div', { class: 'row', style: { marginTop: '16px' } },
          el('button', { type: 'button', class: 'btn primary small', onclick: () => { if (apply()) { editing = null; touch(); } } }, 'Listo'),
          el('button', { type: 'button', class: 'btn small ghost', onclick: () => { editing = null; paint(); } }, 'Cancelar')));
    }

    function paintList() {
      if (view === 'map') {
        const bank = { blocks: state.blocks, questions: state.questions.map((q) => ({ ...q, related: relatedOf(q.id) })) };
        const ex = window.TL.explorer({ ...bank, mapHint: 'Vista previa del mapa con los cambios sin guardar. Pulsa una pregunta para ver sus relaciones.' });
        listBox.replaceChildren(state.questions.length ? ex.map() : el('p', { class: 'muted' }, 'Sin preguntas.'));
        return;
      }
      listBox.replaceChildren(...state.blocks.map((b) => el('div', { class: 'qpick-block' },
        el('h3', {}, `${b.id} · ${b.name}`),
        el('ol', { class: 'qedit-list' }, state.questions.filter((q) => q.block === b.id).map((q) => el('li', {},
          editing === q ? questionForm(q) : el('div', { class: 'qedit-row' },
            el('span', { class: 'qid' }, q.id),
            el('div', { class: 'qbody' },
              el('div', { class: 'qhead' }, el('span', { class: 'qtitle' }, q.title || el('em', { class: 'muted' }, 'Sin título')),
                q.top10 ? el('span', { class: 'tag' }, 'Top 10') : null,
                original.has(q.id) ? null : el('span', { class: 'tag' }, 'Nueva')),
              el('p', { class: 'qtext' }, q.text || el('em', { class: 'muted' }, 'Sin texto')),
              el('p', { class: 'small muted', style: { margin: '4px 0 0' } }, relatedOf(q.id).length ? `Relacionada con ${relatedOf(q.id).join(', ')}` : 'Sin relaciones')),
            el('div', { class: 'row qedit-actions' },
              el('button', { type: 'button', class: 'btn small', onclick: () => { editing = q; paint(); } }, 'Editar'),
              el('button', { type: 'button', class: 'btn small ghost danger icon-only', title: 'Quitar la pregunta', 'aria-label': `Quitar ${q.id}`, onclick: () => {
                state.questions = state.questions.filter((x) => x !== q);
                state.rel = new Set([...state.rel].filter((k) => !k.split('|').includes(q.id)));
                touch();
              } }, icon('x'))))))),
        el('button', { type: 'button', class: 'btn small', onclick: () => {
          const q = { id: nextCode(b.id), block: b.id, title: '', text: '', top10: false };
          state.questions.push(q); editing = q; touch();
        } }, icon('plus'), `Añadir pregunta a ${b.name}`))));
    }

    const tabs = el('div', { class: 'tabs', role: 'tablist' });
    function paintTabs() {
      const btn = (id, label) => el('button', { type: 'button', class: 'btn' + (view === id ? ' active' : ''), role: 'tab', onclick: () => { view = id; editing = null; paint(); } }, label);
      tabs.replaceChildren(btn('list', 'Editar'), btn('map', 'Vista previa del mapa'));
    }
    function paint() {
      const rel = state.rel.size;
      summary.textContent = `${plural(state.questions.length, 'pregunta', 'preguntas')} en ${plural(state.blocks.length, 'bloque', 'bloques')} · ${plural(rel, 'relación', 'relaciones')}${dirty ? ' · cambios sin guardar' : ''}`;
      const y = window.scrollY;
      paintBlocks(); paintTabs(); paintList();
      window.scrollTo(0, y);
    }

    async function save() {
      const removed = [...original].filter((id) => !state.questions.some((q) => q.id === id));
      if (removed.length && !confirm(`Vas a quitar ${plural(removed.length, 'pregunta', 'preguntas')} (${removed.join(', ')}). Si alguien ya las había colocado en su tier list, esos votos dejarán de contar. ¿Guardar?`)) return;
      const questions = state.questions.map((q) => ({ ...q, related: relatedOf(q.id) }));
      try {
        await api(`/api/admin/rounds/${encodeURIComponent(slug)}`, { method: 'PATCH', body: { blocks: state.blocks, questions } });
        dirty = false;
        toast('Preguntas guardadas');
        location.hash = back;
      } catch (err) {
        const errs = (err.data && err.data.errors) || [err.message];
        window.TL.mount(msg, el('div', { class: 'preview err' }, el('ul', { class: 'small' }, errs.slice(0, 20).map((e) => el('li', {}, e)))));
      }
    }

    paint();
    window.TL.mount(app,
      headerWith('Preguntas', el('a', { class: 'btn ghost', href: back }, icon('arrowLeft'), 'Volver al ranking')),
      el('div', { class: 'panel' },
        el('h2', {}, `Preguntas de «${window.TL.cleanTitle(d.round.title)}»`),
        summary,
        el('p', { class: 'small', style: { color: 'var(--ink-2)' } }, 'Estas preguntas son solo de este ranking. Los cambios no se aplican hasta que pulses "Guardar cambios".'),
        el('h3', { class: 'subhead' }, withHelp('Bloques', HELP.blocks)),
        blocksBox),
      el('div', { class: 'panel' },
        el('div', { class: 'toolbar', style: { marginBottom: '16px' } }, el('h2', { style: { margin: 0 } }, 'Preguntas y relaciones'), tabs),
        listBox),
      el('div', { class: 'panel save-bar' },
        el('div', { class: 'row' },
          el('button', { class: 'btn primary', type: 'button', onclick: save }, 'Guardar cambios'),
          el('a', { class: 'btn', href: back }, 'Cancelar')),
        msg));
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
    const nameIn = el('input', { type: 'text', value: r.title, maxlength: '80' });
    const themeIn = el('input', { type: 'text', value: r.theme || '', maxlength: '120', placeholder: 'Por ejemplo: IA y educación' });
    const saveTexts = el('button', { class: 'btn small', type: 'button', onclick: () => patch({ title: nameIn.value, theme: themeIn.value }) }, 'Guardar');
    const bank = withRelated(r);
    // Por qué la página principal no muestra el botón "Participa" de este ranking.
    const ctaNote = !d.isDefault ? null
      : r.status !== 'open' ? 'El ranking está cerrado: la página principal no muestra el botón "Participa".'
        : r.mode !== 'open' ? 'Sin enlace general, la página principal no muestra el botón "Participa".' : null;

    window.TL.mount(app,
      header(el('a', { class: 'btn ghost', href: '#' }, icon('arrowLeft'), 'Rankings')),
      el('div', { class: 'panel' },
        el('h2', {}, r.title),
        el('p', { class: 'muted small' }, `${r.theme ? `${r.theme} · ` : ''}${r.questionIds.length} preguntas · ${submitted} de ${d.participants.length} listas enviadas · creado ${fmtDate(r.createdAt)}`),
        el('div', { class: 'row', style: { marginBottom: '24px' } },
          withHelp(el('a', { class: 'btn primary', href: d.links.ranking, target: '_blank', rel: 'noopener' }, icon('chart'), 'Ver ranking'), HELP.viewRanking),
          withHelp(el('button', { class: 'btn', onclick: () => copy(d.links.ranking) }, 'Copiar enlace del ranking'), HELP.copyRanking),
          r.status === 'open'
            ? withHelp(el('button', { class: 'btn', onclick: () => patch({ status: 'closed' }) }, icon('lock'), 'Cerrar ranking'), HELP.close)
            : withHelp(el('button', { class: 'btn', onclick: () => patch({ status: 'open' }) }, icon('unlock'), 'Reabrir ranking'), HELP.reopen),
          withHelp(el('button', { class: 'btn', onclick: () => downloadWithKey(`${base}/export.json`, `ranking-${slug}.json`) }, icon('download'), 'Exportar resultados'), HELP.exportJson),
          withHelp(el('button', { class: 'btn danger', onclick: async () => {
            if (!confirm('¿Eliminar el ranking y TODAS sus tier lists? No se puede deshacer.')) return;
            await api(base, { method: 'DELETE' });
            location.hash = '#';
          } }, 'Eliminar ranking'), HELP.remove)),
        el('div', { class: 'settings-grid' },
          el('div', { class: 'small', style: { fontWeight: 500 } }, withHelp('Nombre y temática', HELP.theme)),
          el('div', { class: 'row texts-row' }, nameIn, themeIn, saveTexts),
          el('div', { class: 'small', style: { fontWeight: 500 } }, 'Página principal'),
          el('div', {},
            el('label', { class: 'choice', style: { margin: 0 } }, isDefault,
              el('span', {}, withHelp(el('span', {}, d.isDefault ? 'Es el ranking por defecto' : 'Usar como ranking por defecto'), HELP.isDefault))),
            ctaNote ? el('p', { class: 'small', style: { color: 'var(--warn)', margin: '4px 0 0 24px' } }, ctaNote) : null),
          el('div', { class: 'small', style: { fontWeight: 500 } }, withHelp('Visibilidad', HELP.visibility)),
          vis,
          el('div', { class: 'small', style: { fontWeight: 500 } }, withHelp('Preguntas', HELP.editQuestions)),
          el('div', { class: 'row' }, el('span', { class: 'small muted' }, bankSummary(bank)),
            el('a', { class: 'btn small', href: `#round/${encodeURIComponent(slug)}/questions` }, 'Editar preguntas'),
            withHelp(el('button', { class: 'btn small', type: 'button', onclick: () => downloadWithKey(`${base}/config.json`, `configuracion-${slug}.json`) }, icon('download'), 'Exportar configuración'), HELP.exportConfig),
            withHelp(el('a', { class: 'btn small', href: `#round/${encodeURIComponent(slug)}/import` }, icon('upload'), 'Importar configuración'), HELP.importConfig)),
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

  // ---------- router ----------
  async function route() {
    if (!localStorage.getItem(KEY)) return renderLogin();
    const h = location.hash.replace(/^#/, '');
    try {
      if (h === 'new') await renderNew();
      else if (h === 'import') await renderImportNew();
      else if (/^round\/.+\/questions$/.test(h)) await renderEditQuestions(decodeURIComponent(h.slice(6, -10)));
      else if (/^round\/.+\/import$/.test(h)) await renderImportInto(decodeURIComponent(h.slice(6, -7)));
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
