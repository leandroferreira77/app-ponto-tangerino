const jwt = require('jsonwebtoken');

const COOKIE = 'ponto_sessao';

function criarSessao({ pool, config }) {
  const opcoes = { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' };
  const negar = (req, res) => (req.path.startsWith('/api/')
    ? res.status(401).json({ erro: 'Sua sessão expirou. Entre novamente.' })
    : res.redirect('/login'));

  return {
    abrir(res, u) {
      const token = jwt.sign({ sub: String(u.id), v: u.token_versao }, config.jwtSecret, { expiresIn: config.jwtExpiresIn, algorithm: 'HS256' });
      res.cookie(COOKIE, token, { ...opcoes, expires: new Date(jwt.decode(token).exp * 1000) });
    },
    fechar: (res) => res.clearCookie(COOKIE, opcoes),

    /** Carrega o usuário a cada requisição para que bloqueio e troca de senha valham na hora. */
    async carregar(req, res, next) {
      const token = req.cookies[COOKIE];
      if (token) {
        let dados;
        try { dados = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }); } catch { /* inválido ou expirado */ }
        if (dados) {
          const [[u]] = await pool.execute('SELECT id, nome, email, perfil, token_versao FROM usuarios WHERE id=? AND ativo=1', [dados.sub]);
          if (u && u.token_versao === dados.v) req.usuario = u;
        }
      }
      next();
    },
    exigirLogin: (req, res, next) => (req.usuario ? next() : negar(req, res)),
    exigirAdmin(req, res, next) {
      if (!req.usuario) return negar(req, res);
      if (req.usuario.perfil === 'SUPER_ADMIN') return next();
      if (req.path.startsWith('/api/')) return res.status(403).json({ erro: 'Acesso restrito ao administrador.' });
      return res.status(403).render('erro', { titulo: 'Acesso restrito', texto: 'Esta área é exclusiva do administrador.' });
    },
  };
}

module.exports = { criarSessao };
