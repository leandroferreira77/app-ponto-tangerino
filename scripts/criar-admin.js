// Cria um SUPER_ADMIN. Interativo, ou por ADMIN_NOME, ADMIN_EMAIL e ADMIN_SENHA.
const readline = require('node:readline');
const { Writable } = require('node:stream');
const config = require('../src/config/env');
const { criarPool, migrar } = require('../src/config/db');
const { validarUsuario, hash } = require('../src/services/usuarios');

function perguntar(texto, oculto = false) {
  return new Promise((ok) => {
    let mudo = false;
    const saida = new Writable({ write(c, e, cb) { if (!mudo) process.stdout.write(c); cb(); } });
    const rl = readline.createInterface({ input: process.stdin, output: saida, terminal: true });
    rl.question(texto, (r) => { rl.close(); if (oculto) process.stdout.write('\n'); ok(r); });
    mudo = oculto;
  });
}

(async () => {
  const e = process.env;
  const corpo = {
    nome: e.ADMIN_NOME || await perguntar('Nome: '),
    email: e.ADMIN_EMAIL || await perguntar('E-mail: '),
    senha: e.ADMIN_SENHA || await perguntar('Senha (mín. 8): ', true),
    perfil: 'SUPER_ADMIN',
  };
  const { erro, usuario: u } = validarUsuario(corpo, { exigeSenha: true });
  if (erro) throw new Error(erro);
  const pool = criarPool(config.databaseUrl);
  try {
    await migrar(pool);
    await pool.execute('INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?,?,?,?)', [u.nome, u.email, await hash(u.senha), u.perfil]);
    console.log(`SUPER_ADMIN ${u.email} criado.`);
  } catch (x) {
    throw x.code === 'ER_DUP_ENTRY' ? new Error('Já existe um usuário com este e-mail.') : x;
  } finally {
    await pool.end();
  }
})().catch((x) => { console.error(x.message); process.exitCode = 1; });
