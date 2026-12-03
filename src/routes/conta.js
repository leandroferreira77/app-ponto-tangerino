const { Router } = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { normalizarEmail, erroSenha, hash } = require('../services/usuarios');

// Comparado quando o e-mail não existe, para o tempo de resposta não revelar cadastros.
const HASH_FALSO = bcrypt.hashSync('usuario-inexistente', 12);

function rotasConta({ pool, config, sessao }) {
  const r = Router();
  const limitar = (chave) => rateLimit({
    windowMs: 15 * 60_000, limit: config.limiteLogin, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true,
    keyGenerator: chave,
    message: { erro: 'Muitas tentativas. Aguarde 15 minutos e tente de novo.' },
  });

  r.post('/api/login', limitar((req) => `${ipKeyGenerator(req.ip)}|${normalizarEmail(req.body?.email)}`), async (req, res) => {
    const senha = String(req.body?.senha ?? '');
    const [[u]] = await pool.execute('SELECT * FROM usuarios WHERE email=?', [normalizarEmail(req.body?.email)]);
    const confere = await bcrypt.compare(senha, u?.senha_hash || HASH_FALSO);
    if (!u || !confere || !u.ativo) return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
    sessao.abrir(res, u);
    res.json({ ok: true });
  });

  r.post('/api/logout', (req, res) => {
    sessao.fechar(res);
    res.json({ ok: true });
  });

  r.put('/api/senha', sessao.exigirLogin, limitar((req) => `senha|${req.usuario.id}`), async (req, res) => {
    const { atual, nova } = req.body || {};
    const [[u]] = await pool.execute('SELECT * FROM usuarios WHERE id=?', [req.usuario.id]);
    if (!(await bcrypt.compare(String(atual ?? ''), u.senha_hash))) return res.status(422).json({ erro: 'A senha atual não confere.' });
    const erro = erroSenha(nova);
    if (erro) return res.status(422).json({ erro });
    await pool.execute('UPDATE usuarios SET senha_hash=?, token_versao=token_versao+1 WHERE id=?', [await hash(nova), u.id]);
    sessao.abrir(res, { id: u.id, token_versao: u.token_versao + 1 });
    res.json({ ok: true });
  });
  return r;
}

module.exports = { rotasConta };
