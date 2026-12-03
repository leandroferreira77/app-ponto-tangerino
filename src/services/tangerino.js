const LOGIN = '/?wicket:interface=:1:body:loginForm::IFormSubmitListener::';

/** Porte de TangerinoAuthService + TangerinoPontoService; a sessão vive só durante a chamada. */
function criarTangerino({ baseUrl, modo }) {
  const origem = new URL(baseUrl).origin;

  async function chamar(url, opcoes) {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000), ...opcoes });
    return { status: r.status, tipo: r.headers.get('content-type') || '', cookies: r.headers.getSetCookie(), corpo: await r.text() };
  }

  async function autenticar(cfg) {
    const r = await chamar(baseUrl + LOGIN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: origem, referer: `${baseUrl}/` },
      body: new URLSearchParams({ username: cfg.empregador, password: cfg.pin }).toString(),
    });
    const jarra = new Map();
    for (const c of r.cookies) {
      const par = c.split(';')[0];
      const i = par.indexOf('=');
      if (i > 0) jarra.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
    }
    if (!jarra.size) throw new Error('Tangerino não devolveu sessão. Confira empregador e PIN.');
    return [...jarra].map(([n, v]) => `${n}=${v}`).join('; ');
  }

  function conferir(r) {
    if (r.status < 200 || r.status > 299) throw new Error(`Tangerino respondeu HTTP ${r.status}.`);
    if (/html/i.test(r.tipo) || /^\s*<(!doctype|html)/i.test(r.corpo)) {
      throw new Error('Tangerino devolveu uma página em vez da confirmação.');
    }
    let json;
    try { json = JSON.parse(r.corpo); } catch { return; }
    if (json && (json.success === false || json.sucesso === false || json.error || json.erro)) {
      throw new Error(`Tangerino recusou: ${json.mensagem || json.message || json.msg || json.erro || json.error || 'sem detalhe'}`);
    }
  }

  return {
    modo,
    async registrar(cfg) {
      if (modo !== 'real') return { status: 'SIMULADO', mensagem: 'Modo simulação: nada foi enviado.' };

      const ocultar = (s) => String(s).split(cfg.pin).join('****');
      try {
        const cookie = await autenticar(cfg);
        const comuns = {
          'content-type': 'application/json; charset=UTF-8',
          empregador: cfg.empregador, pin: cfg.pin, accept: '*/*', cookie,
        };
        const caminho = `empregador/${encodeURIComponent(cfg.empregador)}/pin/${encodeURIComponent(cfg.pin)}`;

        await chamar(`${baseUrl}/ws/fingerprintWS/funcionario/${caminho}`, { headers: comuns });
        await chamar(`${baseUrl}/ws/autorizaDipositivoWS/verifica/web/${caminho}`, {
          method: 'POST', headers: { ...comuns, funcionarioid: cfg.funcionarioId }, body: '{"deviceId": null}',
        });
        const r = await chamar(`${baseUrl}/ws/pontoWS/ponto/sincronizacaoPontos/1.2`, {
          method: 'POST',
          headers: { ...comuns, funcionarioid: cfg.funcionarioId, authorization: cfg.authorization },
          body: JSON.stringify({
            horaInicio: '', deviceId: null, offline: 'false', codigoEmpregador: cfg.empregador, pin: cfg.pin,
            horaFim: '', tipo: 'WEB', foto: '', intervalo: '', validFingerprint: false,
            versao: 'registra-ponto-fingerprint', plataforma: 'WEB',
            funcionarioId: Number(cfg.funcionarioId), idAtividade: Number(cfg.idAtividade),
            latitude: null, longitude: null, recaptcha: null,
          }),
        });
        conferir(r);
        return { status: 'ENVIADO', mensagem: ocultar(r.corpo).slice(0, 400) };
      } catch (e) {
        const m = /Tangerino/.test(e.message) ? e.message : `Falha de comunicação com o Tangerino: ${e.message}`;
        throw new Error(ocultar(m).slice(0, 400));
      }
    },
  };
}

module.exports = { criarTangerino };
