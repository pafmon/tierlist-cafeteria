const test = require('node:test');
const assert = require('node:assert');
const { computeRanking } = require('../src/ranking');
const { createStore } = require('../src/store');

const Q = {
  A1: { id: 'A1', icon: '🅰️', title: 'Uno', text: '¿Uno?', block: 'X' },
  B2: { id: 'B2', icon: '🅱️', title: 'Dos', text: '¿Dos?', block: 'X' },
  C3: { id: 'C3', icon: '©️', title: 'Tres', text: '¿Tres?', block: 'X' },
};
const round = { questionIds: ['A1', 'B2', 'C3'], tiers: ['S', 'A', 'B', 'C', 'D'] };

test('puntúa S=5 … D=1 y suaviza hacia la media global', () => {
  const ballots = [
    { placements: { S: ['A1'], D: ['B2'] }, submittedAt: 'x' },
    { placements: { S: ['A1'], A: ['B2'] } },
  ];
  const r = computeRanking(round, ballots, Q);
  // m = (5+1+5+4)/4 = 3.75 ; A1 = (3·3.75+10)/5 = 4.25 ; B2 = (11.25+5)/5 = 3.25
  assert.strictEqual(r.globalMean, 3.75);
  assert.strictEqual(r.interesting[0].id, 'A1');
  assert.strictEqual(r.interesting[0].score, 4.25);
  assert.strictEqual(r.interesting[1].id, 'B2');
  assert.strictEqual(r.interesting[1].score, 3.25);
  assert.strictEqual(r.participants, 2);
  assert.strictEqual(r.submitted, 1);
});

test('las preguntas sin votos van al final', () => {
  const r = computeRanking(round, [{ placements: { D: ['A1'] } }], Q);
  assert.deepStrictEqual(r.interesting.map((x) => x.id), ['A1', 'B2', 'C3']);
  assert.strictEqual(r.interesting[1].votes, 0);
});

test('polarización: solo con 5 votos o más', () => {
  const ballots = [];
  for (let i = 0; i < 6; i++) ballots.push({ placements: i % 2 ? { S: ['A1'], B: ['B2'] } : { D: ['A1'], B: ['B2'] } });
  const r = computeRanking(round, ballots, Q);
  assert.strictEqual(r.polarizing[0].id, 'A1');
  assert.strictEqual(r.polarizing[0].polarization, 2);
  assert.ok(!r.polarizing.find((x) => x.id === 'C3'));
});

test('el almacén en memoria guarda y actualiza', async () => {
  const s = await createStore({ DB_DRIVER: 'local' });
  await s.insertRound({ slug: 'r', createdAt: '2026-01-01' });
  await s.insertBallots([{ token: 't', roundSlug: 'r', createdAt: '2026-01-01', placements: {} }]);
  await s.updateBallot('t', { placements: { S: ['A1'] } });
  assert.deepStrictEqual((await s.getBallot('t')).placements, { S: ['A1'] });
  await s.deleteRound('r');
  assert.strictEqual(await s.getBallot('t'), null);
});
