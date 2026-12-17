import { painelLeads } from "../src/painel.js";
import fs from "node:fs";

const m = new Map();
const leads = [
  { telefone: "5511988887777", nome: "Carla, da Têxtil Andrade", assunto: "Automação no ERP", tarefa: "lançar nota de 200 pedidos todo mês, um por um", sistema: "Omie", em: "2026-12-17T14:22:00.000Z" },
  { telefone: "5511977776666", nome: "Marcos — Retífica Sul", assunto: "Painel financeiro", tarefa: "não consigo ver o fluxo de caixa projetado sem montar planilha", sistema: "Bling", em: "2026-12-17T11:05:00.000Z" },
  { telefone: "5547966665555", nome: "Déborah, Log Catarina", assunto: "Site, app ou integração", tarefa: "integrar o portal da transportadora com o nosso sistema", sistema: "SAP B1", em: "2026-12-16T22:48:00.000Z" },
  { telefone: "5511955554444", nome: "", nomeWa: "Rodrigo P.", assunto: "Quis falar direto", tarefa: "", sistema: "", em: "2026-12-16T19:30:00.000Z" },
];
leads.forEach((l, i) => m.set(`lead:${i}:${l.telefone}`, JSON.stringify(l)));

const env = {
  ADMIN_SENHA: "x", FUSO: "America/Sao_Paulo",
  DADOS: {
    get: async (k) => m.get(k) ?? null,
    list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
  },
};
const r = await painelLeads(new Request("https://x/leads", { headers: { Authorization: "Basic " + btoa("a:x") } }), env);
fs.writeFileSync("teste/previa.html", await r.text());
console.log("gerado");
