// Monta o prompt de sistema da Lia: o prompt original (prompt/lia.md), com o nome da assessoria
// e as 10 bases de conhecimento no lugar dos marcadores, mais as instruções técnicas (prompt/formato.md).
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

const MARCA_NOME = '[NOME DA ASSESSORIA]';
const MARCA_BASE = '[COLE AQUI OS RESUMOS DAS 10 BASES: serviços, preços de referência, documentos necessários, etapas do processo e perguntas frequentes.]';

export function lerConfig() {
  return JSON.parse(readFileSync(join(RAIZ, 'config.json'), 'utf8'));
}

export function lerBase() {
  const pasta = join(RAIZ, 'base-de-conhecimento');
  const arquivos = readdirSync(pasta).filter((n) => n.endsWith('.md')).sort();
  return arquivos.map((n) => readFileSync(join(pasta, n), 'utf8').trim());
}

/** Texto fixo do prompt de sistema. Não muda entre conversas, por isso pode ficar em cache. */
export function montarPromptFixo(config = lerConfig()) {
  const original = readFileSync(join(RAIZ, 'prompt', 'lia.md'), 'utf8');
  if (!original.includes(MARCA_NOME) || !original.includes(MARCA_BASE)) {
    throw new Error('prompt/lia.md: não achei os marcadores [NOME DA ASSESSORIA] e [COLE AQUI OS RESUMOS DAS 10 BASES...].');
  }
  const base = lerBase();
  // As bases usam "#" nos títulos; dentro do prompt elas ficam um nível abaixo de "## Base de conhecimento".
  const baseTexto = base.map((b) => b.replace(/^# /gm, '### ')).join('\n\n');
  const formato = readFileSync(join(RAIZ, 'prompt', 'formato.md'), 'utf8').trim();
  return original.replaceAll(MARCA_NOME, config.assessoria).replace(MARCA_BASE, baseTexto).trim() + '\n\n' + formato;
}

/** Parte variável: a memória do cliente. Vai depois do bloco fixo, para não quebrar o cache. */
export function montarMemoria(cliente) {
  const linhas = [`## Memória do cliente`, `Nome no cadastro: ${cliente.nome}. Canal desta conversa: ${cliente.canal === 'instagram' ? 'Instagram' : 'WhatsApp'}.`];
  if (!cliente.memoria.length) linhas.push('Resumo de conversas anteriores: não existe. É o primeiro contato.');
  else linhas.push('Resumo de conversas anteriores:', ...cliente.memoria.map((m) => `- ${m}`));
  return linhas.join('\n');
}
