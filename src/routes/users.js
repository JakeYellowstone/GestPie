/** Gestion des comptes utilisateurs — réservé à l'Administrateur. */
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { roles } = require('../middleware/auth');
const { journaliser } = require('../utils/helpers');

const ROLES = ['admin', 'gestionnaire', 'agent', 'consultant'];
router.use(roles('admin'));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, nom_complet, email, role, actif, created_at FROM users ORDER BY nom_complet'
    );
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
  try {
    const { nom_complet, email, mot_de_passe, role } = req.body || {};
    if (!nom_complet || !email || !mot_de_passe || !ROLES.includes(role)) {
      return res.status(400).json({ error: 'Nom, email, mot de passe et rôle valide sont requis.' });
    }
    if (mot_de_passe.length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
    const hash = await bcrypt.hash(mot_de_passe, 10);
    const [r] = await pool.query(
      'INSERT INTO users (nom_complet, email, mot_de_passe, role) VALUES (?,?,?,?)',
      [nom_complet.trim(), email.trim().toLowerCase(), hash, role]
    );
    await journaliser(req.user.id, 'CREATION_UTILISATEUR', 'user', r.insertId, `${email} (${role})`);
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Un compte existe déjà avec cet email.' });
    next(e);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { nom_complet, email, role, actif, mot_de_passe } = req.body || {};
    if (role && !ROLES.includes(role)) return res.status(400).json({ error: 'Rôle invalide.' });
    if (id === req.user.id && actif === 0) return res.status(400).json({ error: 'Impossible de désactiver votre propre compte.' });

    const fields = [];
    const params = [];
    if (nom_complet) { fields.push('nom_complet = ?'); params.push(nom_complet.trim()); }
    if (email) { fields.push('email = ?'); params.push(email.trim().toLowerCase()); }
    if (role) { fields.push('role = ?'); params.push(role); }
    if (actif !== undefined) { fields.push('actif = ?'); params.push(actif ? 1 : 0); }
    if (mot_de_passe) {
      if (mot_de_passe.length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
      fields.push('mot_de_passe = ?'); params.push(await bcrypt.hash(mot_de_passe, 10));
    }
    if (!fields.length) return res.status(400).json({ error: 'Aucune modification fournie.' });

    params.push(id);
    const [r] = await pool.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);
    if (!r.affectedRows) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    await journaliser(req.user.id, 'MODIFICATION_UTILISATEUR', 'user', id);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Un compte existe déjà avec cet email.' });
    next(e);
  }
});

module.exports = router;
