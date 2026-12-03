const bcrypt = require('bcryptjs');

const PERFIS = ['SUPER_ADMIN', 'USUARIO'];
const normalizarEmail = (v) => String(v ?? '').trim().toLowerCase();
const hash = (senha) => bcrypt.hash(senha, 12);

function erroSenha(senha) {
  if (typeof senha !== 'string' || senha.length < 8) return 'A senha deve ter ao menos 8 caracteres.';
  if (Buffer.byteLength(senha) > 72) return 'A senha é longa demais (máximo de 72 bytes).';
}

function validarUsuario(corpo, { exigeSenha }) {
  const u = {
    nome: String(corpo?.nome ?? '').trim(),
    email: normalizarEmail(corpo?.email),
    perfil: corpo?.perfil,
    senha: corpo?.senha || '',
  };
  if (!u.nome || u.nome.length > 120) return { erro: 'Informe o nome (até 120 caracteres).' };
  if (u.email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)) return { erro: 'Informe um e-mail válido.' };
  if (!PERFIS.includes(u.perfil)) return { erro: 'Perfil inválido.' };
  if (exigeSenha || u.senha) {
    const erro = erroSenha(u.senha);
    if (erro) return { erro };
  }
  return { usuario: u };
}

module.exports = { validarUsuario, erroSenha, normalizarEmail, hash };
