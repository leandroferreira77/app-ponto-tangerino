/* global Swal */
const ROTULOS = { ENTRADA: 'Entrada', ALMOCO: 'Saída para almoço', VOLTA_ALMOCO: 'Volta do almoço', SAIDA: 'Saída' };
const SITUACOES = { AGENDADO: 'Agendado', ENVIANDO: 'Enviando', ENVIADO: 'Enviado', SIMULADO: 'Simulado', FALHA: 'Falha', PERDIDO: 'Perdido' };

/** Cria elementos sem innerHTML, para nunca interpretar dados como HTML. */
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && !k.startsWith('aria')) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...filhos);
  return e;
}

async function api(metodo, url, corpo) {
  let r;
  try {
    r = await fetch(url, {
      method: metodo,
      headers: { 'x-requested-with': 'app', ...(corpo ? { 'content-type': 'application/json' } : {}) },
      body: corpo && JSON.stringify(corpo),
    });
  } catch {
    throw new Error('Sem conexão com o servidor. Verifique sua internet.');
  }
  const json = await r.json().catch(() => ({}));
  if (r.status === 401 && url !== '/api/login') {
    await Swal.fire({ ...BASE, icon: 'info', title: 'Sessão encerrada', text: json.erro });
    window.location.href = '/login';
    return new Promise(() => {});
  }
  if (!r.ok) throw Object.assign(new Error(json.erro || 'Não foi possível concluir. Tente novamente.'), json);
  return json;
}

const BASE = {
  buttonsStyling: false, reverseButtons: true, cancelButtonText: 'Cancelar', confirmButtonText: 'OK',
  customClass: { confirmButton: 'botao', cancelButton: 'botao claro', denyButton: 'botao claro' },
};
const avisar = {
  sucesso: (title) => Swal.fire({ toast: true, position: 'top-end', icon: 'success', title, timer: 3000, timerProgressBar: true, showConfirmButton: false }),
  erro: (e) => Swal.fire({ ...BASE, icon: 'error', title: 'Não foi possível concluir', text: e.message || e }),
  confirmar: async (title, text, confirmButtonText) => (await Swal.fire({ ...BASE, icon: 'question', title, text, confirmButtonText, showCancelButton: true })).isConfirmed,
  modal: (op) => Swal.fire({ ...BASE, ...op }),
};

/** Liga um formulário a uma ação assíncrona, com botão travado e erro exibido. */
function aoEnviar(form, acao) {
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = form.querySelector('[type=submit]');
    botao.disabled = true;
    try {
      await acao(Object.fromEntries(new FormData(form)));
    } catch (e) {
      avisar.erro(e);
    } finally {
      botao.disabled = false;
    }
  });
}

document.getElementById('sair')?.addEventListener('click', async () => {
  if (!(await avisar.confirmar('Sair do app?', 'Os horários agendados continuam valendo.', 'Sair'))) return;
  try {
    await api('POST', '/api/logout');
    window.location.href = '/login';
  } catch (e) { avisar.erro(e); }
});

/** Botão de olho nos campos de senha da página. Ao enviar, a senha volta a ficar oculta. */
for (const campo of document.querySelectorAll('input[type=password]')) {
  // O nome do campo não deve incluir o texto do botão, que fica dentro do mesmo label.
  campo.setAttribute('aria-label', campo.closest('label').firstChild.textContent.trim());
  const botao = el('button', { type: 'button', className: 'olho' });
  const mostrar = (visivel) => {
    campo.type = visivel ? 'text' : 'password';
    botao.classList.toggle('aberto', visivel);
    botao.setAttribute('aria-label', visivel ? 'Ocultar senha' : 'Mostrar senha');
    botao.title = visivel ? 'Ocultar senha' : 'Mostrar senha';
  };
  botao.addEventListener('click', () => mostrar(campo.type === 'password'));
  campo.form.addEventListener('submit', () => mostrar(false));
  campo.autocapitalize = 'none';
  campo.spellcheck = false;
  const caixa = el('span', { className: 'senha' });
  const tinhaFoco = document.activeElement === campo;
  campo.replaceWith(caixa);
  caixa.append(campo, botao);
  if (tinhaFoco) campo.focus();
  mostrar(false);
}
