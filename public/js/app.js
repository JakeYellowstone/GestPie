/* GestPie — routeur, authentification et coquille applicative. */
'use strict';

const ROUTES = {
  dashboard:    { titre: 'Tableau de bord', sous: 'Vue d\'ensemble du parcours et de l\'objectif annuel', rendu: () => vueDashboard(), perm: 'tableau_bord' },
  selection:    { titre: 'Phase 1 — Sélection', sous: 'Candidatures, entretiens et décisions du comité de sélection', rendu: () => vueSelection(), perm: 'jeunes_lecture' },
  capacitation: { titre: 'Phase 2 — Capacitation', sous: 'Formation sur 7 modules et test d\'évaluation des connaissances', rendu: () => vueCapacitation(), perm: 'jeunes_lecture' },
  incubation:   { titre: 'Phase 3 — Incubation', sous: 'Constitution des GIE, formations ANADER et comité de certification', rendu: () => vueIncubation(), perm: 'gies_lecture' },
  acceleration: { titre: 'Phase 4 — Accélération', sous: 'Comptes bancaires, formalisation et financement des GIE', rendu: () => vueAcceleration(), perm: 'gies_lecture' },
  recherche:    { titre: 'Recherche', sous: 'Retrouver un bénéficiaire ou un GIE par nom, secteur, localité ou statut', rendu: () => vueRecherche(), perm: 'recherche' },
  rapports:     { titre: 'Rapports & exports', sous: 'Indicateurs, rapports PDF et Excel filtrables par période', rendu: () => vueRapports(), perm: 'rapports' },
  journal:      { titre: 'Journal des actions', sous: 'Traçabilité complète des opérations effectuées dans l\'application', rendu: () => vueJournal(), perm: 'journal' },
  utilisateurs: { titre: 'Utilisateurs', sous: 'Comptes et droits d\'accès de l\'équipe du PIE', rendu: () => vueUtilisateurs(), perm: 'utilisateurs' },
  parametres:   { titre: 'Paramètres', sous: 'Objectif annuel et réglages de pilotage', rendu: () => vueParametres(), perm: 'parametres' },
};

/** Première page accessible à l'utilisateur (page d'accueil). */
const pageAccueil = () => Object.keys(ROUTES).find((c) => peut(ROUTES[c].perm));

async function naviguer() {
  const accueil = pageAccueil();
  const vue = document.getElementById('vue');
  if (!accueil) {
    vue.innerHTML = '<div class="carte vide"><b>Aucune fonctionnalité attribuée</b>Contactez l\'administrateur pour obtenir des droits d\'accès.</div>';
    return;
  }
  const cle = (location.hash || '').replace('#/', '').split('?')[0] || accueil;
  const route = ROUTES[cle];
  if (!route || !peut(route.perm)) { location.hash = '#/' + accueil; return; }

  document.querySelectorAll('.nav a').forEach((a) =>
    a.classList.toggle('actif', a.dataset.vue === cle));
  const titre = document.getElementById('titre-page');
  titre.querySelector('h1').textContent = route.titre;
  titre.querySelector('p').textContent = route.sous;
  document.getElementById('topbar-actions').innerHTML = '';
  document.getElementById('sidebar').classList.remove('ouverte');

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
  document.getElementById('profil-role').textContent = u.profil + (u.personnalise ? ' (droits ajustés)' : '');
  document.getElementById('profil-avatar').textContent =
    u.nom.split(' ').map((m) => m[0]).slice(0, 2).join('').toUpperCase();

  // Navigation restreinte aux fonctionnalités accordées (groupes vides masqués)
  document.querySelectorAll('.nav a[data-perm]').forEach((a) => {
    a.style.display = peut(a.dataset.perm) ? '' : 'none';
  });
  document.querySelectorAll('.nav .nav-groupe').forEach((g) => {
    let el = g.nextElementSibling;
    let visible = false;
    while (el && !el.classList.contains('nav-groupe')) {
      if (el.style.display !== 'none') visible = true;
      el = el.nextElementSibling;
    }
    g.style.display = visible ? '' : 'none';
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

/* Session existante ? Les droits sont relus depuis le serveur (ils ont pu changer). */
if (API.token && API.user) {
  API.get('/auth/me').then(({ user }) => {
    API.connecter(API.token, user);
    demarrerShell();
  }).catch(() => {});
}
