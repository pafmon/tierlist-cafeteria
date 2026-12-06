const test = require('node:test');
const assert = require('node:assert');
const { joinIdentity, ANONYMOUS_NAME } = require('../src/participants');
const { relatedMap, publicQuestions } = require('../src/questions');
const data = require('../questions.json');

test('el enlace general acepta nombre o participación anónima', () => {
  assert.deepStrictEqual(joinIdentity({ name: '  Ana   García ' }), { name: 'Ana García', anonymous: false });
  assert.deepStrictEqual(joinIdentity({ anonymous: true, name: 'Ana' }), { name: ANONYMOUS_NAME, anonymous: true });
  assert.ok(joinIdentity({ name: '   ' }).error);
  assert.ok(joinIdentity(undefined).error);
});

test('las relaciones son simétricas e ignoran ids desconocidos', () => {
  const d = {
    questions: [{ id: 'A' }, { id: 'B' }, { id: 'C' }],
    relations: [['A', 'B'], ['B', 'A'], ['A', 'Z'], ['C', 'C'], ['C', 'A']],
  };
  assert.deepStrictEqual(relatedMap(d), { A: ['B', 'C'], B: ['A'], C: ['A'] });
});

test('el banco real de preguntas tiene relaciones válidas', () => {
  const ids = new Set(data.questions.map((q) => q.id));
  for (const [a, b] of data.relations) {
    assert.ok(ids.has(a) && ids.has(b), `relación con id desconocido: ${a}-${b}`);
  }
  const pub = publicQuestions(data);
  assert.strictEqual(pub.questions.length, data.questions.length);
  assert.ok(pub.questions.every((q) => q.related.length > 0), 'toda pregunta tiene al menos una relación');
  assert.ok(pub.questions.every((q) => !('icon' in q)));
});
