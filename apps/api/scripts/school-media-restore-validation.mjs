import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { createPlatformDatabases, sql } from "@platform/database";
import { DatabaseService } from "../src/core/database/database.service.ts";
import { ImageProcessing } from "../src/core/media/image-processing.ts";
import { SchoolContent } from "../src/modules/martial-arts/content/service.ts";
import { SchoolMedia } from "../src/modules/martial-arts/media/service.ts";

if (process.env.NODE_ENV !== "test" || process.env.PLATFORM_DB_CLUSTER !== "test") {
  throw new Error("Somente o cluster PostgreSQL descartável de teste.");
}
if (!process.env.MEDIA_STORAGE_ROOT) throw new Error("Defina uma raiz de mídia descartável para o ensaio.");

const phase = process.argv[2];
if (phase === "create") {
  const database = new DatabaseService();
  const media = new SchoolMedia(database, new ImageProcessing());
  const organizationId = randomUUID();
  const actorId = randomUUID();
  try {
    await media.onModuleInit();
    const content = new SchoolContent(database);
    await content.saveSettings(organizationId, actorId, {
      revision: 0, name: "Escola sintética de recuperação", introduction: "", history: "", philosophy: "",
      valuesText: "", homepageText: "", telephone: null, whatsapp: null, email: null, address: null,
      socialUrl: null, businessHours: "", timezone: "America/Sao_Paulo", experimentalEnabled: false, published: true,
    });
    const image = await sharp({ create: { width: 96, height: 72, channels: 3, background: "#536b42" } }).png().toBuffer();
    const uploaded = await media.upload(organizationId, actorId, "Imagem sintética de recuperação", image);
    await media.change(organizationId, uploaded.id, actorId, {
      revision: 1, alt: "Imagem sintética de recuperação", displayOrder: 0, published: true, remove: false,
    });
    const { rows } = await database.connections.martialArts.db.execute(
      sql`SELECT variant,storage_key AS "storageKey",byte_size AS "byteSize"
        FROM platform.school_media_variants WHERE organization_id=${organizationId} AND media_id=${uploaded.id} ORDER BY variant`,
    );
    assert.equal(rows.length, 3);
    assert.equal((await media.list(organizationId, true)).length, 1);
    console.log(JSON.stringify({ organizationId, mediaId: uploaded.id, variants: rows }));
  } finally {
    await database.onApplicationShutdown();
  }
} else if (phase === "verify") {
  const databaseName = process.env.GOAL11_RESTORE_DATABASE ?? "";
  const organizationId = process.env.GOAL11_ORGANIZATION_ID ?? "";
  const mediaId = process.env.GOAL11_MEDIA_ID ?? "";
  const adminUser = process.env.PLATFORM_DB_ADMIN_USER ?? "";
  const adminPassword = process.env.PLATFORM_DB_ADMIN_PASSWORD ?? "";
  assert.match(databaseName, /^[a-z][a-z0-9_]{0,49}_restore_test$/);
  assert.match(organizationId, /^[0-9a-f-]{36}$/i);
  assert.match(mediaId, /^[0-9a-f-]{36}$/i);
  assert.ok(adminUser && adminPassword, "O ensaio precisa da credencial administrativa descartável do cluster test.");
  const target = { host: "postgres-test", port: 5432, user: adminUser, password: adminPassword, ssl: false };
  const connections = createPlatformDatabases({
    core: { ...target, database: "platform_core_test" },
    automotive: { ...target, database: "automotive_test" },
    martialArts: { ...target, database: databaseName },
  });
  const database = { connections };
  const media = new SchoolMedia(database, new ImageProcessing());
  const base = process.env.MEDIA_STORAGE_ROOT;
  try {
    await mkdir(join(base, "martial-arts"), { recursive: true });
    await media.onModuleInit();
    const listed = await media.list(organizationId, true);
    assert.equal(listed.length, 1, "A referência restaurada deve continuar publicada.");
    const { rows } = await connections.martialArts.db.execute(
      sql`SELECT variant,storage_key AS "storageKey",byte_size AS "byteSize"
        FROM platform.school_media_variants WHERE organization_id=${organizationId} AND media_id=${mediaId} ORDER BY variant`,
    );
    assert.equal(rows.length, 3, "O dump deve manter as três referências de variante.");
    for (const row of rows) {
      const image = await media.image(organizationId, mediaId, row.variant, true);
      assert.equal(image.getHeaders().type, "image/webp");
      const chunks = [];
      for await (const chunk of image.getStream()) chunks.push(chunk);
      const delivered = Buffer.concat(chunks);
      const restoredFile = await readFile(join(base, "martial-arts", row.storageKey));
      assert.equal(delivered.length, Number(row.byteSize));
      assert.equal(createHash("sha256").update(delivered).digest("hex"), createHash("sha256").update(restoredFile).digest("hex"));
    }
    console.log("Restauração Martial Arts: referências, tamanhos, hashes e entrega das três variantes WebP confirmados em _restore_test.");
  } finally {
    await Promise.all(Object.values(connections).map(({ close }) => close()));
  }
} else {
  throw new Error("Use a fase create ou verify.");
}
