import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createPlatformDatabases, sql } from '@platform/database';
import { decryptStudentPrivateText } from '../src/modules/martial-arts/students/private-data.ts';

const mode = process.env.STUDENT_PRIVATE_DATA_PARITY_MODE;
assert.ok(mode === 'source' || mode === 'ciphertext', 'explicit parity mode required');
const sourceTarget = mode === 'source';
const test = sourceTarget;
const database = sourceTarget ? process.env.STUDENT_PRIVATE_DATA_RESTORE_DATABASE : 'martial_arts';
const user = sourceTarget ? process.env.PLATFORM_DB_ADMIN_USER : 'platform_martial_arts_runtime';
const password = sourceTarget ? process.env.PLATFORM_DB_ADMIN_PASSWORD : process.env.PLATFORM_MARTIAL_ARTS_RUNTIME_PASSWORD;
if (!database || !password) throw new Error('Parity database configuration unavailable.');
const config = { host: test ? 'postgres-test' : 'postgres', port: 5432, database, user, password, ssl: false };
const connections = createPlatformDatabases({ core: config, automotive: config, martialArts: config });
const coreRuntime = createPlatformDatabases({
  core: { ...config, database: test ? 'platform_core_test' : 'platform_core', user: test ? 'platform_core_runtime_test' : 'platform_core_runtime', password: process.env.PLATFORM_CORE_RUNTIME_PASSWORD },
  automotive: config,
  martialArts: config,
});
try {
  const db = connections.martialArts.db;
  const { rows: [identity] } = await db.execute(sql`SELECT current_database() AS database,current_setting('platform.cluster_kind',true) AS cluster`);
  if (identity.database !== database || identity.cluster !== (test ? 'test' : 'development')) throw new Error('Parity database identity check failed.');
  const result = sourceTarget
    ? await db.execute(sql`SELECT organization_id AS "organizationId",id,emergency_contact AS "emergencyContact",observations FROM platform.students ORDER BY organization_id,id`)
    : await db.execute(sql`SELECT s.organization_id AS "organizationId",s.id,
        p.emergency_contact_ciphertext AS "emergencyCiphertext",p.observations_ciphertext AS "observationsCiphertext"
      FROM platform.students s LEFT JOIN platform.student_private_data p
        ON p.organization_id=s.organization_id AND p.student_id=s.id ORDER BY s.organization_id,s.id`);
  let ciphertextCounts;
  if (!sourceTarget) {
    const { rows: columns } = await db.execute(sql`SELECT column_name FROM information_schema.columns
      WHERE table_schema='platform' AND table_name='students' AND column_name=ANY(ARRAY['emergency_contact','observations'])`);
    assert.equal(columns.length, 0, 'plaintext student columns are absent after migration');
    ciphertextCounts = { emergency: 0, observations: 0 };
    for (const row of result.rows) {
      if (row.emergencyCiphertext !== null) ciphertextCounts.emergency += 1;
      if (row.observationsCiphertext !== null) ciphertextCounts.observations += 1;
    }
    const { rows: [grants] } = await coreRuntime.core.db.execute(sql`SELECT count(*)::int AS count FROM platform.role_permissions
      WHERE permission_key IN ('martial_arts.students.sensitive.read','martial_arts.students.sensitive.manage')`);
    assert.equal(Number(grants.count), 0, 'sensitive permissions were not automatically granted to roles');
  }
  const hash = createHash('sha256');
  for (const row of result.rows) {
    const emergency = sourceTarget ? row.emergencyContact
      : decryptStudentPrivateText(row.emergencyCiphertext, row.organizationId, row.id, 'emergency_contact');
    const observations = sourceTarget ? row.observations
      : decryptStudentPrivateText(row.observationsCiphertext, row.organizationId, row.id, 'observations');
    hash.update(JSON.stringify([String(row.organizationId), String(row.id), emergency, observations]));
    hash.update('\n');
  }
  const digest = hash.digest('hex');
  if (sourceTarget) {
    process.stdout.write(`${digest}\n`);
  } else {
    const expected = process.env.STUDENT_PRIVATE_DATA_EXPECTED_DIGEST ?? '';
    assert.match(expected, /^[0-9a-f]{64}$/);
    if (digest !== expected) throw new Error('Decrypted student data does not match the pre-migration backup.');
    console.info(`Backup parity verified internally for ${result.rows.length} students; ciphertext counts emergency=${ciphertextCounts.emergency}, observations=${ciphertextCounts.observations}; no plaintext columns or automatic role grants; sensitive values were not output.`);
  }
} finally {
  await Promise.all([...Object.values(connections), ...Object.values(coreRuntime)].map(connection => connection.close()));
}
