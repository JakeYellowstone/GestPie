/**
 * GestPie — Script d'initialisation et de données de démonstration.
 * Usage : npm run seed  (variables lues dans .env)
 * Crée les tables (schema.sql), les comptes utilisateurs et une cohorte
 * de démonstration couvrant les 4 phases du parcours PSIEJ-CI.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const NOMS = ['Kouassi','Koffi','Kouadio','Yao','Konan','Aka','N\'Guessan','Traoré','Ouattara','Coulibaly','Bamba','Diabaté','Soro','Koné','Silué','Gnahoré','Tanoh','Assi','Bédié','Zadi'];
const PRENOMS_M = ['Jean','Franck','Yves','Serge','Olivier','Arnaud','Cédric','Pacôme','Wilfried','Junior','Aristide','Elysée'];
const PRENOMS_F = ['Awa','Mariam','Adjoua','Affoué','Nadège','Estelle','Grâce','Rebecca','Fatou','Aminata','Solange','Clarisse'];
const COMMUNES = ['Treichville','Yopougon','Abobo','Cocody','Koumassi','Port-Bouët','Adjamé','Marcory','Bingerville','Anyama'];
const SECTEURS = ['Agro-pastoral','Numérique','Commerce','Artisanat','Transformation agroalimentaire','Services','Mode et textile','Énergie verte'];
const DOMAINES_AGRO = ['Aviculture','Maraîchage','Pisciculture','Élevage porcin','Culture vivrière'];

const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
const pad = (n, w = 4) => String(n).padStart(w, '0');
const dateIn2026 = (mMin, mMax) => {
  const m = mMin + Math.floor(Math.random() * (mMax - mMin + 1));
  const d = 1 + Math.floor(Math.random() * 28);
  return `2026-${pad(m, 2)}-${pad(d, 2)}`;
};

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'gestpie',
    password: process.env.DB_PASSWORD || 'gestpie2026',
    multipleStatements: true,
  });

  console.log('→ Création du schéma…');
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await conn.query(schema);
  await conn.query('USE ' + (process.env.DB_NAME || 'gestpie'));

  console.log('→ Purge des données existantes…');
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['journal_actions', 'historique_statuts', 'jeunes', 'gies', 'user_permissions', 'users']) {
    await conn.query(`TRUNCATE TABLE ${t}`);
  }
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');

  console.log('→ Création des comptes utilisateurs…');
  const users = [
    ['Administrateur PIE', 'admin@pie.ci', 'Admin@2026', 'admin'],
    ['Gestionnaire du projet', 'gestionnaire@pie.ci', 'Gestion@2026', 'gestionnaire'],
    ['Agent de suivi', 'agent@pie.ci', 'Agent@2026', 'agent'],
    ['Consultant UGP', 'consultant@pie.ci', 'Consult@2026', 'consultant'],
  ];
  for (const [nom, email, pwd, role] of users) {
    await conn.query(
      'INSERT INTO users (nom_complet, email, mot_de_passe, role) VALUES (?,?,?,?)',
      [nom, email, await bcrypt.hash(pwd, 10), role]
    );
  }

  // -----------------------------------------------------------------
  // GIE de démonstration (phases Incubation & Accélération)
  // -----------------------------------------------------------------
  console.log('→ Création des GIE…');
  const gieStatuts = [
    ...Array(6).fill('en_incubation'),
    ...Array(3).fill('devant_comite'),
    ...Array(4).fill('certifie'),
    'non_certifie', 'abandon',
    ...Array(3).fill('compte_ouvert'),
    ...Array(2).fill('compte_debloque'),
    ...Array(2).fill('formalise'),
    'fiche_recue',
    ...Array(3).fill('finance'),
  ];
  const gieIds = [];
  for (let i = 0; i < gieStatuts.length; i++) {
    const statut = gieStatuts[i];
    const secteur = rand(SECTEURS);
    const agro = secteur === 'Agro-pastoral' ? 1 : 0;
    const dc = dateIn2026(3, 5);
    const enAccel = ['compte_ouvert','compte_debloque','formalise','fiche_recue','finance'].includes(statut);
    const banque = enAccel ? rand(['coris', 'afg']) : null;
    const [r] = await conn.query(
      `INSERT INTO gies (code, nom, secteur, localite, agro_pastoral, anader_statut, anader_domaine, projet,
        date_constitution, statut, banque, date_ouverture_compte, date_deblocage, date_formalisation,
        date_fiche, date_financement, montant_financement)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        `GIE-2026-${pad(i + 1)}`,
        `GIE ${rand(['Espoir','Avenir','Excellence','Réussite','Lumière','Victoire','Horizon','Baobab'])} ${i + 1}`,
        secteur, rand(COMMUNES), agro,
        agro ? rand(['en_formation', 'forme']) : 'non_concerne',
        agro ? rand(DOMAINES_AGRO) : null,
        agro ? 'Unité de production ' + rand(DOMAINES_AGRO).toLowerCase() : null,
        dc, statut, banque,
        enAccel ? dateIn2026(5, 6) : null,
        ['compte_debloque','formalise','fiche_recue','finance'].includes(statut) ? dateIn2026(5, 6) : null,
        ['formalise','fiche_recue','finance'].includes(statut) ? dateIn2026(6, 6) : null,
        ['fiche_recue','finance'].includes(statut) ? dateIn2026(6, 6) : null,
        statut === 'finance' ? dateIn2026(6, 7) : null,
        statut === 'finance' ? 1000000 + Math.floor(Math.random() * 40) * 100000 : null,
      ]
    );
    gieIds.push({ id: r.insertId, statut, dc });
    // Historique du GIE
    const chain = ['en_incubation','devant_comite','certifie','compte_ouvert','compte_debloque','formalise','fiche_recue','finance'];
    const stopAt = ['non_certifie','abandon'].includes(statut) ? 2 : chain.indexOf(statut) + 1;
    let prev = null;
    for (let s = 0; s < stopAt; s++) {
      await conn.query(
        `INSERT INTO historique_statuts (entite, entite_id, ancien_statut, nouveau_statut, date_changement, user_id)
         VALUES ('gie', ?, ?, ?, ?, 3)`,
        [r.insertId, prev, chain[s], dateIn2026(3 + s, Math.min(4 + s, 7)) + ' 10:00:00']
      );
      prev = chain[s];
    }
    if (['non_certifie', 'abandon'].includes(statut)) {
      await conn.query(
        `INSERT INTO historique_statuts (entite, entite_id, ancien_statut, nouveau_statut, date_changement, user_id)
         VALUES ('gie', ?, ?, ?, ?, 3)`,
        [r.insertId, prev, statut, dateIn2026(5, 6) + ' 10:00:00']
      );
    }
  }

  // -----------------------------------------------------------------
  // Jeunes de démonstration — répartis sur tout le pipeline
  // -----------------------------------------------------------------
  console.log('→ Création des jeunes…');
  const distribution = [
    ['inscrit', 40], ['preselectionne', 30], ['interviewe', 20],
    ['admis', 25], ['liste_attente', 12], ['ajourne', 15],
    ['en_formation', 45], ['abandon_capacitation', 10],
    ['test_reussi', 70], ['test_echoue', 12],
  ];
  let seq = 0;
  const reussis = [];
  for (const [statut, count] of distribution) {
    for (let i = 0; i < count; i++) {
      seq++;
      const sexe = Math.random() < 0.45 ? 'F' : 'M';
      const prenoms = sexe === 'F' ? rand(PRENOMS_F) : rand(PRENOMS_M);
      const dCand = dateIn2026(1, 3);
      const score = statut === 'test_reussi' ? 60 + Math.random() * 40
                  : statut === 'test_echoue' ? 20 + Math.random() * 35 : null;
      const [r] = await conn.query(
        `INSERT INTO jeunes (code, nom, prenoms, sexe, telephone, email, commune, date_naissance,
          date_candidature, statut, score_test)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [
          `PIE-2026-${pad(seq)}`, rand(NOMS), prenoms, sexe,
          `07${pad(10000000 + Math.floor(Math.random() * 89999999), 8)}`,
          null, rand(COMMUNES),
          `${1995 + Math.floor(Math.random() * 10)}-${pad(1 + Math.floor(Math.random() * 12), 2)}-15`,
          dCand, statut, score ? score.toFixed(2) : null,
        ]
      );
      if (statut === 'test_reussi') reussis.push(r.insertId);

      // Historique du jeune : chaîne réaliste jusqu'au statut courant
      const chain = ['inscrit','preselectionne','interviewe'];
      let steps;
      if (['inscrit','preselectionne','interviewe'].includes(statut)) steps = chain.slice(0, chain.indexOf(statut) + 1);
      else if (['admis','liste_attente','ajourne'].includes(statut)) steps = [...chain, statut];
      else steps = [...chain, 'admis', 'en_formation', ...(statut === 'en_formation' ? [] : [statut])];
      let prev = null, month = Number(dCand.slice(5, 7));
      for (const s of steps) {
        await conn.query(
          `INSERT INTO historique_statuts (entite, entite_id, ancien_statut, nouveau_statut, date_changement, user_id)
           VALUES ('jeune', ?, ?, ?, ?, 3)`,
          [r.insertId, prev, s, dateIn2026(Math.min(month, 7), Math.min(month + 1, 7)) + ' 09:00:00']
        );
        prev = s; month++;
      }
    }
  }

  // Rattacher des jeunes ayant réussi le test aux GIE (4 à 6 membres)
  console.log('→ Constitution des membres de GIE…');
  let cursor = 0;
  for (const g of gieIds) {
    const size = 4 + Math.floor(Math.random() * 3);
    const members = reussis.slice(cursor, cursor + size);
    cursor += size;
    if (!members.length) break;
    await conn.query('UPDATE jeunes SET gie_id = ? WHERE id IN (?)', [g.id, members]);
  }

  await conn.query(
    `INSERT INTO journal_actions (user_id, action, details) VALUES (1, 'INITIALISATION', 'Base de données initialisée avec les données de démonstration')`
  );

  const [[{ nj }]] = await conn.query('SELECT COUNT(*) nj FROM jeunes');
  const [[{ ng }]] = await conn.query('SELECT COUNT(*) ng FROM gies');
  console.log(`✔ Terminé : ${nj} jeunes, ${ng} GIE, 4 comptes utilisateurs.`);
  console.log('  Connexion : admin@pie.ci / Admin@2026');
  await conn.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
