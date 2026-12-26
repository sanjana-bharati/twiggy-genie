import fs from "node:fs";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { config } from "../config.js";
import { migrate } from "./schema.js";
import { seed } from "./seed.js";

export interface Queryable { query<T = any>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Db extends Queryable {
  kind: "postgres" | "local";
  exec(sql: string): Promise<void>;
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function postgres(url: string): Db {
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 10, ssl: local || /sslmode=/.test(url) ? undefined : true });
  pool.on("error", (err) => console.error("[db] idle client error:", err.message));
  return {
    kind: "postgres",
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    exec: async (sql) => { await pool.query(sql); },
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn({ query: async (sql, params) => (await client.query(sql, params)).rows });
        await client.query("COMMIT");
        return out;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally { client.release(); }
    },
    close: () => pool.end(),
  };
}

/** Real Postgres compiled to WebAssembly, so development uses exactly the same SQL. */
async function local(path: string): Promise<Db> {
  if (path !== "memory") fs.mkdirSync(path, { recursive: true });
  const lite = path === "memory" ? new PGlite() : new PGlite(path);
  await lite.waitReady;
  return {
    kind: "local",
    query: async <T>(sql: string, params?: unknown[]) => (await lite.query<T>(sql, params as any[])).rows,
    exec: async (sql) => { await lite.exec(sql); },
    tx: (fn) => lite.transaction((t) => fn({ query: async <T>(sql: string, params?: unknown[]) => (await t.query<T>(sql, params as any[])).rows })) as any,
    close: () => lite.close(),
  };
}

export let db: Db;

export async function initDb(opts: { url?: string; localPath?: string } = {}): Promise<Db> {
  const url = opts.url ?? config.databaseUrl;
  db = url ? postgres(url) : await local(opts.localPath ?? config.localDbPath);
  await migrate(db);
  await seed(db);
  return db;
}
