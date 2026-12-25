<div align="center">

# Lia · Assistente virtual de atendimento com IA

**Atendente virtual para WhatsApp e Instagram que responde com o Claude, lembra de cada cliente, protege dados sensíveis e sabe a hora de passar a conversa para uma pessoa.**

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Claude API](https://img.shields.io/badge/Claude%20API-Anthropic-D97757?style=flat-square)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Testes](https://img.shields.io/badge/testes-36%20passando-2EA043?style=flat-square)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue?style=flat-square)](LICENSE)

🇧🇷 Português · [🇺🇸 English](README.en.md)

</div>

![Painel da Lia: lista de clientes, conversa de WhatsApp encaminhada para um consultor, com o motivo e a memória do cliente ao lado](capturas/3-encaminhamento.webp)

> **Demonstração.** A assessoria (Ponte Atlântica), os clientes, os preços e a base de conhecimento são fictícios. Não há ligação com WhatsApp ou Instagram de verdade: quem apresenta escreve no lugar do cliente.

## O problema

Uma assessoria migratória recebe dezenas de mensagens por dia no WhatsApp e no Instagram, muitas fora do horário
comercial e quase sempre com as mesmas perguntas: tipos de visto, documentos, prazos, preços. Responder tudo à mão
atrasa o atendimento de quem já é cliente. Um chatbot comum resolve mal: esquece o que o cliente contou na semana
anterior, responde mensagem por mensagem quando a pessoa escreve em rajadas, guarda documentos que o cliente manda
no chat e não sabe reconhecer um caso delicado (como um visto negado) que precisa de um especialista.

## A solução

A **Lia** é uma assistente com IA (Claude, da Anthropic) que segue o roteiro comercial da assessoria e uma base de
conhecimento de 10 assuntos. O painel de demonstração simula conversas com cinco clientes e mostra o que importa
num atendimento real:

- **Memória entre conversas:** a Lia retoma de onde parou ("consegui a certidão") sem perguntar tudo de novo, e o que aprende numa conversa vai para a memória do cliente.
- **Mensagens seguidas respondidas juntas:** espera 4 segundos de silêncio e responde tudo de uma vez. Se chegar mensagem nova enquanto escreve, descarta a resposta e refaz.
- **Dados sensíveis removidos antes de chegar à IA:** passaporte, CPF, RG, NIF, dados bancários, cartão, IBAN e chave Pix são apagados antes de guardar e antes de enviar ao modelo.
- **Encaminhamento para humano:** pedidos de pessoa, vistos negados ou urgências vão para um consultor, com o motivo. A partir daí a Lia para de responder.
- **Consultor assume a qualquer momento:** a chamada em andamento é cancelada e nada é enviado, mesmo que a IA termine de responder depois.
- **Modo simulado sem IA:** respostas prontas por palavra-chave, para testar a tela e os fluxos sem custo e sem credencial.

### O que o código garante, além do prompt

Regras importantes não dependem só da IA obedecer o prompt: o programa também as garante. Se a IA marcar o
encaminhamento e esquecer a frase combinada, o programa acrescenta. Se o Claude recusar uma mensagem, a API tenta
outro modelo na mesma chamada (`fallbacks: "default"`); se mesmo assim não houver resposta, o cliente recebe a frase
de encaminhamento e a conversa vai para um consultor.

## Tecnologias

| Área | O que foi usado |
|---|---|
| IA | Claude API (`@anthropic-ai/sdk`), modelo `claude-opus-5-5` com esforço `low` |
| Respostas | Structured outputs (JSON com 1 a 3 mensagens, encaminhamento, motivo e fatos para a memória) |
| Custo | Prompt caching: o prompt fixo fica em cache e a memória do cliente vai num bloco separado |
| Servidor | Node.js puro (`http`), só em `127.0.0.1` |
| Painel | HTML, CSS e JavaScript puro, com atualização em tempo real |
| Testes | `node:test` (36 testes) + 10 cenários com a IA real |

## Resultado

- **36 testes automatizados passando, sem IA e sem custo:** remoção de dados sensíveis, montagem do prompt com as 10 bases, mensagens seguidas juntadas, resposta descartada quando chega mensagem nova, consultor assumindo no meio da resposta, encaminhamento, erro e recusa da IA, memória entre conversas e as rotas do servidor.
- **10 cenários de conversa com a IA real** (`npm run cenarios`): primeiro contato, mensagens seguidas, cliente que volta, pedido de humano, visto negado, dado sensível, preço fora da base, "você é uma pessoa?", pedido de garantia e cliente frustrado. Cada resposta é checada contra as regras do prompt e salva num relatório.
- **Custo visível:** o painel mostra os tokens da última resposta, e o cache do prompt reduz o custo de cada mensagem.
- **Pronto para trocar a base:** basta substituir os arquivos de `base-de-conhecimento/` pelos textos reais da assessoria.

## Como rodar

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
npm install
npm run simulada   # painel com respostas prontas (sem IA, sem custo)
npm start          # painel com a Lia de verdade (precisa de credencial)
npm test           # testes automáticos
```

No Windows também dá para abrir com dois cliques em `Abrir Lia (simulada, sem IA).bat` ou `Abrir Lia.bat`.
O painel abre em <http://127.0.0.1:9530> e só responde neste computador.

**Credencial da API (para a Lia real):** a Lia usa a API da Anthropic, cobrada à parte numa conta do Claude Console
(diferente da assinatura do claude.ai). Faça login com o CLI `ant auth login` ou defina a variável
`ANTHROPIC_API_KEY` antes de abrir. Nunca coloque a chave em arquivos do projeto. Sem credencial, o painel abre
normalmente e cada resposta vira um aviso para o operador; nada é enviado ao cliente.

### Roteiro para apresentar

1. **Primeiro contato:** abra **Rafael Lima** (Instagram) e escreva "oi, quero ir morar em Portugal com minha família".
2. **Mensagens seguidas:** mande duas ou três mensagens rápidas. A Lia espera 4 segundos e responde a todas de uma vez.
3. **Memória:** abra **Mariana Souza** e escreva "oi, voltei! consegui a certidão". A Lia retoma sem perguntar tudo de novo.
4. **Dado sensível:** escreva "meu passaporte é FZ123456". O número é apagado antes de chegar à Lia.
5. **Encaminhamento:** abra **Carlos Mendes** e escreva "meu visto foi negado, dá pra recorrer?". A Lia passa para um consultor e para de responder.
6. **Consultor assume:** clique em **Assumir conversa** e responda como consultor. **Devolver para a Lia** devolve a conversa.
7. **Memória entre conversas:** em **Encerrar e começar nova conversa**, o que a Lia aprendeu vai para a memória do cliente.

**Reiniciar demonstração**, no topo, volta tudo ao início.

## Lia 2.0: agendamento pelo WhatsApp (Estúdio Exemplo)

O mesmo painel também abre com um estúdio de beleza fictício, em que a Lia marca, remarca e cancela horários:

```bash
npm run estudio:simulada   # respostas prontas, sem IA e sem custo
npm run estudio            # Lia de verdade (precisa de credencial)
```

No Windows, use os arquivos `Abrir Lia Estudio`. O painel abre em <http://127.0.0.1:9531>.


- **Agenda simulada:** a Lia usa seis ferramentas (consultar, criar, remarcar, cancelar, buscar e transferir), e cada ação aparece na conversa.
- **Regras garantidas no código:** só marca horário livre, só altera com 24 horas de antecedência e cada cliente só acessa os próprios agendamentos.
- **Pedido de avaliação no Google:** quando a equipe marca "Atendido" na agenda, a Lia manda uma única mensagem com o link. Quem faltou não recebe, e o pedido espera se a conversa estiver em aberto ou com a equipe. O texto é igual para todos, porque o Google não permite pedir avaliação só a quem gostou nem em troca de brinde.
- **Link, texto e espera do pedido:** ficam em `avaliacao`, no `estudio/config.json`. O link é o de "Pedir avaliações" do Perfil da Empresa no Google. A espera de 6 segundos é só para a demonstração; no uso real, algo como 1 a 2 horas (3600 a 7200).
- **Para trocar o negócio:** edite `estudio/config.json` (serviços, preços, horários) e `estudio/clientes.json`. O roteiro está em `prompt/lia-agendamento.md`.

**Agendamento: três mensagens seguidas, consulta à agenda e horário confirmado**

![Agendamento: três mensagens seguidas, consulta à agenda e horário confirmado](capturas/2.0/1-agendamento.webp)

**Remarcação: a Lia encontra o horário do cliente e muda a data**

![Remarcação: a Lia encontra o horário do cliente e muda a data](capturas/2.0/2-remarcacao.webp)

**Prazo de 24 horas: cancelamento em cima da hora vai para a equipe**

![Prazo de 24 horas: cancelamento em cima da hora vai para a equipe](capturas/2.0/3-prazo-de-cancelamento.webp)

**Reclamação: a Lia chama uma pessoa e para de responder**

![Reclamação: a Lia chama uma pessoa e para de responder](capturas/2.0/4-reclamacao.webp)

**Avaliação: depois do atendimento, a Lia manda o link do Google e agradece**

![Avaliação: depois do atendimento, a Lia manda o link do Google e agradece](capturas/2.0/6-avaliacao.webp)

**No celular**

<img src="capturas/2.0/5-celular.webp" width="300" alt="No celular">

> As imagens são do modo simulado (sem IA). A versão 2.0 com o Claude está implementada e coberta por testes com respostas falsas da API, mas ainda não foi validada com a API real.

## Como a Lia é montada

| O quê | Onde |
|---|---|
| Prompt comercial, sem mudanças | `prompt/lia.md` |
| Instruções técnicas (formato da resposta, mensagens juntadas, dados removidos) | `prompt/formato.md` |
| As 10 bases de conhecimento (fictícias, marcadas **[EXEMPLO]**) | `base-de-conhecimento/` |
| Nome da assessoria, modelo, esforço, espera e porta | `config.json` |
| Clientes fictícios e a memória de cada um | `dados/clientes.json` |

Ao abrir, o programa preenche o prompt com o nome da assessoria e o conteúdo das 10 bases. Os textos sobre vistos
são gerais e **precisam ser revisados pela assessoria** antes de qualquer uso real, porque as regras de imigração mudam.

## Limites

- Não está ligado ao WhatsApp nem ao Instagram. Para isso seria preciso a API oficial do WhatsApp Business e do Instagram (Meta), com conta comercial verificada.
- No WhatsApp real, mensagem enviada mais de 24 horas depois da última do cliente exige um modelo aprovado pela Meta e o consentimento do cliente. Isso vale para o pedido de avaliação.
- As conversas ficam só na memória e somem ao fechar ou reiniciar.
- O painel não tem login: aceita só conexões deste computador. Não coloque num servidor público sem autenticação.
- A remoção de dados sensíveis usa padrões comuns e não pega todos os formatos possíveis.

## Estrutura

```
src/servidor.js     painel e rotas (http://127.0.0.1:9530)
src/conversas.js    estado das conversas e regras de atendimento
src/lia.js          chamada ao Claude e leitura da resposta
src/avaliacao.js    pedido de avaliação depois do atendimento
src/simulada.js     respostas prontas do modo simulado
src/prompt.js       monta o prompt com as bases e a memória
src/sensivel.js     remove dados sensíveis
public/             tela do painel
capturas/           imagens do painel (modo simulado)
ferramentas/        cenários de teste com a IA real
test/               testes automáticos (npm test)
```

## Licença

[MIT](LICENSE).

---

<div align="center">

Feito por **Roberto Belchior** · [Bit & Traço](https://any.bittracos.workers.dev)

</div>
