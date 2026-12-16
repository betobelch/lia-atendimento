import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Central } from '../src/conversas.js';
import { lerResposta, FRASE_ENCAMINHAMENTO } from '../src/lia.js';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const clientes = [{ id: 'ana', nome: 'Ana Teste', canal: 'whatsapp', contato: '-', memoria: ['Interesse no D4.'] }];

// Lia de mentira: guarda o que recebeu e responde o que o teste mandar.
function liaFalsa(resposta = { mensagens: ['oi'], encaminhar: false, motivo: '', novasInformacoes: [] }, demoraMs = 30) {
  const chamadas = [];
  return {
    chamadas, descricao: 'falsa', simulada: true,
    responder({ historico, signal }) {
      chamadas.push(historico);
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => resolve(typeof resposta === 'function' ? resposta(historico) : resposta), demoraMs);
        signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('abortado')); });
      });
    },
  };
}

test('mensagens seguidas viram uma resposta só, com todas juntas', async () => {
  const lia = liaFalsa();
  const c = new Central({ clientes, lia, esperaMs: 60 });
  c.enviarCliente('ana', 'oi');
  await esperar(20);
  c.enviarCliente('ana', 'quero estudar em Portugal');
  await esperar(20);
  c.enviarCliente('ana', 'em Coimbra');
  await esperar(160);
  assert.equal(lia.chamadas.length, 1);
  assert.deepEqual(lia.chamadas[0], [{ role: 'user', content: 'oi\nquero estudar em Portugal\nem Coimbra' }]);
  assert.equal(c.publico()[0].mensagens.filter((m) => m.autor === 'lia').length, 1);
});

test('mensagem nova durante a resposta descarta a resposta e refaz com tudo', async () => {
  const lia = liaFalsa(undefined, 80);
  const c = new Central({ clientes, lia, esperaMs: 20 });
  c.enviarCliente('ana', 'primeira');
  await esperar(50); // a Lia já está pensando
  c.enviarCliente('ana', 'segunda');
  await esperar(200);
  assert.equal(lia.chamadas.length, 2);
  assert.equal(lia.chamadas[1][0].content, 'primeira\nsegunda');
  assert.equal(c.publico()[0].mensagens.filter((m) => m.autor === 'lia').length, 1);
});

test('consultor assumindo durante a resposta: a Lia não manda nada', async () => {
  const lia = liaFalsa(undefined, 80);
  const c = new Central({ clientes, lia, esperaMs: 10 });
  c.enviarCliente('ana', 'oi');
  await esperar(40);
  c.assumir('ana');
  await esperar(150);
  const conv = c.publico()[0];
  assert.equal(conv.modo, 'consultor');
  assert.equal(conv.mensagens.filter((m) => m.autor === 'lia').length, 0);
  c.enviarCliente('ana', 'alguém aí?');
  await esperar(80);
  assert.equal(lia.chamadas.length, 1, 'a Lia foi chamada com consultor na conversa');
});

test('encaminhamento: a Lia para de responder até devolverem a conversa', async () => {
  const lia = liaFalsa({ mensagens: [FRASE_ENCAMINHAMENTO], encaminhar: true, motivo: 'Pediu uma pessoa.', novasInformacoes: [] });
  const c = new Central({ clientes, lia, esperaMs: 10 });
  c.enviarCliente('ana', 'quero falar com uma pessoa');
  await esperar(80);
  let conv = c.publico()[0];
  assert.equal(conv.modo, 'aguardando');
  assert.equal(conv.motivo, 'Pediu uma pessoa.');
  c.enviarCliente('ana', 'oi?');
  await esperar(80);
  assert.equal(lia.chamadas.length, 1);
  c.devolver('ana');
  await esperar(80);
  assert.equal(lia.chamadas.length, 2, 'ao devolver, a Lia responde a mensagem pendente');
});

test('mensagens do consultor entram no histórico marcadas', async () => {
  const lia = liaFalsa();
  const c = new Central({ clientes, lia, esperaMs: 10 });
  c.enviarConsultor('ana', 'Olá, sou o consultor.');
  c.enviarCliente('ana', 'oi');
  c.devolver('ana');
  await esperar(80);
  const h = lia.chamadas[0];
  assert.deepEqual(h.map((m) => m.role), ['user']);
  c.enviarCliente('ana', 'e agora?');
  await esperar(80);
  assert.ok(lia.chamadas[1].some((m) => m.role === 'assistant'));
});

test('dados sensíveis são removidos antes de chegar à Lia', async () => {
  const lia = liaFalsa();
  const c = new Central({ clientes, lia, esperaMs: 10 });
  c.enviarCliente('ana', 'meu passaporte é FZ123456');
  await esperar(80);
  assert.ok(!JSON.stringify(lia.chamadas).includes('FZ123456'));
  assert.ok(!JSON.stringify(c.publico()).includes('FZ123456'));
  assert.equal(c.publico()[0].mensagens[0].removidos.length, 1);
});

test('erro da API vira aviso para o operador, sem mensagem ao cliente', async () => {
  const lia = { descricao: 'x', simulada: false, responder: async () => { throw new Error('sem rede'); } };
  const c = new Central({ clientes, lia, esperaMs: 10 });
  c.enviarCliente('ana', 'oi');
  await esperar(60);
  const conv = c.publico()[0];
  assert.equal(conv.mensagens.filter((m) => m.autor === 'lia').length, 0);
  assert.equal(conv.erro, 'sem rede');
  assert.equal(conv.mensagens.at(-1).tipo, 'erro');
});

test('recusa da IA: frase de encaminhamento e conversa para um consultor', async () => {
  const lia = liaFalsa({ recusa: true, motivo: 'teste' });
  const c = new Central({ clientes, lia, esperaMs: 10 });
  c.enviarCliente('ana', 'oi');
  await esperar(80);
  const conv = c.publico()[0];
  assert.equal(conv.modo, 'aguardando');
  assert.equal(conv.mensagens.find((m) => m.autor === 'lia').texto, FRASE_ENCAMINHAMENTO);
});

test('nova conversa leva o que foi aprendido para a memória', async () => {
  const lia = liaFalsa({ mensagens: ['ok'], encaminhar: false, motivo: '', novasInformacoes: ['Começa o mestrado em setembro.'] });
  const c = new Central({ clientes, lia, esperaMs: 10 });
  c.enviarCliente('ana', 'começo em setembro');
  await esperar(80);
  assert.deepEqual(c.publico()[0].aprendido, ['Começa o mestrado em setembro.']);
  c.novaConversa('ana');
  const conv = c.publico()[0];
  assert.equal(conv.mensagens.length, 0);
  assert.ok(conv.cliente.memoria.includes('Começa o mestrado em setembro.'));
  assert.ok(conv.cliente.memoria.includes('Interesse no D4.'));
});

test('lerResposta: valida, limita a 3 mensagens e garante a frase de encaminhamento', () => {
  const r = lerResposta(JSON.stringify({ mensagens: ['a', 'b', 'c', 'd'], encaminhar_para_humano: true, motivo_encaminhamento: ' urgente ', novas_informacoes_do_cliente: [] }));
  assert.equal(r.mensagens.length, 4); // 3 + a frase obrigatória
  assert.equal(r.mensagens.at(-1), FRASE_ENCAMINHAMENTO);
  assert.equal(r.motivo, 'urgente');
  assert.throws(() => lerResposta('não é json'));
  assert.throws(() => lerResposta(JSON.stringify({ mensagens: 'oi' })));
});
