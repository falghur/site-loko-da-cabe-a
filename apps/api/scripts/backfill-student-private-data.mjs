import { createPlatformDatabases, sql } from '@platform/database';
import { backfillStudentPrivateData } from '../src/modules/martial-arts/students/private-data-backfill.ts';

const cluster = process.env.PLATFORM_DB_CLUSTER;
const suffix = cluster === 'test' ? '_test' : cluster === 'development' ? '' : null;
if (suffix === null) throw new Error('Alvo de backfill não autorizado.');
const password = process.env.PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD;
if (!password) throw new Error('Credencial de migration indisponível.');
const target = {
  host: suffix ? 'postgres-test' : 'postgres', port: 5432,
  database: `martial_arts${suffix}`, user: `platform_martial_arts_migrator${suffix}`,
  password, ssl: false,
};
const connections = createPlatformDatabases({ core: target, automotive: target, martialArts: target });
try {
  const { rows: [identity] } = await connections.martialArts.db.execute(sql`
    SELECT current_database() AS database,current_setting('platform.cluster_kind',true) AS cluster
  `);
  if (identity.database !== target.database || identity.cluster !== cluster) {
    throw new Error('Identidade do banco incompatível; backfill cancelado.');
  }
  const counts = await backfillStudentPrivateData(connections.martialArts.db);
  console.info(`Backfill verificado e selado: ${counts.batches} lote(s), ${counts.copiedEmergency} contato(s), ${counts.copiedObservations} observação(ões).`);
} finally {
  await Promise.all(Object.values(connections).map(connection => connection.close()));
}
