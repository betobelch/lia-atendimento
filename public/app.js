// Tela do painel. Recebe o estado do servidor ao vivo (/api/eventos) e redesenha.
// Todo texto vindo das conversas entra com textContent (nunca como HTML).
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const MODOS = {
    lia: { rotulo: 'Lia atendendo', explica: 'A Lia está respondendo esta conversa. Se você assumir, ela para na hora.' },
    aguardando: { rotulo: 'Aguardando consultor', explica: 'A Lia encaminhou esta conversa e parou de responder. Um consultor precisa assumir.' },
    consultor: { rotulo: 'Consultor na conversa', explica: 'Você está atendendo. A Lia não responde enquanto a conversa estiver com um consultor.' },
  };
  const CANAL = { whatsapp: 'WhatsApp', instagram: 'Instagram' };

  let estado = null;
  let atual = null;
  let ultimaQtd = 0;
  let ultimoId = null;

  const iniciais = (nome) => nome.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const el = (tag, cls, texto) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto != null) e.textContent = texto;
    return e;
  };

  // O painel atende dois perfis: a assessoria tem "consultor", o estúdio tem "atendente".
  const h = (texto) => (estado.humano === 'consultor' ? texto : texto.replaceAll('Consultor', 'Atendente').replaceAll('consultor', 'atendente'));
  let telaPronta = false;
  function prepararTela() {
    telaPronta = true;
    const nos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (nos.nextNode()) if (/onsultor/.test(nos.currentNode.data)) nos.currentNode.data = h(nos.currentNode.data);
    $('texto-cliente').placeholder = `Ex.: ${estado.exemplo}`;
    $('cartao-agenda').hidden = !estado.agenda;
  }

  /** Texto com *negrito* do WhatsApp, sem usar HTML. */
  function comNegrito(texto) {
    return texto.split(/(\*[^*\n]+\*)/).filter(Boolean).map((p) => (/^\*[^*\n]+\*$/.test(p) ? el('strong', null, p.slice(1, -1)) : document.createTextNode(p)));
  }

  async function acao(nome, corpo) {
    const r = await fetch(`/api/conversas/${encodeURIComponent(atual)}/${nome}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo || {}),
    });
    if (!r.ok) {
      const dados = await r.json().catch(() => ({}));
      alert(dados.erro || 'Não foi possível concluir a ação.');
    }
  }

  function conversaAtual() {
    return estado && estado.conversas.find((c) => c.id === atual);
  }

  function desenharLista() {
    const ul = $('conversas');
    ul.replaceChildren();
    for (const c of estado.conversas) {
      const li = el('li');
      const b = el('button', 'item');
      b.type = 'button';
      b.setAttribute('aria-current', String(c.id === atual));
      const av = el('span', `avatar ${c.cliente.canal}`, iniciais(c.cliente.nome));
      av.setAttribute('aria-hidden', 'true');
      const corpo = el('span', 'item-corpo');
      const topo = el('span', 'item-topo');
      topo.append(el('span', 'item-nome', c.cliente.nome), el('span', 'dica', CANAL[c.cliente.canal]));
      const ultima = [...c.mensagens].reverse().find((m) => m.autor !== 'sistema');
      const resumo = ultima ? `${ultima.autor === 'cliente' ? '' : ultima.autor === 'lia' ? 'Lia: ' : h('Consultor: ')}${ultima.texto.replace(/\*([^*\n]+)\*/g, '$1')}` : (c.cliente.memoria.length ? 'Cliente que já conversou antes' : 'Primeiro contato');
      corpo.append(topo, el('span', 'item-ultima', resumo), el('span', `status ${c.modo}`, h(MODOS[c.modo].rotulo)));
      b.append(av, corpo);
      b.addEventListener('click', () => { atual = c.id; ultimaQtd = -1; desenhar(); $('texto-cliente').focus(); });
      li.append(b);
      ul.append(li);
    }
  }

  function desenharChat(c) {
    const chat = document.querySelector('.chat');
    chat.classList.toggle('instagram', c.cliente.canal === 'instagram');
    const av = $('chat-avatar');
    av.className = `avatar ${c.cliente.canal}`;
    av.textContent = iniciais(c.cliente.nome);
    $('chat-nome').textContent = c.cliente.nome;
    $('chat-canal').textContent = c.cliente.contato;
    const st = $('chat-status');
    st.className = `status ${c.modo}`;
    st.textContent = h(MODOS[c.modo].rotulo);

    const ol = $('mensagens');
    const pertoDoFim = ol.scrollHeight - ol.scrollTop - ol.clientHeight < 80;
    ol.replaceChildren();
    if (!c.mensagens.length) {
      const v = el('li', 'vazio', c.cliente.memoria.length
        ? `${c.cliente.nome.split(' ')[0]} já conversou com a Lia antes (veja a memória ao lado). Escreva como se fosse o cliente para continuar.`
        : 'Primeiro contato. Escreva como se fosse o cliente para começar o atendimento.');
      ol.append(v);
    }
    for (const m of c.mensagens) {
      const li = el('li', `msg ${m.autor}${m.tipo ? ' ' + m.tipo : ''}`);
      if (m.autor === 'sistema') { li.textContent = m.texto; ol.append(li); continue; }
      const quem = m.autor === 'cliente' ? c.cliente.nome.split(' ')[0] : m.autor === 'lia' ? 'Lia (IA)' : h('Consultor');
      li.append(el('span', 'quem', quem), ...(m.autor === 'cliente' ? [document.createTextNode(m.texto)] : comNegrito(m.texto)));
      if (m.removidos) li.append(el('span', 'removido', 'Dado sensível removido antes de chegar à Lia.'));
      li.append(el('span', 'hora', hora(m.hora)));
      ol.append(li);
    }
    if (c.digitando) {
      const d = el('li', 'digitando', 'Lia está digitando');
      d.append(el('i'), el('i'), el('i'));
      ol.append(d);
    }
    const novas = c.mensagens.length !== ultimaQtd || c.id !== ultimoId;
    if (novas || pertoDoFim) ol.scrollTop = ol.scrollHeight;
    ultimaQtd = c.mensagens.length;
    ultimoId = c.id;

    $('form-consultor').hidden = c.modo === 'lia';
  }

  function desenharLateral(c) {
    $('explica-status').textContent = h(MODOS[c.modo].explica);
    const motivo = $('motivo');
    motivo.hidden = !c.motivo;
    motivo.textContent = c.motivo ? `Motivo do encaminhamento: ${c.motivo}` : '';
    $('assumir').hidden = c.modo === 'consultor';
    $('devolver').hidden = c.modo === 'lia';
    $('tentar').hidden = !(c.erro && c.modo === 'lia' && !c.digitando);

    const lista = (id, itens, vazio) => {
      const ul = $(id);
      ul.replaceChildren();
      if (!itens.length) ul.append(el('li', 'nada', vazio));
      for (const i of itens) ul.append(el('li', null, i));
    };
    lista('memoria', c.cliente.memoria, 'Nenhuma conversa anterior. Primeiro contato.');
    lista('aprendido', c.aprendido, 'Nada novo ainda.');
    if (estado.agenda) {
      lista('agenda', estado.agenda.map((a) => `${a.quando}: ${a.servico} (${a.nome.split(' ')[0]}, ${a.codigo})`), 'Nenhum agendamento futuro.');
      estado.agenda.forEach((a, i) => {
        if (a.telefone !== c.cliente.telefone) return;
        const li = $('agenda').children[i];
        li.classList.add('deste');
        const botoes = el('span', 'encerrar');
        for (const [nome, rotulo] of [['concluir', 'Atendido'], ['faltou', 'Faltou']]) {
          const b = el('button', 'botao botao-leve', rotulo);
          b.type = 'button';
          b.setAttribute('aria-label', `${rotulo}: ${a.servico}, ${a.codigo}`);
          b.addEventListener('click', () => acao(nome, { codigo: a.codigo }));
          botoes.append(b);
        }
        li.append(botoes);
      });
    }
    $('uso').textContent = c.uso
      ? `Última resposta: ${c.uso.modelo} · ${c.uso.input_tokens + (c.uso.cache_read_input_tokens || 0) + (c.uso.cache_creation_input_tokens || 0)} tokens de entrada (${c.uso.cache_read_input_tokens || 0} do cache) · ${c.uso.output_tokens} de saída`
      : '';
  }

  function atualizarEspera() {
    const c = conversaAtual();
    const aviso = $('aviso-espera');
    if (!c) return;
    if (c.modo !== 'lia') aviso.textContent = c.modo === 'consultor' ? 'A Lia está pausada nesta conversa.' : h('A Lia não responde mais: aguardando um consultor assumir.');
    else if (c.digitando) aviso.textContent = 'A Lia está escrevendo a resposta…';
    else if (c.respondeAte) {
      const s = Math.max(0, Math.ceil((new Date(c.respondeAte) - Date.now()) / 1000));
      aviso.textContent = `A Lia responde em ${s} s se o cliente não mandar mais nada (mensagens seguidas são respondidas juntas).`;
    } else aviso.textContent = `A Lia espera ${estado.esperaSegundos} s sem mensagens novas antes de responder.`;
  }

  function desenhar() {
    if (!estado) return;
    if (!telaPronta) prepararTela();
    if (!atual || !conversaAtual()) atual = estado.conversas[0]?.id;
    $('assessoria').textContent = `${estado.assessoria} (nome fictício)`;
    const selo = $('selo-ia');
    selo.textContent = estado.ia;
    selo.classList.toggle('simulada', estado.simulada);
    desenharLista();
    const c = conversaAtual();
    if (!c) return;
    desenharChat(c);
    desenharLateral(c);
    atualizarEspera();
  }

  function enviarAoApertarEnter(textarea, form) {
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
    });
  }

  $('form-cliente').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('texto-cliente');
    if (!t.value.trim()) return;
    acao('cliente', { texto: t.value });
    t.value = '';
  });
  $('form-consultor').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('texto-consultor');
    if (!t.value.trim()) return;
    acao('consultor', { texto: t.value });
    t.value = '';
  });
  enviarAoApertarEnter($('texto-cliente'), $('form-cliente'));
  enviarAoApertarEnter($('texto-consultor'), $('form-consultor'));
  $('assumir').addEventListener('click', () => acao('assumir'));
  $('devolver').addEventListener('click', () => acao('devolver'));
  $('tentar').addEventListener('click', () => acao('tentar'));
  $('nova').addEventListener('click', () => acao('nova'));
  $('reiniciar').addEventListener('click', async () => {
    if (!confirm('Apagar todas as conversas da demonstração e voltar ao início?')) return;
    await fetch('/api/reiniciar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  });
  $('ver-painel').addEventListener('click', () => {
    const lateral = $('lateral');
    const aberta = lateral.classList.toggle('aberta');
    $('ver-painel').setAttribute('aria-expanded', String(aberta));
  });

  const fonte = new EventSource('/api/eventos');
  fonte.onmessage = (e) => { estado = JSON.parse(e.data); desenhar(); };
  setInterval(atualizarEspera, 250);
})();
