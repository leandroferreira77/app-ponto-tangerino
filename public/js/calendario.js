const grade = document.getElementById('grade');
const tipos = Object.keys(ROTULOS);
const estado = { mes: null, agora: null, dias: {}, pedido: 0 };

// Mesmo limite validado em src/services/regras.js.
const MES_MINIMO = '2026-01';
const MES_MAXIMO = '2100-12';
const seletorMes = document.getElementById('mes');
const seletorAno = document.getElementById('ano');

const dataUTC = (iso) => new Date(`${iso}T12:00:00Z`);
const formatar = (iso, op) => dataUTC(iso).toLocaleDateString('pt-BR', { timeZone: 'UTC', ...op });
const maiuscula = (s) => s[0].toUpperCase() + s.slice(1);
function somarMes(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
}

async function carregar(mes = estado.mes) {
  const pedido = ++estado.pedido;
  try {
    const r = await api('GET', `/api/calendario${mes ? `?mes=${mes}` : ''}`);
    if (pedido !== estado.pedido) return;
    Object.assign(estado, { mes: r.mes, agora: r.agora, dias: r.dias });
    desenhar();
    if (r.mes === r.agora.data.slice(0, 7)) desenharHoje();
  } catch (e) { avisar.erro(e); }
}

function desenharHoje() {
  const marcas = estado.dias[estado.agora.data] || [];
  document.getElementById('hoje-titulo').textContent = `Hoje, ${formatar(estado.agora.data, { weekday: 'long', day: 'numeric', month: 'long' })}`;
  document.getElementById('linha-hoje').replaceChildren(...tipos.map((tipo) => {
    const m = marcas.find((x) => x.tipo === tipo);
    return el('li', { className: m && `st-${m.status}`, title: m?.mensagem }, el('b', {}, m ? m.hora : '--:--'), el('span', {}, m ? `${ROTULOS[tipo]} · ${SITUACOES[m.status]}` : ROTULOS[tipo]));
  }));
}

function desenhar() {
  const { mes, agora } = estado;
  const atual = agora.data.slice(0, 7);
  document.getElementById('mes-titulo').textContent = maiuscula(formatar(`${mes}-01`, { month: 'long', year: 'numeric' }));
  document.getElementById('anterior').disabled = mes <= MES_MINIMO;
  document.getElementById('proximo').disabled = mes >= MES_MAXIMO;
  [seletorAno.value, seletorMes.value] = mes.split('-');
  document.getElementById('atual').disabled = mes === atual;

  const inicio = dataUTC(`${mes}-01`).getUTCDay();
  const [a, m] = mes.split('-').map(Number);
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const celulas = Array.from({ length: inicio }, () => el('span', { className: 'vazio' }));

  for (let d = 1; d <= total; d++) {
    const data = `${mes}-${String(d).padStart(2, '0')}`;
    const marcas = estado.dias[data] || [];
    const editavel = data >= agora.data && mes <= MES_MAXIMO;
    const classe = ['dia', data < agora.data && 'passado', data === agora.data && 'eh-hoje'].filter(Boolean).join(' ');
    const resumo = marcas.map((x) => `${ROTULOS[x.tipo]} ${x.hora} ${SITUACOES[x.status]}`).join(', ');
    const conteudo = marcas.length
      ? el('span', { className: 'horas' }, ...marcas.map((x) => el('span', { className: `st-${x.status}`, title: `${ROTULOS[x.tipo]}: ${SITUACOES[x.status]}` }, x.hora)))
      : el('span', { className: 'vago' }, editavel ? '+ horários' : '');
    const abrivel = editavel || marcas.length > 0;
    celulas.push(el('button', {
      type: 'button', className: classe, disabled: !abrivel, 'data-acao': abrivel ? '1' : null,
      'aria-label': `${formatar(data, { weekday: 'long', day: 'numeric', month: 'long' })}. ${resumo || 'Sem horários'}`,
      onclick: () => (editavel ? editar(data, marcas) : detalhar(data, marcas)),
    }, el('span', {}, el('span', { className: 'num' }, String(d)), el('span', { className: 'sem' }, ` ${formatar(data, { weekday: 'short' })}`)), conteudo));
  }
  grade.replaceChildren(...celulas);
}

const tituloDia = (data) => maiuscula(formatar(data, { weekday: 'long', day: 'numeric', month: 'long' }));

function detalhar(data, marcas) {
  avisar.modal({
    title: tituloDia(data),
    confirmButtonText: 'Fechar',
    html: el('ul', { className: 'lista-dia' }, ...marcas.map((m) => el('li', {},
      el('span', {}, ROTULOS[m.tipo]), el('span', { className: 'mono' }, m.hora), el('span', { className: `st-${m.status}` }, SITUACOES[m.status]),
      ...(m.mensagem ? [el('small', {}, m.mensagem)] : [])))),
  });
}

async function editar(data, marcas) {
  const hoje = data === estado.agora.data;
  // Igual a TRAVADOS em src/services/regras.js: só o envio em andamento não muda.
  const travada = (m) => m && m.status === 'ENVIANDO';
  if (hoje && marcas.length && tipos.every((t) => travada(marcas.find((m) => m.tipo === t)))) return detalhar(data, marcas);

  const campos = tipos.map((tipo) => {
    const m = marcas.find((x) => x.tipo === tipo);
    return el('label', {}, ROTULOS[tipo],
      el('input', { type: 'time', name: tipo, value: m?.hora || '', disabled: Boolean(travada(m)) }),
      ...(m && m.status !== 'AGENDADO' ? [el('small', { className: `st-${m.status}`, title: m.mensagem }, SITUACOES[m.status])] : []));
  });
  const enviados = marcas.filter((m) => m.status === 'ENVIADO');
  const confirmacao = el('label', { className: 'aviso', hidden: true },
    el('input', { type: 'checkbox', name: 'ciente' }),
    el('span', {}, 'Entendo que o Tangerino já tem o registro anterior. Alterar aqui não o apaga: um novo ponto será registrado no novo horário.'));
  const mexeuEmEnviado = () => enviados.some((m) => form.elements[m.tipo].value !== m.hora);
  const form = el('form', { className: 'form-modal' },
    el('div', { className: 'pares' }, ...campos),
    confirmacao,
    ...(hoje ? [el('small', {}, `Para hoje, informe horários a partir de ${estado.agora.hora}.`)] : []));
  form.addEventListener('submit', (e) => { e.preventDefault(); Swal.clickConfirm(); });
  form.addEventListener('input', () => {
    confirmacao.hidden = !mexeuEmEnviado();
    Swal.resetValidationMessage();
  });

  const r = await avisar.modal({
    title: tituloDia(data), html: form, confirmButtonText: 'Salvar', showCancelButton: true,
    showDenyButton: marcas.some((m) => !travada(m)), denyButtonText: 'Excluir',
    showLoaderOnConfirm: true, allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: async () => {
      if (mexeuEmEnviado() && !form.elements.ciente.checked) {
        Swal.showValidationMessage('Marque a confirmação para alterar um horário já enviado ao Tangerino.');
        return false;
      }
      const horarios = Object.fromEntries(tipos.map((t) => [t, form.elements[t].value]));
      try {
        await api('PUT', `/api/calendario/${data}`, { horarios });
        return true;
      } catch (e) {
        if (e.configurar) return 'configurar';
        Swal.showValidationMessage(e.message);
        return false;
      }
    },
  });
  if (r.value === 'configurar') {
    const ir = await avisar.confirmar('Falta configurar', 'Preencha seus dados do Tangerino antes de lançar horários.', 'Ir para Configurações');
    if (ir) window.location.href = '/configuracoes';
  } else if (r.isConfirmed) {
    avisar.sucesso('Horários salvos');
    carregar();
  } else if (r.isDenied && await avisar.confirmar('Excluir os horários?', `Os horários de ${formatar(data, { day: 'numeric', month: 'long' })} serão apagados do app.${enviados.length ? ' O que já foi registrado no Tangerino continua lá.' : ''}`, 'Excluir')) {
    try {
      await api('DELETE', `/api/calendario/${data}`);
      avisar.sucesso('Horários excluídos');
      carregar();
    } catch (e) { avisar.erro(e); }
  }
}

for (let i = 1; i <= 12; i++) {
  const value = String(i).padStart(2, '0');
  seletorMes.append(el('option', { value }, maiuscula(formatar(`2026-${value}-01`, { month: 'long' }))));
}
for (let a = Number(MES_MINIMO.slice(0, 4)); a <= Number(MES_MAXIMO.slice(0, 4)); a++) seletorAno.append(el('option', { value: String(a) }, String(a)));
for (const s of [seletorMes, seletorAno]) s.addEventListener('change', () => carregar(`${seletorAno.value}-${seletorMes.value}`));

document.getElementById('anterior').addEventListener('click', () => estado.mes && carregar(somarMes(estado.mes, -1)));
document.getElementById('proximo').addEventListener('click', () => estado.mes && carregar(somarMes(estado.mes, 1)));
document.getElementById('atual').addEventListener('click', () => carregar(null));

// Mantém a situação em dia sem interromper quem está com um modal aberto.
setInterval(() => { if (!document.hidden && estado.mes && !document.querySelector('.swal2-modal')) carregar(); }, 60_000);
carregar();
