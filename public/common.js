// Utilidades compartidas por todas las páginas.
window.TL = (() => {
  const TIER_COLORS = { S: 'var(--tier-S)', A: 'var(--tier-A)', B: 'var(--tier-B)', C: 'var(--tier-C)', D: 'var(--tier-D)' };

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

  function tierColor(t) { return TIER_COLORS[t] || '#ccc'; }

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

  return { api, el, toast, copy, tierColor, fmtDate, showError, mount };
})();
