// Roda a conversa inteira e a caixa de entrada contra o worker,
// com SQLite de verdade e a Meta de mentira.
//   node teste/conversa.js

import worker from "../src/index.js";
import { d1Falso } from "./d1falso.js";

const SEGREDO = "segredo-de-teste";
const SENHA = "senha123";
const AUTH = { Authorization: "Basic " + btoa("admin:" + SENHA) };

const ENV = () => ({
  VERIFY_TOKEN: "token-de-verificacao",
  APP_SECRET: SEGREDO,
  WHATSAPP_TOKEN: "fake",
  PHONE_NUMBER_ID: "000",
  ADMIN_SENHA: SENHA,
  FUSO: "America/Sao_Paulo",
  SITE: "https://www.domenech.workers.dev",
  GRAPH_VERSION: "v25.0",
  DB: d1Falso(),
});

let enviadas = [];
let telegram = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("api.telegram.org")) {
    telegram.push(JSON.parse(init.body));
    return new Response("{}", { status: 200 });
  }
  const b = JSON.parse(init.body);
  if (b.status === "read") return new Response("{}", { status: 200 });
  enviadas.push(b);
  return new Response(JSON.stringify({ messages: [{ id: "wamid.x" }] }), { status: 200 });
};

async function assinar(corpo) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SEGREDO),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const a = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(corpo));
  return "sha256=" + [...new Uint8Array(a)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const esperas = [];
const ctx = { waitUntil: (p) => esperas.push(p) };

const evento = (msg, nome = "Carla", de = "5511999990000") => ({
  entry: [{ changes: [{ value: {
    contacts: [{ profile: { name: nome }, wa_id: de }],
    messages: [{ from: de, id: "wamid." + Math.random(), ...msg }],
  } }] }],
});

async function mandar(env, msg, nome, de) {
  const corpo = JSON.stringify(evento(msg, nome, de));
  await worker.fetch(new Request("https://b/webhook", {
    method: "POST", body: corpo, headers: { "x-hub-signature-256": await assinar(corpo) },
  }), env, ctx);
  await Promise.all(esperas.splice(0));
}

const texto = (t) => ({ type: "text", text: { body: t } });
const opcao = (id, titulo) => ({ type: "interactive", interactive: { type: "list_reply", list_reply: { id, title: titulo } } });
const pegar = (env, url, init) => worker.fetch(new Request("https://b" + url, { ...init, headers: { ...AUTH, ...(init?.headers || {}) } }), env, ctx);

let falhas = 0;
const conferir = (nome, cond) => { console.log((cond ? "  OK   " : "  FALHA") + "  " + nome); if (!cond) falhas++; };

// ---------------------------------------------------------------
console.log("\n=== 1. Conversa completa e histórico gravado ===\n");
{
  const env = ENV(); enviadas = []; telegram = [];
  await mandar(env, texto("oi"));
  await mandar(env, opcao("menu_erp", "Automatizar no ERP"));
  await mandar(env, texto("lançar nota de 200 pedidos todo mês"));
  await mandar(env, texto("Omie"));
  await mandar(env, texto("Carla, da Têxtil Andrade"));

  conferir("bot mandou 5 mensagens", enviadas.length === 5);
  conferir("reconheceu o Omie", /Omie é exatamente onde ele mais trabalha/.test(enviadas[3].text.body));
  conferir("chamou pelo primeiro nome", /Fechado, Carla/.test(enviadas[4].text.body));

  const r = await pegar(env, "/api/conversa/5511999990000");
  const d = await r.json();
  conferir("histórico tem as 10 mensagens", d.mensagens.length === 10);
  conferir("alterna cliente e bot", d.mensagens[0].autor === "cliente" && d.mensagens[1].autor === "bot");
  conferir("guardou a tarefa", d.tarefa === "lançar nota de 200 pedidos todo mês");
  conferir("guardou o sistema", d.sistema === "Omie");
  conferir("passou pra humano", d.etapa === "humano");
  conferir("janela aberta", d.janelaAberta === true);

  const antes = enviadas.length;
  await mandar(env, texto("mais uma coisa"));
  conferir("bot ficou calado depois de entregar", enviadas.length === antes);

  const d2 = await (await pegar(env, "/api/conversa/5511999990000")).json();
  conferir("mas gravou a mensagem nova", d2.mensagens.length === 11);
  conferir("e a última é do cliente", d2.mensagens[10].autor === "cliente");
}

// ---------------------------------------------------------------
console.log("\n=== 2. Responder pela caixa de entrada ===\n");
{
  const env = ENV(); enviadas = [];
  await mandar(env, texto("oi"));
  await mandar(env, opcao("menu_humano", "Falar com o Emerson"));
  enviadas = [];

  const r = await pegar(env, "/api/responder", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ telefone: "5511999990000", texto: "Oi! Me conta mais sobre o processo." }),
  });
  conferir("aceitou a resposta", r.status === 200);
  conferir("mandou pro WhatsApp", enviadas.length === 1 && enviadas[0].text.body === "Oi! Me conta mais sobre o processo.");

  const d = await (await pegar(env, "/api/conversa/5511999990000")).json();
  const ultima = d.mensagens[d.mensagens.length - 1];
  conferir("gravou como sua", ultima.autor === "emerson");
  conferir("zerou as não lidas", (await (await pegar(env, "/api/conversas")).json())[0].naoLidas === 0);
}

// ---------------------------------------------------------------
console.log("\n=== 3. Janela de 24h fechada ===\n");
{
  const env = ENV(); enviadas = [];
  await mandar(env, texto("oi"));
  // Empurra a última mensagem do cliente pra 25h atrás.
  env.DB.prepare("UPDATE conversa SET ultima_do_cliente = ?")
    .bind(new Date(Date.now() - 25 * 3600000).toISOString()).run();

  const d = await (await pegar(env, "/api/conversa/5511999990000")).json();
  conferir("marca a janela como fechada", d.janelaAberta === false);
  conferir("explica o motivo", /template/.test(d.janela));

  enviadas = [];
  const r = await pegar(env, "/api/responder", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ telefone: "5511999990000", texto: "oi de novo" }),
  });
  conferir("recusa o envio", r.status === 409);
  conferir("não mandou nada pra Meta", enviadas.length === 0);
}

// ---------------------------------------------------------------
console.log("\n=== 4. Lista de conversas ===\n");
{
  const env = ENV(); enviadas = [];
  await mandar(env, texto("oi"), "Carla", "5511999990000");
  await mandar(env, texto("bom dia"), "Marcos", "5547988887777");
  await mandar(env, texto("2"), "Marcos", "5547988887777");

  const lista = await (await pegar(env, "/api/conversas")).json();
  conferir("duas conversas", lista.length === 2);
  conferir("mais recente primeiro", lista[0].telefone === "5547988887777");
  conferir("mostra o nome do perfil", lista[0].nome === "Marcos");
  conferir("conta as não lidas", lista[0].naoLidas === 2);
  conferir("marca o assunto", lista[0].assunto === "Painel financeiro");
}

// ---------------------------------------------------------------
console.log("\n=== 5. Aviso no Telegram ===\n");
{
  const env = { ...ENV(), TELEGRAM_TOKEN: "t", TELEGRAM_CHAT_ID: "1", BASE_URL: "https://bot.x.dev" };
  enviadas = []; telegram = [];
  await mandar(env, texto("oi"));
  conferir("não avisa no meio do fluxo", telegram.length === 0);

  await mandar(env, texto("1"));
  await mandar(env, texto("conciliar boleto"));
  await mandar(env, texto("planilha"));
  await mandar(env, texto("Marcos, da Retífica Sul"));
  conferir("avisa quando o lead fecha", telegram.length === 1);
  conferir("o aviso traz o nome", /Marcos/.test(telegram[0].text));
  conferir("e o link da conversa", /bot\.x\.dev\/caixa/.test(telegram[0].text));

  await mandar(env, texto("esqueci de dizer uma coisa"));
  conferir("avisa de novo quando ela volta a escrever", telegram.length === 2);
}

// ---------------------------------------------------------------
console.log("\n=== 6. Segurança ===\n");
{
  const env = ENV();

  const r1 = await worker.fetch(new Request("https://b/webhook?hub.mode=subscribe&hub.verify_token=token-de-verificacao&hub.challenge=12345"), env, ctx);
  conferir("verificação devolve o desafio", (await r1.text()) === "12345");

  const r2 = await worker.fetch(new Request("https://b/webhook?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1"), env, ctx);
  conferir("recusa token errado", r2.status === 403);

  const corpo = JSON.stringify(evento(texto("oi")));
  const r3 = await worker.fetch(new Request("https://b/webhook", { method: "POST", body: corpo, headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) } }), env, ctx);
  conferir("recusa assinatura falsa", r3.status === 401);

  conferir("caixa pede senha", (await worker.fetch(new Request("https://b/caixa"), env, ctx)).status === 401);
  conferir("api pede senha", (await worker.fetch(new Request("https://b/api/conversas"), env, ctx)).status === 401);
  conferir("senha errada não entra", (await worker.fetch(new Request("https://b/caixa", { headers: { Authorization: "Basic " + btoa("a:xxxxxxxx") } }), env, ctx)).status === 401);

  const ok = await pegar(env, "/caixa");
  conferir("senha certa entra", ok.status === 200);
  const html = await ok.text();
  conferir("não deixa indexar", /noindex/.test(html));
  conferir("é instalável como app", /manifest\.webmanifest/.test(html));
}

// ---------------------------------------------------------------
console.log("\n=== 7. Meta reenviando o mesmo evento ===\n");
{
  const env = ENV(); enviadas = [];
  const corpo = JSON.stringify(evento(texto("oi")));
  const assinatura = await assinar(corpo);
  const req = () => new Request("https://b/webhook", { method: "POST", body: corpo, headers: { "x-hub-signature-256": assinatura } });
  await worker.fetch(req(), env, ctx); await Promise.all(esperas.splice(0));
  await worker.fetch(req(), env, ctx); await Promise.all(esperas.splice(0));
  conferir("respondeu uma vez só", enviadas.length === 1);
  const d = await (await pegar(env, "/api/conversa/5511999990000")).json();
  conferir("e gravou uma vez só", d.mensagens.length === 2);
}

// ---------------------------------------------------------------
console.log("\n=== 8. Áudio e escolha inválida ===\n");
{
  const env = ENV(); enviadas = [];
  await mandar(env, texto("oi"));
  await mandar(env, texto("quanto custa?"));
  conferir("repete as opções sem travar", /falar direto com o Emerson/.test(enviadas[1].text.body));
  await mandar(env, texto("1"));
  await mandar(env, { type: "audio", audio: { id: "x" } });
  conferir("pede por escrito em vez de quebrar", /Pode escrever por aqui/.test(enviadas[3].text.body));
  const d = await (await pegar(env, "/api/conversa/5511999990000")).json();
  conferir("áudio aparece no histórico", d.mensagens.some((m) => m.tipo === "audio"));
}

// ---------------------------------------------------------------
console.log("\n=== 9. A Meta recusa o envio ===\n");
{
  // O pior defeito possível na caixa de entrada é ela dizer que o bot
  // respondeu quando a Meta recusou. Aqui a Meta nega tudo.
  const normal = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("api.telegram.org")) return normal(url, init);
    return new Response(JSON.stringify({
      error: { code: 131031, message: "Business Account locked", error_data: { details: "conta bloqueada" } },
    }), { status: 400 });
  };

  const env = ENV();
  await mandar(env, texto("oi"));
  const d = await (await pegar(env, "/api/conversa/5511999990000")).json();
  const doBot = d.mensagens.find((m) => m.autor === "bot");
  conferir("histórico avisa que não foi entregue", /NÃO ENTREGUE/.test(doBot.corpo));
  conferir("e diz o motivo que a Meta deu", /131031/.test(doBot.corpo) && /Business Account locked/.test(doBot.corpo));

  globalThis.fetch = normal;
}

// ---------------------------------------------------------------
console.log("\n=== 10. A Meta aceita e falha depois ===\n");
{
  // O caso que nos cegou de verdade: POST 200 com wamid, e só minutos
  // depois a Meta diz, por webhook de status, que não entregou.
  const env = ENV();
  const normal = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("api.telegram.org")) return normal(url, init);
    const b = JSON.parse(init.body);
    if (b.status === "read") return new Response("{}", { status: 200 });
    return new Response(JSON.stringify({ messages: [{ id: "wamid.FALHOU" }] }), { status: 200 });
  };

  await mandar(env, texto("oi"));
  let d = await (await pegar(env, "/api/conversa/5511999990000")).json();
  conferir("na hora do envio nada parece errado", !/NÃO ENTREGUE/.test(d.mensagens[1].corpo));

  const statusBruto = JSON.stringify({
    entry: [{ changes: [{ value: { statuses: [{
      id: "wamid.FALHOU",
      status: "failed",
      recipient_id: "5511999990000",
      errors: [{ code: 131031, title: "Business Account locked", error_data: { details: "conta bloqueada" } }],
    }] } }] }],
  });
  const mandarStatus = async () => {
    await worker.fetch(new Request("https://b/webhook", {
      method: "POST", body: statusBruto,
      headers: { "x-hub-signature-256": await assinar(statusBruto) },
    }), env, ctx);
    await Promise.all(esperas.splice(0));
  };
  await mandarStatus();

  d = await (await pegar(env, "/api/conversa/5511999990000")).json();
  conferir("o status de falha carimba a mensagem", /NÃO ENTREGUE/.test(d.mensagens[1].corpo));
  conferir("com o motivo da Meta", /131031/.test(d.mensagens[1].corpo) && /Business Account locked/.test(d.mensagens[1].corpo));

  await mandarStatus();
  d = await (await pegar(env, "/api/conversa/5511999990000")).json();
  conferir("e não carimba duas vezes", d.mensagens[1].corpo.match(/NÃO ENTREGUE/g).length === 1);

  globalThis.fetch = normal;
}

// ---------------------------------------------------------------
console.log("\n=== 11. Passar o WhatsApp pessoal ===\n");
{
  // O número da empresa vive na Cloud API e não toca no celular. Quem
  // escolhe "falar direto" tem que sair daqui com um link que toca.
  const env = { ...ENV(), WHATSAPP_PESSOAL: "5511946774912" };
  enviadas = [];
  await mandar(env, texto("oi"));
  await mandar(env, texto("4"));
  conferir("manda o link do WhatsApp pessoal", /wa\.me\/5511946774912/.test(enviadas[1].text.body));

  // E no fim de um lead qualificado, como alternativa a esperar.
  const env2 = { ...ENV(), WHATSAPP_PESSOAL: "5511946774912" };
  enviadas = [];
  await mandar(env2, texto("oi"));
  await mandar(env2, texto("1"));
  await mandar(env2, texto("lancar nota fiscal na mao"));
  await mandar(env2, texto("Omie"));
  await mandar(env2, texto("Fulano da Silva"));
  conferir("e oferece o mesmo link ao fechar o lead", /wa\.me\/5511946774912/.test(enviadas.at(-1).text.body));

  // Sem a variável, nada de link solto no texto.
  const env3 = ENV();
  enviadas = [];
  await mandar(env3, texto("oi"));
  await mandar(env3, texto("4"));
  conferir("sem a variável, não inventa número", !/wa\.me/.test(enviadas[1].text.body));
}

console.log("\n" + (falhas ? `### ${falhas} FALHA(S)` : "### tudo passou") + "\n");
process.exit(falhas ? 1 : 0);
