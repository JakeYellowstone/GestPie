/** Pool de connexions MySQL — partagé par toute l'application. */
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'gestpie',
  password: process.env.DB_PASSWORD || 'gestpie2026',
  database: process.env.DB_NAME || 'gestpie',
  waitForConnections: true,
  connectionLimit: 10,
  namedPlaceholders: true,
  dateStrings: true, // dates renvoyées telles quelles (YYYY-MM-DD), sans décalage de fuseau
});

module.exports = pool;
