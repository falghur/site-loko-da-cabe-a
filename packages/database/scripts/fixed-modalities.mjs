export const officialModalities = [
  { slug: "krav-maga-bukan", name: "Krav Maga Bukan", displayOrder: 10 },
  { slug: "shen-zhen-tao", name: "Shen Zhen Tao", displayOrder: 20 },
];

export async function provisionFixedModalities(client, organizationId) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1501))", [organizationId]);

  const existingFixed = await client.query(
    `SELECT f.discipline_id, f.slug, f.name, d.slug AS current_slug, d.name AS current_name
       FROM platform.fixed_modalities f
       JOIN platform.disciplines d ON d.organization_id=f.organization_id AND d.id=f.discipline_id
      WHERE f.organization_id = $1
      ORDER BY f.slug`,
    [organizationId],
  );
  if (existingFixed.rows.some((row) => !officialModalities.some((item) => item.slug === row.slug && item.name === row.name))) {
    throw new Error("A organização já possui um conjunto fixo diferente; nenhum registro foi alterado.");
  }

  const result = [];
  for (const modality of officialModalities) {
    const matches = await client.query(
      `SELECT id, slug, name, active, published, revision
         FROM platform.disciplines
        WHERE organization_id = $1 AND (slug = $2 OR name = $3)
        ORDER BY id FOR UPDATE`,
      [organizationId, modality.slug, modality.name],
    );
    if (matches.rowCount > 1) throw new Error(`Há mais de um registro compatível com ${modality.name}; revisão manual necessária.`);
    let row = matches.rows[0];
    if (row && row.name !== modality.name) {
      throw new Error(`O slug ${modality.slug} já pertence a outro nome; nenhum registro foi alterado.`);
    }
    if (row && row.slug !== modality.slug) {
      await client.query(
        `UPDATE platform.disciplines
            SET slug = $3, active = true, published = true, revision = revision + 1, updated_at = now()
          WHERE organization_id = $1 AND id = $2`,
        [organizationId, row.id, modality.slug],
      );
      row = { ...row, slug: modality.slug, active: true, published: true, revision: Number(row.revision) + 1 };
    } else if (!row) {
      const inserted = await client.query(
        `INSERT INTO platform.disciplines
           (organization_id, slug, name, display_order, active, published)
         VALUES ($1, $2, $3, $4, true, true)
         RETURNING id, slug, name, active, published, revision`,
        [organizationId, modality.slug, modality.name, modality.displayOrder],
      );
      row = inserted.rows[0];
    } else if (!row.active || !row.published) {
      await client.query(
        `UPDATE platform.disciplines
            SET active = true, published = true, revision = revision + 1, updated_at = now()
          WHERE organization_id = $1 AND id = $2`,
        [organizationId, row.id],
      );
      row = { ...row, active: true, published: true, revision: Number(row.revision) + 1 };
    }
    result.push(row);
  }

  const officialIds = result.map(({ id }) => id);
  await client.query(
    `UPDATE platform.disciplines
        SET active = false, published = false, revision = revision + 1, updated_at = now()
      WHERE organization_id = $1 AND NOT (id = ANY($2::uuid[])) AND (active OR published)`,
    [organizationId, officialIds],
  );

  for (const [index, modality] of officialModalities.entries()) {
    const fixed = existingFixed.rows.find((row) => row.slug === modality.slug);
    if (fixed) {
      if (fixed.discipline_id !== officialIds[index] || fixed.current_slug !== modality.slug || fixed.current_name !== modality.name) {
        throw new Error("O vínculo entre modalidades fixas e cadastro está inconsistente; nenhum vínculo foi substituído.");
      }
      continue;
    }
    await client.query(
      `INSERT INTO platform.fixed_modalities (organization_id, discipline_id, slug, name)
       VALUES ($1, $2, $3, $4)`,
      [organizationId, officialIds[index], modality.slug, modality.name],
    );
  }

  const final = await client.query(
    `SELECT d.id, d.slug, d.name, d.active, d.published, d.revision
       FROM platform.fixed_modalities f
       JOIN platform.disciplines d ON d.organization_id=f.organization_id AND d.id=f.discipline_id
      WHERE f.organization_id = $1 ORDER BY f.slug`,
    [organizationId],
  );
  if (final.rowCount !== 2 || officialModalities.some((modality) => !final.rows.some((row) => row.slug === modality.slug && row.name === modality.name && row.active && row.published))) {
    throw new Error("O conjunto final não contém exatamente as duas modalidades oficiais ativas e publicadas.");
  }
  return final.rows;
}
