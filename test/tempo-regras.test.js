const test = require('node:test');
const assert = require('node:assert/strict');
const { agoraSP } = require('../src/services/tempo');
const { validarDia } = require('../src/services/regras');

const agora = { data: '2026-12-10', hora: '10:00' };
const cheio = { ENTRADA: '08:00', ALMOCO: '12:00', VOLTA_ALMOCO: '13:00', SAIDA: '17:00' };
const ok = (data, horarios, existentes = []) => validarDia({ data, horarios, existentes, agora });

test('agoraSP usa o fuso de São Paulo mesmo quando UTC já virou o dia', () => {
  assert.deepEqual(agoraSP(new Date('2026-12-01T02:37:30Z')), { data: '2026-11-30', hora: '23:37' });
});
test('agoraSP escreve meia-noite como 00, nunca 24', () => {
  assert.deepEqual(agoraSP(new Date('2026-12-01T03:00:00Z')), { data: '2026-12-01', hora: '00:00' });
});
test('aceita dia futuro do mês corrente completo', () => {
  assert.equal(ok('2026-12-11', cheio).erro, undefined);
});
test('recusa data passada', () => assert.match(ok('2026-12-09', cheio).erro, /retroativo/i));
for (const d of ['2027-01-04', '2028-02-29', '2100-12-31']) {
  test(`aceita data futura ${d}`, () => assert.equal(ok(d, cheio).erro, undefined));
}
test('recusa data após 2100', () => assert.match(ok('2101-01-01', cheio).erro, /2100/));
test('recusa mês anterior', () => assert.match(ok('2026-11-30', cheio).erro, /retroativo/i));
test('recusa 29 de fevereiro em ano não bissexto', () => assert.match(ok('2100-02-29', cheio).erro, /data inválida/i));
test('mês futuro também exige os quatro horários', () => {
  assert.match(ok('2027-01-04', { ...cheio, SAIDA: '' }).erro, /quatro horários/i);
});
test('mês futuro aceita hora menor que a atual', () => {
  assert.equal(ok('2027-01-04', { ...cheio, ENTRADA: '00:01' }).erro, undefined);
});
test('recusa data inexistente', () => assert.match(ok('2026-12-32', cheio).erro, /data inválida/i));
test('recusa horário malformado', () => {
  assert.match(ok('2026-12-11', { ...cheio, SAIDA: '25:00' }).erro, /horário inválido/i);
});
test('recusa dia futuro incompleto', () => {
  assert.match(ok('2026-12-11', { ...cheio, SAIDA: '' }).erro, /quatro horários/i);
});
test('recusa fora de ordem', () => {
  assert.match(ok('2026-12-11', { ...cheio, ALMOCO: '13:30' }).erro, /ordem/i);
});
test('recusa horários iguais', () => {
  assert.match(ok('2026-12-11', { ...cheio, ALMOCO: '08:00' }).erro, /ordem/i);
});
test('hoje: recusa horário já passado', () => {
  assert.match(ok('2026-12-10', cheio).erro, /já passou/i);
});
test('hoje: aceita o minuto atual', () => {
  assert.deepEqual(ok('2026-12-10', { ENTRADA: '10:00' }).gravar, [{ tipo: 'ENTRADA', hora: '10:00' }]);
});
test('hoje: recusa o minuto anterior', () => {
  assert.match(ok('2026-12-10', { ENTRADA: '09:59' }).erro, /já passou/i);
});
test('hoje: aceita só os horários restantes', () => {
  const r = ok('2026-12-10', { ALMOCO: '12:00', VOLTA_ALMOCO: '13:00', SAIDA: '17:00' });
  assert.deepEqual(r.gravar.map((m) => m.tipo), ['ALMOCO', 'VOLTA_ALMOCO', 'SAIDA']);
});
test('hoje: recusa dia totalmente vazio', () => {
  assert.match(ok('2026-12-10', {}).erro, /ao menos um/i);
});
const enviando = [{ tipo: 'ENTRADA', hora: '08:00', status: 'ENVIANDO' }];
test('hoje: marcação já processada reenviada sem mudança é mantida', () => {
  const r = ok('2026-12-10', cheio, enviando);
  assert.equal(r.erro, undefined);
  assert.deepEqual(r.gravar.map((m) => m.tipo), ['ALMOCO', 'VOLTA_ALMOCO', 'SAIDA']);
});
test('hoje: recusa alterar marcação processada', () => {
  assert.match(ok('2026-12-10', { ...cheio, ENTRADA: '10:30' }, enviando).erro, /não pode ser alterad/i);
});
test('hoje: ordem considera a marcação processada omitida', () => {
  const ex = [{ tipo: 'ALMOCO', hora: '09:50', status: 'ENVIANDO' }];
  assert.match(ok('2026-12-10', { ENTRADA: '11:00' }, ex).erro, /ordem/i);
});
test('agendado que ficou em branco é removido', () => {
  const ex = [{ tipo: 'SAIDA', hora: '17:00', status: 'AGENDADO' }];
  assert.deepEqual(ok('2026-12-10', { ALMOCO: '12:00' }, ex).remover, ['SAIDA']);
});
for (const status of ['AGENDADO', 'SIMULADO', 'FALHA', 'PERDIDO', 'ENVIADO']) {
  const ex = [{ tipo: 'ENTRADA', hora: '08:05', status }, { tipo: 'ALMOCO', hora: '09:00', status }];
  test(`hoje: ${status} que já passou pode ir para agora ou depois`, () => {
    const r = ok('2026-12-10', { ENTRADA: '10:00', ALMOCO: '12:30' }, ex);
    assert.equal(r.erro, undefined);
    assert.deepEqual(r.gravar, [{ tipo: 'ENTRADA', hora: '10:00' }, { tipo: 'ALMOCO', hora: '12:30' }]);
  });
  test(`hoje: ${status} que já passou não pode ir para outro horário passado`, () => {
    assert.match(ok('2026-12-10', { ENTRADA: '09:30', ALMOCO: '12:30' }, ex).erro, /já passou/i);
  });
  test(`hoje: ${status} que já passou e não mudou é mantido sem regravar`, () => {
    const r = ok('2026-12-10', { ENTRADA: '08:05', ALMOCO: '12:30' }, ex);
    assert.deepEqual(r.gravar, [{ tipo: 'ALMOCO', hora: '12:30' }]);
  });
  test(`hoje: ${status} que já passou pode ser apagado`, () => {
    assert.deepEqual(ok('2026-12-10', { ALMOCO: '12:30' }, ex).remover, ['ENTRADA']);
  });
}
test('hoje: processado no minuto atual e sem mudança não é reenviado', () => {
  const ex = [{ tipo: 'ENTRADA', hora: '10:00', status: 'FALHA' }];
  assert.deepEqual(ok('2026-12-10', { ENTRADA: '10:00', ALMOCO: '12:00' }, ex).gravar, [{ tipo: 'ALMOCO', hora: '12:00' }]);
});
test('hoje: ENVIANDO continua travado e não pode ser apagado', () => {
  const ex = [{ tipo: 'ENTRADA', hora: '08:05', status: 'ENVIANDO' }];
  assert.match(ok('2026-12-10', { ENTRADA: '10:30' }, ex).erro, /não pode ser alterad/i);
  assert.deepEqual(ok('2026-12-10', { ALMOCO: '12:00' }, ex).remover, []);
});
test('hoje: ENVIADO pode ser reordenado com os demais', () => {
  const ex = [{ tipo: 'ENTRADA', hora: '08:05', status: 'ENVIADO' }, { tipo: 'ALMOCO', hora: '08:10', status: 'ENVIADO' }];
  const r = ok('2026-12-10', { ENTRADA: '08:05', ALMOCO: '12:00', VOLTA_ALMOCO: '13:00', SAIDA: '17:00' }, ex);
  assert.equal(r.erro, undefined);
  assert.deepEqual(r.gravar.map((m) => m.tipo), ['ALMOCO', 'VOLTA_ALMOCO', 'SAIDA']);
});
test('dia anterior continua fechado mesmo sem envio', () => {
  const ex = [{ tipo: 'ENTRADA', hora: '08:05', status: 'SIMULADO' }];
  assert.match(ok('2026-12-09', { ENTRADA: '10:30' }, ex).erro, /retroativo/i);
});
