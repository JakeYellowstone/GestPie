/**
 * Catalogue des fonctionnalités et profils prédéfinis.
 *
 * Droits effectifs d'un utilisateur =
 *   (fonctionnalités de son profil  ∪  fonctionnalités ajoutées)  −  fonctionnalités retirées
 * puis normalisés selon les dépendances (`requiert`) : une fonctionnalité dont un
 * prérequis manque est retirée (ex. « Gérer les GIE » sans « Consulter les GIE »).
 */

const FONCTIONNALITES = [
  { code: 'tableau_bord', groupe: 'Pilotage', libelle: 'Tableau de bord', description: 'Indicateurs, pipeline des phases et objectif annuel' },
  { code: 'rapports', groupe: 'Pilotage', libelle: 'Rapports & exports', description: 'Aperçu des indicateurs, rapports PDF et Excel' },
  { code: 'jeunes_lecture', groupe: 'Parcours', libelle: 'Consulter les bénéficiaires', description: 'Phases 1 · Sélection et 2 · Capacitation, fiches des jeunes' },
  { code: 'jeunes_ecriture', groupe: 'Parcours', libelle: 'Gérer les bénéficiaires', description: 'Saisir les candidatures, modifier les dossiers, faire évoluer les statuts', requiert: ['jeunes_lecture'] },
  { code: 'gies_lecture', groupe: 'Parcours', libelle: 'Consulter les GIE', description: 'Phases 3 · Incubation et 4 · Accélération, fiches des GIE' },
  { code: 'gies_ecriture', groupe: 'Parcours', libelle: 'Gérer les GIE', description: 'Constituer les GIE, gérer les membres, jalons bancaires et financement', requiert: ['gies_lecture', 'jeunes_lecture'] },
  { code: 'recherche', groupe: 'Outils', libelle: 'Recherche globale', description: 'Recherche multicritère des jeunes et des GIE consultables' },
  { code: 'journal', groupe: 'Administration', libelle: 'Journal des actions', description: 'Consultation de la traçabilité des opérations' },
  { code: 'parametres', groupe: 'Administration', libelle: 'Paramètres de pilotage', description: 'Objectif annuel et année active' },
  { code: 'utilisateurs', groupe: 'Administration', libelle: 'Gestion des comptes', description: 'Créer les comptes et attribuer les droits d\'accès' },
];

const CODES = FONCTIONNALITES.map((f) => f.code);
const PAR_CODE = Object.fromEntries(FONCTIONNALITES.map((f) => [f.code, f]));

/** Profils prédéfinis : droits accordés par défaut à la création d'un compte. */
const PROFILS = {
  admin: { libelle: 'Administrateur', permissions: [...CODES] },
  gestionnaire: {
    libelle: 'Gestionnaire du projet',
    permissions: ['tableau_bord', 'rapports', 'jeunes_lecture', 'gies_lecture', 'recherche', 'journal', 'parametres'],
  },
  agent: {
    libelle: 'Agent de suivi',
    permissions: ['tableau_bord', 'rapports', 'jeunes_lecture', 'jeunes_ecriture', 'gies_lecture', 'gies_ecriture', 'recherche'],
  },
  consultant: {
    libelle: 'Consultant (lecture seule)',
    permissions: ['tableau_bord', 'rapports', 'jeunes_lecture', 'gies_lecture', 'recherche'],
  },
};

/** Retire les fonctionnalités dont un prérequis est absent (jusqu'à stabilité). */
function normaliser(ensemble) {
  const s = new Set(ensemble);
  let change = true;
  while (change) {
    change = false;
    for (const code of s) {
      if ((PAR_CODE[code]?.requiert || []).some((r) => !s.has(r))) { s.delete(code); change = true; }
    }
  }
  return CODES.filter((c) => s.has(c)); // ordre stable du catalogue
}

/** Droits effectifs d'un profil + ses ajustements individuels. */
function permissionsEffectives(role, ajoutees = [], retirees = []) {
  const s = new Set(PROFILS[role]?.permissions || []);
  ajoutees.forEach((c) => s.add(c));
  retirees.forEach((c) => s.delete(c));
  return normaliser(s);
}

/** Écart entre la liste souhaitée et le profil : ce qu'il faut stocker. */
function ecartAuProfil(role, souhaitees) {
  const base = new Set(PROFILS[role]?.permissions || []);
  const cible = new Set(normaliser(souhaitees.filter((c) => PAR_CODE[c])));
  return {
    ajoutees: CODES.filter((c) => cible.has(c) && !base.has(c)),
    retirees: CODES.filter((c) => base.has(c) && !cible.has(c)),
  };
}

module.exports = { FONCTIONNALITES, CODES, PROFILS, permissionsEffectives, ecartAuProfil, normaliser };
