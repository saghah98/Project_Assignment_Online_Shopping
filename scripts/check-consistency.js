// Test 4 : vérifie la cohérence du stock et des commandes.
// Usage : node scripts/check-consistency.js   (variables d'environnement comme le serveur)
process.env.JWT_SECRET = process.env.JWT_SECRET || 'script';
const db = require('../src/db');

async function main() {
  let failures = 0;
  const fail = (msg) => {
    failures += 1;
    console.log(`  ✗ ${msg}`);
  };

  console.log('Primaire utilisé :', (await db.ping()).primary);

  // 1. stock courant + quantités commandées = stock initial
  const stock = await db.query(
    `SELECT p.id, p.name, p.initial_stock, p.stock, COALESCE(SUM(oi.quantity), 0)::int AS ordered
       FROM products p
       LEFT JOIN order_items oi ON oi.product_id = p.id
       LEFT JOIN orders o ON o.id = oi.order_id AND o.status = 'CONFIRMED'
      GROUP BY p.id ORDER BY p.id`
  );
  console.log('\n[1] Stock : initial = restant + commandé');
  for (const r of stock.rows) {
    const ok = r.stock >= 0 && r.stock + r.ordered === r.initial_stock;
    console.log(`  ${ok ? '✓' : '✗'} #${r.id} ${r.name}: initial=${r.initial_stock} restant=${r.stock} commandé=${r.ordered}`);
    if (!ok) failures += 1;
  }

  // 2. total de chaque commande = somme de ses lignes
  const totals = await db.query(
    `SELECT o.id, o.total::float8 AS total, COALESCE(SUM(oi.quantity * oi.unit_price), 0)::float8 AS lines
       FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
      GROUP BY o.id HAVING ABS(o.total - COALESCE(SUM(oi.quantity * oi.unit_price), 0)) > 0.001`
  );
  console.log('\n[2] Totaux des commandes');
  if (totals.rowCount === 0) console.log('  ✓ tous les totaux correspondent aux lignes');
  totals.rows.forEach((r) => fail(`commande #${r.id}: total=${r.total} lignes=${r.lines}`));

  // 3. aucune commande vide
  const empty = await db.query(
    `SELECT o.id FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE oi.id IS NULL`
  );
  console.log('\n[3] Commandes sans ligne');
  if (empty.rowCount === 0) console.log('  ✓ aucune');
  empty.rows.forEach((r) => fail(`commande #${r.id} sans ligne`));

  // 4. aucun doublon de clé d'idempotence (garanti par UNIQUE, vérifié quand même)
  const dup = await db.query(
    'SELECT idempotency_key, COUNT(*)::int AS n FROM orders GROUP BY idempotency_key HAVING COUNT(*) > 1'
  );
  console.log("\n[4] Doublons de clé d'idempotence");
  if (dup.rowCount === 0) console.log('  ✓ aucun doublon');
  dup.rows.forEach((r) => fail(`clé ${r.idempotency_key} présente ${r.n} fois`));

  const orders = await db.query('SELECT COUNT(*)::int AS n FROM orders');
  console.log(`\nCommandes en base : ${orders.rows[0].n}`);
  console.log(failures === 0 ? '\nRÉSULTAT : COHÉRENT ✓' : `\nRÉSULTAT : ${failures} ANOMALIE(S) ✗`);
  await db.closePool();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('Erreur :', err.message);
  await db.closePool();
  process.exit(2);
});
