const test = require('node:test');
const assert = require('node:assert/strict');
const { ambiente, SENHA, CFG, DIA } = require('./apoio');

test('login: senha errada e e-mail inexistente dão a mesma resposta', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const r1 = (await a.entrar('ana@x.com', 'errada')).login;
  const r2 = (await a.entrar('nao@x.com', 'errada')).login;
  assert.equal(r1.status, 401);
  assert.deepEqual(r1.json, r2.json);
});
test('login: cookie é HttpOnly e SameSite', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = (await a.entrar('ANA@x.com ')).login.headers.getSetCookie()[0];
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Lax/);
});
test('login: excesso de tentativas é bloqueado', async (t) => {
  const a = await ambiente(t, { limiteLogin: 2 });
  for (let i = 0; i < 2; i++) await a.entrar('ana@x.com', 'errada');
  assert.equal((await a.entrar('ana@x.com', 'errada')).login.status, 429);
});
test('sem login: página vai para /login e API dá 401', async (t) => {
  const a = await ambiente(t);
  const p = await a.cliente().get('/');
  assert.equal(p.status, 302); assert.equal(p.headers.get('location'), '/login');
  assert.equal((await a.cliente().get('/api/calendario?mes=2026-12')).status, 401);
});
test('escrita sem o cabeçalho da aplicação é recusada (CSRF)', async (t) => {
  const a = await ambiente(t);
  assert.equal((await a.cliente().post('/api/login', { email: 'a', senha: 'b' }, { 'x-requested-with': '' })).status, 403);
});
test('usuário bloqueado perde a sessão aberta', async (t) => {
  const a = await ambiente(t); const id = await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com');
  await a.pool.execute('UPDATE usuarios SET ativo=0 WHERE id=?', [id]);
  assert.equal((await c.get('/api/configuracoes')).status, 401);
});
test('USUARIO não acessa telas nem APIs de administração', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com');
  for (const u of ['/admin/usuarios', '/admin/lancamentos', '/api/admin/usuarios', '/api/admin/lancamentos?mes=2026-12']) {
    assert.equal((await c.get(u)).status, 403, u);
  }
});
test('páginas renderizam para os dois perfis', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com'); await a.usuario('adm@x.com', 'SUPER_ADMIN');
  assert.equal((await a.cliente().get('/login')).status, 200);
  const u = await a.entrar('ana@x.com');
  for (const p of ['/', '/configuracoes']) assert.equal((await u.get(p)).status, 200, p);
  const adm = await a.entrar('adm@x.com');
  for (const p of ['/', '/configuracoes', '/admin/usuarios', '/admin/lancamentos']) assert.equal((await adm.get(p)).status, 200, p);
});
test('configurações: idAtividade começa em 6', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  assert.equal((await (await a.entrar('ana@x.com')).get('/api/configuracoes')).json.idAtividade, 6);
});
test('configurações: salva, altera idAtividade e nunca devolve o PIN', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com');
  assert.equal((await c.put('/api/configuracoes', { ...CFG, idAtividade: 9 })).status, 200);
  const r = await c.get('/api/configuracoes');
  assert.equal(r.json.idAtividade, 9);
  assert.equal(r.json.pinInformado, true);
  assert.ok(!r.texto.includes('4321'));
});
test('configurações: PIN e authorization ficam cifrados no banco', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  await (await a.entrar('ana@x.com')).put('/api/configuracoes', CFG);
  const [[l]] = await a.pool.query('SELECT * FROM configuracoes_tangerino');
  assert.ok(!JSON.stringify(l).includes('4321') && !JSON.stringify(l).includes('Basic abc'));
  assert.equal(a.cripto.decifrar(l.pin_cifrado), '4321');
});
test('configurações: PIN em branco mantém o anterior', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com');
  await c.put('/api/configuracoes', CFG);
  assert.equal((await c.put('/api/configuracoes', { ...CFG, pin: '' })).status, 200);
  const [[l]] = await a.pool.query('SELECT pin_cifrado FROM configuracoes_tangerino');
  assert.equal(a.cripto.decifrar(l.pin_cifrado), '4321');
});
test('configurações: recusa valores inválidos', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com');
  for (const ruim of [{ empregador: 'a/b' }, { pin: '' }, { pin: '1 2' }, { funcionarioId: 'abc' }, { authorization: 'a\r\nb' }, { idAtividade: 0 }, { idAtividade: 'x' }]) {
    assert.equal((await c.put('/api/configuracoes', { ...CFG, ...ruim })).status, 422, JSON.stringify(ruim));
  }
});
test('calendário: exige configurações antes de lançar', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const r = await (await a.entrar('ana@x.com')).put('/api/calendario/2026-12-11', { horarios: DIA });
  assert.equal(r.status, 422); assert.match(r.json.erro, /Configurações/);
});
test('calendário: salva, edita e exclui um dia', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com'); await c.put('/api/configuracoes', CFG);
  assert.equal((await c.put('/api/calendario/2026-12-11', { horarios: DIA })).status, 200);
  assert.equal((await c.put('/api/calendario/2026-12-11', { horarios: { ...DIA, SAIDA: '18:00' } })).status, 200);
  const { json } = await c.get('/api/calendario?mes=2026-12');
  assert.deepEqual(json.dias['2026-12-11'].map((m) => m.hora), ['08:00', '12:00', '13:00', '18:00']);
  assert.equal((await c.del('/api/calendario/2026-12-11')).status, 200);
  assert.equal((await c.get('/api/calendario?mes=2026-12')).json.dias['2026-12-11'], undefined);
});
test('calendário: servidor recusa retroativo e após 2100', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com'); await c.put('/api/configuracoes', CFG);
  for (const d of ['2026-12-09', '2026-11-30', '2025-12-11', '2101-01-01']) {
    assert.equal((await c.put(`/api/calendario/${d}`, { horarios: DIA })).status, 422, d);
  }
});
test('calendário: excluir preserva o que já foi processado', async (t) => {
  const a = await ambiente(t); const id = await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com');
  await a.pool.query("INSERT INTO marcacoes (usuario_id,data,tipo,hora,status) VALUES (?,'2026-12-10','ENTRADA','08:00','ENVIANDO'),(?,'2026-12-10','SAIDA','17:00','AGENDADO')", [id, id]);
  assert.equal((await c.del('/api/calendario/2026-12-10')).status, 200);
  assert.deepEqual((await c.get('/api/calendario?mes=2026-12')).json.dias['2026-12-10'].map((m) => m.tipo), ['ENTRADA']);
});
test('calendário: um usuário não vê nem altera o de outro', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com'); await a.usuario('bia@x.com');
  const ana = await a.entrar('ana@x.com'); await ana.put('/api/configuracoes', CFG);
  await ana.put('/api/calendario/2026-12-11', { horarios: DIA });
  const bia = await a.entrar('bia@x.com');
  assert.deepEqual((await bia.get('/api/calendario?mes=2026-12')).json.dias, {});
  await bia.del('/api/calendario/2026-12-11');
  assert.equal((await ana.get('/api/calendario?mes=2026-12')).json.dias['2026-12-11'].length, 4);
});
test('calendário: gravações simultâneas do mesmo dia não quebram', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com'); await c.put('/api/configuracoes', CFG);
  const rs = await Promise.all([1, 2, 3, 4].map(() => c.put('/api/calendario/2026-12-11', { horarios: DIA })));
  assert.deepEqual(rs.map((r) => r.status), [200, 200, 200, 200]);
});
test('senha: troca exige a atual e derruba as outras sessões', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c1 = await a.entrar('ana@x.com'); const c2 = await a.entrar('ana@x.com');
  assert.equal((await c1.put('/api/senha', { atual: 'errada', nova: 'outra-senha-9' })).status, 422);
  const r = await c1.put('/api/senha', { atual: SENHA, nova: 'outra-senha-9' });
  assert.equal(r.status, 200);
  assert.ok(r.headers.getSetCookie().length, 'renova a própria sessão');
  assert.equal((await c2.get('/api/configuracoes')).status, 401);
  assert.equal((await a.entrar('ana@x.com', 'outra-senha-9')).login.status, 200);
});
test('admin: cria usuário que consegue entrar', async (t) => {
  const a = await ambiente(t); await a.usuario('adm@x.com', 'SUPER_ADMIN');
  const adm = await a.entrar('adm@x.com');
  const r = await adm.post('/api/admin/usuarios', { nome: 'Bia', email: 'Bia@X.com', senha: 'senha-nova-1', perfil: 'USUARIO' });
  assert.equal(r.status, 201);
  assert.equal((await a.entrar('bia@x.com', 'senha-nova-1')).login.status, 200);
});
test('admin: recusa e-mail repetido, senha curta e perfil desconhecido', async (t) => {
  const a = await ambiente(t); await a.usuario('adm@x.com', 'SUPER_ADMIN');
  const adm = await a.entrar('adm@x.com');
  const b = { nome: 'Bia', email: 'bia@x.com', senha: 'senha-nova-1', perfil: 'USUARIO' };
  for (const r of [{ email: 'ADM@x.com' }, { senha: '123' }, { perfil: 'ROOT' }, { email: 'x' }, { nome: ' ' }]) {
    assert.equal((await adm.post('/api/admin/usuarios', { ...b, ...r })).status, 422, JSON.stringify(r));
  }
});
test('admin: não bloqueia nem rebaixa a si mesmo', async (t) => {
  const a = await ambiente(t); const id = await a.usuario('adm@x.com', 'SUPER_ADMIN');
  const adm = await a.entrar('adm@x.com');
  const b = { nome: 'Adm', email: 'adm@x.com', perfil: 'SUPER_ADMIN', ativo: true };
  assert.equal((await adm.put(`/api/admin/usuarios/${id}`, { ...b, ativo: false })).status, 422);
  assert.equal((await adm.put(`/api/admin/usuarios/${id}`, { ...b, perfil: 'USUARIO' })).status, 422);
});
test('admin: redefinir senha derruba a sessão do usuário', async (t) => {
  const a = await ambiente(t); await a.usuario('adm@x.com', 'SUPER_ADMIN'); const id = await a.usuario('ana@x.com');
  const ana = await a.entrar('ana@x.com'); const adm = await a.entrar('adm@x.com');
  const r = await adm.put(`/api/admin/usuarios/${id}`, { nome: 'Ana', email: 'ana@x.com', perfil: 'USUARIO', ativo: true, senha: 'redefinida-1' });
  assert.equal(r.status, 200);
  assert.equal((await ana.get('/api/configuracoes')).status, 401);
});
test('admin: lista lançamentos de todos sem dados sensíveis', async (t) => {
  const a = await ambiente(t); await a.usuario('adm@x.com', 'SUPER_ADMIN'); await a.usuario('ana@x.com');
  const ana = await a.entrar('ana@x.com'); await ana.put('/api/configuracoes', CFG);
  await ana.put('/api/calendario/2026-12-11', { horarios: DIA });
  const r = await (await a.entrar('adm@x.com')).get('/api/admin/lancamentos?mes=2026-12');
  assert.equal(r.json.length, 4);
  assert.equal(r.json[0].email, 'ana@x.com');
  assert.ok(!r.texto.includes('cifrado') && !r.texto.includes('senha'));
});
test('calendário: sem mês informado usa o mês corrente do servidor', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const r = await (await a.entrar('ana@x.com')).get('/api/calendario');
  assert.equal(r.status, 200); assert.equal(r.json.mes, '2026-12');
});
test('calendário: salva e lê de volta meses futuros até 2100', async (t) => {
  const a = await ambiente(t); await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com'); await c.put('/api/configuracoes', CFG);
  for (const d of ['2027-01-04', '2100-12-31']) {
    assert.equal((await c.put(`/api/calendario/${d}`, { horarios: DIA })).status, 200, d);
    assert.equal((await c.get(`/api/calendario?mes=${d.slice(0, 7)}`)).json.dias[d].length, 4, d);
  }
});
test('calendário: horário simulado que passou volta a ser agendado com novo horário', async (t) => {
  const a = await ambiente(t); const id = await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com'); await c.put('/api/configuracoes', CFG);
  await a.pool.query("INSERT INTO marcacoes (usuario_id,data,tipo,hora,status,mensagem,processado_em) VALUES (?,'2026-12-10','ENTRADA','08:05','SIMULADO','nada enviado',NOW())", [id]);
  assert.equal((await c.put('/api/calendario/2026-12-10', { horarios: { ENTRADA: '10:00', ALMOCO: '12:05' } })).status, 200);
  const [[l]] = await a.pool.query("SELECT hora,status,mensagem,processado_em FROM marcacoes WHERE tipo='ENTRADA'");
  assert.deepEqual(l, { hora: '10:00', status: 'AGENDADO', mensagem: null, processado_em: null });
});
test('calendário: excluir hoje apaga até o enviado e mantém o que está em envio', async (t) => {
  const a = await ambiente(t); const id = await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com');
  await a.pool.query(`INSERT INTO marcacoes (usuario_id,data,tipo,hora,status) VALUES
    (?,'2026-12-10','ENTRADA','08:00','ENVIANDO'),(?,'2026-12-10','ALMOCO','09:00','ENVIADO'),(?,'2026-12-09','SAIDA','17:00','PERDIDO')`, [id, id, id]);
  await c.del('/api/calendario/2026-12-10');
  const [l] = await a.pool.query('SELECT data,tipo FROM marcacoes ORDER BY id');
  assert.deepEqual(l.map((x) => x.tipo), ['ENTRADA', 'SAIDA']);
});
test('calendário: horário enviado alterado volta a ser agendado para novo envio', async (t) => {
  const a = await ambiente(t); const id = await a.usuario('ana@x.com');
  const c = await a.entrar('ana@x.com'); await c.put('/api/configuracoes', CFG);
  await a.pool.query("INSERT INTO marcacoes (usuario_id,data,tipo,hora,status,mensagem) VALUES (?,'2026-12-10','ENTRADA','08:05','ENVIADO','ok')", [id]);
  assert.equal((await c.put('/api/calendario/2026-12-10', { horarios: { ENTRADA: '10:30' } })).status, 200);
  const [[l]] = await a.pool.query('SELECT hora,status,mensagem FROM marcacoes');
  assert.deepEqual(l, { hora: '10:30', status: 'AGENDADO', mensagem: null });
});
