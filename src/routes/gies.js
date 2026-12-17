/** GIE — phases Incubation & Accélération : constitution, membres, certification, financement. */
const router = require('express').Router();
const pool = require('../config/db');
const { permission } = require('../middleware/auth');
const {
  STATUTS_GIE, TRANSITIONS_GIE, journaliser, tracerStatut, periode,
} = require('../utils/helpers');

const canWrite = permission('gies_ecriture');

const BANQUES = ['coris', 'afg'];
const ANADER = ['non_concerne', 'en_attente', 'en_formation', 'forme'];
// Date associée à chaque jalon d'accélération (mise à jour automatique)
const DATE_JALON = {
  compte_ouvert: 'date_ouverture_compte',
  compte_debloque: 'date_deblocage',
  formalise: 'date_formalisation',
  fiche_recue: 'date_fiche',
  finance: 'date_financement',
};

/** Liste avec filtres (statut, secteur, localité, période, phase). */
router.get('/', async (req, res, next) => {
  try {
    const { q, statut, secteur, localite, phase, agro } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 20));

    const where = ['1=1'];
    const params = [];
    if (q) { where.push('(g.nom LIKE ? OR g.code LIKE ? OR g.projet LIKE ?)'); const l = `%${q}%`; params.push(l, l, l); }
    if (statut && STATUTS_GIE.includes(statut)) { where.push('g.statut = ?'); params.push(statut); }
    if (phase === 'incubation') where.push("g.statut IN ('en_incubation','devant_comite','certifie','non_certifie','abandon')");
    if (phase === 'acceleration') where.push("g.statut IN ('certifie','compte_ouvert','compte_debloque','formalise','fiche_recue','finance')");
    if (secteur) { where.push('g.secteur LIKE ?'); params.push(`%${secteur}%`); }
    if (localite) { where.push('g.localite LIKE ?'); params.push(`%${localite}%`); }
    if (agro === '1') where.push('g.agro_pastoral = 1');
    const p = periode(req, 'g.date_constitution');
    const whereSql = where.join(' AND ') + p.clause;

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) total FROM gies g WHERE ${whereSql}`, [...params, ...p.params]);
    const [rows] = await pool.query(
      `SELECT g.*,
              (SELECT COUNT(*) FROM jeunes j WHERE j.gie_id = g.id) AS nb_membres,
              (SELECT COUNT(*) FROM jeunes j WHERE j.gie_id = g.id AND j.sexe = 'F') AS nb_femmes
       FROM gies g WHERE ${whereSql}
       ORDER BY g.date_constitution DESC, g.id DESC
       LIMIT ? OFFSET ?`,
      [...params, ...p.params, limit, (page - 1) * limit]
    );
    res.json({ data: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (e) { next(e); }
});

/** Fiche GIE : membres + historique (navigation GIE ↔ jeunes, section 4.1). */
router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM gies WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ error: 'GIE introuvable.' });
    const [membres] = await pool.query(
      'SELECT id, code, nom, prenoms, sexe, telephone, commune, statut FROM jeunes WHERE gie_id = ? ORDER BY nom',
      [id]
    );
    const [historique] = await pool.query(
      `SELECT h.*, u.nom_complet AS auteur FROM historique_statuts h
       LEFT JOIN users u ON u.id = h.user_id
       WHERE h.entite = 'gie' AND h.entite_id = ? ORDER BY h.date_changement DESC`,
      [id]
    );
    res.json({ ...rows[0], membres, historique });
  } catch (e) { next(e); }
});

/** Constitution d'un GIE avec ses membres (jeunes ayant réussi le test). */
router.post('/', canWrite, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { nom, secteur, localite, agro_pastoral, anader_domaine, projet, date_constitution, membres } = req.body || {};
    if (!nom || !secteur || !localite || !date_constitution) {
      return res.status(400).json({ error: 'Nom, secteur, localité et date de constitution sont requis.' });
    }
    await conn.beginTransaction();
    const [[{ n }]] = await conn.query('SELECT COUNT(*) n FROM gies');
    const code = `GIE-2026-${String(n + 1).padStart(4, '0')}`;
    const agro = agro_pastoral ? 1 : 0;
    const [r] = await conn.query(
      `INSERT INTO gies (code, nom, secteur, localite, agro_pastoral, anader_statut, anader_domaine, projet, date_constitution)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [code, nom.trim(), secteur.trim(), localite.trim(), agro,
       agro ? 'en_attente' : 'non_concerne', agro ? (anader_domaine || null) : null,
       projet || null, date_constitution]
    );
    const gieId = r.insertId;

    if (Array.isArray(membres) && membres.length) {
      const ids = membres.map(Number).filter(Boolean);
      // Seuls des jeunes ayant réussi le test et sans GIE peuvent être rattachés
      const [ok] = await conn.query(
        "SELECT id FROM jeunes WHERE id IN (?) AND statut = 'test_reussi' AND gie_id IS NULL", [ids]
      );
      if (ok.length !== ids.length) {
        await conn.rollback();
        return res.status(400).json({ error: 'Certains membres sélectionnés ne sont pas éligibles (test non réussi ou déjà rattachés à un GIE).' });
      }
      await conn.query('UPDATE jeunes SET gie_id = ? WHERE id IN (?)', [gieId, ids]);
    }
    await tracerStatut('gie', gieId, null, 'en_incubation', req.user.id, 'Constitution du GIE', conn);
    await conn.commit();
    await journaliser(req.user.id, 'CREATION_GIE', 'gie', gieId, `${code} — ${nom}`);
    res.status(201).json({ id: gieId, code });
  } catch (e) { await conn.rollback(); next(e); }
  finally { conn.release(); }
});

/** Mise à jour d'un GIE (infos, ANADER, banque). */
router.put('/:id', canWrite, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { nom, secteur, localite, agro_pastoral, anader_statut, anader_domaine, projet, banque } = req.body || {};
    if (!nom || !secteur || !localite) return res.status(400).json({ error: 'Nom, secteur et localité sont requis.' });
    if (banque && !BANQUES.includes(banque)) return res.status(400).json({ error: 'Banque invalide.' });
    if (anader_statut && !ANADER.includes(anader_statut)) return res.status(400).json({ error: 'Statut ANADER invalide.' });

    const [r] = await pool.query(
      `UPDATE gies SET nom=?, secteur=?, localite=?, agro_pastoral=?, anader_statut=?, anader_domaine=?, projet=?, banque=?
       WHERE id=?`,
      [nom.trim(), secteur.trim(), localite.trim(), agro_pastoral ? 1 : 0,
       anader_statut || 'non_concerne', anader_domaine || null, projet || null, banque || null, id]
    );
    if (!r.affectedRows) return res.status(404).json({ error: 'GIE introuvable.' });
    await journaliser(req.user.id, 'MODIFICATION_GIE', 'gie', id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/** Gestion des membres : ajout / retrait. */
router.post('/:id/membres', canWrite, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { jeune_id, action } = req.body || {};
    if (!jeune_id || !['ajouter', 'retirer'].includes(action)) return res.status(400).json({ error: 'Paramètres invalides.' });
    if (action === 'ajouter') {
      const [r] = await pool.query(
        "UPDATE jeunes SET gie_id = ? WHERE id = ? AND statut = 'test_reussi' AND gie_id IS NULL",
        [id, Number(jeune_id)]
      );
      if (!r.affectedRows) return res.status(400).json({ error: 'Ce jeune n\'est pas éligible (test non réussi ou déjà membre d\'un GIE).' });
    } else {
      await pool.query('UPDATE jeunes SET gie_id = NULL WHERE id = ? AND gie_id = ?', [Number(jeune_id), id]);
    }
    await journaliser(req.user.id, action === 'ajouter' ? 'AJOUT_MEMBRE_GIE' : 'RETRAIT_MEMBRE_GIE', 'gie', id, `Jeune #${jeune_id}`);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/** Changement de statut GIE — transition validée, dates de jalons, financement. */
router.patch('/:id/statut', canWrite, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    const { statut, banque, montant_financement, date_jalon, commentaire } = req.body || {};
    if (!STATUTS_GIE.includes(statut)) return res.status(400).json({ error: 'Statut invalide.' });

    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT statut, banque FROM gies WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) { await conn.rollback(); return res.status(404).json({ error: 'GIE introuvable.' }); }

    const actuel = rows[0].statut;
    if (!TRANSITIONS_GIE[actuel]?.includes(statut)) {
      await conn.rollback();
      return res.status(400).json({ error: `Passage impossible de « ${actuel} » à « ${statut} ».` });
    }
    if (statut === 'compte_ouvert' && !BANQUES.includes(banque || rows[0].banque)) {
      await conn.rollback();
      return res.status(400).json({ error: 'La banque (Coris Meso Finance ou AFG Bank) est requise pour l\'ouverture du compte.' });
    }
    if (statut === 'finance' && (!montant_financement || Number(montant_financement) <= 0)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Le montant du financement est requis.' });
    }

    const sets = ['statut = ?'];
    const params = [statut];
    if (statut === 'compte_ouvert' && banque) { sets.push('banque = ?'); params.push(banque); }
    if (statut === 'finance') { sets.push('montant_financement = ?'); params.push(Number(montant_financement)); }
    const dateCol = DATE_JALON[statut];
    if (dateCol) {
      sets.push(`${dateCol} = ?`);
      params.push(/^\d{4}-\d{2}-\d{2}$/.test(date_jalon || '') ? date_jalon : new Date().toISOString().slice(0, 10));
    }
    params.push(id);
    await conn.query(`UPDATE gies SET ${sets.join(', ')} WHERE id = ?`, params);
    await tracerStatut('gie', id, actuel, statut, req.user.id, commentaire || null, conn);
    await conn.commit();
    await journaliser(req.user.id, 'CHANGEMENT_STATUT_GIE', 'gie', id, `${actuel} → ${statut}`);
    res.json({ ok: true, statut });
  } catch (e) { await conn.rollback(); next(e); }
  finally { conn.release(); }
});

module.exports = router;
