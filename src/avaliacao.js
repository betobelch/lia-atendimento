// Pedido de avaliação no Google depois do atendimento.
// Regras que valem aqui, no código, com ou sem IA:
// - só sai depois que a equipe marca o atendimento como feito; quem faltou não recebe;
// - é um texto fixo, igual para todos: o Google não permite pedir avaliação só a quem gostou, nem em troca de brinde;
// - um pedido por cliente a cada `intervalo_dias`, sem lembrete;
// - se a conversa estiver em aberto ou com a equipe, o pedido espera.
const DIA = 86_400_000;
const falhar = (status, mensagem) => { throw Object.assign(new Error(mensagem), { status }); };

export function montarPedido({ mensagem, link }, { nome, servico }) {
  return mensagem
    .replaceAll('[NOME]', () => nome.split(' ')[0])
    .replaceAll('[SERVIÇO]', () => servico.toLowerCase())
    .replaceAll('[LINK]', () => link);
}

export class Avaliacoes {
  constructor({ config, agenda, central, esperaMs, relogio = () => new Date() }) {
    this.regras = config.avaliacao ?? {};
    this.agenda = agenda;
    this.central = central;
    this.esperaMs = esperaMs ?? (this.regras.espera_segundos ?? 0) * 1000;
    this.relogio = relogio;
    this.pendentes = new Map(); // id do cliente -> timer
  }

  /** Esquece os pedidos que ainda não saíram. */
  reiniciar() {
    for (const t of this.pendentes.values()) clearTimeout(t);
    this.pendentes.clear();
  }

  #encerrar(id, codigo, situacao) {
    const cliente = this.central.cliente(id);
    const r = this.agenda.encerrar(codigo, cliente.telefone, situacao);
    if (!r.ok) falhar(400, r.erro);
    return { cliente, agendamento: r.agendamento };
  }

  faltou(id, codigo) {
    const { agendamento } = this.#encerrar(id, codigo, 'faltou');
    this.central.avisar(id, `${agendamento.codigo}: o cliente faltou. Nenhum pedido de avaliação será enviado.`);
  }

  concluir(id, codigo) {
    const { cliente, agendamento } = this.#encerrar(id, codigo, 'atendido');
    const feito = `Atendimento ${agendamento.codigo} concluído.`;
    if (!this.regras.link) return this.central.avisar(id, `${feito} Pedido de avaliação desligado: falta o link do Google na configuração.`);
    const ultimo = cliente.avaliacaoPedida;
    const recente = ultimo && this.relogio() - new Date(ultimo.em) < this.regras.intervalo_dias * DIA;
    if (recente || this.pendentes.has(id)) {
      return this.central.avisar(id, `${feito} Sem novo pedido de avaliação: este cliente já recebeu um há menos de ${this.regras.intervalo_dias} dias.`);
    }
    this.central.avisar(id, `${feito} A Lia vai pedir a avaliação no Google em instantes.`);
    this.#agendar(id, cliente, agendamento);
  }

  #agendar(id, cliente, agendamento) {
    this.pendentes.set(id, setTimeout(() => {
      const texto = montarPedido(this.regras, { nome: cliente.nome, servico: agendamento.servico });
      if (!this.central.podeInterromper(id)) return this.#agendar(id, cliente, agendamento); // tenta de novo mais tarde
      this.pendentes.delete(id);
      cliente.avaliacaoPedida = { em: this.relogio().toISOString(), servico: agendamento.servico, link: this.regras.link };
      this.central.enviarAutomatica(id, texto);
    }, this.esperaMs));
  }
}
