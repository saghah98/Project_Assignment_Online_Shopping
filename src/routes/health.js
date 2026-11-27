const express = require('express');
const cfg = require('../config');
const db = require('../db');

const router = express.Router();

/*
 * GET /health : interrogé par le load balancer (ex. toutes les 2 s).
 * 200 = instance saine (processus + base joignable), 503 = à retirer de la rotation.
 */
router.get('/', async (req, res) => {
  const database = await db.ping();
  res.status(database.ok ? 200 : 503).json({
    status: database.ok ? 'ok' : 'degraded',
    instance: cfg.instance,
    uptimeSeconds: Math.round(process.uptime()),
    database,
  });
});

module.exports = router;
