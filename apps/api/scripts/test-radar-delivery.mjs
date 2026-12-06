import { RadarMetaWebhook } from "../src/modules/automotive/radar/meta-webhook.ts";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { sql, createPlatformDatabases } from "@platform/database";
import { databaseConfig } from "../src/config/database.ts";
import { RadarDelivery } from "../src/modules/automotive/radar/delivery.ts";
import { DatabaseService } from "../src/core/database/database.service.ts";

assert.equal(process.env.PLATFORM_DB_CLUSTER, "test");
assert.equal(process.env.NODE_ENV, "test");
const config = databaseConfig();
config.automotive.user = "platform_automotive_migrator_test";
config.automotive.password = process.env.PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD;
const connections = createPlatformDatabases(config);
const db = connections.automotive.db;
const org = randomUUID(), brand = randomUUID(), model = randomUUID(), vehicle = randomUUID(), cover = randomUUID();
const runtime = new DatabaseService();
const processor = new RadarDelivery(runtime, {});
const first = randomUUID(), second = randomUUID();
const calls = [];
let outcome = { outcome: "accepted", providerMessageId: "wamid.synthetic." + org };
const transport = { async sendTemplate(input) { calls.push(input); return outcome; } };
const meta = { organization: org, exactName: "exact_test", similarName: "similar_test",
  exactLocale: "pt_BR", similarLocale: "pt_BR", publicOrigin: "https://example.test" };
const processOne = () => processor.processOne(meta, transport);
const states = async () => (await db.execute(sql`SELECT state FROM platform.vehicle_radar_outbox WHERE organization_id=${org} ORDER BY recipient_key`)).rows.map(row => row.state);
try {
  await db.transaction(async tx => {
    const { rows: [target] } = await tx.execute(sql`SELECT current_database() AS name,current_setting('platform.cluster_kind') AS cluster`);
    assert.deepEqual(target, { name: "automotive_test", cluster: "test" });
    // Covers are written by a separate media role. This fixture uses the isolated migrator connection.
    await tx.execute(sql`INSERT INTO platform.vehicle_brands (organization_id,id,name,normalized_name) VALUES (${org},${brand},'Marca sintética','marca sintetica')`);
    await tx.execute(sql`INSERT INTO platform.vehicle_models (organization_id,id,brand_id,name,normalized_name) VALUES (${org},${model},${brand},'Modelo sintético','modelo sintetico')`);
    await tx.execute(sql`INSERT INTO platform.vehicle_model_categories (organization_id,model_id,category_key) VALUES (${org},${model},'car')`);
    await tx.execute(sql`INSERT INTO platform.vehicles (organization_id,id,stock_code,slug,category_key,brand_id,model_id,manufacture_year,model_year,mileage,price_cents,color,fuel,transmission,description,body_type)
      VALUES (${org},${vehicle},'RADAR-TEST','radar-test','car',${brand},${model},2024,2024,100,1000000,'Preto','flex','manual','Veículo sintético','sedan')`);
    await tx.execute(sql`INSERT INTO platform.vehicle_verified_covers (organization_id,vehicle_id,id,src,alt,width,height)
      VALUES (${org},${vehicle},${cover},'https://example.test/synthetic.webp','Capa sintética',320,200)`);
    await tx.execute(sql`UPDATE platform.vehicles SET cover_id=${cover} WHERE organization_id=${org} AND id=${vehicle}`);
    await tx.execute(sql`UPDATE platform.vehicles SET publication_status='published',published_at=now() WHERE organization_id=${org} AND id=${vehicle}`);
    await tx.execute(sql`INSERT INTO platform.vehicle_radar_delivery_settings
      (organization_id,enabled,emergency_stop,approval_mode,daily_limit,monthly_limit,budget_cents,estimated_cost_cents,similar_enabled)
      VALUES (${org},false,false,'manual',1,2,200,100,true)`);
    for (const [interest, key, phone, kind, name] of [
      [first,"a".repeat(64),"+5511999990011","EXACT","Marca sintética"],
      [second,"b".repeat(64),"+5511999990012","SIMILAR","Outra marca"],
    ]) {
      const criteria = { category: "car", brand: name, fuel: "flex", transmission: "manual" };
      await tx.execute(sql`INSERT INTO platform.vehicle_radar_interests
        (organization_id,id,recipient_key,phone,criteria,allow_similar,consent_version,consent_source,state,phone_verified_at)
        VALUES (${org},${interest},${key},${phone},${JSON.stringify(criteria)}::jsonb,true,'synthetic','test','active',now())`);
      await tx.execute(sql`INSERT INTO platform.vehicle_radar_matches (organization_id,interest_id,vehicle_id,kind,reasons)
        VALUES (${org},${interest},${vehicle},${kind},ARRAY['Teste'])`);
      await tx.execute(sql`INSERT INTO platform.vehicle_radar_outbox (organization_id,recipient_key,vehicle_id,interest_id,state)
        VALUES (${org},${key},${vehicle},${interest},'queued')`);
    }
  });
  await processOne();
  assert.equal(calls.length, 0, "disabled integration");
  await db.execute(sql`UPDATE platform.vehicle_radar_delivery_settings SET enabled=true WHERE organization_id=${org}`);
  await processOne();
  assert.equal(calls.length, 0, "manual mode blocks unapproved candidates");
  await db.execute(sql`UPDATE platform.vehicle_radar_outbox SET approved_at=now() WHERE organization_id=${org} AND interest_id=${first}`);
  await Promise.all([processOne(),processOne()]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].template.name, "exact_test");
  assert.deepEqual(await states(), ["accepted","queued"]);
  await db.execute(sql`UPDATE platform.vehicle_radar_delivery_settings SET approval_mode='automatic' WHERE organization_id=${org}`);
  await processOne();
  assert.equal(calls.length, 1, "daily quota rejects second candidate");
  await db.execute(sql`UPDATE platform.vehicle_radar_delivery_settings SET daily_limit=3,budget_cents=199 WHERE organization_id=${org}`);
  await processOne();
  assert.equal(calls.length, 1, "budget rejects second candidate");
  await db.execute(sql`UPDATE platform.vehicle_radar_delivery_settings SET budget_cents=200,monthly_limit=1 WHERE organization_id=${org}`);
  await processOne();
  assert.equal(calls.length, 1, "monthly quota rejects second candidate");
  await db.execute(sql`UPDATE platform.vehicle_radar_delivery_settings SET monthly_limit=2 WHERE organization_id=${org}`);
  const cooldownClaim = randomUUID();
  await db.execute(sql`UPDATE platform.vehicle_radar_delivery_settings SET monthly_limit=3,budget_cents=300 WHERE organization_id=${org}`);
  await db.execute(sql`INSERT INTO platform.vehicle_radar_dispatch_reservations
    (organization_id,claim_id,recipient_key,vehicle_id,estimated_cost_cents)
    VALUES (${org},${cooldownClaim},${"b".repeat(64)},${vehicle},100)`);
  await processOne();
  assert.equal(calls.length, 1, "recent send to the recipient enforces cooldown");
  const { rows: [deferred] } = await db.execute(sql`SELECT next_attempt_at > now() AS delayed
    FROM platform.vehicle_radar_outbox WHERE organization_id=${org} AND interest_id=${second}`);
  assert.equal(deferred.delayed, true);
  await db.execute(sql`UPDATE platform.vehicle_radar_dispatch_reservations SET released_at=now() WHERE claim_id=${cooldownClaim}`);
  await db.execute(sql`UPDATE platform.vehicle_radar_outbox SET next_attempt_at=NULL WHERE organization_id=${org} AND interest_id=${second}`);
  await db.execute(sql`UPDATE platform.vehicles SET commercial_status='reserved' WHERE organization_id=${org} AND id=${vehicle}`);
  await processOne();
  assert.equal(calls.length, 1, "reserved vehicles never reach the transport");
  assert.deepEqual(await states(), ["accepted","suppressed"]);
  await db.execute(sql`UPDATE platform.vehicles SET commercial_status='available' WHERE organization_id=${org} AND id=${vehicle}`);
  await db.execute(sql`UPDATE platform.vehicle_radar_outbox SET state='queued' WHERE organization_id=${org} AND interest_id=${second}`);
  await db.execute(sql`UPDATE platform.vehicle_radar_interests SET state='pending_verification',phone_verified_at=NULL WHERE organization_id=${org} AND id=${second}`);
  await processOne();
  assert.equal(calls.length, 1, "unverified recipient cannot reach transport");
  assert.deepEqual(await states(), ["accepted","suppressed"]);
  await db.execute(sql`UPDATE platform.vehicle_radar_interests SET state='active',phone_verified_at=now() WHERE organization_id=${org} AND id=${second}`);
  await db.execute(sql`UPDATE platform.vehicle_radar_outbox SET state='queued' WHERE organization_id=${org} AND interest_id=${second}`);
  outcome = { outcome: "retryable", retryAfter: new Date(Date.now()+120000) };
  await processOne();
  assert.equal(calls[1].template.name, "similar_test");
  await processOne();
  assert.equal(calls.length, 2, "provider retry time is respected");
  await db.execute(sql`UPDATE platform.vehicle_radar_outbox SET next_attempt_at=now() WHERE organization_id=${org} AND interest_id=${second}`);
  outcome = { outcome: "unknown" };
  await processOne();
  await processOne();
  assert.equal(calls.length, 3, "ambiguous attempt is not repeated");
  assert.deepEqual(await states(), ["accepted","ambiguous"]);
  const webhookSecret = "synthetic-delivery-webhook-test";
  Object.assign(process.env, {
    RADAR_META_ORGANIZATION_ID: org, RADAR_META_GRAPH_VERSION: "v27.0",
    RADAR_META_ACCESS_TOKEN: "synthetic", RADAR_META_APP_SECRET: webhookSecret,
    RADAR_META_WEBHOOK_TOKEN: "synthetic-verification-token", RADAR_META_WABA_ID: "123",
    RADAR_META_PHONE_NUMBER_ID: "456", RADAR_META_BUSINESS_PHONE: "+5511999990080",
    RADAR_META_EXACT_TEMPLATE: "radar_exato", RADAR_META_SIMILAR_TEMPLATE: "radar_similar",
    RADAR_PUBLIC_ORIGIN: "https://example.test",
  });
  const webhook = new RadarMetaWebhook(runtime, { publicOrganization: async value => value === org });
  async function report(status, id = "wamid.synthetic." + org, callback) {
    const rawBody = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{
      id: "123", changes: [{ field: "messages", value: { metadata: { phone_number_id: "456" },
        statuses: [{ id, status, timestamp: String(Math.floor(Date.now()/1000)), biz_opaque_callback_data: callback }],
      } }],
    }] }));
    await webhook.receive({ rawBody, headers: { "x-hub-signature-256":
      "sha256=" + createHmac("sha256", webhookSecret).update(rawBody).digest("hex") } });
  }
  await report("read");
  await report("delivered");
  await report("sent");
  await report("read");
  assert.deepEqual(await states(), ["read","ambiguous"]);
  await report("delivered", "wamid.synthetic.ambiguous." + org, calls[2].candidateKey);
  assert.deepEqual(await states(), ["read","delivered"], "a signed callback reconciles an ambiguous attempt");
  console.info("Radar: aprovação, concorrência, modelos, cotas, orçamento, retentativa e resultado ambíguo passaram.");
} finally {
  await runtime.onApplicationShutdown();
  await db.transaction(async tx => {
    const { rows: [target] } = await tx.execute(sql`SELECT current_database() AS name,current_setting('platform.cluster_kind') AS cluster`);
    assert.deepEqual(target, { name: "automotive_test", cluster: "test" });
    await tx.execute(sql`UPDATE platform.vehicles SET publication_status='draft',cover_id=NULL WHERE organization_id=${org}`);
    for (const table of ["vehicle_radar_dispatch_reservations","vehicle_radar_outbox","vehicle_radar_matches",
      "vehicle_radar_interests","vehicle_radar_delivery_settings","vehicle_verified_covers","vehicles",
      "vehicle_model_categories","vehicle_models","vehicle_brands"]) {
      await tx.execute(sql`DELETE FROM platform.${sql.identifier(table)} WHERE organization_id=${org}`);
    }
  });
  await Promise.all(Object.values(connections).map(connection => connection.close()));
}
