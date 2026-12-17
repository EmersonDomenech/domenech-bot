// Bot + caixa de entrada de WhatsApp em Cloudflare Workers.
//
//   GET  /webhook           a Meta confirma a inscrição
//   POST /webhook           chegam as mensagens
//   GET  /caixa             caixa de entrada (senha)
//   GET  /api/conversas     lista
//   GET  /api/conversa/:tel histórico
//   POST /api/responder     manda a resposta
//
// Nenhum token fica no código: tudo é secret do Worker.

import { responder } from "./fluxo.js";
import { lido } from "./wa.js";
import { preparar, primeiraVez, marcarFalha } from "./db.js";
import { metaStatus, metaAssinar, metaEnviar } from "./meta.js";
import {
  autorizado, pedirSenha, paginaCaixa, apiConversas, apiConversa,
  apiResponder, manifesto, icone, servico,
} from "./caixa.js";

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;

    if (p === "/icone.svg") return icone();
    if (p === "/manifest.webmanifest") return manifesto();
    if (p === "/sw.js") return servico();

    if (p === "/webhook") {
      if (req.method === "GET") return verificar(url, env);
      if (req.method === "POST") return receber(req, env, ctx);
      return new Response("Método não permitido", { status: 405 });
    }

    // Daqui pra baixo, tudo pede senha.
    if (p === "/caixa" || p === "/leads" || p.startsWith("/api/")) {
      if (!env.ADMIN_SENHA) return new Response("Falta configurar ADMIN_SENHA.", { status: 500 });
      if (!autorizado(req, env.ADMIN_SENHA)) return pedirSenha();

      await preparar(env);

      if (p === "/caixa" || p === "/leads") return paginaCaixa();
      if (p === "/api/conversas") return apiConversas(env);
      if (p.startsWith("/api/conversa/")) {
        return apiConversa(env, decodeURIComponent(p.slice("/api/conversa/".length)));
      }
      if (p === "/api/responder" && req.method === "POST") return apiResponder(env, req);
      if (p === "/api/meta") return metaStatus(env);
      if (p === "/api/meta/assinar") return metaAssinar(env);
      if (p === "/api/meta/enviar") return metaEnviar(env, url);
      return new Response("Não encontrado", { status: 404 });
    }

    if (p === "/") {
      return Response.redirect(new URL("/caixa", url).toString(), 302);
    }
    return new Response("Não encontrado", { status: 404 });
  },
};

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
  // Responde 200 na hora: se demorar, a Meta reenvia e a pessoa
  // recebe tudo duas vezes.
  ctx.waitUntil(processar(bruto, env).catch((e) => console.log("ERRO:", e?.stack || e)));
  return new Response("ok");
}

async function processar(bruto, env) {
  let corpo;
  try { corpo = JSON.parse(bruto); } catch { return; }
  await preparar(env);

  for (const entrada of corpo.entry || []) {
    for (const mud of entrada.changes || []) {
      const v = mud.value || {};
      // A Meta responde 200 ao envio e só depois diz se entregou. Quando
      // não entrega, o motivo chega aqui como status — e é a única pista
      // de por que o cliente não recebeu nada.
      if (v.statuses?.length) {
        for (const s of v.statuses) await anotarStatus(env, s);
        continue;
      }
      if (!v.messages?.length) continue; // "entregue"/"lido" caem aqui também

      const msg = v.messages[0];
      const de = msg.from;
      if (!de) continue;
      if (!(await primeiraVez(env, msg.id))) continue;

      const perfil = v.contacts?.[0]?.profile?.name || "";
      await lido(env, msg.id);
      await responder(env, de, extrair(msg), perfil);
    }
  }
}

async function anotarStatus(env, s) {
  if (s.status !== "failed") return;
  const e = s.errors?.[0] || {};
  const motivo =
    [e.code, e.title, e.message, e.error_data?.details]
      .filter(Boolean)
      .filter((x, i, a) => a.indexOf(x) === i)
      .join(" · ") || "a Meta não disse o motivo";
  console.log("FALHA de entrega:", s.id, motivo);
  if (s.id) await marcarFalha(env, s.id, motivo);
}

function extrair(msg) {
  if (msg.type === "text") return { texto: msg.text?.body || "", id: null };
  if (msg.type === "interactive") {
    const i = msg.interactive || {};
    if (i.type === "list_reply") return { texto: i.list_reply?.title || "", id: i.list_reply?.id || null };
    if (i.type === "button_reply") return { texto: i.button_reply?.title || "", id: i.button_reply?.id || null };
  }
  if (msg.type === "button") return { texto: msg.button?.text || "", id: null };
  return { texto: "", id: null, tipo: msg.type };
}

async function assinaturaConfere(env, bruto, cabecalho) {
  if (!env.APP_SECRET) {
    console.log("AVISO: sem APP_SECRET, aceitando sem conferir assinatura");
    return true;
  }
  if (!cabecalho?.startsWith("sha256=")) return false;
  const esperado = cabecalho.slice(7);
  const chave = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.APP_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const assinado = await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(bruto));
  const hex = [...new Uint8Array(assinado)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== esperado.length) return false;
  let d = 0;
  for (let i = 0; i < hex.length; i++) d |= hex.charCodeAt(i) ^ esperado.charCodeAt(i);
  return d === 0;
}
