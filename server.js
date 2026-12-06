// Carga .env si existe (Node >= 20.12, sin dependencias)
try { process.loadEnvFile(); } catch { /* sin .env: se usan las variables del entorno */ }
// `npm run start:local` / `start:atlas` fuerzan el controlador con --driver=...
const driverArg = process.argv.find((a) => a.startsWith('--driver='));
if (driverArg) process.env.DB_DRIVER = driverArg.split('=')[1];

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { createStore } = require('./src/store');
const { computeRanking } = require('./src/ranking');
const { joinIdentity } = require('./src/participants');
const { publicQuestions } = require('./src/questions');
const DEFAULT_BANK = require('./questions.json');
const { toCsv, importCsv } = require('./src/questions-csv');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const DEFAULT_TIERS = ['S', 'A', 'B', 'C', 'D'];
const VISIBILITY = ['public', 'afterSubmit', 'admin'];

// Banco de preguntas activo: el importado en la base de datos o, si no hay, questions.json.
let data = DEFAULT_BANK;
let BY_ID = {};
let PUBLIC_QUESTIONS = null;
function setBank(bank) {
  data = bank;
  BY_ID = Object.fromEntries(bank.questions.map((q) => [q.id, q]));
  PUBLIC_QUESTIONS = publicQuestions(bank);
}

if (!ADMIN_KEY) {
  console.warn('⚠️  ADMIN_KEY no definida: el panel de administración está desactivado.');
}

// ---------- utilidades ----------
const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomId(len) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}
function slugify(s) {
  return (
    String(s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'ranking'
  );
}
function cleanName(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
}
function now() {
  return new Date().toISOString();
}
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
function isAdmin(req) {
  const key = req.get('x-admin-key');
  return Boolean(ADMIN_KEY && key && safeEqual(key, ADMIN_KEY));
}
function baseUrl(req) {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/+$/, '');
  if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, '');
  return `${req.protocol}://${req.get('host')}`;
}
function newBallot(roundSlug, name) {
  const t = now();
  return { roundSlug, token: randomId(12), name, placements: {}, submittedAt: null, createdAt: t, updatedAt: t };
}
// Los rankings creados antes de existir la opción permitían participar de forma anónima.
function allowsAnonymous(r) {
  return r.allowAnonymous !== false;
}
function publicRound(r) {
  return {
    slug: r.slug,
    title: r.title,
    description: r.description || '',
    tiers: r.tiers,
    tierLabels: r.tierLabels,
    status: r.status,
    mode: r.mode,
    allowAnonymous: allowsAnonymous(r),
    rankingVisibility: r.rankingVisibility,
    questions: r.questionIds.filter((id) => BY_ID[id]).map((id) => BY_ID[id]),
  };
}
function validatePlacements(round, placements) {
  if (!placements || typeof placements !== 'object' || Array.isArray(placements)) return null;
  const allowed = new Set(round.questionIds);
  const seen = new Set();
  const out = {};
  for (const t of round.tiers) {
    const arr = placements[t] || [];
    if (!Array.isArray(arr)) return null;
    out[t] = [];
    for (const id of arr) {
      if (typeof id !== 'string' || !allowed.has(id) || seen.has(id)) return null;
      seen.add(id);
      out[t].push(id);
    }
  }
  for (const key of Object.keys(placements)) if (!round.tiers.includes(key)) return null;
  return out;
}
function placedCount(b) {
  return Object.values(b.placements || {}).reduce((a, arr) => a + arr.length, 0);
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const DEFAULT_TIER_LABELS = {
  S: 'Imprescindible debatirla',
  A: 'Muy interesante',
  B: 'Interesante',
  C: 'Poco interesante',
  D: 'No me interesa',
};

// ---------- app ----------
async function main() {
  const store = await createStore();
  setBank((await store.getQuestionBank()) || DEFAULT_BANK);
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  const smallJson = express.json({ limit: '50kb' });
  app.use((req, res, next) => (req.path === '/api/admin/questions/import' ? next() : smallJson(req, res, next)));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  // Estáticos
  const pub = path.join(__dirname, 'public');
  app.use('/vendor', express.static(path.join(__dirname, 'node_modules', 'sortablejs')));
  app.use(express.static(pub, { index: false, extensions: ['html'] }));
  app.get('/', (req, res) => res.sendFile(path.join(pub, 'index.html')));
  app.get('/admin', (req, res) => res.sendFile(path.join(pub, 'admin.html')));
  app.get('/t/:token', (req, res) => res.sendFile(path.join(pub, 'tierlist.html')));
  app.get('/o/:slug', (req, res) => res.sendFile(path.join(pub, 'join.html')));
  app.get('/r/:slug', (req, res) => res.sendFile(path.join(pub, 'ranking.html')));

  app.get('/healthz', wrap(async (req, res) => {
    await store.ping();
    res.json({ ok: true, store: store.kind });
  }));

  // ---------- API pública ----------
  app.get('/api/questions', (req, res) => res.json(PUBLIC_QUESTIONS));
  app.get('/api/questions.csv', (req, res) => {
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="preguntas-cafeteria.csv"');
    res.send(toCsv(data));
  });

  app.get('/api/rounds/:slug', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    res.json({ slug: r.slug, title: r.title, description: r.description || '', status: r.status, mode: r.mode, allowAnonymous: allowsAnonymous(r) });
  }));

  app.post('/api/rounds/:slug/join', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    if (r.mode !== 'open') return res.status(403).json({ error: 'Este ranking solo admite enlaces personales' });
    if (r.status !== 'open') return res.status(423).json({ error: 'El ranking está cerrado' });
    const who = joinIdentity(req.body);
    if (who.error) return res.status(400).json({ error: who.error });
    if (who.anonymous && !allowsAnonymous(r)) return res.status(403).json({ error: 'Este ranking no admite participación anónima: escribe tu nombre' });
    const b = newBallot(r.slug, who.name);
    if (who.anonymous) b.anonymous = true;
    await store.insertBallots([b]);
    res.status(201).json({ token: b.token });
  }));

  app.get('/api/ballot/:token', wrap(async (req, res) => {
    const b = await store.getBallot(req.params.token);
    if (!b) return res.status(404).json({ error: 'Enlace no válido' });
    const r = await store.getRound(b.roundSlug);
    if (!r) return res.status(404).json({ error: 'El ranking ya no existe' });
    res.json({ name: b.name, anonymous: Boolean(b.anonymous), placements: b.placements || {}, submittedAt: b.submittedAt, round: publicRound(r), blocks: data.blocks });
  }));

  app.put('/api/ballot/:token', wrap(async (req, res) => {
    const b = await store.getBallot(req.params.token);
    if (!b) return res.status(404).json({ error: 'Enlace no válido' });
    const r = await store.getRound(b.roundSlug);
    if (!r) return res.status(404).json({ error: 'El ranking ya no existe' });
    if (r.status !== 'open') return res.status(423).json({ error: 'El ranking está cerrado; ya no se pueden hacer cambios' });
    const placements = validatePlacements(r, req.body && req.body.placements);
    if (!placements) return res.status(400).json({ error: 'Datos de la tier list no válidos' });
    const patch = { placements, updatedAt: now() };
    if (req.body.submit) patch.submittedAt = b.submittedAt || now();
    const saved = await store.updateBallot(b.token, patch);
    res.json({ ok: true, submittedAt: saved.submittedAt, updatedAt: saved.updatedAt });
  }));

  async function canSeeRanking(r, req) {
    if (r.rankingVisibility === 'public' || isAdmin(req)) return true;
    if (r.rankingVisibility === 'afterSubmit' && req.query.token) {
      const b = await store.getBallot(String(req.query.token));
      return Boolean(b && b.roundSlug === r.slug && b.submittedAt);
    }
    return false;
  }

  // Puntuación de cada pregunta en el ranking "actual": el de la ronda indicada o,
  // si no se indica, el de la ronda más reciente que quien pregunta puede ver.
  app.get('/api/scores', wrap(async (req, res) => {
    let r = null;
    if (req.query.slug) {
      r = await store.getRound(String(req.query.slug));
      if (!r || !(await canSeeRanking(r, req))) return res.status(404).json({ error: 'Sin ranking disponible' });
    } else {
      for (const cand of await store.listRounds()) {
        if (!(await canSeeRanking(cand, req))) continue;
        const ballots = await store.listBallots(cand.slug);
        if (ballots.some((b) => placedCount(b) > 0)) { r = cand; break; }
      }
      if (!r) return res.status(404).json({ error: 'Sin ranking disponible' });
    }
    const ranking = computeRanking(r, await store.listBallots(r.slug), BY_ID);
    res.json({
      round: { slug: r.slug, title: r.title },
      participants: ranking.participants,
      scores: ranking.interesting.map((x, i) => ({ id: x.id, pos: i + 1, score: x.score, votes: x.votes })),
    });
  }));

  // Ranking por defecto (el que muestra la página principal): el elegido en Administración
  // o, si no hay ninguno o se ha borrado, el más reciente.
  async function defaultRound() {
    const slug = await store.getSetting('defaultRound');
    const chosen = slug && (await store.getRound(slug));
    if (chosen) return chosen;
    const all = await store.listRounds();
    return all[0] || null;
  }

  app.get('/api/landing', wrap(async (req, res) => {
    const r = await defaultRound();
    if (!r) return res.json({ round: null, scores: null });
    let scores = null;
    if (await canSeeRanking(r, req)) {
      const ranking = computeRanking(r, await store.listBallots(r.slug), BY_ID);
      if (ranking.participants) {
        scores = {
          round: { slug: r.slug, title: r.title },
          participants: ranking.participants,
          scores: ranking.interesting.map((x, i) => ({ id: x.id, pos: i + 1, score: x.score, votes: x.votes })),
        };
      }
    }
    const open = r.mode === 'open' && r.status === 'open';
    res.json({
      round: {
        slug: r.slug, title: r.title, status: r.status,
        questionIds: r.questionIds.filter((id) => BY_ID[id]),
        joinUrl: open ? `/o/${r.slug}` : null,
        allowAnonymous: allowsAnonymous(r),
        rankingUrl: r.rankingVisibility === 'public' ? `/r/${r.slug}` : null,
      },
      scores,
    });
  }));

  app.get('/api/rounds/:slug/ranking', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    const allowed = await canSeeRanking(r, req);
    if (!allowed) {
      const msg =
        r.rankingVisibility === 'admin'
          ? 'Este ranking solo lo ve la organización'
          : 'Envía tu tier list para ver el ranking';
      return res.status(403).json({ error: msg, visibility: r.rankingVisibility });
    }
    const ballots = await store.listBallots(r.slug);
    res.json({
      round: { slug: r.slug, title: r.title, status: r.status },
      blocks: data.blocks,
      ...computeRanking(r, ballots, BY_ID),
    });
  }));

  // ---------- API de administración ----------
  const admin = express.Router();
  admin.use((req, res, next) => {
    if (!ADMIN_KEY) return res.status(503).json({ error: 'Define ADMIN_KEY en las variables de entorno' });
    if (!isAdmin(req)) return res.status(401).json({ error: 'Clave de administración incorrecta' });
    next();
  });

  admin.get('/questions', (req, res) => res.json(data));

  // Importa un CSV. Con dryRun solo valida y devuelve el resumen de cambios.
  admin.post('/questions/import', express.json({ limit: '2mb' }), wrap(async (req, res) => {
    const body = req.body || {};
    const result = importCsv(body.csv, data, { mode: body.mode, usedIds: await store.usedQuestionIds() });
    if (!result.ok) return res.status(400).json({ error: 'El CSV tiene errores', errors: result.errors, warnings: result.warnings });
    if (!body.dryRun) {
      await store.saveQuestionBank(result.bank);
      setBank(result.bank);
    }
    res.json({ applied: !body.dryRun, summary: result.summary, warnings: result.warnings });
  }));

  admin.get('/rounds', wrap(async (req, res) => {
    const rounds = await store.listRounds();
    const def = await defaultRound();
    const out = [];
    for (const r of rounds) {
      const ballots = await store.listBallots(r.slug);
      out.push({ ...r, isDefault: Boolean(def && def.slug === r.slug), invited: ballots.length, submitted: ballots.filter((b) => b.submittedAt).length });
    }
    res.json(out);
  }));

  function participantView(req, b) {
    return {
      name: b.name,
      token: b.token,
      link: `${baseUrl(req)}/t/${b.token}`,
      anonymous: Boolean(b.anonymous),
      placed: placedCount(b),
      submittedAt: b.submittedAt,
      updatedAt: b.updatedAt,
    };
  }
  function namesFrom(body) {
    const raw = Array.isArray(body.names) ? body.names : String(body.names || '').split(/\r?\n/);
    return raw.map(cleanName).filter(Boolean).slice(0, 1000);
  }

  admin.post('/rounds', wrap(async (req, res) => {
    const body = req.body || {};
    const title = cleanName(body.title) || 'Ranking sin título';
    const questionIds = (Array.isArray(body.questionIds) ? body.questionIds : []).filter((id) => BY_ID[id]);
    const unique = [...new Set(questionIds)];
    if (unique.length < 2) return res.status(400).json({ error: 'Elige al menos 2 preguntas' });
    const mode = body.mode === 'open' ? 'open' : 'tokens';
    const allowAnonymous = body.allowAnonymous !== false;
    const rankingVisibility = VISIBILITY.includes(body.rankingVisibility) ? body.rankingVisibility : 'afterSubmit';
    const round = {
      slug: `${slugify(title)}-${randomId(4).toLowerCase()}`,
      title,
      description: String(body.description || '').slice(0, 500),
      questionIds: unique,
      tiers: DEFAULT_TIERS,
      tierLabels: DEFAULT_TIER_LABELS,
      mode,
      allowAnonymous,
      status: 'open',
      rankingVisibility,
      createdAt: now(),
    };
    await store.insertRound(round);
    if (body.isDefault === true) await store.setSetting('defaultRound', round.slug);
    const ballots = namesFrom(body).map((n) => newBallot(round.slug, n));
    await store.insertBallots(ballots);
    res.status(201).json({ round, participants: ballots.map((b) => participantView(req, b)) });
  }));

  admin.get('/rounds/:slug', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    const ballots = await store.listBallots(r.slug);
    const def = await defaultRound();
    res.json({
      round: { ...r, allowAnonymous: allowsAnonymous(r) },
      isDefault: Boolean(def && def.slug === r.slug),
      links: {
        ranking: `${baseUrl(req)}/r/${r.slug}`,
        open: r.mode === 'open' ? `${baseUrl(req)}/o/${r.slug}` : null,
      },
      participants: ballots.map((b) => participantView(req, b)),
    });
  }));

  admin.patch('/rounds/:slug', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    const body = req.body || {};
    const patch = {};
    if (body.status === 'open' || body.status === 'closed') patch.status = body.status;
    if (VISIBILITY.includes(body.rankingVisibility)) patch.rankingVisibility = body.rankingVisibility;
    if (body.mode === 'open' || body.mode === 'tokens') patch.mode = body.mode;
    if (typeof body.title === 'string' && cleanName(body.title)) patch.title = cleanName(body.title);
    if (typeof body.description === 'string') patch.description = body.description.slice(0, 500);
    if (typeof body.allowAnonymous === 'boolean') patch.allowAnonymous = body.allowAnonymous;
    if (Array.isArray(body.questionIds)) {
      const ids = [...new Set(body.questionIds.filter((id) => BY_ID[id]))];
      if (ids.length < 2) return res.status(400).json({ error: 'Elige al menos 2 preguntas' });
      patch.questionIds = ids;
    }
    if (body.isDefault === true) await store.setSetting('defaultRound', r.slug);
    res.json(Object.keys(patch).length ? await store.updateRound(r.slug, patch) : r);
  }));

  admin.delete('/rounds/:slug', wrap(async (req, res) => {
    await store.deleteRound(req.params.slug);
    res.json({ ok: true });
  }));

  admin.post('/rounds/:slug/participants', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    const ballots = namesFrom(req.body || {}).map((n) => newBallot(r.slug, n));
    if (!ballots.length) return res.status(400).json({ error: 'Añade al menos un nombre' });
    await store.insertBallots(ballots);
    res.status(201).json(ballots.map((b) => participantView(req, b)));
  }));

  admin.delete('/ballots/:token', wrap(async (req, res) => {
    await store.deleteBallot(req.params.token);
    res.json({ ok: true });
  }));

  admin.get('/rounds/:slug/links.csv', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    const ballots = await store.listBallots(r.slug);
    const esc = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = ['nombre,enlace,estado'];
    for (const b of ballots) {
      const estado = b.submittedAt ? 'enviada' : placedCount(b) ? 'empezada' : 'pendiente';
      lines.push([esc(b.name), esc(`${baseUrl(req)}/t/${b.token}`), esc(estado)].join(','));
    }
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="enlaces-${r.slug}.csv"`);
    res.send('﻿' + lines.join('\r\n') + '\r\n');
  }));

  admin.get('/rounds/:slug/export.json', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    const ballots = await store.listBallots(r.slug);
    res.set('Content-Disposition', `attachment; filename="ranking-${r.slug}.json"`);
    res.json({ round: r, ballots, ranking: computeRanking(r, ballots, BY_ID) });
  }));

  app.use('/api/admin', admin);

  app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));
  app.use((err, req, res, next) => {
    console.error(err);
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON no válido' });
    res.status(500).json({ error: 'Error interno' });
  });

  app.listen(PORT, () => console.log(`CafeterIA tier list escuchando en el puerto ${PORT} (almacén: ${store.kind})`));
}

main().catch((err) => {
  console.error('No se pudo arrancar:', err);
  process.exit(1);
});
