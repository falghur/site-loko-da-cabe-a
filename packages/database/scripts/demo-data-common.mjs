import { createHash, randomBytes } from "node:crypto";

export const demoSeedName = "local-demo-data-v1";
export const demoRegistryOrg = "00000000-0000-4000-8000-000000000001";
const primaryKeyCache = new Map();

export function deterministicId(scope, ...parts) {
  const digest = createHash("sha1").update([scope, ...parts].join("\u001f")).digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
}

export function syntheticPhone(index) {
  return "+5500" + String(index).padStart(8, "0");
}

export function slugify(value) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function identifier(value) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(value)) throw new Error("Identificador SQL inválido.");
  return '"' + value + '"';
}

export async function primaryKeyColumns(client, table) {
  if (primaryKeyCache.has(table)) return primaryKeyCache.get(table);
  const { rows } = await client.query(
    `SELECT kcu.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_schema=tc.constraint_schema AND kcu.constraint_name=tc.constraint_name
        AND kcu.table_schema=tc.table_schema AND kcu.table_name=tc.table_name
      WHERE tc.table_schema='platform' AND tc.table_name=$1 AND tc.constraint_type='PRIMARY KEY'
      ORDER BY kcu.ordinal_position`, [table]);
  if (!rows.length) throw new Error("Tabela sem chave primária: " + table);
  const names = rows.map(row => row.column_name);
  primaryKeyCache.set(table, names);
  return names;
}

function whereParts(values, params) {
  return Object.entries(values).map(([key, value]) => {
    params.push(value);
    return identifier(key) + " IS NOT DISTINCT FROM $" + params.length;
  }).join(" AND ");
}

async function findRow(client, table, values) {
  const params = [];
  const where = whereParts(values, params);
  const result = await client.query("SELECT to_jsonb(t) AS row FROM platform." + identifier(table) + " t WHERE " + where + " LIMIT 2", params);
  if (result.rows.length > 1) throw new Error("A chave de demonstração não é única em " + table + ".");
  return result.rows[0]?.row ?? null;
}

export async function ensureOwned(client, organizationId, table, lookup, values) {
  const lookupJson = JSON.stringify(lookup);
  const { rows: registered } = await client.query(
    `SELECT record_key FROM platform.demo_seed_records
      WHERE seed_name=$1 AND table_name=$2 AND record_key->'lookup'=$3::jsonb`,
    [demoSeedName, table, lookupJson]);
  if (registered.length > 1) throw new Error("Registro demo duplicado: " + table + ".");
  if (registered.length === 1) {
    const recordKey = registered[0].record_key;
    const row = await findRow(client, table, recordKey.pk);
    if (!row) throw new Error("Registro de propriedade órfão: " + table + ".");
    return { row, created: false };
  }

  const collision = await findRow(client, table, lookup);
  if (collision) throw new Error("Registro existente sem propriedade demo; preservado em " + table + ".");
  const columns = Object.keys(values);
  if (!columns.length) throw new Error("Registro demo sem campos: " + table + ".");
  const params = columns.map(key => values[key]);
  const result = await client.query(
    "INSERT INTO platform." + identifier(table) + " AS inserted (" + columns.map(identifier).join(",") + ") VALUES (" +
    params.map((_value, index) => "$" + (index + 1)).join(",") + ") RETURNING to_jsonb(inserted.*) AS row",
    params);
  const row = result.rows[0]?.row;
  if (!row) throw new Error("Insert demo sem resultado em " + table + ".");
  const pkColumns = await primaryKeyColumns(client, table);
  const pk = Object.fromEntries(pkColumns.map(key => [key, row[key]]));
  const recordKey = JSON.stringify({ lookup, pk });
  const recordId = typeof row.id === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(row.id) ? row.id : null;
  await client.query(
    `INSERT INTO platform.demo_seed_records (seed_name,organization_id,table_name,record_key,record_id)
     VALUES ($1,$2,$3,$4::jsonb,$5)`,
    [demoSeedName, organizationId, table, recordKey, recordId]);
  return { row, created: true };
}

export async function registerExisting(client, organizationId, table, lookup) {
  const row = await findRow(client, table, lookup);
  if (!row) throw new Error("Registro criado por serviço não encontrado em " + table + ".");
  const { rows: registered } = await client.query(
    `SELECT 1 FROM platform.demo_seed_records
      WHERE seed_name=$1 AND table_name=$2 AND record_key->'lookup'=$3::jsonb`,
    [demoSeedName, table, JSON.stringify(lookup)]);
  if (registered.length) return;
  const pkColumns = await primaryKeyColumns(client, table);
  const pk = Object.fromEntries(pkColumns.map(key => [key, row[key]]));
  const recordKey = JSON.stringify({ lookup, pk });
  const recordId = typeof row.id === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(row.id) ? row.id : null;
  await client.query(
    `INSERT INTO platform.demo_seed_records (seed_name,organization_id,table_name,record_key,record_id)
     VALUES ($1,$2,$3,$4::jsonb,$5)`,
    [demoSeedName, organizationId, table, recordKey, recordId]);
}

export async function ensureRun(client) {
  const { rows: [existing] } = await client.query(
    "SELECT reference_date FROM platform.demo_seed_runs WHERE seed_name=$1", [demoSeedName]);
  if (existing) return existing.reference_date.toISOString?.().slice(0, 10) ?? String(existing.reference_date).slice(0, 10);
  const date = await client.query("SELECT current_date::text AS date");
  const referenceDate = date.rows[0].date;
  await client.query(
    "INSERT INTO platform.demo_seed_runs (seed_name,organization_id,reference_date) VALUES ($1,$2,$3)",
    [demoSeedName, demoRegistryOrg, referenceDate]);
  return referenceDate;
}

export async function registryCounts(client) {
  const { rows } = await client.query(
    `SELECT table_name,count(*)::int AS count FROM platform.demo_seed_records
      WHERE seed_name=$1 GROUP BY table_name ORDER BY table_name`, [demoSeedName]);
  return Object.fromEntries(rows.map(row => [row.table_name, row.count]));
}

export function monthStart(referenceDate, offset = 0) {
  const date = new Date(referenceDate + "T12:00:00Z");
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}

export function dateOffset(referenceDate, days) {
  const date = new Date(referenceDate + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function portalPassword() {
  return randomBytes(18).toString("base64url");
}
