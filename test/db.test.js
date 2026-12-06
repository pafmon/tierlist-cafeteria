const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { connectDb, resolveDriver } = require('../src/db');

test('elige el controlador según la configuración', () => {
  assert.strictEqual(resolveDriver({}), 'local');
  assert.strictEqual(resolveDriver({ MONGODB_URI: 'mongodb://x' }), 'atlas');
  assert.strictEqual(resolveDriver({ DB_DRIVER: 'local', MONGODB_URI: 'mongodb://x' }), 'local');
  assert.strictEqual(resolveDriver({ DB_DRIVER: 'atlas' }), 'atlas');
  assert.throws(() => resolveDriver({ DB_DRIVER: 'otra' }));
});

test('el driver local habla la API de MongoDB', async () => {
  const { db, kind } = await connectDb({ DB_DRIVER: 'local' });
  assert.strictEqual(kind, 'local (memoria)');
  const c = db.collection('cosas');
  await c.createIndex({ k: 1 }, { unique: true });
  const r1 = await c.insertOne({ k: 'a', n: 2 });
  assert.ok(r1.insertedId);
  const r2 = await c.insertMany([{ k: 'b', n: 1 }, { k: 'c', n: 3 }]);
  assert.strictEqual(r2.insertedCount, 2);
  await assert.rejects(c.insertOne({ k: 'a' }), (e) => e.code === 11000);
  const sorted = await c.find({ n: { $gte: 2 } }).sort({ n: -1 }).toArray();
  assert.deepStrictEqual(sorted.map((d) => d.k), ['c', 'a']);
  const u = await c.updateOne({ k: 'b' }, { $set: { n: 10 } });
  assert.strictEqual(u.matchedCount, 1);
  assert.strictEqual((await c.findOne({ k: 'b' })).n, 10);
  assert.strictEqual(await c.findOne({ k: 'zz' }), null);
  assert.strictEqual(await c.countDocuments({}), 3);
  assert.strictEqual((await c.deleteMany({ n: { $gt: 2 } })).deletedCount, 2);
  assert.deepStrictEqual(await db.command({ ping: 1 }), { ok: 1 });
});

test('con DB_PATH los datos sobreviven a un reinicio', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cafeteria-'));
  const a = await connectDb({ DB_DRIVER: 'local', DB_PATH: dir });
  await a.db.collection('x').insertOne({ k: 1 });
  const b = await connectDb({ DB_DRIVER: 'local', DB_PATH: dir });
  assert.strictEqual((await b.db.collection('x').findOne({ k: 1 })).k, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
