// Estado das conversas da demonstração (só na memória; recomeça ao reiniciar).
// Regras de atendimento que o código garante, independentemente da IA:
// - mensagens seguidas do cliente são juntadas: a Lia espera alguns segundos de silêncio antes de responder,
//   e se chegar mensagem nova enquanto ela pensa, a resposta em andamento é descartada e refeita com tudo;
// - quando um consultor assume, a Lia para na hora (a chamada em andamento é cancelada e nada é enviado);
// - depois que a Lia encaminha para um consultor, ela não responde mais até alguém devolver a conversa;
// - dados sensíveis são removidos antes de guardar a mensagem ou enviar para a IA.
import { EventEmitter } from 'node:events';
import { removerSensiveis } from './sensivel.js';
import { FRASE_ENCAMINHAMENTO } from './lia.js';

const LIMITE_TEXTO = 2000;
let proximoId = 1;
const agora = () => new Date().toISOString();

export class Central extends EventEmitter {
  /**
   * @param {{ clientes: object[], lia: { responder: Function, descricao: string, simulada: boolean, reiniciar?: () => void, fraseEncaminhamento?: () => string }, esperaMs: number, humano?: string, explicarErro?: (e: unknown) => string }} opcoes
   */
  constructor({ clientes, lia, esperaMs, humano = 'consultor', explicarErro = (e) => String(e?.message || e) }) {
    super();
    this.clientesOriginais = clientes;
    this.lia = lia;
    this.esperaMs = esperaMs;
    this.humano = humano; // como a tela chama a pessoa da equipe
    this.explicarErro = explicarErro;
    this.reiniciar();
  }

  reiniciar() {
    for (const c of this.conversas?.values() ?? []) this.#cancelar(c);
    this.lia.reiniciar?.();
    this.conversas = new Map();
    for (const original of this.clientesOriginais) {
      const cliente = structuredClone(original);
      this.conversas.set(cliente.id, this.#nova(cliente));
    }
    this.emit('mudou');
  }

  #nova(cliente) {
    return {
      cliente,
      mensagens: [],
      modo: 'lia', // 'lia' | 'aguardando' (encaminhada, esperando consultor) | 'consultor'
      digitando: false,
      respondeAte: null, // hora em que a Lia vai responder, se o cliente não mandar mais nada
      aprendido: [], // fatos novos desta conversa (viram memória em "Nova conversa")
      motivo: '',
      erro: null,
      uso: null,
      timer: null,
      controle: null,
    };
  }

  #conversa(id) {
    const c = this.conversas.get(id);
    if (!c) throw Object.assign(new Error('Conversa não encontrada.'), { status: 404 });
    return c;
  }

  #registrar(c, autor, texto, extra = {}) {
    const m = { id: proximoId++, autor, texto, hora: agora(), ...extra };
    c.mensagens.push(m);
    return m;
  }

  #cancelar(c) {
    clearTimeout(c.timer);
    c.timer = null;
    c.respondeAte = null;
    if (c.controle) { c.controle.abort(new Error('cancelado')); c.controle = null; }
    c.digitando = false;
  }

  #agendar(c) {
    this.#cancelar(c);
    c.respondeAte = new Date(Date.now() + this.esperaMs).toISOString();
    c.timer = setTimeout(() => { this.responderAgora(c.cliente.id); }, this.esperaMs);
  }

  /** Histórico no formato da API: cliente = user; Lia e consultor = assistant. Mensagens seguidas são juntadas. */
  historico(c) {
    const saida = [];
    for (const m of c.mensagens) {
      if (m.autor === 'sistema') continue;
      const role = m.autor === 'cliente' ? 'user' : 'assistant';
      const texto = m.autor === 'consultor' ? `(Consultor da equipe) ${m.texto}` : m.texto;
      const ultimo = saida[saida.length - 1];
      if (ultimo && ultimo.role === role) ultimo.content += (role === 'user' ? '\n' : '\n\n') + texto;
      else saida.push({ role, content: texto });
    }
    while (saida.length && saida[0].role !== 'user') saida.shift();
    return saida;
  }

  enviarCliente(id, textoBruto) {
    const c = this.#conversa(id);
    const bruto = String(textoBruto ?? '').trim().slice(0, LIMITE_TEXTO);
    if (!bruto) throw Object.assign(new Error('Mensagem vazia.'), { status: 400 });
    const { texto, removidos } = removerSensiveis(bruto);
    this.#registrar(c, 'cliente', texto, removidos.length ? { removidos } : {});
    if (c.modo === 'lia') this.#agendar(c); // reinicia a espera e descarta resposta em andamento
    this.emit('mudou', id);
  }

  async responderAgora(id) {
    const c = this.#conversa(id);
    if (c.modo !== 'lia') return;
    const historico = this.historico(c);
    if (!historico.length || historico[historico.length - 1].role !== 'user') return;
    clearTimeout(c.timer);
    c.timer = null;
    c.respondeAte = null;
    c.digitando = true;
    c.erro = null;
    const controle = new AbortController();
    c.controle = controle;
    this.emit('mudou', id);

    // O que a Lia faz na agenda aparece na conversa na hora, mesmo que a resposta seja refeita depois.
    const registrar = (texto) => { this.#registrar(c, 'sistema', texto, { tipo: 'agenda' }); this.emit('mudou', id); };
    let r;
    try {
      r = await this.lia.responder({ cliente: c.cliente, historico, signal: controle.signal, registrar });
    } catch (e) {
      if (controle.signal.aborted) return; // consultor assumiu ou chegou mensagem nova
      c.controle = null;
      c.digitando = false;
      c.erro = this.explicarErro(e);
      this.#registrar(c, 'sistema', `A Lia não conseguiu responder: ${c.erro}`, { tipo: 'erro' });
      this.emit('mudou', id);
      return;
    }
    if (controle.signal.aborted || c.modo !== 'lia') return; // nada é enviado depois que o consultor assume
    c.controle = null;
    c.digitando = false;
    if (r.uso) c.uso = { ...r.uso, modelo: r.modelo };

    if (r.recusa) {
      this.#registrar(c, 'lia', this.lia.fraseEncaminhamento?.() ?? FRASE_ENCAMINHAMENTO);
      this.#encaminhar(c, `A IA não respondeu a esta mensagem (${r.motivo}). Precisa de um ${this.humano}.`);
    } else {
      for (const texto of r.mensagens) this.#registrar(c, 'lia', texto);
      for (const fato of r.novasInformacoes) if (!c.aprendido.includes(fato)) c.aprendido.push(fato);
      if (r.encaminhar) this.#encaminhar(c, r.motivo || 'A Lia encaminhou sem informar o motivo.');
    }
    this.emit('mudou', id);
  }

  #encaminhar(c, motivo) {
    c.modo = 'aguardando';
    c.motivo = motivo;
    this.#registrar(c, 'sistema', `Encaminhada para um ${this.humano}. Motivo: ${motivo}`, { tipo: 'encaminhada' });
  }

  cliente(id) {
    return this.#conversa(id).cliente;
  }

  /** Aviso no painel; não vai para o cliente nem para a IA. */
  avisar(id, texto) {
    this.#registrar(this.#conversa(id), 'sistema', texto, { tipo: 'agenda' });
    this.emit('mudou', id);
  }

  /** Só dá para mandar mensagem por conta própria se a conversa é da Lia e o cliente não está esperando resposta. */
  podeInterromper(id) {
    const c = this.#conversa(id);
    const ultima = c.mensagens.findLast((m) => m.autor !== 'sistema');
    return c.modo === 'lia' && !c.digitando && ultima?.autor !== 'cliente';
  }

  /** Mensagem de texto fixo, sem passar pela IA. */
  enviarAutomatica(id, texto) {
    this.#registrar(this.#conversa(id), 'lia', texto);
    this.emit('mudou', id);
  }

  tentarDeNovo(id) {
    const c = this.#conversa(id);
    if (c.modo === 'lia') this.responderAgora(id);
  }

  assumir(id) {
    const c = this.#conversa(id);
    if (c.modo === 'consultor') return;
    this.#cancelar(c);
    c.modo = 'consultor';
    this.#registrar(c, 'sistema', `Um ${this.humano} assumiu a conversa. A Lia parou de responder.`, { tipo: 'assumida' });
    this.emit('mudou', id);
  }

  devolver(id) {
    const c = this.#conversa(id);
    if (c.modo === 'lia') return;
    c.modo = 'lia';
    c.motivo = '';
    this.#registrar(c, 'sistema', 'A conversa voltou para a Lia.', { tipo: 'devolvida' });
    const historico = this.historico(c);
    if (historico.length && historico[historico.length - 1].role === 'user') this.#agendar(c);
    this.emit('mudou', id);
  }

  enviarConsultor(id, textoBruto) {
    const c = this.#conversa(id);
    const texto = String(textoBruto ?? '').trim().slice(0, LIMITE_TEXTO);
    if (!texto) throw Object.assign(new Error('Mensagem vazia.'), { status: 400 });
    if (c.modo !== 'consultor') this.assumir(id);
    this.#registrar(c, 'consultor', texto);
    this.emit('mudou', id);
  }

  /** Começa outra conversa com o mesmo cliente; o que a Lia aprendeu vira memória. */
  novaConversa(id) {
    const c = this.#conversa(id);
    this.#cancelar(c);
    const cliente = c.cliente;
    if (c.mensagens.some((m) => m.autor === 'cliente')) {
      const data = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      cliente.memoria = [...cliente.memoria, `Conversa de ${data}${c.motivo ? ` (encaminhada a um ${this.humano}: ${c.motivo})` : ''}.`, ...c.aprendido];
    }
    this.conversas.set(id, this.#nova(cliente));
    this.emit('mudou', id);
  }

  /** Estado para a tela (sem timers nem controles internos). */
  publico() {
    return [...this.conversas.values()].map((c) => ({
      id: c.cliente.id,
      cliente: { nome: c.cliente.nome, canal: c.cliente.canal, contato: c.cliente.contato, telefone: c.cliente.telefone, memoria: c.cliente.memoria },
      mensagens: c.mensagens,
      modo: c.modo,
      digitando: c.digitando,
      respondeAte: c.respondeAte,
      aprendido: c.aprendido,
      motivo: c.motivo,
      erro: c.erro,
      uso: c.uso,
    }));
  }
}
