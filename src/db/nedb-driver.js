// Adaptador local: expone un subconjunto de la API del driver oficial de MongoDB
// (MongoClient → Db → Collection → Cursor) sobre @seald-io/nedb.
// El resto de la aplicación no sabe si habla con NeDB o con MongoDB Atlas.
const path = require('path');
const fs = require('fs');
const Datastore = require('@seald-io/nedb');

function toMongoError(err) {
  if (err && err.errorType === 'uniqueViolated') {
    const e = new Error(`E11000 duplicate key error: ${err.key}`);
    e.code = 11000;
    e.name = 'MongoServerError';
    return e;
  }
  return err;
}

function oneSortKey(spec) {
  // Mongo admite { campo: 1 } o [['campo', 1]]; NeDB solo objetos.
  if (Array.isArray(spec)) return Object.fromEntries(spec.map((p) => (Array.isArray(p) ? p : [p, 1])));
  if (typeof spec === 'string') return { [spec]: 1 };
  return spec || {};
}

class NedbCursor {
  constructor(store, query, options = {}) {
    this._store = store;
    this._query = query || {};
    this._sort = options.sort ? oneSortKey(options.sort) : null;
    this._skip = options.skip || 0;
    this._limit = options.limit || 0;
    this._projection = options.projection || null;
  }
  sort(spec) { this._sort = oneSortKey(spec); return this; }
  skip(n) { this._skip = n; return this; }
  limit(n) { this._limit = n; return this; }
  project(p) { this._projection = p; return this; }
  async toArray() {
    let c = this._store.find(this._query);
    if (this._sort) c = c.sort(this._sort);
    if (this._skip) c = c.skip(this._skip);
    if (this._limit) c = c.limit(this._limit);
    if (this._projection) c = c.projection(this._projection);
    return c.execAsync();
  }
  async *[Symbol.asyncIterator]() {
    for (const doc of await this.toArray()) yield doc;
  }
}

class NedbCollection {
  constructor(name, store) {
    this.collectionName = name;
    this._store = store;
  }
  find(query, options) {
    return new NedbCursor(this._store, query, options);
  }
  async findOne(query, options = {}) {
    const docs = await new NedbCursor(this._store, query, { ...options, limit: 1 }).toArray();
    return docs[0] || null;
  }
  async insertOne(doc) {
    try {
      const saved = await this._store.insertAsync(doc);
      doc._id = saved._id; // como el driver oficial, añade _id al documento
      return { acknowledged: true, insertedId: saved._id };
    } catch (err) { throw toMongoError(err); }
  }
  async insertMany(docs) {
    if (!docs.length) return { acknowledged: true, insertedCount: 0, insertedIds: {} };
    try {
      const saved = await this._store.insertAsync(docs);
      const insertedIds = {};
      saved.forEach((d, i) => { docs[i]._id = d._id; insertedIds[i] = d._id; });
      return { acknowledged: true, insertedCount: saved.length, insertedIds };
    } catch (err) { throw toMongoError(err); }
  }
  async _update(filter, update, options, multi) {
    try {
      const r = await this._store.updateAsync(filter, update, { multi, upsert: Boolean(options && options.upsert) });
      const upserted = r.upsert ? r.affectedDocuments : null;
      return {
        acknowledged: true,
        matchedCount: upserted ? 0 : r.numAffected,
        modifiedCount: upserted ? 0 : r.numAffected,
        upsertedCount: upserted ? 1 : 0,
        upsertedId: upserted ? upserted._id : null,
      };
    } catch (err) { throw toMongoError(err); }
  }
  updateOne(filter, update, options) { return this._update(filter, update, options, false); }
  updateMany(filter, update, options) { return this._update(filter, update, options, true); }
  async replaceOne(filter, replacement, options) { return this._update(filter, replacement, options, false); }
  async findOneAndUpdate(filter, update, options = {}) {
    const before = await this.findOne(filter);
    await this.updateOne(before ? { _id: before._id } : filter, update, options);
    if (options.returnDocument === 'after') return before ? this.findOne({ _id: before._id }) : this.findOne(filter);
    return before;
  }
  async deleteOne(filter) {
    const n = await this._store.removeAsync(filter, { multi: false });
    return { acknowledged: true, deletedCount: n };
  }
  async deleteMany(filter) {
    const n = await this._store.removeAsync(filter || {}, { multi: true });
    return { acknowledged: true, deletedCount: n };
  }
  async countDocuments(filter) {
    return this._store.countAsync(filter || {});
  }
  async createIndex(spec, options = {}) {
    const fields = Object.keys(oneSortKey(spec));
    // NeDB indexa por campo; los índices compuestos se aceptan pero solo se indexa el primer campo.
    await this._store.ensureIndexAsync({ fieldName: fields.length > 1 ? fields : fields[0], unique: Boolean(options.unique), sparse: Boolean(options.sparse) });
    return fields.map((f) => `${f}_1`).join('_');
  }
  async drop() {
    await this._store.dropDatabaseAsync();
    return true;
  }
}

class NedbDb {
  constructor(name, dir) {
    this.databaseName = name;
    this._dir = dir; // null → todo en memoria
    this._collections = new Map();
  }
  collection(name) {
    if (!this._collections.has(name)) {
      const opts = this._dir
        ? { filename: path.join(this._dir, `${name}.db`), autoload: true }
        : { inMemoryOnly: true };
      this._collections.set(name, new NedbCollection(name, new Datastore(opts)));
    }
    return this._collections.get(name);
  }
  async command(cmd) {
    if (cmd && cmd.ping) return { ok: 1 };
    throw new Error(`Comando no soportado por el driver local: ${JSON.stringify(cmd)}`);
  }
}

class NedbClient {
  constructor({ dir } = {}) {
    this._dir = dir || null;
    this._dbs = new Map();
  }
  async connect() {
    if (this._dir) fs.mkdirSync(this._dir, { recursive: true });
    return this;
  }
  db(name = 'test') {
    if (!this._dbs.has(name)) {
      const dir = this._dir ? path.join(this._dir, name) : null;
      if (dir) fs.mkdirSync(dir, { recursive: true });
      this._dbs.set(name, new NedbDb(name, dir));
    }
    return this._dbs.get(name);
  }
  async close() {}
}

module.exports = { NedbClient, NedbDb, NedbCollection, NedbCursor };
