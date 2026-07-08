/* GestPie — vues Recherche (module 6.8) et Rapports (module 6.7). */
'use strict';

/* ============================== RECHERCHE ================================= */
async function vueRecherche() {
  const vue = document.getElementById('vue');
  vue.innerHTML = `<div class="vue">
    <div class="carte" style="margin-bottom:18px">
      <input class="filtre" id="champ-recherche" style="width:100%;font-size:15px;padding:12px 16px"
        placeholder="Nom d'un bénéficiaire, GIE, secteur, commune ou localité… (2 caractères min.)" autofocus>
    </div>
    <div id="resultats"><div class="vide"><b>Recherche multicritère</b>Tapez pour retrouver instantanément un jeune ou un GIE.</div></div>
  </div>`;

  const champ = vue.querySelector('#champ-recherche');
  const zone = vue.querySelector('#resultats');
  let minuteur;

  champ.addEventListener('input', () => {
    clearTimeout(minuteur);
    const q = champ.value.trim();
    if (q.length < 2) {
      zone.innerHTML = '<div class="vide"><b>Recherche multicritère</b>Tapez pour retrouver instantanément un jeune ou un GIE.</div>';
      return;
    }
    minuteur = setTimeout(async () => {
      zone.innerHTML = '<div class="chargeur"><i></i></div>';
      const r = await API.get('/recherche?q=' + encodeURIComponent(q));
      if (!r.jeunes.length && !r.gies.length) {
        zone.innerHTML = `<div class="vide"><b>Aucun résultat pour « ${esc(q)} »</b>Essayez un autre nom, un code ou une localité.</div>`;
        return;
      }
      zone.innerHTML = `
        ${r.jeunes.length ? `<div class="resultats-groupe">
          <h3>Bénéficiaires (${r.jeunes.length})</h3>
          <div class="table-scroll"><table>
            <thead><tr><th>Bénéficiaire</th><th>Sexe</th><th>Téléphone</th><th>Commune</th><th>GIE</th><th>Statut</th></tr></thead>
            <tbody>${r.jeunes.map((j) => `
              <tr class="ligne-clic" data-jeune="${j.id}">
                <td><div class="cellule-nom">${esc(j.nom)} ${esc(j.prenoms)}</div><div class="cellule-code">${esc(j.code)}</div></td>
                <td>${j.sexe === 'F' ? 'Femme' : 'Homme'}</td><td>${esc(j.telephone)}</td>
                <td>${esc(j.commune)}</td><td>${esc(j.gie_nom || '—')}</td><td>${badge(j.statut)}</td>
              </tr>`).join('')}</tbody>
          </table></div></div>` : ''}
        ${r.gies.length ? `<div class="resultats-groupe">
          <h3>GIE (${r.gies.length})</h3>
          <div class="table-scroll"><table>
            <thead><tr><th>GIE</th><th>Secteur</th><th>Localité</th><th>Membres</th><th>Statut</th></tr></thead>
            <tbody>${r.gies.map((g) => `
              <tr class="ligne-clic" data-gie="${g.id}">
                <td><div class="cellule-nom">${esc(g.nom)}</div><div class="cellule-code">${esc(g.code)}</div></td>
                <td>${esc(g.secteur)}</td><td>${esc(g.localite)}</td>
                <td>${g.nb_membres}</td><td>${badge(g.statut)}</td>
              </tr>`).join('')}</tbody>
          </table></div></div>` : ''}`;
      zone.querySelectorAll('[data-jeune]').forEach((tr) =>
        tr.addEventListener('click', () => ouvrirFicheJeune(Number(tr.dataset.jeune))));
      zone.querySelectorAll('[data-gie]').forEach((tr) =>
        tr.addEventListener('click', () => ouvrirFicheGie(Number(tr.dataset.gie))));
    }, 280);
  });
}

/* ============================== RAPPORTS ================================== */
async function vueRapports() {
  const vue = document.getElementById('vue');
  const filtre = creerFiltrePeriode(() => chargerApercu());
  document.getElementById('topbar-actions').appendChild(filtre.el);

  vue.innerHTML = `<div class="vue">
    <div class="grille-dash" style="grid-template-columns:1fr 1fr">
      <div class="carte" style="border-top:4px solid var(--rouge)">
        <div class="carte-titre">Rapport PDF</div>
        <p style="font-size:13px;color:var(--encre-2);margin-bottom:16px">
          Document de synthèse prêt à transmettre à l'UGP ou à l'AEJ : indicateurs de pilotage complets et liste des GIE financés, sur la période sélectionnée.</p>
        <button class="btn btn-primaire" id="btn-pdf">Télécharger le rapport PDF</button>
      </div>
      <div class="carte" style="border-top:4px solid var(--vert-vif)">
        <div class="carte-titre">Rapport Excel</div>
        <p style="font-size:13px;color:var(--encre-2);margin-bottom:16px">
          Classeur en 3 feuilles : indicateurs, liste détaillée des bénéficiaires et liste des GIE. Idéal pour vos propres analyses et croisements.</p>
        <button class="btn btn-vert" id="btn-excel">Télécharger le rapport Excel</button>
      </div>
    </div>
    <div class="carte">
      <div class="carte-titre">Aperçu des indicateurs sur la période</div>
      <div id="apercu-indicateurs"><div class="chargeur"><i></i></div></div>
    </div>
  </div>`;

  const telechargement = async (btn, url, nom) => {
    const texte = btn.textContent;
    btn.disabled = true; btn.textContent = 'Génération en cours…';
    try {
      await API.telecharger(url + '?_' + filtre.query(), nom);
      toast('Rapport téléchargé.');
    } catch (e) { toast(e.message, 'erreur'); }
    finally { btn.disabled = false; btn.textContent = texte; }
  };
  const jour = new Date().toISOString().slice(0, 10);
  vue.querySelector('#btn-pdf').addEventListener('click', (e) =>
    telechargement(e.target, '/rapports/pdf', `GestPie_Rapport_${jour}.pdf`));
  vue.querySelector('#btn-excel').addEventListener('click', (e) =>
    telechargement(e.target, '/rapports/excel', `GestPie_Rapport_${jour}.xlsx`));

  async function chargerApercu() {
    const zone = vue.querySelector('#apercu-indicateurs');
    zone.innerHTML = '<div class="chargeur"><i></i></div>';
    const [sel, cap, inc, acc] = await Promise.all([
      API.get('/stats/selection?_' + filtre.query()),
      API.get('/stats/capacitation?_' + filtre.query()),
      API.get('/stats/incubation?_' + filtre.query()),
      API.get('/stats/acceleration?_' + filtre.query()),
    ]);
    const ligne = (l, v) => `<tr><td>${l}</td><td style="text-align:right"><b>${v}</b></td></tr>`;
    zone.innerHTML = `<div class="table-scroll" style="box-shadow:none;border:none"><table>
      <tbody>
        ${ligne('Candidatures reçues', fmtNombre(sel.candidatures) + ` (${sel.genre.F || 0} F / ${sel.genre.M || 0} H)`)}
        ${ligne('Taux de participation aux entretiens', sel.taux_participation_entretien + ' %')}
        ${ligne('Taux de sélection', sel.taux_selection + ' %')}
        ${ligne('Taux d\'abandon en capacitation', cap.taux_abandon + ' %')}
        ${ligne('Taux de réussite au test d\'évaluation', cap.taux_reussite + ' %')}
        ${ligne('GIE créés / certifiés', fmtNombre(inc.crees) + ' / ' + fmtNombre(inc.certifies))}
        ${ligne('Taux de certification des GIE', inc.taux_certification + ' %')}
        ${ligne('Comptes bancaires ouverts', fmtNombre(acc.comptes_ouverts))}
        ${ligne('Entreprises formalisées', fmtNombre(acc.formalises))}
        ${ligne('GIE financés / montant décaissé', fmtNombre(acc.financement.nb) + ' — ' + fmtFCFA(acc.financement.montant))}
      </tbody>
    </table></div>`;
  }
  await chargerApercu();
}
