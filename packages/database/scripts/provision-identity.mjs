import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { randomUUID } from "node:crypto";
import { readHidden } from "@platform/auth-security/terminal";
import { normalizeAdminEmail, isValidAdminEmail, validateAdminPassword } from "@platform/auth-security/admin-input";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, required, settings, verifyTarget, withClient } from "./config.mjs";

const [action, first, second, third] = process.argv.slice(2);
const core = settings(domains[0]);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const inventoryRoles = {
  reader: ["automotive.admin.access", "automotive.vehicles.read", "automotive.catalog.read"],
  manager: ["automotive.vehicles.create", "automotive.vehicles.update", "automotive.vehicles.publish",
    "automotive.vehicles.status.manage", "automotive.vehicles.archive", "automotive.catalog.manage",
    "automotive.videos.read", "automotive.videos.manage", "automotive.testimonials.read", "automotive.testimonials.manage",
    "automotive.arrivals.read", "automotive.arrivals.manage", "automotive.visits.read", "automotive.visits.manage"],
  supervisor: ["automotive.vehicles.status.correct"],
};
const inventoryRoleNames = Object.keys(inventoryRoles).map((name) => "automotive_inventory_" + name);
const automotiveOwnerPermissions = [...inventoryRoles.reader, ...inventoryRoles.manager, ...inventoryRoles.supervisor,
  "automotive.social_links.manage", "automotive.settings.read", "automotive.settings.manage",
  "automotive.leads.read", "automotive.leads.manage"];
const automotiveRoleNames = [...inventoryRoleNames, "automotive_owner"];
const schoolPermissions = [
  "martial_arts.settings.read", "martial_arts.settings.manage", "martial_arts.content.read", "martial_arts.content.manage",
  "martial_arts.disciplines.read", "martial_arts.disciplines.manage", "martial_arts.instructors.read", "martial_arts.instructors.manage",
  "martial_arts.students.read", "martial_arts.students.manage", "martial_arts.guardians.read", "martial_arts.guardians.manage",
  "martial_arts.classes.read", "martial_arts.classes.manage", "martial_arts.enrollments.read", "martial_arts.enrollments.manage",
  "martial_arts.attendance.read", "martial_arts.attendance.manage", "martial_arts.attendance.assigned.read", "martial_arts.attendance.assigned.manage",
  "martial_arts.graduation.read", "martial_arts.graduation.manage", "martial_arts.exams.read", "martial_arts.exams.manage",
  "martial_arts.plans.read", "martial_arts.plans.manage", "martial_arts.charges.read", "martial_arts.charges.manage",
  "martial_arts.payments.read", "martial_arts.payments.manage", "martial_arts.reports.read",
  "martial_arts.inquiries.read", "martial_arts.inquiries.manage", "martial_arts.dashboard.read", "martial_arts.portal.manage",
];
const schoolStorePermissions = [
  "martial_arts.store.products.read", "martial_arts.store.products.manage", "martial_arts.store.categories.manage",
  "martial_arts.store.inventory.read", "martial_arts.store.inventory.manage", "martial_arts.store.sales.read",
  "martial_arts.store.sales.manage", "martial_arts.store.orders.read", "martial_arts.store.orders.manage",
  "martial_arts.store.discounts.apply", "martial_arts.store.payments.record", "martial_arts.store.financial.correct",
  "martial_arts.store.reports.cost", "martial_arts.store.settings.manage",
];
const schoolRoles = {
  owner: [...schoolPermissions, ...schoolStorePermissions],
  staff: ["martial_arts.settings.read", "martial_arts.settings.manage", "martial_arts.content.read", "martial_arts.content.manage",
    "martial_arts.disciplines.read", "martial_arts.disciplines.manage", "martial_arts.instructors.read", "martial_arts.instructors.manage",
    "martial_arts.students.read", "martial_arts.students.manage", "martial_arts.guardians.read", "martial_arts.guardians.manage",
    "martial_arts.classes.read", "martial_arts.classes.manage", "martial_arts.enrollments.read", "martial_arts.enrollments.manage",
    "martial_arts.attendance.read", "martial_arts.attendance.manage", "martial_arts.graduation.read", "martial_arts.graduation.manage",
    "martial_arts.exams.read", "martial_arts.exams.manage", "martial_arts.inquiries.read", "martial_arts.inquiries.manage", "martial_arts.dashboard.read"],
  instructor: ["martial_arts.attendance.assigned.read", "martial_arts.attendance.assigned.manage"],
  finance: ["martial_arts.students.read", "martial_arts.plans.read", "martial_arts.plans.manage", "martial_arts.charges.read",
    "martial_arts.charges.manage", "martial_arts.payments.read", "martial_arts.payments.manage", "martial_arts.reports.read", "martial_arts.dashboard.read"],
};
const schoolRoleNames = Object.keys(schoolRoles).map((name) => "martial_arts_" + name);
const assignablePermissions = new Set([
  "automotive.settings.read", "automotive.settings.manage", "automotive.leads.read", "automotive.leads.manage", ...schoolPermissions,
  "martial_arts.students.sensitive.read", "martial_arts.students.sensitive.manage",
  "automotive.videos.read", "automotive.videos.manage", "automotive.testimonials.read", "automotive.testimonials.manage",
  "automotive.arrivals.read", "automotive.arrivals.manage", "automotive.visits.read", "automotive.visits.manage",
  "martial_arts.store.products.read",
  "martial_arts.store.products.manage",
  "martial_arts.store.categories.manage",
  "martial_arts.store.inventory.read",
  "martial_arts.store.inventory.manage",
  "martial_arts.store.sales.read",
  "martial_arts.store.sales.manage",
  "martial_arts.store.orders.read",
  "martial_arts.store.orders.manage",
  "martial_arts.store.discounts.apply",
  "martial_arts.store.payments.record",
  "martial_arts.store.financial.correct",
  "martial_arts.store.reports.cost",
  "martial_arts.store.settings.manage",
]);
let prompts;
try {
  if (!stdin.isTTY) throw new Error("Use um terminal interativo.");
  prompts = createInterface({ input: stdin, output: stdout });
  const client = connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD"));
  if (action === "organization" && uuid.test(first) && ["automotive", "martial_arts"].includes(second) && !third) {
    const name = (await prompts.question("Nome da organização: ")).trim();
    if (!name || name.length > 120) throw new Error("Nome inválido.");
    await withClient(client, async (connection) => {
      await verifyTarget(connection, core.database);
      await connection.query("INSERT INTO platform.organizations (id, name, kind) VALUES ($1,$2,$3)", [first, name, second]);
    });
    console.info("Organização criada.");
  } else if (action === "automotive-role" && first === "owner" && !second) {
    const role = "automotive_owner";
    await withClient(client, async (connection) => {
      await verifyTarget(connection, core.database);
      await connection.query("BEGIN");
      try {
        await connection.query("INSERT INTO platform.roles (key) VALUES ($1) ON CONFLICT DO NOTHING", [role]);
        const { rows: missing } = await connection.query(`
          SELECT expected.key FROM unnest($1::text[]) AS expected(key)
          LEFT JOIN platform.permissions p ON p.key=expected.key WHERE p.key IS NULL
        `, [automotiveOwnerPermissions]);
        if (missing.length) throw new Error("Permissões do template ainda não existem. Aplique as migrations correspondentes primeiro.");
        const { rows: unexpected } = await connection.query(`
          SELECT permission_key AS key FROM platform.role_permissions
          WHERE role_key=$1 AND NOT (permission_key=ANY($2::text[]))
        `, [role, automotiveOwnerPermissions]);
        if (unexpected.length) throw new Error("O papel automotive_owner já contém permissões fora do template; nenhuma alteração foi aplicada.");
        await connection.query(`INSERT INTO platform.role_permissions (role_key,permission_key)
          SELECT $1, expected.key FROM unnest($2::text[]) AS expected(key) ON CONFLICT DO NOTHING`, [role, automotiveOwnerPermissions]);
        await connection.query("COMMIT");
      } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
      }
    });
    console.info("Papel administrativo Automotive pronto para provisionamento explícito.");
  } else if (action === "inventory-role" && Object.hasOwn(inventoryRoles, first) && !second) {
    const role = "automotive_inventory_" + first;
    const permissions = [...inventoryRoles.reader,
      ...(first === "reader" ? [] : inventoryRoles.manager),
      ...(first === "supervisor" ? inventoryRoles.supervisor : [])];
    await withClient(client, async (connection) => {
      await verifyTarget(connection, core.database);
      await connection.query("BEGIN");
      try {
        await connection.query("INSERT INTO platform.roles (key) VALUES ($1) ON CONFLICT DO NOTHING", [role]);
        const { rows: missing } = await connection.query(`
          SELECT expected.key FROM unnest($1::text[]) AS expected(key)
          LEFT JOIN platform.permissions p ON p.key=expected.key WHERE p.key IS NULL
        `, [permissions]);
        if (missing.length) throw new Error("Permissões do template ainda não existem. Aplique as migrations correspondentes primeiro.");
        await connection.query(`INSERT INTO platform.role_permissions (role_key,permission_key)
          SELECT $1, expected.key FROM unnest($2::text[]) AS expected(key) ON CONFLICT DO NOTHING`, [role, permissions]);
        await connection.query("COMMIT");
      } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
      }
    });
    console.info("Papel de estoque pronto para provisionamento explícito.");
  } else if (action === "school-role" && Object.hasOwn(schoolRoles, first) && !second) {
    const role = "martial_arts_" + first;
    const permissions = schoolRoles[first];
    await withClient(client, async (connection) => {
      await verifyTarget(connection, core.database);
      await connection.query("BEGIN");
      try {
        await connection.query("INSERT INTO platform.roles (key) VALUES ($1) ON CONFLICT DO NOTHING", [role]);
        const { rows: missing } = await connection.query(`
          SELECT expected.key FROM unnest($1::text[]) AS expected(key)
          LEFT JOIN platform.permissions p ON p.key=expected.key WHERE p.key IS NULL
        `, [permissions]);
        if (missing.length) throw new Error("Permissões do template ainda não existem. Aplique as migrations correspondentes primeiro.");
        await connection.query(`INSERT INTO platform.role_permissions (role_key,permission_key)
          SELECT $1, expected.key FROM unnest($2::text[]) AS expected(key) ON CONFLICT DO NOTHING`, [role, permissions]);
        await connection.query("COMMIT");
      } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
      }
    });
    console.info("Papel Martial Arts verificado para atribuição explícita.");
  } else if (action === "role-permission" && /^[a-z][a-z0-9_-]{2,63}$/.test(first) && assignablePermissions.has(second) && !third) {
    await withClient(client, async (connection) => {
      await verifyTarget(connection, core.database);
      const { rowCount } = await connection.query(`INSERT INTO platform.role_permissions (role_key,permission_key)
        SELECT r.key,p.key FROM platform.roles r CROSS JOIN platform.permissions p
        WHERE r.key=$1 AND p.key=$2 ON CONFLICT DO NOTHING`, [first, second]);
      if (!rowCount) {
        const { rowCount: exists } = await connection.query(`SELECT 1 FROM platform.role_permissions WHERE role_key=$1 AND permission_key=$2`, [first, second]);
        if (!exists) throw new Error("Papel ou permissão inexistente. Nenhuma alteração foi aplicada.");
      }
    });
    console.info("Permissão atribuída explicitamente ao papel solicitado.");
  } else if (action === "link-user" && uuid.test(first) && [...automotiveRoleNames, ...schoolRoleNames].includes(second) && !third) {
    const email = normalizeAdminEmail(await prompts.question("E-mail da conta existente: "));
    if (!isValidAdminEmail(email)) throw new Error("E-mail inválido.");
    const kind = schoolRoleNames.includes(second) ? "martial_arts" : "automotive";
    await withClient(client, async (connection) => {
      await verifyTarget(connection, core.database);
      const { rowCount } = await connection.query(`
        INSERT INTO platform.memberships (user_id, organization_id, role_key)
        SELECT u.id, o.id, r.key FROM platform.users u
        JOIN platform.organizations o ON o.id=$1 AND o.kind=$4
        JOIN platform.roles r ON r.key=$3
        WHERE u.email=$2 AND u.is_active
        ON CONFLICT (user_id, organization_id) DO NOTHING
      `, [first, email, second, kind]);
      if (!rowCount) throw new Error("Conta, organização ou papel indisponível, ou vínculo já existente.");
    });
    console.info("Vínculo criado.");
  } else if (action === "user" && uuid.test(first) && ["organization_admin", "member", ...automotiveRoleNames, ...schoolRoleNames].includes(second) &&
      (third === undefined || third === "--platform-admin")) {
    const name = (await prompts.question("Nome: ")).trim();
    const email = normalizeAdminEmail(await prompts.question("E-mail: "));
    prompts.close();
    if (!name || name.length > 120 || !isValidAdminEmail(email)) throw new Error("Nome ou e-mail inválido.");
    const password = await readHidden("Senha: ");
    const validation = validateAdminPassword(password);
    if (validation) throw new Error(validation);
    const confirmation = await readHidden("Confirme a senha: ");
    if (password !== confirmation) throw new Error("As senhas não coincidem.");
    const hash = await hashAdminPassword(password);
    const id = randomUUID();
    await withClient(client, async (connection) => {
      await verifyTarget(connection, core.database);
      await connection.query("BEGIN");
      try {
        if (automotiveRoleNames.includes(second)) {
          const { rowCount } = await connection.query("SELECT 1 FROM platform.organizations WHERE id=$1 AND kind='automotive'", [first]);
          if (!rowCount || third) throw new Error("Papéis de estoque exigem uma organização Automotive.");
        }
        if (schoolRoleNames.includes(second)) {
          const { rowCount } = await connection.query("SELECT 1 FROM platform.organizations WHERE id=$1 AND kind='martial_arts'", [first]);
          if (!rowCount || third) throw new Error("Papéis Martial Arts exigem uma organização da escola e não permitem platform admin.");
        }
        await connection.query("INSERT INTO platform.users (id, name, email, password_hash) VALUES ($1,$2,$3,$4)", [id, name, email, hash]);
        await connection.query("INSERT INTO platform.memberships (user_id, organization_id, role_key) VALUES ($1,$2,$3)", [id, first, second]);
        if (third === "--platform-admin") await connection.query("INSERT INTO platform.platform_administrators (user_id) VALUES ($1)", [id]);
        await connection.query("COMMIT");
      } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
      }
    });
    console.info("Conta criada com o papel solicitado.");
  } else {
    throw new Error("Use organization UUID automotive|martial_arts, automotive-role owner, inventory-role reader|manager|supervisor, school-role owner|staff|instructor|finance, role-permission PAPEL PERMISSÃO_AUTOMOTIVE_OU_MARTIAL_ARTS, link-user UUID PAPEL ou user UUID PAPEL [--platform-admin].");
  }
} catch (error) {
  console.error("Operação interrompida.", error?.code ? `Código: ${error.code}.` : error?.message);
  process.exitCode = 1;
} finally {
  prompts?.close();
}
