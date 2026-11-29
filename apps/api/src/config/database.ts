import type { DatabaseConfig } from "@platform/database";

function connection(domain: string, database: string): DatabaseConfig {
  const variable = `PLATFORM_${domain.toUpperCase()}_RUNTIME_PASSWORD`;
  const password = process.env[variable];
  if (!password || !/^[A-Za-z0-9_-]{24,}$/.test(password)) {
    throw new Error(`Configuração PostgreSQL ausente ou inválida: ${variable}.`);
  }
  const test = process.env.NODE_ENV === "test" && process.env.PLATFORM_DB_CLUSTER === "test";
  return {
    host: test ? "postgres-test" : "postgres",
    port: 5432,
    database: test ? `${database}_test` : database,
    user: `platform_${domain}_runtime${test ? "_test" : ""}`,
    password,
    ssl: false,
  };
}

export function databaseConfig() {
  if (process.env.NODE_ENV === "production") throw new Error("Configuração PostgreSQL de produção ainda não implementada.");
  return {
    core: connection("core", "platform_core"),
    automotive: connection("automotive", "automotive"),
    martialArts: connection("martial_arts", "martial_arts"),
  };
}
