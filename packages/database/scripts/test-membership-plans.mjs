import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";
import { initialMembershipPlans, provisionMembershipPlans } from "./membership-plans.mjs";

if (!isTest) throw new Error("Use exclusivamente o cluster isolado de teste.");
const school = settings(domains[2]);
const organizationId = randomUUID();
const otherOrganizationId = randomUUID();
const actorId = randomUUID();
const familyGroupId = randomUUID();
const disciplineIds = new Map([
  ["Shen Zhen Tao", randomUUID()],
  ["Krav Maga Bukan", randomUUID()],
]);
const studentId = randomUUID();
const familyStudentId = randomUUID();

await withClient(
  connect(school.database, school.migrator, required("PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD")),
  async client => {
    await verifyTarget(client, school.database);
    await client.query("BEGIN");
    try {
      for (const org of [organizationId, otherOrganizationId]) {
        await client.query(
          "INSERT INTO platform.school_settings(organization_id,name,updated_by) VALUES ($1,$2,$3)",
          [org, "Escola sintética", actorId],
        );
        for (const [name, id] of disciplineIds) {
          const slug = name === "Shen Zhen Tao" ? "shen-zhen-tao" : "krav-maga-bukan";
          await client.query(
            "INSERT INTO platform.disciplines(organization_id,id,slug,name,active) VALUES ($1,$2,$3,$4,true)",
            [org, id, slug, name],
          );
        }
        for (const [name, id] of disciplineIds) {
          const slug = name === "Shen Zhen Tao" ? "shen-zhen-tao" : "krav-maga-bukan";
          await client.query(
            "INSERT INTO platform.fixed_modalities(organization_id,discipline_id,slug,name) VALUES ($1,$2,$3,$4)",
            [org, id, slug, name],
          );
        }
      }

      const { rows: [legacyPlan] } = await client.query(
        `INSERT INTO platform.financial_plans
           (organization_id,name,price_cents,interval_months,active,target_audience,available_for_enrollment)
         VALUES ($1,'Plano histórico sintético',12345,1,true,'both',true) RETURNING id`,
        [organizationId],
      );
      await client.query(
        "INSERT INTO platform.financial_plan_disciplines(organization_id,plan_id,discipline_id) VALUES ($1,$2,$3)",
        [organizationId, legacyPlan.id, disciplineIds.get("Shen Zhen Tao")],
      );
      await client.query(
        "INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES ($1,$2,'Aluno histórico sintético','2000-01-01'),($1,$3,'Familiar histórico sintético','2001-01-01')",
        [organizationId, studentId, familyStudentId],
      );
      const { rows: [assignment] } = await client.query(
        `INSERT INTO platform.student_plans
           (organization_id,student_id,plan_id,agreed_cents,interval_months,starts_on,due_day)
         VALUES ($1,$2,$3,12000,1,'2025-01-01',10) RETURNING id`,
        [organizationId, studentId, legacyPlan.id],
      );
      const { rows: [charge] } = await client.query(
        `INSERT INTO platform.charges
           (organization_id,student_id,student_plan_id,kind,description,period_start,original_cents,due_date,created_by)
         VALUES ($1,$2,$3,'recurring','Mensalidade sintética','2025-01-01',12000,'2025-01-10',$4) RETURNING id`,
        [organizationId, studentId, assignment.id, actorId],
      );
      const { rows: [reversedPayment] } = await client.query(
        `INSERT INTO platform.payments
           (organization_id,charge_id,amount_cents,payment_date,method,created_by,reversed_at,reversed_by,reversal_reason)
         VALUES ($1,$2,1000,'2025-01-10','cash',$3,now(),$3,'Estorno sintético') RETURNING id`,
        [organizationId, charge.id, actorId],
      );
      await client.query(
        `INSERT INTO platform.student_plans
           (organization_id,student_id,plan_id,agreed_cents,interval_months,starts_on,due_day)
         VALUES ($1,$2,$3,12000,1,'2025-01-01',10)`,
        [organizationId, familyStudentId, legacyPlan.id],
      );
      await client.query(
        `INSERT INTO platform.family_groups
           (organization_id,id,name,discount_enabled,discount_percent,discount_scope,primary_student_id,minimum_eligible_students)
         VALUES ($1,$2,'Desconto familiar sintético',true,10,'all_members',$3,2)`,
        [organizationId, familyGroupId, studentId],
      );
      await client.query(
        "INSERT INTO platform.family_group_members(organization_id,family_group_id,student_id) VALUES ($1,$2,$3),($1,$2,$4)",
        [organizationId, familyGroupId, studentId, familyStudentId],
      );
      const { rows: [familyAssignment] } = await client.query(
        "SELECT id FROM platform.student_plans WHERE organization_id=$1 AND student_id=$2 AND plan_id=$3",
        [organizationId, familyStudentId, legacyPlan.id],
      );
      await client.query(
        `INSERT INTO platform.charges
           (organization_id,student_id,student_plan_id,kind,description,period_start,original_cents,discount_cents,discount_source,discount_snapshot,due_date,created_by)
         VALUES ($1,$2,$3,'recurring','Mensalidade familiar sintética','2025-02-01',12000,1200,'family',$4,'2025-02-10',$5)`,
        [organizationId, familyStudentId, familyAssignment.id, JSON.stringify({ discountPercent: 10, baseCents: "12000" }), actorId],
      );
      await client.query(
        "INSERT INTO platform.finance_events(organization_id,actor_id,resource_type,resource_id,event_type) VALUES ($1,$2,'plan',$3,'created')",
        [organizationId, actorId, legacyPlan.id],
      );

      const first = await provisionMembershipPlans(client, organizationId, actorId);
      assert.equal(first.filter(plan => plan.action === "created").length, 7);
      assert.equal(first.length, initialMembershipPlans.length);
      const baseline = await client.query(
        `SELECT p.provision_key AS key,p.price_cents::text AS price,p.active,p.available_for_enrollment AS available,
                p.target_audience AS audience,l.weekly_lessons AS lessons,d.name AS modality
           FROM platform.financial_plans p
           JOIN platform.financial_plan_disciplines l ON l.organization_id=p.organization_id AND l.plan_id=p.id
           JOIN platform.disciplines d ON d.organization_id=l.organization_id AND d.id=l.discipline_id
          WHERE p.organization_id=$1 AND p.provision_key IS NOT NULL ORDER BY p.provision_key,d.name`,
        [organizationId],
      );
      assert.equal(baseline.rowCount, 8, "O combinado tem dois limites independentes e uma única linha de plano.");
      assert.equal(baseline.rows.filter(row => row.key.endsWith(":1") && !row.available).length, 2,
        "As ofertas provisórias de uma aula ficam em rascunho e indisponíveis.");
      assert.equal(baseline.rows.find(row => row.key === "goal15b21a:combined:3+3" && row.modality === "Shen Zhen Tao").lessons, 3);
      assert.equal(baseline.rows.find(row => row.key === "goal15b21a:combined:3+3" && row.modality === "Krav Maga Bukan").lessons, 3);
      assert.equal((await client.query("SELECT count(*)::int AS count FROM platform.financial_plans WHERE organization_id=$1 AND provision_key='goal15b21a:combined:3+3'", [organizationId])).rows[0].count, 1);
      assert.equal((await client.query("SELECT count(*)::int AS count FROM platform.financial_plans WHERE organization_id=$1", [otherOrganizationId])).rows[0].count, 0);

      const editedKey = "goal15b21a:szt:2";
      const { rows: [edited] } = await client.query(
        "SELECT id FROM platform.financial_plans WHERE organization_id=$1 AND provision_key=$2",
        [organizationId, editedKey],
      );
      await client.query("UPDATE platform.financial_plans SET price_cents=21999 WHERE organization_id=$1 AND id=$2", [organizationId, edited.id]);
      await client.query(
        "UPDATE platform.financial_plan_disciplines SET weekly_lessons=4 WHERE organization_id=$1 AND plan_id=$2",
        [organizationId, edited.id],
      );
      const repeat = await provisionMembershipPlans(client, organizationId, actorId);
      assert.equal(repeat.filter(plan => plan.action === "created").length, 0);
      assert.equal(repeat.filter(plan => plan.action === "preserved").length, 7);
      const { rows: [afterEdit] } = await client.query(
        `SELECT p.price_cents::text AS price,l.weekly_lessons AS lessons
           FROM platform.financial_plans p JOIN platform.financial_plan_disciplines l
             ON l.organization_id=p.organization_id AND l.plan_id=p.id
          WHERE p.organization_id=$1 AND p.provision_key=$2`,
        [organizationId, editedKey],
      );
      assert.equal(afterEdit.price, "21999", "Reprovisionamento não sobrescreve o preço editado pelo administrador.");
      assert.equal(afterEdit.lessons, 4, "Reprovisionamento não sobrescreve a configuração editada pelo administrador.");

      const { rows: [legacyAfter] } = await client.query(
        `SELECT p.price_cents::text AS price,p.provision_key AS key,sp.agreed_cents::text AS agreed,
                c.original_cents::text AS original,pay.amount_cents::text AS payment,
                pay.reversed_at IS NOT NULL AS reversed,pay.reversal_reason
           FROM platform.financial_plans p
           JOIN platform.student_plans sp ON sp.organization_id=p.organization_id AND sp.plan_id=p.id
           JOIN platform.charges c ON c.organization_id=sp.organization_id AND c.student_plan_id=sp.id
           JOIN platform.payments pay ON pay.organization_id=c.organization_id AND pay.charge_id=c.id
          WHERE p.organization_id=$1 AND p.id=$2 AND pay.id=$3`,
        [organizationId, legacyPlan.id, reversedPayment.id],
      );
      assert.deepEqual(legacyAfter, {
        price: "12345", key: null, agreed: "12000", original: "12000", payment: "1000",
        reversed: true, reversal_reason: "Estorno sintético",
      });
      const { rows: [familyAfter] } = await client.query(
        `SELECT g.name,g.discount_enabled AS enabled,g.discount_percent AS percent,g.discount_scope AS scope,
                (SELECT count(*)::int FROM platform.family_group_members m WHERE m.organization_id=g.organization_id AND m.family_group_id=g.id) AS members,
                c.original_cents::text AS original,c.discount_cents::text AS discount,c.discount_source AS source,
                c.discount_snapshot AS snapshot
           FROM platform.family_groups g
           JOIN platform.charges c ON c.organization_id=g.organization_id AND c.student_id IN
             (SELECT student_id FROM platform.family_group_members WHERE organization_id=g.organization_id AND family_group_id=g.id)
          WHERE g.organization_id=$1 AND g.id=$2 AND c.description='Mensalidade familiar sintética'`,
        [organizationId, familyGroupId],
      );
      assert.deepEqual(familyAfter, {
        name: "Desconto familiar sintético", enabled: true, percent: 10, scope: "all_members", members: 2,
        original: "12000", discount: "1200", source: "family", snapshot: { discountPercent: 10, baseCents: "12000" },
      });
      const { rows: [legacyRecords] } = await client.query(
        `SELECT (SELECT count(*)::int FROM platform.financial_plan_disciplines WHERE organization_id=$1 AND plan_id=$2) AS links,
                (SELECT weekly_lessons FROM platform.financial_plan_disciplines WHERE organization_id=$1 AND plan_id=$2 LIMIT 1) AS lessons,
                (SELECT count(*)::int FROM platform.finance_events WHERE organization_id=$1 AND resource_id=$2) AS "auditEvents",
                (SELECT count(*)::int FROM platform.student_plans WHERE organization_id=$1 AND plan_id=$2) AS assignments`,
        [organizationId, legacyPlan.id],
      );
      assert.deepEqual(legacyRecords, { links: 1, lessons: null, auditEvents: 1, assignments: 2 });
      await client.query("ROLLBACK");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  },
);

console.info("Membership plans PostgreSQL _test: baseline provisioning, modalities, allowances, audience, idempotency, edited-price preservation, org isolation, agreements, charges, payments and reversals passed.");
