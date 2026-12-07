const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');

const cfg = require('./config');
const db = require('./db');
const { notFound, errorHandler } = require('./errors');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true); // derrière le load balancer

// Chaque réponse indique quelle instance l'a servie (test de répartition)
app.use((req, res, next) => {
  res.setHeader('X-Served-By', cfg.instance);
  next();
});
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: cfg.corsOrigin, exposedHeaders: ['X-Served-By'] }));
app.use(express.json({ limit: '100kb' }));
app.use('/product-images', express.static(path.join(__dirname, '..', 'product-images')));

// Journal minimal : instance, méthode, URL, statut, durée
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path !== '/health') {
      console.log(`[${cfg.instance}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start} ms)`);
    }
  });
  next();
});

app.use('/health', require('./routes/health'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/cart', require('./routes/cart'));
app.use('/api/orders', require('./routes/orders'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;

if (require.main === module) {
  const server = app.listen(cfg.port, '0.0.0.0', () => {
    console.log(`[${cfg.instance}] serveur d'application démarré sur le port ${cfg.port}`);
  });

  // Arrêt propre : on finit les requêtes en cours avant de couper
  const shutdown = (signal) => {
    console.log(`[${cfg.instance}] ${signal} reçu, arrêt en cours…`);
    server.close(async () => {
      await db.closePool();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
}
