// Agenda simulada do estúdio (só na memória; volta ao início ao reiniciar).
// As regras valem aqui, no código, seja qual for a resposta da IA: horário livre, dias de funcionamento,
// antecedência mínima e prazo para cancelar ou remarcar.
// Datas são 'AAAA-MM-DD' e horas são minutos desde a meia-noite, sempre no horário de Brasília.

const CHAVES = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MAX_DIAS_CONSULTA = 14;

export const paraMinutos = (hora) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hora));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
};
export const paraHora = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const utc = (data) => Date.parse(`${data}T00:00:00Z`);
export const dataValida = (data) => /^\d{4}-\d{2}-\d{2}$/.test(String(data)) && !Number.isNaN(utc(data)) && new Date(utc(data)).toISOString().slice(0, 10) === data;
export const somarDias = (data, n) => new Date(utc(data) + n * 86_400_000).toISOString().slice(0, 10);
export const diaDaSemana = (data) => DIAS[new Date(utc(data)).getUTCDay()];
export const dataCurta = (data) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const absoluto = (data, min) => utc(data) / 60_000 + min;
const erro = (mensagem) => ({ ok: false, erro: mensagem });

export class Agenda {
  constructor({ config, clientes = [], relogio = () => new Date() }) {
    this.config = config;
    this.regras = config.agenda;
    this.clientes = clientes;
    this.relogio = relogio;
    this.reiniciar();
  }

  reiniciar() {
    this.proximoCodigo = 101;
    this.agendamentos = [];
    this.ocupacoes = this.regras.ocupacoes.map((o) => {
      const data = this.#diaUtil(o.dia_util);
      const f = this.funcionamento(data);
      if (o.dia_inteiro) return { data, inicio: f.abre, fim: f.fecha };
      const inicio = paraMinutos(o.inicio);
      return { data, inicio, fim: inicio + o.minutos };
    });
    for (const c of this.clientes) {
      if (!c.agendamento) continue;
      let dia = c.agendamento.dia_util;
      // O horário de exemplo pode não existir naquele dia (sábado fecha às 14h): usa o próximo dia em que couber.
      while (!this.livres(c.agendamento.servico, this.#diaUtil(dia)).horarios.includes(c.agendamento.hora)) {
        if (++dia > 40) throw new Error(`Não há horário para o agendamento de exemplo de ${c.nome}.`);
      }
      this.#guardar({ nome: c.nome, telefone: c.telefone, servico: c.agendamento.servico, data: this.#diaUtil(dia), inicio: paraMinutos(c.agendamento.hora), observacao: '' });
    }
  }

  agora() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(this.relogio()).map((x) => [x.type, x.value]));
    return { data: `${p.year}-${p.month}-${p.day}`, minutos: Number(p.hour) * 60 + Number(p.minute) };
  }

  funcionamento(data) {
    if (this.regras.datas_fechadas.includes(data)) return null;
    const r = this.regras.semana[CHAVES[new Date(utc(data)).getUTCDay()]];
    if (!r) return null;
    return { abre: paraMinutos(r.abre), fecha: paraMinutos(r.fecha), pausas: r.pausas.map(([a, b]) => ({ inicio: paraMinutos(a), fim: paraMinutos(b) })) };
  }

  /** Data do n-ésimo dia de funcionamento a partir de hoje (0 = hoje, se abrir). */
  #diaUtil(n) {
    let data = this.agora().data;
    for (;;) {
      if (this.funcionamento(data) && n-- === 0) return data;
      data = somarDias(data, 1);
    }
  }

  /** Está aberto agora? Se não, quando abre. */
  situacao() {
    const { data, minutos } = this.agora();
    const hoje = this.funcionamento(data);
    if (hoje && minutos >= hoje.abre && minutos < hoje.fecha) return { aberto: true, volta: '' };
    let dia = hoje && minutos < hoje.abre ? data : somarDias(data, 1);
    while (!this.funcionamento(dia)) dia = somarDias(dia, 1);
    const quando = dia === data ? 'hoje' : `${diaDaSemana(dia)}, ${dataCurta(dia)}`;
    return { aberto: false, volta: `${quando}, às ${paraHora(this.funcionamento(dia).abre)}` };
  }

  servico(nome) {
    return this.config.servicos.find((s) => s.nome.toLowerCase() === String(nome).trim().toLowerCase());
  }

  livres(nomeServico, data, ignorarCodigo = null) {
    const servico = this.servico(nomeServico);
    const f = this.funcionamento(data);
    if (!f) return { situacao: 'fechado', horarios: [] };
    const agora = this.agora();
    const folga = this.regras.intervalo_minutos;
    const ocupados = [...this.ocupacoes, ...this.agendamentos.filter((a) => a.codigo !== ignorarCodigo)].filter((o) => o.data === data);
    const horarios = [];
    for (let t = f.abre; t + servico.minutos <= f.fecha; t += this.regras.passo_minutos) {
      const fim = t + servico.minutos;
      if (absoluto(data, t) - absoluto(agora.data, agora.minutos) < this.regras.antecedencia_minutos) continue;
      if (f.pausas.some((p) => t < p.fim && fim > p.inicio)) continue;
      if (ocupados.some((o) => t < o.fim + folga && fim + folga > o.inicio)) continue;
      horarios.push(paraHora(t));
    }
    return { situacao: horarios.length ? 'com horários' : 'sem horários livres', horarios };
  }

  consultar({ servico, data_inicial, data_final }) {
    if (!this.servico(servico)) return erro('Serviço não existe na lista do estúdio.');
    if (!dataValida(data_inicial) || !dataValida(data_final)) return erro('Data inválida. Use AAAA-MM-DD.');
    const hoje = this.agora().data;
    const limite = somarDias(hoje, this.regras.dias_a_frente);
    if (data_final < data_inicial) return erro('A data final é anterior à inicial.');
    if (data_final < hoje) return erro(`Esse período já passou. Hoje é ${hoje}.`);
    if (data_inicial > limite) return erro(`A agenda só abre até ${limite}.`);
    const dias = [];
    const ultimo = data_final < limite ? data_final : limite;
    let data = data_inicial < hoje ? hoje : data_inicial;
    for (; data <= ultimo && dias.length < MAX_DIAS_CONSULTA; data = somarDias(data, 1)) {
      dias.push({ data, dia_da_semana: diaDaSemana(data), ...this.livres(servico, data) });
    }
    return { ok: true, servico: this.servico(servico).nome, dias, ...(data <= data_final ? { aviso: `Consulta limitada: dias a partir de ${data} não foram verificados.` } : {}) };
  }

  #conferir(servico, data, hora, ignorarCodigo) {
    if (!dataValida(data)) return 'Data inválida. Use AAAA-MM-DD.';
    if (paraMinutos(hora) == null) return 'Hora inválida. Use HH:MM.';
    if (data > somarDias(this.agora().data, this.regras.dias_a_frente)) return 'Data além do limite da agenda.';
    if (!this.livres(servico, data, ignorarCodigo).horarios.includes(paraHora(paraMinutos(hora)))) {
      return 'Esse horário não está disponível. Consulte a agenda de novo e ofereça outras opções.';
    }
    return null;
  }

  #guardar(dados) {
    const a = { codigo: `EST-${this.proximoCodigo++}`, ...dados, fim: dados.inicio + this.servico(dados.servico).minutos };
    this.agendamentos.push(a);
    return a;
  }

  criar({ nome, telefone, servico, data, hora, observacao = '' }) {
    const s = this.servico(servico);
    if (!s) return erro('Serviço não existe na lista do estúdio.');
    if (!String(nome ?? '').trim()) return erro('Falta o nome do cliente.');
    // Se a resposta foi refeita (chegou mensagem nova), o mesmo pedido não pode virar dois agendamentos.
    const igual = this.agendamentos.find((a) => !a.situacao && a.telefone === telefone && a.servico === s.nome && a.data === data && a.inicio === paraMinutos(hora));
    if (igual) return { ok: true, ja_existia: true, agendamento: this.descrever(igual) };
    const problema = this.#conferir(s.nome, data, hora);
    if (problema) return erro(problema);
    const a = this.#guardar({ nome: String(nome).trim().slice(0, 80), telefone, servico: s.nome, data, inicio: paraMinutos(hora), observacao: String(observacao).slice(0, 300) });
    return { ok: true, agendamento: this.descrever(a) };
  }

  futuros(telefone) {
    const { data, minutos } = this.agora();
    return this.agendamentos
      .filter((a) => !a.situacao && (telefone == null || a.telefone === telefone) && absoluto(a.data, a.inicio) > absoluto(data, minutos))
      .sort((a, b) => absoluto(a.data, a.inicio) - absoluto(b.data, b.inicio));
  }

  /** Só encontra agendamento futuro do próprio telefone; aplica o prazo de cancelamento. */
  #alteravel(codigo, telefone) {
    const a = this.futuros(telefone).find((x) => x.codigo === String(codigo).trim().toUpperCase());
    if (!a) return { problema: 'Nenhum agendamento futuro deste cliente com esse código.' };
    const agora = this.agora();
    if (absoluto(a.data, a.inicio) - absoluto(agora.data, agora.minutos) < this.config.cancelamento_horas * 60) {
      return { problema: `Faltam menos de ${this.config.cancelamento_horas} horas para esse horário. A política não permite alterar por aqui: explique ao cliente e use transferir_para_humano.` };
    }
    return { a };
  }

  remarcar({ codigo, nova_data, nova_hora }, telefone) {
    const { a, problema } = this.#alteravel(codigo, telefone);
    if (problema) return erro(problema);
    const p = this.#conferir(a.servico, nova_data, nova_hora, a.codigo);
    if (p) return erro(p);
    a.data = nova_data;
    a.inicio = paraMinutos(nova_hora);
    a.fim = a.inicio + this.servico(a.servico).minutos;
    return { ok: true, agendamento: this.descrever(a) };
  }

  cancelar({ codigo }, telefone) {
    const { a, problema } = this.#alteravel(codigo, telefone);
    if (problema) return erro(problema);
    this.agendamentos = this.agendamentos.filter((x) => x !== a);
    return { ok: true, cancelado: this.descrever(a) };
  }

  /**
   * A equipe diz o que aconteceu: 'atendido' ou 'faltou'. O horário continua ocupado, mas sai da lista de abertos.
   * Aceita horário futuro para que a demonstração não precise esperar o dia chegar.
   */
  encerrar(codigo, telefone, situacao) {
    const a = this.agendamentos.find((x) => x.codigo === codigo && x.telefone === telefone && !x.situacao);
    if (!a) return erro('Nenhum agendamento em aberto deste cliente com esse código.');
    a.situacao = situacao;
    return { ok: true, agendamento: this.descrever(a) };
  }

  descrever(a) {
    return { codigo: a.codigo, nome: a.nome, servico: a.servico, data: a.data, dia_da_semana: diaDaSemana(a.data), hora: paraHora(a.inicio), ...(a.observacao ? { observacao: a.observacao } : {}) };
  }

  /** Lista para o painel: tudo que está em aberto, inclusive horários que já passaram e a equipe ainda não encerrou. */
  publico() {
    const abertos = this.agendamentos.filter((a) => !a.situacao).sort((a, b) => absoluto(a.data, a.inicio) - absoluto(b.data, b.inicio));
    return abertos.map((a) => ({ ...this.descrever(a), quando: `${diaDaSemana(a.data)}, ${dataCurta(a.data)} às ${paraHora(a.inicio)}`, telefone: a.telefone }));
  }
}
