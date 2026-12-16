import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarServidor } from '../src/servidor.js';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test('servidor no modo simulado: tela, eventos, mensagens, encaminhamento e segurança', async () => {
  const { servidor } = criarServidor({ simulada: true, esperaMs: 50, atrasoSimuladaMs: 20 });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const post = (caminho, corpo, tipo = 'application/json') => fetch(base + caminho, { method: 'POST', headers: { 'Content-Type': tipo }, body: JSON.stringify(corpo) });
  try {
    const pagina = await fetch(base + '/');
    assert.equal(pagina.status, 200);
    assert.match(pagina.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal((await fetch(base + '/../package.json')).status, 404);

    const estado = await (await fetch(base + '/api/estado')).json();
    assert.equal(estado.conversas.length, 5);
    assert.equal(estado.simulada, true);

    assert.equal((await post('/api/conversas/rafael/cliente', { texto: 'oi' }, 'text/plain')).status, 415);
    assert.equal((await post('/api/conversas/ninguem/cliente', { texto: 'oi' })).status, 404);
    assert.equal((await post('/api/conversas/rafael/cliente', { texto: '   ' })).status, 400);

    assert.equal((await post('/api/conversas/rafael/cliente', { texto: 'oi, quero morar em Portugal' })).status, 200);
    await esperar(200);
    let rafael = (await (await fetch(base + '/api/estado')).json()).conversas.find((c) => c.id === 'rafael');
    assert.ok(rafael.mensagens.some((m) => m.autor === 'lia'), 'a Lia simulada não respondeu');

    await post('/api/conversas/rafael/cliente', { texto: 'quero falar com uma pessoa' });
    await esperar(200);
    rafael = (await (await fetch(base + '/api/estado')).json()).conversas.find((c) => c.id === 'rafael');
    assert.equal(rafael.modo, 'aguardando');

    await post('/api/conversas/rafael/assumir', {});
    await post('/api/conversas/rafael/consultor', { texto: 'Oi Rafael, aqui é o consultor.' });
    rafael = (await (await fetch(base + '/api/estado')).json()).conversas.find((c) => c.id === 'rafael');
    assert.equal(rafael.modo, 'consultor');
    assert.equal(rafael.mensagens.at(-1).autor, 'consultor');

    await post('/api/reiniciar', {});
    rafael = (await (await fetch(base + '/api/estado')).json()).conversas.find((c) => c.id === 'rafael');
    assert.equal(rafael.mensagens.length, 0);
  } finally {
    servidor.close();
    servidor.closeAllConnections?.();
  }
});
