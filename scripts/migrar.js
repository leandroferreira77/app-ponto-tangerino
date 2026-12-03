const config = require('../src/config/env');
const { criarPool, migrar } = require('../src/config/db');

(async () => {
  const pool = criarPool(config.databaseUrl);
  try {
    await migrar(pool);
    console.log('Tabelas prontas.');
  } finally {
    await pool.end();
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
