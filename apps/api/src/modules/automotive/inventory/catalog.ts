import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import type { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import { normalizedName, type brandInput, type catalogList, type featureInput, type modelInput } from "./contracts.js";
import { conditions, databaseError, missing, pageResult, searchValue } from "./sql.js";

export type Kind = "brands" | "models" | "features";
type Input = z.infer<typeof brandInput> | z.infer<typeof modelInput> | z.infer<typeof featureInput>;
const tables = {
  brands: sql`platform.vehicle_brands`, models: sql`platform.vehicle_models`, features: sql`platform.vehicle_features`,
};
const categories = sql`coalesce((SELECT jsonb_agg(mc.category_key ORDER BY mc.category_key)
  FROM platform.vehicle_model_categories mc WHERE mc.organization_id=c.organization_id AND mc.model_id=c.id), '[]'::jsonb)`;

@Injectable()
export class InventoryCatalog {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get db() { return this.database.connections.automotive.db; }

  async categories() {
    try {
      const { rows } = await this.db.execute(sql`SELECT key, label, requires_body AS "requiresBody",
        requires_displacement AS "requiresDisplacement" FROM platform.vehicle_categories ORDER BY label, key`);
      return rows;
    } catch (error) { databaseError(error); }
  }

  async list(org: string, kind: Kind, query: z.infer<typeof catalogList>) {
    try {
      const parts = [sql`c.organization_id=${org}`];
      if (kind === "models" && query.brandId) parts.push(sql`c.brand_id=${query.brandId}`);
      if (query.active !== undefined) parts.push(sql`c.active=${query.active}`);
      if (query.search) parts.push(sql`c.normalized_name LIKE ${searchValue(normalizedName(query.search))}`);
      if (query.category) {
        const compatible = sql`SELECT 1 FROM platform.vehicle_model_categories mc
          WHERE mc.organization_id=c.organization_id AND mc.category_key=${query.category}`;
        if (kind === "models") parts.push(sql`EXISTS (${compatible} AND mc.model_id=c.id)`);
        if (kind === "brands") parts.push(sql`EXISTS (${compatible} AND EXISTS (SELECT 1 FROM platform.vehicle_models m
          WHERE m.organization_id=c.organization_id AND m.id=mc.model_id AND m.brand_id=c.id AND m.active))`);
        if (kind === "features") parts.push(sql`(c.category_key IS NULL OR c.category_key=${query.category})`);
      }
      const { rows } = await this.db.execute(sql`
        SELECT ${this.projection(kind)} FROM ${tables[kind]} c ${conditions(parts)}
        ORDER BY c.normalized_name, c.id LIMIT ${query.pageSize + 1} OFFSET ${(query.page - 1) * query.pageSize}
      `);
      return pageResult(rows, query.page, query.pageSize);
    } catch (error) { databaseError(error); }
  }

  async save(org: string, kind: Kind, input: Input, id?: string) {
    try {
      return await this.db.transaction(async (tx) => {
        const name = input.name.replace(/\s+/g, " ");
        const normalized = normalizedName(name);
        const brandId = "brandId" in input ? input.brandId : null;
        const category = "category" in input ? input.category ?? null : null;
        if (brandId) {
          const { rows } = await tx.execute(sql`SELECT 1 FROM platform.vehicle_brands
            WHERE organization_id=${org} AND id=${brandId} AND active FOR SHARE`);
          if (!rows.length) throw new BadRequestException("Marca indisponível.");
        }
        if (id && kind === "features" && category) {
          const { rows } = await tx.execute(sql`SELECT 1 FROM platform.vehicle_features
            WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
          if (!rows.length) throw missing();
          const { rows: incompatible } = await tx.execute(sql`SELECT 1 FROM platform.vehicle_feature_links l
            JOIN platform.vehicles v ON v.organization_id=l.organization_id AND v.id=l.vehicle_id
            WHERE l.organization_id=${org} AND l.feature_id=${id} AND v.category_key IS DISTINCT FROM ${category} LIMIT 1`);
          if (incompatible.length) throw new ConflictException("Equipamento usado em outra categoria.");
        }

        const extraColumn = kind === "models" ? sql`, brand_id` : kind === "features" ? sql`, category_key` : sql``;
        const extraValue = kind === "models" ? sql`, ${brandId}` : kind === "features" ? sql`, ${category}` : sql``;
        const extraEdit = kind === "models" ? sql`, brand_id=${brandId}` : kind === "features" ? sql`, category_key=${category}` : sql``;
        const { rows: [row] } = await tx.execute<{ id: string }>(id ? sql`
          UPDATE ${tables[kind]} SET name=${name}, normalized_name=${normalized}, active=coalesce(${input.active ?? null}, active)
            ${extraEdit} WHERE organization_id=${org} AND id=${id} RETURNING id
        ` : sql`
          INSERT INTO ${tables[kind]} (organization_id, name, normalized_name, active ${extraColumn})
            VALUES (${org}, ${name}, ${normalized}, ${input.active ?? true} ${extraValue}) RETURNING id
        `);
        if (!row) throw missing();
        if ("categories" in input) {
          const keys = [...new Set(input.categories)];
          for (const key of keys) {
            const { rows } = await tx.execute(sql`SELECT 1 FROM platform.vehicle_categories WHERE key=${key}`);
            if (!rows.length) throw new BadRequestException("Categoria inválida.");
            await tx.execute(sql`INSERT INTO platform.vehicle_model_categories (organization_id, model_id, category_key)
              VALUES (${org}, ${row.id}, ${key}) ON CONFLICT DO NOTHING`);
          }
          await tx.execute(sql`DELETE FROM platform.vehicle_model_categories
            WHERE organization_id=${org} AND model_id=${row.id}
              AND category_key NOT IN (${sql.join(keys.map((key) => sql`${key}`), sql`, `)})`);
        }
        const { rows: [result] } = await tx.execute(sql`SELECT ${this.projection(kind)} FROM ${tables[kind]} c
          WHERE c.organization_id=${org} AND c.id=${row.id}`);
        return result;
      });
    } catch (error) { databaseError(error); }
  }

  async deactivate(org: string, kind: Kind, id: string) {
    try {
      const { rows: [row] } = await this.db.execute(sql`UPDATE ${tables[kind]} c SET active=false
        WHERE c.organization_id=${org} AND c.id=${id} RETURNING ${this.projection(kind)}`);
      if (!row) throw missing();
      return row;
    } catch (error) { databaseError(error); }
  }

  async starter(org: string) {
    try {
      return await this.db.transaction(async (tx) => {
        let modelsCreated = 0;
        for (const entry of [
          { brand: "Toyota", model: "Corolla", category: "car" },
          { brand: "Honda", model: "CG 160", category: "motorcycle" },
        ]) {
          const brandKey = normalizedName(entry.brand);
          await tx.execute(sql`INSERT INTO platform.vehicle_brands (organization_id, name, normalized_name)
            VALUES (${org}, ${entry.brand}, ${brandKey}) ON CONFLICT DO NOTHING`);
          const { rows: [brand] } = await tx.execute<{ id: string }>(sql`SELECT id FROM platform.vehicle_brands
            WHERE organization_id=${org} AND normalized_name=${brandKey} AND active FOR SHARE`);
          if (!brand) continue;
          const { rows: [model] } = await tx.execute<{ id: string }>(sql`
            INSERT INTO platform.vehicle_models (organization_id, brand_id, name, normalized_name)
            VALUES (${org}, ${brand.id}, ${entry.model}, ${normalizedName(entry.model)}) ON CONFLICT DO NOTHING RETURNING id
          `);
          if (!model) continue;
          await tx.execute(sql`INSERT INTO platform.vehicle_model_categories (organization_id, model_id, category_key)
            VALUES (${org}, ${model.id}, ${entry.category})`);
          modelsCreated++;
        }
        return { modelsCreated };
      });
    } catch (error) { databaseError(error); }
  }

  private projection(kind: Kind) {
    return sql`c.id, c.name, c.active
      ${kind === "models" ? sql`, c.brand_id AS "brandId", (SELECT b.name FROM platform.vehicle_brands b
        WHERE b.organization_id=c.organization_id AND b.id=c.brand_id) AS brand, ${categories} AS categories` : sql``}
      ${kind === "features" ? sql`, c.category_key AS category` : sql``}`;
  }
}
