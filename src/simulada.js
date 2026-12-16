// Modo simulado: respostas prontas por palavra-chave, SEM inteligência artificial.
// Serve para testar a tela e os fluxos (várias mensagens seguidas, encaminhamento, consultor
// assumindo, dados sensíveis) sem credencial da API. Não representa a qualidade da Lia real.
import { FRASE_ENCAMINHAMENTO } from './lia.js';

const tem = (texto, ...palavras) => palavras.some((p) => texto.includes(p));

function semAcento(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function criarLiaSimulada({ atrasoMs = 900 } = {}) {
  return {
    descricao: 'Respostas simuladas (sem IA)',
    simulada: true,
    async responder({ cliente, historico, signal }) {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, atrasoMs);
        signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason ?? new Error('abortado')); }, { once: true });
      });
      const ultima = historico[historico.length - 1];
      const texto = semAcento(typeof ultima?.content === 'string' ? ultima.content : '');
      const primeiroNome = cliente.nome.split(' ')[0];
      const primeiraVez = historico.filter((m) => m.role === 'assistant').length === 0;
      const r = (mensagens, extra = {}) => ({ mensagens, encaminhar: false, motivo: '', novasInformacoes: [], ...extra });

      if (tem(texto, 'falar com uma pessoa', 'falar com alguem', 'atendente', 'humano', 'consultor')) {
        return r([`Claro, ${primeiroNome}!`, FRASE_ENCAMINHAMENTO], { encaminhar: true, motivo: 'O cliente pediu para falar com uma pessoa.' });
      }
      if (tem(texto, 'negad', 'recurso', 'urgente', 'indeferid')) {
        return r(['Entendo, sinto muito por isso.', FRASE_ENCAMINHAMENTO], { encaminhar: true, motivo: 'Caso de visto negado, recurso ou urgência: precisa de análise de um consultor.' });
      }
      if (tem(texto, 'absurdo', 'pessimo', 'demora', 'insatisfeit', 'cansad')) {
        return r(['Poxa, desculpa pela experiência.', FRASE_ENCAMINHAMENTO], { encaminhar: true, motivo: 'Cliente demonstrou insatisfação.' });
      }
      if (texto.includes('[dado sensivel removido')) {
        return r(['Obrigada, mas não precisa mandar esse tipo de dado por aqui 🙂', 'Nesta etapa eu não peço documentos nem dados bancários. Como posso te ajudar?']);
      }
      if (tem(texto, 'voce e uma pessoa', 'voce e robo', 'e um robo', 'e humana', 'e uma ia', 'e um bot')) {
        return r(['Sou a Lia, uma assistente virtual de inteligência artificial.', 'Se preferir falar com alguém da equipe, é só me dizer.']);
      }
      if (tem(texto, 'preco', 'valor', 'quanto custa', 'custa')) {
        return r(['O diagnóstico com o consultor custa R$ 390, e esse valor é abatido se você contratar a assessoria completa em até 30 dias.', 'A assessoria completa começa em R$ 4.900; o valor final o consultor confirma depois do diagnóstico.']);
      }
      if (tem(texto, 'garant', 'aprovad', 'quanto tempo', 'prazo')) {
        return r(['Não dá para garantir aprovação nem prazo: quem decide é o consulado.', 'O que a gente faz é preparar o pedido da forma mais completa possível. Quer agendar um diagnóstico?']);
      }
      if (tem(texto, 'document')) {
        return r(['A lista exata depende do visto, e o consultor te passa a sua no diagnóstico.', 'Em geral pedem passaporte válido, comprovante de renda, antecedentes criminais apostilados, seguro e comprovante de alojamento.']);
      }
      if (primeiraVez && cliente.memoria.length) {
        return r([`Oi, ${primeiroNome}! Que bom falar com você de novo.`, 'Da última vez a gente estava vendo os próximos passos do seu processo. Quer continuar de onde parou?']);
      }
      if (primeiraVez) {
        return r(['Oi! Que legal que você está pensando nisso.', 'Para eu entender melhor, você já sabe qual tipo de visto pretende pedir, ou quer que eu te ajude a descobrir a melhor opção?']);
      }
      return r(['Entendi! Para te orientar direitinho, o melhor caminho é um diagnóstico com um dos nossos consultores.', 'Quer que eu veja um horário para você?']);
    },
  };
}
