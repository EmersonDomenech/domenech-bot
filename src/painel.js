// Página privada com os leads que o bot coletou.
// Protegida por Basic Auth com a senha do ambiente (ADMIN_SENHA).

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

function autorizado(req, senha) {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  let claro;
  try {
    claro = atob(h.slice(6));
  } catch {
    return false;
  }
  const recebida = claro.slice(claro.indexOf(":") + 1);
  if (recebida.length !== senha.length) return false;
  let d = 0;
  for (let i = 0; i < senha.length; i++) d |= recebida.charCodeAt(i) ^ senha.charCodeAt(i);
  return d === 0;
}

export async function painelLeads(req, env) {
  if (!env.ADMIN_SENHA) {
    return new Response("Falta configurar ADMIN_SENHA.", { status: 500 });
  }
  if (!autorizado(req, env.ADMIN_SENHA)) {
    return new Response("Entre com a senha.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Leads Domenech", charset="UTF-8"' },
    });
  }

  const lista = await env.DADOS.list({ prefix: "lead:", limit: 1000 });
  const leads = [];
  for (const k of lista.keys) {
    const v = await env.DADOS.get(k.name);
    if (v) leads.push(JSON.parse(v));
  }
  leads.sort((a, b) => (a.em < b.em ? 1 : -1));

  const fmt = (iso) => {
    try {
      return new Intl.DateTimeFormat("pt-BR", {
        timeZone: env.FUSO || "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const linhas = leads
    .map(
      (l) => `<tr>
      <td class="q">${esc(fmt(l.em))}</td>
      <td><strong>${esc(l.nome || l.nomeWa || "—")}</strong></td>
      <td><span class="tag">${esc(l.assunto)}</span></td>
      <td>${esc(l.tarefa || "—")}</td>
      <td class="q">${esc(l.sistema || "—")}</td>
      <td><a href="https://wa.me/${esc(l.telefone)}">${esc(l.telefone)}</a></td>
    </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Leads — Domenech Automações</title>
<style>
:root{--bg:#091626;--surface:#0E2239;--line:#1B3A5C;--ink:#F7FBFF;--muted:#93ACC8;--accent:#2FC6F2;--roxo:#A06CF5}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Inter,system-ui,sans-serif;padding:32px 20px}
.capa{max-width:1180px;margin:0 auto}
h1{font-size:26px;margin:0 0 4px;letter-spacing:-0.01em}
.sub{color:var(--muted);margin:0 0 28px;font-size:15px}
table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--line);border-radius:8px;overflow:hidden}
th{text-align:left;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);padding:14px 16px;border-bottom:1px solid var(--line);font-weight:600;white-space:nowrap}
td{padding:16px;border-bottom:1px solid rgba(27,58,92,.55);vertical-align:top}
tr:last-child td{border-bottom:0}
.q{color:var(--muted);font-size:14px;white-space:nowrap}
.tag{display:inline-block;background:rgba(47,198,242,.13);border:1px solid rgba(47,198,242,.4);color:var(--accent);border-radius:4px;padding:3px 9px;font-size:13px;white-space:nowrap}
a{color:var(--accent)}
.vazio{padding:56px 20px;text-align:center;color:var(--muted);background:var(--surface);border:1px solid var(--line);border-radius:8px}
@media(max-width:780px){th:nth-child(5),td:nth-child(5){display:none}}
</style></head>
<body><div class="capa">
<h1>Leads do WhatsApp</h1>
<p class="sub">${leads.length} ${leads.length === 1 ? "conversa" : "conversas"} · atualiza sozinho a cada visita</p>
${
  leads.length
    ? `<table><thead><tr><th>Quando</th><th>Quem</th><th>Assunto</th><th>O que precisa</th><th>Sistema</th><th>WhatsApp</th></tr></thead><tbody>${linhas}</tbody></table>`
    : `<div class="vazio">Nenhum lead ainda. Quando alguém conversar com o bot, aparece aqui.</div>`
}
</div></body></html>`;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
