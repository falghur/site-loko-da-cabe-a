import pg from "pg";

const { Pool } = pg;

export function getDatabaseUrl({ testOnly = false } = {}) {
  const key = testOnly ? "TEST_DATABASE_URL" : "DATABASE_URL";
  const value = process.env[key]?.trim();
  if (!value) throw new Error(`${key} não configurada.`);

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${key} inválida.`);
  }
  if (!["postgres:", "postgresql:"].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error(`${key} inválida.`);
  }

  if (testOnly) {
    const databaseName = decodeURIComponent(parsed.pathname.slice(1));
    if (!databaseName.endsWith("_test")) {
      throw new Error("O banco isolado de testes precisa terminar com _test.");
    }
    if (process.env.DATABASE_URL && process.env.DATABASE_URL === value) {
      throw new Error("TEST_DATABASE_URL não pode ser o banco de aplicação.");
    }
  }

  return value;
}

export function createDatabasePool(connectionString = getDatabaseUrl()) {
  const sslMode = process.env.DATABASE_SSL?.trim() || (process.env.NODE_ENV === "production" ? "require" : "disable");
  if (!["require", "disable"].includes(sslMode)) throw new Error("DATABASE_SSL deve ser require ou disable.");
  if (process.env.NODE_ENV === "production" && sslMode !== "require") {
    throw new Error("DATABASE_SSL=require é obrigatório em produção.");
  }

  return new Pool({
    connectionString,
    ssl: sslMode === "require" ? { rejectUnauthorized: true } : false,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    application_name: "prime-motors-admin-cli",
  });
}
