const { Router } = require('express');

function rotasPonto({ sessao, lancamentos, configuracoes }) {
  const r = Router();
  const responder = (res, resultado) => (resultado.erro ? res.status(422).json({ erro: resultado.erro }) : res.json(resultado));

  r.get('/api/calendario', sessao.exigirLogin, async (req, res) => responder(res, await lancamentos.doMes(req.usuario.id, req.query.mes)));
  r.put('/api/calendario/:data', sessao.exigirLogin, async (req, res) => {
    if (!(await configuracoes.existe(req.usuario.id))) {
      return res.status(422).json({ erro: 'Preencha seus dados em Configurações antes de lançar horários.', configurar: true });
    }
    responder(res, await lancamentos.salvarDia(req.usuario.id, req.params.data, req.body?.horarios));
  });
  r.delete('/api/calendario/:data', sessao.exigirLogin, async (req, res) => responder(res, await lancamentos.excluirDia(req.usuario.id, req.params.data)));

  r.get('/api/configuracoes', sessao.exigirLogin, async (req, res) => res.json(await configuracoes.paraTela(req.usuario.id)));
  r.put('/api/configuracoes', sessao.exigirLogin, async (req, res) => responder(res, await configuracoes.salvar(req.usuario.id, req.body)));
  return r;
}

module.exports = { rotasPonto };
