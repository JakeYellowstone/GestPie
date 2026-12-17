/** Routes transversales : journal des actions, paramètres, recherche globale. */
const router = require('express').Router();
const pool = require('../config/db');
const { permission } = require('../middleware/auth');
const { periode, journaliser } = require('../utils/helpers');

// ------------------------------------------------------------------
// Journal des actions (traçabilité — module 6.9)
// ------------------------------------------------------------------
router.get('/journal', permission('journal'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Number(req.query.limit) || 30);
    const p = periode(req, 'ja.date_action');
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) total FROM journal_actions ja WHERE 1=1 ${p.clause}`, p.params
    );
    const [rows] = await pool.query(
      `SELECT ja.*, u.nom_complet AS utilisateur FROM journal_actions ja
       LEFT JOIN users u ON u.id = ja.user_id
       WHERE 1=1 ${p.clause}
       ORDER BY ja.date_action DESC LIMIT ? OFFSET ?`,
      [...p.params, limit, (page - 1) * limit]
    );
    res.json({ data: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------
// Paramètres de pilotage (objectif annuel…)
// ------------------------------------------------------------------
router.get('/parametres', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT cle, valeur FROM parametres');
    res.json(Object.fromEntries(rows.map((r) => [r.cle, r.valeur])));
  } catch (e) { next(e); }
});

router.put('/parametres', permission('parametres'), async (req, res, next) => {
  try {
    const autorises = ['objectif_annuel', 'annee_active'];
    const entries = Object.entries(req.body || {}).filter(([k]) => autorises.includes(k));
    if (!entries.length) return res.status(400).json({ error: 'Aucun paramètre valide fourni.' });
    for (const [cle, valeur] of entries) {
      if (!/^\d{1,6}$/.test(String(valeur))) return res.status(400).json({ error: `Valeur invalide pour ${cle}.` });
      await pool.query(
        'INSERT INTO parametres (cle, valeur) VALUES (?,?) ON DUPLICATE KEY UPDATE valeur = VALUES(valeur)',
        [cle, String(valeur)]
      );
    }
    await journaliser(req.user.id, 'MODIFICATION_PARAMETRES', null, null, JSON.stringify(Object.fromEntries(entries)));
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------
// Recherche globale multicritère (module 6.8) — jeunes + GIE en un appel
// ------------------------------------------------------------------
router.get('/recherche', permission('recherche'), async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    if (q.length < 2) return res.json({ jeunes: [], gies: [] });
    const like = `%${q}%`;
    // Seules les entités que l'utilisateur peut consulter sont recherchées.
    const voitJeunes = req.user.permissions.includes('jeunes_lecture');
    const voitGies = req.user.permissions.includes('gies_lecture');
    const [jeunes] = !voitJeunes ? [[]] : await pool.query(
      `SELECT j.id, j.code, j.nom, j.prenoms, j.sexe, j.telephone, j.commune, j.statut, g.nom AS gie_nom
       FROM jeunes j LEFT JOIN gies g ON g.id = j.gie_id
       WHERE j.nom LIKE ? OR j.prenoms LIKE ? OR j.code LIKE ? OR j.telephone LIKE ? OR j.commune LIKE ? OR g.nom LIKE ?
       ORDER BY j.nom LIMIT 25`,
      [like, like, like, like, like, like]
    );
    const [gies] = !voitGies ? [[]] : await pool.query(
      `SELECT g.id, g.code, g.nom, g.secteur, g.localite, g.statut,
              (SELECT COUNT(*) FROM jeunes j WHERE j.gie_id = g.id) nb_membres
       FROM gies g
       WHERE g.nom LIKE ? OR g.code LIKE ? OR g.secteur LIKE ? OR g.localite LIKE ? OR g.projet LIKE ?
       ORDER BY g.nom LIMIT 25`,
      [like, like, like, like, like]
    );
    res.json({ jeunes, gies });
  } catch (e) { next(e); }
});

module.exports = router;
