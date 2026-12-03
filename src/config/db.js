const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

function criarPool(url) {
  return mysql.createPool({
    uri: url, connectionLimit: 8, maxIdle: 4, idleTimeout: 60_000, enableKeepAlive: true,
    dateStrings: true, charset: 'utf8mb4', connectTimeout: 20_000,
  });
}

async function migrar(pool) {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  for (const comando of sql.split(';').map((s) => s.trim()).filter(Boolean)) await pool.query(comando);
}

module.exports = { criarPool, migrar };
