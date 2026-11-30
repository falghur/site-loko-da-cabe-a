import { z } from 'zod';

const questionId = z.uuid();
const option = z.string().trim().min(1).max(120);
const condition = z.strictObject({ questionId, equals: z.union([z.boolean(), option]) });
const question = z.strictObject({
  id: questionId,
  label: z.string().trim().min(1).max(250),
  kind: z.enum(['short', 'long', 'boolean', 'single', 'multiple', 'date', 'number']),
  required: z.boolean(),
  active: z.boolean(),
  options: z.array(option).max(20).default([]),
  condition: condition.optional(),
});

export const templateInput = z.strictObject({
  revision: z.number().int().min(0).max(2147483646),
  questions: z.array(question).min(1).max(50),
  privacyNotice: z.string().trim().min(1).max(8000),
  retentionDays: z.number().int().min(1).max(3650),
}).superRefine(({ questions }, context) => {
  const previous = new Map<string, z.infer<typeof question>>();
  for (const [index, item] of questions.entries()) {
    const issue = (message: string) => context.addIssue({ code: 'custom', message, path: ['questions', index] });
    if (previous.has(item.id)) issue('Use um identificador diferente para cada pergunta.');
    const choice = item.kind === 'single' || item.kind === 'multiple';
    if (choice ? item.options.length < 2 || new Set(item.options).size !== item.options.length : item.options.length > 0) {
      issue('Confira as opções da pergunta.');
    }
    if (item.condition) {
      const parent = previous.get(item.condition.questionId);
      if (!parent || (item.active && !parent.active) || (
        parent.kind === 'boolean' ? typeof item.condition.equals !== 'boolean' :
          parent.kind !== 'single' || typeof item.condition.equals !== 'string' || !parent.options.includes(item.condition.equals)
      )) issue('A condição deve usar uma pergunta anterior ativa de sim/não ou escolha única.');
    }
    previous.set(item.id, item);
  }
});

const answer = z.union([z.string().max(4000), z.boolean(), z.number(), z.array(option).max(20)]);
export const submissionInput = z.strictObject({
  answers: z.record(questionId, answer).refine(answers => Object.keys(answers).length <= 50),
  privacyAccepted: z.literal(true),
  respondent: z.enum(['student', 'guardian']),
});

export function validateAnswers(questions: z.infer<typeof templateInput>['questions'], input: z.infer<typeof submissionInput>) {
  const valid: Record<string, z.infer<typeof answer>> = {};
  for (const item of questions) {
    if (!item.active || (item.condition && valid[item.condition.questionId] !== item.condition.equals)) continue;
    const value = input.answers[item.id];
    const missing = value === undefined || value === '' || Array.isArray(value) && !value.length;
    if (missing) {
      if (item.required) throw new Error('Preencha as perguntas obrigatórias.');
      continue;
    }
    const schemas = {
      short: z.string().trim().min(1).max(250), long: z.string().trim().min(1).max(4000),
      boolean: z.boolean(), date: z.iso.date(), number: z.number().finite(),
      single: option.refine(selected => item.options.includes(selected)),
      multiple: z.array(option).min(1).max(20).refine(selected =>
        new Set(selected).size === selected.length && selected.every(option => item.options.includes(option))),
    };
    const parsed = schemas[item.kind].safeParse(value);
    if (!parsed.success) throw new Error('Confira o formato das respostas.');
    valid[item.id] = parsed.data;
  }
  return valid;
}
