const jwt = require('jsonwebtoken');
const cfg = require('../config');
const { HttpError } = require('../errors');

/*
 * Authentification stateless : le serveur ne garde aucune session.
 * Le JWT est signé avec un secret partagé par toutes les instances,
 * donc n'importe quel app server peut le vérifier.
 */
function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new HttpError(401, 'Authentification requise (header Authorization: Bearer <token>)'));
  }
  try {
    const payload = jwt.verify(token, cfg.jwtSecret);
    if (payload.purpose) throw new Error('mauvais type de token'); // refuse les tokens de reset
    req.user = { id: Number(payload.sub), email: payload.email };
    return next();
  } catch (_) {
    return next(new HttpError(401, 'Token invalide ou expiré'));
  }
}

function signToken(user) {
  return jwt.sign({ sub: String(user.id), email: user.email }, cfg.jwtSecret, {
    expiresIn: cfg.jwtExpiresIn,
  });
}

module.exports = { requireAuth, signToken };
