const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const cfg = require('../config');
const db = require('../db');
const mailer = require('../mailer');
const { HttpError, asyncHandler } = require('../errors');
const { requireAuth, signToken } = require('../middleware/auth');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Hash factice pour garder un temps de réponse similaire si l'e-mail n'existe pas
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 10);

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name });

// Empreinte du hash actuel : rend le lien de reset utilisable une seule fois
const passwordVersion = (hash) => crypto.createHash('sha256').update(hash).digest('hex').slice(0, 16);

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new HttpError(400, 'Le mot de passe doit contenir au moins 8 caractères');
  }
}

// POST /api/auth/register  { email, password, name }
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim().slice(0, 100);
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Adresse e-mail invalide');
    checkPassword(req.body.password);

    const hash = await bcrypt.hash(req.body.password, 10);
    let user;
    try {
      const { rows } = await db.query(
        'INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id, email, name',
        [email, name, hash]
      );
      user = rows[0];
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'Cette adresse e-mail est déjà utilisée');
      throw err;
    }

    mailer.safeSend('welcome', mailer.sendWelcomeEmail(user));
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  })
);

// POST /api/auth/login  { email, password }
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    const { rows } = await db.query(
      'SELECT id, email, name, password_hash FROM users WHERE email = $1',
      [email]
    );
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'E-mail ou mot de passe incorrect');

    res.json({ token: signToken(user), user: publicUser(user) });
  })
);

// GET /api/auth/me
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await db.query('SELECT id, email, name FROM users WHERE id = $1', [req.user.id]);
    if (!rows[0]) throw new HttpError(401, 'Utilisateur introuvable');
    res.json({ user: publicUser(rows[0]) });
  })
);

// POST /api/auth/forgot-password  { email }
// Réponse identique que l'e-mail existe ou non (pas de fuite d'information)
router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const { rows } = await db.query(
      'SELECT id, email, name, password_hash FROM users WHERE email = $1',
      [email]
    );
    const user = rows[0];
    if (user) {
      const token = jwt.sign(
        { sub: String(user.id), purpose: 'reset', pv: passwordVersion(user.password_hash) },
        cfg.jwtSecret,
        { expiresIn: '15m' }
      );
      const link = `${cfg.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
      mailer.safeSend('reset', mailer.sendPasswordReset(user, link));
    }
    res.json({ message: 'Si cette adresse existe, un e-mail de réinitialisation a été envoyé.' });
  })
);

// POST /api/auth/reset-password  { token, password }
router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    checkPassword(req.body.password);
    let payload;
    try {
      payload = jwt.verify(String(req.body.token || ''), cfg.jwtSecret);
    } catch (_) {
      throw new HttpError(400, 'Lien invalide ou expiré');
    }
    if (payload.purpose !== 'reset') throw new HttpError(400, 'Lien invalide ou expiré');

    const { rows } = await db.query('SELECT id, password_hash FROM users WHERE id = $1', [payload.sub]);
    const user = rows[0];
    if (!user || passwordVersion(user.password_hash) !== payload.pv) {
      throw new HttpError(400, 'Lien invalide ou déjà utilisé');
    }

    const hash = await bcrypt.hash(req.body.password, 10);
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, user.id]);
    res.json({ message: 'Mot de passe mis à jour' });
  })
);

module.exports = router;
