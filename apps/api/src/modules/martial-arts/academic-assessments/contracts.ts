import { z } from "zod";
import { uuid } from "../content/contracts.js";

const label = z.string().trim().min(1).max(120);
const qualitativeScale = z.strictObject({
  type: z.literal("qualitative"),
  options: z.array(label).min(2).max(12).refine(
    (options) => new Set(options).size === options.length,
    "As opções da escala devem ser distintas.",
  ),
});
const numericScale = z.strictObject({
  type: z.literal("numeric"),
  min: z.number().int().min(-1000).max(1000),
  max: z.number().int().min(-1000).max(1000),
}).refine(({ min, max }) => max > min, "O máximo deve ser maior que o mínimo.");

export const criterion = z.strictObject({
  id: uuid,
  name: label,
  scale: z.union([qualitativeScale, numericScale]),
});

export const templateInput = z.strictObject({
  disciplineId: uuid,
  classId: uuid.nullable(),
  levelId: uuid.nullable(),
  audience: z.enum(["adult", "child"]),
  name: label,
  description: z.string().trim().max(2000),
  criteria: z.array(criterion).min(1).max(30).refine(
    (criteria) => new Set(criteria.map(({ id }) => id)).size === criteria.length,
    "Os critérios devem ser distintos.",
  ),
  active: z.boolean(),
  revision: z.number().int().nonnegative(),
});

const assessmentContent = z.strictObject({
  results: z.record(uuid, z.union([label, z.number().int().min(-1000).max(1000)])),
  feedback: z.string().trim().max(8000),
  internalNotes: z.string().trim().max(8000),
});

export const createAssessmentInput = assessmentContent.extend({
  studentId: uuid,
  templateId: uuid,
  templateRevision: z.number().int().positive(),
  assessedOn: z.iso.date(),
});

export const editAssessmentInput = assessmentContent.extend({
  revision: z.number().int().positive(),
});

export const visibilityInput = z.strictObject({
  revision: z.number().int().positive(),
  published: z.boolean(),
});

export function validResults(criteria: z.infer<typeof criterion>[], results: z.infer<typeof assessmentContent>["results"]) {
  return Object.keys(results).length === criteria.length && criteria.every(({ id, scale }) => {
    const result = results[id];
    return scale.type === "qualitative"
      ? typeof result === "string" && scale.options.includes(result)
      : typeof result === "number" && result >= scale.min && result <= scale.max;
  });
}
