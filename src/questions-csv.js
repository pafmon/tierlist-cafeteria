// Exportar e importar el banco de preguntas en CSV.
//
// Columnas: codigo, bloque_codigo, bloque, titulo, pregunta, top10, relacionadas
//  - top10: "si" o "no" (también se aceptan sí/no, true/false, 1/0, x o vacío).
//  - relacionadas: códigos separados por ";" (también se aceptan "," "|" o espacios).
// El separador del fichero puede ser coma o punto y coma (se detecta en la cabecera).

const COLUMNS = ['codigo', 'bloque_codigo', 'bloque', 'titulo', 'pregunta', 'top10', 'relacionadas'];
const REQUIRED = ['codigo', 'bloque_codigo', 'titulo', 'pregunta'];
const ID_RE = /^[A-Za-z0-9._-]{1,32}$/;
const MAX_ROWS = 1000;
const LIMITS = { titulo: 120, pregunta: 1000, bloque: 120 };

function relationPairs(relations) {
  const seen = new Set();
  const out = [];
  for (const [a, b] of relations || []) {
    if (!a || !b || a === b) continue;
    const k = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a < b ? [a, b] : [b, a]);
  }
  return out;
}

function neighbours(bank) {
  const map = Object.fromEntries(bank.questions.map((q) => [q.id, []]));
  for (const [a, b] of relationPairs(bank.relations)) {
    if (map[a] && map[b]) { map[a].push(b); map[b].push(a); }
  }
  return map;
}

// ---------- exportar ----------
function toCsv(bank) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",;\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blockName = Object.fromEntries(bank.blocks.map((b) => [b.id, b.name]));
  const rel = neighbours(bank);
  const lines = [COLUMNS.join(',')];
  for (const q of bank.questions) {
    lines.push([q.id, q.block, blockName[q.block] || '', q.title, q.text, q.top10 ? 'si' : 'no', rel[q.id].join('; ')].map(esc).join(','));
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

// ---------- leer CSV (RFC 4180) ----------
function parseCsv(text) {
  let s = String(text || '');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const firstLine = s.slice(0, s.search(/\r?\n|$/));
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], field = '', i = 0, quoted = false, line = 1, rowLine = 1;
  while (i < s.length) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i++; continue;
      }
      if (ch === '\n') line++;
      field += ch; i++; continue;
    }
    if (ch === '"' && field === '') { quoted = true; i++; continue; }
    if (ch === delim) { row.push(field); field = ''; i++; continue; }
    if (ch === '\r' || ch === '\n') {
      row.push(field); field = '';
      rows.push({ line: rowLine, cells: row }); row = [];
      if (ch === '\r' && s[i + 1] === '\n') i++;
      i++; line++; rowLine = line; continue;
    }
    field += ch; i++;
  }
  if (quoted) return { error: `Hay unas comillas sin cerrar que empiezan en la línea ${rowLine}` };
  if (field !== '' || row.length) { row.push(field); rows.push({ line: rowLine, cells: row }); }
  return { delim, rows: rows.filter((r) => r.cells.some((c) => c.trim() !== '')) };
}

const norm = (h) => String(h || '').trim().toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s-]+/g, '_');

function parseTop10(v) {
  const s = norm(v);
  if (['si', 's', 'true', '1', 'x', 'yes'].includes(s)) return true;
  if (['no', 'n', 'false', '0', ''].includes(s)) return false;
  return null;
}

// ---------- importar ----------
// mode: 'merge' (añade las nuevas y actualiza las existentes; no quita nada)
//       'replace' (el banco pasa a ser exactamente el del CSV)
// usedIds: preguntas que usan las rondas existentes (no se pueden quitar).
function importCsv(text, current, { mode = 'merge', usedIds = [] } = {}) {
  const errors = [];
  const warnings = [];
  const fail = () => ({ ok: false, errors, warnings });
  if (mode !== 'merge' && mode !== 'replace') { errors.push('Modo de importación no válido'); return fail(); }

  const parsed = parseCsv(text);
  if (parsed.error) { errors.push(parsed.error); return fail(); }
  const [header, ...rows] = parsed.rows;
  if (!header) { errors.push('El fichero está vacío'); return fail(); }
  const cols = header.cells.map(norm);
  const missing = REQUIRED.filter((c) => !cols.includes(c));
  if (missing.length) { errors.push(`Faltan columnas obligatorias en la cabecera: ${missing.join(', ')}`); return fail(); }
  const unknown = cols.filter((c) => c && !COLUMNS.includes(c));
  if (unknown.length) warnings.push(`Se ignoran columnas desconocidas: ${unknown.join(', ')}`);
  if (!rows.length) { errors.push('El fichero no tiene ninguna pregunta'); return fail(); }
  if (rows.length > MAX_ROWS) { errors.push(`Demasiadas filas (${rows.length}); el máximo es ${MAX_ROWS}`); return fail(); }
  const curById = Object.fromEntries(current.questions.map((q) => [q.id, q]));
  const hasRel = cols.includes('relacionadas');
  const hasTop = cols.includes('top10');
  if (!hasRel) warnings.push(mode === 'merge' ? 'No hay columna "relacionadas": se conservan las relaciones actuales' : 'No hay columna "relacionadas": el banco quedará sin relaciones');
  const get = (r, c) => { const k = cols.indexOf(c); return k < 0 ? '' : String(r.cells[k] ?? '').trim(); };

  const curBlockName = Object.fromEntries(current.blocks.map((b) => [b.id, b.name]));
  const csvBlocks = new Map();
  const seen = new Map();
  const imported = [];
  for (const r of rows) {
    const L = `Línea ${r.line}`;
    if (r.cells.length > cols.length) warnings.push(`${L}: tiene más celdas que la cabecera; se ignoran las sobrantes`);
    const id = get(r, 'codigo');
    const block = get(r, 'bloque_codigo');
    const blockName = get(r, 'bloque');
    const title = get(r, 'titulo').replace(/\s+/g, ' ');
    const textQ = get(r, 'pregunta').replace(/\s+/g, ' ');
    const top10 = hasTop ? parseTop10(get(r, 'top10')) : (curById[id] ? Boolean(curById[id].top10) : false);
    const relRaw = get(r, 'relacionadas');
    let bad = false;
    const err = (m) => { errors.push(`${L}: ${m}`); bad = true; };
    if (!id) err('falta el código');
    else if (!ID_RE.test(id)) err(`el código "${id}" solo puede tener letras, números, punto, guion o guion bajo (máx. 32)`);
    else if (seen.has(id)) err(`el código ${id} está repetido (ya aparece en la línea ${seen.get(id)})`);
    if (!block) err('falta el código de bloque');
    else if (!ID_RE.test(block)) err(`el código de bloque "${block}" no es válido`);
    if (!title) err('falta el título');
    else if (title.length > LIMITS.titulo) err(`el título supera ${LIMITS.titulo} caracteres`);
    if (!textQ) err('falta el texto de la pregunta');
    else if (textQ.length > LIMITS.pregunta) err(`la pregunta supera ${LIMITS.pregunta} caracteres`);
    if (top10 === null) err(`top10 debe ser "si" o "no" (pone "${get(r, 'top10')}")`);
    if (blockName.length > LIMITS.bloque) err(`el nombre de bloque supera ${LIMITS.bloque} caracteres`);
    if (block && ID_RE.test(block)) {
      const prev = csvBlocks.get(block);
      if (prev && blockName && prev.name && prev.name !== blockName) {
        err(`el bloque ${block} tiene otro nombre en la línea ${prev.line} ("${prev.name}")`);
      } else if (!prev) {
        csvBlocks.set(block, { name: blockName, line: r.line });
      } else if (!prev.name && blockName) {
        prev.name = blockName;
      }
    }
    if (id) seen.set(id, r.line);
    const related = relRaw ? relRaw.split(/[;,|\s]+/).map((x) => x.trim()).filter(Boolean) : [];
    if (!bad) imported.push({ id, block, title, text: textQ, top10, related, line: r.line });
  }
  for (const [id, b] of csvBlocks) {
    if (!b.name && !(mode === 'merge' && curBlockName[id])) errors.push(`Línea ${b.line}: el bloque ${id} es nuevo y necesita nombre (columna "bloque")`);
  }
  if (errors.length) return fail();

  // Banco resultante
  const importedIds = new Set(imported.map((q) => q.id));
  const questions = [];
  if (mode === 'merge') {
    // Mantiene el orden actual y añade las nuevas al final.
    const byId = Object.fromEntries(imported.map((q) => [q.id, q]));
    for (const q of current.questions) questions.push(byId[q.id] ? merged(q, byId[q.id]) : q);
    for (const q of imported) if (!curById[q.id]) questions.push(merged(null, q));
  } else {
    for (const q of imported) questions.push(merged(curById[q.id], q));
  }
  const finalIds = new Set(questions.map((q) => q.id));

  // Bloques: los del CSV (con su nombre) y, al fusionar, los actuales; solo los que tienen preguntas.
  const blockOrder = mode === 'merge' ? current.blocks.map((b) => ({ ...b })) : [];
  for (const [id, b] of csvBlocks) {
    const ex = blockOrder.find((x) => x.id === id);
    if (ex) { if (b.name) ex.name = b.name; } else blockOrder.push({ id, name: b.name || curBlockName[id] });
  }
  const usedBlocks = new Set(questions.map((q) => q.block));
  const blocks = blockOrder.filter((b) => usedBlocks.has(b.id));

  // Relaciones: las de las preguntas importadas salen del CSV; el resto se conservan al fusionar.
  const pairs = [];
  if (mode === 'merge') {
    for (const [a, b] of relationPairs(current.relations)) {
      if ((!hasRel || (!importedIds.has(a) && !importedIds.has(b))) && finalIds.has(a) && finalIds.has(b)) pairs.push([a, b]);
    }
  }
  for (const q of imported) {
    for (const r of q.related) {
      if (r === q.id) { warnings.push(`Línea ${q.line}: ${q.id} se relaciona consigo misma; se ignora`); continue; }
      if (!finalIds.has(r)) { errors.push(`Línea ${q.line}: ${q.id} se relaciona con ${r}, que no existe en el banco resultante`); continue; }
      pairs.push([q.id, r]);
    }
  }
  if (errors.length) return fail();

  // Seguridad: no quitar preguntas que usan las rondas.
  const usedSet = new Set(usedIds);
  const removed = current.questions.filter((q) => !finalIds.has(q.id)).map((q) => q.id);
  const blocked = removed.filter((id) => usedSet.has(id));
  if (blocked.length) {
    errors.push(`No se pueden quitar preguntas que usan rankings existentes: ${blocked.join(', ')}. Inclúyelas en el CSV o usa "Añadir y actualizar".`);
    return fail();
  }

  const bank = { blocks, questions, relations: relationPairs(pairs) };
  const added = imported.filter((q) => !curById[q.id]).map((q) => q.id);
  const updated = [];
  const unchanged = [];
  const relBefore = neighbours(current);
  const relAfter = neighbours(bank);
  for (const q of imported) {
    const c = curById[q.id];
    if (!c) continue;
    const before = JSON.stringify([c.block, c.title, c.text, Boolean(c.top10), relBefore[c.id].slice().sort()]);
    const after = JSON.stringify([q.block, q.title, q.text, q.top10, relAfter[q.id].slice().sort()]);
    (before === after ? unchanged : updated).push(q.id);
  }
  return {
    ok: true, errors, warnings, bank,
    summary: {
      mode, rows: imported.length, added, updated, unchanged, removed,
      total: questions.length, blocks: blocks.length, relations: bank.relations.length,
    },
  };
}

function merged(prev, q) {
  const out = { id: q.id, block: q.block, title: q.title, text: q.text, top10: q.top10 };
  if (prev && prev.icon) out.icon = prev.icon;
  return out;
}

module.exports = { COLUMNS, toCsv, parseCsv, importCsv, relationPairs };
