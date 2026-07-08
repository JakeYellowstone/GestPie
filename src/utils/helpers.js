/** Fonctions transversales : journal d'actions, historique de statuts, filtres de période. */
const pool = require('../config/db');

/** Statuts autorisés par entité — source de vérité côté serveur. */
const STATUTS_JEUNE = [
  'inscrit', 'preselectionne', 'interviewe', 'admis', 'liste_attente', 'ajourne',
  'en_formation', 'abandon_capacitation', 'test_reussi', 'test_echoue',
];
const STATUTS_GIE = [
  'en_incubation', 'devant_comite', 'certifie', 'non_certifie', 'abandon',
  'compte_ouvert', 'compte_debloque', 'formalise', 'fiche_recue', 'finance',
];

/** Transitions cohérentes avec le parcours (évolutivité : ajuster ici si le parcours change). */
const TRANSITIONS_JEUNE = {
  inscrit: ['preselectionne', 'ajourne'],
  preselectionne: ['interviewe', 'ajourne'],
  interviewe: ['admis', 'liste_attente', 'ajourne'],
  admis: ['en_formation'],
  liste_attente: ['admis', 'ajourne'],
  ajourne: [],
  en_formation: ['abandon_capacitation', 'test_reussi', 'test_echoue'],
  abandon_capacitation: [],
  test_reussi: [],
  test_echoue: ['en_formation'], // possibilité de reprise
};
const TRANSITIONS_GIE = {
  en_incubation: ['devant_comite', 'abandon'],
  devant_comite: ['certifie', 'non_certifie'],
  certifie: ['compte_ouvert'],
  non_certifie: ['devant_comite'], // nouveau passage possible
  abandon: [],
  compte_ouvert: ['compte_debloque'],
  compte_debloque: ['formalise'],
  formalise: ['fiche_recue'],
  fiche_recue: ['finance'],
  finance: [],
};

/** Enregistre une action dans le journal (traçabilité, module 6.9). */
async function journaliser(userId, action, entite = null, entiteId = null, details = null) {
  await pool.query(
    'INSERT INTO journal_actions (user_id, action, entite, entite_id, details) VALUES (?,?,?,?,?)',
    [userId, action, entite, entiteId, details]
  );
}

/** Trace un changement de statut daté (section 4.2 du cahier des charges). */
async function tracerStatut(entite, entiteId, ancien, nouveau, userId, commentaire = null, conn = pool) {
  await conn.query(
    'INSERT INTO historique_statuts (entite, entite_id, ancien_statut, nouveau_statut, user_id, commentaire) VALUES (?,?,?,?,?,?)',
    [entite, entiteId, ancien, nouveau, userId, commentaire]
  );
}

/**
 * Construit un filtre temporel sûr (SQL paramétré) à partir de ?from=&to=.
 * Retourne { clause, params } — clause vide si aucune borne.
 */
function periode(req, column = 'date_changement') {
  const { from, to } = req.query;
  const parts = [];
  const params = [];
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (from && isDate(from)) { parts.push(`${column} >= ?`); params.push(from + ' 00:00:00'); }
  if (to && isDate(to)) { parts.push(`${column} <= ?`); params.push(to + ' 23:59:59'); }
  return { clause: parts.length ? ' AND ' + parts.join(' AND ') : '', params };
}

/** Division sûre pour les taux (%) — évite NaN et division par zéro. */
const taux = (num, den) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);

module.exports = {
  STATUTS_JEUNE, STATUTS_GIE, TRANSITIONS_JEUNE, TRANSITIONS_GIE,
  journaliser, tracerStatut, periode, taux,
};
