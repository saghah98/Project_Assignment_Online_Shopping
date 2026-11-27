require('dotenv').config();
const { Client } = require('pg');

const hosts = (process.env.DB_HOSTS || 'localhost:5432').split(',');

(async () => {
  for (const h of hosts) {
    const [host, port] = h.trim().split(':');
    const c = new Client({
      host,
      port: Number(port || 5432),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      connectionTimeoutMillis: 3000,
    });
    try {
      await c.connect();
      const r = await c.query('SELECT pg_is_in_recovery() AS r');
      console.log(h, '-> CONNEXION OK, est un réplica ?', r.rows[0].r);
      await c.end();
    } catch (e) {
      console.log(h, '-> ÉCHEC :', e.code || '', e.message);
    }
  }
  console.log('utilisateur :', process.env.DB_USER);
  console.log('base        :', process.env.DB_NAME);
  console.log('mot de passe: longueur', (process.env.DB_PASSWORD || '').length, 'caractères');
})();