import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createPlatformDatabases, sql } from '@platform/database';
import { Students } from '../src/modules/martial-arts/students/service.ts';
import { StudentsController } from '../src/modules/martial-arts/students/controller.ts';
import { StudentBulkOperations } from '../src/modules/martial-arts/students/bulk.service.ts';
import { StudentImports } from '../src/modules/martial-arts/students/imports.service.ts';
import { StudentOperationsController } from '../src/modules/martial-arts/students/operations.controller.ts';
import { SchoolAccess } from '../src/modules/martial-arts/content/access.ts';
import { backfillStudentPrivateData } from '../src/modules/martial-arts/students/private-data-backfill.ts';
import { decryptStudentPrivateText } from '../src/modules/martial-arts/students/private-data.ts';
import { studentInput } from '../src/modules/martial-arts/students/contracts.ts';
import { authSettings } from '../src/core/auth/auth.service.ts';
import { PortalAuth } from '../src/modules/martial-arts/portal/auth.service.ts';

assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.PLATFORM_DB_CLUSTER, 'test');
const key = randomBytes(32).toString('base64url');
process.env.MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY = 'synthetic-test-v1';
process.env.MARTIAL_ARTS_ASSESSMENT_KEYS = JSON.stringify({ 'synthetic-test-v1': key });
const suffix = '_test';
const credentials = (domain, database) => ({ host: 'postgres-test', port: 5432, database,
  user: `platform_${domain}_migrator${suffix}`, password: process.env[`PLATFORM_${domain.toUpperCase()}_MIGRATOR_PASSWORD`], ssl: false });
const martialConfig = credentials('martial_arts', 'martial_arts_test');
const coreConfig = credentials('core', 'platform_core_test');
const martialConnections = createPlatformDatabases({ core: martialConfig, automotive: martialConfig, martialArts: martialConfig });
const coreConnections = createPlatformDatabases({ core: coreConfig, automotive: coreConfig, martialArts: coreConfig });
const db = martialConnections.martialArts.db;
const coreDb = coreConnections.core.db;
const [orgA, orgB] = [randomUUID(), randomUUID()].sort();
const [actor, restrictedActor, noScopeActor] = [randomUUID(), randomUUID(), randomUUID()];
const [idA, idB, idC, idD, idE] = Array.from({ length: 5 }, () => randomUUID()).sort();
const coreRows = {
  roles: [`synthetic_sensitive_${randomUUID()}`, `synthetic_restricted_${randomUUID()}`, `synthetic_none_${randomUUID()}`],
  sessionIds: [randomUUID(), randomUUID(), randomUUID()],
};
const [sensitiveRole, restrictedRole, noScopeRole] = coreRows.roles;
const authSecret = randomBytes(32).toString('base64url');
const authBridge = randomBytes(32).toString('base64url');
const csrfToken = randomBytes(32).toString('base64url');
process.env.AUTH_SECRET = authSecret;
process.env.AUTH_BRIDGE_KEY = authBridge;
process.env.AUTH_ORIGIN = 'http://automotive.localhost:4321';
const fixtures = [
  { organizationId: orgA, id: idA, fullName: 'Synthetic Student A', emergencyContact: 'Contato sintético: Ágata, responsável, +55 11 99999-0001', observations: 'Observação sintética: informação Unicode — ação e ç.' },
  { organizationId: orgA, id: idB, fullName: 'Synthetic Student B', emergencyContact: null, observations: null },
  { organizationId: orgA, id: idC, fullName: 'Synthetic Student C', emergencyContact: '', observations: '' },
  { organizationId: orgA, id: idD, fullName: 'Synthetic Student D', emergencyContact: null, observations: 'Texto sintético adicional ção' },
  { organizationId: orgB, id: idE, fullName: 'Synthetic Student E', emergencyContact: 'Contato sintético org B', observations: null },
];
const fixtureIds = fixtures.map(({ id }) => id);
const fixtureNames = fixtures.map(({ fullName }) => fullName);
const operatorEmails = [
  `sensitive-${actor}@example.test`, `restricted-${restrictedActor}@example.test`, `no-scope-${noScopeActor}@example.test`,
  ...(process.env.STUDENT_PRIVATE_DATA_CLEANUP_ONLY === '1'
    ? ['sensitive@example.test', 'restricted@example.test', 'no-scope@example.test'] : []),
];
const fail = (message) => { throw new Error(message); };
function runMigration() {
  return spawnSync('pnpm', ['--filter', '@platform/database', 'migrate', 'martial-arts'], { encoding: 'utf8', env: process.env });
}
async function syntheticRows() {
  const { rows } = await db.execute(sql`
    SELECT organization_id AS "organizationId",id,emergency_contact AS "emergencyContact",observations
    FROM platform.students WHERE id=ANY(${sql.param(fixtureIds)}::uuid[]) ORDER BY organization_id,id
  `);
  return rows;
}
async function cleanup() {
  const { rows: fixtureRows } = await db.execute(sql`SELECT id FROM platform.students WHERE full_name=ANY(${sql.param(fixtureNames)}::text[])`);
  const studentIds = fixtureRows.map(row => row.id);
  const { rows: [privateTables] } = await db.execute(sql`SELECT to_regclass('platform.student_private_data') AS data,
    to_regclass('platform.student_private_data_events') AS events,
    to_regclass('platform_migrations.student_private_data_backfill') AS proof`);
  if (privateTables.proof) await db.execute(sql`DELETE FROM platform_migrations.student_private_data_backfill`);
  if (studentIds.length && privateTables.events) await db.execute(sql`DELETE FROM platform.student_private_data_events WHERE student_id=ANY(${sql.param(studentIds)}::uuid[])`);
  if (studentIds.length && privateTables.data) await db.execute(sql`DELETE FROM platform.student_private_data WHERE student_id=ANY(${sql.param(studentIds)}::uuid[])`);
  await db.execute(sql`DELETE FROM platform.students WHERE full_name=ANY(${sql.param(fixtureNames)}::text[])`);
  const { rows: [remaining] } = await db.execute(sql`SELECT count(*)::int AS count FROM platform.students WHERE full_name=ANY(${sql.param(fixtureNames)}::text[])`);
  assert.equal(Number(remaining.count), 0, 'synthetic students cleaned');
  if (studentIds.length && privateTables.data) {
    const { rows: [privateRemaining] } = await db.execute(sql`SELECT count(*)::int AS count FROM platform.student_private_data WHERE student_id=ANY(${sql.param(studentIds)}::uuid[])`);
    assert.equal(Number(privateRemaining.count), 0, 'synthetic ciphertext cleaned');
  }
  const { rows: operatorRows } = await coreDb.execute(sql`SELECT id FROM platform.users WHERE email=ANY(${sql.param(operatorEmails)}::text[])`);
  const operatorIds = operatorRows.map(row => row.id);
  if (operatorIds.length) {
    const ids = sql.param(operatorIds);
    const { rows: memberships } = await coreDb.execute(sql`SELECT organization_id AS "organizationId",role_key AS "roleKey"
      FROM platform.memberships WHERE user_id=ANY(${ids}::uuid[])`);
    const roleKeys = memberships.map(row => row.roleKey);
    await coreDb.execute(sql`DELETE FROM platform.sessions WHERE user_id=ANY(${ids}::uuid[])`);
    await coreDb.execute(sql`DELETE FROM platform.portal_access WHERE user_id=ANY(${ids}::uuid[])`);
    await coreDb.execute(sql`DELETE FROM platform.portal_accounts WHERE user_id=ANY(${ids}::uuid[])`);
    await coreDb.execute(sql`DELETE FROM platform.memberships WHERE user_id=ANY(${ids}::uuid[])`);
    if (roleKeys.length) {
      const roles = sql.param(roleKeys);
      await coreDb.execute(sql`DELETE FROM platform.role_permissions WHERE role_key=ANY(${roles}::text[])`);
      await coreDb.execute(sql`DELETE FROM platform.roles WHERE key=ANY(${roles}::text[])`);
    }
    await coreDb.execute(sql`DELETE FROM platform.users WHERE id=ANY(${ids}::uuid[])`);
    for (const organizationId of new Set(memberships.map(row => row.organizationId))) {
      await coreDb.execute(sql`DELETE FROM platform.organizations WHERE id=${organizationId} AND name='Synthetic private-data test'`);
    }
  }
}

if (process.env.STUDENT_PRIVATE_DATA_CLEANUP_ONLY === '1') {
  try { await cleanup(); console.info('Synthetic sensitive-data fixtures removed from martial_arts_test.'); }
  finally { await Promise.all([...Object.values(martialConnections), ...Object.values(coreConnections)].map(connection => connection.close())); }
  process.exit(0);
}

try {
  const { rows: [identity] } = await db.execute(sql`SELECT current_database() AS database,current_setting('platform.cluster_kind',true) AS cluster`);
  assert.equal(identity.database, 'martial_arts_test');
  assert.equal(identity.cluster, 'test');
  const { rows: [automaticGrants] } = await coreDb.execute(sql`SELECT count(*)::int AS count FROM platform.role_permissions
    WHERE permission_key IN ('martial_arts.students.sensitive.read','martial_arts.students.sensitive.manage')`);
  assert.equal(Number(automaticGrants.count), 0, 'new sensitive permissions have no automatic role grants');
  const { rows: [baseline] } = await db.execute(sql`SELECT count(*)::int AS students FROM platform.students`);
  assert.equal(Number(baseline.students), 0, 'reprovisioned isolated DB baseline');
  const { rows: columns } = await db.execute(sql`SELECT column_name FROM information_schema.columns
    WHERE table_schema='platform' AND table_name='students' AND column_name=ANY(ARRAY['emergency_contact','observations'])`);
  assert.equal(columns.length, 2, 'legacy fields still present before fixture backfill');

  for (const fixture of fixtures) {
    await db.execute(sql`INSERT INTO platform.students
      (organization_id,id,full_name,date_of_birth,emergency_contact,observations)
      VALUES (${fixture.organizationId},${fixture.id},${fixture.fullName},'2000-01-01',${fixture.emergencyContact},${fixture.observations})`);
  }

  const users = [
    { id: actor, email: operatorEmails[0], name: 'Synthetic Sensitive Operator', role: sensitiveRole },
    { id: restrictedActor, email: operatorEmails[1], name: 'Synthetic Restricted Operator', role: restrictedRole },
    { id: noScopeActor, email: operatorEmails[2], name: 'Synthetic No-scope Operator', role: noScopeRole },
  ];
  await coreDb.execute(sql`INSERT INTO platform.organizations (id,name,kind) VALUES (${orgA},'Synthetic private-data test','martial_arts')`);
  for (const user of users) {
    await coreDb.execute(sql`INSERT INTO platform.users (id,email,name,password_hash) VALUES (${user.id},${user.email},${user.name},'$argon2id$synthetic')`);
    await coreDb.execute(sql`INSERT INTO platform.roles (key) VALUES (${user.role})`);
    await coreDb.execute(sql`INSERT INTO platform.memberships (user_id,organization_id,role_key) VALUES (${user.id},${orgA},${user.role})`);
  }
  await coreDb.execute(sql`INSERT INTO platform.role_permissions (role_key,permission_key) VALUES
    (${sensitiveRole},'martial_arts.students.read'),(${sensitiveRole},'martial_arts.guardians.read'),
    (${sensitiveRole},'martial_arts.students.manage'),(${sensitiveRole},'martial_arts.guardians.manage'),
    (${sensitiveRole},'martial_arts.students.sensitive.read'),(${sensitiveRole},'martial_arts.students.sensitive.manage'),
    (${restrictedRole},'martial_arts.students.read'),(${restrictedRole},'martial_arts.guardians.read')`);
  await coreDb.execute(sql`INSERT INTO platform.portal_accounts (organization_id,user_id,created_by,updated_by)
    VALUES (${orgA},${actor},${actor},${actor})`);
  await coreDb.execute(sql`INSERT INTO platform.portal_access
    (organization_id,user_id,access_kind,student_id,personal_access,verified_by,verified_at,created_by,updated_by)
    VALUES (${orgA},${actor},'student',${fixtures[0].id},true,${actor},now(),${actor},${actor})`);
  const authTokens = users.map(() => randomBytes(32).toString('base64url'));
  const sessionRows = users.map((user, index) => ({ id: coreRows.sessionIds[index], userId: user.id, token: authTokens[index] }));
  for (const [index, row] of sessionRows.entries()) {
    await coreDb.execute(sql`INSERT INTO platform.sessions (id,user_id,token_hash,csrf_token_hash,organization_id,expires_at,audience)
      VALUES (${row.id},${row.userId},${String(index + 1).padStart(64, '0')},${String(index + 4).padStart(64, '0')},${orgA},now()+interval '1 hour','admin')`);
  }
  const csrfByToken = new Map(authTokens.map(token => [token, csrfToken]));
  const auth = { async session(token) {
    const session = sessionRows.find(row => row.token === token);
    if (!session) throw new Error('unauthenticated');
    return { row: { id: session.id, user_id: session.userId, organization_id: orgA }, csrf: csrfByToken.get(token) };
  } };
  const databaseService = { connections: { core: { db: coreDb }, martialArts: { db } } };
  const access = new SchoolAccess(auth, databaseService);
  const students = new Students(databaseService);
  const controller = new StudentsController(access, students);
  const bulk = new StudentBulkOperations(databaseService, {}, {});
  const imports = new StudentImports(databaseService, students, {}, {}, {});
  const operationsController = new StudentOperationsController(access, imports, bulk);
  const adminSettings = authSettings();
  const request = (token, mutation = false) => ({ headers: {
    'x-auth-bridge': adminSettings.bridge,
    origin: mutation ? adminSettings.origin : undefined,
    cookie: `platform_auth_session=${token}`,
    'x-csrf-token': csrfToken,
  } });

  // A failed all-at-once run must roll back 058 and retain the plaintext schema.
  const premature = runMigration();
  assert.notEqual(premature.status, 0, 'migration refuses to finalize without a proof');
  assert.match(`${premature.stderr}${premature.stdout}`, /059_remove_student_plaintext_private_fields\.sql.*SQLSTATE P0001/s);
  const { rows: [afterPremature] } = await db.execute(sql`SELECT count(*)::int AS count FROM information_schema.columns
    WHERE table_schema='platform' AND table_name='students' AND column_name=ANY(ARRAY['emergency_contact','observations'])`);
  assert.equal(Number(afterPremature.count), 2, 'failed finalization preserves source columns');
  const { rows: [rolledBackTable] } = await db.execute(sql`SELECT to_regclass('platform.student_private_data') AS name`);
  assert.ok(rolledBackTable.name === null || rolledBackTable.name === 'platform.student_private_data', 'failed finalization preserves any committed additive stage');

  const additive = spawnSync('pnpm', ['--filter', '@platform/database', 'migrate', 'martial-arts', '--through', '058_student_private_data_ciphertext.sql'], { encoding: 'utf8', env: process.env });
  assert.equal(additive.status, 0, 'additive migration stage succeeds');

  // Invalid and missing keys fail before a transaction can alter any record.
  const originalKeyring = process.env.MARTIAL_ARTS_ASSESSMENT_KEYS;
  process.env.MARTIAL_ARTS_ASSESSMENT_KEYS = '{invalid';
  await assert.rejects(backfillStudentPrivateData(db), /Configuração de criptografia/);
  process.env.MARTIAL_ARTS_ASSESSMENT_KEYS = JSON.stringify({});
  await assert.rejects(backfillStudentPrivateData(db), /Chave ativa/);
  process.env.MARTIAL_ARTS_ASSESSMENT_KEYS = originalKeyring;
  const { rows: [noWrites] } = await db.execute(sql`SELECT count(*)::int AS count FROM platform.student_private_data`);
  assert.equal(Number(noWrites.count), 0, 'invalid key leaves ciphertext table unchanged');

  // Simulate an interrupted transaction after locks and source read; rollback must be complete.
  let calls = 0;
  const interruptedDb = {
    execute: (...args) => db.execute(...args),
    transaction: (operation) => db.transaction(tx => operation({ execute: async (...args) => {
      calls++;
      if (calls === 4) fail('synthetic interruption');
      return tx.execute(...args);
    } })),
  };
  await assert.rejects(backfillStudentPrivateData(interruptedDb), /synthetic interruption/);
  const { rows: [interrupted] } = await db.execute(sql`SELECT count(*)::int AS rows FROM platform.student_private_data`);
  assert.equal(Number(interrupted.rows), 0, 'interrupted transaction leaves no partial ciphertext');
  const sourceBefore = await syntheticRows();
  assert.equal(sourceBefore.length, fixtures.length, 'all synthetic plaintext fixtures retained after interruption');

  const result = await backfillStudentPrivateData(db);
  assert.ok(result.batches >= 1);
  const { rows: encryptedRows } = await db.execute(sql`SELECT s.organization_id AS "organizationId",s.id,
    s.emergency_contact AS "emergencyContact",s.observations,p.emergency_contact_ciphertext AS "emergencyCiphertext",
    p.observations_ciphertext AS "observationsCiphertext",p.emergency_revision AS "emergencyRevision",
    p.observations_revision AS "observationsRevision"
    FROM platform.students s LEFT JOIN platform.student_private_data p ON p.organization_id=s.organization_id AND p.student_id=s.id
    WHERE s.id=ANY(${sql.param(fixtureIds)}::uuid[]) ORDER BY s.organization_id,s.id`);
  assert.equal(encryptedRows.length, fixtures.length);
  for (const row of encryptedRows) {
    const original = fixtures.find(item => item.id === row.id);
    assert.ok(original && row.organizationId === original.organizationId, 'organization-scoped fixture');
    assert.ok(row.emergencyContact === original.emergencyContact && row.observations === original.observations, 'source values preserved exactly');
    assert.ok(decryptStudentPrivateText(row.emergencyCiphertext, row.organizationId, row.id, 'emergency_contact') === original.emergencyContact, 'emergency decrypt equivalence');
    assert.ok(decryptStudentPrivateText(row.observationsCiphertext, row.organizationId, row.id, 'observations') === original.observations, 'observation decrypt equivalence');
    if (original.emergencyContact === null) assert.equal(row.emergencyCiphertext, null, 'null remains null');
    else assert.ok(typeof row.emergencyCiphertext === 'string', 'non-null including empty string is encrypted');
    if (original.observations === null) assert.equal(row.observationsCiphertext, null, 'null remains null');
    else assert.ok(typeof row.observationsCiphertext === 'string', 'non-null including empty string is encrypted');
  }
  const cipher = encryptedRows.find(row => row.id === fixtures[0].id).emergencyCiphertext;
  assert.throws(() => decryptStudentPrivateText(cipher, orgB, fixtures[0].id, 'emergency_contact'));
  assert.throws(() => decryptStudentPrivateText(cipher, orgA, fixtures[1].id, 'emergency_contact'));
  assert.throws(() => decryptStudentPrivateText(cipher, orgA, fixtures[0].id, 'observations'));
  const again = await backfillStudentPrivateData(db);
  assert.equal(again.copiedEmergency, 0, 'backfill is idempotent for contact fields');
  assert.equal(again.copiedObservations, 0, 'backfill is idempotent for observations');

  await db.execute(sql`DELETE FROM platform.student_private_data WHERE organization_id=${orgB} AND student_id=${fixtures[4].id}`);
  const partialFinalize = runMigration();
  assert.notEqual(partialFinalize.status, 0, 'partial backfill prevents finalization');
  const { rows: [partialPreserved] } = await db.execute(sql`SELECT count(*)::int AS count FROM platform.students
    WHERE id=ANY(${sql.param(fixtureIds)}::uuid[])`);
  assert.equal(Number(partialPreserved.count), fixtures.length, 'partial backfill retains all source records');
  await backfillStudentPrivateData(db);

  // Legacy concurrent writes are blocked during backfill, then invalidate its proof after commit.
  let locked;
  let release;
  const lockReady = new Promise(resolve => { locked = resolve; });
  const continueBackfill = new Promise(resolve => { release = resolve; });
  const concurrentDb = {
    execute: (...args) => db.execute(...args),
    transaction: operation => db.transaction(async tx => operation({ execute: async (...args) => {
      const value = await tx.execute(...args);
      if (!lockReadySignalled && ++lockStatements === 2) { lockReadySignalled = true; locked(); await continueBackfill; }
      return value;
    } })),
  };
  let lockStatements = 0;
  let lockReadySignalled = false;
  const pendingBackfill = backfillStudentPrivateData(concurrentDb);
  await lockReady;
  const writerConnections = createPlatformDatabases({ core: martialConfig, automotive: martialConfig, martialArts: martialConfig });
  const update = writerConnections.martialArts.db.execute(sql`UPDATE platform.students SET observations='Concurrent synthetic update ção'
    WHERE organization_id=${orgA} AND id=${fixtures[0].id}`);
  await new Promise(resolve => setTimeout(resolve, 80));
  release();
  await pendingBackfill;
  await update;
  await Promise.all(Object.values(writerConnections).map(connection => connection.close()));
  const { rows: [proofAfterConcurrent] } = await db.execute(sql`SELECT count(*)::int AS count FROM platform_migrations.student_private_data_backfill`);
  assert.equal(Number(proofAfterConcurrent.count), 0, 'concurrent source write invalidates proof');
  const { rows: [plainAfterConcurrent] } = await db.execute(sql`SELECT observations FROM platform.students WHERE organization_id=${orgA} AND id=${fixtures[0].id}`);
  assert.ok(plainAfterConcurrent.observations === 'Concurrent synthetic update ção', 'concurrent source write preserved');
  fixtures[0].observations = 'Concurrent synthetic update ção';
  const staleCipher = await backfillStudentPrivateData(db).then(() => null, () => 'rejected');
  assert.equal(staleCipher, 'rejected', 'ciphertext mismatch blocks proof refresh');

  // Remove only these synthetic ciphertext rows, re-encrypt updated source, then test corrupt ciphertext finalization guard.
  await db.execute(sql`DELETE FROM platform.student_private_data WHERE student_id=ANY(${sql.param(fixtureIds)}::uuid[])`);
  await backfillStudentPrivateData(db);
  await db.execute(sql`UPDATE platform.student_private_data SET observations_ciphertext='invalid.synthetic.ciphertext'
    WHERE organization_id=${orgA} AND student_id=${fixtures[0].id}`);
  const { rows: [proofAfterCorrupt] } = await db.execute(sql`SELECT count(*)::int AS count FROM platform_migrations.student_private_data_backfill`);
  assert.equal(Number(proofAfterCorrupt.count), 0, 'ciphertext mutation invalidates proof');
  const corruptFinalize = runMigration();
  assert.notEqual(corruptFinalize.status, 0, 'corrupt ciphertext prevents finalization');
  const afterCorrupt = await syntheticRows();
  assert.equal(afterCorrupt.length, fixtures.length, 'failed integrity check preserves legacy values');
  const { rows: [legacyStillPresent] } = await db.execute(sql`SELECT count(*)::int AS count FROM information_schema.columns
    WHERE table_schema='platform' AND table_name='students' AND column_name=ANY(ARRAY['emergency_contact','observations'])`);
  assert.equal(Number(legacyStillPresent.count), 2, 'failed integrity check retains columns');

  // Repair only synthetic ciphertext, backfill again, validate APIs and then finalize.
  await db.execute(sql`DELETE FROM platform.student_private_data WHERE student_id=ANY(${sql.param(fixtureIds)}::uuid[])`);
  await backfillStudentPrivateData(db);

  const generic = await students.detail(orgA, fixtures[0].id);
  const genericJson = JSON.stringify(generic);
  assert.ok(!('emergencyContact' in generic.student) && !('observations' in generic.student), 'generic student response excludes private fields');
  assert.ok(!genericJson.includes('Contato sintético') && !genericJson.includes('Observação sintética'), 'generic response contains no synthetic private text');
  const restrictedRequest = request(authTokens[1]);
  const noScopeRequest = request(authTokens[2]);
  const sensitiveRequest = request(authTokens[0]);
  const restrictedDetail = await controller.detail(restrictedRequest, orgA, fixtures[0].id);
  assert.ok(!('emergencyContact' in restrictedDetail.student) && !('observations' in restrictedDetail.student), 'generic route excludes both private fields');
  await assert.rejects(controller.observations(restrictedRequest, orgA, fixtures[0].id), error => error.status === 403);
  await assert.rejects(controller.emergencyContact(noScopeRequest, orgA, fixtures[0].id), error => error.status === 403);
  const observation = await controller.observations(sensitiveRequest, orgA, fixtures[0].id);
  assert.ok(observation.value === fixtures[0].observations, 'dedicated permission reads observations');
  const emergency = await controller.emergencyContact(restrictedRequest, orgA, fixtures[0].id);
  assert.ok(emergency.value === fixtures[0].emergencyContact, 'authorized emergency route reads contact');
  const mutationRequest = request(authTokens[0], true);

  const { rows: auditColumns } = await db.execute(sql`SELECT column_name FROM information_schema.columns
    WHERE table_schema='platform' AND table_name='student_private_data_events'`);
  assert.ok(auditColumns.every(row => !/value|payload|observation|contact|ciphertext/i.test(row.column_name)), 'audit schema carries no data payload');
  const { rows: [auditCount] } = await db.execute(sql`SELECT count(*)::int AS count FROM platform.student_private_data_events WHERE student_id=${fixtures[0].id}`);
  assert.ok(Number(auditCount.count) >= 2, 'private read actions are audited');
  assert.equal(studentInput.safeParse({ revision: 1, fullName: 'Synthetic', dateOfBirth: '2000-01-01', phone: null, email: null,
    enrollmentDate: null, status: 'active', emergencyContact: 'synthetic', observations: 'synthetic' }).success, false,
    'generic student contract rejects private fields');

  const finalized = runMigration();
  assert.equal(finalized.status, 0, `verified backfill permits finalization: ${finalized.stderr}${finalized.stdout}`);
  const { rows: finalColumns } = await db.execute(sql`SELECT count(*)::int AS count FROM information_schema.columns
    WHERE table_schema='platform' AND table_name='students' AND column_name=ANY(ARRAY['emergency_contact','observations'])`);
  assert.equal(Number(finalColumns[0].count), 0, 'legacy plaintext columns removed only after proof');
  const { rows: finalCipherRows } = await db.execute(sql`SELECT organization_id AS "organizationId",student_id AS id,
    emergency_contact_ciphertext AS "emergencyCiphertext",observations_ciphertext AS "observationsCiphertext"
    FROM platform.student_private_data WHERE student_id=ANY(${sql.param(fixtureIds)}::uuid[])`);
  for (const row of finalCipherRows) {
    const original = fixtures.find(item => item.id === row.id);
    assert.ok(decryptStudentPrivateText(row.emergencyCiphertext, row.organizationId, row.id, 'emergency_contact') === original.emergencyContact, 'final emergency ciphertext decrypts exactly');
    assert.ok(decryptStudentPrivateText(row.observationsCiphertext, row.organizationId, row.id, 'observations') === original.observations, 'final observations ciphertext decrypts exactly');
  }
  const { rows: [persistedRevision] } = await db.execute(sql`SELECT observations_revision AS revision FROM platform.student_private_data
    WHERE organization_id=${orgA} AND student_id=${fixtures[0].id}`);
  assert.equal(observation.revision, Number(persistedRevision.revision), `observation revision matches persisted revision (${observation.revision}/${persistedRevision.revision})`);
  const saved = await controller.saveObservations(mutationRequest, orgA, fixtures[0].id, { revision: observation.revision, value: 'Updated synthetic observation — ação' });
  assert.equal(saved.revision, observation.revision + 1, 'authorized write increments revision');
  const updated = await controller.observations(sensitiveRequest, orgA, fixtures[0].id);
  assert.ok(updated.value === 'Updated synthetic observation — ação', 'authorized write reads back');
  const savedEmergency = await controller.saveEmergencyContact(mutationRequest, orgA, fixtures[0].id, { revision: emergency.revision, value: 'Updated synthetic contact +55 11 99999-0002' });
  assert.equal(savedEmergency.revision, emergency.revision + 1, 'authorized emergency contact write increments revision');
  assert.ok((await controller.emergencyContact(restrictedRequest, orgA, fixtures[0].id)).value === 'Updated synthetic contact +55 11 99999-0002', 'authorized emergency write reads back');
  const { rows: [migrationLedger] } = await db.execute(sql`SELECT count(*)::int AS count FROM platform_migrations.applied
    WHERE name IN ('058_student_private_data_ciphertext.sql','059_remove_student_plaintext_private_fields.sql')`);
  assert.equal(Number(migrationLedger.count), 2, 'both migration checksums recorded');

  // Reuse the established export contract: neither private field is a selectable value.
  const { exportRequest } = await import('../src/modules/martial-arts/students/imports.contracts.ts');
  const exportAttempt = exportRequest.safeParse({ batchId: fixtures[0].id, studentIds: [fixtures[0].id], fields: ['observations'] });
  assert.equal(exportAttempt.success, false, 'sensitive fields are excluded from export contract');
  const exportResponse = await operationsController.exportPreview(request(authTokens[1], true), orgA,
    { studentIds: [fixtures[0].id], fields: ['fullName', 'status'] });
  const exportJson = JSON.stringify(exportResponse);
  assert.ok(!exportJson.includes('Contato sintético') && !exportJson.includes('Observação sintética')
    && !exportJson.includes('emergencyContact') && !exportJson.includes('observations'), 'actual export preview excludes private values');
  const portal = new PortalAuth(databaseService, {}, {}, {});
  portal.organizationId = async () => orgA;
  const portalResponse = await portal.dependents(actor);
  const portalJson = JSON.stringify(portalResponse);
  assert.ok(portalResponse.dependents.some(student => student.id === fixtures[0].id), 'synthetic portal dependent is returned');
  assert.ok(!portalJson.includes('Contato sintético') && !portalJson.includes('Observação sintética')
    && !portalJson.includes('emergencyContact') && !portalJson.includes('observations'), 'actual portal response excludes private values');

  await cleanup();
  console.info('Dados privados: backfill, integridade, isolamento, permissões de rota, auditoria sem payload, finalização e limpeza passaram em martial_arts_test.');
} finally {
  try { await cleanup(); } finally {
    await Promise.all([...Object.values(martialConnections), ...Object.values(coreConnections)].map(connection => connection.close()));
  }
}
