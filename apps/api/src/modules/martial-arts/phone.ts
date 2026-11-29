import { z } from "zod";

export const schoolPhone = z.string().trim().max(32)
  .regex(/^[+0-9().\s-]+$/, "Use DDD e número, com ou sem espaços, parênteses e hífen.")
  .transform((value) => {
    const compact = value.replace(/[\s().-]/g, "");
    return /^[1-9][0-9]{9,10}$/.test(compact) ? `+55${compact}` : compact;
  })
  .pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/, "Informe DDD e número, ou inclua o código do país com +."));
