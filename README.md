# Lia: assistente virtual de atendimento (demonstração)

Painel de demonstração da **Lia**, assistente virtual de atendimento comercial de uma assessoria migratória para Portugal. Ele simula as conversas de WhatsApp e Instagram com cinco clientes fictícios. Quem apresenta escreve no lugar do cliente, a Lia responde com o Claude (IA da Anthropic) e um consultor pode assumir a conversa a qualquer momento.

![Painel da Lia: lista de clientes, conversa de WhatsApp e memória da cliente](capturas/2-memoria.webp)

**Ambiente de demonstração:** clientes, empresa, preços e base de conhecimento são fictícios. Não há ligação com WhatsApp ou Instagram de verdade.

## Como abrir

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

| Atalho | O que faz |
|---|---|
| `Abrir Lia.bat` | Abre o painel com a **Lia de verdade** (Claude). Precisa de credencial da API, veja abaixo |
| `Abrir Lia (simulada, sem IA).bat` | Abre o painel com **respostas prontas por palavra-chave**. Serve para testar a tela e os fluxos sem custo e sem credencial. Não mostra a qualidade da Lia |

O painel abre em <http://127.0.0.1:9530> e só responde neste computador. Para encerrar, feche a janela preta.

Pelo terminal: `npm install` na primeira vez, depois `npm start` (Lia real) ou `npm run simulada`.

### Credencial da API (para a Lia real)

A Lia usa a API da Anthropic, cobrada à parte numa conta do **Claude Console**, que é diferente de uma assinatura do claude.ai. Duas formas:

1. **Login no navegador:** instale o CLI da Anthropic (`ant`) e rode `ant auth login`. Não é preciso criar chave.
2. **Chave da API:** crie uma chave no Claude Console e defina a variável `ANTHROPIC_API_KEY` antes de abrir. No PowerShell: `$env:ANTHROPIC_API_KEY = "sua-chave"`. Nunca coloque a chave em arquivos do projeto.

Sem credencial, o painel abre normalmente, mas cada resposta da Lia vira um aviso vermelho para o operador. Nenhuma mensagem é enviada ao cliente.

## Roteiro para apresentar

1. **Primeiro contato:** abra **Rafael Lima** (Instagram) e escreva "oi, quero ir morar em Portugal com minha família".
2. **Mensagens seguidas:** mande duas ou três mensagens rápidas. A Lia espera 4 segundos de silêncio e responde a todas de uma vez. A contagem aparece acima da caixa de texto.
3. **Memória:** abra **Mariana Souza**. A memória ao lado mostra o que ela já contou (visto D7, marido, certidão). Escreva "oi, voltei! consegui a certidão": a Lia retoma sem perguntar tudo de novo.
4. **Dado sensível:** escreva "meu passaporte é FZ123456". O número é apagado antes de chegar à Lia, e ela avisa que não precisa mandar.
5. **Encaminhamento:** abra **Carlos Mendes** e escreva "meu visto foi negado, dá pra recorrer?". A Lia encaminha para um consultor, mostra o motivo e para de responder.
6. **Consultor assume:** clique em **Assumir conversa** e responda como consultor. A Lia fica em silêncio. **Devolver para a Lia** devolve a conversa a ela.
7. **Memória entre conversas:** em **Encerrar e começar nova conversa**, o que a Lia aprendeu passa para a memória do cliente.

**Reiniciar demonstração**, no topo, apaga tudo e volta ao início. As conversas ficam só na memória do programa e somem ao fechar.

## O que o código garante, além do prompt

O prompt pede, e o programa também garante:

- **Mensagens seguidas são respondidas juntas.** Se chegar mensagem nova enquanto a Lia está escrevendo, a resposta em andamento é descartada e refeita com todas as mensagens.
- **Consultor assumiu, a Lia para na hora.** A chamada em andamento é cancelada e nada é enviado, mesmo que a IA termine de responder depois.
- **Depois de encaminhar, a Lia não responde mais** até alguém devolver a conversa.
- **Dados sensíveis são removidos** (passaporte, CPF, RG, NIF, dados bancários, cartão, IBAN, chave Pix) antes de guardar a mensagem e antes de enviar para a IA (`src/sensivel.js`). São padrões comuns; não pegam tudo.
- **Encaminhamento sempre com a frase combinada.** Se a IA marcar o encaminhamento e esquecer a frase, o programa acrescenta.
- **Recusa da IA:** se o Claude recusar uma mensagem por segurança, a API tenta outro modelo na mesma chamada (`fallbacks: "default"`). Se mesmo assim não houver resposta, o cliente recebe a frase de encaminhamento e a conversa vai para um consultor.

## Como a Lia é montada

| O quê | Onde |
|---|---|
| Prompt original, sem mudanças | `prompt/lia.md` |
| Instruções técnicas (formato da resposta, mensagens juntadas, dados removidos) | `prompt/formato.md` |
| As 10 bases de conhecimento (fictícias) | `base-de-conhecimento/01-...md` a `10-...md` |
| Nome da assessoria, modelo, esforço, espera e porta | `config.json` |
| Clientes fictícios e a memória de cada um | `dados/clientes.json` |

Ao abrir, o programa troca `[NOME DA ASSESSORIA]` pelo nome do `config.json` e o marcador `[COLE AQUI OS RESUMOS DAS 10 BASES...]` pelo conteúdo das 10 bases. A memória do cliente vai num bloco separado, depois do prompt fixo, para o prompt fixo ficar em cache e sair mais barato.

A resposta da Lia vem em JSON (structured outputs), com 1 a 3 mensagens curtas, se deve encaminhar, o motivo e os fatos novos para a memória.

- **Modelo:** `claude-opus-5-5`, com esforço `low` (respostas mais rápidas, bom para conversa). Os dois ficam no `config.json`.
- **Custo:** cada resposta manda o prompt inteiro (a maior parte vem do cache) e o histórico da conversa. O painel mostra os tokens da última resposta no canto de baixo da coluna da direita.

### Para usar com a base real

Troque os arquivos de `base-de-conhecimento/` pelos resumos reais (um assunto por arquivo; os títulos com `#` viram subtítulos dentro do prompt). Tudo que está lá hoje tem a marca **[EXEMPLO]**: preços inventados e textos gerais sobre vistos que **precisam ser revisados pela assessoria**, porque as regras de imigração mudam.

## Testes

```
npm test          testes automáticos, sem IA e sem custo
npm run cenarios  10 conversas de teste com a Lia real (precisa de credencial; custa alguns centavos de dólar)
```

`npm test` confere: remoção de dados sensíveis, montagem do prompt com as 10 bases, mensagens seguidas juntadas, resposta descartada quando chega mensagem nova, consultor assumindo no meio da resposta, encaminhamento, erro e recusa da IA, memória entre conversas e as rotas do servidor.

`npm run cenarios` manda à Lia real dez situações: primeiro contato, mensagens seguidas, cliente que volta, pedido de humano, visto negado, dado sensível, preço fora da base, "você é uma pessoa?", pedido de garantia e cliente frustrado. Para cada uma, checa as regras do prompt e salva as respostas em `relatorios/cenarios-*.md`. As checagens automáticas são simples; leia as respostas.

## Limites

- Não está ligado a WhatsApp nem Instagram. Para isso seria preciso a API oficial do WhatsApp Business e do Instagram (Meta), com conta comercial verificada.
- As conversas não ficam salvas: somem ao fechar ou reiniciar.
- O painel não tem login. Ele só aceita conexões deste computador; não coloque num servidor público sem login.

## Estrutura

```
src/servidor.js     painel e rotas (http://127.0.0.1:9530)
src/conversas.js    estado das conversas e regras de atendimento
src/lia.js          chamada ao Claude e leitura da resposta
src/simulada.js     respostas prontas do modo simulado
src/prompt.js       monta o prompt com as bases e a memória
src/sensivel.js     remove dados sensíveis
public/             tela do painel
capturas/           imagens do painel (modo simulado)
ferramentas/        cenários de teste com a IA real
test/               testes automáticos (npm test)
```
