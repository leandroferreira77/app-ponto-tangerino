const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { criarSessao } = require('./middleware/sessao');
const { criarConfiguracoes } = require('./services/configuracoes');
const { criarLancamentos } = require('./services/lancamentos');
const { rotasConta } = require('./routes/conta');
const { rotasPonto } = require('./routes/ponto');
const { rotasAdmin } = require('./routes/admin');
const { agoraSP } = require('./services/tempo');

const raiz = path.join(__dirname, '..');

function criarApp({ pool, cripto, config, relogio = agoraSP }) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(raiz, 'views'));
  app.set('trust proxy', config.trustProxy);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        upgradeInsecureRequests: config.cookieSecure ? [] : null,
      },
    },
  }));
  app.use('/vendor/sweetalert2', express.static(path.join(raiz, 'node_modules/sweetalert2/dist')));
  app.use(express.static(path.join(raiz, 'public')));
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());

  // Formulários de outros sites não conseguem enviar este cabeçalho (proteção CSRF).
  app.use((req, res, next) => (['GET', 'HEAD'].includes(req.method) || req.get('x-requested-with') === 'app'
    ? next()
    : res.status(403).json({ erro: 'Requisição recusada.' })));

  const sessao = criarSessao({ pool, config });
  const contexto = {
    pool, config, sessao,
    configuracoes: criarConfiguracoes({ pool, cripto }),
    lancamentos: criarLancamentos({ pool, relogio }),
  };
  app.use(sessao.carregar);
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    Object.assign(res.locals, { usuario: req.usuario, modo: config.modo, pagina: '' });
    next();
  });

  app.use(rotasConta(contexto), rotasPonto(contexto), rotasAdmin(contexto));

  const { exigirLogin, exigirAdmin } = sessao;
  app.get('/login', (req, res) => (req.usuario ? res.redirect('/') : res.render('login')));
  app.get('/', exigirLogin, (req, res) => res.render('calendario', { pagina: 'calendario' }));
  app.get('/configuracoes', exigirLogin, (req, res) => res.render('configuracoes', { pagina: 'configuracoes' }));
  app.get('/admin/usuarios', exigirAdmin, (req, res) => res.render('admin/usuarios', { pagina: 'usuarios' }));
  app.get('/admin/lancamentos', exigirAdmin, (req, res) => res.render('admin/lancamentos', { pagina: 'lancamentos', mes: relogio().data.slice(0, 7) }));

  app.use((req, res) => (req.path.startsWith('/api/')
    ? res.status(404).json({ erro: 'Não encontrado.' })
    : res.status(404).render('erro', { titulo: 'Página não encontrada', texto: 'O endereço não existe ou foi movido.' })));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(`[erro] ${req.method} ${req.path}: ${err.stack}`);
    const texto = status === 500 ? 'Ocorreu um erro inesperado. Tente novamente.' : 'Requisição inválida.';
    if (req.path.startsWith('/api/')) return res.status(status).json({ erro: texto });
    res.status(status).render('erro', { titulo: 'Algo deu errado', texto });
  });
  return app;
}

module.exports = { criarApp };
