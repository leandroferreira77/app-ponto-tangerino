const test = require('node:test');
const assert = require('node:assert/strict');
const { ambiente, CFG } = require('./apoio');
const { criarScheduler } = require('../src/services/scheduler');

async function cenario(t, { registrar, config = true } = {}) {
  const a = await ambiente(t);
  const id = await a.usuario('ana@x.com');
  if (config) await (await a.entrar('ana@x.com')).put('/api/configuracoes', CFG);
  const chamadas = [];
  const tangerino = { registrar: registrar || (async (c) => { chamadas.push(c); return { status: 'ENVIADO', mensagem: 'ok' }; }) };
  const s = criarScheduler({ pool: a.pool, cripto: a.cripto, tangerino, log: () => {} });
  const marcar = (tipo, hora, data = '2026-12-10', status = 'AGENDADO') => a.pool.execute(
    'INSERT INTO marcacoes (usuario_id,data,tipo,hora,status) VALUES (?,?,?,?,?)', [id, data, tipo, hora, status]);
  const status = async () => Object.fromEntries((await a.pool.query('SELECT tipo,status FROM marcacoes'))[0].map((l) => [l.tipo, l.status]));
  return { ...a, id, s, chamadas, marcar, status };
}
const agora = { data: '2026-12-10', hora: '10:00' };

test('dispara só o horário do minuto com a configuração do usuário', async (t) => {
  const c = await cenario(t);
  await c.marcar('ENTRADA', '10:00'); await c.marcar('SAIDA', '17:00');
  await c.s.executar(agora);
  assert.deepEqual(await c.status(), { ENTRADA: 'ENVIADO', SAIDA: 'AGENDADO' });
  assert.deepEqual(c.chamadas, [CFG]);
});
test('não dispara o mesmo horário em outra data', async (t) => {
  const c = await cenario(t); await c.marcar('ENTRADA', '10:00', '2026-12-11');
  await c.s.executar(agora);
  assert.equal(c.chamadas.length, 0);
});
test('execuções simultâneas disparam uma única vez', async (t) => {
  const c = await cenario(t); await c.marcar('ENTRADA', '10:00');
  await Promise.all([c.s.executar(agora), c.s.executar(agora), c.s.executar(agora)]);
  assert.equal(c.chamadas.length, 1);
});
test('tolera um minuto de atraso do relógio', async (t) => {
  const c = await cenario(t); await c.marcar('ENTRADA', '09:59');
  await c.s.executar(agora);
  assert.deepEqual(await c.status(), { ENTRADA: 'ENVIADO' });
});
test('mais atrasado que isso vira PERDIDO e não é enviado', async (t) => {
  const c = await cenario(t); await c.marcar('ENTRADA', '09:58'); await c.marcar('SAIDA', '17:00', '2026-12-09');
  await c.s.executar(agora);
  assert.deepEqual(await c.status(), { ENTRADA: 'PERDIDO', SAIDA: 'PERDIDO' });
  assert.equal(c.chamadas.length, 0);
});
test('meia-noite não marca como perdido o horário de 00:00', async (t) => {
  const c = await cenario(t); await c.marcar('ENTRADA', '00:00');
  await c.s.executar({ data: '2026-12-10', hora: '00:00' });
  assert.deepEqual(await c.status(), { ENTRADA: 'ENVIADO' });
});
test('23:59 ainda sai se o ciclo só rodar à meia-noite', async (t) => {
  const c = await cenario(t); await c.marcar('SAIDA', '23:59', '2026-12-10');
  await c.s.executar({ data: '2026-12-11', hora: '00:00' });
  assert.deepEqual(await c.status(), { SAIDA: 'ENVIADO' });
});
test('erro do Tangerino grava FALHA com motivo e não repete', async (t) => {
  let n = 0;
  const c = await cenario(t, { registrar: async () => { n++; throw new Error('Tangerino respondeu HTTP 500.'); } });
  await c.marcar('ENTRADA', '10:00');
  await c.s.executar(agora); await c.s.executar(agora);
  const [[l]] = await c.pool.query('SELECT status,mensagem FROM marcacoes');
  assert.deepEqual([l.status, l.mensagem, n], ['FALHA', 'Tangerino respondeu HTTP 500.', 1]);
});
test('sem configuração grava FALHA', async (t) => {
  const c = await cenario(t, { config: false }); await c.marcar('ENTRADA', '10:00');
  await c.s.executar(agora);
  assert.deepEqual(await c.status(), { ENTRADA: 'FALHA' });
});
test('falha de um usuário não impede outro', async (t) => {
  const c = await cenario(t);
  const semCfg = await c.usuario('bia@x.com');
  await c.pool.execute("INSERT INTO marcacoes (usuario_id,data,tipo,hora) VALUES (?,'2026-12-10','ALMOCO','10:00')", [semCfg]);
  await c.marcar('ENTRADA', '10:00');
  await c.s.executar(agora);
  assert.deepEqual(await c.status(), { ALMOCO: 'FALHA', ENTRADA: 'ENVIADO' });
});
test('usuário bloqueado não dispara', async (t) => {
  const c = await cenario(t); await c.marcar('ENTRADA', '10:00');
  await c.pool.execute('UPDATE usuarios SET ativo=0 WHERE id=?', [c.id]);
  await c.s.executar(agora);
  assert.equal(c.chamadas.length, 0);
});
test('envio interrompido (queda do servidor) vira FALHA para conferência', async (t) => {
  const c = await cenario(t); await c.marcar('ENTRADA', '09:30', '2026-12-10', 'ENVIANDO');
  await c.pool.query('UPDATE marcacoes SET processado_em = UTC_TIMESTAMP() - INTERVAL 11 MINUTE');
  await c.s.executar(agora);
  assert.deepEqual(await c.status(), { ENTRADA: 'FALHA' });
});
