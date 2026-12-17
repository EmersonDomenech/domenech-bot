// Roda a conversa inteira contra o worker, com KV e Meta de mentira.
// node teste/conversa.js

import worker from "../src/index.js";

const SEGREDO = "segredo-de-teste";
const ENV_BASE = {
  VERIFY_TOKEN: "token-de-verificacao",
  APP_SECRET: SEGREDO,
  WHATSAPP_TOKEN: "fake",
  PHONE_NUMBER_ID: "000",
  ADMIN_SENHA: "senha123",
  FUSO: "America/Sao_Paulo",
  SITE: "https://www.domenech.workers.dev",
  GRAPH_VERSION: "v23.0",
};

function kvFalso() {
  const m = new Map();
  return {
    dados: m,
    async get(k) {
      const v = m.get(k);
      return v === undefined ? null : v;
    },
    async put(k, v) {
      m.set(k, v);
    },
    async list({ prefix, limit = 1000 }) {
      return {
        keys: [...m.keys()]
          .filter((k) => k.startsWith(prefix))
          .slice(0, limit)
          .map((name) => ({ name })),
      };
    },
  };
}

const enviadas = [];
globalThis.fetch = async (url, init) => {
  const b = JSON.parse(init.body);
  if (b.status === "read") return new Response("{}", { status: 200 });
  enviadas.push(b);
  return new Response(JSON.stringify({ messages: [{ id: "wamid.x" }] }), { status: 200 });
};

async function assinar(corpo) {
  const chave = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SEGREDO),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const a = await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(corpo));
  return "sha256=" + [...new Uint8Array(a)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const esperas = [];
const ctx = { waitUntil: (p) => esperas.push(p) };

function evento(msg, nome = "Carla") {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            value: {
              messaging_product: "whatsapp",
              contacts: [{ profile: { name: nome }, wa_id: "5511999990000" }],
              messages: [{ from: "5511999990000", id: "wamid." + Math.random(), ...msg }],
            },
          },
        ],
      },
    ],
  };
}

async function mandar(env, msg) {
  const corpo = JSON.stringify(evento(msg));
  const r = await worker.fetch(
    new Request("https://bot.domenech.workers.dev/webhook", {
      method: "POST",
      body: corpo,
      headers: { "x-hub-signature-256": await assinar(corpo) },
    }),
    env,
    ctx,
  );
  await Promise.all(esperas.splice(0));
  return r;
}

const texto = (t) => ({ type: "text", text: { body: t } });
const opcao = (id, titulo) => ({
  type: "interactive",
  interactive: { type: "list_reply", list_reply: { id, title: titulo } },
});

function mostrar(b) {
  if (b.type === "text") return b.text.body;
  if (b.type === "interactive" && b.interactive.type === "list") {
    const i = b.interactive;
    return (
      i.body.text +
      "\n   [ " +
      i.action.button +
      " ]\n" +
      i.action.sections[0].rows.map((r, n) => `   ${n + 1}. ${r.title} — ${r.description}`).join("\n")
    );
  }
  return JSON.stringify(b);
}

let falhas = 0;
function conferir(nome, cond) {
  console.log((cond ? "  OK   " : "  FALHA") + "  " + nome);
  if (!cond) falhas++;
}

// ---------------------------------------------------------------
console.log("\n=== 1. Conversa completa, caminho do ERP ===\n");
{
  const env = { ...ENV_BASE, DADOS: kvFalso() };
  enviadas.length = 0;

  await mandar(env, texto("oi"));
  await mandar(env, opcao("menu_erp", "Automatizar no ERP"));
  await mandar(env, texto("lançar nota de 200 pedidos todo mês"));
  await mandar(env, texto("Omie"));
  await mandar(env, texto("Carla, da Têxtil Andrade"));

  for (const b of enviadas) console.log("BOT  " + mostrar(b).replace(/\n/g, "\n     ") + "\n");

  conferir("mandou 5 mensagens", enviadas.length === 5);
  conferir("abriu com menu de 4 opções", enviadas[0].interactive?.action?.sections[0].rows.length === 4);
  conferir("reconheceu o Omie", /Omie é exatamente onde ele mais trabalha/.test(enviadas[3].text.body));
  conferir("chamou a pessoa pelo primeiro nome", /Fechado, Carla/.test(enviadas[4].text.body));
  conferir("ofereceu o site", /domenech\.workers\.dev/.test(enviadas[4].text.body));

  const chaves = [...env.DADOS.dados.keys()];
  const chaveLead = chaves.find((k) => k.startsWith("lead:"));
  conferir("guardou o lead", !!chaveLead);
  const lead = JSON.parse(env.DADOS.dados.get(chaveLead));
  conferir("lead tem a tarefa", lead.tarefa === "lançar nota de 200 pedidos todo mês");
  conferir("lead tem o sistema", lead.sistema === "Omie");
  conferir("lead tem o assunto", lead.assunto === "Automação no ERP");

  // Depois de fechar, o bot tem que calar a boca.
  const antes = enviadas.length;
  await mandar(env, texto("mais uma coisa"));
  conferir("ficou calado depois de passar pro Emerson", enviadas.length === antes);
}

// ---------------------------------------------------------------
console.log("\n=== 2. Pessoa digita o número em vez de clicar ===\n");
{
  const env = { ...ENV_BASE, DADOS: kvFalso() };
  enviadas.length = 0;
  await mandar(env, texto("bom dia"));
  await mandar(env, texto("2"));
  conferir("entendeu o 2 como painel", /enxergar/.test(enviadas[1].text.body));
}

// ---------------------------------------------------------------
console.log("\n=== 3. Escolha que não existe ===\n");
{
  const env = { ...ENV_BASE, DADOS: kvFalso() };
  enviadas.length = 0;
  await mandar(env, texto("oi"));
  await mandar(env, texto("quanto custa?"));
  conferir("repetiu as opções sem travar", /falar direto com o Emerson/.test(enviadas[1].text.body));
  await mandar(env, texto("1"));
  conferir("seguiu em frente depois", /tarefa que hoje alguém faz na mão/.test(enviadas[2].text.body));
}

// ---------------------------------------------------------------
console.log("\n=== 4. Quis falar direto com o Emerson ===\n");
{
  const env = { ...ENV_BASE, DADOS: kvFalso() };
  enviadas.length = 0;
  await mandar(env, texto("oi"));
  await mandar(env, opcao("menu_humano", "Falar com o Emerson"));
  conferir("avisou que sai de cena", /não te atrapalho mais/.test(enviadas[1].text.body));
  const chave = [...env.DADOS.dados.keys()].find((k) => k.startsWith("lead:"));
  conferir("registrou mesmo assim", !!chave);
  const antes = enviadas.length;
  await mandar(env, texto("preciso de um orçamento"));
  conferir("não responde mais", enviadas.length === antes);
}

// ---------------------------------------------------------------
console.log("\n=== 5. Áudio no meio do fluxo ===\n");
{
  const env = { ...ENV_BASE, DADOS: kvFalso() };
  enviadas.length = 0;
  await mandar(env, texto("oi"));
  await mandar(env, texto("1"));
  await mandar(env, { type: "audio", audio: { id: "x" } });
  conferir("pediu por escrito em vez de quebrar", /Pode escrever por aqui/.test(enviadas[2].text.body));
}

// ---------------------------------------------------------------
console.log("\n=== 6. Segurança e rotas ===\n");
{
  const env = { ...ENV_BASE, DADOS: kvFalso() };

  const r1 = await worker.fetch(
    new Request("https://x/webhook?hub.mode=subscribe&hub.verify_token=token-de-verificacao&hub.challenge=12345"),
    env, ctx);
  conferir("verificação devolve o desafio", (await r1.text()) === "12345");

  const r2 = await worker.fetch(
    new Request("https://x/webhook?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=12345"),
    env, ctx);
  conferir("recusa token errado", r2.status === 403);

  const corpo = JSON.stringify(evento(texto("oi")));
  const r3 = await worker.fetch(
    new Request("https://x/webhook", { method: "POST", body: corpo, headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) } }),
    env, ctx);
  conferir("recusa assinatura falsa", r3.status === 401);

  const r4 = await worker.fetch(new Request("https://x/leads"), env, ctx);
  conferir("painel pede senha", r4.status === 401);

  const r5 = await worker.fetch(
    new Request("https://x/leads", { headers: { Authorization: "Basic " + btoa("admin:senha123") } }),
    env, ctx);
  conferir("painel abre com a senha certa", r5.status === 200);
  conferir("painel diz que está vazio", /Nenhum lead ainda/.test(await r5.text()));

  const r6 = await worker.fetch(
    new Request("https://x/leads", { headers: { Authorization: "Basic " + btoa("admin:errada") } }),
    env, ctx);
  conferir("painel recusa senha errada", r6.status === 401);
}

// ---------------------------------------------------------------
console.log("\n=== 7. Meta reenviando o mesmo evento ===\n");
{
  const env = { ...ENV_BASE, DADOS: kvFalso() };
  enviadas.length = 0;
  const corpo = JSON.stringify(evento(texto("oi")));
  const assinatura = await assinar(corpo);
  const req = () => new Request("https://x/webhook", { method: "POST", body: corpo, headers: { "x-hub-signature-256": assinatura } });
  await worker.fetch(req(), env, ctx);
  await Promise.all(esperas.splice(0));
  await worker.fetch(req(), env, ctx);
  await Promise.all(esperas.splice(0));
  conferir("não respondeu duas vezes", enviadas.length === 1);
}

// ---------------------------------------------------------------
console.log("\n=== 8. Painel com lead dentro ===\n");
{
  const env = { ...ENV_BASE, DADOS: kvFalso() };
  enviadas.length = 0;
  await mandar(env, texto("oi"));
  await mandar(env, texto("1"));
  await mandar(env, texto("conciliar boleto de 8 portais"));
  await mandar(env, texto("planilha"));
  await mandar(env, texto("Marcos, da Retífica Sul"));

  const r = await worker.fetch(
    new Request("https://x/leads", { headers: { Authorization: "Basic " + btoa("admin:senha123") } }),
    env, ctx);
  const html = await r.text();
  conferir("mostra o nome", /Marcos, da Retífica Sul/.test(html));
  conferir("mostra a tarefa", /conciliar boleto de 8 portais/.test(html));
  conferir("tem link de whatsapp", /wa\.me\/5511999990000/.test(html));
  conferir("não deixa indexar", /noindex/.test(html));
}

console.log("\n" + (falhas ? `### ${falhas} FALHA(S)` : "### tudo passou") + "\n");
process.exit(falhas ? 1 : 0);
