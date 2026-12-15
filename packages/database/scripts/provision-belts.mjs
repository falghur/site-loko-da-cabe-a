import { connect, domains, required, settings, verifyTarget, withClient } from "./config.mjs";
import { provisionBelts } from "./official-belts.mjs";

const organizationId = required("MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID");
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId ?? "")) {
  throw new Error("Uso: pnpm --filter @platform/database provision:belts");
}

const target = settings(domains.find(({ name }) => name === "martial-arts"));
await withClient(connect(target.database, target.migrator, required(`PLATFORM_${target.env}_MIGRATOR_PASSWORD`)), async (client) => {
  await verifyTarget(client, target.database);
  await client.query("BEGIN");
  try {
    const { rows: [organization] } = await client.query(
      "SELECT organization_id FROM platform.school_settings WHERE organization_id = $1",
      [organizationId],
    );
    if (!organization) throw new Error("A organização não possui configuração escolar; confira o identificador.");
    const report = await provisionBelts(client, organizationId);
    await client.query("COMMIT");
    console.info(report);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
});
