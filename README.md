# Bot de WhatsApp — Domenech Automações

Assistente que atende quem chama no WhatsApp, descobre o que a pessoa
precisa, guarda o lead e te avisa. Roda em Cloudflare Workers, de graça,
em cima da API oficial da Meta.

```
  WhatsApp  ->  Meta Cloud API  ->  webhook no Worker  ->  KV
                                            |
                                            +-> /leads (painel privado)
```

## O que ele faz

1. Alguém manda a primeira mensagem.
2. O bot se apresenta e mostra um menu de 4 opções.
3. Pergunta qual é a tarefa manual, em qual sistema, e o nome da pessoa.
4. Guarda o lead e te manda pro painel.
5. Depois disso ele **cala a boca** — a conversa é sua.

Fora das 9h–18h de segunda a sexta ele avisa o horário na saudação e diz
quando você responde. Quem escolhe "falar com o Emerson" pula tudo.

## Arquivos

```
src/index.js     webhook, assinatura, rotas
src/fluxo.js     a conversa (é aqui que se muda o texto)
src/wa.js        envio pra Cloud API
src/horario.js   horário de atendimento
src/painel.js    página /leads
teste/conversa.js  roda a conversa inteira sem Meta nem Cloudflare
```

Pra testar qualquer mudança antes de subir:

```bash
node teste/conversa.js
```

---

# Montagem

## 1. App na Meta

1. `developers.facebook.com` → **Meus apps** → **Criar app**
2. Caso de uso: **Outro** → tipo: **Negócios**
3. Dentro do app: **Adicionar produto** → **WhatsApp** → Configurar

Na tela do WhatsApp você já ganha um **número de teste gratuito**. Use ele
pra montar tudo. Ele só conversa com até 5 números que você cadastrar ali
mesmo (cadastre o seu).

Anote dessa tela:
- **Identificação do número de telefone** (`PHONE_NUMBER_ID`) — é um número
  comprido, não é o telefone
- **Token de acesso temporário** — vale 24h, serve pra testar

E em **Configurações do app → Básico**, anote a **Chave Secreta do App**
(`APP_SECRET`).

## 2. KV no Cloudflare

Painel do Cloudflare → **Storage & Databases** → **KV** → **Create namespace**.

Nome: `domenech-bot`. Copie o **ID** e cole no `wrangler.jsonc`, no lugar
de `COLE_AQUI_O_ID_DO_KV`.

## 3. Subir o Worker

Mesmo caminho do site: repositório no GitHub, e no Cloudflare
**Workers & Pages → Create → Import a repository**.

Nome do Worker: **`bot`** — assim a URL fica `https://bot.domenech.workers.dev`.

## 4. Segredos

No Worker → **Settings** → **Variables and Secrets** → tipo **Secret**:

| Nome | O que é |
|---|---|
| `WHATSAPP_TOKEN` | o token de acesso da Meta |
| `PHONE_NUMBER_ID` | a identificação do número |
| `VERIFY_TOKEN` | você inventa uma frase qualquer, só precisa bater |
| `APP_SECRET` | a chave secreta do app |
| `ADMIN_SENHA` | a senha pra abrir `/leads` |
| `MEU_NUMERO` | `5511945931084` (só pro aviso, item 7) |

**Nenhum desses vai pro git.** Secret do Worker fica só no Cloudflare.

## 5. Ligar o webhook

Na Meta, em **WhatsApp → Configuração**, na caixa de Webhook, clique
**Editar**:

- **URL de retorno de chamada:** `https://bot.domenech.workers.dev/webhook`
- **Token de verificação:** o mesmo `VERIFY_TOKEN` que você cadastrou

Clique em **Verificar e salvar**. Se der erro aqui, é porque o Worker não
subiu ou o token está diferente.

Depois, em **Campos do webhook**, clique **Gerenciar** e marque
**`messages`**. Sem isso nada chega.

## 6. Testar

Mande "oi" do seu celular pro número de teste. Tem que vir o menu.

Se não vier: Worker → **Logs** → **Begin log stream**, e mande de novo.
O erro aparece ali.

Os leads ficam em `https://bot.domenech.workers.dev/leads`
(usuário: qualquer coisa, senha: a `ADMIN_SENHA`).

---

# Quando for pra valer

## Token permanente

O token de teste morre em 24h. Pro definitivo:

**business.facebook.com** → **Configurações do negócio** → **Usuários do
sistema** → **Adicionar** → função **Administrador**. Depois
**Adicionar ativos** → seu app → controle total. Então **Gerar novo token**,
escolha o app e marque:

- `whatsapp_business_messaging`
- `whatsapp_business_management`

Marque **nunca expira**. Troque o `WHATSAPP_TOKEN` no Worker.

## Número de verdade

⚠️ **Um número não pode estar nos dois lugares ao mesmo tempo.** Se você
registrar o **11 94593-1084** na Cloud API, ele **para de funcionar no app
do celular** — some o WhatsApp Business do telefone, e o atendimento passa
a ser pelo Gerenciador do WhatsApp ou por um painel que eu faça.

As três saídas:

1. **Chip novo só pro bot.** O site e o Instagram passam a apontar pra ele.
   O seu número pessoal continua intacto. É o mais seguro.
2. **Migrar o 94593-1084.** Fica tudo num número só, mas você perde o app.
3. **Deixar no número de teste** enquanto não decide. Funciona, só não dá
   pra divulgar.

Não dá pra desfazer no mesmo dia: devolver o número pro app exige apagar
o registro na API e esperar. Decida com calma.

## Aviso de lead novo no seu WhatsApp

Pra Meta deixar o bot te mandar mensagem fora de uma conversa ativa, o
texto precisa ser um **template aprovado**.

**Gerenciador do WhatsApp** → **Modelos de mensagem** → **Criar modelo**:

- Categoria: **Utilitário**
- Nome: `novo_lead`
- Idioma: **Português (BR)**
- Corpo:

```
Lead novo no site: {{1}}
Assunto: {{2}}
Tarefa: {{3}}
WhatsApp: {{4}}
```

Aprovado, preencha a variável `TEMPLATE_AVISO` com `novo_lead` no
`wrangler.jsonc`. Enquanto não tiver, o lead continua caindo no painel —
só não chega aviso.

## Custo

Responder quem te procurou (conversa de serviço) é gratuito até um
limite mensal generoso por número — as fontes de 2026 falam em 1.000
mensagens por mês. No seu volume isso é de graça na prática. Você paga
só quando **você** inicia a conversa por template, tipo o aviso de lead
novo, que sai por centavos.

Confirme os números atuais na página de preços da Meta antes de
prometer custo pra cliente: isso muda.

---

# Mexer no texto do bot

Tudo que o bot fala está em `src/fluxo.js`, em português, sem truque. As
perguntas de cada caminho ficam no objeto `ASSUNTOS`, lá em cima.

Mexeu, roda `node teste/conversa.js` pra ver a conversa inteira no
terminal antes de subir.
