const { Pool, Client } = require('pg');
const cfg = require('./config');

/*
 * Accès à PostgreSQL avec détection automatique du primaire.
 *  - DB_HOSTS contient tous les nœuds (primaire + réplica).
 *  - On interroge chaque nœud : pg_is_in_recovery() = false  =>  c'est le primaire.
 *  - Si la connexion casse (failover), on jette le pool, on redécouvre le primaire
 *    et on rejoue l'opération (les transactions sont idempotentes, voir routes/orders.js).
 */

let pool = null;
let currentPrimary = null;
let discovering = null;

const RETRYABLE_CODES = new Set([
  'NO_PRIMARY', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN',
  '57P01', '57P02', '57P03', // arrêt / redémarrage du serveur
  '08000', '08001', '08003', '08004', '08006', // erreurs de connexion
  '25006', // écriture tentée sur un réplica (lecture seule)
  '40001', '40P01', // sérialisation / deadlock
]);

const RETRYABLE_MESSAGES =
  /Connection terminated|connection timeout|timeout exceeded when trying to connect|Client has encountered a connection error/i;

function isRetryable(err) {
  if (!err) return false;
  return RETRYABLE_CODES.has(err.code) || RETRYABLE_MESSAGES.test(err.message || '');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseHost(entry) {
  const [host, port] = entry.split(':');
  return { host, port: Number(port || 5432) };
}

function baseConfig({ host, port }) {
  return {
    host,
    port,
    user: cfg.db.user,
    password: cfg.db.password,
    database: cfg.db.database,
  };
}

async function isPrimary(node) {
  const probe = new Client({ ...baseConfig(node), connectionTimeoutMillis: 2000 });
  probe.on('error', () => {});
  try {
    await probe.connect();
    const res = await probe.query('SELECT pg_is_in_recovery() AS replica');
    return res.rows[0].replica === false;
  } catch (_) {
    return false;
  } finally {
    probe.end().catch(() => {});
  }
}

async function discoverPrimary() {
  for (const entry of cfg.db.hosts) {
    const node = parseHost(entry);
    if (await isPrimary(node)) return node;
  }
  const err = new Error('Aucun primaire PostgreSQL disponible');
  err.code = 'NO_PRIMARY';
  throw err;
}

function resetPool(p) {
  if (pool === p) {
    pool = null;
    currentPrimary = null;
  }
  p.end().catch(() => {});
}

async function getPool() {
  if (pool) return pool;
  if (!discovering) {
    discovering = (async () => {
      const node = await discoverPrimary();
      const p = new Pool({
        ...baseConfig(node),
        max: cfg.db.poolMax,
        idleTimeoutMillis: 10000,
        connectionTimeoutMillis: 3000,
        keepAlive: true,
      });
      p.on('error', (err) => {
        console.error('[db] erreur sur une connexion inactive :', err.message);
        resetPool(p);
      });
      pool = p;
      currentPrimary = `${node.host}:${node.port}`;
      console.log(`[db] primaire sélectionné : ${currentPrimary}`);
      return p;
    })().finally(() => {
      discovering = null;
    });
  }
  return discovering;
}

async function withRetry(fn, attempts = cfg.db.retries) {
  let lastError;
  for (let i = 1; i <= attempts; i += 1) {
    let p = null;
    try {
      p = await getPool();
      return await fn(p);
    } catch (err) {
      lastError = err;
      if (!isRetryable(err) || i === attempts) throw err;
      console.warn(`[db] tentative ${i}/${attempts} échouée (${err.code || err.message}), nouvelle recherche du primaire`);
      if (p) resetPool(p);
      await sleep(cfg.db.retryDelayMs * i);
    }
  }
  throw lastError;
}

function query(text, params) {
  return withRetry((p) => p.query(text, params));
}

/*
 * Exécute fn(client) dans une transaction. En cas de panne de connexion,
 * toute la transaction est rejouée : fn doit donc être idempotente.
 */
function withTransaction(fn) {
  return withRetry(async (p) => {
    const client = await p.connect();
    let failure = null;
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      failure = err;
      try {
        await client.query('ROLLBACK');
      } catch (_) {
        /* connexion déjà morte */
      }
      throw err;
    } finally {
      // release(true) détruit la connexion si elle est cassée
      client.release(isRetryable(failure));
    }
  });
}

// Un seul essai, sans retry : sert au health check du load balancer
async function ping() {
  try {
    await withRetry((p) => p.query('SELECT 1'), 1);
    return { ok: true, primary: currentPrimary };
  } catch (err) {
    if (pool) resetPool(pool);
    return { ok: false, error: err.message };
  }
}

async function closePool() {
  if (pool) {
    const p = pool;
    pool = null;
    await p.end().catch(() => {});
  }
}

module.exports = { query, withTransaction, ping, closePool, getCurrentPrimary: () => currentPrimary };
