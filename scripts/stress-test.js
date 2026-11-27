// Test de concurrence : N clients commandent EN MÊME TEMPS le même produit à stock limité.
// Usage : BASE_URL=http://localhost:8080 PRODUCT_ID=8 CLIENTS=20 node scripts/stress-test.js
// Résultat attendu avec le "Dernier article" (stock 1) : 1 commande réussie (201), les autres 409.
const crypto = require('crypto');

const BASE = process.env.BASE_URL || 'http://localhost:8080';
const PRODUCT_ID = Number(process.env.PRODUCT_ID || 8);
const CLIENTS = Number(process.env.CLIENTS || 20);

async function api(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, server: res.headers.get('x-served-by') };
}

async function main() {
  const run = crypto.randomBytes(3).toString('hex');
  console.log(`Préparation de ${CLIENTS} clients…`);

  const clients = await Promise.all(
    Array.from({ length: CLIENTS }, async (_, i) => {
      const reg = await api('POST', '/api/auth/register', {
        body: { email: `stress-${run}-${i}@test.local`, password: 'motdepasse123', name: `Client ${i}` },
      });
      if (reg.status !== 201) throw new Error(`inscription échouée : ${JSON.stringify(reg.json)}`);
      const token = reg.json.token;
      await api('PUT', '/api/cart/items', { token, body: { productId: PRODUCT_ID, quantity: 1 } });
      return token;
    })
  );

  console.log('Envoi simultané des commandes…');
  const results = await Promise.all(
    clients.map((token) =>
      api('POST', '/api/orders', { token, headers: { 'Idempotency-Key': crypto.randomUUID() } })
    )
  );

  const count = {};
  const servers = {};
  results.forEach((r) => {
    count[r.status] = (count[r.status] || 0) + 1;
    servers[r.server] = (servers[r.server] || 0) + 1;
  });
  console.log('Codes HTTP :', count);
  console.log('Répartition par instance :', servers);

  // Test anti-doublon : même clé envoyée 5 fois => 1 seule commande
  const dupKey = crypto.randomUUID();
  const t = clients[0];
  await api('PUT', '/api/cart/items', { token: t, body: { productId: 7, quantity: 1 } });
  const dups = await Promise.all(
    Array.from({ length: 5 }, () => api('POST', '/api/orders', { token: t, headers: { 'Idempotency-Key': dupKey } }))
  );
  const ids = new Set(dups.filter((d) => d.json.order).map((d) => d.json.order.id));
  console.log(`Même clé x5 : statuts ${dups.map((d) => d.status).join(',')} -> ${ids.size} commande(s) distincte(s)`);
  console.log(ids.size === 1 ? 'Anti-doublon OK ✓' : 'Anti-doublon KO ✗');
  console.log('\nLancez maintenant : npm run check');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
