/* GestPie — vues Utilisateurs, Journal des actions et Paramètres (module 6.9). */
'use strict';

const ROLES_LIB = {
  admin: ['Administrateur', 'b-orange'],
  gestionnaire: ['Gestionnaire du projet', 'b-vert'],
  agent: ['Agent de suivi', 'b-jaune'],
  consultant: ['Consultant (lecture seule)', 'b-neutre'],
};

/* ============================= UTILISATEURS =============================== */
/** Catalogue des fonctionnalités + profils prédéfinis (chargé une fois). */
let catalogueDroits = null;
async function chargerCatalogue() {
  catalogueDroits ??= await API.get('/users/catalogue');
  return catalogueDroits;
}

/** Résumé des ajustements d'un compte par rapport à son profil. */
function resumeDroits(u, cat) {
  const lib = (c) => cat.fonctionnalites.find((f) => f.code === c)?.libelle || c;
  const plus = u.permissions_ajoutees, moins = u.permissions_retirees;
  if (!plus.length && !moins.length) return '<span style="color:var(--encre-3);font-size:12.5px">Droits du profil</span>';
  const infobulle = [...plus.map((c) => '+ ' + lib(c)), ...moins.map((c) => '− ' + lib(c))].join('\n');
  return `<span title="${esc(infobulle)}" style="font-size:12.5px;cursor:help">
    ${plus.length ? `<b style="color:var(--vert)">+${plus.length} ajoutée${plus.length > 1 ? 's' : ''}</b>` : ''}
    ${plus.length && moins.length ? ' · ' : ''}
    ${moins.length ? `<b style="color:var(--rouge)">−${moins.length} retirée${moins.length > 1 ? 's' : ''}</b>` : ''}
  </span>`;
}

async function vueUtilisateurs() {
  const vue = document.getElementById('vue');
  const actions = document.getElementById('topbar-actions');
  const cat = await chargerCatalogue();
  const btn = Object.assign(document.createElement('button'), { className: 'btn btn-primaire', textContent: '+ Nouveau compte' });
  btn.addEventListener('click', () => formulaireUtilisateur(null, charger));
  actions.appendChild(btn);

  vue.innerHTML = `<div class="vue"><div class="table-scroll"><table>
    <thead><tr><th>Utilisateur</th><th>Email</th><th>Profil</th><th>Droits</th><th>Statut</th><th>Créé le</th><th></th></tr></thead>
    <tbody id="tbody-users"></tbody>
  </table></div></div>`;

  async function charger() {
    const users = await API.get('/users');
    document.getElementById('tbody-users').innerHTML = users.map((u) => `
      <tr>
        <td class="cellule-nom">${esc(u.nom_complet)}</td>
        <td>${esc(u.email)}</td>
        <td><span class="badge ${ROLES_LIB[u.role]?.[1] || 'b-neutre'}">${esc(cat.profils[u.role]?.libelle || u.role)}</span></td>
        <td>${resumeDroits(u, cat)}</td>
        <td>${u.actif ? '<span class="badge b-vert">Actif</span>' : '<span class="badge b-rouge">Désactivé</span>'}</td>
        <td>${fmtDate(u.created_at)}</td>
        <td style="text-align:right;white-space:nowrap">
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

async function formulaireUtilisateur(user, apres) {
  const cat = await chargerCatalogue();
  const soiMeme = user?.id === API.user.id;
  const roleInitial = user?.role || 'agent';
  const groupes = [...new Set(cat.fonctionnalites.map((f) => f.groupe))];

  const voile = ouvrirModale(`
    <h2 class="modale-titre">${user ? 'Modifier le compte' : 'Nouveau compte utilisateur'}</h2>
    <p class="modale-sous">Choisissez un profil prédéfini, puis ajoutez ou retirez des fonctionnalités si ce compte a des besoins particuliers.</p>
    <form id="f-user">
      <div class="grille-2">
        <div class="champ"><label>Nom complet *</label><input name="nom_complet" required value="${esc(user?.nom_complet || '')}"></div>
        <div class="champ"><label>Email *</label><input type="email" name="email" required value="${esc(user?.email || '')}"></div>
        <div class="champ"><label>Profil *</label>
          <select name="role">
            ${Object.entries(cat.profils).map(([r, p]) =>
              `<option value="${r}" ${roleInitial === r ? 'selected' : ''}>${esc(p.libelle)}</option>`).join('')}
          </select></div>
        <div class="champ"><label>${user ? 'Nouveau mot de passe (laisser vide pour conserver)' : 'Mot de passe * (8 caractères min.)'}</label>
          <input type="password" name="mot_de_passe" ${user ? '' : 'required'} minlength="8" autocomplete="new-password"></div>
      </div>

      <div class="perms-entete">
        <h3>Fonctionnalités accessibles</h3>
        <button type="button" class="btn btn-neutre btn-mini" data-reinit>Rétablir les droits du profil</button>
      </div>
      <p class="perms-resume" id="perms-resume"></p>
      <div class="perms">
        ${groupes.map((g) => `
          <div class="perm-groupe">${esc(g)}</div>
          ${cat.fonctionnalites.filter((f) => f.groupe === g).map((f) => `
            <label class="perm-ligne" data-ligne="${f.code}">
              <input type="checkbox" name="perm" value="${f.code}">
              <span><b>${esc(f.libelle)}</b><small>${esc(f.description)}</small></span>
              <span class="perm-ecart"></span>
            </label>`).join('')}`).join('')}
      </div>

      <div class="modale-pied">
        <button type="button" class="btn btn-neutre" data-fermer>Annuler</button>
        <button type="submit" class="btn btn-primaire">${user ? 'Enregistrer' : 'Créer le compte'}</button>
      </div>
    </form>`, { large: true });

  const form = voile.querySelector('#f-user');
  const selectRole = form.elements.role;
  const cases = [...form.querySelectorAll('input[name=perm]')];
  const caseDe = (code) => cases.find((c) => c.value === code);
  const defn = (code) => cat.fonctionnalites.find((f) => f.code === code);

  /** Coche exactement les fonctionnalités données. */
  const appliquer = (codes) => cases.forEach((c) => { c.checked = codes.includes(c.value); });

  /** Met à jour les marqueurs « Ajoutée / Retirée » et le résumé. */
  function rafraichir() {
    const base = cat.profils[selectRole.value].permissions;
    let plus = 0, moins = 0;
    cases.forEach((c) => {
      const ligne = c.closest('.perm-ligne');
      const ajoutee = c.checked && !base.includes(c.value);
      const retiree = !c.checked && base.includes(c.value);
      plus += ajoutee; moins += retiree;
      ligne.classList.toggle('ajoutee', ajoutee);
      ligne.classList.toggle('retiree', retiree);
      ligne.querySelector('.perm-ecart').textContent = ajoutee ? 'Ajoutée' : retiree ? 'Retirée' : '';
    });
    const nb = cases.filter((c) => c.checked).length;
    voile.querySelector('#perms-resume').innerHTML = `${nb} fonctionnalité${nb > 1 ? 's' : ''} sur ${cases.length} — `
      + (plus || moins
        ? `profil « ${esc(cat.profils[selectRole.value].libelle)} » ajusté : `
          + [plus ? `<b style="color:var(--vert)">${plus} ajoutée${plus > 1 ? 's' : ''}</b>` : '',
             moins ? `<b style="color:var(--rouge)">${moins} retirée${moins > 1 ? 's' : ''}</b>` : ''].filter(Boolean).join(', ')
        : `droits standard du profil « ${esc(cat.profils[selectRole.value].libelle)} ».`);
  }

  // Dépendances : cocher coche les prérequis, décocher décoche ce qui en dépend.
  cases.forEach((c) => c.addEventListener('change', () => {
    if (c.checked) {
      const cocher = (code) => (defn(code).requiert || []).forEach((r) => { caseDe(r).checked = true; cocher(r); });
      cocher(c.value);
    } else {
      const decocher = (code) => cat.fonctionnalites
        .filter((f) => (f.requiert || []).includes(code))
        .forEach((f) => { caseDe(f.code).checked = false; decocher(f.code); });
      decocher(c.value);
    }
    rafraichir();
  }));

  // Changer de profil applique ses droits par défaut.
  selectRole.addEventListener('change', () => { appliquer(cat.profils[selectRole.value].permissions); rafraichir(); });
  voile.querySelector('[data-reinit]').addEventListener('click', () => {
    appliquer(cat.profils[selectRole.value].permissions); rafraichir();
  });

  appliquer(user ? user.permissions : cat.profils[roleInitial].permissions);
  // Garde-fou : on ne peut pas se retirer la gestion des comptes.
  if (soiMeme) {
    const c = caseDe('utilisateurs');
    c.checked = true; c.disabled = true;
    c.closest('.perm-ligne').classList.add('verrou');
    c.closest('.perm-ligne').title = 'Vous ne pouvez pas retirer la gestion des comptes à votre propre compte.';
    // ni les droits dont elle dépendrait, ni via un changement de profil
    const verrouiller = () => { c.checked = true; rafraichir(); };
    selectRole.addEventListener('change', verrouiller);
    voile.querySelector('[data-reinit]').addEventListener('click', verrouiller);
  }
  rafraichir();

  voile.querySelector('[data-fermer]').addEventListener('click', () => voile.remove());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    delete d.perm;
    d.permissions = cases.filter((c) => c.checked).map((c) => c.value);
    if (user && !d.mot_de_passe) delete d.mot_de_passe;
    try {
      if (user) await API.put('/users/' + user.id, d);
      else await API.post('/users', d);
      toast(user ? 'Compte mis à jour.' : 'Compte créé.');
      voile.remove();
      if (soiMeme) toast('Vos nouveaux droits seront appliqués au prochain rechargement de la page.');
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
