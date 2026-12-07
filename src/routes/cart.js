const express = require('express');
const db = require('../db');
const { HttpError, asyncHandler } = require('../errors');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const MAX_QTY = 99;

// Le panier est stocké en base (pas en mémoire) : le serveur reste stateless
async function readCart(userId) {
  const { rows } = await db.query(
    `SELECT ci.product_id AS "productId", p.name, p.price::float8 AS price, p.stock,
            ci.quantity, ROUND(p.price * ci.quantity, 2)::float8 AS subtotal
       FROM carts c
       JOIN cart_items ci ON ci.cart_id = c.id
       JOIN products p ON p.id = ci.product_id
      WHERE c.user_id = $1
      ORDER BY ci.product_id`,
    [userId]
  );
  const total = Math.round(rows.reduce((s, r) => s + r.subtotal * 100, 0)) / 100;
  return { items: rows, total };
}

async function getOrCreateCartId(userId) {
  await db.query('INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  const { rows } = await db.query('SELECT id FROM carts WHERE user_id = $1', [userId]);
  return rows[0].id;
}

// GET /api/cart
router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await readCart(req.user.id));
  })
);

// PUT /api/cart/items  { productId, quantity }  : fixe la quantité (0 = retirer)
router.put(
  '/items',
  asyncHandler(async (req, res) => {
    const productId = Number(req.body.productId);
    const quantity = Number(req.body.quantity);
    if (!Number.isInteger(productId) || productId <= 0) throw new HttpError(400, 'productId invalide');
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QTY) {
      throw new HttpError(400, `quantity doit être un entier entre 0 et ${MAX_QTY}`);
    }

    if (quantity === 0) {
      await db.query(
        `DELETE FROM cart_items ci USING carts c
          WHERE ci.cart_id = c.id AND c.user_id = $1 AND ci.product_id = $2`,
        [req.user.id, productId]
      );
    } else {
      const cartId = await getOrCreateCartId(req.user.id);
      // Une clé étrangère inexistante déclenche 23503 => 404 via errorHandler
      await db.query(
        `INSERT INTO cart_items (cart_id, product_id, quantity) VALUES ($1, $2, $3)
         ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
        [cartId, productId, quantity]
      );
    }
    res.json(await readCart(req.user.id));
  })
);

// DELETE /api/cart/items/:productId
router.delete(
  '/items/:productId(\\d+)',
  asyncHandler(async (req, res) => {
    await db.query(
      `DELETE FROM cart_items ci USING carts c
        WHERE ci.cart_id = c.id AND c.user_id = $1 AND ci.product_id = $2`,
      [req.user.id, req.params.productId]
    );
    res.json(await readCart(req.user.id));
  })
);

// DELETE /api/cart  : vide le panier
router.delete(
  '/',
  asyncHandler(async (req, res) => {
    await db.query(
      'DELETE FROM cart_items WHERE cart_id = (SELECT id FROM carts WHERE user_id = $1)',
      [req.user.id]
    );
    res.json({ items: [], total: 0 });
  })
);

module.exports = router;
