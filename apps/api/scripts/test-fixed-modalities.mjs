import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql } from '@platform/database';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { SchoolContent } from '../src/modules/martial-arts/content/service.ts';
import { Students } from '../src/modules/martial-arts/students/service.ts';
import { Classes } from '../src/modules/martial-arts/classes/service.ts';
import { Enrollments } from '../src/modules/martial-arts/enrollments/service.ts';
import { Progression } from '../src/modules/martial-arts/progression/service.ts';
import { planQuery } from '../src/modules/martial-arts/finance/contracts.ts';
import { Finance } from '../src/modules/martial-arts/finance/service.ts';
import { Inquiries } from '../src/modules/martial-arts/inquiries/service.ts';
import { StoreCatalog, productInput, productUpdate } from '../src/modules/martial-arts/store/catalog.ts';
import { connect, domains, required, settings, verifyTarget, withClient } from '../../../packages/database/scripts/config.mjs';
import { officialModalities, provisionFixedModalities } from '../../../packages/database/scripts/fixed-modalities.mjs';

if (process.env.NODE_ENV !== 'test' || process.env.PLATFORM_DB_CLUSTER !== 'test') throw new Error('Somente bancos _test isolados.');
process.env.AUTH_SECRET = Buffer.alloc(32, 9).toString('base64url');

const db = new DatabaseService();
const content = new SchoolContent(db);
const students = new Students(db);
const classes = new Classes(db);
const enrollments = new Enrollments(db);
const progression = new Progression(db);
const finance = new Finance(db);
const inquiries = new Inquiries(db);
const catalog = new StoreCatalog(db);
const org = randomUUID(), other = randomUUID(), actor = randomUUID();
const dbClient = db.connections.martialArts.db;
const school = { homepageHeroMediaId: null, aboutSchoolMediaId: null, trialClassMediaId: null, revision: 0, name: 'Escola sintética', introduction: '', history: '', philosophy: '', valuesText: '',
  homepageText: '', telephone: null, whatsapp: null, email: null, address: null, socialUrl: null, socialLinks: [],
  businessHours: '', timezone: 'America/Sao_Paulo', experimentalEnabled: true, published: true };
const legacyInput = { revision: 0, slug: 'teste-historico', name: 'Teste', summary: 'Resumo de ensaio',
  description: '', history: '', benefits: '', audience: '', displayOrder: 0, active: true, published: true };
const studentInput = { revision: 0, fullName: 'Aluno sintético', preferredName: null, dateOfBirth: '2000-01-01',
  phone: null, email: null, enrollmentDate: null, emergencyContact: null, observations: null, status: 'active' };

try {
  await content.saveSettings(org, actor, school);
  await catalog.publicSettings(org, true, 0);
  const legacy = await content.createDiscipline(org, actor, legacyInput);
  const student = await students.save(org, null, actor, studentInput);
  const instructorInput = { revision: 0, name: 'Professor sintético', biography: '', qualifications: '',
    graduation: '', phone: null, email: null, platformUserId: null, active: true, published: true,
    disciplineIds: [String(legacy.id)] };
  const instructor = await content.saveInstructor(org, null, actor, instructorInput);
  const classInput = { revision: 0, disciplineId: String(legacy.id), name: 'Turma histórica', minAge: null,
    maxAge: null, experienceLevel: null, capacity: 20, location: null, active: true, publicSchedule: true,
    instructorIds: [instructor.id], sessions: [{ weekday: 1, startsAt: '10:00', endsAt: '11:00' }] };
  const oldClass = await classes.save(org, null, actor, classInput);
  const oldEnrollment = await enrollments.save(org, null, actor, { revision: 0, studentId: student.id,
    disciplineId: String(legacy.id), startDate: '2026-01-01', endDate: null, status: 'active',
    observations: null, classIds: [oldClass.id] });
  const { rows: [session] } = await dbClient.execute(sql`
    INSERT INTO platform.class_sessions (organization_id, class_id, session_date, starts_at, ends_at)
    VALUES (${org}, ${oldClass.id}, current_date, '10:00', '11:00') RETURNING id
  `);
  await dbClient.execute(sql`INSERT INTO platform.attendance (organization_id, session_id, student_id, status, updated_by)
    VALUES (${org}, ${session.id}, ${student.id}, 'present', ${actor})`);

  const level = await progression.saveLevel(org, null, actor, { revision: 0, disciplineId: String(legacy.id),
    name: 'Nível sintético histórico', displayOrder: 0, color: null, minimumMonths: null,
    minimumAttendance: null, criteria: null, active: true });
  await progression.promote(org, actor, { revision: 0, studentId: student.id, disciplineId: String(legacy.id),
    newLevelId: level.id, promotionDate: '2026-01-01', instructorId: null, examResult: null,
    notes: null, eventType: 'initial' });
  const oldExam = await progression.saveExam(org, null, actor, { revision: 0, disciplineId: String(legacy.id),
    date: '2026-02-01', location: null, notes: null });
  await progression.participant(org, oldExam.id, actor, { revision: 0, studentId: student.id,
    result: 'pending', observations: null });

  const inquiryInput = { organizationId: org, submissionKey: randomUUID(), name: 'Interessado sintético',
    phone: '+5511999990000', email: null, disciplineId: String(legacy.id), classId: null,
    preferredDate: null, preferredSchedule: null, message: null, guardianName: null, guardianPhone: null,
    privacyAccepted: true, honeypot: '' };
  await inquiries.submit(inquiryInput);
  const oldInquiry = (await inquiries.list(org, 1)).items[0];

  const oldPlan = await finance.savePlan(org, null, actor, { revision: 0, name: 'Plano sintético',
    description: '', priceCents: 15000, intervalMonths: 1, status: 'active', audience: 'both', availableForEnrollment: true, modalities: [{ disciplineId: String(legacy.id), weeklyLessons: 2 }] });
  const charge = await finance.issue(org, actor, { studentId: student.id, kind: 'other', description: 'Cobrança sintética',
    originalCents: 1500, discountCents: 0, discountReason: null, dueDate: '2030-01-01' });
  const payment = await finance.pay(org, String(charge.id), actor, { revision: 1, amountCents: 500,
    date: '2026-01-01', method: 'pix', reference: null, notes: null });

  const category = await catalog.createCategory(org, { name: 'Categoria sintética' });
  const product = await catalog.createProduct(org, productInput.parse({ categoryId: category.id,
    name: 'Produto histórico sintético', slug: 'produto-historico-sintetico', disciplineIds: [String(legacy.id)],
    priceCents: 10000, featured: false, publicOrderable: false,
    sellables: [{ sku: 'SINTETICO-001', attributes: {} }] }));
  await catalog.visibility(org, product.id, { active: true, published: true, revision: 1 });
  assert.equal((await catalog.publicProducts(org, '', 1)).items.length, 1, 'Produto fica público antes de arquivar a modalidade antiga.');

  const target = settings(domains.find(({ name }) => name === 'martial-arts'));
  const first = await withClient(connect(target.database, target.migrator, required(`PLATFORM_${target.env}_MIGRATOR_PASSWORD`)), async client => {
    await verifyTarget(client, target.database);
    await client.query('BEGIN');
    try { const rows = await provisionFixedModalities(client, org); await client.query('COMMIT'); return rows; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
  });
  const second = await withClient(connect(target.database, target.migrator, required(`PLATFORM_${target.env}_MIGRATOR_PASSWORD`)), async client => {
    await verifyTarget(client, target.database);
    await client.query('BEGIN');
    try { const rows = await provisionFixedModalities(client, org); await client.query('COMMIT'); return rows; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
  });
  assert.deepEqual(second.map(row => row.id), first.map(row => row.id), 'Provisionamento idempotente mantém os mesmos IDs.');
  assert.deepEqual(first.map(row => row.slug).sort(), officialModalities.map(row => row.slug).sort());

  const official = await content.disciplines(org, false);
  const publicModalities = await content.disciplines(org, true);
  assert.equal(official.length, 3, 'O cadastro histórico continua acessível no painel.');
  assert.equal(official.filter(row => row.official).length, 2);
  assert.deepEqual(publicModalities.map(row => row.name), ['Krav Maga Bukan', 'Shen Zhen Tao']);
  const archived = official.find(row => row.id === legacy.id);
  assert.equal(archived.active, false);
  assert.equal(archived.published, false);
  assert.equal((await catalog.publicProducts(org, '', 1)).items.length, 0, 'Produto ligado somente à modalidade histórica deixa de aparecer na loja.');
  assert.equal((await catalog.publicCategories(org)).length, 0);

  const fixed = first;
  const officialIds = new Map(fixed.map(row => [row.slug, String(row.id)]));
  await assert.rejects(() => content.createDiscipline(org, actor, { ...legacyInput, revision: 0, slug: 'terceira', name: 'Terceira' }), /somente as modalidades oficiais/);
  for (const row of fixed) {
    const base = { revision: Number(row.revision), slug: row.slug, name: row.name, summary: '', description: '',
      history: '', benefits: '', audience: '', displayOrder: 0, active: true, published: true };
    await assert.rejects(() => content.updateDiscipline(org, String(row.id), actor, { ...base, name: 'Nome alterado', slug: 'nome-alterado' }), /fixos/);
    await assert.rejects(() => content.updateDiscipline(org, String(row.id), actor, { ...base, active: false }), /fixos/);
    await content.updateDiscipline(org, String(row.id), actor, { ...base, description: 'Texto sintético editável', revision: Number(row.revision) });
  }
  await assert.rejects(() => dbClient.execute(sql`DELETE FROM platform.disciplines WHERE organization_id=${org} AND id=${officialIds.get('krav-maga-bukan')}`));
  await assert.rejects(() => dbClient.execute(sql`INSERT INTO platform.disciplines (organization_id,slug,name) VALUES (${org},'terceira','Terceira')`));

  const otherModalities = [];
  for (const [index, name] of ['Modalidade extra A', 'Modalidade extra B', 'Modalidade extra C'].entries()) {
    otherModalities.push(await content.createDiscipline(other, actor, { revision: 0, slug: `modalidade-extra-${index + 1}`,
      name, summary: '', description: '', history: '', benefits: '', audience: '', displayOrder: index,
      active: true, published: true }));
  }
  assert.equal((await content.disciplines(other, true)).length, 3, 'Outras organizações continuam com modalidades genéricas.');

  const secondStudent = await students.save(org, null, actor, { ...studentInput, fullName: 'Segundo aluno sintético' });
  await assert.rejects(() => enrollments.save(org, null, actor, { revision: 0, studentId: secondStudent.id,
    disciplineId: String(legacy.id), startDate: '2026-01-01', endDate: null, status: 'active',
    observations: null, classIds: [] }));
  await assert.rejects(() => classes.save(org, null, actor, { ...classInput, revision: 0, name: 'Turma nova histórica' }));
  await assert.rejects(() => progression.saveLevel(org, null, actor, { revision: 0, disciplineId: String(legacy.id),
    name: 'Nível novo histórico', displayOrder: 1, color: null, minimumMonths: null,
    minimumAttendance: null, criteria: null, active: true }));
  await assert.rejects(() => finance.savePlan(org, null, actor, { revision: 0, name: 'Plano novo histórico',
    description: '', priceCents: 15000, intervalMonths: 1, status: 'active', audience: 'both', availableForEnrollment: true, modalities: [{ disciplineId: String(legacy.id), weeklyLessons: 2 }] }));
  await assert.rejects(() => catalog.createProduct(org, productInput.parse({ categoryId: category.id,
    name: 'Produto novo histórico', slug: 'produto-novo-historico', disciplineIds: [String(legacy.id)],
    priceCents: 10000, sellables: [{ sku: 'SINTETICO-002', attributes: {} }] })));
  await assert.rejects(() => inquiries.submit({ ...inquiryInput, submissionKey: randomUUID() }));

  const enrollmentUpdate = await enrollments.save(org, oldEnrollment.id, actor, { revision: 1, studentId: student.id,
    disciplineId: String(legacy.id), startDate: '2026-01-01', endDate: null, status: 'suspended',
    observations: 'Registro histórico mantido', classIds: [oldClass.id] });
  assert.equal(enrollmentUpdate.id, oldEnrollment.id, 'Matrícula histórica continua editável.');
  await classes.save(org, oldClass.id, actor, { ...classInput, revision: 1, name: 'Turma histórica revisada' });
  await assert.rejects(() => classes.save(org, oldClass.id, actor, { ...classInput, revision: 2,
    disciplineId: officialIds.get('krav-maga-bukan') }), /não pode ser trocada/);
  await assert.rejects(() => content.saveInstructor(org, null, actor, { ...instructorInput, revision: 0,
    name: 'Novo professor histórico' }));
  await content.saveInstructor(org, instructor.id, actor, { ...instructorInput, revision: 1, biography: 'Perfil atualizado' });
  await finance.savePlan(org, oldPlan.id, actor, { revision: 1, name: 'Plano sintético revisado', description: '',
    priceCents: 15000, intervalMonths: 1, status: 'active', audience: 'both', availableForEnrollment: true, modalities: [{ disciplineId: String(legacy.id), weeklyLessons: 2 }] });
  await catalog.updateProduct(org, product.id, productUpdate.parse({ categoryId: category.id,
    disciplineIds: [], name: 'Produto histórico revisado', summary: '', description: 'Descrição atualizada',
    priceCents: 10000, featured: false, publicOrderable: false, active: true, revision: 2 }));
  assert.equal((await content.instructors(org, false)).find(row => row.id === instructor.id).disciplineIds.includes(String(legacy.id)), true);
  assert.equal((await finance.plans(org, planQuery.parse({}))).items.find(row => row.id === oldPlan.id).modalities.some(item => item.disciplineId === String(legacy.id)), true);
  const { rows: [productLink] } = await dbClient.execute(sql`SELECT count(*)::int AS total FROM platform.store_product_disciplines WHERE organization_id=${org} AND product_id=${product.id} AND discipline_id=${legacy.id}`);
  assert.equal(productLink.total, 1);
  assert.equal((await inquiries.list(org, 1)).items.some(row => row.id === oldInquiry.id), true);
  assert.equal((await progression.history(org, student.id, String(legacy.id))).events.length, 1);
  await finance.pay(org, String(charge.id), actor, { revision: 2, amountCents: 1000,
    date: '2026-01-02', method: 'pix', reference: null, notes: 'Operação histórica preservada' });
  const { rows: [historicCounts] } = await dbClient.execute(sql`
    SELECT
      (SELECT count(*)::int FROM platform.attendance a JOIN platform.class_sessions s ON s.organization_id=a.organization_id AND s.id=a.session_id JOIN platform.classes c ON c.organization_id=s.organization_id AND c.id=s.class_id WHERE c.organization_id=${org} AND c.discipline_id=${legacy.id}) AS attendance,
      (SELECT count(*)::int FROM platform.graduation_exams WHERE organization_id=${org} AND discipline_id=${legacy.id}) AS exams,
      (SELECT count(*)::int FROM platform.payments WHERE organization_id=${org} AND charge_id=${charge.id}) AS payments,
      (SELECT count(*)::int FROM platform.charges WHERE organization_id=${org} AND id=${charge.id}) AS charges
  `);
  assert.deepEqual(historicCounts, { attendance: 1, exams: 1, payments: 2, charges: 1 });

  const officialStudentEnrollments = [];
  for (const [slug, id] of officialIds) {
    officialStudentEnrollments.push(await enrollments.save(org, null, actor, { revision: 0, studentId: student.id,
      disciplineId: id, startDate: '2026-01-01', endDate: null, status: 'active', observations: null, classIds: [] }));
    const officialLevel = await progression.saveLevel(org, null, actor, { revision: 0, disciplineId: id,
      name: `Nível sintético ${slug}`, displayOrder: 0, color: null, minimumMonths: null,
      minimumAttendance: null, criteria: null, active: true });
    const exam = await progression.saveExam(org, null, actor, { revision: 0, disciplineId: id,
      date: '2026-04-01', location: null, notes: null });
    await progression.participant(org, exam.id, actor, { revision: 0, studentId: student.id,
      result: 'pending', observations: null });
    await progression.promote(org, actor, { revision: 0, studentId: student.id, disciplineId: id,
      newLevelId: officialLevel.id, promotionDate: '2026-03-01', instructorId: null, examResult: null,
      notes: null, eventType: 'initial' });
  }
  assert.equal(officialStudentEnrollments.length, 2);
  assert.equal((await enrollments.list(org, 1)).items.filter(row => row.studentId === student.id).length, 3);
  for (const id of officialIds.values()) assert.equal((await progression.history(org, student.id, id)).events.length, 1);
  console.log('Modalidades fixas: provisionamento idempotente, restrições, isolamento, publicação e preservação histórica verificados em PostgreSQL _test.');
} finally {
  await db.onApplicationShutdown();
}
