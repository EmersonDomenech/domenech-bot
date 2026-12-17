// Webhook do WhatsApp (Cloud API da Meta) rodando em Cloudflare Workers.
//
//   GET  /webhook  -> a Meta confirma a inscrição
//   POST /webhook  -> chegam as mensagens
//   GET  /leads    -> painel privado com os leads
//
// Nada aqui guarda token: tudo vem de secret do Worker.

import { responder } from "./fluxo.js";
import { lido } from "./wa.js";
import { painelLeads } from "./painel.js";

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);

    if (url.pathname === "/leads") return painelLeads(req, env);

    if (url.pathname === "/webhook") {
      if (req.method === "GET") return verificar(url, env);
      if (req.method === "POST") return receber(req, env, ctx);
      return new Response("Método não permitido", { status: 405 });
    }

    if (url.pathname === "/") {
      return new Response("Bot da Domenech Automações. Nada pra ver aqui.", {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    return new Response("Não encontrado", { status: 404 });
  },
};

// A Meta chama isso uma vez, na hora de cadastrar o webhook.
function verificar(url, env) {
  const modo = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const desafio = url.searchParams.get("hub.challenge");

  if (modo === "subscribe" && token && token === env.VERIFY_TOKEN) {
    return new Response(desafio, { headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Token não confere", { status: 403 });
}

async function receber(req, env, ctx) {
  const bruto = await req.text();

  if (!(await assinaturaConfere(env, bruto, req.headers.get("x-hub-signature-256")))) {
    return new Response("Assinatura inválida", { status: 401 });
  }

  // Responde 200 na hora. Se demorar, a Meta reenvia o evento
  // e a pessoa recebe a mesma resposta duas vezes.
  ctx.waitUntil(processar(bruto, env).catch((e) => console.log("ERRO:", e?.stack || e)));
  return new Response("ok");
}

async function processar(bruto, env) {
  let corpo;
  try {
    corpo = JSON.parse(bruto);
  } catch {
    return;
  }

  for (const entrada of corpo.entry || []) {
    for (const mud of entrada.changes || []) {
      const v = mud.value || {};

      // Eventos de "entregue" e "lido" chegam aqui também. Ignorar.
      if (!v.messages?.length) continue;

      const msg = v.messages[0];
      const de = msg.from;
      if (!de) continue;

      // A Meta reenvia o mesmo evento quando acha que falhou.
      const marca = `visto:${msg.id}`;
      if (await env.DADOS.get(marca)) continue;
      await env.DADOS.put(marca, "1", { expirationTtl: 3600 });

      const perfil = v.contacts?.[0]?.profile?.name || "";
      await lido(env, msg.id);
      await responder(env, de, extrair(msg), perfil);
    }
  }
}

// Normaliza o que a pessoa mandou: texto digitado ou opção clicada.
function extrair(msg) {
  if (msg.type === "text") return { texto: msg.text?.body || "", id: null };

  if (msg.type === "interactive") {
    const i = msg.interactive || {};
    if (i.type === "list_reply")
      return { texto: i.list_reply?.title || "", id: i.list_reply?.id || null };
    if (i.type === "button_reply")
      return { texto: i.button_reply?.title || "", id: i.button_reply?.id || null };
  }

  if (msg.type === "button") return { texto: msg.button?.text || "", id: null };

  // Áudio, imagem, documento, figurinha, localização...
  return { texto: "", id: null, tipo: msg.type };
}

// Confere que o POST veio mesmo da Meta, e não de outra pessoa
// que descobriu a URL do webhook.
async function assinaturaConfere(env, bruto, cabecalho) {
  if (!env.APP_SECRET) {
    console.log("AVISO: sem APP_SECRET, aceitando sem conferir assinatura");
    return true;
  }
  if (!cabecalho?.startsWith("sha256=")) return false;

  const esperado = cabecalho.slice(7);
  const chave = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.APP_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const assinado = await crypto.subtle.sign(
    "HMAC",
    chave,
    new TextEncoder().encode(bruto),
  );
  const hex = [...new Uint8Array(assinado)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (hex.length !== esperado.length) return false;
  let d = 0;
  for (let i = 0; i < hex.length; i++) d |= hex.charCodeAt(i) ^ esperado.charCodeAt(i);
  return d === 0;
}
