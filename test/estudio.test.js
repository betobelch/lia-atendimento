import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Agenda } from '../src/agenda.js';
import { definirFerramentas, executarFerramenta, fraseTransferencia } from '../src/ferramentas-agenda.js';
import { lerEstudio, lerClientesEstudio, montarPromptEstudio, montarSituacao } from '../src/prompt-estudio.js';
import { criarLiaEstudio } from '../src/lia-estudio.js';
import { criarLiaEstudioSimulada, lerData, lerHora } from '../src/simulada-estudio.js';
import { Central } from '../src/conversas.js';
import { Avaliacoes } from '../src/avaliacao.js';
import { criarServidor } from '../src/servidor.js';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const config = lerEstudio();
const clientes = lerClientesEstudio();
const camila = clientes.find((c) => c.id === 'camila');
const diego = clientes.find((c) => c.id === 'diego');
// Quinta-feira, 07/01/2027, 10:00 em Brasília.
const QUINTA = '2027-01-07T13:00:00Z';
const nova = (iso = QUINTA) => {
  const relogio = { agora: new Date(iso) };
  return { relogio, agenda: new Agenda({ config, clientes, relogio: () => relogio.agora }) };
};
const pedido = { nome: 'Camila', telefone: camila.telefone, servico: 'Limpeza de pele', data: '2027-01-12', hora: '09:00', observacao: '' };

test('agenda: respeita funcionamento, pausa, ocupações, antecedência e duração', () => {
  const { agenda } = nova();
  assert.equal(agenda.livres('Limpeza de pele', '2027-01-10').situacao, 'fechado'); // domingo
  assert.deepEqual(agenda.livres('Limpeza de pele', '2027-01-09').horarios, []); // dia lotado
  const hoje = agenda.livres('Limpeza de pele', '2027-01-07').horarios;
  assert.equal(hoje[0], '11:00'); // são 10h e a antecedência é de 1 hora
  for (const h of ['11:30', '12:00', '12:30', '13:00', '14:00', '15:30', '16:00', '18:30']) assert.ok(!hoje.includes(h), h);
  assert.ok(hoje.includes('16:30') && hoje.includes('18:00'));
});

test('agenda: valida datas, limita o período e não deixa marcar horário ocupado', () => {
  const { agenda } = nova();
  assert.equal(agenda.consultar({ servico: 'Botox', data_inicial: '2027-01-12', data_final: '2027-01-12' }).ok, false);
  assert.equal(agenda.consultar({ servico: 'Limpeza de pele', data_inicial: '2027-02-30', data_final: '2027-02-30' }).ok, false);
  const longa = agenda.consultar({ servico: 'Limpeza de pele', data_inicial: '2027-01-08', data_final: '2027-02-08' });
  assert.equal(longa.dias.length, 14);
  assert.match(longa.aviso, /2027-01-22/);
  assert.equal(agenda.criar(pedido).ok, true);
  assert.equal(agenda.criar({ ...pedido, telefone: diego.telefone }).ok, false);
  for (const ruim of [{ hora: '09:10' }, { hora: '25:00' }, { data: '2027-01-10' }, { data: '2027-01-05' }, { data: '2027-06-01' }, { nome: ' ' }]) {
    assert.equal(agenda.criar({ ...pedido, telefone: '1', ...ruim }).ok, false, JSON.stringify(ruim));
  }
});

test('agenda: o mesmo pedido repetido não vira dois agendamentos', () => {
  const { agenda } = nova();
  const a = agenda.criar(pedido);
  const b = agenda.criar(pedido);
  assert.equal(b.ja_existia, true);
  assert.equal(a.agendamento.codigo, b.agendamento.codigo);
  assert.equal(agenda.futuros(camila.telefone).length, 1);
});

test('agenda: remarca e cancela só com 24 horas de antecedência', () => {
  const { agenda, relogio } = nova();
  const { codigo } = agenda.criar(pedido).agendamento;
  assert.equal(agenda.remarcar({ codigo, nova_data: '2027-01-12', nova_hora: '09:30' }, camila.telefone).agendamento.hora, '09:30');
  relogio.agora = new Date('2027-01-11T12:31:00Z'); // 23h59 antes
  assert.match(agenda.cancelar({ codigo }, camila.telefone).erro, /menos de 24 horas/);
  assert.match(agenda.remarcar({ codigo, nova_data: '2027-01-14', nova_hora: '15:00' }, camila.telefone).erro, /menos de 24 horas/);
  relogio.agora = new Date('2027-01-11T12:30:00Z'); // 24h exatas
  assert.equal(agenda.cancelar({ codigo }, camila.telefone).ok, true);
  assert.equal(agenda.futuros(camila.telefone).length, 0);
});

test('ferramentas: um cliente não vê nem altera agendamento de outro', () => {
  const { agenda } = nova();
  const doDiego = agenda.futuros(diego.telefone)[0].codigo;
  const usar = (nome, entrada) => executarFerramenta(agenda, nome, entrada, { cliente: camila });
  assert.equal(usar('buscar_agendamentos', { telefone: diego.telefone }).ok, false);
  assert.deepEqual(usar('buscar_agendamentos', { telefone: '(00) 90000-0101' }).agendamentos, []);
  assert.equal(usar('cancelar_agendamento', { codigo: doDiego, motivo: '' }).ok, false);
  assert.equal(usar('remarcar_agendamento', { codigo: doDiego, nova_data: '2027-01-14', nova_hora: '15:00' }).ok, false);
  assert.equal(agenda.futuros(diego.telefone).length, 1);
});

test('transferência: fora do horário diz quando a equipe volta', () => {
  assert.doesNotMatch(fraseTransferencia(nova().agenda), /volta/);
  assert.match(fraseTransferencia(nova('2027-01-09T20:00:00Z').agenda), /Nossa equipe volta segunda-feira, 11\/01, às 09:00\./);
  assert.match(fraseTransferencia(nova('2027-01-07T10:00:00Z').agenda), /volta hoje, às 09:00/);
});

test('agendamento de exemplo cabe na agenda em qualquer dia do ano', () => {
  for (let d = 0; d < 366; d++) nova(new Date(Date.parse(QUINTA) + d * 86_400_000).toISOString());
});

test('prompt: dados do negócio no lugar dos marcadores, e situação com data e agendamentos', () => {
  const p = montarPromptEstudio(config);
  for (const t of ['Você é Lia', 'Estúdio Exemplo', 'Limpeza de pele | 60 min | R$ 150,00', 'segunda a sexta: das 09:00 às 19:00', 'sábado: das 09:00 às 14:00', 'domingo: fechado']) assert.ok(p.includes(t), t);
  // Só sobram os campos que a Lia preenche em cada mensagem.
  const sobrou = [...new Set(p.match(/\[[A-ZÀ-Ú][^\]]*\]/g))].sort();
  assert.deepEqual(sobrou, ['[DD/MM]', '[DIA DA SEMANA]', '[HH:MM]', '[NOME]', '[PRÓXIMO HORÁRIO DE ATENDIMENTO]', '[SERVIÇO]']);
  const { agenda } = nova();
  const s = montarSituacao(diego, agenda);
  assert.match(s, /Hoje é quinta-feira, 2027-01-07, 10:00/);
  assert.match(s, /EST-101: Corte masculino/);
  for (const f of definirFerramentas(config)) assert.ok(p.includes(f.name), f.name);
});

// Claude de mentira: devolve as respostas na ordem e guarda os pedidos.
function clienteFalso(...respostas) {
  const pedidos = [];
  return { pedidos, beta: { messages: { create: async (p) => {
    pedidos.push(structuredClone(p));
    const r = respostas.shift();
    return { model: 'teste', usage: { input_tokens: 10, output_tokens: 5 }, ...(typeof r === 'function' ? r() : r) };
  } } } };
}
const chamada = (name, input, id = 't1') => ({ type: 'tool_use', id, name, input });
const final = (...mensagens) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ mensagens, novas_informacoes_do_cliente: [] }) }] });
const conversar = (client, agenda, extra = {}) => criarLiaEstudio({ config, agenda, modelo: 'm', esforco: 'low', client })
  .responder({ cliente: camila, historico: [{ role: 'user', content: 'oi' }], registrar: () => {}, ...extra });

test('IA: usa a ferramenta, recebe o resultado e responde', async () => {
  const { agenda } = nova();
  const c = clienteFalso({ stop_reason: 'tool_use', content: [chamada('criar_agendamento', pedido)] }, final('Seu horário está confirmado'));
  const eventos = [];
  const r = await conversar(c, agenda, { registrar: (t) => eventos.push(t) });
  assert.deepEqual(r.mensagens, ['Seu horário está confirmado']);
  assert.equal(r.uso.input_tokens, 20);
  assert.equal(agenda.futuros(camila.telefone).length, 1);
  assert.match(eventos[0], /criado: Limpeza de pele, terça-feira, 12\/01 às 09:00/);
  const resultado = c.pedidos[1].messages.at(-1).content[0];
  assert.equal(resultado.tool_use_id, 't1');
  assert.equal(JSON.parse(resultado.content).ok, true);
  assert.deepEqual(c.pedidos[0].system, c.pedidos[1].system);
});

test('IA: erro da ferramenta volta marcado, e confirmação falsa não é enviada', async () => {
  const { agenda } = nova();
  const c = clienteFalso({ stop_reason: 'tool_use', content: [chamada('criar_agendamento', { ...pedido, data: '2027-01-10' })] }, final('Prontinho! Seu horário está confirmado'));
  await assert.rejects(conversar(c, agenda), /não há agendamento/);
  assert.equal(c.pedidos[1].messages.at(-1).content[0].is_error, true);
});

test('IA: transferência, recusa, resposta cortada e excesso de ferramentas', async () => {
  const { agenda } = nova();
  const t = await conversar(clienteFalso({ stop_reason: 'tool_use', content: [chamada('transferir_para_humano', { motivo: 'Reclamação', resumo: 'Esmalte lascou.' })] }), agenda);
  assert.equal(t.encaminhar, true);
  assert.equal(t.motivo, 'Reclamação · Esmalte lascou.');
  assert.match(t.mensagens[0], /Vou chamar alguém da nossa equipe/);
  assert.equal((await conversar(clienteFalso({ stop_reason: 'refusal', content: [] }), agenda)).recusa, true);
  await assert.rejects(conversar(clienteFalso({ stop_reason: 'max_tokens', content: [chamada('criar_agendamento', pedido)] }), agenda), /parou antes/);
  assert.equal(agenda.futuros(camila.telefone).length, 0);
  const sempre = { stop_reason: 'tool_use', content: [chamada('buscar_agendamentos', { telefone: camila.telefone })] };
  await assert.rejects(conversar(clienteFalso(...Array(8).fill(sempre)), agenda), /demais/);
});

test('IA: se o atendente assume enquanto ela pensa, nada é marcado', async () => {
  const { agenda } = nova();
  const controle = new AbortController();
  const c = clienteFalso(() => { controle.abort(); return { stop_reason: 'tool_use', content: [chamada('criar_agendamento', pedido)] }; });
  await assert.rejects(conversar(c, agenda, { signal: controle.signal }));
  assert.equal(agenda.futuros(camila.telefone).length, 0);
});

test('modo simulado: entende datas e horas', () => {
  const hoje = '2027-01-07'; // quinta
  assert.equal(lerData('sabado tem?', hoje), '2027-01-09');
  assert.equal(lerData('amanha de manha', hoje), '2027-01-08');
  assert.equal(lerData('dia 12/01', hoje), '2027-01-12');
  assert.equal(lerData('31/02', hoje), null);
  assert.equal(lerHora('pode ser 10h30'), '10:30');
  assert.equal(lerHora('as 9'), '09:00');
  assert.equal(lerHora('oi'), null);
});

test('modo simulado: agendar, remarcar, cancelar e transferir, pela central', async () => {
  const { agenda } = nova();
  const lia = criarLiaEstudioSimulada({ config, agenda, atrasoMs: 1 });
  const central = new Central({ clientes, lia, esperaMs: 5, humano: 'atendente' });
  const dizer = async (id, ...textos) => {
    for (const t of textos) central.enviarCliente(id, t);
    await esperar(60);
    return central.publico().find((c) => c.id === id).mensagens.at(-1).texto;
  };
  assert.match(await dizer('camila', 'oi', 'queria marcar uma limpeza de pele', 'terça tem?'), /manhã, à tarde ou à noite/);
  assert.match(await dizer('camila', 'manhã'), /\*9h\*/);
  assert.match(await dizer('camila', '9h'), /está confirmado:\n\*Limpeza de pele\*\n📅 terça-feira, 12\/01 às 09:00/);
  assert.match(await dizer('camila', 'quero remarcar'), /Para qual dia/);
  assert.match(await dizer('camila', 'quarta 15h'), /está remarcado:[^]*quarta-feira, 13\/01 às 15:00/);
  assert.match(await dizer('diego', 'preciso cancelar'), /Confirma o cancelamento/);
  assert.match(await dizer('diego', 'sim'), /foi cancelado/);
  assert.equal(agenda.futuros(diego.telefone).length, 0);
  assert.match(await dizer('tiago', 'quanto custa a massagem?', 'e o corte masculino?'), /Corte masculino\*: R\$ 50,00[^]*Massagem relaxante\*: R\$ 120,00/);
  await dizer('tiago', 'corte masculino hoje 16h30');
  await dizer('tiago', 'preciso cancelar');
  await dizer('tiago', 'sim');
  const tiago = central.publico().find((c) => c.id === 'tiago');
  assert.equal(tiago.motivo, 'Quer cancelar EST-103 com menos de 24 horas de antecedência.');
  assert.equal(agenda.futuros(tiago.cliente.telefone).length, 1);
  await dizer('renata', 'meu esmalte descascou, péssimo');
  const renata = central.publico().find((c) => c.id === 'renata');
  assert.equal(renata.modo, 'aguardando');
  assert.match(renata.mensagens.at(-1).texto, /Encaminhada para um atendente/);
  central.reiniciar();
  assert.equal(agenda.futuros(camila.telefone).length, 0);
  assert.equal(agenda.futuros(diego.telefone).length, 1);
});

test('servidor: perfil do estúdio com agenda; perfil da assessoria sem agenda', async () => {
  for (const estudio of [true, false]) {
    const { servidor } = criarServidor({ estudio, simulada: true });
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
    const e = await (await fetch(`http://127.0.0.1:${servidor.address().port}/api/estado`)).json();
    servidor.close();
    servidor.closeAllConnections();
    assert.equal(e.assessoria, estudio ? 'Estúdio Exemplo' : 'Ponte Atlântica Assessoria Migratória');
    assert.equal(e.humano, estudio ? 'atendente' : 'consultor');
    assert.equal(e.agenda?.length, estudio ? 1 : undefined);
  }
});

function comAvaliacao(extra = {}) {
  const { agenda, relogio } = nova();
  const lia = criarLiaEstudioSimulada({ config: extra.config ?? config, agenda, atrasoMs: 1 });
  const central = new Central({ clientes, lia, esperaMs: 5, humano: 'atendente' });
  const avaliacoes = new Avaliacoes({ config: extra.config ?? config, agenda, central, esperaMs: 20, relogio: () => relogio.agora });
  const marcar = (hora) => agenda.criar({ ...pedido, hora }).agendamento.codigo;
  const conversa = () => central.publico().find((c) => c.id === 'camila');
  const pedidos = () => conversa().mensagens.filter((m) => m.autor === 'lia' && m.texto.includes(config.avaliacao.link)).length;
  return { agenda, relogio, central, avaliacoes, marcar, conversa, pedidos };
}

test('avaliação: sai uma vez depois do atendimento, com nome, serviço e link', async () => {
  const x = comAvaliacao();
  const codigo = x.marcar('09:00');
  x.avaliacoes.concluir('camila', codigo);
  assert.equal(x.pedidos(), 0);
  await esperar(80);
  assert.equal(x.pedidos(), 1);
  const texto = x.conversa().mensagens.at(-1).texto;
  assert.match(texto, /Oi, Camila![^]*limpeza de pele/);
  assert.doesNotMatch(texto, /\[/);
  assert.equal(x.agenda.futuros(camila.telefone).length, 0);
  assert.throws(() => x.avaliacoes.concluir('camila', codigo), { status: 400 });
  assert.throws(() => x.avaliacoes.concluir('camila', 'EST-101'), { status: 400 }); // agendamento do Diego
  assert.match(montarSituacao(x.central.cliente('camila'), x.agenda), /Pedido de avaliação: o sistema já enviou/);
  assert.doesNotMatch(montarSituacao(x.central.cliente('diego'), x.agenda), /Pedido de avaliação/);
});

test('avaliação: não repete antes do intervalo, nem em conversa nova', async () => {
  const x = comAvaliacao();
  const [a, b, c, d] = ['09:00', '10:30', '13:30', '15:00'].map(x.marcar);
  x.avaliacoes.concluir('camila', a);
  x.avaliacoes.concluir('camila', b); // o primeiro ainda nem saiu
  await esperar(80);
  assert.equal(x.pedidos(), 1);
  x.central.novaConversa('camila');
  x.avaliacoes.concluir('camila', c);
  await esperar(80);
  assert.equal(x.pedidos(), 0);
  x.relogio.agora = new Date(Date.parse(QUINTA) + 91 * 86_400_000);
  x.avaliacoes.concluir('camila', d);
  await esperar(80);
  assert.equal(x.pedidos(), 1);
});

test('avaliação: quem faltou não recebe, e sem link o pedido fica desligado', async () => {
  const x = comAvaliacao();
  x.avaliacoes.faltou('camila', x.marcar('09:00'));
  const y = comAvaliacao({ config: { ...config, avaliacao: { ...config.avaliacao, link: '' } } });
  y.avaliacoes.concluir('camila', y.marcar('09:00'));
  await esperar(80);
  assert.equal(x.pedidos(), 0);
  assert.equal(y.conversa().mensagens.filter((m) => m.autor === 'lia').length, 0);
  assert.match(y.conversa().mensagens.at(-1).texto, /desligado/);
});

test('avaliação: espera enquanto a conversa está com a equipe, e reiniciar cancela', async () => {
  const x = comAvaliacao();
  x.central.assumir('camila');
  x.avaliacoes.concluir('camila', x.marcar('09:00'));
  await esperar(80);
  assert.equal(x.pedidos(), 0);
  x.central.devolver('camila');
  await esperar(80);
  assert.equal(x.pedidos(), 1);
  x.avaliacoes.reiniciar();
  x.central.reiniciar();
  x.avaliacoes.concluir('camila', x.marcar('09:00'));
  x.avaliacoes.reiniciar();
  await esperar(80);
  assert.equal(x.pedidos(), 0);
});

test('avaliação: rota do painel, e reclamação na resposta vai para a equipe', async () => {
  const { servidor, central, agenda } = criarServidor({ estudio: true, simulada: true, esperaMs: 5, atrasoSimuladaMs: 1, esperaAvaliacaoMs: 10 });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const [{ codigo }] = agenda.futuros(diego.telefone);
  const r = await fetch(`http://127.0.0.1:${servidor.address().port}/api/conversas/diego/concluir`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo }) });
  assert.equal(r.status, 200);
  await esperar(60);
  const d = () => central.publico().find((c) => c.id === 'diego');
  assert.match(d().mensagens.at(-1).texto, /corte masculino/);
  central.enviarCliente('diego', 'já avaliei!');
  await esperar(60);
  assert.match(d().mensagens.at(-1).texto, /obrigada pela avaliação/);
  central.enviarCliente('diego', 'na verdade não gostei do corte');
  await esperar(60);
  assert.equal(d().modo, 'aguardando');
  servidor.close();
  servidor.closeAllConnections();
});
