const express = require('express');
const db = require('../db');
const { HttpError, asyncHandler } = require('../errors');

const router = express.Router();

const COLUMNS = 'id, name, description, price::float8 AS price, stock';

// GET /api/products  (public) : catalogue avec stock restant
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM products ORDER BY id`);
    res.json({ products: rows });
  })
);

// GET /api/products/:id
router.get(
  '/:id(\\d+)',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM products WHERE id = $1`, [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Produit introuvable');
    res.json({ product: rows[0] });
  })
);

module.exports = router;
