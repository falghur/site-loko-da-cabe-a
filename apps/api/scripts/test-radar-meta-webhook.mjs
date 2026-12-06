import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createPlatformDatabases, sql } from "@platform/database";
import { databaseConfig } from "../src/config/database.ts";
import { DatabaseService } from "../src/core/database/database.service.ts";
import { PublicVehicleRadarController } from "../src/modules/automotive/radar/controller.ts";
import { RadarMetaWebhook } from "../src/modules/automotive/radar/meta-webhook.ts";

assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.PLATFORM_DB_CLUSTER, "test");
const org = randomUUID();
const secret = randomBytes(32).toString("base64url");
const bridge = randomBytes(32).toString("base64url");
Object.assign(process.env, {
  AUTH_SECRET: secret, AUTH_BRIDGE_KEY: bridge, AUTH_ORIGIN: "http://automotive.localhost:4321",
  RADAR_META_ORGANIZATION_ID: org, RADAR_META_GRAPH_VERSION: "v27.0",
  RADAR_META_ACCESS_TOKEN: "synthetic", RADAR_META_APP_SECRET: secret,
  RADAR_META_WEBHOOK_TOKEN: "synthetic-verification-token",
  RADAR_META_WABA_ID: "123", RADAR_META_PHONE_NUMBER_ID: "456",
  RADAR_META_BUSINESS_PHONE: "+5511999990080", RADAR_META_EXACT_TEMPLATE: "radar_exato",
  RADAR_META_SIMILAR_TEMPLATE: "radar_similar", RADAR_PUBLIC_ORIGIN: "https://example.test",
  RADAR_META_LIVE_DELIVERY: "false",
});
const database = new DatabaseService();
const db = database.connections.automotive.db;
const access = { publicOrganization: async value => value === org };
const radar = new PublicVehicleRadarController(database, access);
const webhook = new RadarMetaWebhook(database, access);
const register = phone => radar.register({ headers: {
  origin: process.env.AUTH_ORIGIN, "x-auth-bridge": bridge, "x-auth-address": "synthetic",
} }, { organizationId: org, name: "Contato sintético", phone, criteria: { category: "car", brand: "Marca sintética" },
  allowSimilar: false, consent: true });

function request(messages, { waba = "123", number = "456", sign = secret } = {}) {
  const rawBody = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{
    id: waba, changes: [{ field: "messages", value: { metadata: { phone_number_id: number }, messages } }],
  }] }));
  return { rawBody, headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", sign).update(rawBody).digest("hex") } };
}
const { rows: [target] } = await db.execute(sql`SELECT current_database() AS name,current_setting('platform.cluster_kind') AS cluster`);
assert.deepEqual(target, { name: "automotive_test", cluster: "test" });
try {
  const first = await register("(11) 99999-0081");
  const confirmation = new URL(first.verificationUrl).searchParams.get("text");
  const event = { id: randomUUID(), from: "5511999990081", text: { body: confirmation } };
  const state = async phone => (await db.execute(sql`SELECT state FROM platform.vehicle_radar_interests WHERE organization_id=${org} AND phone=${phone} ORDER BY created_at,id`)).rows.map(row => row.state);
  assert.equal(webhook.handshake("subscribe", process.env.RADAR_META_WEBHOOK_TOKEN, "12345"), "12345");
  for (const options of [{ sign: "invalid" }, { waba: "111" }, { number: "777" }])
    await assert.rejects(webhook.receive(request([event], options)), { status: 403 });
  await webhook.receive(request([{ ...event, id: randomUUID(), from: "5511999990082" }]));
  assert.deepEqual(await state("+5511999990081"), ["pending_verification"]);
  await webhook.receive(request([event]));
  await webhook.receive(request([event]));
  assert.deepEqual(await state("+5511999990081"), ["active"]);
  await webhook.receive(request([{ id: randomUUID(), from: event.from, button: { payload: "RADAR_STOP" } }]));
  await webhook.receive(request([{ ...event, id: randomUUID() }]));
  assert.deepEqual(await state("+5511999990081"), ["cancelled"]);
  const renewal = await register(event.from);
  await webhook.receive(request([{ ...event, id: randomUUID(), text: { body: new URL(renewal.verificationUrl).searchParams.get("text") } }]));
  assert.deepEqual(await state("+5511999990081"), ["cancelled", "active"]);
  const expired = await register("+5511999990083");
  await db.execute(sql`UPDATE platform.vehicle_radar_phone_challenges c
    SET created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour'
    FROM platform.vehicle_radar_interests i WHERE c.organization_id=${org}
      AND i.organization_id=c.organization_id AND i.id=c.interest_id AND i.phone='+5511999990083'`);
  await webhook.receive(request([{ id: randomUUID(), from: "5511999990083",
    text: { body: new URL(expired.verificationUrl).searchParams.get("text") } }]));
  assert.deepEqual(await state("+5511999990083"), ["pending_verification"]);
  const count = await db.execute(sql`SELECT count(*)::int AS total FROM platform.vehicle_radar_outbox WHERE organization_id=${org}`);
  assert.equal(count.rows[0].total, 0);
  console.info("Radar: assinatura, remetente, conta Meta, replay, opt-out e novo consentimento confirmados no PostgreSQL isolado.");
} finally {
  await database.onApplicationShutdown();
  const config = databaseConfig();
  config.automotive.user = "platform_automotive_migrator_test";
  config.automotive.password = process.env.PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD;
  const cleanup = createPlatformDatabases(config);
  try {
    await cleanup.automotive.db.transaction(async tx => {
      const { rows: [target] } = await tx.execute(sql`SELECT current_database() AS name,current_setting('platform.cluster_kind') AS cluster`);
      assert.deepEqual(target, { name: "automotive_test", cluster: "test" });
      for (const table of ["vehicle_radar_inbound_receipts", "vehicle_radar_phone_challenges", "vehicle_radar_suppressions",
        "vehicle_radar_interests", "vehicle_radar_limits"]) {
        await tx.execute(sql`DELETE FROM platform.${sql.identifier(table)} WHERE organization_id=${org}`);
      }
    });
  } finally {
    await Promise.all(Object.values(cleanup).map(connection => connection.close()));
  }
}
