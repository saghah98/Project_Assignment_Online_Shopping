const express = require('express');
const db = require('../db');
const mailer = require('../mailer');
const { HttpError, asyncHandler } = require('../errors');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Lit une ou toutes les commandes d'un utilisateur, avec leurs lignes
async function fetchOrders(userId, orderId = null) {
  const params = orderId ? [userId, orderId] : [userId];
  const { rows } = await db.query(
    `SELECT o.id, o.total_price::float8 AS total, o.status, o.created_at AS "createdAt",
            COALESCE(
              json_agg(json_build_object(
                'productId', oi.product_id, 'name', p.name,
                'quantity', oi.quantity, 'unitPrice', oi.unit_price::float8
              ) ORDER BY oi.product_id) FILTER (WHERE oi.product_id IS NOT NULL),
              '[]'
            ) AS items
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN products p ON p.id = oi.product_id
      WHERE o.user_id = $1 ${orderId ? 'AND o.id = $2' : ''}
      GROUP BY o.id
      ORDER BY o.id DESC`,
    params
  );
  return rows;
}

/*
 * POST /api/orders   (header Idempotency-Key: <uuid>)
 * Transforme le panier en commande, en UNE transaction :
 *   1. INSERT de la commande avec la clé d'idempotence (UNIQUE) : un doublon est détecté ici
 *   2. décrément atomique du stock : UPDATE ... WHERE stock >= qty  (jamais négatif)
 *   3. total calculé côté serveur à partir des prix de la base
 *   4. panier vidé
 * Si une étape échoue, ROLLBACK : ni stock perdu, ni commande à moitié créée.
 * La transaction est rejouable sans danger (utile lors d'un failover).
 */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const key = String(req.get('Idempotency-Key') || req.body.idempotencyKey || '')
      .trim()
      .toLowerCase();
    if (!UUID_RE.test(key)) {
      throw new HttpError(400, 'Header Idempotency-Key (UUID) requis pour créer une commande');
    }
    const userId = req.user.id;

    const { orderId, duplicate } = await db.withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO orders (user_id, idempotency_key, total_price, status)
         VALUES ($1, $2, 0, 'placed')
         ON CONFLICT (user_id, idempotency_key) DO NOTHING
         RETURNING id`,
        [userId, key]
      );

      // Clé déjà vue : on renvoie la commande existante, sans rien refaire
      if (inserted.rowCount === 0) {
        const existing = await client.query(
          'SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2',
          [userId, key]
        );
        if (!existing.rows[0]) throw new HttpError(409, "Cette clé d'idempotence est déjà utilisée");
        return { orderId: existing.rows[0].id, duplicate: true };
      }
      const id = inserted.rows[0].id;

      // Tri par produit : ordre de verrouillage identique partout => pas de deadlock
      const cart = await client.query(
        `SELECT ci.product_id, ci.quantity
           FROM carts c
           JOIN cart_items ci ON ci.cart_id = c.id
          WHERE c.user_id = $1
          ORDER BY ci.product_id`,
        [userId]
      );
      if (cart.rowCount === 0) throw new HttpError(400, 'Le panier est vide');

      let totalCents = 0;
      for (const line of cart.rows) {
        const updated = await client.query(
          `UPDATE products SET stock = stock - $2
            WHERE id = $1 AND stock >= $2
        RETURNING name, ROUND(price * 100)::int AS cents`,
          [line.product_id, line.quantity]
        );
        if (updated.rowCount === 0) {
          const p = await client.query('SELECT name, stock FROM products WHERE id = $1', [line.product_id]);
          const label = p.rows[0] ? p.rows[0].name : `#${line.product_id}`;
          throw new HttpError(409, `Stock insuffisant pour « ${label} »`, {
            productId: line.product_id,
            available: p.rows[0] ? p.rows[0].stock : 0,
            requested: line.quantity,
          });
        }
        const { cents } = updated.rows[0];
        totalCents += cents * line.quantity;
        await client.query(
          'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)',
          [id, line.product_id, line.quantity, (cents / 100).toFixed(2)]
        );
      }

      await client.query('UPDATE orders SET total_price = $2 WHERE id = $1', [id, (totalCents / 100).toFixed(2)]);
      await client.query(
        'DELETE FROM cart_items WHERE cart_id = (SELECT id FROM carts WHERE user_id = $1)',
        [userId]
      );
      return { orderId: id, duplicate: false };
    });

    const [order] = await fetchOrders(userId, orderId);

    // E-mail uniquement pour une nouvelle commande, jamais bloquant
    if (!duplicate) {
      const { rows } = await db.query(
        'SELECT email, username, display_name FROM users WHERE id = $1',
        [userId]
      );
      if (rows[0]) mailer.safeSend('order', mailer.sendOrderConfirmation(rows[0], order));
    }

    res.status(duplicate ? 200 : 201).json({ duplicate, order });
  })
);

// GET /api/orders  : mes commandes
router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({ orders: await fetchOrders(req.user.id) });
  })
);

// GET /api/orders/:id
router.get(
  '/:id(\\d+)',
  asyncHandler(async (req, res) => {
    const [order] = await fetchOrders(req.user.id, Number(req.params.id));
    if (!order) throw new HttpError(404, 'Commande introuvable');
    res.json({ order });
  })
);

module.exports = router;
