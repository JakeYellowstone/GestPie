/* GestPie — vues Utilisateurs, Journal des actions et Paramètres (module 6.9). */
'use strict';

const ROLES_LIB = {
  admin: ['Administrateur', 'b-orange'],
  gestionnaire: ['Gestionnaire du projet', 'b-vert'],
  agent: ['Agent de suivi', 'b-jaune'],
  consultant: ['Consultant (lecture seule)', 'b-neutre'],
};

/* ============================= UTILISATEURS =============================== */
async function vueUtilisateurs() {
  const vue = document.getElementById('vue');
  const actions = document.getElementById('topbar-actions');
  const btn = Object.assign(document.createElement('button'), { className: 'btn btn-primaire', textContent: '+ Nouveau compte' });
  btn.addEventListener('click', () => formulaireUtilisateur(null, charger));
  actions.appendChild(btn);

  vue.innerHTML = `<div class="vue"><div class="table-scroll"><table>
    <thead><tr><th>Utilisateur</th><th>Email</th><th>Profil</th><th>Statut</th><th>Créé le</th><th></th></tr></thead>
    <tbody id="tbody-users"></tbody>
  </table></div></div>`;

  async function charger() {
    const users = await API.get('/users');
    document.getElementById('tbody-users').innerHTML = users.map((u) => `
      <tr>
        <td class="cellule-nom">${esc(u.nom_complet)}</td>
        <td>${esc(u.email)}</td>
        <td><span class="badge ${ROLES_LIB[u.role][1]}">${ROLES_LIB[u.role][0]}</span></td>
        <td>${u.actif ? '<span class="badge b-vert">Actif</span>' : '<span class="badge b-rouge">Désactivé</span>'}</td>
        <td>${fmtDate(u.created_at)}</td>
        <td style="text-align:right">
          <button class="btn btn-neutre btn-mini" data-modif="${u.id}">Modifier</button>
          ${u.id !== API.user.id ? `<button class="btn ${u.actif ? 'btn-danger' : 'btn-vert'} btn-mini" data-basculer="${u.id}" data-actif="${u.actif}">${u.actif ? 'Désactiver' : 'Réactiver'}</button>` : ''}
        </td>
      </tr>`).join('');

    document.querySelectorAll('[data-modif]').forEach((b) => b.addEventListener('click', () =>
      formulaireUtilisateur(users.find((u) => u.id === Number(b.dataset.modif)), charger)));
    document.querySelectorAll('[data-basculer]').forEach((b) => b.addEventListener('click', async () => {
      try {
        await API.put('/users/' + b.dataset.basculer, { actif: b.dataset.actif === '1' ? 0 : 1 });
        toast('Compte mis à jour.');
        charger();
      } catch (e) { toast(e.message, 'erreur'); }
    }));
  }
  await charger();
}

function formulaireUtilisateur(user, apres) {
  const voile = ouvrirModale(`
    <h2 class="modale-titre">${user ? 'Modifier le compte' : 'Nouveau compte utilisateur'}</h2>
    <p class="modale-sous">Chaque profil dispose uniquement des droits correspondant à son rôle dans le PIE.</p>
    <form id="f-user">
      <div class="champ"><label>Nom complet *</label><input name="nom_complet" required value="${esc(user?.nom_complet || '')}"></div>
      <div class="champ"><label>Email *</label><input type="email" name="email" required value="${esc(user?.email || '')}"></div>
      <div class="champ"><label>Profil *</label>
        <select name="role">
          ${Object.entries(ROLES_LIB).map(([r, [l]]) =>
            `<option value="${r}" ${user?.role === r ? 'selected' : ''}>${l}</option>`).join('')}
        </select></div>
      <div class="champ"><label>${user ? 'Nouveau mot de passe (laisser vide pour conserver)' : 'Mot de passe * (8 caractères min.)'}</label>
        <input type="password" name="mot_de_passe" ${user ? '' : 'required'} minlength="8" autocomplete="new-password"></div>
      <div class="modale-pied">
        <button type="button" class="btn btn-neutre" data-fermer>Annuler</button>
        <button type="submit" class="btn btn-primaire">${user ? 'Enregistrer' : 'Créer le compte'}</button>
      </div>
    </form>`);
  voile.querySelector('[data-fermer]').addEventListener('click', () => voile.remove());
  voile.querySelector('#f-user').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (user && !d.mot_de_passe) delete d.mot_de_passe;
    try {
      if (user) await API.put('/users/' + user.id, d);
      else await API.post('/users', d);
      toast(user ? 'Compte mis à jour.' : 'Compte créé.');
      voile.remove();
      apres?.();
    } catch (err) { toast(err.message, 'erreur'); }
  });
}

/* ================================ JOURNAL ================================= */
async function vueJournal() {
  const vue = document.getElementById('vue');
  const filtre = creerFiltrePeriode(() => { page = 1; charger(); });
  document.getElementById('topbar-actions').appendChild(filtre.el);
  let page = 1;

  vue.innerHTML = `<div class="vue">
    <div class="table-scroll"><table>
      <thead><tr><th>Date & heure</th><th>Utilisateur</th><th>Action</th><th>Détails</th></tr></thead>
      <tbody id="tbody-journal"></tbody>
    </table></div>
    <div class="pagination" id="pag-journal"></div>
  </div>`;

  async function charger() {
    const r = await API.get(`/journal?page=${page}&limit=30${filtre.query()}`);
    document.getElementById('tbody-journal').innerHTML = r.data.length ? r.data.map((a) => `
      <tr>
        <td style="white-space:nowrap">${fmtDateH(a.date_action)}</td>
        <td class="cellule-nom">${esc(a.utilisateur || 'Système')}</td>
        <td><span class="badge b-neutre">${esc(a.action.replaceAll('_', ' ').toLowerCase())}</span></td>
        <td style="color:var(--encre-2)">${esc(a.details || '')}${a.entite ? ` <span class="cellule-code">(${a.entite} #${a.entite_id ?? ''})</span>` : ''}</td>
      </tr>`).join('')
      : '<tr><td colspan="4"><div class="vide"><b>Aucune action sur cette période</b></div></td></tr>';
    rendrePagination(document.getElementById('pag-journal'), r, (nv) => { page = nv; charger(); });
  }
  await charger();
}

/* =============================== PARAMÈTRES =============================== */
async function vueParametres() {
  const vue = document.getElementById('vue');
  const p = await API.get('/parametres');

  vue.innerHTML = `<div class="vue"><div class="carte" style="max-width:520px">
    <div class="carte-titre">Pilotage par objectifs</div>
    <p style="font-size:13px;color:var(--encre-2);margin-bottom:18px">
      L'objectif annuel sert de référence au tableau de bord : le niveau d'atteinte est calculé
      à partir des jeunes ayant validé le test d'évaluation dans l'année active.</p>
    <form id="f-param">
      <div class="grille-2">
        <div class="champ"><label>Objectif annuel de jeunes à former</label>
          <input type="number" name="objectif_annuel" min="1" max="999999" required value="${esc(p.objectif_annuel)}"></div>
        <div class="champ"><label>Année active</label>
          <input type="number" name="annee_active" min="2024" max="2100" required value="${esc(p.annee_active)}"></div>
      </div>
      <button type="submit" class="btn btn-primaire">Enregistrer les paramètres</button>
    </form>
  </div></div>`;

  vue.querySelector('#f-param').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await API.put('/parametres', Object.fromEntries(new FormData(e.target)));
      toast('Paramètres enregistrés.');
    } catch (err) { toast(err.message, 'erreur'); }
  });
}
