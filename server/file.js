// The database as a file on an ordinary computer, for store.js. On Cloudflare,
// cloudflare/worker.js gives the same five functions.
import { chmodSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function openFile(file) {
  const kept = file !== ":memory:";
  if (kept) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file), ready = new Map();
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;");
  if (kept) chmodSync(file, 0o600);
  const prepare = (sql) => {
    if (!ready.has(sql)) ready.set(sql, db.prepare(sql));
    return ready.get(sql);
  };
  return {
    script: (sql) => db.exec(sql),
    all: (sql, values) => prepare(sql).all(...values),
    run: (sql, values) => prepare(sql).run(...values),
    // All of it happens, or none of it.
    together(work) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = work();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close(),
  };
}
