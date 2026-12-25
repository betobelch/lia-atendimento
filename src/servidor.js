// Painel da demonstração: http://127.0.0.1:9530 (só neste computador).
// Com --estudio abre a demonstração de agendamento (Estúdio Exemplo) em http://127.0.0.1:9531.
// Uso: node src/servidor.js [--estudio] [--simulada] [--abrir] [--porta 9530]
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { RAIZ, lerConfig } from './prompt.js';
import { Central } from './conversas.js';
import { criarLiaClaude, explicarErro } from './lia.js';
import { criarLiaSimulada } from './simulada.js';
import { Agenda } from './agenda.js';
import { Avaliacoes } from './avaliacao.js';
import { lerEstudio, lerClientesEstudio } from './prompt-estudio.js';
import { criarLiaEstudio } from './lia-estudio.js';
import { criarLiaEstudioSimulada } from './simulada-estudio.js';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const SEGURANCA = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/** Perfil original: assessoria migratória. */
function perfilAssessoria({ simulada, atrasoMs }) {
  const config = lerConfig();
  const clientes = JSON.parse(readFileSync(join(RAIZ, 'dados', 'clientes.json'), 'utf8'));
  const lia = simulada ? criarLiaSimulada({ atrasoMs }) : criarLiaClaude(config);
  return { config, clientes, lia, nome: config.assessoria, humano: 'consultor', exemplo: 'oi, quero ir morar em Portugal com minha família', agenda: null };
}

/** Perfil de agendamento: Estúdio Exemplo, com agenda simulada. */
function perfilEstudio({ simulada, atrasoMs, relogio }) {
  const config = lerEstudio();
  const { modelo, esforco } = lerConfig();
  const clientes = lerClientesEstudio();
  const agenda = new Agenda({ config, clientes, relogio });
  const lia = simulada ? criarLiaEstudioSimulada({ config, agenda, atrasoMs }) : criarLiaEstudio({ config, agenda, modelo, esforco });
  return { config, clientes, lia, nome: config.nome, humano: 'atendente', exemplo: 'oi, queria marcar uma limpeza de pele, sábado tem?', agenda };
}

export function criarServidor({ estudio = false, simulada = false, esperaMs, atrasoSimuladaMs, esperaAvaliacaoMs, relogio } = {}) {
  const perfil = (estudio ? perfilEstudio : perfilAssessoria)({ simulada, atrasoMs: atrasoSimuladaMs, relogio });
  const { config, clientes, lia, agenda } = perfil;
  const central = new Central({ clientes, lia, humano: perfil.humano, esperaMs: esperaMs ?? config.espera_mensagens_segundos * 1000, explicarErro });
  const avaliacoes = agenda && new Avaliacoes({ config, agenda, central, esperaMs: esperaAvaliacaoMs, relogio });
  const ouvintes = new Set();

  const estado = () => JSON.stringify({
    assessoria: perfil.nome,
    humano: perfil.humano,
    exemplo: perfil.exemplo,
    agenda: agenda && agenda.publico(),
    ia: lia.descricao,
    simulada: lia.simulada,
    esperaSegundos: central.esperaMs / 1000,
    conversas: central.publico(),
  });
  central.on('mudou', () => {
    const dados = `data: ${estado()}\n\n`;
    for (const res of ouvintes) res.write(dados);
  });

  const json = (res, status, corpo) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...SEGURANCA });
    res.end(JSON.stringify(corpo));
  };

  async function lerCorpo(req) {
    let tamanho = 0;
    const partes = [];
    for await (const parte of req) {
      tamanho += parte.length;
      if (tamanho > 16_000) throw Object.assign(new Error('Mensagem grande demais.'), { status: 413 });
      partes.push(parte);
    }
    if (!partes.length) return {};
    try { return JSON.parse(Buffer.concat(partes).toString('utf8')); } catch { throw Object.assign(new Error('JSON inválido.'), { status: 400 }); }
  }

  const acoes = {
    cliente: (id, corpo) => central.enviarCliente(id, corpo.texto),
    consultor: (id, corpo) => central.enviarConsultor(id, corpo.texto),
    assumir: (id) => central.assumir(id),
    devolver: (id) => central.devolver(id),
    nova: (id) => central.novaConversa(id),
    tentar: (id) => central.tentarDeNovo(id),
    ...(avaliacoes && {
      concluir: (id, corpo) => avaliacoes.concluir(id, corpo.codigo),
      faltou: (id, corpo) => avaliacoes.faltou(id, corpo.codigo),
    }),
  };

  const servidor = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/api/estado') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...SEGURANCA });
        return res.end(estado());
      }
      if (req.method === 'GET' && url.pathname === '/api/eventos') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', ...SEGURANCA });
        res.write(`data: ${estado()}\n\n`);
        ouvintes.add(res);
        req.on('close', () => ouvintes.delete(res));
        return;
      }
      // Só aceita pedidos da própria tela (evita que outro site aberto no navegador mande ações).
      if (req.method === 'POST' && !String(req.headers['content-type']).startsWith('application/json')) return json(res, 415, { erro: 'Use JSON.' });
      if (req.method === 'POST' && url.pathname === '/api/reiniciar') {
        avaliacoes?.reiniciar();
        central.reiniciar();
        return json(res, 200, { ok: true });
      }
      const m = url.pathname.match(/^\/api\/conversas\/([a-z0-9-]+)\/([a-z]+)$/);
      if (req.method === 'POST' && m && acoes[m[2]]) {
        const corpo = await lerCorpo(req);
        acoes[m[2]](m[1], corpo);
        return json(res, 200, { ok: true });
      }
      if (req.method === 'GET') {
        const caminho = url.pathname === '/' ? '/index.html' : url.pathname;
        const arquivo = normalize(join(RAIZ, 'public', caminho));
        if (arquivo.startsWith(join(RAIZ, 'public')) && existsSync(arquivo) && TIPOS[extname(arquivo)]) {
          res.writeHead(200, { 'Content-Type': TIPOS[extname(arquivo)], 'Cache-Control': 'no-store', ...SEGURANCA });
          return res.end(readFileSync(arquivo));
        }
      }
      json(res, 404, { erro: 'Não encontrado.' });
    } catch (e) {
      json(res, e.status || 500, { erro: e.status ? e.message : 'Erro interno.' });
      if (!e.status) console.error(e);
    }
  });

  return { servidor, central, config, lia, agenda };
}

// Execução direta: node src/servidor.js
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const simulada = args.includes('--simulada');
  const { servidor, config, lia } = criarServidor({ simulada, estudio: args.includes('--estudio') });
  const iPorta = args.indexOf('--porta');
  const porta = iPorta >= 0 ? Number(args[iPorta + 1]) : config.porta;
  servidor.listen(porta, '127.0.0.1', () => {
    const endereco = `http://127.0.0.1:${porta}`;
    console.log(`Lia (${lia.descricao}) pronta em ${endereco}`);
    if (!simulada && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
      console.log('Aviso: ANTHROPIC_API_KEY não está definida. Se você não fez `ant auth login`, a Lia vai mostrar erro ao responder.');
      console.log('Para testar sem IA, acrescente --simulada ao comando.');
    }
    console.log('Para encerrar, feche esta janela ou aperte Ctrl+C.');
    if (args.includes('--abrir')) {
      const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', endereco]] : process.platform === 'darwin' ? ['open', [endereco]] : ['xdg-open', [endereco]];
      spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref();
    }
  });
}
