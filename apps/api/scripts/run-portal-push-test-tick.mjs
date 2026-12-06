import assert from "node:assert/strict";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module.ts";
import { PortalPushWorker } from "../src/modules/martial-arts/portal/push/worker.ts";
import { DatabaseService } from "../src/core/database/database.service.ts";
import { sql } from "@platform/database";

assert.equal(process.env.NODE_ENV,"test");
assert.equal(process.env.PLATFORM_DB_CLUSTER,"test");
const app = await NestFactory.createApplicationContext(AppModule,{logger:["warn","error"]});
try {
  const { db } = app.get(DatabaseService).connections.core;
  const { rows:[identity] } = await db.execute(sql`SELECT current_database() AS name,current_setting('platform.cluster_kind',true) AS kind`);
  assert.deepEqual(identity,{name:"platform_core_test",kind:"test"});
  const calls = [];
  await app.get(PortalPushWorker).tick(async (subscription,topic,_config,payload) => {
    const device = new URL(subscription.endpoint).pathname.split("/").at(-1);
    assert.deepEqual(JSON.parse(payload),{title:"Portal do aluno",body:"Há uma atualização no portal. Entre para consultar."});
    assert.match(topic,/^[A-Za-z0-9_-]{32}$/);
    calls.push(device);
    if (process.env.PUSH_TEST_FAIL_DEVICE===device) throw {statusCode:Number(process.env.PUSH_TEST_FAIL_STATUS)};
  });
  const expected = JSON.parse(process.env.PUSH_TEST_EXPECTED ?? "[]").sort();
  assert.deepEqual(calls.sort(),expected);
} finally {
  await app.close();
}
