import { paginaCaixa } from "../src/caixa.js";
import fs from "node:fs";

const agora = Date.now();
const iso = (minAtras) => new Date(agora - minAtras * 60000).toISOString();

const conversas = [
  { telefone:"5511988887777", nome:"Carla — Têxtil Andrade", assunto:"Automação no ERP", etapa:"humano", ultima:"perfeito, consigo falar amanhã de manhã", ultimoAutor:"cliente", atualizado:iso(4), naoLidas:2, janelaAberta:true },
  { telefone:"5511977776666", nome:"Marcos, Retífica Sul", assunto:"Painel financeiro", etapa:"sistema", ultima:"Entendi.\n\nE isso roda dentro de qual sistema?", ultimoAutor:"bot", atualizado:iso(38), naoLidas:0, janelaAberta:true },
  { telefone:"5547966665555", nome:"Déborah — Log Catarina", assunto:"Site, app ou integração", etapa:"humano", ultima:"mando a proposta ainda hoje", ultimoAutor:"emerson", atualizado:iso(190), naoLidas:0, janelaAberta:true },
  { telefone:"5511955554444", nome:"Rodrigo P.", assunto:"Quis falar direto", etapa:"humano", ultima:"preciso de um orçamento", ultimoAutor:"cliente", atualizado:iso(1700), naoLidas:0, janelaAberta:false },
];

const conversa = {
  telefone:"5511988887777", nome:"Carla — Têxtil Andrade", assunto:"Automação no ERP",
  tarefa:"lançar nota de 200 pedidos todo mês, um por um", sistema:"Omie",
  etapa:"humano", janela:"Janela aberta · faltam 23h", janelaAberta:true,
  mensagens:[
    { autor:"cliente", corpo:"oi, vi seu site", em:iso(52) },
    { autor:"bot", corpo:"[menu de serviços]", em:iso(52) },
    { autor:"cliente", corpo:"Automatizar no ERP", em:iso(50) },
    { autor:"bot", corpo:"Boa — é o que ele mais faz.\n\nMe conta em uma frase: qual é a tarefa que hoje alguém faz na mão, repetida?", em:iso(50) },
    { autor:"cliente", corpo:"lançar nota de 200 pedidos todo mês, um por um", em:iso(47) },
    { autor:"bot", corpo:"Entendi.\n\nE isso roda dentro de qual sistema? (Omie, Bling, SAP, um portal, planilha, outro...)", em:iso(47) },
    { autor:"cliente", corpo:"Omie", em:iso(45) },
    { autor:"bot", corpo:"Perfeito — Omie é exatamente onde ele mais trabalha.\n\nÚltima coisa: seu nome e o da sua empresa?", em:iso(45) },
    { autor:"cliente", corpo:"Carla, da Têxtil Andrade", em:iso(43) },
    { autor:"bot", corpo:"Fechado, Carla. Já mandei tudo pro Emerson.\n\nEle responde ainda hoje, até as 18h.", em:iso(43) },
    { autor:"emerson", corpo:"Oi Carla! 200 notas por mês é exatamente o tipo de coisa que vira um clique.\n\nMe tira uma dúvida: os pedidos já entram no Omie, ou alguém digita eles também?", em:iso(20) },
    { autor:"cliente", corpo:"entram pelo e-commerce, aí a menina copia um por um pro Omie", em:iso(8) },
    { autor:"cliente", corpo:"perfeito, consigo falar amanhã de manhã", em:iso(4) },
  ],
};

let html = await (await paginaCaixa()).text();
const stub = `<script>
window.fetch = function(u){
  var d = String(u).indexOf("/api/conversas") >= 0 ? ${JSON.stringify(conversas)} : ${JSON.stringify(conversa)};
  return Promise.resolve({ ok:true, status:200, json:function(){ return Promise.resolve(d); } });
};
history.replaceState = function(){};
</script>`;
html = html.replace("<body>", "<body>" + stub);
fs.writeFileSync("teste/previa-caixa.html", html.replace('setInterval(', 'void (function(){})(').replace('}, 10000);', '});'));
console.log("gerado");
