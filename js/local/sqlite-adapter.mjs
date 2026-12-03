// 把 sql.js 的 API 适配成 node:sqlite 的用法（prepare/all/get/run/exec）
function normalizeParams(params) {
  return params.map((v) => (v === undefined ? null : v));
}

export function createSqliteAdapter(sqlDb) {
  return {
    prepare(sql) {
      return {
        all(...params) {
          const stmt = sqlDb.prepare(sql);
          try {
            if (params.length) stmt.bind(normalizeParams(params));
            const rows = [];
            while (stmt.step()) rows.push(stmt.getAsObject());
            return rows;
          } finally {
            stmt.free();
          }
        },
        get(...params) {
          return this.all(...params)[0];
        },
        run(...params) {
          sqlDb.run(sql, normalizeParams(params));
          const changes = sqlDb.getRowsModified();
          let lastInsertRowid = 0;
          try {
            const res = sqlDb.exec('SELECT last_insert_rowid() AS id');
            lastInsertRowid = Number(res?.[0]?.values?.[0]?.[0] ?? 0);
          } catch {
            lastInsertRowid = 0;
          }
          return { changes, lastInsertRowid };
        },
      };
    },
    exec(sql) {
      sqlDb.exec(sql);
    },
    close() {
      try {
        sqlDb.close();
      } catch {
        // 忽略
      }
    },
    exportBytes() {
      return sqlDb.export();
    },
    raw: sqlDb,
  };
}

export { normalizeParams };
