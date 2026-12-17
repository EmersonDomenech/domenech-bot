// Imita a interface do D1 em cima do SQLite embutido do Node,
// pra o teste rodar o SQL de verdade, não um mock.
import { DatabaseSync } from "node:sqlite";

export function d1Falso() {
  const db = new DatabaseSync(":memory:");
  const limpar = (p) => p.map((v) => (v === undefined ? null : v));

  return {
    prepare(sql) {
      const st = { sql, params: [] };
      st.bind = (...a) => ({ ...st, bind: st.bind, params: limpar(a), run: st.run, first: st.first, all: st.all });
      st.run = function () {
        const r = db.prepare(this.sql).run(...this.params);
        return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
      };
      st.first = function () {
        return db.prepare(this.sql).get(...this.params) ?? null;
      };
      st.all = function () {
        return { results: db.prepare(this.sql).all(...this.params), success: true };
      };
      return st;
    },
  };
}
