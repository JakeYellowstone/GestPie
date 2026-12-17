/* GestPie — fiches détaillées : bénéficiaire et GIE (navigation jeune ↔ GIE). */
'use strict';

const TRANSITIONS_J = {
  inscrit: ['preselectionne', 'ajourne'],
  preselectionne: ['interviewe', 'ajourne'],
  interviewe: ['admis', 'liste_attente', 'ajourne'],
  admis: ['en_formation'],
  liste_attente: ['admis', 'ajourne'],
  en_formation: ['abandon_capacitation', 'test_reussi', 'test_echoue'],
  test_echoue: ['en_formation'],
};
const TRANSITIONS_G = {
  en_incubation: ['devant_comite', 'abandon'],
  devant_comite: ['certifie', 'non_certifie'],
  certifie: ['compte_ouvert'],
  non_certifie: ['devant_comite'],
  compte_ouvert: ['compte_debloque'],
  compte_debloque: ['formalise'],
  formalise: ['fiche_recue'],
  fiche_recue: ['finance'],
};

const ligneInfo = (label, valeur) =>
  `<div style="display:flex;justify-content:space-between;gap:14px;padding:7px 0;border-bottom:1px solid var(--ligne);font-size:13px">
     <span style="color:var(--encre-2)">${label}</span><b style="text-align:right">${valeur}</b></div>`;

const chrono = (historique) => historique.length
  ? `<div class="chrono">${historique.map((h) => `
      <div class="chrono-item">
        <div>${h.ancien_statut ? badge(h.ancien_statut) + ' → ' : ''}${badge(h.nouveau_statut)}</div>
        <div class="chrono-date">${fmtDateH(h.date_changement)}${h.auteur ? ' · ' + esc(h.auteur) : ''}${h.commentaire ? ' — ' + esc(h.commentaire) : ''}</div>
      </div>`).join('')}</div>`
  : '<p class="vide">Aucun changement de statut enregistré.</p>';

/* ------------------------- Fiche bénéficiaire ---------------------------- */
async function ouvrirFicheJeune(id, apres) {
  const j = await API.get('/jeunes/' + id);
  const cibles = TRANSITIONS_J[j.statut] || [];
  const voile = ouvrirModale(`
    <p class="cellule-code">${esc(j.code)}</p>
    <h2 class="modale-titre">${esc(j.nom)} ${esc(j.prenoms)}</h2>
    <p class="modale-sous">${badge(j.statut)}</p>
    <div class="grille-2">
      <div>
        ${ligneInfo('Sexe', j.sexe === 'F' ? 'Femme' : 'Homme')}
        ${ligneInfo('Téléphone', esc(j.telephone))}
        ${ligneInfo('Commune', esc(j.commune))}
        ${ligneInfo('Candidature', fmtDate(j.date_candidature))}
        ${j.score_test != null ? ligneInfo('Note au test', Number(j.score_test).toFixed(1) + ' / 100') : ''}
        ${j.gie_id ? ligneInfo('GIE', peut('gies_lecture')
          ? `<a href="javascript:void(0)" data-gie="${j.gie_id}">${esc(j.gie_code)} — ${esc(j.gie_nom)}</a>`
          : `${esc(j.gie_code)} — ${esc(j.gie_nom)}`) : ''}
      </div>
      <div>
        <p style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--encre-3);margin-bottom:10px">Historique du parcours</p>
        ${chrono(j.historique)}
      </div>
    </div>
    ${peut('jeunes_ecriture') && cibles.length ? `
      <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--ligne)">
        <p style="font-size:12.5px;font-weight:600;color:var(--encre-2);margin-bottom:10px">Faire évoluer le statut :</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${cibles.map((s) => `<button class="btn ${['ajourne','abandon_capacitation','test_echoue'].includes(s) ? 'btn-danger' : 'btn-vert'} btn-mini" data-statut="${s}">${STATUTS[s][0]}</button>`).join('')}
        </div>
      </div>` : ''}
    <div class="modale-pied"><button class="btn btn-neutre" data-fermer>Fermer</button></div>
  `, { large: true });

  voile.querySelector('[data-fermer]').addEventListener('click', () => voile.remove());
  voile.querySelector('[data-gie]')?.addEventListener('click', (e) => {
    voile.remove(); ouvrirFicheGie(Number(e.target.dataset.gie), apres);
  });
  voile.querySelectorAll('[data-statut]').forEach((b) => b.addEventListener('click', async () => {
    const statut = b.dataset.statut;
    const body = { statut };
    if (['test_reussi', 'test_echoue'].includes(statut)) {
      const note = prompt('Note obtenue au test (sur 100) :');
      if (note === null) return;
      if (!/^\d{1,3}([.,]\d+)?$/.test(note.trim())) return toast('Note invalide.', 'erreur');
      body.score_test = Number(note.replace(',', '.'));
    }
    try {
      await API.patch(`/jeunes/${id}/statut`, body);
      toast(`Statut mis à jour : ${STATUTS[statut][0]}.`);
      voile.remove();
      apres?.();
    } catch (err) { toast(err.message, 'erreur'); }
  }));
}

/* ------------------------------ Fiche GIE -------------------------------- */
async function ouvrirFicheGie(id, apres) {
  const g = await API.get('/gies/' + id);
  const cibles = TRANSITIONS_G[g.statut] || [];
  const voile = ouvrirModale(`
    <p class="cellule-code">${esc(g.code)}</p>
    <h2 class="modale-titre">${esc(g.nom)}</h2>
    <p class="modale-sous">${badge(g.statut)} &nbsp; <span class="badge b-neutre">${esc(g.secteur)}</span></p>
    <div class="grille-2">
      <div>
        ${ligneInfo('Localité', esc(g.localite))}
        ${ligneInfo('Constitution', fmtDate(g.date_constitution))}
        ${g.projet ? ligneInfo('Projet', esc(g.projet)) : ''}
        ${g.agro_pastoral ? ligneInfo('ANADER', `${ANADER_LIB[g.anader_statut]}${g.anader_domaine ? ' · ' + esc(g.anader_domaine) : ''}`) : ''}
        ${g.banque ? ligneInfo('Banque', BANQUES[g.banque]) : ''}
        ${g.date_ouverture_compte ? ligneInfo('Compte ouvert le', fmtDate(g.date_ouverture_compte)) : ''}
        ${g.date_deblocage ? ligneInfo('Compte débloqué le', fmtDate(g.date_deblocage)) : ''}
        ${g.date_formalisation ? ligneInfo('Formalisé le', fmtDate(g.date_formalisation)) : ''}
        ${g.date_fiche ? ligneInfo('Fiche AEJ reçue le', fmtDate(g.date_fiche)) : ''}
        ${g.montant_financement ? ligneInfo('Financement', `${fmtFCFA(g.montant_financement)} · ${fmtDate(g.date_financement)}`) : ''}
        <p style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--encre-3);margin:16px 0 8px">Membres (${g.membres.length})</p>
        ${g.membres.map((m) => `
          <div style="display:flex;align-items:center;gap:8px;padding:5px 0;font-size:13px">
            ${peut('jeunes_lecture')
              ? `<a href="javascript:void(0)" data-jeune="${m.id}" style="font-weight:600">${esc(m.nom)} ${esc(m.prenoms)}</a>`
              : `<span style="font-weight:600">${esc(m.nom)} ${esc(m.prenoms)}</span>`}
            <span class="cellule-code">${m.sexe}</span>
            <span style="margin-left:auto;color:var(--encre-3);font-size:12px">${esc(m.commune)}</span>
          </div>`).join('') || '<p style="color:var(--encre-3);font-size:13px">Aucun membre rattaché.</p>'}
      </div>
      <div>
        <p style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--encre-3);margin-bottom:10px">Historique du GIE</p>
        ${chrono(g.historique)}
      </div>
    </div>
    ${peut('gies_ecriture') && cibles.length ? `
      <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--ligne)">
        <p style="font-size:12.5px;font-weight:600;color:var(--encre-2);margin-bottom:10px">Faire évoluer le statut :</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${cibles.map((s) => `<button class="btn ${['abandon','non_certifie'].includes(s) ? 'btn-danger' : 'btn-vert'} btn-mini" data-statut="${s}">${STATUTS[s][0]}</button>`).join('')}
        </div>
      </div>` : ''}
    <div class="modale-pied"><button class="btn btn-neutre" data-fermer>Fermer</button></div>
  `, { large: true });

  voile.querySelector('[data-fermer]').addEventListener('click', () => voile.remove());
  voile.querySelectorAll('[data-jeune]').forEach((a) => a.addEventListener('click', () => {
    voile.remove(); ouvrirFicheJeune(Number(a.dataset.jeune), apres);
  }));
  voile.querySelectorAll('[data-statut]').forEach((b) => b.addEventListener('click', async () => {
    const statut = b.dataset.statut;
    const body = { statut };
    if (statut === 'compte_ouvert' && !g.banque) {
      const choix = prompt('Banque partenaire — tapez 1 pour Coris Meso Finance, 2 pour AFG Bank :');
      if (choix === null) return;
      body.banque = choix.trim() === '2' ? 'afg' : 'coris';
    }
    if (statut === 'finance') {
      const montant = prompt('Montant du financement accordé (FCFA) :');
      if (montant === null) return;
      const m = Number(montant.replace(/[\s.]/g, ''));
      if (!m || m <= 0) return toast('Montant invalide.', 'erreur');
      body.montant_financement = m;
    }
    try {
      await API.patch(`/gies/${id}/statut`, body);
      toast(`Statut du GIE mis à jour : ${STATUTS[statut][0]}.`);
      voile.remove();
      apres?.();
    } catch (err) { toast(err.message, 'erreur'); }
  }));
}
