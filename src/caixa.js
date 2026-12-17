// Caixa de entrada: lê e responde sem o app do WhatsApp Business.
// Protegida por Basic Auth. Instalável no celular como app (PWA).

import { listarConversas, listarMensagens, zerarNaoLidas, pegarConversa, salvarConversa, gravarMensagem } from "./db.js";
import { janelaTexto, janela } from "./horario.js";
import { texto as enviarTexto } from "./wa.js";

export function autorizado(req, senha) {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  let claro;
  try { claro = atob(h.slice(6)); } catch { return false; }
  const recebida = claro.slice(claro.indexOf(":") + 1);
  if (!senha || recebida.length !== senha.length) return false;
  let d = 0;
  for (let i = 0; i < senha.length; i++) d |= recebida.charCodeAt(i) ^ senha.charCodeAt(i);
  return d === 0;
}

export function pedirSenha() {
  return new Response("Entre com a senha.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Caixa Domenech", charset="UTF-8"' },
  });
}

const json = (o, s = 200) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

export async function apiConversas(env) {
  const lista = await listarConversas(env);
  return json(
    lista.map((c) => ({
      telefone: c.telefone,
      nome: c.nome || c.nome_wa || "",
      assunto: c.assunto || "",
      etapa: c.etapa,
      ultima: (c.ultima || "").slice(0, 120),
      ultimoAutor: c.ultimo_autor,
      atualizado: c.atualizado,
      naoLidas: c.nao_lidas || 0,
      janelaAberta: janela(c.ultima_do_cliente).aberta,
    })),
  );
}

export async function apiConversa(env, telefone) {
  const c = await pegarConversa(env, telefone);
  if (!c) return json({ erro: "não encontrada" }, 404);
  const msgs = await listarMensagens(env, telefone);
  await zerarNaoLidas(env, telefone);
  return json({
    telefone,
    nome: c.nome || c.nome_wa || "",
    assunto: c.assunto || "",
    tarefa: c.tarefa || "",
    sistema: c.sistema || "",
    etapa: c.etapa,
    janela: janelaTexto(c.ultima_do_cliente),
    janelaAberta: janela(c.ultima_do_cliente).aberta,
    mensagens: msgs,
  });
}

export async function apiResponder(env, req) {
  let corpo;
  try { corpo = await req.json(); } catch { return json({ erro: "json inválido" }, 400); }

  const telefone = String(corpo.telefone || "").replace(/\D/g, "");
  const msg = String(corpo.texto || "").trim();
  if (!telefone || !msg) return json({ erro: "falta telefone ou texto" }, 400);

  const c = await pegarConversa(env, telefone);
  if (!janela(c?.ultima_do_cliente).aberta) {
    return json({ erro: "A janela de 24h fechou. Só template aprovado agora." }, 409);
  }

  const r = await enviarTexto(env, telefone, msg);
  if (!r) return json({ erro: "A Meta recusou o envio. Veja os logs do Worker." }, 502);

  await gravarMensagem(env, telefone, "emerson", msg);
  // Respondeu na mão: o bot sai de cena nessa conversa.
  await salvarConversa(env, telefone, { etapa: "humano", nao_lidas: 0 });
  return json({ ok: true });
}

export function manifesto() {
  return new Response(
    JSON.stringify({
      name: "Caixa Domenech",
      short_name: "Caixa",
      start_url: "/caixa",
      scope: "/",
      display: "standalone",
      background_color: "#091626",
      theme_color: "#091626",
      icons: [{ src: "/icone.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }],
    }),
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}

export function icone() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="96" fill="#091626"/>
<circle cx="256" cy="256" r="150" fill="none" stroke="#2FC6F2" stroke-width="18" stroke-linecap="round" stroke-dasharray="640 300" transform="rotate(-35 256 256)"/>
<path d="M186 146h70a110 110 0 0 1 0 220h-70Z M226 186h30a70 70 0 0 1 0 140h-30Z" fill="#2FC6F2" fill-rule="evenodd"/>
</svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
}

export function servico() {
  // Service worker mínimo: só existe pra o celular deixar instalar como app.
  return new Response("self.addEventListener('fetch', function () {});", {
    headers: { "Content-Type": "text/javascript" },
  });
}

export function paginaCaixa() {
  return new Response(HTML, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

const HTML = `<!doctype html>
<html lang="pt-BR"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#091626">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icone.svg">
<link rel="apple-touch-icon" href="/icone.svg">
<title>Caixa — Domenech</title>
<style>
:root{--bg:#091626;--surface:#0E2239;--surface2:#143052;--line:#1B3A5C;--ink:#F7FBFF;--muted:#93ACC8;--accent:#2FC6F2;--roxo:#A06CF5;--ok:#4ADE80;--alerta:#FBBF4C}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{height:100%;margin:0}
body{background:var(--bg);color:var(--ink);font:15px/1.5 Inter,system-ui,-apple-system,sans-serif;display:flex;overflow:hidden}
button{font:inherit;cursor:pointer}

#lista{width:360px;flex:0 0 360px;border-right:1px solid var(--line);display:flex;flex-direction:column;background:var(--surface)}
#topo{padding:18px 18px 14px;border-bottom:1px solid var(--line);display:flex;align-items:baseline;justify-content:space-between;gap:10px}
#topo h1{font-size:17px;margin:0;letter-spacing:-0.01em}
#cont{font-size:12px;color:var(--muted)}
#convs{overflow-y:auto;flex:1}
.c{padding:14px 18px;border-bottom:1px solid rgba(27,58,92,.5);cursor:pointer;display:block;width:100%;text-align:left;background:none;border-left:3px solid transparent;color:inherit}
.c:hover{background:rgba(47,198,242,.06)}
.c.sel{background:rgba(47,198,242,.11);border-left-color:var(--accent)}
.c .l1{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.c .nome{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.c .q{font-size:11px;color:var(--muted);white-space:nowrap}
.c .prev{font-size:13px;color:var(--muted);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bolha{background:var(--accent);color:#091626;border-radius:10px;min-width:20px;height:20px;padding:0 6px;font-size:12px;font-weight:700;display:inline-flex;align-items:center;justify-content:center}
.chip{display:inline-block;font-size:11px;padding:2px 7px;border-radius:4px;background:rgba(47,198,242,.13);border:1px solid rgba(47,198,242,.4);color:var(--accent);margin-top:5px}
.chip.bot{background:rgba(160,108,245,.13);border-color:rgba(160,108,245,.4);color:var(--roxo)}

#painel{flex:1;display:flex;flex-direction:column;min-width:0}
#cab{padding:14px 20px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:12px;background:var(--surface);min-height:62px}
#voltar{display:none;background:none;border:0;color:var(--accent);font-size:22px;padding:0 4px}
#cab .quem{font-weight:600}
#cab .sub{font-size:12px;color:var(--muted)}
#cab .dir{margin-left:auto;text-align:right;font-size:12px}
.jan{color:var(--ok)}.jan.fechada{color:var(--alerta)}
#ficha{padding:12px 20px;background:rgba(160,108,245,.07);border-bottom:1px solid var(--line);font-size:13px;color:var(--muted);display:none}
#ficha b{color:var(--ink);font-weight:600}
#msgs{flex:1;overflow-y:auto;padding:22px 20px;display:flex;flex-direction:column;gap:10px}
.m{max-width:min(68ch,74%);padding:10px 14px;border-radius:12px;white-space:pre-wrap;word-wrap:break-word;font-size:14.5px}
.m.cliente{background:var(--surface2);align-self:flex-start;border-bottom-left-radius:3px}
.m.bot{background:rgba(160,108,245,.16);border:1px solid rgba(160,108,245,.35);align-self:flex-end;border-bottom-right-radius:3px}
.m.emerson{background:var(--accent);color:#091626;align-self:flex-end;border-bottom-right-radius:3px;font-weight:500}
.m .meta{font-size:10.5px;opacity:.65;margin-top:5px;letter-spacing:.03em;text-transform:uppercase}
#barra{border-top:1px solid var(--line);padding:14px 20px;background:var(--surface);display:flex;gap:10px;align-items:flex-end}
#campo{flex:1;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:11px 14px;resize:none;font:inherit;max-height:160px;min-height:44px}
#campo:focus{outline:none;border-color:var(--accent)}
#enviar{background:var(--accent);color:#091626;border:0;border-radius:10px;padding:0 20px;height:44px;font-weight:700}
#enviar:disabled{opacity:.4;cursor:not-allowed}
#aviso{padding:12px 20px;background:rgba(251,191,76,.1);border-top:1px solid rgba(251,191,76,.35);color:var(--alerta);font-size:13px;display:none}
.vazio{margin:auto;color:var(--muted);text-align:center;padding:40px;font-size:15px}

@media(max-width:820px){
  #lista{width:100%;flex:1 1 auto}
  #painel{display:none;width:100%}
  body.aberto #lista{display:none}
  body.aberto #painel{display:flex;flex:1}
  #voltar{display:block}
  .m{max-width:86%}
  #barra{padding-bottom:calc(14px + env(safe-area-inset-bottom))}
}
</style></head>
<body>

<aside id="lista">
  <div id="topo"><h1>Caixa de entrada</h1><span id="cont"></span></div>
  <div id="convs"></div>
</aside>

<main id="painel">
  <div id="cab">
    <button id="voltar" aria-label="Voltar">&#8592;</button>
    <div><div class="quem" id="quem">—</div><div class="sub" id="fone"></div></div>
    <div class="dir"><span class="jan" id="jan"></span></div>
  </div>
  <div id="ficha"></div>
  <div id="msgs"><div class="vazio">Escolha uma conversa à esquerda.</div></div>
  <div id="aviso"></div>
  <div id="barra">
    <textarea id="campo" rows="1" placeholder="Escreva a resposta… (Enter envia)"></textarea>
    <button id="enviar">Enviar</button>
  </div>
</main>

<script>
var atual = null, convs = [];
var $ = function(id){ return document.getElementById(id); };
var esc = function(s){ var d = document.createElement("div"); d.textContent = s == null ? "" : s; return d.innerHTML; };

function quando(iso){
  var d = new Date(iso), ag = new Date();
  var hoje = d.toDateString() === ag.toDateString();
  return new Intl.DateTimeFormat("pt-BR", hoje
    ? { hour:"2-digit", minute:"2-digit" }
    : { day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit" }).format(d);
}

async function carregarLista(){
  var r = await fetch("/api/conversas");
  if(!r.ok) return;
  convs = await r.json();
  var naoLidas = convs.reduce(function(a,c){ return a + c.naoLidas; }, 0);
  $("cont").textContent = convs.length + (convs.length === 1 ? " conversa" : " conversas") + (naoLidas ? " · " + naoLidas + " nova(s)" : "");
  document.title = (naoLidas ? "(" + naoLidas + ") " : "") + "Caixa — Domenech";

  $("convs").innerHTML = convs.map(function(c){
    return '<button class="c' + (c.telefone === atual ? " sel" : "") + '" data-t="' + esc(c.telefone) + '">' +
      '<div class="l1"><span class="nome">' + esc(c.nome || c.telefone) + '</span>' +
      '<span class="q">' + (c.naoLidas ? '<span class="bolha">' + c.naoLidas + "</span>" : quando(c.atualizado)) + "</span></div>" +
      '<div class="prev">' + (c.ultimoAutor === "cliente" ? "" : "você: ") + esc(c.ultima || "—") + "</div>" +
      (c.assunto ? '<span class="chip' + (c.etapa !== "humano" ? " bot" : "") + '">' + esc(c.assunto) + "</span>" : "") +
    "</button>";
  }).join("") || '<div class="vazio">Nenhuma conversa ainda.<br>Quando alguém chamar, aparece aqui.</div>';

  Array.prototype.forEach.call(document.querySelectorAll(".c"), function(b){
    b.onclick = function(){ abrir(b.dataset.t); };
  });
}

async function abrir(tel){
  atual = tel;
  document.body.classList.add("aberto");
  history.replaceState(null, "", "/caixa?c=" + encodeURIComponent(tel));
  var r = await fetch("/api/conversa/" + encodeURIComponent(tel));
  if(!r.ok) return;
  var d = await r.json();

  $("quem").textContent = d.nome || d.telefone;
  $("fone").textContent = "+" + d.telefone;
  $("jan").textContent = d.janela;
  $("jan").className = "jan" + (d.janelaAberta ? "" : " fechada");

  var f = $("ficha");
  if(d.tarefa || d.sistema){
    f.style.display = "block";
    f.innerHTML = "<b>Precisa:</b> " + esc(d.tarefa || "—") + " &nbsp;·&nbsp; <b>Sistema:</b> " + esc(d.sistema || "—");
  } else { f.style.display = "none"; }

  $("msgs").innerHTML = d.mensagens.map(function(m){
    var autor = m.autor === "cliente" ? (d.nome || "cliente") : (m.autor === "bot" ? "assistente" : "você");
    return '<div class="m ' + m.autor + '">' + esc(m.corpo) + '<div class="meta">' + esc(autor) + " · " + quando(m.em) + "</div></div>";
  }).join("");
  $("msgs").scrollTop = $("msgs").scrollHeight;

  $("aviso").style.display = d.janelaAberta ? "none" : "block";
  $("aviso").textContent = "Passou de 24h desde a última mensagem dela. A Meta não deixa mandar texto livre agora — só template aprovado.";
  $("campo").disabled = !d.janelaAberta;
  $("enviar").disabled = !d.janelaAberta;

  carregarLista();
}

async function enviar(){
  var t = $("campo").value.trim();
  if(!t || !atual) return;
  $("enviar").disabled = true;
  var r = await fetch("/api/responder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ telefone: atual, texto: t }),
  });
  if(r.ok){ $("campo").value = ""; $("campo").style.height = "auto"; await abrir(atual); }
  else { var e = await r.json().catch(function(){ return {}; }); alert(e.erro || "Não consegui enviar."); }
  $("enviar").disabled = false;
  $("campo").focus();
}

$("enviar").onclick = enviar;
$("campo").addEventListener("keydown", function(e){
  if(e.key === "Enter" && !e.shiftKey){ e.preventDefault(); enviar(); }
});
$("campo").addEventListener("input", function(){
  this.style.height = "auto";
  this.style.height = Math.min(this.scrollHeight, 160) + "px";
});
$("voltar").onclick = function(){
  document.body.classList.remove("aberto");
  atual = null;
  history.replaceState(null, "", "/caixa");
  carregarLista();
};

if("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(function(){});

carregarLista().then(function(){
  var c = new URLSearchParams(location.search).get("c");
  if(c) abrir(c);
});
setInterval(function(){ carregarLista(); if(atual) abrir(atual); }, 10000);
</script>
</body></html>`;
