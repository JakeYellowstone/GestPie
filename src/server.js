/**
 * GestPie — Serveur applicatif.
 * API REST sécurisée (JWT + rôles) + interface web servie statiquement.
 */
require('dotenv').config();
const path = require('path');
const express = require('express');
const { authRequired, permission } = require('./middleware/auth');
const { migrer } = require('./config/migrations');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// En-têtes de sécurité de base
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Interface web
app.use(express.static(path.join(__dirname, '..', 'public')));

// API
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', authRequired, permission('utilisateurs'), require('./routes/users'));
app.use('/api/jeunes', authRequired, permission('jeunes_lecture'), require('./routes/jeunes'));
app.use('/api/gies', authRequired, permission('gies_lecture'), require('./routes/gies'));
app.use('/api/stats', authRequired, require('./routes/stats'));
app.use('/api/rapports', authRequired, permission('rapports'), require('./routes/rapports'));
app.use('/api', authRequired, require('./routes/divers'));

// 404 API
app.use('/api', (req, res) => res.status(404).json({ error: 'Ressource introuvable.' }));

// Gestion centralisée des erreurs
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(`[${new Date().toISOString()}]`, err.message);
  res.status(500).json({ error: 'Une erreur interne est survenue. Réessayez ou contactez l\'administrateur.' });
});

const PORT = process.env.PORT || 3000;
migrer()
  .then(() => app.listen(PORT, () => console.log(`✔ GestPie démarré : http://localhost:${PORT}`)))
  .catch((e) => { console.error('✖ Migration de la base impossible :', e.message); process.exit(1); });
