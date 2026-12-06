import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";
import { ensureDemoActor } from "./demo-data-core.mjs";
import { demoSeedName, ensureRun } from "./demo-data-common.mjs";
import { provisionFixedModalities } from "./fixed-modalities.mjs";
import { provisionMembershipPlans } from "./membership-plans.mjs";

if (!isTest || process.env.NODE_ENV === "production") throw new Error("Fixtures do demo só podem ser preparadas no cluster _test.");
const automotiveId = required("AUTOMOTIVE_PUBLIC_ORGANIZATION_ID");
const martialArtsId = required("MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID");
const core = settings(domains[0]);
const martial = settings(domains[2]);

const actorId = await withClient(connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")), async client => {
  await verifyTarget(client, core.database);
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,918273))", [demoSeedName + ":test-fixtures-core"]);
    await ensureRun(client);
    const actor = await ensureDemoActor(client);
    for (const [id, name, kind] of [
      [automotiveId, "DEMO TEST — Automotive", "automotive"],
      [martialArtsId, "DEMO TEST — Martial Arts", "martial_arts"],
    ]) {
      await client.query("INSERT INTO platform.organizations (id,name,kind) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING", [id, name, kind]);
      const { rows: [existing] } = await client.query("SELECT name,kind FROM platform.organizations WHERE id=$1", [id]);
      if (existing?.name !== name || (existing.kind && existing.kind !== kind)) {
        throw new Error("Organização de fixture já existe com outra identidade; nenhum dado foi substituído.");
      }
      if (!existing.kind) {
        await client.query("UPDATE platform.organizations SET kind=$3 WHERE id=$1 AND name=$2 AND kind IS NULL", [id, name, kind]);
      }
    }
    await client.query("COMMIT");
    return actor;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
});

await withClient(connect(martial.database, martial.migrator, required("PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD")), async client => {
  await verifyTarget(client, martial.database);
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,918273))", [demoSeedName + ":test-fixtures-martial"]);
    await client.query(
      `INSERT INTO platform.school_settings (organization_id,name,updated_by)
       VALUES ($1,'DEMO TEST — Escola de Artes Marciais',$2) ON CONFLICT (organization_id) DO NOTHING`,
      [martialArtsId, actorId]);
    const { rows: [school] } = await client.query("SELECT name FROM platform.school_settings WHERE organization_id=$1", [martialArtsId]);
    if (school?.name !== "DEMO TEST — Escola de Artes Marciais") throw new Error("Fixture escolar encontrada com outro conteúdo; nenhum dado foi substituído.");
    await provisionFixedModalities(client, martialArtsId);
    await provisionMembershipPlans(client, martialArtsId, actorId);
    await client.query("COMMIT");
    console.info("Fixtures criadas somente em platform_core_test e martial_arts_test.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
});
