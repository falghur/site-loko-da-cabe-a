import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from '@platform/database';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { Assessments } from '../src/modules/martial-arts/assessments/service.ts';
import { templateInput } from '../src/modules/martial-arts/assessments/contracts.ts';
import { Inquiries } from '../src/modules/martial-arts/inquiries/service.ts';

assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.PLATFORM_DB_CLUSTER, 'test');
const database = new DatabaseService();
const db = database.connections.martialArts.db;
const assessments = new Assessments(database);
const inquiries = new Inquiries(database);
const [org, other, actor, inquiry, discipline, question, follow] = Array.from({ length: 7 }, randomUUID);
const key = randomBytes(32).toString('base64url');
try {
  const { rows: [target] } = await db.execute(sql`SELECT current_database() AS name`);
  assert.equal(target.name, 'martial_arts_test');
  await db.execute(sql`
    INSERT INTO platform.disciplines (organization_id,id,name,slug)
    VALUES (${org},${discipline},'Modalidade sintética','sintetica')
  `);
  await db.execute(sql`
    INSERT INTO platform.experimental_inquiries
      (organization_id,id,name,phone,status,discipline_id,guardian_name,guardian_phone,submission_key)
    VALUES (${org},${inquiry},'Visitante sintético','+5542999999999','attended',
      ${discipline},'Responsável sintético','+5542999999998',${randomUUID()})
  `);
  const template = templateInput.parse({
    revision: 0, privacyNotice: 'Aviso sintético v1', retentionDays: 30,
    questions: [
      { id: question, label: 'Pergunta de teste?', kind: 'boolean', active: true, required: true },
      { id: follow, label: 'Complemento sintético', kind: 'short', active: true, required: true,
        condition: { questionId: question, equals: true } },
    ],
  });
  assert.equal(await assessments.template(org), null);
  assert.equal((await assessments.saveTemplate(org, actor, template)).version, 1);
  assert.equal((await assessments.template(org)).publicEnabled, false);
  await assert.rejects(() => assessments.setPublic(org, actor, 1, true, true), /Chave ativa/);
  process.env.MARTIAL_ARTS_ASSESSMENT_KEYS = JSON.stringify({ synthetic: key });
  process.env.MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY = 'synthetic';
  await assert.rejects(() => assessments.issue(org, inquiry, actor), /desabilitada/);
  await assessments.setPublic(org, actor, 1, true, true);
  const expired = await assessments.issue(org, inquiry, actor);
  await db.execute(sql`UPDATE platform.assessments SET expires_at=now()-interval '1 minute'
    WHERE organization_id=${org} AND id=${expired.id}`);
  await assert.rejects(() => assessments.publicTemplate(org, expired.token), /indisponível/);
  const revoked = await assessments.issue(org, inquiry, actor);
  await assessments.revoke(org, inquiry, revoked.id, actor);
  await assert.rejects(() => assessments.publicTemplate(org, revoked.token), /indisponível/);

  const issued = await assessments.issue(org, inquiry, actor);
  assert.equal((await assessments.publicTemplate(org, issued.token)).privacyNotice, 'Aviso sintético v1');
  await assert.rejects(() => assessments.publicTemplate(other, issued.token), /indisponível/);
  const submission = { respondent: 'guardian', privacyAccepted: true, answers: { [question]: false, [follow]: 'Omitido' } };
  await assert.rejects(() => assessments.submit(org, issued.token, { ...submission, respondent: 'student' }), /responsável/);
  await assert.rejects(() => assessments.submit(org, issued.token, { ...submission, answers: { [question]: true } }), /obrigatórias/);
  await assessments.submit(org, issued.token, submission);
  await assert.rejects(() => assessments.submit(org, issued.token, submission), /indisponível/);
  const saved = await assessments.reviewDetail(org, inquiry, issued.id, actor);
  assert.deepEqual(saved.answers.answers, { [question]: false });
  await assessments.review(org, inquiry, issued.id, actor, 'Precaução sintética', true);
  await assert.rejects(() => assessments.reviewDetail(other, inquiry, issued.id, actor), /indisponível/);
  const { rows: [encrypted] } = await db.execute(sql`SELECT token_hash AS token,answers_ciphertext AS sealed,
    precautions_ciphertext AS precautions FROM platform.assessments WHERE organization_id=${org} AND id=${issued.id}`);
  assert.equal(encrypted.token, null);
  assert.ok(encrypted.sealed.startsWith('synthetic.'));
  assert.ok(!encrypted.precautions.includes('Precaução sintética'));

  await assessments.setPublic(org, actor, 2, false, false);
  assert.equal((await assessments.template(org)).policyApproved, true);
  await assessments.recordManually(org, inquiry, actor, submission);
  await assessments.saveTemplate(org, actor, { ...template, revision: 3, privacyNotice: 'Aviso sintético v2',
    questions: [{ ...template.questions[0], label: 'Texto da segunda versão' }] });
  assert.equal((await assessments.template(org)).publicEnabled, false);
  assert.equal((await assessments.reviewDetail(org, inquiry, issued.id, actor)).questions[0].label, 'Pergunta de teste?');

  const converted = await inquiries.convert(org, inquiry, actor, { revision: 1, dateOfBirth: '2000-01-01',
    startDate: '2026-01-01', disciplineId: discipline, classIds: [] });
  assert.ok(converted.studentId);
  assert.equal((await assessments.list(org, inquiry)).find(item => item.id === issued.id).version, 1);
  await assert.rejects(() => assessments.assignedPrecautions(org, converted.studentId, actor), /não autorizado/);
  const { rows: [instructor] } = await db.execute(sql`INSERT INTO platform.instructors
    (organization_id,name,platform_user_id) VALUES (${org},'Instrutor sintético',${actor}) RETURNING id`);
  const { rows: [classroom] } = await db.execute(sql`INSERT INTO platform.classes
    (organization_id,discipline_id,name,capacity) VALUES (${org},${discipline},'Turma sintética',10) RETURNING id`);
  await db.execute(sql`INSERT INTO platform.class_instructors VALUES (${org},${classroom.id},${instructor.id})`);
  await db.execute(sql`INSERT INTO platform.enrollment_classes (organization_id,enrollment_id,class_id)
    VALUES (${org},${converted.enrollmentId},${classroom.id})`);
  assert.deepEqual(await assessments.assignedPrecautions(org, converted.studentId, actor), { precautions: 'Precaução sintética' });
  await db.execute(sql`UPDATE platform.assessments SET submitted_at=now()-interval '31 days'
    WHERE organization_id=${org} AND id=${issued.id}`);
  assert.ok((await assessments.eraseExpired(org, actor)).erased >= 1);
  await assert.rejects(() => assessments.reviewDetail(org, inquiry, issued.id, actor), /indisponível/);
  console.log('Avaliações: política, versões, token, responsável, criptografia, conversão, escopo e retenção verificados.');
} finally {
  await database.onApplicationShutdown();
}
