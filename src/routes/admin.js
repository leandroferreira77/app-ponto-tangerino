const { Router } = require('express');
const { validarUsuario, hash } = require('../services/usuarios');

function rotasAdmin({ pool, sessao, lancamentos }) {
  const r = Router();
  const admin = sessao.exigirAdmin;
  const falha = (res, erro) => res.status(422).json({ erro });
  const repetido = (e) => e.code === 'ER_DUP_ENTRY';

  r.get('/api/admin/usuarios', admin, async (req, res) => {
    const [linhas] = await pool.query(
      `SELECT u.id, u.nome, u.email, u.perfil, u.ativo, c.usuario_id IS NOT NULL AS configurado
       FROM usuarios u LEFT JOIN configuracoes_tangerino c ON c.usuario_id=u.id ORDER BY u.nome`);
    res.json(linhas.map((l) => ({ ...l, ativo: Boolean(l.ativo), configurado: Boolean(l.configurado) })));
  });

  r.post('/api/admin/usuarios', admin, async (req, res) => {
    const { erro, usuario: u } = validarUsuario(req.body, { exigeSenha: true });
    if (erro) return falha(res, erro);
    try {
      const [x] = await pool.execute('INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?,?,?,?)',
        [u.nome, u.email, await hash(u.senha), u.perfil]);
      res.status(201).json({ id: x.insertId });
    } catch (e) {
      if (repetido(e)) return falha(res, 'Já existe um usuário com este e-mail.');
      throw e;
    }
  });

  r.put('/api/admin/usuarios/:id', admin, async (req, res) => {
    const id = Number(req.params.id);
    const ativo = req.body?.ativo;
    const { erro, usuario: u } = validarUsuario(req.body, { exigeSenha: false });
    if (erro) return falha(res, erro);
    if (typeof ativo !== 'boolean') return falha(res, 'Situação inválida.');
    const proprio = id === req.usuario.id;
    if (proprio && (!ativo || u.perfil !== 'SUPER_ADMIN')) return falha(res, 'Você não pode bloquear nem rebaixar o próprio acesso.');

    const campos = ['nome=?', 'email=?', 'perfil=?', 'ativo=?'];
    const p = [u.nome, u.email, u.perfil, ativo ? 1 : 0];
    if (u.senha) { campos.push('senha_hash=?'); p.push(await hash(u.senha)); }
    if (u.senha || !ativo) campos.push('token_versao=token_versao+1');
    try {
      const [x] = await pool.execute(`UPDATE usuarios SET ${campos.join(', ')} WHERE id=?`, [...p, id]);
      if (!x.affectedRows) return res.status(404).json({ erro: 'Usuário não encontrado.' });
    } catch (e) {
      if (repetido(e)) return falha(res, 'Já existe um usuário com este e-mail.');
      throw e;
    }
    if (proprio && u.senha) {
      const [[eu]] = await pool.execute('SELECT id, token_versao FROM usuarios WHERE id=?', [id]);
      sessao.abrir(res, eu);
    }
    res.json({ ok: true });
  });

  r.get('/api/admin/lancamentos', admin, async (req, res) => {
    const { erro, linhas } = await lancamentos.todos(req.query);
    return erro ? falha(res, erro) : res.json(linhas);
  });
  return r;
}

module.exports = { rotasAdmin };
