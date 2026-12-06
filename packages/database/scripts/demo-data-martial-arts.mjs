import { createHash, randomBytes } from "node:crypto";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import {
  dateOffset, demoSeedName, deterministicId, ensureOwned, monthStart, portalPassword, primaryKeyColumns, registerExisting, syntheticPhone,
} from "./demo-data-common.mjs";

const namesAdult = ["Ana", "Bruno", "Caio", "Daniela", "Eduardo", "Fernanda", "Gabriel", "Helena", "Igor", "Julia"];
const surnames = ["Pessoa Fictícia", "Aluno Demonstração", "Cadastro Sintético", "Registro de Teste", "Participante Local"];
const martialScope = "martial-arts";

function personName(kind, index) {
  return (kind === "adult" ? namesAdult[index % namesAdult.length] : "Criança") + " " + surnames[Math.floor(index / 2) % surnames.length] + " " + String(index + 1).padStart(2, "0");
}

function shiftDate(date, days) {
  return dateOffset(date, days);
}

function timestamp(date, time) {
  return date + "T" + (time ?? "09:00:00") + "-03:00";
}

function ageBirthDate(referenceDate, age, index) {
  const year = Number(referenceDate.slice(0, 4)) - age;
  const month = String((index * 7) % 12 + 1).padStart(2, "0");
  const day = String((index * 11) % 27 + 1).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

export async function seedMartialArts(client, organizationId, actorId, referenceDate, credentials) {
  const add = async (table, key, values) => {
    const id = values.id ?? deterministicId(demoSeedName, martialScope, organizationId, table, key);
    const row = { organization_id: organizationId, ...values, ...(values.id ? {} : { id }) };
    const pk = await primaryKeyColumns(client, table);
    const lookup = Object.fromEntries(pk.map(column => [column, row[column]]));
    return ensureOwned(client, organizationId, table, lookup, row);
  };
  const addComposite = async (table, values) => {
    const pk = await primaryKeyColumns(client, table);
    const lookup = Object.fromEntries(pk.map(column => [column, values[column]]));
    return ensureOwned(client, organizationId, table, lookup, { organization_id: organizationId, ...values });
  };

  const { rows: modalityRows } = await client.query(
    `SELECT f.slug,d.id,d.name FROM platform.fixed_modalities f
      JOIN platform.disciplines d ON d.organization_id=f.organization_id AND d.id=f.discipline_id
      WHERE f.organization_id=$1 ORDER BY f.slug`, [organizationId]);
  const byName = new Map(modalityRows.map(row => [row.name, row]));
  const szt = byName.get("Shen Zhen Tao");
  const kmb = byName.get("Krav Maga Bukan");
  if (!szt || !kmb) throw new Error("As duas modalidades oficiais precisam estar provisionadas antes do seed.");
  const disciplines = [szt, kmb];

  const { rows: officialPlans } = await client.query(
    `SELECT p.id,p.provision_key,p.price_cents,p.active,p.available_for_enrollment,
            d.discipline_id,d.weekly_lessons
       FROM platform.financial_plans p
       JOIN platform.financial_plan_disciplines d ON d.organization_id=p.organization_id AND d.plan_id=p.id
      WHERE p.organization_id=$1 AND p.provision_key LIKE 'goal15b21a:%'`, [organizationId]);
  const planByKey = new Map();
  for (const plan of officialPlans) {
    if (!plan.active || !plan.available_for_enrollment) continue;
    const list = planByKey.get(plan.provision_key) ?? [];
    list.push(plan);
    planByKey.set(plan.provision_key, list);
  }
  const requiredPlanKeys = ["goal15b21a:szt:2", "goal15b21a:szt:3", "goal15b21a:kmb:2", "goal15b21a:kmb:3", "goal15b21a:combined:3+3"];
  for (const key of requiredPlanKeys) if (!planByKey.has(key)) throw new Error("Plano comercial autorizado ausente: " + key + ".");
  for (const key of ["goal15b21a:szt:2", "goal15b21a:szt:3", "goal15b21a:kmb:2", "goal15b21a:kmb:3"]) {
    const disciplineId = key.includes(":szt:") ? szt.id : kmb.id;
    if (!planByKey.get(key).some(row => row.discipline_id === disciplineId)) throw new Error("Plano sem modalidade correspondente: " + key + ".");
  }

  const childPlans = new Map();
  for (const discipline of disciplines) {
    const slug = discipline.slug;
    const key = demoSeedName + ":child:" + slug + ":2";
    const { row: plan } = await add("financial_plans", key, {
      name: "DEMO — NÃO COMERCIAL — Crianças, " + discipline.name + ", 2 aulas/semana",
      description: "Preço sintético de demonstração. Não é oferta comercial nem deve ser usado para cobrança real.",
      price_cents: 18000, interval_months: 1, active: true, target_audience: "children",
      available_for_enrollment: true, provision_key: key,
    });
    await addComposite("financial_plan_disciplines", { plan_id: plan.id, discipline_id: discipline.id, weekly_lessons: 2 });
    childPlans.set(discipline.id, { id: plan.id, price_cents: 18000, weekly_lessons: 2 });
  }

  const instructors = [];
  for (let index = 0; index < 3; index++) {
    const { row } = await add("instructors", "instructor-" + index, {
      name: "DEMO — Instrutor Fictício " + String(index + 1).padStart(2, "0"),
      biography: "Perfil sintético para demonstração local; não representa profissional real.",
      qualifications: "Dado demonstrativo não oficial.", graduation: "DEMO — não oficial", active: true, published: false,
      email: "instrutor-demo-" + String(index + 1).padStart(2, "0") + "@example.com",
    });
    instructors.push(row.id);
    const discipline = disciplines[index % disciplines.length];
    await addComposite("instructor_disciplines", { instructor_id: row.id, discipline_id: discipline.id });
  }

  const classes = [];
  const classTypes = [];
  for (let modalityIndex = 0; modalityIndex < 2; modalityIndex++) {
    const discipline = disciplines[modalityIndex];
    for (const type of [
      { age: "adult", weekly: 2, label: "Adultos — 2 aulas" },
      { age: "adult", weekly: 3, label: "Adultos — 3 aulas" },
      { age: "children", weekly: 2, label: "Crianças — 2 aulas" },
      { age: "children", weekly: 3, label: "Crianças — horário de demonstração" },
    ]) {
      const classIndex = classes.length;
      const { row } = await add("classes", "class-" + classIndex, {
        discipline_id: discipline.id, name: "DEMO — " + discipline.name + " — " + type.label,
        min_age: type.age === "adult" ? 18 : 5, max_age: type.age === "adult" ? 80 : 17,
        experience_level: "Demonstração local", capacity: 100, location: "Unidade de demonstração",
        active: true, public_schedule: false,
      });
      classes.push(row.id);
      classTypes.push({ id: row.id, disciplineId: discipline.id, age: type.age, weekly: type.weekly, index: classIndex });
      await addComposite("class_instructors", { class_id: row.id, instructor_id: instructors[classIndex % instructors.length] });
      const weekdays = type.weekly === 3 ? [1, 3, 5] : [1, 4];
      const weeklyRows = [];
      for (let slot = 0; slot < weekdays.length; slot++) {
        const time = slot === 0 ? ["17:00:00", "18:00:00"] : slot === 1 ? ["18:00:00", "19:00:00"] : ["19:00:00", "20:00:00"];
        const { row: weekly } = await add("class_weekly_sessions", "weekly-" + classIndex + "-" + slot, {
          class_id: row.id, weekday: weekdays[slot], starts_at: time[0], ends_at: time[1],
        });
        weeklyRows.push(weekly);
      }
      type.weeklyRows = weeklyRows;
    }
  }

  const students = [];
  const studentTypes = [];
  for (let index = 0; index < 90; index++) {
    const child = index >= 60;
    const localIndex = child ? index - 60 : index;
    const inactive = child ? localIndex >= 25 : localIndex >= 45;
    const birth = ageBirthDate(referenceDate, child ? 8 + (localIndex % 9) : 20 + (localIndex % 33), localIndex);
    const { row } = await add("students", "student-" + index, {
      full_name: personName(child ? "child" : "adult", localIndex),
      preferred_name: null, date_of_birth: birth, phone: syntheticPhone(index + 1),
      email: "aluno-demo-" + String(index + 1).padStart(2, "0") + "@example.com",
      enrollment_date: dateOffset(referenceDate, inactive ? -320 : -240),
      emergency_contact: child ? "Responsável fictício " + String(localIndex + 1).padStart(2, "0") : null,
      observations: "DEMO — registro fictício para testes locais; não usar como cadastro real.",
      status: inactive ? "former" : "active",
    });
    students.push(row.id);
    studentTypes.push({ index, child, localIndex, inactive, birth });
    await add("student_events", "student-created-" + index, {
      actor_id: actorId, resource_type: "student", resource_id: row.id,
      event_type: "created", revision: 1,
      created_at: timestamp(dateOffset(referenceDate, inactive ? -320 : -240)),
    });
  }

  const guardians = [];
  for (let index = 0; index < 25; index++) {
    const { row } = await add("guardians", "guardian-" + index, {
      name: index === 19 ? personName("adult", 3) : "DEMO — Responsável Fictício " + String(index + 1).padStart(2, "0"),
      phone: syntheticPhone(200 + index), email: "responsavel-demo-" + String(index + 1).padStart(2, "0") + "@example.com",
    });
    guardians.push(row.id);
  }
  for (let family = 0; family < 15; family++) {
    const firstStudent = students[60 + family * 2];
    const secondStudent = students[61 + family * 2];
    const guardianId = guardians[family];
    for (const studentId of [firstStudent, secondStudent]) {
      await addComposite("student_guardians", { student_id: studentId, guardian_id: guardianId,
        relationship: "responsável legal fictício", authorized_contact: true, responsible_payer: true });
    }
  }
  const extraLinks = [
    [guardians[16], students[85], "responsável acadêmico fictício", true, false],
    [guardians[17], students[86], "pagador fictício", false, true],
    [guardians[18], students[87], "responsável acadêmico fictício", true, false],
    [guardians[19], students[63], "responsável fictício", true, true],
    [guardians[24], students[89], "pagador fictício", false, true],
  ];
  for (const [guardianId, studentId, relationship, authorized, payer] of extraLinks) {
    await addComposite("student_guardians", { student_id: studentId, guardian_id: guardianId,
      relationship, authorized_contact: authorized, responsible_payer: payer });
  }

  const familyByStudent = new Map();
  const familyIds = [];
  for (let index = 0; index < 15; index++) {
    const first = students[60 + index * 2];
    const { row } = await add("family_groups", "family-" + index, {
      name: "DEMO — Família Fictícia " + String(index + 1).padStart(2, "0"),
      discount_enabled: true, discount_percent: 10, discount_scope: "all_members",
      primary_student_id: null, minimum_eligible_students: 2,
    });
    familyIds.push(row.id);
    familyByStudent.set(first, { id: row.id, name: row.name, primary: first, index });
    familyByStudent.set(students[61 + index * 2], { id: row.id, name: row.name, primary: first, index });
    for (const studentId of [first, students[61 + index * 2]]) {
      await addComposite("family_group_members", { family_group_id: row.id, student_id: studentId });
    }
    await client.query("UPDATE platform.family_groups SET primary_student_id=$3 WHERE organization_id=$1 AND id=$2 AND primary_student_id IS NULL", [organizationId, row.id, first]);
  }

  const enrollments = [];
  const studentPlans = [];
  const plansByStudent = new Map();
  const planChoice = [];
  const addAgreementSnapshots = async ({ studentPlanId, created, studentIndex, planId, startsOn }) => {
    // Existing seeded assignments stay legacy; only a student_plan inserted by this run gets new snapshots.
    if (!created) return;
    const { rows: modalities } = await client.query(
      `SELECT f.discipline_id,d.name AS discipline_name,f.weekly_lessons
         FROM platform.financial_plan_disciplines f JOIN platform.disciplines d
           ON d.organization_id=f.organization_id AND d.id=f.discipline_id
        WHERE f.organization_id=$1 AND f.plan_id=$2 ORDER BY f.discipline_id`, [organizationId, planId]);
    for (const modality of modalities) {
      if (!Number.isInteger(Number(modality.weekly_lessons)) || Number(modality.weekly_lessons) < 1) {
        throw new Error("Plano demo sem limite semanal configurado; não será criado um contrato incompleto.");
      }
      const enrollment = enrollments.find(item => item.studentIndex === studentIndex && item.disciplineId === modality.discipline_id);
      if (!enrollment) throw new Error("Matrícula demo da modalidade não encontrada para o contrato.");
      await addComposite("student_plan_modalities", { student_plan_id: studentPlanId, discipline_id: modality.discipline_id,
        discipline_name: modality.discipline_name, weekly_lessons: Number(modality.weekly_lessons) });
      await addComposite("student_plan_enrollments", { student_plan_id: studentPlanId, enrollment_id: enrollment.id,
        student_id: enrollment.studentId, discipline_id: modality.discipline_id });
      const { rows: schedule } = await client.query(
        `SELECT w.id AS weekly_session_id,c.id AS class_id,c.name AS class_name,c.discipline_id,
                w.weekday,w.starts_at,w.ends_at
           FROM platform.enrollment_classes ec JOIN platform.classes c
             ON c.organization_id=ec.organization_id AND c.id=ec.class_id
           JOIN platform.class_weekly_sessions w ON w.organization_id=c.organization_id AND w.class_id=c.id
          WHERE ec.organization_id=$1 AND ec.enrollment_id=$2 AND c.discipline_id=$3
            AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=$1),'America/Sao_Paulo'))::date
              <= GREATEST($4::date,$5::date)
            AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=$1),'America/Sao_Paulo'))::date
              >= GREATEST($4::date,$5::date))
          ORDER BY w.weekday,w.starts_at,w.id`,
        [organizationId, enrollment.id, modality.discipline_id, startsOn, enrollment.startDate]);
      if (schedule.length !== Number(modality.weekly_lessons)) {
        throw new Error(`Horários demo de ${modality.discipline_name} não correspondem ao limite semanal do plano.`);
      }
      for (const slot of schedule) {
        await addComposite("student_plan_class_slots", { student_plan_id: studentPlanId, discipline_id: modality.discipline_id,
          weekly_session_id: slot.weekly_session_id, class_id: slot.class_id, class_name_snapshot: slot.class_name,
          weekday: slot.weekday, starts_at: slot.starts_at, ends_at: slot.ends_at });
      }
    }
  };
  for (let index = 0; index < 90; index++) {
    const info = studentTypes[index];
    if (index < 60) {
      if (index < 10) planChoice[index] = { type: "combined", planKey: "goal15b21a:combined:3+3", disciplineIds: [szt.id, kmb.id], weekly: 3 };
      else if (index < 20) planChoice[index] = { type: "single", planKey: index < 15 ? "goal15b21a:szt:2" : "goal15b21a:kmb:2", disciplineIds: [index < 15 ? szt.id : kmb.id], weekly: 2, changing: true };
      else if (index < 30) planChoice[index] = { type: "single", planKey: "goal15b21a:kmb:2", disciplineIds: [kmb.id], weekly: 2 };
      else if (index < 38) planChoice[index] = { type: "single", planKey: "goal15b21a:szt:3", disciplineIds: [szt.id], weekly: 3 };
      else if (index < 45) planChoice[index] = { type: "single", planKey: "goal15b21a:kmb:3", disciplineIds: [kmb.id], weekly: 3 };
      else planChoice[index] = { type: "former", planKey: index < 53 ? "goal15b21a:szt:2" : "goal15b21a:kmb:2", disciplineIds: [index < 53 ? szt.id : kmb.id], weekly: 2 };
    } else {
      planChoice[index] = { type: "child", planKey: null, disciplineIds: [localIndexFor(index) % 2 === 0 ? szt.id : kmb.id], weekly: 2 };
    }
    const choice = planChoice[index];
    if (info.inactive) {
      choice.endsOn = dateOffset(referenceDate, -35 - (info.localIndex % 20));
    }
    if (choice.changing) {
      choice.oldKey = choice.planKey;
      choice.planKey = choice.planKey.includes(":szt:") ? "goal15b21a:szt:3" : "goal15b21a:kmb:3";
      choice.changeDate = monthStart(referenceDate, -3);
    }
    const enrollStart = dateOffset(referenceDate, -240);
    for (const disciplineId of choice.disciplineIds) {
      const discipline = disciplines.find(row => row.id === disciplineId);
      const currentWeekly = choice.type === "child" ? 2 : choice.weekly;
      const classType = classTypes.find(item => item.disciplineId === disciplineId && item.age === (info.child ? "children" : "adult") && item.weekly === currentWeekly);
      const fallbackClassType = classType ?? classTypes.find(item => item.disciplineId === disciplineId && item.age === (info.child ? "children" : "adult") && item.weekly === 2);
      const { row: enrollment } = await add("enrollments", "enrollment-" + index + "-" + discipline.slug, {
        student_id: students[index], discipline_id: disciplineId, start_date: enrollStart,
        end_date: info.inactive ? choice.endsOn : null, status: info.inactive ? "ended" : "active",
        observations: "DEMO — vínculo fictício para validação local.",
      });
      enrollments.push({ id: enrollment.id, studentIndex: index, studentId: students[index], disciplineId, disciplineSlug: discipline.slug,
        classId: fallbackClassType.id, startDate: enrollStart, active: !info.inactive, endsOn: choice.endsOn ?? null, age: info.child ? "children" : "adult" });
      await add("enrollment_status_history", "enrollment-active-" + index + "-" + discipline.slug, {
        enrollment_id: enrollment.id, status: "active", effective_at: timestamp(enrollStart), actor_id: actorId,
      });
      if (info.inactive) await add("enrollment_status_history", "enrollment-ended-" + index + "-" + discipline.slug, {
        enrollment_id: enrollment.id, status: "ended", effective_at: timestamp(choice.endsOn), actor_id: actorId,
      });
      if (choice.changing && disciplineId === choice.disciplineIds[0]) {
        const oldClass = classTypes.find(item => item.disciplineId === disciplineId && item.age === "adult" && item.weekly === 2);
        const newClass = classTypes.find(item => item.disciplineId === disciplineId && item.age === "adult" && item.weekly === 3);
        await add("enrollment_classes", "membership-old-" + index, {
          enrollment_id: enrollment.id, class_id: oldClass.id, started_at: timestamp(enrollStart), ended_at: timestamp(dateOffset(choice.changeDate, -1)),
        });
        await add("enrollment_classes", "membership-new-" + index, {
          enrollment_id: enrollment.id, class_id: newClass.id, started_at: timestamp(choice.changeDate), ended_at: info.inactive ? timestamp(choice.endsOn) : null,
        });
      } else {
        const classTypeForMembership = fallbackClassType;
        await add("enrollment_classes", "membership-" + index + "-" + discipline.slug, {
          enrollment_id: enrollment.id, class_id: classTypeForMembership.id, started_at: timestamp(enrollStart), ended_at: info.inactive ? timestamp(choice.endsOn) : null,
        });
      }
      if (!info.inactive) {
        const statusLookup = "progression-levels";
        let levels = await client.query("SELECT id,name FROM platform.progression_levels WHERE organization_id=$1 AND discipline_id=$2 AND criteria LIKE $3 ORDER BY display_order", [organizationId, disciplineId, "DEMO — não representa graduação%"]);
        if (levels.rows.length === 0) {
          for (let level = 1; level <= 2; level++) {
            await add("progression_levels", statusLookup + "-" + discipline.slug + "-" + level, {
              discipline_id: disciplineId, name: "Nível de demonstração " + level + " (não oficial)", display_order: level - 1,
              color: level === 1 ? "#D9D9D9" : "#3B82F6", minimum_months: level * 3, minimum_attendance: level * 20,
              criteria: "DEMO — não representa graduação, faixa, requisito ou promoção oficial.", active: true,
            });
          }
          levels = await client.query("SELECT id,name FROM platform.progression_levels WHERE organization_id=$1 AND discipline_id=$2 AND criteria LIKE $3 ORDER BY display_order", [organizationId, disciplineId, "DEMO — não representa graduação%"]);
        }
        if (levels.rows.length < 2) throw new Error("Definições de progressão de demonstração incompletas.");
        const low = levels.rows[0].id;
        const high = levels.rows[1].id;
        const promote = (index + disciplineSlugNumber(discipline.slug)) % 2 === 0;
        const initialEventId = deterministicId(demoSeedName, martialScope, organizationId, "progression-initial", index, discipline.slug);
        await add("progression_events", "progression-initial-" + index + "-" + discipline.slug, {
          id: initialEventId, student_id: students[index], discipline_id: disciplineId, previous_level_id: null,
          new_level_id: low, promotion_date: dateOffset(referenceDate, -210), instructor_id: instructors[index % instructors.length],
          exam_result: null, notes: "DEMO — histórico acadêmico fictício.", actor_id: actorId, event_type: "initial",
        });
        let currentEventId = initialEventId;
        let currentLevel = low;
        if (promote) {
          currentEventId = deterministicId(demoSeedName, martialScope, organizationId, "progression-promotion", index, discipline.slug);
          await add("progression_events", "progression-promotion-" + index + "-" + discipline.slug, {
            id: currentEventId, student_id: students[index], discipline_id: disciplineId, previous_level_id: low,
            new_level_id: high, promotion_date: dateOffset(referenceDate, -90), instructor_id: instructors[index % instructors.length],
            exam_result: null, notes: "DEMO — progressão não oficial.", actor_id: actorId, event_type: "promotion",
          });
          currentLevel = high;
        }
        await addComposite("progression_current", { student_id: students[index], discipline_id: disciplineId,
          level_id: currentLevel, event_id: currentEventId });
      }
    }

    if (!info.inactive) {
      let currentPlan;
      let priceCents;
      let weekly = choice.weekly;
      let planIds;
      if (choice.type === "child") {
        const childPlan = childPlans.get(choice.disciplineIds[0]);
        currentPlan = childPlan.id; priceCents = childPlan.price_cents; weekly = 2; planIds = [currentPlan];
      } else {
        const list = planByKey.get(choice.planKey);
        const firstPlan = list.find(item => choice.type === "combined" || item.discipline_id === choice.disciplineIds[0]);
        currentPlan = firstPlan.id; priceCents = Number(firstPlan.price_cents); planIds = [currentPlan];
      }
      const plansForStudent = [];
      if (choice.changing) {
        const oldList = planByKey.get(choice.oldKey);
        const oldPlan = oldList.find(item => item.discipline_id === choice.disciplineIds[0]);
        const oldId = deterministicId(demoSeedName, martialScope, organizationId, "student-plan", index, "old");
        const old = await add("student_plans", "student-plan-" + index + "-old", {
          id: oldId, student_id: students[index], plan_id: oldPlan.id, agreed_cents: Number(oldPlan.price_cents),
          interval_months: 1, starts_on: monthStart(referenceDate, -12), ends_on: dateOffset(choice.changeDate, -1), due_day: 10, active: false,
        });
        await addAgreementSnapshots({ studentPlanId: old.row.id, created: old.created, studentIndex: index, planId: oldPlan.id,
          startsOn: monthStart(referenceDate, -12) });
        plansForStudent.push({ id: old.row.id, price: Number(oldPlan.price_cents), starts: monthStart(referenceDate, -12), ends: dateOffset(choice.changeDate, -1), family: familyByStudent.get(students[index]) ?? null, child: false });
        const newId = deterministicId(demoSeedName, martialScope, organizationId, "student-plan", index, "new");
        const newRow = await add("student_plans", "student-plan-" + index + "-new", {
          id: newId, student_id: students[index], plan_id: currentPlan, agreed_cents: priceCents,
          interval_months: 1, starts_on: choice.changeDate, ends_on: null, due_day: 10, active: true,
        });
        await addAgreementSnapshots({ studentPlanId: newRow.row.id, created: newRow.created, studentIndex: index, planId: currentPlan,
          startsOn: choice.changeDate });
        plansForStudent.push({ id: newRow.row.id, price: priceCents, starts: choice.changeDate, ends: null, family: familyByStudent.get(students[index]) ?? null, child: false });
        await add("finance_events", "plan-change-" + index, {
          actor_id: actorId, resource_type: "student_plan", resource_id: newRow.row.id, event_type: "plan_changed",
          details: { demo: true, previousPlanId: oldPlan.id, newPlanId: currentPlan, effectiveOn: choice.changeDate },
        });
      } else {
        const planId = deterministicId(demoSeedName, martialScope, organizationId, "student-plan", index, "current");
        const newRow = await add("student_plans", "student-plan-" + index + "-current", {
          id: planId, student_id: students[index], plan_id: currentPlan, agreed_cents: priceCents,
          interval_months: 1, starts_on: monthStart(referenceDate, -12), ends_on: null, due_day: 10, active: true,
        });
        await addAgreementSnapshots({ studentPlanId: newRow.row.id, created: newRow.created, studentIndex: index, planId: currentPlan,
          startsOn: monthStart(referenceDate, -12) });
        plansForStudent.push({ id: newRow.row.id, price: priceCents, starts: monthStart(referenceDate, -12), ends: null, family: familyByStudent.get(students[index]) ?? null, child: choice.type === "child" });
      }
      plansByStudent.set(index, plansForStudent);
      studentPlans.push(...plansForStudent.map(plan => ({ ...plan, studentIndex: index })));
    }
  }

  for (let index = 0; index < 90; index++) {
    const info = studentTypes[index];
    if (!info.inactive) continue;
    const choice = planChoice[index];
    const plan = choice.type === "child" ? childPlans.get(choice.disciplineIds[0]) : planByKey.get(choice.planKey).find(item => item.discipline_id === choice.disciplineIds[0]);
    const planId = deterministicId(demoSeedName, martialScope, organizationId, "student-plan", index, "former");
    const result = await add("student_plans", "student-plan-" + index + "-former", {
      id: planId, student_id: students[index], plan_id: plan.id, agreed_cents: Number(plan.price_cents),
      interval_months: 1, starts_on: monthStart(referenceDate, -12), ends_on: choice.endsOn, due_day: 10, active: false,
    });
    await addAgreementSnapshots({ studentPlanId: result.row.id, created: result.created, studentIndex: index, planId: plan.id,
      startsOn: monthStart(referenceDate, -12) });
    plansByStudent.set(index, [{ id: result.row.id, price: Number(plan.price_cents), starts: monthStart(referenceDate, -12), ends: choice.endsOn,
      family: familyByStudent.get(students[index]) ?? null, child: choice.type === "child", studentIndex: index }]);
    studentPlans.push(...plansByStudent.get(index));
  }

  const familyEligibleCount = (family, periodStart) => {
    let eligible = 0;
    for (const [studentId, data] of familyByStudent) {
      if (data.id !== family.id) continue;
      const index = students.indexOf(studentId);
      const planRows = plansByStudent.get(index) ?? [];
      if (planRows.some(plan => plan.starts <= periodStart && (!plan.ends || plan.ends >= periodStart) && (studentTypes[index].inactive ? plan.ends >= periodStart : true))) eligible++;
    }
    return Math.min(2, eligible);
  };
  for (const plan of studentPlans) {
    for (let offset = -5; offset <= 0; offset++) {
      const periodStart = monthStart(referenceDate, offset);
      if (plan.starts > periodStart || (plan.ends && plan.ends < periodStart)) continue;
      const chargeId = deterministicId(demoSeedName, martialScope, organizationId, "charge", plan.id, periodStart);
      const family = plan.family;
      const eligibleStudents = family ? familyEligibleCount(family, periodStart) : 0;
      const useFamilyDiscount = Boolean(family && eligibleStudents >= 2);
      const isExempt = plan.studentIndex === 4 && offset === -1;
      const discountCents = isExempt ? plan.price : useFamilyDiscount ? Math.floor(plan.price * 0.10 + 0.5) : 0;
      const discountSource = isExempt ? "manual" : useFamilyDiscount ? "family" : "none";
      const discountReason = isExempt ? "DEMO — isenção fictícia de demonstração." : null;
      const snapshot = useFamilyDiscount ? {
        familyGroupId: family.id, familyGroupName: family.name, groupRevision: 1, discountPercent: 10,
        discountScope: "all_members", minimumEligibleStudents: 2, eligibleStudents,
        primaryStudentId: family.primary, periodStart, baseCents: String(plan.price), rounding: "half_up_cent",
      } : null;
      const { row: charge } = await add("charges", "charge-" + plan.id + "-" + periodStart, {
        id: chargeId, student_id: students[plan.studentIndex], student_plan_id: plan.id, kind: "recurring",
        description: plan.child ? "DEMO — mensalidade infantil não comercial" : "DEMO — mensalidade fictícia",
        period_start: periodStart, original_cents: plan.price, discount_cents: discountCents,
        discount_reason: discountReason, discount_source: discountSource, discount_snapshot: snapshot,
        due_date: dateOffset(periodStart, 9), created_by: actorId,
      });
      await addComposite("charge_period_history", { student_plan_id: plan.id, period_start: periodStart, charge_id: charge.id });
      await add("finance_events", "charge-generated-" + charge.id, {
        actor_id: actorId, resource_type: "charge", resource_id: charge.id,
        event_type: isExempt ? "demo_exemption" : "charge_generated",
        details: { demo: true, statusScenario: isExempt ? "exempt" : "generated", periodStart },
        created_at: timestamp(periodStart, "08:00:00"),
      });

      const net = plan.price - discountCents;
      const reversed = plan.studentIndex === 2 && offset === -3;
      const partial = plan.studentIndex % 7 === 0 && offset === -2;
      const shouldPay = offset < 0 && (plan.studentIndex % 4 === 0 || (plan.studentIndex % 4 === 1 && plan.studentIndex !== 1) || partial || reversed);
      if (shouldPay && net > 0) {
        const amount = partial ? Math.max(1, Math.floor(net * 0.4)) : net;
        const paymentId = deterministicId(demoSeedName, martialScope, organizationId, "payment", charge.id, "primary");
        const paymentDate = dateOffset(periodStart, Math.min(12, 5 + (plan.studentIndex % 5)));
        await add("payments", "payment-" + charge.id, {
          id: paymentId, charge_id: charge.id, amount_cents: amount, payment_date: paymentDate,
          method: ["pix", "cash", "debit_card", "bank_transfer"][plan.studentIndex % 4],
          reference: "DEMO-" + String(plan.studentIndex + 1).padStart(3, "0"),
          notes: partial ? "DEMO — pagamento parcial fictício." : "DEMO — pagamento fictício.", created_by: actorId,
          reversed_at: reversed ? timestamp(dateOffset(referenceDate, -20)) : null,
          reversed_by: reversed ? actorId : null,
          reversal_reason: reversed ? "DEMO — estorno fictício para teste interno." : null,
        });
        await add("finance_events", "payment-created-" + paymentId, {
          actor_id: actorId, resource_type: "payment", resource_id: paymentId,
          event_type: reversed ? "payment_reversed" : partial ? "payment_partial" : "payment_recorded",
          details: { demo: true, amountCents: amount, reversal: reversed },
          created_at: timestamp(paymentDate, "10:00:00"),
        });
      }
    }
  }

  for (let index = 0; index < 8; index++) {
    const discipline = disciplines[index % disciplines.length];
    const examDate = dateOffset(referenceDate, -165 + index * 19);
    const { row: exam } = await add("graduation_exams", "exam-" + index, {
      discipline_id: discipline.id, exam_date: examDate, location: "Local de demonstração",
      notes: "DEMO — exame fictício; não representa evento oficial nem promoção de faixa.",
    });
    for (let participant = 0; participant < 12; participant++) {
      const studentIndex = (index * 7 + participant) % 60;
      const result = ["approved", "pending", "not_approved", "absent"][participant % 4];
      await addComposite("exam_participants", { exam_id: exam.id, student_id: students[studentIndex], result,
        observations: "DEMO — resultado sintético para teste." });
    }
  }

  const sessionCountByClass = new Map();
  const sessionRowsByClass = new Map();
  const fromDate = monthStart(referenceDate, -5);
  for (const type of classTypes) {
    const weeklyQuery = await client.query("SELECT id,weekday,starts_at::text,ends_at::text FROM platform.class_weekly_sessions WHERE organization_id=$1 AND class_id=$2 ORDER BY weekday,starts_at", [organizationId, type.id]);
    const rows = [];
    const start = new Date(fromDate + "T12:00:00Z");
    const end = new Date(referenceDate + "T12:00:00Z");
    for (let date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
      const day = date.getUTCDay();
      const dateText = date.toISOString().slice(0, 10);
      for (const weekly of weeklyQuery.rows) {
        if (Number(weekly.weekday) !== day) continue;
        const { row: session } = await add("class_sessions", "class-" + type.index + "-" + dateText + "-" + weekly.id, {
          class_id: type.id, session_date: dateText, starts_at: weekly.starts_at, ends_at: weekly.ends_at,
          status: "scheduled", substitute_instructor_id: null, note: "DEMO — sessão fictícia de histórico.",
          source_weekly_session_id: weekly.id, occurrence_date: dateText, occurrence_weekday: day,
          occurrence_starts_at: weekly.starts_at, occurrence_ends_at: weekly.ends_at,
        });
        rows.push({ id: session.id, date: dateText, weeklyId: weekly.id, starts: weekly.starts_at, ends: weekly.ends_at });
      }
    }
    sessionRowsByClass.set(type.id, rows);
    sessionCountByClass.set(type.id, rows.length);
  }

  const enrollmentClasses = await client.query(
    `SELECT ec.enrollment_id,ec.class_id,to_char(ec.started_at::date,'YYYY-MM-DD') AS starts,
            to_char(ec.ended_at::date,'YYYY-MM-DD') AS ends,e.student_id
       FROM platform.enrollment_classes ec JOIN platform.enrollments e
         ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id
      WHERE ec.organization_id=$1 ORDER BY ec.enrollment_id,ec.started_at`, [organizationId]);
  const studentIndexById = new Map(students.map((id, index) => [id, index]));
  for (const membership of enrollmentClasses.rows) {
    const index = studentIndexById.get(membership.student_id);
    const sessions = sessionRowsByClass.get(membership.class_id) ?? [];
    let attendanceIndex = 0;
    for (const session of sessions) {
      if (session.date < String(membership.starts).slice(0, 10) || (membership.ends && session.date > String(membership.ends).slice(0, 10))) continue;
      const roll = (index * 17 + attendanceIndex * 13) % 100;
      const status = roll < 72 ? "present" : roll < 82 ? "late" : roll < 95 ? "absent" : "excused";
      await addComposite("attendance", { session_id: session.id, student_id: membership.student_id,
        status, updated_by: actorId, updated_at: timestamp(session.date, "20:00:00") });
      await add("attendance_events", "attendance-event-" + session.id + "-" + membership.student_id, {
        session_id: session.id, student_id: membership.student_id, actor_id: actorId,
        previous_status: null, new_status: status, revision: 1, created_at: timestamp(session.date, "20:00:00"),
      });
      attendanceIndex++;
    }
  }
  const extraDate = dateOffset(referenceDate, -4);
  const extraClass = classTypes[1];
  const { row: extraSession } = await add("class_sessions", "extra-session", {
    class_id: extraClass.id, session_date: extraDate, starts_at: "20:00:00", ends_at: "21:00:00",
    status: "scheduled", substitute_instructor_id: instructors[2], note: "DEMO — aula extra fictícia com instrutor substituto.",
    source_weekly_session_id: null, occurrence_date: null, occurrence_weekday: null,
    occurrence_starts_at: null, occurrence_ends_at: null,
  });
  for (let offset = 0; offset < 6; offset++) {
    const studentIndex = offset;
    await addComposite("attendance", { session_id: extraSession.id, student_id: students[studentIndex], status: offset % 2 ? "late" : "present", updated_by: actorId });
    await add("attendance_events", "extra-attendance-" + studentIndex, {
      session_id: extraSession.id, student_id: students[studentIndex], actor_id: actorId,
      previous_status: null, new_status: offset % 2 ? "late" : "present", revision: 1,
    });
  }

  const { row: campaign } = await add("student_registration_campaigns", "closed-demo-campaign", {
    name: "DEMO — solicitações fictícias de matrícula", expires_on: dateOffset(referenceDate, 30),
    maximum_submissions: 20, submission_count: 20,
    token_digest: createHash("sha256").update(demoSeedName + ":closed:no-secret").digest("hex"),
    created_by: actorId, closed_at: timestamp(referenceDate, "08:00:00"),
  });
  await add("student_registration_campaign_events", "campaign-created", {
    campaign_id: campaign.id, actor_id: actorId, event_type: "created", revision: 1,
  });
  await add("student_registration_campaign_events", "campaign-closed", {
    campaign_id: campaign.id, actor_id: actorId, event_type: "closed", revision: 2,
  });
  for (let index = 0; index < 20; index++) {
    const child = index % 3 === 0;
    const requestId = deterministicId(demoSeedName, martialScope, organizationId, "registration-request", index);
    const { row: request } = await add("student_registration_requests", "registration-" + index, {
      id: requestId, campaign_id: campaign.id, submission_key: deterministicId(demoSeedName, "registration-key", index),
      full_name: "DEMO — Interessado Fictício " + String(index + 1).padStart(2, "0"),
      date_of_birth: ageBirthDate(referenceDate, child ? 9 + (index % 6) : 19 + (index % 30), index),
      phone: syntheticPhone(400 + index), email: "interessado-demo-" + String(index + 1).padStart(2, "0") + "@example.com",
      approximate_start_date: dateOffset(referenceDate, 14),
      guardian_name: child ? "DEMO — Responsável da solicitação " + String(index + 1).padStart(2, "0") : null,
      guardian_phone: child ? syntheticPhone(500 + index) : null,
      guardian_email: child ? "responsavel-solicitacao-demo-" + String(index + 1).padStart(2, "0") + "@example.com" : null,
      status: "pending",
    });
    const discipline = disciplines[index % disciplines.length];
    await addComposite("student_registration_request_modalities", { request_id: request.id, discipline_id: discipline.id,
      declared_graduation: null });
    await add("student_registration_events", "registration-submitted-" + index, {
      request_id: request.id, actor_id: null, event_type: "submitted", revision: 1,
    });
  }

  const categories = [];
  for (let index = 0; index < 3; index++) {
    const { row } = await add("store_categories", "store-category-" + index, {
      name: "DEMO — " + ["Vestuário", "Acessórios", "Equipamentos"][index], active: true,
    });
    categories.push(row.id);
  }
  const sellables = [];
  const productNames = ["Kimono", "Faixa", "Luvas", "Protetor bucal", "Caneleira", "Bandagem", "Camiseta", "Mochila", "Squeeze", "Joelheira"];
  for (let index = 0; index < 25; index++) {
    const name = "DEMO — " + productNames[index % productNames.length] + " Sintético " + String(index + 1).padStart(2, "0");
    const { row: product } = await add("store_products", "store-product-" + index, {
      category_id: categories[index % categories.length], name, slug: "demo-produto-ficticio-" + String(index + 1).padStart(2, "0"),
      summary: "Item sintético; não é oferta comercial.", description: "DEMO — produto fictício para validação local. Não solicitar, comprar ou anunciar.",
      internal_notes: "Registro local de demonstração.", price_cents: 2500 + index * 350, cost_cents: 1200 + index * 160,
      featured: index < 3, active: true, published: false, public_orderable: false,
    });
    const discipline = disciplines[index % disciplines.length];
    await addComposite("store_product_disciplines", { product_id: product.id, discipline_id: discipline.id });
    for (let variant = 0; variant < 2; variant++) {
      const attributes = index % 3 === 0 ? { tamanho: ["P", "M"][variant] } : { apresentação: ["padrão", "extra"][variant] };
      const sku = "DEMO-SKU-" + String(index + 1).padStart(2, "0") + "-" + String(variant + 1);
      const { row: sellable } = await add("store_sellables", "store-sellable-" + index + "-" + variant, {
        product_id: product.id, sku, attributes, price_cents: 2500 + index * 350, cost_cents: 1200 + index * 160,
        active: true, physical: 8, reserved: 0, minimum: 1,
      });
      sellables.push({ id: sellable.id, productId: product.id, productName: name, sku, attributes,
        price: 2500 + index * 350, cost: 1200 + index * 160, physical: 8, reserved: 0 });
    }
  }
  const salesCount = new Map();
  const reserveCount = new Map();
  for (const sellable of sellables) {
    await add("store_inventory_movements", "stock-entry-" + sellable.sku, {
      sellable_id: sellable.id, physical_delta: 8, reserved_delta: 0, kind: "entry", actor_id: actorId,
      reason: "DEMO — entrada sintética de estoque.", transaction_id: null,
    });
  }
  for (let index = 0; index < 40; index++) {
    const sale = index < 20;
    const sellable = sellables[index % 25 * 2 + (index % 2)];
    const orderId = deterministicId(demoSeedName, martialScope, organizationId, "store-order", index);
    const orderDate = timestamp(dateOffset(referenceDate, -50 + index), "12:00:00");
    const { row: order } = await add("store_orders", "store-order-" + index, {
      id: orderId, submission_key: deterministicId(demoSeedName, "store-order-key", index),
      customer_name: "DEMO — Pedido Fictício " + String(index + 1).padStart(2, "0"),
      phone: "0000" + String(index + 1).padStart(8, "0"), email: "pedido-demo-" + String(index + 1).padStart(2, "0") + "@example.com",
      message: "Demonstração local; nenhuma mensagem foi enviada.", notes: "Registro sintético.",
      status: sale ? "completed" : "confirmed", reservation_expires_at: sale ? null : timestamp(dateOffset(referenceDate, 30), "23:59:00"),
      created_at: orderDate, availability_inquiry: false,
    });
    await addComposite("store_order_items", { order_id: order.id, sellable_id: sellable.id,
      name: sellable.productName, sku: sellable.sku, attributes: sellable.attributes,
      quantity: 1, unit_cents: sellable.price });
    if (sale) {
      salesCount.set(sellable.id, (salesCount.get(sellable.id) ?? 0) + 1);
      const saleId = deterministicId(demoSeedName, martialScope, organizationId, "store-sale", index);
      await add("store_sales", "store-sale-" + index, {
        id: saleId, operation_key: deterministicId(demoSeedName, "store-sale-operation", index), order_id: order.id,
        student_id: null, charge_id: null, net_cents: sellable.price, created_by: actorId,
        point_of_sale_method: ["pix", "cash", "debit_card", "credit_card"][index % 4],
      });
      await addComposite("store_sale_items", { sale_id: saleId, sellable_id: sellable.id,
        name: sellable.productName, sku: sellable.sku, attributes: sellable.attributes, quantity: 1,
        unit_cents: sellable.price, unit_cost_cents: sellable.cost, discount_cents: 0 });
      await add("store_inventory_movements", "store-sale-movement-" + index, {
        sellable_id: sellable.id, physical_delta: -1, reserved_delta: 0, kind: "sale", actor_id: actorId,
        reason: "DEMO — venda interna fictícia.", transaction_id: order.id, created_at: orderDate,
      });
    } else {
      reserveCount.set(sellable.id, (reserveCount.get(sellable.id) ?? 0) + 1);
      await add("store_inventory_movements", "store-reservation-movement-" + index, {
        sellable_id: sellable.id, physical_delta: 0, reserved_delta: 1, kind: "reservation", actor_id: actorId,
        reason: "DEMO — reserva fictícia de interesse; sem cobrança.", transaction_id: order.id, created_at: orderDate,
      });
    }
  }
  for (const sellable of sellables) {
    const sold = salesCount.get(sellable.id) ?? 0;
    const reserved = reserveCount.get(sellable.id) ?? 0;
    await client.query("UPDATE platform.store_sellables SET physical=$3,reserved=$4 WHERE organization_id=$1 AND id=$2", [organizationId, sellable.id, 8 - sold, reserved]);
  }

  return {
    students: 90, adults: 60, children: 30, guardians: 25, familyGroups: 15, instructors: 3,
    classes: 8, exams: 8, products: 25, sellables: 50, orders: 40, sales: 20, reservations: 20,
    registrationRequests: 20, attendanceSessions: [...sessionCountByClass.values()].reduce((sum, count) => sum + count, 0) + 1,
    portalAccounts: 8,
    portalTargets: { students, guardians },
  };
}

function localIndexFor(index) {
  return index - 60;
}

function disciplineSlugNumber(slug) {
  return slug === "shen-zhen-tao" ? 0 : 1;
}

export async function seedMartialPortalAccounts(client, organizationId, actorId, students, guardians, credentials) {
  const accounts = [
    { key: "adult-paid", name: "DEMO — Adulto com mensalidade paga", student: 0, kind: "student", academic: true, financial: true },
    { key: "adult-overdue", name: "DEMO — Adulto com mensalidade em atraso", student: 1, kind: "student", academic: true, financial: true },
    { key: "both-modalities", name: "DEMO — Aluno das duas modalidades", student: 2, kind: "student", academic: true, financial: true },
    { key: "restricted-minor", name: "DEMO — Menor com acesso acadêmico restrito", student: 60, kind: "student", academic: true, financial: false, child: true },
    { key: "guardian-no-enrollment", name: "DEMO — Responsável sem matrícula", guardian: 15, kind: "guardian" },
    { key: "guardian-multiple-dependents", name: "DEMO — Responsável por dois dependentes", guardian: 0, kind: "guardian", dependents: [60, 61] },
    { key: "student-and-guardian", name: "DEMO — Aluno que também é responsável", student: 3, guardian: 19, kind: "studentGuardian", dependent: 63 },
    { key: "guardian-financial-only", name: "DEMO — Responsável com acesso financeiro", guardian: 24, kind: "payer", dependent: 89 },
  ];
  for (const account of accounts) {
    const username = "demo." + account.key;
    const email = username + "@example.com";
    const userId = deterministicId(demoSeedName, "portal-user", organizationId, account.key);
    let password = credentials[account.key]?.password;
    const existingUser = await client.query("SELECT id FROM platform.users WHERE id=$1 OR email=$2 OR username=$3 LIMIT 2", [userId, email, username]);
    if (existingUser.rows.length > 1) throw new Error("Identidade existente colide com conta de demonstração: " + account.key + ".");
    if (!existingUser.rows.length && !password) {
      password = portalPassword();
      credentials[account.key] = { username, email, name: account.name, password };
    }
    const passwordHash = password && !existingUser.rows.length ? await hashAdminPassword(password) : null;
    const { row: user } = await ensureOwned(client, organizationId, "users", { id: userId }, {
      id: userId, email, username, name: account.name, password_hash: passwordHash ?? "",
      is_active: true,
    });
    const portalAccountLookup = { organization_id: organizationId, user_id: userId };
    await ensureOwned(client, organizationId, "portal_accounts", portalAccountLookup, {
      organization_id: organizationId, user_id: userId, status: "active", created_by: actorId, updated_by: actorId,
    });
    const accessRows = [];
    if (account.student !== undefined) {
      const child = account.child === true;
      accessRows.push({ access_kind: "student", student_id: students[account.student], guardian_id: null,
        personal_access: true, academic_access: account.academic === true, financial_access: account.financial === true,
        child_account_authorized: child });
    }
    const dependentIds = account.dependents ?? (account.dependent !== undefined ? [account.dependent] : []);
    for (const index of dependentIds) {
      accessRows.push({ access_kind: account.kind === "payer" ? "payer" : "guardian", student_id: students[index], guardian_id: guardians[account.guardian],
        personal_access: false, academic_access: account.kind === "guardian" || account.kind === "studentGuardian", financial_access: account.kind === "payer",
        child_account_authorized: false, relationship_verified_by: actorId, relationship_verified_at: new Date().toISOString() });
    }
    if (account.guardian !== undefined && !dependentIds.length) {
      accessRows.push({ access_kind: "guardian", student_id: null, guardian_id: guardians[account.guardian],
        personal_access: false, academic_access: false, financial_access: false, child_account_authorized: false });
    }
    for (let index = 0; index < accessRows.length; index++) {
      const access = accessRows[index];
      const accessId = deterministicId(demoSeedName, "portal-access", organizationId, account.key, index);
      const portalFlags = { ...access };
      delete portalFlags.relationship_verified_by;
      delete portalFlags.relationship_verified_at;
      await ensureOwned(client, organizationId, "portal_access", { organization_id: organizationId, id: accessId }, {
        organization_id: organizationId, id: accessId, user_id: userId, ...portalFlags,
        verified_by: actorId, verified_at: access.relationship_verified_at ?? new Date().toISOString(),
        created_by: actorId, updated_by: actorId,
      });
    }
    const invitationId = deterministicId(demoSeedName, "portal-invitation", organizationId, account.key);
    const tokenDigest = createHash("sha256").update(demoSeedName + ":" + account.key + ":local-activation").digest("hex");
    const invitationLookup = { organization_id: organizationId, id: invitationId };
    const { row: invitation } = await ensureOwned(client, organizationId, "portal_invitations", invitationLookup, {
      organization_id: organizationId, id: invitationId, purpose: "activation", recipient_name: account.name,
      recipient_email: email, recipient_username: username, target_user_id: null, token_digest: tokenDigest,
      created_by: actorId, identity_verified_by: actorId, identity_verified_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
    for (let index = 0; index < accessRows.length; index++) {
      const access = accessRows[index];
      const accessId = deterministicId(demoSeedName, "portal-invitation-access", organizationId, account.key, index);
      await ensureOwned(client, organizationId, "portal_invitation_access", { organization_id: organizationId, invitation_id: invitationId, id: accessId }, {
        organization_id: organizationId, invitation_id: invitationId, id: accessId,
        access_kind: access.access_kind, student_id: access.student_id, guardian_id: access.guardian_id,
        personal_access: access.personal_access, academic_access: access.academic_access,
        financial_access: access.financial_access, child_account_authorized: access.child_account_authorized,
        relationship_verified_by: access.relationship_verified_by ?? null,
        relationship_verified_at: access.relationship_verified_at ?? null,
      });
    }
    if (!invitation.consumed_at) {
      const tokenHash = randomBytes(32).toString("hex");
      const csrfHash = randomBytes(32).toString("hex");
      const sessionId = deterministicId(demoSeedName, "portal-session", organizationId, account.key);
      const { rows: [activation] } = await client.query(
        `SELECT * FROM platform.activate_portal_invitation($1,$2,$3,$4,$5,$6,$7,$8)`,
        [organizationId, tokenDigest, userId, user.password_hash, null, sessionId, tokenHash, csrfHash]);
      if (!activation || activation.result_user_id !== userId) throw new Error("Ativação do portal falhou para " + account.key + ".");
      await client.query("DELETE FROM platform.sessions WHERE id=$1 AND user_id=$2 AND organization_id=$3 AND audience='martial_portal'", [sessionId, userId, organizationId]);
    }
    await registerExisting(client, organizationId, "portal_invitations", invitationLookup);
    for (let index = 0; index < accessRows.length; index++) {
      const accessId = deterministicId(demoSeedName, "portal-invitation-access", organizationId, account.key, index);
      await registerExisting(client, organizationId, "portal_invitation_access", { organization_id: organizationId, invitation_id: invitationId, id: accessId });
      const accessIdForPortal = deterministicId(demoSeedName, "portal-access", organizationId, account.key, index);
      await registerExisting(client, organizationId, "portal_access", { organization_id: organizationId, id: accessIdForPortal });
    }
    const eventRows = await client.query("SELECT id FROM platform.portal_access_events WHERE organization_id=$1 AND invitation_id=$2 ORDER BY id", [organizationId, invitationId]);
    for (const event of eventRows.rows) await registerExisting(client, organizationId, "portal_access_events", { id: event.id });
  }
}
