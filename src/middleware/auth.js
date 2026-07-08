/** Authentification JWT et contrôle d'accès par rôle. */
const jwt = require('jsonwebtoken');

/** Vérifie le jeton et attache l'utilisateur à la requête. */
function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentification requise.' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
  }
}

/** Restreint l'accès aux rôles listés. Ex : roles('admin','agent') */
function roles(...allowed) {
  return (req, res, next) => {
    if (!req.user || !allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'Vous n\'avez pas les droits nécessaires pour cette action.' });
    }
    next();
  };
}

/** Tout rôle capable d'écrire sur les bénéficiaires. */
const canWrite = roles('admin', 'agent');
/** Rôles de pilotage (rapports, journal). */
const canManage = roles('admin', 'gestionnaire');

module.exports = { authRequired, roles, canWrite, canManage };
