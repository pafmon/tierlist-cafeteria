// Vista pública del banco de preguntas: bloques, preguntas y relaciones entre ellas.
// Las relaciones se declaran en questions.json como pares [idA, idB] y son simétricas.

function relatedMap(data) {
  const ids = new Set(data.questions.map((q) => q.id));
  const map = Object.fromEntries(data.questions.map((q) => [q.id, new Set()]));
  for (const pair of data.relations || []) {
    const [a, b] = pair || [];
    if (!ids.has(a) || !ids.has(b) || a === b) continue;
    map[a].add(b);
    map[b].add(a);
  }
  return Object.fromEntries(Object.entries(map).map(([id, set]) => [id, [...set].sort()]));
}

function publicQuestions(data) {
  const related = relatedMap(data);
  return {
    blocks: data.blocks.map((b) => ({ id: b.id, name: b.name })),
    questions: data.questions.map((q) => ({
      id: q.id, block: q.block, title: q.title, text: q.text, top10: Boolean(q.top10), related: related[q.id],
    })),
  };
}

module.exports = { relatedMap, publicQuestions };
