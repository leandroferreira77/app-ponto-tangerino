const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { criarTangerino } = require('../src/services/tangerino');

const cfg = { empregador: 'EMP1', pin: '4321', funcionarioId: '777', authorization: 'Basic abc', idAtividade: 6 };

// Servidor HTTP real imitando as rotas do Tangerino usadas pela API Java.
async function falso(t, { cookies = ['JSESSIONID=x1; Path=/', 'AWSALB=y2; Path=/'], status = 200, corpo = '{"ok":1}', tipo = 'application/json' } = {}) {
  const pedidos = [];
  const s = http.createServer((req, res) => {
    let b = '';
    req.on('data', (d) => (b += d)).on('end', () => {
      pedidos.push({ metodo: req.method, url: req.url, headers: req.headers, corpo: b });
      if (req.url.includes('loginForm')) { res.writeHead(302, { 'set-cookie': cookies, location: '/x' }); return res.end(); }
      if (req.url.includes('pontoWS')) { res.writeHead(status, { 'content-type': tipo }); return res.end(corpo); }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}');
    });
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => s.close());
  return { pedidos, api: criarTangerino({ baseUrl: `http://127.0.0.1:${s.address().port}/Tangerino`, modo: 'real' }) };
}

test('faz login, fingerprint, autorização e ponto nesta ordem', async (t) => {
  const { pedidos, api } = await falso(t);
  await api.registrar(cfg);
  assert.deepEqual(pedidos.map((p) => p.metodo), ['POST', 'GET', 'POST', 'POST']);
  assert.equal(pedidos[0].corpo, 'username=EMP1&password=4321');
  assert.equal(pedidos[1].url, '/Tangerino/ws/fingerprintWS/funcionario/empregador/EMP1/pin/4321');
  assert.equal(pedidos[2].url, '/Tangerino/ws/autorizaDipositivoWS/verifica/web/empregador/EMP1/pin/4321');
  assert.equal(pedidos[3].url, '/Tangerino/ws/pontoWS/ponto/sincronizacaoPontos/1.2');
});
test('envia cookies da sessão e authorization do usuário', async (t) => {
  const { pedidos, api } = await falso(t);
  await api.registrar(cfg);
  assert.equal(pedidos[3].headers.cookie, 'JSESSIONID=x1; AWSALB=y2');
  assert.equal(pedidos[3].headers.authorization, 'Basic abc');
  assert.equal(pedidos[3].headers.funcionarioid, '777');
});
test('corpo do ponto é igual ao PontoRequest da API Java', async (t) => {
  const { pedidos, api } = await falso(t);
  await api.registrar({ ...cfg, idAtividade: 9 });
  assert.deepEqual(JSON.parse(pedidos[3].corpo), {
    horaInicio: '', deviceId: null, offline: 'false', codigoEmpregador: 'EMP1', pin: '4321', horaFim: '',
    tipo: 'WEB', foto: '', intervalo: '', validFingerprint: false, versao: 'registra-ponto-fingerprint',
    plataforma: 'WEB', funcionarioId: 777, idAtividade: 9, latitude: null, longitude: null, recaptcha: null,
  });
});
test('cookie expirado com o mesmo nome não duplica', async (t) => {
  const { pedidos, api } = await falso(t, { cookies: ['A=1', 'A=2'] });
  await api.registrar(cfg);
  assert.equal(pedidos[3].headers.cookie, 'A=2');
});
test('sucesso devolve ENVIADO', async (t) => {
  const { api } = await falso(t);
  assert.equal((await api.registrar(cfg)).status, 'ENVIADO');
});
test('retorno não expõe o PIN', async (t) => {
  const { api } = await falso(t, { corpo: '{"pin":"4321"}' });
  assert.ok(!(await api.registrar(cfg)).mensagem.includes('4321'));
});
for (const [nome, op] of [
  ['HTTP 500', { status: 500 }],
  ['redirecionamento', { status: 302, corpo: '' }],
  ['página HTML', { tipo: 'text/html', corpo: '<html>login</html>' }],
  ['success false', { corpo: '{"success":false,"mensagem":"PIN inválido"}' }],
  ['sem cookies', { cookies: [] }],
]) {
  test(`falha quando há ${nome}`, async (t) => {
    const { api } = await falso(t, op);
    await assert.rejects(api.registrar(cfg), /Tangerino/);
  });
}
test('modo simulação não faz nenhuma requisição', async () => {
  const api = criarTangerino({ baseUrl: 'http://127.0.0.1:1', modo: 'simulacao' });
  assert.equal((await api.registrar(cfg)).status, 'SIMULADO');
});
