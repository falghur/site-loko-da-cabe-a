import { lstat, readdir, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { sql } from "@platform/database";
import { DatabaseService } from "../../../core/database/database.service.js";

const objectKey = /^[a-f0-9]{32}-(main|medium|thumb)\.webp$/;
const stagedKey = /^\.stage-[0-9a-f-]{36}$/;

async function reconcile() {
  const root = process.env.MEDIA_STORAGE_ROOT ?? "/var/lib/platform/media";
  if (!isAbsolute(root) || resolve(root) === "/" || await realpath(root) !== resolve(root)) {
    throw new Error("Configure uma raiz de mídia absoluta e sem links simbólicos.");
  }
  const database = new DatabaseService();
  try {
    const { rows } = await database.connections.automotive.db.execute<{
      photograph: string; storage_key: string | null; byte_size: number | null;
    }>(sql`
      SELECT p.id AS photograph, m.storage_key, m.byte_size
      FROM platform.vehicle_photographs p
      LEFT JOIN platform.vehicle_photo_variants m ON m.organization_id=p.organization_id
        AND m.vehicle_id=p.vehicle_id AND m.photograph_id=p.id
      ORDER BY p.id, m.storage_key
    `);
    const files = new Map<string, number>();
    const staged: string[] = [];
    const unexpected: string[] = [];
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isFile() || (!objectKey.test(entry.name) && !stagedKey.test(entry.name))) {
        unexpected.push(entry.name);
        continue;
      }
      const info = await lstat(join(root, entry.name));
      if (!info.isFile()) continue;
      files.set(entry.name, info.size);
      if (stagedKey.test(entry.name)) staged.push(entry.name);
    }
    const references = new Set<string>();
    const media = new Map<string, number>();
    const missing: string[] = [];
    const mismatched: string[] = [];
    for (const row of rows) {
      if (!media.has(row.photograph)) media.set(row.photograph, 0);
      const key = row.storage_key;
      if (!key) continue;
      references.add(key);
      const size = files.get(key);
      if (size === undefined) missing.push(key);
      else if (size !== row.byte_size) mismatched.push(key);
      else media.set(row.photograph, (media.get(row.photograph) ?? 0) + 1);
    }
    const orphans = [...files.keys()].filter((key) => objectKey.test(key) && !references.has(key)).sort();
    const incomplete = [...media].filter(([, valid]) => valid !== 3).map(([id]) => id);
    console.log(JSON.stringify({
      photographs: media.size,
      referencedVariants: references.size,
      storedVariants: [...files.keys()].filter((key) => objectKey.test(key)).length,
      storedBytes: [...files.values()].reduce((sum, size) => sum + size, 0),
      orphanCount: orphans.length,
      orphans, missing, mismatched, incomplete, staged: staged.sort(), unexpected: unexpected.sort(),
    }, null, 2));
  } finally {
    await database.onApplicationShutdown();
  }
}

if (process.argv.length > 2) {
  console.error("A reconciliação aceita somente o modo relatório.");
  process.exitCode = 2;
} else {
  try {
    await reconcile();
  } catch {
    console.error("Não foi possível reconciliar a mídia. Verifique a conexão e a raiz de armazenamento.");
    process.exitCode = 1;
  }
}
