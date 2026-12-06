// Utilidades compartidas por todas las páginas.
window.TL = (() => {
  const TIER_COLORS = { S: 'var(--tier-S)', A: 'var(--tier-A)', B: 'var(--tier-B)', C: 'var(--tier-C)', D: 'var(--tier-D)' };
  const TIER_INKS = { S: 'var(--tier-S-ink)', A: 'var(--tier-A-ink)', B: 'var(--tier-B-ink)', C: 'var(--tier-C-ink)', D: 'var(--tier-D-ink)' };

  // Iconos de línea (trazos de Lucide, licencia ISC), monocromos con currentColor.
  const ICONS = {
    info: ['circle:12,12,10', 'M12 16v-4', 'M12 8h.01'],
    refresh: ['M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'],
    presentation: ['M2 3h20', 'M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3', 'm7 21 5-5 5 5'],
    check: ['M20 6 9 17l-5-5'],
    arrowRight: ['M5 12h14', 'm12 5 7 7-7 7'],
    arrowLeft: ['m12 19-7-7 7-7', 'M19 12H5'],
    plus: ['M5 12h14', 'M12 5v14'],
    x: ['M18 6 6 18', 'm6 6 12 12'],
    download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5', 'M12 15V3'],
    upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm17 8-5-5-5 5', 'M12 3v12'],
    lock: ['M7 11V7a5 5 0 0 1 10 0v4', 'rect:3,11,18,11,2'],
    unlock: ['M7 11V7a5 5 0 0 1 9.9-1', 'rect:3,11,18,11,2'],
    chart: ['M3 3v16a2 2 0 0 0 2 2h16', 'M18 17V9', 'M13 17V5', 'M8 17v-3'],
    help: ['circle:12,12,10', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'],
    trash: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'],
  };
  function icon(name, size = 16) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ico' })) svg.setAttribute(k, v);
    for (const d of ICONS[name] || []) {
      let node;
      if (d.startsWith('circle:')) {
        const [cx, cy, r] = d.slice(7).split(',');
        node = document.createElementNS(NS, 'circle'); node.setAttribute('cx', cx); node.setAttribute('cy', cy); node.setAttribute('r', r);
      } else if (d.startsWith('rect:')) {
        const [x, y, w, h, rx] = d.slice(5).split(',');
        node = document.createElementNS(NS, 'rect');
        for (const [k, v] of Object.entries({ x, y, width: w, height: h, rx })) node.setAttribute(k, v);
      } else {
        node = document.createElementNS(NS, 'path'); node.setAttribute('d', d);
      }
      svg.append(node);
    }
    return svg;
  }

  // Logotipo de CafeterIA con enlace a la página principal (en todas las páginas).
  function logoMark(size = 24) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 32 32', 'aria-hidden': 'true', class: 'logo-mark' })) svg.setAttribute(k, v);
    svg.innerHTML = '<rect width="32" height="32" rx="8" fill="#7a2333"/><circle cx="16" cy="16" r="8.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="40 14" stroke-dashoffset="-7" stroke-linecap="round"/><circle cx="16" cy="16" r="2.4" fill="#fff"/>';
    return svg;
  }
  function brandLink(section) {
    return el('a', { class: 'brand brand-link', href: '/', title: 'Ir a la página principal' },
      logoMark(), el('span', {}, 'CafeterIA'), section ? el('span', { class: 'brand-section' }, section) : null);
  }
  // Icono de ayuda discreto que muestra una explicación al pasar el ratón o al enfocarlo.
  function help(text) {
    return el('button', { type: 'button', class: 'help tip', 'data-tip': text, 'aria-label': `Ayuda: ${text}`, onclick: (e) => e.preventDefault() }, icon('help', 14));
  }

  // Quita el prefijo de marca de un título ("CafeterIA · …") para no repetirlo junto a la marca.
  function cleanTitle(t) { return String(t || '').replace(/^\s*CafeterIA\s*[·:|\-–—]\s*/i, '') || String(t || ''); }

  async function api(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const adminKey = localStorage.getItem('cafeteria:adminKey');
    if (adminKey && (opts.admin || path.startsWith('/api/admin'))) headers['x-admin-key'] = adminKey;
    const res = await fetch(path, {
      method: opts.method || 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (_) { /* sin cuerpo */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || `Error ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // Crea elementos sin usar innerHTML con datos (evita inyección de HTML).
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  let toastTimer;
  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) { t = el('div', { class: 'toast' }); document.body.append(t); }
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2200);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copiado'); }
    catch (_) {
      const ta = el('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
      document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('Copiado');
    }
  }

  // Puntuación del ranking: índice por pregunta con un peso de 0 (menos) a 1 (más) entre las votadas.
  function scoreIndex(d) {
    const list = (d && d.scores) || [];
    const voted = list.filter((s) => s.votes > 0);
    if (!voted.length) return null;
    const vals = voted.map((s) => s.score);
    const min = Math.min(...vals), max = Math.max(...vals);
    return Object.fromEntries(list.map((s) => [s.id, { ...s, weight: s.votes ? (max > min ? (s.score - min) / (max - min) : 0.5) : null }]));
  }
  const LOW = [0xef, 0xdc, 0xdf], HIGH = [0x7a, 0x23, 0x33];
  function scoreColor(w) { return `rgb(${LOW.map((l, i) => Math.round(l + (HIGH[i] - l) * w)).join(',')})`; }
  // Preferencias de las vistas (colorear / ordenar), compartidas entre pantallas.
  const PREFS_KEY = 'cafeteria:blocksView';
  function viewPrefs() {
    try { return { color: false, sort: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch (_) { return { color: false, sort: false }; }
  }
  function saveViewPrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch (_) { /* privado */ } }

  function tierColor(t) { return TIER_COLORS[t] || 'var(--line-strong)'; }
  function tierInk(t) { return TIER_INKS[t] || 'var(--ink)'; }

  function fmtDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  }

  function showError(container, msg) {
    container.replaceChildren(el('div', { class: 'error-box' }, msg));
  }

  // Sustituye el contenido de un contenedor ignorando huecos (null/false).
  function mount(container, ...children) {
    container.replaceChildren(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  }

  return { logoMark, brandLink, help, api, el, toast, copy, scoreIndex, scoreColor, viewPrefs, saveViewPrefs, tierColor, tierInk, icon, cleanTitle, fmtDate, showError, mount };
})();
