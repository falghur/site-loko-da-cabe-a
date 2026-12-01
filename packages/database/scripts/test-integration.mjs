import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { sql } from "drizzle-orm";
import { core, createPlatformDatabases } from "../dist/index.js";
import { connect, domains, host, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("A suíte exige o cluster de teste do Compose.");
await assert.rejects(lookup("postgres"), (error) => ["ENOTFOUND", "EAI_AGAIN"].includes(error.code));

const targets = domains.map(settings);
const ledgers = {
  core: ["001_identity.sql", "002_authentication.sql", "003_automotive_inventory_permissions.sql", "004_automotive_contacts_permissions.sql", "005_martial_arts_management_permissions.sql", "006_martial_arts_assigned_attendance.sql", "007_martial_arts_dashboard_permission.sql", "008_managed_panel_access.sql", "009_martial_arts_store_permissions.sql", "010_martial_arts_assessment_permissions.sql", "011_automotive_commercial_permissions.sql", "012_student_portal_auth.sql"],
  automotive: ["001_boundary.sql", "002_inventory.sql", "003_vehicle_photographs.sql", "004_local_cover_sources.sql", "005_vehicle_social_links.sql", "006_commercial_contacts.sql", "007_commercial_branding.sql", "008_branding_media.sql", "009_video_library.sql", "010_commercial_expansion.sql", "011_video_job_claims.sql", "012_arrival_lead_vehicle_links.sql", "013_arrival_lead_snapshot_integrity.sql", "014_video_gallery.sql"],
  "martial-arts": [
    "001_boundary.sql", "002_school_content.sql", "003_students_classes.sql", "004_enrollments_attendance.sql",
    "005_enrollment_status_history.sql", "006_progression_exams.sql", "007_finance.sql",
    "008_finance_reason_constraints.sql", "009_experimental_inquiries.sql", "010_public_media.sql",
    "011_profile_photographs.sql", "012_exam_progression_link.sql", "013_class_schedule_exceptions.sql", "014_family_discounts.sql", "015_family_group_fk_cleanup.sql", "016_school_whatsapp_message.sql",
    "017_store_catalog.sql", "018_store_orders.sql", "019_store_order_limits.sql", "020_store_counter_payment.sql", "021_store_guardian.sql",
    "022_store_sale_reversals.sql", "023_store_charge_kind.sql", "024_store_media.sql", "025_store_product_disciplines.sql", "026_school_social_links.sql",
    "027_finance_event_details.sql", "028_financial_plan_lifecycle.sql", "029_store_availability_inquiries.sql", "030_assessment_storage.sql",
    "031_charge_period_history.sql", "032_video_library.sql", "033_cross_promotion.sql", "034_video_job_claims.sql", "035_video_gallery.sql",
    "036_fixed_modalities.sql", "037_fixed_modality_generic_catalog.sql", "038_student_import_operations.sql", "039_student_registration.sql",
    "040_student_registration_retention.sql",
  ],
};
const configs = targets.map(({ database, runtime, env }) => ({
  host, database, user: runtime, password: required(`PLATFORM_${env}_RUNTIME_PASSWORD`), ssl: false,
}));

for (const [index, target] of targets.entries()) {
  const { user, password, database } = configs[index];
  await withClient(connect(database, user, password), async (client) => {
    await verifyTarget(client, database);
    const { rows: [role] } = await client.query(
      `SELECT NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolbypassrls
          AND NOT rolreplication AND NOT rolinherit AS restricted
        FROM pg_roles WHERE rolname = current_user`,
    );
    assert.equal(role.restricted, true);
    await assert.rejects(client.query("CREATE TABLE platform.forbidden (id integer)"), { code: "42501" });
    await assert.rejects(client.query("CREATE TABLE public.forbidden (id integer)"), { code: "42501" });
    await assert.rejects(client.query("CREATE SCHEMA forbidden"), { code: "42501" });
    await assert.rejects(client.query("SELECT * FROM platform_migrations.applied"), { code: "42501" });
  });

  for (const unrelated of ["postgres", target.database.replace(/_test$/, ""), ...targets.filter((other) => other !== target).map((other) => other.database)]) {
    const client = connect(unrelated, user, password);
    try {
      await assert.rejects(client.connect(), { code: "28000" });
    } finally {
      await client.end();
    }
  }
  const migratorPassword = required(`PLATFORM_${target.env}_MIGRATOR_PASSWORD`);
  await withClient(connect(database, target.migrator, migratorPassword), async (client) => {
    await verifyTarget(client, database);
    const { rows } = await client.query("SELECT name FROM platform_migrations.applied ORDER BY name");
    assert.deepEqual(rows.map(({ name }) => name), ledgers[target.name]);
    await assert.rejects(client.query("CREATE SCHEMA forbidden"), { code: "42501" });
  });
}

const [coreConfig, automotive, martialArts] = configs;
const connections = createPlatformDatabases({ core: coreConfig, automotive, martialArts });
try {
  await Promise.all(Object.values(connections).map(({ db }) => db.execute(sql`SELECT 1`)));
  const id = randomUUID();
  const user = { id, name: "Fixture isolada", email: `${id}@example.test`, passwordHash: "$argon2id$fixture" };
  const coreTarget = targets[0];
  const migrator = connect(coreTarget.database, coreTarget.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD"));
  await withClient(migrator, async (client) => {
    await verifyTarget(client, coreTarget.database);
    await client.query("INSERT INTO platform.users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)",
      [user.id, user.name, user.email, user.passwordHash]);
  });
  const tokenHash = id.replaceAll("-", "").repeat(2);
  const fixture = { userId: id, tokenHash, csrfTokenHash: tokenHash, expiresAt: new Date(Date.now() + 60_000) };
  const [inserted] = await connections.core.db.insert(core.sessions).values(fixture).returning({ userId: core.sessions.userId });
  assert.equal(inserted.userId, id);
  await assert.rejects(connections.core.db.update(core.users).set({ isActive: false }),
    (error) => error.cause?.code === "42501");
  await assert.rejects(
    connections.core.db.insert(core.sessions).values(fixture),
    (error) => error.cause?.code === "23505",
  );
  console.info("Drizzle, permissões, isolamento de rede e ledgers verificados nos três bancos de teste.");
} finally {
  await Promise.all(Object.values(connections).map(({ close }) => close()));
}
