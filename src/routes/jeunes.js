/** Bénéficiaires individuels — phases Sélection & Capacitation, recherche multicritère. */
const router = require('express').Router();
const pool = require('../config/db');
const { permission } = require('../middleware/auth');
const {
  STATUTS_JEUNE, TRANSITIONS_JEUNE, journaliser, tracerStatut, periode,
} = require('../utils/helpers');

const canWrite = permission('jeunes_ecriture');

/** Liste paginée avec recherche multicritère (module 6.8). */
router.get('/', async (req, res, next) => {
  try {
    const { q, statut, sexe, commune, gie_id, phase } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 20));

    const where = ['1=1'];
    const params = [];
    if (q) {
      where.push('(j.nom LIKE ? OR j.prenoms LIKE ? OR j.code LIKE ? OR j.telephone LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    if (statut && STATUTS_JEUNE.includes(statut)) { where.push('j.statut = ?'); params.push(statut); }
    if (phase === 'selection') where.push("j.statut IN ('inscrit','preselectionne','interviewe','admis','liste_attente','ajourne')");
    if (phase === 'capacitation') where.push("j.statut IN ('en_formation','abandon_capacitation','test_reussi','test_echoue')");
    if (sexe === 'M' || sexe === 'F') { where.push('j.sexe = ?'); params.push(sexe); }
    if (commune) { where.push('j.commune LIKE ?'); params.push(`%${commune}%`); }
    if (gie_id) { where.push('j.gie_id = ?'); params.push(Number(gie_id)); }
    const p = periode(req, 'j.date_candidature');
    const whereSql = where.join(' AND ') + p.clause;

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) total FROM jeunes j WHERE ${whereSql}`, [...params, ...p.params]
    );
    const [rows] = await pool.query(
      `SELECT j.*, g.nom AS gie_nom, g.code AS gie_code
       FROM jeunes j LEFT JOIN gies g ON g.id = j.gie_id
       WHERE ${whereSql}
       ORDER BY j.date_candidature DESC, j.id DESC
       LIMIT ? OFFSET ?`,
      [...params, ...p.params, limit, (page - 1) * limit]
    );
    res.json({ data: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (e) { next(e); }
});

/** Fiche individuelle + historique complet (navigation jeune ↔ GIE, section 4.1). */
router.get('/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT j.*, g.nom AS gie_nom, g.code AS gie_code, g.statut AS gie_statut
       FROM jeunes j LEFT JOIN gies g ON g.id = j.gie_id WHERE j.id = ?`,
      [Number(req.params.id)]
    );
    if (!rows.length) return res.status(404).json({ error: 'Bénéficiaire introuvable.' });
    const [historique] = await pool.query(
      `SELECT h.*, u.nom_complet AS auteur FROM historique_statuts h
       LEFT JOIN users u ON u.id = h.user_id
       WHERE h.entite = 'jeune' AND h.entite_id = ? ORDER BY h.date_changement DESC`,
      [rows[0].id]
    );
    res.json({ ...rows[0], historique });
  } catch (e) { next(e); }
});

/** Enregistrement d'une candidature (import AEJ ou saisie directe). */
router.post('/', canWrite, async (req, res, next) => {
  try {
    const { nom, prenoms, sexe, telephone, email, commune, date_naissance, date_candidature } = req.body || {};
    if (!nom || !prenoms || !['M', 'F'].includes(sexe) || !telephone || !commune || !date_candidature) {
      return res.status(400).json({ error: 'Nom, prénoms, sexe, téléphone, commune et date de candidature sont requis.' });
    }
    const [[{ n }]] = await pool.query("SELECT COUNT(*) n FROM jeunes");
    const code = `PIE-2026-${String(n + 1).padStart(4, '0')}`;
    const [r] = await pool.query(
      `INSERT INTO jeunes (code, nom, prenoms, sexe, telephone, email, commune, date_naissance, date_candidature, statut)
       VALUES (?,?,?,?,?,?,?,?,?, 'inscrit')`,
      [code, nom.trim(), prenoms.trim(), sexe, telephone.trim(), email || null, commune.trim(), date_naissance || null, date_candidature]
    );
    await tracerStatut('jeune', r.insertId, null, 'inscrit', req.user.id, 'Candidature enregistrée');
    await journaliser(req.user.id, 'CREATION_JEUNE', 'jeune', r.insertId, `${code} — ${nom} ${prenoms}`);
    res.status(201).json({ id: r.insertId, code });
  } catch (e) { next(e); }
});

/** Mise à jour des informations d'identité. */
router.put('/:id', canWrite, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { nom, prenoms, sexe, telephone, email, commune, date_naissance } = req.body || {};
    if (!nom || !prenoms || !['M', 'F'].includes(sexe) || !telephone || !commune) {
      return res.status(400).json({ error: 'Champs obligatoires manquants.' });
    }
    const [r] = await pool.query(
      `UPDATE jeunes SET nom=?, prenoms=?, sexe=?, telephone=?, email=?, commune=?, date_naissance=? WHERE id=?`,
      [nom.trim(), prenoms.trim(), sexe, telephone.trim(), email || null, commune.trim(), date_naissance || null, id]
    );
    if (!r.affectedRows) return res.status(404).json({ error: 'Bénéficiaire introuvable.' });
    await journaliser(req.user.id, 'MODIFICATION_JEUNE', 'jeune', id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/** Changement de statut — transition validée + historique daté (section 4.2). */
router.patch('/:id/statut', canWrite, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    const { statut, score_test, commentaire } = req.body || {};
    if (!STATUTS_JEUNE.includes(statut)) return res.status(400).json({ error: 'Statut invalide.' });

    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT statut FROM jeunes WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) { await conn.rollback(); return res.status(404).json({ error: 'Bénéficiaire introuvable.' }); }

    const actuel = rows[0].statut;
    if (!TRANSITIONS_JEUNE[actuel]?.includes(statut)) {
      await conn.rollback();
      return res.status(400).json({ error: `Passage impossible de « ${actuel} » à « ${statut} ».` });
    }
    if (['test_reussi', 'test_echoue'].includes(statut) && (score_test === undefined || score_test === null || score_test === '')) {
      await conn.rollback();
      return res.status(400).json({ error: 'La note du test est requise pour ce statut.' });
    }

    await conn.query(
      'UPDATE jeunes SET statut = ?, score_test = COALESCE(?, score_test) WHERE id = ?',
      [statut, score_test ?? null, id]
    );
    await tracerStatut('jeune', id, actuel, statut, req.user.id, commentaire || null, conn);
    await conn.commit();
    await journaliser(req.user.id, 'CHANGEMENT_STATUT_JEUNE', 'jeune', id, `${actuel} → ${statut}`);
    res.json({ ok: true, statut });
  } catch (e) { await conn.rollback(); next(e); }
  finally { conn.release(); }
});

module.exports = router;
