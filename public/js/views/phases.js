/* GestPie — vues des 4 phases du parcours (modules 6.2 à 6.6). */
'use strict';

let chartsPhase = [];
const detruireChartsPhase = () => { chartsPhase.forEach((c) => c.destroy()); chartsPhase = []; };

/* ------------------------ Tableau des bénéficiaires ---------------------- */
function tableJeunes(conteneur, options = {}) {
  let page = 1;
  const etat = { q: '', statut: '', sexe: '', commune: '' };

  conteneur.innerHTML = `
    <div class="filtres">
      <input class="filtre filtre-recherche" placeholder="Rechercher (nom, code, téléphone)…" data-f="q">
      <select class="filtre" data-f="statut">
        <option value="">Tous les statuts</option>
        ${options.statuts.map((s) => `<option value="${s}">${STATUTS[s][0]}</option>`).join('')}
      </select>
      <select class="filtre" data-f="sexe">
        <option value="">Tous</option><option value="F">Femmes</option><option value="M">Hommes</option>
      </select>
      <input class="filtre" placeholder="Commune…" data-f="commune" style="min-width:120px">
    </div>
    <div class="table-scroll"><table>
      <thead><tr><th>Bénéficiaire</th><th>Sexe</th><th>Téléphone</th><th>Commune</th><th>Candidature</th><th>Statut</th></tr></thead>
      <tbody></tbody>
    </table></div>
    <div class="pagination"></div>`;

  const tbody = conteneur.querySelector('tbody');
  const pagination = conteneur.querySelector('.pagination');

  async function charger() {
    const p = new URLSearchParams({ page, limit: 15, phase: options.phase || '' });
    Object.entries(etat).forEach(([k, v]) => v && p.set(k, v));
    const r = await API.get('/jeunes?' + p);
    tbody.innerHTML = r.data.length ? r.data.map((j) => `
      <tr class="ligne-clic" data-id="${j.id}">
        <td><div class="cellule-nom">${esc(j.nom)} ${esc(j.prenoms)}</div><div class="cellule-code">${esc(j.code)}</div></td>
        <td>${j.sexe === 'F' ? 'Femme' : 'Homme'}</td>
        <td>${esc(j.telephone)}</td>
        <td>${esc(j.commune)}</td>
        <td>${fmtDate(j.date_candidature)}</td>
        <td>${badge(j.statut)}${j.gie_nom ? `<div class="cellule-code">${esc(j.gie_nom)}</div>` : ''}</td>
      </tr>`).join('')
      : '<tr><td colspan="6"><div class="vide"><b>Aucun bénéficiaire trouvé</b>Ajustez vos filtres ou enregistrez une candidature.</div></td></tr>';
    tbody.querySelectorAll('[data-id]').forEach((tr) =>
      tr.addEventListener('click', () => ouvrirFicheJeune(Number(tr.dataset.id), charger)));
    rendrePagination(pagination, r, (nv) => { page = nv; charger(); });
  }

  let minuteur;
  conteneur.querySelectorAll('[data-f]').forEach((f) => f.addEventListener('input', () => {
    etat[f.dataset.f] = f.value;
    page = 1;
    clearTimeout(minuteur);
    minuteur = setTimeout(charger, f.tagName === 'SELECT' ? 0 : 300);
  }));

  charger();
  return { recharger: charger };
}

/* -------------------- Formulaire : nouvelle candidature ------------------ */
function formulaireCandidature(apres) {
  const voile = ouvrirModale(`
    <h2 class="modale-titre">Nouvelle candidature</h2>
    <p class="modale-sous">Enregistrement d'un candidat issu de la plateforme AEJ ou d'une saisie directe.</p>
    <form id="f-jeune">
      <div class="grille-2">
        <div class="champ"><label>Nom *</label><input name="nom" required></div>
        <div class="champ"><label>Prénoms *</label><input name="prenoms" required></div>
        <div class="champ"><label>Sexe *</label><select name="sexe"><option value="F">Femme</option><option value="M">Homme</option></select></div>
        <div class="champ"><label>Téléphone *</label><input name="telephone" required placeholder="07XXXXXXXX"></div>
        <div class="champ"><label>Commune / localité *</label><input name="commune" required></div>
        <div class="champ"><label>Date de naissance</label><input type="date" name="date_naissance"></div>
        <div class="champ"><label>Email</label><input type="email" name="email"></div>
        <div class="champ"><label>Date de candidature *</label><input type="date" name="date_candidature" required value="${new Date().toISOString().slice(0, 10)}"></div>
      </div>
      <div class="modale-pied">
        <button type="button" class="btn btn-neutre" data-fermer>Annuler</button>
        <button type="submit" class="btn btn-primaire">Enregistrer la candidature</button>
      </div>
    </form>`);
  voile.querySelector('[data-fermer]').addEventListener('click', () => voile.remove());
  voile.querySelector('#f-jeune').addEventListener('submit', async (e) => {
    e.preventDefault();
    const donnees = Object.fromEntries(new FormData(e.target));
    try {
      const r = await API.post('/jeunes', donnees);
      toast(`Candidature ${r.code} enregistrée.`);
      voile.remove();
      apres?.();
    } catch (err) { toast(err.message, 'erreur'); }
  });
}

/* ============================ PHASE 1 — SÉLECTION ========================= */
async function vueSelection() {
  const vue = document.getElementById('vue');
  const actions = document.getElementById('topbar-actions');
  const filtre = creerFiltrePeriode(() => chargerStats());
  actions.appendChild(filtre.el);
  if (peut('jeunes_ecriture')) {
    const btn = Object.assign(document.createElement('button'), { className: 'btn btn-primaire', textContent: '+ Nouvelle candidature' });
    btn.addEventListener('click', () => formulaireCandidature(() => { chargerStats(); table.recharger(); }));
    actions.appendChild(btn);
  }

  vue.innerHTML = `<div class="vue"><div class="grille-kpi" id="kpi-sel"></div><div id="table-sel"></div></div>`;

  async function chargerStats() {
    const s = await API.get('/stats/selection?_' + filtre.query());
    document.getElementById('kpi-sel').innerHTML = `
      <div class="kpi orange"><div class="kpi-label">Candidatures</div><div class="kpi-valeur">${fmtNombre(s.candidatures)}</div><div class="kpi-detail">${s.genre.F || 0} F · ${s.genre.M || 0} H</div></div>
      <div class="kpi neutre"><div class="kpi-label">Présélectionnés</div><div class="kpi-valeur">${fmtNombre(s.preselectionnes)}</div></div>
      <div class="kpi neutre"><div class="kpi-label">Interviewés</div><div class="kpi-valeur">${fmtNombre(s.interviewes)}</div><div class="kpi-detail">Participation : ${s.taux_participation_entretien}%</div></div>
      <div class="kpi"><div class="kpi-label">Admis</div><div class="kpi-valeur">${fmtNombre(s.admis)}</div><div class="kpi-detail">Taux de sélection : ${s.taux_selection}%</div></div>
      <div class="kpi neutre"><div class="kpi-label">Liste d'attente</div><div class="kpi-valeur">${fmtNombre(s.liste_attente)}</div></div>
      <div class="kpi neutre"><div class="kpi-label">Ajournés</div><div class="kpi-valeur">${fmtNombre(s.ajournes)}</div></div>`;
  }
  await chargerStats();
  const table = tableJeunes(document.getElementById('table-sel'), {
    phase: 'selection',
    statuts: ['inscrit', 'preselectionne', 'interviewe', 'admis', 'liste_attente', 'ajourne'],
  });
}

/* ========================= PHASE 2 — CAPACITATION ========================= */
async function vueCapacitation() {
  const vue = document.getElementById('vue');
  const filtre = creerFiltrePeriode(() => chargerStats());
  document.getElementById('topbar-actions').appendChild(filtre.el);

  vue.innerHTML = `<div class="vue"><div class="grille-kpi" id="kpi-cap"></div><div id="table-cap"></div></div>`;

  async function chargerStats() {
    const s = await API.get('/stats/capacitation?_' + filtre.query());
    document.getElementById('kpi-cap').innerHTML = `
      <div class="kpi orange"><div class="kpi-label">Formations démarrées</div><div class="kpi-valeur">${fmtNombre(s.demarres)}</div><div class="kpi-detail">7 modules de formation</div></div>
      <div class="kpi neutre"><div class="kpi-label">Abandons</div><div class="kpi-valeur">${fmtNombre(s.abandons)}</div><div class="kpi-detail">Taux d'abandon : ${s.taux_abandon}%</div></div>
      <div class="kpi"><div class="kpi-label">Maintien en formation</div><div class="kpi-valeur">${s.taux_maintien}%</div></div>
      <div class="kpi"><div class="kpi-label">Tests réussis</div><div class="kpi-valeur">${fmtNombre(s.test_reussis)}</div><div class="kpi-detail">Taux de réussite : ${s.taux_reussite}%</div></div>
      <div class="kpi neutre"><div class="kpi-label">Tests échoués</div><div class="kpi-valeur">${fmtNombre(s.test_echoues)}</div><div class="kpi-detail">Taux d'échec : ${s.taux_echec}%</div></div>`;
  }
  await chargerStats();
  tableJeunes(document.getElementById('table-cap'), {
    phase: 'capacitation',
    statuts: ['en_formation', 'abandon_capacitation', 'test_reussi', 'test_echoue'],
  });
}

/* -------------------------- Tableau des GIE ------------------------------ */
function tableGies(conteneur, options = {}) {
  let page = 1;
  const etat = { q: '', statut: '', secteur: '', localite: '' };

  conteneur.innerHTML = `
    <div class="filtres">
      <input class="filtre filtre-recherche" placeholder="Rechercher un GIE (nom, code, projet)…" data-f="q">
      <select class="filtre" data-f="statut">
        <option value="">Tous les statuts</option>
        ${options.statuts.map((s) => `<option value="${s}">${STATUTS[s][0]}</option>`).join('')}
      </select>
      <input class="filtre" placeholder="Secteur…" data-f="secteur" style="min-width:120px">
      <input class="filtre" placeholder="Localité…" data-f="localite" style="min-width:120px">
    </div>
    <div class="table-scroll"><table>
      <thead><tr><th>GIE</th><th>Secteur</th><th>Localité</th><th>Membres</th><th>Constitution</th>${options.colonnesAccel ? '<th>Banque</th><th>Financement</th>' : ''}<th>Statut</th></tr></thead>
      <tbody></tbody>
    </table></div>
    <div class="pagination"></div>`;

  const tbody = conteneur.querySelector('tbody');
  const pagination = conteneur.querySelector('.pagination');
  const nbCols = options.colonnesAccel ? 8 : 6;

  async function charger() {
    const p = new URLSearchParams({ page, limit: 15, phase: options.phase || '' });
    Object.entries(etat).forEach(([k, v]) => v && p.set(k, v));
    const r = await API.get('/gies?' + p);
    tbody.innerHTML = r.data.length ? r.data.map((g) => `
      <tr class="ligne-clic" data-id="${g.id}">
        <td><div class="cellule-nom">${esc(g.nom)}</div><div class="cellule-code">${esc(g.code)}</div></td>
        <td>${esc(g.secteur)}${g.agro_pastoral ? ` <span class="badge b-vert" title="Suivi ANADER">ANADER</span>` : ''}</td>
        <td>${esc(g.localite)}</td>
        <td>${g.nb_membres} <span class="cellule-code">(${g.nb_femmes} F)</span></td>
        <td>${fmtDate(g.date_constitution)}</td>
        ${options.colonnesAccel ? `
          <td>${g.banque ? BANQUES[g.banque] : '—'}</td>
          <td>${g.montant_financement ? `<b>${fmtFCFA(g.montant_financement)}</b><div class="cellule-code">${fmtDate(g.date_financement)}</div>` : '—'}</td>` : ''}
        <td>${badge(g.statut)}</td>
      </tr>`).join('')
      : `<tr><td colspan="${nbCols}"><div class="vide"><b>Aucun GIE trouvé</b>Ajustez vos filtres ou constituez un nouveau GIE.</div></td></tr>`;
    tbody.querySelectorAll('[data-id]').forEach((tr) =>
      tr.addEventListener('click', () => ouvrirFicheGie(Number(tr.dataset.id), charger)));
    rendrePagination(pagination, r, (nv) => { page = nv; charger(); });
  }

  let minuteur;
  conteneur.querySelectorAll('[data-f]').forEach((f) => f.addEventListener('input', () => {
    etat[f.dataset.f] = f.value;
    page = 1;
    clearTimeout(minuteur);
    minuteur = setTimeout(charger, f.tagName === 'SELECT' ? 0 : 300);
  }));

  charger();
  return { recharger: charger };
}

/* ----------------------- Formulaire : constitution GIE ------------------- */
async function formulaireGie(apres) {
  // Jeunes éligibles : test réussi, non rattachés
  const eligibles = await API.get('/jeunes?statut=test_reussi&limit=100');
  const disponibles = eligibles.data.filter((j) => !j.gie_id);

  const voile = ouvrirModale(`
    <h2 class="modale-titre">Constituer un GIE</h2>
    <p class="modale-sous">Regroupement de jeunes ayant réussi le test d'évaluation autour d'un projet commun.</p>
    <form id="f-gie">
      <div class="grille-2">
        <div class="champ"><label>Nom du GIE *</label><input name="nom" required></div>
        <div class="champ"><label>Secteur d'activité *</label><input name="secteur" required list="secteurs">
          <datalist id="secteurs"><option>Agro-pastoral</option><option>Numérique</option><option>Commerce</option><option>Artisanat</option><option>Transformation agroalimentaire</option><option>Services</option><option>Mode et textile</option><option>Énergie verte</option></datalist></div>
        <div class="champ"><label>Localité *</label><input name="localite" required></div>
        <div class="champ"><label>Date de constitution *</label><input type="date" name="date_constitution" required value="${new Date().toISOString().slice(0, 10)}"></div>
      </div>
      <div class="champ"><label>Projet développé</label><input name="projet" placeholder="Ex : unité de production avicole"></div>
      <div class="champ" style="flex-direction:row;align-items:center;gap:9px">
        <input type="checkbox" name="agro_pastoral" id="c-agro" style="width:16px;height:16px">
        <label for="c-agro" style="margin:0">Projet à vocation agro-pastorale (suivi ANADER)</label>
      </div>
      <div class="champ" id="champ-anader" style="display:none"><label>Domaine agro-pastoral</label><input name="anader_domaine" placeholder="Ex : aviculture, maraîchage…"></div>
      <div class="champ">
        <label>Membres du GIE (${disponibles.length} jeune${disponibles.length > 1 ? 's' : ''} éligible${disponibles.length > 1 ? 's' : ''})</label>
        <div style="max-height:180px;overflow-y:auto;border:1px solid var(--ligne);border-radius:10px;padding:6px 10px">
          ${disponibles.length ? disponibles.map((j) => `
            <label style="display:flex;align-items:center;gap:9px;padding:5px 0;font-weight:400;font-size:13px;cursor:pointer">
              <input type="checkbox" name="membres" value="${j.id}" style="width:15px;height:15px">
              ${esc(j.nom)} ${esc(j.prenoms)} <span class="cellule-code">${esc(j.code)} · ${esc(j.commune)}</span>
            </label>`).join('')
          : '<p style="color:var(--encre-3);font-size:13px;padding:8px 0">Aucun jeune éligible pour le moment (test réussi et sans GIE).</p>'}
        </div>
      </div>
      <div class="modale-pied">
        <button type="button" class="btn btn-neutre" data-fermer>Annuler</button>
        <button type="submit" class="btn btn-primaire">Constituer le GIE</button>
      </div>
    </form>`, { large: true });

  voile.querySelector('[data-fermer]').addEventListener('click', () => voile.remove());
  voile.querySelector('#c-agro').addEventListener('change', (e) => {
    voile.querySelector('#champ-anader').style.display = e.target.checked ? '' : 'none';
  });
  voile.querySelector('#f-gie').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const r = await API.post('/gies', {
        nom: fd.get('nom'), secteur: fd.get('secteur'), localite: fd.get('localite'),
        date_constitution: fd.get('date_constitution'), projet: fd.get('projet'),
        agro_pastoral: fd.get('agro_pastoral') === 'on',
        anader_domaine: fd.get('anader_domaine'),
        membres: fd.getAll('membres').map(Number),
      });
      toast(`GIE ${r.code} constitué.`);
      voile.remove();
      apres?.();
    } catch (err) { toast(err.message, 'erreur'); }
  });
}

/* ========================== PHASE 3 — INCUBATION ========================== */
async function vueIncubation() {
  const vue = document.getElementById('vue');
  const actions = document.getElementById('topbar-actions');
  detruireChartsPhase();
  const filtre = creerFiltrePeriode(() => chargerStats());
  actions.appendChild(filtre.el);
  if (peut('gies_ecriture')) {
    const btn = Object.assign(document.createElement('button'), { className: 'btn btn-primaire', textContent: '+ Constituer un GIE' });
    btn.addEventListener('click', () => formulaireGie(() => { chargerStats(); table.recharger(); }));
    actions.appendChild(btn);
  }

  vue.innerHTML = `<div class="vue">
    <div class="grille-kpi" id="kpi-inc"></div>
    <div class="grille-dash">
      <div class="carte"><div class="carte-titre">GIE par secteur d'activité</div><div class="canvas-conteneur"><canvas id="chart-secteurs"></canvas></div></div>
      <div class="carte">
        <div class="carte-titre">Formation pratique ANADER</div>
        <p style="font-size:12.5px;color:var(--encre-2);margin-bottom:14px">GIE à vocation agro-pastorale suivis par le partenaire ANADER.</p>
        <div id="anader-detail"></div>
      </div>
    </div>
    <div id="table-inc"></div>
  </div>`;

  async function chargerStats() {
    const s = await API.get('/stats/incubation?_' + filtre.query());
    document.getElementById('kpi-inc').innerHTML = `
      <div class="kpi orange"><div class="kpi-label">GIE créés</div><div class="kpi-valeur">${fmtNombre(s.crees)}</div><div class="kpi-detail">${s.genre.F} femmes · ${s.genre.M} hommes membres</div></div>
      <div class="kpi neutre"><div class="kpi-label">Devant le comité</div><div class="kpi-valeur">${fmtNombre(s.devant_comite)}</div></div>
      <div class="kpi"><div class="kpi-label">Certifiés</div><div class="kpi-valeur">${fmtNombre(s.certifies)}</div><div class="kpi-detail">Taux de certification : ${s.taux_certification}%</div></div>
      <div class="kpi neutre"><div class="kpi-label">Non certifiés</div><div class="kpi-valeur">${fmtNombre(s.non_certifies)}</div></div>
      <div class="kpi neutre"><div class="kpi-label">Abandons</div><div class="kpi-valeur">${fmtNombre(s.abandons)}</div></div>`;

    document.getElementById('anader-detail').innerHTML = `
      <div class="etapes" style="grid-template-columns:repeat(3,1fr);margin-bottom:0">
        <div class="etape"><b>${s.anader.en_attente}</b><span>En attente</span></div>
        <div class="etape"><b>${s.anader.en_formation}</b><span>En formation</span></div>
        <div class="etape"><b style="color:var(--vert-vif)">${s.anader.formes}</b><span>Formés</span></div>
      </div>`;

    detruireChartsPhase();
    chartsPhase.push(new Chart(document.getElementById('chart-secteurs'), {
      type: 'bar',
      data: {
        labels: s.secteurs.map((x) => x.secteur),
        datasets: [{ data: s.secteurs.map((x) => x.n), backgroundColor: THEME_CHART.vertVif, borderRadius: 6, maxBarThickness: 34 }],
      },
      options: {
        indexAxis: 'y', maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: THEME_CHART.ligne } }, y: { grid: { display: false } } },
      },
    }));
  }
  await chargerStats();
  const table = tableGies(document.getElementById('table-inc'), {
    phase: 'incubation',
    statuts: ['en_incubation', 'devant_comite', 'certifie', 'non_certifie', 'abandon'],
  });
}

/* ========================= PHASE 4 — ACCÉLÉRATION ========================= */
async function vueAcceleration() {
  const vue = document.getElementById('vue');
  const filtre = creerFiltrePeriode(() => chargerStats());
  document.getElementById('topbar-actions').appendChild(filtre.el);

  vue.innerHTML = `<div class="vue">
    <div class="etapes" id="etapes-accel"></div>
    <div class="grille-kpi" id="kpi-accel"></div>
    <div id="table-accel"></div>
  </div>`;

  async function chargerStats() {
    const s = await API.get('/stats/acceleration?_' + filtre.query());
    document.getElementById('etapes-accel').innerHTML = [
      ['Comptes ouverts', s.comptes_ouverts], ['Comptes débloqués', s.comptes_debloques],
      ['Formalisés', s.formalises], ['Fiches AEJ reçues', s.fiches_recues],
      ['Financés', s.finances],
    ].map(([l, v], i) => `<div class="etape"><b${i === 4 ? ' style="color:var(--orange)"' : ''}>${fmtNombre(v)}</b><span>${l}</span></div>`).join('');

    document.getElementById('kpi-accel').innerHTML = `
      <div class="kpi"><div class="kpi-label">Coris Meso Finance</div><div class="kpi-valeur">${fmtNombre(s.banques.coris)}</div><div class="kpi-detail">comptes GIE</div></div>
      <div class="kpi"><div class="kpi-label">AFG Bank</div><div class="kpi-valeur">${fmtNombre(s.banques.afg)}</div><div class="kpi-detail">comptes GIE</div></div>
      <div class="kpi orange"><div class="kpi-label">GIE financés</div><div class="kpi-valeur">${fmtNombre(s.financement.nb)}</div></div>
      <div class="kpi orange"><div class="kpi-label">Montant décaissé</div><div class="kpi-valeur" style="font-size:22px">${fmtFCFA(s.financement.montant)}</div><div class="kpi-detail">guichet AEJ</div></div>`;
  }
  await chargerStats();
  tableGies(document.getElementById('table-accel'), {
    phase: 'acceleration',
    colonnesAccel: true,
    statuts: ['certifie', 'compte_ouvert', 'compte_debloque', 'formalise', 'fiche_recue', 'finance'],
  });
}
