// Integration with the actual Core grants, school transactions and inbox queries.
import assert from "node:assert/strict";
import { randomBytes, randomUUID as uuid } from "node:crypto";
import { hashAdminPassword } from "../../../packages/auth-security/dist/password-hash.js";
import {
  connect,
  domains,
  isTest,
  required,
  settings,
  verifyTarget,
  withClient,
} from "../../../packages/database/scripts/config.mjs";
import { DatabaseService } from "../src/core/database/database.service.ts";
import { PortalAnnouncements } from "../src/modules/martial-arts/portal/announcements.service.ts";

assert(isTest && process.env.NODE_ENV === "test" && process.env.PLATFORM_DB_CLUSTER === "test");
const a = uuid(),
  b = uuid(),
  person = uuid(),
  user = uuid(),
  sport = uuid();
const hash = await hashAdminPassword(randomBytes(32).toString("hex"));
const dependents = [{ id: person, academicAccess: true, financialAccess: false, contractAccess: false }];
const database = new DatabaseService();
const service = new PortalAnnouncements(null, null, database, null);
const inbox = (org, source = service) => source.inbox(org, user, dependents);
const month = (date) => "academic:month:" + date + ":" + sport;
const year = (date) => "academic:year:" + date;

async function fixture(index, org, fn) {
  const config = settings(domains[index]);
  assert.equal(config.database, index === 0 ? "platform_core_test" : "martial_arts_test");
  const client = connect(
    config.database,
    config.migrator,
    required("PLATFORM_" + (index ? "MARTIAL_ARTS" : "CORE") + "_MIGRATOR_PASSWORD"),
  );
  await withClient(client, async (db) => {
    await verifyTarget(db, config.database);
    await fn(async (query, ...params) => (await db.query(query, [org, ...params])).rows);
  });
}

async function grant(q, date) {
  await q(
    `INSERT INTO platform.portal_access(organization_id,user_id,access_kind,student_id,
    personal_access,academic_access,verified_by,verified_at,created_by,updated_by,created_at)
    VALUES($1,$2,'student',$3,true,true,$2,$4,$2,$2,$4)`,
    user,
    person,
    date,
  );
}

async function enroll(q, dates, discipline = sport) {
  for (const date of dates) {
    await q(
      `INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,end_date,status)
      VALUES($1,$2,$3,$4::date,$4::date+1,'ended')`,
      person,
      discipline,
      date + "-01",
    );
  }
}

async function inspect(org) {
  let result;
  await fixture(2, org, async (q) => {
    const anchors =
      await q(`SELECT to_char(first_month,'YYYY-MM') AS start, access_id FROM platform.portal_period_reconciliations
      WHERE organization_id=$1 ORDER BY recorded_at`);
    const rows = await q(`SELECT id,source_key AS key,read_at FROM platform.portal_notifications
      WHERE organization_id=$1 ORDER BY source_key`);
    result = { anchors, rows };
  });
  return result;
}

// Throw after both writes on the same PostgreSQL connection, immediately before COMMIT.
function interruptedService() {
  const connections = database.connections;
  const db = connections.martialArts.db;
  const failing = Object.create(db);
  failing.transaction = async (callback) =>
    db.transaction(async (tx) => {
      await callback(tx);
      throw Error("interrupção de teste");
    });
  return new PortalAnnouncements(
    null,
    null,
    {
      connections: { ...connections, martialArts: { db: failing } },
    },
    null,
  );
}

try {
  const y = new Date().getUTCFullYear() - 5;
  const start = y + "-02";
  const old = y - 1 + "-10";
  for (const org of [a, b]) {
    await fixture(0, org, async (q) => {
      await q("INSERT INTO platform.organizations(id,name,kind) VALUES($1,'Teste de períodos','martial_arts')");
      if (org === a)
        await q(
          `INSERT INTO platform.users(id,name,email,password_hash)
        SELECT $2,'Aluno de teste',$3,$4 WHERE $1::uuid IS NOT NULL`,
          user,
          user + "@example.test",
          hash,
        );
      await q(
        "INSERT INTO platform.portal_accounts(organization_id,user_id,created_by,updated_by) VALUES($1,$2,$2,$2)",
        user,
      );
      await grant(q, y - 2 + "-01-10T12:00:00Z");
    });
    await fixture(2, org, async (q) => {
      await q(
        "INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES($1,$2,'Teste sintético','1990-01-02')",
        person,
      );
      await q(
        "INSERT INTO platform.disciplines(organization_id,id,slug,name) VALUES($1,$2,'teste','Modalidade de teste')",
        sport,
      );
      await enroll(q, [y - 2 + "-01", old, start, y + "-04", y + 1 + "-09"]);
      if (org === a)
        await q(
          `INSERT INTO platform.portal_notifications
        (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href,created_at,read_at)
        VALUES($1,$2,$3,'announcement','academic',$4,'Teste','Teste','/portal/',$5,$5)`,
          user,
          person,
          month(old),
          start + "-03T12:00:00Z",
        );
    });
  }
  const legacy = await inspect(a);
  await assert.rejects(inbox(a, interruptedService()), /interrupção de teste/);
  assert.deepEqual(await inspect(a), legacy);
  const concurrent = await Promise.all(Array.from({ length: 6 }, () => inbox(a)));
  const recovered = await inspect(a);
  assert.deepEqual(
    recovered.anchors.map((row) => row.start),
    [start],
  );
  assert.deepEqual(
    recovered.rows.map((row) => row.key),
    [month(old), month(start), month(y + "-04"), month(y + 1 + "-09"), year(y), year(y + 1)],
  );
  assert.deepEqual(recovered.rows[0], legacy.rows[0]);
  for (const response of concurrent) {
    assert.equal(response.unreadCount, 5);
    assert.equal(response.items.length, 6);
  }
  console.log("PASS COR-11/12/14/20 rollback, six concurrent retries and legacy read preserved");

  await fixture(2, a, (q) => enroll(q, [y + "-03", y + 2 + "-02"]));
  await assert.rejects(inbox(a, interruptedService()), /interrupção de teste/);
  assert.deepEqual(await inspect(a), recovered);
  assert.equal((await inbox(a)).items.length, 9);
  const resumed = await inspect(a);
  await inbox(a);
  assert.deepEqual(await inspect(a), resumed);
  console.log("PASS COR-15/23 missing period recovered after interrupted catch-up");

  assert.deepEqual(await inspect(b), { anchors: [], rows: [] });
  const isolated = await inbox(b);
  assert.equal(isolated.items.length, 2);
  assert.equal((await service.inbox(b, user, dependents, false, legacy.rows[0].id)).items.length, 0);
  await assert.rejects(service.markRead(b, user, legacy.rows[0].id, dependents), (e) => e.getStatus() === 404);
  assert.deepEqual(await inspect(a), resumed);
  assert.deepEqual((await inbox(a)).items.length, 9);
  console.log("PASS COR-19 same student and recipient IDs in two organizations, foreign cursor and read denied");

  await fixture(0, a, (q) =>
    q("UPDATE platform.portal_access SET revoked_at=now(),revoked_by=$2 WHERE organization_id=$1", user),
  );
  assert.equal((await inbox(a)).items.length, 0);
  await assert.rejects(service.markRead(a, user, legacy.rows[0].id, dependents), (e) => e.getStatus() === 404);
  await fixture(2, a, (q) => enroll(q, [y + 3 + "-01", y + 3 + "-03"]));
  await fixture(0, a, (q) => grant(q, new Date()));
  await inbox(a);
  const renewed = await inspect(a);
  assert.equal(new Set(renewed.anchors.map((row) => row.access_id)).size, 2);
  assert.deepEqual(
    renewed.rows.filter((r) => !resumed.rows.some((x) => x.id === r.id)).map((r) => r.key),
    [month(y + 3 + "-03"), year(y + 3)],
  );
  assert.deepEqual(renewed.rows[0], legacy.rows[0]);
  console.log("PASS COR-18 revocation, separate grant and conservative initialization");

  // A known account with a genuine gap. October is followed by an empty November.
  // No notification exists for the second discipline or any annual series.
  const c = uuid(),
    second = uuid();
  await fixture(0, c, async (q) => {
    await q("INSERT INTO platform.organizations(id,name,kind) VALUES($1,'Teste de retorno','martial_arts')");
    await q(
      "INSERT INTO platform.portal_accounts(organization_id,user_id,created_by,updated_by) VALUES($1,$2,$2,$2)",
      user,
    );
    await grant(q, y + "-09-01T12:00:00Z");
  });
  await fixture(2, c, async (q) => {
    await q(
      "INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES($1,$2,'Teste de retorno','1990-01-02')",
      person,
    );
    await q(
      `INSERT INTO platform.disciplines(organization_id,id,slug,name)
      VALUES($1,$2,'krav-maga-bukan','Krav Maga Bukan'),($1,$3,'shen-zhen-tao','Kung Fu Shen Zhen Tao')`,
      sport,
      second,
    );
    await enroll(q, [y + "-09", y + "-10"]);
    await enroll(q, [y + "-10"], second);
    await q(
      `INSERT INTO platform.portal_period_reconciliations
      (organization_id,recipient_user_id,student_id,access_id,first_month,recorded_at)
      VALUES ($1,$2,$3,$4,$5,$6)`,
      user,
      person,
      (await service.recipientsFor(c, [person], "academic", true))[0].accessId,
      y + "-10-01",
      y + "-10-02T12:00:00Z",
    );
    await q(
      `INSERT INTO platform.portal_notifications
      (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href,created_at)
      VALUES($1,$2,$3,'announcement','academic',$4,'Teste','Teste','/portal/',$5)`,
      user,
      person,
      month(y + "-09"),
      y + "-10-02T12:00:00Z",
    );
  });
  const returned = await inbox(c);
  assert.deepEqual(
    (await inspect(c)).rows.map((row) => row.key),
    [month(y + "-09"), month(y + "-10"), "academic:month:" + y + "-10:" + second, year(y)].sort(),
  );
  assert.equal(returned.items.length, 4);
  assert.deepEqual((await inbox(c)).items, returned.items);
  console.log("PASS AUT-10/COR-04/06/09 both October summaries and first annual after empty periods");
} finally {
  await database.onApplicationShutdown();
}
