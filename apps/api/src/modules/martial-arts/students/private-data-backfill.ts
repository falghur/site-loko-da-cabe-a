import { createHash } from 'node:crypto';
import { sql } from '@platform/database';
import { decryptStudentPrivateText, encryptStudentPrivateText } from './private-data.js';
import { requireAssessmentKey } from '../assessments/crypto.js';

type Row = {
  organizationId: string; id: string; emergencyContact: string | null; observations: string | null;
  emergencyCiphertext: string | null; observationsCiphertext: string | null;
  emergencyRevision: number | null; observationsRevision: number | null;
};
type StudentPrivateDataDatabase = {
  execute<T = Record<string, unknown>>(query: unknown): Promise<{ rows: T[] }>;
  transaction<T>(operation: (transaction: StudentPrivateDataDatabase) => Promise<T>): Promise<T>;
};

function digestRows(rows: Row[], kind: 'source' | 'ciphertext') {
  const hash = createHash('sha256');
  for (const row of rows) {
    hash.update(JSON.stringify(kind === 'source'
      ? [row.organizationId, row.id, row.emergencyContact, row.observations]
      : [row.organizationId, row.id, row.emergencyCiphertext, row.observationsCiphertext,
          row.emergencyRevision, row.observationsRevision]));
    hash.update('\n');
  }
  return hash.digest('hex');
}

/** Encrypts and verifies every legacy value atomically; writes a proof consumed by migration 059. */
export async function backfillStudentPrivateData(database: StudentPrivateDataDatabase) {
  requireAssessmentKey();
  return database.transaction(async transaction => {
    // Same lock order as finalization. This blocks legacy writes through verification and commit.
    await transaction.execute(sql`LOCK TABLE platform.students IN SHARE ROW EXCLUSIVE MODE`);
    await transaction.execute(sql`LOCK TABLE platform.student_private_data IN SHARE ROW EXCLUSIVE MODE`);
    const { rows: sourceRows } = await transaction.execute<Row>(sql`
      SELECT s.organization_id AS "organizationId",s.id,s.emergency_contact AS "emergencyContact",s.observations,
        p.emergency_contact_ciphertext AS "emergencyCiphertext",p.observations_ciphertext AS "observationsCiphertext",
        p.emergency_revision AS "emergencyRevision",p.observations_revision AS "observationsRevision"
      FROM platform.students s LEFT JOIN platform.student_private_data p
        ON p.organization_id=s.organization_id AND p.student_id=s.id
      ORDER BY s.organization_id,s.id
    `);

    let copiedEmergency = 0;
    let copiedObservations = 0;
    for (const row of sourceRows) {
      const emergencyCiphertext = row.emergencyCiphertext ?? (row.emergencyContact === null ? null :
        encryptStudentPrivateText(row.emergencyContact, row.organizationId, row.id, 'emergency_contact'));
      const observationsCiphertext = row.observationsCiphertext ?? (row.observations === null ? null :
        encryptStudentPrivateText(row.observations, row.organizationId, row.id, 'observations'));
      if (row.emergencyContact !== null && decryptStudentPrivateText(emergencyCiphertext, row.organizationId, row.id, 'emergency_contact') !== row.emergencyContact) {
        throw new Error('A cópia cifrada do contato de emergência não corresponde à origem.');
      }
      if (row.observations !== null && decryptStudentPrivateText(observationsCiphertext, row.organizationId, row.id, 'observations') !== row.observations) {
        throw new Error('A cópia cifrada das observações não corresponde à origem.');
      }
      if (row.emergencyContact !== null && row.emergencyCiphertext === null) copiedEmergency++;
      if (row.observations !== null && row.observationsCiphertext === null) copiedObservations++;
      if (emergencyCiphertext !== null || observationsCiphertext !== null) {
        await transaction.execute(sql`
          INSERT INTO platform.student_private_data
            (organization_id,student_id,emergency_contact_ciphertext,observations_ciphertext,emergency_revision,observations_revision)
          VALUES (${row.organizationId},${row.id},${emergencyCiphertext},${observationsCiphertext},
            ${emergencyCiphertext === null ? 0 : Math.max(1, Number(row.emergencyRevision ?? 0))},
            ${observationsCiphertext === null ? 0 : Math.max(1, Number(row.observationsRevision ?? 0))})
          ON CONFLICT (organization_id,student_id) DO UPDATE SET
            emergency_contact_ciphertext=COALESCE(platform.student_private_data.emergency_contact_ciphertext,excluded.emergency_contact_ciphertext),
            observations_ciphertext=COALESCE(platform.student_private_data.observations_ciphertext,excluded.observations_ciphertext),
            emergency_revision=CASE WHEN platform.student_private_data.emergency_contact_ciphertext IS NULL
              AND excluded.emergency_contact_ciphertext IS NOT NULL THEN greatest(1,excluded.emergency_revision)
              ELSE platform.student_private_data.emergency_revision END,
            observations_revision=CASE WHEN platform.student_private_data.observations_ciphertext IS NULL
              AND excluded.observations_ciphertext IS NOT NULL THEN greatest(1,excluded.observations_revision)
              ELSE platform.student_private_data.observations_revision END,
            updated_at=now()
        `);
      }
    }

    const { rows: verifiedRows } = await transaction.execute<Row>(sql`
      SELECT s.organization_id AS "organizationId",s.id,s.emergency_contact AS "emergencyContact",s.observations,
        p.emergency_contact_ciphertext AS "emergencyCiphertext",p.observations_ciphertext AS "observationsCiphertext",
        p.emergency_revision AS "emergencyRevision",p.observations_revision AS "observationsRevision"
      FROM platform.students s LEFT JOIN platform.student_private_data p
        ON p.organization_id=s.organization_id AND p.student_id=s.id
      ORDER BY s.organization_id,s.id
    `);
    if (verifiedRows.length !== sourceRows.length) throw new Error('Contagem de alunos mudou durante o backfill.');
    for (const row of verifiedRows) {
      if (row.emergencyContact !== null && decryptStudentPrivateText(row.emergencyCiphertext, row.organizationId, row.id, 'emergency_contact') !== row.emergencyContact) {
        throw new Error('A verificação do contato de emergência falhou.');
      }
      if (row.observations !== null && decryptStudentPrivateText(row.observationsCiphertext, row.organizationId, row.id, 'observations') !== row.observations) {
        throw new Error('A verificação das observações falhou.');
      }
      if (row.emergencyContact !== null && row.emergencyCiphertext === null) throw new Error('Contato de emergência sem cópia cifrada.');
      if (row.observations !== null && row.observationsCiphertext === null) throw new Error('Observações sem cópia cifrada.');
    }
    const emergencyCount = verifiedRows.filter(row => row.emergencyContact !== null).length;
    const observationsCount = verifiedRows.filter(row => row.observations !== null).length;
    await transaction.execute(sql`DELETE FROM platform_migrations.student_private_data_backfill`);
    await transaction.execute(sql`
      INSERT INTO platform_migrations.student_private_data_backfill
        (singleton,student_count,emergency_count,observations_count,source_digest,ciphertext_digest)
      VALUES (true,${verifiedRows.length},${emergencyCount},${observationsCount},
        ${digestRows(verifiedRows, 'source')},${digestRows(verifiedRows, 'ciphertext')})
    `);
    return { batches: verifiedRows.length ? 1 : 0, copiedEmergency, copiedObservations };
  });
}
