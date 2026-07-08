/* GestPie — routeur, authentification et coquille applicative. */
'use strict';

const ROUTES = {
  dashboard:    { titre: 'Tableau de bord', sous: 'Vue d\'ensemble du parcours et de l\'objectif annuel', rendu: () => vueDashboard() },
  selection:    { titre: 'Phase 1 — Sélection', sous: 'Candidatures, entretiens et décisions du comité de sélection', rendu: () => vueSelection() },
  capacitation: { titre: 'Phase 2 — Capacitation', sous: 'Formation sur 7 modules et test d\'évaluation des connaissances', rendu: () => vueCapacitation() },
  incubation:   { titre: 'Phase 3 — Incubation', sous: 'Constitution des GIE, formations ANADER et comité de certification', rendu: () => vueIncubation() },
  acceleration: { titre: 'Phase 4 — Accélération', sous: 'Comptes bancaires, formalisation et financement des GIE', rendu: () => vueAcceleration() },
  recherche:    { titre: 'Recherche', sous: 'Retrouver un bénéficiaire ou un GIE par nom, secteur, localité ou statut', rendu: () => vueRecherche() },
  rapports:     { titre: 'Rapports & exports', sous: 'Indicateurs, rapports PDF et Excel filtrables par période', rendu: () => vueRapports() },
  journal:      { titre: 'Journal des actions', sous: 'Traçabilité complète des opérations effectuées dans l\'application', rendu: () => vueJournal(), roles: ['admin', 'gestionnaire'] },
  utilisateurs: { titre: 'Utilisateurs', sous: 'Comptes et droits d\'accès de l\'équipe du PIE', rendu: () => vueUtilisateurs(), roles: ['admin'] },
  parametres:   { titre: 'Paramètres', sous: 'Objectif annuel et réglages de pilotage', rendu: () => vueParametres(), roles: ['admin', 'gestionnaire'] },
};

async function naviguer() {
  const cle = (location.hash || '#/dashboard').replace('#/', '').split('?')[0] || 'dashboard';
  const route = ROUTES[cle] || ROUTES.dashboard;
  if (route.roles && !route.roles.includes(API.user.role)) { location.hash = '#/dashboard'; return; }

  document.querySelectorAll('.nav a').forEach((a) =>
    a.classList.toggle('actif', a.dataset.vue === cle));
  const titre = document.getElementById('titre-page');
  titre.querySelector('h1').textContent = route.titre;
  titre.querySelector('p').textContent = route.sous;
  document.getElementById('topbar-actions').innerHTML = '';
  document.getElementById('sidebar').classList.remove('ouverte');

  const vue = document.getElementById('vue');
  vue.innerHTML = '<div class="chargeur"><i></i></div>';
  try {
    await route.rendu();
  } catch (e) {
    vue.innerHTML = `<div class="carte vide"><b>Impossible de charger cette page</b>${esc(e.message)}</div>`;
  }
}

function demarrerShell() {
  document.getElementById('ecran-login').style.display = 'none';
  document.getElementById('shell').classList.add('active');

  // Profil
  const u = API.user;
  document.getElementById('profil-nom').textContent = u.nom;
  document.getElementById('profil-role').textContent = u.role;
  document.getElementById('profil-avatar').textContent =
    u.nom.split(' ').map((m) => m[0]).slice(0, 2).join('').toUpperCase();

  // Navigation restreinte par rôle
  document.querySelectorAll('.nav a[data-roles]').forEach((a) => {
    if (!a.dataset.roles.split(',').includes(u.role)) a.style.display = 'none';
  });

  document.getElementById('btn-deconnexion').addEventListener('click', () => API.deconnecter());
  document.getElementById('burger').addEventListener('click', () =>
    document.getElementById('sidebar').classList.toggle('ouverte'));

  window.addEventListener('hashchange', naviguer);
  naviguer();
}

/* ------------------------------ Connexion ------------------------------- */
document.getElementById('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const erreur = document.getElementById('login-erreur');
  const btn = e.target.querySelector('button');
  erreur.style.display = 'none';
  btn.disabled = true;
  btn.textContent = 'Connexion…';
  try {
    const { token, user } = await API.post('/auth/login', {
      email: document.getElementById('login-email').value.trim(),
      mot_de_passe: document.getElementById('login-mdp').value,
    });
    API.connecter(token, user);
    demarrerShell();
  } catch (err) {
    erreur.textContent = err.message;
    erreur.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Se connecter';
  }
});

/* Session existante ? */
if (API.token && API.user) {
  API.get('/auth/me').then(demarrerShell).catch(() => {});
}
