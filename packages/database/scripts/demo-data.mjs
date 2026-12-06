import { lstat, mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  connect, domains, isTest, required, settings, verifyTarget, withClient,
} from "./config.mjs";
import {
  demoRegistryOrg, demoSeedName, deterministicId, ensureRun, registryCounts,
} from "./demo-data-common.mjs";
import { ensureDemoActor } from "./demo-data-core.mjs";
import { seedAutomotive } from "./demo-data-automotive.mjs";
import { seedMartialArts, seedMartialPortalAccounts } from "./demo-data-martial-arts.mjs";
import { cleanupDemoData, previewDemoCleanup } from "./demo-data-cleanup.mjs";

const targetOrganizations = {
  automotive: required("AUTOMOTIVE_PUBLIC_ORGANIZATION_ID"),
  martialArts: required("MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID"),
};
const credentialsPath = resolve(required("DEMO_DATA_CREDENTIALS_PATH"));
const mediaRoot = resolve(required("MEDIA_STORAGE_ROOT"));
const projectRoot = resolve(new URL("../../..", import.meta.url).pathname);
const credentialsDirectory = resolve(projectRoot, "infra/demo-data");
if (!credentialsPath.startsWith(credentialsDirectory + sep) || !credentialsPath.endsWith(".local.json")) {
  throw new Error("DEMO_DATA_CREDENTIALS_PATH precisa apontar para infra/demo-data/*.local.json.");
}

const [command, targetArg, ...flags] = process.argv.slice(2);
const domain = targetArg && !targetArg.startsWith("--") ? targetArg : "all";
const isPreviewCleanup = command === "cleanup" && domain === "preview";
const selectedDomain = isPreviewCleanup ? (flags.find(flag => !flag.startsWith("--")) ?? "all") : domain;
const confirmation = flags.find(flag => flag.startsWith("--confirm="))?.slice("--confirm=".length);
const validDomains = new Set(["all", "automotive", "martial-arts"]);
if (!new Set(["preview", "seed", "check", "cleanup", "self-test"]).has(command) || !validDomains.has(selectedDomain)) {
  throw new Error("Uso: demo-data <preview|seed|check|cleanup> [all|automotive|martial-arts] [--confirm=...].");
}
if (isTest && process.env.NODE_ENV === "production") throw new Error("Seed demo recusado em NODE_ENV=production.");

const targetDomainSettings = {
  core: settings(domains[0]),
  automotive: settings(domains[1]),
  martialArts: settings(domains[2]),
};

async function useDatabase(domainName, operation) {
  const target = targetDomainSettings[domainName];
  const password = required("PLATFORM_" + (domainName === "martialArts" ? "MARTIAL_ARTS" : domainName.toUpperCase()) + "_MIGRATOR_PASSWORD");
  return withClient(connect(target.database, target.migrator, password), async client => {
    await verifyTarget(client, target.database);
    const registry = await client.query("SELECT to_regclass('platform.demo_seed_runs') AS runs,to_regclass('platform.demo_seed_records') AS records");
    if (!registry.rows[0]?.runs || !registry.rows[0]?.records) throw new Error("Migrations demo-data pendentes em " + target.database + "; aplique as migrations antes.");
    return operation(client);
  });
}

async function inTransaction(client, lockKey, operation) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 918273))", [demoSeedName + ":" + lockKey]);
    const result = await operation();
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

async function loadCredentials() {
  try {
    const info = await lstat(credentialsPath);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("Arquivo local de credenciais não é um arquivo regular.");
    const parsed = JSON.parse(await readFile(credentialsPath, "utf8"));
    return parsed.accounts && typeof parsed.accounts === "object" ? parsed.accounts : {};
  } catch (error) {
    if (error?.code === "ENOENT") return {};
    throw error;
  }
}

async function writeCredentials(accounts) {
  await mkdir(dirname(credentialsPath), { recursive: true, mode: 0o700 });
  const current = await lstat(credentialsPath).catch(error => error?.code === "ENOENT" ? null : Promise.reject(error));
  if (current?.isSymbolicLink() || (current && !current.isFile())) throw new Error("Arquivo local de credenciais inválido.");
  const temp = credentialsPath + "." + randomUUID() + ".tmp";
  let handle;
  try {
    handle = await open(temp, "wx", 0o600);
    await handle.writeFile(JSON.stringify({ seed: demoSeedName, accounts }, null, 2) + "\n", { encoding: "utf8" });
    await handle.sync();
    await handle.close();
    await rename(temp, credentialsPath);
    const finalInfo = await lstat(credentialsPath);
    if (finalInfo.isSymbolicLink() || !finalInfo.isFile()) throw new Error("Arquivo de credenciais deixou de ser regular.");
  } catch (error) {
    await handle?.close().catch(() => {});
    await unlink(temp).catch(() => {});
    throw error;
  }
}

async function assertOrganizations(requiredNames = ["automotive", "martial-arts"]) {
  return useDatabase("core", async client => {
    const ids = requiredNames.map(name => name === "automotive" ? targetOrganizations.automotive : targetOrganizations.martialArts);
    const { rows } = await client.query("SELECT id FROM platform.organizations WHERE id=ANY($1::uuid[])", [ids]);
    const found = new Set(rows.map(row => row.id));
    for (let index = 0; index < ids.length; index++) if (!found.has(ids[index])) {
      throw new Error("Organização-alvo não existe no core local para " + requiredNames[index] + ".");
    }
  });
}

async function seed(target) {
  const needed = target === "all" ? ["automotive", "martial-arts"] : [target];
  await assertOrganizations(needed);
  const credentials = await loadCredentials();
  const actorId = await useDatabase("core", client => inTransaction(client, "core", async () => {
    await ensureRun(client);
    return ensureDemoActor(client);
  }));
  let martialResult;
  const results = {};
  if (needed.includes("automotive")) {
    results.automotive = await useDatabase("automotive", client => inTransaction(client, "automotive", async () => {
      const referenceDate = await ensureRun(client);
      return seedAutomotive(client, targetOrganizations.automotive, actorId, referenceDate, mediaRoot);
    }));
  }
  if (needed.includes("martial-arts")) {
    martialResult = await useDatabase("martialArts", client => inTransaction(client, "martial-arts", async () => {
      const referenceDate = await ensureRun(client);
      return seedMartialArts(client, targetOrganizations.martialArts, actorId, referenceDate, credentials);
    }));
    results.martialArts = { ...martialResult, portalTargets: undefined };
    await useDatabase("core", client => inTransaction(client, "portal", async () => {
      await ensureRun(client);
      await seedMartialPortalAccounts(client, targetOrganizations.martialArts, actorId,
        martialResult.portalTargets.students, martialResult.portalTargets.guardians, credentials);
      await writeCredentials(credentials);
    }));
  }
  console.info("Seed sintético local concluído. Nenhuma senha foi exibida.");
  console.info(JSON.stringify({ cluster: isTest ? "test" : "development", target, organizations: targetOrganizations, records: results }, null, 2));
  console.info("Referência de credenciais local: " + credentialsPath + " (" + Object.keys(credentials).filter(key => credentials[key]?.password).length + "/8 senhas disponíveis).");
}

async function preview(target) {
  const needed = target === "all" ? ["core", "automotive", "martialArts"] : target === "automotive" ? ["core", "automotive"] : ["core", "martialArts"];
  const current = {};
  for (const name of needed) current[name] = await useDatabase(name, registryCounts);
  await assertOrganizations(target === "all" ? ["automotive", "martial-arts"] : [target]);
  console.info(JSON.stringify({
    operation: "preview", cluster: isTest ? "test" : "development", seed: demoSeedName,
    organizations: targetOrganizations,
    expected: target === "automotive" ? { vehicles: 45, publishedVehicles: 40, leads: 40, appointments: 20, upcomingArrivals: 8, testimonials: 10 }
      : target === "martial-arts" ? { adults: 60, children: 30, guardians: 25, familyGroups: 15, instructors: 3, classes: 8, attendanceMonths: 6, financialMonths: 6, products: 25, sales: 20, reservations: 20, registrationRequests: 20, exams: 8, portalAccounts: 8 }
        : { automotive: "45 veículos, 40 leads, 20 visitas, 8 chegadas, 10 depoimentos não publicados", martialArts: "90 alunos, 25 responsáveis, 15 famílias, 8 turmas, 25 produtos, 40 pedidos, 20 solicitações, 8 exames e 8 contas de portal" },
    currentlyRegistered: current,
    confirmations: { seed: "--confirm=seed-local-demo-data", cleanup: "--confirm=delete-local-demo-data" },
  }, null, 2));
}

async function assertScalar(client, label, query, params, expected) {
  const { rows: [row] } = await client.query(query, params);
  const actual = Number(row.count);
  if (actual !== expected) throw new Error(label + ": esperado " + expected + ", encontrado " + actual + ".");
  return actual;
}

async function checkAutomotive(client, organizationId) {
  await assertScalar(client, "Veículos demo", "SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='vehicles'", [demoSeedName], 45);
  await assertScalar(client, "Veículos publicados demo", "SELECT count(*)::int AS count FROM platform.vehicles v JOIN platform.demo_seed_records r ON r.seed_name=$1 AND r.table_name='vehicles' AND r.record_id=v.id WHERE v.organization_id=$2 AND v.publication_status='published'", [demoSeedName, organizationId], 40);
  await assertScalar(client, "Leads demo", "SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='automotive_leads'", [demoSeedName], 40);
  await assertScalar(client, "Visitas demo", "SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='visit_appointments'", [demoSeedName], 20);
  await assertScalar(client, "Chegadas demo", "SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='upcoming_arrivals'", [demoSeedName], 8);
  await assertScalar(client, "Depoimentos demo não publicados", "SELECT count(*)::int AS count FROM platform.automotive_testimonials t JOIN platform.demo_seed_records r ON r.seed_name=$1 AND r.table_name='automotive_testimonials' AND r.record_id=t.id WHERE t.organization_id=$2 AND NOT t.published AND NOT t.publication_authorized", [demoSeedName, organizationId], 10);
  await assertScalar(client, "Variantes de placeholder", "SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='vehicle_photo_variants'", [demoSeedName], 120);
  await assertScalar(client, "Eventos de histórico demo", "SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='vehicle_events'", [demoSeedName], 85);
  await assertScalar(client, "Snapshots atuais inválidos no histórico demo", `SELECT count(*)::int AS count FROM platform.demo_seed_records r
    JOIN platform.vehicle_events e ON e.organization_id=r.organization_id AND e.id=r.record_id
    WHERE r.seed_name=$1 AND r.table_name='vehicle_events' AND r.organization_id=$2
      AND (NOT (e.new_state ?& ARRAY['status','publication','archived','revision'])
        OR e.new_state->>'status' NOT IN ('available','reserved','sold')
        OR e.new_state->>'publication' NOT IN ('draft','published','hidden')
        OR jsonb_typeof(e.new_state->'archived') <> 'boolean'
        OR jsonb_typeof(e.new_state->'revision') <> 'number')`, [demoSeedName, organizationId], 0);
  await assertScalar(client, "Snapshots anteriores inválidos no histórico demo", `SELECT count(*)::int AS count FROM platform.demo_seed_records r
    JOIN platform.vehicle_events e ON e.organization_id=r.organization_id AND e.id=r.record_id
    WHERE r.seed_name=$1 AND r.table_name='vehicle_events' AND r.organization_id=$2
      AND ((e.event_type='created' AND e.previous_state IS NOT NULL)
        OR (e.event_type='published' AND (e.previous_state IS NULL
          OR NOT (e.previous_state ?& ARRAY['status','publication','archived','revision'])
          OR e.previous_state->>'status' NOT IN ('available','reserved','sold')
          OR e.previous_state->>'publication' NOT IN ('draft','published','hidden')
          OR jsonb_typeof(e.previous_state->'archived') <> 'boolean'
          OR jsonb_typeof(e.previous_state->'revision') <> 'number'))
        OR e.event_type NOT IN ('created','published'))`, [demoSeedName, organizationId], 0);
  const { rows: statuses } = await client.query(
    `SELECT commercial_status,count(*)::int AS count FROM platform.vehicles v
      JOIN platform.demo_seed_records r ON r.seed_name=$1 AND r.table_name='vehicles' AND r.record_id=v.id
      WHERE v.organization_id=$2 AND v.publication_status='published' GROUP BY commercial_status`, [demoSeedName, organizationId]);
  const statusMap = Object.fromEntries(statuses.map(row => [row.commercial_status, row.count]));
  if (statusMap.available !== 25 || statusMap.reserved !== 5 || statusMap.sold !== 10) throw new Error("Distribuição comercial demo divergente.");
  return { vehicles: 45, published: 40, available: 25, reserved: 5, sold: 10, mediaVariants: 120, historyEvents: 85, leads: 40, appointments: 20, arrivals: 8, unpublishedTestimonials: 10 };
}

async function checkMartial(client, organizationId) {
  for (const [table, count] of Object.entries({ students: 90, guardians: 25, family_groups: 15, instructors: 3, classes: 8,
    graduation_exams: 8, store_products: 25, store_orders: 40, store_sales: 20, student_registration_requests: 20 })) {
    await assertScalar(client, "Registros demo em " + table, "SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name=$2", [demoSeedName, table], count);
  }
  const attendance = await client.query("SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='attendance'", [demoSeedName]);
  if (Number(attendance.rows[0].count) < 100) throw new Error("Histórico de frequência demo inferior a seis meses.");
  await assertScalar(client, "Alunos vinculados às modalidades oficiais", `SELECT count(DISTINCT s.id)::int AS count FROM platform.students s
    JOIN platform.demo_seed_records r ON r.seed_name=$1 AND r.table_name='students' AND r.record_id=s.id
    JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.id
    JOIN platform.fixed_modalities f ON f.organization_id=e.organization_id AND f.discipline_id=e.discipline_id
    WHERE s.organization_id=$2`, [demoSeedName, organizationId], 90);
  const financial = await client.query(
    `SELECT
       count(*) FILTER (WHERE p.paid > c.original_cents-c.discount_cents)::int AS overpaid,
       count(*) FILTER (WHERE h.charge_id IS NULL)::int AS missing_period_history,
       count(*) FILTER (WHERE c.kind='recurring' AND c.student_plan_id IS NULL)::int AS orphan_recurring
     FROM platform.charges c
     JOIN platform.demo_seed_records r ON r.seed_name=$1 AND r.table_name='charges' AND r.record_id=c.id
     LEFT JOIN platform.charge_period_history h ON h.organization_id=c.organization_id AND h.student_plan_id=c.student_plan_id AND h.period_start=c.period_start AND h.charge_id=c.id
     LEFT JOIN LATERAL (SELECT coalesce(sum(amount_cents),0)::bigint AS paid FROM platform.payments p WHERE p.organization_id=c.organization_id AND p.charge_id=c.id AND p.reversed_at IS NULL) p ON true
     WHERE c.organization_id=$2`, [demoSeedName, organizationId]);
  if (Number(financial.rows[0].overpaid) !== 0 || Number(financial.rows[0].missing_period_history) !== 0 || Number(financial.rows[0].orphan_recurring) !== 0) {
    throw new Error("Integridade de cobranças, pagamentos ou histórico de período divergente.");
  }
  const recurringPerPlan = await client.query(
    `SELECT count(*)::int AS count FROM (
       SELECT c.student_plan_id,c.period_start,count(*) AS rows FROM platform.charges c
       JOIN platform.demo_seed_records r ON r.seed_name=$1 AND r.table_name='charges' AND r.record_id=c.id
       WHERE c.organization_id=$2 AND c.kind='recurring' GROUP BY c.student_plan_id,c.period_start HAVING count(*)>1
     ) duplicate_periods`, [demoSeedName, organizationId]);
  if (Number(recurringPerPlan.rows[0].count) !== 0) throw new Error("Há cobrança recorrente duplicada para o mesmo plano e mês.");
  return { students: 90, adults: 60, children: 30, guardians: 25, classes: 8, exams: 8,
    attendanceRecords: Number((await client.query("SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='attendance'", [demoSeedName])).rows[0].count),
    financialCharges: Number((await client.query("SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='charges'", [demoSeedName])).rows[0].count),
    products: 25, sellables: 50, orders: 40, sales: 20, registrationRequests: 20, financialIntegrity: "OK" };
}

async function previewCleanup(target) {
  const result = await previewDemoCleanup({ target, openDatabase: useDatabase,
    organizations: { automotive: targetOrganizations.automotive, martialArts: targetOrganizations.martialArts }, mediaRoot });
  console.info(JSON.stringify({ operation: "cleanup preview", cluster: isTest ? "test" : "development", target, ...result }, null, 2));
}

async function cleanup(target) {
  const result = await cleanupDemoData({ target, openDatabase: useDatabase,
    organizations: { automotive: targetOrganizations.automotive, martialArts: targetOrganizations.martialArts }, mediaRoot, credentialsPath });
  console.info(JSON.stringify({ status: "cleaned", cluster: isTest ? "test" : "development", target, ...result }, null, 2));
}

async function selfTest() {
  if (!isTest) throw new Error("self-test é permitido somente nos bancos _test.");
  await seed("all");
  await seed("all");
  await check("all");
  const sessionFixtureId = deterministicId(demoSeedName, "cleanup-session-fixture", targetOrganizations.martialArts);
  await useDatabase("core", async client => {
    const { rows: [user] } = await client.query(
      "SELECT u.id FROM platform.users u JOIN platform.demo_seed_records r ON r.seed_name=$1 AND r.table_name='users' AND r.record_id=u.id WHERE u.username='demo.adult-paid'",
      [demoSeedName]);
    if (!user?.id) throw new Error("Conta demo ausente para validar dependência de sessão.");
    await client.query(
      `INSERT INTO platform.sessions (id,user_id,token_hash,csrf_token_hash,organization_id,expires_at,audience)
       VALUES ($1,$2,$3,$4,$5,now()+interval '8 hours','martial_portal') ON CONFLICT (id) DO NOTHING`,
      [sessionFixtureId, user.id,
        createHash("sha256").update(demoSeedName + ":cleanup-session-fixture:token").digest("hex"),
        createHash("sha256").update(demoSeedName + ":cleanup-session-fixture:csrf").digest("hex"),
        targetOrganizations.martialArts]);
  });
  const fixtureId = deterministicId(demoSeedName, "cleanup-refusal-fixture", targetOrganizations.automotive);
  const seedVehicle = await useDatabase("automotive", async client => {
    const { rows: [record] } = await client.query(
      "SELECT record_id FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='vehicles' AND record_id IS NOT NULL ORDER BY record_key LIMIT 1",
      [demoSeedName]);
    if (!record?.record_id) throw new Error("Veículo demo ausente para testar a recusa de dependência.");
    await client.query(
      `INSERT INTO platform.vehicle_events (id,organization_id,vehicle_id,actor_id,event_type,new_state,reason)
       VALUES ($1,$2,$3,$4,'updated',$5::jsonb,'DEMO TEST — dependência sem registro de propriedade')
       ON CONFLICT (id) DO NOTHING`,
      [fixtureId, targetOrganizations.automotive, record.record_id, deterministicId(demoSeedName, "core", "seed-actor"), JSON.stringify({ demoTest: true })]);
    return record.record_id;
  });
  let refusalObserved = false;
  try {
    await previewDemoCleanup({ target: "all", openDatabase: useDatabase,
      organizations: { automotive: targetOrganizations.automotive, martialArts: targetOrganizations.martialArts }, mediaRoot });
  } catch (error) {
    if (!String(error?.message).includes("dependências não demo")) throw error;
    refusalObserved = true;
  }
  if (!refusalObserved) throw new Error("A limpeza não recusou uma dependência não demo de teste.");
  await useDatabase("automotive", async client => {
    const { rowCount } = await client.query("DELETE FROM platform.vehicle_events WHERE id=$1 AND organization_id=$2 AND vehicle_id=$3", [fixtureId, targetOrganizations.automotive, seedVehicle]);
    if (rowCount !== 1) throw new Error("Fixture isolada de dependência não foi removida.");
  });
  const cleanupPreview = await previewDemoCleanup({ target: "all", openDatabase: useDatabase,
    organizations: { automotive: targetOrganizations.automotive, martialArts: targetOrganizations.martialArts }, mediaRoot });
  if (Number(cleanupPreview.counts.core.sessions ?? 0) < 1) throw new Error("Preview de limpeza não incluiu sessões das contas demo.");
  const cleanupResult = await cleanupDemoData({ target: "all", openDatabase: useDatabase,
    organizations: { automotive: targetOrganizations.automotive, martialArts: targetOrganizations.martialArts }, mediaRoot, credentialsPath });
  for (const name of ["core", "automotive", "martialArts"]) {
    await useDatabase(name, async client => {
      const { rows: [count] } = await client.query("SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1", [demoSeedName]);
      if (Number(count.count) !== 0) throw new Error("A limpeza isolada deixou registros demo no banco " + name + ".");
    });
  }
  await useDatabase("core", async client => {
    const { rows: [count] } = await client.query("SELECT count(*)::int AS count FROM platform.sessions WHERE id=$1", [sessionFixtureId]);
    if (Number(count.count) !== 0) throw new Error("A limpeza isolada deixou uma sessão de teste.");
  });
  console.info(JSON.stringify({ status: "OK", isolatedCluster: "_test", seedRuns: 2, cleanupRefusedForExternalDependency: refusalObserved,
    cleanupPreview: cleanupPreview.counts, cleanup: cleanupResult.removed, registryAfterCleanup: 0 }, null, 2));
}

async function check(target) {
  const result = {};
  if (target === "all" || target === "automotive") result.automotive = await useDatabase("automotive", client => checkAutomotive(client, targetOrganizations.automotive));
  if (target === "all" || target === "martial-arts") {
    result.martialArts = await useDatabase("martialArts", client => checkMartial(client, targetOrganizations.martialArts));
    const portal = await useDatabase("core", async client => {
      await assertScalar(client, "Contas demo no portal", "SELECT count(*)::int AS count FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name='portal_accounts' AND organization_id=$2", [demoSeedName, targetOrganizations.martialArts], 8);
      await assertScalar(client, "Convites ativados do portal", "SELECT count(*)::int AS count FROM platform.portal_invitations i JOIN platform.demo_seed_records r ON r.seed_name=$1 AND r.table_name='portal_invitations' AND r.record_id=i.id WHERE i.organization_id=$2 AND i.consumed_at IS NOT NULL", [demoSeedName, targetOrganizations.martialArts], 8);
      return { accounts: 8, activatedInvitations: 8 };
    });
    result.portal = portal;
  }
  console.info(JSON.stringify({ status: "OK", cluster: isTest ? "test" : "development", target, records: result }, null, 2));
}

if (command === "self-test") {
  await selfTest();
} else if (command === "seed") {
  if (confirmation !== "seed-local-demo-data") throw new Error("Seed não executado: use --confirm=seed-local-demo-data.");
  await seed(selectedDomain);
} else if (command === "preview") {
  await preview(selectedDomain);
} else if (command === "check") {
  await check(selectedDomain);
} else if (command === "cleanup") {
  if (isPreviewCleanup) {
    await previewCleanup(selectedDomain);
  } else {
    if (confirmation !== "delete-local-demo-data") throw new Error("Limpeza não executada: use --confirm=delete-local-demo-data.");
    await cleanup(selectedDomain);
  }
}
