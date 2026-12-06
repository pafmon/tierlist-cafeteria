// Persistencia de la aplicación. Un único código que habla "MongoDB";
// el controlador real (NeDB local o Atlas) lo decide src/db según la configuración.
const { connectDb } = require('./db');

function strip(doc) {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  return rest;
}

class Store {
  constructor(conn) {
    this.conn = conn;
    this.kind = conn.kind;
    this.db = conn.db;
  }
  async init() {
    this.rounds = this.db.collection('rounds');
    this.ballots = this.db.collection('ballots');
    this.settings = this.db.collection('settings');
    await this.rounds.createIndex({ slug: 1 }, { unique: true });
    await this.ballots.createIndex({ token: 1 }, { unique: true });
    await this.ballots.createIndex({ roundSlug: 1 });
    return this;
  }
  async ping() {
    await this.db.command({ ping: 1 });
  }
  async close() {
    await this.conn.close();
  }
  async listRounds() {
    return (await this.rounds.find({}).sort({ createdAt: -1 }).toArray()).map(strip);
  }
  async getRound(slug) {
    return strip(await this.rounds.findOne({ slug }));
  }
  async insertRound(round) {
    await this.rounds.insertOne({ ...round });
    return round;
  }
  async updateRound(slug, patch) {
    await this.rounds.updateOne({ slug }, { $set: patch });
    return this.getRound(slug);
  }
  async deleteRound(slug) {
    await this.ballots.deleteMany({ roundSlug: slug });
    await this.rounds.deleteOne({ slug });
  }
  async listBallots(roundSlug) {
    return (await this.ballots.find({ roundSlug }).sort({ createdAt: 1 }).toArray()).map(strip);
  }
  async getBallot(token) {
    return strip(await this.ballots.findOne({ token }));
  }
  async insertBallots(ballots) {
    if (ballots.length) await this.ballots.insertMany(ballots.map((b) => ({ ...b })));
    return ballots;
  }
  async updateBallot(token, patch) {
    await this.ballots.updateOne({ token }, { $set: patch });
    return this.getBallot(token);
  }
  async deleteBallot(token) {
    await this.ballots.deleteOne({ token });
  }
  // Banco de preguntas importado (si no hay ninguno se usa questions.json).
  async getQuestionBank() {
    const doc = await this.settings.findOne({ key: 'questionBank' });
    return doc ? { blocks: doc.blocks, questions: doc.questions, relations: doc.relations || [] } : null;
  }
  async saveQuestionBank(bank) {
    const { blocks, questions, relations } = bank;
    await this.settings.updateOne(
      { key: 'questionBank' },
      { $set: { key: 'questionBank', blocks, questions, relations, updatedAt: new Date().toISOString() } },
      { upsert: true }
    );
  }
  async getSetting(key) {
    const doc = await this.settings.findOne({ key });
    return doc ? doc.value : null;
  }
  async setSetting(key, value) {
    await this.settings.updateOne({ key }, { $set: { key, value } }, { upsert: true });
  }
  async usedQuestionIds() {
    const ids = new Set();
    for (const r of await this.rounds.find({}).toArray()) for (const id of r.questionIds || []) ids.add(id);
    return [...ids];
  }
}

async function createStore(env = process.env) {
  const conn = await connectDb(env);
  if (conn.kind === 'local (memoria)') {
    console.warn('ℹ️  Base de datos local en memoria (NeDB): los datos se pierden al parar. Define DB_PATH para guardarlos en disco.');
  }
  return new Store(conn).init();
}

module.exports = { createStore, Store };
