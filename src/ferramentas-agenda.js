// As seis ferramentas do prompt de agendamento: definição para a API e execução na agenda.
// O telefone é sempre o da conversa: a IA não consegue ver nem alterar agendamentos de outra pessoa.
import { dataCurta, diaDaSemana } from './agenda.js';

const texto = (description) => ({ type: 'string', description });
const ferramenta = (name, description, properties) => ({
  name, description, strict: true,
  input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
});

export function definirFerramentas(config) {
  const servico = { type: 'string', enum: config.servicos.map((s) => s.nome), description: 'Nome do serviço, como está na lista.' };
  const telefone = texto('Telefone desta conversa. Outros telefones são recusados.');
  const codigo = texto('Código do agendamento, por exemplo EST-101.');
  return [
    ferramenta('consultar_horarios', 'Lista os horários livres para um serviço em cada dia do período (até 14 dias por consulta). Use antes de oferecer ou confirmar qualquer horário.', {
      servico, data_inicial: texto('AAAA-MM-DD'), data_final: texto('AAAA-MM-DD. Repita a data inicial para um dia só.') }),
    ferramenta('criar_agendamento', 'Marca um horário livre. Use só depois que o cliente escolher o horário e confirmar nome e serviço.', {
      nome: texto('Nome do cliente.'), telefone, servico, data: texto('AAAA-MM-DD'), hora: texto('HH:MM'), observacao: texto('Observação útil para a profissional, ou vazio.') }),
    ferramenta('remarcar_agendamento', 'Muda a data e a hora de um agendamento do cliente. O serviço continua o mesmo.', {
      codigo, nova_data: texto('AAAA-MM-DD'), nova_hora: texto('HH:MM') }),
    ferramenta('cancelar_agendamento', 'Cancela um agendamento do cliente. Use só depois que ele confirmar qual quer cancelar.', {
      codigo, motivo: texto('Motivo informado pelo cliente, ou vazio.') }),
    ferramenta('buscar_agendamentos', 'Lista os agendamentos futuros do cliente desta conversa.', { telefone }),
    ferramenta('transferir_para_humano', 'Avisa a equipe e pausa o seu atendimento. O sistema envia ao cliente a mensagem de transferência, então não é preciso escrevê-la.', {
      motivo: texto('Motivo, em uma frase curta.'), resumo: texto('Resumo da conversa para quem vai atender.') }),
  ];
}

const digitos = (s) => String(s ?? '').replace(/\D/g, '');
const quando = (a) => `${a.servico}, ${a.dia_da_semana}, ${dataCurta(a.data)} às ${a.hora}`;

/**
 * Executa uma ferramenta. `registrar(texto)` mostra no painel o que foi feito.
 * Devolve { ok, ... }; em transferir_para_humano, também { transferir: { motivo, resumo } }.
 */
export function executarFerramenta(agenda, nome, entrada, { cliente, registrar = () => {} }) {
  const e = entrada ?? {};
  if ('telefone' in e && digitos(e.telefone) !== cliente.telefone) {
    return { ok: false, erro: 'Só é possível usar o telefone desta conversa.' };
  }
  switch (nome) {
    case 'consultar_horarios': {
      const r = agenda.consultar(e);
      if (r.ok) {
        const [a, b] = [e.data_inicial, e.data_final];
        registrar(`Lia consultou a agenda: ${r.servico}, ${a === b ? `${diaDaSemana(a)}, ${dataCurta(a)}` : `${dataCurta(a)} a ${dataCurta(b)}`}`);
      }
      return r;
    }
    case 'criar_agendamento': {
      const r = agenda.criar({ ...e, telefone: cliente.telefone });
      if (r.ok && !r.ja_existia) registrar(`Agendamento ${r.agendamento.codigo} criado: ${quando(r.agendamento)}`);
      return r;
    }
    case 'remarcar_agendamento': {
      const r = agenda.remarcar(e, cliente.telefone);
      if (r.ok) registrar(`Agendamento ${r.agendamento.codigo} remarcado: ${quando(r.agendamento)}`);
      return r;
    }
    case 'cancelar_agendamento': {
      const r = agenda.cancelar(e, cliente.telefone);
      if (r.ok) registrar(`Agendamento ${r.cancelado.codigo} cancelado: ${quando(r.cancelado)}`);
      return r;
    }
    case 'buscar_agendamentos':
      return { ok: true, agendamentos: agenda.futuros(cliente.telefone).map((a) => agenda.descrever(a)) };
    case 'transferir_para_humano': {
      const motivo = [e.motivo, e.resumo].map((s) => String(s ?? '').trim()).filter(Boolean).join(' · ');
      return { ok: true, transferir: { motivo: motivo || 'A Lia transferiu sem informar o motivo.' } };
    }
    default:
      return { ok: false, erro: `Ferramenta desconhecida: ${nome}` };
  }
}

/** Mensagem de transferência do prompt; fora do horário, diz quando a equipe volta. */
export function fraseTransferencia(agenda) {
  const s = agenda.situacao();
  const base = 'Vou chamar alguém da nossa equipe para continuar com você. Em breve te respondem por aqui.';
  return s.aberto ? base : `${base} Nossa equipe volta ${s.volta}.`;
}
