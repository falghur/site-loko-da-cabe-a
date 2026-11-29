import { Pool, type PoolConfig } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

export type DatabaseConfig = Pick<PoolConfig, "host" | "port" | "database" | "user" | "password" | "ssl">;

export function connect<Schema extends Record<string, unknown>>(config: DatabaseConfig, schema: Schema) {
  const pool = new Pool({
    ...config,
    max: 4,
    connectionTimeoutMillis: 1_500,
    idleTimeoutMillis: 15_000,
    statement_timeout: 1_500,
    query_timeout: 2_000,
    application_name: "platform-api",
  });

  // An idle socket may fail outside a request. Readiness reports connection failures.
  pool.on("error", () => console.error(`Conexão PostgreSQL ociosa perdida no banco ${config.database}.`));
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}
