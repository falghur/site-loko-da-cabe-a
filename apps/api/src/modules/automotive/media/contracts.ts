import { z } from "zod";
import { uuid } from "../inventory/contracts.js";

export const variantName = z.enum(["main", "medium", "thumb"]);

export const uploadQuery = z.strictObject({
  revision: z.string().regex(/^[1-9][0-9]{0,9}$/).transform(Number).pipe(z.number().max(2_147_483_646)),
  alt: z.string().trim().min(1).max(240).optional(),
});

const revision = z.number().int().positive().max(2_147_483_646);
export const galleryChange = z.discriminatedUnion("operation", [
  z.strictObject({ revision, operation: z.literal("reorder"), ids: z.array(uuid).max(20) }),
  z.strictObject({ revision, operation: z.literal("alt"), photo: uuid, alt: z.string().trim().min(1).max(240) }),
  z.strictObject({ revision, operation: z.literal("cover"), photo: uuid }),
  z.strictObject({ revision, operation: z.literal("remove"), photo: uuid, replacement: uuid.optional() }),
]);

