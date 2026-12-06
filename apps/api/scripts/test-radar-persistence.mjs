import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql, createPlatformDatabases } from "@platform/database";
import { databaseConfig } from "../src/config/database.ts";
import { findInitialMatches, reconcileVehicleRadar } from "../src/modules/automotive/radar/persistence.ts";

assert.equal(process.env.PLATFORM_DB_CLUSTER, "test");
assert.equal(process.env.NODE_ENV, "test");
const config = databaseConfig();
config.automotive.user = "platform_automotive_migrator_test";
config.automotive.password = process.env.PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD;
const connections = createPlatformDatabases(config);
const db = connections.automotive.db;
const org = randomUUID(), brand = randomUUID(), model = randomUUID(), vehicle = randomUUID(), cover = randomUUID();
const rollback = Symbol("rollback synthetic data");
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
    const insert = async (state, key, maxPrice) => {
      const id = randomUUID();
      const criteria = { category: "car", brand: "Marca sintética", maxPrice };
      await tx.execute(sql`INSERT INTO platform.vehicle_radar_interests
        (organization_id,id,phone,recipient_key,criteria,allow_similar,consent_version,consent_source,state,phone_verified_at)
        VALUES (${org},${id},'+5511999990011',${key.repeat(64)},${JSON.stringify(criteria)}::jsonb,false,'test','test',${state},
          CASE WHEN ${state}='active' THEN now() ELSE NULL END)`);
      return { id, criteria };
    };
    const first = await insert("active","a",2000000);
    await insert("active","a",2000000);
    await insert("active","b",800000);
    await insert("paused","c",2000000);
    await insert("cancelled","d",2000000);
    await insert("pending_verification","e",2000000);
    const reconcile = () => reconcileVehicleRadar(tx, org, vehicle);
    const outbox = async () => (await tx.execute(sql`SELECT recipient_key AS key,state FROM platform.vehicle_radar_outbox WHERE organization_id=${org} ORDER BY key`)).rows;
    await reconcile();
    assert.deepEqual(await outbox(), []);
    await tx.execute(sql`UPDATE platform.vehicles SET publication_status='published',published_at=now() WHERE organization_id=${org} AND id=${vehicle}`);
    await reconcile();
    assert.deepEqual(await outbox(), [{ key: "a".repeat(64), state: "held_integration_disabled" }]);
    const historical = await insert("pending_verification","f",2000000);
    assert.equal((await findInitialMatches(tx, org, historical.id, first.criteria, false))[0]?.kind, "EXACT");
    await tx.execute(sql`UPDATE platform.vehicles SET price_cents=800000 WHERE organization_id=${org} AND id=${vehicle}`);
    await reconcile();
    await reconcile();
    assert.deepEqual((await outbox()).map(row => row.key), ["a".repeat(64),"b".repeat(64)]);
    await tx.execute(sql`UPDATE platform.vehicle_radar_interests SET state='paused' WHERE organization_id=${org} AND recipient_key=${"a".repeat(64)}`);
    await reconcile();
    assert.deepEqual((await outbox()).map(row => row.state), ["cancelled","held_integration_disabled"]);
    await tx.execute(sql`UPDATE platform.vehicles SET commercial_status='reserved' WHERE organization_id=${org} AND id=${vehicle}`);
    await reconcile();
    assert.deepEqual((await outbox()).map(row => row.state), ["cancelled","cancelled"]);
    await tx.execute(sql`UPDATE platform.vehicles SET commercial_status='available' WHERE organization_id=${org} AND id=${vehicle}`);
    await reconcile();
    assert.deepEqual((await outbox()).map(row => row.state), ["cancelled","held_integration_disabled"]);
    throw rollback;
  });
} catch (error) {
  if (error !== rollback) throw error;
  console.info("Radar PostgreSQL isolado: publicação, redução de preço, deduplicação, histórico, pausa e reserva confirmados.");
} finally {
  await Promise.all(Object.values(connections).map(connection => connection.close()));
}
