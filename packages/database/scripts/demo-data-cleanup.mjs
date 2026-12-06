import { lstat, readFile, unlink } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import {
  demoRegistryOrg, demoSeedName, deterministicId, identifier, primaryKeyColumns, registryCounts,
} from "./demo-data-common.mjs";

function normalize(value) {
  if (Array.isArray(value)) return "[" + value.map(normalize).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + normalize(value[key])).join(",") + "}";
  return JSON.stringify(value);
}

function registryIdentity(table, pk) {
  return table + "|" + normalize(pk);
}

function summarizeDependencies(issues) {
  const counts = new Map();
  for (const issue of issues) {
    const key = [issue.table, issue.constraint ?? "cross-database", issue.parent ?? ""].join("|");
    const current = counts.get(key) ?? { table: issue.table, constraint: issue.constraint ?? "cross-database",
      parent: issue.parent ?? null, count: 0 };
    current.count++;
    counts.set(key, current);
  }
  return [...counts.values()].sort((a, b) => a.table.localeCompare(b.table) || a.constraint.localeCompare(b.constraint));
}

async function allRegistry(client) {
  const { rows } = await client.query(
    "SELECT organization_id,table_name,record_key,record_id FROM platform.demo_seed_records WHERE seed_name=$1 ORDER BY table_name,record_key",
    [demoSeedName]);
  return rows;
}

function selectedCoreRows(rows, mode, martialOrg, actorId, actorCanBeRemoved) {
  return rows.filter(row => {
    if (mode === "all") return true;
    if (mode === "martial-arts" && row.organization_id === martialOrg) return true;
    return row.table_name === "users" && row.record_key.lookup?.id === actorId && actorCanBeRemoved;
  });
}

async function portalSessions(client, rows, martialOrg) {
  const userIds = rows.filter(row => row.table_name === "users" && row.organization_id === martialOrg)
    .map(row => row.record_key.pk.id).filter(Boolean);
  if (!userIds.length) return [];
  const { rows: sessions } = await client.query(
    `SELECT id FROM platform.sessions
      WHERE organization_id=$1 AND audience='martial_portal' AND user_id=ANY($2::uuid[])
      ORDER BY id`, [martialOrg, userIds]);
  const alreadySelected = new Set(rows.filter(row => row.table_name === "sessions").map(row => row.record_key.pk.id));
  return sessions.filter(session => !alreadySelected.has(session.id)).map(session => ({
    organization_id: martialOrg,
    table_name: "sessions",
    record_id: session.id,
    record_key: { lookup: { id: session.id }, pk: { id: session.id } },
    derived: true,
  }));
}

async function foreignKeys(client) {
  const { rows } = await client.query(
    `SELECT child.relname AS child_table,parent.relname AS parent_table,
            constraint_info.conname AS constraint_name,
            array_to_json(array_agg(child_attribute.attname ORDER BY key_pair.position)) AS child_columns,
            array_to_json(array_agg(parent_attribute.attname ORDER BY key_pair.position)) AS parent_columns
       FROM pg_constraint constraint_info
       JOIN pg_class child ON child.oid=constraint_info.conrelid
       JOIN pg_namespace child_schema ON child_schema.oid=child.relnamespace
       JOIN pg_class parent ON parent.oid=constraint_info.confrelid
       JOIN pg_namespace parent_schema ON parent_schema.oid=parent.relnamespace
       JOIN LATERAL unnest(constraint_info.conkey,constraint_info.confkey) WITH ORDINALITY
         AS key_pair(child_attnum,parent_attnum,position) ON true
       JOIN pg_attribute child_attribute ON child_attribute.attrelid=child.oid AND child_attribute.attnum=key_pair.child_attnum
       JOIN pg_attribute parent_attribute ON parent_attribute.attrelid=parent.oid AND parent_attribute.attnum=key_pair.parent_attnum
      WHERE constraint_info.contype='f' AND child_schema.nspname='platform' AND parent_schema.nspname='platform'
      GROUP BY child.relname,parent.relname,constraint_info.conname`);
  return rows;
}

function jsonObjectSql(alias, columns) {
  return "jsonb_build_object(" + columns.map(column => "'" + column + "'," + alias + "." + identifier(column)).join(",") + ")";
}

async function unsafeDependencies(client, selectedRows) {
  const selectedByTable = new Map();
  for (const row of selectedRows) {
    const list = selectedByTable.get(row.table_name) ?? [];
    list.push(row);
    selectedByTable.set(row.table_name, list);
  }
  const selectedIdentity = new Set();
  for (const [table, rows] of selectedByTable) {
    for (const row of rows) selectedIdentity.add(registryIdentity(table, row.record_key.pk));
  }
  const dependencies = [];
  for (const fk of await foreignKeys(client)) {
    const parents = selectedByTable.get(fk.parent_table);
    if (!parents?.length) continue;
    const childPkColumns = await primaryKeyColumns(client, fk.child_table);
    const parentPkColumns = await primaryKeyColumns(client, fk.parent_table);
    const parentKeys = parents.map(row => row.record_key.pk);
    const join = fk.child_columns.map((column, index) => "c." + identifier(column) + "=p." + identifier(fk.parent_columns[index])).join(" AND ");
    const childKey = jsonObjectSql("c", childPkColumns);
    const parentKey = jsonObjectSql("p", parentPkColumns);
    const sql = "SELECT " + childKey + " AS child_pk," + parentKey + " AS parent_pk FROM platform." + identifier(fk.child_table) + " c " +
      "JOIN platform." + identifier(fk.parent_table) + " p ON " + join +
      "JOIN jsonb_array_elements($1::jsonb) selected_parent(pk) ON selected_parent.pk=" + parentKey;
    const { rows } = await client.query(sql, [JSON.stringify(parentKeys)]);
    for (const row of rows) {
      if (!selectedIdentity.has(registryIdentity(fk.child_table, row.child_pk))) {
        dependencies.push({ table: fk.child_table, constraint: fk.constraint_name, parent: fk.parent_table, key: row.child_pk });
      }
    }
  }
  return dependencies;
}

async function verifyOwnedRowsExist(client, rows) {
  for (const row of rows) {
    const pk = row.record_key.pk;
    const params = [];
    const where = Object.entries(pk).map(([column, value]) => {
      params.push(value);
      return identifier(column) + " IS NOT DISTINCT FROM $" + params.length;
    }).join(" AND ");
    const found = await client.query("SELECT 1 FROM platform." + identifier(row.table_name) + " WHERE " + where + " LIMIT 2", params);
    if (found.rows.length !== 1) throw new Error("Registro de propriedade ausente ou ambíguo: " + row.table_name + ".");
  }
}

async function martialCrossDatabaseDependencies(coreRows, martialRows, coreClient, martialOrganizationId) {
  const studentIds = martialRows.filter(row => row.table_name === "students").map(row => row.record_key.pk.id).filter(Boolean);
  const guardianIds = martialRows.filter(row => row.table_name === "guardians").map(row => row.record_key.pk.id).filter(Boolean);
  if (!studentIds.length && !guardianIds.length) return [];
  const selected = new Set(coreRows.map(row => registryIdentity(row.table_name, row.record_key.pk)));
  const issues = [];
  for (const table of ["portal_access", "portal_invitation_access"]) {
    const pkColumns = await primaryKeyColumns(coreClient, table);
    const { rows } = await coreClient.query(
      "SELECT " + jsonObjectSql("p", pkColumns) + " AS pk FROM platform." + identifier(table) + " p WHERE p.organization_id=$1 AND ((p.student_id=ANY($2::uuid[])) OR (p.guardian_id=ANY($3::uuid[])))",
      [martialOrganizationId, studentIds, guardianIds]);
    for (const row of rows) if (!selected.has(registryIdentity(table, row.pk))) {
      issues.push({ table, key: row.pk });
    }
  }
  return issues;
}

async function mediaObjects(client, automotiveRows, mediaRoot) {
  const selectedRows = automotiveRows.filter(row => row.table_name === "vehicle_photo_variants");
  const selected = new Set();
  const objects = [];
  for (const row of selectedRows) {
    const pk = row.record_key.pk;
    const found = await client.query(
      "SELECT storage_key,byte_size FROM platform.vehicle_photo_variants WHERE organization_id=$1 AND vehicle_id=$2 AND photograph_id=$3 AND variant=$4",
      [pk.organization_id, pk.vehicle_id, pk.photograph_id, pk.variant]);
    if (found.rows.length !== 1) throw new Error("Placeholder demo sem metadados confiáveis; limpeza interrompida.");
    const key = found.rows[0].storage_key;
    if (typeof key !== "string" || !/^[a-f0-9]{32}-(main|medium|thumb)\.webp$/.test(key)) throw new Error("Chave de placeholder demo inválida; limpeza interrompida.");
    selected.add(key);
    const path = resolve(mediaRoot, key);
    if (!path.startsWith(resolve(mediaRoot) + sep)) throw new Error("Caminho de mídia fora da raiz autorizada.");
    try {
      const info = await lstat(path);
      if (info.isSymbolicLink() || !info.isFile() || info.size !== Number(found.rows[0].byte_size)) throw new Error("Arquivo de mídia alterado; limpeza preservou o conteúdo: " + key + ".");
      objects.push({ path, key, size: info.size });
    } catch (error) {
      if (error?.code === "ENOENT") throw new Error("Arquivo demo ausente; limpeza interrompida antes de alterar o banco: " + key + ".");
      throw error;
    }
  }
  if (selected.size) {
    const keys = [...selected];
    const { rows } = await client.query(
      "SELECT storage_key FROM platform.upcoming_arrival_photo_variants WHERE storage_key=ANY($1::text[])", [keys]);
    if (rows.length) throw new Error("Uma mídia demo também é usada por uma chegada; limpeza interrompida.");
  }
  return objects;
}

async function buildPlan({ target, openDatabase, organizations }) {
  const actorId = deterministicId(demoSeedName, "core", "seed-actor");
  const mode = target;
  const plan = { core: [], automotive: [], martialArts: [], media: [] };
  const [coreResult, autoResult, martialResult] = await Promise.all([
    openDatabase("core", async client => ({ rows: await allRegistry(client), counts: await registryCounts(client) })),
    openDatabase("automotive", async client => ({ rows: await allRegistry(client), counts: await registryCounts(client) })),
    openDatabase("martialArts", async client => ({ rows: await allRegistry(client), counts: await registryCounts(client) })),
  ]);
  const includeAutomotive = mode === "all" || mode === "automotive";
  const includeMartial = mode === "all" || mode === "martial-arts";
  const actorCanBeRemoved = mode === "all" || (mode === "automotive" && Object.keys(martialResult.counts).length === 0) ||
    (mode === "martial-arts" && Object.keys(autoResult.counts).length === 0);
  plan.core = selectedCoreRows(coreResult.rows, mode, organizations.martialArts, actorId, actorCanBeRemoved);
  if (includeMartial) {
    const sessions = await openDatabase("core", client => portalSessions(client, plan.core, organizations.martialArts));
    plan.core.push(...sessions);
  }
  plan.automotive = includeAutomotive ? autoResult.rows : [];
  plan.martialArts = includeMartial ? martialResult.rows : [];
  if (includeMartial) {
    const issues = await openDatabase("core", coreClient =>
      martialCrossDatabaseDependencies(plan.core, plan.martialArts, coreClient, organizations.martialArts));
    if (issues.length) throw new Error("Acesso de portal não demo referencia aluno/responsável demo; registros preservados (contagens agregadas): " + JSON.stringify(summarizeDependencies(issues)) + ".");
  }
  if (plan.automotive.length) {
    plan.media = await openDatabase("automotive", client => mediaObjects(client, plan.automotive, requiredMediaRoot()));
  }
  for (const [name, rows] of Object.entries({ core: plan.core, automotive: plan.automotive, martialArts: plan.martialArts })) {
    if (!rows.length) continue;
    const issues = await openDatabase(name, client => verifyPlan(client, rows));
    if (issues.length) throw new Error("Limpeza recusada; dependências não demo encontradas (contagens agregadas): " + JSON.stringify({ database: name, dependencies: summarizeDependencies(issues) }) + ".");
  }
  return { plan, actorCanBeRemoved, counts: {
    core: countByTable(plan.core), automotive: countByTable(plan.automotive), martialArts: countByTable(plan.martialArts), mediaFiles: plan.media.length,
  } };
}

let mediaRootValue = null;
function requiredMediaRoot() {
  if (!mediaRootValue) throw new Error("MEDIA_STORAGE_ROOT não configurada na limpeza.");
  return mediaRootValue;
}

function countByTable(rows) {
  return rows.reduce((counts, row) => {
    counts[row.table_name] = (counts[row.table_name] ?? 0) + 1;
    return counts;
  }, {});
}

async function verifyPlan(client, rows) {
  await verifyOwnedRowsExist(client, rows);
  const issues = await unsafeDependencies(client, rows);
  if (issues.length) return issues;
  await deletionOrder(client, rows);
  return [];
}

async function deletionOrder(client, rows) {
  const tables = new Set(rows.map(row => row.table_name));
  const fks = await foreignKeys(client);
  const edges = new Map([...tables].map(table => [table, new Set()]));
  for (const fk of fks) {
    if (!tables.has(fk.child_table) || !tables.has(fk.parent_table)) continue;
    if ((fk.child_table === "vehicles" && fk.parent_table === "vehicle_verified_covers") ||
        (fk.child_table === "family_groups" && fk.parent_table === "family_group_members")) continue;
    edges.get(fk.child_table).add(fk.parent_table);
  }
  const incoming = new Map([...tables].map(table => [table, 0]));
  for (const targets of edges.values()) for (const target of targets) incoming.set(target, incoming.get(target) + 1);
  const ready = [...tables].filter(table => incoming.get(table) === 0).sort();
  const order = [];
  while (ready.length) {
    const table = ready.shift();
    order.push(table);
    for (const target of edges.get(table)) {
      incoming.set(target, incoming.get(target) - 1);
      if (incoming.get(target) === 0) { ready.push(target); ready.sort(); }
    }
  }
  if (order.length !== tables.size) throw new Error("Limpeza recusada: ciclo de chaves estrangeiras sem regra segura.");
  return order;
}

async function deleteRows(client, rows) {
  const order = await deletionOrder(client, rows);
  const byTable = new Map();
  for (const row of rows) {
    const list = byTable.get(row.table_name) ?? [];
    list.push(row); byTable.set(row.table_name, list);
  }
  if (byTable.has("vehicles")) {
    for (const row of byTable.get("vehicles")) {
      const pk = row.record_key.pk;
      await client.query(
        "UPDATE platform.vehicles SET publication_status='draft',published_at=NULL,cover_id=NULL WHERE organization_id=$1 AND id=$2",
        [pk.organization_id, pk.id]);
    }
  }
  if (byTable.has("family_groups")) {
    for (const row of byTable.get("family_groups")) {
      const pk = row.record_key.pk;
      await client.query("UPDATE platform.family_groups SET primary_student_id=NULL WHERE organization_id=$1 AND id=$2", [pk.organization_id, pk.id]);
    }
  }
  const removedRegistry = [];
  for (const table of order) {
    for (const row of byTable.get(table) ?? []) {
      const pk = row.record_key.pk;
      const params = [];
      const where = Object.entries(pk).map(([column, value]) => {
        params.push(value);
        return identifier(column) + " IS NOT DISTINCT FROM $" + params.length;
      }).join(" AND ");
      const deleted = await client.query("DELETE FROM platform." + identifier(table) + " WHERE " + where, params);
      if (deleted.rowCount !== 1) throw new Error("Limpeza recusada: a linha demo mudou durante a operação em " + table + ".");
      removedRegistry.push(row);
    }
  }
  for (const row of removedRegistry) {
    if (row.derived) continue;
    await client.query("DELETE FROM platform.demo_seed_records WHERE seed_name=$1 AND table_name=$2 AND record_key=$3::jsonb",
      [demoSeedName, row.table_name, JSON.stringify(row.record_key)]);
  }
  await client.query("DELETE FROM platform.demo_seed_runs WHERE seed_name=$1 AND NOT EXISTS (SELECT 1 FROM platform.demo_seed_records WHERE seed_name=$1)", [demoSeedName]);
}

async function cleanOneDatabase(name, rows, openDatabase) {
  if (!rows.length) return;
  await openDatabase(name, async client => {
    await client.query("BEGIN");
    try {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 918273))", [demoSeedName + ":" + name]);
      const issues = await verifyPlan(client, rows);
      if (issues.length) throw new Error("Limpeza recusada por dependência não demo em " + name + " (contagens agregadas): " + JSON.stringify(summarizeDependencies(issues)) + ".");
      await deleteRows(client, rows);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    }
  });
}

async function updateCredentials(credentialsPath) {
  try {
    const info = await lstat(credentialsPath);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("Arquivo de credenciais local inválido.");
    const parsed = JSON.parse(await readFile(credentialsPath, "utf8"));
    const accounts = parsed.accounts && typeof parsed.accounts === "object" ? parsed.accounts : {};
    for (const key of ["adult-paid", "adult-overdue", "both-modalities", "restricted-minor", "guardian-no-enrollment", "guardian-multiple-dependents", "student-and-guardian", "guardian-financial-only"]) delete accounts[key];
    const temp = credentialsPath + ".cleanup.tmp";
    await import("node:fs/promises").then(({ writeFile, rename: move }) => writeFile(temp, JSON.stringify({ seed: demoSeedName, accounts }, null, 2) + "\n", { mode: 0o600 }).then(() => move(temp, credentialsPath)));
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
}

export async function previewDemoCleanup({ target, openDatabase, organizations, mediaRoot }) {
  mediaRootValue = mediaRoot;
  const result = await buildPlan({ target, openDatabase, organizations });
  return { counts: result.counts, actorRetainedForOtherModule: !result.actorCanBeRemoved };
}

export async function cleanupDemoData({ target, openDatabase, organizations, mediaRoot, credentialsPath }) {
  mediaRootValue = mediaRoot;
  const result = await buildPlan({ target, openDatabase, organizations });
  for (const [name, rows] of [["core", result.plan.core], ["automotive", result.plan.automotive], ["martialArts", result.plan.martialArts]]) {
    await cleanOneDatabase(name, rows, openDatabase);
  }
  for (const object of result.plan.media) await unlink(object.path);
  if (target !== "automotive") await updateCredentials(credentialsPath);
  return { removed: result.counts, actorRetainedForOtherModule: !result.actorCanBeRemoved };
}
