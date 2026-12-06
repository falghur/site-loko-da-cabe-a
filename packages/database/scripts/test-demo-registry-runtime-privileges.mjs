import { randomUUID } from "node:crypto";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("Teste permitido somente nos bancos _test.");

const registryTables = ["demo_seed_runs", "demo_seed_records"];
const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"];

const normalOperations = {
  core: async (client) => {
    const keyHash = randomUUID().replaceAll("-", "");
    await client.query("INSERT INTO platform.login_limits(key_hash,attempts,opened_at) VALUES($1,1,now())", [keyHash]);
    await client.query("UPDATE platform.login_limits SET attempts=2 WHERE key_hash=$1", [keyHash]);
    await client.query("DELETE FROM platform.login_limits WHERE key_hash=$1", [keyHash]);
  },
  automotive: async (client) => {
    const organizationId = randomUUID();
    const contactHash = "a".repeat(64);
    await client.query("INSERT INTO platform.automotive_lead_limits(organization_id,contact_hash,window_started,attempts) VALUES($1,$2,now(),1)", [organizationId, contactHash]);
    await client.query("UPDATE platform.automotive_lead_limits SET attempts=2 WHERE organization_id=$1 AND contact_hash=$2", [organizationId, contactHash]);
    await client.query("DELETE FROM platform.automotive_lead_limits WHERE organization_id=$1 AND contact_hash=$2", [organizationId, contactHash]);
  },
  "martial-arts": async (client) => {
    const organizationId = randomUUID();
    const contactHash = "b".repeat(64);
    await client.query("INSERT INTO platform.experimental_inquiry_limits(organization_id,contact_hash,window_started,attempts) VALUES($1,$2,now(),1)", [organizationId, contactHash]);
    await client.query("UPDATE platform.experimental_inquiry_limits SET attempts=2 WHERE organization_id=$1 AND contact_hash=$2", [organizationId, contactHash]);
    await client.query("DELETE FROM platform.experimental_inquiry_limits WHERE organization_id=$1 AND contact_hash=$2", [organizationId, contactHash]);
  },
};

async function expectDenied(client, statement, label) {
  await client.query("BEGIN");
  let failure;
  try {
    await client.query(statement);
  } catch (error) {
    failure = error;
  }
  await client.query("ROLLBACK");
  if (failure?.code !== "42501") throw new Error(`Runtime não foi corretamente negado em ${label}.`);
}

for (const domain of domains) {
  const target = settings(domain);
  await withClient(connect(target.database, target.runtime, required(`PLATFORM_${domain.env}_RUNTIME_PASSWORD`)), async (client) => {
    await verifyTarget(client, target.database);
    const identity = await client.query("SELECT current_user AS role");
    if (identity.rows[0]?.role !== target.runtime) throw new Error("Papel runtime inesperado no teste.");

    for (const table of registryTables) {
      for (const privilege of privileges) {
        const { rows: [result] } = await client.query(
          "SELECT has_table_privilege(current_user,$1,$2) AS allowed",
          [`platform.${table}`, privilege],
        );
        if (result.allowed) throw new Error(`Privilégio runtime residual em ${domain.database}.${table}.`);
      }
      await expectDenied(client, `SELECT 1 FROM platform.${table} LIMIT 1`, `${domain.database}.${table}.SELECT`);
      const statements = table === "demo_seed_runs" ? [
        "INSERT INTO platform.demo_seed_runs(seed_name,organization_id,reference_date) VALUES('local-demo-data-v1',gen_random_uuid(),CURRENT_DATE) ON CONFLICT DO NOTHING",
        "UPDATE platform.demo_seed_runs SET reference_date=reference_date WHERE false",
        "DELETE FROM platform.demo_seed_runs WHERE false",
        "TRUNCATE platform.demo_seed_runs",
      ] : [
        "INSERT INTO platform.demo_seed_records DEFAULT VALUES",
        "UPDATE platform.demo_seed_records SET seed_name=seed_name WHERE false",
        "DELETE FROM platform.demo_seed_records WHERE false",
        "TRUNCATE platform.demo_seed_records",
      ];
      for (const [index, statement] of statements.entries()) {
        await expectDenied(client, statement, `${domain.database}.${table}.mutation-${index + 1}`);
      }
    }

    await client.query("BEGIN");
    try {
      await normalOperations[domain.name](client);
    } finally {
      await client.query("ROLLBACK");
    }
    console.info(`${domain.database}_test: registry SELECT/DML denied; ordinary application DML passed and rolled back.`);
  });
}

console.info("Runtime privilege regression passed for all three isolated test databases.");
