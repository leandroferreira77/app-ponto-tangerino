const TIPOS = ['ENTRADA', 'ALMOCO', 'VOLTA_ALMOCO', 'SAIDA'];
const ROTULOS = { ENTRADA: 'Entrada', ALMOCO: 'Saída para almoço', VOLTA_ALMOCO: 'Volta do almoço', SAIDA: 'Saída' };
const DATA_MAXIMA = '2100-12-31';
// Só o envio em andamento não pode mudar. Alterar um ENVIADO agenda um novo registro no Tangerino.
const TRAVADOS = ['ENVIANDO'];
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function dataValida(data) {
  if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const d = new Date(`${data}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === data;
}

/**
 * Valida o lançamento de um dia.
 * existentes: [{tipo, hora, status}]. Retorna {erro} ou {gravar, remover}.
 */
function validarDia({ data, horarios, existentes, agora }) {
  if (!dataValida(data)) return { erro: 'Data inválida.' };
  if (data < agora.data) return { erro: 'Não é permitido lançamento retroativo.' };
  if (data > DATA_MAXIMA) return { erro: 'Só é possível lançar até dezembro de 2100.' };

  const hoje = data === agora.data;
  const passou = (hora) => hoje && hora < agora.hora;
  const gravar = [];
  const remover = [];
  const linha = [];

  for (const tipo of TIPOS) {
    const hora = horarios?.[tipo] || '';
    const atual = existentes.find((m) => m.tipo === tipo);
    if (hora && (typeof hora !== 'string' || !HORA.test(hora))) return { erro: `Horário inválido em ${ROTULOS[tipo]}.` };

    if (atual && TRAVADOS.includes(atual.status)) {
      if (hora && hora !== atual.hora) return { erro: `${ROTULOS[tipo]} está sendo enviada ao Tangerino agora e não pode ser alterada. Tente em instantes.` };
      linha.push({ tipo, hora: atual.hora });
      continue;
    }
    // Sem mudança: mantém como está, sem reagendar o que já foi processado.
    if (atual && hora === atual.hora && (atual.status !== 'AGENDADO' || passou(hora))) {
      linha.push({ tipo, hora });
      continue;
    }
    if (!hora) {
      if (atual) remover.push(tipo);
      continue;
    }
    if (passou(hora)) return { erro: `${ROTULOS[tipo]}: o horário ${hora} já passou. Informe a partir de ${agora.hora}.` };
    linha.push({ tipo, hora });
    gravar.push({ tipo, hora });
  }

  if (!linha.length) return { erro: 'Informe ao menos um horário.' };
  if (!hoje && linha.length < TIPOS.length) return { erro: 'Informe os quatro horários do dia.' };
  for (let i = 1; i < linha.length; i++) {
    if (linha[i].hora <= linha[i - 1].hora) {
      return { erro: `Horários fora de ordem: ${ROTULOS[linha[i].tipo]} deve ser depois de ${ROTULOS[linha[i - 1].tipo]}.` };
    }
  }
  return { gravar, remover };
}

module.exports = { TRAVADOS, TIPOS, ROTULOS, validarDia, dataValida };
