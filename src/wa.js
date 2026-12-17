// Conversa com a Cloud API da Meta.

function base(env) {
  const v = env.GRAPH_VERSION || "v25.0";
  return `https://graph.facebook.com/${v}/${env.PHONE_NUMBER_ID}/messages`;
}

// Devolve sempre { ok }. Quando a Meta recusa, o motivo vem junto em
// .erro, pra quem chamou conseguir contar a verdade no histórico.
// Nunca lança: se devolvêssemos erro ao webhook a Meta reenviaria o
// evento e o cliente receberia tudo de novo.
async function enviar(env, corpo) {
  let r;
  try {
    r = await fetch(base(env), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messaging_product: "whatsapp", ...corpo }),
    });
  } catch (e) {
    console.log("ERRO de rede ao enviar:", e.message);
    return { ok: false, http: 0, erro: `rede: ${e.message}` };
  }
  if (!r.ok) {
    const bruto = await r.text();
    console.log("ERRO ao enviar:", r.status, bruto);
    let motivo = bruto;
    try {
      const j = JSON.parse(bruto).error || {};
      motivo = [j.code, j.message, j.error_data?.details].filter(Boolean).join(" · ") || bruto;
    } catch {}
    return { ok: false, http: r.status, erro: `${r.status} — ${motivo}` };
  }
  return { ok: true, dados: await r.json() };
}

export function texto(env, para, corpo) {
  return enviar(env, {
    to: para,
    type: "text",
    text: { preview_url: true, body: corpo },
  });
}

// Até 3 botões. title: no máximo 20 caracteres.
export function botoes(env, para, corpo, lista, rodape) {
  return enviar(env, {
    to: para,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: corpo },
      ...(rodape ? { footer: { text: rodape } } : {}),
      action: {
        buttons: lista.slice(0, 3).map((b) => ({
          type: "reply",
          reply: { id: b.id, title: b.titulo.slice(0, 20) },
        })),
      },
    },
  });
}

// Até 10 linhas. titulo: 24 caracteres. descricao: 72.
export function menu(env, para, { cabecalho, corpo, rodape, botao, secao, linhas }) {
  return enviar(env, {
    to: para,
    type: "interactive",
    interactive: {
      type: "list",
      ...(cabecalho ? { header: { type: "text", text: cabecalho.slice(0, 60) } } : {}),
      body: { text: corpo },
      ...(rodape ? { footer: { text: rodape.slice(0, 60) } } : {}),
      action: {
        button: botao.slice(0, 20),
        sections: [
          {
            title: (secao || "Opções").slice(0, 24),
            rows: linhas.slice(0, 10).map((l) => ({
              id: l.id,
              title: l.titulo.slice(0, 24),
              ...(l.descricao ? { description: l.descricao.slice(0, 72) } : {}),
            })),
          },
        ],
      },
    },
  });
}

export function lido(env, idMensagem) {
  return enviar(env, { status: "read", message_id: idMensagem });
}

// Aviso de lead novo pro Emerson. Só funciona se ele tiver um template
// aprovado com esse nome — ver o README. Se não tiver, falha calada
// e o lead continua guardado no painel.
export async function avisarDono(env, lead) {
  if (!env.MEU_NUMERO || !env.TEMPLATE_AVISO) return false;
  const r = await fetch(base(env), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: env.MEU_NUMERO,
      type: "template",
      template: {
        name: env.TEMPLATE_AVISO,
        language: { code: "pt_BR" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: lead.nome || "sem nome" },
              { type: "text", text: lead.assunto || "—" },
              { type: "text", text: lead.tarefa || "—" },
              { type: "text", text: lead.telefone || "—" },
            ],
          },
        ],
      },
    }),
  });
  if (!r.ok) console.log("ERRO no aviso:", r.status, await r.text());
  return r.ok;
}
