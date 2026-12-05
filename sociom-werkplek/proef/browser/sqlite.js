'use strict';
// Vervangt de database van Node.js (node:sqlite) in de browser. Eronder zit sql.js: dezelfde SQLite,
// omgezet naar JavaScript. De database staat in het geheugen van de pagina.

class Opdracht {
  constructor(db, sql) { this.db = db; this.sql = sql; }
  met(waarden, werk) {
    const st = this.db.prepare(this.sql);
    try {
      if (waarden.length) st.bind(waarden);
      return werk(st);
    } finally { st.free(); }
  }
  run(...waarden) {
    this.met(waarden, (st) => { st.step(); });
    const [[lastInsertRowid, changes]] = this.db.exec('SELECT last_insert_rowid(), changes()')[0].values;
    return { lastInsertRowid, changes };
  }
  get(...waarden) { return this.met(waarden, (st) => (st.step() ? st.getAsObject() : undefined)); }
  all(...waarden) {
    return this.met(waarden, (st) => { const rijen = []; while (st.step()) rijen.push(st.getAsObject()); return rijen; });
  }
}

class DatabaseSync {
  // inhoud: een eerder bewaarde database (Uint8Array), of niets voor een lege.
  constructor(inhoud) {
    this.db = new globalThis.SOCIOM_SQL.Database(inhoud instanceof Uint8Array ? inhoud : undefined);
    this.db.run('PRAGMA foreign_keys = ON');
  }
  exec(sql) { this.db.run(sql); }
  prepare(sql) { return new Opdracht(this.db, sql); }
  // De hele database als bytes, om in de browser te bewaren.
  exporteer() {
    const bytes = this.db.export();
    this.db.run('PRAGMA foreign_keys = ON'); // sql.js zet dit bij exporteren terug
    return bytes;
  }
  close() { this.db.close(); }
}

module.exports = { DatabaseSync };
