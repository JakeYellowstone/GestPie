/** Authentification JWT et contrôle d'accès par fonctionnalité. */
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { PROFILS, permissionsEffectives } = require('../config/permissions');

/**
 * Charge un compte actif et ses droits effectifs depuis la base.
 * Lu à chaque requête : un changement de droits ou une désactivation
 * s'applique immédiatement, sans attendre l'expiration du jeton.
 */
async function chargerUtilisateur(id) {
  const [[u]] = await pool.query(
    'SELECT id, nom_complet, email, role FROM users WHERE id = ? AND actif = 1', [id]
  );
  if (!u) return null;
  const [rows] = await pool.query('SELECT permission, accorde FROM user_permissions WHERE user_id = ?', [id]);
  const ajoutees = rows.filter((r) => r.accorde).map((r) => r.permission);
  const retirees = rows.filter((r) => !r.accorde).map((r) => r.permission);
  return {
    id: u.id,
    nom: u.nom_complet,
    email: u.email,
    role: u.role,
    profil: PROFILS[u.role]?.libelle || u.role,
    personnalise: rows.length > 0,
    permissions: permissionsEffectives(u.role, ajoutees, retirees),
  };
}

/** Vérifie le jeton et attache l'utilisateur (avec ses droits) à la requête. */
async function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentification requise.' });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
  }
  try {
    req.user = await chargerUtilisateur(payload.id);
    if (!req.user) return res.status(401).json({ error: 'Compte désactivé ou introuvable.' });
    next();
  } catch (e) { next(e); }
}

/** Autorise si l'utilisateur dispose d'au moins une des fonctionnalités listées. */
function permission(...codes) {
  return (req, res, next) => {
    if (!req.user || !codes.some((c) => req.user.permissions.includes(c))) {
      return res.status(403).json({ error: 'Vous n\'avez pas les droits nécessaires pour cette action.' });
    }
    next();
  };
}

module.exports = { authRequired, permission, chargerUtilisateur };
