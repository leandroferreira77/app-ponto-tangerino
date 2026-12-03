const config = require('./config/env');
const { criarPool, migrar } = require('./config/db');
const { criarCripto } = require('./services/cripto');
const { criarTangerino } = require('./services/tangerino');
const { criarScheduler } = require('./services/scheduler');
const { criarApp } = require('./app');

async function main() {
  const pool = criarPool(config.databaseUrl);
  await migrar(pool);
  const cripto = criarCripto(config.encryptionKey);
  const tangerino = criarTangerino({ baseUrl: config.tangerinoBaseUrl, modo: config.modo });
  const scheduler = criarScheduler({ pool, cripto, tangerino });

  const servidor = criarApp({ pool, cripto, config }).listen(config.port, (erro) => {
    if (erro) { console.error(erro.message); process.exit(1); }
    console.log(`Ponto em http://localhost:${config.port} | modo: ${config.modo} | scheduler: ${config.schedulerAtivo ? 'ativo' : 'desligado'}`);
  });
  if (config.schedulerAtivo) scheduler.iniciar();

  const encerrar = async () => {
    servidor.close();
    servidor.closeIdleConnections();
    await scheduler.parar(); // conclui envios em andamento
    await pool.end();
    process.exit(0);
  };
  process.once('SIGTERM', encerrar);
  process.once('SIGINT', encerrar);
}

main().catch((e) => {
  console.error(`Falha ao iniciar: ${e.message}`);
  process.exit(1);
});
