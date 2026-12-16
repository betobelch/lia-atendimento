import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removerSensiveis } from '../src/sensivel.js';

test('remove passaporte, CPF, documento, dados bancários e cartão', () => {
  const casos = [
    ['meu passaporte é FZ123456', 'passaporte'],
    ['CPF 123.456.789-09', 'CPF'],
    ['passaporte nº GH 654321', 'documento'],
    ['agência 1234 conta 56789-0', 'dados bancários'],
    ['cartão 4111 1111 1111 1111', 'cartão'],
    ['IBAN PT50 0002 0123 1234 5678 9015 4', 'IBAN'],
    ['meu RG: 12.345.678-9', 'documento'],
  ];
  for (const [texto, tipo] of casos) {
    const r = removerSensiveis(texto);
    assert.ok(r.removidos.length > 0, `não removeu: ${texto}`);
    assert.ok(r.texto.includes('[dado sensível removido'), r.texto);
    assert.ok(!/\d{4}/.test(r.texto.replace(/\[dado sensível removido: [^\]]+\]/g, '')), `sobrou número em: ${r.texto} (${tipo})`);
  }
});

test('não mexe em mensagens comuns, datas, valores e telefone', () => {
  for (const texto of ['quero ir em março de 2027', 'tenho dois filhos de 6 e 9 anos', 'ganho uns 3.500 dólares por mês', 'meu whats é 11987654321', 'oi, tudo bem?']) {
    const r = removerSensiveis(texto);
    assert.deepEqual(r.removidos, [], texto);
    assert.equal(r.texto, texto);
  }
});
