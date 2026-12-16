// A Lia de verdade: chama o Claude pela API da Anthropic.
// Credenciais: a variável ANTHROPIC_API_KEY (ou um login feito com `ant auth login`).
import Anthropic from '@anthropic-ai/sdk';
import { montarPromptFixo, montarMemoria } from './prompt.js';

// Formato da resposta (structured outputs): a API garante um JSON com estes campos.
export const ESQUEMA_RESPOSTA = {
  type: 'object',
  properties: {
    mensagens: { type: 'array', items: { type: 'string' } },
    encaminhar_para_humano: { type: 'boolean' },
    motivo_encaminhamento: { type: 'string' },
    novas_informacoes_do_cliente: { type: 'array', items: { type: 'string' } },
  },
  required: ['mensagens', 'encaminhar_para_humano', 'motivo_encaminhamento', 'novas_informacoes_do_cliente'],
  additionalProperties: false,
};

export const FRASE_ENCAMINHAMENTO = 'Vou passar sua conversa para um dos nossos consultores, que vai te responder em breve.';

/** Confere o JSON da Lia e limita a 3 mensagens, como pede o formato. */
export function lerResposta(texto) {
  let dados;
  try { dados = JSON.parse(texto); } catch { throw new Error('A resposta da IA não veio em JSON válido.'); }
  const ok = dados && Array.isArray(dados.mensagens) && dados.mensagens.every((m) => typeof m === 'string')
    && typeof dados.encaminhar_para_humano === 'boolean' && typeof dados.motivo_encaminhamento === 'string'
    && Array.isArray(dados.novas_informacoes_do_cliente) && dados.novas_informacoes_do_cliente.every((m) => typeof m === 'string');
  if (!ok) throw new Error('A resposta da IA veio sem os campos esperados.');
  const mensagens = dados.mensagens.map((m) => m.trim()).filter(Boolean).slice(0, 3);
  if (dados.encaminhar_para_humano && !mensagens.some((m) => m.includes(FRASE_ENCAMINHAMENTO))) mensagens.push(FRASE_ENCAMINHAMENTO);
  if (!mensagens.length) throw new Error('A IA não mandou nenhuma mensagem.');
  return {
    mensagens,
    encaminhar: dados.encaminhar_para_humano,
    motivo: dados.motivo_encaminhamento.trim(),
    novasInformacoes: dados.novas_informacoes_do_cliente.map((m) => m.trim()).filter(Boolean),
  };
}

export function criarLiaClaude(config) {
  const promptFixo = montarPromptFixo(config);
  let client = null;
  return {
    descricao: `IA: Claude (${config.modelo})`,
    simulada: false,
    async responder({ cliente, historico, signal }) {
      client ??= new Anthropic();
      const resposta = await client.beta.messages.create({
        model: config.modelo,
        max_tokens: 16000,
        // Se o Claude recusar a mensagem por segurança, a API tenta de novo com outro modelo na mesma chamada.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: {
          effort: config.esforco,
          format: { type: 'json_schema', schema: ESQUEMA_RESPOSTA },
        },
        system: [
          { type: 'text', text: promptFixo, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: montarMemoria(cliente) },
        ],
        messages: historico,
      }, { signal });

      const uso = resposta.usage;
      if (resposta.stop_reason === 'refusal') {
        return { recusa: true, motivo: resposta.stop_details?.explanation || 'recusa de segurança', uso, modelo: resposta.model };
      }
      if (resposta.stop_reason === 'max_tokens') throw new Error('A resposta da IA foi cortada (limite de tamanho).');
      const texto = resposta.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      return { ...lerResposta(texto), uso, modelo: resposta.model };
    },
  };
}

/** Mensagem curta para o operador quando a chamada falha. */
export function explicarErro(erro) {
  if (erro instanceof Anthropic.AuthenticationError) return 'credencial da API inválida ou vencida.';
  if (erro instanceof Anthropic.PermissionDeniedError) return 'a credencial não tem permissão para usar este modelo.';
  if (erro instanceof Anthropic.RateLimitError) return 'limite de uso da API atingido; tente de novo em instantes.';
  if (erro instanceof Anthropic.BadRequestError) return `pedido recusado pela API (${erro.message}).`;
  if (erro instanceof Anthropic.APIConnectionError) return 'sem conexão com a API da Anthropic.';
  if (erro instanceof Anthropic.APIError) return `erro da API (${erro.status ?? 'sem código'}): ${erro.message}`;
  if (/credential|api key|apiKey|authentication/i.test(String(erro?.message))) {
    return 'nenhuma credencial da API encontrada. Defina ANTHROPIC_API_KEY ou faça `ant auth login` e abra a Lia de novo.';
  }
  return String(erro?.message || erro);
}
