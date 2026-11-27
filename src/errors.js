class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Permet d'écrire des routes async sans try/catch (Express 4)
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFound(req, res, next) {
  next(new HttpError(404, `Route introuvable : ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON invalide' });
  }
  if (err.code === '23505') {
    return res.status(409).json({ error: 'Conflit : cette donnée existe déjà' });
  }
  if (err.code === '23503') {
    return res.status(404).json({ error: 'Ressource liée introuvable' });
  }
  // Base de données injoignable (pendant un failover par exemple)
  if (err.code === 'NO_PRIMARY' || err.code === 'ECONNREFUSED' || err.code === '57P01') {
    console.error('[db] indisponible :', err.message);
    return res.status(503).json({ error: 'Base de données momentanément indisponible, réessayez' });
  }
  console.error('[erreur]', err);
  return res.status(500).json({ error: 'Erreur interne du serveur' });
}

module.exports = { HttpError, asyncHandler, notFound, errorHandler };
