<div align="center">

# Lia · AI customer service assistant

**A virtual agent for WhatsApp and Instagram that answers with Claude, remembers every client, protects sensitive data and knows when to hand the conversation to a person.**

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Claude API](https://img.shields.io/badge/Claude%20API-Anthropic-D97757?style=flat-square)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Tests](https://img.shields.io/badge/tests-36%20passing-2EA043?style=flat-square)
[![MIT License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

[🇧🇷 Português](README.md) · 🇺🇸 English

</div>

![Lia's dashboard: client list, a WhatsApp conversation handed off to a consultant with the reason, and the client's memory on the side](capturas/3-encaminhamento.webp)

> **Demo.** The agency (Ponte Atlântica), the clients, the prices and the knowledge base are fictional. There is no real WhatsApp or Instagram connection: the presenter types as the client. The interface and the conversations are in Portuguese.

## The problem

An immigration consultancy gets dozens of messages a day on WhatsApp and Instagram, many outside business hours and
almost always with the same questions: visa types, documents, timelines, prices. Answering everything by hand slows
down service for existing clients. A typical chatbot does it poorly: it forgets what the client said last week,
replies message by message when people write in bursts, stores documents clients paste into the chat, and cannot
recognize a delicate case (such as a denied visa) that needs a specialist.

## The solution

**Lia** is an AI assistant (Claude, by Anthropic) that follows the agency's sales script and a knowledge base of 10
topics. The demo dashboard simulates conversations with five clients and shows what matters in real customer service:

- **Memory across conversations:** Lia picks up where things left off ("I got the certificate") without asking everything again, and what she learns in one conversation goes into the client's memory.
- **Bursts of messages answered together:** she waits for 4 seconds of silence and answers everything at once. If a new message arrives while she is writing, the draft is discarded and redone.
- **Sensitive data removed before it reaches the AI:** passport, CPF, RG, NIF, bank details, card numbers, IBAN and Pix keys are erased before storage and before being sent to the model.
- **Handoff to a human:** requests for a person, denied visas or urgent cases go to a consultant, with the reason. From then on Lia stops replying.
- **A consultant can take over at any time:** the in-flight call is cancelled and nothing is sent, even if the AI finishes answering afterwards.
- **Simulated mode without AI:** canned keyword-based replies to test the screens and flows at no cost and without credentials.

### What the code guarantees beyond the prompt

Important rules do not rely only on the AI following the prompt: the program enforces them too. If the AI flags a
handoff but forgets the agreed sentence, the program adds it. If Claude refuses a message, the API tries another
model in the same call (`fallbacks: "default"`); if there is still no answer, the client gets the handoff sentence
and the conversation goes to a consultant.

## Tech stack

| Area | What was used |
|---|---|
| AI | Claude API (`@anthropic-ai/sdk`), model `claude-opus-5-5` with `low` effort |
| Replies | Structured outputs (JSON with 1 to 3 messages, handoff flag, reason and facts for the memory) |
| Cost | Prompt caching: the fixed prompt is cached and the client memory goes in a separate block |
| Server | Plain Node.js (`http`), bound to `127.0.0.1` only |
| Dashboard | HTML, CSS and vanilla JavaScript with live updates |
| Tests | `node:test` (36 tests) + 10 scenarios against the real AI |

## Results

- **36 automated tests passing, without AI and at no cost:** sensitive-data removal, prompt assembly with the 10 knowledge bases, merging bursts of messages, discarding a reply when a new message arrives, a consultant taking over mid-reply, handoff, AI errors and refusals, memory across conversations and the server routes.
- **10 conversation scenarios against the real AI** (`npm run cenarios`): first contact, bursts of messages, returning client, request for a human, denied visa, sensitive data, price not in the knowledge base, "are you a person?", request for a guarantee and frustrated client. Each reply is checked against the prompt rules and saved to a report.
- **Visible cost:** the dashboard shows the tokens of the last reply, and prompt caching lowers the cost of each message.
- **Ready for real content:** just replace the files in `base-de-conhecimento/` with the agency's real texts.

## Running locally

Requires [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run simulada   # dashboard with canned replies (no AI, no cost)
npm start          # dashboard with the real Lia (needs credentials)
npm test           # automated tests
```

On Windows you can also double-click `Abrir Lia (simulada, sem IA).bat` or `Abrir Lia.bat`.
The dashboard opens at <http://127.0.0.1:9530> and only answers on this computer.

**API credentials (for the real Lia):** Lia uses the Anthropic API, billed separately through a Claude Console
account (not the same as a claude.ai subscription). Log in with the CLI (`ant auth login`) or set the
`ANTHROPIC_API_KEY` environment variable before starting. Never put the key in project files. Without credentials
the dashboard still opens and each reply becomes a warning for the operator; nothing is sent to the client.

### Demo script

1. **First contact:** open **Rafael Lima** (Instagram) and type "oi, quero ir morar em Portugal com minha família" (hi, I want to move to Portugal with my family).
2. **Bursts of messages:** send two or three quick messages. Lia waits 4 seconds and answers them all at once.
3. **Memory:** open **Mariana Souza** and type "oi, voltei! consegui a certidão" (hi, I'm back! I got the certificate). Lia picks up without asking everything again.
4. **Sensitive data:** type "meu passaporte é FZ123456" (my passport is FZ123456). The number is erased before it reaches Lia.
5. **Handoff:** open **Carlos Mendes** and type "meu visto foi negado, dá pra recorrer?" (my visa was denied, can I appeal?). Lia hands off to a consultant and stops replying.
6. **Consultant takes over:** click **Assumir conversa** (take over) and reply as the consultant. **Devolver para a Lia** gives the conversation back.
7. **Memory across conversations:** **Encerrar e começar nova conversa** (end and start a new conversation) moves what Lia learned into the client's memory.

**Reiniciar demonstração** (restart demo), at the top, resets everything.

## Lia 2.0: booking over WhatsApp (Estúdio Exemplo)

The same panel also opens with a fictional beauty studio, where Lia books, reschedules and cancels appointments:

```bash
npm run estudio:simulada   # canned replies, no AI and no cost
npm run estudio            # the real Lia (needs a credential)
```

The panel opens at <http://127.0.0.1:9531>.


- **Simulated calendar:** Lia uses six tools (check, create, reschedule, cancel, look up and hand off), and every action shows up in the conversation.
- **Rules enforced in code:** only free slots can be booked, changes need 24 hours' notice, and each customer can only reach their own bookings.
- **Google review request:** when the team marks a booking as "Atendido" (attended), Lia sends a single message with the review link. No-shows get nothing, and the request waits while a conversation is open or with the team. Everyone gets the same text, because Google does not allow asking only happy customers or offering anything in return.
- **Request link, text and delay:** set under `avaliacao` in `estudio/config.json`. The link is the "Ask for reviews" one from the Google Business Profile. The 6-second delay is for the demo only; in real use, something like 1 to 2 hours (3600 to 7200).
- **To switch the business:** edit `estudio/config.json` and `estudio/clientes.json`. The script is in `prompt/lia-agendamento.md`.

**Booking: three messages in a row, a calendar check and a confirmed slot**

![Booking: three messages in a row, a calendar check and a confirmed slot](capturas/2.0/1-agendamento.webp)

**Rescheduling: Lia finds the customer’s appointment and moves it**

![Rescheduling: Lia finds the customer’s appointment and moves it](capturas/2.0/2-remarcacao.webp)

**24-hour notice: a last-minute cancellation goes to the team**

![24-hour notice: a last-minute cancellation goes to the team](capturas/2.0/3-prazo-de-cancelamento.webp)

**Complaint: Lia calls a person and stops replying**

![Complaint: Lia calls a person and stops replying](capturas/2.0/4-reclamacao.webp)

**Review: after the appointment, Lia sends the Google link and says thanks**

![Review: after the appointment, Lia sends the Google link and says thanks](capturas/2.0/6-avaliacao.webp)

**On a phone**

<img src="capturas/2.0/5-celular.webp" width="300" alt="On a phone">

> The screenshots show the simulated mode (no AI). Version 2.0 with Claude is implemented and tested against fake API responses, but has not been validated with the real API yet.

## How Lia is built

| What | Where |
|---|---|
| Sales prompt, unchanged | `prompt/lia.md` |
| Technical instructions (reply format, merged messages, removed data) | `prompt/formato.md` |
| The 10 knowledge bases (fictional, marked **[EXEMPLO]**) | `base-de-conhecimento/` |
| Agency name, model, effort, wait time and port | `config.json` |
| Fictional clients and their memory | `dados/clientes.json` |

On startup the program fills the prompt with the agency name and the content of the 10 knowledge bases. The visa
texts are general and **must be reviewed by the agency** before any real use, because immigration rules change.

## Limitations

- Not connected to WhatsApp or Instagram. That would require the official WhatsApp Business and Instagram (Meta) APIs with a verified business account.
- On real WhatsApp, a message sent more than 24 hours after the customer's last one needs a Meta-approved template and the customer's consent. This applies to the review request.
- Conversations live in memory only and disappear when the app closes or restarts.
- The dashboard has no login and only accepts connections from this computer. Do not put it on a public server without authentication.
- Sensitive-data removal uses common patterns and does not catch every possible format.

## Project structure

```
src/servidor.js     dashboard and routes (http://127.0.0.1:9530)
src/conversas.js    conversation state and service rules
src/lia.js          Claude call and reply parsing
src/avaliacao.js    review request after the appointment
src/simulada.js     canned replies for simulated mode
src/prompt.js       builds the prompt with the knowledge bases and memory
src/sensivel.js     removes sensitive data
public/             dashboard UI
capturas/           dashboard screenshots (simulated mode)
ferramentas/        test scenarios against the real AI
test/               automated tests (npm test)
```

## License

[MIT](LICENSE).

---

<div align="center">

Made by **Roberto Belchior** · [Bit & Traço](https://any.bittracos.workers.dev)

</div>
