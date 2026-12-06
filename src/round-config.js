// Configuración de un ranking: temática, ajustes y sus propias preguntas (bloques, preguntas y relaciones).
// Cada ranking guarda su conjunto de preguntas; no hay un banco global.
//
// Formato JSON de importación y exportación:
// {
//   "format": "cafeteria-ranking", "version": 1,
//   "title": "CafeterIA · ¿De qué debatimos?",
//   "theme": "IA y educación",
//   "description": "Texto para quien participa",
//   "settings": { "generalLink": true, "allowAnonymous": true, "rankingVisibility": "public" },
//   "blocks": [{ "id": "CC", "name": "Competencias y contenidos" }],
//   "questions": [{ "id": "CC-1", "block": "CC", "title": "Programación", "text": "¿…?", "top10": true, "related": ["CC-2"] }]
// }
// Las relaciones también se aceptan como lista de pares: "relations": [["CC-1", "CC-2"]].

const FORMAT = 'cafeteria-ranking';
const VERSION = 1;
const ID_RE = /^[A-Za-z0-9._-]{1,32}$/;
const MAX_QUESTIONS = 500;
const LIMITS = { title: 80, theme: 120, description: 500, block: 120, qtitle: 120, qtext: 1000 };
const VISIBILITY = ['public', 'afterSubmit', 'admin'];

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function relationPairs(relations) {
  const seen = new Set();
  const out = [];
  for (const pair of relations || []) {
    const [a, b] = Array.isArray(pair) ? pair : [];
    if (!a || !b || a === b) continue;
    const k = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a < b ? [a, b] : [b, a]);
  }
  return out;
}

function relatedMap(bank) {
  const map = Object.fromEntries(bank.questions.map((q) => [q.id, []]));
  for (const [a, b] of relationPairs(bank.relations)) {
    if (map[a] && map[b]) { map[a].push(b); map[b].push(a); }
  }
  for (const k of Object.keys(map)) map[k].sort();
  return map;
}

// Valida bloques, preguntas y relaciones. Devuelve { ok, errors, warnings, bank }.
function validateBank(input) {
  const errors = [];
  const warnings = [];
  const src = input && typeof input === 'object' ? input : {};
  const rawBlocks = Array.isArray(src.blocks) ? src.blocks : [];
  const rawQuestions = Array.isArray(src.questions) ? src.questions : null;
  if (!rawQuestions) return { ok: false, errors: ['Falta la lista de preguntas ("questions")'], warnings };
  if (rawQuestions.length < 2) errors.push('El ranking necesita al menos 2 preguntas');
  if (rawQuestions.length > MAX_QUESTIONS) errors.push(`Demasiadas preguntas (${rawQuestions.length}); el máximo es ${MAX_QUESTIONS}`);

  const blocks = [];
  const blockIds = new Set();
  rawBlocks.forEach((b, i) => {
    const id = clean(b && b.id);
    const name = clean(b && b.name);
    const L = `Bloque ${i + 1}`;
    if (!ID_RE.test(id)) errors.push(`${L}: el código "${id}" solo puede tener letras, números, punto, guion o guion bajo (máx. 32)`);
    else if (blockIds.has(id)) errors.push(`${L}: el código ${id} está repetido`);
    if (!name) errors.push(`${L}: falta el nombre`);
    else if (name.length > LIMITS.block) errors.push(`${L}: el nombre supera ${LIMITS.block} caracteres`);
    blockIds.add(id);
    blocks.push({ id, name });
  });

  const questions = [];
  const qids = new Set();
  const pairs = [];
  rawQuestions.forEach((q, i) => {
    q = q && typeof q === 'object' ? q : {};
    const id = clean(q.id);
    const L = `Pregunta ${i + 1}${id ? ` (${id})` : ''}`;
    const block = clean(q.block);
    const title = clean(q.title);
    const text = clean(q.text);
    if (!ID_RE.test(id)) errors.push(`${L}: el código "${id}" solo puede tener letras, números, punto, guion o guion bajo (máx. 32)`);
    else if (qids.has(id)) errors.push(`${L}: el código está repetido`);
    if (!blockIds.has(block)) errors.push(`${L}: el bloque "${block}" no existe en "blocks"`);
    if (!title) errors.push(`${L}: falta el título`);
    else if (title.length > LIMITS.qtitle) errors.push(`${L}: el título supera ${LIMITS.qtitle} caracteres`);
    if (!text) errors.push(`${L}: falta el texto de la pregunta`);
    else if (text.length > LIMITS.qtext) errors.push(`${L}: la pregunta supera ${LIMITS.qtext} caracteres`);
    qids.add(id);
    const out = { id, block, title, text, top10: q.top10 === true };
    if (typeof q.icon === 'string' && q.icon) out.icon = q.icon;
    questions.push(out);
    if (q.related !== undefined && !Array.isArray(q.related)) errors.push(`${L}: "related" debe ser una lista de códigos`);
    for (const r of Array.isArray(q.related) ? q.related : []) pairs.push({ a: id, b: clean(r), where: L });
  });
  for (const pair of Array.isArray(src.relations) ? src.relations : []) {
    if (!Array.isArray(pair) || pair.length !== 2) { errors.push(`Relación no válida: ${JSON.stringify(pair)}`); continue; }
    pairs.push({ a: clean(pair[0]), b: clean(pair[1]), where: 'Relaciones' });
  }
  const relations = [];
  for (const { a, b, where } of pairs) {
    if (a === b) { warnings.push(`${where}: ${a} se relaciona consigo misma; se ignora`); continue; }
    if (!qids.has(a) || !qids.has(b)) { errors.push(`${where}: la relación ${a} – ${b} usa una pregunta que no existe`); continue; }
    relations.push([a, b]);
  }
  const used = new Set(questions.map((q) => q.block));
  const empty = blocks.filter((b) => !used.has(b.id));
  if (empty.length) warnings.push(`Bloques sin preguntas (se quitan): ${empty.map((b) => b.id).join(', ')}`);
  if (errors.length) return { ok: false, errors, warnings };
  return { ok: true, errors, warnings, bank: { blocks: blocks.filter((b) => used.has(b.id)), questions, relations: relationPairs(relations) } };
}

// Valida un JSON completo de ranking (importación). Devuelve { ok, errors, warnings, config }.
function validateConfig(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['El fichero no es un objeto JSON'], warnings: [] };
  if (input.format && input.format !== FORMAT) return { ok: false, errors: [`Formato desconocido: "${input.format}"`], warnings: [] };
  const res = validateBank(input);
  const { errors, warnings } = res;
  const title = clean(input.title);
  const theme = clean(input.theme);
  const description = String(input.description ?? '').trim();
  if (title.length > LIMITS.title) errors.push(`El nombre supera ${LIMITS.title} caracteres`);
  if (theme.length > LIMITS.theme) errors.push(`La temática supera ${LIMITS.theme} caracteres`);
  if (description.length > LIMITS.description) errors.push(`La descripción supera ${LIMITS.description} caracteres`);
  const s = input.settings && typeof input.settings === 'object' ? input.settings : {};
  const settings = {};
  if (typeof s.generalLink === 'boolean') settings.mode = s.generalLink ? 'open' : 'tokens';
  if (typeof s.allowAnonymous === 'boolean') settings.allowAnonymous = s.allowAnonymous;
  if (s.rankingVisibility !== undefined) {
    if (VISIBILITY.includes(s.rankingVisibility)) settings.rankingVisibility = s.rankingVisibility;
    else errors.push(`settings.rankingVisibility debe ser ${VISIBILITY.join(', ')}`);
  }
  if (errors.length) return { ok: false, errors, warnings };
  const config = { ...res.bank, settings };
  if (title) config.title = title;
  if (input.theme !== undefined) config.theme = theme;
  if (input.description !== undefined) config.description = description;
  return { ok: true, errors, warnings, config };
}

function exportConfig(round) {
  const rel = relatedMap(round);
  return {
    format: FORMAT,
    version: VERSION,
    title: round.title,
    theme: round.theme || '',
    description: round.description || '',
    settings: {
      generalLink: round.mode === 'open',
      allowAnonymous: round.allowAnonymous !== false,
      rankingVisibility: round.rankingVisibility,
    },
    blocks: round.blocks.map((b) => ({ id: b.id, name: b.name })),
    questions: round.questions.map((q) => ({ id: q.id, block: q.block, title: q.title, text: q.text, top10: Boolean(q.top10), related: rel[q.id] })),
  };
}

// Vista pública de las preguntas de un ranking: cada pregunta con sus relacionadas.
function publicBank(round) {
  const rel = relatedMap(round);
  return {
    theme: round.theme || '',
    blocks: round.blocks.map((b) => ({ id: b.id, name: b.name })),
    questions: round.questions.map((q) => ({ id: q.id, block: q.block, title: q.title, text: q.text, top10: Boolean(q.top10), related: rel[q.id] })),
  };
}

// Copia de un banco limitada a unas preguntas (para migrar rankings antiguos o crear uno desde otro).
function subsetBank(bank, ids) {
  const want = new Set(ids);
  const questions = bank.questions.filter((q) => want.has(q.id)).map((q) => ({ ...q }));
  const used = new Set(questions.map((q) => q.block));
  return {
    blocks: bank.blocks.filter((b) => used.has(b.id)).map((b) => ({ id: b.id, name: b.name })),
    questions,
    relations: relationPairs(bank.relations).filter(([a, b]) => want.has(a) && want.has(b)),
  };
}

// Frase de resumen: "44 preguntas sobre IA y educación en 5 bloques, unidas por 61 relaciones".
function summaryText(bank, theme) {
  const n = bank.questions.length;
  const b = bank.blocks.length;
  const r = relationPairs(bank.relations).length;
  const plural = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  return `${plural(n, 'pregunta', 'preguntas')}${theme ? ` sobre ${theme}` : ''} en ${plural(b, 'bloque', 'bloques')}, unidas por ${plural(r, 'relación', 'relaciones')}`;
}

module.exports = { FORMAT, VERSION, validateBank, validateConfig, exportConfig, publicBank, subsetBank, summaryText, relatedMap, relationPairs };
