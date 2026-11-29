import { mkdirSync, openSync, closeSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import { commerceHosted } from "./commerce-config";

type Value = string | number | null;
type Query = <T = Record<string, Value>>(sql: string, params?: Value[]) => Promise<T[]>;

const schema = `
  CREATE TABLE IF NOT EXISTS boo_customers (
    email TEXT PRIMARY KEY, password_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS boo_customer_sessions (
    hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS boo_commerce_limits (
    scope TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS boo_orders (
    code TEXT PRIMARY KEY, checkout_key TEXT UNIQUE NOT NULL, request_hash TEXT NOT NULL,
    access_token TEXT UNIQUE NOT NULL, batch TEXT NOT NULL, email TEXT NOT NULL,
    delivery TEXT NOT NULL, lines TEXT NOT NULL, marketing_opt_in INTEGER NOT NULL,
    total INTEGER NOT NULL, status TEXT NOT NULL, created_at BIGINT NOT NULL,
    payment_link TEXT UNIQUE, payment_url TEXT, receipt_at BIGINT,
    tracking_url TEXT
  );
  CREATE TABLE IF NOT EXISTS boo_order_claims (
    code TEXT PRIMARY KEY REFERENCES boo_orders(code) ON DELETE CASCADE,
    email TEXT NOT NULL REFERENCES boo_customers(email) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS boo_orders_by_email ON boo_orders(email, created_at);
  CREATE INDEX IF NOT EXISTS boo_orders_by_batch ON boo_orders(batch, status);
  CREATE INDEX IF NOT EXISTS boo_order_claims_by_email ON boo_order_claims(email);
`;

const protectTables = `
  ALTER TABLE boo_customers ENABLE ROW LEVEL SECURITY;
  ALTER TABLE boo_customer_sessions ENABLE ROW LEVEL SECURITY;
  ALTER TABLE boo_commerce_limits ENABLE ROW LEVEL SECURITY;
  ALTER TABLE boo_orders ENABLE ROW LEVEL SECURITY;
  ALTER TABLE boo_order_claims ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON boo_customers, boo_customer_sessions, boo_commerce_limits, boo_orders, boo_order_claims FROM PUBLIC;
  DO $$
  BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON boo_customers, boo_customer_sessions, boo_commerce_limits, boo_orders, boo_order_claims FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON boo_customers, boo_customer_sessions, boo_commerce_limits, boo_orders, boo_order_claims FROM authenticated;
    END IF;
  END $$;
`;

const globalStore = globalThis as typeof globalThis & {
  booCommerceSqlite?: DatabaseSync;
  booCommercePool?: Pool;
  booCommerceSchema?: Promise<void>;
};

function localDb() {
  if (globalStore.booCommerceSqlite) return globalStore.booCommerceSqlite;
  const directory = process.env.BOO_PREVIEW_DATA_DIR || join(process.cwd(), ".local");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const filename = join(directory, "commerce.sqlite");
  closeSync(openSync(filename, "a", 0o600));
  const db = new DatabaseSync(filename);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 4000; PRAGMA foreign_keys = ON;");
  db.exec(schema);
  globalStore.booCommerceSqlite = db;
  return db;
}

function createPool() {
  let connectionString = process.env.BOO_COMMERCE_DATABASE_URL;
  const ca = process.env.BOO_COMMERCE_DATABASE_CA;
  if (connectionString && ca) {
    const url = new URL(connectionString);
    // SSL options in the URI take precedence over the explicit TLS configuration in pg.
    if (["sslcert", "sslkey", "sslrootcert"].some((key) => url.searchParams.has(key))) {
      throw new Error("Use either BOO_COMMERCE_DATABASE_CA or certificate files in the database URL.");
    }
    url.searchParams.delete("sslmode");
    url.searchParams.delete("ssl");
    connectionString = url.toString();
  }

  return new Pool({
    connectionString,
    ssl: ca ? { ca, rejectUnauthorized: true } : undefined,
    max: 4,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 5000,
  });
}

async function postgres() {
  const pool = globalStore.booCommercePool ??= createPool();
  globalStore.booCommerceSchema ??= (async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(270618019)");
      await client.query(schema + protectTables);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })().catch((error) => {
    globalStore.booCommerceSchema = undefined;
    throw error;
  });
  await globalStore.booCommerceSchema;
  return pool;
}

function pgSql(sql: string) {
  let index = 0;
  return sql.replaceAll("?", () => `$${++index}`);
}

export const query: Query = async <T>(sql: string, params: Value[] = []) => {
  if (!commerceHosted) return localDb().prepare(sql).all(...params) as T[];
  const pool = await postgres();
  return (await pool.query(pgSql(sql), params)).rows as T[];
};

export async function reserveOrder<T>(batch: string, work: (run: Query) => Promise<T>) {
  if (!commerceHosted) return work(query);
  const client = await (await postgres()).connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [batch]);
    const result = await work(async <R>(sql: string, params: Value[] = []) =>
      (await client.query(pgSql(sql), params)).rows as R[],
    );
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
