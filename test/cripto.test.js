const test = require('node:test');
const assert = require('node:assert/strict');
const { criarCripto } = require('../src/services/cripto');
const c = criarCripto('a'.repeat(64));

test('decifra o que cifrou', () => assert.equal(c.decifrar(c.cifrar('pin-ç-123')), 'pin-ç-123'));
test('não grava o texto puro nem repete a saída', () => {
  const a = c.cifrar('9880');
  assert.ok(!a.includes('9880'));
  assert.notEqual(a, c.cifrar('9880'));
});
test('recusa conteúdo adulterado', () => {
  const [iv, tag, d] = c.cifrar('9880').split('.');
  const outro = Buffer.from(d, 'base64'); outro[0] ^= 1;
  assert.throws(() => c.decifrar([iv, tag, outro.toString('base64')].join('.')));
});
test('recusa chave fora do formato', () => assert.throws(() => criarCripto('curta'), /ENCRYPTION_KEY/));
