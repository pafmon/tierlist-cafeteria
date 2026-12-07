// Punto único de conexión. Devuelve un objeto `db` con la API de MongoDB:
//   db.collection('x').find(...).sort(...).toArray(), findOne, insertOne, updateOne, ...
// El controlador se elige solo por configuración:
//   DB_DRIVER=local  → NeDB (en memoria, o en disco si defines DB_PATH)
//   DB_DRIVER=atlas  → MongoDB Atlas (o cualquier MongoDB) con MONGODB_URI
// Si no defines DB_DRIVER: atlas cuando hay MONGODB_URI, local en otro caso.
const { NedbClient } = require('./nedb-driver');

function resolveDriver(env = process.env) {
  const raw = String(env.DB_DRIVER || '').trim().toLowerCase();
  if (['local', 'nedb', 'memory'].includes(raw)) return 'local';
  if (['atlas', 'mongo', 'mongodb'].includes(raw)) return 'atlas';
  if (raw) throw new Error(`DB_DRIVER desconocido: "${env.DB_DRIVER}" (usa local o atlas)`);
  return env.MONGODB_URI ? 'atlas' : 'local';
}

async function connectDb(env = process.env) {
  const driver = resolveDriver(env);
  const dbName = env.MONGODB_DB || 'cafeteria';
  let client;
  if (driver === 'atlas') {
    if (!env.MONGODB_URI) throw new Error('DB_DRIVER=atlas necesita MONGODB_URI');
    const { MongoClient } = require('mongodb');
    client = new MongoClient(env.MONGODB_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 10000 });
  } else {
    client = new NedbClient({ dir: env.DB_PATH || null });
  }
  await client.connect();
  const kind = driver === 'atlas' ? 'atlas' : env.DB_PATH ? 'local (disco)' : 'local (memoria)';
  return { kind, client, db: client.db(dbName), close: () => client.close() };
}

module.exports = { connectDb, resolveDriver };
