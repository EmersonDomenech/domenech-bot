// Horário de atendimento: segunda a sexta, 9h às 18h, fuso de São Paulo.

const UTEIS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

export function agora(fuso = "America/Sao_Paulo") {
  const d = new Date();
  let dia, hora, minuto;
  try {
    const partes = new Intl.DateTimeFormat("en-US", {
      timeZone: fuso,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const p = (t) => partes.find((x) => x.type === t)?.value;
    dia = p("weekday");
    hora = parseInt(p("hour"), 10) % 24;
    minuto = parseInt(p("minute"), 10);
  } catch {
    // Se o runtime não tiver base de fusos, cai no UTC-3 fixo.
    // O Brasil não usa horário de verão desde 2019, então isso bate.
    const t = new Date(d.getTime() - 3 * 3600 * 1000);
    dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][t.getUTCDay()];
    hora = t.getUTCHours();
    minuto = t.getUTCMinutes();
  }

  const diaUtil = UTEIS.includes(dia);
  const dentro = diaUtil && hora >= 9 && hora < 18;

  return { dia, hora, minuto, diaUtil, dentro };
}

// Frase que o bot usa pra dizer quando o Emerson responde.
export function quandoResponde(fuso) {
  const t = agora(fuso);
  if (t.dentro) return "Ele responde ainda hoje, até as 18h.";
  if (t.diaUtil && t.hora < 9) return "Ele responde hoje de manhã, a partir das 9h.";
  if (t.dia === "Fri" || t.dia === "Sat" || t.dia === "Sun") {
    return "Ele atende de segunda a sexta, das 9h às 18h — te responde na segunda de manhã.";
  }
  return "Ele responde amanhã de manhã, a partir das 9h.";
}

// A Meta só deixa responder livremente dentro de 24h da última mensagem
// que o cliente mandou. Depois disso, só template aprovado.
export function janela(ultimaDoCliente) {
  if (!ultimaDoCliente) return { aberta: false, restamMin: 0 };
  const passados = Date.now() - new Date(ultimaDoCliente).getTime();
  const restamMin = Math.floor((86400000 - passados) / 60000);
  return { aberta: restamMin > 0, restamMin: Math.max(0, restamMin) };
}

export function janelaTexto(ultimaDoCliente) {
  const j = janela(ultimaDoCliente);
  if (!j.aberta) return "Janela fechada — só dá pra mandar template aprovado";
  const h = Math.floor(j.restamMin / 60);
  const m = j.restamMin % 60;
  return h >= 1 ? `Janela aberta · faltam ${h}h${m ? m + "min" : ""}` : `Janela aberta · faltam ${m}min`;
}
