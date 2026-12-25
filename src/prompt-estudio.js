// Monta o prompt de agendamento (prompt/lia-agendamento.md) com os dados do negócio (estudio/config.json).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ } from './prompt.js';
import { dataCurta, diaDaSemana, paraHora, somarDias } from './agenda.js';

export const lerEstudio = () => JSON.parse(readFileSync(join(RAIZ, 'estudio', 'config.json'), 'utf8'));
export const lerClientesEstudio = () => JSON.parse(readFileSync(join(RAIZ, 'estudio', 'clientes.json'), 'utf8'));
export const emReais = (v) => `R$ ${v.toFixed(2).replace('.', ',')}`;

const NOMES = { segunda: 'segunda', terca: 'terça', quarta: 'quarta', quinta: 'quinta', sexta: 'sexta', sabado: 'sábado', domingo: 'domingo' };

/** Horário de funcionamento por extenso, juntando dias seguidos iguais. Sai da agenda, para nunca divergir dela. */
export function textoHorario(regras) {
  const grupos = [];
  for (const dia of Object.keys(NOMES)) {
    const r = regras.semana[dia];
    const t = r ? `das ${r.abre} às ${r.fecha}${r.pausas.map(([a, b]) => ` (pausa das ${a} às ${b})`).join('')}` : 'fechado';
    const ultimo = grupos.at(-1);
    if (ultimo?.t === t) ultimo.fim = dia; else grupos.push({ inicio: dia, fim: dia, t });
  }
  const semana = grupos.map((g) => `${NOMES[g.inicio]}${g.fim !== g.inicio ? ` a ${NOMES[g.fim]}` : ''}: ${g.t}`).join('; ');
  const fechadas = regras.datas_fechadas.map((d) => `${dataCurta(d)}/${d.slice(0, 4)}`).join(', ');
  return semana + (fechadas ? `. Fechado também em ${fechadas}` : '');
}

/** Texto fixo do prompt. Não muda entre conversas, por isso pode ficar em cache. */
export function montarPromptEstudio(config) {
  const trocas = [
    ['[NOME DO NEGÓCIO]', config.nome],
    ['[TIPO DE NEGÓCIO, ex.: estúdio de estética]', config.tipo],
    ['[BAIRRO, CIDADE]', config.bairro_cidade],
    ['[ENDEREÇO COMPLETO]', config.endereco],
    ['[PONTO DE REFERÊNCIA]', config.referencia],
    ['[DIAS E HORÁRIOS]', textoHorario(config.agenda)],
    ['[PIX, CARTÃO, DINHEIRO...]', config.pagamento],
    ['[REGRA, ex.: cancelar com até 24h de antecedência; atrasos acima de 15 min podem exigir remarcação]',
      `cancelar ou remarcar com até ${config.cancelamento_horas}h de antecedência; atrasos acima de ${config.tolerancia_atraso_minutos} min podem exigir remarcação`],
    ['[INFORMAÇÃO]', config.estacionamento_acessibilidade],
    ['  [SERVIÇO 1 | 60 min | R$ 00,00 | observação]\n  [SERVIÇO 2 | 30 min | R$ 00,00 | observação]',
      config.servicos.map((s) => `  ${s.nome} | ${s.minutos} min | ${emReais(s.preco)} | ${s.observacao}`).join('\n')],
    ['[PERGUNTA → RESPOSTA]', config.perguntas.map((p) => `${p.pergunta} → ${p.resposta}`).join('\n  ')],
    ['[ENDEREÇO CURTO]', config.endereco_curto],
  ];
  const ler = (n) => readFileSync(join(RAIZ, 'prompt', n), 'utf8').replace(/\r\n/g, '\n').trim();
  let p = ler('lia-agendamento.md');
  for (const [marca, valor] of trocas) {
    if (!p.includes(marca)) throw new Error(`prompt/lia-agendamento.md: não achei o marcador ${marca}`);
    p = p.replaceAll(marca, () => valor);
  }
  return `${p}\n\n${ler('formato-agendamento.md')}`;
}

/** Parte variável: hora, calendário, memória e agendamentos. Vai depois do bloco em cache. */
export function montarSituacao(cliente, agenda) {
  const { data, minutos } = agenda.agora();
  const s = agenda.situacao();
  const dias = Array.from({ length: 14 }, (_, i) => somarDias(data, i))
    .map((d) => `${d} ${diaDaSemana(d)}${agenda.funcionamento(d) ? '' : ' (fechado)'}`);
  const futuros = agenda.futuros(cliente.telefone).map((a) => agenda.descrever(a));
  return [
    '# SITUAÇÃO AGORA',
    `Hoje é ${diaDaSemana(data)}, ${data}, ${paraHora(minutos)} (horário de Brasília). ${s.aberto ? 'O negócio está aberto.' : `O negócio está fechado. A equipe volta ${s.volta}.`}`,
    `Próximos dias: ${dias.join('; ')}.`,
    `Telefone desta conversa: ${cliente.telefone}. Nome no perfil do WhatsApp: ${cliente.nome}.`,
    cliente.memoria.length ? `Resumo do cliente:\n${cliente.memoria.map((m) => `- ${m}`).join('\n')}` : 'Resumo do cliente: não existe. É o primeiro contato; confirme como a pessoa quer ser chamada.',
    futuros.length ? `Agendamentos futuros deste cliente:\n${futuros.map((a) => `- ${a.codigo}: ${a.servico}, ${a.dia_da_semana}, ${a.data} às ${a.hora}`).join('\n')}` : 'Agendamentos futuros deste cliente: nenhum.',
    ...(cliente.avaliacaoPedida ? [`Pedido de avaliação: o sistema já enviou, depois do atendimento de ${cliente.avaliacaoPedida.servico.toLowerCase()}. Link do Google: ${cliente.avaliacaoPedida.link}`] : []),
  ].join('\n');
}
