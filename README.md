# Ponto

Agenda de ponto por usuário, com envio ao Tangerino a cada minuto (fuso de São Paulo).

## Uso
```bash
npm install
npm run criar-admin   # cria as tabelas e o primeiro SUPER_ADMIN
npm start
```

## Regras
- De hoje até 31/12/2100; nada retroativo. Para hoje, vale o minuto atual ou depois.
- Dia futuro exige os quatro horários, em ordem crescente.
- Marcações de hoje podem ir para o minuto atual ou depois, menos a que está em envio. Alterar uma `ENVIADO` não apaga o
  registro no Tangerino: agenda um novo (a tela pede confirmação). Falha não é reenviada, para não duplicar ponto.
- Atraso de até um minuto ainda é enviado; acima disso vira `PERDIDO`.

## Modo e scheduler
- `TANGERINO_MODO=simulacao` não envia nada e marca como `SIMULADO`. Use `real` para registrar.
- Só uma instância deve ter o scheduler ativo por banco. Nas demais, `SCHEDULER_ATIVO=false`:
  uma instância em simulação consumiria os horários da instância real.

## Testes
Apagam as tabelas do banco de teste; nunca use o de produção.
```bash
docker run -d --rm --name ponto_teste_db -e MARIADB_ROOT_PASSWORD=teste -e MARIADB_DATABASE=ponto_teste -p 127.0.0.1:3399:3306 mariadb:11.8
npm test
```
