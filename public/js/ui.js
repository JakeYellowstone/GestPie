/* GestPie — client API + composants d'interface réutilisables. */
'use strict';

/* ------------------------------ Client API ------------------------------ */
const API = {
  token: localStorage.getItem('gestpie_token') || null,
  user: JSON.parse(localStorage.getItem('gestpie_user') || 'null'),

  async req(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (this.token) headers.Authorization = 'Bearer ' + this.token;
    const res = await fetch('/api' + path, { ...options, headers });
    if (res.status === 401 && this.token) { this.deconnecter(); throw new Error('Session expirée. Veuillez vous reconnecter.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Une erreur est survenue.');
    return data;
  },
  get: (p) => API.req(p),
  post: (p, body) => API.req(p, { method: 'POST', body: JSON.stringify(body) }),
  put: (p, body) => API.req(p, { method: 'PUT', body: JSON.stringify(body) }),
  patch: (p, body) => API.req(p, { method: 'PATCH', body: JSON.stringify(body) }),

  connecter(token, user) {
    this.token = token; this.user = user;
    localStorage.setItem('gestpie_token', token);
    localStorage.setItem('gestpie_user', JSON.stringify(user));
  },
  deconnecter() {
    this.token = null; this.user = null;
    localStorage.removeItem('gestpie_token');
    localStorage.removeItem('gestpie_user');
    location.hash = '';
    location.reload();
  },
  /** Téléchargement authentifié (rapports PDF/Excel). */
  async telecharger(path, nomFichier) {
    const res = await fetch('/api' + path, { headers: { Authorization: 'Bearer ' + this.token } });
    if (!res.ok) throw new Error('Le rapport n\'a pas pu être généré.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: nomFichier });
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  },
};

/** L'utilisateur connecté dispose-t-il de la fonctionnalité ? (contrôle réel côté serveur) */
const peut = (code) => !!API.user?.permissions?.includes(code);

/* --------------------------- Libellés de statut -------------------------- */
const STATUTS = {
  // Jeunes
  inscrit: ['Inscrit', 'b-neutre'], preselectionne: ['Présélectionné', 'b-jaune'],
  interviewe: ['Interviewé', 'b-orange'], admis: ['Admis', 'b-vert'],
  liste_attente: ['Liste d\'attente', 'b-jaune'], ajourne: ['Ajourné', 'b-rouge'],
  en_formation: ['En formation', 'b-orange'], abandon_capacitation: ['Abandon', 'b-rouge'],
  test_reussi: ['Test réussi', 'b-vert'], test_echoue: ['Test échoué', 'b-rouge'],
  // GIE
  en_incubation: ['En incubation', 'b-orange'], devant_comite: ['Devant le comité', 'b-jaune'],
  certifie: ['Certifié', 'b-vert'], non_certifie: ['Non certifié', 'b-rouge'],
  abandon: ['Abandon', 'b-rouge'], compte_ouvert: ['Compte ouvert', 'b-orange'],
  compte_debloque: ['Compte débloqué', 'b-orange'], formalise: ['Formalisé', 'b-vert'],
  fiche_recue: ['Fiche reçue', 'b-jaune'], finance: ['Financé', 'b-vert'],
};
const badge = (s) => {
  const [libelle, cls] = STATUTS[s] || [s, 'b-neutre'];
  return `<span class="badge ${cls}">${libelle}</span>`;
};
const BANQUES = { coris: 'Coris Meso Finance', afg: 'AFG Bank' };
const ANADER_LIB = { non_concerne: 'Non concerné', en_attente: 'En attente', en_formation: 'En formation', forme: 'Formé' };

/* ------------------------------- Utilitaires ----------------------------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—');
const fmtDateH = (d) => (d ? new Date(d.replace(' ', 'T')).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const fmtNombre = (n) => new Intl.NumberFormat('fr-FR').format(Number(n || 0));
const fmtFCFA = (n) => fmtNombre(n) + ' FCFA';

/* Compteur animé */
function animerCompteur(el, cible, suffixe = '') {
  const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (reduit || cible < 2) { el.textContent = fmtNombre(cible) + suffixe; return; }
  const debut = performance.now(), duree = 800;
  const pas = (t) => {
    const p = Math.min(1, (t - debut) / duree);
    el.textContent = fmtNombre(Math.round(cible * (1 - Math.pow(1 - p, 3)))) + suffixe;
    if (p < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}

/* -------------------------------- Toasts --------------------------------- */
function toast(message, type = 'succes') {
  let zone = document.querySelector('.toasts');
  if (!zone) { zone = document.createElement('div'); zone.className = 'toasts'; document.body.appendChild(zone); }
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = message;
  zone.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 320); }, 3400);
}

/* -------------------------------- Modales -------------------------------- */
function ouvrirModale(html, { large = false } = {}) {
  const voile = document.createElement('div');
  voile.className = 'voile';
  voile.innerHTML = `<div class="modale ${large ? 'modale-large' : ''}" role="dialog" aria-modal="true">
    <div class="rail"></div><div class="modale-corps">${html}</div></div>`;
  voile.addEventListener('click', (e) => { if (e.target === voile) voile.remove(); });
  const echap = (e) => { if (e.key === 'Escape') { voile.remove(); document.removeEventListener('keydown', echap); } };
  document.addEventListener('keydown', echap);
  document.body.appendChild(voile);
  return voile;
}

/* --------------------------- Filtre de période ---------------------------
   Renvoie { el, get() } — presets : mois, trimestre, année, tout, ou dates libres. */
function creerFiltrePeriode(onChange) {
  const el = document.createElement('div');
  el.className = 'periode';
  el.innerHTML = `
    <button data-p="mois">Ce mois</button>
    <button data-p="trimestre">Trimestre</button>
    <button data-p="annee" class="actif">Année</button>
    <button data-p="tout">Tout</button>
    <input type="date" data-role="from" aria-label="Du">
    <input type="date" data-role="to" aria-label="Au">`;
  let etat = { preset: 'annee' };

  const bornes = () => {
    const now = new Date();
    const iso = (d) => d.toISOString().slice(0, 10);
    if (etat.preset === 'mois') return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
    if (etat.preset === 'trimestre') {
      const q = Math.floor(now.getMonth() / 3) * 3;
      return { from: iso(new Date(now.getFullYear(), q, 1)), to: iso(now) };
    }
    if (etat.preset === 'annee') return { from: now.getFullYear() + '-01-01', to: iso(now) };
    if (etat.preset === 'libre') return { from: etat.from || '', to: etat.to || '' };
    return { from: '', to: '' };
  };

  el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    etat = { preset: b.dataset.p };
    el.querySelectorAll('button').forEach((x) => x.classList.toggle('actif', x === b));
    el.querySelectorAll('input').forEach((i) => { i.value = ''; });
    onChange();
  }));
  el.querySelectorAll('input').forEach((i) => i.addEventListener('change', () => {
    etat = { preset: 'libre', from: el.querySelector('[data-role=from]').value, to: el.querySelector('[data-role=to]').value };
    el.querySelectorAll('button').forEach((x) => x.classList.remove('actif'));
    onChange();
  }));

  return {
    el,
    query() {
      const { from, to } = bornes();
      const p = new URLSearchParams();
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      const s = p.toString();
      return s ? '&' + s : '';
    },
  };
}

/* --------------------------- Pagination simple --------------------------- */
function rendrePagination(conteneur, { page, pages, total }, onPage) {
  conteneur.innerHTML = `
    <span>${fmtNombre(total)} résultat${total > 1 ? 's' : ''} · page ${page}/${Math.max(1, pages)}</span>
    <button class="btn btn-neutre btn-mini" data-nav="-1" ${page <= 1 ? 'disabled' : ''}>← Précédent</button>
    <button class="btn btn-neutre btn-mini" data-nav="1" ${page >= pages ? 'disabled' : ''}>Suivant →</button>`;
  conteneur.querySelectorAll('[data-nav]').forEach((b) =>
    b.addEventListener('click', () => onPage(page + Number(b.dataset.nav))));
}

/* Graphiques — thème commun Chart.js */
const THEME_CHART = {
  orange: '#F77F00', vert: '#0B6E4F', vertVif: '#009E60',
  gris: '#7C8B81', ligne: '#E3E9E4',
};
if (window.Chart?.defaults?.font) {
  Chart.defaults.font.family = "'Public Sans', system-ui, sans-serif";
  Chart.defaults.color = '#45564C';
  Chart.defaults.plugins.legend.labels.boxWidth = 12;
}
