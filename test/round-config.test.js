const test = require('node:test');
const assert = require('node:assert');
const { validateBank, validateConfig, exportConfig, subsetBank, summaryText } = require('../src/round-config');
const template = require('../questions.json');

const small = () => ({
  blocks: [{ id: 'A', name: 'Bloque A' }, { id: 'B', name: 'Bloque B' }],
  questions: [
    { id: 'A-1', block: 'A', title: 'Uno', text: '¿Uno?', top10: true, related: ['B-1'] },
    { id: 'A-2', block: 'A', title: 'Dos', text: '¿Dos?' },
    { id: 'B-1', block: 'B', title: 'Tres', text: '¿Tres?', related: ['A-1'] },
  ],
});

test('valida un conjunto de preguntas y normaliza las relaciones', () => {
  const v = validateBank(small());
  assert.ok(v.ok, v.errors.join('\n'));
  assert.deepStrictEqual(v.bank.relations, [['A-1', 'B-1']]);
  assert.strictEqual(v.bank.questions[1].top10, false);
});

test('acepta relaciones como pares (formato antiguo questions.json)', () => {
  const v = validateConfig(template);
  assert.ok(v.ok, v.errors.join('\n'));
  assert.strictEqual(v.config.questions.length, template.questions.length);
  assert.strictEqual(v.config.relations.length, template.relations.length);
});

test('detecta errores con mensajes claros', () => {
  const d = small();
  d.questions.push({ id: 'A-1', block: 'Z', title: '', text: 'x', related: ['NO'] });
  const v = validateBank(d);
  assert.ok(!v.ok);
  const all = v.errors.join('\n');
  assert.match(all, /repetido/);
  assert.match(all, /bloque "Z" no existe/);
  assert.match(all, /falta el título/);
  assert.match(all, /no existe/);
  assert.ok(!validateBank({ blocks: [], questions: [] }).ok, 'pide al menos 2 preguntas');
  assert.ok(!validateConfig({ format: 'otro', questions: [] }).ok);
});

test('exportar e importar conserva el ranking completo', () => {
  const round = { title: 'Mi ranking', theme: 'IA y educación', description: 'Ordena', mode: 'open', allowAnonymous: false, rankingVisibility: 'public', ...validateBank(small()).bank };
  const json = JSON.parse(JSON.stringify(exportConfig(round)));
  assert.strictEqual(json.format, 'cafeteria-ranking');
  assert.deepStrictEqual(json.questions[0].related, ['B-1']);
  const v = validateConfig(json);
  assert.ok(v.ok, v.errors.join('\n'));
  assert.strictEqual(v.config.title, 'Mi ranking');
  assert.strictEqual(v.config.theme, 'IA y educación');
  assert.deepStrictEqual(v.config.settings, { mode: 'open', allowAnonymous: false, rankingVisibility: 'public' });
  assert.deepStrictEqual(v.config.relations, round.relations);
});

test('copia parcial y frase de resumen', () => {
  const sub = subsetBank(template, ['CC-1', 'CC-2', 'EV-1']);
  assert.strictEqual(sub.questions.length, 3);
  assert.ok(sub.relations.every(([a, b]) => ['CC-1', 'CC-2', 'EV-1'].includes(a) && ['CC-1', 'CC-2', 'EV-1'].includes(b)));
  assert.strictEqual(summaryText(validateBank(small()).bank, 'IA y educación'), '3 preguntas sobre IA y educación en 2 bloques, unidas por 1 relación');
  assert.strictEqual(summaryText(validateBank(small()).bank, ''), '3 preguntas en 2 bloques, unidas por 1 relación');
});
