import assert from "node:assert/strict";
import sharp from "sharp";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { DatabaseService } from "../src/core/database/database.service.ts";
import { ImageProcessing } from "../src/core/media/image-processing.ts";
import { AutomotiveBrandingMedia } from "../src/modules/automotive/contacts/branding-media.ts";
import { AutomotiveContacts } from "../src/modules/automotive/contacts/service.ts";
import { settingsInput } from "../src/modules/automotive/contacts/contracts.ts";
import { connect, verifyTarget, withClient } from "../../../packages/database/scripts/config.mjs";

assert.equal(process.env.NODE_ENV, "test", "A suíte exige NODE_ENV=test.");
assert.equal(process.env.PLATFORM_DB_CLUSTER, "test", "A suíte exige o cluster de teste do Compose.");

const database = new DatabaseService();
const root = await mkdtemp(join(tmpdir(), "automotive-branding-test-"));
process.env.MEDIA_STORAGE_ROOT = root;
const media = new AutomotiveBrandingMedia(database, new ImageProcessing());
const contacts = new AutomotiveContacts(database);
const organization = randomUUID();
const actor = randomUUID();
let published;
let verifiedTestDatabase = false;

try {
  const { rows: [target] } = await database.connections.automotive.db.execute(sql`SELECT current_database() AS name`);
  assert.equal(target.name, "automotive_test", "Nenhum dado fora do banco _test pode ser escrito.");
  verifiedTestDatabase = true;
  assert.deepEqual(await media.list(organization), []);
  await assert.rejects(() => media.image(organization, randomUUID(), "main"), (error) => error.getStatus?.() === 404);

  const input = await sharp({ create: { width: 640, height: 360, channels: 3, background: "#493928" } }).png().toBuffer();
  let items = await media.publish(organization, "hero", actor, 0, undefined, "Foto de capa sintética", input);
  published = items[0];
  assert.equal(published.slot, "hero");
  assert.equal(published.revision, 1);
  assert.equal(published.width, 640);
  const stream = await media.image(organization, published.id, "main");
  const chunks = [];
  for await (const chunk of stream.getStream()) chunks.push(chunk);
  const optimized = await sharp(Buffer.concat(chunks)).metadata();
  assert.equal(optimized.format, "webp");
  assert.equal(optimized.width, 640);
  assert.equal(optimized.exif, undefined);
  await assert.rejects(() => media.image(randomUUID(), published.id, "main"), (error) => error.getStatus?.() === 404);
  await assert.rejects(() => media.publish(organization, "hero", actor, 0, undefined, "Conflito", input),
    (error) => error.getStatus?.() === 409);

  items = await media.publish(organization, "hero", actor, published.revision, published.id, "Foto substituída sintética", input);
  published = items[0];
  assert.equal(published.revision, 2);
  assert.equal(published.alt, "Foto substituída sintética");
  await media.remove(organization, "hero", published.id, published.revision);
  published = undefined;
  assert.deepEqual(await media.list(organization), []);
  const settings = settingsInput.parse({
    commercialName: "Marca sintética de teste", whatsappNumber: null, branding: {
      headline: "Atendimento sintético", supportingText: "Contato ilustrativo", institutionalDescription: "Descrição de teste.",
    }, telephone: null, email: null, address: null, businessHours: "", instagramProfile: "https://www.instagram.com/guaramotors/",
    whatsappTemplate: null, interestEnabled: false, revision: 0,
  });
  const saved = await contacts.saveSettings(organization, actor, settings);
  assert.equal(saved.revision, 1);
  assert.equal(saved.whatsappNumber, null);
  assert.equal((await contacts.publicSettings(organization)).branding.headline, "Atendimento sintético");
  const updated = await contacts.saveSettings(organization, actor, { ...settings, branding: { headline: "Novo título sintético" }, revision: 1 });
  assert.equal(updated.branding.headline, "Novo título sintético");
  assert.equal(updated.branding.supportingText, "Contato ilustrativo");
  console.info("Branding Automotive validado em automotive_test: otimização, isolamento, revisão, conflito e remoção.");
} finally {
  if (published && verifiedTestDatabase) await media.remove(organization, published.slot, published.id, published.revision).catch(() => {});
  if (verifiedTestDatabase) {
    const migrator = connect("automotive_test", "platform_automotive_migrator_test", process.env.PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD);
    await withClient(migrator, async (client) => {
      await verifyTarget(client, "automotive_test");
      await client.query("DELETE FROM platform.automotive_settings_events WHERE organization_id = $1", [organization]);
      await client.query("DELETE FROM platform.commercial_settings WHERE organization_id = $1", [organization]);
      await client.query("DELETE FROM platform.automotive_branding_media WHERE organization_id = $1", [organization]);
    });
  }
  await database.onApplicationShutdown();
  await rm(root, { recursive: true, force: true });
}
