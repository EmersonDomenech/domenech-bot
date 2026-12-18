# Bot + caixa de entrada de WhatsApp — Domenech Automações

Atende quem chama no WhatsApp, qualifica o lead, e te deixa **ler e
responder sem o app do WhatsApp Business**. Roda inteiro em Cloudflare
Workers, de graça, em cima da API oficial da Meta.

```
  WhatsApp -> Meta Cloud API -> webhook no Worker -> D1 (SQLite)
                                        |
                                        +-> /caixa   você lê e responde
                                        +-> Telegram aviso no celular
```

## O que ele faz

**Sozinho:** se apresenta, mostra um menu de 4 serviços, pergunta qual é a
tarefa manual, em qual sistema, e o nome da pessoa. Fora das 9h–18h de
segunda a sexta avisa o horário.

**Depois:** sai de cena. A conversa cai na caixa de entrada e quem responde
é você. O bot nunca mais interrompe aquela conversa.

**Caixa de entrada** (`/caixa`): lista de conversas com não lidas, histórico
completo, ficha do lead no topo, campo de resposta. Dá pra instalar no
celular como app. É ela que substitui o WhatsApp Business se você migrar o
número.

## A janela de 24 horas

A Meta só deixa mandar texto livre **dentro de 24h da última mensagem da
pessoa**. Passou disso, só template aprovado.

A caixa mostra isso o tempo todo no canto direito — *"Janela aberta ·
faltam 21h"* em verde, ou *"Janela fechada"* em amarelo com o campo de
resposta travado. Não dá pra errar sem perceber.

É a diferença real entre a API e o app do celular, e nenhum programa
resolve: é regra da Meta.

## Arquivos

```
src/index.js     rotas, assinatura do webhook
src/fluxo.js     a conversa do bot (é aqui que se muda o texto)
src/caixa.js     caixa de entrada: página e API
src/db.js        D1: conversas, mensagens, controle de repetido
src/wa.js        envio pra Cloud API
src/horario.js   horário de atendimento e janela de 24h
src/aviso.js     aviso no Telegram
teste/conversa.js  39 verificações, sem precisar de Meta nem Cloudflare
```

Testar qualquer mudança antes de subir:

```bash
node teste/conversa.js
```

O teste roda SQLite de verdade (o embutido do Node), então o SQL é testado
junto, não simulado.

---

# Montagem

## 1. App na Meta

1. `developers.facebook.com` → **Meus apps** → **Criar app**
2. Caso de uso: **Outro** → tipo: **Negócios**
3. **Adicionar produto** → **WhatsApp** → Configurar

Você já ganha um **número de teste gratuito**. Monte tudo nele — ele
conversa com até 5 números que você cadastrar ali (cadastre o seu).

Anote:
- **Identificação do número de telefone** (`PHONE_NUMBER_ID`) — número
  comprido, não é o telefone
- **Token de acesso temporário** (vale 24h, serve pra testar)
- Em **Configurações do app → Básico**: a **Chave Secreta do App**

## 2. Banco D1

Cloudflare → **Storage & Databases** → **D1** → **Create**.

Nome: `domenech-bot`. O `database_id` já está preenchido no
`wrangler.jsonc` — não é segredo, só funciona com a sua conta.

**Não precisa criar tabela.** O Worker cria o esquema na primeira
requisição.

## 3. Subir o Worker

Mesmo caminho do site: repositório no GitHub, e no Cloudflare
**Workers & Pages → Create → Import a repository**.

Nome do Worker: **`bot`**, pra a URL ficar `https://bot.domenech.workers.dev`.

Depois de criado, ligue o banco: Worker → **Settings** → **Bindings** →
**Add** → **D1 database** → variável `DB` → `domenech-bot`.

## 4. Segredos

Worker → **Settings** → **Variables and Secrets**, tipo **Secret**:

| Nome | O que é |
|---|---|
| `WHATSAPP_TOKEN` | token de acesso da Meta |
| `PHONE_NUMBER_ID` | identificação do número |
| `VERIFY_TOKEN` | você inventa uma frase; só precisa bater com a Meta |
| `APP_SECRET` | chave secreta do app |
| `ADMIN_SENHA` | a senha pra abrir `/caixa` |

**Nenhum vai pro git.**

## 5. Ligar o webhook

Na Meta, **WhatsApp → Configuração**, caixa de Webhook → **Editar**:

- **URL:** `https://bot.domenech.workers.dev/webhook`
- **Token de verificação:** o mesmo `VERIFY_TOKEN`

**Verificar e salvar**. Depois, em **Campos do webhook** → **Gerenciar**,
marque **`messages`**. Sem isso não chega nada.

## 6. Testar

Mande "oi" do seu celular pro número de teste. Tem que vir o menu, e a
conversa tem que aparecer em `https://bot.domenech.workers.dev/caixa`
(usuário: qualquer coisa; senha: a `ADMIN_SENHA`).

Deu errado? Worker → **Logs** → **Begin log stream**, e mande de novo.

## 7. Instalar no celular

Abra `/caixa` no celular e entre com a senha.

- **Android:** menu do Chrome → *Instalar app*
- **iPhone:** Compartilhar → *Adicionar à Tela de Início*

Vira ícone igual app nativo, em tela cheia.

## 8. Aviso no celular (Telegram)

A caixa não toca sozinha — página web não dá notificação confiável. Quem
avisa é o Telegram, que é grátis e instantâneo:

1. No Telegram, fale com o **@BotFather** → `/newbot` → anote o token
2. Mande qualquer mensagem pro seu bot novo
3. Abra `https://api.telegram.org/bot<SEU_TOKEN>/getUpdates` e pegue o
   `chat.id`
4. Cadastre no Worker os secrets `TELEGRAM_TOKEN` e `TELEGRAM_CHAT_ID`

Aí você recebe um toque quando um lead fecha, quando alguém quer falar
direto, e quando uma conversa que já é sua recebe mensagem nova. O aviso
vem com link que abre a conversa certa.

Sem isso tudo funciona, você só precisa olhar a caixa de vez em quando.

## 9. WhatsApp pessoal como saída de emergência

O número da empresa vive na Cloud API: ele **não toca no celular**, porque
não existe mais app do WhatsApp nele. Quem tem pressa precisa de um número
que toque.

Cadastre no Worker a variável **`WHATSAPP_PESSOAL`** com o número pessoal,
só dígitos e com o 55 na frente (ex.: `5511999999999`). Com ela:

- quem escolhe "falar direto com o Emerson" recebe um `wa.me` que abre a
  conversa com você;
- quem termina a qualificação recebe o mesmo link como alternativa a esperar.

Sem a variável o bot não inventa número nenhum: ele só diz que você lê por
ali mesmo.

Deixe o número **fora do `wrangler.jsonc`**. O repositório é público e esse
número é pessoal — ele vai como variável no painel do Cloudflare.

---

# Quando for pra valer

## Token permanente

O token de teste morre em 24h. Pro definitivo: **business.facebook.com** →
**Configurações do negócio** → **Usuários do sistema** → **Adicionar** →
**Administrador** → **Adicionar ativos** → seu app, controle total →
**Gerar novo token** com:

- `whatsapp_business_messaging`
- `whatsapp_business_management`

Marque **nunca expira** e troque o `WHATSAPP_TOKEN`.

## Número de verdade

⚠️ **Um número não fica nos dois lugares.** Registrar o **11 94593-1084** na
Cloud API faz ele **parar de funcionar no app do celular** — e é por isso
que a caixa de entrada existe.

As saídas:

1. **Chip novo só pro bot.** Site e Instagram apontam pra ele; seu número
   continua intacto. Mais seguro.
2. **Migrar o 94593-1084.** Tudo num número só, e você atende pela caixa.
   Lembre da janela de 24h.
3. **Ficar no número de teste** enquanto decide.

Não dá pra desfazer no mesmo dia: devolver o número pro app exige apagar
o registro na API e esperar.

## Custo

Responder quem te procurou (conversa de serviço) é gratuito até um limite
mensal generoso por número — as fontes de 2026 falam em 1.000 mensagens
por mês. No seu volume é de graça na prática. Você paga só quando **você**
inicia conversa por template.

Confirme na página de preços da Meta antes de prometer custo pra cliente:
isso muda.

---

# Mexer no texto do bot

Tudo que o bot fala está em `src/fluxo.js`, em português. As perguntas de
cada caminho ficam no objeto `ASSUNTOS`, no começo do arquivo.

Mexeu, roda `node teste/conversa.js` pra ver a conversa inteira no
terminal antes de subir.
