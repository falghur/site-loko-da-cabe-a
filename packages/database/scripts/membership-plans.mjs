export const initialMembershipPlans = [
  {
    key: "goal15b21a:szt:1",
    name: "Shen Zhen Tao — 1 aula por semana",
    description: "Preço provisório. Confirmar antes de ativar.",
    priceCents: 15_000,
    audience: "adult",
    active: false,
    available: false,
    allowances: [["Shen Zhen Tao", 1]],
  },
  {
    key: "goal15b21a:szt:2",
    name: "Shen Zhen Tao — 2 aulas por semana",
    description: "",
    priceCents: 18_500,
    audience: "adult",
    active: true,
    available: true,
    allowances: [["Shen Zhen Tao", 2]],
  },
  {
    key: "goal15b21a:szt:3",
    name: "Shen Zhen Tao — 3 aulas por semana",
    description: "",
    priceCents: 20_500,
    audience: "adult",
    active: true,
    available: true,
    allowances: [["Shen Zhen Tao", 3]],
  },
  {
    key: "goal15b21a:kmb:1",
    name: "Krav Maga Bukan — 1 aula por semana",
    description: "Preço provisório. Confirmar antes de ativar.",
    priceCents: 15_000,
    audience: "adult",
    active: false,
    available: false,
    allowances: [["Krav Maga Bukan", 1]],
  },
  {
    key: "goal15b21a:kmb:2",
    name: "Krav Maga Bukan — 2 aulas por semana",
    description: "",
    priceCents: 18_500,
    audience: "adult",
    active: true,
    available: true,
    allowances: [["Krav Maga Bukan", 2]],
  },
  {
    key: "goal15b21a:kmb:3",
    name: "Krav Maga Bukan — 3 aulas por semana",
    description: "",
    priceCents: 20_500,
    audience: "adult",
    active: true,
    available: true,
    allowances: [["Krav Maga Bukan", 3]],
  },
  {
    key: "goal15b21a:combined:3+3",
    name: "Combinado — 3 Shen Zhen Tao + 3 Krav Maga Bukan por semana",
    description: "",
    priceCents: 24_000,
    audience: "adult",
    active: true,
    available: true,
    allowances: [["Shen Zhen Tao", 3], ["Krav Maga Bukan", 3]],
  },
];

export async function provisionMembershipPlans(client, organizationId, actorId) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1014))", [organizationId]);
  const { rows: modalities } = await client.query(
    `SELECT d.id, d.name
       FROM platform.fixed_modalities f
       JOIN platform.disciplines d ON d.organization_id=f.organization_id AND d.id=f.discipline_id
      WHERE f.organization_id=$1`,
    [organizationId],
  );
  const idsByName = new Map(modalities.map(({ id, name }) => [name, id]));
  for (const requiredName of ["Shen Zhen Tao", "Krav Maga Bukan"]) {
    if (!idsByName.has(requiredName)) {
      throw new Error(`A modalidade oficial ${requiredName} não está configurada para a escola.`);
    }
  }

  const { rows: [school] } = await client.query(
    "SELECT 1 FROM platform.school_settings WHERE organization_id=$1",
    [organizationId],
  );
  if (!school) throw new Error("A organização não possui configuração escolar.");

  const provisioned = [];
  for (const plan of initialMembershipPlans) {
    const { rows: [existing] } = await client.query(
      "SELECT id FROM platform.financial_plans WHERE organization_id=$1 AND provision_key=$2 FOR UPDATE",
      [organizationId, plan.key],
    );
    if (existing) {
      provisioned.push({ key: plan.key, id: existing.id, action: "preserved" });
      continue;
    }
    const { rows: [nameCollision] } = await client.query(
      "SELECT id FROM platform.financial_plans WHERE organization_id=$1 AND name=$2 LIMIT 1",
      [organizationId, plan.name],
    );
    if (nameCollision) {
      throw new Error(`Já existe um plano com o nome ${plan.name}; revise-o antes de provisionar.`);
    }

    const { rows: [created] } = await client.query(
      `INSERT INTO platform.financial_plans
         (organization_id,name,description,price_cents,interval_months,active,target_audience,available_for_enrollment,provision_key)
       VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8) RETURNING id`,
      [organizationId, plan.name, plan.description, plan.priceCents, plan.active, plan.audience, plan.available, plan.key],
    );
    for (const [name, weeklyLessons] of plan.allowances) {
      await client.query(
        `INSERT INTO platform.financial_plan_disciplines
           (organization_id,plan_id,discipline_id,weekly_lessons)
         VALUES ($1,$2,$3,$4)`,
        [organizationId, created.id, idsByName.get(name), weeklyLessons],
      );
    }
    await client.query(
      `INSERT INTO platform.finance_events
         (organization_id,actor_id,resource_type,resource_id,event_type)
       VALUES ($1,$2,'plan',$3,'provisioned')`,
      [organizationId, actorId, created.id],
    );
    provisioned.push({ key: plan.key, id: created.id, action: "created" });
  }
  return provisioned;
}
