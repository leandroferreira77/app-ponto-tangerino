aoEnviar(document.getElementById('form-login'), async (dados) => {
  await api('POST', '/api/login', dados);
  window.location.href = '/';
});
