import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFile, mkdir, mkdtemp, writeFile, unlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("Portal browser tests require isolated _test databases.");
const core = settings(domains[0]), school = settings(domains[2]);
const workspace = resolve(import.meta.dirname, "../../..");
const testMediaRoot=process.env.MEDIA_STORAGE_ROOT??"/var/lib/platform/media";
const org = randomUUID(), otherOrg = randomUUID(), adminId = randomUUID(), readerId = randomUUID(), role = `portal_fixture_${randomUUID()}`, readerRole = `portal_reader_fixture_${randomUUID()}`;
const otherEventId = randomUUID();
const adultId = randomUUID(), minorId = randomUUID(), siblingId = randomUUID(), otherStudentId = randomUUID();
const guardianId = randomUUID(), secondGuardianId = randomUUID(), independentGuardianId = randomUUID(), noEnrollmentGuardianId = randomUUID();
const disciplineId = randomUUID(), secondDisciplineId = randomUUID(), otherDisciplineId = randomUUID();
const kravClassId = randomUUID(), sztClassId = randomUUID(), kravLevelOldId = randomUUID(), kravLevelCurrentId = randomUUID();
const sztLevelOldId = randomUUID(), sztLevelCurrentId = randomUUID(), kravInitialEventId = randomUUID(), kravPromotionEventId = randomUUID();
const sztInitialEventId = randomUUID(), sztPromotionEventId = randomUUID();
const adminEmail = `${adminId}@example.test`, readerEmail = `${readerId}@example.test`, adultEmail = `${adultId}@example.test`, minorEmail = `${minorId}@example.test`, siblingEmail = `${siblingId}@example.test`;
const guardianEmail = `${guardianId}@example.test`, secondGuardianEmail = `${secondGuardianId}@example.test`, independentGuardianEmail = `${independentGuardianId}@example.test`;
const noEnrollmentGuardianEmail = `${noEnrollmentGuardianId}@example.test`;
const adminPassword = randomBytes(24).toString("base64url"), readerPassword = randomBytes(24).toString("base64url");
const portalPassword = "PortalAlunoTeste1234!", minorPassword = "PortalMenorTeste1234!", guardianPassword = "PortalResponsavel1234!", secondGuardianPassword = "SegundoResponsavel1234!", independentGuardianPassword = "ResponsavelIndependente1234!";
const noEnrollmentGuardianPassword = "ResponsavelSemAluno1234!";
const passwordHash = await hashAdminPassword(adminPassword), readerHash = await hashAdminPassword(readerPassword);
const bridge = randomBytes(32).toString("base64url"), adminBridge = randomBytes(32).toString("base64url"), authSecret = randomBytes(32).toString("base64url");
const adminOrigin = "http://admin.localhost:5173", publicOrigin = "http://localhost:4322", apiOrigin = "http://127.0.0.1:3000";
const root = `/admin/martial-arts/${org}/portal-access`;
const adminCertificateRoot = `/admin/martial-arts/${org}/certificates`;
const schoolToday = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const dateOffset = (days) => { const [year, month, day] = schoolToday.split("-").map(Number); return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10); };
const weekdayFor = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
const nextKravDate = dateOffset(1), nextSztDate = dateOffset(2);
const presentSessionId = randomUUID(), absentSessionId = randomUUID(), excusedSessionId = randomUUID();
const minorChargeId = randomUUID(), siblingChargeId = randomUUID(), minorPaymentId = randomUUID(), reversedPaymentId = randomUUID();
const combinedPlanId = randomUUID(), minorStudentPlanId = randomUUID(), adultStudentPlanId = randomUUID(), adultChargeId = randomUUID();
const replacementPlanId = randomUUID(), independentPlanId = randomUUID(), unrelatedChargeId = randomUUID();
const adultPartialPaymentId = randomUUID(), adultFinalPaymentId = randomUUID();
const categoryId = randomUUID(), productId = randomUUID(), sellableId = randomUUID(), storeSaleId = randomUUID();
const cancelledSessionId = randomUUID(), futureSessionId = randomUUID(), unmarkedSessionId = randomUUID(), lateSessionId = randomUUID();
const libraryCategoryId=randomUUID(), libraryKravId=randomUUID(), librarySztId=randomUUID(), libraryOldId=randomUUID(), libraryClassId=randomUUID(), libraryChildId=randomUUID(), libraryDraftId=randomUUID(), libraryArchivedId=randomUUID(), libraryMediaId=randomUUID(), libraryVideoId=randomUUID(), childInitialEventId=randomUUID(), siblingInitialEventId=randomUUID();
let libraryUploadId=randomUUID();
const chapterTest=process.env.CHAPTER_TEST==="1" && process.env.CURRICULUM_ONLY==="1";
const secondVideoId=randomUUID(),secondVideoKey=randomUUID().replaceAll("-","")+"-optimized.mp4";
const libraryVideoKey=`${randomUUID().replaceAll("-","")}-optimized.mp4`;
const children = [];
let browser;

async function withDb(target, callback) {
  const domain = target === core ? "CORE" : "MARTIAL_ARTS";
  return withClient(connect(target.database, target.migrator, required(`PLATFORM_${domain}_MIGRATOR_PASSWORD`)), async (client) => {
    await verifyTarget(client, target.database);
    return callback(client);
  });
}

async function setup() {
  await mkdir(testMediaRoot, { recursive: true, mode: 0o700 });
  await withDb(core, async (db) => {
    await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Escola Portal Sintética','martial_arts'),($2,'Outra Escola Portal Sintética','martial_arts')", [org, otherOrg]);
    await db.query("INSERT INTO platform.permissions(key) VALUES ('martial_arts.portal.manage') ON CONFLICT DO NOTHING");
    await db.query("INSERT INTO platform.permissions(key) VALUES ('martial_arts.content.manage') ON CONFLICT DO NOTHING");
    await db.query("INSERT INTO platform.permissions(key) VALUES ('martial_arts.charges.manage') ON CONFLICT DO NOTHING");
    await db.query("INSERT INTO platform.permissions(key) VALUES ('martial_arts.charges.read') ON CONFLICT DO NOTHING");
    await db.query("INSERT INTO platform.permissions(key) VALUES ('martial_arts.events.read'),('martial_arts.events.manage'),('martial_arts.events.attendance') ON CONFLICT DO NOTHING");
    await db.query("INSERT INTO platform.permissions(key) VALUES ('martial_arts.certificates.read'),('martial_arts.certificates.manage') ON CONFLICT DO NOTHING");
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [role]);
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [readerRole]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.portal.manage')", [role]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.content.manage')", [role]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.graduation.manage')", [role]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.charges.manage')", [role]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.charges.read')", [role]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.events.read'),($1,'martial_arts.events.manage'),($1,'martial_arts.events.attendance')", [role]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.certificates.read'),($1,'martial_arts.certificates.manage')", [role]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.certificates.read')", [readerRole]);
    if (beltsOnly || curriculumOnly) {
      for (const permission of ['students.sensitive.read','students.sensitive.manage','classes.manage','inquiries.read','inquiries.manage','classes.read','settings.read','settings.manage','plans.read','plans.manage','enrollments.manage','enrollments.read','payments.manage','payments.read','guardians.read','reports.read','attendance.read','graduation.read','students.read','instructors.read','disciplines.read','exams.read','exams.manage']) {
        await db.query("INSERT INTO platform.permissions(key) VALUES ($1) ON CONFLICT DO NOTHING",['martial_arts.'+permission]);
        await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,$2)",[role,'martial_arts.'+permission]);
      }
    }
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Admin Portal Sintético',$2,$3)", [adminId, adminEmail, passwordHash]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Leitor Portal Sintético',$2,$3)", [readerId, readerEmail, readerHash]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [adminId, org, role]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [readerId, org, readerRole]);
  });
  await withDb(school, async (db) => {
    await db.query("INSERT INTO platform.school_settings(organization_id,name,updated_by) VALUES ($1,'Escola sintética',$2)",[org,adminId]);
    await db.query("INSERT INTO platform.training_library_settings(organization_id,updated_by) VALUES ($1,$2)",[org,adminId]);
    await db.query(`INSERT INTO platform.disciplines(organization_id,id,slug,name) VALUES
      ($1,$2,'krav-maga-bukan','Krav Maga Bukan'),($1,$3,'shen-zhen-tao','Shen Zhen Tao'),
      ($4,$5,'modalidade-outra-escola','Modalidade de outra escola')`, [org, disciplineId, secondDisciplineId, otherOrg, otherDisciplineId]);
    await db.query(`INSERT INTO platform.students(organization_id,id,full_name,date_of_birth,phone,email)
      VALUES ($1,$2,'Aluno Adulto Portal Sintético','1998-02-01','+5541999990101',$3),
             ($1,$4,'Aluno Menor Portal Sintético','2015-04-01','+5541999990102',$5),
             ($1,$6,'Irmão Portal Sintético','2012-08-01','+5541999990104',$7)`, [org, adultId, adultEmail, minorId, minorEmail, siblingId, siblingEmail]);
    await db.query("INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES ($1,$2,'Aluno de Outra Escola Sintética','1997-03-01')", [otherOrg, otherStudentId]);
    await db.query(`INSERT INTO platform.charges(organization_id,id,student_id,kind,description,original_cents,discount_cents,discount_reason,discount_source,discount_snapshot,due_date,created_by)
      VALUES ($1,$2,$3,'other','Cobrança sintética parcial',10000,1000,NULL,'family',
        '{"familyGroupId":"00000000-0000-0000-0000-000000000001","familyGroupName":"Família Sintética","discountPercent":10}'::jsonb,$4,$5),
        ($1,$6,$7,'other','Cobrança sintética do irmão',20000,0,NULL,'none',NULL,$4,$5)`,
    [org, minorChargeId, minorId, schoolToday, adminId, siblingChargeId, siblingId]);
    await db.query(`INSERT INTO platform.payments(organization_id,id,charge_id,amount_cents,payment_date,method,created_by,reversed_at,reversed_by,reversal_reason)
      VALUES ($1,$2,$3,4000,$4,'pix',$5,NULL,NULL,NULL),($1,$6,$3,1000,$4,'cash',$5,now(),$5,'Estorno sintético')`,
    [org, minorPaymentId, minorChargeId, schoolToday, adminId, reversedPaymentId]);
    await db.query(`INSERT INTO platform.financial_plans(organization_id,id,name,price_cents,interval_months) VALUES ($1,$2,'Plano combinado vigente sintético',30000,1)`, [org, combinedPlanId]);
    await db.query(`INSERT INTO platform.student_plans(organization_id,id,student_id,plan_id,agreed_cents,interval_months,starts_on,due_day)
      VALUES ($1,$2,$3,$4,17500,1,$5,10)`, [org, minorStudentPlanId, minorId, combinedPlanId, schoolToday]);
    await db.query(`INSERT INTO platform.student_plan_modalities(organization_id,student_plan_id,discipline_id,discipline_name,weekly_lessons)
      VALUES ($1,$2,$3,'Krav Maga Bukan',2),($1,$2,$4,'Shen Zhen Tao',1)`, [org, minorStudentPlanId, disciplineId, secondDisciplineId]);
    await db.query(`INSERT INTO platform.store_categories(organization_id,id,name) VALUES ($1,$2,'Categoria financeira sintética')`, [org, categoryId]);
    await db.query(`INSERT INTO platform.store_products(organization_id,id,category_id,name,slug,price_cents) VALUES ($1,$2,$3,'Kimono associado sintético','kimono-associado-sintetico',5000)`, [org, productId, categoryId]);
    await db.query(`INSERT INTO platform.store_sellables(organization_id,id,product_id,sku,physical) VALUES ($1,$2,$3,'SKU-PORTAL-SINTETICO',1)`, [org, sellableId, productId]);
    await db.query(`INSERT INTO platform.store_sales(organization_id,id,operation_key,student_id,charge_id,net_cents,created_by)
      VALUES ($1,$2,$3,$4,$5,20000,$6)`, [org, storeSaleId, randomUUID(), siblingId, siblingChargeId, adminId]);
    await db.query(`INSERT INTO platform.store_sale_items(organization_id,sale_id,sellable_id,name,sku,attributes,quantity,unit_cents)
      VALUES ($1,$2,$3,'Kimono associado sintético','SKU-PORTAL-SINTETICO','{}',1,20000)`, [org, storeSaleId, sellableId]);
    await db.query("INSERT INTO platform.guardians(organization_id,id,name,phone,email) VALUES ($1,$2,'Responsável Portal Sintético','+5541999990103',$3)", [org, guardianId, guardianEmail]);
    await db.query("INSERT INTO platform.guardians(organization_id,id,name,phone,email) VALUES ($1,$2,'Segundo Responsável Portal Sintético','+5541999990105',$3)", [org, secondGuardianId, secondGuardianEmail]);
    await db.query("INSERT INTO platform.guardians(organization_id,id,name,phone,email) VALUES ($1,$2,'Responsável Independente Portal Sintético','+5541999990106',$3)", [org, independentGuardianId, independentGuardianEmail]);
    await db.query("INSERT INTO platform.guardians(organization_id,id,name,phone,email) VALUES ($1,$2,'Responsável sem aluno Portal Sintético','+5541999990107',$3)", [org, noEnrollmentGuardianId, noEnrollmentGuardianEmail]);
    await db.query(`INSERT INTO platform.student_guardians(organization_id,student_id,guardian_id,relationship,authorized_contact,responsible_payer)
      VALUES ($1,$2,$3,'responsável',true,true),($1,$4,$3,'responsável',true,true),($1,$2,$5,'responsável',true,false),
        ($1,$2,$6,'pagador',false,true)`, [org, minorId, guardianId, siblingId, secondGuardianId, independentGuardianId]);
    await db.query(`INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status)
      VALUES ($1,$2,$3,'2025-01-10','active'),($1,$2,$4,'2025-02-10','active'),
        ($1,$5,$3,'2025-01-10','active'),($1,$5,$4,'2025-02-10','active'),
        ($1,$6,$3,'2025-02-10','active')`, [org, adultId, disciplineId, secondDisciplineId, minorId, siblingId]);
    await db.query(`INSERT INTO platform.classes(organization_id,id,discipline_id,name,capacity,location)
      VALUES ($1,$2,$3,'Turma Sintética KMB',20,'Sala sintética'),($1,$4,$5,'Turma Sintética SZT',20,'Sala sintética')`,
    [org, kravClassId, disciplineId, sztClassId, secondDisciplineId]);
    await db.query(`INSERT INTO platform.enrollment_classes(organization_id,enrollment_id,class_id)
      SELECT $1::uuid,e.id,$3::uuid FROM platform.enrollments e WHERE e.organization_id=$1 AND e.student_id=$2 AND e.discipline_id=$4
      UNION ALL SELECT $1::uuid,e.id,$5::uuid FROM platform.enrollments e WHERE e.organization_id=$1 AND e.student_id=$2 AND e.discipline_id=$6`,
    [org, adultId, kravClassId, disciplineId, sztClassId, secondDisciplineId]);
    await db.query(`INSERT INTO platform.class_weekly_sessions(organization_id,class_id,weekday,starts_at,ends_at)
      VALUES ($1,$2,$3,'18:00','19:00'),($1,$4,$5,'19:00','20:00')`,
    [org, kravClassId, weekdayFor(nextKravDate), sztClassId, weekdayFor(nextSztDate)]);
    await db.query(`INSERT INTO platform.class_sessions(organization_id,id,class_id,session_date,starts_at,ends_at,status)
      VALUES ($1,$2,$3,$4,'00:00','00:30','scheduled'),($1,$5,$3,$4,'00:01','00:30','scheduled'),
        ($1,$6,$3,$4,'00:02','00:30','scheduled'),($1,$7,$3,$4,'00:03','00:30','cancelled'),
        ($1,$8,$3,$4,'23:58','23:59','scheduled'),($1,$9,$3,$4,'00:04','00:30','scheduled'),
        ($1,$10,$11,$4,'00:00','00:30','scheduled')`,
    [org, presentSessionId, kravClassId, schoolToday, absentSessionId, excusedSessionId, cancelledSessionId, futureSessionId, unmarkedSessionId, lateSessionId, sztClassId]);
    await db.query(`INSERT INTO platform.attendance(organization_id,session_id,student_id,status,updated_by)
      VALUES ($1,$2,$3,'present',$4),($1,$5,$3,'absent',$4),($1,$6,$3,'excused',$4),
        ($1,$7,$3,'absent',$4),($1,$8,$3,'present',$4),($1,$9,$3,'late',$4)`,
    [org, presentSessionId, adultId, adminId, absentSessionId, excusedSessionId, cancelledSessionId, futureSessionId, lateSessionId]);
    await db.query(`INSERT INTO platform.progression_levels(organization_id,id,discipline_id,name,display_order,color)
      VALUES ($1,$2,$3,'Faixa Branca',1,'#ffffff'),($1,$4,$3,'Faixa Amarela',2,'#f5d742'),
        ($1,$5,$6,'Nível 1',1,'#ffffff'),($1,$7,$6,'Nível 2',2,'#263a72')`,
    [org, kravLevelOldId, disciplineId, kravLevelCurrentId, sztLevelOldId, secondDisciplineId, sztLevelCurrentId]);
    await db.query(`INSERT INTO platform.progression_events(organization_id,id,student_id,discipline_id,new_level_id,promotion_date,actor_id,event_type)
      VALUES ($1,$2,$3,$4,$5,'2025-01-10',$6,'initial'),($1,$7,$3,$4,$8,'2026-02-02',$6,'promotion'),
        ($1,$9,$3,$10,$11,'2025-02-10',$6,'initial'),($1,$12,$3,$10,$13,'2026-03-03',$6,'promotion')`,
    [org, kravInitialEventId, adultId, disciplineId, kravLevelOldId, adminId, kravPromotionEventId, kravLevelCurrentId,
      sztInitialEventId, secondDisciplineId, sztLevelOldId, sztPromotionEventId, sztLevelCurrentId]);
    await db.query(`INSERT INTO platform.progression_current(organization_id,student_id,discipline_id,level_id,event_id)
      VALUES ($1,$2,$3,$4,$5),($1,$2,$6,$7,$8)`,
    [org, adultId, disciplineId, kravLevelCurrentId, kravPromotionEventId, secondDisciplineId, sztLevelCurrentId, sztPromotionEventId]);
    await db.query(`INSERT INTO platform.progression_events(organization_id,id,student_id,discipline_id,new_level_id,promotion_date,actor_id,event_type)
      VALUES ($1,$2,$3,$4,$5,$6,$7,'initial'),($1,$8,$9,$4,$5,$6,$7,'initial')`,
    [org, childInitialEventId, minorId, disciplineId, kravLevelCurrentId, schoolToday, adminId, siblingInitialEventId, siblingId]);
    await db.query(`INSERT INTO platform.progression_current(organization_id,student_id,discipline_id,level_id,event_id)
      VALUES ($1,$2,$3,$4,$5),($1,$6,$3,$4,$7)`, [org, minorId, disciplineId, kravLevelCurrentId, childInitialEventId, siblingId, siblingInitialEventId]);
    await db.query("UPDATE platform.enrollments SET status='suspended' WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3", [org, siblingId, disciplineId]);
    await db.query(`INSERT INTO platform.training_library_categories(organization_id,id,slug,name,created_by,updated_by)
      VALUES ($1,$2,'tecnica-sintetica','Técnica sintética',$3,$3)`, [org, libraryCategoryId, adminId]);
    await db.query(`INSERT INTO platform.training_materials(organization_id,id,category_id,title,description,content_markdown,audience,state,display_order,created_by,updated_by,published_at)
      VALUES ($1,$2,$3,'Material Krav atual sintético','Krav privado','## Técnica\n- defesa **básica**','adult','published',1,$4,$4,now()),
        ($1,$5,$3,'Material SZT atual sintético','SZT privado','Sequência segura','all','published',2,$4,$4,now()),
        ($1,$6,$3,'Graduação antiga sintética','Faixa anterior autorizada','Antiga','all','published',3,$4,$4,now()),
        ($1,$7,$3,'Material de turma sintético','Somente turma associada','Privado da turma','all','published',4,$4,$4,now()),
        ($1,$8,$3,'Material infantil sintético','Faixa infantil','Infantil','child','published',5,$4,$4,now()),
        ($1,$9,$3,'Rascunho privado sintético','','Rascunho','all','draft',6,$4,$4,NULL),
        ($1,$10,$3,'Material arquivado sintético','','Arquivado','all','archived',7,$4,$4,NULL)`,
    [org,libraryKravId,libraryCategoryId,adminId,librarySztId,libraryOldId,libraryClassId,libraryChildId,libraryDraftId,libraryArchivedId]);
    await db.query(`INSERT INTO platform.training_material_targets(organization_id,material_id,discipline_id,graduation_id,class_id)
      VALUES ($1,$2,$3,$4,NULL),($1,$5,$6,$7,NULL),($1,$8,$3,$9,NULL),($1,$10,$3,$4,$11),($1,$12,$3,$4,NULL),($1,$13,$3,$4,NULL),($1,$14,$3,$4,NULL)`,
    [org,libraryKravId,disciplineId,kravLevelCurrentId,librarySztId,secondDisciplineId,sztLevelCurrentId,libraryOldId,kravLevelOldId,libraryClassId,kravClassId,libraryChildId,libraryDraftId,libraryArchivedId]);
    await db.query(`INSERT INTO platform.video_media(organization_id,id,source_type,visibility,title,state,video_key,output_bytes,duration_seconds,width,height,source_bytes,created_by,updated_by)
      VALUES ($1,$2,'upload','training_library','Vídeo privado de teste','ready',$3,12,12,16,16,12,$4,$4)`, [org,libraryVideoId,libraryVideoKey,adminId]);
    await db.query(`INSERT INTO platform.training_material_assets(organization_id,id,material_id,asset_type,display_name,original_name,video_media_id,mime_type,byte_size,created_by)
      VALUES ($1,$2,$3,'video','Vídeo privado','video.mp4',$4,'video/mp4',12,$5)`, [org,libraryMediaId,librarySztId,libraryVideoId,adminId]);
  });
  const videoRoot = resolve(testMediaRoot, "martial-arts-videos");
  await mkdir(videoRoot,{recursive:true,mode:0o700});
  if(chapterTest){
    const first=await readFile("/qa-video/1.mp4"),second=await readFile("/qa-video/2.mp4");
    await writeFile(resolve(videoRoot,libraryVideoKey),first,{mode:0o600});
    await writeFile(resolve(videoRoot,secondVideoKey),second,{mode:0o600});
    await withDb(school,async db=>{
      await db.query("UPDATE platform.training_materials SET content_markdown=$3 WHERE organization_id=$1 AND id=$2",[org,librarySztId,"[V1] 00:02 Primeiro trecho\n[V2] 00:05 Segundo trecho"]);
      await db.query("UPDATE platform.video_media SET output_bytes=$3,source_bytes=$3,width=64,height=64 WHERE organization_id=$1 AND id=$2",[org,libraryVideoId,first.length]);
      await db.query("UPDATE platform.training_material_assets SET byte_size=$3 WHERE organization_id=$1 AND id=$2",[org,libraryMediaId,first.length]);
      await db.query(`INSERT INTO platform.video_media(organization_id,id,source_type,visibility,title,state,video_key,output_bytes,duration_seconds,width,height,source_bytes,created_by,updated_by)
        VALUES ($1,$2,'upload','training_library','Segundo vídeo privado','ready',$3,$4,12,64,64,$4,$5,$5)`,[org,secondVideoId,secondVideoKey,second.length,adminId]);
      await db.query(`INSERT INTO platform.training_material_assets(organization_id,material_id,asset_type,display_name,original_name,video_media_id,mime_type,byte_size,created_by,display_order)
        VALUES ($1,$2,'video','Segundo vídeo','segundo.mp4',$3,'video/mp4',$4,$5,1)`,[org,librarySztId,secondVideoId,second.length,adminId]);
    });
  }else await writeFile(resolve(videoRoot,libraryVideoKey),Buffer.from("0123456789ab"),{mode:0o600});
}

function start(command, args, cwd, extra = {}) {
  const child = spawn(command, args, { cwd: resolve(workspace, cwd), env: {
    ...process.env, ...(curriculumOnly ? {MARTIAL_ARTS_ASSESSMENT_KEYS:JSON.stringify({qa:randomBytes(32).toString("base64url")}),MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY:"qa"}:{}), NODE_ENV: "test", PLATFORM_DB_CLUSTER: "test", AUTH_SECRET: authSecret, AUTH_BRIDGE_KEY: bridge,
    AUTH_ORIGIN: "http://automotive.localhost:5173", ADMIN_AUTH_ORIGIN: adminOrigin,
    ADMIN_AUTH_BRIDGE_KEY: adminBridge, ADMIN_AUTH_API_TARGET: apiOrigin,
    MARTIAL_ARTS_APP_ORIGIN: publicOrigin, MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: org,
    MARTIAL_ARTS_PUBLIC_API_ORIGIN: apiOrigin, ...extra,
  }, stdio: "inherit" });
  children.push(child);
  return child;
}

async function ready(url) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) }).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Service did not become ready: ${url}`);
}

async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit"); const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
    child.kill("SIGTERM");
    try { await exited; } finally { clearTimeout(timer); }
  }
}

async function adminCall(page, path, method = "GET", body) {
  return page.evaluate(async (input) => {
    const identity = await (await fetch("/auth/me", { cache: "no-store" })).json();
    const headers = { "X-CSRF-Token": identity.csrf };
    const init = { method: input.method, credentials: "same-origin", cache: "no-store", headers };
    if (input.method !== "GET") { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(input.body ?? {}); }
    const response = await fetch(input.path, init);
    return { status: response.status, json: await response.json().catch(() => null) };
  }, { path, method, body });
}

async function portalCall(page, path, method = "GET", body) {
  return page.evaluate(async (input) => {
    const identity = await (await fetch("/api/portal/auth/me", { cache: "no-store" })).json();
    const headers = { "X-CSRF-Token": identity.csrf };
    const init = { method: input.method, credentials: "same-origin", cache: "no-store", headers };
    if (input.body !== undefined) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(input.body); }
    const response = await fetch(input.path, init);
    return { status: response.status, json: await response.json().catch(() => null) };
  }, { path, method, body });
}

async function activate(page, invitationUrl, password) {
  await page.goto(invitationUrl);
  await page.getByRole("heading", { name: "Ativar acesso" }).waitFor();
  await page.getByLabel(/Crie uma senha/).fill(password);
  await page.getByLabel("Repita a senha").fill(password);
  await page.getByRole("button", { name: "Ativar acesso" }).click();
  await page.waitForURL(publicOrigin + "/portal/");
  await page.getByRole("heading", { name: /^(Olá|Bom treino),/ }).waitFor();
}

function invitation(accesses, recipientName, recipientEmail) {
  return { recipientName, recipientEmail, recipientUsername: null, identityVerified: true, accesses };
}
function studentGrant(studentId, child = false) {
  return { kind: "student", studentId, guardianId: null, personalAccess: true, academicAccess: true,
    financialAccess: false, childAccountAuthorized: child, relationshipVerified: false };
}

async function cleanup() {
  await withDb(core, async (db) => {
    await db.query("DELETE FROM platform.portal_access_events WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_invitation_access WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_access WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_invitations WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_accounts WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.sessions WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.memberships WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.users WHERE id=ANY($1) OR email=ANY($2)", [[adminId, readerId], [adminEmail, readerEmail, adultEmail, minorEmail, siblingEmail, guardianEmail, secondGuardianEmail, independentGuardianEmail, noEnrollmentGuardianEmail]]);
    await db.query("DELETE FROM platform.role_permissions WHERE role_key=$1", [role]);
    await db.query("DELETE FROM platform.role_permissions WHERE role_key=$1", [readerRole]);
    await db.query("DELETE FROM platform.roles WHERE key=$1", [role]);
    await db.query("DELETE FROM platform.roles WHERE key=$1", [readerRole]);
    if (pushOnly) await db.query("DELETE FROM platform.portal_push_settings WHERE organization_id=ANY($1)",[[org,otherOrg]]);
    await db.query("DELETE FROM platform.organizations WHERE id=ANY($1)", [[org, otherOrg]]);
  });
  await withDb(school, async (db) => {
    const certificateFiles = (await db.query("SELECT storage_key FROM platform.school_certificates WHERE organization_id=$1", [org])).rows.map(row => row.storage_key).filter(key => /^[a-f0-9]{32}-certificate\.pdf$/.test(key));
    for (const key of certificateFiles) await unlink(resolve(testMediaRoot,key)).catch(() => undefined);
    await db.query("DELETE FROM platform.certificate_progression_links WHERE organization_id=$1",[org]);
    await db.query("DELETE FROM platform.school_certificate_events WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.school_certificates WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.school_certificate_templates WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.school_event_registration_events WHERE organization_id=$1 AND event_id=$2", [otherOrg,otherEventId]);
    await db.query("DELETE FROM platform.school_event_registrations WHERE organization_id=$1 AND event_id=$2", [otherOrg,otherEventId]);
    await db.query("DELETE FROM platform.school_events WHERE organization_id=$1 AND id=$2", [otherOrg,otherEventId]);
    const eventChargeIds=(await db.query("SELECT charge_id FROM platform.school_event_registrations WHERE organization_id=$1 AND charge_id IS NOT NULL",[org])).rows.map(row=>row.charge_id);
    await db.query("DELETE FROM platform.finance_events WHERE organization_id=$1 AND resource_type='charge' AND resource_id=ANY($2)",[org,eventChargeIds]);
    await db.query("UPDATE platform.school_event_registrations SET charge_id=NULL WHERE organization_id=$1",[org]);
    await db.query("DELETE FROM platform.school_event_registration_events WHERE organization_id=$1",[org]);
    await db.query("DELETE FROM platform.school_event_registrations WHERE organization_id=$1",[org]);
    for(const table of ["material_placements","card_portrait_events","card_portraits"]) await db.query("DELETE FROM platform."+table+" WHERE organization_id=$1",[org]);
    await db.query("DELETE FROM platform.school_events WHERE organization_id=$1",[org]);
    if(eventChargeIds.length)await db.query("DELETE FROM platform.charges WHERE organization_id=$1 AND id=ANY($2)",[org,eventChargeIds]);
    await db.query("DELETE FROM platform.achievement_award_events WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.student_achievement_awards WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.achievement_definitions WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.student_assessment_events WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.student_assessments WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.academic_assessment_templates WHERE organization_id=$1", [org]);
    if(curriculumOnly){
      for(const table of ["curriculum_events","curriculum_views","curricula","exam_clearances","class_instructors","instructor_disciplines","instructors"]){
        await db.query("DELETE FROM platform."+table+" WHERE organization_id=$1",[org]);
      }
    }
    await db.query("DELETE FROM platform.training_library_exemptions WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.training_library_policy_events WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.training_session_exercises WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.training_sessions WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.training_routine_exercises WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.training_routine_targets WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.training_routines WHERE organization_id=$1", [org]);
    for(const table of ["experimental_inquiry_events","experimental_inquiries","experimental_inquiry_limits","experience_feedback","collective_challenges","study_questions","study_acknowledgments","study_preferences","school_referrals"])
      await db.query("DELETE FROM platform."+table+" WHERE organization_id=$1",[org]);
    await db.query("DELETE FROM platform.study_list WHERE organization_id=$1",[org]);
    await db.query("DELETE FROM platform.training_playback WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.training_material_history WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.training_material_assets WHERE organization_id=$1 AND material_id=ANY($2)", [org,[libraryKravId,librarySztId,libraryOldId,libraryClassId,libraryChildId,libraryDraftId,libraryArchivedId,libraryUploadId]]);
    await db.query("DELETE FROM platform.video_processing_jobs WHERE organization_id=$1 AND media_id=ANY($2)", [org,[libraryVideoId,secondVideoId]]);
    await db.query("DELETE FROM platform.video_events WHERE organization_id=$1 AND media_id=ANY($2)", [org,[libraryVideoId,secondVideoId]]);
    await db.query("DELETE FROM platform.video_media WHERE organization_id=$1 AND id=ANY($2)", [org,[libraryVideoId,secondVideoId]]);
    await db.query("DELETE FROM platform.training_materials WHERE organization_id=$1 AND id=ANY($2)", [org,[libraryKravId,librarySztId,libraryOldId,libraryClassId,libraryChildId,libraryDraftId,libraryArchivedId,libraryUploadId]]);
    await db.query("DELETE FROM platform.training_library_categories WHERE organization_id=$1 AND id=$2", [org,libraryCategoryId]);
    await db.query("DELETE FROM platform.training_library_settings WHERE organization_id=$1", [org]);
    if(curriculumOnly){
      await db.query("DELETE FROM platform.school_editorial_versions WHERE organization_id=$1",[org]);
      await db.query("DELETE FROM platform.financial_plan_disciplines WHERE organization_id=$1 AND plan_id=$2",[org,combinedPlanId]);
    }
    await db.query("DELETE FROM platform.school_settings WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_period_reconciliations WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_notifications WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.announcement_contact_actions WHERE organization_id=$1",[org]);
    await db.query("DELETE FROM platform.portal_announcements WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_announcement_settings WHERE organization_id=$1", [org]);
    if(curriculumOnly){
      await db.query("DELETE FROM platform.finance_events WHERE organization_id=$1 AND actor_id=$2",[org,adminId]);
      await db.query("DELETE FROM platform.payments WHERE organization_id=$1 AND charge_id=ANY($2)",[org,[minorChargeId,siblingChargeId]]);
      await db.query("DELETE FROM platform.charge_period_history WHERE organization_id=$1 AND student_plan_id=$2",[org,minorStudentPlanId]);
      await db.query("DELETE FROM platform.charges WHERE organization_id=$1 AND student_plan_id=$2",[org,minorStudentPlanId]);
      await db.query("DELETE FROM platform.student_plan_enrollments WHERE organization_id=$1 AND student_plan_id=$2",[org,minorStudentPlanId]);
      await db.query("DELETE FROM platform.expense_versions WHERE organization_id=$1 AND actor_id=$2",[org,adminId]);
      await db.query("DELETE FROM platform.payment_batches WHERE organization_id=$1 AND actor_id=$2",[org,adminId]);
    }
    await db.query("DELETE FROM platform.payments WHERE organization_id=$1 AND id=ANY($2)", [org, [minorPaymentId, reversedPaymentId]]);
    await db.query("DELETE FROM platform.store_sale_items WHERE organization_id=$1 AND sale_id=$2", [org, storeSaleId]);
    await db.query("DELETE FROM platform.store_sales WHERE organization_id=$1 AND id=$2", [org, storeSaleId]);
    await db.query("DELETE FROM platform.charges WHERE organization_id=$1 AND id=ANY($2)", [org, [minorChargeId, siblingChargeId, unrelatedChargeId]]);
    await db.query("DELETE FROM platform.payments WHERE organization_id=$1 AND id=ANY($2)", [org,[adultPartialPaymentId,adultFinalPaymentId]]);
    await db.query("DELETE FROM platform.charge_period_history WHERE organization_id=$1 AND student_plan_id=$2", [org,adultStudentPlanId]);
    await db.query("DELETE FROM platform.charges WHERE organization_id=$1 AND id=$2", [org,adultChargeId]);
    await db.query("DELETE FROM platform.student_plan_enrollments WHERE organization_id=$1 AND student_plan_id=ANY($2)", [org,[adultStudentPlanId,replacementPlanId,independentPlanId]]);
    await db.query("DELETE FROM platform.student_plan_modalities WHERE organization_id=$1 AND student_plan_id=ANY($2)", [org,[adultStudentPlanId,replacementPlanId,independentPlanId]]);
    await db.query("DELETE FROM platform.student_plans WHERE organization_id=$1 AND id=ANY($2)", [org,[adultStudentPlanId,replacementPlanId,independentPlanId]]);
    await db.query("DELETE FROM platform.student_plan_modalities WHERE organization_id=$1 AND student_plan_id=$2", [org, minorStudentPlanId]);
    await db.query("DELETE FROM platform.student_plans WHERE organization_id=$1 AND id=$2", [org, minorStudentPlanId]);
    await db.query("DELETE FROM platform.financial_plans WHERE organization_id=$1 AND id=$2", [org, combinedPlanId]);
    await db.query("DELETE FROM platform.store_sellables WHERE organization_id=$1 AND id=$2", [org, sellableId]);
    await db.query("DELETE FROM platform.store_products WHERE organization_id=$1 AND id=$2", [org, productId]);
    await db.query("DELETE FROM platform.store_categories WHERE organization_id=$1 AND id=$2", [org, categoryId]);
    await db.query("DELETE FROM platform.portal_contract_requests WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.attendance_events WHERE organization_id=$1 AND student_id=$2", [org, adultId]);
    await db.query("DELETE FROM platform.attendance WHERE organization_id=$1 AND student_id=$2", [org, adultId]);
    await db.query("DELETE FROM platform.class_sessions WHERE organization_id=$1 AND class_id=ANY($2)", [org, [kravClassId, sztClassId]]);
    await db.query("DELETE FROM platform.enrollment_classes WHERE organization_id=$1 AND enrollment_id IN (SELECT id FROM platform.enrollments WHERE organization_id=$1 AND student_id=ANY($2))", [org, [adultId, minorId, siblingId]]);
    await db.query("DELETE FROM platform.class_weekly_sessions WHERE organization_id=$1 AND class_id=ANY($2)", [org, [kravClassId, sztClassId]]);
    await db.query("DELETE FROM platform.classes WHERE organization_id=$1 AND id=ANY($2)", [org, [kravClassId, sztClassId]]);
    await db.query("DELETE FROM platform.progression_current WHERE organization_id=$1 AND student_id=ANY($2)", [org,[adultId,minorId,siblingId]]);
    await db.query("DELETE FROM platform.progression_events WHERE organization_id=$1 AND student_id=ANY($2)", [org,[adultId,minorId,siblingId]]);
    if (beltsOnly || curriculumOnly) {
      await db.query("DELETE FROM platform.exam_participants WHERE organization_id=$1",[org]);
      await db.query("DELETE FROM platform.graduation_exams WHERE organization_id=$1",[org]);
      await db.query("DELETE FROM platform.fixed_modalities WHERE organization_id=$1",[org]);
      await db.query("DELETE FROM platform.student_events WHERE organization_id=$1",[org]);
      await db.query("DELETE FROM platform.progression_levels WHERE organization_id=$1",[org]);
    }
    await db.query("DELETE FROM platform.progression_levels WHERE organization_id=$1 AND id=ANY($2)", [org, [kravLevelOldId, kravLevelCurrentId, sztLevelOldId, sztLevelCurrentId]]);
    await db.query("DELETE FROM platform.enrollment_status_history WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.enrollments WHERE organization_id=$1 AND student_id=ANY($2)", [org, [adultId, minorId, siblingId]]);
    await db.query("DELETE FROM platform.student_guardians WHERE organization_id=$1 AND student_id=ANY($2)", [org, [adultId, minorId, siblingId]]);
    await db.query("DELETE FROM platform.students WHERE (organization_id=$1 AND id=ANY($2)) OR (organization_id=$3 AND id=$4)", [org, [adultId, minorId, siblingId], otherOrg, otherStudentId]);
    await db.query("DELETE FROM platform.guardians WHERE organization_id=$1 AND id=ANY($2)", [org, [guardianId, secondGuardianId, independentGuardianId, noEnrollmentGuardianId]]);
    await db.query("DELETE FROM platform.disciplines WHERE (organization_id=$1 AND id=ANY($2)) OR (organization_id=$3 AND id=$4)",
      [org, [disciplineId, secondDisciplineId], otherOrg, otherDisciplineId]);
  });
  const rateHash=createHmac("sha256",authSecret).update(`certificate-verify:certificate-rate-${org}`).digest("hex");
  await withDb(core,async db=>db.query("DELETE FROM platform.login_limits WHERE key_hash=$1",[rateHash]));
  if(chapterTest) await unlink(resolve(testMediaRoot,"martial-arts-videos",secondVideoKey)).catch(()=>undefined);
  await unlink(resolve(testMediaRoot,"martial-arts-videos",libraryVideoKey)).catch(()=>undefined);
}

const curriculumOnly = process.env.CURRICULUM_ONLY === "1";
const beltsOnly = process.env.OFFICIAL_BELTS_ONLY === '1';
const beltsComplete = Symbol('belts-complete');
const emailOnly = process.env.PORTAL_EMAIL_TEST_ONLY === "1";
const emailComplete = Symbol("email-complete");
const pushOnly = process.env.PORTAL_PUSH_TEST_ONLY === "1";
const goal16c0FocusedComplete = Symbol("goal16c0-focused-complete");
const fakePushConfig = {
  PORTAL_PUSH_ENABLED:"true", PORTAL_PUSH_VAPID_PUBLIC_KEY:"B"+"A".repeat(86),
  PORTAL_PUSH_VAPID_PRIVATE_KEY:"A".repeat(43), PORTAL_PUSH_VAPID_SUBJECT:"mailto:portal@example.test",
};
try {
  await setup();
  start(process.execPath, ["--import", "tsx", "src/main.ts"], "apps/api",
    emailOnly ? { EMAIL_TRANSPORT:"mailpit", MARTIAL_ARTS_EMAIL_FROM:"school@example.test" } :
    pushOnly ? fakePushConfig : {PORTAL_PUSH_ENABLED:"false"});
  start(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", "5173"], "apps/admin");
  if(curriculumOnly) start(process.execPath, ["node_modules/astro/bin/astro.mjs","dev","--host","0.0.0.0"], "apps/martial-arts-web");
  else start("pnpm", ["--filter", "@platform/martial-arts-web", "dev"], "", { MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: org });
  await Promise.all([ready(apiOrigin + "/health/ready"), ready(adminOrigin + "/login"), ready(publicOrigin + "/portal/login/")]);

  const { chromium } = createRequire(process.env.PLAYWRIGHT_PACKAGE_PATH ?? "/opt/browser/package.json")("playwright-core");
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const adminPage = await adminContext.newPage();
  await adminPage.goto(adminOrigin + (curriculumOnly?"/martial-arts":"/login"));
  await adminPage.getByLabel("E-mail").fill(adminEmail);
  await adminPage.getByLabel("Senha").fill(adminPassword);
  await adminPage.getByRole("button", { name: "Entrar", exact: true }).click();
  await adminPage.getByRole("navigation", { name: "Navegação principal" }).waitFor();
  if (curriculumOnly) {
    const {checkCurricula}=await import("./test-curricula.mjs");
    if(process.env.CASH_ONLY!=='1')await checkCurricula({adminId,otherOrg,readerId,readerRole,libraryMediaId,librarySztId,withCore:fn=>withDb(core,fn),withSchool:fn=>withDb(school,fn),org,adminCall,page:adminPage,browser,adultId,minorId,siblingId,
      otherStudentId,disciplineId,secondDisciplineId,kravClassId,kravLevelCurrentId,kravLevelOldId,sztLevelCurrentId,libraryKravId,
      root,invitation,studentGrant,adultEmail,guardianEmail,guardianId,activate,portalPassword,guardianPassword,
      publicOrigin,adminOrigin,portalCall,schoolToday,readerEmail,readerPassword});
    {
      const {checkCash}=await import("./test-cash.mjs");
      await checkCash({withSchool:fn=>withDb(school,fn),minorId,minorStudentPlanId,disciplineId,adminCall,adminPage,org,otherOrg,guardianId,secondGuardianId,minorChargeId,siblingChargeId,schoolToday,kravClassId,adminOrigin});
      const {checkEditorial}=await import("./test-editorial.mjs");
      await checkEditorial({adminPage,adminCall,adminOrigin,publicOrigin,apiOrigin,org,otherOrg,combinedPlanId,disciplineId,secondDisciplineId,withSchool:fn=>withDb(school,fn)});
    }
    throw beltsComplete;
  }
  if (beltsOnly) {
    const {checkBelts}=await import('./test-official-belts.mjs');
    await checkBelts({withSchool: fn=>withDb(school,fn),dateOffset,org,otherOrg,adminId,adminCall,adminPage,browser,
      disciplineId,secondDisciplineId,adultId,minorId,otherStudentId,kravLevelCurrentId,sztLevelCurrentId,
      root,invitation,studentGrant,adultEmail,guardianEmail,guardianId,activate,portalPassword,guardianPassword,
      publicOrigin,adminOrigin,portalCall,schoolToday,readerEmail,readerPassword});
    throw beltsComplete;
  }
  if (emailOnly) {
    const batch = await adminCall(adminPage, root + "/invitations", "POST", { invitations: [
      invitation([studentGrant(adultId)], "Aluno sintético", adultEmail),
    ] });
    assert.equal(batch.status, 201);
    await adminContext.close();
    const member = await browser.newPage({ viewport: { width: 375, height: 850 } });
    await activate(member, batch.json.items[0].invitationUrl, portalPassword);
    const visitor = await browser.newPage({ viewport: { width: 320, height: 800 } });
    const inbox = async () => {
      const body = await (await fetch("http://mailpit:8025/api/v1/messages")).json();
      return body.messages.filter(item => item.To.some(to => to.Address === adultEmail));
    };
    const link = async count => {
      for (let i = 0; i < 50; i++) {
        const messages = await inbox();
        if (messages.length === count) {
          const email = await (await fetch("http://mailpit:8025/api/v1/message/" + messages[0].ID)).json();
          const url = email.Text.match(/http:\/\/localhost:4322\/portal\/recuperar-acesso\/#\S+/)?.[0];
          assert.ok(url && email.HTML.includes('href="' + url + '"'));
          return url;
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw new Error("Mailpit did not receive expected email");
    };
    const request = async identifier => {
      await visitor.goto(publicOrigin + "/portal/login/");
      await visitor.getByText("Esqueci minha senha").click();
      await visitor.getByLabel("E-mail ou usuário").fill(identifier);
      assert.ok(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await visitor.getByRole("button", {name:"Enviar link de recuperação"}).click();
      await visitor.getByRole("heading", {name:"Confira seu e-mail"}).waitFor();
    };
    await request(otherStudentId + "@example.test");
    assert.equal((await inbox()).length, 0);
    await request(adultEmail);
    const reset = await link(1);
    const digest = createHash("sha256").update(new URL(reset).hash.slice(1)).digest("hex");
    await withDb(core, async db => {
      await db.query("BEGIN");
      try {
        const rejected = async scope => {
          const result = await db.query("SELECT platform.reset_portal_password_by_email($1,$2,$3) AS subject",
            [scope, digest, passwordHash]);
          assert.ok(result.rows[0].subject === null);
        };
        await rejected(otherOrg);
        await db.query("UPDATE platform.portal_accounts SET status='suspended',suspended_at=now(),suspended_by=$1 WHERE email_link_digest=$2", [adminId,digest]);
        await rejected(org);
        await db.query("UPDATE platform.portal_accounts SET status='active',suspended_at=NULL,suspended_by=NULL,email_link_expires_at=now()-interval '1 second' WHERE email_link_digest=$1", [digest]);
        await rejected(org);
      } finally { await db.query("ROLLBACK"); }
    });
    await visitor.goto(reset);
    const replacement = randomBytes(24).toString("base64url") + "Aa1!";
    await visitor.getByLabel(/Nova senha \(/).fill(replacement);
    assert.ok(!visitor.url().includes("#"));
    await visitor.getByLabel("Repita a senha").fill(replacement);
    await visitor.getByRole("button", {name:"Salvar nova senha"}).click();
    await visitor.waitForURL(publicOrigin + "/portal/login/?recuperado=1");
    assert.equal(await member.evaluate(async () => (await fetch("/api/portal/auth/me")).status),401);
    const replay = await fetch(publicOrigin + "/api/portal/auth/recovery/complete", {
      method:"POST", headers:{"Content-Type":"application/json",Origin:publicOrigin},
      body:JSON.stringify({token:new URL(reset).hash.slice(1),password:replacement}),
    });
    assert.equal(replay.status,401);
    await visitor.getByLabel("E-mail ou usuário").fill(adultEmail);
    await visitor.getByLabel("Senha", {exact:true}).fill(replacement);
    await visitor.getByRole("button", {name:"Entrar"}).click();
    await visitor.getByRole("heading", {name:/^Bom treino,/}).waitFor();
    console.info("Portal email recovery Chromium + Mailpit + PostgreSQL passed.");
    throw emailComplete;
  }
  if (process.env.CERTIFICATE_UNICODE_TEST === "1") {
    const eventRoot = `/admin/martial-arts/${org}/events`;
    const names = ["João Gonçalves", "Luís Antônio", "Márcia Conceição de Albuquerque e Silva Ferreira dos Santos"];
    const sampleText = "“Ação, graduação, participação e conclusão” – turma — Δ.";
    const wrappedText = [
      sampleText,
      "Participação confirmada na primeira linha.",
      "Graduação registrada para a modalidade.",
      "Concluída a atividade escolar planejada.",
      "Registro validado pela escola responsável.",
      "Presença confirmada e documentação emitida.",
      "Atividade concluída com os dados preservados.",
      "Finalização oficial da participação do aluno.",
    ].join("\n");
    const dateTime = (days, hour) => `${dateOffset(days)}T${hour}:00:00-03:00`;

    const optionsRequests = [];
    adminPage.on("request", request => {
      if (new URL(request.url()).pathname === `${eventRoot}/options`) optionsRequests.push(request);
    });
    const networkOptions = adminPage.waitForResponse(response => new URL(response.url()).pathname === `${eventRoot}/options`);
    await adminPage.goto(adminOrigin + "/martial-arts/events");
    await adminPage.getByRole("heading", { name: "Eventos", exact: true }).waitFor();
    const optionsResponse = await networkOptions;
    assert.equal(optionsResponse.status(), 200, `Vite proxy options response: ${optionsResponse.status()}`);
    assert.equal(optionsResponse.request().method(), "GET");
    assert.equal(new URL(optionsResponse.url()).origin, adminOrigin, "Chromium receives the options response through the same-origin Admin proxy");
    const proxiedOptions = await optionsResponse.json();
    for (const key of ["disciplines", "levels", "classes", "students"]) assert.ok(Array.isArray(proxiedOptions[key]), `proxy response includes ${key} array`);
    assert.ok(proxiedOptions.disciplines.some(item => item.id === disciplineId), `modalities missing from proxied JSON: ${JSON.stringify(proxiedOptions)}`);
    assert.ok(proxiedOptions.levels.some(item => item.id === kravLevelCurrentId), `graduations missing from proxied JSON: ${JSON.stringify(proxiedOptions)}`);
    const adminSessionCookie = (await adminContext.cookies(adminOrigin)).find(({ name }) => name === "platform_admin_auth_session");
    assert.ok(adminSessionCookie, "authenticated Chromium session cookie is present for direct API comparison");
    const directApiResponse = await fetch(`${apiOrigin}${eventRoot}/options`, { headers: {
      Origin: adminOrigin,
      "x-auth-bridge": adminBridge,
      Cookie: `${adminSessionCookie.name}=${adminSessionCookie.value}`,
    } });
    assert.equal(directApiResponse.status, 200, "API options endpoint responds independently of the Vite proxy");
    assert.deepEqual(await directApiResponse.json(), proxiedOptions, "Admin proxy preserves the API response structure and values");

    const modality = adminPage.getByLabel("Modalidade");
    await modality.locator(`option[value="${disciplineId}"]`).waitFor({ state: "attached" });
    assert.ok((await modality.locator("option").allTextContents()).includes("Krav Maga Bukan"));
    await modality.selectOption(disciplineId);
    const graduation = adminPage.getByLabel("Graduação");
    await graduation.locator(`option[value="${kravLevelCurrentId}"]`).waitFor({ state: "attached" });
    assert.deepEqual(await graduation.locator("option").evaluateAll(items => items.map(item => item.value)), ["", kravLevelOldId, kravLevelCurrentId]);
    assert.ok(!(await graduation.locator("option").evaluateAll(items => items.map(item => item.value))).includes(sztLevelCurrentId));
    await modality.selectOption(secondDisciplineId);
    assert.deepEqual(await graduation.locator("option").evaluateAll(items => items.map(item => item.value)), ["", sztLevelOldId, sztLevelCurrentId]);
    assert.equal(await graduation.inputValue(), "", "changing modality clears the previous graduation from React form state");
    await modality.selectOption(disciplineId);
    assert.deepEqual(await graduation.locator("option").evaluateAll(items => items.map(item => item.value)), ["", kravLevelOldId, kravLevelCurrentId]);
    assert.equal(optionsRequests.length, 1, "React Query fetches the organization-scoped options once; modality changes filter cached levels locally");
    await graduation.selectOption(kravLevelCurrentId);

    const eventName = "Evento-alvo de graduação GOAL 16C.0";
    await adminPage.getByLabel("Nome", { exact: true }).fill(eventName);
    await adminPage.getByLabel("Tipo", { exact: true }).fill("workshop");
    for (const [label, value] of [["Início", dateTime(3, "18")], ["Fim", dateTime(3, "20")], ["Abertura", dateTime(1, "08")], ["Encerramento", dateTime(2, "20")]]) {
      await adminPage.getByLabel(label, { exact: true }).fill(value.slice(0, 16));
    }
    await adminPage.getByRole("button", { name: "Salvar evento", exact: true }).click();
    await adminPage.getByText("Evento salvo.", { exact: true }).waitFor();
    const createdEvent = (await adminCall(adminPage, eventRoot)).json.find(item => item.name === eventName);
    assert.equal(createdEvent?.graduationLevelId, kravLevelCurrentId);
    await adminPage.getByRole("button", { name: new RegExp(eventName) }).click();
    await graduation.locator(`option[value="${kravLevelCurrentId}"]`).waitFor({ state: "attached" });
    assert.equal(await graduation.inputValue(), kravLevelCurrentId, "reopened event retains its selected graduation");
    assert.equal((await adminCall(adminPage, `/admin/martial-arts/${otherOrg}/events/options`)).status, 403);

    await withDb(school, async db => {
      for (const [index, id] of [adultId, minorId, siblingId].entries()) await db.query(
        "UPDATE platform.students SET full_name=$1 WHERE organization_id=$2 AND id=$3", [names[index], org, id]);
      await db.query("UPDATE platform.enrollments SET status='active' WHERE organization_id=$1 AND student_id=ANY($2::uuid[])", [org, [adultId, minorId, siblingId]]);
    });
    const certificateEventInput = {
      revision: 0, name: "Evento encerrado para PDF Unicode sintético", description: "Fixture isolada", eventType: "workshop",
      startsAt: dateTime(3, "18"), endsAt: dateTime(3, "20"), location: "Sala sintética", capacity: null,
      registrationOpensAt: dateTime(-1, "00"), registrationClosesAt: dateTime(2, "20"), paid: false, priceCents: 0,
      disciplineId: null, graduationLevelId: null, audience: "all", classId: null, state: "published",
    };
    const certificateEvent = await adminCall(adminPage, eventRoot, "POST", {...certificateEventInput,startsAt:eventDate(3,"18"),endsAt:eventDate(3,"20")});
    assert.equal(certificateEvent.status, 201, JSON.stringify(certificateEvent.json));
    const registrations = await Promise.all([adultId, minorId, siblingId].map(studentId => adminCall(adminPage,
      `${eventRoot}/${certificateEvent.json.id}/registrations`, "POST", { studentId })));
    assert.ok(registrations.every(item => item.status === 201), JSON.stringify(registrations));
    for (const item of registrations) assert.equal((await adminCall(adminPage, `${eventRoot}/registrations/${item.json.id}/decision`, "PUT", { revision: 1, action: "confirm" })).status, 200);
    const closedEvent = await adminCall(adminPage, `${eventRoot}/${certificateEvent.json.id}`, "PUT", {
      ...certificateEventInput, revision: 1, startsAt: dateTime(-3, "18"), endsAt: dateTime(-3, "20"),
      registrationOpensAt: dateTime(-6, "00"), registrationClosesAt: dateTime(-4, "20"),
    });
    assert.equal(closedEvent.status, 200, JSON.stringify(closedEvent.json));
    assert.equal((await adminCall(adminPage, `${eventRoot}/${certificateEvent.json.id}/attendance/batch`, "POST", {
      items: registrations.map(item => ({ registrationId: item.json.id, revision: 2, status: "present", confirmParticipation: true })),
    })).status, 201);
    const templateInput = {
      revision: 0, title: "Certificado Unicode sintético", certificateType: "participation", bodyText: wrappedText,
      workloadHours: 2, instructorName: "Instrutor Sintético", instructorTitle: "Professor responsável", active: true,
    };
    const template = await adminCall(adminPage, `${adminCertificateRoot}/templates`, "POST", templateInput);
    assert.equal(template.status, 201, JSON.stringify(template.json));
    await withDb(school, db => db.query("UPDATE platform.students SET full_name='Nome 漢' WHERE organization_id=$1 AND id=$2", [org, siblingId]));
    const unsupported = await adminCall(adminPage, `${adminCertificateRoot}/issue`, "POST", {
      eventId: certificateEvent.json.id, templateId: template.json.id, items: [{ studentId: adultId }, { studentId: siblingId }],
    });
    assert.equal(unsupported.status, 400, JSON.stringify(unsupported.json));
    assert.match(unsupported.json.erro, /nome do aluno.*fonte do certificado não suporta/u);
    const noPartialCertificates = await withDb(school, async db => (await db.query(
      "SELECT count(*)::int AS count FROM platform.school_certificates WHERE organization_id=$1 AND event_id=$2", [org, certificateEvent.json.id])).rows[0].count);
    assert.equal(noPartialCertificates, 0, "unsupported glyph leaves no partially issued certificates");
    await withDb(school, db => db.query("UPDATE platform.students SET full_name=$1 WHERE organization_id=$2 AND id=$3", [names[2], org, siblingId]));

    const boundaryTemplate = { ...templateInput, revision: 1, bodyText: Array.from({ length: 9 }, (_, index) => `Linha ${index + 1}`).join("\n") };
    assert.equal((await adminCall(adminPage, `${adminCertificateRoot}/templates/${template.json.id}`, "PUT", boundaryTemplate)).status, 200);
    const overflow = await adminCall(adminPage, `${adminCertificateRoot}/issue`, "POST", {
      eventId: certificateEvent.json.id, templateId: template.json.id, items: [{ studentId: adultId }],
    });
    assert.equal(overflow.status, 400, JSON.stringify(overflow.json));
    assert.match(overflow.json.erro, /excede o espaço disponível/u);
    assert.equal(await withDb(school, async db => (await db.query(
      "SELECT count(*)::int AS count FROM platform.school_certificates WHERE organization_id=$1 AND event_id=$2", [org, certificateEvent.json.id])).rows[0].count), 0,
    "nine-line certificate body is rejected without a partial issuance");
    const restoredTemplate = await adminCall(adminPage, `${adminCertificateRoot}/templates/${template.json.id}`, "PUT", {
      ...templateInput, revision: 2, bodyText: wrappedText,
    });
    assert.equal(restoredTemplate.status, 200, JSON.stringify(restoredTemplate.json));

    const issued = await adminCall(adminPage, `${adminCertificateRoot}/issue`, "POST", {
      eventId: certificateEvent.json.id, templateId: template.json.id,
      items: [adultId, minorId, siblingId].map(studentId => ({ studentId })),
    });
    assert.equal(issued.status, 201, JSON.stringify(issued.json));
    const directory = await mkdtemp(resolve(tmpdir(), "goal16c0-pdf-"));
    try {
      for (const [index, certificate] of issued.json.entries()) {
        const bytes = await adminPage.evaluate(async path => {
          const response = await fetch(path, { cache: "no-store" });
          if (!response.ok) throw new Error(`PDF ${response.status}`);
          return Array.from(new Uint8Array(await response.arrayBuffer()));
        }, `${adminCertificateRoot}/${certificate.id}/pdf`);
        const path = resolve(directory, `certificate-${index}.pdf`);
        await writeFile(path, Buffer.from(bytes));
        const extracted = execFileSync("pdftotext", [path, "-"], { encoding: "utf8" }).replace(/\s+/gu, " ");
        assert.ok(extracted.includes(names[index]), `original recipient text missing: ${names[index]}`);
        assert.ok(extracted.includes(sampleText), "accented text and curly quotes/dashes are preserved");
        assert.ok(extracted.includes(wrappedText.replace(/\s+/gu, " ")), "the complete wrapped paragraph is preserved without truncation");
        const boundingBox = execFileSync("pdftotext", ["-bbox", path, "-"], { encoding: "utf8" });
        const [, pageWidth, pageHeight] = boundingBox.match(/<page width="([\d.]+)" height="([\d.]+)">/u) ?? [];
        assert.ok(pageWidth && pageHeight, "rendered PDF has a measurable page boundary");
        const words = [...boundingBox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]+)<\/word>/gu)];
        assert.ok(words.length > 0, "PDF has positioned text for layout validation");
        for (const [, left, top, right, bottom] of words) {
          assert.ok(Number(left) >= 0 && Number(top) >= 0 && Number(right) <= Number(pageWidth) && Number(bottom) <= Number(pageHeight),
            `rendered text stays inside the page: ${left},${top},${right},${bottom} of ${pageWidth}x${pageHeight}`);
        }
        const fonts = execFileSync("pdffonts", [path], { encoding: "utf8" });
        assert.match(fonts, /DejaVuSans[^\n]*yes\s+(?:yes|no)\s+yes/u, "Unicode font is embedded with Unicode mapping");
        const rendered = resolve(directory, `certificate-${index}`);
        execFileSync("pdftoppm", ["-r", "192", "-png", "-singlefile", path, rendered]);
        const qr = execFileSync("zbarimg", ["--quiet", "--raw", `${rendered}.png`], { encoding: "utf8" }).trim();
        assert.equal(qr, certificate.verificationUrl, "rendered PDF QR points to the authenticity URL");
      }
    } finally { await rm(directory, { recursive: true, force: true }); }
    const token = issued.json[0].verificationUrl.split("/").at(-1);
    const authenticity = await fetch(`${apiOrigin}/public/martial-arts/certificates/${token}`, { headers: { Origin: publicOrigin, "x-auth-bridge": bridge, "x-auth-address": `goal16c0-${org}` } });
    assert.equal(authenticity.status, 200);
    const authenticityResult = await authenticity.json();
    assert.equal(authenticityResult.status, "valid");
    assert.equal(JSON.stringify(authenticityResult).includes(names[0]), false, "public verification does not expose recipient identity");
    assert.equal((await fetch(`${apiOrigin}/admin/martial-arts/${org}/certificates/${issued.json[0].id}/pdf`)).status, 403, "anonymous download is denied");
    assert.equal((await adminCall(adminPage, `/admin/martial-arts/${otherOrg}/certificates/${issued.json[0].id}/pdf`)).status, 403, "cross-organization download is denied");
    console.info("GOAL 16C.0 focused Chromium + PostgreSQL _test passed: event graduation targeting/reopen, Unicode PDF extraction/rendering, embedded font, long recipient, QR, authenticity, and PDF authorization.");
    if (process.env.GOAL_16C0_ONLY === "1") throw goal16c0FocusedComplete;
  } else {
  await adminPage.goto(adminOrigin + "/martial-arts/portal-access");
  await adminPage.getByRole("heading", { name: "Acesso ao portal do aluno" }).waitFor();
  const adminRoot = await adminCall(adminPage, root);
  assert.equal(adminRoot.status, 200, `admin portal access denied: ${JSON.stringify(adminRoot)}`);
  await adminPage.goto(adminOrigin+"/martial-arts/training-library");
  await adminPage.getByRole("heading", { name: "Conteúdos de treinamento" }).waitFor();
  await adminPage.getByRole("tab", {name:"Acesso e mensalidades"}).click();
  await adminPage.getByText(/Acesso efetivo:.*Desligado/).waitFor();
  await adminPage.locator("#training-library-tab-materials").click();
  await adminPage.getByRole("button", { name: "Prévia" }).first().click();
  await adminPage.getByRole("heading",{name:"Prévia administrativa"}).waitFor();
  const achievementRoot = `/admin/martial-arts/${org}/achievements`;
  const attendanceDefinition = await adminCall(adminPage,`${achievementRoot}/definitions`,"POST",{name:"Presença sintética verificada",description:"Aulas registradas",icon:"Medal",disciplineId, audience:"adult",rule:"attendance",threshold:1,hidden:false,state:"active",revision:0});
  assert.equal(attendanceDefinition.status,201,JSON.stringify(attendanceDefinition.json));
  const hiddenDefinition = await adminCall(adminPage,`${achievementRoot}/definitions`,"POST",{name:"Conquista secreta sintética",description:"Critério oculto",icon:"Star",disciplineId,audience:"adult",rule:"attendance",threshold:100,hidden:true,state:"active",revision:0});
  assert.equal(hiddenDefinition.status,201,JSON.stringify(hiddenDefinition.json));
  const durationDefinition = await adminCall(adminPage,`${achievementRoot}/definitions`,"POST",{name:"Prática oficial sintética",description:"Dias de matrícula ativa",icon:"Shield",disciplineId,audience:"adult",rule:"practice_days",threshold:1,hidden:false,state:"active",revision:0});
  assert.equal(durationDefinition.status,201,JSON.stringify(durationDefinition.json));
  const graduationDefinition = await adminCall(adminPage,`${achievementRoot}/definitions`,"POST",{name:"Graduação oficial sintética",description:"Marcos registrados",icon:"Award",disciplineId,audience:"adult",rule:"graduation",threshold:2,hidden:false,state:"active",revision:0});
  assert.equal(graduationDefinition.status,201,JSON.stringify(graduationDefinition.json));
  const modalitiesDefinition = await adminCall(adminPage,`${achievementRoot}/definitions`,"POST",{name:"Duas modalidades sintéticas",description:"Matrículas ativas",icon:"Target",disciplineId:null,audience:"adult",rule:"multiple_modalities",threshold:2,hidden:false,state:"active",revision:0});
  assert.equal(modalitiesDefinition.status,201,JSON.stringify(modalitiesDefinition.json));
  const manualDefinition = await adminCall(adminPage,`${achievementRoot}/definitions`,"POST",{name:"Reconhecimento infantil sintético",description:"Registro pedagógico",icon:"Heart",disciplineId,audience:"child",rule:"manual",threshold:1,hidden:false,state:"active",revision:0});
  assert.equal(manualDefinition.status,201,JSON.stringify(manualDefinition.json));
  await adminPage.goto(adminOrigin + "/martial-arts/achievements");
  await adminPage.getByRole("heading",{name:"Conquistas verificadas"}).waitFor();
  await adminPage.getByText("Presença sintética verificada",{exact:true}).first().waitFor();
  await adminPage.goto(adminOrigin + "/martial-arts/portal-access");
  await adminPage.getByRole("heading",{name:"Acesso ao portal do aluno"}).waitFor();
  const trainingRoot=`/admin/martial-arts/${org}/training-library`;
  const createdDraft=await adminCall(adminPage,`${trainingRoot}/materials`,"POST",{title:"Anexo PDF sintético",description:"Material PDF","contentMarkdown":"Documento privado",categoryId:libraryCategoryId,audience:"adult",displayOrder:8,targets:[{disciplineId,graduationId:kravLevelCurrentId,classId:null}],revision:0});
  assert.equal(createdDraft.status,201,JSON.stringify(createdDraft.json));
  libraryUploadId=createdDraft.json.id;
  const pdfFixture=execFileSync(process.execPath,["--input-type=module","-e",
    'import {PDFDocument} from "pdf-lib"; const doc=await PDFDocument.create();doc.addPage();process.stdout.write(await doc.save())'],
    {cwd:resolve(workspace,"apps/api")});
  const uploadedPdf=await adminPage.evaluate(async ({orgId,materialId,bytes})=>{const identity=await(await fetch("/auth/me")).json();const form=new FormData();form.append("file",new Blob([new Uint8Array(bytes)],{type:"application/pdf"}),"lesson.pdf");const response=await fetch(`/admin/martial-arts/${orgId}/training-library/materials/${materialId}/assets/pdf?name=PDF%20de%20aula`,{method:"POST",body:form,headers:{"X-CSRF-Token":identity.csrf}});return {status:response.status,json:await response.json().catch(()=>null)};},{orgId:org,materialId:createdDraft.json.id,bytes:[...pdfFixture]});
  assert.equal(uploadedPdf.status,201,JSON.stringify(uploadedPdf.json));
  assert.equal(uploadedPdf.json.assetType,"pdf");
  const publishPdf=()=>adminCall(adminPage,`${trainingRoot}/materials/${createdDraft.json.id}/publish`,"POST",{revision:1});
  assert.equal((await publishPdf()).status,409,"aguarda verificação do PDF");
  const scanner=start(process.execPath,["--import","tsx","src/modules/martial-arts/training-library/pdf-scan-worker.ts"],"apps/api");
  let publishedPdf;
  try{
    for(let attempt=0;attempt<30;attempt++){
      await new Promise(resolve=>setTimeout(resolve,1500));
      publishedPdf=await publishPdf();
      if(publishedPdf.status!==409)break;
    }
    assert.equal(publishedPdf.status,201,JSON.stringify(publishedPdf.json));
  }finally{scanner.kill("SIGTERM");}
  const routineRoot=`/admin/martial-arts/${org}/training-routines`;
  await adminPage.goto(adminOrigin+"/martial-arts/training-routines");
  await adminPage.getByRole("heading",{name:"Rotinas marciais"}).waitFor();
  await adminPage.getByRole("button",{name:"Nova rotina"}).click();
  await adminPage.getByLabel("Título").fill("Rotina KMB Sintética");
  await adminPage.getByRole("combobox",{name:/Faixa etária/}).selectOption("adult");
  await adminPage.getByLabel("Duração estimada (minutos)").fill("25");
  await adminPage.getByLabel("Frequência recomendada por semana").fill("3");
  await adminPage.getByLabel("Descrição").fill("Sequência de teste sem técnica oficial inventada.");
  await adminPage.getByRole("group", { name: "Público autorizado" }).getByLabel("Modalidade").selectOption(disciplineId);
  await adminPage.getByLabel("Graduação oficial").selectOption(kravLevelCurrentId);
  await adminPage.getByRole("button",{name:"Adicionar combinação"}).click();
  const firstExercise=adminPage.locator("fieldset").filter({hasText:/Etapa [0-9]/}).nth(0);
  await firstExercise.getByLabel("Nome").fill("Respiração controlada sintética");
  await firstExercise.getByLabel("Instruções").fill("Praticar sentado e interromper se houver desconforto.");
  await firstExercise.getByLabel("Supervisão").selectOption("guardian");
  await firstExercise.getByLabel("Material privado associado (opcional)").selectOption(createdDraft.json.id);
  await adminPage.getByRole("button",{name:"Adicionar exercício"}).click();
  const secondExercise=adminPage.locator("fieldset").filter({hasText:/Etapa [0-9]/}).nth(1);
  await secondExercise.getByLabel("Nome").fill("Leitura técnica sintética");
  await secondExercise.getByLabel("Instruções").fill("Ler o material associado e registrar dúvida para o instrutor.");
  await secondExercise.getByLabel("Supervisão").selectOption("instructor");
  await secondExercise.getByLabel("Séries (opcional)").fill("2");
  await secondExercise.getByLabel("Repetições (opcional)").fill("4");
  await adminPage.locator("fieldset").filter({hasText:/Etapa [0-9]/}).nth(0).getByRole("button",{name:"↓ Mover etapa"}).click();
  await adminPage.getByRole("button",{name:"Salvar rascunho"}).click();
  await adminPage.getByText("Rascunho salvo.").waitFor();
  const routineCreated=await adminCall(adminPage,routineRoot);
  assert.equal(routineCreated.status,200);
  const adminRoutine=routineCreated.json.items.find(item=>item.title==="Rotina KMB Sintética");
  assert.ok(adminRoutine,"admin can create a structured routine with graduation and class targeting");
  assert.equal(adminRoutine.exercises[0].name,"Leitura técnica sintética","admin exercise ordering is persisted");
  assert.equal(adminRoutine.exercises[1].referencedMaterialId,createdDraft.json.id,"routine reuses the published material without copying it");
  const publishedRoutine=await adminCall(adminPage,`${routineRoot}/${adminRoutine.id}/publish`,"POST",{revision:adminRoutine.revision});
  assert.equal(publishedRoutine.status,201,JSON.stringify(publishedRoutine.json));
  const duplicateRoutine=await adminCall(adminPage,`${routineRoot}/${adminRoutine.id}/duplicate`,"POST");
  assert.equal(duplicateRoutine.status,201,JSON.stringify(duplicateRoutine.json));
  const duplicateDetail=await adminCall(adminPage,routineRoot);
  const copiedRoutine=duplicateDetail.json.items.find(item=>item.id===duplicateRoutine.json.id);
  assert.equal(copiedRoutine.state,"draft");
  assert.equal(copiedRoutine.exercises.length,2,"duplication reuses exercise material references and does not copy media");
  const multiRoutine=await adminCall(adminPage,routineRoot,"POST",{title:"Rotina multi sintética",description:"Alvos independentes.",audience:"adult",estimatedMinutes:20,weeklyFrequency:2,displayOrder:2,revision:0,
    targets:[{disciplineId,graduationId:kravLevelCurrentId,classId:null},{disciplineId:secondDisciplineId,graduationId:sztLevelCurrentId,classId:null}],
    exercises:[{name:"Exercício multi sintético",instructions:"Seguir apenas as orientações cadastradas.",sets:null,repetitions:null,durationSeconds:null,restSeconds:null,referencedMaterialId:null,supervision:"independent"}]});
  assert.equal(multiRoutine.status,201,JSON.stringify(multiRoutine.json));
  assert.equal((await adminCall(adminPage,`${routineRoot}/${multiRoutine.json.id}/publish`,"POST",{revision:1})).status,201);
  const childRoutine=await adminCall(adminPage,routineRoot,"POST",{title:"Rotina infantil sintética",description:"Apenas audiência infantil.",audience:"child",estimatedMinutes:null,weeklyFrequency:1,displayOrder:3,revision:0,
    targets:[{disciplineId,graduationId:kravLevelCurrentId,classId:null}],
    exercises:[{name:"Leitura acompanhada sintética",instructions:"Ler junto ao responsável.",sets:null,repetitions:null,durationSeconds:null,restSeconds:null,referencedMaterialId:null,supervision:"guardian"}]});
  assert.equal(childRoutine.status,201,JSON.stringify(childRoutine.json));
  assert.equal((await adminCall(adminPage,`${routineRoot}/${childRoutine.json.id}/publish`,"POST",{revision:1})).status,201);
  const classRoutine=await adminCall(adminPage,routineRoot,"POST",{title:"Rotina de turma sintética",description:"Restrita a turma vinculada.",audience:"all",estimatedMinutes:null,weeklyFrequency:null,displayOrder:4,revision:0,
    targets:[{disciplineId,graduationId:kravLevelCurrentId,classId:kravClassId}],
    exercises:[{name:"Leitura da turma sintética",instructions:"Instrução neutra de teste.",sets:null,repetitions:null,durationSeconds:null,restSeconds:null,referencedMaterialId:null,supervision:"theoretical"}]});
  assert.equal(classRoutine.status,201,JSON.stringify(classRoutine.json));
  assert.equal((await adminCall(adminPage,`${routineRoot}/${classRoutine.json.id}/publish`,"POST",{revision:1})).status,201);
  const incompatibleRoutine=await adminCall(adminPage,routineRoot,"POST",{title:"Rotina incompatível sintética",description:"",audience:"adult",estimatedMinutes:null,weeklyFrequency:null,displayOrder:5,revision:0,
    targets:[{disciplineId:secondDisciplineId,graduationId:sztLevelCurrentId,classId:null}],
    exercises:[{name:"Referência incompatível",instructions:"Tentativa negada.",sets:null,repetitions:null,durationSeconds:null,restSeconds:null,referencedMaterialId:createdDraft.json.id,supervision:"independent"}]});
  assert.equal(incompatibleRoutine.status,400,"server rejects a referenced private material with incompatible modality/graduation targets");
  await adminPage.goto(adminOrigin + "/martial-arts/portal-access");
  await adminPage.getByRole("heading", { name: "Acesso ao portal do aluno" }).waitFor();

  const adminChallenge = await fetch(`${apiOrigin}/auth/challenge`, { headers: { "x-auth-bridge": adminBridge } });
  const challengeBody = await adminChallenge.json();
  const challengeCookie = adminChallenge.headers.getSetCookie()[0].split(";", 1)[0];
  const readerLogin = await fetch(`${apiOrigin}/auth/login`, { method: "POST", headers: {
    "Content-Type": "application/json", Origin: adminOrigin, "x-auth-bridge": adminBridge,
    "x-csrf-token": challengeBody.csrf, "x-auth-address": "portal-reader-fixture", Cookie: challengeCookie,
  }, body: JSON.stringify({ email: readerEmail, password: readerPassword }) });
  assert.equal(readerLogin.status, 200);
  const readerSession = readerLogin.headers.getSetCookie().find((value) => value.startsWith("platform_admin_auth_session="));
  assert.ok(readerSession);
  const readerCookie = readerSession.split(";", 1)[0];
  const readerIdentity = await fetch(`${apiOrigin}/auth/me`, { headers: { "x-auth-bridge": adminBridge, Cookie: readerCookie } });
  const readerCsrf = (await readerIdentity.json()).csrf;
  const readerSelection = await fetch(`${apiOrigin}/auth/organization/select`, { method: "POST", headers: {
    "Content-Type": "application/json", Origin: adminOrigin, "x-auth-bridge": adminBridge,
    "x-csrf-token": readerCsrf, Cookie: readerCookie,
  }, body: JSON.stringify({ organizationId: org }) });
  assert.equal(readerSelection.status, 204);
  const readerDenied = await fetch(`${apiOrigin}${root}`, { headers: {
    "x-auth-bridge": adminBridge, Cookie: readerCookie,
  } });
  assert.equal(readerDenied.status, 403, "portal access is enforced by server-side permissions");

  const unverified = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    { ...invitation([studentGrant(adultId)], "Unverified Portal Sintético", "unverified@example.test"), identityVerified: false },
  ] });
  assert.equal(unverified.status, 400, "identity verification is mandatory for invitations");
  const unauthorizedChild = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    invitation([studentGrant(minorId)], "Menor Não Autorizado Sintético", "minor-unapproved@example.test"),
  ] });
  assert.equal(unauthorizedChild.status, 409, "a minor's own account requires explicit school approval");
  const childFinance = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    invitation([{ ...studentGrant(minorId, true), financialAccess: true }], "Menor Financeiro Sintético", "minor-finance@example.test"),
  ] });
  assert.equal(childFinance.status, 400, "a minor account cannot receive financial access");

  const expiring = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    invitation([studentGrant(adultId)], "Convite Expirável Sintético", "expired@example.test"),
  ] });
  assert.equal(expiring.status, 201);
  const expiredId = expiring.json.items[0].id, expiredToken = new URL(expiring.json.items[0].invitationUrl).hash.slice(1);
  await withDb(core, (db) => db.query(`UPDATE platform.portal_invitations
    SET created_at=now()-interval '5 minutes', expires_at=now()-interval '1 minute'
    WHERE organization_id=$1 AND id=$2`, [org, expiredId]));
  const expiredInspect = await fetch(`${publicOrigin}/api/portal/auth/activation/inspect`, { method: "POST",
    headers: { "Content-Type": "application/json", Origin: publicOrigin }, body: JSON.stringify({ token: expiredToken }) });
  assert.equal(expiredInspect.status, 401, "expired invitations are unusable");
  const revokable = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    invitation([studentGrant(adultId)], "Convite Revogável Sintético", "revoked@example.test"),
  ] });
  assert.equal(revokable.status, 201);
  const revokedId = revokable.json.items[0].id, revokedToken = new URL(revokable.json.items[0].invitationUrl).hash.slice(1);
  assert.equal((await adminCall(adminPage, `${root}/invitations/${revokedId}/revoke`, "POST")).status, 201);
  const revokedInspect = await fetch(`${publicOrigin}/api/portal/auth/activation/inspect`, { method: "POST",
    headers: { "Content-Type": "application/json", Origin: publicOrigin }, body: JSON.stringify({ token: revokedToken }) });
  assert.equal(revokedInspect.status, 401, "revoked invitations are unusable");

  await adminPage.getByLabel("Alunos (use Ctrl ou Command para selecionar vários)").selectOption([adultId, minorId, siblingId]);
  await adminPage.getByLabel(/A escola autorizou conta individual/).check();
  await adminPage.getByLabel(/Confirmei a identidade/).check();
  await adminPage.getByRole("button", { name: "Gerar convite" }).click();
  await adminPage.getByText("3 convite(s) gerado(s)").waitFor();
  const invitationRows = await adminPage.locator(".portal-admin-links li").evaluateAll((rows) => rows.map((row) => ({
    label: row.querySelector("span")?.textContent ?? "", url: row.querySelector("input")?.value ?? "",
  })));
  assert.equal(invitationRows.length, 3, "the admin can issue a bulk batch of individual links");
  const adultInvite = invitationRows.find(({ label }) => label.includes(adultEmail))?.url;
  const minorInvite = invitationRows.find(({ label }) => label.includes(minorEmail))?.url;
  assert.ok(adultInvite && minorInvite);

  const urlsSeen = [];
  const adultContext = await browser.newContext({ viewport: { width: 375, height: 850 } });
  const adultPage = await adultContext.newPage();
  adultPage.on("request", (request) => urlsSeen.push(request.url()));
  await activate(adultPage, adultInvite, portalPassword);
  const eventRoot=`/admin/martial-arts/${org}/events`;
  const eventDate=(days,hour)=>`${dateOffset(days)}T${hour}:00:00-03:00`;
  const paidEventInput={revision:0,name:"Oficina paga sintética",description:"Evento de teste",eventType:"workshop",startsAt:eventDate(3,"18"),endsAt:eventDate(3,"20"),location:"Sala de teste",capacity:1,registrationOpensAt:eventDate(-1,"00"),registrationClosesAt:eventDate(2,"23"),paid:true,priceCents:12500,disciplineId,graduationLevelId:kravLevelCurrentId,audience:"adult",classId:kravClassId,state:"published"};
  const paidEvent=await adminCall(adminPage,eventRoot,"POST",paidEventInput);
  assert.equal(paidEvent.status,201,JSON.stringify(paidEvent.json));
  const gradeRestrictedInput={...paidEventInput,revision:0,name:"Evento com graduação restrita",paid:false,priceCents:0,disciplineId:secondDisciplineId,graduationLevelId:sztLevelOldId,classId:null};
  const gradeRestrictedEvent=await adminCall(adminPage,eventRoot,"POST",gradeRestrictedInput);
  assert.equal(gradeRestrictedEvent.status,201,JSON.stringify(gradeRestrictedEvent.json));
  const gradeRestrictedRequest=await portalCall(adultPage,`/api/portal/dependents/${adultId}/events/${gradeRestrictedEvent.json.id}/registrations`,"POST",{studentId:adultId});
  assert.equal(gradeRestrictedRequest.status,409,"eligibility requires the event's current graduation level");
  await withDb(school,db=>db.query(`INSERT INTO platform.school_events
    (organization_id,id,name,description,event_type,starts_at,ends_at,location,capacity,registration_opens_at,registration_closes_at,paid,price_cents,audience,state,created_by)
    VALUES ($1,$2,'Evento de outra escola','Teste de isolamento','workshop',now()+interval '2 days',now()+interval '2 days 2 hours','',10,now()-interval '1 day',now()+interval '1 day',false,0,'all','published',$3)`,[otherOrg,otherEventId,adminId]));
  const eventList=await portalCall(adultPage,`/api/portal/dependents/${adultId}/events`);
  assert.equal(eventList.status,200,JSON.stringify(eventList.json));assert.ok(eventList.json.some(item=>item.id===paidEvent.json.id),"eligible students can see published events");
  assert.equal(eventList.json.some(item=>item.id===otherEventId),false,"portal event list is scoped to the authenticated school");
  assert.equal((await portalCall(adultPage,`/api/portal/dependents/${adultId}/events/${otherEventId}/registrations`,"POST",{studentId:adultId})).status,404,"event registration cannot cross school boundaries");
  const eventRequest=await portalCall(adultPage,`/api/portal/dependents/${adultId}/events/${paidEvent.json.id}/registrations`,"POST",{studentId:adultId});
  assert.equal(eventRequest.status,201,JSON.stringify(eventRequest.json));
  const freeEventInput={...paidEventInput,revision:0,name:"Aula aberta sintética",paid:false,priceCents:0,disciplineId:null,graduationLevelId:null,classId:null,audience:"all"};
  const freeEvent=await adminCall(adminPage,eventRoot,"POST",freeEventInput);
  assert.equal(freeEvent.status,201,JSON.stringify(freeEvent.json));
  const eventChargesBefore=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.charges WHERE organization_id=$1 AND description='Evento: Oficina paga sintética'",[org])).rows[0].count);
  assert.equal(eventChargesBefore,0,"registration request alone does not create a charge");
  const pendingRegistrations=await adminCall(adminPage,`${eventRoot}/${paidEvent.json.id}/registrations`);
  assert.equal(pendingRegistrations.status,200);assert.equal(pendingRegistrations.json.length,1);
  const approvedEvent=await adminCall(adminPage,`${eventRoot}/registrations/${eventRequest.json.id}/decision`,"PUT",{revision:1,action:"confirm"});
  assert.equal(approvedEvent.status,200,JSON.stringify(approvedEvent.json));
  assert.equal((await adminCall(adminPage,`${eventRoot}/registrations/${eventRequest.json.id}/decision`,"PUT",{revision:1,action:"confirm"})).status,409,"repeated approval cannot create a second charge");
  const eventChargesAfter=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.charges WHERE organization_id=$1 AND description='Evento: Oficina paga sintética' AND original_cents=12500",[org])).rows[0].count);
  assert.equal(eventChargesAfter,1,"explicit administrative approval creates one separate event charge");
  const adultEventNotices=await portalCall(adultPage,"/api/portal/notifications");
  assert.ok(adultEventNotices.json.items.some(item=>item.category==="event_registration"&&item.title==="Inscrição confirmada"),"registration decisions appear in the existing portal notification inbox");
  const selfAttendance=await portalCall(adultPage,`/api/portal/dependents/${adultId}/events/${paidEvent.json.id}/registrations` ,"POST",{studentId:adultId});
  assert.equal(selfAttendance.status,409,"duplicate event registration is rejected");
  const eventRecord=await withDb(school,async db=>(await db.query("SELECT id,revision FROM platform.school_event_registrations WHERE organization_id=$1 AND event_id=$2",[org,paidEvent.json.id])).rows[0]);
  const studentAttendanceAttempt=await fetch(`${apiOrigin}/admin/martial-arts/${org}/events/registrations/${eventRecord.id}/attendance`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision:Number(eventRecord.revision),status:"present",confirmParticipation:true})});
  assert.equal(studentAttendanceAttempt.status,403,"student portal session cannot call protected administrative attendance endpoint");
  assert.equal(await withDb(school,async db=>(await db.query("SELECT attendance_status FROM platform.school_event_registrations WHERE organization_id=$1 AND id=$2",[org,eventRecord.id])).rows[0].attendance_status),"unmarked","rejected self-confirmation changes no official record");
  const markedEvent=await adminCall(adminPage,`${eventRoot}/registrations/${eventRecord.id}/attendance`,"PUT",{revision:Number(eventRecord.revision),status:"present",confirmParticipation:true});
  assert.equal(markedEvent.status,200,JSON.stringify(markedEvent.json));
  const storedParticipation=await withDb(school,async db=>(await db.query("SELECT participation_confirmed_at IS NOT NULL AS confirmed FROM platform.school_event_registrations WHERE organization_id=$1 AND id=$2",[org,eventRecord.id])).rows[0].confirmed);
  assert.equal(storedParticipation,true,"participation is confirmed only by an authorized administrator");
  const canceledEvent=await adminCall(adminPage,`${eventRoot}/${paidEvent.json.id}`,"PUT",{...paidEventInput,revision:1,state:"canceled"});
  assert.equal(canceledEvent.status,200,JSON.stringify(canceledEvent.json));
  const canceledRecord=await withDb(school,async db=>(await db.query("SELECT status,charge_id FROM platform.school_event_registrations WHERE organization_id=$1 AND id=$2",[org,eventRecord.id])).rows[0]);
  assert.equal(canceledRecord.status,"canceled","event cancellation cancels confirmed registration");
  assert.ok(canceledRecord.charge_id,"event cancellation preserves the existing charge for the manual financial correction workflow");
  const cancellationNotices=await portalCall(adultPage,"/api/portal/notifications");
  assert.ok(cancellationNotices.json.items.some(item=>item.category==="event_registration"&&item.title==="Evento cancelado"),"requester receives an event cancellation notification");
  const disabledLibrary=await adultPage.evaluate(async id=>{const r=await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"});return {status:r.status,data:await r.json()};},adultId);
  assert.equal(disabledLibrary.status,200);assert.equal(disabledLibrary.data.available,false,"student delivery is disabled by default before the finance policy goal");
  await adminPage.goto(adminOrigin+"/martial-arts/training-library");
  await adminPage.getByRole("heading", { name: "Conteúdos de treinamento" }).waitFor();
  const configurePolicy=await adminCall(adminPage,`${trainingRoot}/settings`,"PUT",{studentAccessEnabled:false,tuitionEnforcementEnabled:false,gracePeriodDays:0,revision:1});
  assert.equal(configurePolicy.status,200,JSON.stringify(configurePolicy.json));
  const enableSynthetic=await adminCall(adminPage,`${trainingRoot}/settings`,"PUT",{studentAccessEnabled:true,tuitionEnforcementEnabled:false,gracePeriodDays:0,revision:configurePolicy.json.revision});
  assert.equal(enableSynthetic.status,200,JSON.stringify(enableSynthetic.json));
  await adminPage.reload();
  await adminPage.getByRole("heading", { name: "Conteúdos de treinamento" }).waitFor();
  await adminPage.getByRole("tab", {name:"Acesso e mensalidades"}).click();
  await adminPage.getByLabel("Biblioteca e rotinas disponíveis aos alunos").waitFor();
  await adminPage.getByText(/Acesso efetivo:.*Ativado/).waitFor();
  const adultLibrary=await adultPage.evaluate(async id=>{const r=await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"});return {status:r.status,data:await r.json()};},adultId);
  assert.equal(adultLibrary.status,200);
  const adultTitles=adultLibrary.data.items.map(item=>item.title);
  assert.ok(adultTitles.includes("Material Krav atual sintético")&&adultTitles.includes("Material SZT atual sintético"),"current exact graduations appear across both modalities");
  await adultPage.goto(`${publicOrigin}/portal/alunos/${adultId}/biblioteca/`);
  await adultPage.getByRole("heading",{name:"Minha graduação"}).waitFor();
  await adultPage.locator(".training-lesson").filter({hasText:"Material Krav atual sintético"}).click();
  await adultPage.getByRole("heading",{name:"Material Krav atual sintético"}).waitFor();
  await adultPage.getByText("defesa",{exact:false}).waitFor();
  assert.equal(await adultPage.locator(".portal-library-text ul li strong").first().textContent(),"básica","formatted library text renders safely in the student portal");
  await adultPage.keyboard.press("Escape");
  assert.ok(adultTitles.includes("Material de turma sintético"),"class-targeted content is limited to enrolled students in that class");
  assert.ok(adultTitles.includes("Anexo PDF sintético"),"the published private PDF appears to its eligible student");
  assert.ok(adultTitles.includes("Graduação antiga sintética")&&!adultTitles.includes("Rascunho privado sintético")&&!adultTitles.includes("Material arquivado sintético"),"previous grades are visible while drafts and archived materials stay hidden");
  const videoAsset=adultLibrary.data.items.find(item=>item.title==="Material SZT atual sintético").assets.find(asset=>asset.assetType==="video");
  assert.ok(videoAsset,"a processed private video is listed only through an eligible material");
  const progressPath = `/api/portal/training-library/${adultId}/materials/${librarySztId}/progress/${videoAsset.id}`;
  const savedPosition = await portalCall(adultPage, progressPath, "POST", { seconds: 7 });
  assert.equal(savedPosition.status, 201);
  const resumedLibrary = await portalCall(adultPage, `/api/portal/training-library/${adultId}`);
  assert.equal(resumedLibrary.json.items.flatMap(item => item.assets).find(asset => asset.id === videoAsset.id)?.position, 7);
  assert.equal((await portalCall(adultPage, progressPath.replace(librarySztId, libraryKravId), "POST", { seconds: 2 })).status, 404);
  const videoRange=await adultPage.evaluate(async url=>{const r=await fetch(url,{headers:{Range:"bytes=2-5"},cache:"no-store"});return {status:r.status,range:r.headers.get("content-range"),body:await r.text()};},videoAsset.href);
  assert.deepEqual(videoRange,{status:206,range:"bytes 2-5/12",body:"2345"},"private video range reads require the portal session and preserve byte ranges");
  const pdfItem=adultLibrary.data.items.find(item=>item.title==="Anexo PDF sintético");
  const pdf=await adultPage.evaluate(async url=>{const r=await fetch(url,{cache:"no-store"});return {status:r.status,type:r.headers.get("content-type"),cache:r.headers.get("cache-control"),body:await r.text()};},pdfItem.assets[0].href);
  assert.equal(pdf.status,200);assert.match(pdf.type,/application\/pdf/);assert.match(pdf.cache,/no-store/);assert.match(pdf.body,/%PDF-1.7/);
  const adultRoutines=await portalCall(adultPage,`/api/portal/training-routines/${adultId}`);
  assert.equal(adultRoutines.status,200,JSON.stringify(adultRoutines.json));
  assert.equal(adultRoutines.json.available,true);assert.equal(adultRoutines.json.canRecord,true,"the individual student account may record its own practice");
  const adultRoutineView=adultRoutines.json.routines.find(item=>item.id===adminRoutine.id);
  assert.ok(adultRoutineView,"current adult graduation receives its targeted routine");
  assert.deepEqual(adultRoutineView.exercises.map(item=>item.name),["Leitura técnica sintética","Respiração controlada sintética"]);
  assert.equal(adultRoutineView.exercises[1].material.id,createdDraft.json.id,"a referenced attachment is exposed only after material eligibility succeeds");
  assert.ok(adultRoutines.json.routines.some(item=>item.id===multiRoutine.json.id),"multiple current modalities can target a single routine");
  assert.ok(adultRoutines.json.routines.some(item=>item.id===classRoutine.json.id),"student must match the optional class restriction");
  assert.ok(!adultRoutines.json.routines.some(item=>item.id===childRoutine.json.id),"child-only routines are hidden from adult students");
  await adultPage.getByRole("button",{name:"Iniciar · Krav Maga Bukan"}).first().click();
  let adultTrainingPage,activeSession;
  for(let attempt=0;attempt<20&&!activeSession;attempt++){
    adultTrainingPage=await portalCall(adultPage,`/api/portal/training-routines/${adultId}`);
    activeSession=adultTrainingPage.json.sessions.find(item=>item.routineId===adminRoutine.id&&!item.completedAt);
    if(!activeSession)await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(activeSession,`student starts a routine session in the selected modality: ${JSON.stringify(adultTrainingPage.json.sessions)}`);
  const resumed=await portalCall(adultPage,`/api/portal/training-routines/${adultId}/sessions`,"POST",{routineId:adminRoutine.id,disciplineId});
  assert.equal(resumed.status,201);assert.equal(resumed.json.id,activeSession.id);assert.equal(resumed.json.resumed,true,"starting an active routine twice resumes the same session");
  const attendanceBefore=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.attendance WHERE organization_id=$1 AND student_id=$2",[org,adultId])).rows[0].count);
  const firstSessionExercise=adultRoutineView.exercises[0].id;
  assert.equal((await portalCall(adultPage,`/api/portal/training-routines/${adultId}/sessions/${activeSession.id}/exercises/${firstSessionExercise}/complete`,"POST")).status,201);
  assert.equal((await portalCall(adultPage,`/api/portal/training-routines/${adultId}/sessions/${activeSession.id}/exercises/${firstSessionExercise}/complete`,"POST")).status,201,"repeating an exercise completion is idempotent");
  await adultPage.getByRole("button",{name:"Marcar exercício como concluído"}).last().click();
  await adultPage.getByRole("button",{name:"Concluir rotina"}).click();
  await adultPage.getByText(/Concluída em/).waitFor();
  const duplicateFinish=await portalCall(adultPage,`/api/portal/training-routines/${adultId}/sessions/${activeSession.id}/finish`,"POST");
  assert.equal(duplicateFinish.status,404,"a completed session cannot be counted a second time");
  const secondModalitySession=await portalCall(adultPage,`/api/portal/training-routines/${adultId}/sessions`,"POST",{routineId:multiRoutine.json.id,disciplineId:secondDisciplineId});
  assert.equal(secondModalitySession.status,201);
  const multiExercise=adultRoutines.json.routines.find(item=>item.id===multiRoutine.json.id).exercises[0].id;
  assert.equal((await portalCall(adultPage,`/api/portal/training-routines/${adultId}/sessions/${secondModalitySession.json.id}/exercises/${multiExercise}/complete`,"POST")).status,201);
  assert.equal((await portalCall(adultPage,`/api/portal/training-routines/${adultId}/sessions/${secondModalitySession.json.id}/finish`,"POST")).status,201);
  const routineToEdit=(await adminCall(adminPage,routineRoot)).json.items.find(item=>item.id===adminRoutine.id);
  assert.equal((await adminCall(adminPage,`${routineRoot}/${adminRoutine.id}/unpublish`,"POST",{revision:routineToEdit.revision})).status,201);
  const editableRoutine=(await adminCall(adminPage,routineRoot)).json.items.find(item=>item.id===adminRoutine.id);
  const updatedRoutine=await adminCall(adminPage,`${routineRoot}/${adminRoutine.id}`,"PUT",{title:"Rotina KMB editada sintética",description:editableRoutine.description,audience:editableRoutine.audience,estimatedMinutes:editableRoutine.estimatedMinutes,weeklyFrequency:editableRoutine.weeklyFrequency,displayOrder:editableRoutine.displayOrder,revision:editableRoutine.revision,
    targets:editableRoutine.targets.map(({disciplineId,graduationId,classId})=>({disciplineId,graduationId,classId})),
    exercises:editableRoutine.exercises.map(({name,instructions,sets,repetitions,durationSeconds,restSeconds,referencedMaterialId,supervision})=>({name,instructions,sets,repetitions,durationSeconds,restSeconds,referencedMaterialId,supervision}))});
  assert.equal(updatedRoutine.status,200,JSON.stringify(updatedRoutine.json));
  assert.equal((await adminCall(adminPage,`${routineRoot}/${adminRoutine.id}/publish`,"POST",{revision:updatedRoutine.json.revision})).status,201);
  const routineToArchive=(await adminCall(adminPage,routineRoot)).json.items.find(item=>item.id===adminRoutine.id);
  assert.equal((await adminCall(adminPage,`${routineRoot}/${adminRoutine.id}/archive`,"POST",{revision:routineToArchive.revision})).status,201);
  const preservedHistory=await portalCall(adultPage,`/api/portal/training-routines/${adultId}`);
  assert.equal(preservedHistory.status,200);
  assert.ok(!preservedHistory.json.sessions.some(item=>item.id===activeSession.id),"archived routine content is not authorized");
  await withDb(school,async db=>{
    const {rows}=await db.query(`SELECT s.routine_snapshot->>'title' AS title,x.exercise_snapshot->>'instructions' AS instructions
      FROM platform.training_sessions s JOIN platform.training_session_exercises x ON x.organization_id=s.organization_id AND x.session_id=s.id
      WHERE s.organization_id=$1 AND s.id=$2 AND s.student_id=$3 AND s.completed_at IS NOT NULL`,[org,activeSession.id,adultId]);
    assert.equal(rows[0].title,"Rotina KMB Sintética");
    assert.ok(rows.some(r=>r.instructions==="Ler o material associado e registrar dúvida para o instrutor."));
  });
  const countsByModality=new Map(preservedHistory.json.counts.map(item=>[item.disciplineId,item.completedCount]));
  assert.equal(countsByModality.get(disciplineId),1);assert.equal(countsByModality.get(secondDisciplineId),1,"completion totals are independent by modality");
  const attendanceAfter=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.attendance WHERE organization_id=$1 AND student_id=$2",[org,adultId])).rows[0].count);
  assert.equal(attendanceAfter,attendanceBefore,"self-reported routine practice does not create attendance");
  assert.equal(await adultPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).status,otherStudentId),404,"cross-organization student lookup is rejected");
  await adminPage.goto(adminOrigin + "/martial-arts/portal-access");
  await adminPage.getByRole("heading", { name: "Acesso ao portal do aluno" }).waitFor();
  assert.equal(await adultPage.evaluate(async (id) => (await fetch(`/api/portal/dependents/${id}/contract`)).status, adultId), 403, "academic access alone does not grant contractual access");
  await withDb(core, (db) => db.query(`UPDATE platform.portal_access SET financial_access=true
    WHERE organization_id=$1 AND user_id=(SELECT id FROM platform.users WHERE email=$2) AND student_id=$3 AND access_kind='student' AND revoked_at IS NULL`, [org, adultEmail, adultId]));
  assert.equal(await adultPage.evaluate(async () => (await fetch('/api/portal/financial')).status), 200,
    "adult student with explicit financial access may view the financial area");
  await adultPage.goto(publicOrigin + "/portal/financeiro/");
  await adultPage.getByRole("heading", { name: "Meu financeiro" }).waitFor();
  await adultPage.goto(publicOrigin + "/portal/");
  await adultPage.locator(".j-access > summary").click();
  await adultPage.getByRole("link", { name: "Abrir acesso" }).first().click();
  await adultPage.getByRole("heading", { name: "Dados pessoais" }).waitFor();
  await adultPage.getByRole("heading", { name: "Minhas modalidades" }).waitFor();
  await adultPage.getByRole("heading",{name:"Krav Maga Bukan",exact:true}).first().waitFor();
  await adultPage.getByRole("heading",{name:"Shen Zhen Tao",exact:true}).first().waitFor();
  await adultPage.locator("article").getByText("Faixa Amarela", { exact: true }).first().waitFor();
  await adultPage.locator("article").getByText("Nível 2", { exact: true }).first().waitFor();
  await adultPage.goto(publicOrigin+"/portal/alunos/"+adultId+"/frequencia/");
  await adultPage.getByRole("heading", { name: "Minha frequência" }).waitFor();
  await adultPage.locator(".j-totals").getByText("66,67%", { exact: true }).waitFor();
  await adultPage.locator(".j-totals .j-metric").filter({hasText:"Chamadas contabilizadas"}).getByText("3",{exact:true}).waitFor();
  await adultPage.locator(".j-totals .j-metric").filter({hasText:"Presenças acumuladas"}).getByText("2",{exact:true}).waitFor();
  assert.equal(await adultPage.locator(".j-history").getByText("Falta", { exact: true }).count(), 1, "future, cancelled and unrecorded sessions do not become absences");
  await adultPage.getByLabel("Filtrar por modalidade").selectOption(disciplineId);
  await adultPage.locator(".j-totals").getByText("50%", { exact: true }).waitFor();
  await adultPage.getByLabel("Filtrar por modalidade").selectOption(secondDisciplineId);
  await adultPage.locator(".j-totals").getByText("100%", { exact: true }).waitFor();
  await adultPage.goto(publicOrigin+"/portal/alunos/"+adultId+"/horarios/");
  await adultPage.getByRole("heading", { name: "Minha agenda" }).waitFor();
  await adultPage.locator(".portal-next-class").getByText("Próxima aula", { exact: true }).waitFor();
  await adultPage.getByText("Turma Sintética KMB").first().waitFor();
  await adultPage.goto(publicOrigin+"/portal/alunos/"+adultId+"/progresso/");
  await adultPage.getByRole("heading", { name: "Minha evolução" }).waitFor();
  await adultPage.getByText("Faixa Amarela", { exact: true }).last().waitFor();
  await adultPage.getByLabel("Modalidade").selectOption(secondDisciplineId);
  await adultPage.getByText("Nível 2", { exact: true }).last().waitFor();
  assert.equal(await adultPage.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, "portal is usable at mobile width");
  const sessionCountBeforePolicy=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.training_sessions WHERE organization_id=$1 AND student_id=$2",[org,adultId])).rows[0].count);
  const adultAchievements = await portalCall(adultPage,`/api/portal/dependents/${adultId}/achievements`);
  assert.equal(adultAchievements.status,200,JSON.stringify(adultAchievements.json));
  assert(adultAchievements.json.promotions.some(p=>p.id===kravPromotionEventId));
  assert.ok(adultAchievements.json.awards.some(item=>item.achievementId===attendanceDefinition.json.id),"official attendance grants an automatic achievement");
  for (const id of [durationDefinition.json.id,graduationDefinition.json.id,modalitiesDefinition.json.id]) {
    assert.ok(adultAchievements.json.awards.some(item=>item.achievementId===id),"authoritative sources grant configured automatic milestones");
  }
  assert.ok(!JSON.stringify(adultAchievements.json).includes("Conquista secreta sintética"),"hidden locked achievements reveal no details");
  assert.ok(!adultAchievements.json.awards.some(item=>item.achievementId===hiddenDefinition.json.id),"self-reported training sessions do not satisfy official attendance thresholds");
  assert.equal((await portalCall(adultPage,`/api/portal/dependents/${otherStudentId}/achievements`)).status,403,"cross-organization achievements are denied");
  await adultPage.goto(publicOrigin + `/portal/alunos/${adultId}/conquistas/`);
  await adultPage.getByRole("heading",{name:"Desafios e conquistas"}).waitFor();
  await adultPage.getByRole("heading",{name:"Hall da Fama pessoal"}).waitFor();
  await adultPage.getByText("Presença sintética verificada").waitFor();
  const awardedOnce = await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.student_achievement_awards WHERE organization_id=$1 AND student_id=$2 AND achievement_id=$3",[org,adultId,attendanceDefinition.json.id])).rows[0].count);
  await portalCall(adultPage,`/api/portal/dependents/${adultId}/achievements`);
  const awardedTwice = await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.student_achievement_awards WHERE organization_id=$1 AND student_id=$2 AND achievement_id=$3",[org,adultId,attendanceDefinition.json.id])).rows[0].count);
  assert.equal(awardedOnce,1);assert.equal(awardedTwice,1,"automatic evaluation is idempotent");
  const changedThreshold = await adminCall(adminPage,`${achievementRoot}/definitions/${attendanceDefinition.json.id}`,"PUT",{name:"Presença revisada sintética",description:"Nova meta para novas concessões",icon:"Medal",disciplineId,audience:"adult",rule:"attendance",threshold:100,hidden:false,state:"active",revision:1});
  assert.equal(changedThreshold.status,200,JSON.stringify(changedThreshold.json));
  const preservedAutomatic = await portalCall(adultPage,`/api/portal/dependents/${adultId}/achievements`);
  assert.equal(preservedAutomatic.json.awards.find(item=>item.achievementId===attendanceDefinition.json.id)?.definition.name,"Presença sintética verificada","existing awards keep their original rule snapshot after a definition changes");

  const sourceStatuses = await withDb(school,async db=>(await db.query("SELECT session_id,status FROM platform.attendance WHERE organization_id=$1 AND student_id=$2 AND status IN ('present','late')",[org,adultId])).rows);
  assert.ok(sourceStatuses.length>0);
  await withDb(school,db=>db.query("UPDATE platform.attendance SET status='absent' WHERE organization_id=$1 AND student_id=$2 AND status IN ('present','late')",[org,adultId]));
  const correctedSources = await portalCall(adultPage,`/api/portal/dependents/${adultId}/achievements`);
  assert.ok(!correctedSources.json.awards.some(item=>item.achievementId===attendanceDefinition.json.id),"corrected attendance revokes a previously automatic award");
  await withDb(school,async db=>{for(const row of sourceStatuses) await db.query("UPDATE platform.attendance SET status=$3 WHERE organization_id=$1 AND session_id=$2 AND student_id=$4",[org,row.session_id,row.status,adultId]);});
  const restoredSources = await portalCall(adultPage,`/api/portal/dependents/${adultId}/achievements`);
  assert.ok(restoredSources.json.awards.some(item=>item.achievementId===attendanceDefinition.json.id),"restored official attendance restores the award");
  const correctionEvents = await withDb(school,async db=>(await db.query("SELECT action FROM platform.achievement_award_events WHERE organization_id=$1 AND award_id=(SELECT id FROM platform.student_achievement_awards WHERE organization_id=$1 AND student_id=$2 AND achievement_id=$3) ORDER BY revision",[org,adultId,attendanceDefinition.json.id])).rows.map(row=>row.action));
  assert.deepEqual(correctionEvents,["grant","revoke","restore"],"automatic source corrections are audited once");
  const childRecognition = await adminCall(adminPage,`${achievementRoot}/awards`,"POST",{studentId:minorId,achievementId:manualDefinition.json.id,awardedOn:schoolToday,message:"Mensagem compartilhada infantil",privateJustification:"Justificativa interna sintética"});
  assert.equal(childRecognition.status,201,JSON.stringify(childRecognition.json));
  assert.equal((await adminCall(adminPage,`${achievementRoot}/awards`,"POST",{studentId:minorId,achievementId:manualDefinition.json.id,awardedOn:schoolToday,message:"Duplicada",privateJustification:"Justificativa interna sintética"})).status,409);
  const assessmentRoot = `/admin/martial-arts/${org}/academic-assessments`;
  const criterionId = randomUUID();
  const templateBody = { disciplineId, classId:null, levelId:null, audience:"adult", name:"Avaliação técnica sintética", description:"", criteria:[{id:criterionId,name:"Critério configurado",scale:{type:"numeric",min:0,max:10}}], active:true, revision:0 };
  const assessmentTemplate = await adminCall(adminPage, `${assessmentRoot}/templates`, "POST", templateBody);
  assert.equal(assessmentTemplate.status,201,JSON.stringify(assessmentTemplate.json));
  const assessment = await adminCall(adminPage, assessmentRoot,"POST",{studentId:adultId,templateId:assessmentTemplate.json.id,templateRevision:1,assessedOn:schoolToday,results:{[criterionId]:6},feedback:"Feedback compartilhado sintético",internalNotes:"Nota interna secreta sintética"});
  assert.equal(assessment.status,201,JSON.stringify(assessment.json));
  const academicHistory = () => portalCall(adultPage, `/api/portal/dependents/${adultId}/progression`);
  assert.equal((await academicHistory()).json.assessments.length,0,"draft assessments stay private");
  const publishedAssessment = await adminCall(adminPage,`${assessmentRoot}/${assessment.json.id}/visibility`,"PUT",{revision:1,published:true});
  assert.equal(publishedAssessment.status,200,JSON.stringify(publishedAssessment.json));
  const correction = await adminCall(adminPage, `${assessmentRoot}/${assessment.json.id}`, "PUT", {revision:2,results:{[criterionId]:7},feedback:"Feedback corrigido",internalNotes:"Nota interna secreta sintética"});
  assert.equal(correction.status,200,JSON.stringify(correction.json));
  const childTemplate = await adminCall(adminPage,`${assessmentRoot}/templates`,"POST",{...templateBody,audience:"child",name:"Diário infantil sintético"});
  assert.equal(childTemplate.status,201,JSON.stringify(childTemplate.json));
  const childAssessment = await adminCall(adminPage,assessmentRoot,"POST",{studentId:minorId,templateId:childTemplate.json.id,templateRevision:1,assessedOn:schoolToday,results:{[criterionId]:4},feedback:"Observação pedagógica compartilhada",internalNotes:"Observação interna infantil"});
  assert.equal(childAssessment.status,201,JSON.stringify(childAssessment.json));
  assert.equal((await adminCall(adminPage,`${assessmentRoot}/${childAssessment.json.id}/visibility`,"PUT",{revision:1,published:true})).status,200);
  await adminPage.goto(adminOrigin + "/martial-arts/academic-assessments");
  await adminPage.getByRole("heading",{name:"Avaliações e evolução",exact:true}).waitFor();
  await adminPage.getByRole("combobox",{name:/Modalidade/}).first().selectOption(disciplineId);
  await adminPage.getByRole("row").filter({hasText:"Avaliação técnica sintética"}).getByText("Ativo",{exact:true}).waitFor();
  await adminPage.goto(adminOrigin + "/martial-arts/portal-access");
  await adminPage.getByRole("heading", { name: "Acesso ao portal do aluno" }).waitFor();
  await adultPage.goto(publicOrigin + `/portal/alunos/${adultId}/progresso/`);
  await adultPage.getByRole("heading",{name:"Minha evolução",exact:true}).waitFor();
  await adultPage.getByText("Feedback corrigido",{exact:true}).waitFor();
  assert.equal(await adultPage.getByText("Nota interna secreta sintética",{exact:true}).count(),0);
  const independentTemplate = await adminCall(adminPage,`${assessmentRoot}/templates`,"POST",{...templateBody,disciplineId:secondDisciplineId,name:"Avaliação SZT sintética"});
  assert.equal(independentTemplate.status,201,JSON.stringify(independentTemplate.json));
  const independentAssessment = await adminCall(adminPage,assessmentRoot,"POST",{studentId:adultId,templateId:independentTemplate.json.id,templateRevision:1,assessedOn:schoolToday,results:{[criterionId]:2},feedback:"Evolução independente",internalNotes:""});
  assert.equal(independentAssessment.status,201,JSON.stringify(independentAssessment.json));
  await adminCall(adminPage,`${assessmentRoot}/${independentAssessment.json.id}/visibility`,"PUT",{revision:1,published:true});
  const bothModalities = (await academicHistory()).json.assessments;
  assert.ok(bothModalities.some(item=>item.disciplineId===disciplineId)&&bothModalities.some(item=>item.disciplineId===secondDisciplineId));
  const withdraw = await adminCall(adminPage,`${assessmentRoot}/${independentAssessment.json.id}/visibility`,"PUT",{revision:2,published:false});
  assert.equal(withdraw.status,200,JSON.stringify(withdraw.json));
  assert.equal((await academicHistory()).json.assessments.length,1,"withdrawn assessments leave the shared history immediately");
  const crossSchoolAssessment = await adminCall(adminPage,assessmentRoot,"POST",{studentId:otherStudentId,templateId:assessmentTemplate.json.id,templateRevision:1,assessedOn:schoolToday,results:{[criterionId]:6},feedback:"",internalNotes:""});
  assert.equal(crossSchoolAssessment.status,400,"cross-organization assessment creation is rejected");
  const templateEdit = await adminCall(adminPage,`${assessmentRoot}/templates/${assessmentTemplate.json.id}`,"PUT",{...templateBody,name:"Modelo revisado",revision:1,criteria:[{id:criterionId,name:"Novo critério",scale:{type:"numeric",min:0,max:100}}]});
  assert.equal(templateEdit.status,200,JSON.stringify(templateEdit.json));
  const sharedAssessment = (await academicHistory()).json.assessments[0];
  assert.equal(sharedAssessment.template.name,templateBody.name);
  assert.equal(sharedAssessment.template.criteria[0].scale.max,10,"template changes preserve the recorded scale");
  assert.equal(sharedAssessment.results[criterionId],7);
  assert.ok(!JSON.stringify(sharedAssessment).includes("Nota interna"));
  const tuitionPolicy=await adminCall(adminPage,`${trainingRoot}/settings`,"PUT",{studentAccessEnabled:true,tuitionEnforcementEnabled:true,gracePeriodDays:0,revision:3});
  assert.equal(tuitionPolicy.status,200,JSON.stringify(tuitionPolicy.json));
  const tuitionPreview=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.equal(tuitionPreview.status,200,JSON.stringify(tuitionPreview.json));
  assert.ok(tuitionPreview.json.modalities.length>0&&tuitionPreview.json.modalities.every(item=>item.reasonCode==="missing_agreement"),"legacy enrollment without an explicit financial agreement is not inferred as paid");
  assert.equal((await academicHistory()).json.assessments.length,1,"tuition restrictions do not block shared academic history");
  const adultFinancialList=await adultPage.evaluate(async id=>{const r=await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"});return {status:r.status,data:await r.json()};},adultId);
  assert.equal(adultFinancialList.status,200,JSON.stringify(adultFinancialList.data));
  assert.equal(adultFinancialList.data.items.length,0,"financial enforcement hides content when a current linked agreement is missing");
  assert.ok(adultFinancialList.data.restriction.detail?.length>0&&adultFinancialList.data.restriction.financialLink==="/portal/financeiro/","financially authorized adult sees the reason and financial link");
  await withDb(school,async db=>{
    await db.query("INSERT INTO platform.student_plans(organization_id,id,student_id,plan_id,agreed_cents,interval_months,starts_on,due_day) VALUES ($1,$2,$3,$4,17500,1,$5,10)",[org,adultStudentPlanId,adultId,combinedPlanId,schoolToday]);
    await db.query("INSERT INTO platform.student_plan_modalities(organization_id,student_plan_id,discipline_id,discipline_name,weekly_lessons) VALUES ($1,$2,$3,'Krav Maga Bukan',2),($1,$2,$4,'Shen Zhen Tao',1)",[org,adultStudentPlanId,disciplineId,secondDisciplineId]);
    await db.query("INSERT INTO platform.student_plan_enrollments(organization_id,student_plan_id,enrollment_id,student_id,discipline_id) SELECT $1,$2,e.id,e.student_id,e.discipline_id FROM platform.enrollments e WHERE e.organization_id=$1 AND e.student_id=$3 AND e.discipline_id IN ($4,$5) AND e.status='active'",[org,adultStudentPlanId,adultId,disciplineId,secondDisciplineId]);
    await db.query("INSERT INTO platform.charges(organization_id,id,student_id,student_plan_id,kind,description,period_start,original_cents,discount_cents,due_date,created_by) VALUES ($1,$2,$3,$4,'recurring','Mensalidade sintética',date_trunc('month',$5::date)::date,10000,0,$6,$7)",[org,adultChargeId,adultId,adultStudentPlanId,schoolToday,schoolToday,adminId]);
  });
  await withDb(school, async db => {
    await db.query("UPDATE platform.student_plans SET starts_on=(date_trunc('month',$3::date)-interval '1 month')::date WHERE organization_id=$1 AND id=$2", [org, adultStudentPlanId, schoolToday]);
  });
  const missingBilling = await adminCall(adminPage, `${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.equal(missingBilling.status, 200);
  assert.ok(missingBilling.json.modalities.length === 2 && missingBilling.json.modalities.every(item => !item.allowed && item.reasonCode === "missing_billing"));
  await withDb(school, async db => {
    await db.query("UPDATE platform.student_plans SET starts_on=$3 WHERE organization_id=$1 AND id=$2", [org, adultStudentPlanId, schoolToday]);
  });
  for (const dueDate of [schoolToday, dateOffset(1)]) {
    await withDb(school, db => db.query("UPDATE platform.charges SET due_date=$3 WHERE organization_id=$1 AND id=$2", [org, adultChargeId, dueDate]));
    const upcoming = await adminCall(adminPage, `${trainingRoot}/students/${adultId}/tuition-preview`);
    assert.equal(upcoming.status, 200);
    assert.ok(upcoming.json.modalities.length === 2 && upcoming.json.modalities.every(item => item.allowed && item.reasonCode === "upcoming"));
  }
  await withDb(school, db => db.query("UPDATE platform.charges SET due_date=$3 WHERE organization_id=$1 AND id=$2", [org, adultChargeId, dateOffset(-1)]));
  const overduePreview=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.equal(overduePreview.status,200,JSON.stringify(overduePreview.json));
  assert.ok(overduePreview.json.modalities.every(item=>item.reasonCode==="overdue"),"an overdue recurring charge blocks each explicitly linked modality");
  const graceBoundary=await adminCall(adminPage,`${trainingRoot}/settings`,"PUT",{studentAccessEnabled:true,tuitionEnforcementEnabled:true,gracePeriodDays:1,revision:4});
  assert.equal(graceBoundary.status,200,JSON.stringify(graceBoundary.json));
  const gracePreview=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.ok(gracePreview.json.modalities.every(item=>item.allowed&&item.reasonCode==="grace_period"),"the exact last day of configured grace remains eligible in school time");
  const graceList=await adultPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).json(),adultId);
  assert.ok(graceList.items.length>0,"content remains available through the inclusive grace boundary");
  const zeroGrace=await adminCall(adminPage,`${trainingRoot}/settings`,"PUT",{studentAccessEnabled:true,tuitionEnforcementEnabled:true,gracePeriodDays:0,revision:5});
  assert.equal(zeroGrace.status,200,JSON.stringify(zeroGrace.json));
  const zeroGracePreview=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.ok(zeroGracePreview.json.modalities.every(item=>item.reasonCode==="overdue"),"eligibility is restricted after the configured grace boundary");
  await withDb(school,async db=>db.query("INSERT INTO platform.payments(organization_id,id,charge_id,amount_cents,payment_date,method,created_by) VALUES ($1,$2,$3,4000,$4,'pix',$5)",[org,adultPartialPaymentId,adultChargeId,schoolToday,adminId]));
  const partialPreview=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.equal(partialPreview.status,200,JSON.stringify(partialPreview.json));
  assert.ok(partialPreview.json.modalities.every(item=>item.reasonCode==="partial_overdue"),"a partial overdue recurring payment remains restricted");
  const partialList=await adultPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).json(),adultId);
  assert.equal(partialList.items.length,0,"partial overdue payment does not expose materials");
  await withDb(school,async db=>db.query("INSERT INTO platform.payments(organization_id,id,charge_id,amount_cents,payment_date,method,created_by) VALUES ($1,$2,$3,6000,$4,'cash',$5)",[org,adultFinalPaymentId,adultChargeId,schoolToday,adminId]));
  const paidPreview=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.equal(paidPreview.status,200,JSON.stringify(paidPreview.json));
  assert.ok(paidPreview.json.modalities.every(item=>item.allowed),"full payment immediately restores all modalities in the combined plan");
  const paidList=await adultPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).json(),adultId);
  assert.ok(paidList.items.some(item=>item.title==="Material Krav atual sintético"),"full payment restores eligible materials on the next request");
  await withDb(school,async db=>db.query("UPDATE platform.payments SET reversed_at=now(),reversed_by=$3,reversal_reason='Estorno sintético de teste' WHERE organization_id=$1 AND id=ANY($2)",[org,[adultPartialPaymentId,adultFinalPaymentId],adminId]));
  const reversedPreview=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.equal(reversedPreview.status,200,JSON.stringify(reversedPreview.json));
  assert.ok(reversedPreview.json.modalities.every(item=>item.reasonCode==="reversed_overdue"),"payment reversals immediately revoke eligibility for both modalities");
  const reversedList=await adultPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).json(),adultId);
  assert.equal(reversedList.items.length,0,"reversing recorded payments blocks materials on the next request");
  const setAdultFinancialScope = enabled => withDb(core, db => db.query(
    "UPDATE platform.portal_access SET financial_access=$4 WHERE organization_id=$1 AND user_id=(SELECT id FROM platform.users WHERE email=$2) AND student_id=$3 AND access_kind='student' AND revoked_at IS NULL",
    [org, adultEmail, adultId, enabled],
  ));
  await setAdultFinancialScope(false);
  try {
    const neutral = await portalCall(adultPage, `/api/portal/training-library/${adultId}`);
    assert.equal(neutral.status, 200);
    assert.equal(neutral.json.items.length, 0);
    assert.ok(neutral.json.restriction?.message?.length);
    assert.ok(!neutral.json.restriction.detail && !neutral.json.restriction.financialLink, "adult academic access alone does not reveal financial details");
  } finally {
    await setAdultFinancialScope(true);
  }
  const mediaWhileRestricted = await adultPage.evaluate(async ({ video, pdf }) => Promise.all([
    fetch(video, { headers: { Range: "bytes=2-5" }, cache: "no-store" }).then(response => response.status),
    fetch(pdf, { cache: "no-store" }).then(response => response.status),
  ]), { video: videoAsset.href, pdf: pdfItem.assets[0].href });
  assert.equal((await portalCall(adultPage, progressPath, "POST", { seconds: 8 })).status, 404);
  assert.deepEqual(mediaWhileRestricted, [404, 404], "overdue tuition denies previously issued private video and PDF URLs");
  const exemption=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/exemptions`,"POST",{disciplineId:null,startsOn:schoolToday,endsOn:dateOffset(30),reason:"Isenção sintética autorizada para validação"});
  assert.equal(exemption.status,201,JSON.stringify(exemption.json));
  const siblingPreview=await adminCall(adminPage,`${trainingRoot}/students/${siblingId}/tuition-preview`);
  assert.ok(siblingPreview.json.modalities.every(item=>item.reasonCode==="missing_agreement"),"an adult exemption never grants financial eligibility to a family member");
  const exemptList=await adultPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).json(),adultId);
  assert.ok(exemptList.items.some(item=>item.title==="Material Krav atual sintético"),"a current explicit exemption permits eligible content");
  const revoke=await adminCall(adminPage,`${trainingRoot}/exemptions/${exemption.json.id}/revoke`,"POST",{reason:"Fim da validação sintética"});
  assert.equal(revoke.status,201,JSON.stringify(revoke.json));
  const afterRevoke=await adultPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).json(),adultId);
  assert.equal(afterRevoke.items.length,0,"revoking the exemption blocks content on the next request");
  const modalityExemption=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/exemptions`,"POST",{disciplineId,startsOn:schoolToday,endsOn:dateOffset(30),reason:"Isenção sintética somente para Krav Maga"});
  assert.equal(modalityExemption.status,201,JSON.stringify(modalityExemption.json));
  const scopedPreview=await adminCall(adminPage,`${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.ok(scopedPreview.json.modalities.find(item=>item.disciplineId===disciplineId)?.reasonCode==="exempt");
  assert.ok(scopedPreview.json.modalities.find(item=>item.disciplineId===secondDisciplineId)?.reasonCode==="reversed_overdue","a modality exemption does not clear a combined-plan debt in another modality");
  const scopedList=await adultPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).json(),adultId);
  assert.ok(scopedList.items.some(item=>item.title==="Material Krav atual sintético")&&!scopedList.items.some(item=>item.title==="Material SZT atual sintético"),"content delivery honors the exact exempt modality");
  const revokeModality=await adminCall(adminPage,`${trainingRoot}/exemptions/${modalityExemption.json.id}/revoke`,"POST",{reason:"Fim da isenção específica sintética"});
  assert.equal(revokeModality.status,201,JSON.stringify(revokeModality.json));
  await withDb(school, async db => {
    await db.query("UPDATE platform.student_plans SET starts_on=$3, ends_on=$3, active=false WHERE organization_id=$1 AND id=$2", [org, adultStudentPlanId, dateOffset(-1)]);
    await db.query("INSERT INTO platform.student_plans(organization_id,id,student_id,plan_id,agreed_cents,interval_months,starts_on,due_day) VALUES ($1,$2,$3,$4,17500,1,$5,10)", [org, replacementPlanId, adultId, combinedPlanId, schoolToday]);
    await db.query("INSERT INTO platform.student_plan_modalities(organization_id,student_plan_id,discipline_id,discipline_name,weekly_lessons) SELECT organization_id,$3,discipline_id,discipline_name,weekly_lessons FROM platform.student_plan_modalities WHERE organization_id=$1 AND student_plan_id=$2", [org, adultStudentPlanId, replacementPlanId]);
    await db.query("INSERT INTO platform.student_plan_enrollments(organization_id,student_plan_id,enrollment_id,student_id,discipline_id) SELECT organization_id,$3,enrollment_id,student_id,discipline_id FROM platform.student_plan_enrollments WHERE organization_id=$1 AND student_plan_id=$2", [org, adultStudentPlanId, replacementPlanId]);
  });
  const historicalBalance = await adminCall(adminPage, `${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.equal(historicalBalance.status, 200);
  assert.ok(historicalBalance.json.modalities.length === 2 && historicalBalance.json.modalities.every(item => !item.allowed && item.reasonCode === "reversed_overdue"), "replacing a plan does not clear an overdue balance on the closed agreement");
  await withDb(school, async db => {
    await db.query("INSERT INTO platform.student_plans(organization_id,id,student_id,plan_id,agreed_cents,interval_months,starts_on,due_day) VALUES ($1,$2,$3,$4,17500,1,$5,28)", [org, independentPlanId, adultId, combinedPlanId, schoolToday]);
    await db.query("INSERT INTO platform.student_plan_modalities(organization_id,student_plan_id,discipline_id,discipline_name,weekly_lessons) SELECT organization_id,$4,discipline_id,discipline_name,weekly_lessons FROM platform.student_plan_modalities WHERE organization_id=$1 AND student_plan_id=$2 AND discipline_id=$3", [org, replacementPlanId, secondDisciplineId, independentPlanId]);
    await db.query("UPDATE platform.student_plan_enrollments SET student_plan_id=$4 WHERE organization_id=$1 AND student_plan_id=$2 AND discipline_id=$3", [org, replacementPlanId, secondDisciplineId, independentPlanId]);
    await db.query("DELETE FROM platform.student_plan_enrollments WHERE organization_id=$1 AND student_plan_id=$2 AND discipline_id=$3", [org, adultStudentPlanId, secondDisciplineId]);
    await db.query("DELETE FROM platform.student_plan_modalities WHERE organization_id=$1 AND student_plan_id=ANY($2) AND discipline_id=$3", [org, [adultStudentPlanId, replacementPlanId], secondDisciplineId]);
    await db.query("INSERT INTO platform.charges(organization_id,id,student_id,kind,description,original_cents,due_date,created_by) VALUES ($1,$2,$3,'exam','Exame sintético',10000,$4,$5)", [org, unrelatedChargeId, adultId, dateOffset(-1), adminId]);
  });
  const independent = await adminCall(adminPage, `${trainingRoot}/students/${adultId}/tuition-preview`);
  assert.equal(independent.status, 200);
  assert.equal(independent.json.modalities.find(item => item.disciplineId === disciplineId)?.reasonCode, "reversed_overdue");
  assert.equal(independent.json.modalities.find(item => item.disciplineId === secondDisciplineId)?.allowed, true, "debt on a separate modality or exam does not block this agreement");
  const restorePolicy=await adminCall(adminPage,`${trainingRoot}/settings`,"PUT",{studentAccessEnabled:true,tuitionEnforcementEnabled:false,gracePeriodDays:0,revision:6});
  assert.equal(restorePolicy.status,200,JSON.stringify(restorePolicy.json));
  const sessionCountAfterPolicy=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.training_sessions WHERE organization_id=$1 AND student_id=$2",[org,adultId])).rows[0].count);
  assert.equal(sessionCountAfterPolicy,sessionCountBeforePolicy,"tuition restriction and exemption revocation preserve training session history");
  const recurringCount=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.charges WHERE organization_id=$1 AND student_plan_id=$2 AND kind='recurring'",[org,adultStudentPlanId])).rows[0].count);
  assert.equal(recurringCount,1,"eligibility reads never create billing records");
  const policyAudit=await withDb(school,async db=>(await db.query("SELECT event_type,count(*)::int AS count FROM platform.training_library_policy_events WHERE organization_id=$1 GROUP BY event_type",[org])).rows);
  assert.equal(policyAudit.find(item=>item.event_type==="settings_updated")?.count,6,"every configured policy change is audited");
  assert.equal(policyAudit.find(item=>item.event_type==="exemption_granted")?.count,2);
  assert.equal(policyAudit.find(item=>item.event_type==="exemption_revoked")?.count,2);



  const adultCookies = await adultContext.cookies(publicOrigin);
  const adultSession = adultCookies.find(({ name }) => name === "martial_portal_session");
  assert.ok(adultSession?.httpOnly && adultSession.sameSite === "Lax");
  assert.equal(await adultPage.evaluate(() => document.cookie.includes("martial_portal_session")), false);
  const adultSessionToken = adultSession.value;
  const crossAdmin = await fetch(`${apiOrigin}${root}`, { headers: {
    "x-auth-bridge": adminBridge, Origin: adminOrigin, Cookie: `platform_admin_auth_session=${adultSessionToken}`,
  } });
  assert.equal(crossAdmin.status, 401, "a portal session cannot authenticate an admin endpoint");
  const crossPortal = await fetch(`${apiOrigin}/portal/auth/me`, { headers: {
    "x-auth-bridge": bridge, Cookie: `martial_portal_session=${(await adminContext.cookies(adminOrigin)).find(({ name }) => name === "platform_admin_auth_session")?.value ?? ""}`,
  } });
  assert.equal(crossPortal.status, 401, "an admin session cannot authenticate the student portal");
  const crossOrganizationStatuses = await adultPage.evaluate(async (student) => Promise.all(
    ["academic", "attendance", "schedule", "progression"].map(async (section) =>
      (await fetch(`/api/portal/dependents/${student}/${section}`, { cache: "no-store" })).status),
  ), otherStudentId);
  assert.deepEqual(crossOrganizationStatuses, [403, 403, 403, 403], "academic endpoints reject students from another organization");
  const missingCsrf = await adultPage.evaluate(async () => (await fetch("/api/portal/auth/password/change", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: "x", newPassword: "x" }),
  })).status);
  assert.equal(missingCsrf, 403, "portal password changes require CSRF");
  const activationToken = new URL(adultInvite).hash.slice(1);
  const reused = await adultPage.evaluate(async (token) => (await fetch("/api/portal/auth/activation/inspect", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
  })).status, activationToken);
  assert.equal(reused, 401, "activation links are single use");
  assert.equal(urlsSeen.some((url) => url.includes(activationToken)), false, "invitation token does not appear in request URLs");
  await adultPage.goto(publicOrigin + "/portal/perfil/");
  await adultPage.getByLabel("Senha atual").fill(portalPassword);
  await adultPage.getByLabel("Nova senha (mínimo de 14 bytes)").fill("PortalAlunoNovaSenha1234!");
  await adultPage.getByLabel("Repita a nova senha").fill("PortalAlunoNovaSenha1234!");
  await adultPage.getByRole("button", { name: "Alterar senha" }).click();
  await adultPage.getByText("Senha alterada. As outras sessões do portal foram encerradas.").waitFor();
  await adultPage.goto(publicOrigin+"/portal/login/");
  await adultPage.getByLabel("E-mail ou usuário").fill(adultEmail);
  await adultPage.getByLabel("Senha").fill("PortalAlunoNovaSenha1234!");
  await adultPage.getByRole("button",{name:"Entrar"}).click();
  await adultPage.waitForURL(publicOrigin+"/portal/");

  const minorContext = await browser.newContext({ viewport: { width: 768, height: 900 } });
  const minorPage = await minorContext.newPage();
  await activate(minorPage, minorInvite, minorPassword);
  const minorPaidEventInput={...paidEventInput,name:"Oficina paga para menor",audience:"child",disciplineId:null,graduationLevelId:null,classId:null,capacity:10};
  const minorPaidEvent=await adminCall(adminPage,eventRoot,"POST",minorPaidEventInput);
  assert.equal(minorPaidEvent.status,201,JSON.stringify(minorPaidEvent.json));
  const minorPaidRequest=await portalCall(minorPage,`/api/portal/dependents/${minorId}/events/${minorPaidEvent.json.id}/registrations`,"POST",{studentId:minorId});
  assert.equal(minorPaidRequest.status,403,"a minor student account cannot authorize a paid event registration");
  const adultOnChildEvent=await portalCall(adultPage,`/api/portal/dependents/${adultId}/events/${minorPaidEvent.json.id}/registrations`,"POST",{studentId:adultId});
  assert.equal(adultOnChildEvent.status,409,"event audience restriction rejects adults from child-only events");
  const simultaneousAttendees=await Promise.all([
    portalCall(adultPage,`/api/portal/dependents/${adultId}/events/${freeEvent.json.id}/registrations`,"POST",{studentId:adultId}),
    portalCall(minorPage,`/api/portal/dependents/${minorId}/events/${freeEvent.json.id}/registrations`,"POST",{studentId:minorId}),
  ]);
  assert.deepEqual(simultaneousAttendees.map(response=>response.status).sort(),[201,409],"two different students cannot concurrently overbook a one-person event");
  const admittedFreeRequest=simultaneousAttendees.find(response=>response.status===201);
  const freeEventDecision=await adminCall(adminPage,`${eventRoot}/registrations/${admittedFreeRequest.json.id}/decision`,"PUT",{revision:1,action:"confirm"});
  assert.equal(freeEventDecision.status,200,JSON.stringify(freeEventDecision.json));
  assert.equal((await adminCall(adminPage,`${eventRoot}/${freeEvent.json.id}/registrations`)).json.length,1,"capacity is enforced across distinct students");
  const freeEventCharges=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.charges WHERE organization_id=$1 AND description='Evento: Aula aberta sintética'",[org])).rows[0].count);
  assert.equal(freeEventCharges,0,"free event confirmation creates no charge");
  const batchEventInput={...freeEventInput,revision:0,name:"Evento de chamada em lote",capacity:2};
  const batchEvent=await adminCall(adminPage,eventRoot,"POST",batchEventInput);
  assert.equal(batchEvent.status,201,JSON.stringify(batchEvent.json));
  const batchRegistrations=await Promise.all([adultId,minorId].map(studentId=>adminCall(adminPage,`${eventRoot}/${batchEvent.json.id}/registrations`,"POST",{studentId})));
  assert.deepEqual(batchRegistrations.map(response=>response.status),[201,201],"administrators can register two eligible participants");
  for(const registration of batchRegistrations)assert.equal((await adminCall(adminPage,`${eventRoot}/registrations/${registration.json.id}/decision`,"PUT",{revision:1,action:"confirm"})).status,200);
  const batchAttendanceItems=batchRegistrations.map(registration=>({registrationId:registration.json.id,revision:2,status:"present",confirmParticipation:true}));
  assert.equal((await adminCall(adminPage,`${eventRoot}/${paidEvent.json.id}/attendance/batch`,"POST",{items:batchAttendanceItems})).status,409,"bulk attendance cannot mutate registrations from another event");
  const beforeBatch=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.school_event_registrations WHERE organization_id=$1 AND event_id=$2 AND attendance_status='unmarked'",[org,batchEvent.json.id])).rows[0].count);
  assert.equal(beforeBatch,2,"mismatched bulk request rolls back every attendance update");
  const validBatch=await adminCall(adminPage,`${eventRoot}/${batchEvent.json.id}/attendance/batch`,"POST",{items:batchAttendanceItems});
  assert.equal(validBatch.status,201,JSON.stringify(validBatch.json));assert.equal(validBatch.json.updated,2);
  const batchEventRecord=await withDb(school,async db=>(await db.query("SELECT id,revision FROM platform.school_event_registrations WHERE organization_id=$1 AND event_id=$2 ORDER BY student_id LIMIT 1",[org,batchEvent.json.id])).rows[0]);
  assert.equal((await adminCall(adminPage,`${eventRoot}/registrations/${batchEventRecord.id}/attendance`,"PUT",{revision:3,status:"absent",confirmParticipation:false})).status,200,"authorized instructor can correct participation");
  assert.equal((await adminCall(adminPage,`${eventRoot}/registrations/${batchEventRecord.id}/attendance`,"PUT",{revision:4,status:"present",confirmParticipation:true})).status,200);
  const attendanceAudit=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.school_event_registration_events WHERE organization_id=$1 AND registration_id=$2 AND action='attendance_marked'",[org,batchEventRecord.id])).rows[0].count);
  assert.equal(attendanceAudit,3,"bulk marking and later corrections each leave an audit record");
  assert.equal(await minorPage.evaluate(async (id) => (await fetch(`/api/portal/dependents/${id}/contract`)).status, minorId), 403, "minor account cannot access contract changes");
  await minorPage.locator(".j-access > summary").click();
  await minorPage.getByRole("link", { name: "Abrir acesso" }).waitFor();
  const minorFinancial = await withDb(core, async (db) => db.query(`SELECT financial_access FROM platform.portal_access
    WHERE organization_id=$1 AND student_id=$2 AND access_kind='student' AND revoked_at IS NULL`, [org, minorId]));
  assert.equal(minorFinancial.rows[0].financial_access, false, "an individual minor account never receives financial scope");
  assert.equal(await minorPage.evaluate(async () => (await fetch('/api/portal/financial')).status), 403,
    "API blocks financial amounts for minor student accounts");
  const minorRoutines=await portalCall(minorPage,`/api/portal/training-routines/${minorId}`);
  assert.equal(minorRoutines.status,200);assert.equal(minorRoutines.json.canRecord,true);
  assert.deepEqual(minorRoutines.json.routines.map(item=>item.id),[childRoutine.json.id],"a child account receives only child-audience routines for its own current modality and graduation");
  const childSession=await portalCall(minorPage,`/api/portal/training-routines/${minorId}/sessions`,"POST",{routineId:childRoutine.json.id,disciplineId});
  assert.equal(childSession.status,201);
  const childExercise=minorRoutines.json.routines[0].exercises[0].id;
  assert.equal((await portalCall(minorPage,`/api/portal/training-routines/${minorId}/sessions/${childSession.json.id}/exercises/${childExercise}/complete`,"POST")).status,201);
  assert.equal((await portalCall(minorPage,`/api/portal/training-routines/${minorId}/sessions/${childSession.json.id}/finish`,"POST")).status,201);

  const guardianAccesses = [minorId, siblingId].flatMap((studentId) => [
    { kind: "guardian", studentId, guardianId, personalAccess: false, academicAccess: true,
      financialAccess: false, contractAccess: true, childAccountAuthorized: false, relationshipVerified: true },
    { kind: "payer", studentId, guardianId, personalAccess: false, academicAccess: false,
      financialAccess: true, childAccountAuthorized: false, relationshipVerified: true },
  ]);
  const guardianInvite = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [invitation(
    guardianAccesses, "Responsável Portal Sintético", guardianEmail)] });
  assert.equal(guardianInvite.status, 201, JSON.stringify(guardianInvite.json));
  const guardianUrl = guardianInvite.json.items[0].invitationUrl;
  const guardianContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const guardianPage = await guardianContext.newPage();
  await activate(guardianPage, guardianUrl, guardianPassword);

  if (pushOnly) {
    const adminSettings = `${root}/push-settings`;
    assert.equal((await adminCall(adminPage,adminSettings,"PUT",{enabled:true,categories:["events","financial"]})).status,200);
    const deviceInput = (device,categories) => ({
      endpoint:`https://fcm.googleapis.com/fcm/send/${org}/${device}`,expirationTime:null,
      keys:{p256dh:"B"+"A".repeat(86),auth:"A".repeat(22)},categories,
    });
    const second = await (await browser.newContext()).newPage();
    await second.goto(publicOrigin+"/portal/login/");
    await second.getByLabel("E-mail ou usuário").fill(adultEmail);
    await second.getByLabel("Senha").fill("PortalAlunoNovaSenha1234!");
    await second.getByRole("button",{name:"Entrar"}).click();
    await second.waitForURL(publicOrigin+"/portal/");
    const register = async (page,device,categories) => {
      const result = await portalCall(page,"/api/portal/push/register","POST",deviceInput(device,categories));
      assert.equal(result.status,201,JSON.stringify(result.json));
    };
    await register(adultPage,"first",["events","financial"]);
    await register(second,"second",["events"]);
    await register(guardianPage,"guardian",["events"]);
    await register(minorPage,"minor",["financial"]);
    const secondSettings = await portalCall(second,"/api/portal/push/settings");
    assert.deepEqual(secondSettings.json.devices.map(device=>device.categories),[["events"]]);
    assert.equal((await adminCall(adminPage,`/admin/martial-arts/${otherOrg}/portal-access/push-settings`)).status,403);
    const bad = {...deviceInput("bad",["events"]),endpoint:"https://fcm.googleapis.com@127.0.0.1/"};
    assert.equal((await portalCall(second,"/api/portal/push/register","POST",bad)).status,400);
    const eventNotice = (email,student,key,category="event_registration",scope="academic") => withDb(core, async db=>{
      const {rows:[recipient]} = await db.query("SELECT id FROM platform.users WHERE email=$1",[email]);
      await withDb(school, schoolDb=>schoolDb.query(`INSERT INTO platform.portal_notifications
        (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href)
        VALUES($1,$2,$3,$4,$5,$6,'Título privado','Mensagem privada','/portal/')`,
        [org,recipient.id,student,category,scope,key]));
    });
    await eventNotice(adultEmail,adultId,"push-event-a");
    await eventNotice(guardianEmail,minorId,"push-shared-event");
    await eventNotice(guardianEmail,siblingId,"push-shared-event");
    await eventNotice(minorEmail,minorId,"push-financial-minor","payment_confirmed","financial");
    const tick = async (expected,device,status) => {
      const cmd = start(process.execPath,["--import","tsx","scripts/run-portal-push-test-tick.mjs"],"apps/api",
        {...fakePushConfig,PUSH_TEST_EXPECTED:JSON.stringify(expected),PUSH_TEST_FAIL_DEVICE:device,PUSH_TEST_FAIL_STATUS:status});
      const [exit] = await once(cmd,"exit");
      assert.equal(exit,0,"Mocked delivery tick failed");
    };
    await tick(["first","guardian","second"],"first","503");
    await tick([]);
    await withDb(core,db=>db.query("UPDATE platform.portal_push_deliveries SET next_attempt_at=now() WHERE finished_at IS NULL AND device_id IN (SELECT id FROM platform.portal_push_devices WHERE organization_id=$1)",[org]));
    await tick(["first"],"first","410");
    await tick([]);

    await register(guardianPage,"guardian",["events","financial"]);
    await withDb(school,db=>db.query(`UPDATE platform.payments
      SET reversed_at=NULL,reversed_by=NULL,reversal_reason=NULL,created_at=now()
      WHERE organization_id=$1 AND id=$2`,[org,reversedPaymentId]));
    const beforePayment = await withDb(school,async db=>(await db.query(
      "SELECT count(*)::int AS count FROM platform.portal_notifications WHERE organization_id=$1 AND source_key=$2",
      [org,`payment:${reversedPaymentId}`])).rows[0].count);
    assert.equal(beforePayment,0,"Payment notice does not exist before scheduled processing");
    await tick(["guardian"]);
    const afterPayment = await withDb(school,async db=>(await db.query(
      "SELECT count(*)::int AS count FROM platform.portal_notifications WHERE organization_id=$1 AND source_key=$2",
      [org,`payment:${reversedPaymentId}`])).rows[0].count);
    assert.ok(afterPayment>0,"Worker creates eligible payment notices without opening the inbox");
    assert.equal((await portalCall(second,"/api/portal/auth/logout","POST")).status,204);

    await register(adultPage,"switch",["events"]);
    await adultPage.goto(publicOrigin+"/portal/login/");
    await adultPage.getByLabel("E-mail ou usuário").fill(minorEmail);
    await adultPage.getByLabel("Senha").fill(minorPassword);
    await adultPage.getByRole("button",{name:"Entrar"}).click();
    await adultPage.waitForURL(publicOrigin+"/portal/");
    assert.deepEqual((await portalCall(adultPage,"/api/portal/push/settings")).json.devices,[]);
    await eventNotice(adultEmail,adultId,"push-after-account-switch");
    const grants = await withDb(core,async db=>(await db.query(`SELECT a.id FROM platform.portal_access a JOIN platform.users u ON u.id=a.user_id
      WHERE a.organization_id=$1 AND u.email=$2 AND a.revoked_at IS NULL`,[org,guardianEmail])).rows);
    for (const grant of grants) assert.equal((await adminCall(adminPage,`${root}/access/${grant.id}/revoke`,"POST")).status,201);
    await eventNotice(guardianEmail,minorId,"push-after-revoke");
    await eventNotice(adultEmail,adultId,"push-after-logout");
    await tick([]);
    const remaining = await withDb(core,async db=>(await db.query("SELECT endpoint FROM platform.portal_push_devices WHERE organization_id=$1",[org])).rows);
    assert.ok(remaining.every(row=>!["first","second","switch"].includes(row.endpoint.split("/").at(-1))));
    console.info("Web Push isolado: múltiplos dispositivos, deduplicação, retentativa, assinatura inválida, escopos e logout.");
  } else
  if (process.env.STUDENT_CARD_ONLY === "1") {
    const endpoint = id => `/api/portal/dependents/${id}/card`;
    const card = (page,id) => portalCall(page,endpoint(id));
    await withDb(school,db=>db.query(`UPDATE platform.students SET external_student_identifier='CARD-123',
      enrollment_date='2025-01-10' WHERE organization_id=$1 AND id=$2`,[org,adultId]));
    const first = await card(adultPage,adultId);
    assert.equal(first.status,200);
    const verifyPass = async (code, valid) => {
      const visitor = await browser.newPage();
      try {
        await visitor.goto(publicOrigin + "/carteirinha/");
        await visitor.getByLabel("Código de validação").fill(code);
        await visitor.getByRole("button", {name:"Validar carteirinha"}).click();
        await visitor.locator(valid ? '[data-result="valid"]' : '[data-result="unknown"]').waitFor();
        assert.equal(await visitor.locator(".pass-holder").count(), valid ? 1 : 0);
        if (valid) assert.ok((await visitor.locator(".pass-holder").innerText()).endsWith(" *****"));
      } finally { await visitor.close(); }
    };
    await verifyPass(first.json.cardCode, true);
    assert.deepEqual(Object.keys(first.json).sort(),["cardCode","modalities","name","practiceStart","schoolName","studentNumber","studentStatus","verificationQr"]);
    assert.ok(/^(?=.*[A-Z])(?=.*[2-9])[A-HJ-NP-Z2-9]{8}$/.test(first.json.cardCode));
    assert.ok(first.json.verificationQr.startsWith("data:image/png;base64,"));
    assert.equal(first.json.studentNumber,"CARD-123");
    assert.equal(first.json.practiceStart,"2025-01-10");
    assert.deepEqual(first.json.modalities.map(item=>item.graduation).sort(),["Faixa Amarela","Nível 2"]);
    for (const item of first.json.modalities) assert.deepEqual(Object.keys(item).sort(),["graduation","id","name","practiceStart","status"]);
    const cardPath = id => `${publicOrigin}/portal/alunos/${id}/carteirinha/`;
    await adultPage.setViewportSize({width:375,height:850});
    const document = await adultPage.goto(cardPath(adultId));
    assert.match(document.headers()["cache-control"],/no-store/);
    await adultPage.getByRole("heading",{name:"Minha Carteirinha"}).waitFor();
    await adultPage.getByText("Identificação escolar · CARD-123").waitFor();
    assert.equal(await adultPage.evaluate(()=>window.document.documentElement.scrollWidth),375);
    const minor = await card(minorPage,minorId);
    assert.equal(minor.status,200);
    assert.equal(minor.json.studentNumber,null);
    assert.ok(minor.json.cardCode !== first.json.cardCode);
    assert.equal((await card(adultPage,otherStudentId)).status,403);
    for (const id of [minorId,siblingId]) assert.equal((await card(guardianPage,id)).status,200);
    const suspended = await card(guardianPage,siblingId);
    assert.equal(suspended.json.modalities[0].status,"suspended");

    await withDb(school,async db=>{
      await db.query(`UPDATE platform.progression_current SET level_id=$1,event_id=$2
        WHERE organization_id=$3 AND student_id=$4 AND discipline_id=$5`,
      [kravLevelOldId,kravInitialEventId,org,adultId,disciplineId]);
      await db.query(`UPDATE platform.enrollments SET status='ended',end_date=CURRENT_DATE
        WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3`,[org,adultId,secondDisciplineId]);
    });
    const updated = await card(adultPage,adultId);
    assert.ok(updated.json.cardCode === first.json.cardCode);
    assert.equal(updated.json.modalities.find(item=>item.id===disciplineId).graduation,"Faixa Branca");
    assert.equal(updated.json.modalities.find(item=>item.id===secondDisciplineId).status,"ended");

    await withDb(school,async db=>{
      await db.query(`UPDATE platform.students SET status='inactive',external_student_identifier='000.000.000-00'
        WHERE organization_id=$1 AND id=$2`,[org,siblingId]);
      await db.query(`INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status)
        VALUES ($1,$2,$3,CURRENT_DATE,'active')`,[org,siblingId,secondDisciplineId]);
    });
    const changedDependent = await card(guardianPage,siblingId);
    assert.equal(changedDependent.status,200);
    assert.equal(changedDependent.json.studentNumber,null,"CPF-shaped imported identifiers are omitted");
    assert.equal(changedDependent.json.studentStatus,"inactive");
    await verifyPass(changedDependent.json.cardCode, false);
    assert.equal(changedDependent.json.modalities.find(item=>item.id===secondDisciplineId).status,"inactive");

    const payer = await adminCall(adminPage,`${root}/invitations`,"POST",{invitations:[invitation([{
      kind:"payer",studentId:minorId,guardianId:independentGuardianId,personalAccess:false,academicAccess:false,
      financialAccess:true,childAccountAuthorized:false,relationshipVerified:true,
    }],"Pagador sintético",independentGuardianEmail)]});
    assert.equal(payer.status,201,JSON.stringify(payer.json));
    const payerPage = await (await browser.newContext()).newPage();
    await activate(payerPage,payer.json.items[0].invitationUrl,independentGuardianPassword);
    assert.equal((await card(payerPage,minorId)).status,403);
    const grants = await withDb(core,async db=>(await db.query(`SELECT a.id FROM platform.portal_access a JOIN platform.users u ON u.id=a.user_id
      WHERE a.organization_id=$1 AND u.email=$2 AND a.student_id=$3 AND a.revoked_at IS NULL`,[org,guardianEmail,siblingId])).rows);
    for (const grant of grants) assert.equal((await adminCall(adminPage,`${root}/access/${grant.id}/revoke`,"POST")).status,201);
    assert.equal((await card(guardianPage,siblingId)).status,403);
    assert.equal((await card(guardianPage,minorId)).status,200);
    console.info("Carteirinha Chromium + PostgreSQL isolado: aluno adulto, menor, responsável, alterações acadêmicas, isolamento e privacidade.");
  } else {
  const unicodeSmoke = process.env.CERTIFICATE_UNICODE_TEST === "1";
  const unicodeNames = ["João Gonçalves", "Luís Antônio", "Márcia Conceição"];
  const unicodeText = "“Ação, graduação, participação e conclusão” – turma — Δ.";
  if (unicodeSmoke) {
    adminPage.on("response", async response => {
      if(response.url().includes("/events/options")) console.info(`EVENT_OPTIONS_NETWORK ${response.status()} ${JSON.stringify(await response.json().catch(()=>null))}`);
    });
    adminPage.on("pageerror", error => console.info(`EVENT_FORM_PAGE_ERROR ${error.message}`));
    await adminPage.goto(adminOrigin + "/martial-arts/events");
    await adminPage.getByRole("heading",{name:"Eventos",exact:true}).waitFor();
    const eventOptions = await adminCall(adminPage,eventRoot + "/options");
    assert.equal(eventOptions.status,200,`event form options failed: ${JSON.stringify(eventOptions)}`);
    assert.ok(eventOptions.json.disciplines.some(item=>item.id===disciplineId),`event form modality missing: ${JSON.stringify(eventOptions.json)}`);
    const modality = adminPage.getByLabel("Modalidade");
    console.info(`EVENT_OPTIONS_DOM ${JSON.stringify(await modality.locator("option").allTextContents())}`);
    await modality.locator(`option[value="${disciplineId}"]`).waitFor({state:"attached"});
    await modality.selectOption(disciplineId);
    const graduation = adminPage.getByLabel("Graduação");
    await graduation.locator(`option[value="${kravLevelCurrentId}"]`).waitFor({state:"attached"});
    assert.deepEqual(await graduation.locator("option").evaluateAll(options=>options.map(option=>option.value)),
      ["",kravLevelOldId,kravLevelCurrentId]);
    await modality.selectOption(secondDisciplineId);
    await graduation.locator(`option[value="${sztLevelCurrentId}"]`).waitFor({state:"attached"});
    assert.deepEqual(await graduation.locator("option").evaluateAll(options=>options.map(option=>option.value)),
      ["",sztLevelOldId,sztLevelCurrentId]);
    await modality.selectOption(disciplineId);
    await graduation.selectOption(kravLevelCurrentId);
    const name = "Evento com graduação selecionada";
    await adminPage.getByLabel("Nome",{exact:true}).fill(name);
    for (const [label,date] of [["Início",eventDate(3,"18")],["Fim",eventDate(3,"20")],
      ["Abertura",eventDate(1,"08")],["Encerramento",eventDate(2,"20")]]) {
      await adminPage.getByLabel(label,{exact:true}).fill(date.slice(0,16));
    }
    await adminPage.getByRole("button",{name:"Salvar evento",exact:true}).click();
    await adminPage.getByText("Evento salvo.",{exact:true}).waitFor();
    const listed = await adminCall(adminPage,eventRoot);
    assert.equal(listed.json.find(event=>event.name===name)?.graduationLevelId,kravLevelCurrentId);
    assert.equal((await adminCall(adminPage,`/admin/martial-arts/${otherOrg}/events/options`)).status,403);
    await withDb(school,async db=>{
      for (const [index,id] of [adultId,minorId,siblingId].entries()) {
        await db.query("UPDATE platform.students SET full_name=$1 WHERE organization_id=$2 AND id=$3",[unicodeNames[index],org,id]);
      }
    });
  }
  const certificateEventInput = { ...freeEventInput, revision: 0, name: "Seminário de participação sintético", startsAt: eventDate(-3,"18"), endsAt: eventDate(-3,"20"), registrationOpensAt: eventDate(-6,"00"), registrationClosesAt: eventDate(1,"23"), capacity: null };
  const certificateEvent = await adminCall(adminPage, eventRoot, "POST", {...certificateEventInput,startsAt:eventDate(3,"18"),endsAt:eventDate(3,"20")});
  assert.equal(certificateEvent.status, 201, JSON.stringify(certificateEvent.json));
  const siblingEnrollmentIds=await withDb(school,async db=>(await db.query("UPDATE platform.enrollments SET status='active' WHERE organization_id=$1 AND student_id=$2 AND status='suspended' RETURNING id",[org,siblingId])).rows.map(row=>row.id));
  const certificateRegistrations = await Promise.all([adultId,minorId,siblingId].map(studentId => adminCall(adminPage,`${eventRoot}/${certificateEvent.json.id}/registrations`,"POST",{studentId})));
  assert.deepEqual(certificateRegistrations.map(item=>item.status),[201,201,201],`admin can register eligible synthetic students for the certificate event: ${JSON.stringify(certificateRegistrations)}`);
  for (const registration of certificateRegistrations) assert.equal((await adminCall(adminPage,`${eventRoot}/registrations/${registration.json.id}/decision`,"PUT",{revision:1,action:"confirm"})).status,200);
  // Advance only this isolated fixture to the participation phase after registration closes.
  await withDb(school,db=>db.query("UPDATE platform.school_events SET starts_at=$3,ends_at=$4 WHERE organization_id=$1 AND id=$2",[org,certificateEvent.json.id,certificateEventInput.startsAt,certificateEventInput.endsAt]));
  const certificateAttendance = certificateRegistrations.map(item=>({registrationId:item.json.id,revision:2,status:"present",confirmParticipation:true}));
  assert.equal((await adminCall(adminPage,`${eventRoot}/${certificateEvent.json.id}/attendance/batch`,"POST",{items:certificateAttendance})).status,201,"certificates use only official attendance recorded by an administrator");
  await withDb(school,db=>db.query("UPDATE platform.enrollments SET status='suspended' WHERE organization_id=$1 AND id=ANY($2::uuid[])",[org,siblingEnrollmentIds]));
  const certificateTemplateInput = { revision:0,title:"Certificado de participação sintético",certificateType:"participation",bodyText:unicodeSmoke ? unicodeText : "Certificamos a participação nesta atividade escolar.",workloadHours:2.5,instructorName:"Instrutor Sintético",instructorTitle:"Professor responsável",active:true };
  const certificateTemplate = await adminCall(adminPage,`${adminCertificateRoot}/templates`,"POST",certificateTemplateInput);
  assert.equal(certificateTemplate.status,201,JSON.stringify(certificateTemplate.json));
  const completionTemplate = await adminCall(adminPage,`${adminCertificateRoot}/templates`,"POST",{...certificateTemplateInput,revision:0,title:"Certificado de conclusão sintético",certificateType:"completion"});
  assert.equal(completionTemplate.status,201,JSON.stringify(completionTemplate.json));
  const prematureCompletionList = await adminCall(adminPage,`${adminCertificateRoot}/events/${certificateEvent.json.id}/eligible?type=completion`);
  assert.equal(prematureCompletionList.status,200); assert.equal(prematureCompletionList.json.length,0,"completion certificates require an event marked completed");
  const prematureCompletion = await adminCall(adminPage,`${adminCertificateRoot}/issue`,"POST",{eventId:certificateEvent.json.id,templateId:completionTemplate.json.id,items:[{studentId:adultId}]});
  assert.equal(prematureCompletion.status,403,"official participation or payment alone cannot issue a completion certificate");
  if (unicodeSmoke) {
    await withDb(school,db=>db.query("UPDATE platform.students SET full_name=$1 WHERE organization_id=$2 AND id=$3",["Nome 漢",org,siblingId]));
    const rejected = await adminCall(adminPage,`${adminCertificateRoot}/issue`,"POST",{
      eventId:certificateEvent.json.id,templateId:certificateTemplate.json.id,items:[{studentId:adultId},{studentId:siblingId}],
    });
    assert.equal(rejected.status,400,JSON.stringify(rejected.json));
    assert.match(rejected.json.erro,/fonte do certificado não suporta/);
    const residue = await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.school_certificates WHERE organization_id=$1 AND event_id=$2",[org,certificateEvent.json.id])).rows[0].count);
    assert.equal(residue,0,"the invalid glyph rolls back the batch");
    await withDb(school,db=>db.query("UPDATE platform.students SET full_name=$1 WHERE organization_id=$2 AND id=$3",[unicodeNames[2],org,siblingId]));
  }
  const individualCertificate = await adminCall(adminPage,`${adminCertificateRoot}/issue`,"POST",{eventId:certificateEvent.json.id,templateId:certificateTemplate.json.id,items:[{studentId:adultId}]});
  // The inbox regression uses the current receipt-only policy. Keep the legacy
  // issuance suite intact for its original environment.
  if (process.env.PORTAL_NOTIFICATIONS_ONLY === "1") {
    assert.equal(individualCertificate.status,403);
    assert.match(individualCertificate.json.erro,/Emissão desativada/);
    await adultContext.close();
  } else {
  assert.equal(individualCertificate.status,201,JSON.stringify(individualCertificate.json));
  const originalParticipationCertificate = individualCertificate.json[0];
  const graduationLink=adminCertificateRoot+"/"+originalParticipationCertificate.id+"/progression";
  const linkChoices=await adminCall(adminPage,graduationLink);
  assert.equal(linkChoices.status,200,JSON.stringify(linkChoices.json));
  const choice=linkChoices.json.items[0];
  assert(choice);
  const assign=(revision,progression)=>adminCall(adminPage,graduationLink,"PUT",{revision,progression});
  assert.equal((await assign(0,randomUUID())).status,409);
  assert.equal((await assign(0,choice.id)).status,200);
  assert.equal((await assign(0,null)).status,409);
  const related=async()=> (await portalCall(adultPage,`/api/portal/dependents/${adultId}/progression`)).json.events.find(e=>e.id===choice.id).certificates;
  assert.deepEqual(await related(),[originalParticipationCertificate.id]);
  assert.equal((await assign(1,null)).status,200);
  assert.deepEqual(await related(),[]);
  console.log("20A certificate links OK");
  const bulkCertificates = await adminCall(adminPage,`${adminCertificateRoot}/issue`,"POST",{eventId:certificateEvent.json.id,templateId:certificateTemplate.json.id,items:[{studentId:minorId},{studentId:siblingId}]});
  assert.equal(bulkCertificates.status,201,JSON.stringify(bulkCertificates.json)); assert.equal(bulkCertificates.json.length,2,"bulk issuance supports multiple eligible participants");
  if (unicodeSmoke) {
    const directory = await mkdtemp(resolve(tmpdir(),"portal-certificates-"));
    try {
      const issued = [originalParticipationCertificate,...bulkCertificates.json];
      for (const [index,record] of issued.entries()) {
        const bytes = await adminPage.evaluate(async path=>{
          const response = await fetch(path,{cache:"no-store"});
          if (!response.ok) throw new Error(`PDF ${response.status}`);
          return Array.from(new Uint8Array(await response.arrayBuffer()));
        },`${adminCertificateRoot}/${record.id}/pdf`);
        const path = resolve(directory,`certificate-${index}.pdf`);
        await writeFile(path,Buffer.from(bytes));
        const extracted = execFileSync("pdftotext",[path,"-"],{encoding:"utf8"}).replace(/\s+/gu," ");
        assert.ok(extracted.includes(unicodeNames[index]),"Original name is present in PDF text");
        assert.ok(extracted.includes(unicodeText),"Original punctuation and text are present in PDF text");
        const render = resolve(directory,`certificate-${index}`);
        execFileSync("pdftoppm",["-r","192","-png","-singlefile",path,render]);
        const qr = execFileSync("zbarimg",["--quiet","--raw",`${render}.png`],{encoding:"utf8"}).trim();
        assert.equal(qr,record.verificationUrl,"Rendered PDF contains the authentic verification QR");
      }
      console.info("PDF Unicode: texto extraído de três PDFs, rasterização e leitura dos QRs confirmadas.");
    } finally { await rm(directory,{recursive:true,force:true}); }
  }
  const duplicateCertificate = await adminCall(adminPage,`${adminCertificateRoot}/issue`,"POST",{eventId:certificateEvent.json.id,templateId:certificateTemplate.json.id,items:[{studentId:adultId}]});
  assert.equal(duplicateCertificate.status,409,"only one active certificate exists per student, event and type");
  const certificateReaderPage=await (await browser.newContext()).newPage();
  await certificateReaderPage.goto(adminOrigin+"/login");
  await certificateReaderPage.getByLabel("E-mail").fill(readerEmail); await certificateReaderPage.getByLabel("Senha").fill(readerPassword);
  await certificateReaderPage.getByRole("button",{name:"Entrar",exact:true}).click();
  await certificateReaderPage.getByRole("navigation",{name:"Navegação principal"}).waitFor();
  assert.equal((await adminCall(certificateReaderPage,adminCertificateRoot)).status,200,"read permission exposes certificates to authorized reviewers");
  assert.equal((await adminCall(certificateReaderPage,`${adminCertificateRoot}/issue`,"POST",{eventId:certificateEvent.json.id,templateId:certificateTemplate.json.id,items:[{studentId:adultId}]})).status,403,"read-only reviewer cannot issue certificates");
  const noPublicPdf = await fetch(`${apiOrigin}/admin/martial-arts/${org}/certificates/${originalParticipationCertificate.id}/pdf`);
  assert.equal(noPublicPdf.status,403,"PDF endpoint requires authenticated administrative or portal authorization");
  const adminPdf = await adminPage.evaluate(async path => { const response=await fetch(path,{cache:"no-store"}); const bytes=new Uint8Array(await response.arrayBuffer()); return {status:response.status,type:response.headers.get("content-type"),disposition:response.headers.get("content-disposition"),signature:Array.from(bytes.slice(0,5))}; },`${adminCertificateRoot}/${originalParticipationCertificate.id}/pdf`);
  assert.equal(adminPdf.status,200); assert.match(adminPdf.type,/application\/pdf/); assert.match(adminPdf.disposition,/attachment/); assert.deepEqual(adminPdf.signature,[37,80,68,70,45],"certificate is a private generated PDF");
  const certificateEventCompleted = await adminCall(adminPage,`${eventRoot}/${certificateEvent.json.id}`,"PUT",{...certificateEventInput,revision:1,state:"completed"});
  assert.equal(certificateEventCompleted.status,200,JSON.stringify(certificateEventCompleted.json));
  const completionCertificate = await adminCall(adminPage,`${adminCertificateRoot}/issue`,"POST",{eventId:certificateEvent.json.id,templateId:completionTemplate.json.id,items:[{studentId:adultId}]});
  assert.equal(completionCertificate.status,201,JSON.stringify(completionCertificate.json));
  const completionCertificateRecord=completionCertificate.json[0];
  const immutableSnapshot=(await adminCall(adminPage,adminCertificateRoot)).json.find(item=>item.id===originalParticipationCertificate.id);
  assert.equal(immutableSnapshot.eventName,"Seminário de participação sintético"); assert.equal(immutableSnapshot.certificateTitle,"Certificado de participação sintético","issued template and event snapshots do not change with later edits");
  const completionTemplateEdit=await adminCall(adminPage,`${adminCertificateRoot}/templates/${completionTemplate.json.id}`,"PUT",{...certificateTemplateInput,revision:1,title:"Modelo atualizado sem afetar certificados"});
  assert.equal(completionTemplateEdit.status,200); assert.equal((await adminCall(adminPage,adminCertificateRoot)).json.find(item=>item.id===completionCertificateRecord.id).certificateTitle,"Certificado de conclusão sintético");
  const validPublicCheck=await fetch(`${apiOrigin}/public/martial-arts/certificates/${originalParticipationCertificate.verificationUrl.split("/").at(-1)}`,{headers:{Origin:publicOrigin,"x-auth-bridge":bridge,"x-auth-address":`certificate-browser-${org}`}});
  assert.equal(validPublicCheck.status,200); const validPublicData=await validPublicCheck.json(); assert.equal(validPublicData.status,"valid"); assert.equal(JSON.stringify(validPublicData).includes("Aluno Adulto Portal Sintético"),false,"public authenticity results do not disclose recipient identity");
  const unknownPublicCheck=await fetch(`${apiOrigin}/public/martial-arts/certificates/${randomBytes(32).toString("base64url")}`,{headers:{Origin:publicOrigin,"x-auth-bridge":bridge,"x-auth-address":`certificate-browser-${org}`}});
  assert.deepEqual(await unknownPublicCheck.json(),{status:"unknown"},"unknown verification codes return a minimal response");
  const verificationPage=await (await browser.newContext()).newPage();
  await verificationPage.goto(originalParticipationCertificate.verificationUrl);
  await verificationPage.getByRole("heading",{name:"Certificado válido"}).waitFor();
  assert.equal((await verificationPage.locator("body").innerText()).includes(unicodeSmoke ? unicodeNames[0] : "Aluno Adulto Portal Sintético"),false,"public verification page hides the student's name");
  assert.equal((await verificationPage.locator('meta[name="robots"]').getAttribute("content")),"noindex,nofollow");
  await adultPage.goto(`${publicOrigin}/portal/alunos/${adultId}/certificados/`);
  await adultPage.getByRole("heading",{name:"Meus certificados"}).waitFor();
  await adultPage.getByText("Certificado de participação sintético").waitFor();
  const adultPortalPdf=await adultPage.evaluate(async url=>{const r=await fetch(url,{cache:"no-store"});const b=new Uint8Array(await r.arrayBuffer());return {status:r.status,type:r.headers.get("content-type"),signature:Array.from(b.slice(0,5))};},`/api/portal/dependents/${adultId}/certificates/${originalParticipationCertificate.id}/pdf`);
  assert.equal(adultPortalPdf.status,200);assert.match(adultPortalPdf.type,/application\/pdf/);assert.deepEqual(adultPortalPdf.signature,[37,80,68,70,45]);
  const unauthorizedDependentPdf=await adultPage.evaluate(async url=>(await fetch(url,{cache:"no-store"})).status,`/api/portal/dependents/${minorId}/certificates/${bulkCertificates.json[0].id}/pdf`);
  assert.equal(unauthorizedDependentPdf,403,"student cannot download another student's PDF");
  await Promise.all([adultContext.close(),verificationPage.context().close(),certificateReaderPage.context().close()]);
  const academicGuardianCertificates=await portalCall(guardianPage,`/api/portal/dependents/${minorId}/certificates`);
  assert.equal(academicGuardianCertificates.status,200);assert.ok(academicGuardianCertificates.json.some(item=>item.id===bulkCertificates.json[0].id),"guardian with academic authorization can view dependent certificates");
  const guardianPdf=await guardianPage.evaluate(async url=>(await fetch(url,{cache:"no-store"})).status,`/api/portal/dependents/${minorId}/certificates/${bulkCertificates.json[0].id}/pdf`);
  assert.equal(guardianPdf,200,"authorized academic guardian can download the dependent's protected PDF");
  assert.equal((await adminCall(adminPage,`/admin/martial-arts/${otherOrg}/certificates`)).status,403,"administrative certificate access is organization scoped");
  await adminPage.goto(adminOrigin+"/martial-arts/certificates");
  await adminPage.getByRole("heading",{name:"Certificados",exact:true}).waitFor();
  const eventPublishedAgain=await adminCall(adminPage,`${eventRoot}/${certificateEvent.json.id}`,"PUT",{...certificateEventInput,revision:2,state:"published"});
  assert.equal(eventPublishedAgain.status,200);assert.equal((await adminCall(adminPage,`${adminCertificateRoot}/${completionCertificateRecord.id}/pdf`)).status,410,"completion certificate is revoked if the event is no longer completed");
  const currentAdultRegistration=await withDb(school,async db=>(await db.query("SELECT id,revision FROM platform.school_event_registrations WHERE organization_id=$1 AND event_id=$2 AND student_id=$3",[org,certificateEvent.json.id,adultId])).rows[0]);
  assert.equal((await adminCall(adminPage,`${eventRoot}/registrations/${currentAdultRegistration.id}/attendance`,"PUT",{revision:Number(currentAdultRegistration.revision),status:"absent",confirmParticipation:false})).status,200);
  const correctedCertificate=(await adminCall(adminPage,adminCertificateRoot)).json.find(item=>item.id===originalParticipationCertificate.id);
  assert.equal(correctedCertificate.status,"revoked","correction of official attendance revokes issued certificates in the same transaction");
  assert.equal((await adminCall(adminPage,`${adminCertificateRoot}/${originalParticipationCertificate.id}/pdf`)).status,410);
  const revokedCheck=await fetch(`${apiOrigin}/public/martial-arts/certificates/${originalParticipationCertificate.verificationUrl.split("/").at(-1)}`,{headers:{Origin:publicOrigin,"x-auth-bridge":bridge,"x-auth-address":`certificate-browser-${org}`}});
  assert.equal((await revokedCheck.json()).status,"revoked","public authenticity check reflects a revoked certificate without exposing the student");
  const restoredParticipation=await adminCall(adminPage,`${eventRoot}/registrations/${currentAdultRegistration.id}/attendance`,"PUT",{revision:Number(currentAdultRegistration.revision)+1,status:"present",confirmParticipation:true});
  assert.equal(restoredParticipation.status,200);
  const replacementCertificate=await adminCall(adminPage,`${adminCertificateRoot}/issue`,"POST",{eventId:certificateEvent.json.id,templateId:certificateTemplate.json.id,items:[{studentId:adultId,replacesCertificateId:originalParticipationCertificate.id}]});
  assert.equal(replacementCertificate.status,201,JSON.stringify(replacementCertificate.json));
  const replacementAudit=await withDb(school,async db=>(await db.query("SELECT action,details FROM platform.school_certificate_events WHERE organization_id=$1 AND certificate_id=$2 ORDER BY revision",[org,replacementCertificate.json[0].id])).rows);
  assert.equal(replacementAudit[0].action,"replaced","replacement issuance leaves an audit trail");
  const finalAttendance=await withDb(school,async db=>(await db.query("SELECT id,revision FROM platform.school_event_registrations WHERE organization_id=$1 AND event_id=$2 AND student_id=$3",[org,certificateEvent.json.id,adultId])).rows[0]);
  assert.equal((await adminCall(adminPage,`${eventRoot}/registrations/${finalAttendance.id}/attendance`,"PUT",{revision:Number(finalAttendance.revision),status:"absent",confirmParticipation:false})).status,200);
  assert.equal((await adminCall(adminPage,`${adminCertificateRoot}/${replacementCertificate.json[0].id}/pdf`)).status,410,"replacement PDF becomes unavailable after official eligibility is corrected");
  const rateAddress=`certificate-rate-${org}`;
  let certificateRateStatus=0;
  for(let attempt=0;attempt<60;attempt++)certificateRateStatus=(await fetch(`${apiOrigin}/public/martial-arts/certificates/${randomBytes(32).toString("base64url")}`,{headers:{Origin:publicOrigin,"x-auth-bridge":bridge,"x-auth-address":rateAddress}})).status;
  assert.equal(certificateRateStatus,429,"public authenticity verification is rate limited by a hashed address");

  }

  if (process.env.CERTIFICATES_ONLY !== "1") {
  const guardianEventRequest=await portalCall(guardianPage,`/api/portal/dependents/${minorId}/events/${minorPaidEvent.json.id}/registrations`,"POST",{studentId:minorId});
  assert.equal(guardianEventRequest.status,201,JSON.stringify(guardianEventRequest.json));
  const guardianDecision=await adminCall(adminPage,`${eventRoot}/registrations/${guardianEventRequest.json.id}/decision`,"PUT",{revision:1,action:"confirm"});
  assert.equal(guardianDecision.status,200,JSON.stringify(guardianDecision.json));
  const guardianEventCharges=await withDb(school,async db=>(await db.query("SELECT count(*)::int AS count FROM platform.charges WHERE organization_id=$1 AND description='Evento: Oficina paga para menor' AND original_cents=12500",[org])).rows[0].count);
  assert.equal(guardianEventCharges,1,"explicitly authorized guardian can confirm the minor's paid event request");
  const guardianEventNotices=await portalCall(guardianPage,"/api/portal/notifications");
  assert.ok(guardianEventNotices.json.items.some(item=>item.category==="event_registration"&&item.title==="Inscrição confirmada"),"guardian receives the decision through portal notifications");
  const guardianAchievements = await portalCall(guardianPage,`/api/portal/dependents/${minorId}/achievements`);
  assert.equal(guardianAchievements.status,200,JSON.stringify(guardianAchievements.json));
  assert.ok(guardianAchievements.json.awards.some(item=>item.message==="Mensagem compartilhada infantil"));
  assert.ok(!JSON.stringify(guardianAchievements.json).includes("Justificativa interna sintética"));
  const revisedManual = await adminCall(adminPage,`${achievementRoot}/definitions/${manualDefinition.json.id}`,"PUT",{name:"Definição infantil alterada",description:"Nova descrição",icon:"Heart",disciplineId,audience:"child",rule:"manual",threshold:1,hidden:false,state:"archived",revision:1});
  assert.equal(revisedManual.status,200,JSON.stringify(revisedManual.json));
  const preservedRecognition = await portalCall(guardianPage,`/api/portal/dependents/${minorId}/achievements`);
  assert.equal(preservedRecognition.json.awards.find(item=>item.id===childRecognition.json.id)?.definition.name,"Reconhecimento infantil sintético","definition changes do not rewrite award snapshots");
  const revokedRecognition = await adminCall(adminPage,`${achievementRoot}/awards/${childRecognition.json.id}`,"PUT",{revision:1,revoked:true,awardedOn:schoolToday,message:"Mensagem compartilhada infantil",privateJustification:"Correção administrativa sintética"});
  assert.equal(revokedRecognition.status,200,JSON.stringify(revokedRecognition.json));
  assert.ok(!(await portalCall(guardianPage,`/api/portal/dependents/${minorId}/achievements`)).json.awards.some(item=>item.id===childRecognition.json.id));
  const restoredRecognition = await adminCall(adminPage,`${achievementRoot}/awards/${childRecognition.json.id}`,"PUT",{revision:2,revoked:false,awardedOn:schoolToday,message:"Mensagem corrigida infantil",privateJustification:"Restauração administrativa sintética"});
  assert.equal(restoredRecognition.status,200,JSON.stringify(restoredRecognition.json));
  assert.equal((await portalCall(guardianPage,`/api/portal/dependents/${minorId}/achievements`)).json.awards.find(item=>item.id===childRecognition.json.id)?.message,"Mensagem corrigida infantil");
  const manualActions = await withDb(school,async db=>(await db.query("SELECT action FROM platform.achievement_award_events WHERE organization_id=$1 AND award_id=$2 ORDER BY revision",[org,childRecognition.json.id])).rows.map(row=>row.action));
  assert.deepEqual(manualActions,["grant","revoke","restore"]);

  const guardianAssessments = await portalCall(guardianPage,`/api/portal/dependents/${minorId}/progression`);
  assert.equal(guardianAssessments.status,200);
  assert.equal(guardianAssessments.json.assessments[0].feedback,"Observação pedagógica compartilhada");
  assert.ok(!JSON.stringify(guardianAssessments.json).includes("Observação interna infantil"));
  const guardianRoutines=await portalCall(guardianPage,`/api/portal/training-routines/${minorId}`);
  assert.equal(guardianRoutines.status,200);assert.equal(guardianRoutines.json.canRecord,false,"guardians may view dependent routines but cannot record completion as the student");
  assert.deepEqual(guardianRoutines.json.routines.map(item=>item.id),[childRoutine.json.id]);
  assert.equal((await portalCall(guardianPage,`/api/portal/training-routines/${minorId}/sessions`,"POST",{routineId:childRoutine.json.id,disciplineId})).status,403,
    "guardian cannot start or alter a dependent's training history");
  assert.equal((await portalCall(guardianPage,`/api/portal/training-routines/${adultId}`)).status,404,
    "guardian without an enrollment or academic grant has no independent routine access");
  const guardianLibrary=await guardianPage.evaluate(async id=>{const r=await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"});return {status:r.status,data:await r.json()};},minorId);
  assert.equal(guardianLibrary.status,200,"guardian academic access is honored for an authorized dependent");
  assert.deepEqual(guardianLibrary.data.items.map(item=>item.title).sort(),["Graduação antiga sintética","Material infantil sintético"],"guardian library is scoped to the dependent's exact eligible audience");
  assert.ok(!guardianLibrary.data.items.some(item=>item.title==="Material Krav atual sintético"||item.title==="Material de turma sintético"),"adult targeting and class restrictions exclude the child dependent");
  const audience = { studentIds: [minorId, siblingId], disciplineId: null, classId: null, graduationId: null, ageGroup: "child", includeGuardians: true };
  const audiencePreview = await adminCall(adminPage, `${root}/announcements/preview`, "POST", audience);
  assert.equal(audiencePreview.status, 201, JSON.stringify(audiencePreview.json));
  assert.equal(audiencePreview.json.studentCount, 2, "announcement audience is resolved within the organization and age filter");
  assert.equal(audiencePreview.json.accountCount, 3, "preview counts only active student and explicitly authorized guardian accounts");
  const financePreview = await adminCall(adminPage, `${root}/announcements/preview`, "POST", {...audience,channelScope:"financial"});
  assert.equal(financePreview.status,201);
  assert(financePreview.json.accountCount<audiencePreview.json.accountCount);
  const crossOrgPreview = await adminCall(adminPage, `${root}/announcements/preview`, "POST", { ...audience, studentIds: [otherStudentId] });
  assert.equal(crossOrgPreview.status, 201);
  assert.equal(crossOrgPreview.json.studentCount, 0, "audience preview cannot resolve another organization's student");
  const announcement = await adminCall(adminPage, `${root}/announcements`, "POST", {
    title: "Aviso sintético de treino", message: "Mensagem acadêmica sintética.",
    startsAt: new Date(Date.now() - 60_000).toISOString(), expiresAt: null, audience, revision: 0,
  });
  assert.equal(announcement.status, 201, JSON.stringify(announcement.json));
  const announcementId = announcement.json.id;
  assert.equal((await adminCall(adminPage, `${root}/announcements/${announcementId}/publish`, "POST", { revision: announcement.json.revision })).status, 201);
  const guardianInbox = await guardianPage.evaluate(async () => (await fetch("/api/portal/notifications", { cache: "no-store" })).json());
  const guardianAnnouncement = guardianInbox.items.filter((item) => item.title === "Aviso sintético de treino");
  assert.equal(guardianAnnouncement.length, 2, "guardian receives a separate notification for each authorized dependent");
  assert.ok(guardianAnnouncement.every((item) => item.requiredScope === "academic" && item.message === "Mensagem acadêmica sintética."));
  assert.deepEqual(new Set(guardianAnnouncement.map((item) => item.studentName)), new Set(["Aluno Menor Portal Sintético", "Irmão Portal Sintético"]));
  await guardianPage.evaluate(async (id) => fetch(`/api/portal/notifications/read/${id}`, { method: "POST", headers: { "X-CSRF-Token": (await (await fetch("/api/portal/auth/me")).json()).csrf } }), guardianAnnouncement.find((item) => item.studentId === minorId).id);
  const guardianUnread = await guardianPage.evaluate(async () => (await fetch("/api/portal/notifications?unread=true", { cache: "no-store" })).json());
  assert.equal(guardianUnread.items.filter((item) => item.title === "Aviso sintético de treino").length, 1, "read state is per dependent notification");
  const minorInbox = await minorPage.evaluate(async () => (await fetch("/api/portal/notifications", { cache: "no-store" })).json());
  assert.equal(minorInbox.items.filter((item) => item.title === "Aviso sintético de treino" && !item.readAt).length, 1,
    "one account reading an announcement does not change another account's read state");
  assert.equal(minorInbox.items.some((item) => item.requiredScope === "financial"), false, "minor account does not receive financial notifications");
  const familyFinance = await guardianPage.evaluate(async () => {
    const response = await fetch('/api/portal/financial');
    return { status: response.status, data: await response.json() };
  });
  assert.equal(familyFinance.status, 200, "verified family payer may see authorized financial overview");
  assert.equal(familyFinance.data.students.length, 2, "family view contains both explicitly authorized dependents");
  assert.equal(familyFinance.data.charges.length, 3, "family overview includes recurring tuition and the separately approved event charge");
  assert.equal(familyFinance.data.charges.filter(charge=>charge.description!=="Evento: Oficina paga para menor").length,2,"approved event charge does not replace or duplicate existing tuition charges");
  assert.equal(familyFinance.data.charges.filter(charge=>charge.description==="Evento: Oficina paga para menor").length,1,"authorized payer sees the one approved event charge");
  assert.equal(familyFinance.data.contracts.length, 1, "combined membership is one commercial agreement");
  assert.equal(familyFinance.data.contracts[0].agreedCents, "17500", "portal uses the agreed historical price, not the current catalog price");
  assert.equal(familyFinance.data.contracts[0].modalities.length, 2, "combined agreement includes both contracted modalities");
  assert.equal(familyFinance.data.purchases.length, 1, "authorized store sale appears once in the family history");
  assert.equal(familyFinance.data.purchases[0].items[0].name, "Kimono associado sintético");
  const minorFinancialCharge = familyFinance.data.charges.find((item) => item.id === minorChargeId);
  assert.equal(minorFinancialCharge.paidCents, "4000", "reversed payments are excluded from paid balance");
  assert.equal(minorFinancialCharge.discountCents, "1000", "historical charge discount is retained");
  assert.equal(minorFinancialCharge.discountSnapshot.familyGroupName, "Família Sintética", "family discount snapshot is retained");
  assert.equal(minorFinancialCharge.payments.length, 2, "payment and reversal history remain visible");
  await guardianPage.goto(publicOrigin + "/portal/financeiro/");
  await guardianPage.getByRole("heading", { name: "Financeiro da família" }).waitFor();
  await guardianPage.getByLabel("Exibir financeiro de").selectOption("");
  await guardianPage.locator(".j-payment").filter({hasText:"Desconto família: Família Sintética"}).first().locator("summary").click();
  await guardianPage.getByText("Desconto família: Família Sintética · 10%").waitFor();
  await guardianPage.getByLabel("Exibir financeiro de").selectOption(minorId);
  await guardianPage.getByText("Plano combinado vigente sintético").waitFor();
  assert.equal(await guardianPage.getByText("Kimono associado sintético", { exact: true }).count(), 0,
    "individual financial filter does not include another dependent's purchase");
  await guardianPage.goto(publicOrigin + "/portal/");
  const contractFlow = await guardianPage.evaluate(async (student) => {
    const auth = await (await fetch('/api/portal/auth/me')).json();
    const path = `/api/portal/dependents/${student}/contract`;
    const overview = await fetch(path);
    const send = () => fetch(`${path}/requests`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf }, body: JSON.stringify({ type: 'schedule', description: 'Alterar horários de treino' }) });
    const first = await send(); const request = await first.json(); const duplicate = await send();
    const missingCsrf = await fetch(`${path}/requests/${request.id}/cancel`, { method: 'POST' });
    const canceled = await fetch(`${path}/requests/${request.id}/cancel`, { method: 'POST', headers: { 'X-CSRF-Token': auth.csrf } });
    return { overview: overview.status, first: first.status, duplicate: duplicate.status, missingCsrf: missingCsrf.status, canceled: canceled.status };
  }, minorId);
  assert.deepEqual(contractFlow, { overview: 200, first: 201, duplicate: 409, missingCsrf: 403, canceled: 201 }, "verified guardian can request and cancel, without duplicate pending requests");
  await guardianPage.locator(".j-access > summary").click();
  await guardianPage.getByRole("link", { name: "Abrir acesso" }).first().click();
  await guardianPage.getByRole("heading", { name: "Minhas modalidades" }).waitFor();
  await guardianPage.getByRole("heading",{name:"Krav Maga Bukan",exact:true}).first().waitFor();
  await guardianPage.goto(publicOrigin+"/portal/alunos/"+minorId+"/frequencia/");
  await guardianPage.getByText("Não há chamadas registradas para esta seleção.").waitFor();
  await guardianPage.goto(publicOrigin+"/portal/alunos/"+minorId+"/progresso/");
  await guardianPage.getByText("Faixa Amarela", { exact: true }).last().waitFor();
  assert.equal(await guardianPage.getByRole("heading", { name: "Acesso financeiro" }).count(), 0, "financial permission does not expose financial details in the academic view");
  assert.equal(await guardianPage.getByRole("heading", { name: "Dados pessoais" }).count(), 0, "academic and payer access does not expose personal records");
  const idor = await guardianPage.evaluate(async (id) => (await fetch(`/api/portal/dependents/${id}/academic`)).status, adultId);
  assert.equal(idor, 403, "guardian access cannot read an unrelated student's academic data");
  await guardianPage.goto(publicOrigin + "/portal/");
  await guardianPage.locator(".j-access > summary").click();
  await guardianPage.getByRole("link", { name: "Abrir acesso" }).nth(1).waitFor();
  assert.equal(await guardianPage.getByRole("link", { name: "Abrir acesso" }).count(), 2, "a guardian account can see multiple dependents");
  await guardianPage.getByRole("link", { name: "Abrir acesso" }).nth(1).click();
  await guardianPage.getByRole("heading", { name: "Irmão Portal Sintético" }).waitFor();
  const inactiveEnrollmentLibrary=await guardianPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).json(),siblingId);
  assert.deepEqual(inactiveEnrollmentLibrary.items,[],"a suspended enrollment does not grant library access");
  const inactiveEnrollmentRoutines=await portalCall(guardianPage,`/api/portal/training-routines/${siblingId}`);
  assert.equal(inactiveEnrollmentRoutines.status,200);assert.deepEqual(inactiveEnrollmentRoutines.json.routines,[],"a suspended enrollment does not grant routine access");
  await guardianPage.goto(publicOrigin + "/portal/");
  const siblingGrantIds = await withDb(core, async (db) => (await db.query(`SELECT a.id FROM platform.portal_access a
    JOIN platform.users u ON u.id=a.user_id WHERE a.organization_id=$1 AND u.email=$2 AND a.student_id=$3 AND a.revoked_at IS NULL`,
  [org, guardianEmail, siblingId])).rows.map((row) => row.id));
  assert.ok(siblingGrantIds.length > 0);
  for (const accessId of siblingGrantIds) assert.equal((await adminCall(adminPage, `${root}/access/${accessId}/revoke`, "POST")).status, 201);
  assert.equal(await guardianPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).status,siblingId),404,"revoked academic authorization immediately blocks library access");
  assert.equal((await portalCall(guardianPage,`/api/portal/dependents/${siblingId}/achievements`)).status,403,"revoked dependent access blocks achievements");
  assert.equal((await portalCall(guardianPage,`/api/portal/training-routines/${siblingId}`)).status,404,"revoked guardian authorization immediately blocks routines and history");
  const revokedInbox = await guardianPage.evaluate(async () => (await fetch("/api/portal/notifications", { cache: "no-store" })).json());
  assert.equal(revokedInbox.items.some((item) => item.title === "Aviso sintético de treino" && item.studentId === siblingId), false,
    "revoking a dependent grant immediately hides that dependent's notifications");
  await guardianPage.goto(publicOrigin + "/portal/");
  await guardianPage.locator(".j-access > summary").click();
  await guardianPage.getByRole("link", { name: "Abrir acesso" }).first().waitFor();
  assert.equal(await guardianPage.getByRole("link", { name: "Abrir acesso" }).count(), 1,
    "revoking every grant removes only that dependent from the guardian's portal");

  const secondGuardianInvite = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [invitation([{
    kind: "guardian", studentId: minorId, guardianId: secondGuardianId, personalAccess: false, academicAccess: true,
    financialAccess: false, childAccountAuthorized: false, relationshipVerified: true,
  }], "Segundo Responsável Portal Sintético", secondGuardianEmail)] });
  assert.equal(secondGuardianInvite.status, 201, JSON.stringify(secondGuardianInvite.json));
  await guardianContext.close();
  const secondGuardianContext = await browser.newContext({ viewport: { width: 1024, height: 900 } });
  const secondGuardianPage = await secondGuardianContext.newPage();
  await activate(secondGuardianPage, secondGuardianInvite.json.items[0].invitationUrl, secondGuardianPassword);
  await secondGuardianPage.locator(".j-access > summary").click();
  await secondGuardianPage.getByRole("link", { name: "Abrir acesso" }).waitFor();
  assert.equal(await secondGuardianPage.getByRole("link", { name: "Abrir acesso" }).count(), 1, "a second verified guardian can access the same student independently");
  assert.equal(await secondGuardianPage.evaluate(async () => (await fetch('/api/portal/financial')).status), 403,
    "academic-only guardian cannot access financial details");
  const academicOnlyEventRequest=await portalCall(secondGuardianPage,`/api/portal/dependents/${minorId}/events/${minorPaidEvent.json.id}/registrations`,"POST",{studentId:minorId});
  assert.equal(academicOnlyEventRequest.status,403,"academic access alone does not authorize contractual event registration");
  assert.equal((await portalCall(secondGuardianPage,`/api/portal/dependents/${minorId}/certificates`)).status,200,"academic-only guardian can read certificates without financial scope");
  const enableForPrivacy = await adminCall(adminPage, `${trainingRoot}/settings`, "PUT", {studentAccessEnabled:true,tuitionEnforcementEnabled:true,gracePeriodDays:0,revision:7});
  assert.equal(enableForPrivacy.status, 200, JSON.stringify(enableForPrivacy.json));
  for (const page of [minorPage, secondGuardianPage]) {
    const restricted = await portalCall(page, `/api/portal/training-library/${minorId}`);
    assert.equal(restricted.status, 200);
    assert.equal(restricted.json.items.length, 0);
    assert.ok(restricted.json.restriction?.message?.length);
    assert.ok(!restricted.json.restriction.detail && !restricted.json.restriction.financialLink, "minors and academic-only guardians receive no financial reason or link");
  }
  await Promise.all([minorContext.close(),secondGuardianContext.close()]);
  const disableAfterPrivacy = await adminCall(adminPage, `${trainingRoot}/settings`, "PUT", {studentAccessEnabled:true,tuitionEnforcementEnabled:false,gracePeriodDays:0,revision:8});
  assert.equal(disableAfterPrivacy.status, 200, JSON.stringify(disableAfterPrivacy.json));
  const linkedGuardians = await withDb(core, async (db) => (await db.query(`SELECT count(DISTINCT user_id)::int AS count FROM platform.portal_access
    WHERE organization_id=$1 AND student_id=$2 AND access_kind='guardian' AND revoked_at IS NULL`, [org, minorId])).rows[0].count);
  assert.equal(linkedGuardians, 2, "one student can be linked to multiple verified guardian accounts");

  const financeOnlyInvite = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [invitation([{
    kind: "payer", studentId: minorId, guardianId: independentGuardianId, personalAccess: false, academicAccess: false,
    financialAccess: true, childAccountAuthorized: false, relationshipVerified: true,
  }], "Pagador sem acesso acadêmico Sintético", independentGuardianEmail)] });
  assert.equal(financeOnlyInvite.status, 201, JSON.stringify(financeOnlyInvite.json));
  const financeOnlyContext = await browser.newContext({ viewport: { width: 375, height: 850 } });
  const financeOnlyPage = await financeOnlyContext.newPage();
  await activate(financeOnlyPage, financeOnlyInvite.json.items[0].invitationUrl, independentGuardianPassword);
  assert.equal(await financeOnlyPage.evaluate(async id=>(await fetch(`/api/portal/training-library/${id}`,{cache:"no-store"})).status,minorId),404,"financial-only guardians have no library access to dependents");
  assert.equal((await portalCall(financeOnlyPage,`/api/portal/training-routines/${minorId}`)).status,404,"financial-only guardians cannot view or start routines");
  assert.equal((await portalCall(financeOnlyPage,`/api/portal/dependents/${minorId}/certificates`)).status,403,"financial-only guardian cannot access dependent certificates");
  assert.equal(await financeOnlyPage.evaluate(async ({student,material,asset})=>(await fetch(`/api/portal/training-library/${student}/materials/${material}/assets/${asset}/content`,{cache:"no-store"})).status,{student:minorId,material:libraryUploadId,asset:uploadedPdf.json.id}),404,"financial-only guardians cannot request a private PDF directly");
  const financeOnlyInbox = await financeOnlyPage.evaluate(async () => (await fetch("/api/portal/notifications", { cache: "no-store" })).json());
  assert.ok(financeOnlyInbox.items.some((item) => item.requiredScope === "financial"), "financial-only payer receives authorized payment notifications");
  assert.equal(financeOnlyInbox.items.some((item) => item.requiredScope === "academic"), false, "financial-only payer cannot see academic notifications");
  const independentUserId = await withDb(core, async (db) => (await db.query("SELECT id FROM platform.users WHERE email=$1", [independentGuardianEmail])).rows[0].id);
  const financeNoticeCount = await withDb(school, async (db) => (await db.query(`SELECT count(*)::int AS count FROM platform.portal_notifications
    WHERE organization_id=$1 AND recipient_user_id=$2 AND required_scope='financial'`, [org, independentUserId])).rows[0].count);
  await financeOnlyPage.evaluate(async () => fetch("/api/portal/notifications", { cache: "no-store" }));
  const financeNoticeCountAgain = await withDb(school, async (db) => (await db.query(`SELECT count(*)::int AS count FROM platform.portal_notifications
    WHERE organization_id=$1 AND recipient_user_id=$2 AND required_scope='financial'`, [org, independentUserId])).rows[0].count);
  assert.equal(financeNoticeCountAgain, financeNoticeCount, "repeated inbox processing does not duplicate notifications");
  assert.equal(await financeOnlyPage.evaluate(async () => (await fetch('/api/portal/financial')).status), 200,
    "financial-only payer receives the financial dashboard endpoint");
  assert.equal(await financeOnlyPage.getByRole("link", { name: "Abrir acesso" }).count(), 0, "finance-only guardian receives no student academic shortcut");
  await financeOnlyPage.goto(`${publicOrigin}/portal/alunos/${minorId}/`);
  await financeOnlyPage.getByText("Este acesso não permite consultar informações acadêmicas.").waitFor();
  const financeOnlyDenied = await financeOnlyPage.evaluate(async (student) => Promise.all(
    ["academic", "attendance", "schedule", "progression"].map(async (section) =>
      (await fetch(`/api/portal/dependents/${student}/${section}`, { cache: "no-store" })).status),
  ), minorId);
  assert.deepEqual(financeOnlyDenied, [403, 403, 403, 403], "financial-only access cannot read academic endpoints");
  assert.equal((await portalCall(financeOnlyPage,`/api/portal/dependents/${minorId}/achievements`)).status,403,"financial-only guardians cannot read achievements");
  assert.equal(await financeOnlyPage.evaluate(async (id) => (await fetch(`/api/portal/dependents/${id}/contract`)).status, minorId), 403, "financial access alone does not grant contractual access");

  await adminPage.goto(adminOrigin+"/martial-arts/portal-access");
  await adminPage.getByRole("combobox",{name:/Tipo de acesso/}).selectOption("guardian");
  await adminPage.locator(".stock-form select").nth(1).selectOption(noEnrollmentGuardianId);
  await adminPage.getByLabel("Criar conta sem liberar dados de alunos").check();
  await adminPage.getByLabel(/Confirmei a identidade/).check();
  await adminPage.getByRole("button", { name: "Gerar convite" }).click();
  await adminPage.getByText("1 convite(s) gerado(s)").waitFor();
  const independentLink = await adminPage.locator(".portal-admin-links li").filter({ hasText: noEnrollmentGuardianEmail }).locator("input").inputValue();
  await financeOnlyContext.close();
  const independentGuardianPage = await (await browser.newContext()).newPage();
  await activate(independentGuardianPage, independentLink, noEnrollmentGuardianPassword);
  await independentGuardianPage.getByRole("status").filter({hasText:"A escola ainda não vinculou um aluno a esta conta."}).waitFor();
  assert.equal(await independentGuardianPage.getByRole("link", { name: "Abrir acesso" }).count(), 0,
    "a guardian can activate independently without receiving access to student records");
  assert.equal((await portalCall(independentGuardianPage,`/api/portal/training-routines/${adultId}`)).status,404,
    "a guardian account without a personal enrollment receives no independent routine or history access");

  const guardianUser = await withDb(core, async (db) => (await db.query("SELECT id FROM platform.users WHERE email=$1", [guardianEmail])).rows[0]);
  const recovery = await adminCall(adminPage, `${root}/recovery`, "POST", { userId: guardianUser.id, identityVerified: true });
  assert.equal(recovery.status, 201, JSON.stringify(recovery.json));
  await independentGuardianPage.context().close();
  const recoveryPage = await (await browser.newContext()).newPage();
  await recoveryPage.goto(recovery.json.invitationUrl);
  await recoveryPage.getByRole("heading", { name: "Redefinir senha" }).waitFor();
  await recoveryPage.getByLabel("Nova senha (mínimo de 14 caracteres)").fill("ResponsavelNovaSenha1234!");
  await recoveryPage.getByLabel("Repita a senha").fill("ResponsavelNovaSenha1234!");
  await recoveryPage.getByRole("button", { name: "Salvar nova senha" }).click();
  await recoveryPage.waitForURL(publicOrigin + "/portal/login/?recuperado=1",{timeout:10000}).catch(async()=>{throw new Error(`Portal recovery failed: ${await recoveryPage.getByRole("alert").innerText()}`);});
  await recoveryPage.getByLabel("E-mail ou usuário").fill(guardianEmail);
  await recoveryPage.getByLabel("Senha").fill("ResponsavelNovaSenha1234!");
  await recoveryPage.getByRole("button", { name: "Entrar" }).click();
  await recoveryPage.waitForURL(publicOrigin + "/portal/");
  await recoveryPage.getByRole("heading", { name: /Olá,|Bom treino,/ }).waitFor();


  const suspend = await adminCall(adminPage, `${root}/accounts/${guardianUser.id}/status`, "POST", { status: "suspended" });
  assert.equal(suspend.status, 201, JSON.stringify(suspend.json));
  const suspended = await recoveryPage.evaluate(async () => (await fetch("/api/portal/auth/me", { cache: "no-store" })).status);
  assert.equal(suspended, 401, "suspension revokes portal sessions immediately");
  const invalidOrigin = await fetch(`${apiOrigin}/portal/auth/activation/inspect`, { method: "POST", headers: {
    "Content-Type": "application/json", "x-auth-bridge": bridge, Origin: "http://attacker.invalid",
  }, body: JSON.stringify({ token: "x".repeat(43) }) });
  assert.equal(invalidOrigin.status, 403, "mutating portal requests require the configured origin");

  let rateStatus = 0;
  for (let attempt = 0; attempt < 10; attempt++) {
    const challenge = await fetch(`${apiOrigin}/portal/auth/challenge`, { headers: { "x-auth-bridge": bridge } });
    const challengeData = await challenge.json();
    const challengeCookie = challenge.headers.getSetCookie().find((value) => value.startsWith("martial_portal_login="));
    const login = await fetch(`${apiOrigin}/portal/auth/login`, { method: "POST", headers: {
      "Content-Type": "application/json", Origin: publicOrigin, "x-auth-bridge": bridge,
      "x-csrf-token": challengeData.csrf, "x-auth-address": `portal-rate-fixture-${org}`,
      Cookie: challengeCookie.split(";", 1)[0],
    }, body: JSON.stringify({ identifier: `unknown-${attempt}@example.test`, password: "invalid" }) });
    rateStatus = login.status;
  }
  assert.equal(rateStatus, 429, "portal login attempts are rate limited by address");



  console.info("Portal Chromium + PostgreSQL _test: academic dashboard, finances, tuition eligibility preview, explicit missing-agreement handling, exemption grant/revocation, targeted announcements, guardian multi-dependent delivery, independent read status, scope filtering, minor financial restriction, deduplication, revoked access, cross-organization targeting, attendance, schedules, progression, IDOR, invitations, CSRF, recovery and suspension passed.");
  } else {
    console.info("Certificate Chromium + PostgreSQL _test: individual and bulk issuance, verified eligibility, duplicate prevention, immutable snapshots, PDF/QR, public verification privacy/rate limit, student/guardian access, organization isolation, revocation and replacement passed.");
  }
  }
  }
} catch (error) {
  if (error !== beltsComplete && error !== goal16c0FocusedComplete && error !== emailComplete) throw error;
} finally {
  await browser?.close();
  for (const child of children) await stop(child).catch(() => child.kill("SIGKILL"));
  if(curriculumOnly) await cleanup();
  else await cleanup().catch((error) => console.error("Synthetic portal fixture cleanup failed:", error));
}
