# GestPie — Suivi des bénéficiaires du PSIEJ-CI

Application web de gestion et de suivi du parcours des bénéficiaires du **Projet de Soutien à l'Insertion et à l'Emploi des Jeunes en Côte d'Ivoire**, développée pour le **Pôle d'Innovation Entrepreneuriale (PIE)**.

Elle couvre les quatre phases du parcours et en assure la traçabilité complète :

1. **Sélection** — candidatures, présélection, entretiens, décisions du comité
2. **Capacitation** — formation (7 modules) et test d'évaluation
3. **Incubation** — constitution des GIE, suivi ANADER, comité de certification
4. **Accélération** — comptes bancaires (Coris Meso Finance / AFG Bank), formalisation, financement

## Pile technique

| Couche | Technologie |
|---|---|
| Backend | Node.js + Express |
| Base de données | MySQL / MariaDB (mysql2, transactions) |
| Authentification | JWT + bcrypt, throttling des tentatives |
| Frontend | SPA vanilla JS (aucun framework), Chart.js |
| Exports | PDF (pdfkit) et Excel (exceljs) |

## Installation

### Prérequis

- Node.js ≥ 18
- MySQL 8+ ou MariaDB 10.6+

### 1. Base de données

```sql
CREATE DATABASE gestpie CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'gestpie'@'localhost' IDENTIFIED BY 'mop';
GRANT ALL PRIVILEGES ON gestpie.* TO 'gestpie'@'localhost';
FLUSH PRIVILEGES;
```

### 2. Application

```bash
npm install
cp .env.example .env        # ajuster DB_*, JWT_SECRET (obligatoire en production)
npm run seed                # crée le schéma + comptes + données de démonstration
npm start                   # http://localhost:3000
```

> `npm run seed` réinitialise entièrement la base (schéma + données). À n'exécuter qu'à l'installation ou pour repartir de zéro.

## Comptes de démonstration

| Profil | Email | Mot de passe | Droits |
|---|---|---|---|
| Administrateur | `admin@pie.ci` | `Admin@2026` | Tous les droits + gestion des comptes |
| Gestionnaire du projet | `gestionnaire@pie.ci` | `Gestion@2026` | Pilotage, journal, paramètres (lecture des dossiers) |
| Agent de suivi | `agent@pie.ci` | `Agent@2026` | Saisie et mise à jour des dossiers |
| Consultant | `consultant@pie.ci` | `Consult@2026` | Lecture seule |

### Profils et droits d'accès

Chaque compte est créé à partir d'un **profil prédéfini** qui fixe ses droits par défaut. L'administrateur peut ensuite, compte par compte, **ajouter** des fonctionnalités absentes du profil ou en **retirer** (menu *Utilisateurs* → *Modifier*). Seul l'écart au profil est enregistré (table `user_permissions`) : modifier un profil dans `src/config/permissions.js` met à jour tous les comptes qui l'utilisent.

| Fonctionnalité | Admin | Gestionnaire | Agent | Consultant |
|---|:-:|:-:|:-:|:-:|
| Tableau de bord | ✓ | ✓ | ✓ | ✓ |
| Rapports & exports | ✓ | ✓ | ✓ | ✓ |
| Consulter les bénéficiaires (phases 1-2) | ✓ | ✓ | ✓ | ✓ |
| Gérer les bénéficiaires | ✓ | | ✓ | |
| Consulter les GIE (phases 3-4) | ✓ | ✓ | ✓ | ✓ |
| Gérer les GIE | ✓ | | ✓ | |
| Recherche globale | ✓ | ✓ | ✓ | ✓ |
| Journal des actions | ✓ | ✓ | | |
| Paramètres de pilotage | ✓ | ✓ | | |
| Gestion des comptes | ✓ | | | |

Règles : une fonctionnalité de gestion exige la consultation correspondante (« Gérer les GIE » exige aussi « Consulter les bénéficiaires ») ; un administrateur ne peut pas se retirer la gestion des comptes. Les droits sont relus à chaque requête : un changement ou une désactivation s'applique immédiatement.

## Fonctionnalités

- **Tableau de bord** : objectif annuel de jeunes à former (anneau de progression), pipeline des 4 phases, KPI, évolution mensuelle, répartition par genre — le tout filtrable par période (mois, trimestre, année, intervalle libre).
- **Machines à états** : chaque changement de statut (jeune ou GIE) est validé côté serveur (transitions autorisées uniquement), horodaté et historisé — les statistiques par période s'appuient sur cet historique.
- **GIE** : constitution à partir des jeunes ayant réussi le test, suivi ANADER pour les projets agro-pastoraux, jalons bancaires automatiques (ouverture, déblocage, formalisation, fiche AEJ, financement).
- **Recherche multicritère** : nom, code, téléphone, GIE, secteur, commune/localité, statut.
- **Rapports** : PDF de synthèse (indicateurs + GIE financés) et classeur Excel (3 feuilles), filtrables par période.
- **Traçabilité** : journal de toutes les actions (connexions, créations, modifications, changements de statut) consultable par les gestionnaires.
- **Sécurité** : JWT 8 h, hachage bcrypt, throttling de connexion, contrôle des droits par fonctionnalité sur chaque route, requêtes SQL 100 % paramétrées, échappement HTML côté client.

## Structure du projet

```
gestpie/
├── database/
│   ├── schema.sql          # schéma complet (tables, index, contraintes)
│   └── seed.js             # initialisation + données de démonstration
├── src/
│   ├── server.js           # point d'entrée Express
│   ├── config/db.js        # pool MySQL
│   ├── config/permissions.js # catalogue des fonctionnalités + profils prédéfinis
│   ├── config/migrations.js  # mises à jour de schéma appliquées au démarrage
│   ├── middleware/auth.js  # JWT + contrôle des droits
│   ├── utils/helpers.js    # machines à états, historisation, périodes
│   └── routes/             # auth, users, jeunes, gies, stats, rapports, divers
└── public/                 # SPA (index.html, css/, js/)
```

## API (aperçu)

Toutes les routes sont préfixées par `/api` et protégées par JWT (`Authorization: Bearer <token>`), sauf `POST /api/auth/login`.

| Méthode | Route | Description |
|---|---|---|
| POST | `/auth/login` | Connexion |
| GET | `/jeunes` | Liste paginée multicritère (`q`, `statut`, `sexe`, `commune`, `phase`, `from`, `to`…) |
| POST | `/jeunes` | Nouvelle candidature (code auto `PIE-2026-XXXX`) |
| PATCH | `/jeunes/:id/statut` | Changement de statut validé + historisé |
| GET/POST | `/gies` | Liste / constitution d'un GIE (membres éligibles uniquement) |
| PATCH | `/gies/:id/statut` | Jalon suivant (banque, montant… exigés selon l'étape) |
| GET | `/stats/dashboard` `/stats/selection` `/stats/capacitation` `/stats/incubation` `/stats/acceleration` | Indicateurs filtrables par période |
| GET | `/rapports/pdf` `/rapports/excel` | Exports |
| GET | `/recherche?q=` | Recherche globale |
| GET | `/journal` | Journal des actions (fonctionnalité « journal ») |
| GET/PUT | `/parametres` | Objectif annuel, année active |
| CRUD | `/users` | Comptes utilisateurs et droits (`permissions` : liste des fonctionnalités accordées) |
| GET | `/users/catalogue` | Fonctionnalités disponibles et profils prédéfinis |

---

© 2026 — Pôle d'Innovation Entrepreneuriale · PSIEJ-CI
