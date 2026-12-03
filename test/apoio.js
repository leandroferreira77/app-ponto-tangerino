// Requer um MariaDB/MySQL descartável em TEST_DATABASE_URL. Nunca aponte para produção: as tabelas são apagadas.
const bcrypt = require('bcryptjs');
const { criarPool, migrar } = require('../src/config/db');
const { criarApp } = require('../src/app');
const { criarCripto } = require('../src/services/cripto');

const URL_TESTE = process.env.TEST_DATABASE_URL || 'mysql://root:teste@127.0.0.1:3399/ponto_teste';
if (!/^\/.*teste/.test(new URL(URL_TESTE).pathname)) throw new Error('O banco de testes precisa ter "teste" no nome.');

const SENHA = 'senha-forte-1';
const config = {
  jwtSecret: 'x'.repeat(40), jwtExpiresIn: '1h', cookieSecure: false, frontendUrl: 'http://localhost', trustProxy: false, modo: 'simulacao',
};

async function ambiente(t, { limiteLogin = 1000 } = {}) {
  const pool = criarPool(URL_TESTE);
  for (const tb of ['marcacoes', 'configuracoes_tangerino', 'usuarios']) await pool.query(`DROP TABLE IF EXISTS ${tb}`);
  await migrar(pool);
  const cripto = criarCripto('b'.repeat(64));
  const relogio = { data: '2026-12-10', hora: '10:00' };
  const app = criarApp({ pool, cripto, config: { ...config, limiteLogin }, relogio: () => relogio });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  t.after(async () => { srv.closeAllConnections(); srv.close(); await pool.end(); });
  const base = `http://127.0.0.1:${srv.address().port}`;

  async function usuario(email, perfil = 'USUARIO') {
    const [r] = await pool.execute('INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?,?,?,?)',
      [email.split('@')[0], email, await bcrypt.hash(SENHA, 4), perfil]);
    return r.insertId;
  }
  function cliente(cookie = '') {
    const pedir = async (metodo, url, corpo, extra = {}) => {
      const r = await fetch(base + url, {
        method: metodo, redirect: 'manual',
        headers: { cookie, 'x-requested-with': 'app', ...(corpo ? { 'content-type': 'application/json' } : {}), ...extra },
        body: corpo && JSON.stringify(corpo),
      });
      const texto = await r.text();
      let json; try { json = JSON.parse(texto); } catch { /* html */ }
      return { status: r.status, json, texto, headers: r.headers };
    };
    return { get: (u) => pedir('GET', u), post: (u, c, e) => pedir('POST', u, c, e), put: (u, c) => pedir('PUT', u, c), del: (u) => pedir('DELETE', u) };
  }
  async function entrar(email, senha = SENHA) {
    const r = await cliente().post('/api/login', { email, senha });
    const c = (r.headers.getSetCookie()[0] || '').split(';')[0];
    return Object.assign(cliente(c), { login: r });
  }
  return { pool, cripto, relogio, usuario, cliente, entrar };
}

const CFG = { empregador: 'EMP1', pin: '4321', funcionarioId: '777', authorization: 'Basic abc', idAtividade: 6 };
const DIA = { ENTRADA: '08:00', ALMOCO: '12:00', VOLTA_ALMOCO: '13:00', SAIDA: '17:00' };
module.exports = { ambiente, SENHA, CFG, DIA };
