import { z } from "zod";
import { uuid } from "../content/contracts.js";

export const achievementIcons = ["Award", "Medal", "Star", "Shield", "Heart", "Target"] as const;
export const achievementInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000),
  icon: z.enum(achievementIcons),
  disciplineId: uuid.nullable(),
  audience: z.enum(["adult", "child", "all"]),
  rule: z.enum(["manual", "attendance", "practice_days", "graduation", "multiple_modalities"]),
  threshold: z.number().int().min(1).max(100000),
  hidden: z.boolean(),
  state: z.enum(["draft", "active", "archived"]),
  revision: z.number().int().nonnegative(),
}).refine(value => value.rule !== "multiple_modalities" || value.disciplineId === null,
  "A regra de múltiplas modalidades deve abranger todas as modalidades.")
  .refine(value => value.rule !== "multiple_modalities" || value.threshold >= 2,
    "Selecione pelo menos duas modalidades.");

export const recognitionInput = z.strictObject({
  studentId: uuid,
  achievementId: uuid,
  awardedOn: z.iso.date(),
  message: z.string().trim().max(2000),
  privateJustification: z.string().trim().min(5).max(2000),
});

export const awardCorrectionInput = z.strictObject({
  revision: z.number().int().positive(),
  revoked: z.boolean(),
  awardedOn: z.iso.date(),
  message: z.string().trim().max(2000),
  privateJustification: z.string().trim().min(5).max(2000),
});

export const challengeInput=z.discriminatedUnion("action",[
 z.strictObject({action:z.literal("archive"),id:uuid}),
 z.strictObject({action:z.literal("create"),title:z.string().trim().min(3).max(110),
 source:z.enum(["attendance","events","assessments","awards"]),target:z.number().int().min(1).max(10000),
 starts:z.iso.date(),ends:z.iso.date()}).refine(x=>x.ends>=x.starts)
]);
