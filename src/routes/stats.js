/**
 * Statistiques et tableau de bord (modules 6.1 à 6.7, KPI section 7).
 * Toutes les statistiques « par période » s'appuient sur historique_statuts :
 * un événement compte dans la période si le changement de statut y a eu lieu.
 * Sans filtre, les effectifs courants (photographie) sont également renvoyés.
 */
const router = require('express').Router();
const pool = require('../config/db');
const { periode, taux } = require('../utils/helpers');
const { permission } = require('../middleware/auth');

// Les statistiques de phase servent aux vues de phase et aux rapports.
const statsJeunes = permission('jeunes_lecture', 'rapports');
const statsGies = permission('gies_lecture', 'rapports');

/** Nombre d'événements (passages à un statut) sur la période. */
async function evenements(req, entite, statuts) {
  const p = periode(req, 'h.date_changement');
  const [rows] = await pool.query(
    `SELECT h.nouveau_statut AS statut, COUNT(DISTINCT h.entite_id) AS n
     FROM historique_statuts h
     WHERE h.entite = ? AND h.nouveau_statut IN (?) ${p.clause}
     GROUP BY h.nouveau_statut`,
    [entite, statuts, ...p.params]
  );
  const out = Object.fromEntries(statuts.map((s) => [s, 0]));
  rows.forEach((r) => { out[r.statut] = r.n; });
  return out;
}

/** Effectifs courants par statut (photographie instantanée). */
async function effectifs(table) {
  const [rows] = await pool.query(`SELECT statut, COUNT(*) n FROM ${table} GROUP BY statut`);
  return Object.fromEntries(rows.map((r) => [r.statut, r.n]));
}

// ------------------------------------------------------------------
// Tableau de bord général (module 6.1)
// ------------------------------------------------------------------
router.get('/dashboard', permission('tableau_bord'), async (req, res, next) => {
  try {
    const [[paramRows]] = await Promise.all([
      pool.query("SELECT cle, valeur FROM parametres"),
    ]);
    const params = Object.fromEntries(paramRows.map((r) => [r.cle, r.valeur]));
    const objectif = Number(params.objectif_annuel || 0);

    const ej = await evenements(req, 'jeune',
      ['inscrit', 'preselectionne', 'interviewe', 'admis', 'liste_attente', 'ajourne',
       'en_formation', 'abandon_capacitation', 'test_reussi', 'test_echoue']);
    const eg = await evenements(req, 'gie',
      ['en_incubation', 'devant_comite', 'certifie', 'non_certifie', 'abandon',
       'compte_ouvert', 'compte_debloque', 'formalise', 'fiche_recue', 'finance']);
    const cj = await effectifs('jeunes');
    const cg = await effectifs('gies');

    // Objectif annuel : jeunes formés = test réussi (année active, indépendant du filtre)
    const [[{ formes }]] = await pool.query(
      `SELECT COUNT(DISTINCT entite_id) formes FROM historique_statuts
       WHERE entite = 'jeune' AND nouveau_statut = 'test_reussi'
         AND YEAR(date_changement) = ?`,
      [Number(params.annee_active || 2026)]
    );

    // Financement sur la période
    const p = periode(req, 'g.date_financement');
    const [[fin]] = await pool.query(
      `SELECT COUNT(*) nb, COALESCE(SUM(g.montant_financement),0) montant
       FROM gies g WHERE g.statut = 'finance' AND g.date_financement IS NOT NULL ${p.clause}`,
      p.params
    );

    // Évolution mensuelle des effectifs (candidatures, admissions, tests réussis, GIE créés)
    const [evolution] = await pool.query(
      `SELECT DATE_FORMAT(date_changement, '%Y-%m') mois,
              SUM(entite='jeune' AND nouveau_statut='inscrit')      candidatures,
              SUM(entite='jeune' AND nouveau_statut='admis')        admissions,
              SUM(entite='jeune' AND nouveau_statut='test_reussi')  formes,
              SUM(entite='gie'   AND nouveau_statut='en_incubation') gies
       FROM historique_statuts
       WHERE YEAR(date_changement) = ?
       GROUP BY mois ORDER BY mois`,
      [Number(params.annee_active || 2026)]
    );

    // Répartition par genre des candidatures
    const pg = periode(req, 'date_candidature');
    const [genre] = await pool.query(
      `SELECT sexe, COUNT(*) n FROM jeunes WHERE 1=1 ${pg.clause} GROUP BY sexe`, pg.params
    );

    res.json({
      objectif: {
        cible: objectif,
        atteint: formes,
        taux: taux(formes, objectif),
        annee: Number(params.annee_active || 2026),
      },
      periode: { evenements_jeunes: ej, evenements_gies: eg },
      courant: { jeunes: cj, gies: cg },
      pipeline: {
        candidatures: ej.inscrit,
        selectionnes: ej.admis,
        en_capacitation: cj.en_formation || 0,
        gies_crees: eg.en_incubation,
        gies_incubation: (cg.en_incubation || 0) + (cg.devant_comite || 0),
        gies_acceleration: (cg.certifie || 0) + (cg.compte_ouvert || 0) + (cg.compte_debloque || 0)
          + (cg.formalise || 0) + (cg.fiche_recue || 0),
        gies_finances: cg.finance || 0,
      },
      financement: { nb: fin.nb, montant: Number(fin.montant) },
      evolution,
      genre: Object.fromEntries(genre.map((g) => [g.sexe, g.n])),
    });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------
// Module Sélection (6.2) — candidatures, entretiens, résultats, taux
// ------------------------------------------------------------------
router.get('/selection', statsJeunes, async (req, res, next) => {
  try {
    const e = await evenements(req, 'jeune',
      ['inscrit', 'preselectionne', 'interviewe', 'admis', 'liste_attente', 'ajourne']);
    const pg = periode(req, 'date_candidature');
    const [genre] = await pool.query(
      `SELECT sexe, COUNT(*) n FROM jeunes WHERE 1=1 ${pg.clause} GROUP BY sexe`, pg.params
    );
    res.json({
      candidatures: e.inscrit,
      preselectionnes: e.preselectionne,
      interviewes: e.interviewe,
      admis: e.admis,
      liste_attente: e.liste_attente,
      ajournes: e.ajourne,
      taux_participation_entretien: taux(e.interviewe, e.preselectionne),
      taux_selection: taux(e.admis, e.interviewe),
      genre: Object.fromEntries(genre.map((g) => [g.sexe, g.n])),
    });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------
// Module Capacitation (6.3) + Test d'évaluation (6.4)
// ------------------------------------------------------------------
router.get('/capacitation', statsJeunes, async (req, res, next) => {
  try {
    const e = await evenements(req, 'jeune',
      ['en_formation', 'abandon_capacitation', 'test_reussi', 'test_echoue']);
    const testes = e.test_reussi + e.test_echoue;
    const sortis = e.abandon_capacitation + testes;
    res.json({
      demarres: e.en_formation,
      abandons: e.abandon_capacitation,
      test_reussis: e.test_reussi,
      test_echoues: e.test_echoue,
      testes,
      taux_abandon: taux(e.abandon_capacitation, sortis || e.en_formation),
      taux_maintien: 100 - taux(e.abandon_capacitation, sortis || e.en_formation),
      taux_reussite: taux(e.test_reussi, testes),
      taux_echec: taux(e.test_echoue, testes),
    });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------
// Module Incubation (6.5) — GIE, ANADER, certification
// ------------------------------------------------------------------
router.get('/incubation', statsGies, async (req, res, next) => {
  try {
    const e = await evenements(req, 'gie',
      ['en_incubation', 'devant_comite', 'certifie', 'non_certifie', 'abandon']);
    const p = periode(req, 'g.date_constitution');
    const [secteurs] = await pool.query(
      `SELECT g.secteur, COUNT(*) n FROM gies g WHERE 1=1 ${p.clause} GROUP BY g.secteur ORDER BY n DESC`,
      p.params
    );
    const [[genre]] = await pool.query(
      `SELECT SUM(j.sexe='F') f, SUM(j.sexe='M') m FROM jeunes j
       JOIN gies g ON g.id = j.gie_id WHERE 1=1 ${p.clause}`, p.params
    );
    const [[anader]] = await pool.query(
      `SELECT SUM(g.anader_statut='en_attente') en_attente,
              SUM(g.anader_statut='en_formation') en_formation,
              SUM(g.anader_statut='forme') formes
       FROM gies g WHERE g.agro_pastoral = 1 ${p.clause}`, p.params
    );
    const passes = e.certifie + e.non_certifie;
    res.json({
      crees: e.en_incubation,
      devant_comite: e.devant_comite,
      certifies: e.certifie,
      non_certifies: e.non_certifie,
      abandons: e.abandon,
      taux_certification: taux(e.certifie, passes),
      secteurs,
      genre: { F: Number(genre.f || 0), M: Number(genre.m || 0) },
      anader: {
        en_attente: Number(anader.en_attente || 0),
        en_formation: Number(anader.en_formation || 0),
        formes: Number(anader.formes || 0),
      },
    });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------
// Module Accélération (6.6) — comptes, formalisation, financement
// ------------------------------------------------------------------
router.get('/acceleration', statsGies, async (req, res, next) => {
  try {
    const e = await evenements(req, 'gie',
      ['compte_ouvert', 'compte_debloque', 'formalise', 'fiche_recue', 'finance']);
    const p = periode(req, 'g.date_ouverture_compte');
    const [[banques]] = await pool.query(
      `SELECT SUM(g.banque='coris') coris, SUM(g.banque='afg') afg
       FROM gies g WHERE g.banque IS NOT NULL ${p.clause}`, p.params
    );
    const pf = periode(req, 'g.date_financement');
    const [[fin]] = await pool.query(
      `SELECT COUNT(*) nb, COALESCE(SUM(g.montant_financement),0) montant
       FROM gies g WHERE g.statut='finance' AND g.date_financement IS NOT NULL ${pf.clause}`, pf.params
    );
    res.json({
      comptes_ouverts: e.compte_ouvert,
      comptes_debloques: e.compte_debloque,
      formalises: e.formalise,
      fiches_recues: e.fiche_recue,
      finances: e.finance,
      banques: { coris: Number(banques.coris || 0), afg: Number(banques.afg || 0) },
      financement: { nb: fin.nb, montant: Number(fin.montant) },
    });
  } catch (e) { next(e); }
});

module.exports = router;
