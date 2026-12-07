const express = require('express');
const db = require('../db');
const { HttpError, asyncHandler } = require('../errors');

const router = express.Router();

const COLUMNS = `p.id, p.name, p.description, p.price::float8 AS price, p.stock,
                 p.tags, p.image_url AS "imageUrl", c.name AS category, s.name AS subcategory`;
const FROM = `FROM products p
              JOIN subcategories s ON s.id = p.subcategory_id
              JOIN categories c ON c.id = s.category_id`;

// GET /api/products  (public) : catalogue avec stock restant
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} ${FROM} ORDER BY p.id`);
    res.json({ products: rows });
  })
);

// GET /api/products/:id
router.get(
  '/:id(\\d+)',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} ${FROM} WHERE p.id = $1`, [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Produit introuvable');
    res.json({ product: rows[0] });
  })
);

module.exports = router;
