// Tudo mora no D1 (SQLite do Cloudflare): estado da conversa, histórico
// de mensagens e controle de evento repetido. D1 é fortemente consistente,
// então o que você acabou de responder aparece na hora.

// Quais bancos já receberam o esquema. Preso ao próprio binding, e não
// a uma flag solta, pra continuar certo se existir mais de um banco
// (teste, staging) no mesmo processo.
const prontos = new WeakSet();

const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS conversa (
     telefone TEXT PRIMARY KEY,
     nome TEXT,
     nome_wa TEXT,
     etapa TEXT,
     assunto TEXT,
     tarefa TEXT,
     sistema TEXT,
     criado TEXT,
     atualizado TEXT,
     ultima_do_cliente TEXT,
     nao_lidas INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS mensagem (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     telefone TEXT NOT NULL,
     autor TEXT NOT NULL,
     corpo TEXT,
     tipo TEXT,
     em TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_msg ON mensagem (telefone, id)`,
  `CREATE TABLE IF NOT EXISTS visto (id TEXT PRIMARY KEY, em TEXT)`,
];

export async function preparar(env) {
  if (prontos.has(env.DB)) return;
  for (const sql of ESQUEMA) await env.DB.prepare(sql).run();
  prontos.add(env.DB);
}

const agoraIso = () => new Date().toISOString();

// Devolve true só na primeira vez que esse id de mensagem aparece.
// A Meta reenvia o evento quando acha que falhou.
export async function primeiraVez(env, id) {
  const r = await env.DB.prepare("INSERT OR IGNORE INTO visto (id, em) VALUES (?, ?)")
    .bind(id, agoraIso())
    .run();
  if (Math.random() < 0.02) {
    const limite = new Date(Date.now() - 86400000).toISOString();
    await env.DB.prepare("DELETE FROM visto WHERE em < ?").bind(limite).run();
  }
  return (r.meta?.changes ?? 0) > 0;
}

export function pegarConversa(env, telefone) {
  return env.DB.prepare("SELECT * FROM conversa WHERE telefone = ?").bind(telefone).first();
}

export async function salvarConversa(env, telefone, campos) {
  const atual = (await pegarConversa(env, telefone)) || {};
  const c = {
    nome: null, nome_wa: null, etapa: null, assunto: null,
    tarefa: null, sistema: null, ultima_do_cliente: null, nao_lidas: 0,
    criado: agoraIso(),
    ...atual,
    ...campos,
    atualizado: agoraIso(),
  };
  await env.DB.prepare(
    `INSERT INTO conversa
       (telefone, nome, nome_wa, etapa, assunto, tarefa, sistema, criado, atualizado, ultima_do_cliente, nao_lidas)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(telefone) DO UPDATE SET
       nome=excluded.nome, nome_wa=excluded.nome_wa, etapa=excluded.etapa,
       assunto=excluded.assunto, tarefa=excluded.tarefa, sistema=excluded.sistema,
       atualizado=excluded.atualizado, ultima_do_cliente=excluded.ultima_do_cliente,
       nao_lidas=excluded.nao_lidas`,
  )
    .bind(telefone, c.nome, c.nome_wa, c.etapa, c.assunto, c.tarefa, c.sistema,
          c.criado, c.atualizado, c.ultima_do_cliente, c.nao_lidas)
    .run();
  return c;
}

// autor: 'cliente' | 'bot' | 'emerson'
export async function gravarMensagem(env, telefone, autor, corpo, tipo = "text") {
  await env.DB.prepare(
    "INSERT INTO mensagem (telefone, autor, corpo, tipo, em) VALUES (?,?,?,?,?)",
  )
    .bind(telefone, autor, corpo ?? "", tipo, agoraIso())
    .run();
}

export async function listarConversas(env) {
  const r = await env.DB.prepare(
    `SELECT c.*,
            (SELECT corpo FROM mensagem m WHERE m.telefone = c.telefone ORDER BY m.id DESC LIMIT 1) AS ultima,
            (SELECT autor FROM mensagem m WHERE m.telefone = c.telefone ORDER BY m.id DESC LIMIT 1) AS ultimo_autor
       FROM conversa c
      ORDER BY c.atualizado DESC
      LIMIT 200`,
  ).all();
  return r.results || [];
}

export async function listarMensagens(env, telefone) {
  const r = await env.DB.prepare(
    "SELECT autor, corpo, tipo, em FROM mensagem WHERE telefone = ? ORDER BY id ASC LIMIT 500",
  )
    .bind(telefone)
    .all();
  return r.results || [];
}

export function zerarNaoLidas(env, telefone) {
  return env.DB.prepare("UPDATE conversa SET nao_lidas = 0 WHERE telefone = ?")
    .bind(telefone)
    .run();
}
