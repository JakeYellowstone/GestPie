/* GestPie — Tableau de bord général (module 6.1 + KPI section 7). */
'use strict';

let chartsDash = [];

async function vueDashboard() {
  const vue = document.getElementById('vue');
  const actions = document.getElementById('topbar-actions');
  chartsDash.forEach((c) => c.destroy());
  chartsDash = [];

  const filtre = creerFiltrePeriode(() => charger());
  actions.appendChild(filtre.el);

  async function charger() {
    const d = await API.get('/stats/dashboard?_' + filtre.query());
    const ej = d.periode.evenements_jeunes;
    const eg = d.periode.evenements_gies;
    const MOIS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];

    const circ = 2 * Math.PI * 50;
    vue.innerHTML = `
    <div class="vue">
      <div class="objectif-carte">
        <div class="anneau">
          <svg width="118" height="118" viewBox="0 0 118 118">
            <circle class="anneau-fond" cx="59" cy="59" r="50" fill="none" stroke-width="10"/>
            <circle class="anneau-valeur" cx="59" cy="59" r="50" fill="none" stroke-width="10"
              stroke-dasharray="${circ}" stroke-dashoffset="${circ}"/>
          </svg>
          <div class="anneau-centre" id="obj-pct">0%</div>
        </div>
        <div class="objectif-infos">
          <h2>Objectif ${d.objectif.annee} — jeunes à former</h2>
          <p>Jeunes ayant validé le test d'évaluation, par rapport à l'objectif annuel fixé par le PIE.</p>
          <div class="objectif-chiffres">
            <div><b id="obj-atteint">0</b><span>Jeunes formés</span></div>
            <div><b>${fmtNombre(d.objectif.cible)}</b><span>Objectif</span></div>
            <div><b>${fmtNombre(Math.max(0, d.objectif.cible - d.objectif.atteint))}</b><span>Restant</span></div>
          </div>
        </div>
      </div>

      <div class="pipeline">
        ${[
          ['p1', '1', 'Sélection', ej.inscrit, 'candidatures reçues', '#/selection'],
          ['p2', '2', 'Capacitation', d.pipeline.en_capacitation, 'jeunes en formation', '#/capacitation'],
          ['p3', '3', 'Incubation', d.pipeline.gies_incubation, 'GIE en incubation', '#/incubation'],
          ['p4', '4', 'Accélération', d.pipeline.gies_acceleration, 'GIE en accélération', '#/acceleration'],
        ].map(([cls, num, nom, val, unite, lien], i, arr) => {
          const max = Math.max(...arr.map((x) => x[3]), 1);
          return `<div class="phase-carte ${cls}" data-lien="${lien}" role="link" tabindex="0">
            <div class="phase-num">PHASE ${num}</div>
            <div class="phase-nom">${nom}</div>
            <div class="phase-effectif compteur" data-val="${val}">0</div>
            <div class="phase-unite">${unite}</div>
            <div class="phase-jauge"><i style="width:0" data-largeur="${Math.round((val / max) * 100)}%"></i></div>
          </div>`;
        }).join('')}
      </div>

      <div class="grille-kpi">
        <div class="kpi orange"><div class="kpi-label">Candidatures</div><div class="kpi-valeur compteur" data-val="${ej.inscrit}">0</div><div class="kpi-detail">${d.genre.F || 0} femmes · ${d.genre.M || 0} hommes</div></div>
        <div class="kpi"><div class="kpi-label">Admis en capacitation</div><div class="kpi-valeur compteur" data-val="${ej.admis}">0</div><div class="kpi-detail">sur la période</div></div>
        <div class="kpi"><div class="kpi-label">Tests réussis</div><div class="kpi-valeur compteur" data-val="${ej.test_reussi}">0</div><div class="kpi-detail">${ej.test_echoue} échec${ej.test_echoue > 1 ? 's' : ''}</div></div>
        <div class="kpi orange"><div class="kpi-label">GIE créés</div><div class="kpi-valeur compteur" data-val="${eg.en_incubation}">0</div><div class="kpi-detail">${eg.certifie} certifiés</div></div>
        <div class="kpi"><div class="kpi-label">GIE financés</div><div class="kpi-valeur compteur" data-val="${d.financement.nb}">0</div><div class="kpi-detail">${fmtFCFA(d.financement.montant)}</div></div>
      </div>

      <div class="grille-dash">
        <div class="carte">
          <div class="carte-titre">Évolution des effectifs — ${d.objectif.annee}</div>
          <div class="canvas-conteneur"><canvas id="chart-evolution"></canvas></div>
        </div>
        <div class="carte">
          <div class="carte-titre">Candidatures par genre</div>
          <div class="canvas-conteneur"><canvas id="chart-genre"></canvas></div>
        </div>
      </div>
    </div>`;

    // Animations : compteurs, jauges, anneau
    vue.querySelectorAll('.compteur').forEach((el) => animerCompteur(el, Number(el.dataset.val)));
    requestAnimationFrame(() => {
      vue.querySelectorAll('[data-largeur]').forEach((i) => { i.style.width = i.dataset.largeur; });
      const anneau = vue.querySelector('.anneau-valeur');
      anneau.style.strokeDashoffset = circ * (1 - Math.min(1, d.objectif.taux / 100));
    });
    animerCompteur(vue.querySelector('#obj-atteint'), d.objectif.atteint);
    animerCompteur(vue.querySelector('#obj-pct'), Math.round(d.objectif.taux), '%');

    // Navigation par carte de phase
    vue.querySelectorAll('.phase-carte').forEach((c) => {
      const aller = () => { location.hash = c.dataset.lien; };
      c.addEventListener('click', aller);
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter') aller(); });
    });

    // Graphiques
    chartsDash.forEach((c) => c.destroy());
    chartsDash = [
      new Chart(vue.querySelector('#chart-evolution'), {
        type: 'line',
        data: {
          labels: d.evolution.map((e) => MOIS[Number(e.mois.slice(5)) - 1]),
          datasets: [
            { label: 'Candidatures', data: d.evolution.map((e) => Number(e.candidatures)), borderColor: THEME_CHART.orange, backgroundColor: 'rgba(247,127,0,.09)', fill: true, tension: .35, pointRadius: 3 },
            { label: 'Admissions', data: d.evolution.map((e) => Number(e.admissions)), borderColor: THEME_CHART.vertVif, tension: .35, pointRadius: 3 },
            { label: 'Tests réussis', data: d.evolution.map((e) => Number(e.formes)), borderColor: THEME_CHART.vert, borderDash: [5, 4], tension: .35, pointRadius: 3 },
          ],
        },
        options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, grid: { color: THEME_CHART.ligne } }, x: { grid: { display: false } } } },
      }),
      new Chart(vue.querySelector('#chart-genre'), {
        type: 'doughnut',
        data: {
          labels: ['Femmes', 'Hommes'],
          datasets: [{ data: [d.genre.F || 0, d.genre.M || 0], backgroundColor: [THEME_CHART.orange, THEME_CHART.vertVif], borderWidth: 0 }],
        },
        options: { maintainAspectRatio: false, cutout: '62%' },
      }),
    ];
  }

  await charger();
}
