import { z } from "zod";
export const uuid = z.string().uuid(),
  title = z.string().trim().min(1).max(120),
  notes = z.string().trim().max(4000);
const entry = z.object({
  id: uuid,
  title,
  notes,
  required: z.boolean(),
  technical: z.boolean(),
  kind: z.enum(["text", "material", "routine"]),
  ref: uuid.nullable(),
});
export const input = z.object({
  disciplineId: uuid,
  levelId: uuid,
  audience: z.enum(["adult", "child", "all"]),
  classes: z.array(uuid).max(100),
  document: z.object({
    title,
    description: notes,
    notes,
    modules: z.array(z.object({ title, notes, items: z.array(entry).max(80) })).max(40),
  }),
});
export const command = z.object({
  action: z.enum(["save", "copy", "version", "publish", "withdraw", "archive"]),
  id: uuid.optional(),
  revision: z.number().int().optional(),
  data: input.optional(),
});
export const labels = ["Não avaliado", "Em desenvolvimento", "Domínio confirmado"] as const;
export const assessment = z.object({
  enrollment: uuid,
  plan: uuid,
  item: uuid,
  prior: uuid.nullable(),
  result: z.enum(labels),
  feedback: z.string().trim().max(4000),
  internal: z.string().trim().max(4000),
});
export const clearance = z.object({
  enrollment: uuid,
  event: uuid,
  revision: z.number().int().nonnegative(),
  released: z.boolean(),
});
