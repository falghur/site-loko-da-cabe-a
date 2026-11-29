import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabasePool, getDatabaseUrl } from "./database.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const migrationsDirectory = join(directory, "..", "db", "migrations");
const testOnly = process.argv.includes("--test");

async function runMigrations() {
  const connectionString = getDatabaseUrl({ testOnly });
  const pool = createDatabasePool(connectionString);
  const client = await pool.connect();
  let locked = false;

  try {
    await client.query("SELECT pg_advisory_lock($1)", [739_204_113]);
    locked = true;
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version bigint PRIMARY KEY,
        name text NOT NULL,
        checksum text NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const filenames = (await readdir(migrationsDirectory))
      .filter((filename) => /^\d+_[a-z0-9_]+\.sql$/.test(filename))
      .sort();
    const appliedResult = await client.query("SELECT version, name, checksum FROM schema_migrations ORDER BY version");
    const applied = new Map(appliedResult.rows.map((row) => [String(row.version), row]));

    for (const filename of filenames) {
      // PostgreSQL bigint returns the ledger version without filename padding.
      const version = BigInt(filename.split("_", 1)[0]).toString();
      const sql = await readFile(join(migrationsDirectory, filename), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = applied.get(version);

      if (previous) {
        if (previous.name !== filename || previous.checksum !== checksum) {
          throw new Error(`Migration version ${version} divergiu do arquivo aplicado.`);
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)",
          [version, filename, checksum],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      }
      console.info(`Migration ${filename} aplicada.`);
    }

    console.info("Migrations verificadas.");
  } finally {
    if (locked) await client.query("SELECT pg_advisory_unlock($1)", [739_204_113]).catch(() => undefined);
    client.release();
    await pool.end();
  }
}

runMigrations().catch(() => {
  console.error("Falha ao executar migrations. Verifique a configuração e a conectividade do banco.");
  process.exitCode = 1;
});
