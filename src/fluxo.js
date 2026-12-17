// Máquina de conversa do assistente.
// Cada pessoa tem um estado guardado no KV com a chave conv:<telefone>.
// Etapas: menu -> tarefa -> sistema -> nome -> fim
// Fora disso existe "humano": o bot cala a boca e deixa o Emerson assumir.

import { texto, botoes, menu, avisarDono } from "./wa.js";
import { agora, quandoResponde } from "./horario.js";

const DIA = 60 * 60 * 24;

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

export async function responder(env, de, entrada, perfil) {
  const chave = `conv:${de}`;
  const bruto = await env.DADOS.get(chave);
  const estado = bruto ? JSON.parse(bruto) : null;
  const t = agora(env.FUSO);
  const site = env.SITE || "https://www.domenech.workers.dev";

  const salvar = (novo) =>
    env.DADOS.put(chave, JSON.stringify(novo), { expirationTtl: DIA });

  // Já passou pro Emerson: o bot não interrompe mais.
  if (estado?.etapa === "humano") return;

  // Primeira mensagem, ou conversa que expirou.
  if (!estado) {
    const foraDeHora = t.dentro
      ? ""
      : "\n\n_Fora do horário de atendimento agora, mas pode deixar tudo aqui que ele vê logo cedo._";

    await menu(env, de, {
      cabecalho: "Domenech Automações",
      corpo:
        "Opa! Aqui é o assistente do Emerson. 👋\n\n" +
        "Ele constrói automações, painéis e sistemas pra empresa parar de fazer tarefa repetida na mão.\n\n" +
        "Pra eu te direcionar certo — o que você procura?" +
        foraDeHora,
      rodape: "Leva menos de um minuto",
      botao: "Ver opções",
      secao: "Serviços",
      linhas: [
        {
          id: "menu_erp",
          titulo: "Automatizar no ERP",
          descricao: "Tarefa repetitiva no Omie, Bling ou similar",
        },
        {
          id: "menu_painel",
          titulo: "Painel financeiro",
          descricao: "DRE, fluxo de caixa, cobrança e estoque",
        },
        {
          id: "menu_dev",
          titulo: "Site, app ou integração",
          descricao: "Sistema sob medida, API ou robô de coleta",
        },
        {
          id: "menu_humano",
          titulo: "Falar com o Emerson",
          descricao: "Pular o assistente e falar direto",
        },
      ],
    });

    await salvar({ etapa: "menu", em: Date.now(), nomeWa: perfil || "" });
    return;
  }

  // ---- etapa: escolher o assunto ----
  if (estado.etapa === "menu") {
    const escolha = normalizarEscolha(entrada);

    if (escolha === "menu_humano") return passarPraHumano(env, de, estado, salvar);

    if (!ASSUNTOS[escolha]) {
      await texto(
        env,
        de,
        "Me diz só o número pra eu te direcionar:\n\n" +
          "*1* — automatizar tarefa no ERP\n" +
          "*2* — painel financeiro\n" +
          "*3* — site, app ou integração\n" +
          "*4* — falar direto com o Emerson",
      );
      return;
    }

    await texto(env, de, ASSUNTOS[escolha].pergunta);
    await salvar({ ...estado, etapa: "tarefa", assunto: escolha });
    return;
  }

  // ---- etapa: qual é a tarefa ----
  if (estado.etapa === "tarefa") {
    if (!entrada.texto) {
      await texto(env, de, "Pode escrever por aqui que eu anoto. 🙂");
      return;
    }
    await texto(
      env,
      de,
      "Entendi.\n\nE isso roda dentro de qual sistema? (Omie, Bling, SAP, um portal, planilha, outro...)",
    );
    await salvar({ ...estado, etapa: "sistema", tarefa: entrada.texto.slice(0, 900) });
    return;
  }

  // ---- etapa: qual sistema ----
  if (estado.etapa === "sistema") {
    if (!entrada.texto) {
      await texto(env, de, "Só me diz o nome do sistema, ou \"não sei\" se não souber.");
      return;
    }
    const sistema = entrada.texto.slice(0, 200);
    const nota = /omie/i.test(sistema)
      ? "Perfeito — Omie é exatamente onde ele mais trabalha.\n\n"
      : "";
    await texto(env, de, nota + "Última coisa: seu nome e o da sua empresa?");
    await salvar({ ...estado, etapa: "nome", sistema });
    return;
  }

  // ---- etapa: nome e empresa, e fecha ----
  if (estado.etapa === "nome") {
    if (!entrada.texto) {
      await texto(env, de, "Só o seu nome e o da empresa, por favor.");
      return;
    }
    const nome = entrada.texto.slice(0, 200);
    const lead = {
      telefone: de,
      nome,
      nomeWa: estado.nomeWa || "",
      assunto: ASSUNTOS[estado.assunto]?.rotulo || estado.assunto || "—",
      tarefa: estado.tarefa || "",
      sistema: estado.sistema || "",
      em: new Date().toISOString(),
    };

    await env.DADOS.put(`lead:${Date.now()}:${de}`, JSON.stringify(lead));

    const primeiroNome = nome.split(/[\s,]+/)[0] || "";
    await texto(
      env,
      de,
      `Fechado${primeiroNome ? ", " + primeiroNome : ""}. Já mandei tudo pro Emerson.\n\n` +
        quandoResponde(env.FUSO) +
        "\n\nEnquanto isso, se quiser ter uma ideia do que ele entrega: tem um painel de demonstração que dá pra clicar e testar de verdade em " +
        site +
        "\n\n_A empresa e os números de lá são inventados — é só pra você navegar._",
    );

    await salvar({ etapa: "humano", em: Date.now() });
    await avisarDono(env, lead);
    return;
  }
}

// Passa a conversa pro Emerson e silencia o bot.
async function passarPraHumano(env, de, estado, salvar) {
  await texto(
    env,
    de,
    "Combinado — não te atrapalho mais. 🙂\n\n" +
      "Pode escrever tudo aqui que o Emerson lê. " +
      quandoResponde(env.FUSO),
  );
  await env.DADOS.put(
    `lead:${Date.now()}:${de}`,
    JSON.stringify({
      telefone: de,
      nome: estado?.nomeWa || "",
      nomeWa: estado?.nomeWa || "",
      assunto: "Quis falar direto",
      tarefa: "",
      sistema: "",
      em: new Date().toISOString(),
    }),
  );
  await salvar({ etapa: "humano", em: Date.now() });
}

// Aceita o id do menu, o número digitado, ou o texto do botão.
function normalizarEscolha(entrada) {
  if (entrada.id && ASSUNTOS[entrada.id]) return entrada.id;
  if (entrada.id === "menu_humano") return "menu_humano";

  const s = (entrada.texto || "").trim().toLowerCase();
  if (/^1\b|erp|omie|bling|automa/.test(s)) return "menu_erp";
  if (/^2\b|painel|dre|financ|bi\b|dashboard/.test(s)) return "menu_painel";
  if (/^3\b|site|app|integra|api|sistema/.test(s)) return "menu_dev";
  if (/^4\b|emerson|humano|pessoa|atendente|falar/.test(s)) return "menu_humano";
  return null;
}
