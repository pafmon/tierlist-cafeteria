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
const DEFAULT_BANK = require('./questions.json');
const { validateBank, validateConfig, exportConfig, publicBank, subsetBank } = require('./src/round-config');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const DEFAULT_TIERS = ['S', 'A', 'B', 'C', 'D'];
const VISIBILITY = ['public', 'afterSubmit', 'admin'];

// Plantilla para crear rankings nuevos: el banco que se importó antes de que cada ranking
// tuviera sus propias preguntas o, si no hay, questions.json.
let TEMPLATE = { ...DEFAULT_BANK, theme: 'IA y educación' };
const byId = (r) => Object.fromEntries(r.questions.map((q) => [q.id, q]));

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
    theme: r.theme || '',
    questions: r.questions,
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
// Los rankings creados cuando había un banco global pasan a guardar una copia de sus preguntas.
async function migrate(store) {
  const legacy = await store.getQuestionBank();
  if (legacy) TEMPLATE = { ...legacy, theme: 'IA y educación' };
  for (const r of await store.listRounds()) {
    if (Array.isArray(r.questions)) continue;
    const bank = subsetBank(TEMPLATE, r.questionIds || []);
    const order = Object.fromEntries((r.questionIds || []).map((id, i) => [id, i]));
    bank.questions.sort((a, b) => order[a.id] - order[b.id]);
    await store.updateRound(r.slug, { ...bank, questionIds: bank.questions.map((q) => q.id), theme: r.theme ?? TEMPLATE.theme });
  }
}

// Los mensajes de error de MongoDB pueden incluir la cadena de conexión: nunca la mostramos.
const hideUri = (msg) => String(msg).replace(/mongodb(\+srv)?:\/\/\S+/g, 'mongodb://***');

async function main() {
  // El servidor escucha en cuanto arranca (Render necesita ver el puerto abierto) y conecta con la
  // base de datos en paralelo, reintentando si falla. Mientras tanto la API responde 503.
  let store = null;
  let dbError = 'Conectando con la base de datos…';
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  // Las preguntas de un ranking viajan completas al crearlo, editarlo o importarlo.
  app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(['/api', '/healthz'], (req, res, next) => (store ? next() : res.status(503).json({ ok: false, error: dbError })));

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
    // Si se han quitado preguntas del ranking, desaparecen también de la tier list.
    const ids = new Set(r.questionIds);
    const placements = Object.fromEntries(Object.entries(b.placements || {}).map(([t, arr]) => [t, (arr || []).filter((id) => ids.has(id))]));
    res.json({ name: b.name, anonymous: Boolean(b.anonymous), placements, submittedAt: b.submittedAt, round: publicRound(r), blocks: r.blocks, bank: publicBank(r) });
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
    const ranking = computeRanking(r, await store.listBallots(r.slug), byId(r));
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
      const ranking = computeRanking(r, await store.listBallots(r.slug), byId(r));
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
        slug: r.slug, title: r.title, status: r.status, theme: r.theme || '',
        joinUrl: open ? `/o/${r.slug}` : null,
        // Por qué no hay botón para participar (lo usa la página principal para explicarlo).
        joinState: open ? 'open' : r.status !== 'open' ? 'closed' : 'personal',
        allowAnonymous: allowsAnonymous(r),
        rankingUrl: r.rankingVisibility === 'public' ? `/r/${r.slug}` : null,
      },
      bank: publicBank(r),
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
      blocks: r.blocks,
      bank: publicBank(r),
      ...computeRanking(r, ballots, byId(r)),
    });
  }));

  // ---------- API de administración ----------
  const admin = express.Router();
  admin.use((req, res, next) => {
    if (!ADMIN_KEY) return res.status(503).json({ error: 'Define ADMIN_KEY en las variables de entorno' });
    if (!isAdmin(req)) return res.status(401).json({ error: 'Clave de administración incorrecta' });
    next();
  });

  // Plantilla de ejemplo para empezar un ranking nuevo.
  admin.get('/template', (req, res) => res.json(publicBank(TEMPLATE)));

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

  const bankError = (res, v) => res.status(400).json({ error: v.errors[0] || 'Las preguntas tienen errores', errors: v.errors, warnings: v.warnings });

  async function createRound(fields, body) {
    const title = cleanName(fields.title) || 'Ranking sin título';
    const round = {
      slug: `${slugify(title)}-${randomId(4).toLowerCase()}`,
      title,
      theme: cleanName(fields.theme).slice(0, 120),
      description: String(fields.description || '').slice(0, 500),
      blocks: fields.blocks,
      questions: fields.questions,
      relations: fields.relations,
      questionIds: fields.questions.map((q) => q.id),
      tiers: DEFAULT_TIERS,
      tierLabels: DEFAULT_TIER_LABELS,
      mode: fields.mode === 'tokens' ? 'tokens' : 'open',
      allowAnonymous: fields.allowAnonymous !== false,
      status: 'open',
      rankingVisibility: VISIBILITY.includes(fields.rankingVisibility) ? fields.rankingVisibility : 'public',
      createdAt: now(),
    };
    await store.insertRound(round);
    if (body.isDefault === true) await store.setSetting('defaultRound', round.slug);
    const ballots = namesFrom(body).map((n) => newBallot(round.slug, n));
    await store.insertBallots(ballots);
    return { round, participants: ballots };
  }

  // Qué cambia en las preguntas de un ranking al guardar o importar.
  async function bankChanges(r, bank) {
    const before = new Set(r ? r.questionIds : []);
    const after = new Set(bank.questions.map((q) => q.id));
    const removed = [...before].filter((id) => !after.has(id));
    const voted = new Set();
    if (r && removed.length) {
      for (const b of await store.listBallots(r.slug)) for (const arr of Object.values(b.placements || {})) for (const id of arr || []) voted.add(id);
    }
    return {
      total: bank.questions.length, blocks: bank.blocks.length, relations: bank.relations.length,
      added: [...after].filter((id) => !before.has(id)), removed,
      removedWithVotes: removed.filter((id) => voted.has(id)),
    };
  }

  admin.post('/rounds', wrap(async (req, res) => {
    const body = req.body || {};
    const v = validateBank(body);
    if (!v.ok) return bankError(res, v);
    const { round, participants } = await createRound({ ...body, ...v.bank }, body);
    res.status(201).json({ round, participants: participants.map((b) => participantView(req, b)) });
  }));

  // Crea un ranking a partir de un JSON exportado (o el antiguo questions.json). Con dryRun solo lo valida.
  admin.post('/rounds/import', wrap(async (req, res) => {
    const body = req.body || {};
    const v = validateConfig(body.config);
    if (!v.ok) return res.status(400).json({ error: 'El JSON tiene errores', errors: v.errors, warnings: v.warnings });
    const c = v.config;
    const summary = { ...(await bankChanges(null, c)), title: c.title || 'Ranking importado', theme: c.theme || '' };
    if (body.dryRun) return res.json({ applied: false, summary, warnings: v.warnings });
    const { round } = await createRound({ ...c, ...c.settings, title: c.title || 'Ranking importado' }, body);
    res.status(201).json({ applied: true, round, summary, warnings: v.warnings });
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
    if (typeof body.theme === 'string') patch.theme = cleanName(body.theme).slice(0, 120);
    if (Array.isArray(body.questions)) {
      const v = validateBank(body);
      if (!v.ok) return bankError(res, v);
      Object.assign(patch, v.bank, { questionIds: v.bank.questions.map((q) => q.id) });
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

  // Configuración completa del ranking (nombre, temática, ajustes y preguntas) para guardarla o reutilizarla.
  admin.get('/rounds/:slug/config.json', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    res.set('Content-Disposition', `attachment; filename="configuracion-${r.slug}.json"`);
    res.json(exportConfig(r));
  }));

  // Sustituye la configuración de un ranking por la de un JSON. Con dryRun solo lo valida.
  admin.put('/rounds/:slug/config', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    const body = req.body || {};
    const v = validateConfig(body.config);
    if (!v.ok) return res.status(400).json({ error: 'El JSON tiene errores', errors: v.errors, warnings: v.warnings });
    const c = v.config;
    const summary = await bankChanges(r, c);
    if (body.dryRun) return res.json({ applied: false, summary, warnings: v.warnings });
    const patch = { blocks: c.blocks, questions: c.questions, relations: c.relations, questionIds: c.questions.map((q) => q.id), ...c.settings };
    if (c.title) patch.title = cleanName(c.title);
    if (c.theme !== undefined) patch.theme = c.theme;
    if (c.description !== undefined) patch.description = c.description.slice(0, 500);
    res.json({ applied: true, round: await store.updateRound(r.slug, patch), summary, warnings: v.warnings });
  }));

  admin.get('/rounds/:slug/export.json', wrap(async (req, res) => {
    const r = await store.getRound(req.params.slug);
    if (!r) return res.status(404).json({ error: 'Ranking no encontrado' });
    const ballots = await store.listBallots(r.slug);
    res.set('Content-Disposition', `attachment; filename="ranking-${r.slug}.json"`);
    res.json({ round: r, ballots, ranking: computeRanking(r, ballots, byId(r)) });
  }));

  app.use('/api/admin', admin);

  app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));
  app.use((err, req, res, next) => {
    console.error(err);
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON no válido' });
    res.status(500).json({ error: 'Error interno' });
  });

  app.listen(PORT, '0.0.0.0', () => console.log(`CafeterIA tier list escuchando en el puerto ${PORT}`));

  for (let attempt = 1; !store; attempt++) {
    try {
      const s = await createStore();
      await migrate(s);
      store = s;
      console.log(`Base de datos lista (almacén: ${s.kind})`);
    } catch (err) {
      dbError = 'La base de datos no responde; reintentando…';
      console.error(`No se pudo conectar con la base de datos (intento ${attempt}): ${hideUri(err.message)}`);
      const m = `${err.name} ${err.message}`;
      if (/querySrv|ENOTFOUND/i.test(m)) console.error('Pista: revisa MONGODB_URI; no se encuentra el servidor de esa dirección.');
      else if (/SSL|TLS|ServerSelection/i.test(m)) console.error('Pista: en MongoDB Atlas, Network Access debe permitir la IP del servidor (en Render, 0.0.0.0/0).');
      else if (/auth/i.test(m)) console.error('Pista: el usuario o la contraseña de MONGODB_URI no son correctos.');
      await new Promise((r) => setTimeout(r, 10000));
    }
  }
}

main().catch((err) => {
  console.error('No se pudo arrancar:', err);
  process.exit(1);
});
