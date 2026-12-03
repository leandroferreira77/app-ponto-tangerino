const PERFIS = { USUARIO: 'Usuário', SUPER_ADMIN: 'Super admin' };
const eu = Number(document.body.dataset.eu);

async function carregar() {
  try {
    const lista = await api('GET', '/api/admin/usuarios');
    document.getElementById('linhas').replaceChildren(...lista.map((u) => el('tr', {},
      el('td', {}, u.nome), el('td', {}, u.email), el('td', {}, PERFIS[u.perfil]),
      el('td', {}, u.configurado ? 'Configurado' : 'Pendente'),
      el('td', { className: u.ativo ? 'st-ENVIADO' : 'st-FALHA' }, u.ativo ? 'Ativo' : 'Bloqueado'),
      el('td', {}, el('button', { className: 'link', type: 'button', onclick: () => abrir(u) }, 'Editar'),
        ...(u.id === eu ? [] : [el('button', { className: 'link', type: 'button', onclick: () => alternar(u) }, u.ativo ? 'Bloquear' : 'Desbloquear')])))));
  } catch (e) { avisar.erro(e); }
}

async function alternar(u) {
  const texto = u.ativo ? 'O acesso é encerrado agora e os horários agendados não serão enviados.' : 'A pessoa volta a entrar e os próximos horários agendados voltam a ser enviados.';
  if (!(await avisar.confirmar(`${u.ativo ? 'Bloquear' : 'Desbloquear'} ${u.nome}?`, texto, u.ativo ? 'Bloquear' : 'Desbloquear'))) return;
  try {
    await api('PUT', `/api/admin/usuarios/${u.id}`, { nome: u.nome, email: u.email, perfil: u.perfil, ativo: !u.ativo });
    avisar.sucesso(u.ativo ? 'Usuário bloqueado' : 'Usuário desbloqueado');
    carregar();
  } catch (e) { avisar.erro(e); }
}

async function abrir(u) {
  const form = el('form', { className: 'form-modal' },
    el('label', {}, 'Nome', el('input', { name: 'nome', maxLength: 120, value: u?.nome || '' })),
    el('label', {}, 'E-mail', el('input', { name: 'email', type: 'email', value: u?.email || '', autocomplete: 'off' })),
    el('label', {}, u ? 'Nova senha (opcional)' : 'Senha inicial', el('input', { name: 'senha', type: 'password', autocomplete: 'new-password' }), el('small', {}, 'Mínimo de 8 caracteres.')),
    el('label', {}, 'Perfil', el('select', { name: 'perfil', disabled: u?.id === eu },
      ...Object.entries(PERFIS).map(([v, n]) => el('option', { value: v, selected: v === (u?.perfil || 'USUARIO') }, n)))));
  form.addEventListener('submit', (e) => { e.preventDefault(); Swal.clickConfirm(); });

  const r = await avisar.modal({
    title: u ? 'Editar usuário' : 'Novo usuário', html: form, confirmButtonText: 'Salvar', showCancelButton: true,
    showLoaderOnConfirm: true, allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: async () => {
      const dados = { nome: form.elements.nome.value, email: form.elements.email.value, senha: form.elements.senha.value, perfil: form.elements.perfil.value };
      try {
        await (u ? api('PUT', `/api/admin/usuarios/${u.id}`, { ...dados, ativo: u.ativo }) : api('POST', '/api/admin/usuarios', dados));
        return true;
      } catch (e) {
        Swal.showValidationMessage(e.message);
        return false;
      }
    },
  });
  if (r.isConfirmed) {
    avisar.sucesso(u ? 'Usuário atualizado' : 'Usuário criado');
    carregar();
  }
}

document.getElementById('novo').addEventListener('click', () => abrir());
carregar();
