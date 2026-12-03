const { agoraSP } = require('./tempo');
const { criarConfiguracoes } = require('./configuracoes');

const SIMULTANEOS = 5;

function minutoAnterior({ data, hora }) {
  const iso = new Date(Date.parse(`${data}T${hora}:00Z`) - 60_000).toISOString();
  return { data: iso.slice(0, 10), hora: iso.slice(11, 16) };
}

function criarScheduler({ pool, cripto, tangerino, log = console.log }) {
  const configuracoes = criarConfiguracoes({ pool, cripto });
  const emCurso = new Set();
  let timer;

  async function processar(m) {
    // Reserva atômica: só uma execução consegue mudar AGENDADO -> ENVIANDO.
    const [r] = await pool.execute(
      `UPDATE marcacoes SET status='ENVIANDO', processado_em=UTC_TIMESTAMP()
       WHERE id=? AND status='AGENDADO' AND data=? AND hora=?`, [m.id, m.data, m.hora]);
    if (r.affectedRows !== 1) return;

    let status;
    let mensagem;
    try {
      const cfg = await configuracoes.paraEnvio(m.usuario_id);
      if (!cfg) throw new Error('Configurações do Tangerino não preenchidas.');
      ({ status, mensagem } = await tangerino.registrar(cfg));
    } catch (e) {
      status = 'FALHA';
      mensagem = e.message;
    }
    await pool.execute('UPDATE marcacoes SET status=?, mensagem=?, processado_em=UTC_TIMESTAMP() WHERE id=?',
      [status, String(mensagem || '').slice(0, 500), m.id]);
    log(`[ponto] usuario=${m.usuario_id} ${m.tipo} ${m.data} ${m.hora} -> ${status}`);
  }

  async function executar(agora) {
    const antes = minutoAnterior(agora);
    const [devidas] = await pool.execute(
      `SELECT m.id, m.usuario_id, m.data, m.hora, m.tipo FROM marcacoes m JOIN usuarios u ON u.id=m.usuario_id
       WHERE u.ativo=1 AND m.status='AGENDADO' AND ((m.data=? AND m.hora=?) OR (m.data=? AND m.hora=?)) ORDER BY m.data, m.hora`,
      [agora.data, agora.hora, antes.data, antes.hora]);

    const fila = [...devidas];
    const operario = async () => {
      for (let m = fila.shift(); m; m = fila.shift()) {
        try { await processar(m); } catch (e) { log(`[ponto] erro interno na marcação ${m.id}: ${e.message}`); }
      }
    };
    await Promise.all(Array.from({ length: SIMULTANEOS }, operario));

    await pool.execute(
      `UPDATE marcacoes SET status='PERDIDO', mensagem='O horário passou sem envio (servidor parado ou usuário bloqueado).'
       WHERE status='AGENDADO' AND (data<? OR (data=? AND hora<?))`, [antes.data, antes.data, antes.hora]);
    await pool.execute(
      `UPDATE marcacoes SET status='FALHA', mensagem='Envio interrompido. Confira no Tangerino se o ponto foi registrado.'
       WHERE status='ENVIANDO' AND processado_em < UTC_TIMESTAMP() - INTERVAL 10 MINUTE`);
  }

  function ciclo() {
    const p = executar(agoraSP()).catch((e) => log(`[scheduler] ${e.message}`)).finally(() => emCurso.delete(p));
    emCurso.add(p);
    agendar();
  }
  // Alinha ao início de cada minuto, como o cron "0 */1 * * * *" da API Java.
  function agendar() {
    timer = setTimeout(ciclo, 60_000 - (Date.now() % 60_000) + 50);
  }

  return {
    executar,
    iniciar: ciclo,
    async parar() {
      clearTimeout(timer);
      await Promise.all(emCurso);
    },
  };
}

module.exports = { criarScheduler };
