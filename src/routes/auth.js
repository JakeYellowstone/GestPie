/** Authentification : connexion et profil courant. */
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');
const { journaliser } = require('../utils/helpers');

// Anti force-brute simple : 10 tentatives / 15 min par IP.
const attempts = new Map();
function throttle(req, res, next) {
  const now = Date.now();
  const rec = attempts.get(req.ip) || { count: 0, reset: now + 15 * 60 * 1000 };
  if (now > rec.reset) { rec.count = 0; rec.reset = now + 15 * 60 * 1000; }
  if (rec.count >= 10) return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
  rec.count++;
  attempts.set(req.ip, rec);
  next();
}

router.post('/login', throttle, async (req, res, next) => {
  try {
    const { email, mot_de_passe } = req.body || {};
    if (!email || !mot_de_passe) return res.status(400).json({ error: 'Email et mot de passe requis.' });

    const [rows] = await pool.query('SELECT * FROM users WHERE email = ? AND actif = 1', [email]);
    const user = rows[0];
    const ok = user && (await bcrypt.compare(mot_de_passe, user.mot_de_passe));
    if (!ok) return res.status(401).json({ error: 'Identifiants incorrects.' });

    attempts.delete(req.ip);
    const token = jwt.sign(
      { id: user.id, nom: user.nom_complet, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES || '8h' }
    );
    await journaliser(user.id, 'CONNEXION', 'user', user.id, `Connexion de ${user.email}`);
    res.json({ token, user: { id: user.id, nom: user.nom_complet, email: user.email, role: user.role } });
  } catch (e) { next(e); }
});

router.get('/me', authRequired, (req, res) => res.json({ user: req.user }));

module.exports = router;
