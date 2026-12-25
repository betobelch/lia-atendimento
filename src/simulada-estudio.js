// Lia do estúdio no modo simulado: palavras-chave, SEM inteligência artificial.
// Usa a mesma agenda e as mesmas ferramentas da Lia real, então os agendamentos do painel funcionam de verdade.
import { executarFerramenta, fraseTransferencia } from './ferramentas-agenda.js';
import { emReais, textoHorario } from './prompt-estudio.js';
import { dataCurta, dataValida, diaDaSemana, paraMinutos, somarDias } from './agenda.js';

const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const PALAVRAS = [
  ['Limpeza de pele', /limpeza|\bpele\b/], ['Corte masculino', /corte masculino|barba/], ['Corte feminino', /corte feminino/],
  ['Escova modelada', /escova/], ['Manicure e pedicure', /manicure|pedicure|unha/], ['Design de sobrancelhas', /sobrancelha/], ['Massagem relaxante', /massagem/],
];
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];

export function lerData(t, hoje) {
  const m = /\b(\d{1,2})\/(\d{1,2})\b/.exec(t);
  if (m) {
    const doAno = (ano) => `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const ano = Number(hoje.slice(0, 4));
    const data = doAno(ano) < hoje ? doAno(ano + 1) : doAno(ano);
    return dataValida(data) ? data : null;
  }
  if (/\bdepois de amanha\b/.test(t)) return somarDias(hoje, 2);
  if (/\bamanha\b/.test(t)) return somarDias(hoje, 1);
  if (/\bhoje\b/.test(t)) return hoje;
  const i = SEMANA.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
  if (i < 0) return null;
  const atual = new Date(`${hoje}T00:00:00Z`).getUTCDay();
  return somarDias(hoje, (i - atual + 7) % 7);
}
export function lerHora(t) {
  const m = /\b(\d{1,2})\s*(?:h|:|horas?\b)\s*(\d{2})?/.exec(t) || /\bas (\d{1,2})\b/.exec(t);
  if (!m) return null;
  const hora = `${m[1].padStart(2, '0')}:${m[2] || '00'}`;
  return paraMinutos(hora) == null ? null : hora;
}
const lerPeriodo = (t) => (/\bmanha\b/.test(t) ? 'manhã' : /\btarde\b/.test(t) ? 'tarde' : /\bnoite\b/.test(t) ? 'noite' : null);
const noPeriodo = (hora, p) => !p || (p === 'manhã' ? hora < '12:00' : p === 'tarde' ? hora >= '12:00' && hora < '18:00' : hora >= '18:00');
const falada = (h) => h.replace(/^0/, '').replace(':00', 'h').replace(':', 'h');

export function criarLiaEstudioSimulada({ config, agenda, atrasoMs = 900 }) {
  const estados = new Map();
  return {
    descricao: 'Respostas simuladas (sem IA)',
    simulada: true,
    fraseEncaminhamento: () => fraseTransferencia(agenda),
    reiniciar: () => { estados.clear(); agenda.reiniciar(); },
    async responder({ cliente, historico, signal, registrar }) {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, atrasoMs);
        signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason ?? new Error('abortado')); }, { once: true });
      });
      const t = semAcento(historico.at(-1).content);
      const primeiraVez = !historico.some((m) => m.role === 'assistant');
      if (primeiraVez || !estados.has(cliente.id)) estados.set(cliente.id, {});
      const e = estados.get(cliente.id);
      const nome = cliente.nome.split(' ')[0];
      const oi = primeiraVez ? `Oi, ${nome}! ` : '';
      const usar = (f, entrada) => executarFerramenta(agenda, f, entrada, { cliente, registrar });
      const r = (...mensagens) => ({ mensagens, encaminhar: false, motivo: '', novasInformacoes: [] });
      const transferir = (motivo) => ({ mensagens: [fraseTransferencia(agenda)], encaminhar: true, motivo, novasInformacoes: [] });
      const semAlterar = (acao, x) => transferir(/menos de/.test(x.erro) ? `Quer ${acao} ${e.codigo} com menos de ${config.cancelamento_horas} horas de antecedência.` : `Não foi possível ${acao} ${e.codigo}.`);
      const resumo = (a, verbo) => `Prontinho, ${nome}! Seu horário está ${verbo}:\n*${a.servico}*\n📅 ${a.dia_da_semana}, ${dataCurta(a.data)} às ${a.hora}\n📍 ${config.endereco_curto}\nSe precisar remarcar, é só me chamar por aqui.`;

      if (/falar com (uma pessoa|alguem|atendente)|\batendente\b|\bhumano\b/.test(t)) return transferir('O cliente pediu para falar com uma pessoa.');
      if (/pessim|horrivel|absurdo|reclama|insatisf|estrag|descasc|nao gostei/.test(t)) return transferir('Reclamação ou insatisfação com um atendimento.');
      if (/\bavali(ei|ado|acao|ar)\b/.test(t) && cliente.avaliacaoPedida) {
        return /\b(avaliei|avaliado)\b/.test(t) ? r(`Muito obrigada pela avaliação, ${nome}! Quando quiser marcar de novo, é só me chamar.`)
          : r(`Claro! O link para avaliar é este:\n${cliente.avaliacaoPedida.link}`);
      }
      if (/reembolso|estorno|cobranca|cobraram/.test(t)) return transferir('Questão de pagamento, reembolso ou cobrança.');
      if (/desconto|promocao/.test(t)) {
        if (e.desconto) return transferir('O cliente insistiu em desconto.');
        e.desconto = true;
        return r('Os valores são os da nossa tabela e no momento não tenho desconto para oferecer. Posso te ajudar a escolher um horário?');
      }
      if (t.includes('[dado sensivel removido')) return r('Obrigada, mas não precisa mandar esse tipo de dado por aqui. Para agendar, só preciso do seu nome e do serviço.');
      if (/voce e (uma pessoa|um robo|robo|humana|uma ia)|e um bot/.test(t)) return r('Sou a Lia, assistente virtual do estúdio. Se preferir, chamo alguém da equipe a qualquer momento.');

      const querCancelar = /cancel|desmarc/.test(t);
      const querRemarcar = /remarc|mudar (o |meu )?horario|trocar (o |meu )?horario/.test(t);
      if (querCancelar || querRemarcar) {
        const { agendamentos } = usar('buscar_agendamentos', { telefone: cliente.telefone });
        if (!agendamentos.length) return r(`${oi}Não encontrei nenhum horário futuro no seu número. Quer marcar um?`);
        const a = agendamentos[0];
        Object.assign(e, { acao: querCancelar ? 'cancelar' : 'remarcar', codigo: a.codigo, servico: a.servico, data: null, periodo: null });
        if (querCancelar) return r(`${oi}Encontrei *${a.servico}*, ${a.dia_da_semana}, ${dataCurta(a.data)} às ${a.hora}. Confirma o cancelamento?`);
        if (!lerData(t, agenda.agora().data)) return r(`${oi}Encontrei *${a.servico}*, ${a.dia_da_semana}, ${dataCurta(a.data)} às ${a.hora}. Para qual dia você quer mudar?`);
      }
      if (e.acao === 'cancelar' && !querCancelar) {
        e.acao = null;
        if (!/\b(sim|confirmo|pode|isso|quero)\b/.test(t) || /\bnao\b/.test(t)) return r('Tudo bem, mantive o seu horário como estava.');
        const x = usar('cancelar_agendamento', { codigo: e.codigo, motivo: '' });
        e.servico = null;
        return x.ok ? r('Pronto, seu horário foi cancelado. Quando quiser marcar de novo, é só me chamar.') : semAlterar('cancelar', x);
      }

      const citados = PALAVRAS.filter(([, re]) => re.test(t)).map(([n]) => n);
      const servico = citados[0];
      if (servico && e.acao !== 'remarcar') e.servico = servico;
      if (/preco|valor|quanto|custa/.test(t)) {
        if (citados.length > 1) {
          e.servico = null;
          return r(`${oi}${citados.map((n) => agenda.servico(n)).map((s) => `*${s.nome}*: ${emReais(s.preco)}, ${s.minutos} minutos`).join('\n')}\nQual deles você quer agendar?`);
        }
        if (servico) { const s = agenda.servico(servico); return r(`${oi}*${s.nome}* custa ${emReais(s.preco)} e dura ${s.minutos} minutos. Quer que eu veja um horário?`); }
        return r(`${oi}Nossos valores:\n${config.servicos.map((s) => `${s.nome}: ${emReais(s.preco)}`).join('\n')}`, 'Qual deles te interessa?');
      }
      if (/endereco|onde fica|localiza/.test(t)) return r(`${oi}Ficamos na ${config.endereco}, ${config.referencia}.`);
      if (/estaciona|elevador|rampa|acessib/.test(t)) return r(`${oi}Sobre o acesso: ${config.estacionamento_acessibilidade}.`);
      if (/\bpix\b|cartao|pagamento|pagar/.test(t)) return r(`${oi}Aceitamos ${config.pagamento}.`);
      if (/que horas (abre|fecha)|funcionamento|voces abrem/.test(t)) return r(`${oi}Nosso horário: ${textoHorario(config.agenda)}.`);
      if (!servico && !e.servico && /\bcorte\b|cabelo/.test(t)) return r(`${oi}Seria *corte feminino* ou *corte masculino*?`);

      const novaData = lerData(t, agenda.agora().data);
      // "amanhã" sem acento contém "manha" só como parte da palavra, por isso o período usa palavra inteira.
      const periodo = lerPeriodo(t);
      const hora = lerHora(t);
      if (novaData) e.data = novaData;
      if (periodo) e.periodo = periodo;
      if (!e.servico) {
        if (/obrigad|valeu/.test(t)) return r('Eu que agradeço! Qualquer coisa, é só me chamar.');
        return primeiraVez && !novaData ? r(`Oi, ${nome}! Tudo bem? Sou a Lia, assistente virtual do ${config.nome}. Como posso te ajudar?`)
          : r(`${oi}Qual serviço você gostaria? Temos ${config.servicos.map((s) => s.nome.toLowerCase()).join(', ')}.`);
      }
      if (!e.data) return r(`${oi}Vamos marcar *${e.servico.toLowerCase()}*. Qual dia fica melhor, e prefere manhã, tarde ou noite?`);

      if (hora) {
        const x = e.acao === 'remarcar'
          ? usar('remarcar_agendamento', { codigo: e.codigo, nova_data: e.data, nova_hora: hora })
          : usar('criar_agendamento', { nome: cliente.nome, telefone: cliente.telefone, servico: e.servico, data: e.data, hora, observacao: '' });
        if (x.ok) {
          const verbo = e.acao === 'remarcar' ? 'remarcado' : 'confirmado';
          estados.set(cliente.id, {});
          return r(resumo(x.agendamento, verbo));
        }
        if (/menos de/.test(x.erro)) return semAlterar('remarcar', x);
      } else if (!e.periodo) {
        return r(`${oi}Vou verificar ${diaDaSemana(e.data)}, ${dataCurta(e.data)}, para ${e.servico.toLowerCase()}. Você prefere de manhã, à tarde ou à noite?`);
      }

      const c = usar('consultar_horarios', { servico: e.servico, data_inicial: e.data, data_final: e.data });
      if (!c.ok) return r('Não consegui ver essa data. Pode me dizer outro dia?');
      const desculpa = hora ? `Desculpe, ${falada(hora)} não está disponível. ` : oi;
      const dia = `${diaDaSemana(e.data)}, ${dataCurta(e.data)}`;
      const doPeriodo = c.dias[0].horarios.filter((h) => noPeriodo(h, e.periodo));
      const opcoes = (doPeriodo.length ? doPeriodo : c.dias[0].horarios).slice(0, 5);
      if (!opcoes.length) {
        e.data = null;
        return r(`${desculpa}Não temos horário livre em ${dia}. Quer tentar outro dia?`);
      }
      const troca = !doPeriodo.length && e.periodo ? `Nesse período não tenho vaga. ` : '';
      return r(`${desculpa}${troca}Para ${dia}, tenho ${opcoes.map((h) => `*${falada(h)}*`).join(', ')}. Qual fica melhor para você?`);
    },
  };
}
