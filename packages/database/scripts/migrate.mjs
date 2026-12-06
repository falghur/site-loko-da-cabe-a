import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { connect, domains, required, settings, verifyTarget, withClient } from "./config.mjs";

const args = process.argv.slice(2);
const statusOnly = args.includes("--status");
const throughIndex = args.indexOf("--through");
const through = throughIndex >= 0 ? args[throughIndex + 1] : undefined;
const throughValueIndex = throughIndex >= 0 ? throughIndex + 1 : -2;
const selected = args.filter((arg, index) => arg !== "--status" && arg !== "--through" && index !== throughValueIndex);
let step = "seleção de banco";

async function migrations(domain) {
  const directory = new URL(`../migrations/${domain.name}/`, import.meta.url);
  const names = (await readdir(directory)).filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)).sort();
  if (new Set(names.map((name) => name.slice(0, 3))).size !== names.length) throw new Error("Versões duplicadas.");
  return Promise.all(names.map(async (name) => {
    const source = await readFile(new URL(name, directory), "utf8");
    return { name, source, checksum: createHash("sha256").update(source).digest("hex") };
  }));
}

try {
  if (selected.length > 1 || (selected.length && !domains.some(({ name }) => name === selected[0]))) {
    throw new Error("Informe core, automotive ou martial-arts.");
  }
  if (throughIndex >= 0 && (!through || !/^\d{3}_[a-z0-9_]+\.sql$/.test(through))) {
    throw new Error("--through exige o nome completo de uma migration.");
  }
  if (through && selected.length !== 1) throw new Error("--through exige um domínio explícito.");
  if (through && selected[0] !== "martial-arts") throw new Error("--through está habilitado somente para Martial Arts.");
  for (const domain of domains.filter(({ name }) => !selected.length || name === selected[0])) {
    const target = settings(domain);
    step = target.database;
    let pending = await migrations(domain);
    if (through) {
      if (!pending.some(({ name }) => name === through)) throw new Error(`Migration inexistente: ${through}.`);
      pending = pending.filter(({ name }) => name <= through);
    }
    await withClient(connect(target.database, target.migrator, required(`PLATFORM_${domain.env}_MIGRATOR_PASSWORD`)), async (client) => {
      await verifyTarget(client, target.database);
      await drizzle(client).transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(265202)`);
        if (!statusOnly) {
          await tx.execute(sql`CREATE TABLE IF NOT EXISTS platform_migrations.applied (
            name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
          )`);
        }
        const ledger = await tx.execute(sql`SELECT to_regclass('platform_migrations.applied') AS table_name`);
        const applied = ledger.rows[0]?.table_name
          ? new Map((await tx.execute(sql`SELECT name, checksum FROM platform_migrations.applied`)).rows.map((entry) => [entry.name, entry.checksum]))
          : new Map();
        for (const [name, checksum] of applied) {
          if (!pending.some((file) => file.name === name && file.checksum === checksum)) {
            throw new Error(`Migration aplicada ausente ou divergente: ${name}.`);
          }
        }
        for (const file of pending) {
          step = `${target.database}/${file.name}`;
          if (statusOnly) console.info(`${step}: ${applied.has(file.name) ? "aplicada" : "pendente"}.`);
          if (statusOnly || applied.has(file.name)) continue;
          await tx.execute(sql.raw(file.source));
          await tx.execute(sql`INSERT INTO platform_migrations.applied (name, checksum) VALUES (${file.name}, ${file.checksum})`);
        }
      });
    });
    if (!statusOnly) console.info(`${target.database}: migrations verificadas.`);
  }
} catch (error) {
  const detail = error?.cause?.code ?? error?.code;
  const safeGuard = new Set([
    "Sensitive student data backfill proof is absent or invalidated.",
    "Sensitive student data backfill integrity check failed.",
  ]).has(error?.message) ? error.message : null;
  console.error(`Falha em ${step}. ${detail ? `SQLSTATE ${detail}.` : error?.message ?? "Erro inesperado."}${safeGuard ? ` ${safeGuard}` : ""}`);
  process.exitCode = 1;
}
