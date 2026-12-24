// Lia do estúdio com IA de verdade: o Claude conversa e usa as ferramentas da agenda.
import Anthropic from '@anthropic-ai/sdk';
import { montarPromptEstudio, montarSituacao } from './prompt-estudio.js';
import { definirFerramentas, executarFerramenta, fraseTransferencia } from './ferramentas-agenda.js';

const MAX_VOLTAS = 8;
export const ESQUEMA_ESTUDIO = {
  type: 'object',
  properties: {
    mensagens: { type: 'array', items: { type: 'string' } },
    novas_informacoes_do_cliente: { type: 'array', items: { type: 'string' } },
  },
  required: ['mensagens', 'novas_informacoes_do_cliente'],
  additionalProperties: false,
};

const limpar = (lista) => lista.map((m) => m.trim()).filter(Boolean);
const ehLista = (v) => Array.isArray(v) && v.every((m) => typeof m === 'string');

function lerFinal(texto) {
  let d;
  try { d = JSON.parse(texto); } catch { throw new Error('A resposta da IA não veio em JSON válido.'); }
  if (!ehLista(d?.mensagens) || !ehLista(d?.novas_informacoes_do_cliente)) throw new Error('A resposta da IA veio sem os campos esperados.');
  const mensagens = limpar(d.mensagens).slice(0, 3);
  if (!mensagens.length) throw new Error('A IA não mandou nenhuma mensagem.');
  return { mensagens, novasInformacoes: limpar(d.novas_informacoes_do_cliente) };
}

export function criarLiaEstudio({ config, agenda, modelo, esforco, client = null }) {
  const promptFixo = montarPromptEstudio(config);
  const tools = definirFerramentas(config);
  return {
    descricao: `IA: Claude (${modelo})`,
    simulada: false,
    fraseEncaminhamento: () => fraseTransferencia(agenda),
    reiniciar: () => agenda.reiniciar(),
    async responder({ cliente, historico, signal, registrar }) {
      client ??= new Anthropic();
      const messages = [...historico];
      const uso = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
      // Fica igual durante todo o turno, para não invalidar o que a IA já pensou entre as ferramentas.
      const system = [
        { type: 'text', text: promptFixo, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: montarSituacao(cliente, agenda) },
      ];
      for (let volta = 0; volta < MAX_VOLTAS; volta++) {
        const r = await client.beta.messages.create({
          model: modelo,
          max_tokens: 16000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: esforco, format: { type: 'json_schema', schema: ESQUEMA_ESTUDIO } },
          system, tools, messages,
        }, { signal });
        for (const k of Object.keys(uso)) uso[k] += r.usage?.[k] ?? 0;

        if (r.stop_reason === 'refusal') return { recusa: true, motivo: r.stop_details?.explanation || 'recusa de segurança', uso, modelo: r.model };
        if (r.stop_reason === 'end_turn') {
          const final = lerFinal(r.content.filter((b) => b.type === 'text').at(-1)?.text ?? '');
          // Última barreira: não deixa sair "horário confirmado" se a agenda não tem nada deste cliente.
          if (/hor[áa]rio (est[áa]|foi|ficou) (confirmad|marcad|agendad)/i.test(final.mensagens.join(' ')) && !agenda.futuros(cliente.telefone).length) {
            throw new Error('a IA disse que o horário estava confirmado, mas não há agendamento. A mensagem não foi enviada.');
          }
          return { ...final, encaminhar: false, motivo: '', uso, modelo: r.model };
        }
        if (r.stop_reason !== 'tool_use') throw new Error(`A resposta da IA parou antes do fim (${r.stop_reason}).`);

        // Se o atendente assumiu ou chegou mensagem nova, nada mais é feito na agenda.
        signal?.throwIfAborted();
        const resultados = [];
        let transferir = null;
        for (const b of r.content.filter((x) => x.type === 'tool_use')) {
          const saida = executarFerramenta(agenda, b.name, b.input, { cliente, registrar });
          if (saida.transferir) transferir = saida.transferir;
          resultados.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(saida), ...(saida.ok ? {} : { is_error: true }) });
        }
        if (transferir) {
          return { mensagens: [fraseTransferencia(agenda)], novasInformacoes: [], encaminhar: true, motivo: transferir.motivo, uso, modelo: r.model };
        }
        messages.push({ role: 'assistant', content: r.content }, { role: 'user', content: resultados });
      }
      throw new Error('A IA usou ferramentas demais sem responder.');
    },
  };
}
