const path = require('node:path');

try {
  process.loadEnvFile(path.join(__dirname, '..', '..', '.env'));
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}

const e = process.env;
for (const nome of ['DATABASE_URL', 'JWT_SECRET', 'ENCRYPTION_KEY']) {
  if (!e[nome]) throw new Error(`Variável ${nome} não definida no .env`);
}
const modo = e.TANGERINO_MODO || 'simulacao';
if (!['simulacao', 'real'].includes(modo)) throw new Error('TANGERINO_MODO deve ser "simulacao" ou "real".');

module.exports = {
  databaseUrl: e.DATABASE_URL,
  jwtSecret: e.JWT_SECRET,
  jwtExpiresIn: e.JWT_EXPIRES_IN || '7d',
  encryptionKey: e.ENCRYPTION_KEY,
  port: Number(e.PORT) || 3001,
  cookieSecure: e.COOKIE_SECURE === 'true',
  // Número de proxies à frente do app (ex.: 1 no Nginx). Sem valor, confia apenas em proxy local.
  trustProxy: e.TRUST_PROXY ? Number(e.TRUST_PROXY) : 'loopback',
  limiteLogin: 10,
  modo,
  schedulerAtivo: e.SCHEDULER_ATIVO !== 'false',
  tangerinoBaseUrl: e.TANGERINO_BASE_URL || 'https://app.tangerino.com.br/Tangerino',
};
