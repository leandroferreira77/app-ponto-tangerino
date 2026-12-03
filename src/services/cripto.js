const crypto = require('node:crypto');

/** AES-256-GCM; a chave são 32 bytes em hexadecimal. */
function criarCripto(chaveHex) {
  if (!/^[0-9a-f]{64}$/i.test(chaveHex || '')) {
    throw new Error('ENCRYPTION_KEY deve ter 64 caracteres hexadecimais.');
  }
  const chave = Buffer.from(chaveHex, 'hex');
  return {
    cifrar(texto) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', chave, iv);
      const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
      return [iv, c.getAuthTag(), dados].map((b) => b.toString('base64')).join('.');
    },
    decifrar(valor) {
      const [iv, tag, dados] = valor.split('.').map((s) => Buffer.from(s, 'base64'));
      const d = crypto.createDecipheriv('aes-256-gcm', chave, iv, { authTagLength: 16 });
      d.setAuthTag(tag);
      return Buffer.concat([d.update(dados), d.final()]).toString('utf8');
    },
  };
}

module.exports = { criarCripto };
