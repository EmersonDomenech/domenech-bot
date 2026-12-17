// Diagnóstico e conserto do lado da Meta, usando o token que já está
// guardado como secret do Worker. Assim ele nunca passa pelo navegador,
// nem por terminal, nem por chat.
//
//   GET /api/meta          o que a Meta diz do nosso cadastro
//   GET /api/meta/assinar  assina este app na conta do WhatsApp
//   GET /api/meta/enviar   tenta um envio de verdade e mostra o erro cru
//                          ?tipo=menu manda a lista interativa

const json = (o, s = 200) =>
  new Response(JSON.stringify(o, null, 2), {
    status: s,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

function base(env) {
  return `https://graph.facebook.com/${env.GRAPH_VERSION || "v25.0"}`;
}

async function chamar(env, caminho, metodo = "GET") {
  const r = await fetch(`${base(env)}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` },
  });
  let corpo;
  try { corpo = await r.json(); } catch { corpo = { erro: "resposta não é JSON" }; }
  return { http: r.status, ok: r.ok, corpo };
}

export async function metaStatus(env) {
  if (!env.WHATSAPP_TOKEN) return json({ erro: "Falta o secret WHATSAPP_TOKEN." }, 500);
  if (!env.WABA_ID) return json({ erro: "Falta a variável WABA_ID." }, 500);

  const assinados = await chamar(env, `/${env.WABA_ID}/subscribed_apps`);
  const numero = await chamar(env, `/${env.PHONE_NUMBER_ID}?fields=display_phone_number,verified_name,quality_rating,platform_type`);
  // health_status é a única coisa que diz, em texto, QUAL entidade está
  // travada e o que fazer — o erro 131031 sozinho não diferencia número,
  // conta de WhatsApp, app ou portfólio do negócio.
  const saude = await chamar(env, `/${env.PHONE_NUMBER_ID}?fields=health_status`);
  const conta = await chamar(
    env,
    `/${env.WABA_ID}?fields=name,account_review_status,business_verification_status,status,timezone_id,health_status`,
  );

  const lista = assinados.corpo?.data || [];
  const ids = lista.map((a) => a.whatsapp_business_api_data?.id).filter(Boolean);
  const nossoApp = env.APP_ID || "";
  // Não basta ter algum app assinado: tem que ser o NOSSO. A Meta deixa
  // o app interno dela ("WA DevX Webhook Events 1P App") assinado sozinho,
  // e aí os eventos aparecem no painel de teste e nunca chegam aqui.
  const temNosso = nossoApp ? ids.includes(nossoApp) : null;

  let diagnostico;
  if (!nossoApp) {
    diagnostico = "Defina a variável APP_ID pra eu conseguir dizer se o app assinado é o seu.";
  } else if (temNosso) {
    diagnostico = "OK — o seu app está assinado nesta conta. O webhook deve chegar.";
  } else {
    diagnostico =
      "PROBLEMA — o seu app NÃO está assinado nesta conta" +
      (ids.length ? " (o que está assinado é de outro: " + ids.join(", ") + ")" : " (nenhum app assinado)") +
      ". É por isso que o webhook não chega. Abra /api/meta/assinar.";
  }

  // O que a Meta responde em health_status é uma lista de entidades
  // (número, WABA, app, negócio) com can_send_message em cada uma.
  const entidades = saude.corpo?.health_status?.entities || conta.corpo?.health_status?.entities || [];
  const travadas = entidades.filter((e) => e.can_send_message && e.can_send_message !== "AVAILABLE");
  const pendencias = travadas.flatMap((e) =>
    (e.errors || []).map((er) => ({
      onde: `${e.entity_type || "?"} ${e.id || ""}`.trim(),
      situacao: e.can_send_message,
      codigo: er.error_code,
      problema: er.error_description,
      solucao: er.possible_solution,
    })),
  );

  return json({
    diagnostico,
    pode_enviar: saude.corpo?.health_status?.can_send_message || "(a Meta não respondeu)",
    pendencias: pendencias.length ? pendencias : "(nenhuma listada)",
    conta: {
      nome: conta.corpo?.name,
      revisao: conta.corpo?.account_review_status,
      negocio_verificado: conta.corpo?.business_verification_status,
      status: conta.corpo?.status,
    },
    nosso_app: nossoApp || "(não configurado)",
    apps_assinados: lista,
    numero: numero.corpo,
    saude_completa: saude.corpo?.health_status || saude.corpo,
    detalhes: { assinados, numero, conta: conta.corpo },
  });
}

export async function metaAssinar(env) {
  if (!env.WHATSAPP_TOKEN) return json({ erro: "Falta o secret WHATSAPP_TOKEN." }, 500);
  if (!env.WABA_ID) return json({ erro: "Falta a variável WABA_ID." }, 500);

  const r = await chamar(env, `/${env.WABA_ID}/subscribed_apps`, "POST");
  const depois = await chamar(env, `/${env.WABA_ID}/subscribed_apps`);

  return json({
    resultado: r.ok ? "Assinatura feita." : "A Meta recusou — veja o erro abaixo.",
    resposta_da_meta: r.corpo,
    http: r.http,
    apps_assinados_agora: depois.corpo?.data || [],
  }, r.ok ? 200 : 502);
}

// Envio de teste. Serve pra ver o erro exato da Meta quando o bot "responde"
// e nada chega: a resposta dela vem inteira, sem filtro.
export async function metaEnviar(env, url) {
  if (!env.WHATSAPP_TOKEN) return json({ erro: "Falta o secret WHATSAPP_TOKEN." }, 500);
  const para = (url.searchParams.get("para") || env.MEU_NUMERO || "").replace(/\D/g, "");
  if (!para) return json({ erro: "Diga pra quem: /api/meta/enviar?para=5511999999999" }, 400);

  // tipo=menu manda a lista interativa, que é o que o bot usa no primeiro
  // contato. O texto simples pode passar e a lista não: são caminhos
  // diferentes do lado da Meta.
  const tipo = url.searchParams.get("tipo") === "menu" ? "menu" : "texto";
  const carga =
    tipo === "menu"
      ? {
          to: para,
          type: "interactive",
          interactive: {
            type: "list",
            header: { type: "text", text: "Domenech Automações" },
            body: { text: "Teste do menu interativo. Se esta lista chegou, o bot consegue falar." },
            footer: { text: "Leva menos de um minuto" },
            action: {
              button: "Ver opções",
              sections: [
                {
                  title: "Serviços",
                  rows: [
                    { id: "teste_a", title: "Opção A", description: "Primeira" },
                    { id: "teste_b", title: "Opção B", description: "Segunda" },
                  ],
                },
              ],
            },
          },
        }
      : {
          to: para,
          type: "text",
          text: { body: "Teste de envio do Worker da Domenech. Se isso chegou, o caminho de saída está bom." },
        };

  const r = await fetch(`${base(env)}/${env.PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messaging_product: "whatsapp", ...carga }),
  });
  let corpo;
  try { corpo = await r.json(); } catch { corpo = { erro: "resposta não é JSON" }; }

  return json({
    resultado: r.ok ? "A Meta aceitou. Confira se chegou no WhatsApp." : "A Meta RECUSOU — o erro está abaixo.",
    tipo_enviado: tipo,
    http: r.status,
    resposta_da_meta: corpo,
    enviado_para: para,
    phone_number_id: env.PHONE_NUMBER_ID,
  }, r.ok ? 200 : 502);
}
