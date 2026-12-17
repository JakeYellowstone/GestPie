/**
 * Migrations légères exécutées au démarrage (idempotentes).
 * Permettent de mettre à jour une base existante sans relancer le seed.
 */
const pool = require('./db');

const DDL_USER_PERMISSIONS = `
  CREATE TABLE IF NOT EXISTS user_permissions (
    user_id     INT UNSIGNED NOT NULL,
    permission  VARCHAR(40) NOT NULL,
    accorde     TINYINT(1) NOT NULL,   -- 1 = ajoutée au profil, 0 = retirée du profil
    PRIMARY KEY (user_id, permission),
    CONSTRAINT fk_perm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`;

async function migrer() {
  await pool.query(DDL_USER_PERMISSIONS);
}

module.exports = { migrer };
