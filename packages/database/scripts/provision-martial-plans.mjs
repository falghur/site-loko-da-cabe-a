import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";
import { provisionMembershipPlans } from "./membership-plans.mjs";

if (isTest) throw new Error("O provisionamento inicial é permitido somente na configuração local development.");
const organizationId = required("MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID");
const core = settings(domains[0]);
const school = settings(domains[2]);

const actorId = await withClient(
  connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")),
  async client => {
    await verifyTarget(client, core.database);
    const { rows: [actor] } = await client.query(
      `SELECT m.user_id AS id
         FROM platform.memberships m
         JOIN platform.users u ON u.id=m.user_id AND u.is_active
         JOIN platform.role_permissions rp ON rp.role_key=m.role_key
        WHERE m.organization_id=$1 AND m.is_active
          AND rp.permission_key='martial_arts.plans.manage'
        ORDER BY m.user_id LIMIT 1`,
      [organizationId],
    );
    if (!actor) throw new Error("A escola não possui um usuário ativo com permissão para gerenciar planos.");
    return actor.id;
  },
);

await withClient(
  connect(school.database, school.migrator, required("PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD")),
  async client => {
    await verifyTarget(client, school.database);
    await client.query("BEGIN");
    try {
      const plans = await provisionMembershipPlans(client, organizationId, actorId);
      await client.query("COMMIT");
      const created = plans.filter(plan => plan.action === "created").length;
      const preserved = plans.length - created;
      console.info(`Planos iniciais: ${created} criados; ${preserved} já existentes preservados.`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  },
);
