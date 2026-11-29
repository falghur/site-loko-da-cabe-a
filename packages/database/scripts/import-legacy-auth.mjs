import { connect, domains, isTest, legacyRuntimeCredentials, required, settings, verifyTarget, withClient } from "./config.mjs";

const args = process.argv.slice(2);
const [, source, destination, organizationId, mode] = args;
const core = settings(domains[0]);
const legacy = settings(domains[1]);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function importAccounts(client, rows, apply) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(265203)");
    const organization = await client.query("SELECT 1 FROM platform.organizations WHERE id = $1 AND kind = 'automotive' FOR SHARE", [organizationId]);
    if (!organization.rowCount) throw new Error("Organização Automotive não autorizada.");
    let existing = 0;
    for (const row of rows) {
      const values = [row.id, row.name, row.email, row.password_hash, row.is_active, row.created_at, row.updated_at, organizationId];
      const match = await client.query(`
        SELECT u.id = $1 AND u.name = $2 AND u.email = $3 AND u.password_hash = $4 AND u.is_active = $5
               AND u.created_at = $6 AND u.updated_at = $7
               AND EXISTS (SELECT 1 FROM platform.legacy_account_imports i WHERE i.user_id = u.id AND i.organization_id = $8)
               AND EXISTS (SELECT 1 FROM platform.memberships m WHERE m.user_id = u.id AND m.organization_id = $8
                           AND m.role_key = 'organization_admin' AND m.is_active) AS same
        FROM platform.users u WHERE u.id = $1 OR u.email = $3 FOR UPDATE`, values);
      if (match.rows.length) {
        if (match.rows.length !== 1 || match.rows[0].same !== true) throw new Error("Conflito com identidade existente.");
        existing++;
        continue;
      }
      if (!apply) continue;
      await client.query(`INSERT INTO platform.users (id, name, email, password_hash, is_active, created_at, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, values.slice(0, 7));
      await client.query("INSERT INTO platform.memberships (user_id, organization_id, role_key) VALUES ($1,$2,'organization_admin')", [row.id, organizationId]);
      await client.query("INSERT INTO platform.legacy_account_imports (user_id, organization_id) VALUES ($1,$2)", [row.id, organizationId]);
      const verified = await client.query(`SELECT 1 FROM platform.users
        WHERE id=$1 AND name=$2 AND email=$3 AND password_hash=$4 AND is_active=$5 AND created_at=$6 AND updated_at=$7`, values.slice(0, 7));
      if (!verified.rowCount) throw new Error("Reconciliação falhou.");
    }
    await client.query(apply ? "COMMIT" : "ROLLBACK");
    console.info(`Modo ${apply ? "aplicar" : "simular"}. Origem: ${rows.length}; existentes: ${existing}; ${apply ? "importados" : "previstos"}: ${rows.length - existing}.`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

try {
  if (args.length !== 5 || args[0] !== "--from-to" || source !== legacy.database || destination !== core.database ||
      !uuid.test(organizationId) || !["--dry-run", "--apply"].includes(mode)) {
    throw new Error("Use --from-to ORIGEM DESTINO UUID_AUTOMOTIVE --dry-run ou --apply.");
  }
  if (mode === "--apply" && !isTest && process.env.AUTH_IMPORT_APPROVED !== "1") {
    throw new Error("Importação em desenvolvimento exige autorização explícita após a simulação.");
  }
  const sourceRole = legacyRuntimeCredentials();
  await withClient(connect(source, sourceRole.user, sourceRole.password), async (reader) => {
    await verifyTarget(reader, source);
    await reader.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows } = await reader.query(`SELECT id, name, email, password_hash, is_active,
      created_at::text, updated_at::text FROM public.admin_users WHERE role = 'admin' ORDER BY id`);
    if (new Set(rows.map(({ email }) => email.trim().toLowerCase())).size !== rows.length ||
        new Set(rows.map(({ id }) => id)).size !== rows.length) throw new Error("Duplicidade na origem.");
    await withClient(connect(destination, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")), async (writer) => {
      await verifyTarget(writer, destination);
      await importAccounts(writer, rows, mode === "--apply");
    });
    await reader.query("COMMIT");
  });
} catch (error) {
  console.error("Importação interrompida.", error?.code ? `Código: ${error.code}.` : error?.message);
  process.exitCode = 1;
}
