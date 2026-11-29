import { Client } from "pg";

export const domains = [
  { name: "core", database: "platform_core", env: "CORE" },
  { name: "automotive", database: "automotive", env: "AUTOMOTIVE" },
  { name: "martial-arts", database: "martial_arts", env: "MARTIAL_ARTS" },
];

export function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configuração obrigatória ausente: ${name}.`);
  return value;
}

const cluster = required("PLATFORM_DB_CLUSTER");
if (cluster !== "development" && cluster !== "test") throw new Error("Cluster PostgreSQL inválido.");
export const isTest = cluster === "test";
export const host = isTest ? "postgres-test" : "postgres";

export function settings(domain) {
  const suffix = isTest ? "_test" : "";
  const prefix = `platform_${domain.name.replace("-", "_")}`;
  return {
    ...domain,
    database: `${domain.database}${suffix}`,
    owner: `${prefix}_owner${suffix}`,
    migrator: `${prefix}_migrator${suffix}`,
    runtime: `${prefix}_runtime${suffix}`,
  };
}

export function connect(database, user, password) {
  return new Client({ host, database, user, password, connectionTimeoutMillis: 3_000, ssl: false });
}

export async function verifyTarget(client, database) {
  const result = await client.query(
    "SELECT current_database() = $1 AND current_setting('platform.cluster_kind', true) = $2 AS valid",
    [database, cluster],
  );
  if (result.rows[0]?.valid !== true) throw new Error("Identidade do cluster PostgreSQL incompatível.");
}

export async function withClient(client, operation) {
  await client.connect();
  try {
    return await operation(client);
  } finally {
    await client.end();
  }
}

export function legacyRuntimeCredentials() {
  const key = isTest ? "TEST_LEGACY_RUNTIME_DATABASE_URL" : "LEGACY_RUNTIME_DATABASE_URL";
  const url = new URL(required(key));
  const suffix = isTest ? "_test" : "";
  const user = `platform_automotive_legacy_runtime${suffix}`;
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== host ||
      !["", "5432"].includes(url.port) || url.username !== user ||
      url.pathname !== `/automotive${suffix}` || url.search || url.hash) {
    throw new Error(`Destino ou papel inválido em ${key}.`);
  }
  return { user, password: decodeURIComponent(url.password) };
}
