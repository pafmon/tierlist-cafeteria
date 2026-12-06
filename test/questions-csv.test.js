const test = require('node:test');
const assert = require('node:assert');
const { toCsv, parseCsv, importCsv } = require('../src/questions-csv');
const { createStore } = require('../src/store');
const data = require('../questions.json');

const small = {
  blocks: [{ id: 'X', name: 'Equis' }, { id: 'Y', name: 'Ye' }],
  questions: [
    { id: 'X-1', block: 'X', icon: '🅰️', title: 'Uno', text: '¿Uno, "con comillas"?', top10: true },
    { id: 'X-2', block: 'X', title: 'Dos', text: '¿Dos?', top10: false },
    { id: 'Y-1', block: 'Y', title: 'Tres', text: '¿Tres?', top10: false },
  ],
  relations: [['X-1', 'X-2'], ['X-2', 'Y-1']],
};
const HEAD = 'codigo,bloque_codigo,bloque,titulo,pregunta,top10,relacionadas\n';

test('exportar e importar en modo reemplazo devuelve el mismo banco', () => {
  const r = importCsv(toCsv(data), data, { mode: 'replace' });
  assert.ok(r.ok, r.errors.join('\n'));
  assert.deepStrictEqual(r.bank.blocks, data.blocks);
  assert.deepStrictEqual(r.bank.questions.map((q) => [q.id, q.block, q.title, q.text, q.top10, q.icon]),
    data.questions.map((q) => [q.id, q.block, q.title, q.text, q.top10, q.icon]));
  assert.strictEqual(r.bank.relations.length, data.relations.length);
  assert.deepStrictEqual(r.summary.added, []);
  assert.deepStrictEqual(r.summary.updated, []);
  assert.deepStrictEqual(r.summary.removed, []);
});

test('lee comillas, saltos de línea y separador punto y coma', () => {
  const p = parseCsv('﻿a;b;c\r\n1;"dos; y ""tres""";"cua\ntro"\r\n');
  assert.strictEqual(p.delim, ';');
  assert.deepStrictEqual(p.rows[1].cells, ['1', 'dos; y "tres"', 'cua\ntro']);
  assert.ok(parseCsv('a,b\n"sin cerrar,2\n').error);
});

test('añadir y actualizar no quita nada y rehace las relaciones de las filas importadas', () => {
  const csv = HEAD + 'X-2,X,,Dos bis,¿Dos?,si,\nZ-1,Z,Zeta,Nueva,¿Nueva?,no,X-1\n';
  const r = importCsv(csv, small, { mode: 'merge' });
  assert.ok(r.ok, r.errors.join('\n'));
  assert.deepStrictEqual(r.summary.added, ['Z-1']);
  assert.deepStrictEqual(r.summary.updated, ['X-2']);
  assert.deepStrictEqual(r.summary.removed, []);
  assert.deepStrictEqual(r.bank.questions.map((q) => q.id), ['X-1', 'X-2', 'Y-1', 'Z-1']);
  assert.deepStrictEqual(r.bank.blocks.map((b) => b.id), ['X', 'Y', 'Z']);
  assert.deepStrictEqual(r.bank.relations, [['X-1', 'Z-1']]);
  assert.strictEqual(r.bank.questions[0].icon, '🅰️');
});

test('reemplazar quita lo que no está, salvo preguntas usadas por rondas', () => {
  const csv = HEAD + 'X-1,X,Equis,Uno,¿Uno?,si,\n';
  const ok = importCsv(csv, small, { mode: 'replace' });
  assert.ok(ok.ok);
  assert.deepStrictEqual(ok.summary.removed, ['X-2', 'Y-1']);
  assert.deepStrictEqual(ok.bank.blocks, [{ id: 'X', name: 'Equis' }]);
  const blocked = importCsv(csv, small, { mode: 'replace', usedIds: ['Y-1'] });
  assert.ok(!blocked.ok);
  assert.match(blocked.errors[0], /Y-1/);
});

test('valida el CSV e indica la línea de cada error', () => {
  const csv = HEAD +
    ',X,,Sin código,¿?,no,\n' +
    'X-1,X,,,¿Sin título?,no,\n' +
    'X-9,X,Otro nombre,Nueve,¿Nueve?,quizá,\n' +
    'X-1,X,,Repetida,¿R?,no,\n' +
    'N-1,N,,Bloque nuevo sin nombre,¿N?,no,NO-EXISTE\n';
  const r = importCsv(csv, small, { mode: 'merge' });
  assert.ok(!r.ok);
  const all = r.errors.join('\n');
  assert.match(all, /Línea 2: falta el código/);
  assert.match(all, /Línea 3: falta el título/);
  assert.match(all, /Línea 4: .*top10/);
  assert.match(all, /Línea 5: el código X-1 está repetido/);
  assert.match(all, /bloque N es nuevo y necesita nombre/);
  assert.ok(!importCsv('titulo\nHola\n', small).ok);
  assert.ok(!importCsv('', small).ok);
});

test('el banco importado se guarda en la base de datos', async () => {
  const store = await createStore({ DB_DRIVER: 'local' });
  assert.strictEqual(await store.getQuestionBank(), null);
  await store.saveQuestionBank(small);
  await store.saveQuestionBank({ ...small, questions: small.questions.slice(0, 2) });
  const b = await store.getQuestionBank();
  assert.strictEqual(b.questions.length, 2);
  assert.deepStrictEqual(b.relations, small.relations);
});

test('sin columnas top10 ni relacionadas, al fusionar se conservan los valores actuales', () => {
  const r = importCsv('codigo,bloque_codigo,titulo,pregunta\nX-1,X,Uno nuevo,¿Uno?\n', small, { mode: 'merge' });
  assert.ok(r.ok, r.errors.join('\n'));
  assert.strictEqual(r.bank.questions[0].top10, true);
  assert.deepStrictEqual(r.bank.relations, small.relations);
  assert.ok(r.warnings.some((w) => /relacionadas/.test(w)));
});
