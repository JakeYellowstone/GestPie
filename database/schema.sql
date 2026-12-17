-- ============================================================
--  GestPie — Schéma de base de données (MySQL 8+ / MariaDB 10.6+)
--  Suivi des bénéficiaires du PSIEJ-CI — Pôle d'Innovation Entrepreneuriale
-- ============================================================

CREATE DATABASE IF NOT EXISTS gestpie
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE gestpie;

-- ------------------------------------------------------------
-- Utilisateurs et droits d'accès (module 6.9)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nom_complet   VARCHAR(120) NOT NULL,
  email         VARCHAR(160) NOT NULL UNIQUE,
  mot_de_passe  VARCHAR(255) NOT NULL,
  role          ENUM('admin','gestionnaire','agent','consultant') NOT NULL DEFAULT 'consultant',
  actif         TINYINT(1) NOT NULL DEFAULT 1,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Ajustements individuels des droits par rapport au profil (rôle).
-- Droits effectifs = droits du profil + lignes accorde=1 − lignes accorde=0.
-- Le catalogue des fonctionnalités est défini dans src/config/permissions.js.
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id     INT UNSIGNED NOT NULL,
  permission  VARCHAR(40) NOT NULL,
  accorde     TINYINT(1) NOT NULL,   -- 1 = ajoutée au profil, 0 = retirée du profil
  PRIMARY KEY (user_id, permission),
  CONSTRAINT fk_perm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- GIE — Groupements d'Intérêt Économique (phases 3 & 4)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gies (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code                VARCHAR(20) NOT NULL UNIQUE,           -- GIE-2026-0001
  nom                 VARCHAR(160) NOT NULL,
  secteur             VARCHAR(120) NOT NULL,
  localite            VARCHAR(120) NOT NULL,
  agro_pastoral       TINYINT(1) NOT NULL DEFAULT 0,
  anader_statut       ENUM('non_concerne','en_attente','en_formation','forme') NOT NULL DEFAULT 'non_concerne',
  anader_domaine      VARCHAR(120) NULL,                     -- domaine agro-pastoral concerné
  projet              VARCHAR(255) NULL,                     -- projet développé
  date_constitution   DATE NOT NULL,
  statut              ENUM('en_incubation','devant_comite','certifie','non_certifie','abandon',
                           'compte_ouvert','compte_debloque','formalise','fiche_recue','finance')
                      NOT NULL DEFAULT 'en_incubation',
  banque              ENUM('coris','afg') NULL,
  date_ouverture_compte DATE NULL,
  date_deblocage        DATE NULL,
  date_formalisation    DATE NULL,
  date_fiche            DATE NULL,
  date_financement      DATE NULL,
  montant_financement   DECIMAL(14,0) NULL,                  -- FCFA
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_gies_statut (statut),
  INDEX idx_gies_secteur (secteur),
  INDEX idx_gies_localite (localite),
  INDEX idx_gies_date (date_constitution)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Jeunes / bénéficiaires (phases 1 & 2, puis rattachés à un GIE)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jeunes (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code              VARCHAR(20) NOT NULL UNIQUE,             -- PIE-2026-0001
  nom               VARCHAR(80)  NOT NULL,
  prenoms           VARCHAR(120) NOT NULL,
  sexe              ENUM('M','F') NOT NULL,
  telephone         VARCHAR(30)  NOT NULL,
  email             VARCHAR(160) NULL,
  commune           VARCHAR(120) NOT NULL,
  date_naissance    DATE NULL,
  date_candidature  DATE NOT NULL,
  statut            ENUM(
                      -- Phase 1 — Sélection
                      'inscrit','preselectionne','interviewe','admis','liste_attente','ajourne',
                      -- Phase 2 — Capacitation
                      'en_formation','abandon_capacitation','test_reussi','test_echoue'
                    ) NOT NULL DEFAULT 'inscrit',
  score_test        DECIMAL(5,2) NULL,                       -- note sur 100
  gie_id            INT UNSIGNED NULL,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_jeunes_gie FOREIGN KEY (gie_id) REFERENCES gies(id) ON DELETE SET NULL,
  INDEX idx_jeunes_statut (statut),
  INDEX idx_jeunes_commune (commune),
  INDEX idx_jeunes_sexe (sexe),
  INDEX idx_jeunes_date (date_candidature),
  INDEX idx_jeunes_nom (nom, prenoms)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Historique des statuts — traçabilité complète (section 4.2)
-- Toute statistique "par période" s'appuie sur cette table.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS historique_statuts (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entite          ENUM('jeune','gie') NOT NULL,
  entite_id       INT UNSIGNED NOT NULL,
  ancien_statut   VARCHAR(40) NULL,
  nouveau_statut  VARCHAR(40) NOT NULL,
  date_changement DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user_id         INT UNSIGNED NULL,
  commentaire     VARCHAR(255) NULL,
  CONSTRAINT fk_hist_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_hist_entite (entite, entite_id),
  INDEX idx_hist_statut_date (nouveau_statut, date_changement),
  INDEX idx_hist_date (date_changement)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Journal des actions — redevabilité (module 6.9)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS journal_actions (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NULL,
  action      VARCHAR(60) NOT NULL,           -- ex : CREATION_JEUNE, CHANGEMENT_STATUT_GIE
  entite      VARCHAR(20) NULL,
  entite_id   INT UNSIGNED NULL,
  details     VARCHAR(500) NULL,
  date_action DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_journal_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_journal_date (date_action),
  INDEX idx_journal_user (user_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Paramètres de pilotage (objectif annuel, année active…)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS parametres (
  cle    VARCHAR(60) PRIMARY KEY,
  valeur VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

INSERT INTO parametres (cle, valeur) VALUES
  ('objectif_annuel', '500'),
  ('annee_active', '2026')
ON DUPLICATE KEY UPDATE valeur = valeur;
