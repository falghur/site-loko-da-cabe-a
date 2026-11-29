import pg from "pg";

const { Pool } = pg;
let pool: pg.Pool | undefined;

function createPool(): pg.Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL não configurada.");

  let databaseUrl: URL;
  try {
    databaseUrl = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL inválida.");
  }
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) || !databaseUrl.hostname) {
    throw new Error("DATABASE_URL inválida.");
  }

  if (
    process.env.PLATFORM_REQUIRE_LEGACY_RUNTIME === "1" &&
    (databaseUrl.username !== "platform_automotive_legacy_runtime" ||
      databaseUrl.hostname !== "postgres" ||
      !["", "5432"].includes(databaseUrl.port) ||
      databaseUrl.pathname !== "/automotive" ||
      databaseUrl.search || databaseUrl.hash)
  ) {
    throw new Error("DATABASE_URL deve usar o papel runtime legado do Compose.");
  }

  const sslMode = process.env.DATABASE_SSL?.trim() || (process.env.NODE_ENV === "production" ? "require" : "disable");
  if (!["require", "disable"].includes(sslMode)) throw new Error("DATABASE_SSL deve ser require ou disable.");
  if (process.env.NODE_ENV === "production" && sslMode !== "require") {
    throw new Error("DATABASE_SSL=require é obrigatório em produção.");
  }

  return new Pool({
    connectionString,
    ssl: sslMode === "require" ? { rejectUnauthorized: true } : false,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    application_name: "prime-motors-admin",
  });
}

export function getDatabasePool(): pg.Pool {
  pool ??= createPool();
  return pool;
}

export async function closeDatabasePool(): Promise<void> {
  if (!pool) return;
  const currentPool = pool;
  pool = undefined;
  await currentPool.end();
}
