const os = require('os');
require('dotenv').config();

function list(value, fallback) {
  return (value || fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

if (!process.env.JWT_SECRET) {
  console.error('[config] JWT_SECRET manquant : définissez-le dans .env (identique sur toutes les instances)');
  process.exit(1);
}

module.exports = {
  port: Number(process.env.PORT || 3000),
  instance: process.env.INSTANCE_NAME || os.hostname(),
  appUrl: process.env.APP_URL || 'http://localhost:8080',
  corsOrigin: process.env.CORS_ORIGIN || '*',

  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '2h',

  db: {
    hosts: list(process.env.DB_HOSTS, 'localhost:5432'),
    user: process.env.DB_USER || 'shop',
    password: process.env.DB_PASSWORD || 'shop_password',
    database: process.env.DB_NAME || 'shop',
    poolMax: Number(process.env.DB_POOL_MAX || 10),
    retries: Number(process.env.DB_RETRIES || 5),
    retryDelayMs: Number(process.env.DB_RETRY_DELAY_MS || 500),
  },

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'Boutique <no-reply@boutique.local>',
  },
};
