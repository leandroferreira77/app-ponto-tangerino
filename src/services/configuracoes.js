const ID_ATIVIDADE_PADRAO = 6;

function criarConfiguracoes({ pool, cripto }) {
  const linha = async (id) => (await pool.execute('SELECT * FROM configuracoes_tangerino WHERE usuario_id=?', [id]))[0][0];

  return {
    existe: async (id) => Boolean(await linha(id)),

    /** Versão para a tela: o PIN nunca sai do servidor. */
    async paraTela(id) {
      const l = await linha(id);
      if (!l) return { empregador: '', pinInformado: false, funcionarioId: '', authorization: '', idAtividade: ID_ATIVIDADE_PADRAO };
      return {
        empregador: l.empregador, pinInformado: true, funcionarioId: l.funcionario_id,
        authorization: cripto.decifrar(l.authorization_cifrado), idAtividade: l.id_atividade,
      };
    },

    /** Versão completa, usada apenas no envio. */
    async paraEnvio(id) {
      const l = await linha(id);
      return l && {
        empregador: l.empregador, pin: cripto.decifrar(l.pin_cifrado), funcionarioId: l.funcionario_id,
        authorization: cripto.decifrar(l.authorization_cifrado), idAtividade: l.id_atividade,
      };
    },

    async salvar(id, corpo) {
      const t = (v) => String(v ?? '').trim();
      const c = { empregador: t(corpo?.empregador), pin: t(corpo?.pin), funcionarioId: t(corpo?.funcionarioId), authorization: t(corpo?.authorization), idAtividade: t(corpo?.idAtividade) };
      const atual = await linha(id);
      if (!/^[\w-]{1,30}$/.test(c.empregador)) return { erro: 'Empregador inválido: use letras, números, _ ou -.' };
      if (!c.pin && !atual) return { erro: 'Informe o PIN.' };
      if (c.pin && !/^[A-Za-z0-9]{1,20}$/.test(c.pin)) return { erro: 'PIN inválido: use apenas letras e números.' };
      if (!/^\d{1,15}$/.test(c.funcionarioId)) return { erro: 'ID do funcionário deve conter apenas números.' };
      if (!/^[\x20-\x7e]{1,300}$/.test(c.authorization)) return { erro: 'Authorization inválido.' };
      if (!/^\d{1,9}$/.test(c.idAtividade) || Number(c.idAtividade) < 1) return { erro: 'ID da atividade deve ser um número maior que zero.' };

      const pin = c.pin ? cripto.cifrar(c.pin) : atual.pin_cifrado;
      await pool.execute(
        `INSERT INTO configuracoes_tangerino (usuario_id, empregador, pin_cifrado, funcionario_id, authorization_cifrado, id_atividade)
         VALUES (?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE empregador=VALUES(empregador), pin_cifrado=VALUES(pin_cifrado), funcionario_id=VALUES(funcionario_id),
           authorization_cifrado=VALUES(authorization_cifrado), id_atividade=VALUES(id_atividade)`,
        [id, c.empregador, pin, c.funcionarioId, cripto.cifrar(c.authorization), Number(c.idAtividade)]);
      return {};
    },
  };
}

module.exports = { criarConfiguracoes };
