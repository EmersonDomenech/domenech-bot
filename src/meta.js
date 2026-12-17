// Diagnóstico e conserto do lado da Meta, usando o token que já está
// guardado como secret do Worker. Assim ele nunca passa pelo navegador,
// nem por terminal, nem por chat.
//
//   GET /api/meta          o que a Meta diz do nosso cadastro
//   GET /api/meta/assinar  assina este app na conta do WhatsApp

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

  const lista = assinados.corpo?.data || [];
  const temApp = lista.length > 0;

  return json({
    diagnostico: temApp
      ? "OK — tem app assinado nesta conta do WhatsApp."
      : "PROBLEMA — nenhum app assinado nesta conta. É por isso que o webhook não chega. Abra /api/meta/assinar.",
    apps_assinados: lista,
    numero: numero.corpo,
    detalhes: { assinados, numero },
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
