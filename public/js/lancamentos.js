const filtros = document.getElementById('filtros');

async function carregar() {
  if (!filtros.elements.mes.value) return;
  try {
    const lista = await api('GET', `/api/admin/lancamentos?${new URLSearchParams(new FormData(filtros))}`);
    const linhas = lista.map((m) => el('tr', {},
      el('td', {}, m.data.split('-').reverse().join('/')), el('td', { title: m.email }, m.nome), el('td', {}, ROTULOS[m.tipo]),
      el('td', { className: 'mono' }, m.hora), el('td', { className: `st-${m.status}` }, SITUACOES[m.status]), el('td', { className: 'livre' }, m.mensagem || '')));
    document.getElementById('linhas').replaceChildren(...(linhas.length ? linhas : [el('tr', {}, el('td', { colSpan: 6, className: 'livre' }, 'Nenhum lançamento com estes filtros.'))]));
  } catch (e) { avisar.erro(e); }
}

filtros.addEventListener('change', carregar);
filtros.addEventListener('submit', (e) => e.preventDefault());
(async () => {
  try {
    const us = await api('GET', '/api/admin/usuarios');
    filtros.elements.usuarioId.append(...us.map((u) => el('option', { value: u.id }, u.nome)));
  } catch (e) { avisar.erro(e); }
})();
carregar();
