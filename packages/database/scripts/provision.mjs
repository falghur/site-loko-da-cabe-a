import { escapeIdentifier } from "pg";
import { createHmac, pbkdf2Sync, randomBytes, createHash } from "node:crypto";
import { connect, domains, isTest, legacyRuntimeCredentials, required, settings, verifyTarget, withClient } from "./config.mjs";

const adminUser = required("PLATFORM_DB_ADMIN_USER");
const adminPassword = required("PLATFORM_DB_ADMIN_PASSWORD");
let step = "conexão administrativa";

function admin(database) {
  return connect(database, adminUser, adminPassword);
}

function scram(password, salt = randomBytes(16), iterations = 4096) {
  // Provisioning credentials are printed nowhere and use an unambiguous ASCII format.
  if (!/^[A-Za-z0-9_-]{24,}$/.test(password)) throw new Error("Use senhas de banco com pelo menos 24 caracteres base64url.");
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest("base64");
  const serverKey = createHmac("sha256", salted).update("Server Key").digest("base64");
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey}:${serverKey}`;
}

async function provisionRole(client, name, password) {
  const { rows: [role] } = await client.query(
    `SELECT rolpassword, rolcanlogin, rolinherit, rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
        OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member = r.oid) AS privileged
     FROM pg_authid r WHERE rolname = $1`,
    [name],
  );
  if (role && (role.rolcanlogin !== Boolean(password) || role.rolinherit || role.privileged)) {
    throw new Error("Papel existente incompatível com a política de isolamento.");
  }
  if (role) {
    if (!password) return;
    const current = /^SCRAM-SHA-256\$(\d+):([A-Za-z0-9+/=]+)\$/.exec(role.rolpassword ?? "");
    const rounds = Number(current?.[1]);
    if (!current || !Number.isSafeInteger(rounds) || rounds < 4096 || rounds > 1_000_000 ||
        scram(password, Buffer.from(current[2], "base64"), rounds) !== role.rolpassword) {
      throw new Error("Credencial existente incompatível com a configuração. Nenhuma senha existente foi alterada.");
    }
    return;
  }
  const verifier = password ? scram(password) : null;
  await client.query(verifier
    ? `CREATE ROLE ${name} LOGIN NOINHERIT PASSWORD '${verifier}'`
    : `CREATE ROLE ${name} NOLOGIN NOINHERIT`);
}

async function provisionDatabase(maintenance, target, credentials) {
  const { database, owner, migrator, runtime } = target;
  step = `papéis de ${database}`;
  await provisionRole(maintenance, owner);
  await provisionRole(maintenance, migrator, credentials.migrator);
  await provisionRole(maintenance, runtime, credentials.runtime);

  step = `banco ${database}`;
  const { rows: [existing] } = await maintenance.query(
    "SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = $1",
    [database],
  );
  const legacy = target.name === "automotive" && existing?.owner === adminUser;
  if (existing && !legacy && existing.owner !== owner) throw new Error("Banco existente tem proprietário incompatível.");
  if (!existing) await maintenance.query(`CREATE DATABASE ${database} OWNER ${owner} TEMPLATE template0`);

  await withClient(admin(database), async (client) => {
    await verifyTarget(client, database);
    await client.query("BEGIN");
    try {
      const schemas = await client.query(
        "SELECT nspname, pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname IN ('platform', 'platform_migrations')",
      );
      if (schemas.rows.some((schema) => schema.owner !== migrator)) throw new Error("Schema reservado já pertence a outro papel.");
      if (!isTest && legacy && process.env.LEGACY_DATABASE_URL) {
        const url = new URL(process.env.LEGACY_DATABASE_URL);
        if (url.hostname === "postgres" && url.pathname === "/automotive" && url.username) {
          const legacyUser = decodeURIComponent(url.username);
          const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1 AND rolcanlogin", [legacyUser]);
          if (!rowCount) throw new Error("O papel configurado para o Automotive legado não existe no cluster.");
          await client.query(`GRANT CONNECT ON DATABASE ${database} TO ${escapeIdentifier(legacyUser)}`);
        }
      }
      await client.query(`
        REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
        GRANT CONNECT ON DATABASE ${database} TO ${runtime}, ${migrator};
        CREATE SCHEMA IF NOT EXISTS platform AUTHORIZATION ${migrator};
        CREATE SCHEMA IF NOT EXISTS platform_migrations AUTHORIZATION ${migrator};
        REVOKE ALL ON SCHEMA platform, platform_migrations FROM PUBLIC;
        REVOKE CREATE ON SCHEMA public FROM PUBLIC;
        GRANT USAGE ON SCHEMA platform TO ${runtime};
        ALTER DEFAULT PRIVILEGES FOR ROLE ${migrator} IN SCHEMA platform
          GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${runtime};
      `);
      const { rows: [demoRegistry] } = await client.query(
        "SELECT to_regclass('platform.demo_seed_records') AS records, to_regclass('platform.demo_seed_runs') AS runs",
      );
      if (demoRegistry.records && demoRegistry.runs) {
        await client.query(`REVOKE ALL PRIVILEGES ON TABLE platform.demo_seed_records, platform.demo_seed_runs FROM ${runtime}`);
      }
      if (target.name === "automotive") {
        const legacyRuntime = legacyRuntimeCredentials();
        await client.query(`GRANT CONNECT ON DATABASE ${database} TO ${legacyRuntime.user}`);
        await client.query(`GRANT USAGE ON SCHEMA public TO ${legacyRuntime.user}`);
        const grants = [
          ["admin_users", "SELECT, INSERT"],
          ["admin_sessions", "SELECT, INSERT, UPDATE"],
          ["admin_login_limits", "SELECT, INSERT, UPDATE, DELETE"],
        ];
        for (const [table, permissions] of grants) {
          const { rows: [relation] } = await client.query("SELECT to_regclass($1) AS name", [`public.${table}`]);
          if (relation.name) await client.query(`GRANT ${permissions} ON public.${table} TO ${legacyRuntime.user}`);
        }
      }
      if (isTest && legacy) {
        await client.query("CREATE SCHEMA IF NOT EXISTS platform_test_identity; COMMENT ON SCHEMA platform_test_identity IS 'Compose isolated test cluster'");
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  });
  console.info(`${database}: provisionado${legacy ? " com proprietário legado preservado" : ""}.`);
}

try {
  if (!isTest) {
    const legacyUrl = new URL(required("LEGACY_DATABASE_URL"));
    if (!["postgres:", "postgresql:"].includes(legacyUrl.protocol) ||
        legacyUrl.hostname !== "postgres" || !["", "5432"].includes(legacyUrl.port) ||
        legacyUrl.pathname !== "/automotive" || !legacyUrl.username) {
      throw new Error("A origem do Automotive legado é diferente da topologia local esperada. Verifique antes de provisionar.");
    }
  }
  const credentials = domains.map((domain) => ({
    migrator: required(`PLATFORM_${domain.env}_MIGRATOR_PASSWORD`),
    runtime: required(`PLATFORM_${domain.env}_RUNTIME_PASSWORD`),
  }));
  const legacyRuntime = legacyRuntimeCredentials();
  const passwords = [legacyRuntime.password, ...credentials.flatMap(({ migrator, runtime }) => [migrator, runtime])];
  if (new Set([adminPassword, ...passwords]).size !== passwords.length + 1) throw new Error("Use senhas independentes para todos os papéis.");
  await withClient(admin("postgres"), async (client) => {
    await verifyTarget(client, "postgres");
    await client.query("SET log_statement = 'none'; SET log_min_error_statement = 'panic'; SELECT pg_advisory_lock(265201)");
    await provisionRole(client, legacyRuntime.user, legacyRuntime.password);
    for (const [index, domain] of domains.entries()) {
      await provisionDatabase(client, settings(domain), credentials[index]);
    }
  });
} catch (error) {
  const safeDetail = error instanceof Error && !("code" in error) ? error.message : `SQLSTATE ${error?.code ?? "indisponível"}`;
  console.error(`Provisionamento interrompido em ${step}. ${safeDetail}`);
  process.exitCode = 1;
}
