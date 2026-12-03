const { validarDia, dataValida, TRAVADOS } = require('./regras');

const NAO_TRAVADO = `status NOT IN (${TRAVADOS.map((t) => `'${t}'`).join(',')})`;

function limitesDoMes(mes) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes || '')) return null;
  const [a, m] = mes.split('-').map(Number);
  return [`${mes}-01`, new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)];
}

function criarLancamentos({ pool, relogio }) {
  async function transacao(usuarioId, fn) {
    const con = await pool.getConnection();
    try {
      await con.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await con.beginTransaction();
      // Serializa as gravações do mesmo usuário.
      await con.execute('SELECT id FROM usuarios WHERE id=? FOR UPDATE', [usuarioId]);
      const r = await fn(con);
      await con.commit();
      return r;
    } catch (e) {
      await con.rollback();
      throw e;
    } finally {
      con.release();
    }
  }

  return {
    async doMes(usuarioId, mes = relogio().data.slice(0, 7)) {
      const lim = limitesDoMes(mes);
      if (!lim) return { erro: 'Mês inválido.' };
      const [linhas] = await pool.execute(
        `SELECT data, tipo, hora, status, mensagem FROM marcacoes
         WHERE usuario_id=? AND data BETWEEN ? AND ? ORDER BY data, tipo+0`, [usuarioId, ...lim]);
      const dias = {};
      for (const { data, ...m } of linhas) (dias[data] ??= []).push(m);
      return { mes, agora: relogio(), dias };
    },

    salvarDia: (usuarioId, data, horarios) => transacao(usuarioId, async (con) => {
      const agora = relogio();
      const [existentes] = dataValida(data)
        ? await con.execute('SELECT tipo, hora, status FROM marcacoes WHERE usuario_id=? AND data=? FOR UPDATE', [usuarioId, data])
        : [[]];
      const r = validarDia({ data, horarios, existentes, agora });
      if (r.erro) return r;
      for (const tipo of r.remover) {
        await con.execute(`DELETE FROM marcacoes WHERE usuario_id=? AND data=? AND tipo=? AND ${NAO_TRAVADO}`, [usuarioId, data, tipo]);
      }
      for (const { tipo, hora } of r.gravar) {
        await con.execute(
          `INSERT INTO marcacoes (usuario_id, data, tipo, hora) VALUES (?,?,?,?)
           ON DUPLICATE KEY UPDATE hora=VALUES(hora), status='AGENDADO', mensagem=NULL, processado_em=NULL`, [usuarioId, data, tipo, hora]);
      }
      return {};
    }),

    excluirDia: (usuarioId, data) => transacao(usuarioId, async (con) => {
      if (!dataValida(data)) return { erro: 'Data inválida.' };
      if (data < relogio().data) return { erro: 'Não é possível alterar dias anteriores.' };
      const [r] = await con.execute(`DELETE FROM marcacoes WHERE usuario_id=? AND data=? AND ${NAO_TRAVADO}`, [usuarioId, data]);
      return { removidos: r.affectedRows };
    }),

    async todos({ mes, usuarioId, status }) {
      const lim = limitesDoMes(mes);
      if (!lim) return { erro: 'Mês inválido.' };
      const filtros = ['m.data BETWEEN ? AND ?'];
      const p = [...lim];
      if (usuarioId) { filtros.push('m.usuario_id=?'); p.push(String(usuarioId)); }
      if (status) { filtros.push('m.status=?'); p.push(String(status)); }
      const [linhas] = await pool.execute(
        `SELECT m.id, m.data, m.tipo, m.hora, m.status, m.mensagem, u.nome, u.email
         FROM marcacoes m JOIN usuarios u ON u.id=m.usuario_id
         WHERE ${filtros.join(' AND ')} ORDER BY m.data DESC, u.nome, m.usuario_id, m.tipo+0`, p);
      return { linhas };
    },
  };
}

module.exports = { criarLancamentos };
