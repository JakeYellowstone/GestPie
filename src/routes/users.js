/**
 * Gestion des comptes utilisateurs et de leurs droits d'accès.
 * Accès protégé par la fonctionnalité « utilisateurs » (voir server.js).
 *
 * Chaque compte a un profil prédéfini (rôle) qui fixe ses droits par défaut ;
 * l'administrateur peut ensuite ajouter ou retirer des fonctionnalités au cas par cas.
 * Seul l'écart au profil est stocké (table user_permissions).
 */
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { journaliser } = require('../utils/helpers');
const {
  FONCTIONNALITES, PROFILS, permissionsEffectives, ecartAuProfil,
} = require('../config/permissions');

const ROLES = Object.keys(PROFILS);

/** Lit les ajustements individuels : { [user_id]: { ajoutees, retirees } }. */
async function lireAjustements(conn, userId = null) {
  const [rows] = await conn.query(
    `SELECT user_id, permission, accorde FROM user_permissions ${userId ? 'WHERE user_id = ?' : ''}`,
    userId ? [userId] : []
  );
  const out = {};
  for (const r of rows) {
    out[r.user_id] ??= { ajoutees: [], retirees: [] };
    out[r.user_id][r.accorde ? 'ajoutees' : 'retirees'].push(r.permission);
  }
  return out;
}

/** Remplace les ajustements d'un compte par l'écart entre `souhaitees` et son profil. */
async function enregistrerAjustements(conn, userId, role, souhaitees) {
  const { ajoutees, retirees } = ecartAuProfil(role, souhaitees);
  await conn.query('DELETE FROM user_permissions WHERE user_id = ?', [userId]);
  const lignes = [...ajoutees.map((p) => [userId, p, 1]), ...retirees.map((p) => [userId, p, 0])];
  if (lignes.length) await conn.query('INSERT INTO user_permissions (user_id, permission, accorde) VALUES ?', [lignes]);
  return { ajoutees, retirees };
}

/** Résumé lisible pour le journal : « +rapports −journal ». */
const resumeEcart = ({ ajoutees, retirees }) =>
  [...ajoutees.map((p) => '+' + p), ...retirees.map((p) => '−' + p)].join(' ') || 'droits du profil';

/** Valide la liste de fonctionnalités reçue (undefined = non fournie). */
function lirePermissions(body) {
  if (body.permissions === undefined) return { ok: true, valeur: undefined };
  const codes = new Set(FONCTIONNALITES.map((f) => f.code));
  if (!Array.isArray(body.permissions) || !body.permissions.every((p) => codes.has(p))) {
    return { ok: false };
  }
  return { ok: true, valeur: body.permissions };
}

/** Catalogue des fonctionnalités et profils prédéfinis (pour le formulaire). */
router.get('/catalogue', (req, res) => {
  res.json({ fonctionnalites: FONCTIONNALITES, profils: PROFILS });
});

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, nom_complet, email, role, actif, created_at FROM users ORDER BY nom_complet'
    );
    const ajust = await lireAjustements(pool);
    res.json(rows.map((u) => {
      const { ajoutees = [], retirees = [] } = ajust[u.id] || {};
      return {
        ...u,
        permissions_ajoutees: ajoutees,
        permissions_retirees: retirees,
        permissions: permissionsEffectives(u.role, ajoutees, retirees),
      };
    }));
  } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
  const body = req.body || {};
  const { nom_complet, email, mot_de_passe, role } = body;
  if (!nom_complet || !email || !mot_de_passe || !ROLES.includes(role)) {
    return res.status(400).json({ error: 'Nom, email, mot de passe et profil valide sont requis.' });
  }
  if (mot_de_passe.length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
  const perms = lirePermissions(body);
  if (!perms.ok) return res.status(400).json({ error: 'Liste de fonctionnalités invalide.' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const hash = await bcrypt.hash(mot_de_passe, 10);
    const [r] = await conn.query(
      'INSERT INTO users (nom_complet, email, mot_de_passe, role) VALUES (?,?,?,?)',
      [nom_complet.trim(), email.trim().toLowerCase(), hash, role]
    );
    const ecart = perms.valeur
      ? await enregistrerAjustements(conn, r.insertId, role, perms.valeur)
      : { ajoutees: [], retirees: [] };
    await conn.commit();
    await journaliser(req.user.id, 'CREATION_UTILISATEUR', 'user', r.insertId,
      `${email} (${role}) — ${resumeEcart(ecart)}`);
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Un compte existe déjà avec cet email.' });
    next(e);
  } finally { conn.release(); }
});

router.put('/:id', async (req, res, next) => {
  const id = Number(req.params.id);
  const body = req.body || {};
  const { nom_complet, email, role, actif, mot_de_passe } = body;
  if (role && !ROLES.includes(role)) return res.status(400).json({ error: 'Profil invalide.' });
  if (id === req.user.id && actif !== undefined && !actif) {
    return res.status(400).json({ error: 'Impossible de désactiver votre propre compte.' });
  }
  if (mot_de_passe && mot_de_passe.length < 8) {
    return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
  }
  const perms = lirePermissions(body);
  if (!perms.ok) return res.status(400).json({ error: 'Liste de fonctionnalités invalide.' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[actuel]] = await conn.query('SELECT role FROM users WHERE id = ? FOR UPDATE', [id]);
    if (!actuel) { await conn.rollback(); return res.status(404).json({ error: 'Utilisateur introuvable.' }); }
    const roleFinal = role || actuel.role;

    // Garde-fou : l'administrateur ne peut pas se retirer à lui-même la gestion des comptes.
    if (id === req.user.id) {
      const ajust = (await lireAjustements(conn, id))[id] || { ajoutees: [], retirees: [] };
      const finales = perms.valeur
        ? permissionsEffectives(roleFinal, ...Object.values(ecartAuProfil(roleFinal, perms.valeur)))
        : permissionsEffectives(roleFinal, ajust.ajoutees, ajust.retirees);
      if (!finales.includes('utilisateurs')) {
        await conn.rollback();
        return res.status(400).json({ error: 'Vous ne pouvez pas retirer la gestion des comptes à votre propre compte.' });
      }
    }

    const fields = [];
    const params = [];
    if (nom_complet) { fields.push('nom_complet = ?'); params.push(nom_complet.trim()); }
    if (email) { fields.push('email = ?'); params.push(email.trim().toLowerCase()); }
    if (role) { fields.push('role = ?'); params.push(role); }
    if (actif !== undefined) { fields.push('actif = ?'); params.push(actif ? 1 : 0); }
    if (mot_de_passe) { fields.push('mot_de_passe = ?'); params.push(await bcrypt.hash(mot_de_passe, 10)); }
    if (!fields.length && !perms.valeur) {
      await conn.rollback();
      return res.status(400).json({ error: 'Aucune modification fournie.' });
    }

    if (fields.length) {
      params.push(id);
      await conn.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);
    }
    const ecart = perms.valeur ? await enregistrerAjustements(conn, id, roleFinal, perms.valeur) : null;
    await conn.commit();
    await journaliser(req.user.id, 'MODIFICATION_UTILISATEUR', 'user', id,
      ecart ? `Profil ${roleFinal} — ${resumeEcart(ecart)}` : null);
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Un compte existe déjà avec cet email.' });
    next(e);
  } finally { conn.release(); }
});

module.exports = router;
