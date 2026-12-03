const FUSO = 'America/Sao_Paulo';
const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** Data e hora de parede em São Paulo, independente do fuso do servidor. */
function agoraSP(instante = new Date()) {
  const p = Object.fromEntries(fmt.formatToParts(instante).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

module.exports = { agoraSP, FUSO };
