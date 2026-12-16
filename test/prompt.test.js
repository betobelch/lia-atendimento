import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { montarPromptFixo, montarMemoria, lerBase, lerConfig, RAIZ } from '../src/prompt.js';

test('as 10 bases entram no prompt no lugar do marcador, com o nome da assessoria', () => {
  const config = lerConfig();
  const p = montarPromptFixo(config);
  assert.equal(lerBase().length, 10);
  assert.ok(!p.includes('[COLE AQUI'), 'marcador da base ficou no prompt');
  assert.ok(!p.includes('[NOME DA ASSESSORIA]'), 'marcador do nome ficou no prompt');
  assert.ok(p.includes(`assistente virtual de atendimento comercial da ${config.assessoria}`));
  for (const trecho of ['### 2. Serviços', '### 3. Preços de referência', '### 9. Perguntas frequentes', 'R$ 390']) assert.ok(p.includes(trecho), trecho);
  assert.ok(p.indexOf('## Base de conhecimento') < p.indexOf('### 1. Sobre a assessoria'));
  assert.ok(p.indexOf('### 10.') < p.indexOf('## Exemplo de atendimento'));
  assert.ok(p.includes('"encaminhar_para_humano"'));
});

test('o resto do prompt original fica igual', () => {
  const original = readFileSync(`${RAIZ}/prompt/lia.md`, 'utf8');
  const p = montarPromptFixo(lerConfig());
  for (const linha of original.split('\n').filter((l) => l.trim() && !l.includes('[COLE AQUI') && !l.includes('[NOME DA ASSESSORIA]'))) {
    assert.ok(p.includes(linha.trim()), `linha sumiu: ${linha}`);
  }
});

test('memória: primeiro contato e cliente que já conversou', () => {
  assert.match(montarMemoria({ nome: 'Rafael', canal: 'instagram', memoria: [] }), /primeiro contato/);
  const m = montarMemoria({ nome: 'Mariana', canal: 'whatsapp', memoria: ['Interesse no visto D7.'] });
  assert.match(m, /WhatsApp/);
  assert.match(m, /- Interesse no visto D7\./);
});
