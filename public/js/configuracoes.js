const form = document.getElementById('form-config');
const campo = form.elements;
const calcular = () => (campo.funcionarioId.value && campo.empregador.value
  ? `Basic ${btoa(unescape(encodeURIComponent(`${campo.funcionarioId.value.trim()}:${campo.empregador.value.trim()}`)))}` : '');
let automatico = '';

function mostrarPin(informado) {
  campo.pin.required = !informado;
  campo.pin.value = '';
  document.getElementById('dica-pin').textContent = informado ? 'Já informado. Deixe em branco para manter.' : '';
}

for (const nome of ['funcionarioId', 'empregador']) {
  campo[nome].addEventListener('input', () => {
    // Só acompanha enquanto a pessoa não tiver escrito um valor próprio.
    if (campo.authorization.value === automatico) campo.authorization.value = calcular();
    automatico = calcular();
  });
}

(async () => {
  try {
    const c = await api('GET', '/api/configuracoes');
    for (const n of ['empregador', 'funcionarioId', 'authorization', 'idAtividade']) campo[n].value = c[n];
    mostrarPin(c.pinInformado);
    automatico = calcular();
  } catch (e) { avisar.erro(e); }
})();

aoEnviar(form, async (dados) => {
  await api('PUT', '/api/configuracoes', dados);
  mostrarPin(true);
  avisar.sucesso('Dados salvos');
});

const formSenha = document.getElementById('form-senha');
aoEnviar(formSenha, async ({ atual, nova, repetir }) => {
  if (nova !== repetir) throw new Error('As duas novas senhas não são iguais.');
  await api('PUT', '/api/senha', { atual, nova });
  formSenha.reset();
  avisar.sucesso('Senha alterada');
});
