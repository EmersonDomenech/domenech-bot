// Máquina de conversa do assistente.
// Etapas: menu -> tarefa -> sistema -> nome -> humano
// "humano" = o bot saiu de cena e quem responde é você, pela caixa de entrada.

import { texto, menu } from "./wa.js";
import { quandoResponde, agora } from "./horario.js";
import { pegarConversa, salvarConversa, gravarMensagem } from "./db.js";
import { avisarTelegram } from "./aviso.js";

const ASSUNTOS = {
  menu_erp: {
    rotulo: "Automação no ERP",
    pergunta:
      "Boa — é o que ele mais faz.\n\nMe conta em uma frase: qual é a tarefa que hoje alguém faz na mão, repetida?",
  },
  menu_painel: {
    rotulo: "Painel financeiro",
    pergunta:
      "Boa.\n\nMe conta em uma frase: o que você precisa enxergar hoje e não consegue, ou só consegue montando planilha na mão?",
  },
  menu_dev: {
    rotulo: "Site, app ou integração",
    pergunta: "Boa.\n\nMe conta em uma frase o que você precisa construir.",
  },
};

// A caixa de entrada só pode mostrar o que a Meta aceitou. Quando o
// envio falha, o motivo fica escrito na própria mensagem: um aviso feio
// é melhor do que um histórico que mente dizendo que respondeu.
function marcar(corpo, r) {
  return r && r.ok === false ? `${corpo}\n\n⚠️ NÃO ENTREGUE — ${r.erro}` : corpo;
}

// O WhatsApp pessoal do Emerson, que continua no celular dele e toca de
// verdade. O número da empresa vive na Cloud API e não notifica nada, então
// esse link é a saída pra quem tem pressa. Fica em variável do Worker, e não
// no git, porque o repositório é público e o número é pessoal.
function linkDireto(env) {
  const n = (env.WHATSAPP_PESSOAL || "").replace(/\D/g, "");
  return n ? `https://wa.me/${n}` : null;
}

// O id que a Meta devolve. Sem ele não dá pra ligar a falha de entrega,
// que chega minutos depois por webhook, à mensagem que falhou.
const idDaMeta = (r) => r?.dados?.messages?.[0]?.id || null;

// Manda pelo WhatsApp e grava no histórico, pra aparecer na caixa de entrada.
async function falar(env, para, corpo) {
  const r = await texto(env, para, corpo);
  await gravarMensagem(env, para, "bot", marcar(corpo, r), "text", idDaMeta(r));
}

export async function responder(env, de, entrada, perfil) {
  const c = await pegarConversa(env, de);
  const site = env.SITE || "https://www.domenech.workers.dev";
  const nomeMostrar = c?.nome || perfil || de;

  // Registra o que o cliente mandou, aconteça o que acontecer depois.
  await gravarMensagem(env, de, "cliente", entrada.texto || `[${entrada.tipo || "sem texto"}]`, entrada.tipo || "text");

  const base = {
    nome_wa: c?.nome_wa || perfil || "",
    ultima_do_cliente: new Date().toISOString(),
    nao_lidas: (c?.nao_lidas || 0) + 1,
  };

  // Já passou pra você: o bot não interrompe mais, só avisa no Telegram.
  if (c?.etapa === "humano") {
    await salvarConversa(env, de, base);
    await avisarTelegram(env, {
      titulo: `Mensagem de ${nomeMostrar}`,
      corpo: entrada.texto || `[${entrada.tipo || "mídia"}]`,
      telefone: de,
    });
    return;
  }

  // ---- primeira mensagem ----
  if (!c) {
    const t = agora(env.FUSO);
    const foraDeHora = t.dentro
      ? ""
      : "\n\n_Fora do horário de atendimento agora, mas pode deixar tudo aqui que ele vê logo cedo._";

    const corpoMenu =
      "Opa! Aqui é o assistente do Emerson. 👋\n\n" +
      "Ele constrói automações, painéis e sistemas pra empresa parar de fazer tarefa repetida na mão.\n\n" +
      "Pra eu te direcionar certo — o que você procura?" +
      foraDeHora;

    const linhasMenu = [
      { id: "menu_erp", titulo: "Automatizar no ERP", descricao: "Tarefa repetitiva no Omie, Bling ou similar" },
      { id: "menu_painel", titulo: "Painel financeiro", descricao: "DRE, fluxo de caixa, cobrança e estoque" },
      { id: "menu_dev", titulo: "Site, app ou integração", descricao: "Sistema sob medida, API ou robô de coleta" },
      { id: "menu_humano", titulo: "Falar com o Emerson", descricao: "Pular o assistente e falar direto" },
    ];

    const rMenu = await menu(env, de, {
      cabecalho: "Domenech Automações",
      corpo: corpoMenu,
      rodape: "Leva menos de um minuto",
      botao: "Ver opções",
      secao: "Serviços",
      linhas: linhasMenu,
    });

    // Guarda o menu legível, e não um rótulo: na caixa de entrada você
    // precisa ler exatamente o que o bot falou com a pessoa.
    await gravarMensagem(
      env, de, "bot",
      marcar(
        corpoMenu + "\n\n" + linhasMenu.map((l, n) => `${n + 1}. ${l.titulo} — ${l.descricao}`).join("\n"),
        rMenu,
      ),
      "text",
      idDaMeta(rMenu),
    );
    await salvarConversa(env, de, { ...base, etapa: "menu" });
    return;
  }

  // ---- escolher o assunto ----
  if (c.etapa === "menu") {
    const escolha = normalizarEscolha(entrada);

    if (escolha === "menu_humano") {
      const direto = linkDireto(env);
      await falar(env, de,
        "Combinado — não te atrapalho mais. 🙂\n\n" +
        (direto
          ? `O WhatsApp direto dele é esse: ${direto}\n\nOu escreve aqui mesmo, que ele lê também. `
          : "Pode escrever tudo aqui que o Emerson lê. ") +
        quandoResponde(env.FUSO));
      await salvarConversa(env, de, { ...base, etapa: "humano", assunto: "Quis falar direto" });
      await avisarTelegram(env, { titulo: `${nomeMostrar} quer falar direto`, corpo: "Pulou o assistente.", telefone: de });
      return;
    }

    if (!ASSUNTOS[escolha]) {
      await falar(env, de,
        "Me diz só o número pra eu te direcionar:\n\n" +
        "*1* — automatizar tarefa no ERP\n*2* — painel financeiro\n" +
        "*3* — site, app ou integração\n*4* — falar direto com o Emerson");
      await salvarConversa(env, de, base);
      return;
    }

    await falar(env, de, ASSUNTOS[escolha].pergunta);
    await salvarConversa(env, de, { ...base, etapa: "tarefa", assunto: ASSUNTOS[escolha].rotulo });
    return;
  }

  // ---- qual é a tarefa ----
  if (c.etapa === "tarefa") {
    if (!entrada.texto) {
      await falar(env, de, "Pode escrever por aqui que eu anoto. 🙂");
      await salvarConversa(env, de, base);
      return;
    }
    await falar(env, de, "Entendi.\n\nE isso roda dentro de qual sistema? (Omie, Bling, SAP, um portal, planilha, outro...)");
    await salvarConversa(env, de, { ...base, etapa: "sistema", tarefa: entrada.texto.slice(0, 900) });
    return;
  }

  // ---- qual sistema ----
  if (c.etapa === "sistema") {
    if (!entrada.texto) {
      await falar(env, de, 'Só me diz o nome do sistema, ou "não sei" se não souber.');
      await salvarConversa(env, de, base);
      return;
    }
    const sistema = entrada.texto.slice(0, 200);
    const nota = /omie/i.test(sistema) ? "Perfeito — Omie é exatamente onde ele mais trabalha.\n\n" : "";
    await falar(env, de, nota + "Última coisa: seu nome e o da sua empresa?");
    await salvarConversa(env, de, { ...base, etapa: "nome", sistema });
    return;
  }

  // ---- nome e empresa: fecha e te entrega ----
  if (c.etapa === "nome") {
    if (!entrada.texto) {
      await falar(env, de, "Só o seu nome e o da empresa, por favor.");
      await salvarConversa(env, de, base);
      return;
    }
    const nome = entrada.texto.slice(0, 200);
    const primeiro = nome.split(/[\s,]+/)[0] || "";

    await falar(env, de,
      `Fechado${primeiro ? ", " + primeiro : ""}. Já mandei tudo pro Emerson.\n\n` +
      quandoResponde(env.FUSO) +
      "\n\nEnquanto isso, se quiser ter uma ideia do que ele entrega: tem um painel de demonstração que dá pra clicar e testar de verdade em " +
      site +
      "\n\n_A empresa e os números de lá são inventados — é só pra você navegar._" +
      (linkDireto(env) ? `\n\nSe precisar antes disso, o WhatsApp direto dele é ${linkDireto(env)}` : ""));

    await salvarConversa(env, de, { ...base, etapa: "humano", nome });
    await avisarTelegram(env, {
      titulo: `Lead novo: ${nome}`,
      corpo: `${c.assunto || "—"}\n${c.tarefa || ""}\nSistema: ${c.sistema || "—"}`,
      telefone: de,
    });
  }
}

function normalizarEscolha(entrada) {
  if (entrada.id === "menu_humano") return "menu_humano";
  if (entrada.id && ASSUNTOS[entrada.id]) return entrada.id;

  const s = (entrada.texto || "").trim().toLowerCase();
  if (/^1\b|erp|omie|bling|automa/.test(s)) return "menu_erp";
  if (/^2\b|painel|dre|financ|bi\b|dashboard/.test(s)) return "menu_painel";
  if (/^3\b|site|app|integra|api|sistema/.test(s)) return "menu_dev";
  if (/^4\b|emerson|humano|pessoa|atendente|falar/.test(s)) return "menu_humano";
  return null;
}
