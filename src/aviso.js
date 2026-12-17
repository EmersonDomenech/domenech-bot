// Aviso no celular quando alguém escreve e precisa de você.
// Telegram: grátis, instantâneo e não depende da janela de 24h do WhatsApp.
// Se não estiver configurado, não faz nada e não quebra nada.

export async function avisarTelegram(env, { titulo, corpo, telefone }) {
  if (!env.TELEGRAM_TOKEN || !env.TELEGRAM_CHAT_ID) return false;

  const base = env.BASE_URL || "https://bot.domenech.workers.dev";
  const texto =
    `*${escapar(titulo)}*\n` +
    `${escapar(corpo)}\n\n` +
    `[Abrir na caixa de entrada](${base}/caixa?c=${encodeURIComponent(telefone)})`;

  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: texto,
        parse_mode: "MarkdownV2",
        disable_web_page_preview: true,
      }),
    });
    if (!r.ok) console.log("Telegram recusou:", r.status, await r.text());
    return r.ok;
  } catch (e) {
    console.log("Telegram falhou:", e?.message);
    return false;
  }
}

function escapar(s) {
  return String(s ?? "").replace(/[_*\[\]()~`>#+\-=|{}.!\\]/g, (c) => "\\" + c);
}
