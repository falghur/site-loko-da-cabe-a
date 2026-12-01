import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { sql } from '@platform/database';
import { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import { uuid } from '../content/contracts.js';

const cents = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const categoryInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
});
export const sellableInput = z.strictObject({
  sku: z.string().trim().min(1).max(80),
  attributes: z.record(z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/), z.string().trim().min(1).max(80)),
  priceCents: cents.nullable().default(null),
  minimum: z.number().int().min(0).max(1000000).default(0),
});
export const sellableUpdate = sellableInput.omit({ attributes: true }).extend({
  active: z.boolean(),
  revision: z.number().int().positive(),
});
const productFields = z.strictObject({
  categoryId: uuid,
  disciplineIds: z.array(uuid).max(30).refine(ids => new Set(ids).size === ids.length, 'Modalidades duplicadas.').default([]),
  name: z.string().trim().min(1).max(160),
  slug: z.string().max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  summary: z.string().trim().max(500).default(''),
  description: z.string().trim().max(10000).default(''),
  priceCents: cents,
  featured: z.boolean().default(false),
  publicOrderable: z.boolean().default(false),
});
export const categoryUpdate = categoryInput.extend({
  active: z.boolean(),
  revision: z.number().int().positive(),
});
export const productUpdate = productFields.omit({ slug: true }).extend({
  active: z.boolean(),
  revision: z.number().int().positive(),
});
export const productInput = productFields.extend({
  sellables: z.array(sellableInput).min(1).max(100),
}).superRefine(({ sellables }, context) => {
  const attributes = Object.keys(sellables[0]?.attributes ?? {}).sort().join(',');
  if ((!attributes && sellables.length > 1) || sellables.some(item => Object.keys(item.attributes).sort().join(',') !== attributes)) {
    context.addIssue({ code: 'custom', path: ['sellables'], message: 'Informe os mesmos atributos em cada variação.' });
  }
});

export const catalogQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  search: z.string().trim().max(160).default(''),
});
export const productVisibility = z.strictObject({
  active: z.boolean(),
  published: z.boolean(),
  revision: z.number().int().positive(),
});

@Injectable()
export class StoreCatalog {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async publicProducts(organizationId: string, search: string, page: number, category?: string, slug?: string, discipline?: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT p.id, p.name, p.slug, p.summary, p.description, p.price_cents AS "priceCents",
        p.featured, p.public_orderable AS "publicOrderable", c.name AS category, c.id AS "categoryId",
        coalesce(product_disciplines.items, '[]'::jsonb) AS disciplines,
        coalesce(variations.items, '[]'::jsonb) AS variations,
        coalesce((
          SELECT jsonb_agg(jsonb_build_object('id', photo.id, 'alt', photo.alt, 'width', photo.width,
            'height', photo.height, 'sellableId', photo.sellable_id) ORDER BY photo.cover DESC,
              photo.display_order, photo.id)
          FROM (
            SELECT m.id, m.alt, m.sellable_id, v.width, v.height, m.cover, m.display_order
            FROM platform.store_media m
            JOIN platform.store_media_variants v ON v.organization_id = m.organization_id
              AND v.media_id = m.id AND v.variant = 'medium'
            WHERE m.organization_id = p.organization_id AND m.product_id = p.id AND m.removed_at IS NULL
              AND (m.sellable_id IS NULL OR (${slug ?? null}::text IS NOT NULL AND EXISTS (
                SELECT 1 FROM platform.store_sellables s WHERE s.organization_id = m.organization_id
                  AND s.id = m.sellable_id AND s.active
              )))
            ORDER BY m.cover DESC, m.display_order, m.id
            LIMIT CASE WHEN ${slug ?? null}::text IS NULL THEN 1 ELSE 30 END
          ) photo
        ), '[]'::jsonb) AS photos
      FROM platform.store_products p
      JOIN platform.store_categories c ON c.organization_id = p.organization_id AND c.id = p.category_id AND c.active
      JOIN platform.store_settings settings ON settings.organization_id = p.organization_id AND settings.public_enabled
      JOIN platform.school_settings school ON school.organization_id = p.organization_id AND school.published
      CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
          'id', s.id, 'attributes', s.attributes, 'priceCents', coalesce(s.price_cents, p.price_cents),
          'status', CASE WHEN s.physical = s.reserved THEN 'out'
            WHEN s.physical - s.reserved <= s.minimum THEN 'low' ELSE 'available' END
        ) ORDER BY s.id) AS items
        FROM platform.store_sellables s
        WHERE s.organization_id = p.organization_id AND s.product_id = p.id AND s.active
      ) variations
      CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) ORDER BY d.display_order, d.name) AS items
        FROM platform.store_product_disciplines link
        JOIN platform.disciplines d ON d.organization_id=link.organization_id AND d.id=link.discipline_id
        WHERE link.organization_id=p.organization_id AND link.product_id=p.id AND d.active AND d.published
          AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=p.organization_id)
            OR EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=link.organization_id AND f.discipline_id=link.discipline_id))
      ) product_disciplines
      WHERE p.organization_id = ${organizationId} AND p.active AND p.published
        AND strpos(lower(p.name), lower(${search})) > 0
        AND (${category ?? null}::uuid IS NULL OR p.category_id = ${category ?? null}::uuid)
        AND (${discipline ?? null}::uuid IS NULL OR EXISTS (
          SELECT 1 FROM platform.store_product_disciplines link
          WHERE link.organization_id=p.organization_id AND link.product_id=p.id AND link.discipline_id=${discipline ?? null}::uuid
            AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=p.organization_id)
              OR EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=link.organization_id AND f.discipline_id=link.discipline_id))
        ))
        AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=p.organization_id)
          OR NOT EXISTS (SELECT 1 FROM platform.store_product_disciplines link WHERE link.organization_id=p.organization_id AND link.product_id=p.id)
          OR EXISTS (SELECT 1 FROM platform.store_product_disciplines link JOIN platform.fixed_modalities f
            ON f.organization_id=link.organization_id AND f.discipline_id=link.discipline_id
            WHERE link.organization_id=p.organization_id AND link.product_id=p.id))
        AND (${slug ?? null}::text IS NULL OR p.slug = ${slug ?? null})
      ORDER BY p.featured DESC, p.name, p.id LIMIT 21 OFFSET ${(page - 1) * 20}
    `);
    return { items: rows.slice(0, 20), page, hasNext: rows.length > 20 };
  }

  async publicCategories(organizationId: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT c.id, c.name FROM platform.store_categories c
      JOIN platform.store_settings st ON st.organization_id = c.organization_id AND st.public_enabled
      JOIN platform.school_settings sc ON sc.organization_id = c.organization_id AND sc.published
      WHERE c.organization_id = ${organizationId} AND c.active AND EXISTS (
        SELECT 1 FROM platform.store_products p WHERE p.organization_id = c.organization_id
          AND p.category_id = c.id AND p.active AND p.published
          AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=p.organization_id)
            OR NOT EXISTS (SELECT 1 FROM platform.store_product_disciplines link WHERE link.organization_id=p.organization_id AND link.product_id=p.id)
            OR EXISTS (SELECT 1 FROM platform.store_product_disciplines link JOIN platform.fixed_modalities f
              ON f.organization_id=link.organization_id AND f.discipline_id=link.discipline_id
              WHERE link.organization_id=p.organization_id AND link.product_id=p.id))
      )
      ORDER BY c.name, c.id
    `);
    return rows;
  }

  async disciplines(organizationId: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT id, name FROM platform.disciplines
      WHERE organization_id=${organizationId} AND active ORDER BY display_order, name, id
    `);
    return rows;
  }

  async publicDisciplines(organizationId: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT d.id, d.name FROM platform.disciplines d
      JOIN platform.store_product_disciplines link ON link.organization_id=d.organization_id AND link.discipline_id=d.id
      JOIN platform.store_products p ON p.organization_id=link.organization_id AND p.id=link.product_id
      JOIN platform.store_settings st ON st.organization_id=d.organization_id AND st.public_enabled
      JOIN platform.school_settings sc ON sc.organization_id=d.organization_id AND sc.published
      WHERE d.organization_id=${organizationId} AND d.active AND d.published AND p.active AND p.published
      GROUP BY d.id, d.name, d.display_order ORDER BY d.display_order, d.name, d.id
    `);
    return rows;
  }

  async settings(organizationId: string) {
    const { rows: [settings] } = await this.database.connections.martialArts.db.execute(sql`
      SELECT public_enabled AS enabled, revision FROM platform.store_settings
      WHERE organization_id = ${organizationId}
    `);
    return settings ?? { enabled: false, revision: 0 };
  }

  async publicSettings(organizationId: string, enabled: boolean, revision: number) {
    const { rows: [settings] } = await this.database.connections.martialArts.db.execute(sql`
      INSERT INTO platform.store_settings (organization_id, public_enabled)
      SELECT ${organizationId}::uuid, ${enabled}
      WHERE ${revision} = 0 OR EXISTS (
        SELECT 1 FROM platform.store_settings WHERE organization_id = ${organizationId}
      )
      ON CONFLICT (organization_id) DO UPDATE SET public_enabled = excluded.public_enabled,
        revision = platform.store_settings.revision + 1
      WHERE platform.store_settings.revision = ${revision}
      RETURNING public_enabled AS enabled, revision
    `);
    if (!settings) throw new ConflictException('Configuração alterada. Atualize e tente novamente.');
    return settings;
  }

  async updateCost(organizationId: string, productId: string, sellableId: string | null, cost: number | null, revision: number) {
    const db = this.database.connections.martialArts.db;
    const query = sellableId ? sql`
      UPDATE platform.store_sellables SET cost_cents = ${cost}, revision = revision + 1
      WHERE organization_id = ${organizationId} AND product_id = ${productId}
        AND id = ${sellableId} AND revision = ${revision}
      RETURNING revision
    ` : sql`
      UPDATE platform.store_products SET cost_cents = ${cost}, revision = revision + 1, updated_at = now()
      WHERE organization_id = ${organizationId} AND id = ${productId} AND revision = ${revision}
      RETURNING revision
    `;
    const { rows: [updated] } = await db.execute(query);
    if (!updated) throw new ConflictException('Item indisponível ou alterado. Atualize e tente novamente.');
    return updated;
  }

  async costs(organizationId: string, productId: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT NULL::uuid AS "sellableId", cost_cents AS "costCents", revision
      FROM platform.store_products WHERE organization_id = ${organizationId} AND id = ${productId}
      UNION ALL
      SELECT id, cost_cents, revision FROM platform.store_sellables
      WHERE organization_id = ${organizationId} AND product_id = ${productId}
    `);
    return rows;
  }

  async categories(organizationId: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT id, name, active, revision FROM platform.store_categories
      WHERE organization_id = ${organizationId} ORDER BY name, id
    `);
    return rows;
  }

  async products(organizationId: string, { search, page }: z.infer<typeof catalogQuery>) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT p.id, p.name, p.slug, p.active, p.published, p.featured, p.summary, p.description,
        p.price_cents AS "priceCents", p.category_id AS "categoryId", p.public_orderable AS "publicOrderable", p.revision,
        EXISTS (SELECT 1 FROM platform.store_categories c WHERE c.organization_id=p.organization_id
          AND c.id=p.category_id AND c.active) AS "categoryAvailable",
        (SELECT count(*)::int FROM platform.store_sellables s WHERE s.organization_id=p.organization_id
          AND s.product_id=p.id AND s.active) AS "activeSellables",
        coalesce(product_disciplines.items, '[]'::jsonb) AS "disciplineIds"
      FROM platform.store_products p
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(link.discipline_id ORDER BY d.display_order, d.name) AS items
        FROM platform.store_product_disciplines link
        JOIN platform.disciplines d ON d.organization_id=link.organization_id AND d.id=link.discipline_id
        WHERE link.organization_id=p.organization_id AND link.product_id=p.id
      ) product_disciplines ON true
      WHERE p.organization_id = ${organizationId}
        AND (strpos(lower(p.name), lower(${search})) > 0 OR EXISTS (
          SELECT 1 FROM platform.store_sellables s WHERE s.organization_id = p.organization_id
            AND s.product_id = p.id AND strpos(lower(s.sku), lower(${search})) > 0
        ))
      ORDER BY p.name, p.id LIMIT 21 OFFSET ${(page - 1) * 20}
    `);
    return { items: rows.slice(0, 20), page, hasNext: rows.length > 20 };
  }

  async visibility(organizationId: string, productId: string, input: z.infer<typeof productVisibility>) {
    if (input.active && input.published) {
      const { rows: [checks] } = await this.database.connections.martialArts.db.execute(sql`
        SELECT EXISTS (SELECT 1 FROM platform.store_categories c WHERE c.organization_id=p.organization_id
          AND c.id=p.category_id AND c.active) AS category_available,
          EXISTS (SELECT 1 FROM platform.store_sellables s WHERE s.organization_id=p.organization_id
          AND s.product_id=p.id AND s.active) AS has_active_sellable
        FROM platform.store_products p WHERE p.organization_id=${organizationId} AND p.id=${productId}
      `);
      if (!checks) throw new ConflictException('Produto indisponível. Atualize a listagem.');
      if (!checks.category_available) throw new BadRequestException('Ative a categoria antes de publicar o produto.');
      if (!checks.has_active_sellable) throw new BadRequestException('Ative ao menos um SKU antes de publicar o produto.');
    }
    const { rows: [product] } = await this.database.connections.martialArts.db.execute(sql`
      UPDATE platform.store_products SET active = ${input.active}, published = ${input.published},
        revision = revision + 1, updated_at = now()
      WHERE organization_id = ${organizationId} AND id = ${productId} AND revision = ${input.revision}
      RETURNING id, active, published, revision
    `);
    if (!product) throw new ConflictException('Produto indisponível ou alterado. Atualize e tente novamente.');
    return product;
  }

  async sellables(organizationId: string, productId: string) {
    const { rows } = await this.database.connections.martialArts.db.execute(sql`
      SELECT id, sku, attributes, price_cents AS "priceCents", active, minimum, revision
      FROM platform.store_sellables WHERE organization_id = ${organizationId} AND product_id = ${productId}
      ORDER BY sku, id
    `);
    return rows;
  }

  async addSellable(organizationId: string, productId: string, input: z.infer<typeof sellableInput>) {
    return this.database.connections.martialArts.db.transaction(async tx => {
      const { rows: [product] } = await tx.execute(sql`
        SELECT id FROM platform.store_products
        WHERE organization_id = ${organizationId} AND id = ${productId}
        FOR UPDATE
      `);
      if (!product) throw new ConflictException('Produto indisponível.');
      const { rows } = await tx.execute<{ attributes: Record<string, string> }>(sql`
        SELECT attributes FROM platform.store_sellables
        WHERE organization_id = ${organizationId} AND product_id = ${productId}
        LIMIT 101
      `);
      if (rows.length >= 100) throw new ConflictException('Este produto atingiu o limite de variações.');
      const keys = Object.keys(input.attributes).sort().join(',');
      if (!keys || rows.some(item => Object.keys(item.attributes).sort().join(',') !== keys)) {
        throw new ConflictException('Use os mesmos atributos das variações existentes.');
      }
      const { rows: [sellable] } = await tx.execute(sql`
        INSERT INTO platform.store_sellables (organization_id, product_id, sku, attributes, price_cents, minimum)
        VALUES (${organizationId}, ${productId}, ${input.sku},
          ${JSON.stringify(input.attributes)}::jsonb, ${input.priceCents}, ${input.minimum})
        ON CONFLICT DO NOTHING
        RETURNING id, sku, attributes, price_cents AS "priceCents", active, minimum, revision
      `);
      if (!sellable) throw new ConflictException('Já existe um item com este SKU ou combinação de atributos.');
      return sellable;
    });
  }

  async updateSellable(
    organizationId: string,
    productId: string,
    id: string,
    input: z.infer<typeof sellableUpdate>,
  ) {
    try {
      const { rows: [sellable] } = await this.database.connections.martialArts.db.execute(sql`
        UPDATE platform.store_sellables
        SET sku = ${input.sku}, price_cents = ${input.priceCents}, active = ${input.active},
          minimum = ${input.minimum}, revision = revision + 1
        WHERE organization_id = ${organizationId} AND product_id = ${productId} AND id = ${id}
          AND revision = ${input.revision}
        RETURNING id, sku, attributes, price_cents AS "priceCents", active, minimum, revision
      `);
      if (!sellable) throw new ConflictException('Item indisponível ou alterado. Atualize e tente novamente.');
      return sellable;
    } catch (error) {
      const cause: unknown = error instanceof Error ? error.cause : undefined;
      if (cause && typeof cause === 'object' && 'constraint' in cause && cause.constraint === 'store_sellable_sku') {
        throw new ConflictException('Já existe um item com este SKU.');
      }
      throw error;
    }
  }

  async updateCategory(organizationId: string, id: string, input: z.infer<typeof categoryUpdate>) {
    try {
      const { rows: [category] } = await this.database.connections.martialArts.db.execute(sql`
        UPDATE platform.store_categories
        SET name = ${input.name}, active = ${input.active}, revision = revision + 1
        WHERE organization_id = ${organizationId} AND id = ${id} AND revision = ${input.revision}
        RETURNING id, name, active, revision
      `);
      if (!category) throw new ConflictException('Categoria indisponível ou alterada. Atualize e tente novamente.');
      return category;
    } catch (error) {
      const cause: unknown = error instanceof Error ? error.cause : undefined;
      if (cause && typeof cause === 'object' && 'constraint' in cause && cause.constraint === 'store_category_name') {
        throw new ConflictException('Já existe uma categoria com este nome.');
      }
      throw error;
    }
  }

  async updateProduct(organizationId: string, id: string, input: z.infer<typeof productUpdate>) {
    return this.database.connections.martialArts.db.transaction(async tx => {
      const { rows: fixedModalities } = await tx.execute(sql`SELECT discipline_id AS id FROM platform.fixed_modalities WHERE organization_id=${organizationId}`);
      const officialIds = new Set(fixedModalities.map(row => String(row.id)));
      const { rows: existingLinks } = await tx.execute(sql`SELECT discipline_id AS id FROM platform.store_product_disciplines WHERE organization_id=${organizationId} AND product_id=${id}`);
      const existingIds = new Set(existingLinks.map(row => String(row.id)));
      const { rows: [category] } = await tx.execute(sql`
        SELECT id FROM platform.store_categories
        WHERE organization_id = ${organizationId} AND id = ${input.categoryId} AND active
        FOR SHARE
      `);
      if (!category) throw new ConflictException('Categoria indisponível.');
      if (input.disciplineIds.length) {
        const { rows } = await tx.execute(sql`
          SELECT id FROM platform.disciplines WHERE organization_id=${organizationId}
            AND id IN (${sql.join(input.disciplineIds.map(id => sql`${id}::uuid`), sql`, `)})
            AND (active OR (${fixedModalities.length > 0} AND ${existingIds.size ? sql`id IN (${sql.join([...existingIds].map(value => sql`${value}::uuid`), sql`, `)})` : sql`false`}))
          FOR SHARE
        `);
        if (rows.length !== new Set(input.disciplineIds).size) throw new ConflictException('Uma ou mais modalidades estão indisponíveis.');
        if (fixedModalities.length && input.disciplineIds.some(value => !officialIds.has(value) && !existingIds.has(value))) throw new ConflictException('Novos produtos devem usar somente modalidades oficiais; vínculos históricos foram mantidos.');
      }
      const { rows: [product] } = await tx.execute(sql`
        UPDATE platform.store_products
        SET category_id = ${input.categoryId}, name = ${input.name}, summary = ${input.summary},
          description = ${input.description}, price_cents = ${input.priceCents}, active = ${input.active},
          featured = ${input.featured}, public_orderable = ${input.publicOrderable},
          updated_at = now(), revision = revision + 1
        WHERE organization_id = ${organizationId} AND id = ${id} AND revision = ${input.revision}
        RETURNING id, slug, revision
      `);
      if (!product) throw new ConflictException('Produto indisponível ou alterado. Atualize e tente novamente.');
      if (fixedModalities.length) await tx.execute(sql`DELETE FROM platform.store_product_disciplines WHERE organization_id=${organizationId} AND product_id=${id} AND discipline_id IN (${sql.join([...officialIds].map(value => sql`${value}`), sql`, `)})`);
      else await tx.execute(sql`DELETE FROM platform.store_product_disciplines WHERE organization_id=${organizationId} AND product_id=${id}`);
      const selectedIds = input.disciplineIds.filter(value => !fixedModalities.length || officialIds.has(value));
      if (selectedIds.length) {
        const values = selectedIds.map(disciplineId => sql`(${organizationId}, ${id}, ${disciplineId})`);
        await tx.execute(sql`INSERT INTO platform.store_product_disciplines (organization_id, product_id, discipline_id) VALUES ${sql.join(values, sql`, `)}`);
      }
      return product;
    });
  }

  async createCategory(organizationId: string, input: z.infer<typeof categoryInput>) {
    const { rows: [category] } = await this.database.connections.martialArts.db.execute(sql`
      INSERT INTO platform.store_categories (organization_id, name)
      VALUES (${organizationId}, ${input.name})
      ON CONFLICT DO NOTHING
      RETURNING id, name, active, revision
    `);
    if (!category) throw new ConflictException('Já existe uma categoria com este nome.');
    return category;
  }

  async createProduct(organizationId: string, input: z.infer<typeof productInput>) {
    return this.database.connections.martialArts.db.transaction(async tx => {
      const { rows: fixedModalities } = await tx.execute(sql`SELECT discipline_id AS id FROM platform.fixed_modalities WHERE organization_id=${organizationId}`);
      const officialIds = new Set(fixedModalities.map(row => String(row.id)));
      const { rows: [category] } = await tx.execute(sql`
        SELECT id FROM platform.store_categories
        WHERE organization_id = ${organizationId} AND id = ${input.categoryId} AND active
        FOR SHARE
      `);
      if (!category) throw new ConflictException('Categoria indisponível.');
      if (input.disciplineIds.length) {
        const { rows } = await tx.execute(sql`
          SELECT id FROM platform.disciplines WHERE organization_id=${organizationId}
            AND id IN (${sql.join(input.disciplineIds.map(id => sql`${id}::uuid`), sql`, `)}) AND active
          FOR SHARE
        `);
        if (rows.length !== new Set(input.disciplineIds).size) throw new ConflictException('Uma ou mais modalidades estão indisponíveis.');
        if (fixedModalities.length && input.disciplineIds.some(value => !officialIds.has(value))) throw new ConflictException('Produtos novos devem usar somente modalidades oficiais.');
      }
      const { rows: [product] } = await tx.execute<{ id: string; revision: number }>(sql`
        INSERT INTO platform.store_products
          (organization_id, category_id, name, slug, summary, description, price_cents, featured, public_orderable)
        VALUES (${organizationId}, ${input.categoryId}, ${input.name}, ${input.slug}, ${input.summary},
          ${input.description}, ${input.priceCents}, ${input.featured}, ${input.publicOrderable})
        ON CONFLICT (organization_id, slug) DO NOTHING
        RETURNING id, revision
      `);
      if (!product) throw new ConflictException('Já existe um produto com este endereço.');
      if (input.disciplineIds.length) {
        const values = input.disciplineIds.map(disciplineId => sql`(${organizationId}, ${product.id}, ${disciplineId})`);
        await tx.execute(sql`INSERT INTO platform.store_product_disciplines (organization_id, product_id, discipline_id) VALUES ${sql.join(values, sql`, `)}`);
      }
      const values = input.sellables.map(item => sql`
        (${organizationId}, ${product.id}, ${item.sku}, ${JSON.stringify(item.attributes)}::jsonb,
          ${item.priceCents}::bigint, ${item.minimum})
      `);
      const { rows: sellables } = await tx.execute(sql`
        INSERT INTO platform.store_sellables (organization_id, product_id, sku, attributes, price_cents, minimum)
        VALUES ${sql.join(values, sql`, `)}
        ON CONFLICT DO NOTHING
        RETURNING id, sku, attributes, revision
      `);
      if (sellables.length !== input.sellables.length) throw new ConflictException('Há um SKU ou uma combinação de variação duplicada.');
      return { ...product, sellables };
    });
  }
}
