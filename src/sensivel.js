// Remove dados sensíveis das mensagens do cliente antes de guardar ou enviar para a IA.
// A Lia recebe só o aviso "[dado sensível removido: ...]" e explica ao cliente que não precisa mandar.
// São padrões brasileiros e portugueses comuns; não pegam tudo, por isso a Lia também é instruída
// a nunca pedir esses dados.

const REGRAS = [
  // "passaporte AB123456", "meu RG é 12.345.678-9", "NIF 123456789", "documento nº 123..."
  { tipo: 'documento', manterPalavra: true, re: /\b(passaporte|rg|cpf|cnh|nif|bi|cart[ãa]o de cidad[ãa]o|documento)\s*(n[º°o.]*\s*)?(é|e|:)?\s*[a-z]{0,3}\s?\d[\d.\-\/ ]{4,}[\dxX]/gi },
  // CPF só no formato com pontos; 11 dígitos soltos podem ser telefone, que não é dado sensível aqui.
  { tipo: 'CPF', re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g },
  { tipo: 'passaporte', re: /\b[A-Za-z]{2}\d{6}\b/g },
  { tipo: 'IBAN', re: /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){4,7}(?:\s?[A-Z0-9]{1,3})?\b/g },
  { tipo: 'cartão', re: /\b(?:\d{4}[ -]?){3}\d{1,7}\b/g },
  { tipo: 'dados bancários', manterPalavra: true, re: /\b(ag[êe]ncia|ag\.?|conta(?: corrente| poupan[çc]a)?|c\/c)\s*(n[º°o.]*\s*)?:?\s*\d[\d.\-]{2,}/gi },
  { tipo: 'chave Pix', re: /\bpix\s*(é|e|:)?\s*[\w.+-]+@[\w-]+\.[\w.]+/gi },
];

/**
 * @param {string} texto
 * @returns {{ texto: string, removidos: string[] }}
 */
export function removerSensiveis(texto) {
  let saida = String(texto);
  const removidos = [];
  for (const { tipo, re, manterPalavra } of REGRAS) {
    saida = saida.replace(re, (_trecho, palavra) => {
      removidos.push(tipo);
      // Mantém a palavra ("passaporte", "agência"...) para a conversa continuar fazendo sentido.
      return manterPalavra ? `${palavra} [dado sensível removido]` : `[dado sensível removido: ${tipo}]`;
    });
  }
  return { texto: saida, removidos };
}
