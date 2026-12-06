// Ranking agregado de una ronda.
// Cada tier vale puntos: el primero (S) vale k, el último (D) vale 1.
// Puntuación = media bayesiana: (C·m + suma) / (C + n), con m = media global y C = SMOOTHING.

const SMOOTHING = 3;
const MIN_VOTES_POLARIZING = 5;

function computeRanking(round, ballots, questionsById) {
  const tiers = round.tiers;
  const k = tiers.length;
  const points = Object.fromEntries(tiers.map((t, i) => [t, k - i]));
  const topTiers = new Set(tiers.slice(0, 2));
  const inRound = new Set(round.questionIds);

  const stats = new Map(
    round.questionIds.map((id) => [id, { scores: [], dist: Object.fromEntries(tiers.map((t) => [t, 0])) }])
  );

  let total = 0;
  let count = 0;
  let participants = 0;
  for (const b of ballots) {
    let placedAny = false;
    for (const t of tiers) {
      for (const qid of (b.placements && b.placements[t]) || []) {
        if (!inRound.has(qid)) continue;
        const s = stats.get(qid);
        s.scores.push(points[t]);
        s.dist[t] += 1;
        total += points[t];
        count += 1;
        placedAny = true;
      }
    }
    if (placedAny) participants += 1;
  }

  const m = count ? total / count : (k + 1) / 2;
  const rows = round.questionIds
    .filter((id) => questionsById[id])
    .map((id) => {
      const q = questionsById[id];
      const { scores, dist } = stats.get(id);
      const n = scores.length;
      const sum = scores.reduce((a, b) => a + b, 0);
      const mean = n ? sum / n : null;
      const score = (SMOOTHING * m + sum) / (SMOOTHING + n);
      const variance = n ? scores.reduce((a, x) => a + (x - mean) ** 2, 0) / n : 0;
      const top = tiers.filter((t) => topTiers.has(t)).reduce((a, t) => a + dist[t], 0);
      return {
        id,
        icon: q.icon,
        title: q.title,
        text: q.text,
        block: q.block,
        votes: n,
        mean: mean === null ? null : round2(mean),
        score: round2(score),
        pctTop: n ? Math.round((100 * top) / n) : 0,
        polarization: round2(Math.sqrt(variance)),
        distribution: dist,
      };
    });

  // Las preguntas sin ningún voto van al final.
  const interesting = [...rows].sort(
    (a, b) => (b.votes > 0) - (a.votes > 0) || b.score - a.score || b.votes - a.votes || a.id.localeCompare(b.id)
  );
  const polarizing = rows
    .filter((r) => r.votes >= MIN_VOTES_POLARIZING)
    .sort((a, b) => b.polarization - a.polarization || b.votes - a.votes);

  return {
    tiers,
    participants,
    submitted: ballots.filter((b) => b.submittedAt).length,
    invited: ballots.length,
    globalMean: round2(m),
    smoothing: SMOOTHING,
    minVotesPolarizing: MIN_VOTES_POLARIZING,
    interesting,
    polarizing,
  };
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

module.exports = { computeRanking, SMOOTHING };
